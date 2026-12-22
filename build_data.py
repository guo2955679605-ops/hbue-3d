import json
import math
import os

with open(r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\data\hbue_osm.json", "r", encoding="utf-8") as f:
    osm = json.load(f)

elements = osm["elements"]
nodes = {e["id"]: (e["lat"], e["lon"]) for e in elements if e["type"] == "node"}
ways = [e for e in elements if e["type"] == "way"]

# Campus center (from way 908384239)
CLAT = 30.420227
CLON = 114.429656
MLAT = 111320.0
MLON = 111320.0 * math.cos(math.radians(CLAT))

# Tight slab bounds around HBUE campus (meters)
# Campus buildings span roughly X: [-620, 680], Z: [-640, 690]
SLAB_MIN_X, SLAB_MAX_X = -680.0, 740.0
SLAB_MIN_Z, SLAB_MAX_Z = -680.0, 740.0
SHIFT_X = (SLAB_MIN_X + SLAB_MAX_X) / 2.0  # +30
SHIFT_Z = (SLAB_MIN_Z + SLAB_MAX_Z) / 2.0  # +30
HALF_W = (SLAB_MAX_X - SLAB_MIN_X) / 2.0   # 710
HALF_D = (SLAB_MAX_Z - SLAB_MIN_Z) / 2.0   # 710

def to_xz(lat, lon):
    x = (lon - CLON) * MLON - SHIFT_X
    z = -(lat - CLAT) * MLAT - SHIFT_Z
    return round(x, 1), round(z, 1)

def in_slab(x, z, margin=0.0):
    return (-HALF_W + margin) <= x <= (HALF_W - margin) and (-HALF_D + margin) <= z <= (HALF_D - margin)

def poly_area(pts):
    if len(pts) < 3:
        return 0.0
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return abs(s) * 0.5

def centroid(pts):
    return (round(sum(p[0] for p in pts) / len(pts), 1), round(sum(p[1] for p in pts) / len(pts), 1))

def clamp_pt(x, z, m=8.0):
    return (round(max(-HALF_W + m, min(HALF_W - m, x)), 1),
            round(max(-HALF_D + m, min(HALF_D - m, z)), 1))

# Special known building overrides by OSM way ID (from our inspection)
SPECIAL_NAMES = {
    101928084: ("图书馆", "library", 28.0),
    101939172: ("实验楼群", "teaching", 22.0),
    101941201: ("明辨楼", "teaching", 23.0),
}

# Rich descriptions for landmark / major campus buildings (shown on click)
BUILDING_INFO = {
    "图书馆": "藏龙岛校区核心地标，坐落于藏龙湖畔，三面环水，馆藏文献丰富，是经院学子研学打卡的标志性建筑。",
    "行政楼": "学校行政办公中枢，坐北朝南，前方为校训石广场与升旗台，镌刻“厚德、博学、经世、济民”校训。",
    "大学生活动中心": "集礼堂、社团活动室与文艺展演于一体的综合性文化中心，临湖而建，与图书馆隔水相望。",
    "室内体育馆": "现代化大跨度网壳屋盖体育馆，承办校内外大型体育赛事、毕业典礼与文艺晚会。",
    "学术交流中心": "校内高端会议与学术接待中心，环境清幽，毗邻藏龙湖西岸。",
    "逸夫教学楼": "主要公共教学楼之一，设施完善，建筑呈规整学院派合院格局。",
    "知行楼": "靠近藏龙湖东岸的核心教学楼，得名于“知行合一”。",
    "群贤楼": "位于东区樱花大道旁的经典教学楼群，春日樱花掩映，景致宜人。",
    "明辨楼": "东区规模宏大的教学建筑群，取意“慎思明辨”。",
    "法商学院综合楼": "湖北经济学院法商学院核心教学办公综合楼，位于校区西南侧。",
    "人文艺术楼": "新闻、艺术与人文类院系教学楼，建筑造型富有现代设计感。",
    "一粟堂": "学生北区人气食堂，取意“沧海一粟”，菜品丰富多元。",
    "三清园": "位于北苑与东区之间的学生食堂，环境宽敞明亮。",
    "九华厅": "西区大型学生生活与餐饮服务中心，紧邻竹园与梅园宿舍区。",
    "七品居": "西区特色食堂与商业生活区，深受学生喜爱。",
    "西区运动场": "标准 400 米塑胶田径场与天然草坪足球场，配备西侧观赛看台与高杆照明。",
    "东区运动场": "标准 400 米塑胶田径场与球类综合运动区，紧邻桔园与一粟堂。",
    "藏龙湖": "贯穿校园南北的核心景观水系，湖岸杨柳依依、拱桥飞架，将图书馆与校园各功能区柔美串联。",
    "清风塘": "位于行政楼东侧的静谧景观水塘，沿岸樱花与垂柳交错，清风徐来。",
    "碧荷塘": "校区东北角景观荷塘，夏日荷叶田田、清香远溢。",
    "樱花大道": "湖北经济学院春日网红打卡地，每年三月如云似雪、落英缤纷。",
}

buildings = []
waters = []
roads = []
bridges = []
pitches = []
tracks = []
greens = []
campus_poly = []
pois = []
seen_poi_names = set()

def simplify_close_pts(pts, min_dist=1.2):
    if len(pts) < 3:
        return pts
    res = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - res[-1][0], p[1] - res[-1][1]) >= min_dist:
            res.append(p)
    if len(res) >= 3 and math.hypot(res[0][0] - res[-1][0], res[0][1] - res[-1][1]) < min_dist:
        res.pop()
    return res

