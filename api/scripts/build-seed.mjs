// Pulls cinemas from OpenStreetMap (Overpass) for the areas below and writes
// seed.sql for D1. Replaces the old load_theaters.py + Supabase flow.
//
//   node scripts/build-seed.mjs            -> writes seed.sql
//   npx wrangler d1 execute where2sit --remote --file seed.sql
import { writeFileSync } from "node:fs";

const AREAS = [
  // Seattle area
  ["Seattle", "WA"], ["Bellevue", "WA"], ["Redmond", "WA"], ["Kirkland", "WA"], ["Bothell", "WA"],
  // Boston area
  ["Boston", "MA"], ["Cambridge", "MA"], ["Somerville", "MA"], ["Brookline", "MA"],
  // Bay Area
  ["San Francisco", "CA"], ["San Jose", "CA"], ["Oakland", "CA"], ["San Mateo", "CA"],
  ["Redwood City", "CA"], ["Palo Alto", "CA"],
  // Philadelphia area
  ["Philadelphia", "PA"], ["West Chester", "PA"], ["Exton", "PA"], ["Malvern", "PA"],
  ["Wayne", "PA"], ["Bala Cynwyd", "PA"], ["Langhorne", "PA"], ["Bensalem", "PA"],
];

// Bensalem has no usable boundary in OSM; the old script searched 5km around it.
const AROUND = { Bensalem: [40.1251, -74.9545] };

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function query(name, state) {
  if (AROUND[name]) {
    const [lat, lon] = AROUND[name];
    return `[out:json][timeout:90];
nwr["amenity"="cinema"](around:5000,${lat},${lon});
out center tags;`;
  }
  // Scope the boundary to the right state so "Wayne" or "Cambridge" don't
  // pick up towns of the same name elsewhere.
  return `[out:json][timeout:90];
area["ISO3166-2"="US-${state}"]->.state;
rel(area.state)["boundary"~"administrative|census"]["name"="${name}"]->.r;
.r map_to_area->.searchArea;
nwr["amenity"="cinema"](area.searchArea);
out center tags;`;
}

async function overpass(q) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": "where2sit-seed/1.0", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: q }),
      });
      if (res.ok) return (await res.json()).elements ?? [];
      console.error(`  ${url} -> ${res.status}, retrying`);
    } catch (e) {
      console.error(`  ${url} -> ${e.message}, retrying`);
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error("Overpass unavailable");
}

function screensFrom(tags) {
  const tagged = parseInt(tags.screen, 10);
  if (Number.isInteger(tagged) && tagged > 0) return [tagged, "osm_tag"];
  const m = (tags.name ?? "").match(/\b(\d{1,2})\b/);
  if (m && parseInt(m[1], 10) > 0) return [parseInt(m[1], 10), "name_parse"];
  return [null, null];
}

const theaters = new Map(); // osm_id -> row (later areas win, like the old upsert)
for (const [name, state] of AREAS) {
  const elements = await overpass(query(name, state));
  console.log(`${name}, ${state}: ${elements.length} cinemas`);
  for (const el of elements) {
    const t = el.tags ?? {};
    const [screens_count, screens_count_source] = screensFrom(t);
    const prev = theaters.get(el.id);
    theaters.set(el.id, {
      osm_id: el.id,
      name: t.name ?? null,
      brand: t.brand ?? null,
      operator: t.operator ?? null,
      street: t["addr:street"] ? [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") : null,
      city: t["addr:city"] ?? name,
      state: t["addr:state"] ?? state,
      postcode: t["addr:postcode"] ?? null,
      country: t["addr:country"] ?? "US",
      lat: el.lat ?? el.center?.lat ?? null,
      lon: el.lon ?? el.center?.lon ?? null,
      website: t.website ?? null,
      screens_count: screens_count ?? prev?.screens_count ?? null,
      screens_count_source: screens_count_source ?? prev?.screens_count_source ?? null,
    });
  }
  await sleep(2000);
}

const sql = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

const lines = ["DELETE FROM best_seat_suggestions;", "DELETE FROM screens;", "DELETE FROM theaters;"];
let theaterId = 0;
let screenId = 0;
for (const t of theaters.values()) {
  theaterId++;
  lines.push(
    `INSERT INTO theaters (id, osm_id, name, brand, operator, street, city, state, postcode, country, lat, lon, website, screens_count, screens_count_source) VALUES (${[
      theaterId, t.osm_id, t.name, t.brand, t.operator, t.street, t.city, t.state, t.postcode, t.country, t.lat, t.lon, t.website, t.screens_count, t.screens_count_source,
    ].map(sql).join(", ")});`
  );
  for (let n = 1; n <= (t.screens_count ?? 0); n++) {
    screenId++;
    lines.push(`INSERT INTO screens (id, theater_id, screen_number, name) VALUES (${screenId}, ${theaterId}, ${n}, 'Screen ${n}');`);
  }
}

writeFileSync(new URL("../seed.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`Wrote seed.sql: ${theaterId} theaters, ${screenId} screens`);
