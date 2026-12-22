import * as THREE from 'three';
import { mulberry32 } from './textures.js';

// --- 1. Procedural 360° Atmospheric Sky Dome + Moving Clouds + Night Stars + Distant Horizon ---
export function buildSkyAndHorizon(scene) {
  const skyGroup = new THREE.Group();

  // Smooth gradient sky dome shader (looks incredible from ground Street View!)
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x3a7bd5) },
    uMidColor: { value: new THREE.Color(0x8ec5f2) },
    uHorizonColor: { value: new THREE.Color(0xeaf5fc) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.65, 0.45).normalize() },
    uSunColor: { value: new THREE.Color(0xfff7dd) },
    uSunGlow: { value: 0.9 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -0.15, 1.0);
        vec3 col;
        if (h < 0.0) {
          col = mix(uHorizonColor, uMidColor * 0.72, clamp(-h * 4.0, 0.0, 1.0));
        } else if (h < 0.28) {
          col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        } else {
          col = mix(uMidColor, uTopColor, smoothstep(0.28, 0.95, h));
        }
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.35 * uSunGlow;
        col += uSunColor * pow(sunAmt, 220.0) * 1.15 * uSunGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3800, 32, 20), skyMat);
  skyGroup.add(skyDome);

  // Soft 3D Volumetric-style Drifting Clouds (smooth high-seg ellipsoids, visible in Street View)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });
  const puffGeo = new THREE.SphereGeometry(1, 16, 12);
  const rand = mulberry32(9021);
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    const cg = new THREE.Group();
    const ang = rand() * Math.PI * 2;
    const dist = 620 + rand() * 1400;
    const cy = 220 + rand() * 240;
    const puffs = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < puffs; k++) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      const rx = 28 + rand() * 46;
      const ry = 12 + rand() * 18;
      const rz = 22 + rand() * 34;
      m.scale.set(rx, ry, rz);
      m.position.set((k - puffs * 0.5) * 28 + (rand() - 0.5) * 18, (rand() - 0.5) * 10, (rand() - 0.5) * 22);
      cg.add(m);
    }
    cg.position.set(Math.cos(ang) * dist, cy, Math.sin(ang) * dist);
    cg.rotation.y = rand() * Math.PI * 2;
    cloudGroup.add(cg);
    clouds.push({ mesh: cg, speed: 3.5 + rand() * 5.0 });
  }
  skyGroup.add(cloudGroup);

  // Starfield for Night Street View
  const STAR_N = 950;
  const starPos = new Float32Array(STAR_N * 3);
  for (let i = 0; i < STAR_N; i++) {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(0.12 + v * 0.88); // Upper hemisphere only
    const r = 3400;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe6f0ff,
    size: 16,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  skyGroup.add(stars);

  // Distant Tangxun Lake & Canglong Island Rolling Horizon Surround (ONLY shown in Street View so Aerial stays crisp floating slab!)
  const horizonGroup = new THREE.Group();
  const outerLakeMat = new THREE.MeshStandardMaterial({ color: 0x6ca9be, roughness: 0.45, metalness: 0.1 });
  const outerPlane = new THREE.Mesh(new THREE.RingGeometry(980, 3600, 48), outerLakeMat);
  outerPlane.rotation.x = -Math.PI / 2;
  outerPlane.position.y = -0.6;
  horizonGroup.add(outerPlane);

  // Distant soft misty hills silhouette around Tangxun Lake perimeter
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x9db8b3, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const dist = 1650 + (i % 3) * 320;
    const r = 240 + (i % 4) * 95;
    const h = 45 + (i % 5) * 26;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), hillMat);
    hill.position.set(Math.cos(a) * dist, h * 0.42 - 4, Math.sin(a) * dist);
    horizonGroup.add(hill);
  }
  skyGroup.add(horizonGroup);

  // Start hidden in aerial sand-table mode; seamlessly enabled when entering Street View
  skyGroup.visible = false;
  scene.add(skyGroup);

  function setSkyMode(lightMode, isStreetView) {
    skyGroup.visible = isStreetView;
    if (!isStreetView) return;

    if (lightMode === 0) {
      skyUniforms.uTopColor.value.setHex(0x3a7bd5);
      skyUniforms.uMidColor.value.setHex(0x8ec5f2);
      skyUniforms.uHorizonColor.value.setHex(0xebf5fc);
      skyUniforms.uSunDir.value.set(560, 740, 440).normalize();
      skyUniforms.uSunColor.value.setHex(0xfff7dd);
      skyUniforms.uSunGlow.value = 0.9;
      cloudMat.color.setHex(0xffffff);
      cloudMat.opacity = 0.78;
      starMat.opacity = 0.0;
      outerLakeMat.color.setHex(0x7ab4c7);
      hillMat.color.setHex(0xa8c2bd);
    } else if (lightMode === 1) {
      skyUniforms.uTopColor.value.setHex(0x2e3b68);
      skyUniforms.uMidColor.value.setHex(0xc46b6e);
      skyUniforms.uHorizonColor.value.setHex(0xffc78a);
      skyUniforms.uSunDir.value.set(-780, 220, 440).normalize();
      skyUniforms.uSunColor.value.setHex(0xffb566);
      skyUniforms.uSunGlow.value = 1.45;
      cloudMat.color.setHex(0xffd2ad);
      cloudMat.opacity = 0.72;
      starMat.opacity = 0.18;
      outerLakeMat.color.setHex(0x6e8599);
      hillMat.color.setHex(0x826d75);
    } else if (lightMode === 2) {
      skyUniforms.uTopColor.value.setHex(0x050c1f);
      skyUniforms.uMidColor.value.setHex(0x0e1d3e);
      skyUniforms.uHorizonColor.value.setHex(0x1f345e);
      skyUniforms.uSunDir.value.set(420, 620, -380).normalize();
      skyUniforms.uSunColor.value.setHex(0xd4e8ff);
      skyUniforms.uSunGlow.value = 0.72;
      cloudMat.color.setHex(0x283f66);
      cloudMat.opacity = 0.34;
      starMat.opacity = 0.92;
      outerLakeMat.color.setHex(0x11243b);
      hillMat.color.setHex(0x162540);
    } else {
      skyUniforms.uTopColor.value.setHex(0xc7d7e8);
      skyUniforms.uMidColor.value.setHex(0xe3ebf4);
      skyUniforms.uHorizonColor.value.setHex(0xf5f8fb);
      skyUniforms.uSunDir.value.set(520, 800, 480).normalize();
      skyUniforms.uSunColor.value.setHex(0xffffff);
      skyUniforms.uSunGlow.value = 0.4;
      cloudMat.color.setHex(0xffffff);
      cloudMat.opacity = 0.5;
      starMat.opacity = 0.0;
      outerLakeMat.color.setHex(0xd5e2ec);
      hillMat.color.setHex(0xc7d4e0);
    }
  }

  function updateSky(dt) {
    if (!skyGroup.visible) return;
    for (const c of clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 1800) c.mesh.position.x = -1800;
    }
  }

  return { setSkyMode, updateSky };
}

