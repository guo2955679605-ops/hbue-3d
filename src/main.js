import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMPUS_DATA } from './campusData.js';
import { buildCampusScene } from './scene.js';
import { createCampusExplorer } from './explorer.js';
import { createInteriorManager } from './interiors.js';
import { createGameplaySystems, OUTFITS } from './gameplay.js';
import { createWeatherAndFireworks } from './weather.js';
import { createCampusExtras } from './extras.js';
import { createCampusRadio } from './radio.js';

// --- Renderer & Scene ---
const canvas = document.getElementById('campus');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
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
const enterPromptEl = document.getElementById('enter-prompt');
const sceneFadeEl = document.getElementById('scene-fade');
const sceneFadeTextEl = document.getElementById('scene-fade-text');
const interiorTitleEl = document.getElementById('interior-title');
const actModalEl = document.getElementById('activity-modal');
const actSubEl = document.getElementById('act-sub');
const actTitleEl = document.getElementById('act-title');
const actBodyEl = document.getElementById('act-body');
let toastTimer = null;
let selectedBuildingMeta = null;

function showToast(text) {
  checkinToastEl.textContent = text;
  checkinToastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => checkinToastEl.classList.add('hidden'), 3600);
}

// --- Full Auto-Save Persistence + Campus Life RPG Stats + Avatar Customization Profile ---
const SAVE_KEY = 'hbue_save_v2';
const DEFAULT_PROFILE = {
  nickname: '经院萌新',
  gender: 'male',
  skirt: false,
  hairStyle: 0,
  hairColor: 0x1c1816,
  skinColor: '#f5cfa8',
  hasBag: true,
  hideHat: false,
};

const life = {
  energy: 100,
  hunger: 88,
  credits: 0,
  money: 100,
  minutes: 9 * 60, // 09:00
  milkTeas: 1,     // 1 complimentary 杨枝甘露 milk tea
  fishStrips: 2,   // 2 complimentary 鲜虾猫条 for celebrity campus cats!
  turboBought: false,
  hoverUnlocked: false,
  ownedOutfits: new Set(['classic']),
  currentOutfit: 'classic',
};
const playerProfile = { ...DEFAULT_PROFILE };
const unlockedAch = new Set();

function loadSavedState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data && data.life) {
      const l = data.life;
      if (Number.isFinite(l.energy)) life.energy = l.energy;
      if (Number.isFinite(l.hunger)) life.hunger = l.hunger;
      if (Number.isFinite(l.credits)) life.credits = l.credits;
      if (Number.isFinite(l.money)) life.money = l.money;
      if (Number.isFinite(l.minutes)) life.minutes = l.minutes;
      if (Number.isFinite(l.milkTeas)) life.milkTeas = l.milkTeas;
      if (Number.isFinite(l.fishStrips)) life.fishStrips = l.fishStrips;
      life.turboBought = Boolean(l.turboBought);
      life.hoverUnlocked = Boolean(l.hoverUnlocked);
      if (Array.isArray(l.ownedOutfits) && l.ownedOutfits.length) {
        life.ownedOutfits = new Set(l.ownedOutfits);
        life.ownedOutfits.add('classic');
      }
      if (typeof l.currentOutfit === 'string' && life.ownedOutfits.has(l.currentOutfit)) {
        life.currentOutfit = l.currentOutfit;
      }
    }
    if (data && Array.isArray(data.achievements)) {
      data.achievements.forEach((id) => unlockedAch.add(id));
    }
    if (data && data.profile) {
      const p = data.profile;
      if (typeof p.nickname === 'string') playerProfile.nickname = p.nickname.slice(0, 12);
      if (p.gender === 'male' || p.gender === 'female') playerProfile.gender = p.gender;
      playerProfile.skirt = Boolean(p.skirt);
      if (Number.isInteger(p.hairStyle) && p.hairStyle >= 0 && p.hairStyle <= 3) playerProfile.hairStyle = p.hairStyle;
      if (Number.isFinite(p.hairColor)) playerProfile.hairColor = p.hairColor;
      if (typeof p.skinColor === 'string' && /^#[0-9a-f]{6}$/i.test(p.skinColor)) playerProfile.skinColor = p.skinColor;
      if (typeof p.hasBag === 'boolean') playerProfile.hasBag = p.hasBag;
      playerProfile.hideHat = Boolean(p.hideHat);
    }
    return true;
  } catch {
    return false;
  }
}

