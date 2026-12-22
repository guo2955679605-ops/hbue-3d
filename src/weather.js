import * as THREE from 'three';

function makeSoftCircleTex(innerColor, outerColor) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.6, outerColor);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Dynamic Wuhan Weather (Clear / Gentle Rain + Ambient Rain Audio / Winter Snow)
 * + 3D Celebratory Fireworks Show over 藏龙湖 & Library!
 */
export function createWeatherAndFireworks(scene, { sandbox, onWeatherChange }) {
  let weather = 'clear'; // 'clear' | 'rain' | 'snow'

  // --- 1. Rain Streaks (1800 diagonal falling drops following active camera!) ---
  const RAIN_N = 1800;
  const rainPos = new Float32Array(RAIN_N * 3);
  const rainSpeeds = new Float32Array(RAIN_N);
  for (let i = 0; i < RAIN_N; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 140;
    rainPos[i * 3 + 1] = Math.random() * 75;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    rainSpeeds[i] = 34 + Math.random() * 18;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  // Elongated vertical raindrop sprite
  const rainCanvas = document.createElement('canvas');
  rainCanvas.width = 16; rainCanvas.height = 64;
  const rctx = rainCanvas.getContext('2d');
  const rg = rctx.createLinearGradient(0, 0, 0, 64);
  rg.addColorStop(0, 'rgba(210,235,255,0)');
  rg.addColorStop(0.5, 'rgba(220,240,255,0.85)');
  rg.addColorStop(1, 'rgba(255,255,255,0.95)');
  rctx.fillStyle = rg;
  rctx.fillRect(6, 4, 4, 56);
  const rainTex = new THREE.CanvasTexture(rainCanvas);

  const rainMat = new THREE.PointsMaterial({
    map: rainTex,
    color: 0xdbeafe,
    size: 2.2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  rainPoints.frustumCulled = false;
  scene.add(rainPoints);

  // --- 2. Winter Snowflakes (1500 gently drifting glowing snowflakes) ---
  const SNOW_N = 1500;
  const snowPos = new Float32Array(SNOW_N * 3);
  const snowMeta = [];
  for (let i = 0; i < SNOW_N; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 180;
    snowPos[i * 3 + 1] = Math.random() * 85;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 180;
    snowMeta.push({ spd: 3.2 + Math.random() * 3.0, ph: Math.random() * 6.28 });
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: makeSoftCircleTex('rgba(255,255,255,1)', 'rgba(235,246,255,0.75)'),
    color: 0xffffff,
    size: 1.65,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.visible = false;
  snowPoints.frustumCulled = false;
  scene.add(snowPoints);

  // --- 3. Gentle Synthesized Ambient Rain White-Noise Audio ---
  let rainAudioCtx = null;
  let rainGain = null;

  function setRainSound(on) {
    if (on) {
      try {
        if (!rainAudioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          rainAudioCtx = new AC();
          const bufSize = rainAudioCtx.sampleRate * 2;
          const buf = rainAudioCtx.createBuffer(1, bufSize, rainAudioCtx.sampleRate);
          const ch = buf.getChannelData(0);
          let b0 = 0, b1 = 0, b2 = 0;
          for (let i = 0; i < bufSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            ch[i] = (b0 + b1 + b2 + white * 0.05) * 0.45;
          }
          const src = rainAudioCtx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const filter = rainAudioCtx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 1850;
          rainGain = rainAudioCtx.createGain();
          rainGain.gain.value = 0.001;
          src.connect(filter).connect(rainGain).connect(rainAudioCtx.destination);
          src.start();
        }
        if (rainAudioCtx.state === 'suspended') rainAudioCtx.resume().catch(() => {});
        rainGain.gain.setTargetAtTime(0.14, rainAudioCtx.currentTime, 0.4);
      } catch {
        // Ignore audio errors
      }
    } else if (rainGain && rainAudioCtx) {
      rainGain.gain.setTargetAtTime(0.0001, rainAudioCtx.currentTime, 0.3);
    }
  }

  function setWeather(mode) {
    weather = mode;
    rainPoints.visible = mode === 'rain';
    snowPoints.visible = mode === 'snow';
    setRainSound(mode === 'rain');

    // Toggle colorful 3D umbrellas on all walking campus NPCs when raining!
    if (sandbox && sandbox.npcs) {
      for (const npc of sandbox.npcs) {
        if (npc.char && npc.char.setUmbrella) {
          npc.char.setUmbrella(mode === 'rain' && npc.state !== 'riding' && npc.state !== 'knocked');
        }
      }
    }
    if (onWeatherChange) onWeatherChange(mode);
  }

  // --- 4. 3D Celebratory Fireworks Show over 藏龙湖 & Library! ---
  const FW_PARTICLES = 900;
  const fwPos = new Float32Array(FW_PARTICLES * 3);
  const fwCol = new Float32Array(FW_PARTICLES * 3);
  const fwVel = new Float32Array(FW_PARTICLES * 3);
  const fwLife = new Float32Array(FW_PARTICLES);
  const fwGeo = new THREE.BufferGeometry();
  fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3));
  fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));

  const fwMat = new THREE.PointsMaterial({
    map: makeSoftCircleTex('rgba(255,255,255,1)', 'rgba(255,245,210,0.85)'),
    size: 6.8,
    vertexColors: true,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fwPoints = new THREE.Points(fwGeo, fwMat);
  fwPoints.frustumCulled = false;
  fwPoints.visible = false;
  scene.add(fwPoints);

  let fwSlot = 0;
  let fwShowTimer = 0;
  let fwBurstCd = 0;
  const fwPalette = [0xff5e7e, 0xfacc15, 0x38bdf8, 0xa855f7, 0x4ade80, 0xfb923c, 0xf472b6];
  const tmpCol = new THREE.Color();

  function playFireworkPop() {
    try {
      if (!rainAudioCtx) return; // Avoid creating extra AudioContexts in headless environments
      if (rainAudioCtx.state !== 'running') return;
      const t = rainAudioCtx.currentTime;
      const osc = rainAudioCtx.createOscillator();
      const g = rainAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.28);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(rainAudioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    } catch {
      // Ignore
    }
  }

  function spawnFireworkBurst(cx, cy, cz) {
    fwPoints.visible = true;
    const hex = fwPalette[Math.floor(Math.random() * fwPalette.length)];
    const hex2 = fwPalette[Math.floor(Math.random() * fwPalette.length)];
    const count = 95;
    for (let i = 0; i < count; i++) {
      const idx = fwSlot;
      fwSlot = (fwSlot + 1) % FW_PARTICLES;
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const spd = 16 + Math.random() * 24;

      fwPos[idx * 3] = cx;
      fwPos[idx * 3 + 1] = cy;
      fwPos[idx * 3 + 2] = cz;
      fwVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * spd;
      fwVel[idx * 3 + 1] = Math.cos(phi) * spd + 4;
      fwVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
      fwLife[idx] = 1.4 + Math.random() * 1.1;

      tmpCol.setHex(i % 3 === 0 ? hex2 : hex);
      fwCol[idx * 3] = tmpCol.r;
      fwCol[idx * 3 + 1] = tmpCol.g;
      fwCol[idx * 3 + 2] = tmpCol.b;
    }
    fwGeo.attributes.color.needsUpdate = true;
    playFireworkPop();
  }

  function triggerFireworksShow(durationSec = 14) {
    fwShowTimer = Math.max(fwShowTimer, durationSec);
    fwBurstCd = 0.05;
  }

  // --- 5. Per-Frame Weather & Fireworks Update ---
  function update(dt, sec, camera, isStreetView) {
    const cx = isStreetView ? camera.position.x : 0;
    const cz = isStreetView ? camera.position.z : 0;
    const span = isStreetView ? 120 : 1200;
    const maxY = isStreetView ? 58 : 260;

    if (weather === 'rain') {
      rainMat.size = isStreetView ? 1.85 : 7.5;
      const pa = rainGeo.attributes.position;
      for (let i = 0; i < RAIN_N; i++) {
        let x = pa.getX(i) - 4.5 * dt;
        let y = pa.getY(i) - rainSpeeds[i] * dt * (isStreetView ? 1.0 : 2.6);
        let z = pa.getZ(i);
        if (y < 0.2 || Math.abs(x - cx) > span * 0.6 || Math.abs(z - cz) > span * 0.6) {
          x = cx + (Math.random() - 0.5) * span;
          y = maxY * (0.55 + Math.random() * 0.45);
          z = cz + (Math.random() - 0.5) * span;
        }
        pa.setXYZ(i, x, y, z);
      }
      pa.needsUpdate = true;
    } else if (weather === 'snow') {
      snowMat.size = isStreetView ? 1.35 : 6.2;
      const pa = snowGeo.attributes.position;
      for (let i = 0; i < SNOW_N; i++) {
        const m = snowMeta[i];
        let x = pa.getX(i) + Math.sin(sec * 1.2 + m.ph) * 2.2 * dt;
        let y = pa.getY(i) - m.spd * dt * (isStreetView ? 1.0 : 2.2);
        let z = pa.getZ(i) + Math.cos(sec * 0.9 + m.ph) * 1.8 * dt;
        if (y < 0.2 || Math.abs(x - cx) > span * 0.6 || Math.abs(z - cz) > span * 0.6) {
          x = cx + (Math.random() - 0.5) * span;
          y = maxY * (0.55 + Math.random() * 0.45);
          z = cz + (Math.random() - 0.5) * span;
        }
        pa.setXYZ(i, x, y, z);
      }
      pa.needsUpdate = true;
    }

    // Fireworks orchestration (right in skyline view when in Street View, or over Library/Lake in Aerial!)
    if (fwShowTimer > 0) {
      fwShowTimer -= dt;
      fwBurstCd -= dt;
      if (fwBurstCd <= 0) {
        fwBurstCd = 0.65 + Math.random() * 0.48;
        let bx, by, bz;
        if (isStreetView) {
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
          const dist = 58 + Math.random() * 48;
          bx = camera.position.x + fwd.x * dist + (Math.random() - 0.5) * 46;
          bz = camera.position.z + fwd.z * dist + (Math.random() - 0.5) * 46;
          by = 24 + Math.random() * 24;
        } else {
          bx = 25 + (Math.random() - 0.5) * 140;
          by = 68 + Math.random() * 48;
          bz = -35 + (Math.random() - 0.5) * 140;
        }
        spawnFireworkBurst(bx, by, bz);
      }
    }

    if (fwPoints.visible) {
      let anyAlive = false;
      const pa = fwGeo.attributes.position;
      for (let i = 0; i < FW_PARTICLES; i++) {
        if (fwLife[i] <= 0) {
          pa.setY(i, -999);
          continue;
        }
        anyAlive = true;
        fwLife[i] -= dt;
        fwVel[i * 3] *= Math.pow(0.45, dt);
        fwVel[i * 3 + 1] = fwVel[i * 3 + 1] * Math.pow(0.55, dt) - 12.0 * dt;
        fwVel[i * 3 + 2] *= Math.pow(0.45, dt);
        const nx = pa.getX(i) + fwVel[i * 3] * dt;
        const ny = pa.getY(i) + fwVel[i * 3 + 1] * dt;
        const nz = pa.getZ(i) + fwVel[i * 3 + 2] * dt;
        pa.setXYZ(i, nx, ny, nz);
      }
      pa.needsUpdate = true;
      if (!anyAlive && fwShowTimer <= 0) {
        fwPoints.visible = false;
      }
    }
  }

  return {
    setWeather,
    getWeather: () => weather,
    triggerFireworksShow,
    update,
  };
}
