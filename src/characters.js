import * as THREE from 'three';

// Shared geometry cache so 100+ detailed characters & 24+ scooters stay buttery 60fps
const GEO = {};
function g(key, fn) {
  if (!GEO[key]) GEO[key] = fn();
  return GEO[key];
}

// --- 1. Procedural Stylized Human Face Texture (Clear Eyes, Brows, Blush, Smile) ---
const faceTexCache = new Map();
function makeFaceTexture(skinHex, expression = 'smile') {
  const key = `${skinHex}_${expression}`;
  if (faceTexCache.has(key)) return faceTexCache.get(key);

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 128);

  // Face sits centered at u = 0.5 (x = 128)
  const cx = 128;
  const cy = 66;

  // Soft rosy cheeks
  ctx.fillStyle = 'rgba(235, 130, 128, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx - 24, cy + 9, 9, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 24, cy + 9, 9, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = '#33261d';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    if (expression === 'shock') {
      ctx.moveTo(cx + s * 10, cy - 17);
      ctx.quadraticCurveTo(cx + s * 18, cy - 22, cx + s * 26, cy - 16);
    } else {
      ctx.moveTo(cx + s * 10, cy - 14);
      ctx.quadraticCurveTo(cx + s * 18, cy - 17, cx + s * 26, cy - 13);
    }
    ctx.stroke();
  }

  // Expressive eyes with white sclera, dark iris, and bright catchlight
  for (const s of [-1, 1]) {
    const ex = cx + s * 17;
    const ey = cy - 3;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 6.2, expression === 'shock' ? 7.2 : 5.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#231b16';
    ctx.beginPath();
    ctx.arc(ex, ey + 0.4, expression === 'shock' ? 3.5 : 4.1, 0, Math.PI * 2);
    ctx.fill();

    // Specular eye highlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.5, ey - 1.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose bridge shadow
  ctx.fillStyle = 'rgba(150, 95, 70, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 7, 2.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  ctx.strokeStyle = '#a8534d';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  if (expression === 'shock') {
    ctx.fillStyle = '#993d3a';
    ctx.ellipse(cx, cy + 20, 5.5, 7.0, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.arc(cx, cy + 14, 7.5, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  faceTexCache.set(key, tex);
  return tex;
}

/**
 * Create a well-proportioned, stylized, articulated 3D human character (~1.74m tall)
 * Supports: smooth walking/running knee & elbow bends, punching, sitting on e-scooter, comic tumble!
 */
export function createHumanCharacter(opts = {}) {
  const {
    isHero = false,
    gender = 'male', // 'male' | 'female'
    hairStyle = 0,   // 0: layered short, 1: parted bangs, 2: ponytail, 3: bob cut, 4: cap/hood
    skinColor = '#f4cca6',
    hairColor = 0x221d1a,
    topColor = 0x1e4d8c,
    innerColor = 0xf6f8fb,
    pantsColor = 0x293548,
    shoeColor = 0xf2f4f7,
    bagColor = 0xd9753b,
    hasBag = true,
  } = opts;

  const root = new THREE.Group();
  const rig = new THREE.Group(); // Tilted/tumbled independently of ground shadow
  root.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
  const faceMat = new THREE.MeshStandardMaterial({ map: makeFaceTexture(skinColor, 'smile'), roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.78 });
  const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.68 });
  const innerMat = new THREE.MeshStandardMaterial({ color: innerColor, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.80 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: shoeColor, roughness: 0.55 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.8 });
  const bagMat = new THREE.MeshStandardMaterial({ color: bagColor, roughness: 0.72 });
  const capMat = new THREE.MeshStandardMaterial({ color: isHero ? 0x16386b : topColor, roughness: 0.65 });

  // Ground soft contact shadow
  const shadow = new THREE.Mesh(
    g('humShadow', () => {
      const cg = new THREE.CircleGeometry(0.42, 16);
      cg.rotateX(-Math.PI / 2);
      return cg;
    }),
    g('humShadowMat', () => new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28, depthWrite: false }))
  );
  shadow.position.y = 0.03;
  root.add(shadow);

  // --- Pelvis / Hips Pivot (y = 0.88m) ---
  const hips = new THREE.Group();
  hips.position.y = 0.88;
  rig.add(hips);

  const pelvisMesh = new THREE.Mesh(
    g('pelvis', () => new THREE.CylinderGeometry(0.155, 0.165, 0.17, 12)),
    pantsMat
  );
  pelvisMesh.scale.set(1.12, 1, 0.78);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Optional pleated skirt for female students (always built for Hero so live gender/skirt customization works!)
  let skirtMesh = null;
  if (isHero || (gender === 'female' && hairStyle >= 2)) {
    skirtMesh = new THREE.Mesh(
      g('skirt', () => new THREE.CylinderGeometry(0.16, 0.25, 0.34, 14)),
      pantsMat
    );
    skirtMesh.position.y = -0.11;
    skirtMesh.castShadow = true;
    skirtMesh.visible = gender === 'female' && hairStyle >= 2;
    hips.add(skirtMesh);
  }

  // --- Torso / Chest Group ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.08;
  hips.add(torsoGroup);

  const chestW = gender === 'female' ? 0.94 : 1.08;
  const chestMesh = new THREE.Mesh(
    g('chest', () => new THREE.CylinderGeometry(0.18, 0.145, 0.48, 14)),
    topMat
  );
  chestMesh.scale.set(chestW, 1, 0.72);
  chestMesh.position.y = 0.25;
  chestMesh.castShadow = true;
  torsoGroup.add(chestMesh);

  // Rounded shoulders cap
  const shoulderCap = new THREE.Mesh(
    g('shoulderCap', () => new THREE.CapsuleGeometry(0.125, 0.20, 6, 12)),
    topMat
  );
  shoulderCap.rotation.z = Math.PI / 2;
  shoulderCap.scale.set(1, chestW, 0.82);
  shoulderCap.position.y = 0.44;
  shoulderCap.castShadow = true;
  torsoGroup.add(shoulderCap);

  // Front shirt/hoodie v-panel & jacket lapel detail
  const frontPanel = new THREE.Mesh(
    g('frontPanel', () => new THREE.CylinderGeometry(0.085, 0.065, 0.44, 8)),
    innerMat
  );
  frontPanel.scale.set(1.0, 1, 0.5);
  frontPanel.position.set(0, 0.26, 0.095);
  torsoGroup.add(frontPanel);

  // Hoodie collar / scarf accent for hero
  if (isHero) {
    const hood = new THREE.Mesh(
      g('hood', () => new THREE.TorusGeometry(0.135, 0.045, 8, 16)),
      topMat
    );
    hood.rotation.x = Math.PI / 2 + 0.18;
    hood.position.set(0, 0.49, -0.02);
    torsoGroup.add(hood);
  }

  // Stylish Backpack (toggleable for Hero customization!)
  let bagGroup = null;
  if (hasBag || isHero) {
    bagGroup = new THREE.Group();
    const bagMain = new THREE.Mesh(
      g('bagMain', () => new THREE.BoxGeometry(0.28, 0.36, 0.13)),
      bagMat
    );
    const bagPocket = new THREE.Mesh(
      g('bagPocket', () => new THREE.BoxGeometry(0.22, 0.16, 0.05)),
      innerMat
    );
    bagPocket.position.set(0, -0.07, -0.08);
    bagGroup.add(bagMain, bagPocket);
    bagGroup.position.set(0, 0.28, -0.18);
    bagMain.castShadow = true;
    bagGroup.visible = Boolean(hasBag);
    torsoGroup.add(bagGroup);
  }

  // --- Neck & Detailed Head ---
  const neck = new THREE.Mesh(
    g('neck', () => new THREE.CylinderGeometry(0.058, 0.068, 0.12, 10)),
    skinMat
  );
  neck.position.y = 0.54;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.69;
  torsoGroup.add(headGroup);

  // Rotate sphere so UV u=0.5 faces +Z (forward!)
  const headSphere = new THREE.Mesh(
    g('headSphere', () => {
      const sg = new THREE.SphereGeometry(0.155, 18, 14);
      sg.rotateY(-Math.PI / 2);
      return sg;
    }),
    faceMat
  );
  headSphere.scale.set(0.95, 1.04, 0.96);
  headSphere.castShadow = true;
  headGroup.add(headSphere);

  // Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(g('ear', () => new THREE.SphereGeometry(0.032, 8, 6)), skinMat);
    ear.position.set(s * 0.148, -0.005, -0.01);
    headGroup.add(ear);
  }

  // Layered Hair Styles
  const hairCap = new THREE.Mesh(
    g('hairCap', () => new THREE.SphereGeometry(0.166, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.60)),
    hairMat
  );
  hairCap.position.set(0, 0.018, -0.012);
  hairCap.rotation.x = -0.22;
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Front stylish bangs
  const bangs = new THREE.Mesh(
    g('bangs', () => new THREE.BoxGeometry(0.24, 0.065, 0.09)),
    hairMat
  );
  bangs.position.set(0, 0.095, 0.105);
  bangs.rotation.x = 0.25;
  headGroup.add(bangs);

  // Back hair fullness
  const backHair = new THREE.Mesh(
    g('backHair', () => new THREE.SphereGeometry(0.148, 12, 10)),
    hairMat
  );
  backHair.scale.set(1.0, 0.96, 0.72);
  backHair.position.set(0, -0.01, -0.068);
  headGroup.add(backHair);

  let capGroup = null;
  let gradHatGroup = null;
  let ponytailGroup = null;
  let bobGroup = null;
  let twinTailGroup = null;
  if (isHero || hairStyle === 2) {
    // High lively ponytail
    ponytailGroup = new THREE.Group();
    const tail = new THREE.Mesh(g('ponytail', () => new THREE.ConeGeometry(0.075, 0.30, 10)), hairMat);
    tail.position.set(0, 0.02, -0.20);
    tail.rotation.x = -0.65;
    ponytailGroup.add(tail);
    ponytailGroup.visible = hairStyle === 2 && !isHero;
    headGroup.add(ponytailGroup);
  }
  if (isHero || hairStyle === 3) {
    // Shoulder-length bob / straight hair sides
    bobGroup = new THREE.Group();
    for (const s of [-1, 1]) {
      const lock = new THREE.Mesh(g('hairLock', () => new THREE.CapsuleGeometry(0.048, 0.18, 4, 8)), hairMat);
      lock.position.set(s * 0.125, -0.09, -0.04);
      bobGroup.add(lock);
    }
    bobGroup.visible = hairStyle === 3 && !isHero;
    headGroup.add(bobGroup);
  }
  if (isHero) {
    // Playful Twin Tails option for Hero customization
    twinTailGroup = new THREE.Group();
    for (const s of [-1, 1]) {
      const tt = new THREE.Mesh(g('twinTail', () => new THREE.ConeGeometry(0.058, 0.28, 10)), hairMat);
      tt.position.set(s * 0.17, -0.04, -0.11);
      tt.rotation.z = s * 0.34;
      tt.rotation.x = -0.24;
      twinTailGroup.add(tt);
    }
    twinTailGroup.visible = false;
    headGroup.add(twinTailGroup);
  }
  if (hairStyle === 4 || isHero) {
    // Stylish trendy baseball cap / security cap
    capGroup = new THREE.Group();
    const dome = new THREE.Mesh(
      g('capDome', () => new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      capMat
    );
    dome.position.set(0, 0.042, -0.005);
    const brim = new THREE.Mesh(g('capBrim', () => new THREE.CylinderGeometry(0.16, 0.17, 0.018, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9)), capMat);
    brim.position.set(0, 0.065, 0.085);
    brim.rotation.x = 0.08;
    capGroup.add(dome, brim);
    headGroup.add(capGroup);
  }
  if (isHero) {
    // Graduation Mortarboard Cap with Golden Tassel (unlocked via Wardrobe!)
    gradHatGroup = new THREE.Group();
    const gMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.72 });
    const gGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.6 });
    const skull = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.09, 14), gMat);
    skull.position.set(0, 0.12, 0);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.36), gMat);
    board.position.set(0, 0.17, 0);
    board.rotation.y = Math.PI / 4;
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.16, 6), gGold);
    tassel.position.set(0.17, 0.10, 0.04);
    gradHatGroup.add(skull, board, tassel);
    gradHatGroup.visible = false;
    headGroup.add(gradHatGroup);
  }

  // --- Articulated Arms (Upper Arm + Elbow + Forearm + Hand) ---
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (gender === 'female' ? 0.215 : 0.245), 0.44, 0);
    torsoGroup.add(shoulder);

    const upper = new THREE.Mesh(
      g('upperArm', () => {
        const ug = new THREE.CapsuleGeometry(0.056, 0.20, 5, 10);
        ug.translate(0, -0.14, 0);
        return ug;
      }),
      topMat
    );
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(
      g('foreArm', () => {
        const fg = new THREE.CapsuleGeometry(0.046, 0.18, 5, 10);
        fg.translate(0, -0.12, 0);
        return fg;
      }),
      isHero ? topMat : skinMat
    );
    fore.castShadow = true;
    elbow.add(fore);

    const hand = new THREE.Mesh(g('hand', () => new THREE.SphereGeometry(0.048, 8, 8)), skinMat);
    hand.position.y = -0.26;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  }

  const armL = buildArm(-1);
  const armR = buildArm(1);

  // --- Articulated Legs (Thigh + Knee + Shin + Sneaker) ---
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, -0.04, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(
      g('thigh', () => {
        const tg = new THREE.CapsuleGeometry(0.072, 0.27, 5, 10);
        tg.translate(0, -0.18, 0);
        return tg;
      }),
      pantsMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.39;
    hip.add(knee);

    const shin = new THREE.Mesh(
      g('shin', () => {
        const sg = new THREE.CapsuleGeometry(0.056, 0.27, 5, 10);
        sg.translate(0, -0.17, 0);
        return sg;
      }),
      gender === 'female' && hairStyle >= 2 ? skinMat : pantsMat
    );
    shin.castShadow = true;
    knee.add(shin);

    // Stylish two-tone sneaker
    const foot = new THREE.Group();
    foot.position.set(0, -0.38, 0.045);
    const shoeUpper = new THREE.Mesh(g('shoeUpper', () => new THREE.BoxGeometry(0.115, 0.085, 0.23)), shoeMat);
    shoeUpper.position.y = 0.025;
    const shoeSole = new THREE.Mesh(g('shoeSole', () => new THREE.BoxGeometry(0.122, 0.032, 0.242)), soleMat);
    shoeSole.position.y = -0.025;
    foot.add(shoeUpper, shoeSole);
    knee.add(foot);

    return { hip, knee, shin };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Floating Overhead Nickname Pill Sprite for Hero
  let nameSprite = null;
  let nameCanvas = null;
  let nameTex = null;
  if (isHero) {
    nameCanvas = document.createElement('canvas');
    nameCanvas.width = 384;
    nameCanvas.height = 96;
    nameTex = new THREE.CanvasTexture(nameCanvas);
    nameTex.colorSpace = THREE.SRGBColorSpace;
    const spMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false });
    nameSprite = new THREE.Sprite(spMat);
    nameSprite.position.set(0, 2.16, 0);
    nameSprite.scale.set(1.28, 0.32, 1);
    nameSprite.visible = false;
    rig.add(nameSprite);
  }

  function updateNameplate(nickname) {
    if (!nameSprite || !nameCanvas || !nameTex) return;
    const text = String(nickname || '').trim().slice(0, 12);
    if (!text) {
      nameSprite.visible = false;
      return;
    }
    const ctx = nameCanvas.getContext('2d');
    ctx.clearRect(0, 0, nameCanvas.width, nameCanvas.height);
    const label = `🎓 ${text}`;
    ctx.font = 'bold 34px "Microsoft YaHei", "PingFang SC", sans-serif';
    const tw = Math.min(330, Math.ceil(ctx.measureText(label).width));
    const pw = tw + 46;
    const ph = 58;
    const px = (nameCanvas.width - pw) / 2;
    const py = (nameCanvas.height - ph) / 2;
    const r = ph / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.moveTo(px + r, py);
    ctx.lineTo(px + pw - r, py);
    ctx.quadraticCurveTo(px + pw, py, px + pw, py + r);
    ctx.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
    ctx.lineTo(px + r, py + ph);
    ctx.quadraticCurveTo(px, py + ph, px, py + r);
    ctx.quadraticCurveTo(px, py, px + r, py);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, nameCanvas.width / 2, nameCanvas.height / 2 + 1, 336);
    nameTex.needsUpdate = true;
    nameSprite.visible = true;
  }

  // Comic Dizzy Stars halo (shown when bonked!)
  const dizzyGroup = new THREE.Group();
  const starMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(g('dizzyStar', () => new THREE.OctahedronGeometry(0.065, 0)), starMat);
    star.position.set(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24);
    dizzyGroup.add(star);
  }
  dizzyGroup.position.y = 1.96;
  dizzyGroup.visible = false;
  rig.add(dizzyGroup);

  // Cute Colorful 3D Rain Umbrella (auto-pops up during Wuhan Rain weather!)
  const umbrellaGroup = new THREE.Group();
  const umbCols = [0x38bdf8, 0xf472b6, 0xfacc15, 0x34d399, 0xa78bfa, 0xf8fafc, 0xfb7185];
  const umbColor = umbCols[Math.abs(topColor) % umbCols.length];
  const umbPole = new THREE.Mesh(
    g('umbPole', () => new THREE.CylinderGeometry(0.015, 0.015, 0.92, 6)),
    g('umbPoleMat', () => new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }))
  );
  umbPole.position.set(0.28, 1.56, 0.14);
  const umbCanopy = new THREE.Mesh(
    g('umbCanopy', () => new THREE.ConeGeometry(0.62, 0.24, 10)),
    new THREE.MeshStandardMaterial({ color: umbColor, roughness: 0.55, side: THREE.DoubleSide })
  );
  umbCanopy.position.set(0.28, 2.02, 0.14);
  umbCanopy.castShadow = true;
  umbrellaGroup.add(umbPole, umbCanopy);
  umbrellaGroup.visible = false;
  rig.add(umbrellaGroup);

  // --- Unified Pose Animator ---
  function setPose(mode, phase = 0, punchProg = 0, punchSide = 1) {
    // Reset base transforms
    rig.rotation.set(0, 0, 0);
    rig.position.set(0, 0, 0);
    hips.position.y = 0.88;
    hips.rotation.set(0, 0, 0);
    torsoGroup.rotation.set(0, 0, 0);
    headGroup.rotation.set(0, 0, 0);

    if (mode === 'idle') {
      const breathe = Math.sin(phase * 2.0) * 0.015;
      hips.position.y = 0.88 + breathe;
      armL.shoulder.rotation.set(0.04, 0, 0.09);
      armR.shoulder.rotation.set(0.04, 0, -0.09);
      armL.elbow.rotation.set(-0.18, 0, 0);
      armR.elbow.rotation.set(-0.18, 0, 0);
      legL.hip.rotation.set(0, 0, 0);
      legR.hip.rotation.set(0, 0, 0);
      legL.knee.rotation.set(0, 0, 0);
      legR.knee.rotation.set(0, 0, 0);
    } else if (mode === 'walk' || mode === 'run') {
      const isRun = mode === 'run';
      const amp = isRun ? 0.82 : 0.48;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      hips.position.y = 0.88 + Math.abs(s) * (isRun ? 0.07 : 0.035);
      torsoGroup.rotation.x = isRun ? 0.18 : 0.06;
      torsoGroup.rotation.y = s * (isRun ? 0.14 : 0.07);

      legL.hip.rotation.set(-s * amp, 0, 0);
      legR.hip.rotation.set(s * amp, 0, 0);
      // Natural knee bend during swing
      legL.knee.rotation.set(Math.max(0, -c * (isRun ? 0.95 : 0.45) + (isRun ? 0.25 : 0.08)), 0, 0);
      legR.knee.rotation.set(Math.max(0, c * (isRun ? 0.95 : 0.45) + (isRun ? 0.25 : 0.08)), 0, 0);

      armL.shoulder.rotation.set(s * amp * 0.85, 0, 0.1);
      armR.shoulder.rotation.set(-s * amp * 0.85, 0, -0.1);
      armL.elbow.rotation.set(isRun ? -1.15 : -0.45 - Math.max(0, s) * 0.35, 0, 0);
      armR.elbow.rotation.set(isRun ? -1.15 : -0.45 - Math.max(0, -s) * 0.35, 0, 0);
    } else if (mode === 'sit') {
      // Seated naturally on a campus e-scooter, gripping handlebars!
      hips.position.y = 0.72;
      torsoGroup.rotation.x = 0.16;
      legL.hip.rotation.set(-1.15, 0.15, -0.18);
      legR.hip.rotation.set(-1.15, -0.15, 0.18);
      legL.knee.rotation.set(1.18, 0, 0);
      legR.knee.rotation.set(1.18, 0, 0);

      // Arms reaching forward to scooter handlebars
      armL.shoulder.rotation.set(-0.95, 0, 0.14);
      armR.shoulder.rotation.set(-0.95, 0, -0.14);
      armL.elbow.rotation.set(-0.42, 0, 0);
      armR.elbow.rotation.set(-0.42, 0, 0);
    } else if (mode === 'knocked') {
      // Comic cartoon sprawl/tumble!
      hips.position.y = 0.42;
      rig.rotation.x = -Math.PI * 0.46;
      armL.shoulder.rotation.set(-1.8, 0, 0.7);
      armR.shoulder.rotation.set(-1.6, 0, -0.8);
      legL.hip.rotation.set(0.35, 0, -0.25);
      legR.hip.rotation.set(-0.25, 0, 0.25);
      legL.knee.rotation.set(0.5, 0, 0);
      legR.knee.rotation.set(0.7, 0, 0);
    }

    // Overlay energetic punch animation (works even while walking/running!)
    if (punchProg > 0) {
      const k = Math.sin(punchProg * Math.PI); // 0 -> 1 -> 0 snap punch
      const activeArm = punchSide > 0 ? armR : armL;
      const guardArm = punchSide > 0 ? armL : armR;
      torsoGroup.rotation.y += -punchSide * k * 0.65;
      torsoGroup.rotation.x += k * 0.16;
      activeArm.shoulder.rotation.set(-1.55 * k - 0.1, 0, -punchSide * 0.08);
      activeArm.elbow.rotation.set(-0.12 * (1 - k), 0, 0);
      guardArm.shoulder.rotation.set(-0.85 * k, 0, punchSide * 0.25);
      guardArm.elbow.rotation.set(-1.25 * k, 0, 0);
    }
  }

  // Live Wardrobe Outfit Switcher for Hero!
  let currentHatMode = 'cap';
  let hideHatOverride = false;
  function syncHatVisibility() {
    if (capGroup) capGroup.visible = !hideHatOverride && currentHatMode === 'cap';
    if (gradHatGroup) gradHatGroup.visible = !hideHatOverride && currentHatMode === 'grad';
  }

  function applyOutfit(outfit) {
    if (!outfit) return;
    topMat.color.setHex(outfit.top);
    innerMat.color.setHex(outfit.inner);
    pantsMat.color.setHex(outfit.pants);
    shoeMat.color.setHex(outfit.shoe);
    bagMat.color.setHex(outfit.bag);
    capMat.color.setHex(outfit.cap);
    currentHatMode = outfit.hat || 'none';
    syncHatVisibility();
  }

  // Live Character Appearance Customization (Gender, Skirt, Hairstyle, Hair Color, Skin Tone, Bag, Hat, Nickname)
  function applyProfile(profile) {
    if (!profile) return;
    const isFem = profile.gender === 'female';
    const cw = isFem ? 0.94 : 1.08;
    chestMesh.scale.set(cw, 1, 0.72);
    shoulderCap.scale.set(1, cw, 0.82);
    armL.shoulder.position.x = -(isFem ? 0.215 : 0.245);
    armR.shoulder.position.x = isFem ? 0.215 : 0.245;

    const wearSkirt = isFem && Boolean(profile.skirt);
    if (skirtMesh) skirtMesh.visible = wearSkirt;
    legL.shin.material = wearSkirt ? skinMat : pantsMat;
    legR.shin.material = wearSkirt ? skinMat : pantsMat;

    if (typeof profile.hairColor === 'number') hairMat.color.setHex(profile.hairColor);
    if (profile.skinColor) {
      skinMat.color.set(profile.skinColor);
      faceMat.map = makeFaceTexture(profile.skinColor, 'smile');
      faceMat.needsUpdate = true;
    }
    const hs = Number(profile.hairStyle) || 0;
    if (ponytailGroup) ponytailGroup.visible = hs === 1;
    if (bobGroup) bobGroup.visible = hs === 2;
    if (twinTailGroup) twinTailGroup.visible = hs === 3;
    if (bagGroup && typeof profile.hasBag === 'boolean') bagGroup.visible = profile.hasBag;
    hideHatOverride = Boolean(profile.hideHat);
    syncHatVisibility();
    if ('nickname' in profile) updateNameplate(profile.nickname);
  }

  function setUmbrella(flag) {
    umbrellaGroup.visible = Boolean(flag);
  }

  return { root, rig, torsoGroup, headGroup, dizzyGroup, setPose, applyOutfit, applyProfile, setUmbrella, shadow };
}

