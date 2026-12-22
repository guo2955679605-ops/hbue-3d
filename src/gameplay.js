import * as THREE from 'three';
import { createHumanCharacter, createEScooter, createSwanBoat } from './characters.js';

export const OUTFITS = [
  {
    id: 'classic',
    name: '经院经典蓝卫衣',
    price: 0,
    desc: '经典藏龙蓝学院风连帽卫衣配鸭舌帽',
    top: 0x1b4b8a, inner: 0xf8fafc, pants: 0x263140, shoe: 0xf4f6f9, bag: 0xd97336, cap: 0x16386b, hat: 'cap',
  },
  {
    id: 'sakura',
    name: '🌸 樱花季学院风',
    price: 25,
    desc: '粉白温柔樱花季穿搭，樱花大道拍照绝配',
    top: 0xf2a1ba, inner: 0xffffff, pants: 0xe6dfd5, shoe: 0xffffff, bag: 0x7cb3d9, cap: 0xf2a1ba, hat: 'none',
  },
  {
    id: 'jersey',
    name: '🏀 藏龙 23 号球衣',
    price: 35,
    desc: '热血红黑校园篮球套装，体育馆回头率拉满',
    top: 0xd9382e, inner: 0x18181b, pants: 0x1e293b, shoe: 0xea580c, bag: 0x334155, cap: 0xd9382e, hat: 'none',
  },
  {
    id: 'grad',
    name: '🎓 经院毕业学士服',
    price: 60,
    desc: '黑色庄重学士袍配立体学士方帽与金流苏！',
    top: 0x18181b, inner: 0xdc2626, pants: 0x18181b, shoe: 0x27272a, bag: 0x18181b, cap: 0x18181b, hat: 'grad',
  },
  {
    id: 'guard',
    name: '👮 保卫处制服（隐藏神装）',
    price: 80,
    desc: '隐藏特效：穿上后当街挥拳或抢车免疫保卫处通缉！',
    top: 0x60a5fa, inner: 0x1e3a8a, pants: 0x1e293b, shoe: 0x111827, bag: 0x1e3a8a, cap: 0x1e3a8a, hat: 'cap',
    immuneWanted: true,
  },
];

const GUARD_QUOTES = [
  '同学站住！报一下学院和学号！',
  '保卫处巡逻队！把小电驴停下！',
  '别跑！校园内禁止飙车整蛊！',
  '前面那个同学，配合一下检查！',
];

