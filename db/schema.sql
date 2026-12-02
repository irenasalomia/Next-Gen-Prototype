-- Ticketing platform: schema + core logic.
-- Every change to stock, tickets, transfers and resale goes through the functions below.
-- Each is one transaction with guarded updates, so overselling, double use and
-- double selling are impossible however many requests arrive at once.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =====================================================================
-- Accounts
-- =====================================================================

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  name          text,
  is_organiser  boolean NOT NULL DEFAULT false,
  organiser_verified_at timestamptz,          -- set when they redeem a code from EPS
  onboarded_at  timestamptz,                  -- fans: set once they've picked artists (or skipped)
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Organiser codes issued by EPS. An organiser can only create events after redeeming one.
-- Issue a code:  INSERT INTO organiser_codes (code, note, max_uses) VALUES ('EPS-ACME-7Q2K', 'Acme Events', 1);
CREATE TABLE organiser_codes (
  code        text PRIMARY KEY CHECK (code = upper(code)),
  note        text NOT NULL DEFAULT '',
  max_uses    integer NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count  integer NOT NULL DEFAULT 0 CHECK (used_count <= max_uses),
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Redeems a code for an organiser account in one step. Returns true if it worked.
CREATE OR REPLACE FUNCTION redeem_organiser_code(p_user_id uuid, p_code text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user_id AND is_organiser AND organiser_verified_at IS NOT NULL) THEN
    RETURN true; -- already verified
  END IF;
  UPDATE organiser_codes SET used_count = used_count + 1
   WHERE code = upper(trim(p_code)) AND used_count < max_uses AND (expires_at IS NULL OR expires_at > now());
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE users SET organiser_verified_at = now() WHERE id = p_user_id AND is_organiser;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ORGANISER'; END IF; -- undoes the code use
  RETURN true;
END $$;

-- One-time sign-in codes (stored hashed, 10 minutes, 5 attempts).
CREATE TABLE login_codes (
  email       text PRIMARY KEY,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0
);

-- =====================================================================
-- Events
-- =====================================================================

CREATE TABLE events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organiser_id     uuid REFERENCES users(id),
  name             text NOT NULL,
  venue            text NOT NULL,
  city             text NOT NULL DEFAULT '',
  description      text NOT NULL DEFAULT '',
  category         text NOT NULL DEFAULT 'other'
                   CHECK (category IN ('festival', 'concert', 'comedy', 'family', 'other')),
  starts_at        timestamptz NOT NULL,
  status           text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'announced', 'on_sale', 'closed')),  -- announced: fans can ask to be told when it goes on sale
  currency         text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'RON', 'GBP', 'USD')),
  -- Organiser switches
  allow_transfers  boolean NOT NULL DEFAULT true,
  allow_resale     boolean NOT NULL DEFAULT false,
  dynamic_pricing  boolean NOT NULL DEFAULT false,
  cover_url        text CHECK (cover_url IS NULL OR cover_url LIKE 'https://images.unsplash.com/%'),
  -- Festival brands: a series groups editions (beach-please, nibiru); logo and colour come from the brand.
  series           text CHECK (series IS NULL OR series ~ '^[a-z0-9-]{1,40}$'),
  date_label       text,                       -- shown instead of the date while exact dates are TBA
  logo_url         text CHECK (logo_url IS NULL OR logo_url ~ '^/brands/[a-z0-9-]+\.(png|svg|webp)$'),
  brand_color      text CHECK (brand_color IS NULL OR brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  featured         boolean NOT NULL DEFAULT false,
  onsale_at        timestamptz,                -- announced events open by themselves at this time
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE event_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  position    integer NOT NULL,            -- 0 = cover
  mime        text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data        bytea NOT NULL CHECK (octet_length(data) <= 4 * 1024 * 1024),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, position)
);

-- =====================================================================
-- Personalisation: artists fans follow, likes, on-sale alerts, ratings, profile photos
-- =====================================================================

CREATE TABLE artists (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL UNIQUE,
  origin      text NOT NULL CHECK (origin IN ('ro', 'intl')),
  genre       text NOT NULL DEFAULT '',
  known_for   text NOT NULL DEFAULT '',          -- e.g. "Beach, Please! 2026"
  series      text[] NOT NULL DEFAULT '{}',       -- festival series they're linked to
  photo_url   text CHECK (photo_url IS NULL OR photo_url LIKE 'https://%'),  -- official press photo, when licensed
  position    integer NOT NULL DEFAULT 0
);

CREATE TABLE user_artists (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artist_id  uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, artist_id)
);

CREATE TABLE user_series (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series     text NOT NULL CHECK (series ~ '^[a-z0-9-]{1,40}$'),
  PRIMARY KEY (user_id, series)
);

