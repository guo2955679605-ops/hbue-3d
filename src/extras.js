import * as THREE from 'three';
import { createHumanCharacter } from './characters.js';

export const WISH_API_URL = 'https://hbue-wishes.simone-memorial.workers.dev/wishes';
const LOCAL_WISH_KEY = 'hbue_local_wishes_v1';

const FALLBACK_WISHES = [
  { id: 's1', author: '经院26届金融学子', text: '保佑期末高数和宏观经济学高分飘过！', spot: '藏龙湖', x: 52, z: 88, color: 0xfbbf24, ts: 1766000000000 },
  { id: 's2', author: '一粟堂干饭人', text: '好想念二楼的排骨藕汤和热干面~', spot: '藏龙湖', x: 76, z: 98, color: 0xf472b6, ts: 1766000100000 },
  { id: 's3', author: '樱花大道常客', text: '愿来年三月藏龙岛樱花依旧灿烂，前程似锦！', spot: '藏龙湖', x: 40, z: 102, color: 0x38bdf8, ts: 1766000200000 },
  { id: 's4', author: '图书馆卷王', text: '考研上岸！厚德博学，经世济民！', spot: '藏龙湖', x: -32, z: -116, color: 0x4ade80, ts: 1766000300000 },
  { id: 's5', author: '桔园408室友', text: '大学四年最快乐的事就是和室友一起骑小电驴逛校园！', spot: '藏龙湖', x: 88, z: 76, color: 0xfb923c, ts: 1766000400000 },
];

// Safe open-water coordinates in 藏龙湖 for floating wish lanterns
const LAKE_LANTERN_SPOTS = [
  [52, 88], [62, 96], [76, 98], [84, 82], [44, 106], [56, 108],
  [92, 72], [104, 60], [-36, -118], [-48, -114], [-22, -124], [8, -130],
  [70, 88], [48, 96], [80, 90], [96, 66], [-62, -108], [-12, -128],
];

// --- 1. Cute 3D Campus Cat Model Builder ---
function createCatMesh(coatHex, bellyHex = 0xfaf7f2) {
  const root = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.78 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: bellyHex, roughness: 0.82 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf4a8bc, roughness: 0.6 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x18181b });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.28, 6, 10), coatMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.24, 0);
  body.castShadow = true;
  root.add(body);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), bellyMat);
  chest.position.set(0, 0.22, 0.14);
  root.add(chest);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), coatMat);
  head.position.set(0, 0.39, 0.24);
  head.castShadow = true;
  root.add(head);

  // Pointy cat ears + pink inner ear
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), coatMat);
    ear.position.set(s * 0.09, 0.53, 0.23);
    ear.rotation.z = -s * 0.25;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), eyeMat);
    eye.position.set(s * 0.058, 0.41, 0.375);
    root.add(ear, eye);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), pinkMat);
  nose.position.set(0, 0.37, 0.39);
  root.add(nose);

  // Animated upright curved tail
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.038, 0.36, 6), coatMat);
  tail.position.set(0, 0.38, -0.25);
  tail.rotation.x = -0.45;
  root.add(tail);

  // 4 Paws
  const legs = [];
  for (const sx of [-0.08, 0.08]) {
    for (const sz of [-0.14, 0.14]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.18, 6), bellyMat);
      leg.position.set(sx, 0.09, sz);
      root.add(leg);
      legs.push(leg);
    }
  }

  return { root, tail, head, legs };
}

// --- 2. Feisty 3D Campus Goose Model Builder ---
function createGooseMesh() {
  const root = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfbfcfd, roughness: 0.55 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xea6a24, roughness: 0.5 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), whiteMat);
  body.scale.set(0.85, 0.78, 1.35);
  body.position.set(0, 0.42, 0);
  body.castShadow = true;
  root.add(body);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.10, 0.52, 8), whiteMat);
  neck.position.set(0, 0.72, 0.28);
  neck.rotation.x = 0.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), whiteMat);
  head.position.set(0, 0.96, 0.35);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), orangeMat);
  knob.position.set(0, 1.01, 0.43);
  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.18), orangeMat);
  beak.position.set(0, 0.94, 0.50);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), eyeMat);
    eye.position.set(s * 0.08, 0.99, 0.40);
    root.add(eye);
  }
  root.add(neck, head, knob, beak);

  // Flappable wings!
  const wingGeo = new THREE.BoxGeometry(0.36, 0.06, 0.32);
  const wingL = new THREE.Mesh(wingGeo, whiteMat);
  wingL.position.set(-0.26, 0.48, 0);
  const wingR = new THREE.Mesh(wingGeo, whiteMat);
  wingR.position.set(0.26, 0.48, 0);
  root.add(wingL, wingR);

  for (const s of [-0.1, 0.1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6), orangeMat);
    leg.position.set(s, 0.14, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, 0.14), orangeMat);
    foot.position.set(s, 0.02, 0.03);
    root.add(leg, foot);
  }
  return { root, wingL, wingR, neck };
}