function saveGameState() {
  try {
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        v: 2,
        life: {
          energy: life.energy,
          hunger: life.hunger,
          credits: life.credits,
          money: life.money,
          minutes: life.minutes,
          milkTeas: life.milkTeas,
          fishStrips: life.fishStrips,
          turboBought: life.turboBought,
          hoverUnlocked: life.hoverUnlocked,
          ownedOutfits: [...life.ownedOutfits],
          currentOutfit: life.currentOutfit,
        },
        achievements: [...unlockedAch],
        profile: { ...playerProfile },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

const hadSavedGame = loadSavedState();

const barEnergyEl = document.getElementById('bar-energy');
const barHungerEl = document.getElementById('bar-hunger');
const valEnergyEl = document.getElementById('val-energy');
const valHungerEl = document.getElementById('val-hunger');
const valCreditsEl = document.getElementById('val-credits');
const valMoneyEl = document.getElementById('val-money');
const valClockEl = document.getElementById('val-clock');
const mhudSummaryEl = document.getElementById('mhud-summary');
const lstatNickEl = document.getElementById('lstat-nick');

function renderLifeStats() {
  life.energy = Math.max(0, Math.min(100, Math.round(life.energy)));
  life.hunger = Math.max(0, Math.min(100, Math.round(life.hunger)));
  barEnergyEl.style.width = `${life.energy}%`;
  barEnergyEl.classList.toggle('low', life.energy < 25);
  valEnergyEl.textContent = String(life.energy);

  barHungerEl.style.width = `${life.hunger}%`;
  barHungerEl.classList.toggle('low', life.hunger < 25);
  valHungerEl.textContent = String(life.hunger);

  valCreditsEl.textContent = String(life.credits);
  valMoneyEl.textContent = String(life.money);
  const totalMin = ((life.minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  valClockEl.textContent = `${hh}:${mm}`;
  if (mhudSummaryEl) mhudSummaryEl.textContent = `⚡${life.energy} · 🍜${life.hunger} · ¥${life.money}`;
  if (lstatNickEl) lstatNickEl.textContent = `🎓 ${playerProfile.nickname || '经院萌新'}`;
  saveGameState();
}
renderLifeStats();

function advanceTime(deltaMins) {
  life.minutes = (life.minutes + deltaMins) % 1440;
  renderLifeStats();
}

function transitionCurtain(text, onMid) {
  sceneFadeTextEl.textContent = text;
  sceneFadeEl.classList.add('show');
  setTimeout(() => {
    if (onMid) onMid();
    setTimeout(() => sceneFadeEl.classList.remove('show'), 220);
  }, 300);
}

// --- Canteen Food Menus & Classroom Economics Quiz Bank ---
const CANTEEN_MENUS = [
  {
    win: '1号 武汉热干面 · 早点窗',
    items: [
      { name: '招牌芝麻热干面', price: 6, hunger: 32, energy: 10, desc: '香气浓郁，经院早八灵魂标配！' },
      { name: '三鲜豆皮 + 米酒蛋酒', price: 8, hunger: 38, energy: 14, desc: '武汉地道风味，暖胃又顶饱' },
      { name: '重油烧麦拼小笼包', price: 9, hunger: 42, energy: 12, desc: '黑胡椒糯米香，一口满足' },
      { name: '牛肉宽粉（加卤蛋）', price: 13, hunger: 52, energy: 18, desc: '阿姨手不抖，牛肉满满一大勺！' },
    ],
  },
  {
    win: '2号 楚菜小炒 · 木桶饭窗',
    items: [
      { name: '湖北排骨莲藕汤套餐', price: 15, hunger: 58, energy: 24, desc: '粉糯藕块慢炖鲜汤，家的味道' },
      { name: '一粟堂秘制红烧肉饭', price: 14, hunger: 55, energy: 22, desc: '肥而不腻，汤汁拌饭绝配' },
      { name: '青椒土豆丝盖浇饭', price: 10, hunger: 45, energy: 14, desc: '平价国民神菜，清爽下饭' },
      { name: '干锅千叶豆腐套餐', price: 13, hunger: 50, energy: 18, desc: '焦香入味，米饭免费加！' },
    ],
  },
  {
    win: '3号 麻辣香锅 · 川渝风味窗',
    items: [
      { name: '招牌自选麻辣香锅', price: 18, hunger: 68, energy: 25, desc: '肥牛虾饺藕片爆炒，香飘整层楼！' },
      { name: '重庆豌杂小面', price: 11, hunger: 46, energy: 15, desc: '软糯豌豆配浓香肉臊，微辣过瘾' },
      { name: '藤椒鸡排铁板饭', price: 15, hunger: 58, energy: 20, desc: '滋滋冒油，酥脆鲜香' },
      { name: '番茄肥牛米线', price: 14, hunger: 52, energy: 18, desc: '酸甜鲜美，不吃辣同学首选' },
    ],
  },
  {
    win: '4号 鲜果茶饮 · 轻食窗',
    items: [
      { name: '冰镇杨枝甘露', price: 9, hunger: 25, energy: 22, desc: '芒果西柚清甜解腻，提神醒脑' },
      { name: '烤鸡胸牛油果能量碗', price: 14, hunger: 48, energy: 24, desc: '低脂高蛋白，健身减脂优选' },
      { name: '珍珠烤奶（去冰半糖）', price: 8, hunger: 22, energy: 18, desc: '快乐水回血，上课不犯困' },
      { name: '鲜果三明治 + 拿铁', price: 12, hunger: 36, energy: 28, desc: '精力值大幅拉满，自习神器！' },
    ],
  },
];

const CLASS_QUIZZES = [
  {
    q: '湖北经济学院的八字校训是？',
    opts: ['厚德、博学、经世、济民', '自强、弘毅、求是、拓新', '明德、厚学、沉毅、笃行', '博学、审问、慎思、明辨'],
    ans: 0,
  },
  {
    q: '湖北经济学院藏龙岛校区正中央、环绕图书馆的核心景观湖叫什么？',
    opts: ['汤逊湖', '藏龙湖', '南湖', '东湖'],
    ans: 1,
  },
  {
    q: '宏观经济学中，衡量一个国家或地区在一定时期内生产的所有最终产品和劳务市场价值的指标是？',
    opts: ['CPI（居民消费价格指数）', 'GDP（国内生产总值）', '恩格尔系数', '基尼系数'],
    ans: 1,
  },
  {
    q: '会计学最经典的基本恒等式是？',
    opts: ['收入 = 费用 + 成本', '资产 = 负债 + 所有者权益', '利润 = 资产 - 负债', '现金 = 利润 + 折旧'],
    ans: 1,
  },
  {
    q: '当央行在公开市场买入政府债券以刺激经济增长时，这属于哪种政策？',
    opts: ['紧缩性财政政策', '扩张性货币政策', '紧缩性货币政策', '关税贸易政策'],
    ans: 1,
  },
];

let onActivityModalClose = null;
function closeActivityModal() {
  actModalEl.classList.add('hidden');
  if (onActivityModalClose) {
    const fn = onActivityModalClose;
    onActivityModalClose = null;
    fn();
  }
}
document.getElementById('act-close').addEventListener('click', closeActivityModal);
document.getElementById('act-backdrop').addEventListener('click', closeActivityModal);

function openCanteenOrderModal(winIdx, buildingName) {
  const menu = CANTEEN_MENUS[winIdx % CANTEEN_MENUS.length];
  actSubEl.textContent = `${buildingName} · ${menu.win}（校园卡余额 ¥${life.money}）`;
  actTitleEl.textContent = '窗口刷卡点餐';
  actBodyEl.innerHTML = `<div class="menu-grid"></div>`;
  const grid = actBodyEl.querySelector('.menu-grid');
  for (const item of menu.items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-item';
    btn.innerHTML = `
      <div class="menu-item-top"><strong>${item.name}</strong><span class="menu-price">¥${item.price}</span></div>
      <span>${item.desc}</span>
      <span>🍜 饱食 +${item.hunger} · ⚡ 精力 +${item.energy}</span>
    `;
    btn.addEventListener('click', () => {
      if (life.money < item.price) {
        showToast('💳 校园卡余额不足啦！快去教学楼上课或行政楼领奖学金补贴吧！');
        return;
      }
      life.money -= item.price;
      life.hunger = Math.min(100, life.hunger + item.hunger);
      life.energy = Math.min(100, life.energy + item.energy);
      if (winIdx === 3) life.milkTeas += 1;
      advanceTime(30);
      explorer.sfx.playChime();
      closeActivityModal();
      unlockAchievement('foodie');
      showToast(
        winIdx === 3
          ? `🧋 买到「${item.name}」！随身奶茶 +1（出门按 T 可请路人喝奶茶坐后座兜风！）`
          : `🍜 阿姨递来「${item.name}」：“多给你盛一勺！”（饱食 ${life.hunger} · 余额 ¥${life.money}）`
      );
    });
    grid.appendChild(btn);
  }
  actModalEl.classList.remove('hidden');
}

function openClassroomQuizModal(buildingName) {
  if (life.energy < 12) {
    showToast('😴 太困了听不进去课啦！先回宿舍楼睡一觉恢复精力吧！');
    return;
  }
  const quiz = CLASS_QUIZZES[Math.floor(Math.random() * CLASS_QUIZZES.length)];
  actSubEl.textContent = `${buildingName} · 课堂随堂提问`;
  actTitleEl.textContent = '教授点了你的名字回答问题！';
  actBodyEl.innerHTML = `<p class="quiz-q">${quiz.q}</p><div class="quiz-opts"></div>`;
  const optsWrap = actBodyEl.querySelector('.quiz-opts');
  quiz.opts.forEach((txt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quiz-opt';
    btn.textContent = `${['A', 'B', 'C', 'D'][idx]}. ${txt}`;
    btn.addEventListener('click', () => {
      const correct = idx === quiz.ans;
      life.energy = Math.max(0, life.energy - 16);
      life.hunger = Math.max(0, life.hunger - 12);
      life.credits += correct ? 3 : 2;
      life.money += correct ? 20 : 10;
      advanceTime(90);
      explorer.sfx.playChime();
      closeActivityModal();
      showToast(
        correct
          ? `🎉 回答完全正确！教授点赞：学分 +3 · 奖学金 +¥20（当前 ${life.credits} 学分）`
          : `📖 认真听完一节课！正确答案是「${quiz.opts[quiz.ans]}」，学分 +2 · 补助 +¥10`
      );
    });
    optsWrap.appendChild(btn);
  });
  actModalEl.classList.remove('hidden');
}

// --- Wardrobe, Campus Shop & Live Avatar Customization Modal ---
const HAIR_STYLES = [
  { id: 0, name: '清爽短发' },
  { id: 1, name: '活力高马尾' },
  { id: 2, name: '温柔齐肩发' },
  { id: 3, name: '俏皮双马尾' },
];
const HAIR_COLORS = [
  { hex: 0x1c1816, css: '#1c1816', name: '乌黑' },
  { hex: 0x5b3a24, css: '#5b3a24', name: '栗棕' },
  { hex: 0xb87b3e, css: '#b87b3e', name: '焦糖金' },
  { hex: 0xe889a8, css: '#e889a8', name: '樱花粉' },
  { hex: 0x4f78a8, css: '#4f78a8', name: '雾霾蓝' },
  { hex: 0x94a3b8, css: '#94a3b8', name: '学院银' },
];
const SKIN_TONES = [
  { css: '#fde0c6', name: '白皙' },
  { css: '#f5cfa8', name: '自然' },
  { css: '#e2b082', name: '暖麦' },
  { css: '#c68d5c', name: '古铜' },
];

function applyPlayerProfile(persist = true) {
  if (typeof explorer !== 'undefined' && explorer.applyProfile) explorer.applyProfile(playerProfile);
  if (typeof interior !== 'undefined' && interior.applyProfile) interior.applyProfile(playerProfile);
  if (lstatNickEl) lstatNickEl.textContent = `🎓 ${playerProfile.nickname || '经院萌新'}`;
  if (persist) saveGameState();
}

function openWardrobeModal(activeTab = 'shop') {
  actSubEl.textContent = `校园衣柜 & 捏脸 · 一卡通余额 ¥${life.money} · 已开启自动存档`;
  actTitleEl.textContent = activeTab === 'custom' ? '✨ 角色捏脸与个性昵称' : '👔 换装穿搭与校园好物';
  actBodyEl.innerHTML = `
    <div class="wardrobe-tabs">
      <button type="button" class="wtab-btn ${activeTab === 'shop' ? 'active' : ''}" data-tab="shop">👔 穿搭与商店</button>
      <button type="button" class="wtab-btn ${activeTab === 'custom' ? 'active' : ''}" data-tab="custom">✨ 角色捏脸与昵称</button>
    </div>
    <div id="wardrobe-pane"></div>
  `;

  actBodyEl.querySelectorAll('.wtab-btn').forEach((tb) => {
    tb.addEventListener('click', () => openWardrobeModal(tb.dataset.tab));
  });

  const pane = actBodyEl.querySelector('#wardrobe-pane');

  if (activeTab === 'custom') {
    pane.innerHTML = `
      <div class="custom-panel">
        <div class="custom-group">
          <label for="cust-nick">头顶昵称（也会自动填入许愿河灯）</label>
          <div class="wish-row">
            <input type="text" id="cust-nick" class="wish-input" maxlength="12" placeholder="输入你的经院昵称..." />
          </div>
        </div>
        <div class="custom-group">
          <label>角色体型 & 下装</label>
          <div class="custom-chips" id="cust-body">
            <button type="button" class="cchip ${playerProfile.gender === 'male' ? 'active' : ''}" data-g="male" data-sk="0">👦 男生</button>
            <button type="button" class="cchip ${playerProfile.gender === 'female' && playerProfile.skirt ? 'active' : ''}" data-g="female" data-sk="1">👧 女生 · 百褶裙</button>
            <button type="button" class="cchip ${playerProfile.gender === 'female' && !playerProfile.skirt ? 'active' : ''}" data-g="female" data-sk="0">👧 女生 · 长裤</button>
          </div>
        </div>
        <div class="custom-group">
          <label>个性发型</label>
          <div class="custom-chips" id="cust-hair"></div>
        </div>
        <div class="custom-group">
          <label>发色选择</label>
          <div class="swatch-row" id="cust-hcol"></div>
        </div>
        <div class="custom-group">
          <label>肤色 & 配饰</label>
          <div class="swatch-row" id="cust-skin"></div>
          <div class="custom-chips" style="margin-top:6px">
            <button type="button" id="cust-bag" class="cchip ${playerProfile.hasBag ? 'active' : ''}">🎒 双肩书包：${playerProfile.hasBag ? '背着' : '隐藏'}</button>
            <button type="button" id="cust-hat" class="cchip ${!playerProfile.hideHat ? 'active' : ''}">🧢 套装帽子：${!playerProfile.hideHat ? '佩戴' : '摘下露发型'}</button>
          </div>
        </div>
        <div class="save-footer">
          <span>💾 所有外观、余额、学分与成就已自动保存至本机</span>
        </div>
      </div>
    `;

    const nickInput = pane.querySelector('#cust-nick');
    nickInput.value = playerProfile.nickname;
    nickInput.addEventListener('input', () => {
      playerProfile.nickname = nickInput.value.trim().slice(0, 12);
      applyPlayerProfile(true);
    });

    pane.querySelectorAll('#cust-body .cchip').forEach((b) => {
      b.addEventListener('click', () => {
        playerProfile.gender = b.dataset.g;
        playerProfile.skirt = b.dataset.sk === '1';
        applyPlayerProfile(true);
        openWardrobeModal('custom');
      });
    });

    const hairWrap = pane.querySelector('#cust-hair');
    for (const hs of HAIR_STYLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cchip ${playerProfile.hairStyle === hs.id ? 'active' : ''}`;
      b.textContent = hs.name;
      b.addEventListener('click', () => {
        playerProfile.hairStyle = hs.id;
        if (hs.id > 0) playerProfile.hideHat = true;
        applyPlayerProfile(true);
        openWardrobeModal('custom');
      });
      hairWrap.appendChild(b);
    }

    const hcolWrap = pane.querySelector('#cust-hcol');
    for (const hc of HAIR_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `cswatch ${playerProfile.hairColor === hc.hex ? 'active' : ''}`;
      sw.style.background = hc.css;
      sw.title = hc.name;
      sw.addEventListener('click', () => {
        playerProfile.hairColor = hc.hex;
        applyPlayerProfile(true);
        openWardrobeModal('custom');
      });
      hcolWrap.appendChild(sw);
    }

    const skinWrap = pane.querySelector('#cust-skin');
    for (const sk of SKIN_TONES) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `cswatch ${playerProfile.skinColor.toLowerCase() === sk.css.toLowerCase() ? 'active' : ''}`;
      sw.style.background = sk.css;
      sw.title = sk.name;
      sw.addEventListener('click', () => {
        playerProfile.skinColor = sk.css;
        applyPlayerProfile(true);
        openWardrobeModal('custom');
      });
      skinWrap.appendChild(sw);
    }

    pane.querySelector('#cust-bag').addEventListener('click', () => {
      playerProfile.hasBag = !playerProfile.hasBag;
      applyPlayerProfile(true);
      openWardrobeModal('custom');
    });
    pane.querySelector('#cust-hat').addEventListener('click', () => {
      playerProfile.hideHat = !playerProfile.hideHat;
      applyPlayerProfile(true);
      openWardrobeModal('custom');
    });

    actModalEl.classList.remove('hidden');
    return;
  }

  pane.innerHTML = `<div class="menu-grid" id="wardrobe-grid"></div><div class="save-footer"><span>💾 余额 / 学分 / 衣柜 / 成就自动存档</span><button type="button" id="btn-reset-save" class="wish-refresh-btn">🗑️ 重置本地存档</button></div>`;
  const grid = pane.querySelector('#wardrobe-grid');

  for (const ofit of OUTFITS) {
    const owned = life.ownedOutfits.has(ofit.id);
    const wearing = life.currentOutfit === ofit.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-item';
    btn.innerHTML = `
      <div class="menu-item-top">
        <strong>${ofit.name}</strong>
        <span class="outfit-chip ${wearing ? 'wearing' : ''}">${wearing ? '穿戴中' : owned ? '点击换装' : `¥${ofit.price}`}</span>
      </div>
      <span>${ofit.desc}</span>
    `;
    btn.addEventListener('click', () => {
      if (!owned) {
        if (life.money < ofit.price) {
          showToast('💳 校园卡余额不足！去送两单外卖、上节课或行政楼领补贴吧！');
          return;
        }
        life.money -= ofit.price;
        life.ownedOutfits.add(ofit.id);
      }
      life.currentOutfit = ofit.id;
      explorer.applyOutfit(ofit);
      interior.applyOutfit(ofit);
      gameplay.setGuardImmune(Boolean(ofit.immuneWanted));
      renderLifeStats();
      explorer.sfx.playChime();
      openWardrobeModal('shop');
      showToast(`👔 已换上「${ofit.name}」！${ofit.immuneWanted ? '（已获得保卫处免疫特效！）' : ''}`);
    });
    grid.appendChild(btn);
  }

  // Bonus item 1: E-Scooter Turbo Lithium Battery Upgrade
  const turboBtn = document.createElement('button');
  turboBtn.type = 'button';
  turboBtn.className = 'menu-item';
  turboBtn.innerHTML = `
    <div class="menu-item-top">
      <strong>⚡ 小电驴涡轮锂电</strong>
      <span class="outfit-chip ${life.turboBought ? 'wearing' : ''}">${life.turboBought ? '已升级' : '¥45'}</span>
    </div>
    <span>全校小电驴极速与加速 +30%，飙车送外卖神器！</span>
  `;
  turboBtn.addEventListener('click', () => {
    if (life.turboBought) return;
    if (life.money < 45) { showToast('💳 余额不足 ¥45！'); return; }
    life.money -= 45;
    life.turboBought = true;
    explorer.setTurboUpgrade(true);
    renderLifeStats();
    explorer.sfx.playChime();
    openWardrobeModal('shop');
    showToast('⚡ 小电驴涡轮锂电改装完成！按 Shift 体验极速飙车！');
  });
  grid.appendChild(turboBtn);

  // Bonus item 2: Takeaway Milk Tea for recruiting buddy
  const teaBtn = document.createElement('button');
  teaBtn.type = 'button';
  teaBtn.className = 'menu-item';
  teaBtn.innerHTML = `
    <div class="menu-item-top">
      <strong>🧋 杨枝甘露奶茶</strong>
      <span class="menu-price">¥8</span>
    </div>
    <span>现有 ${life.milkTeas} 杯 · 靠近路人按 T 送奶茶邀TA坐后座兜风！</span>
  `;
  teaBtn.addEventListener('click', () => {
    if (life.money < 8) { showToast('💳 余额不足 ¥8！'); return; }
    life.money -= 8;
    life.milkTeas += 1;
    renderLifeStats();
    explorer.sfx.playChime();
    openWardrobeModal('shop');
    showToast(`🧋 买好啦！随身奶茶 ${life.milkTeas} 杯，靠近任意同学按 T 邀TA同行！`);
  });
  grid.appendChild(teaBtn);

  // Bonus item 3: Fish Strips for Celebrity Campus Cats
  const catBtn = document.createElement('button');
  catBtn.type = 'button';
  catBtn.className = 'menu-item';
  catBtn.innerHTML = `
    <div class="menu-item-top">
      <strong>🐟 鲜虾猫条（3根）</strong>
      <span class="menu-price">¥5</span>
    </div>
    <span>现有 ${life.fishStrips} 根 · 靠近校园流浪猫按 C 喂猫，领养坐小电驴前车筐！</span>
  `;
  catBtn.addEventListener('click', () => {
    if (life.money < 5) { showToast('💳 余额不足 ¥5！'); return; }
    life.money -= 5;
    life.fishStrips += 3;
    renderLifeStats();
    explorer.sfx.playChime();
    openWardrobeModal('shop');
    showToast(`🐟 买到 3 根鲜虾猫条！快去图书馆/一粟堂/樱花大道喂校猫吧！`);
  });
  grid.appendChild(catBtn);

  // Bonus item 4: Early Unlock Futuristic Flying Hoverboard
  const hovUnlocked = explorer.isHoverUnlocked();
  const hovBtn = document.createElement('button');
  hovBtn.type = 'button';
  hovBtn.className = 'menu-item';
  hovBtn.innerHTML = `
    <div class="menu-item-top">
      <strong>🛸 未来悬浮滑板（低空飞行）</strong>
      <span class="outfit-chip ${hovUnlocked ? 'wearing' : ''}">${hovUnlocked ? '已解锁(按B)' : '¥120 / 寻宝免费'}</span>
    </div>
    <span>集齐 5 件隐藏宝物免费得，或直接解锁！按 B 低空飞跃藏龙湖！</span>
  `;
  hovBtn.addEventListener('click', () => {
    if (hovUnlocked) {
      closeActivityModal();
      explorer.toggleHoverboard();
      return;
    }
    if (life.money < 120) { showToast('💳 余额不足 ¥120，或者去寻齐 5 件校园宝物免费解锁！'); return; }
    life.money -= 120;
    life.hoverUnlocked = true;
    explorer.setHoverUnlocked(true);
    renderLifeStats();
    explorer.sfx.playChime();
    openWardrobeModal('shop');
    showToast('🛸 已解锁未来悬浮滑板！按 B 键立即在藏龙岛低空起飞！');
  });
  grid.appendChild(hovBtn);

  let resetArmed = false;
  const resetBtn = pane.querySelector('#btn-reset-save');
  resetBtn.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = '⚠️ 再点一次确认清空';
      resetBtn.style.borderColor = '#ef4444';
      resetBtn.style.color = '#ef4444';
      return;
    }
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem('hbue_3d_checkins_v1');
      localStorage.removeItem('hbue_treasures_v1');
    } catch {}
    window.location.reload();
  });

  actModalEl.classList.remove('hidden');
}

// --- 3D Gym Basketball Minigame HUD ---
const hoopsHudEl = document.getElementById('hoops-hud');
const hoopsTimeEl = document.getElementById('hoops-time');
const hoopsScoreEl = document.getElementById('hoops-score');
const hoopsStreakEl = document.getElementById('hoops-streak');
const hoopsNeedleEl = document.getElementById('hoops-needle');

// --- Standalone 3D Interior Scene Manager (Dorm / Classroom / Canteen / Library / Gym / Admin) ---
const interior = createInteriorManager({
  canvas,
  onPromptChange(prompt) {
    if (!interior.isActive()) return;
    if (prompt) {
      enterPromptEl.textContent = prompt.label;
      enterPromptEl.classList.remove('hidden');
    } else {
      enterPromptEl.classList.add('hidden');
    }
  },
  onHoopsUpdate({ playing, timeLeft, score, streak, meter, justScored }) {
    hoopsHudEl.classList.toggle('hidden', !playing);
    if (!playing) return;
    hoopsTimeEl.textContent = timeLeft.toFixed(1);
    hoopsScoreEl.textContent = String(score);
    hoopsStreakEl.textContent = streak >= 2 ? `🔥 ${streak} 连中！` : '';
    hoopsNeedleEl.style.left = `${(meter * 100).toFixed(1)}%`;
    if (justScored) {
      explorer.sfx.playSwish();
      showToast(streak >= 3 ? `🔥 超级手感 ${streak} 连中！+3 分！` : '🏀 空心唰网！+2 分！');
    }
  },
  onHoopsEnd(finalScore) {
    life.energy = Math.max(0, life.energy - 16);
    life.hunger = Math.max(0, life.hunger - 14);
    const earnedCredits = Math.max(1, Math.min(5, Math.floor(finalScore / 4) + 1));
    const earnedMoney = finalScore * 2 + 10;
    life.credits += earnedCredits;
    life.money += earnedMoney;
    advanceTime(45);
    explorer.sfx.playChime();
    if (finalScore >= 4) unlockAchievement('hoops');
    if (life.credits >= 6) unlockAchievement('scholar');
    showToast(`🏆 投篮挑战结束！最终得分 ${finalScore} 分 · 体育学分 +${earnedCredits} · 奖金 +¥${earnedMoney}！`);
  },
  onTriggerAction(prompt, bInfo) {
    const bName = bInfo?.name || '校园大楼';
    if (prompt.action === 'dorm_sleep') {
      transitionCurtain('😴 在寝室美美睡了一觉，精力恢复满格...', () => {
        life.energy = 100;
        life.hunger = Math.max(20, life.hunger - 12);
        life.minutes = 8 * 60;
        renderLifeStats();
        document.querySelectorAll('.light-modes .tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.light === '0'));
        setLightMode(0);
      });
      explorer.sfx.playChime();
      showToast('☀️ 早上好！精力已恢复 100%，出门可点击「⏰ 早八」冲刺上课！');
    } else if (prompt.action === 'open_wardrobe') {
      openWardrobeModal();
    } else if (prompt.action === 'dorm_study') {
      if (life.energy < 10) {
        showToast('😴 精力不足，快爬上床休息一会儿吧！');
        return;
      }
      life.energy -= 10;
      life.hunger -= 6;
      life.credits += 1;
      advanceTime(45);
      explorer.sfx.playChime();
      showToast(`💻 在寝室用电脑完成专业复习！学分 +1（共 ${life.credits} 学分）`);
    } else if (prompt.action === 'attend_class') {
      openClassroomQuizModal(bName);
    } else if (prompt.action === 'ask_prof') {
      life.energy = Math.max(0, life.energy - 8);
      life.credits += 1;
      advanceTime(25);
      explorer.sfx.playChime();
      showToast(`👨‍🏫 教授耐心解答了你的经管问题！收获满满，学分 +1`);
    } else if (prompt.action === 'canteen_order') {
      openCanteenOrderModal(prompt.windowIndex || 0, bName);
    } else if (prompt.action === 'lib_study') {
      if (life.energy < 14) {
        showToast('😴 有点犯困啦，先回宿舍休息或去食堂喝杯咖啡再来吧！');
        return;
      }
      life.energy -= 14;
      life.hunger -= 10;
      life.credits += 3;
      life.money += 10;
      advanceTime(90);
      explorer.sfx.playChime();
      showToast(`📚 在藏龙阅览大厅专注自习 1.5 小时！学分 +3 · 励志奖学金 +¥10`);
    } else if (prompt.action === 'lib_book') {
      life.credits += 1;
      advanceTime(20);
      explorer.sfx.playChime();
      showToast('📖 翻阅了馆藏《国富论》与金融经典，学分 +1！');
    } else if (prompt.action === 'gym_minigame') {
      if (life.energy < 14) {
        showToast('🥵 体力不够投篮啦，去宿舍睡一觉或食堂吃顿好的吧！');
        return;
      }
      interior.startHoopsGame();
    } else if (prompt.action === 'admin_stipend') {
      life.money += 50;
      advanceTime(20);
      explorer.sfx.playChime();
      showToast(`🏅 已领取经院勤工助学与奖学金补贴 +¥50！（一卡通余额 ¥${life.money}）`);
    }
  },
  onExit(bInfo) {
    closeActivityModal();
    hoopsHudEl.classList.add('hidden');
    explorer.setPaused(false);
    showToast(`🌤️ 已走出 ${bInfo?.name || '校园建筑'}，回到藏龙岛校园`);
  },
});

document.getElementById('hoops-shoot').addEventListener('click', () => interior.shootBasketball());
document.getElementById('hoops-quit').addEventListener('click', () => interior.stopHoopsGame(true));

// --- Weather (Wuhan Rain / Snow + NPC Umbrellas) & 3D Fireworks + Campus Achievements ---
const weatherIconEl = document.getElementById('weather-icon');
const weatherSys = createWeatherAndFireworks(scene, {
  sandbox,
  onWeatherChange(mode) {
    weatherIconEl.textContent = mode === 'rain' ? '🌧️' : mode === 'snow' ? '❄️' : '☀️';
    const labels = {
      clear: '☀️ 武汉放晴啦，藏龙岛阳光明媚！',
      rain: '🌧️ 武汉梅雨细雨模式开启：全校同学已撑起花伞，聆听治愈雨声~',
      snow: '❄️ 藏龙岛冬日初雪飘落，快去樱花大道和湖心亭拍雪景吧！',
    };
    showToast(labels[mode]);
  },
});

const WEATHER_ORDER = ['clear', 'rain', 'snow'];
function cycleWeather() {
  const cur = weatherSys.getWeather();
  const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(cur) + 1) % WEATHER_ORDER.length];
  weatherSys.setWeather(next);
}
document.getElementById('weather-btn').addEventListener('click', cycleWeather);
document.getElementById('fireworks-btn').addEventListener('click', () => {
  if (interior.isActive()) exitBuildingWithFade();
  weatherSys.triggerFireworksShow(15);
  showToast('🎆 藏龙湖上空燃放 3D 璀璨烟花盛典！（切到🌙华灯夜景观赏更震撼！）');
});

const ACHIEVEMENTS = [
  { id: 'foodie', name: '🍜 一粟堂干饭王', desc: '在校园食堂窗口成功刷卡点餐干饭' },
  { id: 'scholar', name: '🎓 藏龙岛学霸', desc: '在教学楼上课或图书馆自习累计修满 6 学分' },
  { id: 'rider', name: '🛵 藏龙岛车神', desc: '成功骑上/抢走小电驴或完成外卖/早八任务' },
  { id: 'captain', name: '🦢 藏龙湖船长', desc: '登上白天鹅游船泛舟藏龙湖' },
  { id: 'hoops', name: '🏀 体育馆神射手', desc: '在室内体育馆 3D 投篮赛中得分 ≥ 4 分' },
  { id: 'photo', name: '📸 经院记忆收藏家', desc: '使用拍立得模式定格一张校园纪念照' },
];
function unlockAchievement(id) {
  if (unlockedAch.has(id)) return;
  const ach = ACHIEVEMENTS.find((a) => a.id === id);
  if (!ach) return;
  unlockedAch.add(id);
  saveGameState();
  explorer.sfx.playChime();
  weatherSys.triggerFireworksShow(10);
  showToast(`🏆 解锁称号【${ach.name}】！藏龙湖上空为你绽放庆祝烟花 🎆`);
}

function openAchievementsModal() {
  actSubEl.textContent = `已解锁 ${unlockedAch.size} / ${ACHIEVEMENTS.length} 个经院特色称号`;
  actTitleEl.textContent = '🏆 藏龙岛成就称号与烟花盛典';
  actBodyEl.innerHTML = `<div class="menu-grid" id="ach-grid"></div><button type="button" id="ach-fw-btn" class="bcard-btn primary" style="margin-top:6px">🎆 立即燃放藏龙湖 3D 烟花秀</button>`;
  const grid = actBodyEl.querySelector('#ach-grid');
  for (const a of ACHIEVEMENTS) {
    const done = unlockedAch.has(a.id);
    const card = document.createElement('div');
    card.className = 'menu-item';
    card.innerHTML = `
      <div class="menu-item-top">
        <strong>${a.name}</strong>
        <span class="outfit-chip ${done ? 'wearing' : ''}">${done ? '已获得' : '未解锁'}</span>
      </div>
      <span>${a.desc}</span>
    `;
    grid.appendChild(card);
  }
  actBodyEl.querySelector('#ach-fw-btn').addEventListener('click', () => {
    closeActivityModal();
    if (interior.isActive()) exitBuildingWithFade();
    weatherSys.triggerFireworksShow(16);
    showToast('🎆 藏龙湖上空烟花盛典开启！推荐切到🌙夜景抬头观赏！');
  });
  actModalEl.classList.remove('hidden');
}
document.getElementById('btn-achieve').addEventListener('click', openAchievementsModal);

// --- Campus Extras: 7 Cats, 2 Angry Geese, Cloud Wish Lantern Wall, 400m Race & 5 Treasures ---
const radioTickerEl = document.getElementById('radio-ticker');
const raceBannerEl = document.getElementById('race-banner');
const raceStatusEl = document.getElementById('race-status');
const raceStatEl = document.getElementById('race-stat');
const catPromptEl = document.getElementById('cat-prompt');
let tickerTimer = null;

function showBroadcast(msg) {
  radioTickerEl.textContent = `📻 藏龙岛广播站：${msg}`;
  radioTickerEl.classList.remove('hidden');
  if (tickerTimer) clearTimeout(tickerTimer);
  tickerTimer = setTimeout(() => radioTickerEl.classList.add('hidden'), 6000);
}

const BROADCAST_LINES = [
  '各位同学，一粟堂二楼排骨藕汤与热干面刚出锅，请抓紧前往干饭！',
  '温馨提示：藏龙湖畔两只大白鹅脾气火爆，请勿轻易挥拳挑衅~',
  '图书馆前的“大胖橘”正在晒太阳，带根猫条它就会坐你车筐兜风！',
  '提醒骑小电驴在明辨楼前漂移的同学注意减速，保卫处巡逻队已出动！',
  '藏龙湖现已开放云端许愿河灯，欢迎全校校友留下青春心愿！',
];
setInterval(() => {
  if (explorer.isActive() && !interior.isActive() && Math.random() < 0.55) {
    showBroadcast(BROADCAST_LINES[Math.floor(Math.random() * BROADCAST_LINES.length)]);
  }
}, 28000);

let activeWishRender = null;
const extras = createCampusExtras(scene, {
  worldQuery,
  onToast: showToast,
  onWishesLoaded() {
    if (activeWishRender) activeWishRender();
  },
  onReward(m, c) {
    life.money += m;
    life.credits += c;
    advanceTime(20);
    if (life.credits >= 6) unlockAchievement('scholar');
  },
  onRaceUpdate(st) {
    raceBannerEl.classList.toggle('hidden', !st.active);
    if (!st.active) return;
    if (st.countdown > 0) {
      raceStatusEl.textContent = `🏁 各就各位... ${st.countdown}!`;
      raceStatEl.textContent = '准备冲刺';
    } else {
      raceStatusEl.textContent = '🏃 校运会 400m 冲刺赛';
      raceStatEl.textContent = `检查点 ${st.wp}/${st.total} · ${st.elapsed.toFixed(1)}s`;
    }
  },
  onTreasureChange(count, total, item) {
    explorer.sfx.playChime();
    if (count >= total) {
      life.hoverUnlocked = true;
      saveGameState();
      explorer.setHoverUnlocked(true);
      weatherSys.triggerFireworksShow(14);
      showToast(`🛸 集齐全部 ${total} 件经院秘宝！已免费解锁【未来悬浮滑板】，按 B 键低空飞跃校园！`);
      showBroadcast('有同学集齐了藏龙岛五大秘宝，解锁了神秘科幻悬浮滑板！');
    } else {
      showToast(`🧩 发现隐藏秘宝【${item.name}】（${count}/${total}）· 奖励 ¥20 + 2学分！`);
    }
  },
  onGoosePeck() {
    life.energy = Math.max(0, life.energy - 8);
    renderLifeStats();
    showToast('🦢 啊呀！被藏龙岛大鹅狠狠啄了一口（精力 -8）！快骑小电驴逃跑！');
  },
});

function formatWishTime(ts) {
  if (!ts) return '藏龙湖';
  const diff = Math.max(0, Date.now() - Number(ts));
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '藏龙湖';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Cloud Wish Lantern & Alumni Message Wall Modal
function openWishWallModal() {
  if (onActivityModalClose) {
    const prev = onActivityModalClose;
    onActivityModalClose = null;
    prev();
  }
  let chosenColor = 0xfbbf24;
  actSubEl.textContent = 'Cloudflare D1 强一致实时云端同步 · 藏龙湖水上发光莲花河灯';
  actTitleEl.textContent = '🏮 藏龙湖云端许愿河灯 & 校友留言墙';
  actBodyEl.innerHTML = `
    <div class="wish-form">
      <div class="wish-row">
        <input type="text" id="wish-author" class="wish-input" placeholder="你的昵称（如：26届金融学子）" maxlength="18" style="max-width:155px" />
        <input type="text" id="wish-text" class="wish-input" placeholder="写下你的经院心愿或留言..." maxlength="80" />
      </div>
      <div class="wish-row" style="align-items:center;justify-content:space-between">
        <div class="wish-colors">
          <span>河灯颜色：</span>
          <button type="button" class="wcol-btn active" data-col="16510756" style="background:#fbbf24" title="暖金"></button>
          <button type="button" class="wcol-btn" data-col="16020150" style="background:#f472b6" title="樱粉"></button>
          <button type="button" class="wcol-btn" data-col="3718648" style="background:#38bdf8" title="湖蓝"></button>
          <button type="button" class="wcol-btn" data-col="4906624" style="background:#4ade80" title="翠绿"></button>
        </div>
        <button type="button" id="wish-submit" class="bcard-btn primary" style="flex:0 0 auto;padding:7px 16px">🏮 放飞云端河灯</button>
      </div>
    </div>
    <div class="wish-sync-bar">
      <span id="wish-sync-pill" class="wish-sync-pill syncing">⏳ 正在同步云端最新留言...</span>
      <button type="button" id="wish-refresh" class="wish-refresh-btn">🔄 刷新</button>
    </div>
    <ul id="wish-list" class="wish-list"></ul>
  `;

  const authorPrefill = actBodyEl.querySelector('#wish-author');
  if (authorPrefill && playerProfile.nickname && playerProfile.nickname !== '经院萌新') {
    authorPrefill.value = playerProfile.nickname;
  }

  actBodyEl.querySelectorAll('.wcol-btn').forEach((b) => {
    b.addEventListener('click', () => {
      actBodyEl.querySelectorAll('.wcol-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      chosenColor = Number(b.dataset.col);
    });
  });

  function renderWishItems() {
    const ul = actBodyEl.querySelector('#wish-list');
    const pill = actBodyEl.querySelector('#wish-sync-pill');
    if (!ul) return;
    const list = extras.getWishes();
    const st = extras.getWishSyncState();
    if (pill) {
      pill.className = `wish-sync-pill ${st.status}`;
      if (st.status === 'online') {
        pill.textContent = `🟢 云端实时已连接 · 全校可见（共 ${list.length} 条）`;
      } else if (st.status === 'syncing') {
        pill.textContent = `⏳ 正在拉取云端最新留言...（当前 ${list.length} 条）`;
      } else {
        pill.textContent = '🟠 离线模式（仅本机可见，当前网络无法连通云端接口）';
      }
    }

    ul.innerHTML = '';
    for (const w of list) {
      const hex = '#' + (w.color || 0xfbbf24).toString(16).padStart(6, '0');
      const li = document.createElement('li');
      li.className = 'wish-item';
      li.style.borderLeftColor = hex;

      const head = document.createElement('div');
      head.className = 'wish-item-head';
      const strong = document.createElement('strong');
      strong.textContent = `🏮 ${w.author || '经院同学'}`;
      const meta = document.createElement('span');
      meta.textContent = `${formatWishTime(w.ts)} · 点击赏灯`;
      head.append(strong, meta);

      const p = document.createElement('p');
      p.textContent = w.text || '';
      li.append(head, p);

      li.addEventListener('click', () => {
        closeActivityModal();
        if (interior.isActive()) exitBuildingWithFade();
        if (!explorer.isActive()) explorer.enter(68, 80, w.x, w.z);
        else explorer.teleportTo(68, 80, w.x, w.z);
      });
      ul.appendChild(li);
    }
  }

  activeWishRender = renderWishItems;
  renderWishItems();
  extras.refreshWishes();

  const pollTimer = setInterval(() => {
    if (!document.hidden && !actModalEl.classList.contains('hidden')) {
      extras.refreshWishes();
    }
  }, 10000);
  onActivityModalClose = () => {
    activeWishRender = null;
    clearInterval(pollTimer);
  };

  const refreshBtn = actBodyEl.querySelector('#wish-refresh');
  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ 刷新中...';
    const res = await extras.refreshWishes();
    refreshBtn.disabled = false;
    refreshBtn.textContent = '🔄 刷新';
    showToast(res.synced ? `✅ 已同步云端最新留言（共 ${res.wishes.length} 条）` : '⚠️ 当前网络暂时无法连通云端接口，显示本地缓存');
  });

  const submitBtn = actBodyEl.querySelector('#wish-submit');
  submitBtn.addEventListener('click', async () => {
    const author = actBodyEl.querySelector('#wish-author').value.trim() || '经院同学';
    const text = actBodyEl.querySelector('#wish-text').value.trim();
    if (!text) { showToast('请先写下一句心愿或留言哦~'); return; }
    actBodyEl.querySelector('#wish-text').value = '';
    submitBtn.disabled = true;
    const res = await extras.postWish(author, text, chosenColor);
    submitBtn.disabled = false;
    explorer.sfx.playChime();
    renderWishItems();
    showToast(
      res.synced
        ? '🏮 你的许愿河灯已实时同步至云端（秒级可见），全校校友打开即看！'
        : '⚠️ 当前网络未能连上云端，河灯暂仅保存在你本机浏览器中'
    );
    showBroadcast(`${author} 在藏龙湖放飞了一盏许愿河灯：“${text.slice(0, 26)}”`);
  });

  actModalEl.classList.remove('hidden');
}

// 5 Hidden Campus Treasures Log Modal
function openTreasureModal() {
  const found = extras.getFoundTreasures();
  const total = extras.TREASURE_ITEMS.length;
  actSubEl.textContent = `已找到 ${found.size} / ${total} 件秘宝 · 集齐免费解锁【🛸 未来悬浮滑板】`;
  actTitleEl.textContent = '🧩 藏龙岛隐藏秘宝寻宝日志';
  actBodyEl.innerHTML = `<div class="menu-grid" id="tr-grid"></div>`;
  const grid = actBodyEl.querySelector('#tr-grid');
  for (const t of extras.TREASURE_ITEMS) {
    const ok = found.has(t.id);
    const card = document.createElement('div');
    card.className = 'menu-item';
    card.innerHTML = `
      <div class="menu-item-top">
        <strong>${t.name}</strong>
        <span class="outfit-chip ${ok ? 'wearing' : ''}">${ok ? '已寻获' : '线索'}</span>
      </div>
      <span>${t.clue}</span>
    `;
    grid.appendChild(card);
  }
  actModalEl.classList.remove('hidden');
}

document.getElementById('btn-wishes').addEventListener('click', openWishWallModal);
document.getElementById('btn-treasure').addEventListener('click', openTreasureModal);
document.getElementById('btn-hover').addEventListener('click', () => {
  if (interior.isActive()) exitBuildingWithFade();
  explorer.toggleHoverboard();
});
document.getElementById('btn-race').addEventListener('click', () => {
  if (interior.isActive()) exitBuildingWithFade();
  if (explorer.isRiding() || explorer.isSailing() || explorer.isHovering()) explorer.toggleRideOrHijack();
  extras.startTrackRace((x, z, lx, lz) => explorer.teleportTo(x, z, lx, lz));
  showBroadcast('西区运动场 400 米校运会冲刺赛鸣枪开跑，加油！');
});
document.getElementById('race-quit').addEventListener('click', () => extras.stopTrackRace());

// --- Wanted, Quests, Swan Boats & Milk-Tea Buddy Gameplay Systems ---
const wantedBadgeEl = document.getElementById('wanted-badge');
const wantedStarsEl = document.getElementById('wanted-stars');
const wantedEvadeBarEl = document.getElementById('wanted-evade-bar');
const questCardEl = document.getElementById('quest-card');
const questTitleEl = document.getElementById('quest-title');
const questTimeEl = document.getElementById('quest-time');
const questDescEl = document.getElementById('quest-desc');
const buddyPromptEl = document.getElementById('buddy-prompt');

const gameplay = createGameplaySystems(scene, {
  worldQuery,
  sandbox,
  nightGlowList: null,
  onToast: showToast,
  onWantedChange(level, evadeFrac) {
    wantedBadgeEl.classList.toggle('hidden', level <= 0);
    if (level > 0) {
      wantedStarsEl.textContent = '★'.repeat(level) + '☆'.repeat(3 - level);
      wantedEvadeBarEl.style.width = `${Math.round(evadeFrac * 100)}%`;
    }
  },
  onQuestChange(q) {
    if (!q) {
      questCardEl.classList.add('hidden');
      return;
    }
    questCardEl.classList.remove('hidden');
    questTitleEl.textContent = q.title;
    questTimeEl.textContent = `${Math.ceil(q.timeLeft)}s`;
    questDescEl.textContent = q.desc;
  },
  onReward(addMoney, addCredits) {
    life.money += addMoney;
    life.credits += addCredits;
    advanceTime(25);
    unlockAchievement('rider');
    if (life.credits >= 6) unlockAchievement('scholar');
  },
  onCaught() {
    life.money = Math.max(0, life.money - 15);
    renderLifeStats();
    if (explorer.isRiding() || explorer.isSailing()) explorer.toggleRideOrHijack();
    transitionCurtain('📋 被保卫处请去校训石前反思（罚抄校训 · 一卡通 -¥15）', () => {
      explorer.teleportTo(-222, -378, -210, -295);
    });
    showToast('👮 保安大叔：“下回别在校园飙车整蛊啦！记住厚德博学经世济民！”');
  },
});

document.getElementById('btn-quest-deliv').addEventListener('click', () => {
  if (interior.isActive()) exitBuildingWithFade();
  gameplay.startDeliveryQuest();
});
document.getElementById('btn-quest-rush').addEventListener('click', () => {
  if (interior.isActive()) exitBuildingWithFade();
  gameplay.startMorningRushQuest();
});
document.getElementById('btn-shop').addEventListener('click', openWardrobeModal);
document.getElementById('quest-cancel').addEventListener('click', () => {
  gameplay.cancelQuest();
  showToast('已放弃当前校园任务');
});

function enterBuildingWithFade(bInfo) {
  const roomNames = {
    dorm: '温馨 408 寝室',
    teaching: '302 阶梯多媒体教室',
    canteen: '校园美食广场窗口',
    library: '藏龙阅览大厅',
    stadium: '室内灯光篮球馆',
    admin: '师生服务与校史大厅',
    landmark: '校史与学生活动大厅',
  };
  const label = roomNames[bInfo.cat] || '建筑室内';
  // Ducking into any building clears campus security wanted stars!
  const escapedSecurity = gameplay.getWantedLevel() > 0;
  if (escapedSecurity) gameplay.clearWanted(false);
  transitionCurtain(`${bInfo.icon || '🚪'} 正在进入 · ${bInfo.name}（${label}）`, () => {
    if (!explorer.isActive()) {
      explorer.enter(bInfo.x, bInfo.z, bInfo.cx, bInfo.cz);
    }
    explorer.setPaused(true);
    interiorTitleEl.textContent = `${bInfo.icon || '🏛️'} ${bInfo.name} · ${label}`;
    interior.enterBuilding(bInfo);
    if (escapedSecurity) showToast('😎 溜进室内假装好学生，成功洗白保卫处通缉！');
  });
}

function exitBuildingWithFade() {
  if (!interior.isActive()) return;
  closeActivityModal();
  transitionCurtain('🌤️ 正在返回藏龙岛校园室外...', () => {
    interior.leave();
  });
}

document.getElementById('leave-interior').addEventListener('click', exitBuildingWithFade);

const hoverTouchPadEl = document.getElementById('hover-touch-pad');
const explorer = createCampusExplorer({
  scene,
  camera,
  canvas,
  controls,
  worldQuery,
  checkins,
  sandbox,
  setStreetViewMode,
  getGameplay: () => gameplay,
  getExtras: () => extras,
  onToast: showToast,
  onRequestEnterBuilding(entry) {
    enterBuildingWithFade(entry);
  },
  onFeedCat(cat) {
    if (life.fishStrips <= 0) {
      showToast('🐟 猫条吃完啦！点左上角「👔 衣柜」商店 ¥5 再买 3 根鲜虾猫条吧！');
      return;
    }
    life.fishStrips -= 1;
    extras.adoptCat(cat);
    catPromptEl.classList.add('hidden');
    showToast(`🐱 喵~「${cat.name}」超爱你的猫条！现在它会跟着你，骑小电驴时还会跳进前车筐兜风！`);
  },
  onInviteBuddy(npc) {
    if (life.milkTeas <= 0) {
      showToast('🧋 随身没有奶茶啦！点左上角「👔 衣柜」商店或去食堂 4 号窗买一杯吧！');
      return;
    }
    life.milkTeas -= 1;
    gameplay.recruitBuddy(npc);
    explorer.sfx.playChime();
    buddyPromptEl.classList.add('hidden');
    showToast(`💖 同学接过杨枝甘露超开心：“走！我坐你小电驴后座/陪你坐天鹅船兜风！”（剩 ${life.milkTeas} 杯奶茶）`);
  },
  onModeChange(isStreet) {
    if (isStreet) {
      anim = null;
      closeBuildingCard();
      hoverTip.classList.add('hidden');
      renderCheckinList();
    } else {
      checkinDrawerEl.classList.add('hidden');
      ridePromptEl.classList.add('hidden');
      enterPromptEl.classList.add('hidden');
      buddyPromptEl.classList.add('hidden');
      speedBadgeEl.classList.add('hidden');
      gameplay.clearWanted(false);
      const p = PRESETS[0];
      camera.position.set(...p.pos);
      controls.target.set(...p.target);
      controls.update();
      presetBtns.forEach((b, i) => b.classList.toggle('active', i === 0));
    }
  },
  onCheckinUnlock(spot, doneCount, total) {
    renderCheckinList();
    life.money += 15;
    renderLifeStats();
    if (doneCount >= total) {
      showToast(`🎓 恭喜集齐全部 ${total} 处打卡点！奖励校园卡 +¥15`);
    } else {
      showToast(`✨ 打卡成功：${spot.name}（${doneCount} / ${total}）· 奖励 ¥15`);
    }
  },
  onStateUpdate({ active: isAct, thirdPerson, riding, sailing, hovering, speedKmh, nearbyScooter, nearbyBoat, nearbyNpc, nearbyCat, nearbyEntrance }) {
    povLabelEl.textContent = thirdPerson ? '🧑‍🎓 第三人称角色' : '👁️ 第一人称街景';
    if (!isAct || interior.isActive()) return;
    if (nearbyEntrance && !sailing && !hovering) {
      enterPromptEl.textContent = `${nearbyEntrance.icon} 按 E 进入 ${nearbyEntrance.name}（${nearbyEntrance.verb}）`;
      enterPromptEl.classList.remove('hidden');
    } else {
      enterPromptEl.classList.add('hidden');
    }
    if (nearbyNpc && !riding && !sailing && !hovering && life.milkTeas > 0) {
      buddyPromptEl.textContent = `🧋 按 T 请同学喝奶茶同行（剩 ${life.milkTeas} 杯）`;
      buddyPromptEl.classList.remove('hidden');
    } else {
      buddyPromptEl.classList.add('hidden');
    }
    if (nearbyCat && !riding && !sailing && !hovering) {
      catPromptEl.textContent = `🐟 按 C 喂「${nearbyCat.name}」猫条（剩 ${life.fishStrips} 根）`;
      catPromptEl.classList.remove('hidden');
    } else {
      catPromptEl.classList.add('hidden');
    }
    if (hoverTouchPadEl) hoverTouchPadEl.classList.toggle('hidden', !hovering);
    if (hovering) {
      speedBadgeEl.classList.remove('hidden');
      speedValEl.textContent = String(speedKmh || 0);
      ridePromptEl.classList.add('hidden');
      btnRideTxtEl.textContent = '降落';
      btnRideEl.classList.add('ready');
      btnRideEl.classList.remove('hijack');
    } else if (sailing) {
      unlockAchievement('captain');
      speedBadgeEl.classList.remove('hidden');
      speedValEl.textContent = String(speedKmh || 0);
      ridePromptEl.classList.add('hidden');
      btnRideTxtEl.textContent = '登岸';
      btnRideEl.classList.add('ready');
      btnRideEl.classList.remove('hijack');
    } else if (riding) {
      unlockAchievement('rider');
      speedBadgeEl.classList.remove('hidden');
      speedValEl.textContent = String(speedKmh || 0);
      ridePromptEl.classList.add('hidden');
      btnRideTxtEl.textContent = '下车';
      btnRideEl.classList.add('ready');
      btnRideEl.classList.remove('hijack');
    } else {
      speedBadgeEl.classList.add('hidden');
      if (nearbyBoat && !nearbyScooter) {
        ridePromptEl.classList.remove('hidden');
        ridePromptEl.classList.remove('hijack');
        ridePromptEl.textContent = `🦢 按 F 登上白天鹅游船（${nearbyBoat.name}）`;
        btnRideTxtEl.textContent = '开船';
        btnRideEl.classList.add('ready');
        btnRideEl.classList.remove('hijack');
      } else if (nearbyScooter) {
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

buddyPromptEl.addEventListener('click', () => explorer.triggerInviteBuddy());
catPromptEl.addEventListener('click', () => explorer.triggerFeedCat());

// Hydrate saved player avatar, outfit, upgrades & hoverboard right after subsystems mount!
if (life.hoverUnlocked || extras.getFoundTreasures().size >= extras.TREASURE_ITEMS.length) {
  life.hoverUnlocked = true;
  explorer.setHoverUnlocked(true);
}
if (life.turboBought) explorer.setTurboUpgrade(true);
const restoredOutfit = OUTFITS.find((o) => o.id === life.currentOutfit);
if (restoredOutfit) {
  explorer.applyOutfit(restoredOutfit);
  interior.applyOutfit(restoredOutfit);
  gameplay.setGuardImmune(Boolean(restoredOutfit.immuneWanted));
}
applyPlayerProfile(false);
if (hadSavedGame) {
  setTimeout(() => showToast(`💾 欢迎回来，${playerProfile.nickname || '经院同学'}！已自动恢复你的校园进度（¥${life.money} · ${life.credits}学分）`), 900);
}

// --- Polaroid Watermarked Photo Mode (Shortcut P) ---
const photoUiEl = document.getElementById('photo-ui');
const polaroidModalEl = document.getElementById('polaroid-modal');
const polaroidImgEl = document.getElementById('polaroid-img');
const polaroidDlEl = document.getElementById('polaroid-download');
let photoModeActive = false;
let currentPhotoFilter = 'none';

function togglePhotoMode(forceState = null) {
  photoModeActive = forceState !== null ? forceState : !photoModeActive;
  document.body.classList.toggle('photo-mode', photoModeActive);
  photoUiEl.classList.toggle('hidden', !photoModeActive);
  if (!photoModeActive) {
    document.body.classList.remove('photo-filter-sakura', 'photo-filter-film', 'photo-filter-cinema');
  }
}

document.getElementById('photo-btn').addEventListener('click', () => togglePhotoMode(true));
document.getElementById('photo-exit').addEventListener('click', () => togglePhotoMode(false));

document.querySelectorAll('.pfilter[data-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pfilter[data-filter]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentPhotoFilter = btn.dataset.filter;
    document.body.classList.remove('photo-filter-sakura', 'photo-filter-film', 'photo-filter-cinema');
    if (currentPhotoFilter !== 'none') {
      document.body.classList.add(`photo-filter-${currentPhotoFilter}`);
    }
  });
});

document.getElementById('photo-snap').addEventListener('click', () => {
  explorer.sfx.playShutter();
  // Ensure fresh render frame before compositing Polaroid print
  if (interior.isActive()) interior.updateAndRender(renderer, 0, performance.now() * 0.001);
  else renderer.render(scene, camera);

  const srcW = canvas.width;
  const srcH = canvas.height;
  const pad = Math.round(Math.min(srcW, srcH) * 0.045);
  const foot = Math.round(Math.min(srcW, srcH) * 0.16);
  const out = document.createElement('canvas');
  out.width = srcW + pad * 2;
  out.height = srcH + pad + foot;
  const ctx = out.getContext('2d');

  // Crisp Polaroid paper background
  ctx.fillStyle = '#fcfbf8';
  ctx.fillRect(0, 0, out.width, out.height);

  // Apply chosen photographic filter on canvas export
  const filterMap = {
    none: 'none',
    sakura: 'saturate(1.18) brightness(1.06) hue-rotate(-8deg)',
    film: 'sepia(0.28) contrast(1.08) saturate(1.15)',
    cinema: 'contrast(1.12) saturate(0.92) hue-rotate(8deg) brightness(0.96)',
  };
  ctx.filter = filterMap[currentPhotoFilter] || 'none';
  ctx.drawImage(canvas, pad, pad, srcW, srcH);
  ctx.filter = 'none';

  // Watermark caption on bottom Polaroid strip
  const locText = interior.isActive()
    ? (interior.getCurrentBuilding()?.name || '室内打卡')
    : explorer.isSailing()
      ? '藏龙湖 · 白天鹅游船'
      : explorer.isActive()
        ? (minimapLocEl.textContent || '藏龙岛漫游')
        : '藏龙岛校区 · 全景鸟瞰';

  ctx.fillStyle = '#1b4b8a';
  ctx.font = `bold ${Math.round(foot * 0.30)}px "Songti SC", "STSong", "Microsoft YaHei", serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('湖北经济学院 · 藏龙岛校区', pad + 6, pad + srcH + foot * 0.40);

  ctx.fillStyle = '#64748b';
  ctx.font = `${Math.round(foot * 0.21)}px "Microsoft YaHei", sans-serif`;
  ctx.fillText(`📍 ${locText}   ·   厚德 · 博学 · 经世 · 济民`, pad + 6, pad + srcH + foot * 0.74);

  const dataUrl = out.toDataURL('image/png');
  polaroidImgEl.src = dataUrl;
  polaroidDlEl.href = dataUrl;
  polaroidModalEl.classList.remove('hidden');
  unlockAchievement('photo');
});

document.getElementById('polaroid-close').addEventListener('click', () => {
  polaroidModalEl.classList.add('hidden');
  togglePhotoMode(false);
});
document.getElementById('polaroid-backdrop').addEventListener('click', () => {
  polaroidModalEl.classList.add('hidden');
});

// Wire action buttons (Punch, Hijack/Ride, Horn, Enter Building / Interior Action)
document.getElementById('btn-punch').addEventListener('click', () => explorer.triggerPunch());
btnRideEl.addEventListener('click', () => explorer.toggleRideOrHijack());
ridePromptEl.addEventListener('click', () => explorer.toggleRideOrHijack());
document.getElementById('btn-horn').addEventListener('click', () => explorer.triggerHorn());
enterPromptEl.addEventListener('click', () => {
  if (interior.isActive()) {
    interior.triggerCurrentAction();
  } else {
    explorer.tryEnterNearbyBuilding();
  }
});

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
    if (btn.dataset.door) {
      // Teleport right outside an iconic Dorm / Canteen / Teaching Hall / Library entrance door!
      const cat = btn.dataset.door;
      const preferred = { dorm: '桔', canteen: '一粟堂', teaching: '逸夫教学楼', library: '图书馆', stadium: '室内体育馆' }[cat];
      const list = worldQuery.buildingEntrances || [];
      const hit =
        list.find((e) => e.cat === cat && preferred && e.name.includes(preferred)) ||
        list.find((e) => e.cat === cat);
      if (hit) {
        explorer.teleportTo(hit.x, hit.z, hit.cx, hit.cz);
        showToast(`${hit.icon} 已抵达 ${hit.name} 门口，按 E 进入室内！`);
      }
      return;
    }
    if (btn.dataset.spot === 'boat_dock') {
      explorer.teleportTo(68, 80, 68, 96);
      showToast('🦢 已抵达藏龙湖游船码头！按 F 登上白天鹅游船泛舟湖面！');
      return;
    }
    const sp = explorer.spots.find((s) => s.id === btn.dataset.spot);
    if (sp) explorer.teleportTo(sp.x, sp.z, sp.lookX, sp.lookZ);
  });
});

// Virtual D-Pad mouse & touch bindings (works seamlessly both Outdoors and inside 3D Interiors!)
document.querySelectorAll('.dpad-btn').forEach((btn) => {
  const k = btn.dataset.key;
  const down = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    if (interior.isActive()) interior.setVirtualKey(k, true);
    else explorer.setVirtualKey(k, true);
  };
  const up = () => {
    btn.classList.remove('pressed');
    interior.setVirtualKey(k, false);
    explorer.setVirtualKey(k, false);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', up);
  btn.addEventListener('pointercancel', up);
});

// Mobile Collapsible Status Drawer Toggle
const lifeStatsEl = document.getElementById('life-stats');
const mobileHudToggleEl = document.getElementById('mobile-hud-toggle');
const lifeStatsCloseEl = document.getElementById('life-stats-close');
function setMobileHudOpen(open) {
  lifeStatsEl.classList.toggle('mobile-open', open);
  if (mobileHudToggleEl) mobileHudToggleEl.setAttribute('aria-expanded', String(open));
}
if (mobileHudToggleEl) {
  mobileHudToggleEl.addEventListener('click', () => {
    setMobileHudOpen(!lifeStatsEl.classList.contains('mobile-open'));
  });
}
if (lifeStatsCloseEl) {
  lifeStatsCloseEl.addEventListener('click', () => setMobileHudOpen(false));
}
lifeStatsEl.querySelectorAll('.mini-pill').forEach((b) => {
  b.addEventListener('click', () => {
    if (window.innerWidth <= 820) setMobileHudOpen(false);
  });
});

// 360° Analog Virtual Joystick (Multi-touch safe via pointerId + setPointerCapture!)
const vjoyEl = document.getElementById('vjoy');
const vjoyKnobEl = document.getElementById('vjoy-knob');
if (vjoyEl && vjoyKnobEl) {
  let joyPtrId = null;
  let joyCx = 0;
  let joyCy = 0;
  const MAX_R = 42;

  function updateJoy(clientX, clientY) {
    let dx = clientX - joyCx;
    let dy = clientY - joyCy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R;
      dy = (dy / dist) * MAX_R;
    }
    const nx = dx / MAX_R;
    const ny = -dy / MAX_R; // Up = +forward
    const mag = Math.hypot(nx, ny);
    vjoyKnobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    vjoyEl.classList.toggle('sprint', mag > 0.82);
    if (interior.isActive()) {
      interior.setJoystick(nx, ny);
      explorer.setJoystick(0, 0);
    } else {
      explorer.setJoystick(nx, ny);
      interior.setJoystick(0, 0);
    }
  }

  function resetJoy() {
    joyPtrId = null;
    vjoyKnobEl.style.transform = 'translate3d(0, 0, 0)';
    vjoyEl.classList.remove('active', 'sprint');
    explorer.setJoystick(0, 0);
    interior.setJoystick(0, 0);
  }

  vjoyEl.addEventListener('pointerdown', (e) => {
    if (joyPtrId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    joyPtrId = e.pointerId;
    vjoyEl.setPointerCapture?.(e.pointerId);
    const rect = vjoyEl.getBoundingClientRect();
    joyCx = rect.left + rect.width / 2;
    joyCy = rect.top + rect.height / 2;
    vjoyEl.classList.add('active');
    updateJoy(e.clientX, e.clientY);
  });
  vjoyEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPtrId) return;
    e.preventDefault();
    updateJoy(e.clientX, e.clientY);
  });
  vjoyEl.addEventListener('pointerup', (e) => {
    if (e.pointerId === joyPtrId) resetJoy();
  });
  vjoyEl.addEventListener('pointercancel', (e) => {
    if (e.pointerId === joyPtrId) resetJoy();
  });
}