// --- 2. Ground-Level Micro Street Furniture (Benches, Shared Bikes, Signposts, Hedges) ---
export function buildStreetFurniture(scene, { roadSegList, waterEdgeSamples, buildings, isBlocked, isOnRoad }) {
  const rand = mulberry32(7331);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6b43, roughness: 0.78 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f3842, roughness: 0.45, metalness: 0.65 });
  const signBlueMat = new THREE.MeshStandardMaterial({ color: 0x1b4b8a, roughness: 0.4, metalness: 0.15 });
  const signWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.5 });

  // A. Lakeside & Avenue Wooden Park Benches
  const benchPositions = [];
  for (const ws of waterEdgeSamples) {
    if (rand() > 0.24) continue;
    if (isBlocked(ws.x, ws.z, 2.0) || isOnRoad(ws.x, ws.z, 1.0)) continue;
    if (benchPositions.some((b) => Math.hypot(b.x - ws.x, b.z - ws.z) < 22)) continue;
    benchPositions.push({ x: ws.x, z: ws.z, rot: rand() * Math.PI * 2 });
  }
  // Extra benches along 樱花大道 & Library plaza
  const curatedBenches = [
    [22, -16, 0], [22, -32, 0], [92, -145, 0.3], [116, -165, 0.3],
    [138, -182, 0.3], [-192, -330, 0], [-238, -330, 0], [-92, -26, 0.4],
  ];
  for (const [bx, bz, rot] of curatedBenches) {
    if (!isBlocked(bx, bz, 1.0)) benchPositions.push({ x: bx, z: bz, rot });
  }

  if (benchPositions.length > 0) {
    const n = benchPositions.length;
    const seatGeo = new THREE.BoxGeometry(2.6, 0.16, 0.68);
    const backGeo = new THREE.BoxGeometry(2.6, 0.55, 0.12);
    const legGeo = new THREE.BoxGeometry(2.2, 0.55, 0.62);
    const seats = new THREE.InstancedMesh(seatGeo, woodMat, n);
    const backs = new THREE.InstancedMesh(backGeo, woodMat, n);
    const legs = new THREE.InstancedMesh(legGeo, ironMat, n);
    seats.castShadow = true;
    backs.castShadow = true;
    const dObj = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const b = benchPositions[i];
      dObj.rotation.set(0, b.rot, 0);
      dObj.scale.set(1, 1, 1);

      dObj.position.set(b.x, 0.68, b.z);
      dObj.updateMatrix();
      seats.setMatrixAt(i, dObj.matrix);

      dObj.position.set(b.x - Math.sin(b.rot) * 0.28, 1.02, b.z + Math.cos(b.rot) * 0.28);
      dObj.updateMatrix();
      backs.setMatrixAt(i, dObj.matrix);

      dObj.position.set(b.x, 0.40, b.z);
      dObj.updateMatrix();
      legs.setMatrixAt(i, dObj.matrix);
    }
    seats.instanceMatrix.needsUpdate = true;
    backs.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    scene.add(seats, backs, legs);
  }

  // B. Iconic Campus Shared Bicycle Racks near Dorms, Teaching Halls & Library!
  const bikeCoords = [];
  for (const b of buildings) {
    if (!['dorm', 'teaching', 'library', 'canteen'].includes(b.c)) continue;
    if (rand() > 0.55) continue;
    const p0 = b.p[0];
    const p1 = b.p[1];
    if (!p0 || !p1) continue;
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    if (len < 12) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const mx = (p0[0] + p1[0]) * 0.5 + nx * 3.8;
    const mz = (p0[1] + p1[1]) * 0.5 + nz * 3.8;
    if (isBlocked(mx, mz, 0.6) || isOnRoad(mx, mz, 0.6)) continue;
    const ang = -Math.atan2(dz, dx);
    const rackCount = 4 + Math.floor(rand() * 5);
    const palette = [0x2299dd, 0xf2b724, 0x35b378, 0xe85a4f];
    for (let k = 0; k < rackCount; k++) {
      const shift = (k - rackCount * 0.5) * 1.15;
      bikeCoords.push({
        x: mx + (dx / len) * shift,
        z: mz + (dz / len) * shift,
        rot: ang + Math.PI / 2,
        col: palette[Math.floor(rand() * palette.length)],
      });
    }
  }
  if (bikeCoords.length > 0) {
    const n = bikeCoords.length;
    const frameGeo = new THREE.BoxGeometry(1.45, 0.65, 0.24);
    const wheelGeo = new THREE.TorusGeometry(0.32, 0.06, 5, 10);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.35 });
    const frames = new THREE.InstancedMesh(frameGeo, frameMat, n);
    const wheels = new THREE.InstancedMesh(wheelGeo, ironMat, n * 2);
    const dObj = new THREE.Object3D();
    const cObj = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const bk = bikeCoords[i];
      dObj.position.set(bk.x, 0.72, bk.z);
      dObj.rotation.set(0, bk.rot, 0);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      frames.setMatrixAt(i, dObj.matrix);
      cObj.setHex(bk.col);
      frames.setColorAt(i, cObj);

      const cx = Math.cos(-bk.rot);
      const sz = Math.sin(-bk.rot);
      for (let w = 0; w < 2; w++) {
        const off = w === 0 ? -0.52 : 0.52;
        dObj.position.set(bk.x + cx * off, 0.42, bk.z + sz * off);
        dObj.rotation.set(0, bk.rot, 0);
        dObj.updateMatrix();
        wheels.setMatrixAt(i * 2 + w, dObj.matrix);
      }
    }
    frames.instanceMatrix.needsUpdate = true;
    frames.instanceColor.needsUpdate = true;
    wheels.instanceMatrix.needsUpdate = true;
    scene.add(frames, wheels);
  }

  // C. Campus Wayfinding Signposts at Major Intersections
  const signPositions = [];
  for (let i = 0; i < roadSegList.length; i += 6) {
    const [x1, z1, x2, z2, rw] = roadSegList[i];
    if (rw < 6) continue;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;
    const sx = x1 + (-dz / len) * (rw * 0.5 + 2.1);
    const sz = z1 + (dx / len) * (rw * 0.5 + 2.1);
    if (isBlocked(sx, sz, 1.5) || isOnRoad(sx, sz, 0.8)) continue;
    if (signPositions.some((p) => Math.hypot(p.x - sx, p.z - sz) < 55)) continue;
    signPositions.push({ x: sx, z: sz, rot: -Math.atan2(dz, dx) });
  }
  if (signPositions.length > 0) {
    const n = signPositions.length;
    const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.14, 3.6, 6), ironMat, n);
    const boardInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.8, 0.12), signBlueMat, n);
    const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.56, 0.14, 0.16), signWhiteMat, n);
    const dObj = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const sp = signPositions[i];
      dObj.rotation.set(0, sp.rot, 0);
      dObj.scale.set(1, 1, 1);
      dObj.position.set(sp.x, 1.9, sp.z);
      dObj.updateMatrix();
      postInst.setMatrixAt(i, dObj.matrix);

      dObj.position.set(sp.x, 3.1, sp.z);
      dObj.updateMatrix();
      boardInst.setMatrixAt(i, dObj.matrix);

      dObj.position.set(sp.x, 3.55, sp.z);
      dObj.updateMatrix();
      capInst.setMatrixAt(i, dObj.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    boardInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    scene.add(postInst, boardInst, capInst);
  }
}

