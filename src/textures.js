import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- 1. Procedural HDR-style IBL Environment Maps (Day / Sunset / Night / White) ---
function buildSkyCanvas(mode) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);

  if (mode === 'day') {
    g.addColorStop(0.0, '#4f91d8');
    g.addColorStop(0.32, '#9ecdf5');
    g.addColorStop(0.50, '#eaf4fb');
    g.addColorStop(0.54, '#dcd6c8');
    g.addColorStop(1.0, '#9a9382');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // Bright sun hotspot
    const sg = ctx.createRadialGradient(350, 74, 4, 350, 74, 88);
    sg.addColorStop(0.0, 'rgba(255,254,242,1)');
    sg.addColorStop(0.25, 'rgba(255,246,216,0.75)');
    sg.addColorStop(1.0, 'rgba(255,246,216,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 512, 256);
    // Soft cloud wisps
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.ellipse((i * 47) % 512, 55 + (i % 4) * 18, 42 + (i % 3) * 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'sunset') {
    g.addColorStop(0.0, '#2a3d66');
    g.addColorStop(0.25, '#7e5a78');
    g.addColorStop(0.44, '#e98b58');
    g.addColorStop(0.51, '#ffd49b');
    g.addColorStop(0.55, '#6d5446');
    g.addColorStop(1.0, '#3e322a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    const sg = ctx.createRadialGradient(140, 114, 4, 140, 114, 105);
    sg.addColorStop(0.0, 'rgba(255,245,210,1)');
    sg.addColorStop(0.3, 'rgba(255,168,88,0.85)');
    sg.addColorStop(1.0, 'rgba(255,120,60,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 512, 256);
  } else if (mode === 'night') {
    g.addColorStop(0.0, '#070f24');
    g.addColorStop(0.32, '#102042');
    g.addColorStop(0.49, '#1f3256');
    g.addColorStop(0.53, '#171d2c');
    g.addColorStop(1.0, '#0c101a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // Warm city horizon glow
    const hg = ctx.createLinearGradient(0, 108, 0, 138);
    hg.addColorStop(0, 'rgba(255,180,100,0)');
    hg.addColorStop(0.5, 'rgba(255,184,112,0.22)');
    hg.addColorStop(1, 'rgba(255,180,100,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 108, 512, 30);
    // Moon reflection hotspot
    const mg = ctx.createRadialGradient(370, 62, 2, 370, 62, 48);
    mg.addColorStop(0, 'rgba(220,238,255,0.92)');
    mg.addColorStop(0.35, 'rgba(130,175,235,0.35)');
    mg.addColorStop(1, 'rgba(100,150,220,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, 512, 256);
  } else {
    // Clean architectural studio softbox
    g.addColorStop(0.0, '#dce6f2');
    g.addColorStop(0.48, '#f6f8fa');
    g.addColorStop(0.52, '#e2e6eb');
    g.addColorStop(1.0, '#bcc4ce');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(80, 26, 130, 52);
    ctx.fillRect(290, 34, 140, 48);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEnvMaps(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envs = {};
  for (const mode of ['day', 'sunset', 'night', 'white']) {
    const skyTex = buildSkyCanvas(mode);
    envs[mode] = pmrem.fromEquirectangular(skyTex).texture;
    skyTex.dispose();
  }
  pmrem.dispose();
  return envs;
}

// --- 2. Ground, Lawn & Plaza Textures ---
export function makeGroundBaseTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Bright, refined architectural grass-sage base
  ctx.fillStyle = '#c4d4ac';
  ctx.fillRect(0, 0, 512, 512);

  const rand = mulberry32(108);
  for (let i = 0; i < 480; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 12 + rand() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() > 0.48 ? 'rgba(154,182,120,0.16)' : 'rgba(222,232,196,0.20)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(196,212,172,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine tactile paper/sand-table micro-grain
  for (let i = 0; i < 7000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(42,64,34,0.045)';
    ctx.fillRect(rand() * 512, rand() * 512, 1.8, 1.8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeLawnTexture(isForest = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = isForest ? '#7ea368' : '#96be78';
  ctx.fillRect(0, 0, 256, 256);

  const rand = mulberry32(isForest ? 331 : 219);
  for (let i = 0; i < 220; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = isForest
      ? (rand() > 0.5 ? 'rgba(94,132,76,0.22)' : 'rgba(146,180,115,0.18)')
      : (rand() > 0.5 ? 'rgba(122,165,92,0.20)' : 'rgba(182,214,144,0.22)');
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(150,190,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle manicured lawn stripes for meadow
  if (!isForest) {
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    for (let x = 0; x < 256; x += 24) {
      ctx.fillRect(x, 0, 12, 256);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.025, 0.025);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makePlazaTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7e1d5';
  ctx.fillRect(0, 0, 512, 512);

  // Elegant stone tile grid with subtle tonal variation
  const rand = mulberry32(77);
  const step = 32;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const shade = 224 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 12})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  // Architectural stone banding
  ctx.strokeStyle = 'rgba(125,116,102,0.26)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Crisp leaf-cluster texture for lush close-up trees in Street View
export function makeFoliageTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, S, S);
  const rand = mulberry32(614);
  // Layered soft organic leaf mottling
  for (let i = 0; i < 650; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const rx = 4 + rand() * 9;
    const ry = 3 + rand() * 6;
    const shade = Math.floor(175 + rand() * 80);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.42)`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeBarkTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6f533d';
  ctx.fillRect(0, 0, 128, 256);
  const rand = mulberry32(911);
  for (let i = 0; i < 180; i++) {
    const x = rand() * 128;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(42,28,18,0.38)' : 'rgba(155,126,96,0.28)';
    ctx.fillRect(x, y, 2 + rand() * 4, 18 + rand() * 42);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSoilSideTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Museum architectural plinth: warm walnut-stone strata
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#d9cfc0');
  grad.addColorStop(0.10, '#cbbda8');
  grad.addColorStop(0.28, '#8d7a65');
  grad.addColorStop(0.55, '#6e5c4a');
  grad.addColorStop(0.85, '#544538');
  grad.addColorStop(1.0, '#3e3228');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  const rand = mulberry32(41);
  // Subtle wood/stone grain lines
  for (let i = 0; i < 80; i++) {
    const y = rand() * 128;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,230,0.05)' : 'rgba(20,14,10,0.07)';
    ctx.fillRect(0, y, 512, 1 + rand() * 2);
  }
  // Fine architectural brass trim strip near top
  ctx.fillStyle = 'rgba(215, 192, 148, 0.65)';
  ctx.fillRect(0, 13, 512, 2.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(0, 36, 512, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- 3. Organic Seamless Water Normal Map (Smooth Multi-Octave Value Noise, No Grid Artifacts) ---
export function makeWaterNormalTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const h = new Float32Array(size * size);

  const rand = mulberry32(4099);
  // Tileable 2D smooth value noise octaves (completely organic, no regular grid pattern)
  const addOctave = (gridN, amp, stretchX = 1.0) => {
    const grid = new Float32Array(gridN * gridN);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * gridN;
      const y0 = Math.floor(fy) % gridN;
      const y1 = (y0 + 1) % gridN;
      const ty = fy - Math.floor(fy);
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = ((x / size) * gridN * stretchX) % gridN;
        const x0 = Math.floor(fx) % gridN;
        const x1 = (x0 + 1) % gridN;
        const tx = fx - Math.floor(fx);
        const sx = tx * tx * (3 - 2 * tx);
        const v00 = grid[y0 * gridN + x0];
        const v10 = grid[y0 * gridN + x1];
        const v01 = grid[y1 * gridN + x0];
        const v11 = grid[y1 * gridN + x1];
        const v0 = v00 + (v10 - v00) * sx;
        const v1 = v01 + (v11 - v01) * sx;
        h[y * size + x] += (v0 + (v1 - v0) * sy) * amp;
      }
    }
  };

  addOctave(8, 0.45, 1.0);
  addOctave(16, 0.30, 1.0);
  addOctave(32, 0.16, 2.0); // Slight gentle wind elongation
  addOctave(64, 0.08, 1.0);

  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.012, 0.012);
  return tex;
}

// --- 4. High-Detail PBR Building Facade Generator (Albedo + Roughness + Bump + Night Emissive) ---
export function makeFacadePBR(style) {
  const S = 512;
  const cMap = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  const cEmis = document.createElement('canvas');
  cMap.width = cRough.width = cBump.width = cEmis.width = S;
  cMap.height = cRough.height = cBump.height = cEmis.height = S;

  const ctx = cMap.getContext('2d');
  const rctx = cRough.getContext('2d');
  const bctx = cBump.getContext('2d');
  const ectx = cEmis.getContext('2d');

  const cfg = {
    library: {
      wall: '#dce4ec', band: '#9fb0c2', frame: '#5c728a', winTop: '#4e799e', winBot: '#294866',
      cols: 12, rows: 8, isGlass: true, balcony: false, litChance: 0.78, accent: '#b7c7d6', seed: 11,
    },
    admin: {
      wall: '#efe9dd', band: '#c9bba6', frame: '#554c43', winTop: '#5d7c96', winBot: '#395166',
      cols: 10, rows: 7, isGlass: false, balcony: false, litChance: 0.58, accent: '#a75c48', seed: 22,
    },
    teaching: {
      wall: '#f0e9dc', band: '#d6c8b2', frame: '#615a52', winTop: '#64849e', winBot: '#3e5970',
      cols: 10, rows: 6, isGlass: false, balcony: false, litChance: 0.65, accent: '#b8684e', seed: 33,
    },
    landmark: {
      wall: '#e6e2da', band: '#b8b2a6', frame: '#485563', winTop: '#567e9e', winBot: '#32516b',
      cols: 10, rows: 7, isGlass: true, balcony: false, litChance: 0.68, accent: '#8ca0b3', seed: 44,
    },
    stadium: {
      wall: '#e5e9ee', band: '#b4c1ce', frame: '#667a8e', winTop: '#6290b5', winBot: '#3d6485',
      cols: 12, rows: 6, isGlass: true, balcony: false, litChance: 0.72, accent: '#d0dae3', seed: 55,
    },
    dorm: {
      wall: '#f5efe4', band: '#dfd3be', frame: '#7a7066', winTop: '#6b8091', winBot: '#465866',
      cols: 8, rows: 6, isGlass: false, balcony: true, litChance: 0.52, accent: '#c97154', seed: 66,
    },
    canteen: {
      wall: '#ead9c4', band: '#c9a684', frame: '#695443', winTop: '#6f8594', winBot: '#465863',
      cols: 8, rows: 5, isGlass: false, balcony: false, litChance: 0.74, accent: '#b85c42', seed: 77,
    },
    public: {
      wall: '#ece6da', band: '#d1c7b6', frame: '#5e656e', winTop: '#65849c', winBot: '#415b70',
      cols: 8, rows: 6, isGlass: false, balcony: false, litChance: 0.45, accent: '#c2b6a3', seed: 88,
    },
    general: {
      wall: '#e7e0d3', band: '#ccc2b2', frame: '#696660', winTop: '#687f91', winBot: '#465866',
      cols: 8, rows: 6, isGlass: false, balcony: false, litChance: 0.36, accent: '#b8ad9c', seed: 99,
    },
    context: {
      wall: '#e3e2de', band: '#d1d0cc', frame: '#94989c', winTop: '#8e9ba6', winBot: '#73808a',
      cols: 8, rows: 6, isGlass: false, balcony: false, litChance: 0.22, accent: '#c7c6c2', seed: 109,
    },
  }[style] || {
    wall: '#e7e0d3', band: '#ccc2b2', frame: '#696660', winTop: '#687f91', winBot: '#465866',
    cols: 8, rows: 6, isGlass: false, balcony: false, litChance: 0.35, accent: '#b8ad9c', seed: 111,
  };

  const rand = mulberry32(cfg.seed);

  // Base fill
  ctx.fillStyle = cfg.wall;
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#dcdcdc'; // matte walls (~0.86 roughness)
  rctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#c8c8c8'; // raised wall plane
  bctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000'; // dark outside windows
  ectx.fillRect(0, 0, S, S);

  // Subtle architectural stone cladding / plaster texture
  for (let i = 0; i < 2400; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(60,48,36,0.04)';
    ctx.fillRect(x, y, 4, 2);
  }

  const cw = S / cfg.cols;
  const rh = S / cfg.rows;

  // Vertical architectural pilasters between bays
  for (let col = 0; col < cfg.cols; col++) {
    const x = col * cw;
    if (!cfg.isGlass) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x, 0, 3, S);
      ctx.fillStyle = 'rgba(80,66,52,0.09)';
      ctx.fillRect(x + cw - 2, 0, 2, S);
      bctx.fillStyle = '#e8e8e8';
      bctx.fillRect(x, 0, 4, S);
    }
  }

  // Floor slabs, spandrels, windows & balconies
  for (let r = 0; r < cfg.rows; r++) {
    const ry = r * rh;

    // Horizontal floor slab cornice line
    ctx.fillStyle = cfg.band;
    ctx.fillRect(0, ry, S, cfg.isGlass ? 6 : 9);
    // Warm brick/terracotta accent band on teaching/admin/canteen
    if ((style === 'teaching' || style === 'admin' || style === 'canteen') && r % 3 === 0) {
      ctx.fillStyle = cfg.accent;
      ctx.fillRect(0, ry + 3, S, 4);
    }
    // Under-slab shadow
    ctx.fillStyle = 'rgba(38,32,26,0.16)';
    ctx.fillRect(0, ry + (cfg.isGlass ? 6 : 9), S, 4);
    bctx.fillStyle = '#ffffff';
    bctx.fillRect(0, ry, S, cfg.isGlass ? 5 : 8);

    for (let col = 0; col < cfg.cols; col++) {
      const cx = col * cw;
      const padX = cfg.isGlass ? 3 : cfg.balcony ? 6 : 7;
      const padTop = cfg.isGlass ? 9 : 14;
      const padBot = cfg.isGlass ? 6 : cfg.balcony ? 4 : 11;
      const wx = cx + padX;
      const wy = ry + padTop;
      const ww = cw - padX * 2;
      const wh = rh - padTop - padBot;

      // Window outer frame
      ctx.fillStyle = cfg.frame;
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      bctx.fillStyle = '#555555'; // recessed window opening
      bctx.fillRect(wx, wy, ww, wh);

      // Glass gradient (sky reflection + interior depth)
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      wg.addColorStop(0, cfg.winTop);
      wg.addColorStop(0.55, cfg.winBot);
      wg.addColorStop(1, cfg.winTop);
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);

      // Diagonal specular sky glint
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + ww * 0.58, wy);
      ctx.lineTo(wx + ww * 0.22, wy + wh);
      ctx.lineTo(wx, wy + wh);
      ctx.closePath();
      ctx.fill();

      // Glossy glass in roughnessMap (very low roughness = crisp sky reflection!)
      rctx.fillStyle = cfg.isGlass ? '#181818' : '#282828';
      rctx.fillRect(wx, wy, ww, wh);

      // Mullions (vertical & horizontal window dividers)
      ctx.fillStyle = cfg.frame;
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      if (!cfg.balcony) {
        ctx.fillRect(wx, wy + wh * 0.34, ww, 1.8);
      }

      // Dormitory recessed balcony railing & AC louver grill
      if (cfg.balcony) {
        // Dark interior balcony ceiling shadow
        ctx.fillStyle = 'rgba(24,20,18,0.28)';
        ctx.fillRect(wx, wy, ww, wh * 0.25);
        // Balcony concrete parapet / glass balustrade at lower 42%
        const railY = wy + wh * 0.58;
        const railH = wh * 0.42;
        ctx.fillStyle = '#ebe3d5';
        ctx.fillRect(wx - 1, railY, ww + 2, railH);
        // Metal railing top bar & vertical balusters
        ctx.fillStyle = '#5d646b';
        ctx.fillRect(wx - 1, railY - 3, ww + 2, 2.5);
        for (let bx = wx + 4; bx < wx + ww - 2; bx += 6) {
          ctx.fillRect(bx, railY - 2, 1.2, railH * 0.55);
        }
        rctx.fillStyle = '#d4d4d4';
        rctx.fillRect(wx - 1, railY, ww + 2, railH);
        bctx.fillStyle = '#f0f0f0';
        bctx.fillRect(wx - 1, railY, ww + 2, railH);
      } else {
        // Window sill ledge
        ctx.fillStyle = '#f8f5ef';
        ctx.fillRect(wx - 3, wy + wh + 1, ww + 6, 3);
        bctx.fillStyle = '#ffffff';
        bctx.fillRect(wx - 3, wy + wh + 1, ww + 6, 3);
      }

      // Night Emissive lit windows (varied warm tones + curtains/blinds)
      if (rand() < cfg.litChance) {
        const temp = rand();
        const litCol = temp < 0.58
          ? '#ffd58e'  // warm cozy tungsten
          : temp < 0.86
            ? '#ffe9be' // bright study warm white
            : '#d6ecff'; // cool fluorescent classroom
        ectx.fillStyle = litCol;
        const eh = cfg.balcony ? wh * 0.56 : wh;
        ectx.fillRect(wx + 1, wy + 1, ww - 2, eh - 2);
        // Mullion shadow on emissive
        ectx.fillStyle = '#1a120a';
        ectx.fillRect(wx + ww * 0.5 - 1, wy, 2, eh);
        if (rand() > 0.55) {
          // Subtle warm half-curtain shading
          ectx.fillStyle = 'rgba(40,22,8,0.35)';
          ectx.fillRect(wx + 1, wy + 1, (ww - 2) * 0.45, eh - 2);
        }
      }
    }
  }

  const repeatVal = cfg.isGlass ? 0.044 : 0.048;
  const setupTex = (canvas, isSRGB) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatVal, repeatVal);
    if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  return {
    map: setupTex(cMap, true),
    roughnessMap: setupTex(cRough, false),
    bumpMap: setupTex(cBump, false),
    emissiveMap: setupTex(cEmis, true),
  };
}

// --- 5. Roof Textures (Terracotta Tiles + Flat Architectural Membrane) ---
export function makeRoofTileTexture(baseHex = '#c2593e') {
  const S = 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = S;
  c.height = b.height = S;
  const ctx = c.getContext('2d');
  const bctx = b.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  const rand = mulberry32(512);
  const rows = 16;
  const cols = 12;
  const rh = S / rows;
  const cw = S / cols;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + (r % 2) * (cw * 0.5);
      const y = r * rh;
      const delta = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = delta > 0 ? `rgba(255,220,195,${delta / 160})` : `rgba(40,12,5,${-delta / 130})`;
      ctx.fillRect(x % S, y, cw - 1, rh - 1);
      // Curved tile vertical rib
      ctx.fillStyle = 'rgba(255,235,215,0.16)';
      ctx.fillRect(x % S, y, 2, rh);
      ctx.fillStyle = 'rgba(45,14,6,0.22)';
      ctx.fillRect((x + cw - 2) % S, y, 2, rh);
    }
    // Horizontal tile course overlap shadow
    ctx.fillStyle = 'rgba(35,10,4,0.26)';
    ctx.fillRect(0, r * rh + rh - 2.5, S, 2.5);
    bctx.fillStyle = '#d8d8d8';
    bctx.fillRect(0, r * rh, S, rh * 0.65);
    bctx.fillStyle = '#383838';
    bctx.fillRect(0, r * rh + rh - 3, S, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 2);
  return { map, bump };
}

export function makeFlatRoofTexture(baseHex = '#a8a299') {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);

  const rand = mulberry32(903);
  // Subtle roof gravel/membrane seams
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i < S; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,20,0.06)';
    ctx.fillRect(rand() * S, rand() * S, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.035, 0.035);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- 6. Sports Field & Court Markings Textures ---
export function makeFootballFieldTexture() {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Alternating mowed grass stripes
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#5ea64e' : '#539845';
    ctx.fillRect((i * W) / stripes, 0, W / stripes + 1, H);
  }

  // Crisp white FIFA pitch markings
  ctx.strokeStyle = 'rgba(250,253,248,0.92)';
  ctx.lineWidth = 3;
  const m = 18;
  const pw = W - m * 2;
  const ph = H - m * 2;
  ctx.strokeRect(m, m, pw, ph);

  // Halfway line & center circle
  ctx.beginPath();
  ctx.moveTo(W / 2, m);
  ctx.lineTo(W / 2, H - m);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, ph * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes (left & right)
  const boxW = pw * 0.16;
  const boxH = ph * 0.56;
  const smallW = pw * 0.06;
  const smallH = ph * 0.28;
  ctx.strokeRect(m, H / 2 - boxH / 2, boxW, boxH);
  ctx.strokeRect(m, H / 2 - smallH / 2, smallW, smallH);
  ctx.strokeRect(W - m - boxW, H / 2 - boxH / 2, boxW, boxH);
  ctx.strokeRect(W - m - smallW, H / 2 - smallH / 2, smallW, smallH);

  // Penalty arcs
  ctx.beginPath();
  ctx.arc(m + pw * 0.11, H / 2, ph * 0.13, -0.68, 0.68);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - m - pw * 0.11, H / 2, ph * 0.13, Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeCourtTexture(sport = 'basketball') {
  const W = 256;
  const H = 160;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  if (sport === 'tennis') {
    ctx.fillStyle = '#387764';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2d637d';
    ctx.fillRect(20, 18, W - 40, H - 36);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(20, 18, W - 40, H - 36);
    ctx.strokeRect(20, 32, W - 40, H - 64);
    ctx.beginPath();
    ctx.moveTo(W / 2, 14);
    ctx.lineTo(W / 2, H - 14);
    ctx.moveTo(64, 32);
    ctx.lineTo(64, H - 32);
    ctx.moveTo(W - 64, 32);
    ctx.lineTo(W - 64, H - 32);
    ctx.moveTo(64, H / 2);
    ctx.lineTo(W - 64, H / 2);
    ctx.stroke();
  } else {
    // Basketball / multi-court
    ctx.fillStyle = '#3a7a99';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#c86049';
    ctx.fillRect(14, 14, W - 28, H - 28);
    ctx.fillStyle = '#3a7a99';
    ctx.fillRect(20, 20, W - 40, H - 40);

    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(20, 20, W - 40, H - 40);
    // Center line & circle
    ctx.beginPath();
    ctx.moveTo(W / 2, 20);
    ctx.lineTo(W / 2, H - 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 18, 0, Math.PI * 2);
    ctx.stroke();
    // 3-point arcs & paint
    ctx.fillStyle = '#d46a4e';
    ctx.fillRect(20, H / 2 - 20, 44, 40);
    ctx.fillRect(W - 64, H / 2 - 20, 44, 40);
    ctx.strokeRect(20, H / 2 - 20, 44, 40);
    ctx.strokeRect(W - 64, H / 2 - 20, 44, 40);
    ctx.beginPath();
    ctx.arc(32, H / 2, 46, -1.25, 1.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W - 32, H / 2, 46, Math.PI - 1.25, Math.PI + 1.25);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// --- 7. Signage & Engraved Stone Textures ---
export function makeSignTexture(text, variant = 'blue') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 104;
  const ctx = c.getContext('2d');

  if (variant === 'motto') {
    // Natural granite stone with crimson/gold engraved calligraphy
    const g = ctx.createLinearGradient(0, 0, 512, 104);
    g.addColorStop(0, '#cfc7b9');
    g.addColorStop(0.5, '#dcd5c8');
    g.addColorStop(1, '#c3baa9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 104);
    const rand = mulberry32(42);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,55,48,0.12)';
      ctx.fillRect(rand() * 512, rand() * 104, 2, 2);
    }
    ctx.fillStyle = '#9e2620';
    ctx.font = 'bold 42px "Songti SC", "STSong", "KaiTi", "SimSun", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 54);
  } else {
    ctx.fillStyle = variant === 'gate' ? '#173766' : '#183459';
    ctx.fillRect(0, 0, 512, 104);
    ctx.strokeStyle = 'rgba(232, 206, 146, 0.72)';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(6, 6, 500, 92);
    ctx.fillStyle = variant === 'gate' ? '#f6e1a8' : '#f8fafc';
    ctx.font = 'bold 44px "Songti SC", "STSong", "Noto Serif SC", "Microsoft YaHei", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 54);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
