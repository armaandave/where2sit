"""Pull amenity=cinema out of Geofabrik .osm.pbf extracts into Overpass-style
JSON, for when the Overpass API is down. Needs `pip install osmium`.

    python scripts/extract-cinemas.py WA:washington.osm.pbf CA:norcal.osm.pbf ... > cinemas.json
"""
import json
import sys

import osmium


class Cinemas(osmium.SimpleHandler):
    def __init__(self, state):
        super().__init__()
        self.state = state
        self.out = []

    def add(self, kind, osm_id, lat, lon, tags):
        self.out.append({"type": kind, "id": osm_id, "lat": lat, "lon": lon,
                         "state": self.state, "tags": dict(tags)})

    def node(self, n):
        if n.tags.get("amenity") == "cinema" and n.location.valid():
            self.add("node", n.id, n.location.lat, n.location.lon, n.tags)

    def area(self, a):
        # Closed ways and multipolygon relations; centroid of the outer rings.
        if a.tags.get("amenity") != "cinema":
            return
        pts = [(nr.lat, nr.lon) for ring in a.outer_rings() for nr in ring if nr.location.valid()]
        if not pts:
            return
        lat = sum(p[0] for p in pts) / len(pts)
        lon = sum(p[1] for p in pts) / len(pts)
        kind, osm_id = ("way", a.orig_id()) if a.from_way() else ("relation", a.orig_id())
        self.add(kind, osm_id, lat, lon, a.tags)


elements = []
for arg in sys.argv[1:]:
    state, path = arg.split(":", 1)
    h = Cinemas(state)
    h.apply_file(path, locations=True)
    print(f"{path}: {len(h.out)} cinemas", file=sys.stderr)
    elements.extend(h.out)

json.dump(elements, sys.stdout, indent=0)