// --- 3. Ground-Level Building Entrance Porticos & Warm Glowing Foyers ---
export function buildBuildingEntrances(scene, buildings, { nightGlowList }) {
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.55, metalness: 0.15 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.4, metalness: 0.55 });
  const glassDoorMat = new THREE.MeshStandardMaterial({
    color: 0x6ca2c7,
    emissive: new THREE.Color(0xffdba0),
    emissiveIntensity: 0.08,
    roughness: 0.12,
    metalness: 0.35,
  });
  nightGlowList.push({ mat: glassDoorMat, day: 0.06, sunset: 0.55, night: 1.5, white: 0.0 });

  for (const b of buildings) {
    if (!['teaching', 'landmark', 'canteen', 'dorm'].includes(b.c)) continue;
    if (!b.n || b.p.length < 3) continue;
    // Find longest wall segment for placing a handsome ground-level entrance canopy
    let bestIdx = 0;
    let bestLen = 0;
    for (let i = 0; i < b.p.length; i++) {
      const p1 = b.p[i];
      const p2 = b.p[(i + 1) % b.p.length];
      const l = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (l > bestLen) {
        bestLen = l;
        bestIdx = i;
      }
    }
    if (bestLen < 16) continue;
    const p1 = b.p[bestIdx];
    const p2 = b.p[(bestIdx + 1) % b.p.length];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const mx = (p1[0] + p2[0]) * 0.5;
    const mz = (p1[1] + p2[1]) * 0.5;
    const ang = -Math.atan2(dz, dx);

    const eg = new THREE.Group();
    const doorW = Math.min(9.5, bestLen * 0.28);
    // Double-height glass entrance foyer
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, 3.8, 1.3), glassDoorMat);
    door.position.set(0, 2.0, 0);
    eg.add(door);
    // Metallic door frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.7, 4.1, 0.9), frameMat);
    frame.position.set(0, 2.1, 0);
    eg.add(frame);
    // Cantilevered architectural rain canopy protruding on both normal directions cleanly
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.8, 0.55, 5.2), canopyMat);
    canopy.position.set(0, 4.35, 0);
    canopy.castShadow = true;
    eg.add(canopy);

    eg.position.set(mx, 0.15, mz);
    eg.rotation.y = ang;
    scene.add(eg);
  }
}

