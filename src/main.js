import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMPUS_DATA } from './campusData.js';
import { buildCampusScene } from './scene.js';
import { createCampusExplorer } from './explorer.js';

// --- Renderer & Scene ---
const canvas = document.getElementById('campus');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 8, 6500);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxPolarAngle = Math.PI * 0.468;
controls.minPolarAngle = 0.04;
controls.minDistance = 95;
controls.maxDistance = 2400;
controls.panSpeed = 0.85;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.95;
controls.autoRotateSpeed = 0.55;

const {
  setLightMode,
  setPetalsEnabled,
  setStreetViewMode,
  updateScene,
  pickableBuildings,
  highlightBuilding,
  worldQuery,
  checkins,
  sandbox,
} = buildCampusScene(scene, renderer);

// --- Curated Camera Presets (Keys 1-7) ---
const PRESETS = [
  // 0: 全校鸟瞰 (Full Overview - fuller, crisp architectural showcase framing)
  { name: '全校鸟瞰', pos: [790, 760, 910], target: [-15, 4, -55] },
  // 1: 图书馆 & 藏龙湖 & 湖心亭
  { name: '图书馆', pos: [-145, 138, 155], target: [45, 16, -28] },
  // 2: 行政楼 & 校训石广场 & 国旗台
  { name: '行政楼', pos: [-385, 155, -135], target: [-215, 12, -305] },
  // 3: 教学区 (群贤楼 / 知行楼 / 明辨楼 / 樱花大道)
  { name: '教学区', pos: [600, 230, 155], target: [310, 14, -125] },
  // 4: 体育场馆 (室内体育馆穹顶 & 西区标准足球场)
  { name: '体育场馆', pos: [-455, 200, 595], target: [-200, 12, 385] },
  // 5: 学生社区 (桔园红瓦坡顶 / 东区运动场 / 一粟堂)
  { name: '学生社区', pos: [350, 210, -160], target: [95, 12, -400] },
  // 6: 总平面 (Top-Down Plan View, North-up)
  { name: '总平面', pos: [0, 1880, 18], target: [0, 0, 0] },
];

// Smooth Camera Flight Controller
let anim = null;
function flyTo(pos, target, duration = 950) {
  anim = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: new THREE.Vector3(...pos),
    endTarget: new THREE.Vector3(...target),
    startTime: performance.now(),
    duration,
  };
}

// Cancel flight if user grabs the canvas
controls.addEventListener('start', () => {
  anim = null;
});

// Initialize at 全校鸟瞰
camera.position.set(...PRESETS[0].pos);
controls.target.set(...PRESETS[0].target);
controls.update();

// --- Floating 3D Location Pins ---
const overlay = document.getElementById('overlay');
let showLabels = true;
let focusedPoi = null;

const CAT_LABELS = {
  library: '图书馆',
  admin: '行政中枢',
  teaching: '教学楼',
  landmark: '校园地标',
  stadium: '体育场馆',
  sport: '运动场',
  water: '校园水系',
  canteen: '餐饮服务',
  dorm: '学生宿舍',
  gate: '校园大门',
  scenic: '校园景观',
  public: '公共服务',
  general: '校园建筑',
  context: '周边建筑',
};

