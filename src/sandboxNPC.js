import * as THREE from 'three';
import { mulberry32 } from './textures.js';
import { createHumanCharacter, createEScooter } from './characters.js';

const BONK_QUOTES = [
  '哎呀！谁打我！',
  '别打啦明天还有高数！',
  '我的奶茶洒了！！',
  '学长手下留情啊！',
  '保卫处叔叔快来！',
  '呜哇！怎么突然飞起来了！',
  '别打了别打了还要赶早八！',
  '谁偷袭我？！',
  '我只是路过一粟堂干饭啊！',
  '救命！藏龙岛大侠出没！',
];

const HIJACK_QUOTES = [
  '喂！我的小电驴！！',
  '刚充满电的车你就抢？！',
  '光天化日抢车啦！！',
  '还我小毛驴！我还要去明辨楼上课！',
  '哥们慢点骑别撞树啊！',
  '呜呜我的宝贝电动车！',
];

const HORN_QUOTES = [
  '嘀什么嘀呀！',
  '哇！让路让路！',
  '骑这么快赶着干饭吗？',
  '吓我一跳！',
];

const SCOOTER_COLORS = [
  0x2da1db, // sky blue
  0xf2f4f8, // pearl white
  0xf28db2, // sakura pink
  0xf5be3b, // bright yellow
  0x3db88c, // mint green
  0xe35b4c, // coral red
  0x3a495e, // matte navy
  0x9a7be0, // lavender
];