CREATE TABLE event_likes (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id   uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX event_likes_event ON event_likes (event_id);

-- "Tell me when tickets go on sale". notified_at is set once the email has gone.
CREATE TABLE event_alerts (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  PRIMARY KEY (user_id, event_id)
);

CREATE TABLE event_ratings (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id   uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  stars      smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

CREATE TABLE user_photos (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime       text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data       bytea NOT NULL CHECK (octet_length(data) <= 2 * 1024 * 1024),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ticket_types (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid NOT NULL REFERENCES events(id),
  name           text NOT NULL,
  price_cents    integer NOT NULL CHECK (price_cents >= 0),   -- base (face) price
  capacity       integer NOT NULL CHECK (capacity >= 0),
  reserved       integer NOT NULL DEFAULT 0,                  -- held + sold
  max_per_order  integer NOT NULL DEFAULT 6 CHECK (max_per_order > 0),
  CONSTRAINT no_oversell CHECK (reserved >= 0 AND reserved <= capacity)
);

-- Dynamic pricing: +10% once half the tickets of a type are taken, +20% from 80%.
CREATE OR REPLACE FUNCTION current_price(p_price integer, p_reserved integer, p_capacity integer, p_dynamic boolean)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN NOT p_dynamic OR p_capacity = 0 THEN p_price
    WHEN p_reserved::numeric / p_capacity >= 0.8 THEN round(p_price * 1.2)::int
    WHEN p_reserved::numeric / p_capacity >= 0.5 THEN round(p_price * 1.1)::int
    ELSE p_price
  END;
$$;

-- =====================================================================
-- Orders and tickets
-- =====================================================================

CREATE TABLE orders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id           uuid NOT NULL REFERENCES events(id),
  kind               text NOT NULL DEFAULT 'primary' CHECK (kind IN ('primary', 'resale')),
  email              text,                               -- buyer; set on the details step
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'paid', 'expired', 'refunded')),
  total_cents        integer NOT NULL DEFAULT 0,
  currency           text NOT NULL,
  idempotency_key    text NOT NULL UNIQUE,               -- double-click = same order
  channel            text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'app')),
  stripe_session_id  text UNIQUE,
  checkout_url       text,
  -- resale orders only
  resale_listing_id  uuid,
  holder_name        text,
  expires_at         timestamptz NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  paid_at            timestamptz
);
CREATE INDEX orders_pending_expiry ON orders (expires_at) WHERE status = 'pending';
CREATE INDEX orders_event_paid ON orders (event_id, paid_at) WHERE status = 'paid';

CREATE TABLE order_items (
  order_id          uuid NOT NULL REFERENCES orders(id),
  ticket_type_id    uuid NOT NULL REFERENCES ticket_types(id),
  quantity          integer NOT NULL CHECK (quantity > 0),
  unit_price_cents  integer NOT NULL,                   -- price frozen when the hold starts
  holder_names      text[],                             -- filled on the details step
  holder_emails     text[],                             -- one per ticket: split delivery
  PRIMARY KEY (order_id, ticket_type_id),
  CHECK (holder_names IS NULL OR cardinality(holder_names) = quantity),
  CHECK (holder_emails IS NULL OR cardinality(holder_emails) = quantity)
);

CREATE TABLE tickets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          uuid NOT NULL REFERENCES orders(id),
  ticket_type_id    uuid NOT NULL REFERENCES ticket_types(id),
  holder_name       text NOT NULL,
  holder_email      text NOT NULL,
  face_value_cents  integer NOT NULL,                   -- resale price cap
  status            text NOT NULL DEFAULT 'valid'
                    CHECK (status IN ('valid', 'used', 'void', 'transfer_pending', 'listed')),
  replaces_ticket   uuid REFERENCES tickets(id),        -- set for transfers and resales
  issued_at         timestamptz NOT NULL DEFAULT now(),
  used_at           timestamptz
);
CREATE INDEX tickets_holder ON tickets (lower(holder_email));

CREATE TABLE ticket_transfers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES tickets(id),
  from_email  text NOT NULL,
  to_name     text NOT NULL,
  to_email    text NOT NULL,
  token       text NOT NULL UNIQUE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'cancelled')),
  new_ticket  uuid REFERENCES tickets(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);
-- A ticket can have at most one open transfer.
CREATE UNIQUE INDEX one_open_transfer ON ticket_transfers (ticket_id) WHERE status = 'pending';

CREATE TABLE resale_listings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id     uuid NOT NULL REFERENCES tickets(id),
  seller_email  text NOT NULL,
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  status        text NOT NULL DEFAULT 'listed' CHECK (status IN ('listed', 'held', 'sold', 'cancelled')),
  held_until    timestamptz,
  order_id      uuid REFERENCES orders(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_open_listing ON resale_listings (ticket_id) WHERE status IN ('listed', 'held');
ALTER TABLE orders ADD CONSTRAINT orders_listing_fk FOREIGN KEY (resale_listing_id) REFERENCES resale_listings(id);

-- Every Stripe webhook is recorded once; a replayed webhook does nothing.
CREATE TABLE payment_events (
  stripe_event_id  text PRIMARY KEY,
  type             text NOT NULL,
  order_id         uuid REFERENCES orders(id),
  received_at      timestamptz NOT NULL DEFAULT now()
);

-- Organisers' own charts on the insights page.
CREATE TABLE saved_charts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id),
  event_id    uuid NOT NULL REFERENCES events(id),
  measure     text NOT NULL CHECK (measure IN ('tickets', 'revenue', 'orders')),
  dimension   text NOT NULL CHECK (dimension IN ('type', 'day', 'weekday', 'hour', 'channel')),
  kind        text NOT NULL CHECK (kind IN ('bars', 'line')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- 1. Reserve: take stock and start a 10-minute hold, or fail with SOLD_OUT.
--    Names and emails come later, on the details step.
--    p_items: [{"ticket_type_id": "...", "quantity": 2}]
-- =====================================================================
CREATE OR REPLACE FUNCTION reserve_tickets(
  p_event_id uuid,
  p_idempotency_key text,
  p_items jsonb,
  p_channel text DEFAULT 'web',
  p_hold interval DEFAULT interval '10 minutes'
) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_order_id uuid;
  v_event events%ROWTYPE;
  v_item jsonb;
  v_type ticket_types%ROWTYPE;
  v_qty integer;
  v_price integer;
  v_total integer := 0;
BEGIN
  SELECT id INTO v_order_id FROM orders WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_order_id; END IF;

  SELECT * INTO v_event FROM events WHERE id = p_event_id AND status = 'on_sale';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ON_SALE'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'BAD_REQUEST';
  END IF;

  v_order_id := gen_random_uuid();
  INSERT INTO orders (id, event_id, currency, idempotency_key, channel, expires_at)
  VALUES (v_order_id, p_event_id, v_event.currency, p_idempotency_key, p_channel, now() + p_hold);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    IF v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'BAD_REQUEST'; END IF;

    -- Check and take in one step: the line that prevents overselling.
    -- The price is set from the stock level just before this purchase.
    UPDATE ticket_types
       SET reserved = reserved + v_qty
     WHERE id = (v_item->>'ticket_type_id')::uuid
       AND event_id = p_event_id
       AND v_qty <= max_per_order
       AND reserved + v_qty <= capacity
    RETURNING * INTO v_type;
    IF NOT FOUND THEN RAISE EXCEPTION 'SOLD_OUT'; END IF;

    v_price := current_price(v_type.price_cents, v_type.reserved - v_qty, v_type.capacity, v_event.dynamic_pricing);
    v_total := v_total + v_qty * v_price;

    INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price_cents)
    VALUES (v_order_id, v_type.id, v_qty, v_price);
  END LOOP;

  UPDATE orders SET total_cents = v_total WHERE id = v_order_id;
  RETURN v_order_id;