def add_poi(name, x, z, cat, priority=2):
    if not name or name in seen_poi_names:
        return
    if not in_slab(x, z, 15):
        return
    seen_poi_names.add(name)
    pois.append({"n": name, "x": round(x, 1), "z": round(z, 1), "c": cat, "p": priority})

def classify_building(name, tags, area, wid):
    if wid in SPECIAL_NAMES:
        nm, cat, h = SPECIAL_NAMES[wid]
        return nm, cat, h
    nm = name or ""
    btype = tags.get("building", "yes")
    levels = tags.get("building:levels")
    base_h = float(levels) * 3.6 if levels and levels.replace(".", "", 1).isdigit() else None

    if "图书馆" in nm:
        return nm, "library", base_h or 28.0
    if "行政楼" in nm:
        return "行政楼", "admin", base_h or 26.0
    if "体育馆" in nm or tags.get("leisure") == "stadium":
        return nm or "室内体育馆", "stadium", base_h or 22.0
    if any(k in nm for k in ("活动中心", "学术交流", "艺术楼")):
        return nm, "landmark", base_h or 22.0
    if any(k in nm for k in ("教学楼", "群贤楼", "知行楼", "逸夫", "法商学院", "笃行楼", "实验楼", "明辨楼")):
        return nm, "teaching", base_h or 21.0
    if any(k in nm for k in ("一粟堂", "三清园", "九华厅", "七品居", "商业", "美食")):
        return nm, "canteen", base_h or 13.5
    if "医院" in nm or btype == "hospital":
        return nm or "校医院", "public", base_h or 15.0
    if any(k in nm for k in ("桔", "栎", "竹", "梅", "桂苑", "枫苑", "宿舍")) or btype == "dormitory":
        return nm, "dorm", base_h or 18.5
    if btype == "apartments" or btype == "residential" or nm.isdigit():
        return nm, "context", base_h or (24.0 if area < 900 else 16.0)
    # Unnamed buildings inside campus
    if area > 4000:
        return nm, "teaching", base_h or 20.0
    if area > 1800:
        return nm, "dorm", base_h or 17.5
    return nm, "general", base_h or 12.5

