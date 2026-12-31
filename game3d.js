(function () {
  "use strict";

  const MAP = window.ASTANA_MAP;
  const BOUNDS = MAP.bounds;
  const TOTAL_FIGHTERS = 20;
  const MAX_HP = 100;
  const MAX_ARMOR = 50;
  const CHAR_RADIUS = 0.85;
  const GRAVITY = 26;
  const JUMP_VEL = 10.2;

  const WEAPONS = {
    pistol: {
      id: "pistol", name: "Пистолет", damage: 18, fireRate: 0.34,
      speed: 110, range: 80, spread: 0.024, pellets: 1,
      magSize: 12, reloadTime: 1.15, color: 0xffd166, tier: 1, len: 0.55,
    },
    rifle: {
      id: "rifle", name: "Автомат", damage: 16, fireRate: 0.14,
      speed: 135, range: 115, spread: 0.022, pellets: 1,
      magSize: 24, reloadTime: 1.45, color: 0x66d9ff, tier: 2, len: 0.95,
    },
    shotgun: {
      id: "shotgun", name: "Дробовик", damage: 12, fireRate: 0.72,
      speed: 96, range: 45, spread: 0.11, pellets: 5,
      magSize: 6, reloadTime: 1.55, color: 0xff9f5a, tier: 2, len: 0.85,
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
      else if (wId === "rifle") this.tone(430, 145, 0.07, "square", 0.055);
      else this.tone(340, 120, 0.08, "triangle", 0.065);
    },
    hit() { this.tone(520, 260, 0.06, "sine", 0.05); },
    pop() { this.tone(260, 640, 0.16, "triangle", 0.09); },
    pickup() { this.tone(460, 740, 0.1, "sine", 0.07); },
    heal() { this.tone(390, 690, 0.2, "sine", 0.08); },
    reload() { this.tone(280, 380, 0.12, "triangle", 0.05); },
    jump() { this.tone(220, 420, 0.11, "sine", 0.06); },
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
  const zoneVignette = document.getElementById("zoneVignette");
  const playBtn = document.getElementById("playBtn");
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

  // --- Three.js Setup ---
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x88c8f5, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xa6d8f8, 140, 420);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.4, 520);

  const hemiLight = new THREE.HemisphereLight(0xdceeff, 0x4e5c52, 0.56);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff2d6, 0.68);
  sunLight.position.set(160, 220, 120);
  scene.add(sunLight);

  let W = window.innerWidth, H = window.innerHeight;
  window.addEventListener("resize", () => {
    W = window.innerWidth; H = window.innerHeight;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    renderer.setSize(W, H);
  });

  // --- Shared Primitives ---
  const geoBox = new THREE.BoxGeometry(1, 1, 1);
  const geoSphere = new THREE.SphereGeometry(1, 8, 6);
  const geoBullet = new THREE.SphereGeometry(0.16, 6, 4);
  const matSkin = new THREE.MeshLambertMaterial({ color: 0xffd7b5 });
  const matDark = new THREE.MeshLambertMaterial({ color: 0x1d2922 });
  const matArmor = new THREE.MeshLambertMaterial({ color: 0x3fa9f5 });
  const matPack = new THREE.MeshLambertMaterial({ color: 0x5c4a3a });
  const matWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const matChuteOrange = new THREE.MeshLambertMaterial({ color: 0xffb347, side: THREE.DoubleSide });
  const matChuteRed = new THREE.MeshLambertMaterial({ color: 0xff5e5b, side: THREE.DoubleSide });

  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  const dynamicGroup = new THREE.Group();
  scene.add(dynamicGroup);

  // --- Spatial Hash Grid for Fast Building Collisions ---
  const CELL = 40;
  const grid = new Map();
  const colliders = []; // { cx, cz, hx, hz, ca, sa, h }

  function addObbCollider(cx, cz, w, d, ang, h) {
    const hx = w / 2, hz = d / 2;
    const rad = Math.hypot(hx, hz);
    const col = { cx, cz, hx, hz, ca: Math.cos(-ang), sa: Math.sin(-ang), ca2: Math.cos(ang), sa2: Math.sin(ang), h, rad };
    colliders.push(col);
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

  function queryColliders(x, z) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    return grid.get(gx + "," + gz) || [];
  }

  function pointInsideAnyBuilding(x, z, pad) {
    const near = queryColliders(x, z);
    for (const c of near) {
      const dx = x - c.cx, dz = z - c.cz;
      const lx = dx * c.ca - dz * c.sa;
      const lz = dx * c.sa + dz * c.ca;
      if (Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad) return true;
    }
    return false;
  }

  // --- Build Real Astana Left Bank 3D City ---
  const ASTANA_PALETTE = [
    new THREE.Color(0x6fb2dc), // modern Astana blue glass
    new THREE.Color(0xe6d3b3), // warm sandstone
    new THREE.Color(0xf0f2f5), // modern white
    new THREE.Color(0xc5cdd4), // silver grey
    new THREE.Color(0xe5c88c), // golden beige
  ];

  function buildAstanaCity() {
    // 1. Ground base (urban concrete/steppe)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 1800),
      new THREE.MeshLambertMaterial({ color: 0xb6b9b0 })
    );
    ground.rotation.x = -Math.PI / 2;
    cityGroup.add(ground);

    // 2. Parks (real OSM polygons)
    const parkMat = new THREE.MeshLambertMaterial({ color: 0x62ab56 });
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
      for (let k = 0; k < 7; k++) {
        treeSeeds.push({ x: cx + rand(-28, 28), z: cz + rand(-28, 28) });
      }
    }

    // Also line Nurzhol Boulevard (between Khan Shatyr and Ak Orda) with decorative boulevard trees!
    for (let t = 0; t <= 1; t += 0.03) {
      const bx = -440 + t * 700;
      const bz = -112 + t * 176;
      treeSeeds.push({ x: bx + rand(-6, 6), z: bz + 15 + rand(-3, 3) });
      treeSeeds.push({ x: bx + rand(-6, 6), z: bz - 15 + rand(-3, 3) });
    }

    // 3. Water: Yesil/Ishim River ribbons + water polygons
    const waterMat = new THREE.MeshLambertMaterial({ color: 0x238ec7, side: THREE.DoubleSide });
    const rPos = [];
    function pushRibbon(ptsFlat, width, y, outArr) {
      const hw = width / 2;
      for (let i = 0; i < ptsFlat.length - 2; i += 2) {
        const ax = ptsFlat[i], az = ptsFlat[i + 1];
        const bx = ptsFlat[i + 2], bz = ptsFlat[i + 3];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) continue;
        const nx = (-dz / len) * hw, nz = (dx / len) * hw;
        outArr.push(
          ax - nx, y, az - nz,  bx + nx, y, bz + nz,  bx - nx, y, bz - nz,
          ax - nx, y, az - nz,  ax + nx, y, az + nz,  bx + nx, y, bz + nz
        );
      }
    }
    for (const riv of MAP.rivers) pushRibbon(riv, 28, 0.07, rPos);
    if (rPos.length) {
      const rg = new THREE.BufferGeometry();
      rg.setAttribute("position", new THREE.Float32BufferAttribute(rPos, 3));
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

    // 4. Real OSM Roads (1 single merged BufferGeometry!)
    const roadPos = [];
    const ROAD_W = { 1: 5.8, 2: 4.2, 3: 3.1, 4: 2.3 };
    for (const [rank, ptsFlat] of MAP.roads) {
      pushRibbon(ptsFlat, ROAD_W[rank] || 2.5, 0.12 + (5 - rank) * 0.004, roadPos);
    }
    if (roadPos.length) {
      const roadGeo = new THREE.BufferGeometry();
      roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPos, 3));
      roadGeo.computeVertexNormals();
      cityGroup.add(new THREE.Mesh(roadGeo, new THREE.MeshLambertMaterial({ color: 0x3f4650, side: THREE.DoubleSide })));
    }

    // 5. Real OSM Buildings (780 buildings merged into 1 single BufferGeometry mesh!)
    const bPos = [];
    const bNorm = [];
    const bCol = [];

    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, r, g, b) {
      bPos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      for (let k = 0; k < 6; k++) { bNorm.push(nx, ny, nz); bCol.push(r, g, b); }
    }

    for (const b of MAP.buildings) {
      const [cx, cz, w, d, ang, h, cidx] = b;
      addObbCollider(cx, cz, w, d, ang, h);

      const ca = Math.cos(ang), sa = Math.sin(ang);
      const hw = w / 2, hd = d / 2;
      // 4 rotated corners
      const c0x = cx + (-hw * ca - (-hd) * sa), c0z = cz + (-hw * sa + (-hd) * ca);
      const c1x = cx + ( hw * ca - (-hd) * sa), c1z = cz + ( hw * sa + (-hd) * ca);
      const c2x = cx + ( hw * ca - ( hd) * sa), c2z = cz + ( hw * sa + ( hd) * ca);
      const c3x = cx + (-hw * ca - ( hd) * sa), c3z = cz + (-hw * sa + ( hd) * ca);

      const base = ASTANA_PALETTE[cidx % ASTANA_PALETTE.length];
      // Slight directional tint for crisp urban 3D look
      const r1 = base.r * 0.96, g1 = base.g * 0.96, b1 = base.b * 0.96;
      const r2 = base.r * 0.84, g2 = base.g * 0.84, b2 = base.b * 0.86;
      const rTop = Math.min(1, base.r * 1.04), gTop = Math.min(1, base.g * 1.04), bTop = Math.min(1, base.b * 1.04);

      // 4 side walls
      pushQuad(c0x, 0, c0z, c1x, 0, c1z, c1x, h, c1z, c0x, h, c0z, sa, 0, -ca, r1, g1, b1);
      pushQuad(c1x, 0, c1z, c2x, 0, c2z, c2x, h, c2z, c1x, h, c1z, ca, 0, sa, r2, g2, b2);
      pushQuad(c2x, 0, c2z, c3x, 0, c3z, c3x, h, c3z, c2x, h, c2z, -sa, 0, ca, r1, g1, b1);
      pushQuad(c3x, 0, c3z, c0x, 0, c0z, c0x, h, c0z, c3x, h, c3z, -ca, 0, -sa, r2, g2, b2);
      // Roof
      pushQuad(c0x, h, c0z, c1x, h, c1z, c2x, h, c2z, c3x, h, c3z, 0, 1, 0, rTop, gTop, bTop);
    }

    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    bGeo.setAttribute("normal", new THREE.Float32BufferAttribute(bNorm, 3));
    bGeo.setAttribute("color", new THREE.Float32BufferAttribute(bCol, 3));
    cityGroup.add(new THREE.Mesh(bGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

    // 6. Custom Recognizable Astana Landmarks at Real OSM Coordinates!
    buildAstanaLandmarks();

    // 7. Instanced Trees in parks & along Nurzhol Boulevard (2 draw calls!)
    const validTrees = treeSeeds.filter(t => !pointInsideAnyBuilding(t.x, t.z, 2.5)).slice(0, 220);
    if (validTrees.length) {
      const trunks = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.28, 0.4, 2.4, 5),
        new THREE.MeshLambertMaterial({ color: 0x6e4b30 }),
        validTrees.length
      );
      const crowns = new THREE.InstancedMesh(
        new THREE.ConeGeometry(2.0, 4.4, 6),
        new THREE.MeshLambertMaterial({ color: 0x358c45, flatShading: true }),
        validTrees.length
      );
      const dummy = new THREE.Object3D();
      validTrees.forEach((t, i) => {
        const s = rand(0.85, 1.3);
        dummy.position.set(t.x, 1.2 * s, t.z);
        dummy.scale.set(s, s, s);
        dummy.rotation.set(0, rand(0, 6.28), 0);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(t.x, 3.8 * s, t.z);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
      });
      cityGroup.add(trunks, crowns);
    }
  }

  function buildAstanaLandmarks() {
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf7f9fc });
    const goldMat = new THREE.MeshPhongMaterial({ color: 0xffcc33, emissive: 0x553800, shininess: 85 });
    const blueDomeMat = new THREE.MeshLambertMaterial({ color: 0x2b96e0 });
    const tentMat = new THREE.MeshLambertMaterial({ color: 0xe3f4fc, transparent: true, opacity: 0.92 });
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x55bce8 });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xd8d2c5 });

    for (const lm of MAP.landmarks) {
      const g = new THREE.Group();
      g.position.set(lm.x, 0, lm.z);

      if (lm.id === "baiterek") {
        // Ceremonial pedestal
        const ped = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 12), stoneMat);
        ped.position.y = 0.8;
        g.add(ped);
        // Central white shaft
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 29, 10), whiteMat);
        shaft.position.y = 15.5;
        g.add(shaft);
        // 8 iconic white flaring ribs forming the "tree of life" crown
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 31, 5), whiteMat);
          rib.position.set(Math.cos(a) * 3.1, 16.5, Math.sin(a) * 3.1);
          rib.rotation.z = -Math.cos(a) * 0.14;
          rib.rotation.x = Math.sin(a) * 0.14;
          g.add(rib);
        }
        // Flared nest collar under the golden orb
        const nest = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 3.0, 5.5, 12, 1, true), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
        nest.position.y = 30.5;
        g.add(nest);
        // Iconic Golden Sphere!
        const orb = new THREE.Mesh(new THREE.SphereGeometry(5.6, 16, 12), goldMat);
        orb.position.y = 34.5;
        g.add(orb);
        addObbCollider(lm.x, lm.z, 12, 12, 0, 38);
      } else if (lm.id === "khan_shatyr") {
        // Elliptical base
        const base = new THREE.Mesh(new THREE.CylinderGeometry(24, 26, 4.2, 18), stoneMat);
        base.position.y = 2.1;
        g.add(base);
        // Iconic tilted translucent tent cone!
        const tent = new THREE.Mesh(new THREE.ConeGeometry(23, 34, 18), tentMat);
        tent.position.set(3.5, 20.5, 0);
        tent.rotation.z = -0.22;
        g.add(tent);
        // Accent ribs & spire
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.5, 9, 6), whiteMat);
        spire.position.set(7.4, 39, 0);
        spire.rotation.z = -0.22;
        g.add(spire);
        addObbCollider(lm.x, lm.z, 42, 42, 0, 36);
      } else if (lm.id === "ak_orda") {
        // Grand white palace body
        const body = new THREE.Mesh(new THREE.BoxGeometry(24, 11.5, 16), whiteMat);
        body.position.y = 5.75;
        g.add(body);
        // Colonnade portico
        for (let i = -3; i <= 3; i++) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 10.5, 6), whiteMat);
          col.position.set(i * 3.1, 5.25, 8.6);
          g.add(col);
        }
        // Drum + Signature Blue Dome + Golden Spire
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.2, 3.8, 14), whiteMat);
        drum.position.y = 13.4;
        g.add(drum);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(5.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), blueDomeMat);
        dome.position.y = 15.2;
        g.add(dome);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.55, 8.5, 6), goldMat);
        spire.position.y = 24.5;
        g.add(spire);
        addObbCollider(lm.x, lm.z, 25, 18, 0, 26);
      } else if (lm.id === "pyramid") {
        // Palace of Peace and Reconciliation (4-sided pyramid)
        const pyr = new THREE.Mesh(new THREE.ConeGeometry(20, 22, 4), stoneMat);
        pyr.rotation.y = Math.PI / 4;
        pyr.position.y = 11;
        g.add(pyr);
        const apex = new THREE.Mesh(new THREE.ConeGeometry(6.8, 7.6, 4), glassMat);
        apex.rotation.y = Math.PI / 4;
        apex.position.y = 18.4;
        g.add(apex);
        addObbCollider(lm.x, lm.z, 28, 28, 0, 22);
      }

      cityGroup.add(g);
    }
  }

  // --- Pre-render Static Astana Minimap ---
  const miniBase = document.createElement("canvas");
  miniBase.width = 124;
  miniBase.height = 124;
  const mbctx = miniBase.getContext("2d");

  const MAP_W = BOUNDS.maxX - BOUNDS.minX;
  const MAP_H = BOUNDS.maxZ - BOUNDS.minZ;
  const MAP_SPAN = Math.max(MAP_W, MAP_H);
  const MAP_CX = (BOUNDS.minX + BOUNDS.maxX) / 2;
  const MAP_CZ = (BOUNDS.minZ + BOUNDS.maxZ) / 2;

  function toMiniX(x) { return ((x - MAP_CX) / MAP_SPAN + 0.5) * 124; }
  function toMiniZ(z) { return ((z - MAP_CZ) / MAP_SPAN + 0.5) * 124; }

  function prerenderMinimap() {
    mbctx.fillStyle = "#1c2d3b";
    mbctx.fillRect(0, 0, 124, 124);

    // Parks
    mbctx.fillStyle = "rgba(86, 170, 88, 0.45)";
    for (const p of MAP.parks) {
      if (p.length < 6) continue;
      mbctx.beginPath();
      mbctx.moveTo(toMiniX(p[0]), toMiniZ(p[1]));
      for (let i = 2; i < p.length; i += 2) mbctx.lineTo(toMiniX(p[i]), toMiniZ(p[i + 1]));
      mbctx.closePath();
      mbctx.fill();
    }

    // Yesil River
    mbctx.strokeStyle = "#32a2db";
    mbctx.lineWidth = 3.2;
    for (const riv of MAP.rivers) {
      mbctx.beginPath();
      mbctx.moveTo(toMiniX(riv[0]), toMiniZ(riv[1]));
      for (let i = 2; i < riv.length; i += 2) mbctx.lineTo(toMiniX(riv[i]), toMiniZ(riv[i + 1]));
      mbctx.stroke();
    }

    // Roads
    mbctx.strokeStyle = "rgba(210, 224, 236, 0.42)";
    for (const [rank, pts] of MAP.roads) {
      mbctx.lineWidth = rank === 1 ? 1.4 : 0.7;
      mbctx.beginPath();
      mbctx.moveTo(toMiniX(pts[0]), toMiniZ(pts[1]));
      for (let i = 2; i < pts.length; i += 2) mbctx.lineTo(toMiniX(pts[i]), toMiniZ(pts[i + 1]));
      mbctx.stroke();
    }

    // Buildings
    mbctx.fillStyle = "rgba(235, 226, 205, 0.65)";
    for (const b of MAP.buildings) {
      const mx = toMiniX(b[0]), mz = toMiniZ(b[1]);
      mbctx.fillRect(mx - 0.8, mz - 0.8, 1.8, 1.8);
    }

    // Landmarks gold dots
    mbctx.fillStyle = "#ffd166";
    for (const lm of MAP.landmarks) {
      mbctx.beginPath();
      mbctx.arc(toMiniX(lm.x), toMiniZ(lm.z), 2.5, 0, Math.PI * 2);
      mbctx.fill();
    }
  }

  // --- Plane, Zone, Humanoid, Loot ---
  let planeGroup = null, propL = null, propR = null;
  function createPlaneMesh() {
    const g = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf4f8fc });
    const blue = new THREE.MeshLambertMaterial({ color: 0x3596e8 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x223344 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.0, 16), white));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.0, 13), blue));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4.0, 6), white);
    nose.rotation.x = Math.PI / 2; nose.position.z = 9.8; g.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 4.0), white);
    wing.position.set(0, 0.5, 1.2); g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.45, 2.2), blue);
    tail.position.set(0, 1.0, -7.0); g.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.5, 2.8), blue);
    fin.position.set(0, 2.9, -7.0); g.add(fin);
    propL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.2), dark);
    propL.position.set(-5.6, 0.2, 3.6);
    propR = propL.clone(); propR.position.x = 5.6;
    g.add(propL, propR);
    return g;
  }

  let zoneWallMesh = null, zoneRingMesh = null;
  function createZoneMeshes() {
    zoneWallMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 130, 56, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x1b7cff, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
    );
    zoneRingMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1.8, 56, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7ce0ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    dynamicGroup.add(zoneWallMesh, zoneRingMesh);
  }

  function createHumanoidMesh(colorHex, isPlayer) {
    const root = new THREE.Group();
    const outfitMat = new THREE.MeshLambertMaterial({ color: colorHex });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x2c3c47 });
    const legL = new THREE.Mesh(geoBox, pantsMat); legL.scale.set(0.34, 0.82, 0.34); legL.position.set(-0.21, 0.41, 0);
    const legR = new THREE.Mesh(geoBox, pantsMat); legR.scale.set(0.34, 0.82, 0.34); legR.position.set(0.21, 0.41, 0);
    const torso = new THREE.Mesh(geoBox, outfitMat); torso.scale.set(0.8, 0.9, 0.46); torso.position.set(0, 1.24, 0);
    const pack = new THREE.Mesh(geoBox, matPack); pack.scale.set(0.54, 0.65, 0.28); pack.position.set(0, 1.26, -0.34);
    const vest = new THREE.Mesh(geoBox, matArmor); vest.scale.set(0.86, 0.72, 0.52); vest.position.set(0, 1.26, 0); vest.visible = false;
    const head = new THREE.Mesh(geoBox, matSkin); head.scale.set(0.54, 0.54, 0.54); head.position.set(0, 1.98, 0);
    const eyeL = new THREE.Mesh(geoBox, matDark); eyeL.scale.set(0.08, 0.08, 0.05); eyeL.position.set(-0.12, 2.02, 0.28);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.12;
    const cap = new THREE.Mesh(geoBox, isPlayer ? matWhite : outfitMat); cap.scale.set(0.58, 0.22, 0.6); cap.position.set(0, 2.3, 0.02);
    const helmet = new THREE.Mesh(geoSphere, matArmor); helmet.scale.set(0.38, 0.3, 0.38); helmet.position.set(0, 2.24, 0); helmet.visible = false;
    const armL = new THREE.Mesh(geoBox, outfitMat); armL.scale.set(0.25, 0.74, 0.25); armL.position.set(-0.54, 1.26, 0.05);
    const armR = new THREE.Group(); armR.position.set(0.52, 1.44, 0.1);
    const armRM = new THREE.Mesh(geoBox, outfitMat); armRM.scale.set(0.25, 0.7, 0.25); armRM.position.set(0, -0.15, 0.22); armRM.rotation.x = Math.PI / 2.3;
    armR.add(armRM);
    const gunMesh = new THREE.Mesh(geoBox, matDark); gunMesh.scale.set(0.15, 0.17, 0.8); gunMesh.position.set(0, -0.1, 0.65);
    armR.add(gunMesh);

    const chute = new THREE.Group(); chute.position.set(0, 2.5, 0);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), matChuteOrange);
    dome.position.y = 1.7; chute.add(dome);
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(2.84, 12, 8, 0, Math.PI * 0.45, 0, Math.PI * 0.52), matChuteRed);
    stripe.position.y = 1.7; chute.add(stripe);
    const strGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.7, 4);
    for (const sx of [-1.5, 1.5]) for (const sz of [-1.0, 1.0]) {
      const s = new THREE.Mesh(strGeo, matWhite);
      s.position.set(sx * 0.55, 0.88, sz * 0.55); s.rotation.z = sx > 0 ? 0.42 : -0.42; s.rotation.x = sz > 0 ? -0.3 : 0.3;
      chute.add(s);
    }
    chute.visible = false;
    root.add(legL, legR, torso, pack, vest, head, eyeL, eyeR, cap, helmet, armL, armR, chute);
    return { root, legL, legR, armL, armR, gunMesh, vest, helmet, cap, chute, outfitMat };
  }

  let lootItems = [], fighters = [], player = null, bullets = [], particles = [], feedItems = [], minimapBlips = [], floatLabels = [], landmarkTags = [];
  let lootUid = 1;

  function spawnLoot(x, z, type) {
    const g = new THREE.Group();
    g.position.set(x, 0.72, z);
    let ringColor = 0xffffff;
    if (type === "medkit") {
      ringColor = 0x56d985;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.95), matWhite);
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.18), new THREE.MeshLambertMaterial({ color: 0x2bb673 }));
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.55), new THREE.MeshLambertMaterial({ color: 0x2bb673 }));
      g.add(box, c1, c2);
    } else if (type === "armor") {
      ringColor = 0x3fa9f5;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.82, 0.58), matArmor));
    } else if (type === "ammo") {
      ringColor = 0xffd166;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.68), new THREE.MeshLambertMaterial({ color: 0xf2b84b })));
    } else {
      const w = WEAPONS[type];
      ringColor = w.color;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, w.len * 1.35), new THREE.MeshLambertMaterial({ color: w.color })));
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.92, 16),
      new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.58; g.add(ring);
    dynamicGroup.add(g);
    lootItems.push({ id: lootUid++, x, z, baseY: 0.72, type, mesh: g, bob: rand(0, 6.28) });
  }

  // --- Match State ---
  let state = "menu", matchTime = 0, lastTs = 0, camYaw = 0, camPitch = 0.25, nearbySwappableLoot = null;
  let planeState = { x: 0, z: 0, sx: -520, sz: -140, ex: 580, ez: 150, yaw: 0, progress: 0, duration: 15 };
  const ZONE_PHASES = [
    { wait: 18, shrink: 18, r: 320, dps: 4 },
    { wait: 16, shrink: 16, r: 190, dps: 6 },
    { wait: 14, shrink: 15, r: 95, dps: 9 },
    { wait: 12, shrink: 12, r: 32, dps: 12 },
    { wait: 10, shrink: 12, r: 0, dps: 16 },
  ];
  let zone = { x: 0, z: 0, r: 540, startX: 0, startZ: 0, startR: 540, nextX: 0, nextZ: 0, nextR: 320, phase: 0, mode: "wait", timer: 18, phaseDur: 18, dps: 4, tickAccum: 0 };

  function makeWeaponSlot(wId) { const def = WEAPONS[wId]; return { id: wId, ammo: def.magSize, reserve: def.magSize * 2 }; }
  function getActiveWeapon(f) { return f.weapons[f.activeSlot] || f.weapons[0]; }
  function updateFighterVisuals(f) {
    const s = getActiveWeapon(f);
    if (s) f.rig.gunMesh.scale.z = WEAPONS[s.id].len;
    f.rig.vest.visible = f.armor > 0;
    f.rig.helmet.visible = f.armor > 0;
    f.rig.cap.visible = f.armor <= 0;
    f.rig.outfitMat.color.setHex(f.hitFlash > 0 ? 0xffffff : f.colorHex);
  }

  function createFighter(id, name, isPlayer, x, z, colorHex) {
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
    return {
      id, name, isPlayer, x, y: 0, z, vy: 0, yaw: 0,
      hp: MAX_HP, maxHp: MAX_HP, armor: 0, maxArmor: MAX_ARMOR,
      alive: true, landed: false, onGround: true,
      dropDelay: isPlayer ? 0 : rand(0.5, 8.0),
      weapons: [makeWeaponSlot("pistol"), null], activeSlot: 0,
      fireCd: 0, reloading: 0, medkits: isPlayer ? 1 : randInt(0, 1),
      kills: 0, hitFlash: 0, walkPhase: 0, colorHex, rig, hpBarEl,
      aiGoalX: x, aiGoalZ: z, aiThinkT: rand(0.2, 1.0), aiStrafe: Math.random() < 0.5 ? -1 : 1,
    };
  }

  function findOpenStreetSpot(nearX, nearZ, spread) {
    for (let i = 0; i < 20; i++) {
      const x = clamp(nearX + rand(-spread, spread), BOUNDS.minX + 30, BOUNDS.maxX - 30);
      const z = clamp(nearZ + rand(-spread, spread), BOUNDS.minZ + 30, BOUNDS.maxZ - 30);
      if (!pointInsideAnyBuilding(x, z, 2.5)) return { x, z };
    }
    return { x: 0, z: 22 };
  }

  function startMatch() {
    Sound.ensure();
    while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
    worldLabels.innerHTML = "";
    killFeedEl.innerHTML = "";
    lootItems = []; fighters = []; bullets = []; particles = []; feedItems = []; minimapBlips = []; floatLabels = []; landmarkTags = [];
    matchTime = 0; nearbySwappableLoot = null;

    // Floating 3D landmark tags
    for (const lm of MAP.landmarks) {
      const el = document.createElement("div");
      el.className = "landmark-tag hidden";
      el.textContent = lm.name;
      worldLabels.appendChild(el);
      landmarkTags.push({ lm, el });
    }

    // Loot near landmarks + along real roads
    const types = ["rifle", "shotgun", "pistol", "ammo", "ammo", "medkit", "medkit", "armor"];
    for (const lm of MAP.landmarks) {
      for (let k = 0; k < 5; k++) {
        const sp = findOpenStreetSpot(lm.x, lm.z, 38);
        spawnLoot(sp.x, sp.z, types[k % types.length]);
      }
    }
    for (let i = 0; i < 85; i++) {
      const r = MAP.roads[randInt(0, MAP.roads.length - 1)][1];
      const idx = randInt(0, Math.floor(r.length / 2) - 1) * 2;
      const sp = findOpenStreetSpot(r[idx], r[idx + 1], 10);
      spawnLoot(sp.x, sp.z, types[i % types.length]);
    }

    // Plane route along Astana's Left Bank central axis (Khan Shatyr -> Baiterek -> Ak Orda -> Pyramid)
    const rev = Math.random() < 0.5;
    planeState.sx = rev ? 540 : -520;
    planeState.sz = rev ? 130 : -130;
    planeState.ex = rev ? -520 : 540;
    planeState.ez = rev ? -130 : 130;
    planeState.x = planeState.sx; planeState.z = planeState.sz;
    planeState.yaw = Math.atan2(planeState.ex - planeState.sx, planeState.ez - planeState.sz);
    planeState.progress = 0;

    planeGroup = createPlaneMesh();
    planeGroup.position.set(planeState.x, 110, planeState.z);
    planeGroup.rotation.y = planeState.yaw;
    dynamicGroup.add(planeGroup);

    createZoneMeshes();

    // Safe Zone centered on Left Bank (near Baiterek / Nurzhol Blvd)
    const anchor = MAP.landmarks[randInt(0, 2)];
    zone = {
      x: 30, z: 0, r: 540, startX: 30, startZ: 0, startR: 540,
      nextX: anchor.x + rand(-40, 40), nextZ: anchor.z + rand(-40, 40), nextR: ZONE_PHASES[0].r,
      phase: 0, mode: "wait", timer: ZONE_PHASES[0].wait, phaseDur: ZONE_PHASES[0].wait,
      dps: ZONE_PHASES[0].dps, tickAccum: 0,
    };

    player = createFighter(0, "Ты", true, planeState.x, planeState.z, 0x38d984);
    player.rig.root.visible = false;
    fighters.push(player);
    for (let i = 1; i < TOTAL_FIGHTERS; i++) {
      const bot = createFighter(i, "Бот-" + i, false, planeState.x, planeState.z, BOT_COLORS[(i - 1) % BOT_COLORS.length]);
      bot.rig.root.visible = false;
      fighters.push(bot);
    }

    camYaw = planeState.yaw; camPitch = 0.28;
    state = "plane";
    startScreen.classList.add("hidden");
    endScreen.classList.add("hidden");
    hud.classList.remove("hidden");
    lookLayer.classList.remove("hidden");
    dropBanner.classList.remove("hidden");
    jumpPlaneBtn.classList.remove("hidden");
    crosshair.classList.add("hidden");
    leftStickZone.classList.add("hidden");
    statusBarEl.classList.add("hidden");
    controlsRight.classList.add("hidden");
    zoneWarning.classList.add("hidden");
    zoneVignette.classList.add("hidden");
    syncHud();
  }

  function triggerJump() {
    if (state !== "plane") return;
    state = "parachute";
    player.x = clamp(planeState.x, BOUNDS.minX + 30, BOUNDS.maxX - 30);
    player.z = clamp(planeState.z, BOUNDS.minZ + 30, BOUNDS.maxZ - 30);
    player.y = 96;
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
    player.y = 0; player.vy = 0; player.onGround = true;
    if (pointInsideAnyBuilding(player.x, player.z, CHAR_RADIUS)) {
      const sp = findOpenStreetSpot(player.x, player.z, 26);
      player.x = sp.x; player.z = sp.z;
    }
    resolveCollisions(player);
    dropBanner.classList.add("hidden");
    crosshair.classList.remove("hidden");
    leftStickZone.classList.remove("hidden");
    statusBarEl.classList.remove("hidden");
    controlsRight.classList.remove("hidden");
    spawnPuff3D(player.x, 0.6, player.z, 0xe8fff0, 8);
    syncHud();
  }

  // --- OBB Collisions ---
  function resolveCollisions(ent) {
    ent.x = clamp(ent.x, BOUNDS.minX + 12, BOUNDS.maxX - 12);
    ent.z = clamp(ent.z, BOUNDS.minZ + 12, BOUNDS.maxZ - 12);
    const near = queryColliders(ent.x, ent.z);
    for (const c of near) {
      const dx = ent.x - c.cx, dz = ent.z - c.cz;
      const lx = dx * c.ca - dz * c.sa;
      const lz = dx * c.sa + dz * c.ca;
      const cx = clamp(lx, -c.hx, c.hx);
      const cz = clamp(lz, -c.hz, c.hz);
      const px = lx - cx, pz = lz - cz;
      const d2 = px * px + pz * pz;
      if (d2 < CHAR_RADIUS * CHAR_RADIUS) {
        let nx = 0, nz = 0, push = 0;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          nx = px / d; nz = pz / d; push = CHAR_RADIUS - d;
        } else {
          // Inside box: push out along nearest face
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
    const near = queryColliders(x, z);
    for (const c of near) {
      if (y > c.h) continue;
      const dx = x - c.cx, dz = z - c.cz;
      const lx = dx * c.ca - dz * c.sa;
      const lz = dx * c.sa + dz * c.ca;
      if (Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz) return true;
    }
    return false;
  }

  // --- Combat, Loot, Damage ---
  function fireWeapon(f, aimDir) {
    if (!f.alive || !f.landed || f.fireCd > 0 || f.reloading > 0) return;
    const slot = getActiveWeapon(f);
    if (!slot) return;
    const def = WEAPONS[slot.id];
    if (slot.ammo <= 0) { startReload(f); return; }
    slot.ammo--; f.fireCd = def.fireRate;

    const dir = aimDir ? aimDir.clone().normalize() : new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    const sx = f.x + Math.sin(f.yaw) * 1.0, sy = f.y + 1.45, sz = f.z + Math.cos(f.yaw) * 1.0;
    const bMat = new THREE.MeshBasicMaterial({ color: def.color });
    for (let i = 0; i < def.pellets; i++) {
      const v = new THREE.Vector3(dir.x + rand(-def.spread, def.spread), dir.y + rand(-def.spread * 0.5, def.spread * 0.5), dir.z + rand(-def.spread, def.spread)).normalize().multiplyScalar(def.speed);
      const m = new THREE.Mesh(geoBullet, bMat);
      m.position.set(sx, sy, sz);
      dynamicGroup.add(m);
      bullets.push({ x: sx, y: sy, z: sz, vx: v.x, vy: v.y, vz: v.z, ownerId: f.id, damage: def.damage, traveled: 0, maxRange: def.range, mesh: m });
    }
    spawnPuff3D(sx, sy, sz, 0xfff3a6, 2);
    if (f.isPlayer) Sound.shoot(slot.id);
    else if (dist2D2(f.x, f.z, player.x, player.z) < 160 * 160) minimapBlips.push({ x: f.x, z: f.z, life: 1.5 });
    if (slot.ammo === 0 && slot.reserve > 0) startReload(f);
  }

  function startReload(f) {
    const s = getActiveWeapon(f);
    if (!s || f.reloading > 0) return;
    const def = WEAPONS[s.id];
    if (s.ammo >= def.magSize || s.reserve <= 0) return;
    f.reloading = def.reloadTime;
    if (f.isPlayer) Sound.reload();
  }

  function useMedkit(f) {
    if (!f.alive || f.medkits <= 0 || f.hp >= f.maxHp) return;
    f.medkits--; f.hp = Math.min(f.maxHp, f.hp + 45);
    spawnPuff3D(f.x, f.y + 1.3, f.z, 0x69f09c, 8);
    if (f.isPlayer) { Sound.heal(); spawnFloatLabel(f.x, f.y + 2.6, f.z, "+45 Жизни", "#69f09c"); }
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
      if (f.armor >= MAX_ARMOR) return false;
      f.armor = Math.min(MAX_ARMOR, f.armor + 35); updateFighterVisuals(f);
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
    let dmg = amount;
    if (!isZone && target.armor > 0) { const ab = Math.min(target.armor, dmg * 0.5); target.armor -= ab; dmg -= ab; }
    target.hp -= dmg; target.hitFlash = 0.14; updateFighterVisuals(target);
    if (!isZone && (target.isPlayer || attackerId === player.id)) {
      spawnFloatLabel(target.x, target.y + 2.6, target.z, "-" + Math.round(amount), target.isPlayer ? "#ff7b7b" : "#fff1a8");
      if (attackerId === player.id) Sound.hit();
    }
    if (target.hp <= 0) { target.hp = 0; eliminateFighter(target, attackerId, isZone); }
  }

  function eliminateFighter(target, attackerId, isZone) {
    if (!target.alive) return;
    target.alive = false; target.rig.root.visible = false;
    if (target.hpBarEl) target.hpBarEl.classList.add("hidden");
    spawnPuff3D(target.x, target.y + 1.2, target.z, 0xffffff, 10);
    spawnPuff3D(target.x, target.y + 1.3, target.z, 0xffd166, 7);
    const dropW = target.weapons[1] ? target.weapons[1].id : target.weapons[0].id;
    spawnLoot(target.x - 1, target.z, dropW);
    spawnLoot(target.x + 1, target.z, Math.random() < 0.5 ? "medkit" : "ammo");

    const att = fighters.find(f => f.id === attackerId);
    if (att && att.id !== target.id) {
      att.kills++; addFeed(att.name + " выбил " + target.name);
      if (att.isPlayer) Sound.pop();
    } else if (isZone) addFeed(target.name + " не успел в зону");
    else addFeed(target.name + " выбыл");

    const alive = fighters.filter(f => f.alive);
    if (target.isPlayer) endMatch(false, alive.length + 1);
    else if (alive.length === 1 && alive[0].isPlayer) endMatch(true, 1);
  }

  function endMatch(won, place) {
    state = won ? "win" : "lose";
    dropBanner.classList.add("hidden"); zoneWarning.classList.add("hidden"); crosshair.classList.add("hidden");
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
      endBadgeEl.textContent = "МЕСТО #" + place + " ИЗ " + TOTAL_FIGHTERS; endBadgeEl.classList.add("lose");
      endTitleEl.textContent = "Хорошая попытка!";
      endSubtitleEl.textContent = "Попробуй ещё раз — в следующий раз победишь!";
    }
  }

  function spawnPuff3D(x, y, z, colorHex, count) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    for (let i = 0; i < count; i++) {
      if (particles.length > 80) break;
      const m = new THREE.Mesh(geoSphere, mat);
      const s = rand(0.28, 0.58); m.scale.set(s, s, s); m.position.set(x, y, z);
      dynamicGroup.add(m);
      particles.push({ mesh: m, vx: rand(-5, 5), vy: rand(1.5, 6), vz: rand(-5, 5), life: rand(0.3, 0.55), maxLife: 0.55 });
    }
  }

  function spawnFloatLabel(x, y, z, text, color) {
    if (floatLabels.length > 14) { floatLabels.shift().el.remove(); }
    const el = document.createElement("div"); el.className = "float-dmg"; el.textContent = text; el.style.color = color;
    worldLabels.appendChild(el);
    floatLabels.push({ x, y, z, el, life: 0.85, maxLife: 0.85 });
  }

  function addFeed(text) {
    feedItems.unshift({ text, life: 5.5 });
    if (feedItems.length > 4) feedItems.pop();
    killFeedEl.innerHTML = feedItems.map(i => '<div class="feed-item">' + i.text + '</div>').join("");
  }

  // --- Bot AI ---
  function updateBot(bot, dt) {
    if (!bot.alive) return;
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

    if (bot.hp < 55 && bot.medkits > 0) useMedkit(bot);
    for (let i = lootItems.length - 1; i >= 0; i--) {
      if (dist2D2(bot.x, bot.z, lootItems[i].x, lootItems[i].z) < 2.6 * 2.6) pickupItem(bot, lootItems[i], i, false);
    }

    let enemy = null, bestD2 = 75 * 75;
    for (const o of fighters) {
      if (o.id === bot.id || !o.alive || !o.landed) continue;
      const d2 = dist2D2(bot.x, bot.z, o.x, o.z);
      if (d2 < bestD2) { bestD2 = d2; enemy = o; }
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

    const speed = 13.5;
    let moved = false;
    if (enemy && !outOfZone) {
      const toE = Math.atan2(enemy.x - bot.x, enemy.z - bot.z);
      bot.yaw = toE + rand(-0.08, 0.08);
      const d = Math.sqrt(bestD2);
      let moveA = toE + (Math.PI / 2) * bot.aiStrafe;
      if (d > 34) moveA = toE; else if (d < 14) moveA = toE + Math.PI;
      bot.x += Math.sin(moveA) * speed * 0.85 * dt;
      bot.z += Math.cos(moveA) * speed * 0.85 * dt;
      moved = true;
      if (bot.fireCd <= 0 && Math.random() < 0.65) {
        const aim = new THREE.Vector3(enemy.x - bot.x + rand(-1.6, 1.6), 0, enemy.z - bot.z + rand(-1.6, 1.6)).normalize();
        fireWeapon(bot, aim); bot.fireCd += 0.3;
      }
    } else {
      const dx = bot.aiGoalX - bot.x, dz = bot.aiGoalZ - bot.z, d = Math.hypot(dx, dz);
      if (d > 2) { bot.yaw = Math.atan2(dx, dz); bot.x += (dx / d) * speed * dt; bot.z += (dz / d) * speed * dt; moved = true; }
    }
    resolveCollisions(bot);
    animateHumanoid(bot, moved ? 1 : 0, dt);
    bot.rig.root.position.set(bot.x, bot.y, bot.z);
    bot.rig.root.rotation.y = bot.yaw;
  }

  function animateHumanoid(f, moveAmt, dt) {
    if (moveAmt > 0.05) {
      f.walkPhase += dt * 12 * moveAmt;
      const sw = Math.sin(f.walkPhase) * 0.65;
      f.rig.legL.rotation.x = sw; f.rig.legR.rotation.x = -sw; f.rig.armL.rotation.x = -sw * 0.6;
    } else {
      f.rig.legL.rotation.x *= 0.8; f.rig.legR.rotation.x *= 0.8; f.rig.armL.rotation.x *= 0.8;
    }
  }

  // --- Controls ---
  const stick = { active: false, id: null, bx: 88, by: 330, dx: 0, dy: 0, maxR: 42 };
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
    if (state === "playing" && player && player.alive && player.onGround) {
      player.vy = JUMP_VEL; player.onGround = false; Sound.jump();
    }
  }

  function getCameraAimDir() {
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); return dir;
  }

  // --- Zone Update ---
  function updateZone(dt) {
    if (state !== "playing" && state !== "parachute") return;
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
        zone.timer = p.shrink; zone.phaseDur = p.shrink; zone.dps = p.dps;
      } else {
        zone.x = zone.nextX; zone.z = zone.nextZ; zone.r = zone.nextR;
        zone.phase = Math.min(zone.phase + 1, ZONE_PHASES.length - 1);
        const p = ZONE_PHASES[zone.phase];
        zone.mode = "wait"; zone.timer = p.wait; zone.phaseDur = p.wait; zone.dps = p.dps;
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
    if (state === "menu") {
      const t = performance.now() * 0.0002;
      camera.position.set(Math.cos(t) * 78, 42, Math.sin(t) * 78);
      camera.lookAt(0, 18, 0); // orbit around Baiterek!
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
      dropBannerText.textContent = "Спуск на парашюте • рядом: " + nearestLandmarkName(player.x, player.z);

      camera.position.set(player.x - Math.sin(camYaw) * 14, player.y + 9, player.z - Math.cos(camYaw) * 14);
      camera.lookAt(player.x, player.y + 1.5, player.z);
      if (player.y <= 0) finishLanding();
    } else if (state === "playing") {
      updatePlayer(dt);
      updateThirdPersonCamera();
    }

    for (const f of fighters) {
      if (!f.alive) continue;
      if (f.fireCd > 0) f.fireCd -= dt;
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
        if (dist2D2(b.x, b.z, f.x, f.z) <= 1.15 * 1.15 && b.y >= f.y && b.y <= f.y + 2.6) {
          applyDamage(f, b.damage, b.ownerId, false);
          spawnPuff3D(b.x, b.y, b.z, 0xfff3a6, 3);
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
    const speed = 22.0; // crisp arcade sprint across Astana avenues!
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    const rgtX = -Math.cos(camYaw), rgtZ = Math.sin(camYaw);
    player.x += (fwdX * (-mv.y) + rgtX * mv.x) * speed * dt;
    player.z += (fwdZ * (-mv.y) + rgtZ * mv.x) * speed * dt;
    resolveCollisions(player);

    if (!player.onGround) {
      player.vy -= GRAVITY * dt; player.y += player.vy * dt;
      if (player.y <= 0) { player.y = 0; player.vy = 0; player.onGround = true; }
    } else player.y = 0;

    player.yaw = camYaw;
    animateHumanoid(player, Math.hypot(mv.x, mv.y), dt);
    player.rig.root.position.set(player.x, player.y, player.z);
    player.rig.root.rotation.y = player.yaw;

    if (fireTouch.active || keys["KeyF"]) fireWeapon(player, getCameraAimDir());

    nearbySwappableLoot = null;
    for (let i = lootItems.length - 1; i >= 0; i--) {
      const it = lootItems[i];
      if (dist2D2(player.x, player.z, it.x, it.z) < 2.8 * 2.8) {
        const ok = pickupItem(player, it, i, false);
        if (!ok && WEAPONS[it.type]) nearbySwappableLoot = { item: it, index: i };
      }
    }
  }

  function updateThirdPersonCamera() {
    const camDist = 7.4, rightOff = 1.1;
    const hDist = Math.cos(camPitch) * camDist, vDist = Math.sin(camPitch) * camDist;
    const rgtX = -Math.cos(camYaw), rgtZ = Math.sin(camYaw);
    const cx = player.x - Math.sin(camYaw) * hDist + rgtX * rightOff;
    const cz = player.z - Math.cos(camYaw) * hDist + rgtZ * rightOff;
    const cy = Math.max(1.2, player.y + 2.6 + vDist);
    camera.position.set(cx, cy, cz);
    camera.lookAt(
      player.x + Math.sin(camYaw) * 35 + rgtX * 0.4,
      player.y + 2.1 - Math.sin(camPitch) * 24,
      player.z + Math.cos(camYaw) * 35 + rgtZ * 0.4
    );
  }

  const projVec = new THREE.Vector3();
  function updateProjectedLabels(dt) {
    // Landmark 3D tags when visible & reasonably close
    for (const t of landmarkTags) {
      if (state === "menu" || state === "win" || state === "lose") { t.el.classList.add("hidden"); continue; }
      const d = dist2D(t.lm.x, t.lm.z, camera.position.x, camera.position.z);
      if (d > 320) { t.el.classList.add("hidden"); continue; }
      const hY = t.lm.id === "baiterek" ? 42 : t.lm.id === "khan_shatyr" ? 42 : 28;
      projVec.set(t.lm.x, hY, t.lm.z).project(camera);
      if (projVec.z > 1 || Math.abs(projVec.x) > 0.92 || Math.abs(projVec.y) > 0.88) {
        t.el.classList.add("hidden"); continue;
      }
      t.el.classList.remove("hidden");
      t.el.style.left = ((projVec.x * 0.5 + 0.5) * W) + "px";
      t.el.style.top = ((-projVec.y * 0.5 + 0.5) * H) + "px";
    }

    for (const f of fighters) {
      if (!f.hpBarEl) continue;
      if (!f.alive || !f.landed || state !== "playing") { f.hpBarEl.classList.add("hidden"); continue; }
      const d = dist2D(f.x, f.z, player.x, player.z);
      if (d > 80 || (f.hp >= f.maxHp && d > 44)) { f.hpBarEl.classList.add("hidden"); continue; }
      projVec.set(f.x, f.y + 2.8, f.z).project(camera);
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

    // Current safe zone
    mctx.strokeStyle = "#4fc3ff";
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.arc(toMiniX(zone.x), toMiniZ(zone.z), Math.max(0, zone.r * sc), 0, Math.PI * 2);
    mctx.stroke();

    // Next zone
    if (zone.nextR > 0) {
      mctx.strokeStyle = "rgba(255,255,255,0.85)";
      mctx.lineWidth = 1.2;
      mctx.setLineDash([4, 3]);
      mctx.beginPath();
      mctx.arc(toMiniX(zone.nextX), toMiniZ(zone.nextZ), zone.nextR * sc, 0, Math.PI * 2);
      mctx.stroke();
      mctx.setLineDash([]);
    }

    // Firing blips
    mctx.fillStyle = "#ff6b6b";
    for (const bl of minimapBlips) {
      mctx.beginPath(); mctx.arc(toMiniX(bl.x), toMiniZ(bl.z), 2.8, 0, Math.PI * 2); mctx.fill();
    }

    // Player arrow
    if (player) {
      const px = toMiniX(player.x), pz = toMiniZ(player.z);
      mctx.save();
      mctx.translate(px, pz);
      mctx.rotate(-camYaw);
      mctx.fillStyle = "#56ff9a"; mctx.strokeStyle = "#0b2214"; mctx.lineWidth = 1.4;
      mctx.beginPath(); mctx.moveTo(0, 5.5); mctx.lineTo(-4, -4); mctx.lineTo(4, -4); mctx.closePath();
      mctx.fill(); mctx.stroke();
      mctx.restore();
    }
  }

  let lastHudSync = 0;
  function syncHud() {
    const now = performance.now();
    if (now - lastHudSync < 80 && state === "playing") return;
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
    armorFillEl.style.width = clamp((player.armor / player.maxArmor) * 100, 0, 100) + "%";
    armorValEl.textContent = String(Math.ceil(player.armor));
    medkitCountEl.textContent = String(player.medkits);
    healBtn.classList.toggle("disabled", player.medkits <= 0 || player.hp >= player.maxHp);

    const slot = getActiveWeapon(player);
    if (slot) {
      weaponNameEl.textContent = WEAPONS[slot.id].name;
      ammoTextEl.textContent = player.reloading > 0 ? "Заряд..." : (slot.ammo + " / " + slot.reserve);
    }
    if (nearbySwappableLoot) {
      pickupBtn.classList.remove("hidden");
      pickupSubEl.textContent = WEAPONS[nearbySwappableLoot.item.type].name;
    } else pickupBtn.classList.add("hidden");
  }

  // --- Touch & Input Bindings ---
  leftStickZone.addEventListener("touchstart", (e) => {
    for (const t of e.changedTouches) if (!stick.active) {
      stick.active = true; stick.id = t.identifier;
      const r = leftStickBase.getBoundingClientRect();
      stick.bx = r.left + r.width / 2; stick.by = r.top + r.height / 2;
      updateStickPos(t.clientX, t.clientY);
    }
  }, { passive: true });
  leftStickZone.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) if (stick.active && t.identifier === stick.id) updateStickPos(t.clientX, t.clientY);
  }, { passive: true });
  function resetStick(e) {
    for (const t of e.changedTouches) if (stick.active && t.identifier === stick.id) {
      stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
      leftStickKnob.style.transform = "translate(0px, 0px)";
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
      camPitch = clamp(camPitch + (t.clientY - look.ly) * 0.0045, -0.22, 0.72);
      look.lx = t.clientX; look.ly = t.clientY;
    }
  }, { passive: true });
  function endLook(e) { for (const t of e.changedTouches) if (look.active && t.identifier === look.id) { look.active = false; look.id = null; } }
  lookLayer.addEventListener("touchend", endLook, { passive: true });
  lookLayer.addEventListener("touchcancel", endLook, { passive: true });

  fireBtn.addEventListener("touchstart", (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) { fireTouch.active = true; fireTouch.id = t.identifier; fireTouch.lx = t.clientX; fireTouch.ly = t.clientY; fireBtn.classList.add("firing"); }
  });
  fireBtn.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) if (fireTouch.active && t.identifier === fireTouch.id) {
      camYaw -= (t.clientX - fireTouch.lx) * 0.0055; camPitch = clamp(camPitch + (t.clientY - fireTouch.ly) * 0.004, -0.22, 0.72);
      fireTouch.lx = t.clientX; fireTouch.ly = t.clientY;
    }
  }, { passive: true });
  function endFire() { fireTouch.active = false; fireTouch.id = null; fireBtn.classList.remove("firing"); }
  fireBtn.addEventListener("touchend", endFire); fireBtn.addEventListener("touchcancel", endFire);
  fireBtn.addEventListener("mousedown", () => { fireTouch.active = true; fireBtn.classList.add("firing"); });
  window.addEventListener("mouseup", endFire);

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

  // --- Init City & Loop ---
  buildAstanaCity();
  prerenderMinimap();
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  // --- Verification / Screenshot API ---
  window.__ASTANA__ = {
    getState() {
      return {
        state, matchTime,
        alive: fighters.filter(f => f.alive).length,
        buildings: MAP.buildings.length, roads: MAP.roads.length,
        landmarks: MAP.landmarks.map(l => l.name),
        player: player ? {
          x: Math.round(player.x), y: Math.round(player.y), z: Math.round(player.z),
          hp: Math.round(player.hp), armor: Math.round(player.armor),
          kills: player.kills, landed: player.landed,
          weapon: getActiveWeapon(player)?.id, ammo: getActiveWeapon(player)?.ammo,
        } : null,
        zone: { r: Math.round(zone.r), mode: zone.mode },
      };
    },
    startMatch, triggerJump, finishLanding,
    firePlayer() { if (player) fireWeapon(player, getCameraAimDir()); },
    stagePlaneOverAstana() {
      startMatch();
      planeState.sx = -180; planeState.sz = -45; planeState.ex = 220; planeState.ez = 55;
      planeState.yaw = Math.atan2(400, 100);
      planeState.progress = 0.25;
      planeState.x = -80; planeState.z = -20;
      planeGroup.position.set(planeState.x, 96, planeState.z);
      planeGroup.rotation.y = planeState.yaw;
      camera.position.set(-112, 108, -28);
      camera.lookAt(0, 22, 0);
    },
    stageBaiterekView() {
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      player.x = -68; player.z = -18; player.y = 0; player.armor = 35; player.hp = 92; player.medkits = 2;
      player.weapons = [makeWeaponSlot("rifle"), makeWeaponSlot("shotgun")]; player.activeSlot = 0;
      updateFighterVisuals(player);
      camYaw = Math.atan2(68, 18); camPitch = -0.14;
      player.yaw = camYaw;
      player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      spawnLoot(-56, -15, "medkit"); spawnLoot(-52, -10, "armor");
      updateThirdPersonCamera(); syncHud();
    },
    stageStreetCombat() {
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      const pSpot = findOpenStreetSpot(-72, -18, 6);
      player.x = pSpot.x; player.z = pSpot.z; player.y = 0; player.armor = 30; player.hp = 80; player.medkits = 2;
      player.weapons = [makeWeaponSlot("rifle"), makeWeaponSlot("shotgun")]; player.activeSlot = 0;
      updateFighterVisuals(player);
      camYaw = Math.atan2(-player.x, -player.z); camPitch = 0.04;
      player.yaw = camYaw;
      player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      spawnLoot(player.x + 12, player.z + 2, "shotgun"); spawnLoot(player.x + 15, player.z + 6, "medkit");
      const b1 = fighters[1], b2 = fighters[2];
      b1.alive = true; b1.landed = true; b1.rig.root.visible = true; b1.rig.chute.visible = false;
      b1.x = player.x + 22; b1.z = player.z + 4; b1.hp = 64; b1.yaw = -1.6; b1.rig.root.position.set(b1.x, 0, b1.z); b1.rig.root.rotation.y = b1.yaw;
      b2.alive = true; b2.landed = true; b2.rig.root.visible = true; b2.rig.chute.visible = false;
      b2.x = player.x + 28; b2.z = player.z + 11; b2.hp = 84; b2.yaw = -2.0; b2.rig.root.position.set(b2.x, 0, b2.z); b2.rig.root.rotation.y = b2.yaw;
      zone.x = 0; zone.z = 0; zone.startX = 0; zone.startZ = 0; zone.nextX = 0; zone.nextZ = 0;
      zone.startR = 240; zone.r = 210; zone.nextR = 130; zone.mode = "shrink"; zone.timer = 11; zone.phaseDur = 18;
      updateThirdPersonCamera();
      fireWeapon(player, getCameraAimDir());
      addFeed("Ты выбил Бот-4");
      syncHud();
    },
    stageKhanShatyrZone() {
      if (state !== "playing") { startMatch(); triggerJump(); finishLanding(); }
      planeState.progress = 1; if (planeGroup) planeGroup.visible = false;
      const ks = MAP.landmarks.find(l => l.id === "khan_shatyr");
      zone.x = ks.x; zone.z = ks.z; zone.startX = ks.x; zone.startZ = ks.z; zone.nextX = ks.x; zone.nextZ = ks.z;
      zone.startR = 72; zone.r = 66; zone.nextR = 36; zone.mode = "shrink"; zone.timer = 8; zone.phaseDur = 16;
      player.x = ks.x + 84; player.z = ks.z + 24; player.y = 0; player.hp = 74; player.armor = 25;
      camYaw = Math.atan2(ks.x - player.x, ks.z - player.z); camPitch = 0.04;
      player.yaw = camYaw;
      player.rig.root.position.set(player.x, 0, player.z); player.rig.root.rotation.y = player.yaw;
      updateThirdPersonCamera(); syncHud();
    },
    triggerWin() {
      if (!player) startMatch();
      for (const f of fighters) if (!f.isPlayer) f.alive = false;
      player.kills = Math.max(player.kills, 7); matchTime = Math.max(matchTime, 162);
      endMatch(true, 1);
    },
    triggerLose() {
      if (!player) startMatch();
      applyDamage(player, 999, 1, false);
    },
  };

  requestAnimationFrame(loop);
})();
