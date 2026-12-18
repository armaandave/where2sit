#!/usr/bin/env python3
"""
Stage 1: Collect currently active, ticketing US movie theaters from Fandango.

For each major US metro in cities.json, fetches the live movietimes listing,
extracts all active theater pages, and parses each theater's Schema.org
@type=MovieTheater JSON-LD (canonical name, street address, city, state,
postcode, coordinates, chain/branchCode, amenities).

Responses are cached on disk under pipeline/cache/fandango/ so runs are
resumable and polite.
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CITIES_PATH = ROOT / "cities.json"
CACHE_DIR = ROOT / "cache" / "fandango"
DATA_DIR = ROOT / "data"
OUT_PATH = DATA_DIR / "fandango_theaters.json"

USER_AGENT = "Where2SitDataPipeline/1.0 (+https://where2sit.com)"
MAX_WORKERS = 10


def fetch_cached(url: str, cache_key: str, timeout: int = 18) -> str | None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha1(cache_key.encode()).hexdigest()[:16]
    safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", cache_key)[:60]
    cpath = CACHE_DIR / f"{safe}_{h}.html"
    if cpath.exists() and cpath.stat().st_size > 200:
        return cpath.read_text(encoding="utf-8", errors="replace")

    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                if len(body) > 200:
                    cpath.write_text(body, encoding="utf-8")
                return body
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                return None
            time.sleep(1.5 * (attempt + 1))
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return None


def parse_city_theaters(city_entry: dict) -> list[tuple[str, str, str]]:
    slug = city_entry["fandango_slug"]
    url = f"https://www.fandango.com/{slug}_movietimes"
    body = fetch_cached(url, f"city_{slug}")
    if not body:
        return []
    opts = re.findall(
        r'<option[^>]*value="(/[^"]+/theater-page)"[^>]*>([^<]+)</option>',
        body,
    )
    results = []
    for path, raw_name in opts:
        name = html.unescape(raw_name).strip()
        if not name or not path:
            continue
        m = re.search(r"-([a-z0-9]{5})/theater-page$", path, re.I)
        code = m.group(1).lower() if m else path
        results.append((code, path, name))
    return results


def parse_theater_page(item: tuple[str, str, str, list[str]]) -> dict | None:
    code, path, opt_name, discovered_from = item
    url = f"https://www.fandango.com{path}"
    body = fetch_cached(url, f"theater_{code}")
    if not body:
        return None

    lds = re.findall(
        r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>',
        body,
        re.S | re.I,
    )
    mt = None
    for raw in lds:
        try:
            obj = json.loads(raw.strip())
        except Exception:
            continue
        objs = obj if isinstance(obj, list) else [obj]
        for o in objs:
            if isinstance(o, dict) and o.get("@type") == "MovieTheater":
                mt = o
                break
        if mt:
            break

    if not mt:
        return None

    addr = mt.get("address") or {}
    geo = mt.get("geo") or {}
    name = html.unescape(str(mt.get("name") or opt_name)).strip()
    street = html.unescape(str(addr.get("streetAddress") or "")).strip() or None
    city = html.unescape(str(addr.get("addressLocality") or "")).strip() or None
    state = html.unescape(str(addr.get("addressRegion") or "")).strip().upper() or None
    postcode = str(addr.get("postalCode") or "").strip() or None
    if postcode:
        postcode = postcode.split("-")[0].strip()

    try:
        lat = float(geo["latitude"]) if geo.get("latitude") is not None else None
        lon = float(geo["longitude"]) if geo.get("longitude") is not None else None
    except (ValueError, TypeError):
        lat, lon = None, None

    amenities = mt.get("amenityFeature") or []
    if isinstance(amenities, list):
        amenities = [str(a).strip() for a in amenities if isinstance(a, str) and a.strip()]
    else:
        amenities = []

    return {
        "fandango_code": code,
        "fandango_url": f"https://www.fandango.com{path}",
        "name": name,
        "street": street,
        "city": city,
        "state": state,
        "postcode": postcode,
        "lat": lat,
        "lon": lon,
        "branch_code": (mt.get("branchCode") or "").strip() or None,
        "telephone": (mt.get("telephone") or "").strip() or None,
        "amenities": amenities,
        "discovered_metros": sorted(set(discovered_from)),
    }


def main() -> None:
    cities = json.loads(CITIES_PATH.read_text(encoding="utf-8"))
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[Fandango] Fetching active theater lists for {len(cities)} major US metros...", flush=True)
    by_code: dict[str, tuple[str, str, set[str]]] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(parse_city_theaters, c): c for c in cities}
        for fut in concurrent.futures.as_completed(futs):
            c = futs[fut]
            rows = fut.result()
            metro_label = f"{c['city']}, {c['state']}"
            for code, path, name in rows:
                if code not in by_code:
                    by_code[code] = (path, name, {metro_label})
                else:
                    by_code[code][2].add(metro_label)

    print(f"[Fandango] Discovered {len(by_code)} unique active theaters. Fetching JSON-LD details...", flush=True)

    items = [(code, path, name, list(metros)) for code, (path, name, metros) in sorted(by_code.items())]
    theaters: list[dict] = []
    done = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        for res in ex.map(parse_theater_page, items):
            done += 1
            if res and res.get("city") and res.get("state"):
                theaters.append(res)
            if done % 150 == 0 or done == len(items):
                print(f"  parsed {done}/{len(items)} ({len(theaters)} valid)", flush=True)

    theaters.sort(key=lambda t: (t["state"] or "", t["city"] or "", t["name"] or ""))
    OUT_PATH.write_text(json.dumps(theaters, indent=2), encoding="utf-8")
    states = len({t["state"] for t in theaters})
    uniq_cities = len({(t["city"], t["state"]) for t in theaters})
    print(f"[Fandango] Saved {len(theaters)} active theaters across {uniq_cities} cities in {states} states -> {OUT_PATH}", flush=True)


if __name__ == "__main__":
    main()
