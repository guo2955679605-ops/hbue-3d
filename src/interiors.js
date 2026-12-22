import * as THREE from 'three';
import { createHumanCharacter } from './characters.js';

// Helper: crisp canvas signage for blackboards, canteen windows, motto walls
function makeInteriorSign(title, subtitle = '', bg = '#183459', fg = '#ffffff', accent = '#f6d365') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText(title, 256, subtitle ? 64 : 82);
  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = '26px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(subtitle, 256, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTexture(style) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (style === 'wood' || style === 'gym') {
    ctx.fillStyle = style === 'gym' ? '#d49d62' : '#c49664';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(60,30,10,0.06)';
      ctx.fillRect(0, y, 256, 30);
      ctx.fillStyle = 'rgba(70,40,15,0.16)';
      ctx.fillRect(0, y + 30, 256, 2);
    }
  } else {
    // Clean ceramic / terrazzo tile
    ctx.fillStyle = style === 'canteen' ? '#ece6dc' : '#e6e4de';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(130, 125, 118, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Create a glowing floor interaction ring inside rooms
function createZoneRing(colorHex, radius = 1.15) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.72, radius, 28),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.68, 24),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
  );
  disc.rotation.x = -Math.PI / 2;
  g.add(ring, disc);
  g.position.y = 0.04;
  return g;
}

// Common room shell (floor, ceiling, 4 walls, windows, warm ceiling lamps, exit door)
function buildRoomShell(scene, W, D, H, floorStyle, wallHex = 0xf4efe6) {
  const floorMat = new THREE.MeshStandardMaterial({ map: makeFloorTexture(floorStyle), roughness: 0.65 });
  const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xded7cb, roughness: 0.75 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.9 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xbde2fa,
    emissive: new THREE.Color(0x9ed2f7),
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  scene.add(ceil);

  // 4 Walls
  const wN = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.35), wallMat);
  wN.position.set(0, H / 2, -D / 2);
  wN.receiveShadow = true;
  const wS = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.35), wallMat);
  wS.position.set(0, H / 2, D / 2);
  const wW = new THREE.Mesh(new THREE.BoxGeometry(0.35, H, D), wallMat);
  wW.position.set(-W / 2, H / 2, 0);
  const wE = new THREE.Mesh(new THREE.BoxGeometry(0.35, H, D), wallMat);
  wE.position.set(W / 2, H / 2, 0);
  scene.add(wN, wS, wW, wE);

  // Baseboard molding
  const baseN = new THREE.Mesh(new THREE.BoxGeometry(W, 0.18, 0.42), trimMat);
  baseN.position.set(0, 0.09, -D / 2);
  scene.add(baseN);

  // Daylight windows on East wall
  const nWin = Math.max(2, Math.floor(D / 5.5));
  for (let i = 0; i < nWin; i++) {
    const wz = -D * 0.35 + (nWin > 1 ? (i / (nWin - 1)) * (D * 0.7) : 0);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, Math.min(2.2, H * 0.52)), winMat);
    pane.position.set(W / 2 - 0.2, H * 0.56, wz);
    pane.rotation.y = -Math.PI / 2;
    scene.add(pane);
  }

  // Ceiling LED panels
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
  for (let gx = -1; gx <= 1; gx += 2) {
    for (let gz = -1; gz <= 1; gz += 2) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.55), lampMat);
      panel.position.set(gx * W * 0.24, H - 0.06, gz * D * 0.24);
      scene.add(panel);
    }
  }

  // South Exit Door Frame + Glowing Exit Sign
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.65 });
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.45, 0.18), doorFrameMat);
  doorPanel.position.set(0, 1.22, D / 2 - 0.22);
  const exitBadge = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.44),
    new THREE.MeshBasicMaterial({ map: makeInteriorSign('安全出口 EXIT', '', '#15803d', '#ffffff', '#86efac') })
  );
  exitBadge.position.set(0, 2.72, D / 2 - 0.22);
  exitBadge.rotation.y = Math.PI;
  scene.add(doorPanel, exitBadge);

  // Interior Warm Lighting
  scene.add(new THREE.HemisphereLight(0xfffcf5, 0xc7bfb2, 0.92));
  const dir = new THREE.DirectionalLight(0xfff7e6, 0.95);
  dir.position.set(W * 0.45, H * 0.9, D * 0.2);
  scene.add(dir);
  const fill = new THREE.PointLight(0xffe9c7, 26, Math.max(W, D) * 1.6, 1.4);
  fill.position.set(0, H - 0.8, 0);
  scene.add(fill);
}

// =========================================================================
// 6 Dedicated Detailed 3D Interior Scene Builders (Dorm, Classroom, Canteen, Library, Gym, Hall)
// =========================================================================