// --- 4. Lively Walking Campus Students NPCs (38 Students Strolling Paths & Plazas) ---
export function buildCampusStudents(scene, roads) {
  const rand = mulberry32(4510);
  const walkRoutes = [];
  for (const rd of roads) {
    if (rd.p.length < 2) continue;
    let total = 0;
    const cum = [0];
    for (let i = 1; i < rd.p.length; i++) {
      total += Math.hypot(rd.p[i][0] - rd.p[i - 1][0], rd.p[i][1] - rd.p[i - 1][1]);
      cum.push(total);
    }
    if (total > 45 && rd.t >= 2) {
      walkRoutes.push({ pts: rd.p, cum, total, w: rd.w });
    }
  }
  walkRoutes.sort((a, b) => b.total - a.total);
  const chosen = walkRoutes.slice(0, 38);

  const jacketColors = [0x1b4b8a, 0xe8ecf2, 0xd46a55, 0x3f8f72, 0xe8b54c, 0x5c6f82, 0xf2a9bc, 0x3b4d63];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfa8, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2e3b4e, roughness: 0.82 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x455a73, roughness: 0.78 });

  const students = [];
  for (let i = 0; i < chosen.length; i++) {
    const rt = chosen[i];
    const g = new THREE.Group();
    const topMat = new THREE.MeshStandardMaterial({ color: jacketColors[i % jacketColors.length], roughness: 0.75 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.26), topMat);
    torso.position.y = 1.02;
    torso.castShadow = true;
    g.add(torso);

    // Head + hair cap
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), skinMat);
    head.position.y = 1.54;
    head.castShadow = true;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hair.position.y = 1.57;
    g.add(head, hair);

    // Backpack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), packMat);
    pack.position.set(0, 1.04, -0.19);
    g.add(pack);

    // Legs (pivoted from hip for animated walking)
    const legGeo = new THREE.BoxGeometry(0.15, 0.68, 0.16);
    legGeo.translate(0, -0.34, 0);
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.12, 0.72, 0);
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.12, 0.72, 0);
    g.add(legL, legR);

    g.scale.setScalar(1.08);
    scene.add(g);

    students.push({
      mesh: g,
      legL,
      legR,
      pts: rt.pts,
      cum: rt.cum,
      total: rt.total,
      pos: rand() * rt.total,
      dir: rand() > 0.5 ? 1 : -1,
      speed: 2.2 + rand() * 1.4,
      sideOff: (rand() > 0.5 ? 1 : -1) * Math.min(rt.w * 0.36, 2.2),
      phase: rand() * 6.28,
    });
  }

  function updateStudents(dt, sec) {
    for (const st of students) {
      st.pos += st.dir * st.speed * dt;
      if (st.pos >= st.total) {
        st.pos = st.total;
        st.dir = -1;
      } else if (st.pos <= 0) {
        st.pos = 0;
        st.dir = 1;
      }
      let idx = 0;
      while (idx < st.cum.length - 2 && st.cum[idx + 1] < st.pos) idx++;
      const segLen = Math.max(0.01, st.cum[idx + 1] - st.cum[idx]);
      const t = (st.pos - st.cum[idx]) / segLen;
      const p1 = st.pts[idx];
      const p2 = st.pts[idx + 1];
      const dx = (p2[0] - p1[0]) * st.dir;
      const dz = (p2[1] - p1[1]) * st.dir;
      const len = Math.hypot(dx, dz) || 1;

      const wx = p1[0] + (p2[0] - p1[0]) * t + (-dz / len) * st.sideOff;
      const wz = p1[1] + (p2[1] - p1[1]) * t + (dx / len) * st.sideOff;
      st.mesh.position.set(wx, 0.32, wz);
      st.mesh.rotation.y = Math.atan2(dx, dz);

      const swing = Math.sin(sec * st.speed * 2.6 + st.phase) * 0.45;
      st.legL.rotation.x = swing;
      st.legR.rotation.x = -swing;
    }
  }

  return { updateStudents };
}

