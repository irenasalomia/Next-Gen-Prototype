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

-- ---------------------------------------------------------------------
-- Festival brands and artists (from public announcements, Nov 2026).
-- Beach, Please! 2027: tickets on sale, line-up and exact dates TBA.
-- NIBIRU 2027: a 74-day season; GALAXIA 15–18 July, STARDUST 13–15 August.
-- Prices are sample prices for the prototype.
-- ---------------------------------------------------------------------
INSERT INTO events (id, organiser_id, name, venue, city, description, category, starts_at, status, currency,
                    allow_transfers, allow_resale, dynamic_pricing, series, date_label, logo_url, brand_color, featured)
VALUES
 ('22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-000000000001', 'Beach, Please! 2027', 'NIBIRU', 'Costinești',
  'Beach, Please! returns to NIBIRU in Costinești in July 2027. Exact dates and the line-up are still to be announced. Prices on this prototype are sample prices.',
  'festival', '2027-07-07 16:00+03', 'on_sale', 'RON', true, true, false, 'beach-please', 'July 2027 · dates to be announced', '/brands/beach-please.png', '#EE43DF', true),
 ('22222222-2222-4222-8222-222222222202', '00000000-0000-4000-8000-000000000001', 'NIBIRU 2027', 'NIBIRU', 'Costinești',
  'A 74-day season of festivals and concerts in Costinești. First festivals confirmed: GALAXIA (15–18 July) and STARDUST (13–15 August).',
  'festival', '2027-07-01 16:00+03', 'announced', 'RON', true, true, false, 'nibiru', 'Summer 2027 · 74-day season', NULL, '#9B7BFF', true),
 ('22222222-2222-4222-8222-222222222203', '00000000-0000-4000-8000-000000000001', 'GALAXIA 2027', 'NIBIRU', 'Costinești',
  'The Latin music festival at NIBIRU. First artist confirmed: Lucenzo.',
  'festival', '2027-07-15 18:00+03', 'announced', 'RON', true, true, false, 'nibiru', '15–18 July 2027', NULL, '#FFB547', false),
 ('22222222-2222-4222-8222-222222222204', '00000000-0000-4000-8000-000000000001', 'STARDUST 2027', 'NIBIRU', 'Costinești',
  'Hits of the 90s and 2000s at NIBIRU, second edition.',
  'festival', '2027-08-13 18:00+03', 'announced', 'RON', true, true, false, 'nibiru', '13–15 August 2027', NULL, '#4FD1FF', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO ticket_types (id, event_id, name, price_cents, capacity, max_per_order)
VALUES
 ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 'General Access · 5 days', 49900, 50000, 6),
 ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', 'VIP · 5 days', 129900, 2000, 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO artists (name, origin, genre, known_for, series, position) VALUES
 ('Irina Rimes',     'ro',   'Pop',     '',                     '{}',               1),
 ('Ian',             'ro',   'Trap',    'Beach, Please! 2026',  '{beach-please}',   2),
 ('Azteca',          'ro',   'Hip-hop', 'Beach, Please! 2026',  '{beach-please}',   3),
 ('Killa Fonic',     'ro',   'Trap',    'Beach, Please! 2026',  '{beach-please}',   4),
 ('Șatra B.E.N.Z.',  'ro',   'Hip-hop', 'Beach, Please! 2026',  '{beach-please}',   5),
 ('Deliric',         'ro',   'Hip-hop', 'Beach, Please! 2026',  '{beach-please}',   6),
 ('B.U.G. Mafia',    'ro',   'Hip-hop', 'Beach, Please! 2026',  '{beach-please}',   7),
 ('INNA',            'ro',   'Pop',     'Beach, Please! 2026',  '{beach-please,nibiru}', 8),
 ('RAVA',            'ro',   'Rap',     'Beach, Please! 2026',  '{beach-please}',   9),
 ('Alex Velea',      'ro',   'Pop',     'Beach, Please! 2026',  '{beach-please}',  10),
 ('Playboi Carti',   'intl', 'Rap',     'Beach, Please! 2026',  '{beach-please}',  21),
 ('Future',          'intl', 'Rap',     'Beach, Please! 2026',  '{beach-please}',  22),
 ('Don Toliver',     'intl', 'Rap',     'Beach, Please! 2026',  '{beach-please}',  23),
 ('Yeat',            'intl', 'Rap',     'Beach, Please! 2026',  '{beach-please}',  24),
 ('Tyla',            'intl', 'Pop',     'Beach, Please! 2026',  '{beach-please}',  25),
 ('Quavo',           'intl', 'Rap',     'Beach, Please! 2026',  '{beach-please}',  26),
 ('Ozuna',           'intl', 'Latin',   'NIBIRU 2026 · GALAXIA', '{nibiru}',        27),
 ('Nicky Jam',       'intl', 'Latin',   'NIBIRU 2026 · GALAXIA', '{nibiru}',        28),
 ('HUGEL',           'intl', 'House',   'NIBIRU 2026 · GALAXIA', '{nibiru}',        29),
 ('Black Coffee',    'intl', 'House',   'NIBIRU 2026 · NEBULA X', '{nibiru}',       30),
 ('Lucenzo',         'intl', 'Latin',   'NIBIRU 2027 · GALAXIA', '{nibiru}',        31),
 ('Robin Thicke',    'intl', 'R&B',     'NIBIRU 2027',          '{nibiru}',        32)
ON CONFLICT (name) DO NOTHING;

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

UPDATE events SET queue_enabled = true, queue_rate = 600 WHERE id = '22222222-2222-4222-8222-222222222203';