function buildDormInterior(scene, buildingName) {
  const W = 9.6, D = 10.6, H = 3.8;
  buildRoomShell(scene, W, D, H, 'tile', 0xf7f1e6);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.68 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.3 });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0xeadcc9, roughness: 0.65 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.72 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
  const quiltColors = [0x4a89c7, 0xe88ca5, 0x5ca87c, 0x7c8db5];

  // 4 Iconic Chinese University "Loft Bed + Desk" Sets (上床下桌)
  const bedCoords = [
    [-3.45, -2.8, Math.PI / 2, 0],
    [-3.45, 1.4, Math.PI / 2, 1],
    [3.45, -2.8, -Math.PI / 2, 2],
    [3.45, 1.4, -Math.PI / 2, 3],
  ];
  for (const [bx, bz, rot, idx] of bedCoords) {
    const bg = new THREE.Group();
    // 4 metal loft posts
    for (const px of [-1.05, 1.05]) {
      for (const pz of [-0.52, 0.52]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.25, 6), frameMat);
        post.position.set(px, 1.12, pz);
        bg.add(post);
      }
    }
    // Lower study desk & bookshelf hutch
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.96), deskMat);
    deskTop.position.set(0, 0.78, 0);
    bg.add(deskTop);
    const wardrobe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.72, 0.92), woodMat);
    wardrobe.position.set(-0.74, 0.86, 0);
    bg.add(wardrobe);
    // Laptop on desk
    const lapBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.30), frameMat);
    lapBase.position.set(0.32, 0.84, 0.05);
    const lapLid = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.03), screenMat);
    lapLid.position.set(0.32, 0.98, -0.09);
    lapLid.rotation.x = -0.18;
    bg.add(lapBase, lapLid);

    // Desk chair
    const chSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), chairMat);
    chSeat.position.set(0.32, 0.46, 0.65);
    const chBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.06), chairMat);
    chBack.position.set(0.32, 0.72, 0.86);
    bg.add(chSeat, chBack);

    // Upper loft bunk mattress, quilt & pillow
    const bunkBase = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.10, 1.04), frameMat);
    bunkBase.position.set(0, 1.76, 0);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.14, 0.96), new THREE.MeshStandardMaterial({ color: 0xfaf8f4, roughness: 0.85 }));
    mattress.position.set(0, 1.88, 0);
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.94), new THREE.MeshStandardMaterial({ color: quiltColors[idx], roughness: 0.9 }));
    quilt.position.set(-0.22, 1.94, 0);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.64), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
    pillow.position.set(0.72, 1.98, 0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.26, 0.04), frameMat);
    rail.position.set(-0.25, 2.02, 0.51);
    bg.add(bunkBase, mattress, quilt, pillow, rail);

    bg.position.set(bx, 0, bz);
    bg.rotation.y = rot;
    scene.add(bg);
  }

  // Wall Air Conditioner & Dorm Welcome Sign on North Wall
  const ac = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.36, 0.28), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
  ac.position.set(0, 3.05, -D / 2 + 0.3);
  const dormSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.95),
    new THREE.MeshBasicMaterial({ map: makeInteriorSign(`${buildingName} · 408 寝室`, '温馨家园 · 休息恢复精力', '#1e4d8c', '#ffffff', '#93c5fd') })
  );
  dormSign.position.set(0, 2.15, -D / 2 + 0.22);
  scene.add(ac, dormSign);

  // Roommate NPC sitting at desk #3
  const roommate = createHumanCharacter({
    gender: 'male', hairStyle: 1, topColor: 0x3b8f72, pantsColor: 0x2d3748, hasBag: false,
  });
  roommate.root.position.set(2.35, 0.0, -2.5);
  roommate.root.rotation.y = Math.PI / 2;
  roommate.setPose('sit', 0);
  scene.add(roommate.root);

  const interactables = [
    {
      id: 'sleep', x: -2.0, z: -2.6, radius: 2.2, color: 0x38bdf8,
      label: '😴 按 E 上床休息（精力全满 + 推进时间）',
      action: 'dorm_sleep',
    },
    {
      id: 'wardrobe', x: 2.0, z: 1.5, radius: 2.0, color: 0xf472b6,
      label: '👔 按 E 打开寝室衣柜换装 / 校园商店',
      action: 'open_wardrobe',
    },
    {
      id: 'study_desk', x: -2.0, z: 1.5, radius: 2.0, color: 0xa78bfa,
      label: '💻 按 E 寝室电脑复习（学分 +1）',
      action: 'dorm_study',
    },
    {
      id: 'exit', x: 0, z: D / 2 - 1.25, radius: 2.0, color: 0x22c55e,
      label: '🚪 按 E 走出宿舍楼',
      action: 'exit',
    },
  ];
  for (const it of interactables) {
    const r = createZoneRing(it.color, 1.05);
    r.position.set(it.x, 0.04, it.z);
    scene.add(r);
  }
  return {
    bounds: { minX: -W / 2 + 0.8, maxX: W / 2 - 0.8, minZ: -D / 2 + 1.0, maxZ: D / 2 - 0.8 },
    spawn: { x: 0, z: D / 2 - 2.3, yaw: Math.PI },
    interactables,
    npcs: [roommate],
  };
}