// --- 3. Futuristic Neon Flying Hoverboard Model (Unlocked via 5 Hidden Treasures!) ---
export function createHoverboardMesh() {
  const root = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.72 });
  const neonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const pinkNeonMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 1.55), deckMat);
  deck.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 1.60), neonMat);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.09, 14), pinkNeonMat);
  core.position.y = -0.02;

  // Dual glowing anti-gravity thruster rings underneath
  const thrusters = [];
  for (const tz of [-0.46, 0.46]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.24, 18),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, -0.08, tz);
    root.add(ring);
    thrusters.push(ring);
  }

  const riderMount = new THREE.Group();
  riderMount.position.set(0, 0.06, 0);
  root.add(deck, trim, core, riderMount);
  return { root, riderMount, thrusters };
}

// --- 4. Glowing Floating Lotus Wish Lantern Model ---
function createWishLanternMesh(colorHex) {
  const g = new THREE.Group();
  const padMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.75 });
  const petalMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.85,
    roughness: 0.35,
  });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 8), padMat);
  g.add(base);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 4), petalMat);
    p.position.set(Math.cos(a) * 0.26, 0.22, Math.sin(a) * 0.26);
    p.rotation.z = -Math.cos(a) * 0.35;
    p.rotation.x = Math.sin(a) * 0.35;
    g.add(p);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), flameMat);
  core.position.y = 0.26;
  g.add(core);
  return g;
}

// --- 5. Hidden Campus Treasures Data ---
export const TREASURE_ITEMS = [
  { id: 't_scroll', name: '📜 藏龙古卷', x: 2, z: -55, clue: '藏在藏龙湖心亭的朱红六角石台正中央' },
  { id: 't_sakura', name: '🌸 樱花金徽', x: 146, z: -182, clue: '藏在东区樱花大道繁花最盛的树荫下' },
  { id: 't_seal', name: '🏛️ 校训玉印', x: -290, z: -278, clue: '藏在行政楼西侧的校训石巨石旁' },
  { id: 't_bamboo', name: '🗿 夫子竹简', x: 356, z: -380, clue: '藏在东区教学园的孔子石像底座前' },
  { id: 't_trophy', name: '🏆 校运金杯', x: -260, z: 320, clue: '藏在西区标准足球场绿茵中圈处' },
];