// Hoverboard Climb / Descend Touch & Mouse Hold Buttons
for (const [id, key] of [['hover-up', 'up'], ['hover-down', 'down']]) {
  const el = document.getElementById(id);
  if (!el) continue;
  const down = (e) => {
    e.preventDefault();
    el.classList.add('pressed');
    explorer.setVirtualKey(key, true);
  };
  const up = () => {
    el.classList.remove('pressed');
    explorer.setVirtualKey(key, false);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
}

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

document.getElementById('bcard-enter').addEventListener('click', () => {
  if (selectedBuildingMeta) {
    const en = (worldQuery.buildingEntrances || []).find((e) => e.name === selectedBuildingMeta.name) || {
      name: selectedBuildingMeta.name,
      cat: selectedBuildingMeta.cat,
      icon: '🏛️',
      x: selectedBuildingMeta.cx,
      z: selectedBuildingMeta.cz,
      cx: selectedBuildingMeta.cx,
      cz: selectedBuildingMeta.cz,
    };
    enterBuildingWithFade(en);
  }
});
document.getElementById('bcard-street').addEventListener('click', () => {
  if (selectedBuildingMeta) {
    explorer.enter(selectedBuildingMeta.cx, selectedBuildingMeta.cz, selectedBuildingMeta.cx, selectedBuildingMeta.cz);
  } else {
    explorer.enter();
  }
});
document.getElementById('bcard-close').addEventListener('click', closeBuildingCard);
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

// 6b. Multi-Channel Campus Radio (Clair de Lune / Lo-Fi / Synthwave / Custom Local MP3)
const bgmAudio = document.getElementById('bgm-audio');
const bgmToggle = document.getElementById('bgm-toggle');
const bgmLabelEl = document.getElementById('bgm-label');
const bgmTitleEl = document.getElementById('bgm-title');
const bgmSubEl = document.getElementById('bgm-sub');
const bgmVolume = document.getElementById('bgm-volume');
const bgmVolPct = document.getElementById('bgm-vol-pct');
const bgmFileInput = document.getElementById('bgm-file');
let bgmUserPaused = false;

const radio = createCampusRadio({
  audioEl: bgmAudio,
  onStateChange({ playing, channelIdx, short, title, sub }) {
    bgmToggle.classList.toggle('active', playing);
    bgmToggle.classList.toggle('playing', playing);
    bgmToggle.classList.toggle('waiting', !playing && !bgmUserPaused);
    bgmLabelEl.textContent = short;
    if (bgmTitleEl) bgmTitleEl.textContent = title;
    if (bgmSubEl) bgmSubEl.textContent = sub;
    document.querySelectorAll('.rch-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.ch) === channelIdx);
    });
  },
});