function buildClassroomInterior(scene, buildingName) {
  const W = 16.0, D = 16.5, H = 4.6;
  buildRoomShell(scene, W, D, H, 'tile', 0xf3f0e8);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc99c66, roughness: 0.65 });
  const deskLegMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55 });
  const podiumMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.8 });

  // Raised Lecture Platform + Classic Green Chalkboard with HBUE Economics Notes!
  const stage = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.32, 3.2), podiumMat);
  stage.position.set(0, 0.16, -D / 2 + 1.8);
  scene.add(stage);

  const boardTex = makeInteriorSign(
    `${buildingName} · 302 阶梯教室`,
    '《宏观经济学》 IS-LM 模型与财政货币政策  ·  厚德博学 经世济民',
    '#1c4a38', '#f5f8f2', '#fcd34d'
  );
  const board = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.1, 0.12), [woodMat, woodMat, woodMat, woodMat, new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.7 }), woodMat]);
  board.position.set(0, 2.35, -D / 2 + 0.30);
  scene.add(board);

  // Lecturer Podium Desk
  const lectern = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.85), woodMat);
  lectern.position.set(0, 0.84, -D / 2 + 2.4);
  scene.add(lectern);

  // Professor NPC lecturing at podium!
  const prof = createHumanCharacter({
    gender: 'male', hairStyle: 1, hairColor: 0x4b5563, topColor: 0x334155, innerColor: 0xffffff, pantsColor: 0x1e293b, hasBag: false,
  });
  prof.root.position.set(0.3, 0.32, -D / 2 + 1.65);
  prof.root.rotation.y = 0; // Facing students
  prof.setPose('idle', 0);
  scene.add(prof.root);

  // 4 Rows of Student Desks + 12 Seated Classmates (leave row 1 center seat empty for Player!)
  const npcs = [prof];
  const shirtCols = [0x2b6cb0, 0xe88ca5, 0x3f8f72, 0xe8b54c, 0x6b7280, 0xd46a55];
  for (let row = 0; row < 4; row++) {
    const rz = -2.2 + row * 2.45;
    for (const colX of [-4.2, 0, 4.2]) {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.66), woodMat);
      desk.position.set(colX, 0.78, rz);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.76, 0.12), deskLegMat);
      leg.position.set(colX, 0.38, rz);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.07, 0.42), woodMat);
      bench.position.set(colX, 0.45, rz + 0.62);
      scene.add(desk, leg, bench);

      // Place seated classmates (skip front-center seat so Player can sit there!)
      if (!(row === 0 && colX === 0)) {
        const idx = row * 3 + (colX > 0 ? 2 : colX < 0 ? 0 : 1);
        const st = createHumanCharacter({
          gender: idx % 2 === 0 ? 'female' : 'male',
          hairStyle: idx % 2 === 0 ? (idx % 4 === 0 ? 2 : 3) : 0,
          topColor: shirtCols[idx % shirtCols.length],
          hasBag: false,
        });
        st.root.position.set(colX + (idx % 2 === 0 ? -0.65 : 0.65), 0.0, rz + 0.56);
        st.root.rotation.y = Math.PI; // Facing blackboard
        st.setPose('sit', 0);
        scene.add(st.root);
        npcs.push(st);
      }
    }
  }

  const interactables = [
    {
      id: 'attend_class', x: 0, z: -1.5, radius: 2.3, color: 0x3b82f6,
      label: '📖 按 E 坐下上课（趣味问答 · 学分 +2 · 奖学金 +¥15）',
      action: 'attend_class',
    },
    {
      id: 'ask_prof', x: 0, z: -4.4, radius: 2.2, color: 0xf59e0b,
      label: '👨‍🏫 按 E 向教授请教专业问题（学分 +1）',
      action: 'ask_prof',
    },
    {
      id: 'exit', x: 0, z: D / 2 - 1.25, radius: 2.1, color: 0x22c55e,
      label: '🚪 按 E 走出教学楼',
      action: 'exit',
    },
  ];
  for (const it of interactables) {
    const r = createZoneRing(it.color, 1.15);
    r.position.set(it.x, 0.04, it.z);
    scene.add(r);
  }
  return {
    bounds: { minX: -W / 2 + 0.9, maxX: W / 2 - 0.9, minZ: -D / 2 + 3.4, maxZ: D / 2 - 0.9 },
    spawn: { x: 0, z: D / 2 - 2.4, yaw: Math.PI },
    interactables,
    npcs,
  };
}