// =========================================================================
// Unified Extras Engine: Cats, Geese, Cloud Wish Lanterns, 400m Race & Treasures
// =========================================================================
export function createCampusExtras(scene, { worldQuery, onToast, onReward, onWishesLoaded, onRaceUpdate, onTreasureChange, onGoosePeck }) {
  // --- A. 7 Celebrity Campus Cats (Feed Fish Strips -> Ride in E-Scooter Front Basket!) ---
  const catConfigs = [
    { name: '大胖橘·图书馆馆长', x: 38, z: 90, coat: 0xe8903c, belly: 0xfff5e4 },
    { name: '三花·一粟堂干饭喵', x: 76, z: -395, coat: 0xf4e4d0, belly: 0xd97336 },
    { name: '奶牛猫·樱花树影', x: 116, z: -162, coat: 0x27272a, belly: 0xffffff },
    { name: '布偶·湖心亭小仙女', x: 20, z: -52, coat: 0xeee5d8, belly: 0xd6c7b2 },
    { name: '黑猫·桔园门神', x: 145, z: -385, coat: 0x18181b, belly: 0x27272a },
    { name: '橘白·逸夫楼学霸喵', x: 18, z: 222, coat: 0xe69c4c, belly: 0xffffff },
    { name: '狸花·西操场健将', x: -210, z: 318, coat: 0x7c6f62, belly: 0xe7e0d6 },
  ];

  const cats = [];
  let petCat = null;
  let catMountedTo = null; // null | 'scooter' | 'boat'

  for (const cfg of catConfigs) {
    const safe = worldQuery.findNearestSafeSpot(cfg.x, cfg.z);
    const sy = worldQuery.getGroundY(safe.x, safe.z);
    const meshObj = createCatMesh(cfg.coat, cfg.belly);
    meshObj.root.position.set(safe.x, sy, safe.z);
    scene.add(meshObj.root);
    cats.push({ ...cfg, x: safe.x, y: sy, z: safe.z, yaw: Math.random() * 6.28, meshObj, tamed: false, phase: Math.random() * 6 });
  }

  function playMeow() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = new AC();
      const t = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(620, t);
      o.frequency.exponentialRampToValueAtTime(980, t + 0.14);
      o.frequency.exponentialRampToValueAtTime(540, t + 0.34);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + 0.38);
      setTimeout(() => c.close().catch(() => {}), 500);
    } catch {}
  }

  function playHonkGoose() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = new AC();
      const t = c.currentTime;
      for (const off of [0, 0.16]) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(420, t + off);
        o.frequency.linearRampToValueAtTime(320, t + off + 0.12);
        g.gain.setValueAtTime(0.14, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.13);
        o.connect(g).connect(c.destination);
        o.start(t + off); o.stop(t + off + 0.14);
      }
      setTimeout(() => c.close().catch(() => {}), 500);
    } catch {}
  }

  function findNearbyCat(px, pz, maxDist = 4.6) {
    let best = null, bestD = maxDist;
    for (const ct of cats) {
      if (ct === petCat) continue;
      const d = Math.hypot(ct.x - px, ct.z - pz);
      if (d < bestD) { bestD = d; best = ct; }
    }
    return best;
  }

  function adoptCat(ct) {
    if (petCat && catMountedTo) unmountCatTo(petCat.x, petCat.z);
    petCat = ct;
    ct.tamed = true;
    catMountedTo = null;
    playMeow();
  }

  function mountCatOnScooter(scooter) {
    if (!petCat || !scooter) return;
    if (petCat.meshObj.root.parent) petCat.meshObj.root.parent.remove(petCat.meshObj.root);
    // Sit right inside the e-scooter's front wire basket peeking out!
    scooter.meshObj.bodyTilt.add(petCat.meshObj.root);
    petCat.meshObj.root.position.set(0, 0.86, 0.74);
    petCat.meshObj.root.rotation.set(0, 0, 0);
    catMountedTo = 'scooter';
  }

  function mountCatOnBoat(boat) {
    if (!petCat || !boat) return;
    if (petCat.meshObj.root.parent) petCat.meshObj.root.parent.remove(petCat.meshObj.root);
    boat.meshObj.hullGroup.add(petCat.meshObj.root);
    petCat.meshObj.root.position.set(0, 0.92, 0.85);
    petCat.meshObj.root.rotation.set(0, 0, 0);
    catMountedTo = 'boat';
  }

  function unmountCatTo(px, pz) {
    if (!petCat || !catMountedTo) return;
    if (petCat.meshObj.root.parent) petCat.meshObj.root.parent.remove(petCat.meshObj.root);
    scene.add(petCat.meshObj.root);
    const safe = worldQuery.findNearestSafeSpot(px - 1.2, pz + 1.2);
    petCat.x = safe.x;
    petCat.z = safe.z;
    petCat.y = worldQuery.getGroundY(safe.x, safe.z);
    petCat.meshObj.root.position.set(petCat.x, petCat.y, petCat.z);
    catMountedTo = null;
  }

  // --- B. 2 Feisty Lakeside Campus Geese (Punch One -> Furious Honking Chase!) ---
  const geese = [];
  for (const [gx, gz] of [[60, 82], [26, -48]]) {
    const safe = worldQuery.findNearestSafeSpot(gx, gz);
    const gy = worldQuery.getGroundY(safe.x, safe.z);
    const meshObj = createGooseMesh();
    meshObj.root.position.set(safe.x, gy, safe.z);
    scene.add(meshObj.root);
    geese.push({ homeX: safe.x, homeZ: safe.z, x: safe.x, y: gy, z: safe.z, yaw: 0, meshObj, angryTimer: 0, peckCd: 0 });
  }

  function checkPunchGeese(ox, oz, range = 3.8) {
    let hit = false;
    for (const gs of geese) {
      if (Math.hypot(gs.x - ox, gs.z - oz) <= range) {
        gs.angryTimer = 14.0;
        hit = true;
      }
    }
    if (hit) {
      playHonkGoose();
      if (onToast) onToast('🦢 嘎嘎嘎！！你居然敢招惹藏龙岛校霸大鹅！快跑啊它展翅追过来啄你啦！');
    }
    return hit;
  }

  // --- C. Cloud + Local Glowing Wish Lanterns Floating on 藏龙湖 ---
  const lanternGroup = new THREE.Group();
  scene.add(lanternGroup);
  let wishes = [];
  const lanternMeshes = [];
  let wishSyncState = { status: 'syncing', lastSyncedAt: 0 };
  let refreshPromise = null;

  function rebuildLanternMeshes() {
    while (lanternGroup.children.length) lanternGroup.remove(lanternGroup.children[0]);
    lanternMeshes.length = 0;
    const shown = wishes.slice(0, 26);
    for (let i = 0; i < shown.length; i++) {
      const w = shown[i];
      const spot = LAKE_LANTERN_SPOTS[i % LAKE_LANTERN_SPOTS.length];
      const lx = worldQuery.isInsideWater && worldQuery.isInsideWater(w.x, w.z) ? w.x : spot[0] + ((i * 7) % 9) - 4;
      const lz = worldQuery.isInsideWater && worldQuery.isInsideWater(w.x, w.z) ? w.z : spot[1] + ((i * 11) % 9) - 4;
      const m = createWishLanternMesh(w.color || 0xfbbf24);
      m.position.set(lx, 0.46, lz);
      lanternGroup.add(m);
      lanternMeshes.push({ mesh: m, baseX: lx, baseZ: lz, phase: i * 1.1 });
    }
  }

  function notifyWishes() {
    if (onWishesLoaded) onWishesLoaded(wishes, { ...wishSyncState });
  }

  async function refreshWishes() {
    if (refreshPromise) return refreshPromise;
    wishSyncState = { ...wishSyncState, status: 'syncing' };
    notifyWishes();
    refreshPromise = (async () => {
      try {
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 7000);
        const res = await fetch(`${WISH_API_URL}?_t=${Date.now()}`, {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        clearTimeout(tm);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.wishes)) {
            wishes = data.wishes.length > 0 ? data.wishes : FALLBACK_WISHES.slice();
            try { localStorage.setItem(LOCAL_WISH_KEY, JSON.stringify(wishes)); } catch {}
            wishSyncState = { status: 'online', lastSyncedAt: Date.now() };
            rebuildLanternMeshes();
            notifyWishes();
            return { synced: true, wishes };
          }
        }
      } catch {
        // Offline / network blocked fallback
      }
      wishSyncState = { status: 'offline', lastSyncedAt: wishSyncState.lastSyncedAt };
      notifyWishes();
      return { synced: false, wishes };
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  function initWishes() {
    let local = [];
    try { local = JSON.parse(localStorage.getItem(LOCAL_WISH_KEY) || '[]'); } catch {}
    wishes = local.length ? local : FALLBACK_WISHES.slice();
    rebuildLanternMeshes();
    notifyWishes();
    refreshWishes();
  }

  async function postWish(author, text, colorHex) {
    const spot = LAKE_LANTERN_SPOTS[Math.floor(Math.random() * LAKE_LANTERN_SPOTS.length)];
    const payload = {
      author: (author || '经院同学').trim().slice(0, 18),
      text: text.trim().slice(0, 80),
      spot: '藏龙湖',
      x: spot[0] + (Math.random() - 0.5) * 6,
      z: spot[1] + (Math.random() - 0.5) * 6,
      color: colorHex || 0xfbbf24,
    };
    // Optimistically add locally immediately
    const localItem = { id: 'loc_' + Date.now(), ...payload, ts: Date.now() };
    wishes = [localItem, ...wishes].slice(0, 80);
    try { localStorage.setItem(LOCAL_WISH_KEY, JSON.stringify(wishes)); } catch {}
    rebuildLanternMeshes();
    notifyWishes();

    // Persist to live Cloudflare Workers + D1 strong-consistency cloud!
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 7000);
      const res = await fetch(WISH_API_URL, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      clearTimeout(tm);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.wishes)) {
          wishes = data.wishes;
          try { localStorage.setItem(LOCAL_WISH_KEY, JSON.stringify(wishes)); } catch {}
          wishSyncState = { status: 'online', lastSyncedAt: Date.now() };
          rebuildLanternMeshes();
          notifyWishes();
          return { synced: true };
        }
      }
    } catch {}
    wishSyncState = { status: 'offline', lastSyncedAt: wishSyncState.lastSyncedAt };
    notifyWishes();
    return { synced: false };
  }

  initWishes();
  // Silently refresh cloud wish lanterns every 25s while tab is visible
  setInterval(() => {
    if (typeof document !== 'undefined' && !document.hidden) {
      refreshWishes();
    }
  }, 25000);

  // --- D. West Track 400m Campus Sports Day Sprint Race! ---
  // Oval waypoints aligned around 西区运动场 (cx = -261.8, cz = 319.5)
  const raceWaypoints = [
    [-232, 345], [-232, 295], [-245, 254], [-278, 254],
    [-292, 295], [-292, 345], [-278, 384], [-245, 384],
  ];
  const raceGate = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.25, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  raceGate.visible = false;
  scene.add(raceGate);

  const raceRivals = [];
  const rivalCols = [0xef4444, 0x22c55e, 0xa855f7, 0xf97316];
  for (let i = 0; i < 4; i++) {
    const r = createHumanCharacter({ gender: i % 2 ? 'female' : 'male', hairStyle: i % 2 ? 2 : 0, topColor: rivalCols[i], hasBag: false });
    r.root.visible = false;
    scene.add(r.root);
    raceRivals.push({ char: r, x: 0, z: 0, wpIdx: 0, speed: 9.2 + i * 0.55, phase: i });
  }

  const race = { active: false, wpIdx: 0, elapsed: 0, countdown: 0 };

  function startTrackRace(teleportPlayer) {
    race.active = true;
    race.wpIdx = 0;
    race.elapsed = 0;
    race.countdown = 3.0;
    if (teleportPlayer) teleportPlayer(-232, 366, -232, 340);

    const rivalXs = [-236.4, -234.2, -229.6, -227.4];
    for (let i = 0; i < raceRivals.length; i++) {
      const rv = raceRivals[i];
      rv.x = rivalXs[i];
      rv.z = 366;
      rv.wpIdx = 0;
      rv.char.root.position.set(rv.x, 0.5, rv.z);
      rv.char.root.rotation.y = Math.PI;
      rv.char.root.visible = true;
    }
    raceGate.position.set(raceWaypoints[0][0], 3.8, raceWaypoints[0][1]);
    raceGate.visible = true;
    if (onRaceUpdate) onRaceUpdate({ active: true, countdown: 3, wp: 0, total: raceWaypoints.length, elapsed: 0 });
    if (onToast) onToast('🏃 藏龙岛校运会 400m 冲刺赛开始！倒计时结束按住 W + Shift 冲过全部 8 个金色赛道门！');
  }

  function stopTrackRace() {
    race.active = false;
    raceGate.visible = false;
    for (const rv of raceRivals) rv.char.root.visible = false;
    if (onRaceUpdate) onRaceUpdate({ active: false });
  }

  // --- E. 5 Hidden Campus Treasures -> Unlock Futuristic Flying Hoverboard! ---
  const FOUND_T_KEY = 'hbue_treasures_v1';
  const foundTreasures = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(FOUND_T_KEY) || '[]');
    if (Array.isArray(saved)) saved.forEach((id) => foundTreasures.add(id));
  } catch {}

  const treasureGroup = new THREE.Group();
  const treasureMeshes = [];
  const tMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: new THREE.Color(0xa855f7),
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.6,
  });
  for (const t of TREASURE_ITEMS) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), tMat);
    const safe = worldQuery.findNearestSafeSpot(t.x, t.z);
    const y = worldQuery.getGroundY(safe.x, safe.z);
    m.position.set(safe.x, y + 1.8, safe.z);
    m.visible = !foundTreasures.has(t.id);
    treasureGroup.add(m);
    treasureMeshes.push({ item: t, mesh: m, x: safe.x, z: safe.z, baseY: y + 1.8 });
  }
  treasureGroup.visible = false;
  scene.add(treasureGroup);

  function saveTreasures() {
    try { localStorage.setItem(FOUND_T_KEY, JSON.stringify([...foundTreasures])); } catch {}
  }

  // --- F. Per-Frame Update ---
  function update(dt, sec, { isStreetView, isInterior, playerPos }) {
    treasureGroup.visible = isStreetView;

    // 1. Float Wish Lanterns gently on 藏龙湖
    for (const lm of lanternMeshes) {
      lm.mesh.position.y = 0.45 + Math.sin(sec * 1.6 + lm.phase) * 0.05;
      lm.mesh.rotation.y = sec * 0.25 + lm.phase;
    }

    // 2. Animate 7 Campus Cats (tamed pet follows player happily!)
    for (const ct of cats) {
      ct.meshObj.tail.rotation.z = Math.sin(sec * 4.5 + ct.phase) * 0.35;
      if (ct === petCat && !catMountedTo && isStreetView && !isInterior) {
        const dx = playerPos.x - ct.x;
        const dz = playerPos.z - ct.z;
        const d = Math.hypot(dx, dz);
        if (d > 26) {
          const safe = worldQuery.findNearestSafeSpot(playerPos.x - 1.5, playerPos.z - 1.5);
          ct.x = safe.x; ct.z = safe.z;
        } else if (d > 1.9) {
          const spd = d > 6 ? 8.0 : 4.2;
          const nx = ct.x + (dx / d) * spd * dt;
          const nz = ct.z + (dz / d) * spd * dt;
          if (worldQuery.canStandAt(nx, nz)) { ct.x = nx; ct.z = nz; }
          ct.yaw = Math.atan2(dx, dz);
          ct.meshObj.root.position.set(ct.x, worldQuery.getGroundY(ct.x, ct.z) + Math.abs(Math.sin(sec * 12)) * 0.06, ct.z);
          ct.meshObj.root.rotation.y = ct.yaw;
        }
      }
    }

    // 3. Animate Feisty Campus Geese (Angry Wing-Flapping Pursuit!)
    for (const gs of geese) {
      if (gs.peckCd > 0) gs.peckCd -= dt;
      if (gs.angryTimer > 0 && isStreetView && !isInterior) {
        gs.angryTimer -= dt;
        const dx = playerPos.x - gs.x;
        const dz = playerPos.z - gs.z;
        const d = Math.hypot(dx, dz);
        const flap = Math.sin(sec * 24) * 0.85;
        gs.meshObj.wingL.rotation.z = flap;
        gs.meshObj.wingR.rotation.z = -flap;
        if (d > 1.2) {
          const spd = 9.4;
          const nx = gs.x + (dx / d) * spd * dt;
          const nz = gs.z + (dz / d) * spd * dt;
          if (worldQuery.canStandAt(nx, nz)) { gs.x = nx; gs.z = nz; }
          gs.yaw = Math.atan2(dx, dz);
        } else if (gs.peckCd <= 0) {
          gs.peckCd = 2.6;
          playHonkGoose();
          if (onGoosePeck) onGoosePeck();
        }
        gs.y = worldQuery.getGroundY(gs.x, gs.z);
        gs.meshObj.root.position.set(gs.x, gs.y, gs.z);
        gs.meshObj.root.rotation.y = gs.yaw;
      } else {
        gs.meshObj.wingL.rotation.z = 0;
        gs.meshObj.wingR.rotation.z = 0;
        const tx = gs.homeX + Math.sin(sec * 0.5) * 4.5;
        const tz = gs.homeZ + Math.cos(sec * 0.5) * 4.5;
        gs.yaw = Math.atan2(tx - gs.x, tz - gs.z);
        gs.x += (tx - gs.x) * dt * 0.8;
        gs.z += (tz - gs.z) * dt * 0.8;
        gs.meshObj.root.position.set(gs.x, worldQuery.getGroundY(gs.x, gs.z), gs.z);
        gs.meshObj.root.rotation.y = gs.yaw;
      }
    }

    // 4. Hidden Treasures Spin & Proximity Pickup
    if (isStreetView && !isInterior) {
      for (const tm of treasureMeshes) {
        if (!tm.mesh.visible) continue;
        tm.mesh.rotation.y = sec * 2.2;
        tm.mesh.position.y = tm.baseY + Math.sin(sec * 3.0) * 0.32;
        if (Math.hypot(playerPos.x - tm.x, playerPos.z - tm.z) <= 6.5) {
          tm.mesh.visible = false;
          foundTreasures.add(tm.item.id);
          saveTreasures();
          if (onReward) onReward(20, 2);
          if (onTreasureChange) onTreasureChange(foundTreasures.size, TREASURE_ITEMS.length, tm.item);
        }
      }
    }

    // 5. 400m Sports Day Sprint Race Update
    if (race.active && isStreetView && !isInterior) {
      if (race.countdown > 0) {
        race.countdown -= dt;
        if (onRaceUpdate) onRaceUpdate({ active: true, countdown: Math.ceil(race.countdown), wp: race.wpIdx, total: raceWaypoints.length, elapsed: 0 });
      } else {
        race.elapsed += dt;
        raceGate.rotation.y = sec * 2.4;

        // Advance NPC rivals around oval
        for (const rv of raceRivals) {
          if (rv.wpIdx >= raceWaypoints.length) continue;
          const [wx, wz] = raceWaypoints[rv.wpIdx];
          const dx = wx - rv.x;
          const dz = wz - rv.z;
          const d = Math.hypot(dx, dz);
          if (d < 4.5) {
            rv.wpIdx++;
          } else {
            rv.x += (dx / d) * rv.speed * dt;
            rv.z += (dz / d) * rv.speed * dt;
            rv.phase += dt * 13.5;
            rv.char.root.position.set(rv.x, 0.5, rv.z);
            rv.char.root.rotation.y = Math.atan2(dx, dz);
            rv.char.setPose('run', rv.phase);
          }
        }

        // Check player crossing current race checkpoint gate
        const [gx, gz] = raceWaypoints[race.wpIdx];
        if (Math.hypot(playerPos.x - gx, playerPos.z - gz) <= 8.5) {
          race.wpIdx++;
          if (race.wpIdx >= raceWaypoints.length) {
            const finishedBefore = raceRivals.filter((r) => r.wpIdx >= raceWaypoints.length).length;
            const rank = finishedBefore + 1;
            const prize = rank === 1 ? 60 : rank === 2 ? 35 : 20;
            const cr = rank === 1 ? 4 : 2;
            const tStr = race.elapsed.toFixed(1);
            stopTrackRace();
            if (onReward) onReward(prize, cr);
            if (onToast) {
              onToast(
                rank === 1
                  ? `🥇 校运会 400m 冠军！用时 ${tStr}s · 荣获金牌奖金 +¥${prize} · 体育学分 +${cr}！`
                  : `🏅 冲过终点线！校运会第 ${rank} 名（${tStr}s）· 奖金 +¥${prize} · 体育学分 +${cr}！`
              );
            }
            return;
          } else {
            raceGate.position.set(raceWaypoints[race.wpIdx][0], 3.8, raceWaypoints[race.wpIdx][1]);
          }
        }
        if (onRaceUpdate) onRaceUpdate({ active: true, countdown: 0, wp: race.wpIdx, total: raceWaypoints.length, elapsed: race.elapsed });
      }
    }
  }

  return {
    update,
    findNearbyCat,
    adoptCat,
    mountCatOnScooter,
    mountCatOnBoat,
    unmountCatTo,
    hasCat: () => Boolean(petCat),
    checkPunchGeese,
    getWishes: () => wishes,
    refreshWishes,
    getWishSyncState: () => ({ ...wishSyncState }),
    postWish,
    startTrackRace,
    stopTrackRace,
    isRaceActive: () => race.active,
    getFoundTreasures: () => foundTreasures,
    treasureMeshes,
    TREASURE_ITEMS,
  };
}