// --- 5. Collectible Campus Check-In Beacons (10 Iconic HBUE Exploration Spots with Unobstructed Cinematic Framing) ---
export const CHECKIN_SPOTS = [
  { id: 'library', name: '藏龙湖图书馆', x: 50, z: 120, lookX: 68, lookZ: -18, hint: '立于藏龙湖南跨湖拱桥之上，图书馆玻璃幕墙倒映碧波。' },
  { id: 'pavilion', name: '藏龙湖心亭', x: 24, z: -53, lookX: 2, lookZ: -55, hint: '重檐六角朱红亭台，木栈道伸入碧波深处。' },
  { id: 'sakura', name: '樱花大道', x: 112, z: -158, lookX: 152, lookZ: -185, hint: '春日落英缤纷的经院浪漫长廊，粉樱遮天。' },
  { id: 'motto', name: '行政楼与校训石', x: -222, z: -378, lookX: -210, lookZ: -295, hint: '“厚德、博学、经世、济民”八字校训与国旗台巍然矗立。' },
  { id: 'activity', name: '大学生活动中心', x: -104, z: -68, lookX: -106, lookZ: -5, hint: '青春社团与文艺演出的聚光舞台，与图书馆隔湖相望。' },
  { id: 'stadium', name: '室内体育馆', x: -148, z: 368, lookX: -148, lookZ: 438, hint: '现代大跨度白色金属钢肋穹顶，气势恢宏。' },
  { id: 'west_track', name: '西区运动场', x: -214, z: 320, lookX: -262, lookZ: 320, hint: '标准 400 米红塑胶跑道与绿茵足球场，挥洒汗水之处。' },
  { id: 'east_track', name: '东区运动场与一粟堂', x: 18, z: -456, lookX: -52, lookZ: -502, hint: '运动后步行几步即可打卡人气食堂一粟堂。' },
  { id: 'yifu', name: '逸夫教学楼广场', x: 24, z: 204, lookX: -10, lookZ: 268, hint: '宽阔静雅的教学主区，求知笃行的日常坐标。' },
  { id: 'confucius', name: '孔子石像园', x: 342, z: -378, lookX: 358, lookZ: -387, hint: '东区教学园隅的青铜先师雕像，古雅清幽。' },
];

