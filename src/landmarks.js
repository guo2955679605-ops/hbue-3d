import * as THREE from 'three';
import { makeSignTexture, makeFootballFieldTexture, makeCourtTexture } from './textures.js';

export function getBBox(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

export function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    s += x1 * z2 - x2 * z1;
  }
  return Math.abs(s) * 0.5;
}

// Compute minimum-area oriented bounding box (OBB) for arbitrary footprint polygon
export function computeOBB(pts) {
  const n = pts.length;
  let best = null;
  // Test angles aligned to each polygon edge
  for (let i = 0; i < n; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % n];
    const dx = x2 - x1;
    const dz = z2 - z1;
    if (dx * dx + dz * dz < 1e-4) continue;
    const ang = Math.atan2(dz, dx);
    const ca = Math.cos(-ang);
    const sa = Math.sin(-ang);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let j = 0; j < n; j++) {
      const px = pts[j][0];
      const pz = pts[j][1];
      const u = px * ca - pz * sa;
      const v = px * sa + pz * ca;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const lu = maxU - minU;
    const lv = maxV - minV;
    const area = lu * lv;
    if (!best || area < best.area) {
      const cu = (minU + maxU) * 0.5;
      const cv = (minV + maxV) * 0.5;
      const ca2 = Math.cos(ang);
      const sa2 = Math.sin(ang);
      const cx = cu * ca2 - cv * sa2;
      const cz = cu * sa2 + cv * ca2;
      best = { area, cx, cz, lu, lv, ang };
    }
  }
  if (!best) {
    const bb = getBBox(pts);
    return { cx: bb.cx, cz: bb.cz, len: Math.max(bb.w, bb.d), wid: Math.min(bb.w, bb.d), ang: bb.w >= bb.d ? 0 : Math.PI / 2, area: bb.w * bb.d, fillRatio: 1 };
  }
  // Ensure `len >= wid` along `ang`
  let len = best.lu;
  let wid = best.lv;
  let ang = best.ang;
  if (wid > len) {
    [len, wid] = [wid, len];
    ang += Math.PI / 2;
  }
  const actualArea = polyArea(pts);
  return {
    cx: best.cx,
    cz: best.cz,
    len,
    wid,
    ang,
    area: best.area,
    fillRatio: actualArea / Math.max(best.area, 1),
  };
}

// Create clean 3D parapet/cornice wall segments along roof perimeter (no Extrude bevel artifacts)
export function addRoofParapet(pts, baseY, parapetH, thickness, mat, whiteMat, parent, registerMesh) {
  const group = new THREE.Group();
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;
    const geo = new THREE.BoxGeometry(len + thickness * 0.7, parapetH, thickness);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x1 + x2) * 0.5, baseY + parapetH * 0.5, (z1 + z2) * 0.5);
    m.rotation.y = -Math.atan2(dz, dx);
    m.castShadow = true;
    m.receiveShadow = true;
    registerMesh(m, mat, whiteMat);
    group.add(m);
  }
  parent.add(group);
  return group;
}

// Create pitched terracotta roof aligned to OBB (for dormitories, canteens, classic wings)
export function addPitchedRoof(obb, baseY, roofH, tileMat, gableMat, ridgeMat, whiteMat, parent, registerMesh) {
  const { cx, cz, len, wid, ang } = obb;
  const overhangX = 1.4;
  const overhangZ = 1.4;
  const L = len + overhangX;
  const W = wid + overhangZ;

  // Extrude triangular gable cross-section along length L
  const tri = new THREE.Shape();
  tri.moveTo(-W / 2, 0);
  tri.lineTo(W / 2, 0);
  tri.lineTo(0, roofH);
  tri.closePath();

  const geo = new THREE.ExtrudeGeometry(tri, { depth: L, bevelEnabled: false });
  geo.translate(0, 0, -L / 2);
  // Rotate so ridge runs along local X axis (length L), slope faces +/- Z
  geo.rotateY(Math.PI / 2);

  // Compute clean UVs so terracotta tiles orient along roof slope
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    uv.setXY(i, vx * 0.055, (Math.abs(vz) + vy) * 0.085);
  }
  uv.needsUpdate = true;

  // Material 0 = triangle gable ends, Material 1 = sloped roof planes
  const mesh = new THREE.Mesh(geo, [gableMat, tileMat]);
  mesh.position.set(cx, baseY, cz);
  mesh.rotation.y = -ang;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  registerMesh(mesh, [gableMat, tileMat], [whiteMat, whiteMat]);
  parent.add(mesh);

  // Crisp roof ridge cap beam along top peak
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(L + 0.5, 0.75, 0.9), ridgeMat);
  ridge.position.set(cx, baseY + roofH + 0.15, cz);
  ridge.rotation.y = -ang;
  ridge.castShadow = true;
  registerMesh(ridge, ridgeMat, whiteMat);
  parent.add(ridge);
}