// --- 2. Detailed 3D Campus Electric Scooter ("小电驴") Factory ---
export function createEScooter(colorHex = 0x2ea3dc, nightGlowList = null) {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group(); // Leans gracefully into turns!
  root.add(bodyTilt);

  const paintMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.25 });
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x242c36, roughness: 0.72, metalness: 0.2 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2c2927, roughness: 0.82 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.22, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.88 });
  const basketMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.6, metalness: 0.45 });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffce8,
    emissive: new THREE.Color(0xfff1bf),
    emissiveIntensity: 0.45,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xd92626,
    emissive: new THREE.Color(0xff2a1f),
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  if (nightGlowList) {
    nightGlowList.push({ mat: headlightMat, day: 0.35, sunset: 1.4, night: 3.2, white: 0.1 });
    nightGlowList.push({ mat: taillightMat, day: 0.4, sunset: 1.2, night: 2.6, white: 0.1 });
  }

  // Front & Rear Wheels (radius 0.28m)
  function makeWheel(zPos) {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(
      g('scTire', () => {
        const tg = new THREE.TorusGeometry(0.24, 0.082, 8, 16);
        tg.rotateY(Math.PI / 2);
        return tg;
      }),
      tireMat
    );
    tire.castShadow = true;
    const rim = new THREE.Mesh(
      g('scRim', () => {
        const rg = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12);
        rg.rotateZ(Math.PI / 2);
        return rg;
      }),
      chromeMat
    );
    wg.add(tire, rim);
    wg.position.set(0, 0.32, zPos);
    bodyTilt.add(wg);
    return wg;
  }
  const frontWheel = makeWheel(0.68);
  const rearWheel = makeWheel(-0.62);

  // Footboard deck (low step-through deck)
  const deck = new THREE.Mesh(g('scDeck', () => new THREE.BoxGeometry(0.46, 0.12, 0.92)), trimDarkMat);
  deck.position.set(0, 0.32, 0.02);
  deck.castShadow = true;
  bodyTilt.add(deck);

  // Painted side skirts along footboard
  const skirt = new THREE.Mesh(g('scSkirt', () => new THREE.BoxGeometry(0.50, 0.14, 0.84)), paintMat);
  skirt.position.set(0, 0.30, 0.0);
  bodyTilt.add(skirt);

  // Rear body fairing shell
  const rearBody = new THREE.Mesh(g('scRearBody', () => new THREE.BoxGeometry(0.46, 0.38, 0.72)), paintMat);
  rearBody.position.set(0, 0.56, -0.48);
  rearBody.castShadow = true;
  bodyTilt.add(rearBody);

  // Cushioned Leather Seat
  const seat = new THREE.Mesh(g('scSeat', () => new THREE.BoxGeometry(0.38, 0.14, 0.62)), seatMat);
  seat.position.set(0, 0.80, -0.36);
  seat.castShadow = true;
  bodyTilt.add(seat);

  // Cute Rear Storage Box (campus e-scooter staple!)
  const topBox = new THREE.Mesh(g('scTopBox', () => new THREE.BoxGeometry(0.36, 0.28, 0.32)), paintMat);
  topBox.position.set(0, 0.94, -0.82);
  topBox.castShadow = true;
  const boxLid = new THREE.Mesh(g('scBoxLid', () => new THREE.BoxGeometry(0.38, 0.06, 0.34)), trimDarkMat);
  boxLid.position.set(0, 1.07, -0.82);
  bodyTilt.add(topBox, boxLid);

  // Glowing Taillight
  const tail = new THREE.Mesh(g('scTail', () => new THREE.BoxGeometry(0.24, 0.09, 0.05)), taillightMat);
  tail.position.set(0, 0.64, -0.85);
  bodyTilt.add(tail);

  // Front Leg Shield & Steering Column (tilted slightly back)
  const frontShield = new THREE.Mesh(g('scShield', () => new THREE.BoxGeometry(0.46, 0.72, 0.22)), paintMat);
  frontShield.position.set(0, 0.72, 0.54);
  frontShield.rotation.x = -0.22;
  frontShield.castShadow = true;
  bodyTilt.add(frontShield);

  // Front Fender over front wheel
  const fender = new THREE.Mesh(g('scFender', () => new THREE.BoxGeometry(0.20, 0.10, 0.42)), paintMat);
  fender.position.set(0, 0.56, 0.72);
  fender.rotation.x = 0.22;
  bodyTilt.add(fender);

  // Front wire basket
  const basket = new THREE.Mesh(g('scBasket', () => new THREE.BoxGeometry(0.32, 0.22, 0.22)), basketMat);
  basket.position.set(0, 0.86, 0.74);
  bodyTilt.add(basket);

  // Steering Handlebars + Headlight Pod + Mirrors
  const stemGroup = new THREE.Group();
  stemGroup.position.set(0, 1.08, 0.46);
  bodyTilt.add(stemGroup);

  const headPod = new THREE.Mesh(g('scHeadPod', () => new THREE.BoxGeometry(0.28, 0.16, 0.20)), paintMat);
  const lamp = new THREE.Mesh(
    g('scLamp', () => {
      const lg = new THREE.CylinderGeometry(0.085, 0.085, 0.06, 12);
      lg.rotateX(Math.PI / 2);
      return lg;
    }),
    headlightMat
  );
  lamp.position.set(0, 0, 0.10);

  const handleBar = new THREE.Mesh(
    g('scBar', () => {
      const bg = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8);
      bg.rotateZ(Math.PI / 2);
      return bg;
    }),
    trimDarkMat
  );
  handleBar.position.set(0, 0.02, -0.02);

  // Side rearview mirrors
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(g('scStalk', () => new THREE.CylinderGeometry(0.012, 0.012, 0.20, 5)), chromeMat);
    stalk.position.set(s * 0.24, 0.14, -0.02);
    stalk.rotation.z = -s * 0.25;
    const mirror = new THREE.Mesh(g('scMirror', () => new THREE.BoxGeometry(0.11, 0.07, 0.025)), trimDarkMat);
    mirror.position.set(s * 0.28, 0.24, -0.02);
    stemGroup.add(stalk, mirror);
  }
  stemGroup.add(headPod, lamp, handleBar);

  // Subtle ground shadow under scooter
  const scShadow = new THREE.Mesh(
    g('scShadow', () => {
      const sg = new THREE.PlaneGeometry(0.85, 2.05);
      sg.rotateX(-Math.PI / 2);
      return sg;
    }),
    g('scShadowMat', () => new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28, depthWrite: false }))
  );
  scShadow.position.y = 0.03;
  root.add(scShadow);

  // Seat mount point for driver + rear passenger mount for invited campus buddy!
  const seatMount = new THREE.Group();
  seatMount.position.set(0, 0.20, -0.22);
  bodyTilt.add(seatMount);

  const passengerMount = new THREE.Group();
  passengerMount.position.set(0, 0.22, -0.58);
  bodyTilt.add(passengerMount);

  return { root, bodyTilt, frontWheel, rearWheel, stemGroup, seatMount, passengerMount };
}