function buildCanteenInterior(scene, buildingName) {
  const W = 18.0, D = 16.5, H = 4.8;
  buildRoomShell(scene, W, D, H, 'canteen', 0xf8f3eb);

  const counterMat = new THREE.MeshStandardMaterial({ color: 0xdfd9cf, roughness: 0.5 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.35, roughness: 0.1 });
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xf2ece2, roughness: 0.55 });
  const seatColors = [0xd96b4e, 0x3a82a8, 0xe8a846, 0x4e9972];

  // 4 Authentic HBUE Canteen Food Windows along North Wall!
  const windows = [
    { x: -6.2, title: '1号 武汉热干面', sub: '热干面 ¥6 · 蛋酒豆皮 ¥8', bg: '#b8422e', dishCol: 0xd99b43 },
    { x: -2.1, title: '2号 楚菜小炒窗', sub: '排骨藕汤 ¥15 · 红烧肉饭 ¥14', bg: '#1b4b8a', dishCol: 0xc25438 },
    { x: 2.1, title: '3号 麻辣香锅窗', sub: '川味香锅 ¥18 · 重庆小面 ¥11', bg: '#a33327', dishCol: 0xd9483b },
    { x: 6.2, title: '4号 鲜果茶饮窗', sub: '杨枝甘露 ¥9 · 鲜奶轻食 ¥12', bg: '#277a5c', dishCol: 0xf5be4f },
  ];

  // Long stainless steel serving counter spanning all 4 windows
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(16.6, 1.05, 1.5), counterMat);
  counterBase.position.set(0, 0.52, -D / 2 + 2.5);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.08, 1.65), steelMat);
  counterTop.position.set(0, 1.08, -D / 2 + 2.5);
  const sneezeGuard = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.72, 0.06), glassMat);
  sneezeGuard.position.set(0, 1.48, -D / 2 + 3.15);
  scene.add(counterBase, counterTop, sneezeGuard);

  const npcs = [];
  const interactables = [];

  windows.forEach((win, i) => {
    // Illuminated menu lightbox above each window
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.75, 1.12),
      new THREE.MeshBasicMaterial({ map: makeInteriorSign(win.title, win.sub, win.bg, '#ffffff', '#fde68a') })
    );
    sign.position.set(win.x, 3.15, -D / 2 + 1.85);
    scene.add(sign);

    // Warm food trays filled with colorful dishes
    for (let t = -1; t <= 1; t++) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.55), steelMat);
      tray.position.set(win.x + t * 0.96, 1.18, -D / 2 + 2.45);
      const food = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.45), new THREE.MeshStandardMaterial({ color: t === 0 ? win.dishCol : t < 0 ? 0x569e4a : 0xe8c36b, roughness: 0.7 }));
      food.position.set(win.x + t * 0.96, 1.26, -D / 2 + 2.45);
      scene.add(tray, food);
    }

    // Friendly Cafeteria Auntie / Chef NPC standing behind the window!
    const chef = createHumanCharacter({
      gender: i % 2 === 0 ? 'female' : 'male',
      hairStyle: 4, // Chef cap!
      topColor: 0xffffff,
      innerColor: 0xe2e8f0,
      pantsColor: 0x334155,
      hasBag: false,
    });
    chef.root.position.set(win.x, 0, -D / 2 + 1.15);
    chef.root.rotation.y = 0;
    chef.setPose('idle', i);
    scene.add(chef.root);
    npcs.push(chef);

    // Walk-up ordering zone right in front of each window!
    const it = {
      id: `window_${i}`,
      x: win.x,
      z: -D / 2 + 4.2,
      radius: 1.9,
      color: 0xf59e0b,
      label: `🥢 按 E 在「${win.title}」刷卡点餐`,
      action: 'canteen_order',
      windowIndex: i,
    };
    interactables.push(it);
    const ring = createZoneRing(it.color, 1.05);
    ring.position.set(it.x, 0.04, it.z);
    scene.add(ring);
  });

  // 6 Dining Booth Tables + Diners across the Canteen Hall
  for (let row = 0; row < 2; row++) {
    for (let col = -1; col <= 1; col++) {
      const tx = col * 5.0;
      const tz = 0.6 + row * 3.6;
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 1.15), tableMat);
      top.position.set(tx, 0.78, tz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.74, 0.55), steelMat);
      base.position.set(tx, 0.37, tz);
      scene.add(top, base);

      const sMat = new THREE.MeshStandardMaterial({ color: seatColors[(row * 3 + col + 2) % 4], roughness: 0.6 });
      for (const s of [-1, 1]) {
        const stool = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.42), sMat);
        stool.position.set(tx, 0.46, tz + s * 0.92);
        scene.add(stool);
      }

      // Add a dining student at some tables
      if ((row + col) % 2 === 0) {
        const diner = createHumanCharacter({
          gender: row === 0 ? 'female' : 'male',
          hairStyle: row === 0 ? 2 : 0,
          topColor: seatColors[(row + col + 3) % 4],
          hasBag: false,
        });
        diner.root.position.set(tx - 0.5, 0, tz - 0.85);
        diner.root.rotation.y = 0;
        diner.setPose('sit', 0);
        scene.add(diner.root);
        npcs.push(diner);
      }
    }
  }

  // Exit zone
  const exitZone = {
    id: 'exit', x: 0, z: D / 2 - 1.25, radius: 2.1, color: 0x22c55e,
    label: `🚪 按 E 走出${buildingName}`,
    action: 'exit',
  };
  interactables.push(exitZone);
  const er = createZoneRing(exitZone.color, 1.15);
  er.position.set(exitZone.x, 0.04, exitZone.z);
  scene.add(er);

  return {
    bounds: { minX: -W / 2 + 0.9, maxX: W / 2 - 0.9, minZ: -D / 2 + 3.6, maxZ: D / 2 - 0.9 },
    spawn: { x: 0, z: D / 2 - 2.4, yaw: Math.PI },
    interactables,
    npcs,
  };
}