// Architectural rooftop equipment (stair penthouses, skylights, AC/solar arrays)
export function addRooftopDetails(b, bb, obb, mats, parent, registerMesh) {
  const { hvacMat, skylightMat, solarMat, whiteRoofMat, trimMat } = mats;

  if (b.c === 'teaching' || b.c === 'landmark' || b.c === 'public') {
    if (obb.len > 28 && obb.wid > 14) {
      // Stairhead penthouse
      const phW = Math.min(obb.len * 0.18, 15);
      const phD = Math.min(obb.wid * 0.28, 11);
      const ph = new THREE.Mesh(new THREE.BoxGeometry(phW, 3.4, phD), hvacMat);
      ph.position.set(obb.cx, b.h + 1.9, obb.cz);
      ph.rotation.y = -obb.ang;
      ph.castShadow = true;
      registerMesh(ph, hvacMat, whiteRoofMat);
      parent.add(ph);

      // Skylight ribbon on large teaching halls
      if (obb.len > 48 && b.c === 'teaching') {
        const sky = new THREE.Mesh(new THREE.BoxGeometry(obb.len * 0.32, 1.3, Math.min(obb.wid * 0.2, 6.5)), skylightMat);
        const shift = obb.len * 0.22;
        sky.position.set(obb.cx + Math.cos(obb.ang) * shift, b.h + 0.85, obb.cz + Math.sin(obb.ang) * shift);
        sky.rotation.y = -obb.ang;
        registerMesh(sky, skylightMat, whiteRoofMat);
        parent.add(sky);
      }

      // Twin HVAC chiller units
      const acShift = -obb.len * 0.24;
      for (let k = -1; k <= 1; k += 2) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.7, 2.4), trimMat);
        ac.position.set(
          obb.cx + Math.cos(obb.ang) * acShift - Math.sin(obb.ang) * (k * 2.4),
          b.h + 1.05,
          obb.cz + Math.sin(obb.ang) * acShift + Math.cos(obb.ang) * (k * 2.4)
        );
        ac.rotation.y = -obb.ang;
        ac.castShadow = true;
        registerMesh(ac, trimMat, whiteRoofMat);
        parent.add(ac);
      }
    }
  } else if (b.c === 'dorm' && obb.fillRatio <= 0.72 && obb.len > 24) {
    // Non-rectangular dorm flat roof: add rooftop solar water heater arrays (iconic campus detail!)
    const rows = 2;
    for (let r = 0; r < rows; r++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(Math.min(obb.len * 0.24, 16), 0.35, 3.2), solarMat);
      const off = (r - 0.5) * 6.5;
      panel.position.set(
        obb.cx - Math.sin(obb.ang) * off,
        b.h + 1.2,
        obb.cz + Math.cos(obb.ang) * off
      );
      panel.rotation.y = -obb.ang;
      panel.rotation.x = 0.28;
      registerMesh(panel, solarMat, whiteRoofMat);
      parent.add(panel);
    }
  }
}

