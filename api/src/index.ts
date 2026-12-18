// Where2Sit API on Cloudflare Workers + D1. Same routes and response shapes
// as the old FastAPI backend (main.py) so the frontend works unchanged.

interface Env {
  DB: D1Database;
}

type Row = Record<string, any>;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });

const notFound = (detail: string) => json({ detail }, 404);

const address = (t: Row) => ({
  street: t.street,
  city: t.city,
  state: t.state,
  postcode: t.postcode,
  country: t.country,
});

const screenOut = (s: Row) => ({
  id: s.id,
  name: s.name,
  screen_number: s.screen_number,
  is_imax: s.is_imax === null ? null : Boolean(s.is_imax),
  best_seat: s.best_seat,
  notes: s.notes,
});

async function theaterDetail(db: D1Database, id: number) {
  const t = await db.prepare("SELECT * FROM theaters WHERE id = ?").bind(id).first<Row>();
  if (!t) return null;
  const { results: screens } = await db
    .prepare("SELECT * FROM screens WHERE theater_id = ? ORDER BY screen_number")
    .bind(id)
    .all<Row>();
  return { t, screens };
}

async function handle(req: Request, env: Env): Promise<Response> {
  const db = env.DB;
  const url = new URL(req.url);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const id = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);

  if (req.method === "GET") {
    // /
    if (parts.length === 0) return json({ message: "Welcome to BestSeat!" });

    // /healthz
    if (parts[0] === "healthz" && parts.length === 1) return json({ status: "ok" });

    // /cities
    if (parts[0] === "cities" && parts.length === 1) {
      const { results } = await db
        .prepare("SELECT DISTINCT city FROM theaters WHERE city IS NOT NULL ORDER BY city")
        .all<Row>();
      return json(results.map((r) => r.city));
    }

    if (parts[0] === "theaters") {
      // /theaters
      if (parts.length === 1) {
        const { results } = await db.prepare("SELECT * FROM theaters ORDER BY id").all<Row>();
        return json(
          results.map((t) => ({
            id: t.id,
            name: t.name,
            brand: t.brand,
            city: t.city,
            state: t.state,
            country: t.country,
            street: t.street,
            postcode: t.postcode,
            address: address(t),
            screens_count: t.screens_count,
          }))
        );
      }

      // /theaters/by_city/{city}  (accepts "San Francisco" or the "san-francisco" slug)
      if (parts[1] === "by_city" && parts.length === 3) {
        const city = parts[2].trim().toLowerCase().replace(/\s+/g, "-");
        const { results } = await db
          .prepare("SELECT * FROM theaters WHERE lower(replace(trim(city), ' ', '-')) = ? ORDER BY name")
          .bind(city)
          .all<Row>();
        if (results.length === 0) return notFound(`No theaters found in ${parts[2]}.`);
        return json(
          results.map((t) => ({
            id: t.id,
            name: t.name,
            brand: t.brand,
            street: t.street,
            state: t.state,
            postcode: t.postcode,
            screens_count: t.screens_count,
          }))
        );
      }

      const theaterId = id(parts[1]);
      if (!Number.isNaN(theaterId)) {
        const found = await theaterDetail(db, theaterId);
        if (!found) return notFound("Theater not found");
        const { t, screens } = found;

        // /theaters/{id}
        if (parts.length === 2) {
          return json({
            id: t.id,
            name: t.name,
            brand: t.brand,
            address: address(t),
            lat: t.lat,
            lon: t.lon,
            screens_count: t.screens_count,
            screens_count_source: t.screens_count_source,
            screens: screens.map(screenOut),
          });
        }

        // /theaters/{id}/screens
        if (parts[2] === "screens" && parts.length === 3) return json(screens.map(screenOut));
      }
    }

    if (parts[0] === "screens") {
      // /screens
      if (parts.length === 1) {
        const { results } = await db.prepare("SELECT * FROM screens ORDER BY id").all<Row>();
        return json(results.map((s) => ({ ...screenOut(s), theater_id: s.theater_id })));
      }

      const screenId = id(parts[1]);
      if (!Number.isNaN(screenId)) {
        // /screens/{id}
        if (parts.length === 2) {
          const s = await db.prepare("SELECT * FROM screens WHERE id = ?").bind(screenId).first<Row>();
          if (!s) return notFound("Screen not found");
          return json({ ...screenOut(s), theater_id: s.theater_id });
        }

        // /screens/{id}/best_seat  (most recent suggestion)
        if (parts[2] === "best_seat" && parts.length === 3) {
          const s = await db
            .prepare(
              "SELECT suggested_seat, user_notes, timestamp FROM best_seat_suggestions WHERE screen_id = ? ORDER BY timestamp DESC, id DESC LIMIT 1"
            )
            .bind(screenId)
            .first<Row>();
          if (!s) return notFound("No best seat suggestions found for this screen");
          return json(s);
        }
      }
    }
  }

  // POST /screens/{id}/suggest_best_seat
  if (req.method === "POST" && parts[0] === "screens" && parts[2] === "suggest_best_seat" && parts.length === 3) {
    const screenId = id(parts[1]);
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
    const seat = typeof body?.suggested_seat === "string" ? body.suggested_seat.trim() : "";
    if (!/^[A-Za-z][0-9]+$/.test(seat) || seat.length > 4) {
      return json({ detail: 'Invalid seat format. Please use format like "F10" (letter followed by number)' }, 422);
    }
    const notes = typeof body?.user_notes === "string" && body.user_notes.trim() ? body.user_notes.trim() : null;
    if (notes && notes.length > 100) return json({ detail: "Notes must be 100 characters or fewer" }, 422);

    const row = await db
      .prepare("INSERT INTO best_seat_suggestions (screen_id, suggested_seat, user_notes) VALUES (?, ?, ?) RETURNING id")
      .bind(screenId, seat.toUpperCase(), notes)
      .first<Row>();
    return json({ message: "Thank you for your suggestion!", suggestion_id: row?.id });
  }

  return notFound("Not Found");
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      return await handle(req, env);
    } catch (e) {
      console.error(e);
      return json({ detail: "Internal Server Error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
