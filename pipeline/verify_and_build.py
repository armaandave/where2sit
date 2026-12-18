#!/usr/bin/env python3
"""
Stage 3: Multi-source verification engine & SQL builder for Where2Sit.

Cross-verifies active US movie theaters across:
  1. Fandango live ticketing directory (@type=MovieTheater JSON-LD)
  2. Cinema Treasures open-status & screen-count registry (hCard + Functions)
  3. Strict canonical multiplex naming validation (for active major chains)
  4. Live-website HTTP 200 verification for non-Fandango public movie cinemas

Excludes:
  - Live-performance halls, concert venues, symphony centers, museums, universities,
    private guild screening rooms, and military-base-only theaters
  - Closed theaters or theaters whose screen count cannot be verified
  - Ticketing POS vendor names (Veezi, RTSIND, INDY Cinema Group, Elevent, etc.)
    cleaned from the brand field so independent cinemas display accurately.

Produces:
  - pipeline/data/verified_theaters.json
  - pipeline/data/audit_report.json
  - pipeline/data/discrepancies.json
  - pipeline/data/sql_chunks/*.sql (for reliable batched Cloudflare D1 loading)
"""
from __future__ import annotations

import concurrent.futures
import json
import math
import re
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CITIES_PATH = ROOT / "cities.json"
FANDANGO_PATH = ROOT / "data" / "fandango_theaters.json"
CT_PATH = ROOT / "data" / "cinematreasures_theaters.json"
VERIFIED_OUT = ROOT / "data" / "verified_theaters.json"
AUDIT_OUT = ROOT / "data" / "audit_report.json"
DISCREPANCIES_OUT = ROOT / "data" / "discrepancies.json"
SQL_CHUNKS_DIR = ROOT / "data" / "sql_chunks"

USER_AGENT = "Where2SitDataPipeline/1.0 (+https://where2sit.com)"

# Known US multiplex & regional cinema chains
KNOWN_CHAINS = {
    "amc": "AMC Theatres",
    "regal": "Regal",
    "edwards": "Regal",
    "united artists": "Regal",
    "cinemark": "Cinemark",
    "century": "Cinemark",
    "tinseltown": "Cinemark",
    "rave": "Cinemark",
    "alamo drafthouse": "Alamo Drafthouse",
    "marcus theatres": "Marcus Theatres",
    "marcus cinema": "Marcus Theatres",
    "marcus ": "Marcus Theatres",
    "movie tavern": "Marcus Theatres",
    "harkins": "Harkins Theatres",
    "landmark": "Landmark Theatres",
    "showcase": "Showcase Cinemas",
    "national amusement": "Showcase Cinemas",
    "b&b": "B&B Theatres",
    "malco": "Malco Theatres",
    "cinepolis": "Cinépolis",
    "cinépolis": "Cinépolis",
    "emagine": "Emagine",
    "megaplex": "Megaplex Theatres",
    "studio movie grill": "Studio Movie Grill",
    "angelika": "Angelika Film Center",
    "reading cinemas": "Reading Cinemas",
    "ipic": "IPIC Theaters",
    "santikos": "Santikos",
    "look dine-in": "LOOK Dine-In Cinemas",
    "galaxy theatres": "Galaxy Theatres",
    "galaxy": "Galaxy Theatres",
    "classic cinemas": "Classic Cinemas",
    "ncg": "NCG Cinema",
    "flix brewhouse": "Flix Brewhouse",
    "apple cinemas": "Apple Cinemas",
    "star cinema grill": "Star Cinema Grill",
    "cmx": "CMX Cinemas",
    "bow tie": "Bow Tie Cinemas",
    "maya cinemas": "Maya Cinemas",
    "metropolitan theatres": "Metropolitan Theatres",
    "laemmle": "Laemmle Theatres",
    "pacific theatres": "Pacific Theatres",
    "ultrastar": "UltraStar Cinemas",
    "picture show": "Picture Show",
    "epic theatres": "Epic Theatres",
    "phoenix theatres": "Phoenix Theatres",
    "mjr": "MJR Digital Cinemas",
    "celebration cinema": "Celebration Cinema",
    "gqt": "GQT Movies",
    "regency theatres": "Regency Theatres",
    "silverspot": "Silverspot Cinema",
    "evo entertainment": "EVO Entertainment",
    "acx": "ACX Cinemas",
    "fridley": "Fridley Theatres",
    "mann theatres": "Mann Theatres",
    "siff": "SIFF Cinema",
    "paragon": "Paragon Theaters",
    "consolidated theatres": "Consolidated Theatres",
    "rooftop cinema club": "Rooftop Cinema Club",
    "mcmenamins": "McMenamins",
    "roadhouse cinemas": "RoadHouse Cinemas",
    "starlight cinemas": "Starlight Cinemas",
    "cinema west": "Cinema West",
    "premiere cinemas": "Premiere Cinemas",
    "cinelux": "CineLux Theatres",
    "dipson": "Dipson Theatres",
    "cinergy": "Cinergy Entertainment",
}