// --- Iconic Landmark 1: HBUE Library (藏龙湖核心地标) ---
export function buildLibraryDetails(b, bb, obb, mats, parent, registerMesh) {
  const { libWallMat, libRoofMat, trimMat, skylightMat, whiteRoofMat, whiteWallMat, nightGlowList } = mats;
  const cx = bb.cx;
  const cz = bb.cz;
  const baseH = b.h + 0.2;

  // Wide cantilevered white aluminum roof cornice overhang
  const overhangW = Math.min(bb.w * 0.62, 72);
  const overhangD = Math.min(bb.d * 0.54, 54);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(overhangW + 6, 1.8, overhangD + 6), trimMat);
  cornice.position.set(cx, baseH + 0.9, cz);
  cornice.castShadow = true;
  cornice.receiveShadow = true;
  registerMesh(cornice, trimMat, whiteRoofMat);
  parent.add(cornice);

  // Upper tiered glazed reading atrium crown (scale BoxGeometry UVs to world meters so curtain-wall mullions align crisply!)
  const crownH = 8.4;
  const cW = overhangW * 0.88;
  const cD = overhangD * 0.84;
  const crownGeo = new THREE.BoxGeometry(cW, crownH, cD);
  const cUv = crownGeo.attributes.uv;
  const cNorm = crownGeo.attributes.normal;
  for (let i = 0; i < cUv.count; i++) {
    const nx = Math.abs(cNorm.getX(i));
    const nz = Math.abs(cNorm.getZ(i));
    if (nx > 0.5) {
      cUv.setXY(i, cUv.getX(i) * cD, cUv.getY(i) * crownH);
    } else if (nz > 0.5) {
      cUv.setXY(i, cUv.getX(i) * cW, cUv.getY(i) * crownH);
    }
  }
  cUv.needsUpdate = true;

  const crown = new THREE.Mesh(
    crownGeo,
    [libWallMat, libWallMat, libRoofMat, libRoofMat, libWallMat, libWallMat]
  );
  crown.position.set(cx, baseH + 1.8 + crownH / 2, cz);
  crown.castShadow = true;
  crown.receiveShadow = true;
  registerMesh(crown, crown.material, whiteWallMat);
  parent.add(crown);

  // Top overhanging eaves on crown
  const topEave = new THREE.Mesh(new THREE.BoxGeometry(overhangW * 0.95, 1.3, overhangD * 0.91), trimMat);
  topEave.position.set(cx, baseH + 1.8 + crownH + 0.65, cz);
  topEave.castShadow = true;
  registerMesh(topEave, trimMat, whiteRoofMat);
  parent.add(topEave);

  // Ribbed glass skylight dome/pyramid above atrium
  const skyW = overhangW * 0.62;
  const skyD = overhangD * 0.48;
  const sky = new THREE.Mesh(new THREE.BoxGeometry(skyW, 2.4, skyD), skylightMat);
  sky.position.set(cx, baseH + 1.8 + crownH + 2.4, cz);
  registerMesh(sky, skylightMat, whiteRoofMat);
  parent.add(sky);

  // Skylight structural steel mullions
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.7, skyD + 0.6), trimMat);
    rib.position.set(cx + i * (skyW * 0.2), baseH + 1.8 + crownH + 2.4, cz);
    registerMesh(rib, trimMat, whiteRoofMat);
    parent.add(rib);
  }

  // Grand Lakeside Colonnade & Entrance Canopy on the West side facing 藏龙湖
  const colX = bb.minX - 4.2;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(11, 1.4, 34), trimMat);
  canopy.position.set(colX, 11.5, cz);
  canopy.castShadow = true;
  registerMesh(canopy, trimMat, whiteRoofMat);
  parent.add(canopy);

  for (let i = -2; i <= 2; i++) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 11.2, 10), trimMat);
    pillar.position.set(colX - 3.6, 5.7, cz + i * 7.2);
    pillar.castShadow = true;
    registerMesh(pillar, trimMat, whiteWallMat);
    parent.add(pillar);
  }

  // Stepped entrance stairs leading down to lakeside plaza
  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(5.5 + s * 2.2, 0.55, 32 + s * 3.5), trimMat);
    step.position.set(colX - 5.2 - s * 1.1, 1.3 - s * 0.45, cz);
    step.receiveShadow = true;
    registerMesh(step, trimMat, whiteRoofMat);
    parent.add(step);
  }

  // Glowing Illuminated Signage Plaque (facing both West lake & East plaza)
  const signTex = makeSignTexture('湖北经济学院图书馆', 'blue');
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color(0xfff4d8),
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  nightGlowList.push({ mat: signMat, day: 0.25, sunset: 0.75, night: 1.45, white: 0.0 });

  const signW = new THREE.Mesh(new THREE.PlaneGeometry(36, 7.2), signMat);
  signW.position.set(cx - overhangW * 0.44 - 0.35, baseH + 6.1, cz);
  signW.rotation.y = -Math.PI / 2;
  parent.add(signW);

  const signE = new THREE.Mesh(new THREE.PlaneGeometry(36, 7.2), signMat);
  signE.position.set(cx + overhangW * 0.44 + 0.35, baseH + 6.1, cz);
  signE.rotation.y = Math.PI / 2;
  parent.add(signE);
}