function toggleBgm() {
  if (radio.isPlaying()) {
    bgmUserPaused = true;
    radio.pause();
  } else {
    bgmUserPaused = false;
    radio.play();
  }
}

bgmToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleBgm();
});
document.querySelectorAll('.rch-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    bgmUserPaused = false;
    radio.setChannel(Number(btn.dataset.ch));
    if (!radio.isPlaying()) radio.play();
  });
});
bgmFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) {
    bgmUserPaused = false;
    radio.loadCustomFile(file);
    showToast(`🎵 正在校园电台播放自定义曲目：${file.name}`);
  }
});
bgmVolume.addEventListener('input', () => {
  bgmVolPct.textContent = `${bgmVolume.value}%`;
  radio.setVolume(Number(bgmVolume.value) / 100);
});

bgmToggle.classList.add('waiting');
radio.play();
function unlockBgmOnGesture(e) {
  window.removeEventListener('pointerdown', unlockBgmOnGesture);
  if (e.target && e.target.closest && e.target.closest('#bgm-wrap')) return;
  if (!radio.isPlaying() && !bgmUserPaused) {
    radio.play();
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
  } else if (e.key === 'p' || e.key === 'P') {
    togglePhotoMode();
  } else if (e.key === 'r' || e.key === 'R') {
    cycleWeather();
  } else if (e.key === 'h' || e.key === 'H') {
    document.body.classList.toggle('hide');
  } else if (e.key === 'Escape') {
    if (!polaroidModalEl.classList.contains('hidden')) {
      polaroidModalEl.classList.add('hidden');
    } else if (photoModeActive) {
      togglePhotoMode(false);
    } else if (!actModalEl.classList.contains('hidden')) {
      closeActivityModal();
    } else if (interior.isActive()) {
      if (interior.isHoopsPlaying()) interior.stopHoopsGame(false);
      else exitBuildingWithFade();
    } else if (!checkinDrawerEl.classList.contains('hidden')) {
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

  // Standalone Interior Rendering (Zero outdoor overhead = buttery 60 FPS inside every building!)
  if (interior.isActive()) {
    interior.updateAndRender(renderer, dt, now * 0.001);
    return;
  }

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
  gameplay.update(dt, now * 0.001, {
    isStreetView: explorer.isActive(),
    isInterior: interior.isActive(),
    playerPos: explorer.getPosition(),
    playerYaw: explorer.getYaw(),
    sfx: explorer.sfx,
  });
  extras.update(dt, now * 0.001, {
    isStreetView: explorer.isActive(),
    isInterior: interior.isActive(),
    playerPos: explorer.getPosition(),
  });
  weatherSys.update(dt, now * 0.001, camera, explorer.isActive());
  renderer.render(scene, camera);
  updatePins();
  updateHUD();
}
requestAnimationFrame(animate);
