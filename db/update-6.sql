-- Update 6: the rush simulator starts in about a second instead of 15+ (fixes timeouts on Vercel).
-- Safe to run more than once.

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