# Process ways
for w in ways:
    t = w.get("tags", {})
    nids = w.get("nodes", [])
    pts = [to_xz(*nodes[nid]) for nid in nids if nid in nodes]
    if len(pts) < 2:
        continue

    is_closed = len(nids) >= 4 and nids[0] == nids[-1]
    if is_closed:
        pts_clean = pts[:-1]
    else:
        pts_clean = pts

    # 0. Campus boundary polygon (way 908384239)
    if w["id"] == 908384239 and len(pts_clean) >= 3:
        campus_poly = [clamp_pt(p[0], p[1], 6) for p in simplify_close_pts(pts_clean, 3.0)]
        continue

    # 1. Buildings (including indoor stadium & 实验楼一/二 which were mis-tagged landuse=meadow in OSM)
    is_stadium = t.get("leisure") == "stadium"
    is_lab_mistag = t.get("name") in ("实验楼一", "实验楼二")
    if ("building" in t or is_stadium or is_lab_mistag) and len(pts_clean) >= 3:
        cx, cz = centroid(pts_clean)
        if not in_slab(cx, cz, 12):
            continue
        area = poly_area(pts_clean)
        if area < 45:
            continue
        # Clamp vertices slightly inside slab & clean very close vertices
        cpts = simplify_close_pts([clamp_pt(p[0], p[1], 10) for p in pts_clean], 0.8)
        if len(cpts) < 3:
            continue
        nm, cat, h = classify_building(t.get("name", ""), t, area, w["id"])
        buildings.append({
            "p": cpts,
            "h": round(h, 1),
            "c": cat,
            "n": nm,
        })
        # Add to POIs if meaningful campus building
        if nm and cat != "context" and not nm.isdigit() and nm not in ("宿舍楼", "小高层"):
            prio = 1 if nm in ("图书馆", "行政楼", "大学生活动中心", "室内体育馆", "群贤楼", "知行楼", "法商学院综合楼", "逸夫教学楼", "一粟堂", "明辨楼") else 2
            add_poi(nm, cx, cz, cat, prio)
        continue

    # 2. Water bodies
    if (t.get("natural") == "water" or "water" in t) and len(pts_clean) >= 3:
        cx, cz = centroid(pts_clean)
        # Keep if any point is inside slab
        if not any(in_slab(p[0], p[1], 6) for p in pts_clean):
            continue
        cpts = simplify_close_pts([clamp_pt(p[0], p[1], 8) for p in pts_clean], 1.5)
        if len(cpts) < 3 or poly_area(cpts) < 80:
            continue
        nm = t.get("name", "")
        if not nm and -60 < cx < 60 and -120 < cz < 40:
            nm = "藏龙湖"
        waters.append({"p": cpts, "n": nm})
        if nm:
            prio = 1 if nm in ("藏龙湖", "碧荷塘", "清风塘") else 2
            add_poi(nm, cx, cz, "water", prio)
        continue

    # 2b. Campus green lawns & woodland patches (meadow / forest / wood / recreation_ground)
    lu = t.get("landuse", "")
    nat = t.get("natural", "")
    if (lu in ("meadow", "forest", "recreation_ground") or nat == "wood") and len(pts_clean) >= 3:
        cx, cz = centroid(pts_clean)
        if not in_slab(cx, cz, 12):
            continue
        cpts = simplify_close_pts([clamp_pt(p[0], p[1], 10) for p in pts_clean], 1.4)
        if len(cpts) >= 3 and poly_area(cpts) >= 120:
            gtype = "f" if (lu == "forest" or nat == "wood") else "m"
            greens.append({"p": cpts, "k": gtype})
        continue

    # 3. Sports tracks & pitches
    if t.get("leisure") == "track" and len(pts_clean) >= 4:
        cx, cz = centroid(pts_clean)
        if in_slab(cx, cz, 12):
            cpts = [clamp_pt(p[0], p[1], 10) for p in pts_clean]
            nm = t.get("name", "")
            if not nm and cz < -300 and cx > -200:
                nm = "东区运动场"
            tracks.append({"p": cpts, "n": nm})
            if nm:
                add_poi(nm, cx, cz, "sport", 1 if "西区" in nm or "东区" in nm else 2)
        continue

    if (t.get("leisure") == "pitch" or "sport" in t) and len(pts_clean) >= 3:
        cx, cz = centroid(pts_clean)
        if in_slab(cx, cz, 12):
            cpts = [clamp_pt(p[0], p[1], 10) for p in pts_clean]
            sport = t.get("sport", "generic")
            pitches.append({"p": cpts, "s": sport})
        continue

    # 4. Roads, walkways & real bridges
    if "highway" in t and len(pts) >= 2:
        hw = t["highway"]
        if hw in ("motorway", "trunk", "primary", "secondary", "tertiary"):
            width = 11.0
            tier = 1
        elif hw in ("residential", "unclassified", "service", "living_street"):
            width = 6.5
            tier = 2
        elif hw in ("footway", "path", "pedestrian", "cycleway", "steps"):
            width = 3.2
            tier = 3
        else:
            width = 5.0
            tier = 2

        if t.get("bridge") == "yes" and len(pts) >= 2:
            if in_slab(pts[0][0], pts[0][1], 8) and in_slab(pts[-1][0], pts[-1][1], 8):
                bridges.append({"p": pts, "w": max(width, 6.2)})

        # Clip segments that are inside slab
        seg = []
        for p in pts:
            if in_slab(p[0], p[1], 4):
                seg.append(p)
            else:
                if len(seg) >= 2:
                    roads.append({"p": seg, "w": width, "t": tier})
                seg = []
        if len(seg) >= 2:
            roads.append({"p": seg, "w": width, "t": tier})

