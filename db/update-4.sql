-- Update 4: personalised feed, artists, likes, on-sale alerts, ratings, profile photos, festival brands.
-- Run once in the Neon SQL Editor. Safe to run more than once.

ALTER TABLE users  ADD COLUMN IF NOT EXISTS onboarded_at timestamptz;
UPDATE users SET onboarded_at = now() WHERE onboarded_at IS NULL;   -- existing fans aren't sent through sign-up again

ALTER TABLE events ADD COLUMN IF NOT EXISTS series text CHECK (series IS NULL OR series ~ '^[a-z0-9-]{1,40}$');
ALTER TABLE events ADD COLUMN IF NOT EXISTS date_label text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^/brands/[a-z0-9-]+\.(png|svg|webp)$');
ALTER TABLE events ADD COLUMN IF NOT EXISTS brand_color text CHECK (brand_color IS NULL OR brand_color ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE events ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_status_check;
ALTER TABLE events ADD CONSTRAINT events_status_check CHECK (status IN ('draft', 'announced', 'on_sale', 'closed'));

CREATE TABLE IF NOT EXISTS artists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE,
  origin text NOT NULL CHECK (origin IN ('ro', 'intl')), genre text NOT NULL DEFAULT '', known_for text NOT NULL DEFAULT '',
  series text[] NOT NULL DEFAULT '{}', photo_url text CHECK (photo_url IS NULL OR photo_url LIKE 'https://%'), position integer NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS user_artists (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, artist_id));
CREATE TABLE IF NOT EXISTS user_series (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, series text NOT NULL CHECK (series ~ '^[a-z0-9-]{1,40}$'),
  PRIMARY KEY (user_id, series));
CREATE TABLE IF NOT EXISTS event_likes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, event_id));
CREATE INDEX IF NOT EXISTS event_likes_event ON event_likes (event_id);
CREATE TABLE IF NOT EXISTS event_alerts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), notified_at timestamptz, PRIMARY KEY (user_id, event_id));
CREATE TABLE IF NOT EXISTS event_ratings (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, event_id));
CREATE TABLE IF NOT EXISTS user_photos (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data bytea NOT NULL CHECK (octet_length(data) <= 2 * 1024 * 1024), updated_at timestamptz NOT NULL DEFAULT now());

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

-- The organiser account that owns the festival events (created if it isn't there yet).
INSERT INTO users (id, email, name, is_organiser, organiser_verified_at, onboarded_at)
VALUES ('00000000-0000-4000-8000-000000000001', 'organiser@example.com', 'Demo Organiser', true, now(), now())
ON CONFLICT DO NOTHING;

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