// --- Iconic Landmark 2: Administration Building & Flag Plaza (行政楼 + 国旗台) ---
export function buildAdminDetails(b, bb, obb, mats, parent, registerMesh) {
  const { adminRoofMat, tileMat, trimMat, whiteRoofMat, whiteWallMat } = mats;
  const cx = bb.cx;
  const cz = bb.cz;
  const topY = b.h + 0.2;

  // Classic double-tier hipped crown pavilion on Administration Building roof
  const crownW = Math.min(bb.w * 0.48, 36);
  const crownD = Math.min(bb.d * 0.42, 34);
  const attic = new THREE.Mesh(new THREE.BoxGeometry(crownW, 4.6, crownD), trimMat);
  attic.position.set(cx, topY + 2.3, cz);
  attic.castShadow = true;
  registerMesh(attic, trimMat, whiteWallMat);
  parent.add(attic);

  // Pyramid/hipped red-brown classical crown roof
  const hipRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(crownW, crownD) * 0.76, 6.2, 4), tileMat);
  hipRoof.position.set(cx, topY + 4.6 + 3.1, cz);
  hipRoof.rotation.y = Math.PI / 4;
  hipRoof.castShadow = true;
  registerMesh(hipRoof, tileMat, whiteRoofMat);
  parent.add(hipRoof);

  // Classical portico pillars on North facade facing plaza
  const portZ = bb.minZ - 3.6;
  const pediment = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 8.5), trimMat);
  pediment.position.set(cx, 12.2, portZ);
  pediment.castShadow = true;
  registerMesh(pediment, trimMat, whiteRoofMat);
  parent.add(pediment);

  for (let i = -2; i <= 2; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 11.6, 10), trimMat);
    col.position.set(cx + i * 5.8, 5.9, portZ - 2.6);
    col.castShadow = true;
    registerMesh(col, trimMat, whiteWallMat);
    parent.add(col);
  }

  // Flagpole platform in front of Admin Building (north plaza)
  const flagX = cx - 4;
  const flagZ = bb.minZ - 32;
  const flagBase = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.6, 1.3, 24), trimMat);
  flagBase.position.set(flagX, 0.85, flagZ);
  flagBase.receiveShadow = true;
  parent.add(flagBase);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, metalness: 0.85, roughness: 0.22 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 24, 10), poleMat);
  pole.position.set(flagX, 12.6, flagZ);
  pole.castShadow = true;
  parent.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), new THREE.MeshStandardMaterial({ color: 0xefc24d, metalness: 0.9, roughness: 0.2 }));
  finial.position.set(flagX, 24.8, flagZ);
  parent.add(finial);

  // Waving National Flag (segmented plane for gentle wind animation)
  const flagGeo = new THREE.PlaneGeometry(5.6, 3.6, 10, 4);
  flagGeo.translate(2.8, 0, 0);
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xd9261c, roughness: 0.75, side: THREE.DoubleSide });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(flagX, 22.6, flagZ);
  flagMesh.castShadow = true;
  parent.add(flagMesh);

  return flagMesh;
}

