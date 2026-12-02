-- Update 5: ticket drops with a countdown, friends. Run once in the Neon SQL Editor. Safe to run more than once.

ALTER TABLE events ADD COLUMN IF NOT EXISTS onsale_at timestamptz;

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

-- GALAXIA 2027 goes on sale tomorrow at 10:00 Bucharest time: the ticket drop with a countdown.
-- (Change the time from the organiser dashboard before a demo.)
INSERT INTO ticket_types (id, event_id, name, price_cents, capacity, max_per_order)
VALUES
 ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203', 'Day pass', 19900, 8000, 6),
 ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222203', '4-day pass', 54900, 12000, 6)
ON CONFLICT (id) DO NOTHING;
UPDATE events SET status = 'announced',
       onsale_at = ((date_trunc('day', now() AT TIME ZONE 'Europe/Bucharest') + interval '1 day 10 hours') AT TIME ZONE 'Europe/Bucharest')
 WHERE id = '22222222-2222-4222-8222-222222222203';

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

-- GALAXIA's ticket drop uses the queue: 600 fans a minute.
UPDATE events SET queue_enabled = true, queue_rate = 600 WHERE id = '22222222-2222-4222-8222-222222222203';
