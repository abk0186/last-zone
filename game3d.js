(function () {
  "use strict";

  const MAP = window.ASTANA_MAP;
  const BOUNDS = MAP.bounds;
  const CHAR_RADIUS = 0.85;
  const GRAVITY = 24;
  const JUMP_VEL = 14.0;

  const DIFF_CONFIG = {
    easy: {
      label: "Лёгкий",
      desc: "Автоприцел, больше жизней, 10 ботов — идеально для детей",
      bots: 10,
      playerHp: 150,
      playerArmor: 75,
      startArmor: 25,
      startMedkits: 2,
      playerDmgMult: 1.75,
      dmgTakenMult: 0.25,
      aimAssistDeg: 34,
      aimAssistRange: 100,
      botReactionMin: 1.1,
      botReactionMax: 1.6,
      botExtraCd: 0.85,
      botInaccuracy: 3.6,
      botPreferBots: true,
      zoneScale: 1.45,
    },
    normal: {
      label: "Обычный",
      desc: "Умеренный автоприцел, 15 ботов, сбалансированный бой",
      bots: 15,
      playerHp: 120,
      playerArmor: 60,
      startArmor: 15,
      startMedkits: 1,
      playerDmgMult: 1.15,
      dmgTakenMult: 0.7,
      aimAssistDeg: 16,
      aimAssistRange: 75,
      botReactionMin: 0.45,
      botReactionMax: 0.85,
      botExtraCd: 0.35,
      botInaccuracy: 1.9,
      botPreferBots: false,
      zoneScale: 1.1,
    },
    hard: {
      label: "Трудный",
      desc: "Без автоприцела, 19 ботов — настоящий вызов",
      bots: 19,
      playerHp: 100,
      playerArmor: 50,
      startArmor: 0,
      startMedkits: 1,
      playerDmgMult: 1.0,
      dmgTakenMult: 1.0,
      aimAssistDeg: 0,
      aimAssistRange: 0,
      botReactionMin: 0.15,
      botReactionMax: 0.35,
      botExtraCd: 0.2,
      botInaccuracy: 1.2,
      botPreferBots: false,
      zoneScale: 1.0,
    },
  };

  let difficulty = "easy";
  try {
    const saved = localStorage.getItem("lastzone_diff");
    if (saved && DIFF_CONFIG[saved]) difficulty = saved;
  } catch (_) {}

  const cheats = { fly: false, god: false, ammo: false, speed: false };
  let flyActive = false;
  let flyUpHeld = false;
  let flyDownHeld = false;

  const WEAPONS = {
    pistol: {
      id: "pistol", name: "Пистолет", damage: 18, fireRate: 0.32,
      speed: 125, range: 88, spread: 0.02, pellets: 1,
      magSize: 12, reloadTime: 1.05, color: 0xffd166, tier: 1, len: 0.58,
    },
    rifle: {
      id: "rifle", name: "Автомат", damage: 17, fireRate: 0.13,
      speed: 145, range: 120, spread: 0.018, pellets: 1,
      magSize: 24, reloadTime: 1.35, color: 0x66d9ff, tier: 2, len: 0.96,
    },
    shotgun: {
      id: "shotgun", name: "Дробовик", damage: 13, fireRate: 0.68,
      speed: 104, range: 48, spread: 0.1, pellets: 5,
      magSize: 6, reloadTime: 1.45, color: 0xff9f5a, tier: 2, len: 0.86,
    },
  };

  const BOT_COLORS = [
    0xff7b54, 0xffb26b, 0x9370db, 0x4cc9f0, 0xf72585,
    0xf9c74f, 0x43aa8b, 0xf3722c, 0x90be6d, 0x577590,
    0xff6b8b, 0x72efdd, 0xc77dff, 0xffbe0b, 0xfb5607,
  ];

  // --- WebAudio Synth ---
  const Sound = {
    ctx: null, muted: false,
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { try { this.ctx = new AC(); } catch (_) {} }
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    tone(f1, f2, dur, type, vol) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(f1, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + dur);
    },
    shoot(wId) {
      if (wId === "shotgun") this.tone(175, 52, 0.14, "sawtooth", 0.1);
      else if (wId === "rifle") this.tone(440, 150, 0.065, "square", 0.05);
      else this.tone(350, 125, 0.075, "triangle", 0.06);
    },
    hit() { this.tone(580, 320, 0.055, "sine", 0.06); },
    pop() { this.tone(280, 680, 0.16, "triangle", 0.095); },
    pickup() { this.tone(460, 760, 0.1, "sine", 0.07); },
    heal() { this.tone(390, 700, 0.2, "sine", 0.08); },
    reload() { this.tone(280, 380, 0.12, "triangle", 0.05); },
    jump() { this.tone(240, 480, 0.12, "sine", 0.065); },
    win() {
      this.tone(523, 523, 0.14, "triangle", 0.09);
      setTimeout(() => this.tone(659, 659, 0.14, "triangle", 0.09), 130);
      setTimeout(() => this.tone(784, 1046, 0.28, "triangle", 0.1), 260);
    },
  };

  // --- DOM ---
  const glCanvas = document.getElementById("glCanvas");
  const lookLayer = document.getElementById("lookLayer");
  const worldLabels = document.getElementById("worldLabels");
  const startScreen = document.getElementById("startScreen");
  const endScreen = document.getElementById("endScreen");
  const hud = document.getElementById("hud");
  const crosshair = document.getElementById("crosshair");
  const hitMarkerEl = document.getElementById("hitMarker");
  const targetLockEl = document.getElementById("targetLock");
  const dmgDirWrap = document.getElementById("dmgDirWrap");
  const killBannerEl = document.getElementById("killBanner");
  const zoneVignette = document.getElementById("zoneVignette");
  const lowHpVignette = document.getElementById("lowHpVignette");
  const lowHpWarning = document.getElementById("lowHpWarning");
  const playBtn = document.getElementById("playBtn");
  const startCheatBtn = document.getElementById("startCheatBtn");
  const hudCheatBtn = document.getElementById("hudCheatBtn");
  const cheatModal = document.getElementById("cheatModal");
  const closeCheatBtn = document.getElementById("closeCheatBtn");
  const cheatDoneBtn = document.getElementById("cheatDoneBtn");
  const chkFly = document.getElementById("chkFly");
  const chkGod = document.getElementById("chkGod");
  const chkAmmo = document.getElementById("chkAmmo");
  const chkSpeed = document.getElementById("chkSpeed");
  const diffDescEl = document.getElementById("diffDesc");
  const diffBtns = Array.from(document.querySelectorAll(".diff-btn"));
  const startMuteBtn = document.getElementById("startMuteBtn");
  const muteBtn = document.getElementById("muteBtn");
  const soundOnIcon = document.getElementById("soundOnIcon");
  const soundOffIcon = document.getElementById("soundOffIcon");
  const aliveCountEl = document.getElementById("aliveCount");
  const killCountEl = document.getElementById("killCount");
  const zoneBadgeEl = document.getElementById("zoneBadge");
  const zoneTextEl = document.getElementById("zoneText");
  const placeTextEl = document.getElementById("placeText");
  const killFeedEl = document.getElementById("killFeed");
  const minimapCanvas = document.getElementById("minimapCanvas");
  const mctx = minimapCanvas.getContext("2d");
  const dropBanner = document.getElementById("dropBanner");
  const dropBannerText = document.getElementById("dropBannerText");
  const jumpPlaneBtn = document.getElementById("jumpPlaneBtn");
  const zoneWarning = document.getElementById("zoneWarning");
  const leftStickZone = document.getElementById("leftStickZone");
  const leftStickBase = document.getElementById("leftStickBase");
  const leftStickKnob = document.getElementById("leftStickKnob");
  const sprintBtn = document.getElementById("sprintBtn");
  const staminaFillEl = document.getElementById("staminaFill");
  const flyControls = document.getElementById("flyControls");
  const flyToggleBtn = document.getElementById("flyToggleBtn");
  const flyUpBtn = document.getElementById("flyUpBtn");
  const flyDownBtn = document.getElementById("flyDownBtn");
  const statusBarEl = document.getElementById("statusBar");
  const hpFillEl = document.getElementById("hpFill");
  const hpValEl = document.getElementById("hpVal");
  const armorFillEl = document.getElementById("armorFill");
  const armorValEl = document.getElementById("armorVal");
  const controlsRight = document.getElementById("controlsRight");
  const pickupBtn = document.getElementById("pickupBtn");
  const pickupSubEl = document.getElementById("pickupSub");
  const healBtn = document.getElementById("healBtn");
  const medkitCountEl = document.getElementById("medkitCount");
  const reloadBtn = document.getElementById("reloadBtn");
  const weaponBtn = document.getElementById("weaponBtn");
  const weaponNameEl = document.getElementById("weaponName");
  const ammoTextEl = document.getElementById("ammoText");
  const jumpCharBtn = document.getElementById("jumpCharBtn");
  const fireBtn = document.getElementById("fireBtn");
  const endBadgeEl = document.getElementById("endBadge");
  const endTitleEl = document.getElementById("endTitle");
  const endSubtitleEl = document.getElementById("endSubtitle");
  const endPlaceEl = document.getElementById("endPlace");
  const endKillsEl = document.getElementById("endKills");
  const endTimeEl = document.getElementById("endTime");
  const restartBtn = document.getElementById("restartBtn");

  // --- Helpers ---
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
  function dist2D(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function dist2D2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

  function nearestLandmarkName(x, z) {
    let best = MAP.landmarks[0], bestD = 1e9;
    for (const lm of MAP.landmarks) {
      const d = dist2D(x, z, lm.x, lm.z);
      if (d < bestD) { bestD = d; best = lm; }
    }
    return best ? best.name : "Левый берег";
  }

  // --- Procedural Canvas Textures (0 external files!) ---
  function makeCanvasTex(size, drawFn, repeat) {
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    drawFn(c.getContext("2d"), size);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.anisotropy = 2;
    return tex;
  }

  const texWindows = makeCanvasTex(256, (g, s) => {
    g.fillStyle = "#e3e7ec";
    g.fillRect(0, 0, s, s);
    const cols = 4, rows = 4;
    const cw = s / cols, ch = s / rows;
    for (let r = 0; r < rows; r++) {
      // Floor spandrel strip
      g.fillStyle = "#cfd6de";
      g.fillRect(0, r * ch, s, 8);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 7, y = r * ch + 11, w = cw - 14, h = ch - 18;
        const lit = ((r * 7 + c * 13) % 5 === 0);
        const grad = g.createLinearGradient(x, y, x, y + h);
        if (lit) {
          grad.addColorStop(0, "#ffe9a8");
          grad.addColorStop(1, "#e0b860");
        } else {
          grad.addColorStop(0, "#4f7fa6");
          grad.addColorStop(0.55, "#365f82");
          grad.addColorStop(1, "#2a4966");
        }
        g.fillStyle = grad;
        g.fillRect(x, y, w, h);
        // Subtle diagonal sky reflection
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + w * 0.55, y); g.lineTo(x, y + h * 0.55);
        g.closePath(); g.fill();
        g.strokeStyle = "#bcc5cf";
        g.lineWidth = 2;
        g.strokeRect(x, y, w, h);
      }
    }
  }, true);

  const texRoad = makeCanvasTex(128, (g, s) => {
    // Sidewalk curbs on left & right edges, dark asphalt in middle
    g.fillStyle = "#9aa2aa";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "#394048";
    g.fillRect(10, 0, s - 20, s);
    // Subtle asphalt grain
    g.fillStyle = "rgba(255,255,255,0.05)";
    for (let i = 0; i < 60; i++) g.fillRect((i * 37) % (s - 24) + 12, (i * 53) % s, 3, 3);
    // Crisp white dashed center lane
    g.fillStyle = "#e8edf2";
    g.fillRect(s / 2 - 2.5, 10, 5, 38);
    g.fillRect(s / 2 - 2.5, 74, 5, 38);
  }, true);

  const texGrass = makeCanvasTex(128, (g, s) => {
    g.fillStyle = "#4fa348";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = i % 2 === 0 ? "rgba(95,186,78,0.45)" : "rgba(42,115,44,0.35)";
      g.beginPath();
      g.arc((i * 29) % s, (i * 47) % s, 4 + (i % 5), 0, Math.PI * 2);
      g.fill();
    }
  }, true);
  texGrass.repeat.set(0.05, 0.05);

  const texPavement = makeCanvasTex(128, (g, s) => {
    g.fillStyle = "#bebcb2";
    g.fillRect(0, 0, s, s);
    g.strokeStyle = "rgba(90,95,88,0.16)";
    g.lineWidth = 2;
    for (let i = 0; i < s; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke();
    }
  }, true);
  texPavement.repeat.set(90, 70);

  const texWater = makeCanvasTex(128, (g, s) => {
    const gr = g.createLinearGradient(0, 0, s, s);
    gr.addColorStop(0, "#1d85c4");
    gr.addColorStop(0.5, "#2ba0db");
    gr.addColorStop(1, "#1a7cb8");
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    g.fillStyle = "rgba(220,248,255,0.28)";
    for (let i = 0; i < 18; i++) {
      g.fillRect((i * 31) % s, (i * 19) % s, 22, 3);
    }
  }, true);

  const texBlobShadow = makeCanvasTex(64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    gr.addColorStop(0, "rgba(0,0,0,0.46)");
    gr.addColorStop(0.65, "rgba(0,0,0,0.22)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  }, false);

  // --- Three.js Setup (Tone Mapping + sRGB + Gradient Sky) ---
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setClearColor(0x7cc4f5, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb4ddf8, 175, 470);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.4, 620);

  const hemiLight = new THREE.HemisphereLight(0xd9f0ff, 0x56645a, 0.68);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff1cf, 0.92);
  sunLight.position.set(180, 240, 110);
  scene.add(sunLight);

  let W = window.innerWidth, H = window.innerHeight;
  window.addEventListener("resize", () => {
    W = window.innerWidth; H = window.innerHeight;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    renderer.setSize(W, H);
  });

  // --- Sky Dome + Sun + Clouds ---
  const clouds = [];
  function buildSky() {
    const skyGeo = new THREE.SphereGeometry(520, 20, 12);
    const pos = skyGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = new THREE.Color(0x2d7fd6);
    const cMid = new THREE.Color(0x7ac5f7);
    const cHor = new THREE.Color(0xe6f2fa);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 520;
      if (y >= 0.25) tmp.copy(cMid).lerp(cTop, clamp((y - 0.25) / 0.75, 0, 1));
      else tmp.copy(cHor).lerp(cMid, clamp((y + 0.05) / 0.3, 0, 1));
      cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    }
    skyGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const skyMesh = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    scene.add(skyMesh);

    // Sun + glow halo
    const sun = new THREE.Mesh(new THREE.SphereGeometry(18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff3b8, fog: false }));
    sun.position.set(270, 260, -190);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(28, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.25, fog: false }));
    halo.position.copy(sun.position);
    scene.add(sun, halo);

    // Soft drifting low-poly clouds
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
    const cGeo = new THREE.SphereGeometry(1, 7, 5);
    for (let i = 0; i < 16; i++) {
      const cg = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const puff = new THREE.Mesh(cGeo, cMat);
        puff.scale.set(rand(14, 24), rand(5, 8), rand(10, 16));
        puff.position.set((k - 1) * 14, rand(-1, 2), rand(-4, 4));
        cg.add(puff);
      }
      cg.position.set(rand(-480, 480), rand(115, 165), rand(-340, 340));
      scene.add(cg);
      clouds.push({ g: cg, sp: rand(2.5, 5.5) });
    }
  }
  buildSky();

  // --- Shared Primitives ---
  const geoBox = new THREE.BoxGeometry(1, 1, 1);
  const geoSphere = new THREE.SphereGeometry(1, 8, 6);
  const geoTracer = new THREE.CylinderGeometry(0.08, 0.08, 1.5, 5);
  geoTracer.rotateX(Math.PI / 2);
  const geoShadow = new THREE.PlaneGeometry(2.1, 2.1);
  geoShadow.rotateX(-Math.PI / 2);

  const matShadow = new THREE.MeshBasicMaterial({ map: texBlobShadow, transparent: true, depthWrite: false });
  const matSkin = new THREE.MeshLambertMaterial({ color: 0xffd7b5 });
  const matDark = new THREE.MeshLambertMaterial({ color: 0x1a2520 });
  const matArmor = new THREE.MeshLambertMaterial({ color: 0x2f9ce6 });
  const matPack = new THREE.MeshLambertMaterial({ color: 0x5c4a3a });
  const matWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const matChuteOrange = new THREE.MeshLambertMaterial({ color: 0xffa73b, side: THREE.DoubleSide });
  const matChuteRed = new THREE.MeshLambertMaterial({ color: 0xff5252, side: THREE.DoubleSide });
  const matChuteBlue = new THREE.MeshLambertMaterial({ color: 0x38b6ff, side: THREE.DoubleSide });

  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  const dynamicGroup = new THREE.Group();
  scene.add(dynamicGroup);

  // --- Spatial Hash Grid for Building Collisions & Roof Landing ---
  const CELL = 40;
  const grid = new Map();
  function addObbCollider(cx, cz, w, d, ang, h) {
    const hx = w / 2, hz = d / 2, rad = Math.hypot(hx, hz);
    const col = { cx, cz, hx, hz, ca: Math.cos(-ang), sa: Math.sin(-ang), ca2: Math.cos(ang), sa2: Math.sin(ang), h, rad };
    const x0 = Math.floor((cx - rad) / CELL), x1 = Math.floor((cx + rad) / CELL);
    const z0 = Math.floor((cz - rad) / CELL), z1 = Math.floor((cz + rad) / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const key = gx + "," + gz;
        let arr = grid.get(key);
        if (!arr) { arr = []; grid.set(key, arr); }
        arr.push(col);
      }
    }
  }
  function queryColliders(x, z) { return grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)) || []; }
  function pointInsideAnyBuilding(x, z, pad) {
    for (const c of queryColliders(x, z)) {
      const dx = x - c.cx, dz = z - c.cz;
      const lx = dx * c.ca - dz * c.sa, lz = dx * c.sa + dz * c.ca;
      if (Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad) return true;
    }
    return false;
  }
  function getSupportHeight(x, z, curY) {
    let bestY = 0;
    for (const c of queryColliders(x, z)) {
      const dx = x - c.cx, dz = z - c.cz;
      const lx = dx * c.ca - dz * c.sa, lz = dx * c.sa + dz * c.ca;
      if (Math.abs(lx) <= c.hx + 0.3 && Math.abs(lz) <= c.hz + 0.3 && curY >= c.h - 1.2) {
        if (c.h > bestY) bestY = c.h;
      }
    }
    return bestY;
  }

  // --- Build Real Astana Left Bank 3D City (with Procedural Textures!) ---
  const ASTANA_PALETTE = [
    new THREE.Color(0x88c4ea), // modern Astana blue glass
    new THREE.Color(0xf0dec0), // warm sandstone
    new THREE.Color(0xf4f6f9), // pearl white
    new THREE.Color(0xd0d8e0), // sleek silver
    new THREE.Color(0xebd29e), // golden beige
  ];

  function buildAstanaCity() {
    // 1. Textured urban pavement ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 1800),
      new THREE.MeshLambertMaterial({ map: texPavement })
    );
    ground.rotation.x = -Math.PI / 2;
    cityGroup.add(ground);

    // 2. Real OSM Parks with procedural grass texture
    const parkMat = new THREE.MeshLambertMaterial({ map: texGrass });
    const treeSeeds = [];
    for (const flat of MAP.parks) {
      if (flat.length < 6) continue;
      const shape = new THREE.Shape();
      shape.moveTo(flat[0], -flat[1]);
      let cx = 0, cz = 0, n = flat.length / 2;
      for (let i = 0; i < flat.length; i += 2) {
        if (i > 0) shape.lineTo(flat[i], -flat[i + 1]);
        cx += flat[i]; cz += flat[i + 1];
      }
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, parkMat);
      m.position.y = 0.05;
      cityGroup.add(m);
      cx /= n; cz /= n;
      for (let k = 0; k < 7; k++) treeSeeds.push({ x: cx + rand(-28, 28), z: cz + rand(-28, 28) });
    }
    for (let t = 0; t <= 1; t += 0.028) {
      const bx = -440 + t * 700, bz = -112 + t * 176;
      treeSeeds.push({ x: bx + rand(-5, 5), z: bz + 15 + rand(-3, 3) });
      treeSeeds.push({ x: bx + rand(-5, 5), z: bz - 15 + rand(-3, 3) });
    }

    // 3. Shimmering Yesil River + Water Polygons
    const waterMat = new THREE.MeshLambertMaterial({ map: texWater, side: THREE.DoubleSide });
    function pushTexturedRibbon(ptsFlat, width, y, posArr, uvArr, uvScaleV) {
      const hw = width / 2;
      let vCursor = 0;
      for (let i = 0; i < ptsFlat.length - 2; i += 2) {
        const ax = ptsFlat[i], az = ptsFlat[i + 1], bx = ptsFlat[i + 2], bz = ptsFlat[i + 3];
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
        if (len < 0.2) continue;
        const nx = (-dz / len) * hw, nz = (dx / len) * hw;
        const vNext = vCursor + len * uvScaleV;
        posArr.push(
          ax - nx, y, az - nz,  bx + nx, y, bz + nz,  bx - nx, y, bz - nz,
          ax - nx, y, az - nz,  ax + nx, y, az + nz,  bx + nx, y, bz + nz
        );
        uvArr.push(0, vCursor, 1, vNext, 0, vNext, 0, vCursor, 1, vCursor, 1, vNext);
        vCursor = vNext;
      }
    }
    const rPos = [], rUv = [];
    for (const riv of MAP.rivers) pushTexturedRibbon(riv, 30, 0.07, rPos, rUv, 0.04);
    if (rPos.length) {
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.Float32BufferAttribute(rPos, 3));
      rg.setAttribute("uv", new THREE.Float32BufferAttribute(rUv, 2));
      rg.computeVertexNormals();
      cityGroup.add(new THREE.Mesh(rg, waterMat));
    }
    for (const wp of MAP.waterPolys) {
      if (wp.length < 6) continue;
      const shape = new THREE.Shape();
      shape.moveTo(wp[0], -wp[1]);
      for (let i = 2; i < wp.length; i += 2) shape.lineTo(wp[i], -wp[i + 1]);
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, waterMat);
      m.position.y = 0.08;
      cityGroup.add(m);
    }

    // 4. Real OSM Roads with Lane Markings & Sidewalks (1 merged mesh!)
    const roadPos = [], roadUv = [];
    const ROAD_W = { 1: 6.4, 2: 4.8, 3: 3.6, 4: 2.7 };
    for (const [rank, ptsFlat] of MAP.roads) {
      pushTexturedRibbon(ptsFlat, ROAD_W[rank] || 2.8, 0.12 + (5 - rank) * 0.004, roadPos, roadUv, 0.12);
    }
    if (roadPos.length) {
      const roadGeo = new THREE.BufferGeometry();
      roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPos, 3));
      roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(roadUv, 2));
      roadGeo.computeVertexNormals();
      cityGroup.add(new THREE.Mesh(roadGeo, new THREE.MeshLambertMaterial({ map: texRoad, side: THREE.DoubleSide })));
    }

    // 5. Real OSM Buildings (780 buildings -> 1 textured walls mesh + 1 roofs mesh!)
    const wPos = [], wNorm = [], wCol = [], wUv = [];
    const rRoofPos = [], rRoofNorm = [], rRoofCol = [];

    function pushWallQuad(ax, az, bx, bz, h, nx, nz, r, g, b, segLen) {
      const uMax = Math.max(1, Math.round(segLen / 5.5));
      const vMax = Math.max(1, Math.round(h / 4.5));
      wPos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
      wUv.push(0, 0, uMax, 0, uMax, vMax, 0, 0, uMax, vMax, 0, vMax);
      for (let k = 0; k < 6; k++) { wNorm.push(nx, 0, nz); wCol.push(r, g, b); }
    }

    for (const b of MAP.buildings) {
      const [cx, cz, w, d, ang, h, cidx] = b;
      addObbCollider(cx, cz, w, d, ang, h);
      const ca = Math.cos(ang), sa = Math.sin(ang), hw = w / 2, hd = d / 2;
      const c0x = cx + (-hw * ca - (-hd) * sa), c0z = cz + (-hw * sa + (-hd) * ca);
      const c1x = cx + ( hw * ca - (-hd) * sa), c1z = cz + ( hw * sa + (-hd) * ca);
      const c2x = cx + ( hw * ca - ( hd) * sa), c2z = cz + ( hw * sa + ( hd) * ca);
      const c3x = cx + (-hw * ca - ( hd) * sa), c3z = cz + (-hw * sa + ( hd) * ca);

      const base = ASTANA_PALETTE[cidx % ASTANA_PALETTE.length];
      const r1 = base.r, g1 = base.g, b1 = base.b;
      const r2 = base.r * 0.85, g2 = base.g * 0.85, b2 = base.b * 0.88;
      pushWallQuad(c0x, c0z, c1x, c1z, h, sa, -ca, r1, g1, b1, w);
      pushWallQuad(c1x, c1z, c2x, c2z, h, ca, sa, r2, g2, b2, d);
      pushWallQuad(c2x, c2z, c3x, c3z, h, -sa, ca, r1, g1, b1, w);
      pushWallQuad(c3x, c3z, c0x, c0z, h, -ca, -sa, r2, g2, b2, d);

      // Clean flat roof
      rRoofPos.push(c0x, h, c0z, c1x, h, c1z, c2x, h, c2z, c0x, h, c0z, c2x, h, c2z, c3x, h, c3z);
      for (let k = 0; k < 6; k++) { rRoofNorm.push(0, 1, 0); rRoofCol.push(base.r * 0.9, base.g * 0.9, base.b * 0.92); }
    }

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute("position", new THREE.Float32BufferAttribute(wPos, 3));
    wGeo.setAttribute("normal", new THREE.Float32BufferAttribute(wNorm, 3));
    wGeo.setAttribute("color", new THREE.Float32BufferAttribute(wCol, 3));
    wGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wUv, 2));
    cityGroup.add(new THREE.Mesh(wGeo, new THREE.MeshLambertMaterial({ map: texWindows, vertexColors: true })));

    const rfGeo = new THREE.BufferGeometry();
    rfGeo.setAttribute("position", new THREE.Float32BufferAttribute(rRoofPos, 3));
    rfGeo.setAttribute("normal", new THREE.Float32BufferAttribute(rRoofNorm, 3));
    rfGeo.setAttribute("color", new THREE.Float32BufferAttribute(rRoofCol, 3));
    cityGroup.add(new THREE.Mesh(rfGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

    // 6. Detailed Astana Landmarks
    buildAstanaLandmarks();

    // 7. Layered Lush Instanced Trees (3 draw calls!)
    const validTrees = treeSeeds.filter(t => !pointInsideAnyBuilding(t.x, t.z, 2.5)).slice(0, 220);
    if (validTrees.length) {
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.42, 2.6, 6), new THREE.MeshLambertMaterial({ color: 0x6b482e }), validTrees.length);
      const crown1 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 3.6, 7), new THREE.MeshLambertMaterial({ color: 0x2c823d, flatShading: true }), validTrees.length);
      const crown2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 3.0, 7), new THREE.MeshLambertMaterial({ color: 0x3ea34f, flatShading: true }), validTrees.length);
      const dummy = new THREE.Object3D();
      validTrees.forEach((t, i) => {
        const s = rand(0.85, 1.35);
        dummy.rotation.set(0, rand(0, 6.28), 0);
        dummy.scale.set(s, s, s);
        dummy.position.set(t.x, 1.3 * s, t.z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(t.x, 3.5 * s, t.z); dummy.updateMatrix(); crown1.setMatrixAt(i, dummy.matrix);
        dummy.position.set(t.x, 5.4 * s, t.z); dummy.updateMatrix(); crown2.setMatrixAt(i, dummy.matrix);
      });
      cityGroup.add(trunks, crown1, crown2);
    }
  }

  function buildAstanaLandmarks() {
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const goldMat = new THREE.MeshPhongMaterial({ color: 0xffcc29, emissive: 0x6b4700, shininess: 110 });
    const goldGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdf66, transparent: true, opacity: 0.24 });
    const blueDomeMat = new THREE.MeshPhongMaterial({ color: 0x2692e0, shininess: 65 });
    const tentMat = new THREE.MeshPhongMaterial({ color: 0xe6f5ff, transparent: true, opacity: 0.9, shininess: 50 });
    const glassMat = new THREE.MeshPhongMaterial({ color: 0x4dbbe8, shininess: 80 });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xdcd6c8 });

    for (const lm of MAP.landmarks) {
      const g = new THREE.Group();
      g.position.set(lm.x, 0, lm.z);

      if (lm.id === "baiterek") {
        // Stepped ceremonial plaza
        const ped1 = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 14), stoneMat); ped1.position.y = 0.55; g.add(ped1);
        const ped2 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.0, 10.5), whiteMat); ped2.position.y = 1.6; g.add(ped2);
        // Central glass elevator shaft
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 2.0, 29, 12), glassMat); shaft.position.y = 16; g.add(shaft);
        // 12 white flaring lattice ribs + 3 structural rings
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 31.5, 6), whiteMat);
          rib.position.set(Math.cos(a) * 3.15, 17, Math.sin(a) * 3.15);
          rib.rotation.z = -Math.cos(a) * 0.145;
          rib.rotation.x = Math.sin(a) * 0.145;
          g.add(rib);
        }
        for (const ry of [12, 21, 28.5]) {
          const rr = ry === 28.5 ? 5.4 : ry === 21 ? 3.9 : 3.2;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.24, 6, 18), whiteMat);
          ring.rotation.x = Math.PI / 2; ring.position.y = ry; g.add(ring);
        }
        // Flared crown nest
        const nest = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 3.2, 5.8, 16, 1, true), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
        nest.position.y = 31; g.add(nest);
        // Gleaming Golden Sphere + Halo Glow!
        const orb = new THREE.Mesh(new THREE.SphereGeometry(5.8, 18, 14), goldMat); orb.position.y = 35.2; g.add(orb);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(7.2, 14, 10), goldGlowMat); halo.position.y = 35.2; g.add(halo);
        addObbCollider(lm.x, lm.z, 13, 13, 0, 2.1); // low pedestal jumpable!
        addObbCollider(lm.x, lm.z, 5.5, 5.5, 0, 38);
      } else if (lm.id === "khan_shatyr") {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(24, 26.5, 4.4, 20), stoneMat); base.position.y = 2.2; g.add(base);
        const tent = new THREE.Mesh(new THREE.ConeGeometry(23.5, 35, 20), tentMat);
        tent.position.set(3.6, 21, 0); tent.rotation.z = -0.22; g.add(tent);
        // Structural ribs on tent
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 36, 4), whiteMat);
          cable.position.set(3.6 + Math.cos(a) * 11.5, 20.5, Math.sin(a) * 11.5);
          cable.rotation.z = -0.22 - Math.cos(a) * 0.52;
          cable.rotation.x = Math.sin(a) * 0.52;
          g.add(cable);
        }
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.52, 9.5, 6), goldMat);
        spire.position.set(7.6, 39.8, 0); spire.rotation.z = -0.22; g.add(spire);
        addObbCollider(lm.x, lm.z, 42, 42, 0, 36);
      } else if (lm.id === "ak_orda") {
        const body = new THREE.Mesh(new THREE.BoxGeometry(25, 11.8, 16.5), new THREE.MeshLambertMaterial({ map: texWindows, color: 0xf7f9fc }));
        body.position.y = 5.9; g.add(body);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(26.2, 1.0, 17.6), whiteMat); cornice.position.y = 12.1; g.add(cornice);
        for (let i = -3; i <= 3; i++) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 11.2, 6), whiteMat);
          col.position.set(i * 3.2, 5.6, 8.9); g.add(col);
        }
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.4, 4.0, 16), whiteMat); drum.position.y = 14.2; g.add(drum);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(5.9, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), blueDomeMat); dome.position.y = 16.1; g.add(dome);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 9.0, 6), goldMat); spire.position.y = 25.5; g.add(spire);
        addObbCollider(lm.x, lm.z, 26, 18, 0, 26);
      } else if (lm.id === "pyramid") {
        const pyr = new THREE.Mesh(new THREE.ConeGeometry(20.5, 22.5, 4), stoneMat); pyr.rotation.y = Math.PI / 4; pyr.position.y = 11.25; g.add(pyr);
        const apex = new THREE.Mesh(new THREE.ConeGeometry(7.2, 8.0, 4), glassMat); apex.rotation.y = Math.PI / 4; apex.position.y = 18.8; g.add(apex);
        addObbCollider(lm.x, lm.z, 28, 28, 0, 22);
      }
      cityGroup.add(g);
    }
  }

  // --- Pre-render Static Astana Minimap ---
  const miniBase = document.createElement("canvas");
  miniBase.width = 124; miniBase.height = 124;
  const mbctx = miniBase.getContext("2d");
  const MAP_SPAN = Math.max(BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ);
  const MAP_CX = (BOUNDS.minX + BOUNDS.maxX) / 2, MAP_CZ = (BOUNDS.minZ + BOUNDS.maxZ) / 2;
  function toMiniX(x) { return ((x - MAP_CX) / MAP_SPAN + 0.5) * 124; }
  function toMiniZ(z) { return ((z - MAP_CZ) / MAP_SPAN + 0.5) * 124; }

  function prerenderMinimap() {
    mbctx.fillStyle = "#1b2e3d"; mbctx.fillRect(0, 0, 124, 124);
    mbctx.fillStyle = "rgba(86, 178, 88, 0.5)";
    for (const p of MAP.parks) {
      if (p.length < 6) continue;
      mbctx.beginPath(); mbctx.moveTo(toMiniX(p[0]), toMiniZ(p[1]));
      for (let i = 2; i < p.length; i += 2) mbctx.lineTo(toMiniX(p[i]), toMiniZ(p[i + 1]));
      mbctx.closePath(); mbctx.fill();
    }
    mbctx.strokeStyle = "#2ea5e0"; mbctx.lineWidth = 3.2;
    for (const riv of MAP.rivers) {
      mbctx.beginPath(); mbctx.moveTo(toMiniX(riv[0]), toMiniZ(riv[1]));
      for (let i = 2; i < riv.length; i += 2) mbctx.lineTo(toMiniX(riv[i]), toMiniZ(riv[i + 1]));
      mbctx.stroke();
    }
    mbctx.strokeStyle = "rgba(218, 232, 245, 0.45)";
    for (const [rank, pts] of MAP.roads) {
      mbctx.lineWidth = rank === 1 ? 1.5 : 0.7;
      mbctx.beginPath(); mbctx.moveTo(toMiniX(pts[0]), toMiniZ(pts[1]));
      for (let i = 2; i < pts.length; i += 2) mbctx.lineTo(toMiniX(pts[i]), toMiniZ(pts[i + 1]));
      mbctx.stroke();
    }
    mbctx.fillStyle = "rgba(235, 226, 205, 0.65)";
    for (const b of MAP.buildings) mbctx.fillRect(toMiniX(b[0]) - 0.8, toMiniZ(b[1]) - 0.8, 1.8, 1.8);
    mbctx.fillStyle = "#ffd166";
    for (const lm of MAP.landmarks) { mbctx.beginPath(); mbctx.arc(toMiniX(lm.x), toMiniZ(lm.z), 2.6, 0, Math.PI * 2); mbctx.fill(); }
  }

  // --- Plane, Zone, Upgraded Humanoid (with Blob Shadow + Jetpack Glow) ---
  let planeGroup = null, propL = null, propR = null;
  function createPlaneMesh() {
    const g = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf4f8fc });
    const blue = new THREE.MeshLambertMaterial({ color: 0x2f94e8 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x223344 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.0, 16), white));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.0, 13), blue));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4.0, 6), white); nose.rotation.x = Math.PI / 2; nose.position.z = 9.8; g.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 4.0), white); wing.position.set(0, 0.5, 1.2); g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.45, 2.2), blue); tail.position.set(0, 1.0, -7.0); g.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.5, 2.8), blue); fin.position.set(0, 2.9, -7.0); g.add(fin);
    propL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.2), dark); propL.position.set(-5.6, 0.2, 3.6);
    propR = propL.clone(); propR.position.x = 5.6;
    g.add(propL, propR);
    return g;
  }

  let zoneWallMesh = null, zoneRingMesh = null;
  function createZoneMeshes() {
    zoneWallMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 130, 56, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x1b7cff, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
    );
    zoneRingMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 2.0, 56, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7ce0ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    dynamicGroup.add(zoneWallMesh, zoneRingMesh);
  }

  function createHumanoidMesh(colorHex, isPlayer) {
    const root = new THREE.Group();
    const outfitMat = new THREE.MeshLambertMaterial({ color: colorHex });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x263542 });

    // Cheap blob shadow on ground
    const shadow = new THREE.Mesh(geoShadow, matShadow);
    shadow.position.y = 0.06;

    const legL = new THREE.Mesh(geoBox, pantsMat); legL.scale.set(0.34, 0.84, 0.34); legL.position.set(-0.21, 0.42, 0);
    const legR = new THREE.Mesh(geoBox, pantsMat); legR.scale.set(0.34, 0.84, 0.34); legR.position.set(0.21, 0.42, 0);
    const torso = new THREE.Mesh(geoBox, outfitMat); torso.scale.set(0.82, 0.92, 0.46); torso.position.set(0, 1.26, 0);
    const pack = new THREE.Mesh(geoBox, matPack); pack.scale.set(0.54, 0.66, 0.28); pack.position.set(0, 1.28, -0.35);
    const jetGlow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.0, 6), new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.85 }));
    jetGlow.rotation.x = Math.PI; jetGlow.position.set(0, 0.6, -0.38); jetGlow.visible = false;

    const vest = new THREE.Mesh(geoBox, matArmor); vest.scale.set(0.88, 0.72, 0.54); vest.position.set(0, 1.28, 0); vest.visible = false;
    const head = new THREE.Mesh(geoSphere, matSkin); head.scale.set(0.34, 0.36, 0.34); head.position.set(0, 2.02, 0);
    const visor = new THREE.Mesh(geoBox, matDark); visor.scale.set(0.46, 0.14, 0.14); visor.position.set(0, 2.04, 0.28);
    const cap = new THREE.Mesh(geoSphere, isPlayer ? matWhite : outfitMat); cap.scale.set(0.37, 0.22, 0.39); cap.position.set(0, 2.24, 0);
    const helmet = new THREE.Mesh(geoSphere, matArmor); helmet.scale.set(0.4, 0.32, 0.4); helmet.position.set(0, 2.2, 0); helmet.visible = false;

    const armL = new THREE.Mesh(geoBox, outfitMat); armL.scale.set(0.25, 0.74, 0.25); armL.position.set(-0.55, 1.28, 0.05);
    const armR = new THREE.Group(); armR.position.set(0.53, 1.46, 0.1);
    const armRM = new THREE.Mesh(geoBox, outfitMat); armRM.scale.set(0.25, 0.7, 0.25); armRM.position.set(0, -0.15, 0.22); armRM.rotation.x = Math.PI / 2.3;
    armR.add(armRM);
    const gunMesh = new THREE.Mesh(geoBox, matDark); gunMesh.scale.set(0.16, 0.18, 0.85); gunMesh.position.set(0, -0.1, 0.66);
    const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 5), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 }));
    muzzleFlash.rotation.x = Math.PI / 2; muzzleFlash.position.set(0, -0.1, 1.2); muzzleFlash.visible = false;
    armR.add(gunMesh, muzzleFlash);

    // Multi-panel colorful 3D parachute
    const chute = new THREE.Group(); chute.position.set(0, 2.6, 0);
    const d1 = new THREE.Mesh(new THREE.SphereGeometry(2.9, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), matChuteOrange); d1.position.y = 1.75; chute.add(d1);
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(2.94, 14, 8, 0, Math.PI * 0.4, 0, Math.PI * 0.52), matChuteRed); d2.position.y = 1.75; chute.add(d2);
    const d3 = new THREE.Mesh(new THREE.SphereGeometry(2.94, 14, 8, Math.PI, Math.PI * 0.4, 0, Math.PI * 0.52), matChuteBlue); d3.position.y = 1.75; chute.add(d3);
    const strGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.8, 4);
    for (const sx of [-1.5, 1.5]) for (const sz of [-1.0, 1.0]) {
      const s = new THREE.Mesh(strGeo, matWhite);
      s.position.set(sx * 0.55, 0.9, sz * 0.55); s.rotation.z = sx > 0 ? 0.42 : -0.42; s.rotation.x = sz > 0 ? -0.3 : 0.3;
      chute.add(s);
    }
    chute.visible = false;

    root.add(shadow, legL, legR, torso, pack, jetGlow, vest, head, visor, cap, helmet, armL, armR, chute);
    return { root, shadow, legL, legR, armL, armR, gunMesh, muzzleFlash, vest, helmet, cap, chute, jetGlow, outfitMat };
  }

  // --- Match State ---
  let lootItems = [], fighters = [], player = null, bullets = [], particles = [], feedItems = [], minimapBlips = [], floatLabels = [], landmarkTags = [];
  let lootUid = 1, state = "menu", matchTime = 0, lastTs = 0, camYaw = 0, camPitch = 0.22, nearbySwappableLoot = null;
  let totalFightersInMatch = 11;
  let sprintOn = false, stamina = 100;
  let shakeT = 0, shakeAmp = 0, hitMarkerT = 0, killBannerT = 0, dmgDirT = 0, dmgDirWorldAngle = 0;
  let lockedTarget = null;

  let planeState = { x: 0, z: 0, sx: -520, sz: -140, ex: 580, ez: 150, yaw: 0, progress: 0, duration: 15 };
  const ZONE_PHASES = [
    { wait: 18, shrink: 18, r: 300, dps: 3 },
    { wait: 16, shrink: 16, r: 175, dps: 5 },
    { wait: 14, shrink: 15, r: 85, dps: 7 },
    { wait: 12, shrink: 12, r: 28, dps: 10 },
    { wait: 10, shrink: 12, r: 0, dps: 14 },
  ];
  let zone = { x: 0, z: 0, r: 520, startX: 0, startZ: 0, startR: 520, nextX: 0, nextZ: 0, nextR: 300, phase: 0, mode: "wait", timer: 24, phaseDur: 24, dps: 3, tickAccum: 0 };

  function makeWeaponSlot(wId) { const def = WEAPONS[wId]; return { id: wId, ammo: def.magSize, reserve: def.magSize * 3 }; }
  function getActiveWeapon(f) { return f.weapons[f.activeSlot] || f.weapons[0]; }
  function updateFighterVisuals(f) {
    const s = getActiveWeapon(f);
    if (s) f.rig.gunMesh.scale.z = WEAPONS[s.id].len;
    f.rig.vest.visible = f.armor > 0;
    f.rig.helmet.visible = f.armor > 0;
    f.rig.cap.visible = f.armor <= 0;
    f.rig.outfitMat.color.setHex(f.hitFlash > 0 ? 0xffffff : f.colorHex);
  }

  function spawnLoot(x, z, type) {
    const g = new THREE.Group();
    g.position.set(x, 0.72, z);
    let ringColor = 0xffffff;
    if (type === "medkit") {
      ringColor = 0x56d985;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.95), matWhite));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.18), new THREE.MeshLambertMaterial({ color: 0x2bb673 })));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.55), new THREE.MeshLambertMaterial({ color: 0x2bb673 })));
    } else if (type === "armor") {
      ringColor = 0x3fa9f5;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.82, 0.58), matArmor));
    } else if (type === "ammo") {
      ringColor = 0xffd166;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.68), new THREE.MeshLambertMaterial({ color: 0xf2b84b })));
    } else {
      const w = WEAPONS[type]; ringColor = w.color;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, w.len * 1.35), new THREE.MeshLambertMaterial({ color: w.color })));
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.94, 16), new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.58; g.add(ring);
    dynamicGroup.add(g);
    lootItems.push({ id: lootUid++, x, z, baseY: 0.72, type, mesh: g, bob: rand(0, 6.28) });
  }

  function createFighter(id, name, isPlayer, x, z, colorHex, cfg) {
    const rig = createHumanoidMesh(colorHex, isPlayer);
    rig.root.position.set(x, 0, z);
    dynamicGroup.add(rig.root);
    let hpBarEl = null;
    if (!isPlayer) {
      hpBarEl = document.createElement("div");
      hpBarEl.className = "bot-hp-bar hidden";
      hpBarEl.innerHTML = '<div class="bot-hp-fill" style="width:100%"></div>';
      worldLabels.appendChild(hpBarEl);
    }
    const maxHp = isPlayer ? cfg.playerHp : 90;
    const maxArmor = isPlayer ? cfg.playerArmor : 40;
    return {
      id, name, isPlayer, x, y: 0, z, vy: 0, yaw: 0,
      hp: maxHp, maxHp, armor: isPlayer ? cfg.startArmor : 0, maxArmor,
      alive: true, landed: false, onGround: true, jumpsLeft: 2,
      dropDelay: isPlayer ? 0 : rand(0.4, 5.5),
      weapons: isPlayer ? [makeWeaponSlot("rifle"), makeWeaponSlot("pistol")] : [makeWeaponSlot("pistol"), null],
      activeSlot: 0, fireCd: 0, muzzleT: 0, reloading: 0,
      medkits: isPlayer ? cfg.startMedkits : randInt(0, 1),
      kills: 0, hitFlash: 0, walkPhase: 0, colorHex, rig, hpBarEl,
      aiGoalX: x, aiGoalZ: z, aiThinkT: rand(0.2, 1.0), aiStrafe: Math.random() < 0.5 ? -1 : 1,
      aiReactT: 0,
    };
  }

  function findOpenStreetSpot(nearX, nearZ, spread) {
    for (let i = 0; i < 24; i++) {
      const x = clamp(nearX + rand(-spread, spread), BOUNDS.minX + 30, BOUNDS.maxX - 30);
      const z = clamp(nearZ + rand(-spread, spread), BOUNDS.minZ + 30, BOUNDS.maxZ - 30);
      if (!pointInsideAnyBuilding(x, z, 2.5)) return { x, z };
    }
    return { x: -24, z: 18 };
  }

  function syncCheatUI() {
    const anyOn = cheats.fly || cheats.god || cheats.ammo || cheats.speed;
    chkFly.checked = cheats.fly;
    chkGod.checked = cheats.god;
    chkAmmo.checked = cheats.ammo;
    chkSpeed.checked = cheats.speed;
    startCheatBtn.textContent = anyOn ? "Читы: ВКЛ" : "Читы: ВЫКЛ";
    startCheatBtn.classList.toggle("active", anyOn);
    hudCheatBtn.classList.toggle("active", anyOn);
    if (!cheats.fly) flyActive = false;
    else flyActive = true;
    flyControls.classList.toggle("hidden", !(state === "playing" && cheats.fly));
    flyToggleBtn.textContent = flyActive ? "Полёт: ВКЛ" : "Полёт: ВЫКЛ";
    flyToggleBtn.classList.toggle("active", flyActive);
  }

  function setDifficulty(d) {
    if (!DIFF_CONFIG[d]) return;
    difficulty = d;
    try { localStorage.setItem("lastzone_diff", d); } catch (_) {}
    for (const b of diffBtns) b.classList.toggle("active", b.dataset.diff === d);
    diffDescEl.textContent = DIFF_CONFIG[d].desc;
  }
  setDifficulty(difficulty);

  function startMatch() {
    if (typeof clearTouchControls === "function") clearTouchControls();
    Sound.ensure();
    const cfg = DIFF_CONFIG[difficulty];
    totalFightersInMatch = cfg.bots + 1;

    while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
    worldLabels.innerHTML = "";
    killFeedEl.innerHTML = "";
    lootItems = []; fighters = []; bullets = []; particles = []; feedItems = []; minimapBlips = []; floatLabels = []; landmarkTags = [];
    matchTime = 0; nearbySwappableLoot = null; sprintOn = false; stamina = 100;
    shakeT = 0; hitMarkerT = 0; killBannerT = 0; dmgDirT = 0; lockedTarget = null;
    flyActive = cheats.fly;

    for (const lm of MAP.landmarks) {
      const el = document.createElement("div");
      el.className = "landmark-tag hidden"; el.textContent = lm.name;
      worldLabels.appendChild(el); landmarkTags.push({ lm, el });
    }

    const types = ["rifle", "shotgun", "ammo", "medkit", "armor", "rifle", "medkit", "ammo"];
    for (const lm of MAP.landmarks) {
      for (let k = 0; k < 6; k++) {
        const sp = findOpenStreetSpot(lm.x, lm.z, 38);
        spawnLoot(sp.x, sp.z, types[k % types.length]);
      }
    }
    for (let i = 0; i < 80; i++) {
      const r = MAP.roads[randInt(0, MAP.roads.length - 1)][1];
      const idx = randInt(0, Math.floor(r.length / 2) - 1) * 2;
      const sp = findOpenStreetSpot(r[idx], r[idx + 1], 10);
      spawnLoot(sp.x, sp.z, types[i % types.length]);
    }

    const rev = Math.random() < 0.5;
    planeState.sx = rev ? 540 : -520; planeState.sz = rev ? 130 : -130;
    planeState.ex = rev ? -520 : 540; planeState.ez = rev ? -130 : 130;
    planeState.x = planeState.sx; planeState.z = planeState.sz;
    planeState.yaw = Math.atan2(planeState.ex - planeState.sx, planeState.ez - planeState.sz);
    planeState.progress = 0;

    planeGroup = createPlaneMesh();
    planeGroup.position.set(planeState.x, 110, planeState.z);
    planeGroup.rotation.y = planeState.yaw;
    dynamicGroup.add(planeGroup);
    createZoneMeshes();

    const anchor = MAP.landmarks[randInt(0, 2)];
    const zWait = Math.round(ZONE_PHASES[0].wait * cfg.zoneScale);
    zone = {
      x: 30, z: 0, r: 540, startX: 30, startZ: 0, startR: 540,
      nextX: anchor.x + rand(-40, 40), nextZ: anchor.z + rand(-40, 40), nextR: ZONE_PHASES[0].r,
      phase: 0, mode: "wait", timer: zWait, phaseDur: zWait, dps: ZONE_PHASES[0].dps, tickAccum: 0,
    };

    player = createFighter(0, "Ты", true, planeState.x, planeState.z, 0x38d984, cfg);
    player.rig.root.visible = false;
    updateFighterVisuals(player);
    fighters.push(player);

    for (let i = 1; i <= cfg.bots; i++) {
      const bot = createFighter(i, "Бот-" + i, false, planeState.x, planeState.z, BOT_COLORS[(i - 1) % BOT_COLORS.length], cfg);
      bot.rig.root.visible = false;
      fighters.push(bot);
    }

    camYaw = planeState.yaw; camPitch = 0.24;
    state = "plane";
    startScreen.classList.add("hidden");
    endScreen.classList.add("hidden");
    cheatModal.classList.add("hidden");
    hud.classList.remove("hidden");
    lookLayer.classList.remove("hidden");
    dropBanner.classList.remove("hidden");
    jumpPlaneBtn.classList.remove("hidden");
    crosshair.classList.add("hidden");
    leftStickZone.classList.add("hidden");
    sprintBtn.classList.add("hidden");
    flyControls.classList.add("hidden");
    statusBarEl.classList.add("hidden");
    controlsRight.classList.add("hidden");
    zoneWarning.classList.add("hidden");
    zoneVignette.classList.add("hidden");
    lowHpVignette.classList.add("hidden");
    lowHpWarning.classList.add("hidden");
    targetLockEl.classList.add("hidden");
    syncCheatUI();
    syncHud();
    layoutHud();
  }

  function triggerJump() {
    if (state !== "plane") return;
    state = "parachute";
    player.x = clamp(planeState.x, BOUNDS.minX + 30, BOUNDS.maxX - 30);
    player.z = clamp(planeState.z, BOUNDS.minZ + 30, BOUNDS.maxZ - 30);
    player.y = 92;
    player.rig.root.visible = true;
    player.rig.chute.visible = true;
    player.rig.root.position.set(player.x, player.y, player.z);
    jumpPlaneBtn.classList.add("hidden");
    leftStickZone.classList.remove("hidden");
    Sound.tone(320, 520, 0.18, "sine", 0.07);
  }

  function finishLanding() {
    state = "playing";
    player.landed = true;
    player.rig.chute.visible = false;
    player.y = 0; player.vy = 0; player.onGround = true; player.jumpsLeft = 2;
    if (pointInsideAnyBuilding(player.x, player.z, CHAR_RADIUS)) {
      const sp = findOpenStreetSpot(player.x, player.z, 26);
      player.x = sp.x; player.z = sp.z;
    }
    resolveCollisions(player);
    dropBanner.classList.add("hidden");
    crosshair.classList.remove("hidden");
    leftStickZone.classList.remove("hidden");
    sprintBtn.classList.remove("hidden");
    statusBarEl.classList.remove("hidden");
    controlsRight.classList.remove("hidden");
    syncCheatUI();
    layoutHud();
    spawnPuff3D(player.x, 0.6, player.z, 0xe8fff0, 8);
    syncHud();
  }

  // --- Collisions (with Roof Landing!) ---
  function resolveCollisions(ent) {
    ent.x = clamp(ent.x, BOUNDS.minX + 12, BOUNDS.maxX - 12);
    ent.z = clamp(ent.z, BOUNDS.minZ + 12, BOUNDS.maxZ - 12);
    for (const c of queryColliders(ent.x, ent.z)) {
      // If entity is standing/flying above roof, don't push sideways!
      if (ent.y >= c.h - 0.65) continue;
      const dx = ent.x - c.cx, dz = ent.z - c.cz;
      const lx = dx * c.ca - dz * c.sa, lz = dx * c.sa + dz * c.ca;
      const cx = clamp(lx, -c.hx, c.hx), cz = clamp(lz, -c.hz, c.hz);
      const px = lx - cx, pz = lz - cz, d2 = px * px + pz * pz;
      if (d2 < CHAR_RADIUS * CHAR_RADIUS) {
        let nx = 0, nz = 0, push = 0;
        if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = px / d; nz = pz / d; push = CHAR_RADIUS - d; }
        else {
          const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
          if (ox < oz) { nx = lx >= 0 ? 1 : -1; push = ox + CHAR_RADIUS; }
          else { nz = lz >= 0 ? 1 : -1; push = oz + CHAR_RADIUS; }
        }
        ent.x += (nx * c.ca2 - nz * c.sa2) * push;
        ent.z += (nx * c.sa2 + nz * c.ca2) * push;
      }
    }
  }

  function bulletHitsBuilding(x, y, z) {
    if (y <= 0.08) return true;
    for (const c of queryColliders(x, z)) {
      if (y > c.h) continue;
      const dx = x - c.cx, dz = z - c.cz;
      const lx = dx * c.ca - dz * c.sa, lz = dx * c.sa + dz * c.ca;
      if (Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz) return true;
    }
    return false;
  }

  // --- Aim Assist (Kid-Friendly Auto-Target Lock!) ---
  function findAimAssistTarget() {
    const cfg = DIFF_CONFIG[difficulty];
    if (!player || !player.alive || cfg.aimAssistDeg <= 0) return null;
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const minCos = Math.cos(cfg.aimAssistDeg * Math.PI / 180);
    let best = null, bestScore = -1;

    for (const f of fighters) {
      if (f.isPlayer || !f.alive || !f.landed) continue;
      const dx = f.x - player.x, dy = (f.y + 1.3) - (player.y + 1.5), dz = f.z - player.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > cfg.aimAssistRange || d < 0.5) continue;
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / d;
      if (dot >= minCos) {
        const score = dot * 2.0 - d / cfg.aimAssistRange;
        if (score > bestScore) { bestScore = score; best = f; }
      }
    }
    return best;
  }

  // --- Combat, Loot, Damage ---
  function fireWeapon(f, aimDir) {
    if (!f.alive || !f.landed || f.fireCd > 0 || f.reloading > 0) return;
    const slot = getActiveWeapon(f);
    if (!slot) return;
    const def = WEAPONS[slot.id];
    const infAmmo = f.isPlayer && cheats.ammo;
    if (!infAmmo && slot.ammo <= 0) { startReload(f); return; }
    if (!infAmmo) slot.ammo--;
    f.fireCd = def.fireRate;
    f.muzzleT = 0.06;
    f.rig.muzzleFlash.visible = true;

    let dir = aimDir ? aimDir.clone().normalize() : new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    // Strong Aim Assist snap on player shot!
    if (f.isPlayer && lockedTarget && lockedTarget.alive) {
      dir.set(
        lockedTarget.x - f.x,
        (lockedTarget.y + 1.3) - (f.y + 1.45),
        lockedTarget.z - f.z
      ).normalize();
      f.yaw = Math.atan2(dir.x, dir.z);
    }

    const sx = f.x + Math.sin(f.yaw) * 1.0, sy = f.y + 1.45, sz = f.z + Math.cos(f.yaw) * 1.0;
    const bMat = new THREE.MeshBasicMaterial({ color: def.color });
    const dmgMult = f.isPlayer ? DIFF_CONFIG[difficulty].playerDmgMult : 1.0;

    for (let i = 0; i < def.pellets; i++) {
      const sp = f.isPlayer && lockedTarget ? def.spread * 0.35 : def.spread;
      const v = new THREE.Vector3(dir.x + rand(-sp, sp), dir.y + rand(-sp * 0.4, sp * 0.4), dir.z + rand(-sp, sp)).normalize().multiplyScalar(def.speed);
      const m = new THREE.Mesh(geoTracer, bMat);
      m.position.set(sx, sy, sz);
      m.lookAt(sx + v.x, sy + v.y, sz + v.z);
      dynamicGroup.add(m);
      bullets.push({
        x: sx, y: sy, z: sz, vx: v.x, vy: v.y, vz: v.z,
        ownerId: f.id, damage: Math.round(def.damage * dmgMult),
        traveled: 0, maxRange: def.range, mesh: m,
      });
    }

    if (f.isPlayer) {
      Sound.shoot(slot.id);
      triggerShake(0.06, 0.14);
    } else if (dist2D2(f.x, f.z, player.x, player.z) < 160 * 160) {
      minimapBlips.push({ x: f.x, z: f.z, life: 1.5 });
    }
    if (!infAmmo && slot.ammo === 0 && slot.reserve > 0) startReload(f);
  }

  function triggerShake(dur, amp) {
    shakeT = Math.max(shakeT, dur);
    shakeAmp = Math.max(shakeAmp, amp);
  }

  function startReload(f) {
    if (f.isPlayer && cheats.ammo) return;
    const s = getActiveWeapon(f);
    if (!s || f.reloading > 0) return;
    const def = WEAPONS[s.id];
    if (s.ammo >= def.magSize || s.reserve <= 0) return;
    f.reloading = def.reloadTime;
    if (f.isPlayer) Sound.reload();
  }

  function useMedkit(f) {
    if (!f.alive || f.medkits <= 0 || f.hp >= f.maxHp) return;
    f.medkits--; f.hp = Math.min(f.maxHp, f.hp + 55);
    spawnPuff3D(f.x, f.y + 1.3, f.z, 0x69f09c, 8);
    if (f.isPlayer) { Sound.heal(); spawnFloatLabel(f.x, f.y + 2.6, f.z, "+55 Жизни", "#69f09c"); }
  }

  function switchWeapon(f) {
    if (f.weapons[1]) {
      f.activeSlot = f.activeSlot === 0 ? 1 : 0; f.reloading = 0;
      updateFighterVisuals(f);
      if (f.isPlayer) Sound.pickup();
    }
  }

  function pickupItem(f, item, index, manual) {
    function consume() { dynamicGroup.remove(item.mesh); lootItems.splice(index, 1); }
    if (item.type === "ammo") {
      for (const s of f.weapons) if (s) s.reserve += WEAPONS[s.id].magSize * 2;
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, "+Патроны", "#ffd166"); }
      consume(); return true;
    }
    if (item.type === "medkit") {
      if (f.medkits >= 5) return false;
      f.medkits++;
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, "+Аптечка", "#69f09c"); }
      consume(); return true;
    }
    if (item.type === "armor") {
      if (f.armor >= f.maxArmor) return false;
      f.armor = Math.min(f.maxArmor, f.armor + 35); updateFighterVisuals(f);
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, "+Броня", "#7bd0ff"); }
      consume(); return true;
    }
    const wDef = WEAPONS[item.type];
    if (!wDef) return false;
    const ex = f.weapons.find(s => s && s.id === item.type);
    if (ex) {
      ex.reserve += wDef.magSize * 2;
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, "+" + wDef.name, "#bce6ff"); }
      consume(); return true;
    }
    if (!f.weapons[1]) {
      f.weapons[1] = makeWeaponSlot(item.type); f.activeSlot = 1; f.reloading = 0; updateFighterVisuals(f);
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, wDef.name + "!", "#66d9ff"); }
      consume(); return true;
    }
    const cur = getActiveWeapon(f);
    if (!manual && cur.id === "pistol" && wDef.tier > 1) {
      f.weapons[f.activeSlot] = makeWeaponSlot(item.type); f.reloading = 0; updateFighterVisuals(f);
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(item.x, 2.0, item.z, wDef.name + "!", "#66d9ff"); }
      consume(); return true;
    }
    if (manual) {
      const oldId = f.weapons[f.activeSlot].id;
      f.weapons[f.activeSlot] = makeWeaponSlot(item.type); f.reloading = 0; updateFighterVisuals(f);
      consume(); spawnLoot(f.x + 1.4, f.z, oldId);
      if (f.isPlayer) { Sound.pickup(); spawnFloatLabel(f.x, 2.4, f.z, "Взято: " + wDef.name, "#ffd166"); }
      return true;
    }
    return false;
  }

  function applyDamage(target, amount, attackerId, isZone) {
    if (!target.alive) return;
    if (target.isPlayer && cheats.god) return;

    let dmg = amount;
    if (target.isPlayer && !isZone) dmg *= DIFF_CONFIG[difficulty].dmgTakenMult;
    const shownDmg = Math.max(1, Math.round(dmg));
    if (!isZone && target.armor > 0) { const ab = Math.min(target.armor, dmg * 0.55); target.armor -= ab; dmg -= ab; }
    target.hp -= dmg; target.hitFlash = 0.14; updateFighterVisuals(target);

    if (!isZone && attackerId === player.id) {
      spawnFloatLabel(target.x, target.y + 2.7, target.z, "-" + shownDmg, "#ffe066");
      hitMarkerT = 0.18;
      hitMarkerEl.classList.remove("hidden", "kill");
      Sound.hit();
    } else if (!isZone && target.isPlayer) {
      spawnFloatLabel(target.x, target.y + 2.7, target.z, "-" + shownDmg, "#ff7b7b");
      triggerShake(0.14, 0.35);
      const att = fighters.find(f => f.id === attackerId);
      if (att) {
        dmgDirWorldAngle = Math.atan2(att.x - player.x, att.z - player.z);
        dmgDirT = 1.1;
      }
    }

    if (target.hp <= 0) { target.hp = 0; eliminateFighter(target, attackerId, isZone); }
  }

  function eliminateFighter(target, attackerId, isZone) {
    if (!target.alive) return;
    target.alive = false; target.rig.root.visible = false;
    if (target.hpBarEl) target.hpBarEl.classList.add("hidden");
    // Cartoon pop puff + golden stars (no blood!)
    spawnPuff3D(target.x, target.y + 1.2, target.z, 0xffffff, 10);
    spawnPuff3D(target.x, target.y + 1.4, target.z, 0xffd166, 8);
    const dropW = target.weapons[1] ? target.weapons[1].id : target.weapons[0].id;
    spawnLoot(target.x - 1, target.z, dropW);
    spawnLoot(target.x + 1, target.z, Math.random() < 0.6 ? "medkit" : "ammo");

    const att = fighters.find(f => f.id === attackerId);
    if (att && att.id !== target.id) {
      att.kills++; addFeed(att.name + " выбил " + target.name);
      if (att.isPlayer) {
        Sound.pop();
        hitMarkerT = 0.32;
        hitMarkerEl.classList.remove("hidden");
        hitMarkerEl.classList.add("kill");
        killBannerEl.textContent = "ВЫБИТ: " + target.name + "!";
        killBannerEl.classList.remove("hidden");
        killBannerT = 1.9;
        triggerShake(0.16, 0.28);
      }
    } else if (isZone) addFeed(target.name + " не успел в зону");
    else addFeed(target.name + " выбыл");

    const alive = fighters.filter(f => f.alive);
    if (target.isPlayer) endMatch(false, alive.length + 1);
    else if (alive.length === 1 && alive[0].isPlayer) endMatch(true, 1);
  }

  function endMatch(won, place) {
    clearTouchControls();
    state = won ? "win" : "lose";
    dropBanner.classList.add("hidden"); zoneWarning.classList.add("hidden");
    lowHpWarning.classList.add("hidden"); lowHpVignette.classList.add("hidden");
    crosshair.classList.add("hidden"); targetLockEl.classList.add("hidden");
    flyControls.classList.add("hidden");
    endScreen.classList.remove("hidden");
    const mins = Math.floor(matchTime / 60), secs = Math.floor(matchTime % 60);
    endPlaceEl.textContent = "#" + place; endKillsEl.textContent = String(player.kills);
    endTimeEl.textContent = mins + ":" + (secs < 10 ? "0" : "") + secs;
    if (won) {
      endBadgeEl.textContent = "МЕСТО #1"; endBadgeEl.classList.remove("lose");
      endTitleEl.textContent = "Победа! Ты последний";
      endSubtitleEl.textContent = "Супер! Ты победил на Левом берегу Астаны.";
      Sound.win();
    } else {
      endBadgeEl.textContent = "МЕСТО #" + place + " ИЗ " + totalFightersInMatch; endBadgeEl.classList.add("lose");
      endTitleEl.textContent = "Хорошая попытка!";
      endSubtitleEl.textContent = "Попробуй ещё раз — в следующий раз победишь!";
    }
  }

  function spawnPuff3D(x, y, z, colorHex, count) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    for (let i = 0; i < count; i++) {
      if (particles.length > 85) break;
      const m = new THREE.Mesh(geoSphere, mat);
      const s = rand(0.28, 0.58); m.scale.set(s, s, s); m.position.set(x, y, z);
      dynamicGroup.add(m);
      particles.push({ mesh: m, vx: rand(-5, 5), vy: rand(1.5, 6), vz: rand(-5, 5), life: rand(0.3, 0.55), maxLife: 0.55 });
    }
  }

  function spawnFloatLabel(x, y, z, text, color) {
    if (floatLabels.length > 14) floatLabels.shift().el.remove();
    const el = document.createElement("div"); el.className = "float-dmg"; el.textContent = text; el.style.color = color;
    worldLabels.appendChild(el);
    floatLabels.push({ x, y, z, el, life: 0.9, maxLife: 0.9 });
  }

  function addFeed(text) {
    feedItems.unshift({ text, life: 5.5 });
    if (feedItems.length > 4) feedItems.pop();
    killFeedEl.innerHTML = feedItems.map(i => '<div class="feed-item">' + i.text + '</div>').join("");
  }

  // --- Bot AI (Difficulty-aware!) ---
  function updateBot(bot, dt) {
    if (!bot.alive) return;
    const cfg = DIFF_CONFIG[difficulty];

    if (!bot.landed) {
      bot.dropDelay -= dt;
      if (bot.dropDelay <= 0) {
        if (!bot.rig.root.visible) {
          const lm = MAP.landmarks[randInt(0, MAP.landmarks.length - 1)];
          const sp = findOpenStreetSpot(lm.x, lm.z, 90);
          bot.x = sp.x; bot.z = sp.z; bot.y = 65;
          bot.rig.root.visible = true; bot.rig.chute.visible = true;
        }
        bot.y -= 32 * dt;
        if (bot.y <= 0) { bot.y = 0; bot.landed = true; bot.rig.chute.visible = false; resolveCollisions(bot); }
        bot.rig.root.position.set(bot.x, bot.y, bot.z);
      }
      return;
    }

    if (bot.hp < 50 && bot.medkits > 0) useMedkit(bot);
    for (let i = lootItems.length - 1; i >= 0; i--) {
      if (dist2D2(bot.x, bot.z, lootItems[i].x, lootItems[i].z) < 2.6 * 2.6) pickupItem(bot, lootItems[i], i, false);
    }

    // Choose target: on Easy, bots prefer fighting other bots!
    let enemy = null, bestScore = 1e9;
    for (const o of fighters) {
      if (o.id === bot.id || !o.alive || !o.landed) continue;
      const d = dist2D(bot.x, bot.z, o.x, o.z);
      if (d > 75) continue;
      const score = (cfg.botPreferBots && o.isPlayer) ? d * 2.1 : d;
      if (score < bestScore) { bestScore = score; enemy = o; }
    }

    const outOfZone = dist2D(bot.x, bot.z, zone.x, zone.z) > zone.r - 12;
    bot.aiThinkT -= dt;
    if (bot.aiThinkT <= 0) {
      bot.aiThinkT = rand(0.9, 1.8);
      bot.aiStrafe = Math.random() < 0.5 ? -1 : 1;
      if (outOfZone || dist2D(bot.x, bot.z, zone.nextX, zone.nextZ) > zone.nextR * 0.85) {
        const a = Math.atan2(zone.nextX - bot.x, zone.nextZ - bot.z) + rand(-0.35, 0.35);
        bot.aiGoalX = clamp(bot.x + Math.sin(a) * 65, BOUNDS.minX + 20, BOUNDS.maxX - 20);
        bot.aiGoalZ = clamp(bot.z + Math.cos(a) * 65, BOUNDS.minZ + 20, BOUNDS.maxZ - 20);
      } else {
        const a = rand(0, Math.PI * 2);
        bot.aiGoalX = clamp(bot.x + Math.sin(a) * 50, BOUNDS.minX + 20, BOUNDS.maxX - 20);
        bot.aiGoalZ = clamp(bot.z + Math.cos(a) * 50, BOUNDS.minZ + 20, BOUNDS.maxZ - 20);
      }
    }

    const speed = difficulty === "easy" ? 11.2 : 13.5;
    let moved = false;
    if (enemy && !outOfZone) {
      const toE = Math.atan2(enemy.x - bot.x, enemy.z - bot.z);
      bot.yaw = toE + rand(-0.08, 0.08);
      const d = dist2D(bot.x, bot.z, enemy.x, enemy.z);
      let moveA = toE + (Math.PI / 2) * bot.aiStrafe;
      if (d > 34) moveA = toE; else if (d < 14) moveA = toE + Math.PI;
      bot.x += Math.sin(moveA) * speed * 0.82 * dt;
      bot.z += Math.cos(moveA) * speed * 0.82 * dt;
      moved = true;

      if (bot.aiReactT > 0) {
        bot.aiReactT -= dt;
      } else if (bot.fireCd <= 0) {
        const inacc = enemy.isPlayer ? cfg.botInaccuracy : cfg.botInaccuracy * 0.45;
        const aim = new THREE.Vector3(
          enemy.x - bot.x + rand(-inacc, inacc),
          (enemy.y + 1.2) - (bot.y + 1.45),
          enemy.z - bot.z + rand(-inacc, inacc)
        ).normalize();
        fireWeapon(bot, aim);
        bot.fireCd += cfg.botExtraCd;
        bot.aiReactT = enemy.isPlayer ? rand(cfg.botReactionMin, cfg.botReactionMax) * 0.45 : 0.1;
      }
    } else {
      bot.aiReactT = rand(cfg.botReactionMin, cfg.botReactionMax);
      const dx = bot.aiGoalX - bot.x, dz = bot.aiGoalZ - bot.z, d = Math.hypot(dx, dz);
      if (d > 2) { bot.yaw = Math.atan2(dx, dz); bot.x += (dx / d) * speed * dt; bot.z += (dz / d) * speed * dt; moved = true; }
    }
    resolveCollisions(bot);
    animateHumanoid(bot, moved ? 1 : 0, dt);
    bot.rig.root.position.set(bot.x, bot.y, bot.z);
    bot.rig.root.rotation.y = bot.yaw;
    bot.rig.shadow.position.y = -bot.y + 0.06;
  }

  function animateHumanoid(f, moveAmt, dt) {
    if (moveAmt > 0.05) {
      f.walkPhase += dt * 13 * moveAmt;
      const sw = Math.sin(f.walkPhase) * 0.68;
      f.rig.legL.rotation.x = sw; f.rig.legR.rotation.x = -sw; f.rig.armL.rotation.x = -sw * 0.6;
    } else {
      f.rig.legL.rotation.x *= 0.8; f.rig.legR.rotation.x *= 0.8; f.rig.armL.rotation.x *= 0.8;
    }
  }

  // --- Controls ---
  const stick = { active: false, id: null, bx: 84, by: 330, dx: 0, dy: 0, maxR: 42 };
  const look = { active: false, id: null, lx: 0, ly: 0 };
  const fireTouch = { active: false, id: null, lx: 0, ly: 0 };
  const keys = {};

  function getMoveInput() {
    let mx = stick.dx, my = stick.dy;
    if (keys["KeyW"] || keys["ArrowUp"]) my -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) my += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) mx -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) mx += 1;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    return { x: mx, y: my };
  }

  function playerJump() {
    if (state !== "playing" || !player || !player.alive) return;
    if (flyActive) {
      player.y = clamp(player.y + 5.5, 0, 140);
      Sound.jump();
      return;
    }
    if (player.jumpsLeft > 0) {
      player.vy = player.jumpsLeft === 2 ? JUMP_VEL : JUMP_VEL * 0.92;
      player.onGround = false;
      player.jumpsLeft--;
      if (player.jumpsLeft === 0) spawnPuff3D(player.x, player.y + 0.2, player.z, 0xd9f4ff, 6);
      Sound.jump();
    }
  }

  function getCameraAimDir() {
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); return dir;
  }

  // --- Zone Update ---
  function updateZone(dt) {
    if (state !== "playing" && state !== "parachute") return;
    const zScale = DIFF_CONFIG[difficulty].zoneScale;
    zone.timer -= dt;
    if (zone.mode === "shrink") {
      const t = clamp(1 - zone.timer / zone.phaseDur, 0, 1);
      zone.x = zone.startX + (zone.nextX - zone.startX) * t;
      zone.z = zone.startZ + (zone.nextZ - zone.startZ) * t;
      zone.r = zone.startR + (zone.nextR - zone.startR) * t;
    }
    if (zone.timer <= 0) {
      if (zone.mode === "wait") {
        zone.mode = "shrink"; zone.startX = zone.x; zone.startZ = zone.z; zone.startR = zone.r;
        const p = ZONE_PHASES[Math.min(zone.phase, ZONE_PHASES.length - 1)];
        zone.timer = p.shrink * zScale; zone.phaseDur = zone.timer; zone.dps = p.dps;
      } else {
        zone.x = zone.nextX; zone.z = zone.nextZ; zone.r = zone.nextR;
        zone.phase = Math.min(zone.phase + 1, ZONE_PHASES.length - 1);
        const p = ZONE_PHASES[zone.phase];
        zone.mode = "wait"; zone.timer = p.wait * zScale; zone.phaseDur = zone.timer; zone.dps = p.dps;
        const a = rand(0, Math.PI * 2);
        const shift = rand(0, Math.max(0, zone.r - p.r - 12) * 0.5);
        zone.nextX = clamp(zone.x + Math.cos(a) * shift, BOUNDS.minX + 120, BOUNDS.maxX - 120);
        zone.nextZ = clamp(zone.z + Math.sin(a) * shift, BOUNDS.minZ + 120, BOUNDS.maxZ - 120);
        zone.nextR = p.r;
      }
    }
    if (zoneWallMesh) {
      const rr = Math.max(0.5, zone.r);
      zoneWallMesh.position.set(zone.x, 65, zone.z); zoneWallMesh.scale.set(rr, 1, rr);
      zoneRingMesh.position.set(zone.x, 1.2, zone.z); zoneRingMesh.scale.set(rr, 1, rr);
    }
    zone.tickAccum += dt;
    if (zone.tickAccum >= 1.0) {
      zone.tickAccum -= 1.0;
      for (const f of fighters) {
        if (!f.alive || !f.landed) continue;
        if (dist2D(f.x, f.z, zone.x, zone.z) > zone.r) applyDamage(f, zone.dps, -1, true);
      }
    }
  }

  // --- Main Loop ---
  function update(dt) {
    // Animate water shimmer & drifting clouds
    texWater.offset.y += dt * 0.08;
    texWater.offset.x += dt * 0.03;
    for (const c of clouds) {
      c.g.position.x += c.sp * dt;
      if (c.g.position.x > 520) c.g.position.x = -520;
    }

    if (state === "menu") {
      const t = performance.now() * 0.00022;
      camera.position.set(Math.cos(t) * 74, 34, Math.sin(t) * 74);
      camera.lookAt(0, 20, 0);
      return;
    }

    if (state === "plane" || state === "parachute" || state === "playing") matchTime += dt;

    if (planeState.progress < 1) {
      planeState.progress = Math.min(1, planeState.progress + dt / planeState.duration);
      planeState.x = planeState.sx + (planeState.ex - planeState.sx) * planeState.progress;
      planeState.z = planeState.sz + (planeState.ez - planeState.sz) * planeState.progress;
      if (planeGroup) {
        planeGroup.position.set(planeState.x, 110, planeState.z);
        if (propL) { propL.rotation.z += dt * 28; propR.rotation.z -= dt * 28; }
      }
    } else if (planeGroup) planeGroup.visible = false;

    if (state === "plane") {
      player.x = planeState.x; player.z = planeState.z;
      const bx = planeState.x - Math.sin(planeState.yaw) * 34;
      const bz = planeState.z - Math.cos(planeState.yaw) * 34;
      camera.position.lerp(new THREE.Vector3(bx, 124, bz), Math.min(1, dt * 6));
      camera.lookAt(planeState.x + Math.sin(planeState.yaw) * 28, 72, planeState.z + Math.cos(planeState.yaw) * 28);
      dropBannerText.textContent = "Астана • район: " + nearestLandmarkName(player.x, player.z) + " — жми, чтобы прыгнуть!";
      if (planeState.progress >= 0.9) triggerJump();
    } else if (state === "parachute") {
      const mv = getMoveInput();
      const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
      const rgtX = -Math.cos(camYaw), rgtZ = Math.sin(camYaw);
      player.x = clamp(player.x + (fwdX * (-mv.y) + rgtX * mv.x) * 34 * dt, BOUNDS.minX + 20, BOUNDS.maxX - 20);
      player.z = clamp(player.z + (fwdZ * (-mv.y) + rgtZ * mv.x) * 34 * dt, BOUNDS.minZ + 20, BOUNDS.maxZ - 20);
      player.y -= 28 * dt;
      player.yaw = camYaw;
      player.rig.root.position.set(player.x, player.y, player.z);
      player.rig.root.rotation.y = player.yaw;
      player.rig.shadow.position.y = -player.y + 0.06;
      dropBannerText.textContent = "Спуск на парашюте • рядом: " + nearestLandmarkName(player.x, player.z);
      camera.position.set(player.x - Math.sin(camYaw) * 14, player.y + 9, player.z - Math.cos(camYaw) * 14);
      camera.lookAt(player.x, player.y + 1.5, player.z);
      if (player.y <= 0) finishLanding();
    } else if (state === "playing") {
      updatePlayer(dt);
      updateThirdPersonCamera(dt);
    }

    for (const f of fighters) {
      if (!f.alive) continue;
      if (f.fireCd > 0) f.fireCd -= dt;
      if (f.muzzleT > 0) { f.muzzleT -= dt; if (f.muzzleT <= 0) f.rig.muzzleFlash.visible = false; }
      if (f.hitFlash > 0) { f.hitFlash -= dt; if (f.hitFlash <= 0) updateFighterVisuals(f); }
      if (f.reloading > 0) {
        f.reloading -= dt;
        if (f.reloading <= 0) {
          const s = getActiveWeapon(f);
          if (s) { const take = Math.min(WEAPONS[s.id].magSize - s.ammo, s.reserve); s.ammo += take; s.reserve -= take; }
        }
      }
      if (!f.isPlayer && (state === "plane" || state === "parachute" || state === "playing")) updateBot(f, dt);
    }

    const tNow = performance.now() * 0.003;
    for (const it of lootItems) {
      it.mesh.rotation.y = tNow + it.bob;
      it.mesh.position.y = it.baseY + Math.sin(tNow * 1.5 + it.bob) * 0.14;
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      const sx = b.vx * dt, sy = b.vy * dt, sz = b.vz * dt;
      b.x += sx; b.y += sy; b.z += sz; b.traveled += Math.hypot(sx, sy, sz);
      b.mesh.position.set(b.x, b.y, b.z);
      if (b.traveled >= b.maxRange || bulletHitsBuilding(b.x, b.y, b.z)) {
        spawnPuff3D(b.x, b.y, b.z, 0xe8f0e6, 2); dynamicGroup.remove(b.mesh); bullets.splice(i, 1); continue;
      }
      for (const f of fighters) {
        if (!f.alive || !f.landed || f.id === b.ownerId) continue;
        const hitR = (b.ownerId === player.id && difficulty === "easy") ? 1.55 : 1.15;
        if (dist2D2(b.x, b.z, f.x, f.z) <= hitR * hitR && b.y >= f.y - 0.2 && b.y <= f.y + 2.8) {
          applyDamage(f, b.damage, b.ownerId, false);
          spawnPuff3D(b.x, b.y, b.z, 0xffe066, 3);
          dynamicGroup.remove(b.mesh); bullets.splice(i, 1); break;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt;
      if (p.life <= 0) { dynamicGroup.remove(p.mesh); particles.splice(i, 1); continue; }
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
      p.vy -= 8 * dt;
      p.mesh.scale.setScalar(clamp(p.life / p.maxLife, 0.1, 1) * 0.45);
    }

    // HUD effect timers
    if (hitMarkerT > 0) { hitMarkerT -= dt; if (hitMarkerT <= 0) hitMarkerEl.classList.add("hidden"); }
    if (killBannerT > 0) { killBannerT -= dt; if (killBannerT <= 0) killBannerEl.classList.add("hidden"); }
    if (dmgDirT > 0) {
      dmgDirT -= dt;
      if (dmgDirT <= 0) dmgDirWrap.classList.add("hidden");
      else {
        dmgDirWrap.classList.remove("hidden");
        const rel = dmgDirWorldAngle - camYaw;
        dmgDirWrap.style.transform = "rotate(" + (-rel * 180 / Math.PI) + "deg)";
      }
    }

    for (let i = minimapBlips.length - 1; i >= 0; i--) { minimapBlips[i].life -= dt; if (minimapBlips[i].life <= 0) minimapBlips.splice(i, 1); }
    let feedDirty = false;
    for (let i = feedItems.length - 1; i >= 0; i--) { feedItems[i].life -= dt; if (feedItems[i].life <= 0) { feedItems.splice(i, 1); feedDirty = true; } }
    if (feedDirty) killFeedEl.innerHTML = feedItems.map(i => '<div class="feed-item">' + i.text + '</div>').join("");

    updateZone(dt);
    updateProjectedLabels(dt);
    drawMinimap();
    syncHud();
  }

  function updatePlayer(dt) {
    if (!player || !player.alive) return;
    const mv = getMoveInput();
    const moving = Math.hypot(mv.x, mv.y) > 0.08;

    // Sprint & Stamina
    let speedMult = 1.0;
    if (cheats.speed) {
      speedMult = 2.3;
      stamina = 100;
    } else if (sprintOn && moving && stamina > 2) {
      speedMult = 1.72;
      stamina = Math.max(0, stamina - 26 * dt);
      if (stamina <= 1) { sprintOn = false; sprintBtn.classList.remove("active"); }
    } else {
      stamina = Math.min(100, stamina + 20 * dt);
    }

    const speed = 22.0 * speedMult;
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    const rgtX = -Math.cos(camYaw), rgtZ = Math.sin(camYaw);
    player.x += (fwdX * (-mv.y) + rgtX * mv.x) * speed * dt;
    player.z += (fwdZ * (-mv.y) + rgtZ * mv.x) * speed * dt;

    if (flyActive) {
      let flyVy = 0;
      if (flyUpHeld || keys["Space"] || keys["KeyU"]) flyVy += 26;
      if (flyDownHeld || keys["ShiftLeft"] || keys["KeyC"]) flyVy -= 26;
      player.y = clamp(player.y + flyVy * dt, 0.2, 145);
      player.vy = 0;
      player.onGround = player.y <= 0.3;
      player.rig.jetGlow.visible = player.y > 0.8;
    } else {
      player.rig.jetGlow.visible = false;
      const supportY = getSupportHeight(player.x, player.z, player.y);
      if (!player.onGround || player.y > supportY + 0.05) {
        player.vy -= GRAVITY * dt;
        player.y += player.vy * dt;
        if (player.y <= supportY) {
          player.y = supportY;
          player.vy = 0;
          player.onGround = true;
          player.jumpsLeft = 2;
        }
      } else {
        player.y = supportY;
        player.jumpsLeft = 2;
      }
    }

    resolveCollisions(player);
    player.yaw = camYaw;
    animateHumanoid(player, flyActive && player.y > 1 ? 0 : Math.hypot(mv.x, mv.y) * speedMult, dt);
    player.rig.root.position.set(player.x, player.y, player.z);
    player.rig.root.rotation.y = player.yaw;
    player.rig.shadow.position.y = -player.y + 0.06;

    // Auto-target lock highlight for Aim Assist!
    lockedTarget = findAimAssistTarget();

    if (fireTouch.active || keys["KeyF"]) fireWeapon(player, getCameraAimDir());

    nearbySwappableLoot = null;
    for (let i = lootItems.length - 1; i >= 0; i--) {
      const it = lootItems[i];
      if (player.y < 3.0 && dist2D2(player.x, player.z, it.x, it.z) < 3.0 * 3.0) {
        const ok = pickupItem(player, it, i, false);
        if (!ok && WEAPONS[it.type]) nearbySwappableLoot = { item: it, index: i };
      }
    }
  }

  function updateThirdPersonCamera(dt) {
    const camDist = flyActive && player.y > 4 ? 10.5 : 7.5;
    const rightOff = 1.1;
    const hDist = Math.cos(camPitch) * camDist, vDist = Math.sin(camPitch) * camDist;
    const rgtX = -Math.cos(camYaw), rgtZ = Math.sin(camYaw);
    let sx = 0, sy = 0;
    if (shakeT > 0) {
      shakeT -= dt;
      sx = rand(-shakeAmp, shakeAmp);
      sy = rand(-shakeAmp, shakeAmp);
    }
    const cx = player.x - Math.sin(camYaw) * hDist + rgtX * rightOff + sx;
    const cz = player.z - Math.cos(camYaw) * hDist + rgtZ * rightOff;
    const cy = Math.max(1.2, player.y + 2.6 + vDist + sy);
    camera.position.set(cx, cy, cz);
    camera.lookAt(
      player.x + Math.sin(camYaw) * 35 + rgtX * 0.4,
      player.y + 2.1 - Math.sin(camPitch) * 24,
      player.z + Math.cos(camYaw) * 35 + rgtZ * 0.4
    );
  }

  const projVec = new THREE.Vector3();
  function updateProjectedLabels(dt) {
    // Target lock ring on locked enemy
    if (state === "playing" && lockedTarget && lockedTarget.alive) {
      projVec.set(lockedTarget.x, lockedTarget.y + 1.4, lockedTarget.z).project(camera);
      if (projVec.z <= 1) {
        targetLockEl.classList.remove("hidden");
        targetLockEl.style.left = ((projVec.x * 0.5 + 0.5) * W) + "px";
        targetLockEl.style.top = ((-projVec.y * 0.5 + 0.5) * H) + "px";
      } else targetLockEl.classList.add("hidden");
    } else targetLockEl.classList.add("hidden");

    for (const t of landmarkTags) {
      if (state === "menu" || state === "win" || state === "lose") { t.el.classList.add("hidden"); continue; }
      const d = dist2D(t.lm.x, t.lm.z, camera.position.x, camera.position.z);
      if (d > 340) { t.el.classList.add("hidden"); continue; }
      const hY = t.lm.id === "baiterek" ? 44 : t.lm.id === "khan_shatyr" ? 44 : 30;
      projVec.set(t.lm.x, hY, t.lm.z).project(camera);
      if (projVec.z > 1 || Math.abs(projVec.x) > 0.92 || Math.abs(projVec.y) > 0.88) { t.el.classList.add("hidden"); continue; }
      t.el.classList.remove("hidden");
      t.el.style.left = ((projVec.x * 0.5 + 0.5) * W) + "px";
      t.el.style.top = ((-projVec.y * 0.5 + 0.5) * H) + "px";
      const tr = t.el.getBoundingClientRect();
      for (const block of document.querySelectorAll("#hud .hud-top-left > *, #hud .minimap, #hud #statusBar, #hud .sprint-btn, #hud .act-btn, #hud #fireBtn, #hud .fly-controls, #hud #killBanner")) {
        const br = block.getBoundingClientRect();
        if (br.width && br.height && tr.left < br.right && tr.right > br.left && tr.top < br.bottom && tr.bottom > br.top) {
          t.el.classList.add("hidden"); break;
        }
      }
    }

    for (const f of fighters) {
      if (!f.hpBarEl) continue;
      if (!f.alive || !f.landed || state !== "playing") { f.hpBarEl.classList.add("hidden"); continue; }
      const d = dist2D(f.x, f.z, player.x, player.z);
      if (d > 90 || (f.hp >= f.maxHp && d > 52)) { f.hpBarEl.classList.add("hidden"); continue; }
      projVec.set(f.x, f.y + 2.9, f.z).project(camera);
      if (projVec.z > 1) { f.hpBarEl.classList.add("hidden"); continue; }
      f.hpBarEl.classList.remove("hidden");
      f.hpBarEl.style.left = ((projVec.x * 0.5 + 0.5) * W) + "px";
      f.hpBarEl.style.top = ((-projVec.y * 0.5 + 0.5) * H) + "px";
      f.hpBarEl.firstChild.style.width = clamp((f.hp / f.maxHp) * 100, 0, 100) + "%";
    }

    for (let i = floatLabels.length - 1; i >= 0; i--) {
      const fl = floatLabels[i]; fl.life -= dt; fl.y += 1.6 * dt;
      if (fl.life <= 0) { fl.el.remove(); floatLabels.splice(i, 1); continue; }
      projVec.set(fl.x, fl.y, fl.z).project(camera);
      if (projVec.z > 1) { fl.el.style.opacity = "0"; continue; }
      fl.el.style.left = ((projVec.x * 0.5 + 0.5) * W) + "px";
      fl.el.style.top = ((-projVec.y * 0.5 + 0.5) * H) + "px";
      fl.el.style.opacity = String(clamp(fl.life / fl.maxLife, 0, 1));
    }
  }

  function drawMinimap() {
    mctx.drawImage(miniBase, 0, 0);
    const sc = 124 / MAP_SPAN;
    mctx.strokeStyle = "#4fc3ff"; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(toMiniX(zone.x), toMiniZ(zone.z), Math.max(0, zone.r * sc), 0, Math.PI * 2); mctx.stroke();
    if (zone.nextR > 0) {
      mctx.strokeStyle = "rgba(255,255,255,0.85)"; mctx.lineWidth = 1.2; mctx.setLineDash([4, 3]);
      mctx.beginPath(); mctx.arc(toMiniX(zone.nextX), toMiniZ(zone.nextZ), zone.nextR * sc, 0, Math.PI * 2); mctx.stroke(); mctx.setLineDash([]);
    }
    mctx.fillStyle = "#ff6b6b";
    for (const bl of minimapBlips) { mctx.beginPath(); mctx.arc(toMiniX(bl.x), toMiniZ(bl.z), 2.8, 0, Math.PI * 2); mctx.fill(); }
    if (player) {
      const px = toMiniX(player.x), pz = toMiniZ(player.z);
      mctx.save(); mctx.translate(px, pz); mctx.rotate(-camYaw);
      mctx.fillStyle = "#56ff9a"; mctx.strokeStyle = "#0b2214"; mctx.lineWidth = 1.4;
      mctx.beginPath(); mctx.moveTo(0, 5.5); mctx.lineTo(-4, -4); mctx.lineTo(4, -4); mctx.closePath();
      mctx.fill(); mctx.stroke(); mctx.restore();
    }
  }

  let lastHudSync = 0;
  function syncHud() {
    const now = performance.now();
    if (now - lastHudSync < 75 && state === "playing") return;
    lastHudSync = now;
    if (!player) return;

    aliveCountEl.textContent = String(fighters.filter(f => f.alive).length);
    killCountEl.textContent = String(player.kills);
    placeTextEl.textContent = nearestLandmarkName(player.x, player.z);

    const zSec = Math.max(0, Math.ceil(zone.timer));
    zoneTextEl.textContent = (zone.mode === "shrink" ? "Сужение: " : "Зона: ") + zSec + "с";
    zoneBadgeEl.classList.toggle("shrinking", zone.mode === "shrink");

    const out = state === "playing" && dist2D(player.x, player.z, zone.x, zone.z) > zone.r;
    zoneWarning.classList.toggle("hidden", !out);
    zoneVignette.classList.toggle("hidden", !out);

    const hpPct = clamp((player.hp / player.maxHp) * 100, 0, 100);
    hpFillEl.style.width = hpPct + "%"; hpFillEl.classList.toggle("low", hpPct < 35);
    hpValEl.textContent = String(Math.ceil(player.hp));
    const lowHp = state === "playing" && hpPct < 35 && !cheats.god;
    lowHpVignette.classList.toggle("hidden", !lowHp);
    lowHpWarning.classList.toggle("hidden", !lowHp);

    armorFillEl.style.width = clamp((player.armor / player.maxArmor) * 100, 0, 100) + "%";
    armorValEl.textContent = String(Math.ceil(player.armor));
    staminaFillEl.style.width = Math.round(stamina) + "%";
    medkitCountEl.textContent = String(player.medkits);
    healBtn.classList.toggle("disabled", player.medkits <= 0 || player.hp >= player.maxHp);

    const slot = getActiveWeapon(player);
    if (slot) {
      weaponNameEl.textContent = WEAPONS[slot.id].name;
      ammoTextEl.textContent = cheats.ammo ? "∞" : (player.reloading > 0 ? "Заряд..." : (slot.ammo + " / " + slot.reserve));
    }
    if (nearbySwappableLoot) {
      pickupBtn.classList.remove("hidden");
      pickupSubEl.textContent = WEAPONS[nearbySwappableLoot.item.type].name;
    } else pickupBtn.classList.add("hidden");
  }

  const fireZone = document.createElement("div");
  fireZone.id = "fireZone";
  fireZone.className = "fire-zone";
  fireZone.setAttribute("aria-hidden", "true");
  document.getElementById("controlsRight").prepend(fireZone);
  // --- Touch & Input Bindings ---
  leftStickZone.addEventListener("touchstart", (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (!stick.active) {
      stick.active = true; stick.id = t.identifier;
      const z = leftStickZone.getBoundingClientRect();
      stick.bx = t.clientX; stick.by = t.clientY;
      stick.dx = 0; stick.dy = 0;
      leftStickBase.style.left = (t.clientX - z.left - homeStick.size / 2) + "px";
      leftStickBase.style.top = (t.clientY - z.top - homeStick.size / 2) + "px";
      leftStickKnob.style.transform = "translate(0px, 0px)";
      leftStickZone.style.zIndex = "4";
    }
  }, { passive: false });
  leftStickZone.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (stick.active && t.identifier === stick.id) updateStickPos(t.clientX, t.clientY);
  }, { passive: false });
  function resetStick(e) {
    for (const t of e.changedTouches) if (stick.active && t.identifier === stick.id) {
      stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
      leftStickKnob.style.transform = "translate(0px, 0px)";
      const z = leftStickZone.getBoundingClientRect();
      const app = document.getElementById("app").getBoundingClientRect();
      leftStickBase.style.left = (homeStick.x + app.left - z.left) + "px";
      leftStickBase.style.top = (homeStick.y + app.top - z.top) + "px";
      leftStickZone.style.zIndex = "1";
    }
  }
  leftStickZone.addEventListener("touchend", resetStick, { passive: true });
  leftStickZone.addEventListener("touchcancel", resetStick, { passive: true });
  function updateStickPos(cx, cy) {
    const dx = cx - stick.bx, dy = cy - stick.by, d = Math.hypot(dx, dy), cl = Math.min(d, stick.maxR), a = Math.atan2(dy, dx);
    const kx = Math.cos(a) * cl, ky = Math.sin(a) * cl;
    stick.dx = kx / stick.maxR; stick.dy = ky / stick.maxR;
    leftStickKnob.style.transform = "translate(" + kx + "px, " + ky + "px)";
  }

  lookLayer.addEventListener("touchstart", (e) => {
    if (state === "plane") { triggerJump(); return; }
    for (const t of e.changedTouches) if (!look.active) { look.active = true; look.id = t.identifier; look.lx = t.clientX; look.ly = t.clientY; }
  }, { passive: true });
  lookLayer.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) if (look.active && t.identifier === look.id) {
      camYaw -= (t.clientX - look.lx) * 0.0065;
      camPitch = clamp(camPitch + (t.clientY - look.ly) * 0.0045, -0.3, 0.72);
      look.lx = t.clientX; look.ly = t.clientY;
    }
  }, { passive: true });
  function endLook(e) { for (const t of e.changedTouches) if (look.active && t.identifier === look.id) { look.active = false; look.id = null; } }
  lookLayer.addEventListener("touchend", endLook, { passive: true });
  lookLayer.addEventListener("touchcancel", endLook, { passive: true });

  function stopFire() { fireTouch.active = false; fireTouch.id = null; fireBtn.classList.remove("firing"); }
  function bindFire(el) {
    el.addEventListener("touchstart", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (!fireTouch.active) {
        fireTouch.active = true; fireTouch.id = t.identifier; fireTouch.lx = t.clientX; fireTouch.ly = t.clientY;
        fireBtn.classList.add("firing");
        if (state === "playing" && player) fireWeapon(player, getCameraAimDir());
      }
    }, { passive: false });
    el.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (fireTouch.active && t.identifier === fireTouch.id) {
        camYaw -= (t.clientX - fireTouch.lx) * 0.0055; camPitch = clamp(camPitch + (t.clientY - fireTouch.ly) * 0.004, -0.3, 0.72);
        fireTouch.lx = t.clientX; fireTouch.ly = t.clientY;
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) if (fireTouch.active && t.identifier === fireTouch.id) stopFire();
    };
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("mousedown", () => { fireTouch.active = true; fireBtn.classList.add("firing"); });
  }
  bindFire(fireBtn);
  bindFire(fireZone);
  window.addEventListener("mouseup", stopFire);

  // Sprint & Fly buttons
  sprintBtn.addEventListener("click", () => {
    sprintOn = !sprintOn;
    sprintBtn.classList.toggle("active", sprintOn);
  });
  flyToggleBtn.addEventListener("click", () => {
    flyActive = !flyActive;
    flyToggleBtn.textContent = flyActive ? "Полёт: ВКЛ" : "Полёт: ВЫКЛ";
    flyToggleBtn.classList.toggle("active", flyActive);
  });
  function bindHold(el, setFn) {
    el.addEventListener("touchstart", (e) => { e.preventDefault(); setFn(true); });
    el.addEventListener("touchend", () => setFn(false));
    el.addEventListener("touchcancel", () => setFn(false));
    el.addEventListener("mousedown", () => setFn(true));
    window.addEventListener("mouseup", () => setFn(false));
  }
  bindHold(flyUpBtn, v => { flyUpHeld = v; });
  bindHold(flyDownBtn, v => { flyDownHeld = v; });

  // Cheat modal bindings
  function openCheats() { clearTouchControls(); syncCheatUI(); cheatModal.classList.remove("hidden"); }
  function closeCheats() { cheatModal.classList.add("hidden"); }
  startCheatBtn.addEventListener("click", openCheats);
  hudCheatBtn.addEventListener("click", openCheats);
  closeCheatBtn.addEventListener("click", closeCheats);
  cheatDoneBtn.addEventListener("click", closeCheats);
  chkFly.addEventListener("change", () => { cheats.fly = chkFly.checked; syncCheatUI(); layoutHud(); });
  chkGod.addEventListener("change", () => { cheats.god = chkGod.checked; syncCheatUI(); });
  chkAmmo.addEventListener("change", () => { cheats.ammo = chkAmmo.checked; syncCheatUI(); });
  chkSpeed.addEventListener("change", () => { cheats.speed = chkSpeed.checked; syncCheatUI(); });

  for (const b of diffBtns) b.addEventListener("click", () => setDifficulty(b.dataset.diff));

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "Space") { if (state === "plane") triggerJump(); else if (state === "playing") playerJump(); }
    if (e.code === "KeyR" && state === "playing") startReload(player);
    if (e.code === "KeyH" && state === "playing") useMedkit(player);
    if (e.code === "KeyQ" && state === "playing") switchWeapon(player);
    if (e.code === "KeyE" && state === "playing" && nearbySwappableLoot) pickupItem(player, nearbySwappableLoot.item, nearbySwappableLoot.index, true);
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });

  function toggleMute() {
    Sound.muted = !Sound.muted;
    startMuteBtn.textContent = Sound.muted ? "Звук: ВЫКЛ" : "Звук: ВКЛ";
    soundOnIcon.classList.toggle("hidden", Sound.muted);
    soundOffIcon.classList.toggle("hidden", !Sound.muted);
  }
  playBtn.addEventListener("click", startMatch);
  restartBtn.addEventListener("click", startMatch);
  startMuteBtn.addEventListener("click", toggleMute);
  muteBtn.addEventListener("click", toggleMute);
  jumpPlaneBtn.addEventListener("click", triggerJump);
  jumpCharBtn.addEventListener("click", playerJump);
  healBtn.addEventListener("click", () => { if (player) useMedkit(player); });
  reloadBtn.addEventListener("click", () => { if (player) startReload(player); });
  weaponBtn.addEventListener("click", () => { if (player) switchWeapon(player); });
  pickupBtn.addEventListener("click", () => {
    if (player && nearbySwappableLoot) { pickupItem(player, nearbySwappableLoot.item, nearbySwappableLoot.index, true); nearbySwappableLoot = null; syncHud(); }
  });


  // --- v3.2.0 responsive HUD layout ---
  const hudEl = document.getElementById("hud");
  const safeProbe = document.createElement("div");
  safeProbe.id = "safeProbe";
  document.getElementById("app").appendChild(safeProbe);

  let homeStick = { x: 10, y: 10, size: 150 };
  let layoutSignature = "";

  function putHud(target, x, y, w, h) {
    const el = typeof target === "string" ? document.getElementById(target) : (typeof target === "object" && target ? target : document.querySelector(target));
    if (!el) return;
    el.style.position = "absolute";
    el.style.left = Math.round(x) + "px";
    el.style.top = Math.round(y) + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    if (w != null) { el.style.width = Math.round(w) + "px"; el.style.minWidth = "0"; }
    if (h != null) { el.style.height = Math.round(h) + "px"; }
  }

  function layoutHud() {
    const app = document.getElementById("app");
    const w = app.clientWidth || window.innerWidth;
    const h = app.clientHeight || window.innerHeight;
    const cs = getComputedStyle(safeProbe);
    const insL = parseFloat(cs.paddingLeft) || 0, insR = parseFloat(cs.paddingRight) || 0;
    const insT = parseFloat(cs.paddingTop) || 0, insB = parseFloat(cs.paddingBottom) || 0;
    const m = 8, gap = 6;
    const L = m + insL, T = m + insT;
    const R = w - m - insR, B = h - m - insB;
    const short = Math.min(w, h);
    const portrait = h > w;
    const k = short >= 700 ? 1.2 : 1;
    const J = Math.round(Math.max(150, short * 0.36));
    const F = Math.round(Math.max(120, short * 0.28));
    const knob = Math.round(J * 0.48);

    const map = short >= 700 ? 150 : (portrait ? 92 : Math.min(112, Math.max(88, short - F - 72 * k - 36)));
    putHud(document.querySelector(".minimap"), R - map, T, map, map);

    const top = document.querySelector(".hud-top-left");
    top.style.left = L + "px"; top.style.top = T + "px";
    top.style.width = (R - map - 8 - L) + "px";

    const cheat = document.getElementById("hudCheatBtn");
    cheat.style.width = Math.round(84 * k) + "px";
    cheat.style.height = Math.round(48 * k) + "px";
    cheat.style.fontSize = (16.5 * k) + "px";
    document.getElementById("muteBtn").style.height = Math.round(48 * k) + "px";

    const joyX = L, joyY = B - J;
    const fireX = R - F, fireY = B - F;
    homeStick = { x: joyX, y: B - J, size: J };
    const zoneTop = h / 2;
    putHud(leftStickZone, 0, zoneTop, w / 2, h - zoneTop);
    putHud(leftStickBase, joyX, joyY - zoneTop, J, J);
    leftStickKnob.style.width = knob + "px";
    leftStickKnob.style.height = knob + "px";
    stick.maxR = J * 0.34;

    putHud(fireBtn, fireX, fireY, F, F);
    fireBtn.style.setProperty("--fire-size", F + "px");

    const sw = Math.round(108 * k), sh = Math.round(60 * k);
    const jw = Math.round(84 * k), jh = Math.round(72 * k);
    const hw = Math.round(72 * k), rw = Math.round(81 * k), ww = Math.round(114 * k);
    const ah = Math.round(72 * k);
    const rowW = hw + rw + ww + 12;

    putHud("jumpCharBtn", R - jw, fireY - gap - jh, jw, jh);
    putHud("sprintBtn", L, joyY - gap - sh, sw, sh);

    const action = document.querySelector(".action-row");
    const status = document.getElementById("statusBar");
    const fly = document.getElementById("flyControls");
    const feed = document.getElementById("killFeed");

    // Measure HUD even when it is hidden behind the start screen is unnecessary;
    // startMatch and landing call this layout again.
    const topBottom = T + (top.offsetHeight || 48);
    let statusBottom, infoBottom;
    if (!portrait) {
      const ax = R - jw - 8 - rowW;
      const ay = fireY - gap - ah;
      putHud(action, ax, ay, rowW, ah);

      const midL = joyX + J + 10;
      const midR = fireX - 12;
      const statusW = Math.min(230, midR - midL);
      const statusH = Math.round(52 * k);
      putHud(status, midL, B - statusH, statusW, statusH);
      statusBottom = B;

      // Bottom-right firing area includes the corner and a generous margin around ОГОНЬ.
      const fx = Math.max(midL + statusW + 6, Math.min(fireX - Math.max(40, F * 0.38), w * 0.62));
      const fy = fireY - 2;
      putHud(fireZone, fx, fy, w - fx, h - fy);

      const pw = Math.round(128 * k), ph = Math.round(52 * k);
      // Pickup sits between sprint and the secondary action row.
      const pLeft = Math.max(L + sw, joyX + J) + 8, pRight = ax - 8;
      putHud("pickupBtn", (pLeft + pRight - pw) / 2, ay + (ah - ph) / 2, pw, ph);

      const flyH = Math.round(42 * k);
      const flyW = Math.min(330, fx - 6 - midL);
      putHud(fly, midL, B - statusH - gap - flyH, flyW, flyH);

      const feedTop = topBottom + 6;
      const feedMaxH = Math.max(24, (joyY - gap - sh) - feedTop - 6);
      putHud(feed, L, feedTop, Math.min(230, Math.max(150, w * 0.28)), feedMaxH);

      const warnTop = Math.max(topBottom, T + map) + 6;
      // Use the upper central area without covering the left kill feed or minimap.
      const centerTop = topBottom + 6;
      infoBottom = centerTop;
      const bannerW = Math.max(160, Math.min(300, (R - map) - (L + Math.min(230, w * 0.28)) - 16));
      const bannerX = L + Math.min(230, Math.max(150, w * 0.28)) + 8;
      const availRight = R - map - 8;
      const bw = Math.max(150, Math.min(540, availRight - bannerX));
      const bx = bannerX + (availRight - bannerX - bw) / 2;
      setBanner("killBanner", bx, centerTop, bw);
      const half = (bw - 6) / 2;
      setBanner("zoneWarning", bx, centerTop + 36, half);
      setBanner("lowHpWarning", bx + half + 6, centerTop + 36, half);
    } else {
      const upper = Math.min(joyY - gap - sh, fireY - gap - jh);
      const actualRowW = Math.min(rowW, R - L);
      putHud(action, (w - actualRowW) / 2, upper - gap - ah, actualRowW, ah);
      const actionTop = upper - gap - ah;
      const pw = Math.round(140 * k), ph = Math.round(52 * k);
      putHud("pickupBtn", (w - pw) / 2, actionTop - gap - ph, pw, ph);

      const statusH = Math.round(52 * k);
      const statusTop = Math.max(topBottom, T + map) + 6;
      putHud(status, L, statusTop, Math.min(R - L, 360), statusH);
      statusBottom = statusTop + statusH;

      const flyH = Math.round(44 * k);
      const flyW = Math.min(R - L, 390 * k);
      putHud(fly, L, statusBottom + 6, flyW, flyH);

      infoBottom = statusBottom + 6 + (cheats.fly ? flyH + 6 : 0);
      putHud(feed, L, infoBottom, Math.min(R - L, 230), 72);
      setBanner("killBanner", L, infoBottom + 76, R - L);
      setBanner("zoneWarning", L, infoBottom + 112, R - L);
      setBanner("lowHpWarning", L, infoBottom + 144, R - L);

      const fx = (joyX + J + fireX) / 2;
      const fy = fireY - gap / 2;
      putHud(fireZone, fx, fy, w - fx, h - fy);
    }

    const fit = portrait ? Math.min(1, (R - L) / rowW) : 1;
    [["healBtn", hw], ["reloadBtn", rw], ["weaponBtn", ww]].forEach(([id, bw]) => {
      const el = document.getElementById(id);
      el.style.width = Math.floor((portrait ? (Math.min(rowW, R - L) - 12) * bw / (hw + rw + ww) : bw)) + "px";
      el.style.minWidth = "0";
      el.style.height = ah + "px";
    });
    for (const el of hudEl.querySelectorAll(".act-icon")) el.style.fontSize = Math.round(27 * k) + "px";
    sprintBtn.style.touchAction = "none";

    // Keep the drop prompt in the open middle of the screen.
    const drop = document.getElementById("dropBanner");
    drop.style.bottom = portrait ? Math.round(h - (joyY - gap - sh) + 16) + "px" : Math.round(J + 24) + "px";
    if (!portrait) drop.style.bottom = "24px";

    layoutSignature = [w, h, insL, insR, insT, insB, cheats.fly].join(":");
  }

  function setBanner(id, x, y, w) {
    const el = document.getElementById(id);
    el.style.left = Math.round(x + w / 2) + "px";
    el.style.top = Math.round(y) + "px";
    el.style.maxWidth = Math.round(w) + "px";
    el.style.transform = "translateX(-50%)";
  }

  function clearTouchControls() {
    stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
    leftStickKnob.style.transform = "translate(0px, 0px)";
    leftStickBase.style.left = Math.round(homeStick.x) + "px";
    leftStickBase.style.top = Math.round(homeStick.y - (document.getElementById("app").clientHeight || window.innerHeight) / 2) + "px";
    leftStickZone.style.zIndex = "1";
    fireTouch.active = false; fireTouch.id = null; fireBtn.classList.remove("firing");
    look.active = false; look.id = null;
    flyUpHeld = false; flyDownHeld = false;
  }

  function refreshHudLayout() {
    clearTouchControls();
    layoutHud();
  }
  window.addEventListener("resize", refreshHudLayout);
  window.addEventListener("orientationchange", () => setTimeout(refreshHudLayout, 100));
  window.addEventListener("blur", clearTouchControls);

  // --- Init City & Loop ---
  layoutHud();
  buildAstanaCity();
  prerenderMinimap();
  function loop(ts) {
    const appNow = document.getElementById("app");
    const sigNow = layoutSignature.split(":");
    if (sigNow.length >= 7) {
      const changed = Number(sigNow[0]) !== appNow.clientWidth || Number(sigNow[1]) !== appNow.clientHeight;
      if (changed) refreshHudLayout();
      else if ((sigNow[6] === "true") !== cheats.fly) layoutHud();
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  // --- Verification, Balance Simulation & Screenshot API ---
  window.__ASTANA__ = {
    getState() {
      return {
        controls: { moving: stick.active, dx: stick.dx, dy: stick.dy, firing: fireTouch.active, looking: look.active, yaw: camYaw, pitch: camPitch },
        version: "3.2.0",
        state, difficulty, cheats: { ...cheats }, flyActive, sprintOn,
        matchTime,
        alive: fighters.filter(f => f.alive).length,
        buildings: MAP.buildings.length, roads: MAP.roads.length,
        player: player ? {
          x: Math.round(player.x), y: Math.round(player.y), z: Math.round(player.z),
          hp: Math.round(player.hp), maxHp: player.maxHp, armor: Math.round(player.armor),
          kills: player.kills, landed: player.landed,
          weapon: getActiveWeapon(player)?.id, ammo: getActiveWeapon(player)?.ammo,
          locked: lockedTarget ? lockedTarget.name : null,
        } : null,
      };
    },
    setDifficulty,
    setCheats(obj) { Object.assign(cheats, obj); syncCheatUI(); },
    startMatch, triggerJump, finishLanding, playerJump,
    // Fast deterministic balance test for a scripted "child" player (no cheats!)
    simulateChildMatch(diff) {
      setDifficulty(diff || "easy");
      cheats.fly = false; cheats.god = false; cheats.ammo = false; cheats.speed = false;
      syncCheatUI();
      startMatch();
      triggerJump();
      finishLanding();
      // Land all bots immediately on open streets around Baiterek/Left Bank
      for (const f of fighters) {
        if (!f.isPlayer) {
          const sp = findOpenStreetSpot(rand(-120, 120), rand(-80, 80), 40);
          f.x = sp.x; f.z = sp.z; f.y = 0; f.landed = true; f.rig.root.visible = true; f.rig.chute.visible = false;
        }
      }
      player.x = -30; player.z = 12;
      const dt = 0.05;
      let lastX = player.x, lastZ = player.z, stuckT = 0, strafeDir = 1;
      for (let step = 0; step < 4000 && state === "playing"; step++) {
        // Scripted "child" player: walks toward nearest bot (strafes around buildings if blocked), holds FIRE with aim assist, heals when < 65% HP
        let nearest = null, bestD = 1e9;
        for (const f of fighters) {
          if (f.isPlayer || !f.alive) continue;
          const d = dist2D(player.x, player.z, f.x, f.z);
          if (d < bestD) { bestD = d; nearest = f; }
        }
        if (nearest) {
          camYaw = Math.atan2(nearest.x - player.x, nearest.z - player.z) + rand(-0.18, 0.18);
          camPitch = 0.04;
          if (step % 10 === 0) {
            const moved = dist2D(player.x, player.z, lastX, lastZ);
            if (moved < 0.8 && bestD > 18) { stuckT = 1.2; strafeDir = -strafeDir; }
            lastX = player.x; lastZ = player.z;
          }
          if (stuckT > 0) {
            stuckT -= dt;
            stick.dx = strafeDir * 0.9;
            stick.dy = -0.35;
          } else {
            stick.dx = 0;
            stick.dy = bestD > 18 ? -0.95 : 0;
          }
          fireTouch.active = bestD < 88;
        }
        if (player.hp < player.maxHp * 0.65 && player.medkits > 0) useMedkit(player);
        update(dt);
      }
      stick.dx = 0; stick.dy = 0; fireTouch.active = false;
      return { won: state === "win", kills: player.kills, aliveLeft: fighters.filter(f => f.alive).length, hpLeft: Math.round(player.hp), timeSec: Math.round(matchTime) };
    },
    stageBaiterekView() {
      cheats.fly = false; syncCheatUI();
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      player.x = -68; player.z = -18; player.y = 0; player.armor = 40; player.hp = player.maxHp; player.medkits = 2;
      player.weapons = [makeWeaponSlot("rifle"), makeWeaponSlot("shotgun")]; player.activeSlot = 0;
      updateFighterVisuals(player);
      camYaw = Math.atan2(68, 18); camPitch = -0.14;
      player.yaw = camYaw; player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      spawnLoot(-54, -14, "medkit"); spawnLoot(-50, -9, "armor");
      updateThirdPersonCamera(0.016); syncHud();
    },
    stageCombatHits() {
      cheats.fly = false; syncCheatUI();
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      const pSpot = findOpenStreetSpot(-72, -18, 5);
      player.x = pSpot.x; player.z = pSpot.z; player.y = 0; player.armor = 35; player.hp = 128; player.medkits = 2;
      player.weapons = [makeWeaponSlot("rifle"), makeWeaponSlot("shotgun")]; player.activeSlot = 0;
      updateFighterVisuals(player);
      camYaw = Math.atan2(-player.x, -player.z); camPitch = 0.04;
      player.yaw = camYaw; player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      const b1 = fighters[1], b2 = fighters[2];
      b1.alive = true; b1.landed = true; b1.rig.root.visible = true; b1.rig.chute.visible = false;
      b1.x = player.x + 22; b1.z = player.z + 5; b1.hp = 52; b1.yaw = -1.6; b1.rig.root.position.set(b1.x, 0, b1.z); b1.rig.root.rotation.y = b1.yaw;
      b2.alive = true; b2.landed = true; b2.rig.root.visible = true; b2.rig.chute.visible = false;
      b2.x = player.x + 28; b2.z = player.z + 12; b2.hp = 78; b2.yaw = -2.0; b2.rig.root.position.set(b2.x, 0, b2.z); b2.rig.root.rotation.y = b2.yaw;
      updateThirdPersonCamera(0.016);
      lockedTarget = b1;
      fireWeapon(player, getCameraAimDir());
      applyDamage(b1, 25, player.id, false);
      killBannerEl.textContent = "ВЫБИТ: Бот-4!"; killBannerEl.classList.remove("hidden"); killBannerT = 2.0;
      addFeed("Ты выбил Бот-4");
      syncHud();
    },
    stageCityStreet() {
      cheats.fly = false; syncCheatUI();
      killBannerT = 0; killBannerEl.classList.add("hidden"); killFeedEl.innerHTML = "";
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      const sp = findOpenStreetSpot(-132, 8, 8);
      player.x = sp.x; player.z = sp.z; player.y = 0; player.armor = 40; player.hp = player.maxHp;
      camYaw = Math.atan2(0 - player.x, 0 - player.z); camPitch = 0.02;
      player.yaw = camYaw; player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      sprintOn = true; sprintBtn.classList.add("active");
      updateThirdPersonCamera(0.016); syncHud();
    },
    stageFlyOverAstana() {
      killBannerT = 0; killBannerEl.classList.add("hidden"); killFeedEl.innerHTML = "";
      cheats.fly = true; cheats.god = true; cheats.ammo = true; cheats.speed = true;
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      flyActive = true; syncCheatUI();
      player.x = -56; player.y = 32; player.z = 24;
      player.rig.jetGlow.visible = true;
      camYaw = Math.atan2(56, -24); camPitch = 0.14;
      player.yaw = camYaw; player.rig.root.position.set(player.x, player.y, player.z); player.rig.root.rotation.y = player.yaw;
      updateThirdPersonCamera(0.016); syncHud();
    },
    triggerWin() {
      killBannerT = 0; killBannerEl.classList.add("hidden"); killFeedEl.innerHTML = "";
      if (!player) startMatch();
      for (const f of fighters) if (!f.isPlayer) f.alive = false;
      player.kills = Math.max(player.kills, 6); matchTime = Math.max(matchTime, 128);
      endMatch(true, 1);
    },
  };

  requestAnimationFrame(loop);
})();