function buildLibraryInterior(scene) {
  const W = 18.5, D = 17.5, H = 5.6;
  buildRoomShell(scene, W, D, H, 'wood', 0xf3eee4);

  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.72 });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.6 });
  const lampShadeMat = new THREE.MeshStandardMaterial({ color: 0x216e4e, emissive: new THREE.Color(0x14532d), emissiveIntensity: 0.35, roughness: 0.4 });
  const bookColors = [0x1e4d8c, 0xb84a39, 0x2e7d5b, 0xd49b38, 0x5b4d7c, 0x3b6e8c];

  // Grand Library Banner on North Wall
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.5),
    new THREE.MeshBasicMaterial({ map: makeInteriorSign('湖北经济学院图书馆 · 藏龙阅览大厅', '静心研学 · 博览群书 · 经世济民', '#183459', '#f8fafc', '#f2cf7e') })
  );
  banner.position.set(0, 3.6, -D / 2 + 0.25);
  scene.add(banner);

  // Towering Wooden Bookshelf Aisles on West & East wings filled with colorful book rows!
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const sx = side * 6.4;
      const sz = -4.5 + row * 3.8;
      const rack = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.7, 0.52), shelfMat);
      rack.position.set(sx, 1.35, sz);
      scene.add(rack);
      for (let tier = 0; tier < 4; tier++) {
        const books = new THREE.Mesh(
          new THREE.BoxGeometry(3.1, 0.34, 0.56),
          new THREE.MeshStandardMaterial({ color: bookColors[(row * 4 + tier + (side > 0 ? 2 : 0)) % bookColors.length], roughness: 0.75 })
        );
        books.position.set(sx, 0.45 + tier * 0.62, sz);
        scene.add(books);
      }
    }
  }

  // Central Long Study Tables with Iconic Emerald Reading Lamps
  const npcs = [];
  for (let row = 0; row < 2; row++) {
    const tz = -2.2 + row * 4.2;
    const table = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.1, 1.5), deskMat);
    table.position.set(0, 0.78, tz);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.74, 0.8), shelfMat);
    legs.position.set(0, 0.37, tz);
    scene.add(table, legs);

    for (const lx of [-1.8, 0, 1.8]) {
      const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.24, 10), lampShadeMat);
      lamp.position.set(lx, 1.24, tz);
      scene.add(lamp);
    }

    // Quiet studying students
    const scholar = createHumanCharacter({
      gender: row === 0 ? 'female' : 'male',
      hairStyle: row === 0 ? 3 : 1,
      topColor: row === 0 ? 0x6b93c4 : 0x3b4d63,
      hasBag: false,
    });
    scholar.root.position.set(row === 0 ? -1.8 : 1.8, 0, tz + 0.95);
    scholar.root.rotation.y = Math.PI;
    scholar.setPose('sit', 0);
    scene.add(scholar.root);
    npcs.push(scholar);
  }

  const interactables = [
    {
      id: 'lib_study', x: 0, z: -0.9, radius: 2.3, color: 0x3b82f6,
      label: '📚 按 E 沉浸自习（学分 +3 · 奖学金 +¥10）',
      action: 'lib_study',
    },
    {
      id: 'lib_borrow', x: -4.2, z: -4.5, radius: 2.2, color: 0xf59e0b,
      label: '📖 按 E 翻阅珍藏经济典籍（学分 +1）',
      action: 'lib_book',
    },
    {
      id: 'exit', x: 0, z: D / 2 - 1.25, radius: 2.1, color: 0x22c55e,
      label: '🚪 按 E 走出图书馆',
      action: 'exit',
    },
  ];
  for (const it of interactables) {
    const r = createZoneRing(it.color, 1.15);
    r.position.set(it.x, 0.04, it.z);
    scene.add(r);
  }
  return {
    bounds: { minX: -W / 2 + 1.0, maxX: W / 2 - 1.0, minZ: -D / 2 + 1.2, maxZ: D / 2 - 1.0 },
    spawn: { x: 0, z: D / 2 - 2.6, yaw: Math.PI },
    interactables,
    npcs,
  };
}

function buildGymInterior(scene) {
  const W = 20.0, D = 18.0, H = 6.8;
  buildRoomShell(scene, W, D, H, 'gym', 0xe8edf2);

  // Crisp White Indoor Basketball Court Lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const centerCircle = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.88, 32), lineMat);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.02;
  const halfLine = new THREE.Mesh(new THREE.PlaneGeometry(W - 3.0, 0.12), lineMat);
  halfLine.rotation.x = -Math.PI / 2;
  halfLine.position.y = 0.02;
  scene.add(centerCircle, halfLine);

  // Twin Indoor Basketball Hoops (North & South ends)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45, metalness: 0.4 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75, roughness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const gz = side * (D / 2 - 1.6);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.4, 0.45), poleMat);
    pole.position.set(0, 1.7, gz);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.15, 0.08), boardMat);
    board.position.set(0, 3.3, gz - side * 0.65);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 6, 16), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 3.0, gz - side * 0.98);
    scene.add(pole, board, rim);
  }

  // Live 3D Basketball for interactive parabolic shooting minigame!
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62 })
  );
  ball.position.set(0.6, 0.24, -1.0);
  ball.castShadow = true;
  scene.add(ball);

  const playerNpc = createHumanCharacter({
    gender: 'male', hairStyle: 4, topColor: 0xd9483b, pantsColor: 0x1e293b, hasBag: false,
  });
  playerNpc.root.position.set(-3.2, 0, -2.5);
  playerNpc.root.rotation.y = 0.7;
  playerNpc.setPose('idle', 0);
  scene.add(playerNpc.root);

  const interactables = [
    {
      id: 'play_bball', x: 0, z: -1.5, radius: 2.6, color: 0xf97316,
      label: '🏀 按 E 开启 30 秒 3D 蓄力投篮挑战赛！',
      action: 'gym_minigame',
    },
    {
      id: 'exit', x: 0, z: D / 2 - 1.35, radius: 2.2, color: 0x22c55e,
      label: '🚪 按 E 走出室内体育馆',
      action: 'exit',
    },
  ];
  for (const it of interactables) {
    const r = createZoneRing(it.color, 1.25);
    r.position.set(it.x, 0.04, it.z);
    scene.add(r);
  }
  return {
    bounds: { minX: -W / 2 + 1.0, maxX: W / 2 - 1.0, minZ: -D / 2 + 2.4, maxZ: D / 2 - 1.2 },
    spawn: { x: 0, z: D / 2 - 2.6, yaw: Math.PI },
    interactables,
    npcs: [playerNpc],
    gymBall: ball,
    hoopPos: new THREE.Vector3(0, 3.02, -(D / 2 - 1.6) + 0.98),
  };
}