export function buildCheckinBeacons(scene) {
  const group = new THREE.Group();
  const beacons = [];

  const crystalGeo = new THREE.OctahedronGeometry(0.85, 0);
  const ringGeo = new THREE.RingGeometry(1.9, 2.35, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.14, 0.72, 14, 12, 1, true);

  for (const spot of CHECKIN_SPOTS) {
    const g = new THREE.Group();
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.4,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.y = 4.8;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.48;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 7.4;

    g.add(crystal, ring, beam);
    g.position.set(spot.x, 0, spot.z);
    group.add(g);
    beacons.push({ spot, group: g, crystal, ring, beam, crystalMat, ringMat, beamMat, found: false });
  }

  group.visible = false; // Visible in Street View Exploration mode!
  scene.add(group);

  function setBeaconsVisible(v) {
    group.visible = v;
  }

  function markFound(id) {
    const b = beacons.find((x) => x.spot.id === id);
    if (!b || b.found) return;
    b.found = true;
    b.crystalMat.color.setHex(0xfbbf24);
    b.crystalMat.emissive.setHex(0xf59e0b);
    b.crystal.scale.setScalar(0.68);
    b.ringMat.color.setHex(0xfbbf24);
    b.ringMat.opacity = 0.35;
    b.beam.visible = false;
  }

  function updateBeacons(sec) {
    if (!group.visible) return;
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      b.crystal.rotation.y = sec * 1.6 + i;
      const baseH = b.found ? 6.2 : 4.8;
      b.crystal.position.y = baseH + Math.sin(sec * 2.4 + i) * 0.38;
      const pulse = 1.0 + Math.sin(sec * 3.0 + i) * 0.12;
      b.ring.scale.set(pulse, 1, pulse);
    }
  }

  return { setBeaconsVisible, markFound, updateBeacons, beacons };
}
