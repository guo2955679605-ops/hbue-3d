import * as THREE from 'three';
import { CAMPUS_DATA } from './campusData.js';
import { CHECKIN_SPOTS } from './streetProps.js';

export function createCampusExplorer({
  scene,
  camera,
  canvas,
  controls,
  worldQuery,
  checkins,
  setStreetViewMode,
  onModeChange,
  onCheckinUnlock,
  onStateUpdate,
}) {
  let active = false;
  let thirdPerson = false; // false = 1st-person Google Street View, true = 3rd-person Student RPG Avatar

  // Player state (start right in front of HBUE Library overlooking 藏龙湖 & Pavilion!)
  const pos = new THREE.Vector3(-8, 0.36, -18);
  let yaw = -Math.PI * 0.48;   // Looking east-southeast toward Library facade & lake
  let pitch = 0.05;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let streetFov = 58;
  let walkCycle = 0;

  // Click-to-walk target (Google Street View style glide)
  let clickTarget = null;

  // Keyboard & virtual D-pad input state
  const keys = { w: false, a: false, s: false, d: false, shift: false };

  // --- 1. Google Street View Glowing Ground Reticle ---
  const reticleGroup = new THREE.Group();
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.52, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
  );
  outerRing.rotation.x = -Math.PI / 2;
  const innerDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
  );
  innerDisc.rotation.x = -Math.PI / 2;
  const chevron = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 0.95, 3),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
  );
  chevron.rotation.x = -Math.PI / 2;
  chevron.position.set(0, 0.08, -2.15);
  reticleGroup.add(outerRing, innerDisc, chevron);
  reticleGroup.visible = false;
  scene.add(reticleGroup);

  // --- 2. 3rd-Person Playable HBUE Student Avatar ---
  const avatar = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x1b4b8a, roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x293548, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5d0a9, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1f1c1a, roughness: 0.85 });
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xd97745, roughness: 0.72 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.32), coatMat);
  body.position.y = 1.12;
  body.castShadow = true;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.34), shirtMat);
  collar.position.y = 1.24;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinMat);
  head.position.y = 1.72;
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.y = 1.75;
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.46, 0.18), bagMat);
  backpack.position.set(0, 1.16, -0.24);
  backpack.castShadow = true;

  const armGeo = new THREE.BoxGeometry(0.16, 0.58, 0.16);
  armGeo.translate(0, -0.26, 0);
  const armL = new THREE.Mesh(armGeo, coatMat);
  armL.position.set(-0.37, 1.42, 0);
  const armR = new THREE.Mesh(armGeo, coatMat);
  armR.position.set(0.37, 1.42, 0);

  const legGeo = new THREE.BoxGeometry(0.18, 0.74, 0.19);
  legGeo.translate(0, -0.37, 0);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.14, 0.76, 0);
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.14, 0.76, 0);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 16),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.04;

  avatar.add(body, collar, head, hair, backpack, armL, armR, legL, legR, shadowDisc);
  avatar.visible = false;
  scene.add(avatar);

  // --- 3. Collectible Check-In Progress (persisted in localStorage) ---
  const STORAGE_KEY = 'hbue_3d_checkins_v1';
  const unlockedIds = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) {
      for (const id of saved) {
        unlockedIds.add(id);
        checkins.markFound(id);
      }
    }
  } catch {
    // Ignore storage errors
  }

  function saveCheckins() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...unlockedIds]));
    } catch {
      // Ignore
    }
  }

  function checkSpotProximity() {
    for (const spot of CHECKIN_SPOTS) {
      if (unlockedIds.has(spot.id)) continue;
      if (Math.hypot(pos.x - spot.x, pos.z - spot.z) <= 26) {
        unlockedIds.add(spot.id);
        checkins.markFound(spot.id);
        saveCheckins();
        if (onCheckinUnlock) onCheckinUnlock(spot, unlockedIds.size, CHECKIN_SPOTS.length);
      }
    }
  }

  // --- 4. Real-Time Canvas 2D Minimap Renderer (with Click-to-Teleport!) ---
  const minimapCanvas = document.getElementById('minimap-canvas');
  const mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  let minimapBase = null;

  function buildMinimapStaticBase() {
    if (!minimapCanvas) return;
    const size = minimapCanvas.width;
    const off = document.createElement('canvas');
    off.width = off.height = size;
    const ctx = off.getContext('2d');
    const W = worldQuery.slabW;
    const D = worldQuery.slabD;
    const toPx = (x, z) => [((x / W) + 0.5) * size, ((z / D) + 0.5) * size];

    // Background lawn
    ctx.fillStyle = '#c8d9b4';
    ctx.fillRect(0, 0, size, size);

    // Waters
    ctx.fillStyle = '#489bb8';
    for (const w of CAMPUS_DATA.waters) {
      if (w.p.length < 3) continue;
      ctx.beginPath();
      const [x0, y0] = toPx(w.p[0][0], w.p[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < w.p.length; i++) {
        const [xi, yi] = toPx(w.p[i][0], w.p[i][1]);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Roads
    ctx.strokeStyle = 'rgba(110, 118, 128, 0.72)';
    for (const rd of CAMPUS_DATA.roads) {
      if (rd.p.length < 2) continue;
      ctx.lineWidth = rd.t === 1 ? 2.2 : rd.t === 2 ? 1.3 : 0.7;
      ctx.beginPath();
      const [x0, y0] = toPx(rd.p[0][0], rd.p[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < rd.p.length; i++) {
        const [xi, yi] = toPx(rd.p[i][0], rd.p[i][1]);
        ctx.lineTo(xi, yi);
      }
      ctx.stroke();
    }

    // Tracks
    ctx.fillStyle = '#cc5d48';
    for (const tr of CAMPUS_DATA.tracks) {
      if (tr.p.length < 3) continue;
      ctx.beginPath();
      const [x0, y0] = toPx(tr.p[0][0], tr.p[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < tr.p.length; i++) {
        const [xi, yi] = toPx(tr.p[i][0], tr.p[i][1]);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Buildings
    for (const b of CAMPUS_DATA.buildings) {
      if (b.p.length < 3) continue;
      ctx.fillStyle = b.c === 'library' ? '#1b4b8a' : b.c === 'dorm' ? '#c86649' : b.c === 'admin' ? '#8c4536' : '#808892';
      ctx.beginPath();
      const [x0, y0] = toPx(b.p[0][0], b.p[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < b.p.length; i++) {
        const [xi, yi] = toPx(b.p[i][0], b.p[i][1]);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    }

    minimapBase = off;
  }

  function renderMinimap() {
    if (!active || !mctx || !minimapBase) return;
    const size = minimapCanvas.width;
    const W = worldQuery.slabW;
    const D = worldQuery.slabD;
    const toPx = (x, z) => [((x / W) + 0.5) * size, ((z / D) + 0.5) * size];

    mctx.clearRect(0, 0, size, size);
    mctx.drawImage(minimapBase, 0, 0);

    // Draw check-in spot dots
    for (const sp of CHECKIN_SPOTS) {
      const [sx, sy] = toPx(sp.x, sp.z);
      const done = unlockedIds.has(sp.id);
      mctx.fillStyle = done ? '#f59e0b' : '#0ea5e9';
      mctx.beginPath();
      mctx.arc(sx, sy, done ? 3.2 : 3.6, 0, Math.PI * 2);
      mctx.fill();
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.2;
      mctx.stroke();
    }

    // Draw player FOV cone & position marker
    const [px, py] = toPx(pos.x, pos.z);
    // In Three.js camera looks along (-sin(yaw), 0, -cos(yaw))
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);
    const angle = Math.atan2(dirZ, dirX);

    mctx.fillStyle = 'rgba(27, 75, 138, 0.28)';
    mctx.beginPath();
    mctx.moveTo(px, py);
    mctx.arc(px, py, 20, angle - 0.52, angle + 0.52);
    mctx.closePath();
    mctx.fill();

    mctx.fillStyle = '#2563eb';
    mctx.beginPath();
    mctx.arc(px, py, 4.6, 0, Math.PI * 2);
    mctx.fill();
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 2;
    mctx.stroke();
  }

  // Click on minimap to instantly drop anywhere on campus!
  if (minimapCanvas) {
    minimapCanvas.addEventListener('click', (e) => {
      if (!active) return;
      const rect = minimapCanvas.getBoundingClientRect();
      const u = (e.clientX - rect.left) / rect.width;
      const v = (e.clientY - rect.top) / rect.height;
      const wx = (u - 0.5) * worldQuery.slabW;
      const wz = (v - 0.5) * worldQuery.slabD;
      teleportTo(wx, wz);
    });
  }

  // --- 5. Pointer Drag 360° Look + Street View Ground Click-to-Move ---
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.36);
  const hitPt = new THREE.Vector3();

  let dragging = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;

  function pickGroundPoint(clientX, clientY) {
    mouse.x = (clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const res = raycaster.ray.intersectPlane(groundPlane, hitPt);
    if (!res) return null;
    const dist = Math.hypot(hitPt.x - pos.x, hitPt.z - pos.z);
    if (dist > 260 || dist < 1.5) return null;
    if (!worldQuery.canStandAt(hitPt.x, hitPt.z)) return null;
    return { x: hitPt.x, z: hitPt.z, y: worldQuery.getGroundY(hitPt.x, hitPt.z) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!active) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!active) return;
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      // Street View natural drag-to-look sensitivity
      targetYaw += dx * 0.0042;
      targetPitch = Math.max(-0.55, Math.min(0.88, targetPitch + dy * 0.0036));
      reticleGroup.visible = false;
    } else if (e.target === canvas) {
      const gp = pickGroundPoint(e.clientX, e.clientY);
      if (gp) {
        reticleGroup.visible = true;
        reticleGroup.position.set(gp.x, gp.y + 0.12, gp.z);
        reticleGroup.rotation.y = Math.atan2(pos.x - gp.x, pos.z - gp.z);
      } else {
        reticleGroup.visible = false;
      }
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (!active || !dragging) return;
    dragging = false;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 6 && e.target === canvas) {
      const gp = pickGroundPoint(e.clientX, e.clientY);
      if (gp) {
        clickTarget = new THREE.Vector3(gp.x, gp.y, gp.z);
      }
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active) return;
      e.preventDefault();
      streetFov = Math.max(30, Math.min(72, streetFov + e.deltaY * 0.028));
      camera.fov = streetFov;
      camera.updateProjectionMatrix();
    },
    { passive: false }
  );

  // Keyboard WASD / Arrows
  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') { keys.w = true; clickTarget = null; }
    if (k === 's' || k === 'arrowdown') { keys.s = true; clickTarget = null; }
    if (k === 'a' || k === 'arrowleft') { keys.a = true; clickTarget = null; }
    if (k === 'd' || k === 'arrowright') { keys.d = true; clickTarget = null; }
    if (k === 'shift') keys.shift = true;
    if (k === 'v') setThirdPerson(!thirdPerson);
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = false;
    if (k === 's' || k === 'arrowdown') keys.s = false;
    if (k === 'a' || k === 'arrowleft') keys.a = false;
    if (k === 'd' || k === 'arrowright') keys.d = false;
    if (k === 'shift') keys.shift = false;
  });

  // --- 6. Mode Control & Teleport Helpers ---
  function teleportTo(x, z, lookAtX = null, lookAtZ = null) {
    const safe = worldQuery.findNearestSafeSpot(x, z);
    pos.set(safe.x, worldQuery.getGroundY(safe.x, safe.z), safe.z);
    clickTarget = null;
    if (lookAtX !== null && lookAtZ !== null) {
      const dx = lookAtX - pos.x;
      const dz = lookAtZ - pos.z;
      if (Math.hypot(dx, dz) > 0.5) {
        yaw = targetYaw = Math.atan2(-dx, -dz);
        pitch = targetPitch = 0.08;
      }
    }
    checkSpotProximity();
  }

  function setThirdPerson(flag) {
    thirdPerson = flag;
    avatar.visible = active && thirdPerson;
    if (onStateUpdate) onStateUpdate({ active, thirdPerson });
  }

  function enter(x = 50, z = 120, lookAtX = 68, lookAtZ = -18) {
    if (!minimapBase) buildMinimapStaticBase();
    active = true;
    controls.enabled = false;
    controls.autoRotate = false;
    camera.near = 0.35;
    camera.fov = streetFov;
    camera.updateProjectionMatrix();
    setStreetViewMode(true);
    teleportTo(x, z, lookAtX, lookAtZ);
    avatar.visible = thirdPerson;
    document.body.classList.add('street-mode');
    if (onModeChange) onModeChange(true);
    if (onStateUpdate) onStateUpdate({ active, thirdPerson });
  }

  function exit() {
    if (!active) return;
    active = false;
    dragging = false;
    clickTarget = null;
    reticleGroup.visible = false;
    avatar.visible = false;
    keys.w = keys.a = keys.s = keys.d = keys.shift = false;
    camera.near = 8;
    camera.fov = 35;
    camera.updateProjectionMatrix();
    controls.enabled = true;
    setStreetViewMode(false);
    document.body.classList.remove('street-mode');
    if (onModeChange) onModeChange(false);
    if (onStateUpdate) onStateUpdate({ active, thirdPerson });
  }

  function setVirtualKey(key, pressed) {
    if (key in keys) {
      keys[key] = pressed;
      if (pressed) clickTarget = null;
    }
  }

  // --- 7. Per-Frame Walking Physics, Bridge Height & Camera Rig ---
  function update(dt, sec) {
    if (!active) return;

    // Smooth look interpolation
    yaw += (targetYaw - yaw) * Math.min(1, dt * 14);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 14);

    // Compute movement vector
    let moveX = 0;
    let moveZ = 0;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    if (keys.w) { moveX += forwardX; moveZ += forwardZ; }
    if (keys.s) { moveX -= forwardX; moveZ -= forwardZ; }
    if (keys.d) { moveX += rightX; moveZ += rightZ; }
    if (keys.a) { moveX -= rightX; moveZ -= rightZ; }

    let speed = keys.shift ? 26.0 : 12.5;
    let isMoving = false;

    if (moveX !== 0 || moveZ !== 0) {
      const mlen = Math.hypot(moveX, moveZ);
      moveX /= mlen;
      moveZ /= mlen;
      isMoving = true;
    } else if (clickTarget) {
      const dx = clickTarget.x - pos.x;
      const dz = clickTarget.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.2) {
        clickTarget = null;
      } else {
        moveX = dx / d;
        moveZ = dz / d;
        speed = Math.min(24.0, Math.max(10.0, d * 1.4));
        isMoving = true;
      }
    }

    if (isMoving) {
      const stepX = moveX * speed * dt;
      const stepZ = moveZ * speed * dt;
      const nx = pos.x + stepX;
      const nz = pos.z + stepZ;
      let movedAny = false;
      if (worldQuery.canStandAt(nx, nz)) {
        pos.x = nx;
        pos.z = nz;
        movedAny = true;
      } else {
        // Smooth sliding collision along walls/shores
        if (worldQuery.canStandAt(nx, pos.z)) { pos.x = nx; movedAny = true; }
        if (worldQuery.canStandAt(pos.x, nz)) { pos.z = nz; movedAny = true; }
      }
      if (!movedAny) {
        clickTarget = null;
      } else {
        walkCycle += dt * (speed > 18 ? 13.5 : 8.5);
        checkSpotProximity();
      }
    }

    // Smooth ground/bridge elevation tracking
    const targetY = worldQuery.getGroundY(pos.x, pos.z);
    pos.y += (targetY - pos.y) * Math.min(1, dt * 12);

    // Animate 3rd-person HBUE student avatar
    avatar.position.copy(pos);
    if (isMoving) {
      const faceYaw = Math.atan2(moveX, moveZ);
      // Smoothly turn avatar toward walking direction
      let diff = faceYaw - avatar.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatar.rotation.y += diff * Math.min(1, dt * 12);

      const swing = Math.sin(walkCycle) * 0.62;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.75;
      armR.rotation.x = swing * 0.75;
      body.position.y = 1.12 + Math.abs(Math.sin(walkCycle)) * 0.06;
    } else {
      legL.rotation.x *= 0.82;
      legR.rotation.x *= 0.82;
      armL.rotation.x *= 0.82;
      armR.rotation.x *= 0.82;
    }

    // Update Camera Rig (1st-person Street View vs 3rd-person Student RPG)
    const lookDirX = -Math.sin(yaw) * Math.cos(pitch);
    const lookDirY = Math.sin(pitch);
    const lookDirZ = -Math.cos(yaw) * Math.cos(pitch);

    if (thirdPerson) {
      const camDist = 9.5;
      const desiredX = pos.x - lookDirX * camDist;
      const desiredZ = pos.z - lookDirZ * camDist;
      const desiredY = Math.max(pos.y + 1.8, pos.y + 3.2 - lookDirY * camDist * 0.75);
      camera.position.set(desiredX, desiredY, desiredZ);
      camera.lookAt(pos.x + lookDirX * 14, pos.y + 2.1 + lookDirY * 8, pos.z + lookDirZ * 14);
    } else {
      const bob = isMoving ? Math.sin(walkCycle * 2) * 0.08 : Math.sin(sec * 1.6) * 0.015;
      const eyeY = pos.y + 2.15 + bob;
      camera.position.set(pos.x, eyeY, pos.z);
      camera.lookAt(pos.x + lookDirX * 40, eyeY + lookDirY * 40, pos.z + lookDirZ * 40);
    }

    // Pulse ground reticle slightly
    if (reticleGroup.visible) {
      const s = 1.0 + Math.sin(sec * 4.5) * 0.07;
      reticleGroup.scale.set(s, 1, s);
    }

    renderMinimap();
  }

  return {
    enter,
    exit,
    teleportTo,
    setThirdPerson,
    setVirtualKey,
    update,
    isActive: () => active,
    isThirdPerson: () => thirdPerson,
    getPosition: () => pos,
    getYaw: () => yaw,
    getUnlockedIds: () => unlockedIds,
    spots: CHECKIN_SPOTS,
  };
}
