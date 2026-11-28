-- Demo data (fictional). Fixed IDs keep links stable.
-- Demo organiser: sign in at /login as organiser@example.com and pick "I'm an organiser".
INSERT INTO users (id, email, name, is_organiser, organiser_verified_at) VALUES
  ('00000000-0000-4000-8000-000000000001', 'organiser@example.com', 'Demo Organiser', true, now());

-- A demo organiser code for reviewers (50 uses). Issue real ones per organiser with max_uses = 1.
INSERT INTO organiser_codes (code, note, max_uses) VALUES ('EPS-DEMO-2026', 'Demo code for reviewers', 50);

INSERT INTO events (id, organiser_id, name, venue, city, description, category, starts_at, status, currency,
                    allow_transfers, allow_resale, dynamic_pricing) VALUES
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-000000000001',
   'Seaside Sound Festival 2027', 'Costinești Beach', 'Costinești',
   'Five days and five nights of music on the Black Sea coast. Wake up by the water, catch sets until sunrise, and do it all again tomorrow.',
   'festival', '2027-07-07 16:00+03', 'on_sale', 'EUR', true, true, false),
  ('11111111-1111-4111-8111-111111111112', '00000000-0000-4000-8000-000000000001',
   'Night Tide: techno by the sea', 'Nibiru Arena', 'Costinești',
   'Three nights of techno on the beach. Prices step up as each ticket type sells.',
   'festival', '2027-07-24 22:00+03', 'on_sale', 'EUR', true, false, true),
  ('11111111-1111-4111-8111-111111111113', '00000000-0000-4000-8000-000000000001',
   'Laugh Out Loud: stand-up night', 'Club Control', 'Bucharest',
   'Five comedians, one night, no phones on the tables.',
   'comedy', '2027-08-02 20:00+03', 'on_sale', 'RON', true, false, false),
  ('11111111-1111-4111-8111-111111111114', '00000000-0000-4000-8000-000000000001',
   'Indie Garden Sessions', 'Botanical Garden', 'Cluj-Napoca',
   'Acoustic sets among the trees, from sunset.',
   'concert', '2027-08-15 19:00+03', 'on_sale', 'EUR', true, true, false),
  ('11111111-1111-4111-8111-111111111115', '00000000-0000-4000-8000-000000000001',
   'Sunday Family Day', 'Nibiru Promenade', 'Costinești',
   'Games, workshops and music for all ages. Free entry, but every guest needs a ticket.',
   'family', '2027-08-22 10:00+03', 'on_sale', 'RON', false, false, false);

INSERT INTO ticket_types (id, event_id, name, price_cents, capacity, max_per_order) VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'General Access · 5 days', 18000, 1000, 6),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'VIP · 5 days',            35000,  100, 4),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', 'Ultra VIP · 5 days',      60000,   10, 2),
  ('22222222-2222-4222-8222-222222222211', '11111111-1111-4111-8111-111111111112', '3-night pass',             4500,  400, 6),
  ('22222222-2222-4222-8222-222222222221', '11111111-1111-4111-8111-111111111113', 'Standard seat',            8900,  250, 6),
  ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111113', 'Front row',               14900,   20, 2),
  ('22222222-2222-4222-8222-222222222231', '11111111-1111-4111-8111-111111111114', 'Garden ticket',            2500,  300, 6),
  ('22222222-2222-4222-8222-222222222241', '11111111-1111-4111-8111-111111111115', 'Free entry',                  0,  800, 6);

-- Stock crowd photos (free under the Unsplash License) until organisers upload their own.
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111111';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111112';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1543980932-b5fc649a8000?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111113';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111114';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1472653816316-3ad6f10a6592?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111115';
