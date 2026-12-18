CREATE TABLE theaters (
  id INTEGER PRIMARY KEY,
  osm_id INTEGER NOT NULL UNIQUE,
  name TEXT,
  brand TEXT,
  operator TEXT,
  street TEXT,
  city TEXT,
  state TEXT,
  postcode TEXT,
  country TEXT,
  lat REAL,
  lon REAL,
  website TEXT,
  screens_count INTEGER,
  screens_count_source TEXT
);
CREATE INDEX theaters_city ON theaters (city);

CREATE TABLE screens (
  id INTEGER PRIMARY KEY,
  theater_id INTEGER NOT NULL REFERENCES theaters (id) ON DELETE CASCADE,
  screen_number INTEGER NOT NULL,
  name TEXT,
  is_imax INTEGER,
  layout_json TEXT,
  best_seat TEXT,
  notes TEXT
);
CREATE INDEX screens_theater ON screens (theater_id);

CREATE TABLE best_seat_suggestions (
  id INTEGER PRIMARY KEY,
  screen_id INTEGER NOT NULL REFERENCES screens (id) ON DELETE CASCADE,
  suggested_seat TEXT NOT NULL,
  user_notes TEXT,
  timestamp TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX suggestions_screen ON best_seat_suggestions (screen_id, timestamp);