EXCEPTION
  WHEN unique_violation THEN
    -- Same request twice at the same instant: return the winner's order.
    SELECT id INTO v_order_id FROM orders WHERE idempotency_key = p_idempotency_key;
    IF v_order_id IS NULL THEN RAISE; END IF;
    RETURN v_order_id;
END $$;

-- =====================================================================
-- 2. Details: buyer email + a name (and optionally an email) per ticket.
--    p_items: [{"ticket_type_id": "...", "holder_names": [...], "holder_emails": [...]}]
--    Returns false if the hold has ended.
-- =====================================================================
CREATE OR REPLACE FUNCTION set_order_details(p_order_id uuid, p_email text, p_items jsonb)
RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE
  v_item jsonb;
  v_names text[];
  v_emails text[];
  v_count integer := 0;
BEGIN
  PERFORM 1 FROM orders
   WHERE id = p_order_id AND kind = 'primary' AND status = 'pending' AND expires_at > now()
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_names := ARRAY(SELECT jsonb_array_elements_text(v_item->'holder_names'));
    v_emails := ARRAY(SELECT lower(e) FROM jsonb_array_elements_text(v_item->'holder_emails') e);
    UPDATE order_items
       SET holder_names = v_names,
           holder_emails = CASE WHEN cardinality(v_emails) = 0 THEN NULL ELSE v_emails END
     WHERE order_id = p_order_id AND ticket_type_id = (v_item->>'ticket_type_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'BAD_REQUEST'; END IF;
    v_count := v_count + 1;
  END LOOP;

  IF v_count <> (SELECT count(*) FROM order_items WHERE order_id = p_order_id) THEN
    RAISE EXCEPTION 'BAD_REQUEST';   -- every ticket type needs its names
  END IF;

  UPDATE orders SET email = lower(p_email) WHERE id = p_order_id;
  RETURN true;
END $$;

-- Link a Stripe Checkout session to a still-pending order (first one wins).
CREATE OR REPLACE FUNCTION attach_checkout(p_order_id uuid, p_session_id text, p_url text)
RETURNS boolean
LANGUAGE sql AS $$
  UPDATE orders SET stripe_session_id = p_session_id, checkout_url = p_url
   WHERE id = p_order_id AND status = 'pending' AND stripe_session_id IS NULL
  RETURNING true;
$$;

-- =====================================================================
-- 3. Expire: return stock from unpaid holds and free held resale listings.
-- =====================================================================
CREATE OR REPLACE FUNCTION expire_holds() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
BEGIN
  WITH expired AS (
    SELECT id FROM orders
     WHERE status = 'pending' AND expires_at < now()
     FOR UPDATE SKIP LOCKED
  ), marked AS (
    UPDATE orders o SET status = 'expired'
      FROM expired e WHERE o.id = e.id
    RETURNING o.id
  ), released AS (
    SELECT oi.ticket_type_id, sum(oi.quantity)::int AS qty
      FROM order_items oi JOIN marked m ON m.id = oi.order_id
     GROUP BY oi.ticket_type_id
  )
  UPDATE ticket_types t SET reserved = t.reserved - r.qty
    FROM released r WHERE t.id = r.ticket_type_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Resale listings whose buyer didn't pay go back on the market.
  UPDATE resale_listings SET status = 'listed', held_until = NULL, order_id = NULL
   WHERE status = 'held' AND held_until < now();

  RETURN v_count;
END $$;

-- =====================================================================
-- 4. Confirm: only from the verified Stripe webhook.
--    Returns 'paid', 'duplicate' or 'refund_needed'.
-- =====================================================================
CREATE OR REPLACE FUNCTION confirm_payment(p_order_id uuid, p_stripe_event_id text)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_item order_items%ROWTYPE;
  v_listing resale_listings%ROWTYPE;
  v_old tickets%ROWTYPE;
  i integer;
BEGIN
  INSERT INTO payment_events (stripe_event_id, type, order_id)
  VALUES (p_stripe_event_id, 'checkout.session.completed', p_order_id)
  ON CONFLICT (stripe_event_id) DO NOTHING;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;

  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_ORDER'; END IF;
  IF v_order.status = 'paid' THEN RETURN 'duplicate'; END IF;
  IF v_order.email IS NULL THEN RAISE EXCEPTION 'REFUND_NEEDED'; END IF;

  IF v_order.kind = 'resale' THEN
    -- The listing must still be held for this order (or free again after a late payment).
    UPDATE resale_listings SET status = 'sold', order_id = p_order_id, held_until = NULL
     WHERE id = v_order.resale_listing_id
       AND (status = 'listed' OR (status = 'held' AND order_id = p_order_id))
    RETURNING * INTO v_listing;
    IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_NEEDED'; END IF;

    UPDATE tickets SET status = 'void' WHERE id = v_listing.ticket_id AND status = 'listed'
    RETURNING * INTO v_old;
    IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_NEEDED'; END IF;

    INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents, replaces_ticket)
    VALUES (p_order_id, v_old.ticket_type_id, v_order.holder_name, v_order.email, v_old.face_value_cents, v_old.id);

    UPDATE orders SET status = 'paid', paid_at = now() WHERE id = p_order_id;
    RETURN 'paid';
  END IF;

  -- Primary sale. Late payment after the hold expired: try to take the stock again.
  IF v_order.status = 'expired' THEN
    FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id LOOP
      UPDATE ticket_types SET reserved = reserved + v_item.quantity
       WHERE id = v_item.ticket_type_id AND reserved + v_item.quantity <= capacity;
      IF NOT FOUND THEN RAISE EXCEPTION 'REFUND_NEEDED'; END IF;
    END LOOP;
  END IF;

  UPDATE orders SET status = 'paid', paid_at = now() WHERE id = p_order_id;

  FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id LOOP
    IF v_item.holder_names IS NULL THEN RAISE EXCEPTION 'REFUND_NEEDED'; END IF;
    FOR i IN 1 .. v_item.quantity LOOP
      INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents)
      VALUES (p_order_id, v_item.ticket_type_id, v_item.holder_names[i],
              COALESCE(NULLIF(v_item.holder_emails[i], ''), v_order.email), v_item.unit_price_cents);
    END LOOP;
  END LOOP;

  RETURN 'paid';
