-- Creates (or resets) the load-test event: 100 tickets, no orders.
-- Run before each race test:  psql "$DATABASE_URL" -f load/setup.sql
-- It must be 'on_sale' for reservations to work, so it shows on the home page during
-- the test. load/teardown.sql sets it back to 'draft' (hidden) afterwards.
BEGIN;
INSERT INTO events (id, name, venue, starts_at, status) VALUES
  ('99999999-9999-4999-8999-999999999999', 'Load Test Arena', 'k6', now() + interval '1 year', 'on_sale')
ON CONFLICT (id) DO UPDATE SET status = 'on_sale';

INSERT INTO ticket_types (id, event_id, name, price_cents, currency, capacity, max_per_order) VALUES
  ('99999999-9999-4999-8999-999999999901', '99999999-9999-4999-8999-999999999999', 'Race ticket', 100, 'EUR', 100, 1)
ON CONFLICT (id) DO NOTHING;

-- Clear previous runs (tickets are never issued for load-test orders).
DELETE FROM order_items WHERE ticket_type_id = '99999999-9999-4999-8999-999999999901';
DELETE FROM orders WHERE event_id = '99999999-9999-4999-8999-999999999999';
UPDATE ticket_types SET reserved = 0, capacity = 100 WHERE id = '99999999-9999-4999-8999-999999999901';
COMMIT;