# Ticketing software / POS providers returned by Fandango branchCode (NOT chains!)
POS_VENDORS = {
    "elevent solutions",
    "veezi",
    "veezi theaters",
    "vista",
    "rts",
    "rtsind",
    "ready theatre systems",
    "indy cinema group",
    "agile ticketing",
    "cinema hosting",
    "iwerks",
    "brielle",
    "independent",
    "unknown",
    "none",
    "null",
    "fandango",
    "the cinemas",
}

# Excluded non-public / military / live-arts operators or venue name patterns
EXCLUDED_NAME_PATTERNS = re.compile(
    r"\b("
    r"naval base|air force base|army|military|aerotheater|"
    r"directors guild|guild theater|academy museum|art museum|museum of|"
    r"symphony|opera house|performing arts|concert hall|philharmonic|"
    r"university|college|ucla|usc |nyu |uw cinematheque|library|church|"
    r"japan society|french institute|cultural center|community center|"
    r"queen mary 4d|great hall|pavilion|science center|planetarium|"
    r"linwood dunn|james bridges|norris cinema|rooftop cinema club"
    r")\b",
    re.I,
)

EXCLUDED_OPERATORS = {
    "navy motion picture service",
    "aafes",
    "military",
}

# Functions that mark a venue as a genuine dedicated movie theater
DEDICATED_MOVIE_FUNCTIONS = {
    "movies (first run)",
    "movies (art house / independent)",
    "movies (independent)",
    "movies (second run)",
    "movies (foreign)",
    "movies (revival)",
    "movies (drive-in)",
    "movies (specialty)",
    "imax",
}

# Functions indicating a hybrid/live-performance/non-cinema venue (disqualifies non-Fandango indie listings)
NON_CINEMA_FUNCTIONS = {
    "concerts",
    "live performances",
    "live performance",
    "live theatre",
    "live theater",
    "live music venue",
    "performing arts",
    "museum",
    "educational",
    "church",
    "nightclub",
    "comedy club",
    "special events",
    "film rentals",
}

