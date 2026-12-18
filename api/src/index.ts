// Where2Sit API on Cloudflare Workers + D1.
// Serves verified nationwide US movie theaters, screen rosters, and community best-seat consensus.

interface Env {
  DB: D1Database;
}

type Row = Record<string, any>;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data: unknown, status = 200, cacheSeconds = 0) => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS,
  };
  if (cacheSeconds > 0 && status === 200) {
    headers["Cache-Control"] = `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds * 2}`;
  }
  return new Response(JSON.stringify(data), { status, headers });
};

const notFound = (detail: string) => json({ detail }, 404);

const parseAmenities = (raw: unknown): string[] => {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const slugifyCity = (city: string) =>
  city
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, "-");

const address = (t: Row) => ({
  street: t.street,
  city: t.city,
  state: t.state,
  postcode: t.postcode,
  country: t.country,
});

const theaterSummary = (t: Row) => ({
  id: t.id,
  name: t.name,
  brand: t.brand,
  operator: t.operator,
  street: t.street,
  city: t.city,
  state: t.state,
  postcode: t.postcode,
  country: t.country,
  address: address(t),
  lat: t.lat,
  lon: t.lon,
  website: t.website,
  screens_count: t.screens_count,
  screens_count_source: t.screens_count_source,
  verification_status: t.verification_status ?? null,
  verified_at: t.verified_at ?? null,
  amenities: parseAmenities(t.amenities_json),
  suggestions_count: typeof t.suggestions_count === "number" ? t.suggestions_count : undefined,
});

const screenOut = (s: Row) => ({
  id: s.id,
  name: s.name,
  screen_number: s.screen_number,
  is_imax: s.is_imax === null || s.is_imax === undefined ? null : Boolean(s.is_imax),
  best_seat: s.top_seat ?? s.best_seat ?? null,
  best_seat_votes: typeof s.top_votes === "number" ? s.top_votes : 0,
  suggestions_count: typeof s.suggestions_count === "number" ? s.suggestions_count : 0,
  notes: s.latest_notes ?? s.notes ?? null,
});

const FORBIDDEN_WORDS = [
  "fuck", "shit", "bitch", "asshole", "dick", "pussy", "bastard", "slut",
  "cunt", "faggot", "nigger", "retard", "whore", "rape", "nazi", "hitler",
  "chink", "spic", "kike", "coon", "dyke", "tranny", "kill yourself",
];

function containsProfanity(text: string): boolean {
  const lower = text.toLowerCase();
  return FORBIDDEN_WORDS.some((w) => lower.includes(w));
}

async function theaterDetail(db: D1Database, id: number) {
  const t = await db.prepare("SELECT * FROM theaters WHERE id = ?").bind(id).first<Row>();
  if (!t) return null;

  // Fetch screens along with top-voted seat consensus & total suggestion counts
  const { results: screens } = await db
    .prepare(`
      SELECT
        s.*,
        (
          SELECT count(*) FROM best_seat_suggestions b WHERE b.screen_id = s.id
        ) AS suggestions_count,
        (
          SELECT suggested_seat
          FROM best_seat_suggestions b
          WHERE b.screen_id = s.id
          GROUP BY suggested_seat
          ORDER BY count(*) DESC, max(timestamp) DESC, max(id) DESC
          LIMIT 1
        ) AS top_seat,
        (
          SELECT count(*)
          FROM best_seat_suggestions b
          WHERE b.screen_id = s.id
          GROUP BY suggested_seat
          ORDER BY count(*) DESC, max(timestamp) DESC, max(id) DESC
          LIMIT 1
        ) AS top_votes,
        (
          SELECT user_notes
          FROM best_seat_suggestions b
          WHERE b.screen_id = s.id AND user_notes IS NOT NULL AND trim(user_notes) != ''
          ORDER BY timestamp DESC, id DESC
          LIMIT 1
        ) AS latest_notes
      FROM screens s
      WHERE s.theater_id = ?
      ORDER BY s.screen_number
    `)
    .bind(id)
    .all<Row>();

  return { t, screens };
}