EXCEPTION
  WHEN raise_exception THEN
    IF SQLERRM = 'REFUND_NEEDED' THEN
      -- Everything above rolled back; record the event and flag the refund.
      INSERT INTO payment_events (stripe_event_id, type, order_id)
      VALUES (p_stripe_event_id, 'checkout.session.completed', p_order_id)
      ON CONFLICT DO NOTHING;
      UPDATE orders SET status = 'refunded' WHERE id = p_order_id;
      RETURN 'refund_needed';
    END IF;
    RAISE;
END $$;

-- =====================================================================
-- 5. Gate: a valid ticket gets in once. Anything else is refused.
-- =====================================================================
CREATE OR REPLACE FUNCTION use_ticket(p_ticket_id uuid, p_event_id uuid DEFAULT NULL) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  IF p_event_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
        WHERE tk.id = p_ticket_id AND t.event_id <> p_event_id) THEN
    RETURN 'wrong_event';
  END IF;

  UPDATE tickets SET status = 'used', used_at = now()
   WHERE id = p_ticket_id AND status = 'valid';
  IF FOUND THEN RETURN 'valid'; END IF;

  SELECT status INTO v_status FROM tickets WHERE id = p_ticket_id;
  RETURN CASE v_status
    WHEN 'used' THEN 'already_used'
    WHEN 'void' THEN 'void'                     -- replaced by a transfer or resale
    WHEN 'transfer_pending' THEN 'transfer_pending'
    WHEN 'listed' THEN 'listed'
    ELSE 'unknown' END;
END $$;

-- =====================================================================
-- 6. Transfers: the old code stops working at once; the new owner gets a new ticket.
-- =====================================================================
CREATE OR REPLACE FUNCTION start_transfer(p_ticket_id uuid, p_from_email text, p_to_name text, p_to_email text, p_token text)
RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  IF lower(p_from_email) = lower(p_to_email) THEN RETURN 'same_person'; END IF;
  UPDATE tickets tk SET status = 'transfer_pending'
    FROM ticket_types t, events e
   WHERE tk.id = p_ticket_id AND t.id = tk.ticket_type_id AND e.id = t.event_id
     AND tk.status = 'valid' AND lower(tk.holder_email) = lower(p_from_email)
     AND e.allow_transfers;
  IF NOT FOUND THEN RETURN 'not_allowed'; END IF;
  INSERT INTO ticket_transfers (ticket_id, from_email, to_name, to_email, token)
  VALUES (p_ticket_id, lower(p_from_email), p_to_name, lower(p_to_email), p_token);
  RETURN 'pending';
END $$;

CREATE OR REPLACE FUNCTION cancel_transfer(p_ticket_id uuid, p_from_email text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE ticket_transfers SET status = 'cancelled', decided_at = now()
   WHERE ticket_id = p_ticket_id AND status = 'pending' AND from_email = lower(p_from_email);
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE tickets SET status = 'valid' WHERE id = p_ticket_id AND status = 'transfer_pending';
  RETURN true;
END $$;

-- Returns the new ticket's id, or NULL if the link is no longer valid or for someone else.
CREATE OR REPLACE FUNCTION accept_transfer(p_token text, p_email text) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_tr ticket_transfers%ROWTYPE;
  v_old tickets%ROWTYPE;
  v_new uuid;
BEGIN
  UPDATE ticket_transfers SET status = 'accepted', decided_at = now()
   WHERE token = p_token AND status = 'pending' AND to_email = lower(p_email)
  RETURNING * INTO v_tr;
  IF NOT FOUND THEN RETURN NULL; END IF;

  UPDATE tickets SET status = 'void' WHERE id = v_tr.ticket_id AND status = 'transfer_pending'
  RETURNING * INTO v_old;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRANSFER_STATE'; END IF;

  INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents, replaces_ticket)
  VALUES (v_old.order_id, v_old.ticket_type_id, v_tr.to_name, v_tr.to_email, v_old.face_value_cents, v_old.id)
  RETURNING id INTO v_new;

  UPDATE ticket_transfers SET new_ticket = v_new WHERE id = v_tr.id;
  RETURN v_new;