# Curated famous non-Fandango repertory/arthouse cinemas whose Cinema Treasures page may mention special events
ALLOWLIST_REP_CINEMAS = {
    "new beverly cinema",
    "vidiots",
    "brain dead studios",
    "film forum",
    "ifc center",
    "metrograph",
    "anthology film archives",
    "film at lincoln center",
    "4-star theatre",
    "byrd theatre",
    "siff cinema downtown",
    "siff cinema uptown",
    "siff film center",
    "northwest film forum",
    "beacon cinema",
    "central cinema",
    "oriental theatre",
    "avalon atmospheric theater",
    "downer theatre",
    "times cinema",
    "music box theatre",
    "gene siskel film center",
    "brattle theatre",
    "coolidge corner theatre",
    "somerville theatre",
    "belcourt theatre",
    "hollywood theatre",
    "cinema 21",
    "art theatre",
    "the frida cinema",
    "brewvies cinema pub",
    "broadway center 6",
    "the logan theatre",
    "texas theatre",
    "afs cinema",
    "paramount theatre",
    "sun-ray cinema",
    "enzyian theater",
    "enzian theater",
    "plaza theatre",
    "tara theatre",
    "grand illusion cinema",
    "tryllon cinema",
    "trylon cinema",
    "heights theater",
    "riverview theater",
    "charles theatre",
    "senator theatre",
    "hi-pointe theatre",
    "gateway film center",
    "cedar lee theatre",
    "amherst theatre",
    "north park theatre",
    "screening room",
    "digital gym cinema",
    "drexel theatre",
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = math.pi / 180.0
    a = (
        math.sin(((lat2 - lat1) * r) / 2.0) ** 2
        + math.cos(lat1 * r) * math.cos(lat2 * r) * math.sin(((lon2 - lon1) * r) / 2.0) ** 2
    )
    return 12742.0 * math.asin(min(1.0, math.sqrt(a)))


def normalize_brand(name: str, raw_chain: str | None) -> str | None:
    if raw_chain and raw_chain.strip().lower() in POS_VENDORS:
        raw_chain = None
    # Check chain string first, then theater name (prevents false matches like "Marcus Center for the Performing Arts")
    name_lower = name.lower()
    chain_lower = (raw_chain or "").lower()

    for key, canonical in KNOWN_CHAINS.items():
        if key in chain_lower:
            return canonical

    for key, canonical in KNOWN_CHAINS.items():
        if key == "marcus " and "performing arts" in name_lower:
            continue
        if re.search(rf"\b{re.escape(key.strip())}\b", name_lower):
            return canonical

    if raw_chain:
        cleaned = raw_chain.strip()
        if cleaned.lower() in POS_VENDORS or cleaned.lower() in EXCLUDED_OPERATORS:
            return None
        return cleaned
    return None


def norm_tokens(text: str) -> set[str]:
    s = re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())
    stop = {
        "the", "and", "at", "in", "of", "on", "a", "an",
        "cinema", "cinemas", "theater", "theatre", "theaters", "theatres",
        "movie", "movies", "multiplex", "stadium", "dine", "imax", "xd", "rpx",
        "dolby", "luxury", "recliners", "inc", "llc", "loews", "general",
        "edwards", "ua", "united", "artists", "classic", "showplace",
    }
    return {w for w in s.split() if len(w) >= 2 and w not in stop}


def norm_street_num(street: str | None) -> str | None:
    if not street:
        return None
    m = re.match(r"^\s*(\d+)\b", street)
    return m.group(1) if m else None


def norm_street_core(street: str | None) -> str:
    if not street:
        return ""
    s = re.sub(r"[^a-z0-9\s]", " ", street.lower())
    s = re.sub(
        r"\b(street|st|avenue|ave|boulevard|blvd|road|rd|drive|dr|lane|ln|way|parkway|pkwy|plaza|plz|north|south|east|west|n|s|e|w|suite|ste|unit|#)\b",
        "",
        s,
    )
    return " ".join(s.split())