// --- Iconic Landmark 3: Indoor Stadium Vaulted Shell Dome (室内体育馆) ---
export function buildStadiumDetails(b, bb, obb, mats, parent, registerMesh) {
  const { trimMat, skylightMat, whiteRoofMat } = mats;
  const cx = obb.cx;
  const cz = obb.cz;
  const baseY = b.h + 0.1;

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xd9e3ec,
    roughness: 0.34,
    metalness: 0.32,
  });

  // Elliptical modern steel-shell dome
  const rx = obb.len * 0.48;
  const rz = obb.wid * 0.48;
  const domeGeo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
  domeGeo.scale(rx, 11.5, rz);
  const dome = new THREE.Mesh(domeGeo, shellMat);
  dome.position.set(cx, baseY - 0.5, cz);
  dome.rotation.y = -obb.ang;
  dome.castShadow = true;
  dome.receiveShadow = true;
  registerMesh(dome, shellMat, whiteRoofMat);
  parent.add(dome);

  // Structural white arch ribs spanning the roof shell
  for (let i = -3; i <= 3; i++) {
    const t = i / 4;
    const localX = t * rx * 1.45;
    const spanFactor = Math.sqrt(Math.max(0.15, 1 - t * t * 0.72));
    const ribGeo = new THREE.TorusGeometry(rz * spanFactor * 0.96, 0.55, 6, 20, Math.PI);
    const rib = new THREE.Mesh(ribGeo, trimMat);
    rib.position.set(
      cx + Math.cos(obb.ang) * localX,
      baseY - 0.2,
      cz + Math.sin(obb.ang) * localX
    );
    rib.rotation.y = -obb.ang + Math.PI / 2;
    rib.scale.set(1, (11.8 * spanFactor) / (rz * spanFactor * 0.96), 1);
    registerMesh(rib, trimMat, whiteRoofMat);
    parent.add(rib);
  }

  // Crown skylight lantern ring
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(rx * 0.22, rx * 0.26, 2.2, 20), skylightMat);
  lantern.position.set(cx, baseY + 10.6, cz);
  registerMesh(lantern, skylightMat, whiteRoofMat);
  parent.add(lantern);
}

// --- Iconic Landmark 4: Lakeside Double-Eave Hexagonal Pavilion & Timber Boardwalk ---
export function buildLakesidePavilion(x, z, mats, parent) {
  const { nightGlowList } = mats;
  const g = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe3ddd0, roughness: 0.8 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x993529, roughness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x364a5c, roughness: 0.52, metalness: 0.16 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6bc55, metalness: 0.85, roughness: 0.25 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.82 });

  // Multi-tier stone terrace
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 9.0, 1.3, 6), stoneMat);
  base1.position.y = 0.8;
  base1.receiveShadow = true;
  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.9, 6), stoneMat);
  base2.position.y = 1.8;
  base2.receiveShadow = true;
  g.add(base1, base2);

  // 6 Vermilion Pillars + balustrade rails
  const rad = 5.4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 5.2, 8), pillarMat);
    pil.position.set(px, 4.6, pz);
    pil.castShadow = true;
    g.add(pil);

    // Rail between pillars (leave one side open for boardwalk)
    if (i !== 0) {
      const a2 = ((i + 1) / 6) * Math.PI * 2;
      const mx = (px + Math.cos(a2) * rad) * 0.5;
      const mz = (pz + Math.sin(a2) * rad) * 0.5;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.1, 0.28), pillarMat);
      rail.position.set(mx, 2.75, mz);
      rail.rotation.y = -Math.atan2(Math.sin(a2) - Math.sin(a), Math.cos(a2) - Math.cos(a));
      g.add(rail);
    }
  }

  // Double-eave upturned hexagonal roof
  const eave1 = new THREE.Mesh(new THREE.ConeGeometry(8.6, 2.9, 6), roofMat);
  eave1.position.y = 8.4;
  eave1.castShadow = true;
  const midDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 1.8, 6), pillarMat);
  midDrum.position.y = 9.9;
  const eave2 = new THREE.Mesh(new THREE.ConeGeometry(6.0, 3.2, 6), roofMat);
  eave2.position.y = 12.1;
  eave2.castShadow = true;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), goldMat);
  finial.position.y = 13.9;
  g.add(eave1, midDrum, eave2, finial);

  // Hanging warm lantern inside pavilion
  const lanMat = new THREE.MeshStandardMaterial({
    color: 0xffd58a,
    emissive: new THREE.Color(0xff9d3b),
    emissiveIntensity: 0.2,
    roughness: 0.4,
  });
  nightGlowList.push({ mat: lanMat, day: 0.1, sunset: 1.0, night: 2.2, white: 0.0 });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), lanMat);
  lantern.position.y = 6.2;
  g.add(lantern);

  // Zigzag wooden lakeside boardwalk connecting east to Library shoreline
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 3.4), woodMat);
  deck1.position.set(14.5, 1.35, 0);
  deck1.receiveShadow = true;
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 3.4), woodMat);
  deck2.position.set(27.5, 1.35, 5.5);
  deck2.rotation.y = -0.45;
  deck2.receiveShadow = true;
  g.add(deck1, deck2);

  g.position.set(x, 0, z);
  parent.add(g);
}