export function buildSandboxPopulation(scene, { roads, worldQuery, nightGlowList }) {
  const rand = mulberry32(8848);

  // Prepare road polyline routes with cumulative distances
  const allRoutes = [];
  for (const rd of roads) {
    if (rd.p.length < 2) continue;
    let total = 0;
    const cum = [0];
    for (let i = 1; i < rd.p.length; i++) {
      total += Math.hypot(rd.p[i][0] - rd.p[i - 1][0], rd.p[i][1] - rd.p[i - 1][1]);
      cum.push(total);
    }
    if (total > 28) {
      allRoutes.push({ pts: rd.p, cum, total, w: rd.w, tier: rd.t });
    }
  }
  allRoutes.sort((a, b) => b.total - a.total);
  const driveRoutes = allRoutes.filter((r) => r.tier <= 2 && r.total > 70);

  function sampleRoute(rt, dist, dir, sideOff = 0) {
    let idx = 0;
    while (idx < rt.cum.length - 2 && rt.cum[idx + 1] < dist) idx++;
    const segLen = Math.max(0.01, rt.cum[idx + 1] - rt.cum[idx]);
    const t = Math.max(0, Math.min(1, (dist - rt.cum[idx]) / segLen));
    const p1 = rt.pts[idx];
    const p2 = rt.pts[idx + 1];
    const dx = (p2[0] - p1[0]) * dir;
    const dz = (p2[1] - p1[1]) * dir;
    const len = Math.hypot(dx, dz) || 1;
    const x = p1[0] + (p2[0] - p1[0]) * t + (-dz / len) * sideOff;
    const z = p1[1] + (p2[1] - p1[1]) * t + (dx / len) * sideOff;
    return { x, z, yaw: Math.atan2(dx, dz) };
  }

  function randomPersonOpts() {
    const isFemale = rand() > 0.48;
    const skins = ['#f6d4b3', '#f0c59e', '#e8ba92', '#f7dcc0'];
    const hairs = [0x1c1816, 0x2b211b, 0x3d2b20, 0x151518];
    const maleTops = [0x1e4d8c, 0x3b4d63, 0xe8edf2, 0x2f6e59, 0xc95a46, 0x454952, 0xd49a3a, 0x28364a];
    const femaleTops = [0xf2a7bd, 0xf7f4ee, 0x7cb3d9, 0x6db896, 0xe8b95b, 0xb89be0, 0xe07b67, 0x3c5a82];
    const pants = [0x293445, 0x3e4b5e, 0x1e242e, 0x5c6878, 0x857869, 0xd8d2c7];
    const shoes = [0xf5f7fa, 0x2c333d, 0xd65347, 0x356299];
    const bags = [0x2c3e55, 0xd47642, 0x4c6b58, 0x8f4e5c, 0xc9a86a];

    return {
      isHero: false,
      gender: isFemale ? 'female' : 'male',
      hairStyle: isFemale ? (rand() > 0.5 ? 2 : 3) : (rand() > 0.72 ? 4 : rand() > 0.5 ? 1 : 0),
      skinColor: skins[Math.floor(rand() * skins.length)],
      hairColor: hairs[Math.floor(rand() * hairs.length)],
      topColor: (isFemale ? femaleTops : maleTops)[Math.floor(rand() * 8)],
      innerColor: 0xf7f8fa,
      pantsColor: pants[Math.floor(rand() * pants.length)],
      shoeColor: shoes[Math.floor(rand() * shoes.length)],
      bagColor: bags[Math.floor(rand() * bags.length)],
      hasBag: rand() < 0.72,
    };
  }

  // --- 1. Build 96 Lively Campus Pedestrians ---
  const npcs = [];
  const NPC_COUNT = 96;

  // Curated hot-zone routes near Library, South Bridge, Sakura Ave, Admin Plaza, Activity Center
  const plazaStrollers = [
    [49, 114], [52, 116], [44, 106], [32, 92], [18, -42], [28, -56], [96, -148],
    [118, -162], [134, -176], [-212, -356], [-232, -368], [-98, -44],
    [-112, -62], [38, 212], [14, 218], [-218, 315], [-152, 372],
  ];

  for (let i = 0; i < NPC_COUNT; i++) {
    const char = createHumanCharacter(randomPersonOpts());
    scene.add(char.root);

    let rt = allRoutes[i % allRoutes.length];
    let posOnRoute = rand() * rt.total;
    const dir = rand() > 0.5 ? 1 : -1;
    const sideOff = (rand() > 0.5 ? 1 : -1) * Math.min(rt.w * 0.36, 2.3);
    let sx, sz, syaw;

    if (i < plazaStrollers.length) {
      // Guarantee lively pedestrians right around iconic viewpoints & spawn bridge!
      const sp = worldQuery.findNearestSafeSpot(plazaStrollers[i][0], plazaStrollers[i][1]);
      sx = sp.x;
      sz = sp.z;
      syaw = rand() * Math.PI * 2;
      // Give them a gentle local wander state
      rt = null;
    } else {
      const sm = sampleRoute(rt, posOnRoute, dir, sideOff);
      sx = sm.x;
      sz = sm.z;
      syaw = sm.yaw;
    }

    const sy = worldQuery.getGroundY(sx, sz);
    char.root.position.set(sx, sy, sz);
    char.root.rotation.y = syaw;

    npcs.push({
      char,
      x: sx,
      y: sy,
      z: sz,
      yaw: syaw,
      rt,
      routePos: posOnRoute,
      routeDir: dir,
      sideOff,
      walkSpeed: 2.0 + rand() * 1.4,
      phase: rand() * 6.28,
      state: rt ? 'walk' : 'wander', // 'walk' | 'wander' | 'knocked' | 'flee' | 'riding'
      vx: 0,
      vy: 0,
      vz: 0,
      timer: 0,
      wanderTarget: rt ? null : { x: sx + (rand() - 0.5) * 28, z: sz + (rand() - 0.5) * 28 },
      bubbleText: '',
      bubbleTimer: 0,
      ridingScooter: null,
    });
  }

  // --- 2. Build 28 Campus E-Scooters (16 Actively Ridden by NPCs + 12 Parked & Ready to Ride!) ---
  const scooters = [];

  // A. 12 Curated Parked E-Scooters around key spots (including right by the spawn bridge & library!)
  const parkedSpots = [
    [48.5, 117.0, -2.61], // Right on South Bridge facing straight toward Library across the lake!
    [56, 136, -2.61],     // South end of South Bridge
    [22, -46, 1.2],      // Library / Lakeside Pavilion entrance
    [104, -152, 0.6],    // Sakura Avenue
    [136, -178, -0.8],   // Sakura Avenue east
    [-218, -364, 0.2],   // Admin Motto Stone plaza
    [-96, -58, 1.8],     // Student Activity Center
    [-142, 376, -0.4],   // Indoor Stadium
    [-212, 330, 0.0],    // West Athletics Track
    [26, -450, 2.2],     // East Athletics Track / 一粟堂
    [32, 212, -1.1],     // Yifu Teaching Building
    [336, -374, 0.9],    // Confucius Statue / East Teaching
  ];

  for (let i = 0; i < parkedSpots.length; i++) {
    const [px, pz, rot] = parkedSpots[i];
    const safe = worldQuery.findNearestSafeSpot(px, pz);
    const col = SCOOTER_COLORS[i % SCOOTER_COLORS.length];
    const meshObj = createEScooter(col, nightGlowList);
    const py = worldQuery.getGroundY(safe.x, safe.z);
    meshObj.root.position.set(safe.x, py, safe.z);
    meshObj.root.rotation.y = rot;
    // Slight kickstand lean when parked!
    meshObj.bodyTilt.rotation.z = 0.08;
    scene.add(meshObj.root);

    scooters.push({
      id: `parked_${i}`,
      meshObj,
      x: safe.x,
      y: py,
      z: safe.z,
      yaw: rot,
      speed: 0,
      rider: null,
      playerOwned: false,
      rt: null,
      routePos: 0,
      routeDir: 1,
      sideOff: 0,
      cruiseSpeed: 0,
    });
  }

  // B. 16 Active NPC-Ridden E-Scooters Cruising Campus Roads!
  const RIDDEN_COUNT = Math.min(16, driveRoutes.length);
  for (let i = 0; i < RIDDEN_COUNT; i++) {
    const rt = driveRoutes[i % driveRoutes.length];
    const rPos = rand() * rt.total;
    const rDir = rand() > 0.5 ? 1 : -1;
    const sideOff = 1.6; // Right lane
    const sm = sampleRoute(rt, rPos, rDir, sideOff);
    const sy = worldQuery.getGroundY(sm.x, sm.z);

    const col = SCOOTER_COLORS[(i + 3) % SCOOTER_COLORS.length];
    const meshObj = createEScooter(col, nightGlowList);
    meshObj.root.position.set(sm.x, sy, sm.z);
    meshObj.root.rotation.y = sm.yaw;
    scene.add(meshObj.root);

    // Build seated NPC rider attached to scooter's seatMount
    const riderChar = createHumanCharacter(randomPersonOpts());
    riderChar.shadow.visible = false;
    riderChar.setPose('sit', 0);
    meshObj.seatMount.add(riderChar.root);

    const scooterObj = {
      id: `npc_sc_${i}`,
      meshObj,
      x: sm.x,
      y: sy,
      z: sm.z,
      yaw: sm.yaw,
      speed: 8.5 + rand() * 4.5,
      rider: null,
      playerOwned: false,
      rt,
      routePos: rPos,
      routeDir: rDir,
      sideOff,
      cruiseSpeed: 8.5 + rand() * 4.5,
    };

    const riderNpc = {
      char: riderChar,
      x: sm.x,
      y: sy,
      z: sm.z,
      yaw: sm.yaw,
      rt: null,
      routePos: 0,
      routeDir: 1,
      sideOff: 0,
      walkSpeed: 2.6,
      phase: rand() * 6.28,
      state: 'riding',
      vx: 0,
      vy: 0,
      vz: 0,
      timer: 0,
      wanderTarget: null,
      bubbleText: '',
      bubbleTimer: 0,
      ridingScooter: scooterObj,
    };

    scooterObj.rider = riderNpc;
    npcs.push(riderNpc);
    scooters.push(scooterObj);
  }

  // --- 3. Comic Speech Bubble Overlay System ---
  const bubbleContainer = document.getElementById('bubble-overlay');
  const activeBubbles = new Map();
  const projTmp = new THREE.Vector3();

  function say(npc, text, duration = 2.6) {
    npc.bubbleText = text;
    npc.bubbleTimer = duration;
    if (bubbleContainer && !activeBubbles.has(npc)) {
      const el = document.createElement('div');
      el.className = 'npc-bubble';
      bubbleContainer.appendChild(el);
      activeBubbles.set(npc, el);
    }
    const el = activeBubbles.get(npc);
    if (el) el.textContent = text;
  }

  function updateBubbles(camera, dt, isStreetView) {
    if (!bubbleContainer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const [npc, el] of activeBubbles.entries()) {
      npc.bubbleTimer -= dt;
      if (npc.bubbleTimer <= 0 || !isStreetView) {
        el.remove();
        activeBubbles.delete(npc);
        continue;
      }
      projTmp.set(npc.x, npc.y + 2.15, npc.z);
      const dist = camera.position.distanceTo(projTmp);
      projTmp.project(camera);
      if (projTmp.z > 1 || dist > 85) {
        el.style.display = 'none';
        continue;
      }
      const sx = (projTmp.x * 0.5 + 0.5) * w;
      const sy = (-projTmp.y * 0.5 + 0.5) * h;
      el.style.display = 'block';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = npc.bubbleTimer < 0.4 ? String(npc.bubbleTimer / 0.4) : '1';
    }
  }

  // --- 4. Comic Knockback, Dismount & Interaction APIs ---
  function dismountNpcFromScooter(npc, pushDirX, pushDirZ, quotePool) {
    const sc = npc.ridingScooter;
    if (!sc) return;
    sc.meshObj.seatMount.remove(npc.char.root);
    scene.add(npc.char.root);
    npc.char.shadow.visible = true;
    npc.ridingScooter = null;
    sc.rider = null;
    sc.rt = null;
    sc.speed = 0;
    sc.meshObj.bodyTilt.rotation.z = 0.08;

    // Pop NPC cleanly to the side of the scooter
    npc.x = sc.x + pushDirX * 1.4;
    npc.z = sc.z + pushDirZ * 1.4;
    npc.y = worldQuery.getGroundY(npc.x, npc.z);
    npc.char.root.position.set(npc.x, npc.y, npc.z);

    knockbackNpc(npc, pushDirX, pushDirZ, 11.5, quotePool);
  }

  function knockbackNpc(npc, dirX, dirZ, force = 12.0, quotePool = BONK_QUOTES) {
    if (npc.state === 'riding' && npc.ridingScooter) {
      dismountNpcFromScooter(npc, dirX, dirZ, quotePool);
      return;
    }
    const len = Math.hypot(dirX, dirZ) || 1;
    npc.state = 'knocked';
    npc.vx = (dirX / len) * force;
    npc.vz = (dirZ / len) * force;
    npc.vy = 4.6;
    npc.timer = 2.1;
    npc.yaw = Math.atan2(-dirX, -dirZ);
    npc.char.dizzyGroup.visible = true;
    say(npc, quotePool[Math.floor(rand() * quotePool.length)], 2.8);
  }

  // Punch hit detection (affects pedestrians AND knocks riders off e-scooters!)
  function punchArea(ox, oz, dirX, dirZ, range = 3.4) {
    const len = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / len;
    const fz = dirZ / len;
    let hits = 0;

    for (const npc of npcs) {
      if (npc.state === 'knocked') continue;
      const dx = npc.x - ox;
      const dz = npc.z - oz;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.01) continue;
      // Forward cone (~120 degrees) or very close bump
      const dot = (dx / d) * fx + (dz / d) * fz;
      if (dot > 0.25 || d < 1.35) {
        const isRider = npc.state === 'riding';
        knockbackNpc(npc, dx / d + fx * 0.6, dz / d + fz * 0.6, isRider ? 13.5 : 12.5, isRider ? HIJACK_QUOTES : BONK_QUOTES);
        hits++;
      }
    }
    return hits;
  }

  // Scooter bumper gentle comic knock when player rides fast into pedestrians
  function checkScooterBump(px, pz, vx, vz, speed) {
    if (speed < 5.5) return 0;
    let hits = 0;
    for (const npc of npcs) {
      if (npc.state === 'knocked' || npc.state === 'riding') continue;
      const dx = npc.x - px;
      const dz = npc.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < 1.65) {
        knockbackNpc(npc, dx + vx * 0.4, dz + vz * 0.4, Math.min(18, speed * 0.85), BONK_QUOTES);
        hits++;
      }
    }
    return hits;
  }

  // Honk horn: nearby pedestrians jump aside and complain humorously!
  function honkAt(px, pz, radius = 15) {
    let startled = 0;
    for (const npc of npcs) {
      if (npc.state === 'knocked' || npc.state === 'riding') continue;
      const dx = npc.x - px;
      const dz = npc.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.1) {
        npc.state = 'flee';
        npc.timer = 3.0;
        npc.yaw = Math.atan2(dx, dz);
        if (startled < 3 && rand() < 0.65) {
          say(npc, HORN_QUOTES[Math.floor(rand() * HORN_QUOTES.length)], 2.2);
        }
        startled++;
      }
    }
    return startled;
  }

  // Find nearest rideable/hijackable scooter within range
  function findNearestScooter(px, pz, maxDist = 6.5) {
    let best = null;
    let bestD = maxDist;
    for (const sc of scooters) {
      if (sc.playerOwned) continue;
      const d = Math.hypot(sc.x - px, sc.z - pz);
      if (d < bestD) {
        bestD = d;
        best = sc;
      }
    }
    return best;
  }

  // Claim / Hijack scooter for the player!
  function claimScooter(sc, playerX, playerZ) {
    const wasHijack = Boolean(sc.rider);
    if (sc.rider) {
      // Yank the NPC rider off onto the roadside with comic sprawl!
      const sideX = Math.cos(sc.yaw);
      const sideZ = -Math.sin(sc.yaw);
      dismountNpcFromScooter(sc.rider, sideX, sideZ, HIJACK_QUOTES);
    }
    sc.playerOwned = true;
    sc.rt = null;
    sc.speed = 0;
    sc.meshObj.bodyTilt.rotation.z = 0;
    return { scooter: sc, wasHijack };
  }

  function releaseScooter(sc, x, y, z, yaw) {
    sc.playerOwned = false;
    sc.x = x;
    sc.y = y;
    sc.z = z;
    sc.yaw = yaw;
    sc.speed = 0;
    sc.meshObj.root.position.set(x, y, z);
    sc.meshObj.root.rotation.y = yaw;
    sc.meshObj.bodyTilt.rotation.z = 0.08; // Parked kickstand lean
    sc.meshObj.stemGroup.rotation.y = 0.25;
  }

  // --- 5. Per-Frame NPC & E-Scooter Traffic Update ---
  function update(dt, sec, camera, isStreetView) {
    // 1. Update NPC-ridden e-scooters cruising campus roads
    for (const sc of scooters) {
      if (sc.playerOwned || !sc.rider || !sc.rt) continue;
      sc.routePos += sc.routeDir * sc.cruiseSpeed * dt;
      if (sc.routePos >= sc.rt.total) {
        sc.routePos = sc.rt.total;
        sc.routeDir = -1;
      } else if (sc.routePos <= 0) {
        sc.routePos = 0;
        sc.routeDir = 1;
      }
      const sm = sampleRoute(sc.rt, sc.routePos, sc.routeDir, sc.sideOff);
      const sy = worldQuery.getGroundY(sm.x, sm.z);
      sc.x = sm.x;
      sc.y = sy;
      sc.z = sm.z;
      sc.yaw = sm.yaw;
      sc.meshObj.root.position.set(sm.x, sy, sm.z);
      sc.meshObj.root.rotation.y = sm.yaw;
      sc.meshObj.bodyTilt.rotation.z = 0;

      // Spin wheels
      const spin = sc.cruiseSpeed * dt * 3.2;
      sc.meshObj.frontWheel.rotation.x += spin;
      sc.meshObj.rearWheel.rotation.x += spin;

      // Keep seated rider's world coords synced for hit/hijack detection
      sc.rider.x = sm.x;
      sc.rider.y = sy;
      sc.rider.z = sm.z;
      sc.rider.yaw = sm.yaw;
    }

    // 2. Update all walking / wandering / knocked / fleeing NPCs
    for (const npc of npcs) {
      if (npc.state === 'riding') continue;

      if (npc.state === 'knocked') {
        npc.timer -= dt;
        // Comic arc flight & ground slide with friction
        const nx = npc.x + npc.vx * dt;
        const nz = npc.z + npc.vz * dt;
        if (worldQuery.canStandAt(nx, nz)) {
          npc.x = nx;
          npc.z = nz;
        } else {
          npc.vx *= -0.35;
          npc.vz *= -0.35;
        }
        npc.vx *= Math.pow(0.08, dt);
        npc.vz *= Math.pow(0.08, dt);

        const gy = worldQuery.getGroundY(npc.x, npc.z);
        npc.vy -= 18.0 * dt;
        npc.y += npc.vy * dt;
        if (npc.y <= gy) {
          npc.y = gy;
          npc.vy = Math.abs(npc.vy) > 2.0 ? -npc.vy * 0.25 : 0;
        }

        npc.char.root.position.set(npc.x, npc.y, npc.z);
        npc.char.root.rotation.y = npc.yaw;
        npc.char.setPose('knocked', sec);
        npc.char.dizzyGroup.rotation.y = sec * 5.2;

        if (npc.timer <= 0) {
          // Jump up and flee comically!
          npc.state = 'flee';
          npc.timer = 5.5;
          npc.y = gy;
          npc.char.dizzyGroup.visible = false;
          npc.yaw += Math.PI + (rand() - 0.5) * 0.8;
        }
        continue;
      }

      if (npc.state === 'flee') {
        npc.timer -= dt;
        const fleeSpeed = 6.8;
        const fx = Math.sin(npc.yaw) * fleeSpeed * dt;
        const fz = Math.cos(npc.yaw) * fleeSpeed * dt;
        if (worldQuery.canStandAt(npc.x + fx, npc.z + fz)) {
          npc.x += fx;
          npc.z += fz;
        } else {
          npc.yaw += 1.4;
        }
        npc.y = worldQuery.getGroundY(npc.x, npc.z);
        npc.phase += dt * 13.5;
        npc.char.root.position.set(npc.x, npc.y, npc.z);
        npc.char.root.rotation.y = npc.yaw;
        npc.char.setPose('run', npc.phase);

        if (npc.timer <= 0) {
          npc.state = npc.rt ? 'walk' : 'wander';
          if (!npc.rt) {
            npc.wanderTarget = { x: npc.x + (rand() - 0.5) * 26, z: npc.z + (rand() - 0.5) * 26 };
          }
        }
        continue;
      }

      if (npc.state === 'walk' && npc.rt) {
        npc.routePos += npc.routeDir * npc.walkSpeed * dt;
        if (npc.routePos >= npc.rt.total) {
          npc.routePos = npc.rt.total;
          npc.routeDir = -1;
        } else if (npc.routePos <= 0) {
          npc.routePos = 0;
          npc.routeDir = 1;
        }
        const sm = sampleRoute(npc.rt, npc.routePos, npc.routeDir, npc.sideOff);
        npc.x = sm.x;
        npc.z = sm.z;
        npc.y = worldQuery.getGroundY(sm.x, sm.z);
        npc.yaw = sm.yaw;
        npc.phase += dt * npc.walkSpeed * 2.8;
        npc.char.root.position.set(npc.x, npc.y, npc.z);
        npc.char.root.rotation.y = npc.yaw;
        npc.char.setPose('walk', npc.phase);
      } else {
        // Local plaza wanderer
        if (!npc.wanderTarget) {
          npc.wanderTarget = { x: npc.x + (rand() - 0.5) * 26, z: npc.z + (rand() - 0.5) * 26 };
        }
        const dx = npc.wanderTarget.x - npc.x;
        const dz = npc.wanderTarget.z - npc.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.5) {
          npc.wanderTarget = { x: npc.x + (rand() - 0.5) * 32, z: npc.z + (rand() - 0.5) * 32 };
        } else {
          const step = npc.walkSpeed * dt;
          const nx = npc.x + (dx / d) * step;
          const nz = npc.z + (dz / d) * step;
          if (worldQuery.canStandAt(nx, nz)) {
            npc.x = nx;
            npc.z = nz;
            npc.yaw = Math.atan2(dx, dz);
          } else {
            npc.wanderTarget = { x: npc.x + (rand() - 0.5) * 30, z: npc.z + (rand() - 0.5) * 30 };
          }
        }
        npc.y = worldQuery.getGroundY(npc.x, npc.z);
        npc.phase += dt * npc.walkSpeed * 2.8;
        npc.char.root.position.set(npc.x, npc.y, npc.z);
        npc.char.root.rotation.y = npc.yaw;
        npc.char.setPose('walk', npc.phase);
      }
    }

    updateBubbles(camera, dt, isStreetView);
  }

  return {
    update,
    punchArea,
    checkScooterBump,
    honkAt,
    findNearestScooter,
    claimScooter,
    releaseScooter,
    npcs,
    scooters,
  };
}