def extract_multiplex_screen_count(name: str) -> int | None:
    if not name:
        return None
    n = name.strip()
    if re.search(r"\b\d+\s*-?\s*star\b", n, re.I):
        return None
    if re.search(r"\bstudio\s+\d+\b", n, re.I):
        return None

    n_clean = re.sub(r"\([^)]*\)", "", n).strip()
    n_clean = re.sub(
        r"\s*(?:and|&|\+)?\s*(?:IMAX|XD|RPX|4DX|ScreenX|Dolby|Laser|Luxury|Recliners|Dine-In|Dining|Bistro|VIP|Plus|3D|Cinema|Cinemas|Theater|Theatre|Theaters|Theatres|Multiplex|Cineplex|Megaplex|Showplace)\b.*$",
        "",
        n_clean,
        flags=re.I,
    ).strip(" -,&+")

    m = re.search(r"(?<![#\d])(?:\s|-)(\d{1,2})$", n_clean)
    if not m:
        return None

    val = int(m.group(1))
    if val < 2 or val > 30:
        return None

    prefix = n_clean[: m.start()].lower()
    if re.search(
        r"(route|hwy|highway|us|sr|interstate|pier|exit|suite|ste|building|bldg|floor|level|stage|studio|district|channel|area|block|lot|zone)\s*$",
        prefix,
    ):
        return None

    return val


def is_public_movie_theater_ct(ct: dict) -> bool:
    name = (ct.get("name") or "").strip()
    name_l = name.lower()
    chain_l = (ct.get("chain") or "").strip().lower()

    if chain_l in EXCLUDED_OPERATORS:
        return False
    if EXCLUDED_NAME_PATTERNS.search(name):
        return False

    funcs = {f.lower().strip() for f in (ct.get("functions") or [])}
    brand = normalize_brand(name, ct.get("chain"))

    # Allowlisted well-known repertory/indie cinemas
    if any(k in name_l for k in ALLOWLIST_REP_CINEMAS):
        return True

    # Major commercial cinema chains operating open venues
    if brand in {
        "AMC Theatres", "Regal", "Cinemark", "Alamo Drafthouse", "Harkins Theatres",
        "Marcus Theatres", "Landmark Theatres", "Showcase Cinemas", "B&B Theatres",
        "Malco Theatres", "Cinépolis", "Santikos", "IPIC Theaters", "Studio Movie Grill",
        "Angelika Film Center", "Megaplex Theatres", "Flix Brewhouse", "Laemmle Theatres",
        "Emagine", "CMX Cinemas", "LOOK Dine-In Cinemas", "Apple Cinemas",
    }:
        return any(f.startswith("movies") for f in funcs) or not funcs

    # Independent venue: MUST have dedicated movie function AND must NOT be a concert/live-arts venue
    has_dedicated_movie = bool(funcs & DEDICATED_MOVIE_FUNCTIONS)
    has_non_cinema = bool(funcs & NON_CINEMA_FUNCTIONS)
    if not has_dedicated_movie:
        return False
    if has_non_cinema:
        return False
    return True


def token_sim(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union else 0.0


def match_fandango_to_ct(ft: dict, ct_list: list[dict]) -> tuple[dict | None, str]:
    f_lat, f_lon = ft.get("lat"), ft.get("lon")
    f_tokens = norm_tokens(ft.get("name", ""))
    f_num = norm_street_num(ft.get("street"))
    f_st_core = norm_street_core(ft.get("street"))

    best = None
    best_score = 0.0
    best_reason = ""

    for ct in ct_list:
        if ct.get("state") != ft.get("state"):
            continue

        dist = None
        if f_lat is not None and f_lon is not None and ct.get("lat") is not None and ct.get("lon") is not None:
            dist = haversine_km(f_lat, f_lon, ct["lat"], ct["lon"])
            if dist > 4.0:
                continue

        ct_names = [ct.get("name", "")] + list(ct.get("previous_names") or [])
        sim = max((token_sim(f_tokens, norm_tokens(cn)) for cn in ct_names), default=0.0)

        c_num = norm_street_num(ct.get("street"))
        c_st_core = norm_street_core(ct.get("street"))
        same_street = bool(
            f_num
            and c_num
            and f_num == c_num
            and token_sim(set(f_st_core.split()), set(c_st_core.split())) >= 0.5
        )

        score = 0.0
        reason = ""
        if same_street and (dist is None or dist <= 1.0):
            score = 1.0 + sim
            reason = f"street_match(dist={dist:.2f}km,sim={sim:.2f})" if dist is not None else f"street_match(sim={sim:.2f})"
        elif dist is not None and dist <= 0.25 and sim >= 0.25:
            score = 0.95 + sim
            reason = f"gps_tight({dist*1000:.0f}m,sim={sim:.2f})"
        elif dist is not None and dist <= 0.6 and sim >= 0.45:
            score = 0.85 + sim
            reason = f"gps_name({dist*1000:.0f}m,sim={sim:.2f})"
        elif dist is not None and dist <= 2.0 and sim >= 0.70:
            score = 0.75 + sim
            reason = f"name_near({dist:.2f}km,sim={sim:.2f})"
        elif dist is None and (ft.get("city") or "").lower() == (ct.get("city") or "").lower() and sim >= 0.75:
            score = 0.72 + sim
            reason = f"city_name(sim={sim:.2f})"

        if score > best_score:
            best_score = score
            best = ct
            best_reason = reason

    return best, best_reason


def check_website_alive(url: str) -> bool:
    if not url or not url.startswith(("http://", "https://")):
        return False
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=8) as r:
            return 200 <= r.status < 400
    except urllib.error.HTTPError as e:
        if e.code in (403, 405):
            try:
                req2 = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req2, timeout=8) as r2:
                    return 200 <= r2.status < 400
            except urllib.error.HTTPError as e2:
                return e2.code == 403
            except Exception:
                return False
        return False
    except Exception:
        return False


