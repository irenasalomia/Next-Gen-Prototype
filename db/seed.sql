-- Demo data: one festival on sale with three ticket types.
-- Fixed IDs so links in the README and demo script stay the same.
INSERT INTO events (id, name, venue, starts_at, status) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Seaside Sound Festival 2027', 'Costinești Beach, Romania',
   '2027-07-07 16:00+03', 'on_sale');

INSERT INTO ticket_types (id, event_id, name, price_cents, currency, capacity, max_per_order) VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'General Access · 5 days', 18000, 'EUR', 1000, 6),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'VIP · 5 days',            35000, 'EUR',  100, 4),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', 'Ultra VIP · 5 days',      60000, 'EUR',   10, 2);