// --- Iconic Landmark 5: Real OSM Bridges Across 藏龙湖 (8 Bridges) ---
export function buildBridge(pts, width, mats, parent) {
  const { nightGlowList } = mats;
  const [x1, z1] = pts[0];
  const [x2, z2] = pts[pts.length - 1];
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 6) return;

  const ang = Math.atan2(dz, dx);
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;

  const g = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xbab4a8, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xebe6db, roughness: 0.72 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: new THREE.Color(0xffbe5c),
    emissiveIntensity: 0.0,
    roughness: 0.3,
  });
  nightGlowList.push({ mat: lampMat, day: 0.0, sunset: 0.8, night: 2.4, white: 0.0 });

  // Slightly arched bridge deck
  const archLift = Math.min(2.6, len * 0.045);
  const segs = 7;
  const segLen = (len + 3) / segs;
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs - 0.5; // -0.5 to 0.5
    const y = 1.05 + archLift * (1 - 4 * t * t);
    const slope = -archLift * 8 * t / len;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.4, 0.85, width), deckMat);
    deck.position.set(t * len, y, 0);
    deck.rotation.z = Math.atan(slope);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    // Side stone curb & white marble railing
    for (const side of [-1, 1]) {
      const rz = side * (width * 0.5 - 0.35);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.25, 1.15, 0.5), stoneMat);
      rail.position.set(t * len, y + 0.9, rz);
      rail.rotation.z = Math.atan(slope);
      rail.castShadow = true;
      g.add(rail);
    }
  }

  // Bridge piers submerged into water
  const piers = len > 30 ? [-0.32, 0, 0.32] : [-0.25, 0.25];
  for (const p of piers) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.8, width * 0.86), stoneMat);
    pier.position.set(p * len, 0.4, 0);
    g.add(pier);
  }

  // 4 Bridgehead decorative pillars with glowing globe lamps
  for (const end of [-0.48, 0.48]) {
    for (const side of [-1, 1]) {
      const px = end * len;
      const pz = side * (width * 0.5 - 0.35);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.95), stoneMat);
      post.position.set(px, 2.1, pz);
      post.castShadow = true;
      g.add(post);

      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), lampMat);
      globe.position.set(px, 3.55, pz);
      g.add(globe);
    }
  }

  g.position.set(cx, 0, cz);
  g.rotation.y = -ang;
  parent.add(g);
}