function buildAdminHallInterior(scene, buildingName) {
  const W = 15.5, D = 14.5, H = 5.2;
  buildRoomShell(scene, W, D, H, 'tile', 0xf6f2ea);

  // Grand School Motto Wall Plaque
  const wallArt = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.0),
    new THREE.MeshBasicMaterial({ map: makeInteriorSign('厚德 · 博学 · 经世 · 济民', `${buildingName} · 湖北经济学院师生服务中心`, '#8c2d23', '#fef3c7', '#fbbf24') })
  );
  wallArt.position.set(0, 3.0, -D / 2 + 0.25);
  scene.add(wallArt);

  // Service Desk + Staff NPC
  const desk = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.05, 1.1), new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.55 }));
  desk.position.set(0, 0.52, -3.2);
  scene.add(desk);

  const staff = createHumanCharacter({
    gender: 'female', hairStyle: 2, topColor: 0x1b4b8a, innerColor: 0xffffff, pantsColor: 0x1e293b, hasBag: false,
  });
  staff.root.position.set(0, 0, -4.2);
  staff.setPose('idle', 0);
  scene.add(staff.root);

  const interactables = [
    {
      id: 'scholarship', x: 0, z: -1.7, radius: 2.3, color: 0xf59e0b,
      label: '🏅 按 E 办理奖学金/一卡通充值（校园卡 +¥50）',
      action: 'admin_stipend',
    },
    {
      id: 'exit', x: 0, z: D / 2 - 1.25, radius: 2.1, color: 0x22c55e,
      label: `🚪 按 E 走出${buildingName}`,
      action: 'exit',
    },
  ];
  for (const it of interactables) {
    const r = createZoneRing(it.color, 1.15);
    r.position.set(it.x, 0.04, it.z);
    scene.add(r);
  }
  return {
    bounds: { minX: -W / 2 + 1.0, maxX: W / 2 - 1.0, minZ: -D / 2 + 3.8, maxZ: D / 2 - 0.9 },
    spawn: { x: 0, z: D / 2 - 2.4, yaw: Math.PI },
    interactables,
    npcs: [staff],
  };
}