# Real landmark node coordinates extracted from OSM + curated campus gates
landmarks = [
    {"k": "gate", "n": "北二门", "x": -345.4, "z": -307.9, "rot": 0.08},
    {"k": "gate", "n": "东大门", "x": 555.0, "z": -170.0, "rot": 1.57},
    {"k": "gate", "n": "北大门", "x": -215.0, "z": -480.0, "rot": 0.0},
    {"k": "gate", "n": "南大门", "x": -150.0, "z": 590.0, "rot": 0.0},
    {"k": "gate", "n": "西大门", "x": -615.0, "z": -75.0, "rot": 1.57},
    {"k": "motto", "n": "校训石", "x": -293.1, "z": -283.1, "rot": -0.35},
    {"k": "motto", "n": "东区校训石", "x": 462.1, "z": -423.1, "rot": 0.4},
    {"k": "statue", "n": "孔子石像", "x": 357.7, "z": -387.4, "rot": 0.0},
]

# Add curated campus landmarks & gates (based on real HBUE layout)
extra_pois = [
    ("樱花大道", 130.0, -135.0, "scenic", 1),
    ("东大门", 585.0, -140.0, "gate", 2),
    ("北大门", -185.0, -450.0, "gate", 2),
    ("西大门", -585.0, -45.0, "gate", 2),
    ("南大门", -120.0, 620.0, "gate", 2),
    ("校训石", -263.1, -253.1, "scenic", 2),
    ("孔子石像", 387.7, -357.4, "scenic", 2),
    ("桔园宿舍区", 180.0, -370.0, "dorm", 2),
    ("竹园宿舍区", -430.0, 95.0, "dorm", 2),
    ("梅园宿舍区", -280.0, 95.0, "dorm", 2),
    ("桂苑宿舍区", -410.0, 540.0, "dorm", 2),
    ("栎园宿舍区", 25.0, -270.0, "dorm", 2),
]
for nm, x, z, cat, prio in extra_pois:
    add_poi(nm, x - SHIFT_X, z - SHIFT_Z, cat, prio)

# Sort POIs: priority 1 first, then alphabetically
pois.sort(key=lambda d: (d["p"], d["n"]))

out = {
    "slab": {"w": HALF_W * 2, "d": HALF_D * 2},
    "campusPoly": campus_poly,
    "buildings": buildings,
    "waters": waters,
    "greens": greens,
    "tracks": tracks,
    "pitches": pitches,
    "roads": roads,
    "bridges": bridges,
    "landmarks": landmarks,
    "pois": pois,
    "info": BUILDING_INFO,
}

os.makedirs(r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\src", exist_ok=True)
out_js = r"C:\Users\29556\.gemini\antigravity\scratch\hbue-3d\src\campusData.js"
with open(out_js, "w", encoding="utf-8") as f:
    f.write("export const CAMPUS_DATA = ")
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print(f"Exported campusData.js: {os.path.getsize(out_js)/1024:.1f} KB")
print(f"  Buildings: {len(buildings)}")
print(f"  Waters:    {len(waters)}")
print(f"  Greens:    {len(greens)}")
print(f"  Tracks:    {len(tracks)}")
print(f"  Pitches:   {len(pitches)}")
print(f"  Roads:     {len(roads)}")
print(f"  Bridges:   {len(bridges)}")
print(f"  Landmarks: {len(landmarks)}")
print(f"  POIs:      {len(pois)}")
print("Priority 1 POIs:", [p["n"] for p in pois if p["p"] == 1])