const pinItems = CAMPUS_DATA.pois.map((poi) => {
  const el = document.createElement('div');
  el.className = 'pin' + (poi.p > 1 ? ' minor' : '');
  el.innerHTML = `<div class="pin-tag">${poi.n}</div><div class="pin-stem"></div><div class="pin-dot"></div>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    focusPoi(poi);
  });
  overlay.appendChild(el);
  return {
    poi,
    el,
    worldPos: new THREE.Vector3(
      poi.x,
      poi.c === 'water' || poi.c === 'sport' || poi.c === 'gate' || poi.c === 'scenic' ? 8 : 30,
      poi.z
    ),
  };
});

// --- Interactive Building Detail Card ---
const bcardEl = document.getElementById('building-card');
const bcardBadge = document.getElementById('bcard-badge');
const bcardTitle = document.getElementById('bcard-title');
const bcardMetrics = document.getElementById('bcard-metrics');
const bcardDesc = document.getElementById('bcard-desc');
const spinBtn = document.getElementById('spin');

// --- Street View Exploration Game Engine ---
const checkinCountEl = document.getElementById('checkin-count');
const checkinDrawerEl = document.getElementById('checkin-drawer');
const checkinListEl = document.getElementById('checkin-list');
const checkinToastEl = document.getElementById('checkin-toast');
const povLabelEl = document.getElementById('pov-label');
const minimapLocEl = document.getElementById('minimap-loc');
const ridePromptEl = document.getElementById('ride-prompt');
const speedBadgeEl = document.getElementById('speed-badge');
const speedValEl = document.getElementById('speed-val');
const btnRideEl = document.getElementById('btn-ride');
const btnRideTxtEl = document.getElementById('btn-ride-txt');
let toastTimer = null;
let selectedBuildingMeta = null;

function showToast(text) {
  checkinToastEl.textContent = text;
  checkinToastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => checkinToastEl.classList.add('hidden'), 3600);
}

const explorer = createCampusExplorer({
  scene,
  camera,
  canvas,
  controls,
  worldQuery,
  checkins,
  sandbox,
  setStreetViewMode,
  onToast: showToast,
  onModeChange(isStreet) {
    if (isStreet) {
      anim = null;
      closeBuildingCard();
      hoverTip.classList.add('hidden');
      renderCheckinList();
    } else {
      checkinDrawerEl.classList.add('hidden');
      ridePromptEl.classList.add('hidden');
      speedBadgeEl.classList.add('hidden');
      // Smoothly pull back to aerial view
      const p = PRESETS[0];
      camera.position.set(...p.pos);
      controls.target.set(...p.target);
      controls.update();
      presetBtns.forEach((b, i) => b.classList.toggle('active', i === 0));
    }
  },
  onCheckinUnlock(spot, doneCount, total) {
    renderCheckinList();
    if (doneCount >= total) {
      showToast(`🎓 恭喜集齐全部 ${total} 处藏龙岛校园打卡点！`);
    } else {
      showToast(`✨ 打卡成功：${spot.name}（${doneCount} / ${total}）`);
    }
  },
  onStateUpdate({ active: isAct, thirdPerson, riding, speedKmh, nearbyScooter }) {
    povLabelEl.textContent = thirdPerson ? '🧑‍🎓 第三人称角色' : '👁️ 第一人称街景';
    if (!isAct) return;
    if (riding) {
      speedBadgeEl.classList.remove('hidden');
      speedValEl.textContent = String(speedKmh || 0);
      ridePromptEl.classList.add('hidden');
      btnRideTxtEl.textContent = '下车';
      btnRideEl.classList.add('ready');
      btnRideEl.classList.remove('hijack');
    } else {
      speedBadgeEl.classList.add('hidden');
      if (nearbyScooter) {
        ridePromptEl.classList.remove('hidden');
        ridePromptEl.classList.toggle('hijack', nearbyScooter.isHijack);
        ridePromptEl.textContent = nearbyScooter.isHijack ? '⚡ 按 F 抢走小电驴！' : '🛵 按 F 骑上小电驴';
        btnRideTxtEl.textContent = nearbyScooter.isHijack ? '抢车!' : '骑车';
        btnRideEl.classList.toggle('hijack', nearbyScooter.isHijack);
        btnRideEl.classList.toggle('ready', !nearbyScooter.isHijack);
      } else {
        ridePromptEl.classList.add('hidden');
        btnRideTxtEl.textContent = '抢车';
        btnRideEl.classList.remove('ready', 'hijack');
      }
    }
  },
});

// Wire action buttons (Punch, Hijack/Ride, Horn)
document.getElementById('btn-punch').addEventListener('click', () => explorer.triggerPunch());
btnRideEl.addEventListener('click', () => explorer.toggleRideOrHijack());
ridePromptEl.addEventListener('click', () => explorer.toggleRideOrHijack());
document.getElementById('btn-horn').addEventListener('click', () => explorer.triggerHorn());

function renderCheckinList() {
  const unlocked = explorer.getUnlockedIds();
  checkinCountEl.textContent = `${unlocked.size} / ${explorer.spots.length}`;
  checkinListEl.innerHTML = '';
  for (const sp of explorer.spots) {
    const done = unlocked.has(sp.id);
    const li = document.createElement('li');
    if (done) li.classList.add('done');
    li.innerHTML = `
      <div class="checkin-item-info">
        <strong>${done ? '⭐ ' : '📍 '}${sp.name}</strong>
        <span>${sp.hint}</span>
      </div>
      <span class="checkin-status">${done ? '已打卡' : '空降前往'}</span>
    `;
    li.addEventListener('click', () => {
      explorer.teleportTo(sp.x, sp.z, sp.lookX, sp.lookZ);
      checkinDrawerEl.classList.add('hidden');
    });
    checkinListEl.appendChild(li);
  }
}
renderCheckinList();

// Street View HUD Buttons
document.getElementById('enter-street').addEventListener('click', () => {
  explorer.enter(50.6, 122.1, 36, 96);
});
document.getElementById('exit-street').addEventListener('click', () => explorer.exit());
document.getElementById('toggle-pov').addEventListener('click', () => {
  explorer.setThirdPerson(!explorer.isThirdPerson());
});
document.getElementById('checkin-btn').addEventListener('click', () => {
  checkinDrawerEl.classList.toggle('hidden');
});
document.getElementById('checkin-close').addEventListener('click', () => {
  checkinDrawerEl.classList.add('hidden');
});
document.querySelectorAll('.sdock-spot').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sp = explorer.spots.find((s) => s.id === btn.dataset.spot);
    if (sp) explorer.teleportTo(sp.x, sp.z, sp.lookX, sp.lookZ);
  });
});

// Virtual D-Pad mouse & touch bindings
document.querySelectorAll('.dpad-btn').forEach((btn) => {
  const k = btn.dataset.key;
  const down = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    explorer.setVirtualKey(k, true);
  };
  const up = () => {
    btn.classList.remove('pressed');
    explorer.setVirtualKey(k, false);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', up);
  btn.addEventListener('pointercancel', up);
});

function showBuildingCard(meta) {
  selectedBuildingMeta = meta;
  bcardBadge.textContent = CAT_LABELS[meta.cat] || '校园建筑';
  bcardTitle.textContent = meta.name;
  const chips = [];
  if (meta.levels) chips.push(`约 ${meta.levels} 层`);
  if (meta.h) chips.push(`建筑高 ${meta.h.toFixed(0)} m`);
  bcardMetrics.innerHTML = chips.map((c) => `<span>${c}</span>`).join('');
  bcardMetrics.style.display = chips.length ? 'flex' : 'none';
  bcardDesc.textContent =
    meta.desc ||
    `湖北经济学院藏龙岛校区${CAT_LABELS[meta.cat] || '建筑'}，基于真实地理空间轮廓与程序化立面精细建模呈现。`;
  bcardEl.classList.remove('hidden');
}

function closeBuildingCard() {
  bcardEl.classList.add('hidden');
  highlightBuilding(null);
}

document.getElementById('bcard-street').addEventListener('click', () => {
  if (selectedBuildingMeta) {
    explorer.enter(selectedBuildingMeta.cx, selectedBuildingMeta.cz, selectedBuildingMeta.cx, selectedBuildingMeta.cz);
  } else {
    explorer.enter();
  }
});

document.getElementById('bcard-close').addEventListener('click', closeBuildingCard);
document.getElementById('bcard-orbit').addEventListener('click', () => {
  controls.autoRotate = true;
  spinBtn.classList.add('active');
});
document.getElementById('bcard-overview').addEventListener('click', () => {
  closeBuildingCard();
  selectPreset(0);
});

function focusPoi(poi) {
  if (explorer.isActive()) {
    explorer.teleportTo(poi.x, poi.z, poi.x, poi.z);
    return;
  }
  focusedPoi = poi.n;
  for (const item of pinItems) {
    item.el.classList.toggle('focus', item.poi.n === focusedPoi);
  }
  document.querySelectorAll('.preset').forEach((b) => b.classList.remove('active'));
  const offset = poi.c === 'water' || poi.c === 'sport' ? [165, 145, 190] : [125, 110, 150];
  flyTo([poi.x + offset[0], offset[1], poi.z + offset[2]], [poi.x, 12, poi.z], 900);

  // Match building metadata or show POI info card
  const match = pickableBuildings.find((m) => m.userData.buildingMeta?.name === poi.n);
  if (match) {
    highlightBuilding(match.userData.buildingMeta);
    showBuildingCard(match.userData.buildingMeta);
  } else {
    highlightBuilding({ cx: poi.x, cz: poi.z, h: 18 });
    showBuildingCard({
      name: poi.n,
      cat: poi.c,
      cx: poi.x,
      cz: poi.z,
      desc: CAMPUS_DATA.info?.[poi.n] || '',
    });
  }
}

// --- Raycaster Hover & Click Building Selection ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hoverTip = document.getElementById('hover-tip');
let downPos = null;

function raycastBuilding(clientX, clientY) {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickableBuildings, false);
  return hits.length > 0 ? hits[0].object : null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (explorer.isActive()) return;
  downPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointermove', (e) => {
  if (explorer.isActive() || e.buttons > 0) {
    hoverTip.classList.add('hidden');
    return;
  }
  const hit = raycastBuilding(e.clientX, e.clientY);
  if (hit && hit.userData.buildingMeta && hit.userData.buildingMeta.cat !== 'context') {
    const meta = hit.userData.buildingMeta;
    canvas.classList.add('pointer');
    hoverTip.textContent = `${meta.name} · ${CAT_LABELS[meta.cat] || '建筑'}`;
    hoverTip.style.left = `${e.clientX}px`;
    hoverTip.style.top = `${e.clientY}px`;
    hoverTip.classList.remove('hidden');
  } else {
    canvas.classList.remove('pointer');
    hoverTip.classList.add('hidden');
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (explorer.isActive() || !downPos) return;
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (dist > 6) return; // Dragged camera, not a click

  const hit = raycastBuilding(e.clientX, e.clientY);
  if (hit && hit.userData.buildingMeta && hit.userData.buildingMeta.cat !== 'context') {
    const meta = hit.userData.buildingMeta;
    focusedPoi = meta.name;
    for (const item of pinItems) {
      item.el.classList.toggle('focus', item.poi.n === focusedPoi);
    }
    document.querySelectorAll('.preset').forEach((b) => b.classList.remove('active'));
    highlightBuilding(meta);
    showBuildingCard(meta);
    flyTo([meta.cx + 120, Math.max(95, meta.h * 3.8), meta.cz + 145], [meta.cx, meta.h * 0.4, meta.cz], 850);
  }
});

const projVec = new THREE.Vector3();
function updatePins() {
  if (!showLabels) {
    overlay.style.display = 'none';
    return;
  }
  overlay.style.display = 'block';
  const w = window.innerWidth;
  const h = window.innerHeight;
  const inStreet = explorer.isActive();
  const dist = camera.position.distanceTo(controls.target);

  const placed = [];

  for (const item of pinItems) {
    const isFocused = item.poi.n === focusedPoi;
    if (inStreet) {
      // In Street View, only show nearby major landmarks within 260m so skyline stays scenic
      const dToPlayer = camera.position.distanceTo(item.worldPos);
      if (dToPlayer > 260 || (item.poi.p > 1 && dToPlayer > 130)) {
        item.el.style.display = 'none';
        continue;
      }
    } else if (!isFocused && item.poi.p > 1 && dist > 860) {
      item.el.style.display = 'none';
      continue;
    }

    projVec.copy(item.worldPos).project(camera);
    if (projVec.z > 1) {
      item.el.style.display = 'none';
      continue;
    }
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;

    if (sx < 40 || sx > w - 40 || sy < 72 || sy > h - 78) {
      item.el.style.display = 'none';
      continue;
    }
    if ((sx < 340 && sy < 105) || (sx > w - 560 && sy < 92)) {
      item.el.style.display = 'none';
      continue;
    }

    const boxW = Math.max(66, item.poi.n.length * 13 + 22);
    const boxH = 36;
    let overlaps = false;
    if (!isFocused) {
      for (const r of placed) {
        if (Math.abs(sx - r.x) < (boxW + r.w) * 0.52 && Math.abs(sy - r.y) < (boxH + r.h) * 0.55) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps) {
      item.el.style.display = 'none';
      continue;
    }

    placed.push({ x: sx, y: sy, w: boxW, h: boxH });
    item.el.style.display = 'flex';
    item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    item.el.style.zIndex = isFocused ? '10' : String(item.poi.p === 1 ? 5 : 2);
  }
}

// --- Compass & Dynamic Scale Bar ---
const needleEl = document.getElementById('needle');
const scaleBarEl = document.getElementById('scale-bar');
const scaleLabelEl = document.getElementById('scale-label');
const SCALE_STEPS = [20, 50, 100, 200, 500];

function updateHUD() {
  if (explorer.isActive()) {
    needleEl.style.transform = `rotate(${(explorer.getYaw() * 180) / Math.PI}deg)`;
    // Display nearest campus landmark name on minimap caption
    const p = explorer.getPosition();
    let bestName = '藏龙岛校区';
    let bestD = 135;
    for (const poi of CAMPUS_DATA.pois) {
      const d = Math.hypot(poi.x - p.x, poi.z - p.z);
      if (d < bestD) {
        bestD = d;
        bestName = `${poi.n}附近`;
      }
    }
    minimapLocEl.textContent = bestName;
    return;
  }

  const az = controls.getAzimuthalAngle();
  needleEl.style.transform = `rotate(${(az * 180) / Math.PI}deg)`;

  const dist = camera.position.distanceTo(controls.target);
  const vFovRad = (camera.fov * Math.PI) / 180;
  const visibleHeightM = 2 * dist * Math.tan(vFovRad / 2);
  const mPerPx = visibleHeightM / window.innerHeight;
  const targetMeters = mPerPx * 84;
  let chosen = SCALE_STEPS[0];
  for (const s of SCALE_STEPS) {
    if (s <= targetMeters * 1.35) chosen = s;
  }
  const px = Math.max(42, Math.min(130, chosen / mPerPx));
  scaleBarEl.style.width = `${px.toFixed(0)}px`;
  scaleLabelEl.textContent = `${chosen} m`;
}

// --- UI Event Bindings ---
// 1. Lighting modes (0: 晴昼, 1: 夕照, 2: 夜景, 3: 建筑白模)
document.querySelectorAll('.light-modes .tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.light-modes .tool-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    setLightMode(Number(btn.dataset.light));
  });
});

// 2. Presets
const presetBtns = document.querySelectorAll('.preset[data-preset]');
function selectPreset(idx) {
  const p = PRESETS[idx];
  if (!p) return;
  if (explorer.isActive()) explorer.exit();
  focusedPoi = null;
  pinItems.forEach((it) => it.el.classList.remove('focus'));
  presetBtns.forEach((b, i) => b.classList.toggle('active', i === idx));
  closeBuildingCard();
  flyTo(p.pos, p.target, 950);
}
presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => selectPreset(Number(btn.dataset.preset)));
});

// 3. Labels toggle
const labelsBtn = document.getElementById('labels');
function toggleLabels() {
  showLabels = !showLabels;
  labelsBtn.classList.toggle('active', showLabels);
}
labelsBtn.addEventListener('click', toggleLabels);

// 4. Cherry blossom petals toggle
const petalsBtn = document.getElementById('petals');
let petalsOn = true;
petalsBtn.addEventListener('click', () => {
  petalsOn = !petalsOn;
  petalsBtn.classList.toggle('active', petalsOn);
  setPetalsEnabled(petalsOn);
});

// 5. Auto-orbit toggle
spinBtn.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  spinBtn.classList.toggle('active', controls.autoRotate);
});

// 6. Fullscreen toggle
document.getElementById('max').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

// 6b. Lyrical Background Music Player (Debussy - Clair de Lune) with Smooth Fade
const bgmAudio = document.getElementById('bgm-audio');
const bgmToggle = document.getElementById('bgm-toggle');
const bgmVolume = document.getElementById('bgm-volume');
const bgmVolPct = document.getElementById('bgm-vol-pct');
let targetVol = Number(bgmVolume.value) / 100;
let bgmUserPaused = false;
let bgmFadeRaf = null;

function setBgmVisual(isPlaying) {
  bgmToggle.classList.toggle('active', isPlaying);
  bgmToggle.classList.toggle('playing', isPlaying);
  bgmToggle.classList.toggle('waiting', !isPlaying && !bgmUserPaused);
}

function fadeAudio(toVol, durationMs, onDone) {
  if (bgmFadeRaf) cancelAnimationFrame(bgmFadeRaf);
  const fromVol = bgmAudio.volume;
  const start = performance.now();
  function step(now) {
    const t = Math.min(1, (now - start) / durationMs);
    bgmAudio.volume = Math.max(0, Math.min(1, fromVol + (toVol - fromVol) * t));
    if (t < 1) {
      bgmFadeRaf = requestAnimationFrame(step);
    } else {
      bgmFadeRaf = null;
      if (onDone) onDone();
    }
  }
  bgmFadeRaf = requestAnimationFrame(step);
}

async function startBgm(isAuto = false) {
  if (isAuto && bgmUserPaused) return;
  try {
    bgmAudio.volume = 0.01;
    await bgmAudio.play();
    setBgmVisual(true);
    fadeAudio(targetVol, 900);
  } catch {
    // Browser autoplay blocked until first user gesture
    setBgmVisual(false);
  }
}

function stopBgm() {
  bgmUserPaused = true;
  setBgmVisual(false);
  fadeAudio(0, 320, () => {
    bgmAudio.pause();
  });
}

function toggleBgm() {
  if (bgmAudio.paused) {
    bgmUserPaused = false;
    startBgm(false);
  } else {
    stopBgm();
  }
}

bgmToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleBgm();
});

bgmVolume.addEventListener('input', () => {
  targetVol = Number(bgmVolume.value) / 100;
  bgmVolPct.textContent = `${bgmVolume.value}%`;
  if (!bgmAudio.paused) {
    if (bgmFadeRaf) cancelAnimationFrame(bgmFadeRaf);
    bgmAudio.volume = targetVol;
  }
});

// Try gentle autoplay on load; if blocked by browser policy, fade in softly on first canvas interaction
bgmToggle.classList.add('waiting');
startBgm(true);
function unlockBgmOnGesture(e) {
  window.removeEventListener('pointerdown', unlockBgmOnGesture);
  if (e.target && e.target.closest && e.target.closest('#bgm-wrap')) return;
  if (bgmAudio.paused && !bgmUserPaused) {
    startBgm(true);
  }
}
window.addEventListener('pointerdown', unlockBgmOnGesture, { passive: true });

// 7. Compass north snap & Zoom buttons
document.getElementById('compass').addEventListener('click', () => {
  const offset = camera.position.clone().sub(controls.target);
  const horiz = Math.hypot(offset.x, offset.z);
  flyTo(
    [controls.target.x, camera.position.y, controls.target.z + Math.max(horiz, 18)],
    [controls.target.x, controls.target.y, controls.target.z],
    700
  );
});
document.getElementById('zoom-in').addEventListener('click', () => {
  const offset = camera.position.clone().sub(controls.target).multiplyScalar(0.75);
  if (offset.length() < controls.minDistance) offset.setLength(controls.minDistance);
  flyTo(controls.target.clone().add(offset).toArray(), controls.target.toArray(), 320);
});
document.getElementById('zoom-out').addEventListener('click', () => {
  const offset = camera.position.clone().sub(controls.target).multiplyScalar(1.33);
  if (offset.length() > controls.maxDistance) offset.setLength(controls.maxDistance);
  flyTo(controls.target.clone().add(offset).toArray(), controls.target.toArray(), 320);
});
document.getElementById('reset-home').addEventListener('click', () => selectPreset(0));

// 8. Search Finder
const findBtn = document.getElementById('find');
const finderEl = document.getElementById('finder');
const searchInput = document.getElementById('search-input');
const searchClear = document.getElementById('search-clear');
const resultsEl = document.getElementById('results');
const countEl = document.getElementById('finder-count');

function renderResults(query = '') {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? CAMPUS_DATA.pois.filter((p) => p.n.toLowerCase().includes(q) || (CAT_LABELS[p.c] || '').includes(q))
    : CAMPUS_DATA.pois;

  countEl.textContent = q ? `找到 ${filtered.length} 处匹配地点` : `共 ${filtered.length} 处校园地标`;
  searchClear.classList.toggle('hidden', !q);
  resultsEl.innerHTML = '';
  for (const p of filtered) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${p.n}</span><span class="cat">${CAT_LABELS[p.c] || '地标'}</span>`;
    li.addEventListener('click', () => {
      focusPoi(p);
      finderEl.classList.add('hidden');
      findBtn.classList.remove('active');
    });
    resultsEl.appendChild(li);
  }
}
renderResults('');

