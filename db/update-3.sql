-- Run once in Neon's SQL Editor (after update-2.sql). Safe to run more than once.
-- Adds organiser verification codes.
ALTER TABLE users ADD COLUMN IF NOT EXISTS organiser_verified_at timestamptz;
UPDATE users SET organiser_verified_at = now() WHERE is_organiser AND organiser_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS organiser_codes (
  code        text PRIMARY KEY CHECK (code = upper(code)),
  note        text NOT NULL DEFAULT '',
  max_uses    integer NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count  integer NOT NULL DEFAULT 0 CHECK (used_count <= max_uses),
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION redeem_organiser_code(p_user_id uuid, p_code text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user_id AND is_organiser AND organiser_verified_at IS NOT NULL) THEN
    RETURN true;
  END IF;
  UPDATE organiser_codes SET used_count = used_count + 1
   WHERE code = upper(trim(p_code)) AND used_count < max_uses AND (expires_at IS NULL OR expires_at > now());
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE users SET organiser_verified_at = now() WHERE id = p_user_id AND is_organiser;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ORGANISER'; END IF;
  RETURN true;
END $$;

INSERT INTO organiser_codes (code, note, max_uses) VALUES ('EPS-DEMO-2026', 'Demo code for reviewers', 50)
ON CONFLICT (code) DO NOTHING;