// --- 2b. Adorable Drivable 3D Swan Electric Boat for 藏龙湖! ---
export function createSwanBoat(nightGlowList = null) {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfafcff, roughness: 0.28, metalness: 0.08 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xea6a2c, roughness: 0.45 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.75, roughness: 0.25 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.35, 18, 12, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65), whiteMat);
  hull.scale.set(0.95, 0.72, 1.65);
  hull.position.set(0, 0.65, 0);
  hull.castShadow = true;
  hullGroup.add(hull);

  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), whiteMat);
    wing.scale.set(0.28, 0.72, 1.35);
    wing.position.set(s * 1.15, 0.92, -0.15);
    wing.rotation.z = -s * 0.18;
    wing.castShadow = true;
    hullGroup.add(wing);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.34, 1.65, 10), whiteMat);
  neck.position.set(0, 1.55, 1.72);
  neck.rotation.x = 0.22;
  neck.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), whiteMat);
  head.position.set(0, 2.38, 1.92);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 2.32, 2.32);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eye.position.set(s * 0.24, 2.44, 2.08);
    hullGroup.add(eye);
  }
  hullGroup.add(neck, head, beak);

  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 0.75), seatMat);
  bench.position.set(0, 0.62, -0.35);
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 0.16), seatMat);
  backrest.position.set(0, 0.96, -0.68);
  hullGroup.add(bench, backrest);

  for (const sx of [-0.72, 0.72]) {
    for (const sz of [-0.72, 0.55]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.72, 6), poleMat);
      p.position.set(sx, 1.55, sz);
      hullGroup.add(p);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.65), canopyMat);
  roof.position.set(0, 2.42, -0.08);
  roof.castShadow = true;
  hullGroup.add(roof);

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: new THREE.Color(0xffbe55),
    emissiveIntensity: 0.4,
  });
  if (nightGlowList) nightGlowList.push({ mat: lampMat, day: 0.2, sunset: 1.2, night: 2.8, white: 0.0 });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lampMat);
  lantern.position.set(0, 2.25, 0.72);
  hullGroup.add(lantern);

  const wake = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.85, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false })
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.12, -2.35);
  hullGroup.add(wake);

  const driverMount = new THREE.Group();
  driverMount.position.set(-0.36, 0.15, -0.32);
  hullGroup.add(driverMount);

  const buddyMount = new THREE.Group();
  buddyMount.position.set(0.36, 0.15, -0.32);
  hullGroup.add(buddyMount);

  return { root, hullGroup, driverMount, buddyMount, wake };
}

