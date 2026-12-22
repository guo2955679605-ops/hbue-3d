import json
import math

with open(r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\data\hbue_osm.json", "r", encoding="utf-8") as f:
    data = json.load(f)

elements = data["elements"]
nodes = {e["id"]: (e["lat"], e["lon"]) for e in elements if e["type"] == "node"}
ways = [e for e in elements if e["type"] == "way"]

# Find campus boundary
campus_way = None
for w in ways:
    if w.get("tags", {}).get("name") == "湖北经济学院":
        campus_way = w
        break

if campus_way:
    pts = [nodes[nid] for nid in campus_way["nodes"] if nid in nodes]
    lats = [p[0] for p in pts]
    lons = [p[1] for p in pts]
    print(f"Campus boundary way {campus_way['id']}: lat [{min(lats):.6f}, {max(lats):.6f}], lon [{min(lons):.6f}, {max(lons):.6f}]")
    clat = (min(lats) + max(lats)) / 2
    clon = (min(lons) + max(lons)) / 2
else:
    clat, clon = 30.42028, 114.42983
    print("Campus boundary not found, using default center")

M_PER_LAT = 111320.0
M_PER_LON = 111320.0 * math.cos(math.radians(clat))

def to_xz(lat, lon):
    x = (lon - clon) * M_PER_LON
    z = -(lat - clat) * M_PER_LAT
    return round(x, 1), round(z, 1)

if campus_way:
    cpts = [to_xz(*nodes[nid]) for nid in campus_way["nodes"] if nid in nodes]
    xs = [p[0] for p in cpts]
    zs = [p[1] for p in cpts]
    print(f"Campus local meters: X [{min(xs)}, {max(xs)}] (width {max(xs)-min(xs):.0f}m), Z [{min(zs)}, {max(zs)}] (height {max(zs)-min(zs):.0f}m)")

def poly_centroid(nids):
    pts = [to_xz(*nodes[nid]) for nid in nids if nid in nodes]
    if not pts:
        return (0, 0)
    return (round(sum(p[0] for p in pts)/len(pts), 1), round(sum(p[1] for p in pts)/len(pts), 1))

print("\n=== ALL NAMED WAYS (non-highway) ===")
for w in ways:
    t = w.get("tags", {})
    name = t.get("name")
    if name and "highway" not in t:
        cx, cz = poly_centroid(w["nodes"])
        print(f"  {name:20s} | ({cx:6.1f}, {cz:6.1f}) | bldg={t.get('building')} | leisure={t.get('leisure')} | sport={t.get('sport')} | natural={t.get('natural')} | amenity={t.get('amenity')} | landuse={t.get('landuse')}")

print("\n=== ALL LEISURE / SPORT / WATER WAYS (even unnamed) ===")
for w in ways:
    t = w.get("tags", {})
    if any(k in t for k in ("leisure", "sport", "waterway", "water")) or t.get("natural") == "water":
        cx, cz = poly_centroid(w["nodes"])
        print(f"  {str(t.get('name')):18s} | ({cx:6.1f}, {cz:6.1f}) | leisure={t.get('leisure')} | sport={t.get('sport')} | natural={t.get('natural')} | water={t.get('water')} | waterway={t.get('waterway')}")
