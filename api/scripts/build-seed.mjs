// Builds seed.sql for D1 from OpenStreetMap cinemas near the areas below.
// Replaces the old load_theaters.py + Supabase flow.
//
//   node scripts/build-seed.mjs                 # fetch from Overpass (one query per state)
//   node scripts/build-seed.mjs cinemas.json    # or use extract-cinemas.py output
//   npx wrangler d1 execute where2sit --remote --file seed.sql
import { readFileSync, writeFileSync } from "node:fs";

// [name, state, lat, lon, radius km]
const AREAS = [
  // Seattle area
  ["Seattle", "WA", 47.6062, -122.3321, 10], ["Bellevue", "WA", 47.6101, -122.2015, 6],
  ["Redmond", "WA", 47.674, -122.1215, 6], ["Kirkland", "WA", 47.6769, -122.206, 5],
  ["Bothell", "WA", 47.7601, -122.2054, 5],
  // Boston area
  ["Boston", "MA", 42.3601, -71.0589, 6], ["Cambridge", "MA", 42.3736, -71.1097, 3],
  ["Somerville", "MA", 42.3876, -71.0995, 3], ["Brookline", "MA", 42.3318, -71.1212, 3],
  // Bay Area
  ["San Francisco", "CA", 37.7749, -122.4194, 8], ["San Jose", "CA", 37.3382, -121.8863, 12],
  ["Oakland", "CA", 37.8044, -122.2712, 7], ["San Mateo", "CA", 37.563, -122.3255, 5],
  ["Redwood City", "CA", 37.4852, -122.2364, 5], ["Palo Alto", "CA", 37.4419, -122.143, 5],
  // Philadelphia area
  ["Philadelphia", "PA", 39.9526, -75.1652, 12], ["West Chester", "PA", 39.9607, -75.6055, 5],
  ["Exton", "PA", 40.029, -75.6207, 5], ["Malvern", "PA", 40.0362, -75.5138, 4],
  ["Wayne", "PA", 40.044, -75.3877, 4], ["Bala Cynwyd", "PA", 40.0076, -75.2341, 3],
  ["Langhorne", "PA", 40.1746, -74.9227, 5], ["Bensalem", "PA", 40.1046, -74.9518, 5],
];

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function overpassState(state) {
  const q = `[out:json][timeout:180];
area["ISO3166-2"="US-${state}"]->.s;
nwr["amenity"="cinema"](area.s);
out center tags;`;
  for (let attempt = 0; attempt < 9; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": "where2sit-seed/1.0" },
        body: new URLSearchParams({ data: q }),
      });
      const text = await res.text();
      if (res.ok && text.startsWith("{")) {
        return JSON.parse(text).elements.map((el) => ({
          type: el.type, id: el.id, state, tags: el.tags ?? {},
          lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon,
        }));
      }
      console.error(`  ${url} -> ${res.status}, retrying`);
    } catch (e) {
      console.error(`  ${url} -> ${e.message}, retrying`);
    }
    await sleep(10000 * (attempt + 1));
  }
  throw new Error(`Overpass unavailable for ${state}`);
}

function km(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

function nearestArea(el) {
  let best = null;
  for (const a of AREAS) {
    if (a[1] !== el.state) continue;
    const ratio = km(el.lat, el.lon, a[2], a[3]) / a[4];
    if (ratio <= 1 && (!best || ratio < best.ratio)) best = { area: a, ratio };
  }
  return best?.area;
}

function screensFrom(tags) {
  const tagged = parseInt(tags.screen, 10);
  if (Number.isInteger(tagged) && tagged > 0) return [tagged, "osm_tag"];
  const m = (tags.name ?? "").match(/\b(\d{1,2})\b(?!\+)/); // skip "21+"
  if (m && parseInt(m[1], 10) > 0) return [parseInt(m[1], 10), "name_parse"];
  return [null, null];
}

let elements;
if (process.argv[2]) {
  elements = JSON.parse(readFileSync(process.argv[2], "utf8"));
} else {
  elements = [];
  for (const state of [...new Set(AREAS.map((a) => a[1]))]) {
    const els = await overpassState(state);
    console.log(`${state}: ${els.length} cinemas statewide`);
    elements.push(...els);
    await sleep(3000);
  }
}

const theaters = [];
const seen = new Set();
for (const el of elements) {
  if (el.lat == null || el.lon == null || !el.tags?.name || seen.has(el.id)) continue;
  const area = nearestArea(el);
  if (!area) continue;
  seen.add(el.id);
  const t = el.tags;
  const [screens_count, screens_count_source] = screensFrom(t);
  theaters.push({
    osm_id: el.id,
    name: t.name ?? null,
    brand: t.brand ?? null,
    operator: t.operator ?? null,
    street: t["addr:street"] ? [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") : null,
    city: t["addr:city"] ?? area[0],
    state: t["addr:state"] ?? area[1],
    postcode: t["addr:postcode"] ?? null,
    country: t["addr:country"] ?? "US",
    lat: el.lat,
    lon: el.lon,
    website: t.website ?? null,
    screens_count,
    screens_count_source,
  });
}
theaters.sort((a, b) => (a.city + a.name).localeCompare(b.city + b.name));

const sql = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

const lines = [
  "-- Generated by scripts/build-seed.mjs. WARNING: wipes all theaters, screens AND user seat suggestions.",
  "DELETE FROM best_seat_suggestions;", "DELETE FROM screens;", "DELETE FROM theaters;"];
let screenId = 0;
theaters.forEach((t, i) => {
  const theaterId = i + 1;
  lines.push(
    `INSERT INTO theaters (id, osm_id, name, brand, operator, street, city, state, postcode, country, lat, lon, website, screens_count, screens_count_source) VALUES (${[
      theaterId, t.osm_id, t.name, t.brand, t.operator, t.street, t.city, t.state, t.postcode, t.country, t.lat, t.lon, t.website, t.screens_count, t.screens_count_source,
    ].map(sql).join(", ")});`
  );
  for (let n = 1; n <= (t.screens_count ?? 0); n++) {
    screenId++;
    lines.push(`INSERT INTO screens (id, theater_id, screen_number, name) VALUES (${screenId}, ${theaterId}, ${n}, 'Screen ${n}');`);
  }
});

writeFileSync(new URL("../seed.sql", import.meta.url), lines.join("\n") + "\n");
const withScreens = theaters.filter((t) => t.screens_count).length;
console.log(`Wrote seed.sql: ${theaters.length} theaters (${withScreens} with a screen count), ${screenId} screens`);
