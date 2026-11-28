-- Ticketing prototype: schema + core logic
-- All stock changes go through the functions at the bottom.
-- Each one is a single transaction, so overselling and double-use are impossible
-- no matter how many requests arrive at once.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Tables ----------

CREATE TABLE events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  venue       text NOT NULL,
  starts_at   timestamptz NOT NULL,
  status      text NOT NULL DEFAULT 'draft'
              CHECK (status IN ('draft', 'on_sale', 'closed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ticket_types (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid NOT NULL REFERENCES events(id),
  name           text NOT NULL,
  price_cents    integer NOT NULL CHECK (price_cents >= 0),
  currency       text NOT NULL DEFAULT 'EUR',
  capacity       integer NOT NULL CHECK (capacity >= 0),
  reserved       integer NOT NULL DEFAULT 0,          -- held + sold
  max_per_order  integer NOT NULL DEFAULT 6 CHECK (max_per_order > 0),
  -- Last line of defence: the database itself refuses to oversell.
  CONSTRAINT no_oversell CHECK (reserved >= 0 AND reserved <= capacity)
);

CREATE TABLE orders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id           uuid NOT NULL REFERENCES events(id),
  email              text NOT NULL,
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'paid', 'expired', 'refunded')),
  total_cents        integer NOT NULL,
  currency           text NOT NULL,
  idempotency_key    text NOT NULL UNIQUE,              -- double-click = same order
  stripe_session_id  text UNIQUE,
  checkout_url       text,                              -- reused if the buyer retries
  expires_at         timestamptz NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  paid_at            timestamptz
);
CREATE INDEX orders_pending_expiry ON orders (expires_at) WHERE status = 'pending';

CREATE TABLE order_items (
  order_id          uuid NOT NULL REFERENCES orders(id),
  ticket_type_id    uuid NOT NULL REFERENCES ticket_types(id),
  quantity          integer NOT NULL CHECK (quantity > 0),
  unit_price_cents  integer NOT NULL,                   -- price frozen at purchase
  holder_names      text[] NOT NULL,                    -- nominal tickets
  PRIMARY KEY (order_id, ticket_type_id),
  CHECK (cardinality(holder_names) = quantity)
);

CREATE TABLE tickets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id),
  ticket_type_id  uuid NOT NULL REFERENCES ticket_types(id),
  holder_name     text NOT NULL,
  status          text NOT NULL DEFAULT 'valid'
                  CHECK (status IN ('valid', 'used', 'void')),
  issued_at       timestamptz NOT NULL DEFAULT now(),
  used_at         timestamptz
);

-- Every Stripe webhook is recorded once; a replayed webhook does nothing.
CREATE TABLE payment_events (
  stripe_event_id  text PRIMARY KEY,
  type             text NOT NULL,
  order_id         uuid REFERENCES orders(id),
  received_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------- Core functions ----------

-- 1. Reserve: take stock and create a 10-minute hold, or fail with SOLD_OUT.
--    p_items: [{"ticket_type_id": "...", "quantity": 2, "holder_names": ["Ana", "Mihai"]}]
CREATE OR REPLACE FUNCTION reserve_tickets(
  p_event_id uuid,
  p_email text,
  p_idempotency_key text,
  p_items jsonb,
  p_hold interval DEFAULT interval '10 minutes'
) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE
  v_order_id uuid;
  v_item jsonb;
  v_type ticket_types%ROWTYPE;
  v_qty integer;
  v_names text[];
  v_total integer := 0;
  v_currency text;
BEGIN
  -- Same key seen before? Return that order instead of making a second hold.
  SELECT id INTO v_order_id FROM orders WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_order_id; END IF;

  IF NOT EXISTS (SELECT 1 FROM events WHERE id = p_event_id AND status = 'on_sale') THEN
    RAISE EXCEPTION 'NOT_ON_SALE';
  END IF;

  v_order_id := gen_random_uuid();

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    v_names := ARRAY(SELECT jsonb_array_elements_text(v_item->'holder_names'));

    IF v_qty IS NULL OR v_qty <= 0 OR cardinality(v_names) <> v_qty THEN
      RAISE EXCEPTION 'BAD_REQUEST';
    END IF;

    -- THE statement that prevents overselling: check and take in one step.
    UPDATE ticket_types
       SET reserved = reserved + v_qty
     WHERE id = (v_item->>'ticket_type_id')::uuid
       AND event_id = p_event_id
       AND v_qty <= max_per_order
       AND reserved + v_qty <= capacity
    RETURNING * INTO v_type;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'SOLD_OUT';   -- whole transaction rolls back
    END IF;

    v_total := v_total + v_qty * v_type.price_cents;
    v_currency := v_type.currency;

    -- Insert the order row the first time round (items need it to exist).
    INSERT INTO orders (id, event_id, email, total_cents, currency, idempotency_key, expires_at)
    VALUES (v_order_id, p_event_id, p_email, 0, v_currency, p_idempotency_key, now() + p_hold)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price_cents, holder_names)
    VALUES (v_order_id, v_type.id, v_qty, v_type.price_cents, v_names);
  END LOOP;

  IF v_currency IS NULL THEN RAISE EXCEPTION 'BAD_REQUEST'; END IF;

  UPDATE orders SET total_cents = v_total WHERE id = v_order_id;
  RETURN v_order_id;