// =========================================================================
// Main Standalone Interior Scene Controller (Zero-Lag Scene Swapping!)
// =========================================================================
export function createInteriorManager({ canvas, onTriggerAction, onPromptChange, onExit, onHoopsUpdate, onHoopsEnd }) {
  let active = false;
  let interiorScene = null;
  let interiorCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.15, 120);
  let roomData = null;
  let currentBuilding = null;

  // 3D Basketball Shooting Minigame State
  const hoops = {
    playing: false,
    timeLeft: 30,
    score: 0,
    streak: 0,
    meter: 0.5,      // 0..1 oscillating power bar (0.38..0.62 = SWISH!)
    meterDir: 1,
    shot: null,      // { start, end, peakY, t, dur, isMake }
  };

  // Player state inside room
  const pos = new THREE.Vector3(0, 0, 4);
  let yaw = 0;         // Camera look yaw (0 looks along -Z into the room!)
  let targetYaw = 0;
  let pitch = -0.10;
  let targetPitch = -0.10;
  let avatarYaw = Math.PI;
  let walkCycle = 0;
  let activePrompt = null;

  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const joy = { x: 0, y: 0 };

  // Reuse our crisp articulated Hero model inside the interior scene
  const hero = createHumanCharacter({
    isHero: true,
    gender: 'male',
    hairStyle: 4,
    skinColor: '#f5cfa8',
    hairColor: 0x1c1816,
    topColor: 0x1b4b8a,
    innerColor: 0xf8fafc,
    pantsColor: 0x263140,
    shoeColor: 0xf4f6f9,
    bagColor: 0xd97336,
    hasBag: true,
  });

  // Pointer drag look inside room (multi-touch safe via pointerId!)
  let dragging = false;
  let dragPointerId = null;
  let lastX = 0, lastY = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (!active || (e.button !== 0 && e.pointerType === 'mouse') || dragging) return;
    dragging = true;
    dragPointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!active || !dragging || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0062 : 0.0046;
    targetYaw -= dx * sens;
    targetPitch = Math.max(-0.48, Math.min(0.42, targetPitch - dy * (sens * 0.80)));
  });
  function stopInteriorDrag(e) {
    if (dragging && e.pointerId === dragPointerId) {
      dragging = false;
      dragPointerId = null;
    }
  }
  window.addEventListener('pointerup', stopInteriorDrag);
  window.addEventListener('pointercancel', stopInteriorDrag);

  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = true;
    if (k === 's' || k === 'arrowdown') keys.s = true;
    if (k === 'a' || k === 'arrowleft') keys.a = true;
    if (k === 'd' || k === 'arrowright') keys.d = true;
    if (k === 'shift') keys.shift = true;
    if (k === 'e' || e.code === 'Space') {
      if (e.code === 'Space') e.preventDefault();
      if (hoops.playing) {
        if (e.code === 'Space') shootBasketball();
        return;
      }
      if (activePrompt) {
        if (activePrompt.action === 'exit') leave();
        else if (onTriggerAction) onTriggerAction(activePrompt, currentBuilding);
      }
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = false;
    if (k === 's' || k === 'arrowdown') keys.s = false;
    if (k === 'a' || k === 'arrowleft') keys.a = false;
    if (k === 'd' || k === 'arrowright') keys.d = false;
    if (k === 'shift') keys.shift = false;
  });

  window.addEventListener('resize', () => {
    interiorCamera.aspect = window.innerWidth / window.innerHeight;
    interiorCamera.updateProjectionMatrix();
  });

  function enterBuilding(bInfo) {
    currentBuilding = bInfo;
    interiorScene = new THREE.Scene();
    interiorScene.background = new THREE.Color(0x1f2937);

    const cat = bInfo.cat;
    const name = bInfo.name || '校园建筑';
    if (cat === 'dorm') {
      roomData = buildDormInterior(interiorScene, name);
    } else if (cat === 'canteen') {
      roomData = buildCanteenInterior(interiorScene, name);
    } else if (cat === 'library') {
      roomData = buildLibraryInterior(interiorScene);
    } else if (cat === 'stadium') {
      roomData = buildGymInterior(interiorScene);
    } else if (cat === 'admin' || cat === 'landmark') {
      roomData = buildAdminHallInterior(interiorScene, name);
    } else {
      roomData = buildClassroomInterior(interiorScene, name);
    }

    interiorScene.add(hero.root);
    pos.set(roomData.spawn.x, 0, roomData.spawn.z);
    avatarYaw = roomData.spawn.yaw;
    yaw = targetYaw = 0; // Looking straight toward -Z inside the room!
    pitch = targetPitch = -0.12;
    active = true;
    activePrompt = null;
    keys.w = keys.a = keys.s = keys.d = false;
    document.body.classList.add('interior-mode');
  }

  function startHoopsGame() {
    if (!active || !roomData || !roomData.gymBall) return;
    hoops.playing = true;
    hoops.timeLeft = 30.0;
    hoops.score = 0;
    hoops.streak = 0;
    hoops.meter = 0.2;
    hoops.meterDir = 1;
    hoops.shot = null;
    // Position hero cleanly at free-throw / 3pt shooting spot facing North hoop
    pos.set(0, 0, -1.6);
    avatarYaw = Math.PI;
    yaw = targetYaw = 0;
    pitch = targetPitch = 0.08;
    if (onPromptChange) onPromptChange(null);
    if (onHoopsUpdate) onHoopsUpdate({ playing: true, timeLeft: 30, score: 0, streak: 0, meter: hoops.meter });
  }

  function stopHoopsGame(finish = false) {
    if (!hoops.playing) return;
    const finalScore = hoops.score;
    hoops.playing = false;
    hoops.shot = null;
    if (onHoopsUpdate) onHoopsUpdate({ playing: false, timeLeft: 0, score: finalScore, streak: 0, meter: 0.5 });
    if (finish && onHoopsEnd) onHoopsEnd(finalScore);
  }

  function shootBasketball() {
    if (!hoops.playing || hoops.shot || !roomData || !roomData.hoopPos) return;
    const err = Math.abs(hoops.meter - 0.5);
    const isSwish = err <= 0.135; // Green sweet spot!
    const hp = roomData.hoopPos;
    const start = new THREE.Vector3(pos.x, 1.85, pos.z - 0.3);
    const end = isSwish
      ? new THREE.Vector3(hp.x, hp.y, hp.z)
      : new THREE.Vector3(hp.x + (hoops.meter > 0.5 ? 0.65 : -0.65), hp.y + 0.25, hp.z - 0.35);
    hoops.shot = { start, end, peakY: 4.85, t: 0, dur: 0.72, isSwish, scored: false };
  }

  function leave() {
    if (!active) return;
    if (hoops.playing) stopHoopsGame(false);
    active = false;
    activePrompt = null;
    keys.w = keys.a = keys.s = keys.d = false;
    document.body.classList.remove('interior-mode');
    if (onPromptChange) onPromptChange(null);
    if (onExit) onExit(currentBuilding);
  }

  function setVirtualKey(k, pressed) {
    if (k in keys) keys[k] = pressed;
  }

  function setJoystick(nx, ny) {
    joy.x = Math.max(-1, Math.min(1, nx || 0));
    joy.y = Math.max(-1, Math.min(1, ny || 0));
  }

  function triggerCurrentAction() {
    if (!active || !activePrompt) return;
    if (activePrompt.action === 'exit') leave();
    else if (onTriggerAction) onTriggerAction(activePrompt, currentBuilding);
  }

  function updateAndRender(renderer, dt, sec) {
    if (!active || !interiorScene || !roomData) return;

    // --- 3D Basketball Shooting Minigame Active Update ---
    if (hoops.playing && roomData.gymBall) {
      hoops.timeLeft -= dt;
      // Oscillate power meter smoothly (slightly faster with hot streak!)
      const spd = 1.15 + Math.min(0.65, hoops.streak * 0.12);
      hoops.meter += hoops.meterDir * spd * dt;
      if (hoops.meter >= 1) { hoops.meter = 1; hoops.meterDir = -1; }
      if (hoops.meter <= 0) { hoops.meter = 0; hoops.meterDir = 1; }

      if (hoops.shot) {
        const sh = hoops.shot;
        sh.t += dt / sh.dur;
        if (sh.t < 1.0) {
          const u = sh.t;
          const bx = sh.start.x + (sh.end.x - sh.start.x) * u;
          const bz = sh.start.z + (sh.end.z - sh.start.z) * u;
          // True parabolic arc!
          const baseH = sh.start.y + (sh.end.y - sh.start.y) * u;
          const arc = 4 * u * (1 - u) * (sh.peakY - Math.max(sh.start.y, sh.end.y));
          roomData.gymBall.position.set(bx, baseH + arc, bz);
          roomData.gymBall.rotation.x -= dt * 10;
        } else if (sh.t < 1.38) {
          if (!sh.scored) {
            sh.scored = true;
            if (sh.isSwish) {
              hoops.streak += 1;
              hoops.score += hoops.streak >= 3 ? 3 : 2;
              if (onHoopsUpdate) onHoopsUpdate({ playing: true, timeLeft: hoops.timeLeft, score: hoops.score, streak: hoops.streak, meter: hoops.meter, justScored: true });
            } else {
              hoops.streak = 0;
            }
          }
          // Drop through net or bounce off rim!
          const d = (sh.t - 1.0) / 0.38;
          roomData.gymBall.position.set(
            sh.end.x + (sh.isSwish ? 0 : (sh.end.x > 0 ? 1.1 : -1.1) * d),
            Math.max(0.24, sh.end.y - d * d * 2.8),
            sh.end.z + (sh.isSwish ? 0 : 1.4 * d)
          );
        } else {
          hoops.shot = null;
        }
      } else {
        // Hold ball in hero's hands bouncing slightly
        roomData.gymBall.position.set(pos.x + 0.28, 1.35 + Math.sin(sec * 6) * 0.08, pos.z - 0.35);
      }

      hero.root.position.copy(pos);
      hero.root.rotation.y = Math.PI;
      hero.setPose('idle', sec, hoops.shot && hoops.shot.t < 0.35 ? hoops.shot.t * 2.8 : 0, 1);

      if (onHoopsUpdate) onHoopsUpdate({ playing: true, timeLeft: Math.max(0, hoops.timeLeft), score: hoops.score, streak: hoops.streak, meter: hoops.meter });
      if (hoops.timeLeft <= 0) {
        stopHoopsGame(true);
      }

      interiorCamera.position.set(0, 2.55, 2.35);
      interiorCamera.lookAt(0, 2.65, -7.2);
      renderer.render(interiorScene, interiorCamera);
      return;
    }

    yaw += (targetYaw - yaw) * Math.min(1, dt * 14);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 14);

    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const inF = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy.y;
    const inR = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
    let mx = fx * inF + rx * inR;
    let mz = fz * inF + rz * inR;
    const joyMag = Math.hypot(joy.x, joy.y);
    const isRun = keys.shift || joyMag > 0.85;

    let moving = false;
    if (Math.hypot(mx, mz) > 0.08) {
      const len = Math.hypot(mx, mz);
      mx /= len; mz /= len;
      const spd = isRun ? 6.2 : 3.8;
      pos.x = Math.max(roomData.bounds.minX, Math.min(roomData.bounds.maxX, pos.x + mx * spd * dt));
      pos.z = Math.max(roomData.bounds.minZ, Math.min(roomData.bounds.maxZ, pos.z + mz * spd * dt));
      walkCycle += dt * (isRun ? 11.5 : 8.0);
      moving = true;

      const wantYaw = Math.atan2(mx, mz);
      let diff = wantYaw - avatarYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatarYaw += diff * Math.min(1, dt * 13);
    }

    hero.root.position.copy(pos);
    hero.root.rotation.y = avatarYaw;
    hero.setPose(moving ? (isRun ? 'run' : 'walk') : 'idle', moving ? walkCycle : sec);

    // Subtle idle breathing for indoor NPCs
    for (let i = 0; i < roomData.npcs.length; i++) {
      // Seated/standing gentle animation
      roomData.npcs[i].headGroup.rotation.y = Math.sin(sec * 0.9 + i * 1.7) * 0.16;
    }

    // Detect nearest interactable zone
    let best = null;
    let bestD = Infinity;
    for (const it of roomData.interactables) {
      const d = Math.hypot(pos.x - it.x, pos.z - it.z);
      if (d <= it.radius && d < bestD) {
        bestD = d;
        best = it;
      }
    }
    if (best !== activePrompt) {
      activePrompt = best;
      if (onPromptChange) onPromptChange(best);
    }

    // Clamp 3rd-person camera cleanly inside room bounds so walls never block view!
    const lookX = -Math.sin(yaw) * Math.cos(pitch);
    const lookY = Math.sin(pitch);
    const lookZ = -Math.cos(yaw) * Math.cos(pitch);
    const dist = 3.6;
    let cx = pos.x - lookX * dist;
    let cz = pos.z - lookZ * dist;
    let cy = Math.max(1.2, 2.25 - lookY * dist * 0.6);
    cx = Math.max(roomData.bounds.minX - 0.3, Math.min(roomData.bounds.maxX + 0.3, cx));
    cz = Math.max(roomData.bounds.minZ - 0.3, Math.min(roomData.bounds.maxZ + 0.3, cz));

    interiorCamera.position.set(cx, cy, cz);
    interiorCamera.lookAt(pos.x + lookX * 5.0, 1.35 + lookY * 3.0, pos.z + lookZ * 5.0);

    renderer.render(interiorScene, interiorCamera);
  }

  return {
    enterBuilding,
    leave,
    setVirtualKey,
    setJoystick,
    triggerCurrentAction,
    startHoopsGame,
    stopHoopsGame,
    shootBasketball,
    applyOutfit: (outfit) => hero.applyOutfit(outfit),
    applyProfile: (profile) => hero.applyProfile(profile),
    updateAndRender,
    isActive: () => active,
    isHoopsPlaying: () => hoops.playing,
    getCurrentBuilding: () => currentBuilding,
  };
}