// --- Iconic Landmark 6: Campus Gates, Motto Stones & Confucius Statue ---
export function buildCampusLandmarks(landmarks, mats, parent) {
  const { nightGlowList } = mats;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 0.72 });
  const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x615d57, roughness: 0.82 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x1a3e73, roughness: 0.45, metalness: 0.25 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x6f583f, roughness: 0.42, metalness: 0.65 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x568743, roughness: 0.88 });

  const gateSignTex = makeSignTexture('湖北经济学院', 'gate');
  const gateSignMat = new THREE.MeshStandardMaterial({
    map: gateSignTex,
    emissiveMap: gateSignTex,
    emissive: new THREE.Color(0xffe6a8),
    emissiveIntensity: 0.2,
    roughness: 0.35,
  });
  nightGlowList.push({ mat: gateSignMat, day: 0.15, sunset: 0.7, night: 1.5, white: 0.0 });

  const mottoTex = makeSignTexture('厚德博学 · 经世济民', 'motto');
  const mottoMat = new THREE.MeshStandardMaterial({ map: mottoTex, roughness: 0.78 });

  for (const lm of landmarks) {
    const g = new THREE.Group();
    if (lm.k === 'gate') {
      // Grand modern university gate portal
      const span = 22;
      for (const s of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(3.2, 10.5, 3.4), stoneMat);
        col.position.set(s * (span / 2), 5.3, 0);
        col.castShadow = true;
        g.add(col);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 4.0), darkBaseMat);
        cap.position.set(s * (span / 2), 0.5, 0);
        g.add(cap);
        // Side guardhouse / stone wing wall
        const wing = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.2, 2.2), stoneMat);
        wing.position.set(s * (span / 2 + 4.8), 2.1, 0);
        wing.castShadow = true;
        g.add(wing);
      }
      // Cantilevered portal beam
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 8, 2.4, 4.6), stoneMat);
      beam.position.set(0, 11.2, 0);
      beam.castShadow = true;
      g.add(beam);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(span + 8.6, 0.65, 5.0), accentMat);
      trim.position.set(0, 12.6, 0);
      g.add(trim);

      // Front & Back school name plaque
      for (const side of [-1, 1]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), gateSignMat);
        sign.position.set(0, 11.2, side * 2.36);
        if (side < 0) sign.rotation.y = Math.PI;
        g.add(sign);
      }
    } else if (lm.k === 'motto') {
      // Iconic School Motto Boulder on terraced flowerbed
      const bed = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 0.7, 20), stoneMat);
      bed.position.y = 0.45;
      bed.receiveShadow = true;
      g.add(bed);
      const lawn = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 0.25, 20), shrubMat);
      lawn.position.y = 0.85;
      g.add(lawn);

      // Natural sculpted granite monolith with calligraphy plaque
      const boulder = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.4, 3.0), [stoneMat, stoneMat, stoneMat, stoneMat, mottoMat, mottoMat]);
      boulder.position.set(0, 3.0, 0);
      boulder.castShadow = true;
      g.add(boulder);

      // Flanking trimmed ornamental shrubs
      for (const s of [-1, 1]) {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), shrubMat);
        bush.scale.set(1.2, 0.85, 1.0);
        bush.position.set(s * 6.2, 1.7, 0.6);
        bush.castShadow = true;
        g.add(bush);
      }
    } else if (lm.k === 'statue') {
      // Confucius Statue (孔子石像)
      const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.9, 8), stoneMat);
      ped1.position.y = 0.55;
      const ped2 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.6, 3.0), stoneMat);
      ped2.position.y = 2.7;
      ped2.castShadow = true;
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.55, 4.8, 10), bronzeMat);
      robe.position.y = 6.9;
      robe.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 10), bronzeMat);
      head.position.y = 9.9;
      head.castShadow = true;
      g.add(ped1, ped2, robe, head);
    }
    g.position.set(lm.x, 0, lm.z);
    g.rotation.y = lm.rot || 0;
    parent.add(g);
  }
}