findBtn.addEventListener('click', () => {
  const open = finderEl.classList.toggle('hidden');
  findBtn.classList.toggle('active', !open);
  if (!open) searchInput.focus();
});
searchInput.addEventListener('input', () => renderResults(searchInput.value));
searchClear.addEventListener('click', () => {
  searchInput.value = '';
  renderResults('');
  searchInput.focus();
});

document.addEventListener('click', (e) => {
  if (!finderEl.classList.contains('hidden') && !finderEl.contains(e.target) && !findBtn.contains(e.target)) {
    finderEl.classList.add('hidden');
    findBtn.classList.remove('active');
  }
});

// 9. Help Modal
const infoModal = document.getElementById('info');
document.getElementById('help').addEventListener('click', () => infoModal.classList.remove('hidden'));
document.getElementById('info-close').addEventListener('click', () => infoModal.classList.add('hidden'));
infoModal.querySelector('.modal-backdrop').addEventListener('click', () => infoModal.classList.add('hidden'));

// 10. Keyboard Shortcuts (1-7, Home, L, H, Escape)
window.addEventListener('keydown', (e) => {
  if (document.activeElement === searchInput) {
    if (e.key === 'Escape') {
      finderEl.classList.add('hidden');
      findBtn.classList.remove('active');
      searchInput.blur();
    }
    return;
  }
  if (e.key >= '1' && e.key <= '7') {
    selectPreset(Number(e.key) - 1);
  } else if (e.key === 'g' || e.key === 'G') {
    if (explorer.isActive()) explorer.exit();
    else explorer.enter(50.6, 122.1, 36, 96);
  } else if (e.key === 'Home') {
    selectPreset(0);
  } else if (e.key === 'l' || e.key === 'L') {
    toggleLabels();
  } else if (e.key === 'm' || e.key === 'M') {
    toggleBgm();
  } else if (e.key === 'h' || e.key === 'H') {
    document.body.classList.toggle('hide');
  } else if (e.key === 'Escape') {
    if (!checkinDrawerEl.classList.contains('hidden')) {
      checkinDrawerEl.classList.add('hidden');
    } else if (!infoModal.classList.contains('hidden')) {
      infoModal.classList.add('hidden');
    } else if (!finderEl.classList.contains('hidden')) {
      finderEl.classList.add('hidden');
      findBtn.classList.remove('active');
    } else if (explorer.isActive()) {
      explorer.exit();
    } else {
      closeBuildingCard();
    }
  }
});

// --- Resize & Render Loop ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastLoopTime = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, lastLoopTime ? (now - lastLoopTime) * 0.001 : 0.016);
  lastLoopTime = now;

  if (explorer.isActive()) {
    explorer.update(dt, now * 0.001);
  } else {
    if (anim) {
      const t = Math.min(1, (now - anim.startTime) / anim.duration);
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(anim.startPos, anim.endPos, k);
      controls.target.lerpVectors(anim.startTarget, anim.endTarget, k);
      if (t >= 1) anim = null;
    }
    controls.update();
  }

  updateScene(now, camera);
  renderer.render(scene, camera);
  updatePins();
  updateHUD();
}
requestAnimationFrame(animate);
