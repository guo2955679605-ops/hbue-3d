import * as THREE from 'three';
import { CAMPUS_DATA } from './campusData.js';
import {
  mulberry32,
  createEnvMaps,
  makeGroundBaseTexture,
  makeLawnTexture,
  makePlazaTexture,
  makeSoilSideTexture,
  makeWaterNormalTexture,
  makeFacadePBR,
  makeRoofTileTexture,
  makeFlatRoofTexture,
  makeFoliageTexture,
  makeBarkTexture,
} from './textures.js';
import {
  getBBox,
  computeOBB,
  addRoofParapet,
  addPitchedRoof,
  addRooftopDetails,
  buildLibraryDetails,
  buildAdminDetails,
  buildStadiumDetails,
  buildLakesidePavilion,
  buildBridge,
  buildCampusLandmarks,
  buildSportsTrackDetails,
  buildPitchDetails,
} from './landmarks.js';
import {
  buildSkyAndHorizon,
  buildStreetFurniture,
  buildBuildingEntrances,
  buildCheckinBeacons,
} from './streetProps.js';
import { buildSandboxPopulation } from './sandboxNPC.js';

function shapeFromPts(pts) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();
  return shape;
}

function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const intersect = (zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  let t = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cz = z1 + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

// Create an organic softly sculpted puff for realistic miniature trees
function makeOrganicPuffGeo(radius = 3.0, detail = 2, seed = 7) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const rand = mulberry32(seed);
  // Deterministic gentle displacement keyed by rounded direction so shared vertices move identically
  const offsets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 8)}_${Math.round(y * 8)}_${Math.round(z * 8)}`;
    let k = offsets.get(key);
    if (k === undefined) {
      k = 0.91 + rand() * 0.18;
      offsets.set(key, k);
    }
    pos.setXYZ(i, x * k, y * k * 0.90, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildCampusScene(scene, renderer) {
  const { slab, buildings, waters, greens = [], tracks, pitches, roads, bridges = [], landmarks = [], info = {} } = CAMPUS_DATA;
  const W = slab.w;
  const D = slab.d;
  const SLAB_THICK = 38;

  // --- 0. Environment IBL, 3D Sky Dome (Street View) & Atmospheric Fog ---
  const envMaps = createEnvMaps(renderer);
  scene.environment = envMaps.day;
  scene.fog = new THREE.FogExp2(0xdce8f0, 0.00010);
  const { setSkyMode, updateSky } = buildSkyAndHorizon(scene);
  let isStreetView = false;

  // --- 1. Cinematic Multi-Light Rig ---
  const hemi = new THREE.HemisphereLight(0xeef6ff, 0x7c7461, 0.56);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff4df, 2.05);
  sun.position.set(560, 740, 440);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.near = 80;
  sun.shadow.camera.far = 2500;
  const sc = 880;
  sun.shadow.camera.left = -sc;
  sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc;
  sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.55;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xaacdf0, 0.30);
  fill.position.set(-520, 340, -460);
  scene.add(fill);

  // Subtle rim light for architectural sculpting
  const rimLight = new THREE.DirectionalLight(0xffe7c9, 0.16);
  rimLight.position.set(-200, 260, 620);
  scene.add(rimLight);

  // Nighttime warm point lights over key campus plazas & lakeside
  const nightLights = [];
  const nightLightCoords = [
    [60, 48, -22, 0xffc670, 320],     // 图书馆 & 藏龙湖畔
    [-212, 46, -296, 0xffcb7a, 280],  // 行政楼 & 校训石广场
    [-106, 42, -14, 0xffbe68, 250],   // 大学生活动中心
    [350, 44, -180, 0xffc878, 280],   // 教学区 & 樱花大道
    [-148, 46, 430, 0xd8ecff, 260],   // 室内体育馆
    [-260, 42, 320, 0xffe8c2, 260],   // 西区运动场
    [-56, 42, -504, 0xffe8c2, 250],   // 东区运动场
    [80, 38, -420, 0xffbe68, 260],    // 桔园 / 一粟堂学生社区
  ];
  for (const [lx, ly, lz, col, dist] of nightLightCoords) {
    const pl = new THREE.PointLight(col, 0, dist, 1.5);
    pl.position.set(lx, ly, lz);
    scene.add(pl);
    nightLights.push(pl);
  }

  // Track materials/meshes for mode transitions & click picking
  const buildingMeshes = [];
  const pickableBuildings = [];
  const facadeMatList = [];
  const nightGlowList = [];

  function registerBuildingMesh(mesh, origMat, whiteMat, meta = null) {
    mesh.userData.origMat = origMat;
    mesh.userData.whiteMat = whiteMat;
    if (meta) {
      mesh.userData.buildingMeta = meta;
      pickableBuildings.push(mesh);
    }
    buildingMeshes.push(mesh);
  }

  // --- 2. Museum-Grade Architectural Sand-Table Plinth ---
  const groundTex = makeGroundBaseTexture();
  const soilTex = makeSoilSideTexture();
  const topMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.92, metalness: 0.0 });
  const sideMat = new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.72, metalness: 0.05 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: 0x3b3026, roughness: 0.95 });

  const slabMesh = new THREE.Mesh(
    new THREE.BoxGeometry(W, SLAB_THICK, D),
    [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat]
  );
  slabMesh.position.y = -SLAB_THICK / 2;
  slabMesh.receiveShadow = true;
  scene.add(slabMesh);

  // Chamfered architectural stone + brushed brass perimeter frame
  const rimStoneMat = new THREE.MeshStandardMaterial({ color: 0xded6c8, roughness: 0.78, metalness: 0.04 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc2a36b, roughness: 0.34, metalness: 0.76 });
  const rimThick = 6.5;
  const rimH = 2.0;

  const rimConfigs = [
    [W + 4, rimH, rimThick, 0, rimH / 2 - 0.5, -D / 2 + rimThick / 2],
    [W + 4, rimH, rimThick, 0, rimH / 2 - 0.5, D / 2 - rimThick / 2],
    [rimThick, rimH, D + 4, W / 2 - rimThick / 2, rimH / 2 - 0.5, 0],
    [rimThick, rimH, D + 4, -W / 2 + rimThick / 2, rimH / 2 - 0.5, 0],
  ];
  for (const [rw, rh, rd, rx, ry, rz] of rimConfigs) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), rimStoneMat);
    rim.position.set(rx, ry, rz);
    rim.receiveShadow = true;
    scene.add(rim);
  }
  // Thin brass reveal line along slab outer waist
  const brassH = 1.6;
  const brassConfigs = [
    [W + 2.4, brassH, 1.4, 0, -4.5, -D / 2 - 0.3],
    [W + 2.4, brassH, 1.4, 0, -4.5, D / 2 + 0.3],
    [1.4, brassH, D + 2.4, W / 2 + 0.3, -4.5, 0],
    [1.4, brassH, D + 2.4, -W / 2 - 0.3, -4.5, 0],
  ];
  for (const [bw, bh, bd, bx, by, bz] of brassConfigs) {
    const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), brassMat);
    bMesh.position.set(bx, by, bz);
    scene.add(bMesh);
  }

  // --- 3. Real OSM Campus Lawns & Woodland Patches (59 polygons) ---
  const meadowTex = makeLawnTexture(false);
  const forestTex = makeLawnTexture(true);
  const meadowMat = new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.92, metalness: 0.0 });
  const forestMat = new THREE.MeshStandardMaterial({ map: forestTex, roughness: 0.94, metalness: 0.0 });
  const woodlandPolys = [];

  for (const gr of greens) {
    if (gr.p.length < 3) continue;
    const shape = shapeFromPts(gr.p);
    const isForest = gr.k === 'f';
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), isForest ? forestMat : meadowMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = isForest ? 0.09 : 0.06;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (isForest) {
      woodlandPolys.push({ pts: gr.p, bb: getBBox(gr.p) });
    }
  }

  // --- 4. Water Bodies with Animated Normal Ripples & Clean Masonry Embankments ---
  const waterNormal = makeWaterNormalTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x267f9e,
    roughness: 0.10,
    metalness: 0.24,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.24, 0.24),
    envMapIntensity: 1.45,
  });
  const bankStoneMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c2, roughness: 0.82 });
  const exclusionPolys = [];
  const buildingCollisionPolys = [];
  const waterCollisionPolys = [];
  const waterEdgeSamples = []; // Used to plant weeping willows along lakeshore

  for (const w of waters) {
    if (w.p.length < 3) continue;
    const bb = getBBox(w.p);
    exclusionPolys.push({ pts: w.p, bb });
    waterCollisionPolys.push({ pts: w.p, bb });
    const shape = shapeFromPts(w.p);

    // Clean, artifact-free shimmering water surface (no bevel Extrude self-intersection!)
    const waterMesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.42;
    waterMesh.receiveShadow = true;
    scene.add(waterMesh);

    // Clean edge-by-edge masonry stone embankment curb along the exact water contour
    const curbGeo = new THREE.BoxGeometry(1, 0.58, 1.7);
    const edgeSegs = [];
    for (let i = 0; i < w.p.length; i++) {
      const [x1, z1] = w.p[i];
      const [x2, z2] = w.p[(i + 1) % w.p.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 1.2) continue;
      edgeSegs.push({ mx: (x1 + x2) * 0.5, mz: (z1 + z2) * 0.5, len: len + 0.85, ang: -Math.atan2(dz, dx) });

      // Sample lakeside points slightly outward for weeping willows
      if ((w.n === '藏龙湖' || w.n === '清风塘' || w.n === '碧荷塘') && len > 6) {
        const nx = -dz / len;
        const nz = dx / len;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const pA = [mx + nx * 5.2, mz + nz * 5.2];
        const pB = [mx - nx * 5.2, mz - nz * 5.2];
        const out = pointInPoly(pA[0], pA[1], w.p) ? pB : pA;
        if (!pointInPoly(out[0], out[1], w.p)) {
          waterEdgeSamples.push({ x: out[0], z: out[1], lake: w.n });
        }
      }
    }
    if (edgeSegs.length > 0) {
      const curbInst = new THREE.InstancedMesh(curbGeo, bankStoneMat, edgeSegs.length);
      curbInst.receiveShadow = true;
      const dObj = new THREE.Object3D();
      for (let i = 0; i < edgeSegs.length; i++) {
        const s = edgeSegs[i];
        dObj.position.set(s.mx, 0.30, s.mz);
        dObj.rotation.set(0, s.ang, 0);
        dObj.scale.set(s.len, 1, 1);
        dObj.updateMatrix();
        curbInst.setMatrixAt(i, dObj.matrix);
      }
      curbInst.instanceMatrix.needsUpdate = true;
      scene.add(curbInst);
    }
  }

  // Floating Lotus Pads & Blossoms in 碧荷塘 and 藏龙湖 coves
  const lotusRand = mulberry32(808);
  const lotusZones = [
    { x: 192, z: -635, r: 42, count: 65 }, // 碧荷塘
    { x: -96, z: -268, r: 24, count: 28 }, // 清风塘
    { x: 4, z: -55, r: 30, count: 32 },    // 藏龙湖亭畔
    { x: 55, z: -125, r: 22, count: 24 },
  ];
  const padPositions = [];
  for (const lz of lotusZones) {
    for (let i = 0; i < lz.count; i++) {
      const a = lotusRand() * Math.PI * 2;
      const rr = Math.sqrt(lotusRand()) * lz.r;
      const lx = lz.x + Math.cos(a) * rr;
      const lzPos = lz.z + Math.sin(a) * rr;
      // Ensure inside a water body
      if (waters.some((w) => pointInPoly(lx, lzPos, w.p))) {
        padPositions.push({ x: lx, z: lzPos, s: 0.7 + lotusRand() * 0.9, flower: lotusRand() < 0.24 });
      }
    }
  }
  if (padPositions.length > 0) {
    const padGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.08, 8);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x4c8a47, roughness: 0.78 });
    const padInst = new THREE.InstancedMesh(padGeo, padMat, padPositions.length);
    const dObj = new THREE.Object3D();
    const flowerPositions = [];
    for (let i = 0; i < padPositions.length; i++) {
      const p = padPositions[i];
      dObj.position.set(p.x, 0.48, p.z);
      dObj.rotation.set(0, i * 1.1, 0);
      dObj.scale.set(p.s, 1, p.s);
      dObj.updateMatrix();
      padInst.setMatrixAt(i, dObj.matrix);
      if (p.flower) flowerPositions.push(p);
    }
    padInst.instanceMatrix.needsUpdate = true;
    scene.add(padInst);

    if (flowerPositions.length > 0) {
      const flGeo = new THREE.ConeGeometry(0.55, 0.75, 5);
      flGeo.rotateX(Math.PI);
      const flMat = new THREE.MeshStandardMaterial({ color: 0xf7a8c0, roughness: 0.6 });
      const flInst = new THREE.InstancedMesh(flGeo, flMat, flowerPositions.length);
      for (let i = 0; i < flowerPositions.length; i++) {
        const p = flowerPositions[i];
        dObj.position.set(p.x, 0.82, p.z);
        dObj.rotation.set(0, i, 0);
        dObj.scale.set(1, 1, 1);
        dObj.updateMatrix();
        flInst.setMatrixAt(i, dObj.matrix);
      }
      flInst.instanceMatrix.needsUpdate = true;
      scene.add(flInst);
    }
  }

  // Graceful Miniature White Swans Gliding on 藏龙湖
  const swans = [];
  const swanMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe68432, roughness: 0.5 });
  const swanPaths = [
    { cx: -12, cz: -52, rx: 22, rz: 14, speed: 0.24, phase: 0.0 },
    { cx: 18, cz: -102, rx: 16, rz: 12, speed: -0.20, phase: 2.1 },
    { cx: -96, cz: -268, rx: 14, rz: 10, speed: 0.28, phase: 4.0 },
  ];
  for (const sp of swanPaths) {
    const sg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.0, 8, 6), swanMat);
    body.scale.set(1.45, 0.72, 0.85);
    body.position.y = 0.5;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.35, 6), swanMat);
    neck.position.set(1.15, 1.15, 0);
    neck.rotation.z = -0.28;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), swanMat);
    head.position.set(1.38, 1.78, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), beakMat);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(1.75, 1.72, 0);
    sg.add(body, neck, head, beak);
    sg.scale.setScalar(0.95);
    scene.add(sg);
    swans.push({ mesh: sg, ...sp });
  }

  // --- 5. Paved Architectural Plazas (Granite Tile Pattern) ---
  const plazaTex = makePlazaTexture();
  const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.84 });
  const plazaCurbMat = new THREE.MeshStandardMaterial({ color: 0xc8bfb0, roughness: 0.8 });
  const plazaSpots = [
    { x: 46, z: -20, w: 86, d: 68 },    // Library lakeside plaza
    { x: -214, z: -342, w: 88, d: 62 }, // Admin north plaza (flagpole & motto stone)
    { x: -106, z: -18, w: 68, d: 56 },  // Student Activity Center plaza
    { x: -148, z: 438, w: 120, d: 98 }, // Indoor Stadium plaza
  ];
  for (const pl of plazaSpots) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(pl.w + 2.4, 0.24, pl.d + 2.4), plazaCurbMat);
    base.position.set(pl.x, 0.12, pl.z);
    base.receiveShadow = true;
    scene.add(base);

    const top = new THREE.Mesh(new THREE.BoxGeometry(pl.w, 0.26, pl.d), plazaMat);
    top.position.set(pl.x, 0.17, pl.z);
    top.receiveShadow = true;
    scene.add(top);
  }

  // --- 6. High-Detail Sports Tracks & Courts ---
  const trackMat = new THREE.MeshStandardMaterial({ color: 0xc5523d, roughness: 0.82 });
  const trackTrimMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.85 });

  const trackPolys = [];
  for (const tr of tracks) {
    if (tr.p.length < 4) continue;
    const bb = getBBox(tr.p);
    const obb = computeOBB(tr.p);
    exclusionPolys.push({ pts: tr.p, bb });
    trackPolys.push({ pts: tr.p, bb });
    const shape = shapeFromPts(tr.p);

    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: false }), trackMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.14;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (obb.len >= 80 && obb.wid >= 45) {
      buildSportsTrackDetails(tr, obb, { nightGlowList }, scene);
    } else if (bb.w > 30 && bb.d > 30) {
      const insetPts = tr.p.map(([x, z]) => [bb.cx + (x - bb.cx) * 0.72, bb.cz + (z - bb.cz) * 0.72]);
      const inMesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeFromPts(insetPts)), meadowMat);
      inMesh.rotation.x = -Math.PI / 2;
      inMesh.position.y = 0.54;
      inMesh.receiveShadow = true;
      scene.add(inMesh);
    }
  }

  for (const pt of pitches) {
    if (pt.p.length < 3) continue;
    const bb = getBBox(pt.p);
    const obb = computeOBB(pt.p);
    // Skip soccer pitches already rendered inside a full athletics track so we never overwrite the striped football pitch!
    const insideTrack = trackPolys.some((tp) => pointInPoly(bb.cx, bb.cz, tp.pts));
    if (insideTrack || pt.s === 'soccer') continue;
    exclusionPolys.push({ pts: pt.p, bb });

    const shape = shapeFromPts(pt.p);
    const base = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: false }), trackTrimMat);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.16;
    base.receiveShadow = true;
    scene.add(base);

    buildPitchDetails(pt, obb, scene);
  }

  // --- 7. Road Network with Seamless Round Joints, Lane Dashes, Streetlamps & Live Traffic ---
  const roadMats = {
    1: new THREE.MeshStandardMaterial({ color: 0x6f757b, roughness: 0.88 }),
    2: new THREE.MeshStandardMaterial({ color: 0x8b9092, roughness: 0.88 }),
    3: new THREE.MeshStandardMaterial({ color: 0xd5cdbd, roughness: 0.90 }),
  };
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xd8d1c4, roughness: 0.88 });
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4f2e8, transparent: true, opacity: 0.78 });

  const roadSegList = []; // For streetlamp/avenue tree placement & collision check
  const lampPositions = [];
  const avenueTreePositions = [];
  const trafficRoutes = [];

  // Shared geometries for instanced road joints & markings
  const jointGeo = new THREE.CircleGeometry(0.5, 12);
  jointGeo.rotateX(-Math.PI / 2);

  for (const rd of roads) {
    const pts = rd.p;
    const mat = roadMats[rd.t] || roadMats[2];
    const y = rd.t === 1 ? 0.34 : rd.t === 2 ? 0.28 : 0.22;

    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.8) continue;
      totalLen += len;
      roadSegList.push([x1, z1, x2, z2, rd.w]);

      const ang = -Math.atan2(dz, dx);
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;

      // Sidewalk curb backing for primary & campus roads
      if (rd.t <= 2) {
        const curb = new THREE.Mesh(new THREE.PlaneGeometry(len + rd.w * 0.2, rd.w + 2.4), sidewalkMat);
        curb.rotation.x = -Math.PI / 2;
        curb.rotation.z = ang;
        curb.position.set(mx, y - 0.04, mz);
        curb.receiveShadow = true;
        scene.add(curb);
      }

      const seg = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.2, rd.w), mat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = ang;
      seg.position.set(mx, y, mz);
      seg.receiveShadow = true;
      scene.add(seg);

      // Round cap at segment endpoints to eliminate corner gaps
      if (i > 0) {
        const cap = new THREE.Mesh(jointGeo, mat);
        cap.scale.set(rd.w, 1, rd.w);
        cap.position.set(x1, y + 0.004, z1);
        cap.receiveShadow = true;
        scene.add(cap);
      }

      // Dashed white center markings on primary & major roads
      if (rd.t === 1 && len > 12) {
        const steps = Math.floor(len / 11);
        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) / steps;
          const dash = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.42), dashMat);
          dash.rotation.x = -Math.PI / 2;
          dash.rotation.z = ang;
          dash.position.set(x1 + dx * t, y + 0.03, z1 + dz * t);
          scene.add(dash);
        }
      }

      // Sample campus streetlamps & tidy avenue trees along tier 1 & 2 roads
      if (rd.t <= 2 && len > 14) {
        const nx = -dz / len;
        const nz = dx / len;
        const lampStep = rd.t === 1 ? 38 : 44;
        const nLamps = Math.floor(len / lampStep);
        for (let k = 1; k <= nLamps; k++) {
          const t = k / (nLamps + 1);
          const lx = x1 + dx * t + nx * (rd.w * 0.5 + 1.8);
          const lz = z1 + dz * t + nz * (rd.w * 0.5 + 1.8);
          lampPositions.push({ x: lx, z: lz, rot: ang });
        }

        const treeStep = 24;
        const nTrees = Math.floor(len / treeStep);
        for (let k = 0; k < nTrees; k++) {
          const t = (k + 0.5) / nTrees;
          for (const side of [-1, 1]) {
            const tx = x1 + dx * t + nx * side * (rd.w * 0.5 + 5.8);
            const tz = z1 + dz * t + nz * side * (rd.w * 0.5 + 5.8);
            avenueTreePositions.push({ x: tx, z: tz });
          }
        }
      }
    }
    // Save long smooth campus roads for miniature shuttle buses & cars
    if (rd.t <= 2 && totalLen > 160 && pts.length >= 3) {
      trafficRoutes.push({ pts, totalLen, tier: rd.t });
    }
  }

  // Real OSM Bridges Across 藏龙湖 & Campus Waterways (8 Bridges) + Bridge Elevation Records
  const bridgeZones = [];
  for (const br of bridges) {
    buildBridge(br.p, br.w, { nightGlowList }, scene);
    const [x1, z1] = br.p[0];
    const [x2, z2] = br.p[br.p.length - 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len >= 6) {
      bridgeZones.push({
        x1, z1, x2, z2,
        cx: (x1 + x2) * 0.5,
        cz: (z1 + z2) * 0.5,
        dx: x2 - x1,
        dz: z2 - z1,
        len,
        halfW: Math.max(1.8, br.w * 0.5 - 0.85),
        archLift: Math.min(2.6, len * 0.045),
      });
    }
  }

  // Lakeside Double-Eave Pavilion & Wooden Boardwalk on 藏龙湖 (also walkable!)
  buildLakesidePavilion(2, -55, { nightGlowList }, scene);

  // Real Campus Gates, Motto Stones & Confucius Statue
  buildCampusLandmarks(landmarks, { nightGlowList }, scene);

  // --- 8. Buildings (134 Real OSM Footprints with Full PBR Facades, Parapets, Pitched Roofs & Landmarks) ---
  const facadeCats = ['library', 'admin', 'teaching', 'landmark', 'stadium', 'dorm', 'canteen', 'public', 'general', 'context'];
  const wallMaterials = {};
  for (const cat of facadeCats) {
    const pbr = makeFacadePBR(cat);
    const isGlassy = cat === 'library' || cat === 'stadium' || cat === 'landmark';
    const mat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      roughnessMap: pbr.roughnessMap,
      bumpMap: pbr.bumpMap,
      bumpScale: isGlassy ? 0.35 : 0.55,
      emissiveMap: pbr.emissiveMap,
      emissive: new THREE.Color(0xffdfa3),
      emissiveIntensity: 0.0,
      roughness: 1.0,
      metalness: isGlassy ? 0.28 : 0.06,
      envMapIntensity: isGlassy ? 1.35 : 0.85,
    });
    wallMaterials[cat] = mat;
    facadeMatList.push(mat);
  }

  const tileTex = makeRoofTileTexture('#c2563c');
  const dormTileMat = new THREE.MeshStandardMaterial({
    map: tileTex.map,
    bumpMap: tileTex.bump,
    bumpScale: 0.45,
    roughness: 0.72,
    metalness: 0.04,
  });
  const adminTileTex = makeRoofTileTexture('#8c4536');
  const adminTileMat = new THREE.MeshStandardMaterial({
    map: adminTileTex.map,
    bumpMap: adminTileTex.bump,
    bumpScale: 0.4,
    roughness: 0.70,
  });

  const roofMaterials = {
    library: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#768799'), roughness: 0.56, metalness: 0.16 }),
    admin: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#965846'), roughness: 0.72 }),
    teaching: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#9d978c'), roughness: 0.80 }),
    landmark: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#86919c'), roughness: 0.66 }),
    stadium: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#bac7d4'), roughness: 0.44, metalness: 0.22 }),
    dorm: new THREE.MeshStandardMaterial({ map: tileTex.map, roughness: 0.74 }),
    canteen: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#a9674c'), roughness: 0.76 }),
    public: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#9c958a'), roughness: 0.80 }),
    general: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#a59f94'), roughness: 0.82 }),
    context: new THREE.MeshStandardMaterial({ map: makeFlatRoofTexture('#c0beb8'), roughness: 0.88 }),
  };

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x7d7870, roughness: 0.88 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: 0.68 });
  const gableMat = new THREE.MeshStandardMaterial({ color: 0xf3ede2, roughness: 0.82 });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xeae4d9, roughness: 0.72 });
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0xbcb6ac, roughness: 0.82 });
  const skylightMat = new THREE.MeshStandardMaterial({
    color: 0x5d9ac2,
    roughness: 0.12,
    metalness: 0.35,
    envMapIntensity: 1.5,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x264366,
    roughness: 0.18,
    metalness: 0.55,
    envMapIntensity: 1.4,
  });

  // Architectural white massing materials (建筑白模)
  const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.82, metalness: 0.0 });
  const whiteRoofMat = new THREE.MeshStandardMaterial({ color: 0xfdfcf9, roughness: 0.76, metalness: 0.0 });
  const whiteContextMat = new THREE.MeshStandardMaterial({ color: 0xe3e6ea, roughness: 0.90, metalness: 0.0 });

  let flagMesh = null;

  for (const b of buildings) {
    if (b.p.length < 3) continue;
    const bb = getBBox(b.p);
    const obb = computeOBB(b.p);
    exclusionPolys.push({ pts: b.p, bb });
    buildingCollisionPolys.push({ pts: b.p, bb });

    const shape = shapeFromPts(b.p);
    const wMat = wallMaterials[b.c] || wallMaterials.general;
    const rMat = roofMaterials[b.c] || roofMaterials.general;
    const isContext = b.c === 'context';

    // Subtle dark granite grounding plinth at building base (anchors every building visually)
    if (!isContext) {
      const plinthGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: false });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.rotation.x = -Math.PI / 2;
      plinth.position.y = 0.12;
      plinth.scale.set(1.008, 1.008, 1);
      // Re-center tiny scale offset
      plinth.position.x = -bb.cx * 0.008;
      plinth.position.z = -bb.cz * 0.008;
      plinth.receiveShadow = true;
      registerBuildingMesh(plinth, plinthMat, whiteWallMat);
      scene.add(plinth);
    }

    // Main extruded building volume
    const geo = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
    const whitePair = isContext ? [whiteContextMat, whiteContextMat] : [whiteRoofMat, whiteWallMat];
    const mesh = new THREE.Mesh(geo, [rMat, wMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const meta = {
      name: b.n || (isContext ? '周边建筑' : '校园建筑'),
      cat: b.c,
      h: b.h,
      levels: Math.max(1, Math.round(b.h / 3.6)),
      cx: bb.cx,
      cz: bb.cz,
      desc: info[b.n] || '',
    };
    registerBuildingMesh(mesh, [rMat, wMat], whitePair, meta);
    scene.add(mesh);

    if (isContext) continue;

    // Decide roof treatment: true pitched terracotta roof for regular rectangular dorms & canteens
    const usePitchedRoof =
      (b.c === 'dorm' || b.c === 'canteen') &&
      obb.fillRatio > 0.72 &&
      obb.len < 130 &&
      obb.wid >= 9 &&
      obb.wid <= 34;

    if (usePitchedRoof) {
      const roofH = Math.min(Math.max(obb.wid * 0.22, 2.8), 5.6);
      addPitchedRoof(obb, b.h + 0.15, roofH, dormTileMat, gableMat, ridgeMat, whiteRoofMat, scene, registerBuildingMesh);
    } else if (b.c !== 'stadium') {
      // Crisp 3D architectural parapet & cornice rim along perimeter of flat-roofed buildings
      addRoofParapet(b.p, b.h + 0.18, 1.15, 1.05, trimMat, whiteRoofMat, scene, registerBuildingMesh);
    }

    // Hero Landmark Custom Architecture
    if (b.c === 'library') {
      buildLibraryDetails(
        b, bb, obb,
        { libWallMat: wMat, libRoofMat: rMat, trimMat, skylightMat, whiteRoofMat, whiteWallMat, nightGlowList },
        scene,
        registerBuildingMesh
      );
    } else if (b.c === 'admin') {
      flagMesh = buildAdminDetails(
        b, bb, obb,
        { adminRoofMat: rMat, tileMat: adminTileMat, trimMat, whiteRoofMat, whiteWallMat },
        scene,
        registerBuildingMesh
      );
    } else if (b.c === 'stadium') {
      buildStadiumDetails(b, bb, obb, { trimMat, skylightMat, whiteRoofMat }, scene, registerBuildingMesh);
    } else {
      addRooftopDetails(
        b, bb, obb,
        { hvacMat, skylightMat, solarMat, whiteRoofMat, trimMat },
        scene,
        registerBuildingMesh
      );
    }
  }

  // --- 9. Instanced Campus Streetlamps (Glowing Warm Bulbs at Sunset & Night) ---
  function isBlocked(x, z, pad = 3.5) {
    if (Math.abs(x) > W * 0.5 - 14 || Math.abs(z) > D * 0.5 - 14) return true;
    for (let j = 0; j < exclusionPolys.length; j++) {
      const ex = exclusionPolys[j];
      const bb = ex.bb;
      if (x >= bb.minX - pad && x <= bb.maxX + pad && z >= bb.minZ - pad && z <= bb.maxZ + pad) {
        if (pointInPoly(x, z, ex.pts)) return true;
      }
    }
    return false;
  }

  function isOnRoad(x, z, extra = 1.5) {
    for (let i = 0; i < roadSegList.length; i++) {
      const [x1, z1, x2, z2, rw] = roadSegList[i];
      const lim = rw * 0.5 + extra;
      if (distToSegSq(x, z, x1, z1, x2, z2) < lim * lim) return true;
    }
    return false;
  }

  // Deduplicate & filter streetlamps
  const validLamps = [];
  for (const lp of lampPositions) {
    if (isBlocked(lp.x, lp.z, 1.5)) continue;
    if (validLamps.some((v) => Math.hypot(v.x - lp.x, v.z - lp.z) < 24)) continue;
    validLamps.push(lp);
  }
  if (validLamps.length > 0) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4754, roughness: 0.45, metalness: 0.65 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: new THREE.Color(0xffbe59),
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });
    nightGlowList.push({ mat: bulbMat, day: 0.0, sunset: 1.1, night: 2.8, white: 0.0 });

    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 7.6, 6), poleMat, validLamps.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.58, 8, 6), bulbMat, validLamps.length);
    const dObj = new THREE.Object3D();
    for (let i = 0; i < validLamps.length; i++) {
      const lp = validLamps[i];
      dObj.position.set(lp.x, 3.8, lp.z);
      dObj.rotation.set(0, 0, 0);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      poleInst.setMatrixAt(i, dObj.matrix);

      dObj.position.set(lp.x, 7.85, lp.z);
      dObj.updateMatrix();
      bulbInst.setMatrixAt(i, dObj.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    scene.add(poleInst, bulbInst);
  }

  // --- 10. Rich Multi-Species Miniature Vegetation System ---
  // Species: 1. Lush Multi-Cluster Broadleaf (Camphor/Plane) 2. Sakura Cherry Trees 3. Lakeside Weeping Willows 4. Tiered Pines/Metasequoia 5. Low Shrubs
  const rand = mulberry32(202604);
  const cherryZones = [
    { x: 110, z: -155, r: 165 }, // 樱花大道 & 群贤楼
    { x: 10, z: -65, r: 115 },   // 藏龙湖畔
    { x: -102, z: -275, r: 105 },// 清风塘 & 行政楼
  ];

  const broadleafList = [];
  const cherryList = [];
  const willowList = [];
  const pineList = [];
  const shrubList = [];

  // A. Lakeside Weeping Willows along real shoreline samples
  for (const ws of waterEdgeSamples) {
    if (rand() > 0.62) continue;
    if (isBlocked(ws.x, ws.z, 2.5) || isOnRoad(ws.x, ws.z, 1.2)) continue;
    if (willowList.some((w) => Math.hypot(w.x - ws.x, w.z - ws.z) < 12)) continue;
    willowList.push({ x: ws.x, z: ws.z, s: 0.9 + rand() * 0.55, rot: rand() * Math.PI * 2 });
  }

  // B. Tidy Avenue Trees lining roads (Cherry blossoms along 樱花大道, lush camphors elsewhere)
  for (const at of avenueTreePositions) {
    if (isBlocked(at.x, at.z, 3.0) || isOnRoad(at.x, at.z, 1.5)) continue;
    if (broadleafList.some((t) => Math.hypot(t.x - at.x, t.z - at.z) < 12)) continue;
    if (cherryList.some((t) => Math.hypot(t.x - at.x, t.z - at.z) < 11)) continue;

    const nearCherry = cherryZones.some((cz) => Math.hypot(at.x - cz.x, at.z - cz.z) < cz.r);
    if (nearCherry && rand() < 0.72) {
      cherryList.push({
        x: at.x, z: at.z,
        s: 0.9 + rand() * 0.45,
        rot: rand() * Math.PI * 2,
        col: rand() < 0.5 ? 0xf7b2c6 : 0xfcd5e1,
      });
    } else if (rand() < 0.78) {
      const greensPalette = [0x5d9449, 0x6ea354, 0x4f843f, 0x7cb05e];
      broadleafList.push({
        x: at.x, z: at.z,
        s: 0.88 + rand() * 0.48,
        rot: rand() * Math.PI * 2,
        col: greensPalette[Math.floor(rand() * greensPalette.length)],
      });
    }
  }

  // C. Natural Clustered Woodland Groves in South/East/West Perimeter Parks (organic landscape design!)
  const groveCenters = [
    [340, 480, 90, 38], [520, 320, 85, 34], [180, 560, 85, 32],
    [480, 520, 95, 42], [-420, 560, 75, 26], [600, 120, 75, 28],
    [-40, 510, 70, 26], [380, 290, 65, 22], [580, -480, 80, 30],
  ];
  for (const [gx, gz, gr, gc] of groveCenters) {
    for (let k = 0; k < gc; k++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * gr;
      const x = gx + Math.cos(a) * rr;
      const z = gz + Math.sin(a) * rr;
      if (isBlocked(x, z, 3.8) || isOnRoad(x, z, 2.2)) continue;
      const tRand = rand();
      if (tRand < 0.42) {
        pineList.push({ x, z, s: 0.95 + rand() * 0.75, rot: rand() * Math.PI * 2, col: tRand < 0.21 ? 0x3b6938 : 0x4b7a43 });
      } else {
        const pal = [0x4c7e3d, 0x5c9046, 0x6ea052, 0xd4a448];
        broadleafList.push({ x, z, s: 0.9 + rand() * 0.75, rot: rand() * Math.PI * 2, col: pal[Math.floor(rand() * pal.length)] });
      }
    }
  }

  // D. Campus Parks, Woodlands, Perimeter Groves & Ornamental Shrubs
  const MAX_TRIES = 6800;
  const TARGET_TOTAL = 2850;
  for (let i = 0; i < MAX_TRIES && (broadleafList.length + cherryList.length + pineList.length) < TARGET_TOTAL; i++) {
    const x = (rand() - 0.5) * (W - 28);
    const z = (rand() - 0.5) * (D - 28);
    if (isBlocked(x, z, 3.8) || isOnRoad(x, z, 2.2)) continue;

    // Higher density inside woodland zones & perimeter greenbelt
    const inWood = woodlandPolys.some(
      (wp) => x >= wp.bb.minX && x <= wp.bb.maxX && z >= wp.bb.minZ && z <= wp.bb.maxZ && pointInPoly(x, z, wp.pts)
    );
    const nearEdge = Math.abs(x) > W * 0.40 || Math.abs(z) > D * 0.40;
    const nearCherry = cherryZones.some((cz) => Math.hypot(x - cz.x, z - cz.z) < cz.r);

    const r = rand();
    if (nearCherry && r < 0.36) {
      cherryList.push({
        x, z,
        s: 0.8 + rand() * 0.65,
        rot: rand() * Math.PI * 2,
        col: r < 0.16 ? 0xf5a8bf : r < 0.28 ? 0xfbc9d8 : 0xffe2eb,
      });
    } else if ((inWood || nearEdge) && r < 0.48) {
      pineList.push({
        x, z,
        s: 0.9 + rand() * 0.75,
        rot: rand() * Math.PI * 2,
        col: r < 0.24 ? 0x3f6e3c : 0x4c7c44,
      });
    } else if (r < 0.16) {
      shrubList.push({
        x, z,
        s: 0.65 + rand() * 0.6,
        col: r < 0.05 ? 0x6ca652 : r < 0.11 ? 0x548c42 : 0xe5a4b8,
      });
    } else {
      let col;
      if (r < 0.20) col = 0xd9ad52;      // Autumn ginkgo gold accent
      else if (r < 0.23) col = 0xd67c4b; // Maple orange accent
      else if (r < 0.48) col = 0x5c9147; // Lush campus camphor
      else if (r < 0.75) col = 0x4d803e; // Deep shady green
      else col = 0x76aa58;               // Sunlit fresh canopy
      broadleafList.push({ x, z, s: 0.8 + rand() * 0.72, rot: rand() * Math.PI * 2, col });
    }
  }

  // Helper to instantiate lush 4-cluster foliage trees with textured bark & dappled leaves
  const barkTex = makeBarkTexture();
  const foliageTex = makeFoliageTexture();
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: foliageTex,
    roughness: 0.84,
    metalness: 0.0,
  });
  const puffGeo = new THREE.SphereGeometry(2.75, 14, 10);
  const trunkGeo = new THREE.CylinderGeometry(0.36, 0.72, 4.6, 8);

  function addMultiClusterTrees(list, scaleY = 1.0, spread = 1.65) {
    if (list.length === 0) return;
    const n = list.length;
    const trInst = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    trInst.castShadow = true;
    const crInst = new THREE.InstancedMesh(puffGeo, canopyMat, n * 4);
    crInst.castShadow = true;
    crInst.receiveShadow = true;

    const dObj = new THREE.Object3D();
    const cObj = new THREE.Color();
    const offsets = [
      [0, 6.2, 0, 1.12, 0.95 * scaleY, 1.12, 0.04],
      [spread, 4.8, spread * 0.45, 0.88, 0.78 * scaleY, 0.88, -0.03],
      [-spread * 0.85, 5.0, -spread * 0.65, 0.92, 0.82 * scaleY, 0.92, 0.02],
      [-spread * 0.3, 4.6, spread * 0.9, 0.80, 0.74 * scaleY, 0.80, -0.05],
    ];

    for (let i = 0; i < n; i++) {
      const t = list[i];
      dObj.position.set(t.x, 2.3 * t.s, t.z);
      dObj.rotation.set(0, t.rot, 0);
      dObj.scale.set(t.s, t.s, t.s);
      dObj.updateMatrix();
      trInst.setMatrixAt(i, dObj.matrix);

      const cosR = Math.cos(t.rot);
      const sinR = Math.sin(t.rot);
      for (let k = 0; k < 4; k++) {
        const [ox, oy, oz, sx, sy, sz, shade] = offsets[k];
        const rx = ox * cosR - oz * sinR;
        const rz = ox * sinR + oz * cosR;
        dObj.position.set(t.x + rx * t.s, oy * t.s, t.z + rz * t.s);
        dObj.rotation.set(0, t.rot + k * 1.7, 0);
        dObj.scale.set(sx * t.s, sy * t.s, sz * t.s);
        dObj.updateMatrix();
        crInst.setMatrixAt(i * 4 + k, dObj.matrix);

        cObj.setHex(t.col);
        if (shade !== 0) cObj.offsetHSL(0, 0, shade);
        crInst.setColorAt(i * 4 + k, cObj);
      }
    }
    trInst.instanceMatrix.needsUpdate = true;
    crInst.instanceMatrix.needsUpdate = true;
    crInst.instanceColor.needsUpdate = true;
    scene.add(trInst, crInst);
  }

  addMultiClusterTrees(broadleafList, 1.0, 1.65);
  addMultiClusterTrees(cherryList, 0.88, 1.95);

  // Weeping Willows along water banks (tall drooping slender domes with lush foliage texture)
  if (willowList.length > 0) {
    const n = willowList.length;
    const wTr = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    wTr.castShadow = true;
    const wGeo = new THREE.SphereGeometry(3.1, 14, 10);
    const wMat = new THREE.MeshStandardMaterial({ color: 0x7cb85e, map: foliageTex, roughness: 0.82 });
    const wCr = new THREE.InstancedMesh(wGeo, wMat, n * 2);
    wCr.castShadow = true;
    wCr.receiveShadow = true;
    const dObj = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const w = willowList[i];
      dObj.position.set(w.x, 2.4 * w.s, w.z);
      dObj.rotation.set(0, w.rot, 0.08);
      dObj.scale.set(w.s * 0.9, w.s * 1.15, w.s * 0.9);
      dObj.updateMatrix();
      wTr.setMatrixAt(i, dObj.matrix);

      // Drooping canopy silhouette
      dObj.position.set(w.x, 5.2 * w.s, w.z);
      dObj.rotation.set(0, w.rot, 0);
      dObj.scale.set(w.s * 1.15, w.s * 1.38, w.s * 1.15);
      dObj.updateMatrix();
      wCr.setMatrixAt(i * 2, dObj.matrix);

      dObj.position.set(w.x + Math.cos(w.rot) * 1.6 * w.s, 4.1 * w.s, w.z + Math.sin(w.rot) * 1.6 * w.s);
      dObj.scale.set(w.s * 0.85, w.s * 1.25, w.s * 0.85);
      dObj.updateMatrix();
      wCr.setMatrixAt(i * 2 + 1, dObj.matrix);
    }
    wTr.instanceMatrix.needsUpdate = true;
    wCr.instanceMatrix.needsUpdate = true;
    scene.add(wTr, wCr);
  }

  // Tiered Conifers / Metasequoia Pines (3 stacked cones)
  if (pineList.length > 0) {
    const n = pineList.length;
    const pTr = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const coneGeo = new THREE.ConeGeometry(2.8, 5.2, 7);
    const pCr = new THREE.InstancedMesh(coneGeo, canopyMat, n * 3);
    pCr.castShadow = true;
    pCr.receiveShadow = true;
    const dObj = new THREE.Object3D();
    const cObj = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = pineList[i];
      dObj.position.set(p.x, 2.0 * p.s, p.z);
      dObj.rotation.set(0, p.rot, 0);
      dObj.scale.set(p.s * 0.8, p.s * 0.9, p.s * 0.8);
      dObj.updateMatrix();
      pTr.setMatrixAt(i, dObj.matrix);

      const tiers = [
        [4.6, 1.08, 1.0],
        [7.2, 0.82, 0.9],
        [9.5, 0.56, 0.8],
      ];
      cObj.setHex(p.col);
      for (let k = 0; k < 3; k++) {
        dObj.position.set(p.x, tiers[k][0] * p.s, p.z);
        dObj.rotation.set(0, p.rot + k * 0.6, 0);
        dObj.scale.set(tiers[k][1] * p.s, tiers[k][2] * p.s, tiers[k][1] * p.s);
        dObj.updateMatrix();
        pCr.setMatrixAt(i * 3 + k, dObj.matrix);
        pCr.setColorAt(i * 3 + k, cObj);
      }
    }
    pTr.instanceMatrix.needsUpdate = true;
    pCr.instanceMatrix.needsUpdate = true;
    pCr.instanceColor.needsUpdate = true;
    scene.add(pTr, pCr);
  }

  // Low Ornamental Shrubs & Flower Bushes
  if (shrubList.length > 0) {
    const n = shrubList.length;
    const sGeo = new THREE.SphereGeometry(1.55, 12, 8);
    const sInst = new THREE.InstancedMesh(sGeo, canopyMat, n);
    sInst.castShadow = true;
    sInst.receiveShadow = true;
    const dObj = new THREE.Object3D();
    const cObj = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const s = shrubList[i];
      dObj.position.set(s.x, 0.95 * s.s, s.z);
      dObj.rotation.set(0, i, 0);
      dObj.scale.set(s.s * 1.15, s.s * 0.72, s.s * 1.15);
      dObj.updateMatrix();
      sInst.setMatrixAt(i, dObj.matrix);
      cObj.setHex(s.col);
      sInst.setColorAt(i, cObj);
    }
    sInst.instanceMatrix.needsUpdate = true;
    sInst.instanceColor.needsUpdate = true;
    scene.add(sInst);
  }

  // --- 11. Drifting Cherry Blossom Petals Over 樱花大道 & 藏龙湖 ---
  const PETAL_COUNT = 260;
  const petalPositions = new Float32Array(PETAL_COUNT * 3);
  const petalMeta = [];
  for (let i = 0; i < PETAL_COUNT; i++) {
    const zone = cherryZones[i % cherryZones.length];
    const a = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand()) * zone.r * 1.1;
    const px = zone.x + Math.cos(a) * rr;
    const py = 5 + rand() * 36;
    const pz = zone.z + Math.sin(a) * rr;
    petalPositions[i * 3] = px;
    petalPositions[i * 3 + 1] = py;
    petalPositions[i * 3 + 2] = pz;
    petalMeta.push({ baseX: px, baseZ: pz, speed: 1.6 + rand() * 2.2, drift: 0.4 + rand() * 0.8, phase: rand() * 10 });
  }
  // Soft cherry-blossom petal sprite texture (replaces square points in close-up Street View!)
  const petalCanvas = document.createElement('canvas');
  petalCanvas.width = petalCanvas.height = 64;
  const pctx = petalCanvas.getContext('2d');
  const pg = pctx.createRadialGradient(32, 32, 4, 32, 32, 26);
  pg.addColorStop(0.0, 'rgba(255, 240, 246, 1)');
  pg.addColorStop(0.55, 'rgba(255, 192, 214, 0.92)');
  pg.addColorStop(1.0, 'rgba(255, 175, 205, 0)');
  pctx.fillStyle = pg;
  pctx.beginPath();
  pctx.ellipse(32, 32, 22, 14, -0.45, 0, Math.PI * 2);
  pctx.fill();
  const petalTex = new THREE.CanvasTexture(petalCanvas);
  petalTex.colorSpace = THREE.SRGBColorSpace;

  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  const petalMat = new THREE.PointsMaterial({
    map: petalTex,
    color: 0xffffff,
    size: 3.0,
    transparent: true,
    opacity: 0.9,
    alphaTest: 0.05,
    depthWrite: false,
  });
  const petalPoints = new THREE.Points(petalGeo, petalMat);
  scene.add(petalPoints);

  // --- 12. Miniature Campus Shuttle Buses & Cars Moving Smoothly on Real Roads ---
  const vehicles = [];
  trafficRoutes.sort((a, b) => b.totalLen - a.totalLen);
  const chosenRoutes = trafficRoutes.slice(0, 10);
  const carColors = [0xf7fafc, 0x2a66a8, 0xd85c48, 0xe8b44c, 0x3b8f6e, 0xe2e8f0];
  const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x26384a, roughness: 0.15, metalness: 0.4 });
  const headLampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff1c4),
    emissiveIntensity: 0.1,
  });
  const tailLampMat = new THREE.MeshStandardMaterial({
    color: 0xd9362b,
    emissive: new THREE.Color(0xff2a1f),
    emissiveIntensity: 0.2,
  });
  nightGlowList.push({ mat: headLampMat, day: 0.05, sunset: 1.0, night: 2.6, white: 0.0 });
  nightGlowList.push({ mat: tailLampMat, day: 0.1, sunset: 0.9, night: 2.0, white: 0.0 });

  for (let i = 0; i < chosenRoutes.length; i++) {
    const rt = chosenRoutes[i];
    const isShuttle = i % 3 === 0;
    const vg = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isShuttle ? 0xffffff : carColors[i % carColors.length],
      roughness: 0.35,
      metalness: 0.25,
    });
    const len = isShuttle ? 7.2 : 4.2;
    const wid = isShuttle ? 2.5 : 1.95;
    const ht = isShuttle ? 2.4 : 1.35;

    const body = new THREE.Mesh(new THREE.BoxGeometry(len, ht, wid), bodyMat);
    body.position.y = ht * 0.5 + 0.45;
    body.castShadow = true;
    vg.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(len * (isShuttle ? 0.88 : 0.54), ht * 0.48, wid * 0.94), carGlassMat);
    cabin.position.y = isShuttle ? ht * 0.72 + 0.45 : ht + 0.65;
    vg.add(cabin);

    // Subtle HBUE blue stripe on campus shuttle buses
    if (isShuttle) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.45, wid + 0.06), new THREE.MeshStandardMaterial({ color: 0x1b4b8a, roughness: 0.4 }));
      stripe.position.y = 1.15;
      vg.add(stripe);
    }

    // Headlights & Taillights
    for (const s of [-0.65, 0.65]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.35, 0.45), headLampMat);
      hl.position.set(len * 0.5 + 0.05, 1.0, s * (wid * 0.5));
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.45), tailLampMat);
      tl.position.set(-len * 0.5 - 0.05, 1.0, s * (wid * 0.5));
      vg.add(hl, tl);
    }

    scene.add(vg);
    // Precompute cumulative distances along route
    const cum = [0];
    for (let k = 1; k < rt.pts.length; k++) {
      cum.push(cum[k - 1] + Math.hypot(rt.pts[k][0] - rt.pts[k - 1][0], rt.pts[k][1] - rt.pts[k - 1][1]));
    }
    vehicles.push({
      mesh: vg,
      pts: rt.pts,
      cum,
      total: cum[cum.length - 1],
      pos: rand() * cum[cum.length - 1],
      dir: rand() > 0.5 ? 1 : -1,
      speed: isShuttle ? 12 : 16 + rand() * 8,
    });
  }

  // --- 12b. Street-Level Micro Props, Building Entrances & Check-in Beacons ---
  buildStreetFurniture(scene, { roadSegList, waterEdgeSamples, buildings, isBlocked, isOnRoad });
  buildBuildingEntrances(scene, buildings, { nightGlowList });
  const checkins = buildCheckinBeacons(scene);

  // --- 12c. Ground-Level Collision & Bridge Elevation Query Engine (for Street View Game) ---
  function getBridgeHeight(x, z) {
    // Check all 8 real OSM cross-lake bridges
    for (const br of bridgeZones) {
      const rx = x - br.x1;
      const rz = z - br.z1;
      const proj = (rx * br.dx + rz * br.dz) / (br.len * br.len);
      if (proj >= -0.08 && proj <= 1.08) {
        const perp = Math.abs(rx * (-br.dz) + rz * br.dx) / br.len;
        if (perp <= br.halfW) {
          const t = Math.max(-0.5, Math.min(0.5, proj - 0.5));
          return 1.48 + br.archLift * (1 - 4 * t * t);
        }
      }
    }
    // Check Lakeside Pavilion (2, -55) & wooden boardwalk connecting east to Library shoreline
    if (Math.hypot(x - 2, z - (-55)) <= 8.5) return 2.25;
    if (x >= 8 && x <= 25 && z >= -57.5 && z <= -52.5) return 1.62;
    if (x >= 22 && x <= 38 && z >= -54 && z <= -45) return 1.62;
    return null;
  }

  function isInsideBuilding(x, z, pad = 1.6) {
    for (let i = 0; i < buildingCollisionPolys.length; i++) {
      const b = buildingCollisionPolys[i];
      if (x >= b.bb.minX - pad && x <= b.bb.maxX + pad && z >= b.bb.minZ - pad && z <= b.bb.maxZ + pad) {
        if (pointInPoly(x, z, b.pts)) return true;
      }
    }
    return false;
  }

  function isInsideWater(x, z) {
    for (let i = 0; i < waterCollisionPolys.length; i++) {
      const w = waterCollisionPolys[i];
      if (x >= w.bb.minX && x <= w.bb.maxX && z >= w.bb.minZ && z <= w.bb.maxZ) {
        if (pointInPoly(x, z, w.pts)) return true;
      }
    }
    return false;
  }

  function canStandAt(x, z) {
    if (Math.abs(x) > W * 0.5 - 12 || Math.abs(z) > D * 0.5 - 12) return false;
    if (isInsideBuilding(x, z, 1.4)) return false;
    if (getBridgeHeight(x, z) !== null) return true; // Bridges & boardwalk safely cross water!
    if (isInsideWater(x, z)) return false;
    return true;
  }

  function getGroundY(x, z) {
    const bh = getBridgeHeight(x, z);
    if (bh !== null) return bh;
    return 0.36;
  }

  function findNearestSafeSpot(tx, tz) {
    if (canStandAt(tx, tz)) return { x: tx, z: tz };
    for (let r = 8; r <= 120; r += 6) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const cx = tx + Math.cos(a) * r;
        const cz = tz + Math.sin(a) * r;
        if (canStandAt(cx, cz)) return { x: cx, z: cz };
      }
    }
    return { x: -8, z: -18 }; // Safe library lakeside fallback
  }

  const worldQuery = {
    canStandAt,
    getGroundY,
    findNearestSafeSpot,
    isInsideWater,
    slabW: W,
    slabD: D,
    groundPlaneMesh: slabMesh,
  };

  // --- 12d. 96 Articulated Campus Pedestrians & 28 Rideable/Hijackable E-Scooters ---
  const sandbox = buildSandboxPopulation(scene, { roads, worldQuery, nightGlowList });

  // --- 12e. Enterable Building Portals (Doors to 3D Dorm / Classroom / Canteen / Library / Gym / Hall) ---
  const enterableCats = {
    dorm: { verb: '回寝室休息', icon: '🛏️', color: 0x38bdf8 },
    teaching: { verb: '进教室上课', icon: '🏫', color: 0x6366f1 },
    canteen: { verb: '去窗口干饭', icon: '🍜', color: 0xf59e0b },
    library: { verb: '进馆自习', icon: '📚', color: 0x2563eb },
    stadium: { verb: '室内打篮球', icon: '🏀', color: 0xf97316 },
    admin: { verb: '校史与奖学金', icon: '🏛️', color: 0xec4899 },
    landmark: { verb: '参观活动大厅', icon: '🎭', color: 0x8b5cf6 },
  };
  const buildingEntrances = [];
  const portalGroup = new THREE.Group();
  const portalRingGeo = new THREE.RingGeometry(1.5, 2.05, 24);
  portalRingGeo.rotateX(-Math.PI / 2);
  const portalDiscGeo = new THREE.CircleGeometry(1.45, 24);
  portalDiscGeo.rotateX(-Math.PI / 2);

  for (const b of buildings) {
    const cfg = enterableCats[b.c];
    if (!cfg || b.p.length < 3) continue;
    const bb = getBBox(b.p);
    // Find longest edge midpoint and step slightly outside the building footprint onto safe ground
    let bestIdx = 0, bestLen = 0;
    for (let i = 0; i < b.p.length; i++) {
      const p1 = b.p[i];
      const p2 = b.p[(i + 1) % b.p.length];
      const l = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (l > bestLen) { bestLen = l; bestIdx = i; }
    }
    const p1 = b.p[bestIdx];
    const p2 = b.p[(bestIdx + 1) % b.p.length];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const len = Math.hypot(dx, dz) || 1;
    const mx = (p1[0] + p2[0]) * 0.5;
    const mz = (p1[1] + p2[1]) * 0.5;
    const nx = -dz / len;
    const nz = dx / len;
    // Choose outward normal away from building centroid
    const sign = (mx + nx * 3 - bb.cx) ** 2 + (mz + nz * 3 - bb.cz) ** 2 > (mx - nx * 3 - bb.cx) ** 2 + (mz - nz * 3 - bb.cz) ** 2 ? 1 : -1;
    let ex = mx + nx * sign * 4.2;
    let ez = mz + nz * sign * 4.2;
    if (!canStandAt(ex, ez)) {
      const safe = findNearestSafeSpot(mx + nx * sign * 6.5, mz + nz * sign * 6.5);
      ex = safe.x;
      ez = safe.z;
    }

    const displayName = b.n || (b.c === 'dorm' ? '学生宿舍楼' : b.c === 'teaching' ? '教学楼' : b.c === 'canteen' ? '学生食堂' : '校园大楼');
    const entry = {
      name: displayName,
      cat: b.c,
      verb: cfg.verb,
      icon: cfg.icon,
      x: ex,
      z: ez,
      cx: bb.cx,
      cz: bb.cz,
      bb,
    };
    buildingEntrances.push(entry);

    // Subtle glowing entrance portal disc on ground outside door (visible in Street View)
    const pg = new THREE.Group();
    const ring = new THREE.Mesh(
      portalRingGeo,
      new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
    );
    const disc = new THREE.Mesh(
      portalDiscGeo,
      new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    pg.add(ring, disc);
    pg.position.set(ex, getGroundY(ex, ez) + 0.08, ez);
    portalGroup.add(pg);
  }
  portalGroup.visible = false;
  scene.add(portalGroup);

  function findNearbyEntrance(px, pz) {
    let best = null;
    let bestD = Infinity;
    for (const en of buildingEntrances) {
      // Allow entering either near the glowing door portal (12m) OR right next to the building wall (5.5m)
      const dPortal = Math.hypot(px - en.x, pz - en.z);
      const dxBox = Math.max(en.bb.minX - px, 0, px - en.bb.maxX);
      const dzBox = Math.max(en.bb.minZ - pz, 0, pz - en.bb.maxZ);
      const dWall = Math.hypot(dxBox, dzBox);
      const eff = Math.min(dPortal, dWall + 4.5);
      if (dPortal <= 12.0 || dWall <= 5.5) {
        if (eff < bestD) {
          bestD = eff;
          best = en;
        }
      }
    }
    return best;
  }
  worldQuery.findNearbyEntrance = findNearbyEntrance;
  worldQuery.buildingEntrances = buildingEntrances;

  function setStreetViewMode(active) {
    isStreetView = active;
    setSkyMode(currentMode, active);
    checkins.setBeaconsVisible(active);
    portalGroup.visible = active;
    // Slightly gentler fog at ground eye level so campus stays crisp and inviting
    if (active) {
      scene.fog.density = currentMode === 2 ? 0.00055 : 0.00042;
    } else {
      scene.fog.density = [0.00010, 0.00024, 0.00026, 0.00014][currentMode];
    }
  }
  // --- 13. Selection Highlight Outline Ring ---
  const selRingGeo = new THREE.RingGeometry(14, 17, 36);
  selRingGeo.rotateX(-Math.PI / 2);
  const selRingMat = new THREE.MeshBasicMaterial({
    color: 0x2563eb,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const selRing = new THREE.Mesh(selRingGeo, selRingMat);
  selRing.visible = false;
  selRing.position.y = 0.75;
  scene.add(selRing);

  function highlightBuilding(meta) {
    if (!meta) {
      selRing.visible = false;
      return;
    }
    selRing.position.set(meta.cx, 0.78, meta.cz);
    const r = Math.max(1.2, Math.min(3.5, meta.h / 10));
    selRing.scale.set(r, 1, r);
    selRing.visible = true;
  }

  // --- 14. 4 Atmospheric Modes: 0=晴昼, 1=夕照, 2=夜景, 3=建筑白模 ---
  let currentMode = 0;
  let petalsEnabled = true;

  function setPetalsEnabled(flag) {
    petalsEnabled = flag;
    petalPoints.visible = flag && (currentMode === 0 || currentMode === 1);
  }

  function setLightMode(mode) {
    currentMode = mode;
    document.body.dataset.light = String(mode);

    const isWhite = mode === 3;
    const isNight = mode === 2;

    if (mode === 0) {
      // 晴昼 (Crisp High-Contrast Architectural Daylight)
      scene.environment = envMaps.day;
      scene.fog.color.setHex(0xdce8f0);
      scene.fog.density = 0.00010;
      renderer.toneMappingExposure = 1.02;

      sun.color.setHex(0xfff4df);
      sun.intensity = 2.05;
      sun.position.set(560, 740, 440);
      hemi.color.setHex(0xeef6ff);
      hemi.groundColor.setHex(0x7c7461);
      hemi.intensity = 0.56;
      fill.color.setHex(0xaacdf0);
      fill.intensity = 0.30;
      rimLight.intensity = 0.16;
      waterMat.color.setHex(0x267f9e);
      waterMat.envMapIntensity = 1.45;
      selRingMat.color.setHex(0x1b4b8a);
    } else if (mode === 1) {
      // 夕照 (Golden Hour Sunset)
      scene.environment = envMaps.sunset;
      scene.fog.color.setHex(0xe5c1a3);
      scene.fog.density = 0.00024;
      renderer.toneMappingExposure = 1.08;

      sun.color.setHex(0xff9b52);
      sun.intensity = 2.35;
      sun.position.set(-780, 260, 440);
      hemi.color.setHex(0xffd5b0);
      hemi.groundColor.setHex(0x6e5242);
      hemi.intensity = 0.68;
      fill.color.setHex(0x889ec4);
      fill.intensity = 0.42;
      rimLight.intensity = 0.35;
      waterMat.color.setHex(0x3a6f85);
      waterMat.envMapIntensity = 1.75;
      selRingMat.color.setHex(0xf59e0b);
    } else if (mode === 2) {
      // 夜景 (Campus Night Lights & Glowing Windows)
      scene.environment = envMaps.night;
      scene.fog.color.setHex(0x0b152a);
      scene.fog.density = 0.00026;
      renderer.toneMappingExposure = 1.15;

      sun.color.setHex(0x8bb6f0);
      sun.intensity = 0.58;
      sun.position.set(420, 620, -380);
      hemi.color.setHex(0x2c4b7c);
      hemi.groundColor.setHex(0x151e2e);
      hemi.intensity = 0.62;
      fill.color.setHex(0x334d75);
      fill.intensity = 0.32;
      rimLight.intensity = 0.1;
      waterMat.color.setHex(0x132c45);
      waterMat.envMapIntensity = 1.9;
      selRingMat.color.setHex(0x60a5fa);
    } else {
      // 建筑白模 (Architectural Studio White Massing Model)
      scene.environment = envMaps.white;
      scene.fog.color.setHex(0xe2eaf2);
      scene.fog.density = 0.00014;
      renderer.toneMappingExposure = 1.04;

      sun.color.setHex(0xffffff);
      sun.intensity = 1.55;
      sun.position.set(520, 800, 480);
      hemi.color.setHex(0xf4f8ff);
      hemi.groundColor.setHex(0x9fb0c2);
      hemi.intensity = 0.95;
      fill.color.setHex(0xd4e2f0);
      fill.intensity = 0.45;
      rimLight.intensity = 0.18;
      waterMat.color.setHex(0x6bb0c4);
      waterMat.envMapIntensity = 1.2;
      selRingMat.color.setHex(0x1b4b8a);
    }

    // Update building materials (original vs white massing)
    for (const m of buildingMeshes) {
      m.material = isWhite ? m.userData.whiteMat : m.userData.origMat;
    }

    // Update facade night emissive window lights
    const winEmis = mode === 2 ? 1.25 : mode === 1 ? 0.32 : 0.0;
    for (const fm of facadeMatList) {
      fm.emissiveIntensity = winEmis;
    }

    // Update streetlamps, bridge lamps, stadium floodlights, signage glow
    const modeKey = ['day', 'sunset', 'night', 'white'][mode];
    for (const g of nightGlowList) {
      g.mat.emissiveIntensity = g[modeKey];
    }

    // Update night point lights
    for (const pl of nightLights) {
      pl.intensity = isNight ? 110 : mode === 1 ? 26 : 0;
    }

    petalPoints.visible = petalsEnabled && (mode === 0 || mode === 1);
    setSkyMode(mode, isStreetView);
    if (isStreetView) {
      scene.fog.density = isNight ? 0.00055 : 0.00042;
    }
  }

  // --- 15. Per-Frame Living Campus Animation ---
  let lastTime = 0;
  function updateScene(now, activeCamera = null) {
    const dt = Math.min(0.05, lastTime ? (now - lastTime) * 0.001 : 0.016);
    lastTime = now;
    const sec = now * 0.001;

    // 1. Shimmering water wave drift
    waterNormal.offset.x = (sec * 0.018) % 1;
    waterNormal.offset.y = (sec * 0.012) % 1;
    waterMat.roughness = 0.08 + Math.sin(sec * 1.1) * 0.025;

    // 2. Waving red flag at Administration Building Plaza
    if (flagMesh) {
      const pos = flagMesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const wave = Math.sin(vx * 0.9 - sec * 5.2) * (vx / 5.6) * 0.42;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }

    // 3. Gliding white swans on 藏龙湖 & 清风塘
    for (const sw of swans) {
      const a = sec * sw.speed + sw.phase;
      const nx = sw.cx + Math.cos(a) * sw.rx;
      const nz = sw.cz + Math.sin(a) * sw.rz;
      const dx = -Math.sin(a) * sw.rx * sw.speed;
      const dz = Math.cos(a) * sw.rz * sw.speed;
      sw.mesh.position.set(nx, 0.45, nz);
      sw.mesh.rotation.y = -Math.atan2(dz, dx);
    }

    // 4. Drifting cherry blossom petals
    if (petalPoints.visible) {
      const pAttr = petalGeo.attributes.position;
      for (let i = 0; i < PETAL_COUNT; i++) {
        const m = petalMeta[i];
        let y = pAttr.getY(i) - m.speed * dt;
        if (y < 1.2) y = 36 + (i % 7);
        const x = m.baseX + Math.sin(sec * m.drift + m.phase) * 9.0;
        const z = m.baseZ + Math.cos(sec * m.drift * 0.8 + m.phase) * 7.5;
        pAttr.setXYZ(i, x, y, z);
      }
      pAttr.needsUpdate = true;
    }

    // 5. Miniature campus shuttle buses & cars along road network
    for (const v of vehicles) {
      v.pos += v.dir * v.speed * dt;
      if (v.pos >= v.total) {
        v.pos = v.total;
        v.dir = -1;
      } else if (v.pos <= 0) {
        v.pos = 0;
        v.dir = 1;
      }
      // Locate segment
      let idx = 0;
      while (idx < v.cum.length - 2 && v.cum[idx + 1] < v.pos) idx++;
      const segStart = v.cum[idx];
      const segLen = Math.max(0.01, v.cum[idx + 1] - segStart);
      const t = (v.pos - segStart) / segLen;
      const p1 = v.pts[idx];
      const p2 = v.pts[idx + 1];
      const vx = p1[0] + (p2[0] - p1[0]) * t;
      const vz = p1[1] + (p2[1] - p1[1]) * t;
      const dx = (p2[0] - p1[0]) * v.dir;
      const dz = (p2[1] - p1[1]) * v.dir;
      const len = Math.hypot(dx, dz) || 1;
      // Right-hand lane offset
      const offX = (-dz / len) * 1.4;
      const offZ = (dx / len) * 1.4;
      v.mesh.position.set(vx + offX, 0.36, vz + offZ);
      v.mesh.rotation.y = -Math.atan2(dz, dx);
    }

    // 6. Gentle pulse on selected building highlight ring
    if (selRing.visible) {
      selRingMat.opacity = 0.55 + Math.sin(sec * 3.5) * 0.25;
    }

    // 7. Street-level living world animations (sky clouds, 96 NPCs & 28 e-scooters, check-in beacons)
    updateSky(dt);
    if (activeCamera) sandbox.update(dt, sec, activeCamera, isStreetView);
    checkins.updateBeacons(sec);
  }

  return {
    setLightMode,
    setPetalsEnabled,
    setStreetViewMode,
    updateScene,
    pickableBuildings,
    highlightBuilding,
    worldQuery,
    checkins,
    sandbox,
  };
}