END $$;

-- =====================================================================
-- 7. Resale: list at or below face value, buy through a normal hold + payment.
-- =====================================================================
CREATE OR REPLACE FUNCTION list_for_resale(p_ticket_id uuid, p_seller_email text, p_price_cents integer)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_face integer;
BEGIN
  UPDATE tickets tk SET status = 'listed'
    FROM ticket_types t, events e
   WHERE tk.id = p_ticket_id AND t.id = tk.ticket_type_id AND e.id = t.event_id
     AND tk.status = 'valid' AND lower(tk.holder_email) = lower(p_seller_email)
     AND e.allow_resale AND e.status = 'on_sale'
     AND p_price_cents > 0 AND p_price_cents <= tk.face_value_cents
  RETURNING tk.face_value_cents INTO v_face;
  IF NOT FOUND THEN RETURN 'not_allowed'; END IF;
  INSERT INTO resale_listings (ticket_id, seller_email, price_cents)
  VALUES (p_ticket_id, lower(p_seller_email), p_price_cents);
  RETURN 'listed';
END $$;

CREATE OR REPLACE FUNCTION cancel_listing(p_ticket_id uuid, p_seller_email text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  -- Only while nobody is paying for it.
  UPDATE resale_listings SET status = 'cancelled'
   WHERE ticket_id = p_ticket_id AND status = 'listed' AND seller_email = lower(p_seller_email);
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE tickets SET status = 'valid' WHERE id = p_ticket_id AND status = 'listed';
  RETURN true;
END $$;

-- Starts a 10-minute hold on a listing. Returns the order id, or NULL if it's taken.
CREATE OR REPLACE FUNCTION hold_resale(
  p_listing_id uuid, p_email text, p_holder_name text, p_idempotency_key text,
  p_hold interval DEFAULT interval '10 minutes'
) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_order_id uuid;
  v_listing resale_listings%ROWTYPE;
  v_event events%ROWTYPE;
BEGIN
  SELECT id INTO v_order_id FROM orders WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_order_id; END IF;

  v_order_id := gen_random_uuid();
  UPDATE resale_listings SET status = 'held', held_until = now() + p_hold, order_id = NULL
   WHERE id = p_listing_id AND status = 'listed' AND seller_email <> lower(p_email)
  RETURNING * INTO v_listing;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT e.* INTO v_event FROM events e
    JOIN ticket_types t ON t.event_id = e.id JOIN tickets tk ON tk.ticket_type_id = t.id
   WHERE tk.id = v_listing.ticket_id;

  INSERT INTO orders (id, event_id, kind, email, total_cents, currency, idempotency_key,
                      resale_listing_id, holder_name, expires_at)
  VALUES (v_order_id, v_event.id, 'resale', lower(p_email), v_listing.price_cents, v_event.currency,
          p_idempotency_key, p_listing_id, p_holder_name, now() + p_hold);
  UPDATE resale_listings SET order_id = v_order_id WHERE id = p_listing_id;
  RETURN v_order_id;
END $$;

-- Health check used by tests: reserved must equal tickets held or sold.
CREATE OR REPLACE VIEW stock_check AS
SELECT t.id, t.name, t.capacity, t.reserved,
       COALESCE(sum(oi.quantity) FILTER (WHERE o.status IN ('pending', 'paid')), 0)::int AS held_or_sold,
       t.reserved = COALESCE(sum(oi.quantity) FILTER (WHERE o.status IN ('pending', 'paid')), 0) AS consistent
  FROM ticket_types t
  LEFT JOIN order_items oi ON oi.ticket_type_id = t.id
  LEFT JOIN orders o ON o.id = oi.order_id
 GROUP BY t.id;

-- =====================================================================
-- Ratings: only people who had a ticket for an event that has happened (or who were scanned in).
-- =====================================================================
CREATE OR REPLACE FUNCTION rate_event(p_user_id uuid, p_event_id uuid, p_stars integer) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  IF p_stars NOT BETWEEN 1 AND 5 THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM tickets tk
      JOIN ticket_types t ON t.id = tk.ticket_type_id
      JOIN events e ON e.id = t.event_id
      JOIN users u ON u.id = p_user_id AND lower(tk.holder_email) = u.email
     WHERE t.event_id = p_event_id
       AND (tk.status = 'used' OR (tk.status = 'valid' AND e.starts_at < now()))
  ) THEN RETURN false; END IF;
  INSERT INTO event_ratings (user_id, event_id, stars) VALUES (p_user_id, p_event_id, p_stars)
  ON CONFLICT (user_id, event_id) DO UPDATE SET stars = EXCLUDED.stars, created_at = now();
  RETURN true;
END $$;

-- =====================================================================
-- Ticket drops: an announced event with onsale_at opens by itself when the time comes.
-- Called by the site on every feed, event page and order, so no scheduler is needed.
-- =====================================================================
CREATE OR REPLACE FUNCTION open_due_sales(p_event_id uuid DEFAULT NULL) RETURNS SETOF uuid
LANGUAGE sql AS $$
  UPDATE events SET status = 'on_sale'
   WHERE status = 'announced' AND onsale_at IS NOT NULL AND onsale_at <= now()
     AND (p_event_id IS NULL OR id = p_event_id)
  RETURNING id
$$;

-- =====================================================================
-- Friends. A request becomes a friendship when the other person accepts.
-- Inviting an email with no account yet keeps an invite, turned into a request when they sign up.
-- Friends see which events each other have tickets for; nobody else does.
-- =====================================================================
CREATE TABLE IF NOT EXISTS friendships (
  requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  accepted_at  timestamptz,
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);
-- One row per pair, whichever way round it was asked.
CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS friendships_addressee ON friendships (addressee_id);