// --- 3. Lightweight Web Audio Game SFX Synthesizer (Zero External Audio Files Needed) ---
export function createGameSFX() {
  let ctx = null;
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  // Punch whoosh sound
  function playSwing() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.11);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  // Cartoon comic bonk hit sound
  function playBonk() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.05);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.19);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  // E-scooter crisp "Beep-Beep!" horn
  function playHorn() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    for (const off of [0, 0.15]) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, t + off);
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.001, t + off);
      gain.gain.linearRampToValueAtTime(0.15, t + off + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + off + 0.12);
      osc.connect(filter).connect(gain).connect(c.destination);
      osc.start(t + off);
      osc.stop(t + off + 0.13);
    }
  }

  // Pleasant chime on mount / hijack / check-in
  function playChime() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, t + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.22);
      osc.connect(gain).connect(c.destination);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.24);
    });
  }

  function playWhistle() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2650, t);
    lfo.frequency.value = 34;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.04);
    gain.gain.setValueAtTime(0.16, t + 0.34);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    osc.connect(gain).connect(c.destination);
    osc.start(t); lfo.start(t);
    osc.stop(t + 0.46); lfo.stop(t + 0.46);
  }

  function playSwish() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const notes = [587.33, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const o = c.createOscillator();
      const g2 = c.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g2.gain.setValueAtTime(0.14, t + i * 0.05);
      g2.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.24);
      o.connect(g2).connect(c.destination);
      o.start(t + i * 0.05);
      o.stop(t + i * 0.05 + 0.26);
    });
  }

  function playShutter() {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g2 = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1200, t);
    o.frequency.exponentialRampToValueAtTime(220, t + 0.045);
    g2.gain.setValueAtTime(0.15, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g2).connect(c.destination);
    o.start(t);
    o.stop(t + 0.06);
  }

  return { playSwing, playBonk, playHorn, playChime, playWhistle, playSwish, playShutter };
}