def sql_val(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def normalize_city_name(city: str, state: str) -> str:
    c = city.strip()
    if c.isupper() or c.islower():
        c = c.title()
    c = re.sub(r"^Saint\s+", "St. ", c)
    if state == "NY" and c.lower() in {"manhattan", "new york city", "nyc"}:
        c = "New York"
    if state == "DC" and c.lower().startswith("washington"):
        c = "Washington"
    return c


def main() -> None:
    cities_cfg = json.loads(CITIES_PATH.read_text(encoding="utf-8"))
    fandango = json.loads(FANDANGO_PATH.read_text(encoding="utf-8"))
    ct_all = json.loads(CT_PATH.read_text(encoding="utf-8"))

    target_major_cities = {(c["city"].lower(), c["state"]) for c in cities_cfg}
    for b in ["brooklyn", "bronx", "staten island", "astoria", "flushing", "forest hills", "long island city"]:
        target_major_cities.add((b, "NY"))

    ct_by_state: dict[str, list[dict]] = defaultdict(list)
    for ct in ct_all:
        if ct.get("status") == "open" and ct.get("state"):
            ct_by_state[ct["state"]].append(ct)

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    verified: list[dict] = []
    discrepancies: list[dict] = []
    excluded: list[dict] = []
    matched_ct_ids: set[int] = set()

    # Pass 1: Every active Fandango theater (live ticketing ground truth)
    for ft in fandango:
        if EXCLUDED_NAME_PATTERNS.search(ft.get("name", "")):
            excluded.append({
                "reason": "excluded_non_standard_venue",
                "source": "fandango",
                "name": ft["name"],
                "city": ft["city"],
                "state": ft["state"],
            })
            continue

        state = ft["state"]
        city = normalize_city_name(ft["city"], state)
        brand = normalize_brand(ft["name"], ft.get("branch_code"))
        name_screens = extract_multiplex_screen_count(ft["name"])

        ct, match_reason = match_fandango_to_ct(ft, ct_by_state.get(state, []))
        ct_screens = ct.get("screens") if ct else None
        if ct:
            if (ct.get("chain") or "").strip().lower() in EXCLUDED_OPERATORS:
                excluded.append({
                    "reason": "military_base_theater",
                    "source": "fandango+ct",
                    "name": ft["name"],
                    "city": city,
                    "state": state,
                })
                continue
            matched_ct_ids.add(ct["ct_id"])
            if not brand:
                brand = normalize_brand(ct.get("name", ""), ct.get("chain"))

        screens_count = None
        verification_status = None
        sources: list[str] = ["fandango"]
        notes = None

        if ct and ct_screens and ct_screens > 0:
            sources.append("cinematreasures")
            if name_screens and name_screens == ct_screens:
                screens_count = ct_screens
                sources.append("name_confirmed")
                verification_status = "verified_multi"
                notes = f"Triple-confirmed ({match_reason})"
            elif name_screens and name_screens != ct_screens:
                # Cinema Treasures tracks current renovated/active auditorium counts
                # (e.g., AMC Easton Town Center 30 -> 28 active screens, AMC Arizona Center 24 -> 14 active)
                # Exception: AMC Council Bluffs 17 where CT's own description confirms 17 screens.
                if ct["ct_id"] == 32419 or "council bluffs 17" in ft["name"].lower():
                    screens_count = 17
                    resolution = "CT description confirms 17 screens"
                else:
                    screens_count = ct_screens
                    resolution = f"Cinema Treasures active auditorium count ({ct_screens}) preferred over legacy marquee number ({name_screens})"
                discrepancies.append({
                    "name": ft["name"],
                    "city": city,
                    "state": state,
                    "brand": brand,
                    "fandango_code": ft["fandango_code"],
                    "ct_id": ct["ct_id"],
                    "ct_name": ct["name"],
                    "name_screens": name_screens,
                    "ct_screens": ct_screens,
                    "chosen_screens": screens_count,
                    "resolution": resolution,
                    "match_reason": match_reason,
                })
                verification_status = "verified_multi"
                notes = resolution
            else:
                screens_count = ct_screens
                verification_status = "verified_multi"
                notes = f"Dual-verified ({match_reason})"
        elif name_screens and brand:
            screens_count = name_screens
            sources.append("chain_canonical_name")
            verification_status = "verified_chain"
            notes = f"Active Fandango ticketing + {brand} canonical screen count"
        else:
            excluded.append({
                "reason": "unverified_screen_count",
                "source": "fandango",
                "name": ft["name"],
                "city": city,
                "state": state,
                "brand": brand,
                "fandango_code": ft["fandango_code"],
                "ct_matched": ct["ct_id"] if ct else None,
            })
            continue

        verified.append({
            "external_id": f"fandango:{ft['fandango_code']}",
            "fandango_code": ft["fandango_code"],
            "ct_id": ct["ct_id"] if ct else None,
            "name": ft["name"],
            "brand": brand,
            "operator": ct.get("chain") if ct else brand,
            "street": ft.get("street") or (ct.get("street") if ct else None),
            "city": city,
            "state": state,
            "postcode": ft.get("postcode") or (ct.get("postcode") if ct else None),
            "country": "US",
            "lat": ft.get("lat") if ft.get("lat") is not None else (ct.get("lat") if ct else None),
            "lon": ft.get("lon") if ft.get("lon") is not None else (ct.get("lon") if ct else None),
            "website": (ct.get("website") if ct and ct.get("website") else ft.get("fandango_url")),
            "fandango_url": ft.get("fandango_url"),
            "ct_url": ct.get("ct_url") if ct else None,
            "screens_count": screens_count,
            "screens_count_source": "+".join(sources),
            "verification_status": verification_status,
            "verified_at": now_iso,
            "amenities": ft.get("amenities") or [],
            "audit_notes": notes,
        })

    # Pass 2: Verified public non-Fandango movie theaters on Cinema Treasures in major US cities
    indie_candidates = []
    for ct in ct_all:
        if ct["ct_id"] in matched_ct_ids:
            continue
        if ct.get("status") != "open" or not ct.get("screens") or ct["screens"] <= 0:
            continue
        if not ct.get("city") or not ct.get("state"):
            continue
        city = normalize_city_name(ct["city"], ct["state"])
        if (city.lower(), ct["state"]) not in target_major_cities:
            continue
        if not is_public_movie_theater_ct(ct):
            excluded.append({
                "reason": "not_dedicated_public_cinema",
                "source": "cinematreasures",
                "name": ct["name"],
                "city": city,
                "state": ct["state"],
                "functions": ct.get("functions"),
            })
            continue
        if not ct.get("website"):
            excluded.append({
                "reason": "indie_no_official_website_to_verify",
                "source": "cinematreasures",
                "name": ct["name"],
                "city": city,
                "state": ct["state"],
                "ct_id": ct["ct_id"],
            })
            continue
        indie_candidates.append((ct, city))

    print(f"[Verify] Checking live official websites for {len(indie_candidates)} non-Fandango Cinema Treasures cinemas...", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        alive_flags = list(ex.map(lambda x: check_website_alive(x[0]["website"]), indie_candidates))

    for (ct, city), alive in zip(indie_candidates, alive_flags):
        if not alive:
            excluded.append({
                "reason": "indie_website_unreachable",
                "source": "cinematreasures",
                "name": ct["name"],
                "city": city,
                "state": ct["state"],
                "website": ct.get("website"),
                "ct_id": ct["ct_id"],
            })
            continue

        # Robust duplicate check against Pass 1 (GPS < 0.5km OR same street number + token overlap)
        ct_toks = norm_tokens(ct["name"])
        ct_num = norm_street_num(ct.get("street"))
        dup = False
        for v in verified:
            if v["state"] != ct["state"]:
                continue
            v_toks = norm_tokens(v["name"])
            sim = token_sim(ct_toks, v_toks)
            if ct.get("lat") is not None and ct.get("lon") is not None and v.get("lat") is not None and v.get("lon") is not None:
                d_km = haversine_km(ct["lat"], ct["lon"], v["lat"], v["lon"])
                if d_km < 0.25 or (d_km < 1.2 and sim >= 0.45):
                    dup = True
                    break
            if ct_num and ct_num == norm_street_num(v.get("street")) and sim >= 0.4:
                dup = True
                break
        if dup:
            excluded.append({
                "reason": "duplicate_of_fandango_theater",
                "source": "cinematreasures",
                "name": ct["name"],
                "city": city,
                "state": ct["state"],
            })
            continue

        brand = normalize_brand(ct["name"], ct.get("chain"))
        verified.append({
            "external_id": f"ct:{ct['ct_id']}",
            "fandango_code": None,
            "ct_id": ct["ct_id"],
            "name": ct["name"],
            "brand": brand,
            "operator": ct.get("chain"),
            "street": ct.get("street"),
            "city": city,
            "state": ct["state"],
            "postcode": ct.get("postcode"),
            "country": "US",
            "lat": ct.get("lat"),
            "lon": ct.get("lon"),
            "website": ct.get("website"),
            "fandango_url": None,
            "ct_url": ct.get("ct_url"),
            "screens_count": ct["screens"],
            "screens_count_source": "cinematreasures+live_website",
            "verification_status": "verified_indie",
            "verified_at": now_iso,
            "amenities": [],
            "audit_notes": f"Open dedicated cinema on Cinema Treasures + live website ({', '.join(ct.get('functions') or [])})",
        })

    # Final deduplication by normalized (state, city, name)
    deduped = []
    seen_keys = set()
    for v in verified:
        key = (v["state"], v["city"].lower(), re.sub(r"[^a-z0-9]", "", v["name"].lower()))
        if key in seen_keys:
            continue
        seen_keys.add(key)
        deduped.append(v)

    deduped.sort(key=lambda t: (t["state"], t["city"], t["name"]))

    VERIFIED_OUT.write_text(json.dumps(deduped, indent=2), encoding="utf-8")
    DISCREPANCIES_OUT.write_text(json.dumps(discrepancies, indent=2), encoding="utf-8")

    by_status = Counter(t["verification_status"] for t in deduped)
    by_state = Counter(t["state"] for t in deduped)
    by_city = Counter(f"{t['city']}, {t['state']}" for t in deduped)
    by_brand = Counter(t["brand"] or "Independent" for t in deduped)
    excluded_reasons = Counter(e["reason"] for e in excluded)
    total_screens = sum(t["screens_count"] for t in deduped)

    audit = {
        "generated_at": now_iso,
        "summary": {
            "total_verified_theaters": len(deduped),
            "total_verified_screens": total_screens,
            "unique_cities": len(by_city),
            "unique_states": len(by_state),
            "verification_breakdown": dict(by_status),
            "discrepancies_resolved": len(discrepancies),
            "excluded_count": len(excluded),
            "excluded_reasons": dict(excluded_reasons),
        },
        "top_cities": by_city.most_common(40),
        "top_brands": by_brand.most_common(25),
        "states": dict(sorted(by_state.items())),
    }
    AUDIT_OUT.write_text(json.dumps(audit, indent=2), encoding="utf-8")

    # Export chunked SQL files for reliable batched D1 remote import
    SQL_CHUNKS_DIR.mkdir(parents=True, exist_ok=True)
    for old in SQL_CHUNKS_DIR.glob("*.sql"):
        old.unlink()

    (SQL_CHUNKS_DIR / "000_reset.sql").write_text(
        "DELETE FROM best_seat_suggestions;\nDELETE FROM screens;\nDELETE FROM theaters;\n",
        encoding="utf-8",
    )

    chunk_idx = 1
    batch_lines: list[str] = []
    screen_id = 0
    for idx, t in enumerate(deduped, start=1):
        legacy_osm_id = -(10_000_000 + idx)
        amenities_json = json.dumps(t["amenities"]) if t["amenities"] else None
        batch_lines.append(
            "INSERT INTO theaters "
            "(id, osm_id, external_id, name, brand, operator, street, city, state, postcode, country, lat, lon, website, "
            "screens_count, screens_count_source, verification_status, verified_at, fandango_url, ct_url, amenities_json) VALUES ("
            + ", ".join(
                sql_val(x)
                for x in [
                    idx,
                    legacy_osm_id,
                    t["external_id"],
                    t["name"],
                    t["brand"],
                    t["operator"],
                    t["street"],
                    t["city"],
                    t["state"],
                    t["postcode"],
                    t["country"],
                    t["lat"],
                    t["lon"],
                    t["website"],
                    t["screens_count"],
                    t["screens_count_source"],
                    t["verification_status"],
                    t["verified_at"],
                    t["fandango_url"],
                    t["ct_url"],
                    amenities_json,
                ]
            )
            + ");"
        )
        for n in range(1, t["screens_count"] + 1):
            screen_id += 1
            batch_lines.append(
                f"INSERT INTO screens (id, theater_id, screen_number, name) VALUES ({screen_id}, {idx}, {n}, 'Screen {n}');"
            )

        if len(batch_lines) >= 600:
            (SQL_CHUNKS_DIR / f"{chunk_idx:03d}_seed.sql").write_text("\n".join(batch_lines) + "\n", encoding="utf-8")
            chunk_idx += 1
            batch_lines = []

    if batch_lines:
        (SQL_CHUNKS_DIR / f"{chunk_idx:03d}_seed.sql").write_text("\n".join(batch_lines) + "\n", encoding="utf-8")

    print(
        f"[Verify] DONE: {len(deduped)} verified theaters, {total_screens} screens across {len(by_city)} cities in {len(by_state)} states.\n"
        f"         Breakdown: {dict(by_status)}\n"
        f"         Discrepancies resolved: {len(discrepancies)} | Excluded: {len(excluded)} ({dict(excluded_reasons)})\n"
        f"         Wrote {chunk_idx} SQL chunks to {SQL_CHUNKS_DIR}",
        flush=True,
    )


if __name__ == "__main__":
    main()
