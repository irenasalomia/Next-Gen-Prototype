-- Run once in Neon's SQL Editor to update a database created before this version.
-- Adds stock event photos. Safe to run more than once.
ALTER TABLE events ADD COLUMN IF NOT EXISTS cover_url text;
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111111';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111112';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1543980932-b5fc649a8000?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111113';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111114';
UPDATE events SET cover_url = 'https://images.unsplash.com/photo-1472653816316-3ad6f10a6592?auto=format&fit=crop&w=1600&q=70' WHERE id = '11111111-1111-4111-8111-111111111115';