export function createGameplaySystems(scene, { worldQuery, sandbox, nightGlowList, onToast, onWantedChange, onQuestChange, onCaught, onReward }) {
  // =========================================================================
  // 1. Campus Security Wanted System (1★ - 3★ + Patrol Guards with Sirens!)
  // =========================================================================
  let wantedLevel = 0;      // 0..3
  let evadeTimer = 0;       // Seconds stayed far from guards to lose heat
  const EVADE_NEEDED = 12.0;
  let guardImmune = false;
  let caughtCooldown = 0;

  // Build 4 Security Guards (2 on foot, 2 on flashing red/blue siren patrol scooters!)
  const guards = [];
  const guardSpawns = [
    { x: 24, z: 78, mounted: false },
    { x: -65, z: -45, mounted: false },
    { x: 118, z: -145, mounted: true },
    { x: -180, z: -280, mounted: true },
  ];

  const redLightMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const blueLightMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });

  for (let i = 0; i < guardSpawns.length; i++) {
    const sp = guardSpawns[i];
    const safe = worldQuery.findNearestSafeSpot(sp.x, sp.z);
    const sy = worldQuery.getGroundY(safe.x, safe.z);
    const guardChar = createHumanCharacter({
      gender: 'male',
      hairStyle: 4,
      topColor: 0x60a5fa,   // Classic light-blue campus security shirt
      innerColor: 0x1e3a8a,
      pantsColor: 0x1e293b,
      shoeColor: 0x111827,
      hasBag: false,
    });

    let patrolScooter = null;
    let sirenL = null;
    let sirenR = null;

    if (sp.mounted) {
      patrolScooter = createEScooter(0xf8fafc, nightGlowList);
      // Flashing red/blue security siren bar on rear box!
      const bar = new THREE.Group();
      sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.12), redLightMat.clone());
      sirenL.position.set(-0.10, 1.18, -0.82);
      sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.12), blueLightMat.clone());
      sirenR.position.set(0.10, 1.18, -0.82);
      bar.add(sirenL, sirenR);
      patrolScooter.bodyTilt.add(bar);

      guardChar.shadow.visible = false;
      guardChar.setPose('sit', 0);
      patrolScooter.seatMount.add(guardChar.root);
      patrolScooter.root.position.set(safe.x, sy, safe.z);
      scene.add(patrolScooter.root);
    } else {
      guardChar.root.position.set(safe.x, sy, safe.z);
      scene.add(guardChar.root);
    }

    guards.push({
      char: guardChar,
      patrolScooter,
      sirenL,
      sirenR,
      homeX: safe.x,
      homeZ: safe.z,
      x: safe.x,
      y: sy,
      z: safe.z,
      yaw: 0,
      phase: i * 1.4,
      mounted: sp.mounted,
      shoutCd: 0,
    });
  }

  function setGuardImmune(flag) {
    guardImmune = Boolean(flag);
    if (guardImmune && wantedLevel > 0) clearWanted(false);
  }

  function reportMischief(severity = 1, playerPos, sfx) {
    if (guardImmune) {
      if (onToast) onToast('👮 路过的保安大叔朝你敬了个礼：“兄弟执勤辛苦了！”（制服免疫通缉）');
      return;
    }
    const prev = wantedLevel;
    wantedLevel = Math.min(3, wantedLevel + severity);
    evadeTimer = 0;

    // Teleport the furthest guard within reasonable chase range (40-55m) so chases feel immediate & fun!
    let closestD = Infinity;
    for (const g of guards) {
      const d = Math.hypot(g.x - playerPos.x, g.z - playerPos.z);
      if (d < closestD) closestD = d;
    }
    if (closestD > 65) {
      const g = guards[wantedLevel >= 2 ? 2 : 0];
      const ang = Math.random() * Math.PI * 2;
      const spot = worldQuery.findNearestSafeSpot(playerPos.x + Math.cos(ang) * 38, playerPos.z + Math.sin(ang) * 38);
      g.x = spot.x;
      g.z = spot.z;
      g.y = worldQuery.getGroundY(spot.x, spot.z);
    }

    if (wantedLevel > prev && sfx) sfx.playWhistle();
    if (onWantedChange) onWantedChange(wantedLevel, 0);
    if (wantedLevel === 1 && prev === 0) {
      if (onToast) onToast('🚨 保卫处注意到了你（1★）！骑车甩开保安或进楼自习可消星！');
    } else if (wantedLevel === 2 && prev < 2) {
      if (onToast) onToast('🚨🚨 保卫处巡逻电驴出动追捕（2★）！快按 Shift 加速逃脱或躲进图书馆！');
    } else if (wantedLevel === 3 && prev < 3) {
      if (onToast) onToast('🚨🚨🚨 全校广播通告（3★）！快进教学楼/宿舍洗白消星！');
    }
  }

  function clearWanted(showMsg = true) {
    if (wantedLevel === 0) return;
    wantedLevel = 0;
    evadeTimer = 0;
    if (onWantedChange) onWantedChange(0, 0);
    if (showMsg && onToast) onToast('😎 成功甩掉保卫处！校园恢复平静~');
  }

  // =========================================================================
  // 2. Timed Campus Quests: Food Delivery ("一粟堂外卖") & Morning Rush ("早八冲刺")
  // =========================================================================
  let activeQuest = null; // { type, title, desc, x, z, targetName, timeLeft, maxTime, rewardMoney, rewardCredits }

  // Towering Golden Navigation Beacon for Active Quest
  const questBeacon = new THREE.Group();
  const qbBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 2.2, 55, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
  );
  qbBeam.position.y = 27.5;
  const qbRing = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 3.8, 32),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  qbRing.rotation.x = -Math.PI / 2;
  qbRing.position.y = 0.25;
  questBeacon.add(qbBeam, qbRing);
  questBeacon.visible = false;
  scene.add(questBeacon);

  function startDeliveryQuest() {
    const entries = (worldQuery.buildingEntrances || []).filter((e) => ['dorm', 'teaching', 'library', 'stadium'].includes(e.cat));
    if (entries.length === 0) return;
    const dest = entries[Math.floor(Math.random() * entries.length)];
    const foods = ['一碗热干面 + 蛋酒', '一粟堂秘制红烧肉饭', '川味麻辣香锅 + 杨枝甘露', '湖北排骨莲藕汤套餐'];
    const food = foods[Math.floor(Math.random() * foods.length)];

    activeQuest = {
      type: 'delivery',
      title: `🛵 跑腿外卖 → ${dest.name}`,
      desc: `限时把「${food}」送到 ${dest.name} 门口的金色光柱！`,
      x: dest.x,
      z: dest.z,
      targetName: dest.name,
      timeLeft: 75,
      maxTime: 75,
      rewardMoney: 25,
      rewardCredits: 1,
    };
    questBeacon.position.set(dest.x, worldQuery.getGroundY(dest.x, dest.z), dest.z);
    questBeacon.visible = true;
    if (onQuestChange) onQuestChange(activeQuest);
    if (onToast) onToast(`🛵 已接单！75秒内送达「${dest.name}」可赚 ¥25 跑腿费！（看金色光柱与小地图）`);
  }

  function startMorningRushQuest() {
    const entries = (worldQuery.buildingEntrances || []).filter((e) => e.cat === 'teaching');
    if (entries.length === 0) return;
    const dest = entries[Math.floor(Math.random() * entries.length)];
    const courses = ['《高等数学》', '《宏观经济学》', '《基础会计学》', '《货币金融学》'];
    const course = courses[Math.floor(Math.random() * courses.length)];

    activeQuest = {
      type: 'rush',
      title: `⏰ 早八极限冲刺 → ${dest.name}`,
      desc: `${course} 马上点名！速骑小电驴冲到 ${dest.name} 门口！`,
      x: dest.x,
      z: dest.z,
      targetName: dest.name,
      timeLeft: 65,
      maxTime: 65,
      rewardMoney: 30,
      rewardCredits: 4,
    };
    questBeacon.position.set(dest.x, worldQuery.getGroundY(dest.x, dest.z), dest.z);
    questBeacon.visible = true;
    if (onQuestChange) onQuestChange(activeQuest);
    if (onToast) onToast(`⏰ 早八警报！65秒内冲到「${dest.name}」不迟到，奖励学分 +4、奖学金 +¥30！`);
  }

  function cancelQuest() {
    activeQuest = null;
    questBeacon.visible = false;
    if (onQuestChange) onQuestChange(null);
  }

  // =========================================================================
  // 3. 藏龙湖 Drivable Swan Electric Boats & Wooden Lakeside Docks
  // =========================================================================
  const boats = [];
  const dockMat = new THREE.MeshStandardMaterial({ color: 0x9c6e44, roughness: 0.82 });

  // Place 2 scenic swan boats in TRUE open Canglong Lake water right beside lakeside wooden docks!
  const boatSpawns = [
    { dockX: 68, dockZ: 82, boatX: 68, boatZ: 93, rot: 2.2, name: '图书馆南岸游船码头' },
    { dockX: -40, dockZ: -106, boatX: -40, boatZ: -118, rot: -1.6, name: '藏龙湖北岸游船码头' },
  ];

  for (let i = 0; i < boatSpawns.length; i++) {
    const bs = boatSpawns[i];
    // Cute wooden dock pier extending slightly into lake
    const pier = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.45, 3.2), dockMat);
    pier.position.set(bs.dockX, 0.68, bs.dockZ);
    pier.receiveShadow = true;
    scene.add(pier);

    const meshObj = createSwanBoat(nightGlowList);
    meshObj.root.position.set(bs.boatX, 0.42, bs.boatZ);
    meshObj.root.rotation.y = bs.rot;
    scene.add(meshObj.root);

    boats.push({
      id: `swan_${i}`,
      name: bs.name,
      meshObj,
      x: bs.boatX,
      y: 0.42,
      z: bs.boatZ,
      yaw: bs.rot,
      playerOwned: false,
      dockX: bs.dockX,
      dockZ: bs.dockZ,
    });
  }

  function findNearestBoat(px, pz, maxDist = 15.0) {
    let best = null;
    let bestD = maxDist;
    for (const b of boats) {
      if (b.playerOwned) continue;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  // =========================================================================
  // 4. Milk-Tea Campus Buddy System (Invite Any Student NPC to Follow & Ride Pillions!)
  // =========================================================================
  let buddyNpc = null;
  let buddyMountedTo = null; // null | 'scooter' | 'boat'
  let buddyPhase = 0;

  function findNearbyInvitableNpc(px, pz, maxDist = 4.6) {
    if (!sandbox) return null;
    let best = null;
    let bestD = maxDist;
    for (const npc of sandbox.npcs) {
      if (npc === buddyNpc || npc.state === 'knocked' || npc.state === 'riding' || npc.state === 'buddy') continue;
      const d = Math.hypot(npc.x - px, npc.z - pz);
      if (d < bestD) {
        bestD = d;
        best = npc;
      }
    }
    return best;
  }

  function recruitBuddy(npc) {
    // Release old buddy gently if replacing
    if (buddyNpc) releaseBuddy();
    buddyNpc = npc;
    buddyNpc.state = 'buddy';
    buddyNpc.char.dizzyGroup.visible = false;
    buddyMountedTo = null;
    return buddyNpc;
  }

  function releaseBuddy() {
    if (!buddyNpc) return;
    if (buddyMountedTo) {
      unmountBuddyTo(buddyNpc.x, buddyNpc.z);
    }
    buddyNpc.state = buddyNpc.rt ? 'walk' : 'wander';
    buddyNpc = null;
  }

  function mountBuddyOnScooter(scooter) {
    if (!buddyNpc || !scooter) return;
    scene.remove(buddyNpc.char.root);
    scooter.meshObj.passengerMount.add(buddyNpc.char.root);
    buddyNpc.char.root.position.set(0, 0, 0);
    buddyNpc.char.root.rotation.set(0, 0, 0);
    buddyNpc.char.shadow.visible = false;
    buddyNpc.char.setPose('sit', 0);
    buddyMountedTo = 'scooter';
  }

  function mountBuddyOnBoat(boat) {
    if (!buddyNpc || !boat) return;
    scene.remove(buddyNpc.char.root);
    boat.meshObj.buddyMount.add(buddyNpc.char.root);
    buddyNpc.char.root.position.set(0, 0, 0);
    buddyNpc.char.root.rotation.set(0, 0, 0);
    buddyNpc.char.shadow.visible = false;
    buddyNpc.char.setPose('sit', 0);
    buddyMountedTo = 'boat';
  }

  function unmountBuddyTo(px, pz) {
    if (!buddyNpc || !buddyMountedTo) return;
    if (buddyNpc.char.root.parent) buddyNpc.char.root.parent.remove(buddyNpc.char.root);
    scene.add(buddyNpc.char.root);
    const safe = worldQuery.findNearestSafeSpot(px + 1.4, pz + 1.4);
    buddyNpc.x = safe.x;
    buddyNpc.z = safe.z;
    buddyNpc.y = worldQuery.getGroundY(safe.x, safe.z);
    buddyNpc.char.root.position.set(buddyNpc.x, buddyNpc.y, buddyNpc.z);
    buddyNpc.char.shadow.visible = true;
    buddyMountedTo = null;
  }

  // =========================================================================
  // 5. Per-Frame Update (Guards Chase, Quest Timer & Arrival, Buddy Follow, Boats Bobbing)
  // =========================================================================
  function update(dt, sec, { isStreetView, isInterior, playerPos, playerYaw, sfx }) {
    if (caughtCooldown > 0) caughtCooldown = Math.max(0, caughtCooldown - dt);

    // Gentle lake bobbing on parked swan boats
    for (const b of boats) {
      if (!b.playerOwned) {
        b.meshObj.hullGroup.position.y = Math.sin(sec * 2.1 + b.x) * 0.06;
        b.meshObj.hullGroup.rotation.z = Math.sin(sec * 1.4 + b.z) * 0.025;
      }
    }

    // Active Quest countdown & arrival detection
    if (activeQuest && isStreetView && !isInterior) {
      activeQuest.timeLeft -= dt;
      qbRing.scale.setScalar(1.0 + Math.sin(sec * 4.5) * 0.14);
      if (onQuestChange) onQuestChange(activeQuest);

      const distToGoal = Math.hypot(playerPos.x - activeQuest.x, playerPos.z - activeQuest.z);
      if (distToGoal <= 11.5) {
        const done = activeQuest;
        cancelQuest();
        if (sfx) sfx.playChime();
        if (onReward) onReward(done.rewardMoney, done.rewardCredits);
        if (onToast) {
          onToast(
            done.type === 'delivery'
              ? `🎉 外卖送达「${done.targetName}」！顾客五星好评：校园卡 +¥${done.rewardMoney} · 学分 +${done.rewardCredits}`
              : `🏆 早八极限打卡成功！准时抵达「${done.targetName}」：学分 +${done.rewardCredits} · 奖学金 +¥${done.rewardMoney}`
          );
        }
      } else if (activeQuest.timeLeft <= 0) {
        const failed = activeQuest;
        cancelQuest();
        if (onToast) {
          onToast(
            failed.type === 'delivery'
              ? '😅 外卖超时啦，下次骑小电驴按 Shift 加速冲刺吧！'
              : '😅 早八差点就赶上了，下次提前抢辆小电驴狂飙！'
          );
        }
      }
    }

    // Buddy NPC following player smoothly on foot
    if (buddyNpc && !buddyMountedTo && isStreetView && !isInterior) {
      const dx = playerPos.x - buddyNpc.x;
      const dz = playerPos.z - buddyNpc.z;
      const d = Math.hypot(dx, dz);
      if (d > 28) {
        // Snap closer if player teleported!
        const safe = worldQuery.findNearestSafeSpot(playerPos.x - 2.0, playerPos.z - 2.0);
        buddyNpc.x = safe.x;
        buddyNpc.z = safe.z;
      } else if (d > 2.2) {
        const spd = d > 6 ? 8.5 : 4.6;
        const nx = buddyNpc.x + (dx / d) * spd * dt;
        const nz = buddyNpc.z + (dz / d) * spd * dt;
        if (worldQuery.canStandAt(nx, nz)) {
          buddyNpc.x = nx;
          buddyNpc.z = nz;
        }
        buddyNpc.yaw = Math.atan2(dx, dz);
        buddyPhase += dt * (d > 6 ? 12.0 : 8.0);
        buddyNpc.char.setPose(d > 6 ? 'run' : 'walk', buddyPhase);
      } else {
        buddyNpc.char.setPose('idle', sec);
      }
      buddyNpc.y = worldQuery.getGroundY(buddyNpc.x, buddyNpc.z);
      buddyNpc.char.root.position.set(buddyNpc.x, buddyNpc.y, buddyNpc.z);
      buddyNpc.char.root.rotation.y = buddyNpc.yaw;
    }

    // Security Guards Patrol & Wanted Chase Logic
    let minGuardDist = Infinity;
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i];
      if (g.shoutCd > 0) g.shoutCd -= dt;

      // Flash red/blue siren lights on patrol scooters when wanted!
      if (g.sirenL && g.sirenR) {
        const flash = wantedLevel > 0 ? Math.floor(sec * 8) % 2 : 0;
        g.sirenL.material.color.setHex(wantedLevel > 0 && flash === 0 ? 0xff2222 : 0x551111);
        g.sirenR.material.color.setHex(wantedLevel > 0 && flash === 1 ? 0x3b82f6 : 0x112255);
      }

      if (wantedLevel > 0 && isStreetView && !isInterior) {
        // Active chase! (1★ = foot guards, 2★+ = mounted patrol scooters join at high speed!)
        const activePursuer = !g.mounted || wantedLevel >= 2;
        if (!activePursuer) continue;

        const dx = playerPos.x - g.x;
        const dz = playerPos.z - g.z;
        const d = Math.hypot(dx, dz);
        if (d < minGuardDist) minGuardDist = d;

        if (d < 2.4 && caughtCooldown <= 0) {
          // Caught by campus security!
          caughtCooldown = 4.0;
          clearWanted(false);
          if (sfx) sfx.playWhistle();
          if (onCaught) onCaught();
          break;
        }

        const chaseSpd = g.mounted ? 11.5 + wantedLevel * 1.8 : 6.4 + wantedLevel * 0.6;
        if (d > 1.2) {
          const stepX = (dx / d) * chaseSpd * dt;
          const stepZ = (dz / d) * chaseSpd * dt;
          if (worldQuery.canStandAt(g.x + stepX, g.z + stepZ)) {
            g.x += stepX;
            g.z += stepZ;
          } else if (worldQuery.canStandAt(g.x + stepX, g.z)) {
            g.x += stepX;
          } else if (worldQuery.canStandAt(g.x, g.z + stepZ)) {
            g.z += stepZ;
          }
          g.yaw = Math.atan2(dx, dz);
          g.y = worldQuery.getGroundY(g.x, g.z);
        }

        if (g.patrolScooter) {
          g.patrolScooter.root.position.set(g.x, g.y, g.z);
          g.patrolScooter.root.rotation.y = g.yaw;
          g.patrolScooter.frontWheel.rotation.x += chaseSpd * dt * 3;
          g.patrolScooter.rearWheel.rotation.x += chaseSpd * dt * 3;
        } else {
          g.phase += dt * 12.5;
          g.char.root.position.set(g.x, g.y, g.z);
          g.char.root.rotation.y = g.yaw;
          g.char.setPose('run', g.phase);
        }

        if (d < 22 && g.shoutCd <= 0) {
          g.shoutCd = 6.5;
          if (onToast) onToast(`👮 保安大叔：“${GUARD_QUOTES[Math.floor(Math.random() * GUARD_QUOTES.length)]}”`);
        }
      } else {
        // Calm idle patrol around home station
        const tx = g.homeX + Math.sin(sec * 0.35 + i * 2) * 8;
        const tz = g.homeZ + Math.cos(sec * 0.35 + i * 2) * 8;
        const dx = tx - g.x;
        const dz = tz - g.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.6) {
          const spd = 2.0;
          if (worldQuery.canStandAt(g.x + (dx / d) * spd * dt, g.z + (dz / d) * spd * dt)) {
            g.x += (dx / d) * spd * dt;
            g.z += (dz / d) * spd * dt;
            g.yaw = Math.atan2(dx, dz);
          }
          g.y = worldQuery.getGroundY(g.x, g.z);
          if (g.patrolScooter) {
            g.patrolScooter.root.position.set(g.x, g.y, g.z);
            g.patrolScooter.root.rotation.y = g.yaw;
          } else {
            g.phase += dt * 6.0;
            g.char.root.position.set(g.x, g.y, g.z);
            g.char.root.rotation.y = g.yaw;
            g.char.setPose('walk', g.phase);
          }
        }
      }
    }

    // Heat cooldown when player outruns guards (> 42m away!)
    if (wantedLevel > 0 && isStreetView && !isInterior) {
      if (minGuardDist > 42) {
        evadeTimer += dt;
        if (onWantedChange) onWantedChange(wantedLevel, Math.min(1, evadeTimer / EVADE_NEEDED));
        if (evadeTimer >= EVADE_NEEDED) {
          clearWanted(true);
        }
      } else {
        evadeTimer = Math.max(0, evadeTimer - dt * 0.5);
        if (onWantedChange) onWantedChange(wantedLevel, Math.min(1, evadeTimer / EVADE_NEEDED));
      }
    }
  }

  return {
    update,
    reportMischief,
    clearWanted,
    setGuardImmune,
    getWantedLevel: () => wantedLevel,
    startDeliveryQuest,
    startMorningRushQuest,
    cancelQuest,
    getActiveQuest: () => activeQuest,
    findNearestBoat,
    boats,
    findNearbyInvitableNpc,
    recruitBuddy,
    releaseBuddy,
    mountBuddyOnScooter,
    mountBuddyOnBoat,
    unmountBuddyTo,
    hasBuddy: () => Boolean(buddyNpc),
    guards,
  };
}