// --- Iconic Landmark 7: High-Detail Sports Tracks (Striped Pitch, Goals, Bleachers, Floodlights) ---
export function buildSportsTrackDetails(tr, obb, mats, parent) {
  const { nightGlowList } = mats;
  if (obb.len < 80 || obb.wid < 45) return; // Only full tracks (East & West)

  const g = new THREE.Group();
  const fieldTex = makeFootballFieldTexture();
  const fieldMat = new THREE.MeshStandardMaterial({ map: fieldTex, roughness: 0.86 });

  const pitchL = obb.len * 0.62;
  const pitchW = obb.wid * 0.62;

  // Mowed striped football pitch with crisp FIFA markings
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pitchL, pitchW), fieldMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0.62;
  pitch.receiveShadow = true;
  g.add(pitch);

  // Subtle white lane rings along the red running track
  const laneMat = new THREE.MeshBasicMaterial({ color: 0xf6f9f4, transparent: true, opacity: 0.72 });
  for (const frac of [0.74, 0.84, 0.93]) {
    const r = (obb.wid * frac) * 0.5;
    const straight = Math.max(10, obb.len * frac - r * 2);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI / 2 + (i / 16) * Math.PI;
      pts.push(new THREE.Vector3(straight / 2 + Math.cos(a) * r, 0.56, Math.sin(a) * r));
    }
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI / 2 + (i / 16) * Math.PI;
      pts.push(new THREE.Vector3(-straight / 2 + Math.cos(a) * r, 0.56, Math.sin(a) * r));
    }
    pts.push(pts[0].clone());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    g.add(new THREE.Line(lineGeo, laneMat));
  }

  // 3D Football Goals at both ends
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  for (const end of [-1, 1]) {
    const gx = end * (pitchL * 0.465);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 7.6), goalMat);
    bar.position.set(gx, 3.0, 0);
    g.add(bar);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.7, 0.35), goalMat);
      post.position.set(gx, 1.65, s * 3.8);
      g.add(post);
    }
  }

  // Stepped Spectator Bleachers & Modern Membrane Canopy along one straight side
  const standMat = new THREE.MeshStandardMaterial({ color: 0xd6d1c7, roughness: 0.82 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.45, metalness: 0.1 });
  const standL = pitchL * 0.72;
  const standZ = obb.wid * 0.5 + 5.2;
  for (let tier = 0; tier < 4; tier++) {
    const row = new THREE.Mesh(new THREE.BoxGeometry(standL, 1.1 + tier * 0.9, 2.4), standMat);
    row.position.set(0, (1.1 + tier * 0.9) * 0.5 + 0.2, standZ + tier * 2.1);
    row.castShadow = true;
    row.receiveShadow = true;
    g.add(row);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(standL + 3, 0.7, 10.5), canopyMat);
  roof.position.set(0, 9.2, standZ + 3.2);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  g.add(roof);

  // 4 Tall Stadium Floodlight Towers (illuminated in night mode!)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xbac3cc, metalness: 0.6, roughness: 0.38 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff1d0),
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  nightGlowList.push({ mat: bulbMat, day: 0.0, sunset: 0.9, night: 3.0, white: 0.0 });

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = sx * (obb.len * 0.44);
      const tz = sz * (obb.wid * 0.5 + 3.0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 22, 8), poleMat);
      mast.position.set(tx, 11.2, tz);
      mast.castShadow = true;
      g.add(mast);

      const head = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.8, 1.1), bulbMat);
      head.position.set(tx, 22.2, tz);
      head.lookAt(0, 1, 0);
      g.add(head);
    }
  }

  g.position.set(obb.cx, 0, obb.cz);
  g.rotation.y = -obb.ang;
  parent.add(g);
}

// --- Iconic Landmark 8: Detailed Basketball & Tennis Courts ---
export function buildPitchDetails(pt, obb, parent) {
  if (obb.len < 12 || obb.wid < 8) return;
  const g = new THREE.Group();
  const isTennis = pt.s === 'tennis';
  const tex = makeCourtTexture(isTennis ? 'tennis' : 'basketball');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });

  const surf = new THREE.Mesh(new THREE.PlaneGeometry(obb.len * 0.94, obb.wid * 0.94), mat);
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = 0.62;
  surf.receiveShadow = true;
  g.add(surf);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.5, metalness: 0.4 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.2, transparent: true, opacity: 0.85 });

  if (isTennis) {
    // Center tennis net
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(obb.wid * 0.72, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xf0f4f8, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    net.rotation.y = Math.PI / 2;
    net.position.set(0, 1.35, 0);
    g.add(net);
  } else if (pt.s === 'basketball' || pt.s === 'generic') {
    // Twin basketball hoops at ends
    for (const end of [-1, 1]) {
      const bx = end * (obb.len * 0.42);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 6), postMat);
      pole.position.set(bx, 2.3, 0);
      g.add(pole);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 2.2), boardMat);
      board.position.set(bx - end * 0.85, 3.9, 0);
      g.add(board);
    }
  }

  g.position.set(obb.cx, 0, obb.cz);
  g.rotation.y = -obb.ang;
  parent.add(g);
}
