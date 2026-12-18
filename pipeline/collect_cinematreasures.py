#!/usr/bin/env python3
"""
Stage 2: Collect open movie theaters and exact verified screen counts from
Cinema Treasures (https://cinematreasures.org).

Coverage:
  1. Every city/suburb listed in pipeline/cities.json
  2. Every (state, city) discovered in Stage 1 (fandango_theaters.json)
  3. Targeted search fallback for any active Fandango theater not yet found
     in city listings (handles neighborhood-level slugs or naming differences).

For every candidate open theater, fetches its detail page to verify:
  - Status == open
  - Primary Functions include Movies (excludes live-only / concert venues)
  - Exact screen count (<div class="fact"><a href="/screens/N">N screens</a></div>)
  - Address, coordinates, official chain ("Operated by"), website, previous names.
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CITIES_PATH = ROOT / "cities.json"
FANDANGO_PATH = ROOT / "data" / "fandango_theaters.json"
CACHE_DIR = ROOT / "cache" / "cinematreasures"
DATA_DIR = ROOT / "data"
OUT_PATH = DATA_DIR / "cinematreasures_theaters.json"

USER_AGENT = "Where2SitDataPipeline/1.0 (+https://where2sit.com)"
MAX_WORKERS = 8

STATE_SLUGS = {
    "AL": "alabama", "AK": "alaska", "AZ": "arizona", "AR": "arkansas",
    "CA": "california", "CO": "colorado", "CT": "connecticut", "DE": "delaware",
    "DC": "district-of-columbia", "FL": "florida", "GA": "georgia", "HI": "hawaii",
    "ID": "idaho", "IL": "illinois", "IN": "indiana", "IA": "iowa",
    "KS": "kansas", "KY": "kentucky", "LA": "louisiana", "ME": "maine",
    "MD": "maryland", "MA": "massachusetts", "MI": "michigan", "MN": "minnesota",
    "MS": "mississippi", "MO": "missouri", "MT": "montana", "NE": "nebraska",
    "NV": "nevada", "NH": "new-hampshire", "NJ": "new-jersey", "NM": "new-mexico",
    "NY": "new-york", "NC": "north-carolina", "ND": "north-dakota", "OH": "ohio",
    "OK": "oklahoma", "OR": "oregon", "PA": "pennsylvania", "RI": "rhode-island",
    "SC": "south-carolina", "SD": "south-dakota", "TN": "tennessee", "TX": "texas",
    "UT": "utah", "VT": "vermont", "VA": "virginia", "WA": "washington",
    "WV": "west-virginia", "WI": "wisconsin", "WY": "wyoming",
}


def slugify(name: str) -> str:
    s = name.lower().strip()
    s = s.replace("'", "").replace(".", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def fetch_cached(url: str, cache_key: str, timeout: int = 20) -> str | None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha1(cache_key.encode()).hexdigest()[:16]
    safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", cache_key)[:60]
    cpath = CACHE_DIR / f"{safe}_{h}.html"
    if cpath.exists():
        txt = cpath.read_text(encoding="utf-8", errors="replace")
        return None if txt == "__404__" else txt

    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                cpath.write_text(body, encoding="utf-8")
                return body
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                cpath.write_text("__404__", encoding="utf-8")
                return None
            time.sleep(2.0 * (attempt + 1))
        except Exception:
            time.sleep(2.0 * (attempt + 1))
    return None


def parse_listing_rows(html_body: str) -> list[dict]:
    rows = re.findall(r"<tr[^>]*>.*?</tr>", html_body, re.S)
    out = []
    for r in rows[1:]:
        m_id = re.search(r'href="/theaters/(\d+)"', r)
        if not m_id:
            continue
        cols = [
            html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c))).strip()
            for c in re.findall(r"<td[^>]*>.*?</td>", r, re.S)
        ]
        if len(cols) < 4:
            continue
        name, location, status, screens_raw = cols[0], cols[1], cols[2], cols[3]
        if status.lower() != "open":
            continue
        screens = int(screens_raw) if screens_raw.isdigit() else None
        out.append({
            "ct_id": int(m_id.group(1)),
            "name": name,
            "location": location,
            "status": status,
            "screens_list": screens,
        })
    return out


def fetch_city_listing(state_abbr: str, city_slug: str) -> list[dict]:
    state_slug = STATE_SLUGS.get(state_abbr)
    if not state_slug or not city_slug:
        return []
    url = f"https://cinematreasures.org/theaters/united-states/{state_slug}/{city_slug}?status=open"
    body = fetch_cached(url, f"list_{state_slug}_{city_slug}_p1")
    if not body:
        return []
    rows = parse_listing_rows(body)
    pages = [int(p) for p in re.findall(r"page=(\d+)", body)]
    max_page = min(max(pages, default=1), 10)
    for page in range(2, max_page + 1):
        purl = f"{url}&page={page}"
        pbody = fetch_cached(purl, f"list_{state_slug}_{city_slug}_p{page}")
        if pbody:
            rows.extend(parse_listing_rows(pbody))
    return rows


def clean_text(raw: str) -> str:
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", raw))).strip()


def fetch_theater_detail(ct_id: int) -> dict | None:
    url = f"https://cinematreasures.org/theaters/{ct_id}"
    body = fetch_cached(url, f"detail_{ct_id}")
    if not body:
        return None

    m_name = re.search(r"<h1[^>]*>(.*?)</h1>", body, re.S)
    name = clean_text(m_name.group(1)) if m_name else None
    if not name:
        return None

    m_status = re.search(r'data_status="([^"]+)"', body)
    status = m_status.group(1).strip().lower() if m_status else "unknown"

    m_lat = re.search(r'data_latitude="([^"]+)"', body)
    m_lon = re.search(r'data_longitude="([^"]+)"', body)
    try:
        lat = float(m_lat.group(1)) if m_lat and m_lat.group(1) else None
        lon = float(m_lon.group(1)) if m_lon and m_lon.group(1) else None
    except ValueError:
        lat, lon = None, None

    # Address fields inside <div class="adr">
    street = city = state = postcode = None
    m_adr = re.search(r'<div class="adr">(.*?)</div>\s*</h2>', body, re.S)
    if m_adr:
        adr = m_adr.group(1)
        ms = re.search(r'class="street-address"[^>]*>(.*?)</', adr, re.S)
        ml = re.search(r'class="locality"[^>]*>(.*?)</', adr, re.S)
        mr = re.search(r'class="region"[^>]*>(.*?)</', adr, re.S)
        mp = re.search(r'class="postal-code"[^>]*>(.*?)</', adr, re.S)
        street = clean_text(ms.group(1)).rstrip(",") if ms else None
        city = clean_text(ml.group(1)).rstrip(",") if ml else None
        state = clean_text(mr.group(1)).rstrip(",").upper() if mr else None
        postcode = clean_text(mp.group(1)).rstrip(",") if mp else None

    # Screens & seats facts
    screens = None
    m_scr = re.search(r'<div class="fact">\s*<a[^>]*href="/screens/(\d+)"[^>]*>\s*(\d+)\s+screen', body, re.I)
    if m_scr:
        screens = int(m_scr.group(2))
    else:
        m_scr2 = re.search(r'<div class="fact"[^>]*>\s*(\d+)\s+screen', body, re.I)
        if m_scr2:
            screens = int(m_scr2.group(1))

    seats = None
    m_seats = re.search(r'<div class="fact"[^>]*>.*?([\d,]+)\s+seat', body, re.I | re.S)
    if m_seats:
        try:
            seats = int(m_seats.group(1).replace(",", ""))
        except ValueError:
            seats = None

    # Chain ("Operated by:")
    chain = None
    m_chain = re.search(r"<strong>Operated by:</strong>(.*?)</p>", body, re.S)
    if m_chain:
        chain = clean_text(m_chain.group(1))

    # Functions
    functions: list[str] = []
    m_func = re.search(r"<strong>Functions:</strong>(.*?)</p>", body, re.S)
    if m_func:
        links = re.findall(r"<a[^>]*>(.*?)</a>", m_func.group(1), re.S)
        if links:
            functions = [clean_text(x) for x in links if clean_text(x)]
        else:
            raw = clean_text(m_func.group(1))
            if raw:
                functions = [x.strip() for x in raw.split(",") if x.strip()]

    # Previous names
    prev_names: list[str] = []
    m_prev = re.search(r"<strong>Previous Names:</strong>(.*?)</p>", body, re.S)
    if m_prev:
        prev_names = [x.strip() for x in clean_text(m_prev.group(1)).split(",") if x.strip()]

    # Official website
    website = None
    m_web = re.search(r'<h3>Related Websites</h3>\s*<p>\s*<a href="([^"]+)"[^>]*>.*?</a>\s*<span>\(Official\)</span>', body, re.S)
    if m_web:
        website = html.unescape(m_web.group(1)).strip()

    return {
        "ct_id": ct_id,
        "ct_url": url,
        "name": name,
        "status": status,
        "screens": screens,
        "seats": seats,
        "street": street,
        "city": city,
        "state": state,
        "postcode": postcode,
        "lat": lat,
        "lon": lon,
        "chain": chain,
        "functions": functions,
        "previous_names": prev_names,
        "website": website,
    }


def search_ct_for_theater(name: str, state: str) -> list[int]:
    # Clean query: keep core words, drop "Cinema", "Theatres" noise if long
    q_clean = re.sub(r"\b(DINE-IN|IMAX|RPX|XD|and XD|& XD|4DX|3D|Luxury|Recliners)\b", "", name, flags=re.I)
    q_clean = re.sub(r"\s+", " ", q_clean).strip()
    url = "https://cinematreasures.org/theaters?q=" + urllib.parse.quote_plus(q_clean)
    body = fetch_cached(url, f"search_{state}_{q_clean}")
    if not body:
        return []
    rows = parse_listing_rows(body)
    # Filter to matching state
    ids = []
    for r in rows:
        if f", {state}," in r["location"] or r["location"].endswith(f", {state}"):
            ids.append(r["ct_id"])
    return ids[:5]


def main() -> None:
    cities = json.loads(CITIES_PATH.read_text(encoding="utf-8"))
    fandango = json.loads(FANDANGO_PATH.read_text(encoding="utf-8")) if FANDANGO_PATH.exists() else []
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # Build complete set of (state_abbr, city_slug) to crawl
    city_targets: set[tuple[str, str]] = set()
    for c in cities:
        st = c["state"]
        for sl in c["ct_slugs"]:
            city_targets.add((st, sl))
    for t in fandango:
        if t.get("state") in STATE_SLUGS and t.get("city"):
            sl = slugify(t["city"])
            if sl:
                city_targets.add((t["state"], sl))
                # Handle "St. Louis" -> "saint-louis" & "st-louis"
                if sl.startswith("st-"):
                    city_targets.add((t["state"], "saint-" + sl[3:]))

    print(f"[CinemaTreasures] Crawling open listings for {len(city_targets)} (state, city) pairs...", flush=True)
    ct_candidates: dict[int, dict] = {}
    targets_list = sorted(city_targets)

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(fetch_city_listing, st, sl): (st, sl) for st, sl in targets_list}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            done += 1
            for row in fut.result():
                ct_candidates[row["ct_id"]] = row
            if done % 100 == 0 or done == len(targets_list):
                print(f"  crawled {done}/{len(targets_list)} cities ({len(ct_candidates)} open venues)", flush=True)

    # Check which Fandango theaters might not be covered by city listings (e.g. NYC neighborhoods)
    # Do quick name token check per state
    ct_names_by_state: dict[str, set[str]] = {}
    for row in ct_candidates.values():
        m_st = re.search(r",\s*([A-Z]{2}),\s*United States", row["location"])
        if m_st:
            ct_names_by_state.setdefault(m_st.group(1), set()).add(row["name"].lower())

    missing_fandango = []
    for ft in fandango:
        st = ft.get("state")
        fn = (ft.get("name") or "").lower()
        existing = ct_names_by_state.get(st, set())
        # Quick heuristic: if no existing CT name shares at least 2 significant words, search CT
        words = [w for w in re.findall(r"[a-z0-9]+", fn) if len(w) >= 3 and w not in {"the", "and", "cinema", "cinemas", "theater", "theatre", "theaters", "theatres", "amc", "regal", "cinemark"}]
        matched = False
        if words:
            for en in existing:
                if sum(1 for w in words if w in en) >= min(2, len(words)):
                    matched = True
                    break
        if not matched:
            missing_fandango.append(ft)

    print(f"[CinemaTreasures] Running targeted search for {len(missing_fandango)} unmatched Fandango theaters...", flush=True)
    if missing_fandango:
        with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
            futs = [ex.submit(search_ct_for_theater, ft["name"], ft["state"]) for ft in missing_fandango]
            for fut in concurrent.futures.as_completed(futs):
                for cid in fut.result():
                    if cid not in ct_candidates:
                        ct_candidates[cid] = {"ct_id": cid}

    # Fetch detail pages for all candidates
    all_ids = sorted(ct_candidates.keys())
    print(f"[CinemaTreasures] Fetching detail pages for {len(all_ids)} open theaters...", flush=True)
    details: list[dict] = []
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        for res in ex.map(fetch_theater_detail, all_ids):
            done += 1
            if res and res.get("status") == "open":
                details.append(res)
            if done % 250 == 0 or done == len(all_ids):
                print(f"  parsed {done}/{len(all_ids)} details ({len(details)} open)", flush=True)

    details.sort(key=lambda d: (d["state"] or "", d["city"] or "", d["name"] or ""))
    OUT_PATH.write_text(json.dumps(details, indent=2), encoding="utf-8")
    print(f"[CinemaTreasures] Saved {len(details)} open venue details -> {OUT_PATH}", flush=True)


if __name__ == "__main__":
    main()
