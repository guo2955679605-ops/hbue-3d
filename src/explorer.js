import * as THREE from 'three';
import { CAMPUS_DATA } from './campusData.js';
import { CHECKIN_SPOTS } from './streetProps.js';
import { createHumanCharacter, createGameSFX } from './characters.js';
import { createHoverboardMesh } from './extras.js';

export function createCampusExplorer({
  scene,
  camera,
  canvas,
  controls,
  worldQuery,
  checkins,
  sandbox,
  setStreetViewMode,
  onModeChange,
  onCheckinUnlock,
  onStateUpdate,
  onToast,
  onRequestEnterBuilding,
  onInviteBuddy,
  onFeedCat,
  getGameplay,
  getExtras,
}) {
  let active = false;
  let thirdPerson = true; // Default to stylish 3rd-person campus game view (V toggles 1st-person Street View!)

  // Player state (starts on South Bridge with parked e-scooter & lively pedestrians right ahead!)
  const pos = new THREE.Vector3(50, 2.5, 120);
  let yaw = 0.14;        // Camera look yaw
  let pitch = -0.06;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let avatarYaw = Math.PI; // Facing direction of player body / scooter
  let streetFov = 58;
  let walkCycle = 0;

  // Combat & Action State
  let punchTimer = 0;
  const PUNCH_DUR = 0.30;
  let punchSide = 1;
  let punchHitTriggered = false;
  let camShake = 0;

  // E-Scooter, Swan Boat & Flying Hoverboard State
  let currentScooter = null;
  let currentBoat = null;
  let hoverActive = false;
  let hoverUnlocked = false;
  let hoverAlt = 3.2;
  let scooterSpeed = 0;
  let scooterSteer = 0;
  let nearbyScooter = null;
  let nearbyBoat = null;
  let nearbyNpc = null;
  let nearbyCat = null;
  let nearbyEntrance = null;
  let turboUpgraded = false;
  let paused = false;

  // Click-to-walk / click-to-ride target (Google Street View style glide)
  let clickTarget = null;

  // Keyboard, virtual D-pad & 360° analog mobile joystick state (plus Space/C vertical flight)
  const keys = { w: false, a: false, s: false, d: false, shift: false, up: false, down: false };
  const joy = { x: 0, y: 0 };

  const sfx = createGameSFX();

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

  // --- 2. Detailed Articulated Playable HBUE Hero Character ---
  const hero = createHumanCharacter({
    isHero: true,
    gender: 'male',
    hairStyle: 4,
    skinColor: '#f5cfa8',
    hairColor: 0x1c1816,
    topColor: 0x1b4b8a,   // Iconic HBUE navy hoodie jacket
    innerColor: 0xf8fafc, // Crisp white tee
    pantsColor: 0x263140, // Dark tapered joggers
    shoeColor: 0xf4f6f9,  // Clean white sneakers
    bagColor: 0xd97336,   // Warm amber backpack
    hasBag: true,
  });
  hero.root.visible = false;
  scene.add(hero.root);

  // Futuristic Flying Hoverboard (attached under Hero when flying!)
  const hoverboard = createHoverboardMesh();
  hoverboard.root.visible = false;
  scene.add(hoverboard.root);

  // Stylized Punch Air-Slash Arc VFX attached in front of Hero
  const slashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const slashArc = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.92, 18, 1, -0.8, 1.6), slashMat);
  slashArc.rotation.x = Math.PI / 2;
  slashArc.position.set(0, 1.25, 0.72);
  hero.root.add(slashArc);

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
        sfx.playChime();
        if (onCheckinUnlock) onCheckinUnlock(spot, unlockedIds.size, CHECKIN_SPOTS.length);
      }
    }
  }

  // --- 4. Combat, Hijacking, Riding, Boating, Buddy & Horn Actions ---
  function triggerPunch() {
    if (!active || paused || currentScooter || currentBoat || punchTimer > 0.08) return;
    punchTimer = PUNCH_DUR;
    punchSide = -punchSide;
    punchHitTriggered = false;
    clickTarget = null;
    avatarYaw = Math.atan2(-Math.sin(yaw), -Math.cos(yaw));
    sfx.playSwing();
  }

  function triggerHorn() {
    if (!active || paused) return;
    sfx.playHorn();
    if (sandbox) {
      sandbox.honkAt(pos.x, pos.z, 16);
    }
  }

  function triggerInviteBuddy() {
    if (!active || paused || !nearbyNpc) return;
    if (onInviteBuddy) onInviteBuddy(nearbyNpc);
  }

  function triggerFeedCat() {
    if (!active || paused || !nearbyCat) return;
    if (onFeedCat) onFeedCat(nearbyCat);
  }

  function toggleHoverboard() {
    if (!active || paused) return;
    if (!hoverUnlocked) {
      if (onToast) onToast('🛸 找齐校园 5 件隐藏神秘宝物（或在「👔 衣柜」商店解锁）即可起飞悬浮滑板！');
      return;
    }
    if (hoverActive) {
      // Land gently on nearest safe ground
      hoverActive = false;
      hoverboard.riderMount.remove(hero.root);
      scene.add(hero.root);
      hero.root.position.set(0, 0, 0);
      hero.root.rotation.set(0, 0, 0);
      hero.shadow.visible = true;
      hoverboard.root.visible = false;
      const safe = worldQuery.findNearestSafeSpot(pos.x, pos.z);
      pos.set(safe.x, worldQuery.getGroundY(safe.x, safe.z), safe.z);
      hero.root.visible = thirdPerson;
      notifyState();
      if (onToast) onToast('🛬 已平稳降落悬浮滑板！');
      return;
    }
    if (currentScooter || currentBoat) toggleRideOrHijack();
    hoverActive = true;
    hoverAlt = Math.max(2.6, pos.y + 2.2);
    clickTarget = null;
    scene.remove(hero.root);
    hoverboard.riderMount.add(hero.root);
    hero.root.position.set(0, 0, 0);
    hero.root.rotation.set(0, Math.PI * 0.12, 0);
    hero.shadow.visible = false;
    hero.root.visible = true;
    hoverboard.root.visible = true;
    if (!thirdPerson) thirdPerson = true;
    sfx.playChime();
    notifyState();
    if (onToast) onToast('🛸 未来悬浮滑板起飞！WASD 低空穿梭 · 空格爬升 · C/Q 下降 · Shift 音速推进 · B 降落');
  }

  function toggleRideOrHijack() {
    if (!active || paused || !sandbox) return;
    const gp = getGameplay ? getGameplay() : null;

    // 1. Disembark from Swan Boat onto nearest safe shoreline
    if (hoverActive) {
      toggleHoverboard();
      return;
    }
    const ex = getExtras ? getExtras() : null;
    if (currentBoat) {
      const boat = currentBoat;
      boat.meshObj.driverMount.remove(hero.root);
      scene.add(hero.root);
      hero.root.position.set(0, 0, 0);
      hero.root.rotation.set(0, 0, 0);
      hero.shadow.visible = true;
      boat.meshObj.wake.material.opacity = 0;
      boat.playerOwned = false;

      const land = worldQuery.findNearestSafeSpot(pos.x, pos.z);
      pos.set(land.x, worldQuery.getGroundY(land.x, land.z), land.z);
      if (gp) gp.unmountBuddyTo(pos.x, pos.z);
      if (ex) ex.unmountCatTo(pos.x, pos.z);
      currentBoat = null;
      scooterSpeed = 0;
      scooterSteer = 0;
      hero.root.visible = thirdPerson;
      notifyState();
      if (onToast) onToast('🏖️ 已停靠天鹅游船登岸！');
      return;
    }

    // 2. Dismount from E-Scooter
    if (currentScooter) {
      const sc = currentScooter;
      sc.meshObj.seatMount.remove(hero.root);
      scene.add(hero.root);
      hero.root.position.set(0, 0, 0);
      hero.root.rotation.set(0, 0, 0);
      hero.shadow.visible = true;

      sandbox.releaseScooter(sc, pos.x, pos.y, pos.z, avatarYaw);
      const sideX = pos.x - Math.cos(avatarYaw) * 1.35;
      const sideZ = pos.z + Math.sin(avatarYaw) * 1.35;
      if (worldQuery.canStandAt(sideX, sideZ)) {
        pos.x = sideX;
        pos.z = sideZ;
      }
      if (gp) gp.unmountBuddyTo(pos.x, pos.z);
      if (ex) ex.unmountCatTo(pos.x, pos.z);
      currentScooter = null;
      scooterSpeed = 0;
      scooterSteer = 0;
      clickTarget = null;
      hero.root.visible = thirdPerson;
      notifyState();
      if (onToast) onToast('🚶 已停好电动车，继续步行漫游');
      return;
    }

    // 3. Board nearby Swan Boat on 藏龙湖!
    const boatTarget = gp ? gp.findNearestBoat(pos.x, pos.z, 15.0) : null;
    const scTarget = sandbox.findNearestScooter(pos.x, pos.z, 6.8);
    if (boatTarget && (!scTarget || Math.hypot(boatTarget.x - pos.x, boatTarget.z - pos.z) < Math.hypot(scTarget.x - pos.x, scTarget.z - pos.z) + 3.0)) {
      currentBoat = boatTarget;
      boatTarget.playerOwned = true;
      pos.set(boatTarget.x, 0.42, boatTarget.z);
      avatarYaw = boatTarget.yaw;
      scooterSpeed = 0;
      clickTarget = null;

      scene.remove(hero.root);
      boatTarget.meshObj.driverMount.add(hero.root);
      hero.root.position.set(0, 0, 0);
      hero.root.rotation.set(0, 0, 0);
      hero.shadow.visible = false;
      hero.setPose('sit', 0);
      hero.root.visible = true;
      if (gp) gp.mountBuddyOnBoat(boatTarget);
      if (ex) ex.mountCatOnBoat(boatTarget);
      if (!thirdPerson) thirdPerson = true;

      targetYaw = yaw = Math.atan2(-Math.sin(avatarYaw), -Math.cos(avatarYaw));
      targetPitch = -0.10;
      sfx.playChime();
      if (onToast) onToast('🦢 登上藏龙湖白天鹅电动游船！WASD 泛舟湖面 · E 鸣船笛 · F 靠岸下船');
      notifyState();
      return;
    }

    // 4. Mount or Hijack nearby E-Scooter!
    if (!scTarget) {
      if (onToast) onToast('🛵 附近没有电动车或游船，去路边抢车或去游船码头开天鹅船吧！');
      return;
    }

    const { scooter, wasHijack } = sandbox.claimScooter(scTarget, pos.x, pos.z);
    currentScooter = scooter;
    pos.set(scooter.x, scooter.y, scooter.z);
    avatarYaw = scooter.yaw;
    scooterSpeed = wasHijack ? 4.0 : 0;
    clickTarget = null;

    scene.remove(hero.root);
    scooter.meshObj.seatMount.add(hero.root);
    hero.root.position.set(0, 0, 0);
    hero.root.rotation.set(0, 0, 0);
    hero.shadow.visible = false;
    hero.setPose('sit', 0);
    hero.root.visible = true;
    if (gp) gp.mountBuddyOnScooter(scooter);
    if (ex) ex.mountCatOnScooter(scooter);

    if (!thirdPerson) thirdPerson = true;
    targetYaw = yaw = Math.atan2(-Math.sin(avatarYaw), -Math.cos(avatarYaw));
    targetPitch = -0.10;

    if (wasHijack) {
      sfx.playBonk();
      camShake = 0.25;
      if (gp) gp.reportMischief(1, pos, sfx);
      if (onToast) onToast('⚡ 抢走一辆小电驴！W加速 · A/D压弯 · Shift极速 · E喇叭 · F下车');
    } else {
      sfx.playChime();
      if (onToast) onToast(gp && gp.hasBuddy() ? '🛵 带着同行伙伴骑上小电驴兜风啦！' : '🛵 骑上校园小电驴！W加速 · A/D压弯 · Shift极速飙车');
    }
    notifyState();
  }

  function notifyState() {
    if (onStateUpdate) {
      onStateUpdate({
        active,
        thirdPerson,
        riding: Boolean(currentScooter),
        sailing: Boolean(currentBoat),
        hovering: hoverActive,
        speedKmh: Math.round(Math.abs(scooterSpeed) * 3.6),
        nearbyScooter: nearbyScooter
          ? { isHijack: Boolean(nearbyScooter.rider) }
          : null,
        nearbyBoat,
        nearbyNpc,
        nearbyCat,
        nearbyEntrance,
      });
    }
  }

  function tryEnterNearbyBuilding() {
    if (!active || paused || currentBoat || !nearbyEntrance) return false;
    if (currentScooter) toggleRideOrHijack();
    if (onRequestEnterBuilding) {
      onRequestEnterBuilding(nearbyEntrance);
      return true;
    }
    return false;
  }

  function setPaused(flag) {
    paused = flag;
    if (flag) {
      dragging = false;
      dragPointerId = null;
      clickTarget = null;
      keys.w = keys.a = keys.s = keys.d = keys.shift = keys.up = keys.down = false;
      joy.x = joy.y = 0;
    }
  }

  // --- 5. Real-Time Canvas 2D Minimap Renderer (with Scooters & Click-to-Teleport!) ---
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

    ctx.fillStyle = '#c8d9b4';
    ctx.fillRect(0, 0, size, size);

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

    // Draw campus e-scooters (green), swan boats (cyan), security guards (red), and active quest goal (gold!)
    if (sandbox) {
      mctx.fillStyle = '#10b981';
      for (const sc of sandbox.scooters) {
        if (sc.playerOwned) continue;
        const [sx, sy] = toPx(sc.x, sc.z);
        mctx.beginPath();
        mctx.arc(sx, sy, 2.0, 0, Math.PI * 2);
        mctx.fill();
      }
    }
    const gp = getGameplay ? getGameplay() : null;
    if (gp) {
      // Swan Boats
      mctx.fillStyle = '#06b6d4';
      for (const bt of gp.boats) {
        const [bx, by] = toPx(bt.x, bt.z);
        mctx.beginPath();
        mctx.arc(bx, by, 3.0, 0, Math.PI * 2);
        mctx.fill();
      }
      // Chasing Guards when Wanted!
      if (gp.getWantedLevel() > 0) {
        mctx.fillStyle = '#ef4444';
        for (const gd of gp.guards) {
          const [gx, gy] = toPx(gd.x, gd.z);
          mctx.beginPath();
          mctx.arc(gx, gy, 3.4, 0, Math.PI * 2);
          mctx.fill();
        }
      }
      // Active Quest Destination Pulsing Gold Ring
      const q = gp.getActiveQuest();
      if (q) {
        const [qx, qy] = toPx(q.x, q.z);
        mctx.strokeStyle = '#f59e0b';
        mctx.lineWidth = 2.4;
        mctx.beginPath();
        mctx.arc(qx, qy, 6.5, 0, Math.PI * 2);
        mctx.stroke();
        mctx.fillStyle = '#fbbf24';
        mctx.beginPath();
        mctx.arc(qx, qy, 3.2, 0, Math.PI * 2);
        mctx.fill();
      }
    }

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

    // Player FOV cone & marker
    const [px, py] = toPx(pos.x, pos.z);
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);
    const angle = Math.atan2(dirZ, dirX);

    mctx.fillStyle = currentScooter ? 'rgba(16, 185, 129, 0.30)' : 'rgba(27, 75, 138, 0.28)';
    mctx.beginPath();
    mctx.moveTo(px, py);
    mctx.arc(px, py, 20, angle - 0.52, angle + 0.52);
    mctx.closePath();
    mctx.fill();

    mctx.fillStyle = currentScooter ? '#10b981' : '#2563eb';
    mctx.beginPath();
    mctx.arc(px, py, 4.6, 0, Math.PI * 2);
    mctx.fill();
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 2;
    mctx.stroke();
  }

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

  // --- 6. Pointer Drag 360° Look + Ground Click-to-Move ---
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.36);
  const hitPt = new THREE.Vector3();

  let dragging = false;
  let dragPointerId = null;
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
    if (!active || paused) return;
    if (e.button === 2) {
      if (currentScooter) triggerHorn();
      else triggerPunch();
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (dragging) return;
    dragging = true;
    dragPointerId = e.pointerId;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
  });

  canvas.addEventListener('contextmenu', (e) => {
    if (active) e.preventDefault();
  });

  window.addEventListener('pointermove', (e) => {
    if (!active || paused) return;
    if (dragging && e.pointerId === dragPointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const sens = e.pointerType === 'touch' ? 0.0062 : 0.0044;
      targetYaw -= dx * sens;
      targetPitch = Math.max(-0.55, Math.min(0.75, targetPitch - dy * (sens * 0.82)));
      reticleGroup.visible = false;
    } else if (!dragging && e.pointerType === 'mouse' && e.target === canvas) {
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

  function finishDrag(e) {
    if (!dragging || e.pointerId !== dragPointerId) return;
    dragging = false;
    dragPointerId = null;
    if (!active || paused) return;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 6 && e.target === canvas && e.pointerType === 'mouse') {
      const gp = pickGroundPoint(e.clientX, e.clientY);
      if (gp) {
        clickTarget = new THREE.Vector3(gp.x, gp.y, gp.z);
      }
    }
  }
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active || paused) return;
      e.preventDefault();
      streetFov = Math.max(32, Math.min(74, streetFov + e.deltaY * 0.028));
      camera.fov = streetFov;
      camera.updateProjectionMatrix();
    },
    { passive: false }
  );

  // Keyboard Game Controls: WASD/Arrows, Shift Sprint/Turbo, Space/J Punch, F Hijack/Mount, E Enter/Horn, V POV
  window.addEventListener('keydown', (e) => {
    if (!active || paused) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') { keys.w = true; clickTarget = null; }
    if (k === 's' || k === 'arrowdown') { keys.s = true; clickTarget = null; }
    if (k === 'a' || k === 'arrowleft') { keys.a = true; clickTarget = null; }
    if (k === 'd' || k === 'arrowright') { keys.d = true; clickTarget = null; }
    if (k === 'shift') keys.shift = true;
    if (k === 'v') setThirdPerson(!thirdPerson);
    if (k === 'f') toggleRideOrHijack();
    if (k === 'b') toggleHoverboard();
    if (k === 't') triggerInviteBuddy();
    if (k === 'c') {
      if (hoverActive) keys.down = true;
      else triggerFeedCat();
    }
    if (k === 'q' && hoverActive) keys.down = true;
    if (k === 'e') {
      if (!currentScooter && !currentBoat && !hoverActive && nearbyEntrance) {
        tryEnterNearbyBuilding();
      } else {
        triggerHorn();
      }
    }
    if (k === 'j' || e.code === 'Space') {
      if (e.code === 'Space') e.preventDefault();
      if (hoverActive && e.code === 'Space') keys.up = true;
      else if (currentScooter || currentBoat) triggerHorn();
      else triggerPunch();
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = false;
    if (k === 's' || k === 'arrowdown') keys.s = false;
    if (k === 'a' || k === 'arrowleft') keys.a = false;
    if (k === 'd' || k === 'arrowright') keys.d = false;
    if (k === 'shift') keys.shift = false;
    if (e.code === 'Space') keys.up = false;
    if (k === 'c' || k === 'q') keys.down = false;
  });

  // --- 7. Mode Control & Teleport Helpers ---
  function teleportTo(x, z, lookAtX = null, lookAtZ = null) {
    const safe = worldQuery.findNearestSafeSpot(x, z);
    pos.set(safe.x, worldQuery.getGroundY(safe.x, safe.z), safe.z);
    clickTarget = null;
    scooterSpeed = 0;
    if (lookAtX !== null && lookAtZ !== null) {
      const dx = lookAtX - pos.x;
      const dz = lookAtZ - pos.z;
      if (Math.hypot(dx, dz) > 0.5) {
        yaw = targetYaw = Math.atan2(-dx, -dz);
        avatarYaw = Math.atan2(dx, dz);
        pitch = targetPitch = thirdPerson ? -0.06 : 0.06;
      }
    }
    if (currentScooter) {
      currentScooter.x = pos.x;
      currentScooter.y = pos.y;
      currentScooter.z = pos.z;
      currentScooter.yaw = avatarYaw;
      currentScooter.meshObj.root.position.copy(pos);
      currentScooter.meshObj.root.rotation.y = avatarYaw;
    }
    checkSpotProximity();
  }

  function setThirdPerson(flag) {
    thirdPerson = flag;
    if (currentScooter) {
      hero.root.visible = true;
    } else {
      hero.root.visible = active && thirdPerson;
    }
    notifyState();
  }

  function enter(x = 50.6, z = 122.1, lookAtX = 36, lookAtZ = 96) {
    if (!minimapBase) buildMinimapStaticBase();
    active = true;
    controls.enabled = false;
    controls.autoRotate = false;
    camera.near = 0.25;
    camera.fov = streetFov;
    camera.updateProjectionMatrix();
    setStreetViewMode(true);
    teleportTo(x, z, lookAtX, lookAtZ);
    hero.root.visible = thirdPerson || Boolean(currentScooter);
    document.body.classList.add('street-mode');
    if (onModeChange) onModeChange(true);
    notifyState();
  }

  function exit() {
    if (!active) return;
    if (hoverActive) toggleHoverboard();
    if (currentScooter || currentBoat) toggleRideOrHijack();
    active = false;
    dragging = false;
    clickTarget = null;
    reticleGroup.visible = false;
    hero.root.visible = false;
    keys.w = keys.a = keys.s = keys.d = keys.shift = false;
    camera.near = 8;
    camera.fov = 35;
    camera.updateProjectionMatrix();
    controls.enabled = true;
    setStreetViewMode(false);
    document.body.classList.remove('street-mode');
    if (onModeChange) onModeChange(false);
    notifyState();
  }

  function setVirtualKey(key, pressed) {
    if (key in keys) {
      keys[key] = pressed;
      if (pressed) clickTarget = null;
    }
  }

  function setJoystick(nx, ny) {
    joy.x = Math.max(-1, Math.min(1, nx || 0));
    joy.y = Math.max(-1, Math.min(1, ny || 0));
    if (Math.hypot(joy.x, joy.y) > 0.08) clickTarget = null;
  }

  // --- 8. Per-Frame Walking, Punching, E-Scooter Driving Physics & Camera ---
  let uiTick = 0;

  function update(dt, sec) {
    if (!active || paused) return;

    yaw += (targetYaw - yaw) * Math.min(1, dt * 14);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 14);
    if (camShake > 0) camShake = Math.max(0, camShake - dt * 1.4);

    // Check nearby hijackable/rideable scooters, swan boats, invitable students, campus cats & enterable doors
    const gp = getGameplay ? getGameplay() : null;
    const ex = getExtras ? getExtras() : null;
    const prevNearby = nearbyScooter;
    const prevBoat = nearbyBoat;
    const prevNpc = nearbyNpc;
    const prevCat = nearbyCat;
    const prevEntrance = nearbyEntrance;
    nearbyScooter = !currentScooter && !currentBoat && !hoverActive && sandbox ? sandbox.findNearestScooter(pos.x, pos.z, 6.8) : null;
    nearbyBoat = !currentScooter && !currentBoat && !hoverActive && gp ? gp.findNearestBoat(pos.x, pos.z, 15.0) : null;
    nearbyNpc = !currentScooter && !currentBoat && !hoverActive && gp ? gp.findNearbyInvitableNpc(pos.x, pos.z, 4.6) : null;
    nearbyCat = !currentScooter && !currentBoat && !hoverActive && ex ? ex.findNearbyCat(pos.x, pos.z, 4.6) : null;
    nearbyEntrance = !currentBoat && !hoverActive && worldQuery.findNearbyEntrance ? worldQuery.findNearbyEntrance(pos.x, pos.z) : null;
    uiTick += dt;
    if (
      nearbyScooter !== prevNearby ||
      nearbyBoat !== prevBoat ||
      nearbyNpc !== prevNpc ||
      nearbyCat !== prevCat ||
      nearbyEntrance !== prevEntrance ||
      ((currentScooter || currentBoat || hoverActive) && uiTick > 0.12)
    ) {
      uiTick = 0;
      notifyState();
    }

    // --- Branch -1: Futuristic Low-Altitude Flying Hoverboard! ---
    const joyMag = Math.hypot(joy.x, joy.y);
    const joyBoost = joyMag > 0.85;
    if (hoverActive) {
      const fX = -Math.sin(yaw);
      const fZ = -Math.cos(yaw);
      const rX = Math.cos(yaw);
      const rZ = -Math.sin(yaw);
      const inF = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy.y;
      const inR = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
      let mx = fX * inF + rX * inR;
      let mz = fZ * inF + rZ * inR;
      const flySpd = (keys.shift || joyBoost) ? 42.0 : 22.0;
      if (Math.hypot(mx, mz) > 0.08) {
        const l = Math.hypot(mx, mz);
        const mag = Math.min(1, l);
        mx /= l; mz /= l;
        pos.x = Math.max(-worldQuery.slabW * 0.48, Math.min(worldQuery.slabW * 0.48, pos.x + mx * flySpd * mag * dt));
        pos.z = Math.max(-worldQuery.slabD * 0.48, Math.min(worldQuery.slabD * 0.48, pos.z + mz * flySpd * mag * dt));
        avatarYaw = Math.atan2(mx, mz);
        scooterSpeed = flySpd * mag;
      } else {
        scooterSpeed *= Math.pow(0.15, dt);
      }
      if (keys.up) hoverAlt = Math.min(34, hoverAlt + 12 * dt);
      if (keys.down) hoverAlt = Math.max(1.8, hoverAlt - 12 * dt);
      pos.y = hoverAlt + Math.sin(sec * 3.5) * 0.22;
      hoverboard.root.position.copy(pos);
      hoverboard.root.rotation.y = avatarYaw;
      hoverboard.root.rotation.x = Math.hypot(mx, mz) > 0.08 ? 0.18 : 0;
      for (const tr of hoverboard.thrusters) tr.scale.setScalar(0.9 + Math.sin(sec * 16) * 0.18);
      hero.setPose('idle', sec);
      checkSpotProximity();
    } else if (currentBoat) {
      const boatThr = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy.y;
      const maxBoatSpd = (keys.shift || joyBoost) ? 18.0 : 11.5;
      if (boatThr > 0.12) scooterSpeed = Math.min(maxBoatSpd * Math.min(1, boatThr), scooterSpeed + 9.5 * dt);
      else if (boatThr < -0.12) scooterSpeed = Math.max(-5.0, scooterSpeed - 12.0 * dt);
      else {
        scooterSpeed *= Math.pow(0.35, dt);
        if (Math.abs(scooterSpeed) < 0.1) scooterSpeed = 0;
      }

      const steerInput = Math.max(-1, Math.min(1, (keys.a ? 1 : 0) - (keys.d ? 1 : 0) - joy.x));
      scooterSteer += (steerInput - scooterSteer) * Math.min(1, dt * 6);
      avatarYaw += scooterSteer * 1.45 * dt;
      if (!dragging && Math.abs(scooterSpeed) > 0.4) {
        const behindCamYaw = Math.atan2(-Math.sin(avatarYaw), -Math.cos(avatarYaw));
        let cdiff = behindCamYaw - targetYaw;
        while (cdiff > Math.PI) cdiff -= Math.PI * 2;
        while (cdiff < -Math.PI) cdiff += Math.PI * 2;
        targetYaw += cdiff * Math.min(1, dt * 2.2);
      }

      const vx = Math.sin(avatarYaw) * scooterSpeed;
      const vz = Math.cos(avatarYaw) * scooterSpeed;
      const nx = pos.x + vx * dt;
      const nz = pos.z + vz * dt;
      // Keep boat safely inside lake water!
      if (worldQuery.isInsideWater && worldQuery.isInsideWater(nx, nz)) {
        pos.x = nx;
        pos.z = nz;
      } else {
        scooterSpeed *= -0.15;
      }
      pos.y = 0.42;
      currentBoat.x = pos.x;
      currentBoat.y = pos.y;
      currentBoat.z = pos.z;
      currentBoat.yaw = avatarYaw;
      currentBoat.meshObj.root.position.copy(pos);
      currentBoat.meshObj.root.rotation.y = avatarYaw;
      currentBoat.meshObj.hullGroup.position.y = Math.sin(sec * 2.8) * 0.08;
      currentBoat.meshObj.hullGroup.rotation.z = -scooterSteer * 0.11;
      currentBoat.meshObj.wake.material.opacity = Math.min(0.65, Math.abs(scooterSpeed) * 0.06);
      currentBoat.meshObj.wake.scale.setScalar(1.0 + Math.sin(sec * 8) * 0.18);
      hero.setPose('sit', sec);
    } else if (currentScooter) {
      // --- Branch A: Riding an E-Scooter ("小电驴飙车物理") ---
      const turboMul = turboUpgraded ? 1.30 : 1.0;
      const scBoosting = keys.shift || joyBoost;
      const maxFwd = (scBoosting ? 36.0 : 21.0) * turboMul;
      const accel = (scBoosting ? 26.0 : 16.5) * turboMul;
      const scThr = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy.y;
      const scSteerRaw = Math.max(-1, Math.min(1, (keys.a ? 1 : 0) - (keys.d ? 1 : 0) - joy.x));

      // Click-to-ride auto steering if user clicked a ground point
      if (clickTarget && Math.abs(scThr) < 0.08 && Math.abs(scSteerRaw) < 0.08) {
        const dx = clickTarget.x - pos.x;
        const dz = clickTarget.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.2) {
          clickTarget = null;
          scooterSpeed *= 0.6;
        } else {
          const wantYaw = Math.atan2(dx, dz);
          let diff = wantYaw - avatarYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          avatarYaw += Math.max(-3.0 * dt, Math.min(3.0 * dt, diff * 4.5 * dt));
          scooterSteer = Math.max(-1, Math.min(1, diff * 1.5));
          scooterSpeed = Math.min(19.0, scooterSpeed + 14 * dt);
        }
      } else {
        // Manual GTA-style e-scooter controls (Keyboard + Analog Virtual Joystick!)
        if (scThr > 0.12) {
          scooterSpeed = Math.min(maxFwd * Math.min(1, scThr), scooterSpeed + accel * dt);
        } else if (scThr < -0.12) {
          scooterSpeed = Math.max(-6.5, scooterSpeed - 24.0 * dt);
        } else {
          // Smooth electric regenerative coasting drag
          scooterSpeed *= Math.pow(0.22, dt);
          if (Math.abs(scooterSpeed) < 0.15) scooterSpeed = 0;
        }

        const steerInput = scSteerRaw;
        scooterSteer += (steerInput - scooterSteer) * Math.min(1, dt * 10);
        if (Math.abs(scooterSpeed) > 0.35) {
          const turnRate = (scooterSpeed >= 0 ? 1 : -1) * 2.25 * Math.min(1, Math.abs(scooterSpeed) / 6.5);
          avatarYaw += scooterSteer * turnRate * dt;
          // Gently follow behind scooter with chase camera when player isn't manually dragging
          if (!dragging) {
            const behindCamYaw = Math.atan2(-Math.sin(avatarYaw), -Math.cos(avatarYaw));
            let cdiff = behindCamYaw - targetYaw;
            while (cdiff > Math.PI) cdiff -= Math.PI * 2;
            while (cdiff < -Math.PI) cdiff += Math.PI * 2;
            targetYaw += cdiff * Math.min(1, dt * 2.6);
          }
        }
      }

      const vx = Math.sin(avatarYaw) * scooterSpeed;
      const vz = Math.cos(avatarYaw) * scooterSpeed;
      const nx = pos.x + vx * dt;
      const nz = pos.z + vz * dt;
      if (worldQuery.canStandAt(nx, nz)) {
        pos.x = nx;
        pos.z = nz;
      } else {
        let slid = false;
        if (worldQuery.canStandAt(nx, pos.z)) { pos.x = nx; slid = true; }
        if (worldQuery.canStandAt(pos.x, nz)) { pos.z = nz; slid = true; }
        scooterSpeed *= slid ? 0.65 : -0.25;
        clickTarget = null;
      }

      // Check comic bumper collision against pedestrians
      if (sandbox) {
        const bumped = sandbox.checkScooterBump(pos.x, pos.z, vx, vz, Math.abs(scooterSpeed));
        if (bumped > 0) {
          sfx.playBonk();
          camShake = 0.22;
        }
      }

      const targetY = worldQuery.getGroundY(pos.x, pos.z);
      pos.y += (targetY - pos.y) * Math.min(1, dt * 14);
      checkSpotProximity();

      // Update scooter visuals (position, heading, stylish lean into corners, wheel spin!)
      currentScooter.x = pos.x;
      currentScooter.y = pos.y;
      currentScooter.z = pos.z;
      currentScooter.yaw = avatarYaw;
      currentScooter.meshObj.root.position.copy(pos);
      currentScooter.meshObj.root.rotation.y = avatarYaw;
      currentScooter.meshObj.bodyTilt.rotation.z = -scooterSteer * Math.min(0.28, Math.abs(scooterSpeed) * 0.015);
      currentScooter.meshObj.stemGroup.rotation.y = scooterSteer * 0.38;
      const wheelSpin = scooterSpeed * dt * 3.2;
      currentScooter.meshObj.frontWheel.rotation.x += wheelSpin;
      currentScooter.meshObj.rearWheel.rotation.x += wheelSpin;
      hero.setPose('sit', sec);
    } else {
      // --- Branch B: On-Foot Walking, Sprinting & Melee Punching ---
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      const inFwd = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy.y;
      const inRight = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
      let moveX = forwardX * inFwd + rightX * inRight;
      let moveZ = forwardZ * inFwd + rightZ * inRight;

      const analogSprint = joyMag > 0.82;
      let speed = (keys.shift || analogSprint) ? 11.5 : 5.6;
      let isMoving = false;

      if (Math.hypot(moveX, moveZ) > 0.08) {
        const mlen = Math.hypot(moveX, moveZ);
        if (!keys.w && !keys.s && !keys.a && !keys.d && !analogSprint) {
          speed = 2.4 + Math.min(1, mlen) * 3.8;
        }
        moveX /= mlen;
        moveZ /= mlen;
        isMoving = true;
      } else if (clickTarget) {
        const dx = clickTarget.x - pos.x;
        const dz = clickTarget.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.1) {
          clickTarget = null;
        } else {
          moveX = dx / d;
          moveZ = dz / d;
          speed = Math.min(13.5, Math.max(6.2, d * 1.1));
          isMoving = true;
        }
      }

      if (isMoving) {
        const nx = pos.x + moveX * speed * dt;
        const nz = pos.z + moveZ * speed * dt;
        let movedAny = false;
        if (worldQuery.canStandAt(nx, nz)) {
          pos.x = nx;
          pos.z = nz;
          movedAny = true;
        } else {
          if (worldQuery.canStandAt(nx, pos.z)) { pos.x = nx; movedAny = true; }
          if (worldQuery.canStandAt(pos.x, nz)) { pos.z = nz; movedAny = true; }
        }
        if (!movedAny) {
          clickTarget = null;
        } else {
          walkCycle += dt * (speed > 8.5 ? 12.0 : 8.2);
          checkSpotProximity();
        }
        if (punchTimer <= 0) {
          const wantYaw = Math.atan2(moveX, moveZ);
          let diff = wantYaw - avatarYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          avatarYaw += diff * Math.min(1, dt * 13);
        }
      }

      // Punch timer & hit window
      let punchProg = 0;
      if (punchTimer > 0) {
        punchTimer = Math.max(0, punchTimer - dt);
        punchProg = 1 - punchTimer / PUNCH_DUR;
        // Impact frame right around 35% of swing!
        if (!punchHitTriggered && punchProg >= 0.28) {
          punchHitTriggered = true;
          if (sandbox) {
            const hits = sandbox.punchArea(pos.x, pos.z, Math.sin(avatarYaw), Math.cos(avatarYaw), 3.5);
            const hitGoose = ex ? ex.checkPunchGeese(pos.x, pos.z, 3.8) : false;
            if (hits > 0 || hitGoose) {
              sfx.playBonk();
              camShake = 0.24;
              if (hits > 0 && gp) gp.reportMischief(1, pos, sfx);
            }
          }
        }
        slashMat.opacity = Math.sin(punchProg * Math.PI) * 0.72;
        slashArc.rotation.z = punchSide * (punchProg - 0.5) * 2.2;
      } else {
        slashMat.opacity = 0;
      }

      const targetY = worldQuery.getGroundY(pos.x, pos.z);
      pos.y += (targetY - pos.y) * Math.min(1, dt * 12);

      hero.root.position.copy(pos);
      hero.root.rotation.y = avatarYaw;
      const poseMode = isMoving ? (speed > 8.5 ? 'run' : 'walk') : 'idle';
      hero.setPose(poseMode, isMoving ? walkCycle : sec, punchProg, punchSide);
    }

    // --- Update Camera Rig (1st-person Street View vs 3rd-person Chase Camera) ---
    const lookDirX = -Math.sin(yaw) * Math.cos(pitch);
    const lookDirY = Math.sin(pitch);
    const lookDirZ = -Math.cos(yaw) * Math.cos(pitch);
    const shakeX = camShake > 0 ? (Math.random() - 0.5) * camShake * 0.65 : 0;
    const shakeY = camShake > 0 ? (Math.random() - 0.5) * camShake * 0.65 : 0;

    if (thirdPerson || currentScooter || currentBoat || hoverActive) {
      const camDist = hoverActive ? 7.8 : currentBoat ? 8.2 : currentScooter ? 6.8 + Math.min(2.6, Math.abs(scooterSpeed) * 0.08) : 5.4;
      const desiredX = pos.x - lookDirX * camDist + shakeX;
      const desiredZ = pos.z - lookDirZ * camDist;
      const desiredY = Math.max(pos.y + 1.35, pos.y + 2.35 - lookDirY * camDist * 0.72 + shakeY);
      camera.position.set(desiredX, desiredY, desiredZ);
      camera.lookAt(pos.x + lookDirX * 12, pos.y + 1.55 + lookDirY * 7, pos.z + lookDirZ * 12);
    } else {
      const bob = Math.sin(walkCycle * 2) * 0.05;
      const eyeY = pos.y + 1.66 + bob + shakeY;
      camera.position.set(pos.x + shakeX, eyeY, pos.z);
      camera.lookAt(pos.x + lookDirX * 40, eyeY + lookDirY * 40, pos.z + lookDirZ * 40);
    }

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
    setJoystick,
    triggerPunch,
    triggerHorn,
    triggerInviteBuddy,
    triggerFeedCat,
    toggleRideOrHijack,
    toggleHoverboard,
    tryEnterNearbyBuilding,
    setPaused,
    applyOutfit: (outfit) => hero.applyOutfit(outfit),
    applyProfile: (profile) => hero.applyProfile(profile),
    setTurboUpgrade: (flag) => { turboUpgraded = Boolean(flag); },
    setHoverUnlocked: (flag) => { hoverUnlocked = Boolean(flag); },
    isHoverUnlocked: () => hoverUnlocked,
    update,
    isActive: () => active,
    isThirdPerson: () => thirdPerson,
    isRiding: () => Boolean(currentScooter),
    isSailing: () => Boolean(currentBoat),
    isHovering: () => hoverActive,
    getPosition: () => pos,
    getYaw: () => yaw,
    getUnlockedIds: () => unlockedIds,
    spots: CHECKIN_SPOTS,
    sfx,
  };
}