CREATE TABLE IF NOT EXISTS friend_invites (
  requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email        text NOT NULL CHECK (email = lower(email)),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (requester_id, email)
);

-- Returns: self | organiser | already | accepted (they had asked you) | requested | invited | limit
CREATE OR REPLACE FUNCTION add_friend(p_user_id uuid, p_email text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_email text := lower(trim(p_email));
  v_other users%ROWTYPE;
  v_row friendships%ROWTYPE;
BEGIN
  IF (SELECT count(*) FROM friendships WHERE requester_id = p_user_id AND created_at > now() - interval '1 day')
     + (SELECT count(*) FROM friend_invites WHERE requester_id = p_user_id AND created_at > now() - interval '1 day') >= 50 THEN
    RETURN 'limit';
  END IF;
  SELECT * INTO v_other FROM users WHERE email = v_email;
  IF NOT FOUND THEN
    INSERT INTO friend_invites (requester_id, email) VALUES (p_user_id, v_email) ON CONFLICT DO NOTHING;
    RETURN 'invited';
  END IF;
  IF v_other.id = p_user_id THEN RETURN 'self'; END IF;
  IF v_other.is_organiser THEN RETURN 'organiser'; END IF;

  SELECT * INTO v_row FROM friendships
   WHERE LEAST(requester_id, addressee_id) = LEAST(p_user_id, v_other.id)
     AND GREATEST(requester_id, addressee_id) = GREATEST(p_user_id, v_other.id)
   FOR UPDATE;
  IF FOUND THEN
    IF v_row.status = 'accepted' THEN RETURN 'already'; END IF;
    IF v_row.requester_id = v_other.id THEN        -- they asked first: asking back accepts
      UPDATE friendships SET status = 'accepted', accepted_at = now()
       WHERE requester_id = v_row.requester_id AND addressee_id = v_row.addressee_id;
      RETURN 'accepted';
    END IF;
    RETURN 'requested';
  END IF;
  INSERT INTO friendships (requester_id, addressee_id) VALUES (p_user_id, v_other.id) ON CONFLICT DO NOTHING;
  RETURN 'requested';
END $$;

-- On sign-in: invites sent to this email become friend requests.
CREATE OR REPLACE FUNCTION claim_friend_invites(p_user_id uuid, p_email text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  INSERT INTO friendships (requester_id, addressee_id)
  SELECT i.requester_id, p_user_id FROM friend_invites i
   WHERE i.email = lower(p_email) AND i.requester_id <> p_user_id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM friend_invites WHERE email = lower(p_email);
  RETURN n;
END $$;

-- =====================================================================
-- Virtual queue for ticket drops.
-- Before the sale opens, fans join a waiting room. At the on-sale time everyone already
-- there gets a RANDOM place, so arriving early (or being a bot that refreshes fastest) doesn't
-- help. After that it's first come, first served. One place per account; the site adds a bot
-- check on joining. Fans are let in at the organiser's rate and get 10 minutes to buy.
-- =====================================================================
ALTER TABLE events ADD COLUMN IF NOT EXISTS queue_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE events ADD COLUMN IF NOT EXISTS queue_rate integer NOT NULL DEFAULT 300 CHECK (queue_rate BETWEEN 1 AND 100000); -- fans let in per minute
ALTER TABLE events ADD COLUMN IF NOT EXISTS sandbox boolean NOT NULL DEFAULT false;  -- rush-simulator copies: never shown to fans

CREATE TABLE IF NOT EXISTS queue_state (
  event_id      uuid PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  opened_at     timestamptz,
  next_position bigint NOT NULL DEFAULT 0,
  last_advance  timestamptz
);

CREATE TABLE IF NOT EXISTS queue_entries (
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  subject     text NOT NULL,                 -- the user's id, or "sim:<n>" in the simulator
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  joined_at   timestamptz NOT NULL DEFAULT now(),
  position    bigint,                        -- NULL until the sale opens
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'admitted', 'done', 'expired', 'sold_out')),
  admitted_at timestamptz,
  expires_at  timestamptz,
  PRIMARY KEY (event_id, subject)
);
CREATE INDEX IF NOT EXISTS queue_waiting ON queue_entries (event_id, position) WHERE status = 'waiting';

-- Join (idempotent: joining again keeps your place). Returns your position, or NULL before opening.
CREATE OR REPLACE FUNCTION join_queue(p_event_id uuid, p_subject text, p_user_id uuid DEFAULT NULL) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
  v_state queue_state%ROWTYPE;
  v_pos bigint;
BEGIN
  INSERT INTO queue_state (event_id) VALUES (p_event_id) ON CONFLICT DO NOTHING;
  SELECT position INTO v_pos FROM queue_entries WHERE event_id = p_event_id AND subject = p_subject AND status <> 'expired';
  IF FOUND THEN RETURN v_pos; END IF;
  -- Your turn ran out: join again at the back.
  DELETE FROM queue_entries WHERE event_id = p_event_id AND subject = p_subject AND status = 'expired';

  SELECT * INTO v_state FROM queue_state WHERE event_id = p_event_id FOR UPDATE;
  IF v_state.opened_at IS NULL THEN
    INSERT INTO queue_entries (event_id, subject, user_id) VALUES (p_event_id, p_subject, p_user_id) ON CONFLICT DO NOTHING;
    RETURN NULL;
  END IF;
  UPDATE queue_state SET next_position = next_position + 1 WHERE event_id = p_event_id RETURNING next_position INTO v_pos;
  INSERT INTO queue_entries (event_id, subject, user_id, position) VALUES (p_event_id, p_subject, p_user_id, v_pos)
  ON CONFLICT DO NOTHING;
  RETURN v_pos;
