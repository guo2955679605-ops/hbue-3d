import json
import os
import urllib.request
import urllib.parse

os.makedirs(r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\data", exist_ok=True)
out_path = r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\data\hbue_osm.json"

bbox = "30.4120,114.4198,30.4285,114.4395"
query = f"""[out:json][timeout:45];
(
  way["building"]({bbox});
  relation["building"]({bbox});
  way["highway"]({bbox});
  way["natural"]({bbox});
  relation["natural"]({bbox});
  way["waterway"]({bbox});
  way["water"]({bbox});
  way["leisure"]({bbox});
  way["landuse"]({bbox});
  way["amenity"]({bbox});
  way["sport"]({bbox});
  node["name"]({bbox});
  way["name"]({bbox});
  node["barrier"="gate"]({bbox});
  node["entrance"]({bbox});
);
out body;
>;
out skel qt;
"""

endpoints = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

data = None
for url in endpoints:
    try:
        print(f"Trying {url} ...")
        req = urllib.request.Request(
            url,
            data=urllib.parse.urlencode({"data": query}).encode("utf-8"),
            headers={
                "User-Agent": "HBUE-3D-Campus-Builder/1.0 (educational project)",
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            print(f"Success from {url}: {len(data.get('elements', []))} elements")
            break
    except Exception as e:
        print(f"Failed {url}: {e}")

if not data:
    raise SystemExit("All Overpass endpoints failed")

with open(out_path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False)

# Print summary
elements = data.get("elements", [])
nodes = {e["id"]: e for e in elements if e["type"] == "node"}
ways = [e for e in elements if e["type"] == "way"]
rels = [e for e in elements if e["type"] == "relation"]

buildings = [w for w in ways if "building" in w.get("tags", {})]
highways = [w for w in ways if "highway" in w.get("tags", {})]
waters = [w for w in ways if w.get("tags", {}).get("natural") == "water" or "waterway" in w.get("tags", {}) or "water" in w.get("tags", {})]
leisures = [w for w in ways if "leisure" in w.get("tags", {}) or "sport" in w.get("tags", {})]
named_ways = [w for w in ways if "name" in w.get("tags", {})]
named_nodes = [n for n in nodes.values() if "name" in n.get("tags", {})]

print(f"Nodes: {len(nodes)}, Ways: {len(ways)}, Relations: {len(rels)}")
print(f"Buildings: {len(buildings)}, Highways: {len(highways)}, Waters: {len(waters)}, Leisure/Sport: {len(leisures)}")
print(f"Named ways: {len(named_ways)}, Named nodes: {len(named_nodes)}")
print("\nSample named ways:")
for w in named_ways[:60]:
    t = w.get("tags", {})
    print(f"  - {t.get('name')} | bldg={t.get('building')} | levels={t.get('building:levels')} | leisure={t.get('leisure')} | natural={t.get('natural')} | amenity={t.get('amenity')}")
print("\nSample named nodes:")
for n in named_nodes[:60]:
    t = n.get("tags", {})
    print(f"  - {t.get('name')} | amenity={t.get('amenity')} | barrier={t.get('barrier')} | entrance={t.get('entrance')}")
