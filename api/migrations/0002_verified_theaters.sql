-- Add verification provenance, amenities, and nationwide query indexes.
ALTER TABLE theaters ADD COLUMN external_id TEXT;
ALTER TABLE theaters ADD COLUMN verification_status TEXT;
ALTER TABLE theaters ADD COLUMN verified_at TEXT;
ALTER TABLE theaters ADD COLUMN fandango_url TEXT;
ALTER TABLE theaters ADD COLUMN ct_url TEXT;
ALTER TABLE theaters ADD COLUMN amenities_json TEXT;

CREATE INDEX IF NOT EXISTS theaters_state_city ON theaters (state, city);
CREATE INDEX IF NOT EXISTS theaters_name ON theaters (name);
CREATE INDEX IF NOT EXISTS theaters_external_id ON theaters (external_id);
CREATE INDEX IF NOT EXISTS theaters_verified ON theaters (verification_status);