END $$;

-- The sale opens: everyone in the waiting room gets a random place.
CREATE OR REPLACE FUNCTION open_queue(p_event_id uuid) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE v_n bigint;
BEGIN
  INSERT INTO queue_state (event_id) VALUES (p_event_id) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM queue_state WHERE event_id = p_event_id AND opened_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  WITH shuffled AS (
    SELECT subject, row_number() OVER (ORDER BY random()) AS rn
      FROM queue_entries WHERE event_id = p_event_id AND position IS NULL
  )
  UPDATE queue_entries q SET position = s.rn FROM shuffled s WHERE q.event_id = p_event_id AND q.subject = s.subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE queue_state SET opened_at = now(), next_position = v_n, last_advance = now() WHERE event_id = p_event_id;
  RETURN v_n;
END $$;

-- Let the next fans in. p_count NULL = as many as the rate allows since the last call.
-- Only one caller advances at a time (SKIP LOCKED); everyone else just reads.
CREATE OR REPLACE FUNCTION advance_queue(p_event_id uuid, p_count integer DEFAULT NULL, p_window interval DEFAULT interval '10 minutes')
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_state queue_state%ROWTYPE;
  v_rate integer;
  v_allow integer;
  v_left integer;
  v_n integer;
BEGIN
  SELECT * INTO v_state FROM queue_state WHERE event_id = p_event_id AND opened_at IS NOT NULL FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;

  -- Turns that ran out free their place.
  UPDATE queue_entries SET status = 'expired'
   WHERE event_id = p_event_id AND status = 'admitted' AND expires_at < now();

  SELECT COALESCE(sum(capacity - reserved), 0) INTO v_left FROM ticket_types WHERE event_id = p_event_id;
  IF v_left <= 0 AND NOT EXISTS (SELECT 1 FROM orders WHERE event_id = p_event_id AND status = 'pending') THEN
    -- Sold out with nothing on hold: tell everyone still waiting.
    UPDATE queue_entries SET status = 'sold_out' WHERE event_id = p_event_id AND status = 'waiting';
    RETURN 0;
  END IF;

  SELECT queue_rate INTO v_rate FROM events WHERE id = p_event_id;
  v_allow := COALESCE(p_count, floor(v_rate * extract(epoch FROM now() - v_state.last_advance) / 60)::int);
  IF v_allow <= 0 THEN RETURN 0; END IF;

  WITH nxt AS (
    SELECT subject FROM queue_entries
     WHERE event_id = p_event_id AND status = 'waiting' AND position IS NOT NULL
     ORDER BY position LIMIT v_allow
  )
  UPDATE queue_entries q SET status = 'admitted', admitted_at = now(), expires_at = now() + p_window
    FROM nxt WHERE q.event_id = p_event_id AND q.subject = nxt.subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE queue_state SET last_advance = now() WHERE event_id = p_event_id;
  RETURN v_n;
END $$;

-- Opening a drop also opens its queue.
CREATE OR REPLACE FUNCTION open_due_sales(p_event_id uuid DEFAULT NULL) RETURNS SETOF uuid
LANGUAGE plpgsql AS $$
DECLARE v_id uuid;
BEGIN
  FOR v_id IN
    UPDATE events SET status = 'on_sale'
     WHERE status = 'announced' AND onsale_at IS NOT NULL AND onsale_at <= now()
       AND (p_event_id IS NULL OR id = p_event_id)
    RETURNING id
  LOOP
    IF (SELECT queue_enabled FROM events WHERE id = v_id) THEN PERFORM open_queue(v_id); END IF;
    RETURN NEXT v_id;
  END LOOP;
END $$;

-- =====================================================================
-- Rush simulator: thousands of fake fans against a sandbox copy of an event,
-- through the REAL functions above (join_queue, reserve_tickets, confirm_payment, expire_holds).
-- =====================================================================
CREATE TABLE IF NOT EXISTS sim_runs (
  event_id          uuid PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  source_event_id   uuid REFERENCES events(id) ON DELETE SET NULL,
  fans              integer NOT NULL,
  bots              integer NOT NULL,
  fail_pct          integer NOT NULL,
  per_tick          integer NOT NULL,
  ticks             integer NOT NULL DEFAULT 0,
  joins_ignored     integer NOT NULL DEFAULT 0,
  payments_ok       integer NOT NULL DEFAULT 0,
  payments_failed   integer NOT NULL DEFAULT 0,
  tickets_returned  integer NOT NULL DEFAULT 0,
  finished          boolean NOT NULL DEFAULT false,
  started_at        timestamptz NOT NULL DEFAULT now()
);

-- One step = 10 seconds of on-sale. Fans let in this step try to buy 1–4 tickets;
-- some payments fail, and those tickets go back on sale for the people behind them.
CREATE OR REPLACE FUNCTION sim_tick(p_event_id uuid) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE
  v_run sim_runs%ROWTYPE;
  v_fan record;
  v_type uuid;
  v_qty integer;
  v_order uuid;
  v_ok integer := 0;
  v_fail integer := 0;
  v_back integer := 0;
