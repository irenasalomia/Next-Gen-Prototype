-- Artist photos for the bubbles on the feed and the sign-up picker.
-- Use official press photos you have the right to use (from the festival's or the artist's
-- press kit). Paste each image address (it must start with https://) between the quotes,
-- then run this in the Neon SQL Editor. Leave a line as it is to keep the silhouette.

UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Irina Rimes';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Ian';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Azteca';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Killa Fonic';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Șatra B.E.N.Z.';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Deliric';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'B.U.G. Mafia';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'INNA';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'RAVA';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Alex Velea';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Playboi Carti';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Future';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Don Toliver';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Yeat';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Tyla';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Quavo';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Ozuna';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Nicky Jam';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'HUGEL';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Black Coffee';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Lucenzo';
UPDATE artists SET photo_url = NULLIF('', '') WHERE name = 'Robin Thicke';

-- Example:
-- UPDATE artists SET photo_url = 'https://example.com/press/ian.jpg' WHERE name = 'Ian';
