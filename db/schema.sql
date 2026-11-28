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