BEGIN
  SELECT * INTO v_run FROM sim_runs WHERE event_id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_run.finished THEN RETURN true; END IF;

  PERFORM advance_queue(p_event_id, v_run.per_tick);

  FOR v_fan IN SELECT subject FROM queue_entries WHERE event_id = p_event_id AND status = 'admitted' LOOP
    SELECT id INTO v_type FROM ticket_types WHERE event_id = p_event_id AND reserved < capacity ORDER BY random() LIMIT 1;
    v_qty := 1 + floor(random() * random() * 4)::int;   -- mostly 1–2 tickets, sometimes 4
    v_order := NULL;
    IF v_type IS NOT NULL THEN
      BEGIN
        v_order := reserve_tickets(p_event_id, 'sim:' || p_event_id || ':' || v_fan.subject,
                                   jsonb_build_array(jsonb_build_object('ticket_type_id', v_type, 'quantity', v_qty)), 'web');
      EXCEPTION WHEN raise_exception THEN
        v_order := NULL;   -- SOLD_OUT for that type: this fan leaves empty-handed
      END;
    END IF;

    IF v_order IS NOT NULL THEN
      IF random() * 100 < v_run.fail_pct THEN
        -- Card declined: the hold ends and the stock goes back on sale.
        UPDATE orders SET expires_at = now() - interval '1 second' WHERE id = v_order;
        v_fail := v_fail + 1;
        v_back := v_back + v_qty;
      ELSE
        PERFORM set_order_details(v_order, replace(v_fan.subject, ':', '-') || '@sim.eps.test',
          jsonb_build_array(jsonb_build_object('ticket_type_id', v_type, 'holder_names',
            (SELECT jsonb_agg('Sim fan ' || v_fan.subject) FROM generate_series(1, v_qty)))));
        PERFORM confirm_payment(v_order, 'sim_' || v_order);
        v_ok := v_ok + 1;
      END IF;
    END IF;
    UPDATE queue_entries SET status = 'done' WHERE event_id = p_event_id AND subject = v_fan.subject;
  END LOOP;

  PERFORM expire_holds();

  UPDATE sim_runs SET ticks = ticks + 1, payments_ok = payments_ok + v_ok, payments_failed = payments_failed + v_fail,
         tickets_returned = tickets_returned + v_back,
         finished = NOT EXISTS (SELECT 1 FROM queue_entries WHERE event_id = p_event_id AND status IN ('waiting', 'admitted'))
   WHERE event_id = p_event_id
  RETURNING finished INTO v_run.finished;
  RETURN v_run.finished;
END $$;

-- Remove a sandbox copy and everything the simulator made for it.
CREATE OR REPLACE FUNCTION delete_sandbox(p_event_id uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (SELECT sandbox FROM events WHERE id = p_event_id) THEN RAISE EXCEPTION 'NOT_SANDBOX'; END IF;
  DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE event_id = p_event_id);
  DELETE FROM tickets WHERE order_id IN (SELECT id FROM orders WHERE event_id = p_event_id);
  DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE event_id = p_event_id);
  DELETE FROM orders WHERE event_id = p_event_id;
  DELETE FROM ticket_types WHERE event_id = p_event_id;
  DELETE FROM saved_charts WHERE event_id = p_event_id;
  DELETE FROM events WHERE id = p_event_id;   -- queue, sim run and saved charts go with it
END $$;

-- Start a rush test: a hidden sandbox copy of an event with p_tickets tickets (split like the
-- real event's types), p_fans fans already in the waiting room, then the sale opens.
-- Each fan also "refreshes" twice: one place per account, so those extra joins are ignored.
CREATE OR REPLACE FUNCTION start_rush(p_source uuid, p_fans integer, p_bots integer, p_fail_pct integer, p_tickets integer)
RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_old uuid;
BEGIN
  IF p_fans NOT BETWEEN 10 AND 50000 OR p_tickets NOT BETWEEN 10 AND 50000 OR p_fail_pct NOT BETWEEN 0 AND 90 OR p_bots NOT BETWEEN 0 AND 500000 THEN
    RAISE EXCEPTION 'BAD_REQUEST';
  END IF;
  -- One rush test per event at a time.
  FOR v_old IN SELECT event_id FROM sim_runs WHERE source_event_id = p_source LOOP PERFORM delete_sandbox(v_old); END LOOP;

  INSERT INTO events (id, organiser_id, name, venue, city, description, category, starts_at, status, currency,
                      allow_transfers, allow_resale, dynamic_pricing, sandbox, queue_enabled, queue_rate, brand_color)
  SELECT v_id, organiser_id, 'Rush test · ' || name, venue, city, 'Simulated on-sale. Not visible to fans.', category, starts_at,
         'announced', currency, false, false, dynamic_pricing, true, true, 1, brand_color
    FROM events WHERE id = p_source AND NOT sandbox;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_EVENT'; END IF;

  IF EXISTS (SELECT 1 FROM ticket_types WHERE event_id = p_source) THEN
    INSERT INTO ticket_types (event_id, name, price_cents, capacity, max_per_order)
    SELECT v_id, name, price_cents, GREATEST(1, round(p_tickets * capacity::numeric / sum(capacity) OVER ()))::int, 4
      FROM ticket_types WHERE event_id = p_source;
  ELSE
    INSERT INTO ticket_types (event_id, name, price_cents, capacity, max_per_order) VALUES (v_id, 'General', 10000, p_tickets, 4);
  END IF;

  -- Every fan is in the waiting room before the sale opens (one place per account, so their
  -- two refreshes each are counted as ignored below). One bulk insert keeps this quick.
  INSERT INTO queue_state (event_id) VALUES (v_id) ON CONFLICT DO NOTHING;
  INSERT INTO queue_entries (event_id, subject) SELECT v_id, 'sim:' || g FROM generate_series(1, p_fans) g;
  PERFORM open_queue(v_id);
  UPDATE events SET status = 'on_sale', onsale_at = now() WHERE id = v_id;

  INSERT INTO sim_runs (event_id, source_event_id, fans, bots, fail_pct, per_tick, joins_ignored)
  VALUES (v_id, p_source, p_fans, p_bots, p_fail_pct, GREATEST(10, ceil(p_fans / 60.0)::int), p_fans * 2);
  RETURN v_id;
END $$;