async function handle(req: Request, env: Env): Promise<Response> {
  const db = env.DB;
  const url = new URL(req.url);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const parseId = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);

  if (req.method === "GET" || req.method === "HEAD") {
    // /
    if (parts.length === 0) return json({ message: "Where2Sit API", status: "ok" });

    // /healthz
    if (parts[0] === "healthz" && parts.length === 1) return json({ status: "ok" });

    // /stats
    if (parts[0] === "stats" && parts.length === 1) {
      const row = await db
        .prepare(`
          SELECT
            count(*) AS theaters_count,
            coalesce(sum(screens_count), 0) AS screens_count,
            count(DISTINCT city || '|' || coalesce(state, '')) AS cities_count,
            count(DISTINCT state) AS states_count,
            sum(CASE WHEN verification_status = 'verified_multi' THEN 1 ELSE 0 END) AS verified_multi_count,
            max(verified_at) AS last_verified_at,
            (SELECT count(*) FROM best_seat_suggestions) AS suggestions_count
          FROM theaters
          WHERE screens_count > 0
        `)
        .first<Row>();
      return json(row ?? {}, 200, 120);
    }

    // /cities
    if (parts[0] === "cities") {
      if (parts.length === 1) {
        const { results } = await db
          .prepare("SELECT DISTINCT city FROM theaters WHERE city IS NOT NULL AND screens_count > 0 ORDER BY city")
          .all<Row>();
        return json(results.map((r) => r.city), 200, 120);
      }

      // /cities/summary
      if (parts[1] === "summary" && parts.length === 2) {
        const { results } = await db
          .prepare(`
            SELECT
              city,
              state,
              count(*) AS theaters_count,
              coalesce(sum(screens_count), 0) AS screens_count
            FROM theaters
            WHERE city IS NOT NULL AND screens_count > 0
            GROUP BY city, state
            ORDER BY theaters_count DESC, screens_count DESC, city ASC
          `)
          .all<Row>();
        return json(
          results.map((r) => ({
            city: r.city,
            state: r.state,
            slug: slugifyCity(r.city),
            theaters_count: r.theaters_count,
            screens_count: r.screens_count,
          })),
          200,
          120
        );
      }
    }

    if (parts[0] === "theaters") {
      // /theaters/search?q=...&city=...&state=...&brand=...&limit=40
      if (parts[1] === "search" && parts.length === 2) {
        const q = (url.searchParams.get("q") ?? "").trim();
        const cityParam = (url.searchParams.get("city") ?? "").trim();
        const stateParam = (url.searchParams.get("state") ?? "").trim().toUpperCase();
        const brandParam = (url.searchParams.get("brand") ?? "").trim();
        const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") ?? "40", 10) || 40, 1), 150);

        const where: string[] = ["screens_count > 0"];
        const bindings: unknown[] = [];

        if (q) {
          const like = `%${q.toLowerCase()}%`;
          where.push(
            "(lower(name) LIKE ? OR lower(coalesce(city, '')) LIKE ? OR lower(coalesce(brand, '')) LIKE ? OR lower(coalesce(street, '')) LIKE ? OR lower(coalesce(city, '') || ', ' || coalesce(state, '')) LIKE ?)"
          );
          bindings.push(like, like, like, like, like);
        }
        if (cityParam) {
          where.push("lower(replace(replace(trim(city), '.', ''), ' ', '-')) = ?");
          bindings.push(slugifyCity(cityParam));
        }
        if (stateParam) {
          where.push("upper(state) = ?");
          bindings.push(stateParam);
        }
        if (brandParam && brandParam.toLowerCase() !== "all") {
          where.push("lower(coalesce(brand, '')) = ?");
          bindings.push(brandParam.toLowerCase());
        }

        const stmt = db
          .prepare(`
            SELECT * FROM theaters
            WHERE ${where.join(" AND ")}
            ORDER BY
              CASE WHEN lower(name) LIKE ? THEN 0 ELSE 1 END,
              screens_count DESC,
              name ASC
            LIMIT ?
          `)
          .bind(...bindings, q ? `${q.toLowerCase()}%` : "%", limit);

        const { results } = await stmt.all<Row>();
        return json(results.map(theaterSummary), 200, 30);
      }

      // /theaters
      if (parts.length === 1) {
        const { results } = await db
          .prepare("SELECT * FROM theaters WHERE screens_count > 0 ORDER BY state, city, name")
          .all<Row>();
        return json(results.map(theaterSummary), 200, 120);
      }

      // /theaters/by_city/{city}?state=CA
      if (parts[1] === "by_city" && parts.length === 3) {
        const rawCity = parts[2].trim();
        const stateParam = (url.searchParams.get("state") ?? "").trim().toUpperCase();
        const citySlug = slugifyCity(rawCity);

        let query = `
          SELECT
            t.*,
            (
              SELECT count(*)
              FROM best_seat_suggestions b
              JOIN screens s ON s.id = b.screen_id
              WHERE s.theater_id = t.id
            ) AS suggestions_count
          FROM theaters t
          WHERE lower(replace(replace(trim(t.city), '.', ''), ' ', '-')) = ?
            AND t.screens_count > 0
        `;
        const binds: unknown[] = [citySlug];
        if (stateParam) {
          query += " AND upper(t.state) = ?";
          binds.push(stateParam);
        }
        query += " ORDER BY t.screens_count DESC, t.name ASC";

        const { results } = await db.prepare(query).bind(...binds).all<Row>();
        if (results.length === 0) return notFound(`No theaters found in ${parts[2]}.`);
        return json(results.map(theaterSummary), 200, 30);
      }

      const theaterId = parseId(parts[1]);
      if (!Number.isNaN(theaterId)) {
        const found = await theaterDetail(db, theaterId);
        if (!found) return notFound("Theater not found");
        const { t, screens } = found;

        // /theaters/{id}
        if (parts.length === 2) {
          return json({
            ...theaterSummary(t),
            fandango_url: t.fandango_url ?? null,
            ct_url: t.ct_url ?? null,
            screens: screens.map(screenOut),
          });
        }

        // /theaters/{id}/screens
        if (parts[2] === "screens" && parts.length === 3) {
          return json(screens.map(screenOut));
        }
      }
    }

    if (parts[0] === "screens") {
      // /screens
      if (parts.length === 1) {
        const { results } = await db.prepare("SELECT * FROM screens ORDER BY id LIMIT 1000").all<Row>();
        return json(results.map((s) => ({ ...screenOut(s), theater_id: s.theater_id })));
      }

      const screenId = parseId(parts[1]);
      if (!Number.isNaN(screenId)) {
        // /screens/{id}
        if (parts.length === 2) {
          const s = await db.prepare("SELECT * FROM screens WHERE id = ?").bind(screenId).first<Row>();
          if (!s) return notFound("Screen not found");
          return json({ ...screenOut(s), theater_id: s.theater_id });
        }

        // /screens/{id}/best_seat  (consensus top-voted seat + recent suggestions + tally)
        if (parts[2] === "best_seat" && parts.length === 3) {
          const { results: tally } = await db
            .prepare(`
              SELECT
                suggested_seat,
                count(*) AS votes,
                max(timestamp) AS latest_timestamp
              FROM best_seat_suggestions
              WHERE screen_id = ?
              GROUP BY suggested_seat
              ORDER BY votes DESC, latest_timestamp DESC
              LIMIT 10
            `)
            .bind(screenId)
            .all<Row>();

          if (tally.length === 0) {
            if (url.searchParams.get("optional") === "1") {
              return json({
                suggested_seat: null,
                votes: 0,
                total_suggestions: 0,
                user_notes: null,
                timestamp: null,
                tally: [],
                recent_suggestions: [],
              });
            }
            return notFound("No best seat suggestions found for this screen");
          }

          const topSeat = tally[0].suggested_seat;
          const { results: recent } = await db
            .prepare(`
              SELECT id, suggested_seat, user_notes, timestamp
              FROM best_seat_suggestions
              WHERE screen_id = ?
              ORDER BY timestamp DESC, id DESC
              LIMIT 20
            `)
            .bind(screenId)
            .all<Row>();

          const latestForTop =
            recent.find((r) => r.suggested_seat === topSeat && r.user_notes) ??
            recent.find((r) => r.suggested_seat === topSeat) ??
            recent[0];

          return json({
            suggested_seat: topSeat,
            votes: tally[0].votes,
            total_suggestions: recent.length,
            user_notes: latestForTop?.user_notes ?? null,
            timestamp: latestForTop?.timestamp ?? tally[0].latest_timestamp,
            tally,
            recent_suggestions: recent,
          });
        }
      }
    }
  }

  // POST /screens/{id}/suggest_best_seat
  if (req.method === "POST" && parts[0] === "screens" && parts[2] === "suggest_best_seat" && parts.length === 3) {
    const screenId = parseId(parts[1]);
    const s = Number.isNaN(screenId)
      ? null
      : await db.prepare("SELECT id FROM screens WHERE id = ?").bind(screenId).first<Row>();
    if (!s) return notFound("Screen not found");

    let body: Row;
    try {
      body = await req.json();
    } catch {
      return json({ detail: "Invalid JSON body" }, 422);
    }

    const seat = typeof body?.suggested_seat === "string" ? body.suggested_seat.trim().toUpperCase() : "";
    if (!/^[A-Z]{1,2}[0-9]{1,2}$/.test(seat) || seat.length > 4) {
      return json({ detail: 'Enter a valid seat like "G12" or "F10" (row letter followed by seat number).' }, 422);
    }

    const notes = typeof body?.user_notes === "string" && body.user_notes.trim() ? body.user_notes.trim() : null;
    if (notes && notes.length > 140) {
      return json({ detail: "Notes must be 140 characters or fewer." }, 422);
    }
    if (notes && containsProfanity(notes)) {
      return json({ detail: "Notes contain language that isn't allowed. Please revise." }, 422);
    }

    const row = await db
      .prepare("INSERT INTO best_seat_suggestions (screen_id, suggested_seat, user_notes) VALUES (?, ?, ?) RETURNING id")
      .bind(screenId, seat, notes)
      .first<Row>();

    return json({ message: "Seat suggestion saved", suggestion_id: row?.id, suggested_seat: seat });
  }

  return notFound("Not Found");
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      const res = await handle(req, env);
      if (req.method === "HEAD") {
        return new Response(null, { status: res.status, headers: res.headers });
      }
      return res;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", message: String(e), url: req.url }));
      return json({ detail: "Internal Server Error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
