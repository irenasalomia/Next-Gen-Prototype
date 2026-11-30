-- Demo friends for the video: four friends with plans, so "Friends going soon", stories,
-- "Andrei got 2 tickets" and "Ioana is waiting" all show real data.
-- 1) Put the email you sign in with as a fan below.  2) Run it in the Neon SQL Editor.
-- Safe to run again: it removes the previous demo friends first. They use @demo.eps.test addresses.

DO $$
DECLARE
  my_email text := 'irena.salomiaf@gmail.com';      -- ← your fan account
  me uuid;
  maria uuid; andrei uuid; ioana uuid; vlad uuid;
  bp_ga uuid := '33333333-3333-4333-8333-333333333301';   -- Beach, Please! 2027 · General Access
  bp uuid := '22222222-2222-4222-8222-222222222201';
  o uuid;
BEGIN
  SELECT id INTO me FROM users WHERE email = lower(my_email) AND NOT is_organiser;
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in once as a fan with % first, then run this again.', my_email; END IF;

  -- Remove earlier demo data (their tickets give the stock back).
  UPDATE ticket_types t SET reserved = reserved - x.n
    FROM (SELECT oi.ticket_type_id, sum(oi.quantity)::int AS n FROM order_items oi JOIN orders od ON od.id = oi.order_id
           WHERE od.email LIKE '%@demo.eps.test' AND od.status = 'paid' GROUP BY 1) x
   WHERE t.id = x.ticket_type_id;
  DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE email LIKE '%@demo.eps.test');
  DELETE FROM tickets WHERE order_id IN (SELECT id FROM orders WHERE email LIKE '%@demo.eps.test');
  DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE email LIKE '%@demo.eps.test');
  DELETE FROM orders WHERE email LIKE '%@demo.eps.test';
  DELETE FROM users WHERE email LIKE '%@demo.eps.test';

  INSERT INTO users (email, name, onboarded_at) VALUES ('maria@demo.eps.test', 'Maria Popescu', now()) RETURNING id INTO maria;
  INSERT INTO users (email, name, onboarded_at) VALUES ('andrei@demo.eps.test', 'Andrei Ionescu', now()) RETURNING id INTO andrei;
  INSERT INTO users (email, name, onboarded_at) VALUES ('ioana@demo.eps.test', 'Ioana Marin', now()) RETURNING id INTO ioana;
  INSERT INTO users (email, name, onboarded_at) VALUES ('vlad@demo.eps.test', 'Vlad Stan', now()) RETURNING id INTO vlad;

  -- Maria, Andrei and Ioana are your friends; Vlad has sent you a request.
  INSERT INTO friendships (requester_id, addressee_id, status, accepted_at) VALUES
    (maria, me, 'accepted', now()), (me, andrei, 'accepted', now()), (ioana, me, 'accepted', now());
  INSERT INTO friendships (requester_id, addressee_id) VALUES (vlad, me);

  -- Andrei got 2 tickets 2 hours ago, Maria got 1 yesterday.
  INSERT INTO orders (event_id, email, status, total_cents, currency, idempotency_key, expires_at, paid_at, created_at)
  VALUES (bp, 'andrei@demo.eps.test', 'paid', 99800, 'RON', 'demo-andrei', now(), now() - interval '2 hours', now() - interval '2 hours') RETURNING id INTO o;
  INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price_cents, holder_names) VALUES (o, bp_ga, 2, 49900, ARRAY['Andrei Ionescu', 'Andrei Ionescu']);
  INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents, issued_at) VALUES
    (o, bp_ga, 'Andrei Ionescu', 'andrei@demo.eps.test', 49900, now() - interval '2 hours'),
    (o, bp_ga, 'Andrei Ionescu', 'andrei@demo.eps.test', 49900, now() - interval '2 hours');

  INSERT INTO orders (event_id, email, status, total_cents, currency, idempotency_key, expires_at, paid_at, created_at)
  VALUES (bp, 'maria@demo.eps.test', 'paid', 49900, 'RON', 'demo-maria', now(), now() - interval '1 day', now() - interval '1 day') RETURNING id INTO o;
  INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price_cents, holder_names) VALUES (o, bp_ga, 1, 49900, ARRAY['Maria Popescu']);
  INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents, issued_at) VALUES
    (o, bp_ga, 'Maria Popescu', 'maria@demo.eps.test', 49900, now() - interval '1 day');

  UPDATE ticket_types SET reserved = reserved + 3 WHERE id = bp_ga;

  -- Ioana is waiting for GALAXIA; Maria liked NIBIRU; Ioana liked STARDUST.
  INSERT INTO event_alerts (user_id, event_id) VALUES (ioana, '22222222-2222-4222-8222-222222222203') ON CONFLICT DO NOTHING;
  INSERT INTO event_likes (user_id, event_id) VALUES
    (maria, '22222222-2222-4222-8222-222222222202'), (ioana, '22222222-2222-4222-8222-222222222204'), (andrei, bp)
  ON CONFLICT DO NOTHING;
END $$;