EXCEPTION
  -- Two identical requests at the same instant: the second one waits, loses the
  -- unique-key race, has its stock change rolled back, and returns the winner's order.
  WHEN unique_violation THEN
    SELECT id INTO v_order_id FROM orders WHERE idempotency_key = p_idempotency_key;
    IF v_order_id IS NULL THEN RAISE; END IF;
    RETURN v_order_id;
END $$;

-- 2. Expire: return stock from unpaid holds past their deadline. Run every minute.
--    SKIP LOCKED lets several workers run safely side by side.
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
  RETURN v_count;
END $$;

-- 3. Confirm: called only from the verified Stripe webhook.
--    Returns 'paid', 'duplicate', or 'refund_needed' (paid after hold expired, stock gone).
CREATE OR REPLACE FUNCTION confirm_payment(p_order_id uuid, p_stripe_event_id text)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_item order_items%ROWTYPE;
  v_name text;
BEGIN
  -- Webhook replay protection.
  INSERT INTO payment_events (stripe_event_id, type, order_id)
  VALUES (p_stripe_event_id, 'checkout.session.completed', p_order_id)
  ON CONFLICT (stripe_event_id) DO NOTHING;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;

  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_ORDER'; END IF;
  IF v_order.status = 'paid' THEN RETURN 'duplicate'; END IF;

  -- Late payment: the hold expired, so try to take the stock again.
  IF v_order.status = 'expired' THEN
    FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id LOOP
      UPDATE ticket_types SET reserved = reserved + v_item.quantity
       WHERE id = v_item.ticket_type_id AND reserved + v_item.quantity <= capacity;
      IF NOT FOUND THEN
        -- Undo any items re-reserved in this loop by raising; caller refunds.
        RAISE EXCEPTION 'REFUND_NEEDED';
      END IF;
    END LOOP;
  END IF;

  UPDATE orders SET status = 'paid', paid_at = now() WHERE id = p_order_id;

  -- One ticket per person, with their name on it.
  FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id LOOP
    FOREACH v_name IN ARRAY v_item.holder_names LOOP
      INSERT INTO tickets (order_id, ticket_type_id, holder_name)
      VALUES (p_order_id, v_item.ticket_type_id, v_name);
    END LOOP;
  END LOOP;

  RETURN 'paid';
EXCEPTION
  WHEN raise_exception THEN
    IF SQLERRM = 'REFUND_NEEDED' THEN
      -- Everything above rolled back (including payment_events), so record the event
      -- and mark the order for refund in a fresh step.
      INSERT INTO payment_events (stripe_event_id, type, order_id)
      VALUES (p_stripe_event_id, 'checkout.session.completed', p_order_id)
      ON CONFLICT DO NOTHING;
      UPDATE orders SET status = 'refunded' WHERE id = p_order_id;
      RETURN 'refund_needed';
    END IF;
    RAISE;
END $$;

-- 3b. Link a Stripe Checkout session to a still-pending order (first one wins).
CREATE OR REPLACE FUNCTION attach_checkout(p_order_id uuid, p_session_id text, p_url text)
RETURNS boolean
LANGUAGE sql AS $$
  UPDATE orders SET stripe_session_id = p_session_id, checkout_url = p_url
   WHERE id = p_order_id AND status = 'pending' AND stripe_session_id IS NULL
  RETURNING true;
$$;

-- 4. Scan: valid once, then "already used". Signature is checked in the app first.
--    With p_event_id set, a ticket for a different event is refused and left unused.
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
  RETURN COALESCE(CASE v_status WHEN 'used' THEN 'already_used' ELSE v_status END, 'unknown');
END $$;

-- Health check used by tests: reserved must equal sold tickets + active holds.
CREATE OR REPLACE VIEW stock_check AS
SELECT t.id, t.name, t.capacity, t.reserved,
       COALESCE(sum(oi.quantity) FILTER (WHERE o.status IN ('pending', 'paid')), 0)::int AS held_or_sold,
       t.reserved = COALESCE(sum(oi.quantity) FILTER (WHERE o.status IN ('pending', 'paid')), 0) AS consistent
  FROM ticket_types t
  LEFT JOIN order_items oi ON oi.ticket_type_id = t.id
  LEFT JOIN orders o ON o.id = oi.order_id
 GROUP BY t.id;
