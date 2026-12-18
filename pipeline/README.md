# Where2Sit Verified US Theater Data Pipeline

Collects, cross-verifies, and builds the nationwide movie theater & screen-count database for [where2sit.com](https://where2sit.com).

## Architecture

1. **Stage 1 (`collect_fandango.py`)**
   - Queries live Fandango movietimes listings across 65 major US cities (`cities.json`).
   - Fetches each active theater's Schema.org `@type: MovieTheater` JSON-LD for canonical name, street address, city, state, postal code, coordinates, brand, and auditorium amenities.
   - Guarantees every theater from this source is currently open and actively screening films.

2. **Stage 2 (`collect_cinematreasures.py`)**
   - Crawls open listings on [Cinema Treasures](https://cinematreasures.org) for every target city plus every `(state, city)` discovered in Stage 1, with targeted search fallback for neighborhood-level slugs.
   - Parses each theater's detail page for exact verified screen count, open status, venue functions (strictly distinguishing movie theaters from live-performance halls), official chain, previous names, and official website.

3. **Stage 3 (`verify_and_build.py`)**
   - Matches Fandango and Cinema Treasures records via GPS proximity, street address, and normalized name/previous-name similarity.
   - Assigns explicit verification tiers:
     - `verified_multi`: Active Fandango theater matched to open Cinema Treasures record (dual or triple confirmed).
     - `verified_chain`: Active Fandango theater under a major US cinema chain with an unambiguous canonical multiplex screen count.
     - `verified_indie`: Open Cinema Treasures movie-only venue in a major US city whose official website returns live HTTP 200.
   - Excludes live-only venues, closed theaters, and any theater without a verified screen count.
   - Exports `data/verified_theaters.json`, `data/audit_report.json`, `data/discrepancies.json`, and chunked D1 SQL files (`data/sql_chunks/`).

## Running

```bash
python3 pipeline/run_pipeline.py
```

To load verified SQL chunks into Cloudflare D1:

```bash
cd api
for f in ../pipeline/data/sql_chunks/*.sql; do
  ./node_modules/.bin/wrangler d1 execute where2sit --remote --file "$f"
done
```
