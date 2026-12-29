(() => {
  "use strict";

  // -----------------------------
  // DOM References
  // -----------------------------
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const lightCanvas = document.createElement("canvas");
  const lightCtx = lightCanvas.getContext("2d");

  const hudEl = document.getElementById("hud");
  const hudLevelEl = document.getElementById("hud-level");
  const hudShardsEl = document.getElementById("hud-shards");
  const hudStatusEl = document.getElementById("hud-status");
  const barBatteryEl = document.getElementById("bar-battery");
  const barStaminaEl = document.getElementById("bar-stamina");
  const damageFlashEl = document.getElementById("damage-flash");

  const screenTitle = document.getElementById("screen-title");
  const screenInstructions = document.getElementById("screen-instructions");
  const screenPause = document.getElementById("screen-pause");
  const screenGameOver = document.getElementById("screen-gameover");
  const screenVictory = document.getElementById("screen-victory");

  const pauseLevelLabelEl = document.getElementById("pause-level-label");
  const gameoverStatsEl = document.getElementById("gameover-stats");
  const victoryEyebrowEl = document.getElementById("victory-eyebrow");
  const victoryTitleEl = document.getElementById("victory-title");
  const victoryStatsEl = document.getElementById("victory-stats");

  const levelCards = Array.from(document.querySelectorAll(".level-card"));

  const btnStart = document.getElementById("btn-start");
  const btnInstructions = document.getElementById("btn-instructions");
  const btnCloseInstructions = document.getElementById("btn-close-instructions");

  const btnHudPause = document.getElementById("btn-hud-pause");
  const btnHudRestart = document.getElementById("btn-hud-restart");
  const btnMute = document.getElementById("btn-mute");

  const btnResume = document.getElementById("btn-resume");
  const btnPauseRestart = document.getElementById("btn-pause-restart");
  const btnPauseMenu = document.getElementById("btn-pause-menu");

  const btnRetry = document.getElementById("btn-retry");
  const btnGameOverMenu = document.getElementById("btn-gameover-menu");

  const btnNextLevel = document.getElementById("btn-next-level");
  const btnVictoryRestart = document.getElementById("btn-victory-restart");
  const btnVictoryMenu = document.getElementById("btn-victory-menu");

  // -----------------------------
  // Audio Engine (Procedural Web Audio)
  // -----------------------------
  class HorrorAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.ambientGain = null;
      this.heartbeatTimer = 0;
      this.stepTimer = 0;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      this.ambientGain = this.ctx.createGain();

      osc1.type = "sawtooth";
      osc1.frequency.value = 46;
      osc2.type = "triangle";
      osc2.frequency.value = 69.3;

      filter.type = "lowpass";
      filter.frequency.value = 140;

      this.ambientGain.gain.value = this.muted ? 0 : 0.055;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(this.ambientGain);
      this.ambientGain.connect(this.ctx.destination);

      osc1.start();
      osc2.start();
    }

    setMuted(m) {
      this.muted = m;
      if (this.ambientGain && this.ctx) {
        this.ambientGain.gain.setTargetAtTime(m ? 0 : 0.055, this.ctx.currentTime, 0.15);
      }
      btnMute.textContent = m ? "🔇" : "🔊";
    }

    toggleMute() {
      this.setMuted(!this.muted);
    }

    playTone(freq, duration, type = "sine", vol = 0.08, slideTo = null) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playClick() {
      this.playTone(620, 0.05, "square", 0.05, 220);
    }

    playStep(sprinting) {
      this.playTone(sprinting ? 120 : 88, 0.07, "triangle", sprinting ? 0.07 : 0.04, 42);
    }

    playHeartbeat(intensity) {
      const vol = 0.05 + intensity * 0.14;
      this.playTone(58, 0.11, "sine", vol, 36);
      setTimeout(() => this.playTone(52, 0.12, "sine", vol * 0.75, 32), 140);
    }

    playShard() {
      this.playTone(980, 0.25, "triangle", 0.09, 1520);
      setTimeout(() => this.playTone(1480, 0.35, "sine", 0.06, 2100), 70);
    }

    playJumpscare() {
      this.playTone(140, 0.75, "sawtooth", 0.16, 48);
      this.playTone(430, 0.55, "square", 0.1, 110);
      this.playTone(920, 0.45, "sawtooth", 0.06, 240);
    }

    playVictory() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.45, "triangle", 0.08), i * 110);
      });
    }
  }

  const audio = new HorrorAudio();

  // -----------------------------
  // Levels Configuration
  // -----------------------------
  const TILE = 64;

  const LEVELS = [
    {
      name: "FIRST REFLECTION",
      isTutorial: true,
      enemyCount: 1,
      enemySpeed: 64,
      enemyChaseSpeed: 108,
      batteryDrain: 1.5,
      playerStart: [1, 7],
      enemyStart: [15, 7],
      shards: [
        [6, 5],
        [14, 9],
      ],
      mirrors: [
        [5, 7],
        [11, 7],
      ],
      patrol: [
        [15, 5],
        [15, 9],
        [12, 9],
        [12, 5],
      ],
      map: [
        "111111111111111111111",
        "100000200000002000001",
        "102210201112102012201",
        "100010000000100010001",
        "121020222102222020121",
        "100000200000002000001",
        "101120102101201021101",
        "100000002000200000001",
        "122011100020001110221",
        "100000202000202000001",
        "101210202010202012101",
        "100000000000000000001",
        "121022121020121220121",
        "10000000000000000000E",
        "111111111111111111111",
      ],
    },
    {
      name: "FRACTURED WING",
      enemyCount: 2,
      enemySpeed: 90,
      enemyChaseSpeed: 145,
      batteryDrain: 2.7,
      playerStart: [1, 1],
      enemyStart: [15, 9],
      hazards: [
        [6, 3],
        [14, 3],
        [10, 7],
        [6, 11],
        [14, 11],
      ],
      shards: [
        [19, 1],
        [10, 3],
        [1, 13],
        [10, 11],
        [18, 11],
      ],
      mirrors: [
        [3, 1, 90],
        [7, 5, -45],
        [13, 5, 45],
        [17, 7, 180],
        [7, 11, 90],
      ],
      patrol: [
        [10, 1],
        [19, 5],
        [15, 9],
        [10, 13],
        [3, 9],
        [5, 3],
      ],
      map: [
        "111111111111111111111",
        "100002000000002000001",
        "101202012222102021201",
        "101000000000000000101",
        "102012102101201210201",
        "100000200000002000001",
        "121210102202201012121",
        "100000000000000000001",
        "102212102010201212201",
        "100000200000002000001",
        "101020201222102020101",
        "100020000000000020001",
        "121012202101202210121",
        "10000000000000000000E",
        "111111111111111111111",
      ],
    },
    {
      name: "INFINITE CORE",
      enemyCount: 4,
      enemySpeed: 104,
      enemyChaseSpeed: 160,
      batteryDrain: 3.3,
      playerStart: [1, 7],
      enemyStart: [10, 7],
      hazards: [
        [3, 3],
        [17, 3],
        [10, 5],
        [10, 11],
        [3, 11],
        [17, 11],
      ],
      shards: [
        [1, 1],
        [19, 1],
        [10, 1],
        [1, 13],
        [10, 13],
        [18, 9],
      ],
      mirrors: [
        [5, 5, 45],
        [15, 5, -45],
        [10, 3, 180],
        [10, 9, 90],
        [5, 11, -45],
        [15, 11, 135],
        [18, 7, 0],
      ],
      patrol: [
        [1, 1],
        [10, 3],
        [19, 1],
        [19, 11],
        [10, 11],
        [1, 13],
        [10, 7],
      ],
      map: [
        "111111111111111111111",
        "100020000000000020001",
        "102020221020122020201",
        "102000002000200000201",
        "102212202010202212201",
        "100000000000000000001",
        "121022201202102220121",
        "100020000000000020001",
        "121020221020122020121",
        "100000002000200000001",
        "102212202010202212201",
        "100000000000000000001",
        "102022121020121220201",
        "10000000000000000000E",
        "111111111111111111111",
      ],
    },
    {
      name: "SHATTERED VOID",
      enemyCount: 4,
      enemySpeed: 112,
      enemyChaseSpeed: 170,
      batteryDrain: 3.6,
      playerStart: [1, 7],
      enemyStart: [12, 3],
      hazards: [
        [4, 3],
        [16, 3],
        [10, 7],
        [4, 11],
        [16, 11],
        [12, 11],
      ],
      shards: [
        [1, 1],
        [19, 1],
        [10, 1],
        [1, 13],
        [10, 13],
        [19, 11],
      ],
      mirrors: [
        [5, 3, 90],
        [15, 3, -90],
        [7, 7, 45],
        [13, 7, -45],
        [5, 11, 135],
        [15, 11, -135],
      ],
      patrol: [
        [1, 1],
        [19, 1],
        [19, 13],
        [1, 13],
        [10, 7],
      ],
      map: [
        "111111111111111111111",
        "100000200000002000001",
        "102200201202102002201",
        "100000000000000000001",
        "121022102202201220121",
        "100000200000002000001",
        "101210002101200012101",
        "100000000000000000001",
        "101210202202202012101",
        "100000000000000000001",
        "121022101202101220121",
        "100000000000000000001",
        "102202202101202202201",
        "10000000000000000000E",
        "111111111111111111111",
      ],
    },
  ];

  let currentLevelIdx = 0;
  let currentLevel = LEVELS[0];
  let MAP_STR = currentLevel.map;
  let ROWS = MAP_STR.length;
  let COLS = MAP_STR[0].length;
  let wallSegments = [];

  function getTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return "1";
    return MAP_STR[ty][tx];
  }

  function isWall(tx, ty) {
    const t = getTile(tx, ty);
    return t === "1" || t === "2";
  }

  function isMirror(tx, ty) {
    return getTile(tx, ty) === "2";
  }

  function buildWallSegments() {
    wallSegments = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!isWall(x, y)) continue;
        const mirror = isMirror(x, y);
        const px = x * TILE;
        const py = y * TILE;
        if (!isWall(x, y - 1)) wallSegments.push({ x1: px, y1: py, x2: px + TILE, y2: py, mirror, nx: 0, ny: -1 });
        if (!isWall(x, y + 1)) wallSegments.push({ x1: px, y1: py + TILE, x2: px + TILE, y2: py + TILE, mirror, nx: 0, ny: 1 });
        if (!isWall(x - 1, y)) wallSegments.push({ x1: px, y1: py, x2: px, y2: py + TILE, mirror, nx: -1, ny: 0 });
        if (!isWall(x + 1, y)) wallSegments.push({ x1: px + TILE, y1: py, x2: px + TILE, y2: py + TILE, mirror, nx: 1, ny: 0 });
      }
    }
  }

  // -----------------------------
  // Game State
  // -----------------------------
  let state = "title"; // title | playing | paused | gameover | victory
  let lastTime = 0;
  let elapsedTime = 0;
  let shakeMag = 0;
  let flickerTimer = 0;
  let flickerAmount = 1;
  let lightningAlpha = 0;
  let lightningTimer = 5 + Math.random() * 6;
  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  // Atmospheric dust motes
  const dustMotes = Array.from({ length: 42 }, () => ({
    x: Math.random() * (COLS * TILE),
    y: Math.random() * (ROWS * TILE),
    r: 1 + Math.random() * 1.8,
    vx: (Math.random() - 0.5) * 12,
    vy: -4 - Math.random() * 10,
    a: 0.15 + Math.random() * 0.35,
  }));

  // Offscreen static grain pattern
  const noiseCanvas = document.createElement("canvas");
  noiseCanvas.width = 160;
  noiseCanvas.height = 160;
  const noiseCtx = noiseCanvas.getContext("2d");
  function refreshNoise() {
    const img = noiseCtx.createImageData(noiseCanvas.width, noiseCanvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 20;
    }
    noiseCtx.putImageData(img, 0, 0);
  }
  refreshNoise();

  const keys = Object.create(null);
  const mouse = { x: 0, y: 0 };

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 14,
    angle: 0,
    speed: 158,
    sprintSpeed: 242,
    accel: 1400,
    friction: 11,
    stamina: 100,
    battery: 100,
    flashlightOn: true,
    moving: false,
    sprinting: false,
    trail: [],
  };

  const enemy = {
    x: 0,
    y: 0,
    r: 16,
    angle: 0,
    state: "patrol",
    alertTimer: 0,
    targetX: 0,
    targetY: 0,
    patrolIdx: 0,
  };

  let shards = [];
  let shardsCollected = 0;
  let entities = [];
  let hazards = [];
  let targetsDetected = 0;
  let detectionScore = 0;
  let interactiveMirrors = [];
  let nearbyMirror = null;
  let revealEnemyTimer = 0;
  let revealedEntityId = null;
  let statusMessage = "";
  let statusMessageTimer = 0;
  let tutorialStep = 0; // 0 = select & rotate mirror, 1 = press SPACE to detect entity, 2 = done
  let exitOpen = false;
  let exitPos = { x: 20 * TILE + TILE / 2, y: 13 * TILE + TILE / 2 };

  const cam = { x: 0, y: 0 };

  // -----------------------------
  // UI Screen Helpers
  // -----------------------------
  function hideAllScreens() {
    screenTitle.classList.add("hidden");
    screenInstructions.classList.add("hidden");
    screenPause.classList.add("hidden");
    screenGameOver.classList.add("hidden");
    screenVictory.classList.add("hidden");
  }

  function showTitleScreen() {
    state = "title";
    hideAllScreens();
    hudEl.classList.add("hidden");
    damageFlashEl.style.opacity = "0";
    screenTitle.classList.remove("hidden");
  }

  function pauseGame() {
    if (state !== "playing") return;
    state = "paused";
    pauseLevelLabelEl.textContent = `LEVEL ${currentLevelIdx + 1} • ${currentLevel.name}`;
    screenPause.classList.remove("hidden");
  }

  function resumeGame() {
    if (state !== "paused") return;
    state = "playing";
    screenPause.classList.add("hidden");
    lastTime = 0;
  }

  function selectLevel(idx) {
    currentLevelIdx = idx;
    levelCards.forEach((card) => {
      card.classList.toggle("active", Number(card.dataset.level) === idx);
    });
    loadLevel(idx);
  }

  // -----------------------------
  // Resize Handling (fit entire maze inside browser)
  // -----------------------------
  function computeViewport() {
    const worldW = COLS * TILE;
    const worldH = ROWS * TILE;
    const padX = 28;
    const padY = 128; // leave breathing room for top/bottom HUD
    const sx = (canvas.width - padX * 2) / worldW;
    const sy = (canvas.height - padY) / worldH;
    viewScale = Math.max(0.35, Math.min(sx, sy));
    viewOffsetX = (canvas.width - worldW * viewScale) * 0.5;
    viewOffsetY = (canvas.height - worldH * viewScale) * 0.5;
  }

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
    computeViewport();
  }
  window.addEventListener("resize", resize);
  resize();

  // -----------------------------
  // Input Handling
  // -----------------------------
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;

    if (k === "m") {
      audio.toggleMute();
      return;
    }

    if (k === "escape" || k === "p") {
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
      return;
    }

    if (k === "r" && (state === "playing" || state === "paused")) {
      startLevel(currentLevelIdx);
      return;
    }

    if (state === "playing" && k === "f") {
      player.flashlightOn = !player.flashlightOn;
      audio.playClick();
    }

    if (state === "playing" && k === "z" && nearbyMirror && !nearbyMirror.used) {
      rotateMirror(nearbyMirror, -Math.PI / 4);
    }

    if (state === "playing" && k === "c" && nearbyMirror && !nearbyMirror.used) {
      rotateMirror(nearbyMirror, Math.PI / 4);
    }

    if (state === "playing" && k === "enter" && nearbyMirror && !nearbyMirror.used) {
      activateMirror(nearbyMirror);
      return;
    }

    if (state === "playing" && k === " ") {
      e.preventDefault();
      detectEntityWithMirror();
      return;
    }

    if (state === "playing" && (k === "tab" || k === "q")) {
      e.preventDefault();
      cycleNearbyMirror();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (state === "playing") {
      player.flashlightOn = !player.flashlightOn;
      audio.playClick();
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || state !== "playing") return;
    const wx = (mouse.x - viewOffsetX) / viewScale;
    const wy = (mouse.y - viewOffsetY) / viewScale;
    for (const m of interactiveMirrors) {
      if (m.used) continue;
      const distPlayer = Math.hypot(player.x - m.x, player.y - m.y);
      const distMouse = Math.hypot(wx - m.x, wy - m.y);
      if (distPlayer <= 78 && distMouse <= 34) {
        nearbyMirror = m;
        activateMirror(m);
        return;
      }
    }
  });

  // Button Bindings
  levelCards.forEach((card) => {
    card.addEventListener("click", () => {
      selectLevel(Number(card.dataset.level));
      audio.init();
      audio.playClick();
    });
  });

  btnStart.addEventListener("click", () => startLevel(currentLevelIdx));
  btnInstructions.addEventListener("click", () => {
    screenTitle.classList.add("hidden");
    screenInstructions.classList.remove("hidden");
  });
  btnCloseInstructions.addEventListener("click", () => {
    screenInstructions.classList.add("hidden");
    screenTitle.classList.remove("hidden");
  });

  btnHudPause.addEventListener("click", pauseGame);
  btnHudRestart.addEventListener("click", () => startLevel(currentLevelIdx));
  btnMute.addEventListener("click", () => audio.toggleMute());

  btnResume.addEventListener("click", resumeGame);
  btnPauseRestart.addEventListener("click", () => startLevel(currentLevelIdx));
  btnPauseMenu.addEventListener("click", showTitleScreen);

  btnRetry.addEventListener("click", () => startLevel(currentLevelIdx));
  btnGameOverMenu.addEventListener("click", showTitleScreen);

  btnNextLevel.addEventListener("click", () => {
    if (currentLevelIdx + 1 < LEVELS.length) {
      selectLevel(currentLevelIdx + 1);
      startLevel(currentLevelIdx);
    } else {
      selectLevel(0);
      startLevel(0);
    }
  });
  btnVictoryRestart.addEventListener("click", () => startLevel(currentLevelIdx));
  btnVictoryMenu.addEventListener("click", showTitleScreen);

  // -----------------------------
  // Level Load / Start / End
  // -----------------------------
  function loadLevel(idx) {
    currentLevelIdx = idx;
    currentLevel = LEVELS[idx];
    MAP_STR = currentLevel.map;
    ROWS = MAP_STR.length;
    COLS = MAP_STR[0].length;
    buildWallSegments();

    elapsedTime = 0;
    shakeMag = 0;
    shardsCollected = 0;
    exitOpen = true; // Exit is always visible, active & reachable
    exitPos = { x: 20 * TILE + TILE / 2, y: 13 * TILE + TILE / 2 };

    player.x = currentLevel.playerStart[0] * TILE + TILE / 2;
    player.y = currentLevel.playerStart[1] * TILE + TILE / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.stamina = 100;
    player.battery = 100;
    player.flashlightOn = true;
    player.trail = [];

    enemy.x = currentLevel.enemyStart[0] * TILE + TILE / 2;
    enemy.y = currentLevel.enemyStart[1] * TILE + TILE / 2;
    enemy.state = "patrol";
    enemy.alertTimer = 0;
    enemy.patrolIdx = 0;

    // Spawn approaching horror entities inside playable maze corridors
    const maxEntities = currentLevel.enemyCount || (currentLevelIdx >= 2 ? 4 : currentLevelIdx >= 1 ? 3 : 1);
    const spawnPool = [
      currentLevel.enemyStart,
      [18, 11],
      [3, 11],
      [15, 5],
    ];
    const spawnList = spawnPool.slice(0, maxEntities);
    entities = spawnList.map(([tx, ty], i) => ({
      id: i,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE / 2,
      r: 15,
      angle: 0,
      state: "patrol",
      alertTimer: 0,
      targetX: tx * TILE + TILE / 2,
      targetY: ty * TILE + TILE / 2,
      patrolIdx: i % currentLevel.patrol.length,
      phase: i * 1.7,
      detected: false,
    }));

    targetsDetected = 0;
    detectionScore = 0;
    hazards = (currentLevel.hazards || []).map(([tx, ty], i) => {
      const horizontalPath = !isWall(tx - 1, ty) && !isWall(tx + 1, ty);
      const verticalPath = !isWall(tx, ty - 1) && !isWall(tx, ty + 1);
      const axis = horizontalPath && verticalPath
        ? (i % 2 === 0 ? "x" : "y")
        : horizontalPath ? "x" : "y";
      return {
        x: tx * TILE + TILE / 2,
        y: ty * TILE + TILE / 2,
        originX: tx * TILE + TILE / 2,
        originY: ty * TILE + TILE / 2,
        axis,
        travel: horizontalPath || verticalPath ? 20 : 10,
        r: 18,
        phase: i * 1.4,
        active: false,
        warning: false,
      };
    });

    shards = currentLevel.shards.map(([tx, ty], i) => ({
      id: i,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE / 2,
      collected: false,
      pulse: i * 1.1,
    }));

    interactiveMirrors = (currentLevel.mirrors || []).map(([tx, ty, angle = 0], i) => ({
      id: i,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE / 2,
      angle: (angle * Math.PI) / 180,
      used: false,
      pulse: i * 0.9,
    }));
    nearbyMirror = null;
    revealEnemyTimer = 0;
    revealedEntityId = null;
    statusMessage = "";
    statusMessageTimer = 0;
    tutorialStep = currentLevel.isTutorial ? 0 : 2;

    cam.x = player.x - canvas.width / 2;
    cam.y = player.y - canvas.height / 2;
    damageFlashEl.style.opacity = "0";
    updateHUD();
  }

  function startLevel(idx) {
    audio.init();
    loadLevel(idx);
    state = "playing";
    lastTime = 0;
    hideAllScreens();
    hudEl.classList.remove("hidden");
  }

  function endGame(victory) {
    state = victory ? "victory" : "gameover";
    hudEl.classList.add("hidden");
    if (victory) {
      audio.playVictory();
      const hasNext = currentLevelIdx + 1 < LEVELS.length;
      if (hasNext) {
        victoryEyebrowEl.textContent = `LEVEL ${currentLevelIdx + 1} CLEARED`;
        victoryTitleEl.textContent = "ESCAPED";
        victoryStatsEl.textContent = `${currentLevel.name} • Time: ${elapsedTime.toFixed(1)}s | Targets Detected: ${targetsDetected}/${entities.length} | Score: ${detectionScore}`;
        btnNextLevel.textContent = "NEXT LEVEL";
      } else {
        victoryEyebrowEl.textContent = "ALL LEVELS CLEARED";
        victoryTitleEl.textContent = "SURVIVOR";
        victoryStatsEl.textContent = `Conquered Mirror Maze in ${elapsedTime.toFixed(1)}s | Score: ${detectionScore}`;
        btnNextLevel.textContent = "PLAY AGAIN";
      }
      screenVictory.classList.remove("hidden");
    } else {
      audio.playJumpscare();
      damageFlashEl.style.opacity = "1";
      gameoverStatsEl.textContent = `${currentLevel.name} • Shards collected: ${shardsCollected} / ${shards.length}`;
      screenGameOver.classList.remove("hidden");
    }
  }

  // -----------------------------
  // Physics & Line-of-Sight
  // -----------------------------
  function moveWithCollisions(ent, dx, dy) {
    const r = ent.r;
    // Sub-step to prevent tunneling on fast movement or low framerate
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
    const sx = dx / steps;
    const sy = dy / steps;

    for (let i = 0; i < steps; i++) {
      if (!collidesWall(ent.x + sx, ent.y, r)) ent.x += sx;
      else if ("vx" in ent) ent.vx = 0;

      if (!collidesWall(ent.x, ent.y + sy, r)) ent.y += sy;
      else if ("vy" in ent) ent.vy = 0;
    }

    // Strictly clamp inside playable maze bounds (except the unlocked east exit)
    const minX = TILE + r;
    const maxX = exitOpen && Math.abs(ent.y - exitPos.y) < TILE * 0.45 ? COLS * TILE - r : (COLS - 1) * TILE - r;
    const minY = TILE + r;
    const maxY = (ROWS - 1) * TILE - r;
    ent.x = Math.max(minX, Math.min(maxX, ent.x));
    ent.y = Math.max(minY, Math.min(maxY, ent.y));
  }

  function collidesWall(cx, cy, r) {
    const minX = Math.floor((cx - r) / TILE);
    const maxX = Math.floor((cx + r) / TILE);
    const minY = Math.floor((cy - r) / TILE);
    const maxY = Math.floor((cy + r) / TILE);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (x === 20 && y === 13 && !exitOpen) return true;
        if (!isWall(x, y)) continue;
        const rx = Math.max(x * TILE, Math.min(cx, (x + 1) * TILE));
        const ry = Math.max(y * TILE, Math.min(cy, (y + 1) * TILE));
        const ddx = cx - rx;
        const ddy = cy - ry;
        if (ddx * ddx + ddy * ddy < r * r) return true;
      }
    }
    return false;
  }

  function rayIntersectSegment(ox, oy, dx, dy, seg) {
    const sx = seg.x2 - seg.x1;
    const sy = seg.y2 - seg.y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((seg.x1 - ox) * sy - (seg.y1 - oy) * sx) / denom;
    const u = ((seg.x1 - ox) * dy - (seg.y1 - oy) * dx) / denom;
    if (t >= 0 && u >= 0 && u <= 1) return t;
    return null;
  }

  function castRay(ox, oy, angle, maxDist) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let best = maxDist;
    for (let i = 0; i < wallSegments.length; i++) {
      const t = rayIntersectSegment(ox, oy, dx, dy, wallSegments[i]);
      if (t !== null && t < best) best = t;
    }
    return { x: ox + dx * best, y: oy + dy * best, dist: best };
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const hit = castRay(x1, y1, angle, dist);
    return hit.dist >= dist - 4;
  }

  // -----------------------------
  // Update Loop
  // -----------------------------
  function update(dt) {
    if (state !== "playing") return;
    elapsedTime += dt;

    const worldMouseX = (mouse.x - viewOffsetX) / viewScale;
    const worldMouseY = (mouse.y - viewOffsetY) / viewScale;
    player.angle = Math.atan2(worldMouseY - player.y, worldMouseX - player.x);

    let ix = 0;
    let iy = 0;
    if (keys["w"] || keys["arrowup"]) iy -= 1;
    if (keys["s"] || keys["arrowdown"]) iy += 1;
    if (keys["a"] || keys["arrowleft"]) ix -= 1;
    if (keys["d"] || keys["arrowright"]) ix += 1;

    player.moving = ix !== 0 || iy !== 0;
    const wantsSprint = keys["shift"] && player.moving && player.stamina > 8;
    player.sprinting = wantsSprint;

    if (player.moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      const targetSpd = wantsSprint ? player.sprintSpeed : player.speed;
      player.vx += (ix * targetSpd - player.vx) * Math.min(1, 14 * dt);
      player.vy += (iy * targetSpd - player.vy) * Math.min(1, 14 * dt);

      audio.stepTimer -= dt;
      if (audio.stepTimer <= 0) {
        audio.playStep(wantsSprint);
        audio.stepTimer = wantsSprint ? 0.26 : 0.42;
      }
    } else {
      const damp = Math.exp(-player.friction * dt);
      player.vx *= damp;
      player.vy *= damp;
      if (Math.hypot(player.vx, player.vy) < 1) {
        player.vx = 0;
        player.vy = 0;
      }
    }

    if (player.vx !== 0 || player.vy !== 0) {
      moveWithCollisions(player, player.vx * dt, player.vy * dt);
    }

    if (player.sprinting) {
      player.stamina = Math.max(0, player.stamina - 28 * dt);
    } else {
      player.stamina = Math.min(100, player.stamina + (player.moving ? 11 : 22) * dt);
    }

    player.trail.push({ x: player.x, y: player.y, angle: player.angle });
    if (player.trail.length > 18) player.trail.shift();

    if (player.flashlightOn) {
      player.battery = Math.max(0, player.battery - currentLevel.batteryDrain * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        audio.playClick();
      }
    } else {
      player.battery = Math.min(100, player.battery + 6.5 * dt);
    }

    // Update nearby mirror selection (preserve mouse/keyboard selection if still in range)
    const wx = (mouse.x - viewOffsetX) / viewScale;
    const wy = (mouse.y - viewOffsetY) / viewScale;
    const inRange = interactiveMirrors.filter(
      (m) => !m.used && Math.hypot(player.x - m.x, player.y - m.y) <= 96
    );
    const hovered = inRange.find((m) => Math.hypot(wx - m.x, wy - m.y) <= 34);
    if (hovered) {
      nearbyMirror = hovered;
    } else if (!nearbyMirror || !inRange.includes(nearbyMirror)) {
      nearbyMirror = inRange[0] || null;
      let bestDist = Infinity;
      for (const m of inRange) {
        const d = Math.hypot(player.x - m.x, player.y - m.y);
        if (d < bestDist) {
          bestDist = d;
          nearbyMirror = m;
        }
      }
    }

    if (revealEnemyTimer > 0) revealEnemyTimer = Math.max(0, revealEnemyTimer - dt);
    if (statusMessageTimer > 0) statusMessageTimer = Math.max(0, statusMessageTimer - dt);

    // Predictable moving glass hazards: their warning state is shown before contact.
    for (const h of hazards) {
      const pulse = Math.sin(elapsedTime * 2.2 + h.phase);
      h.x = h.originX + (h.axis === "x" ? Math.sin(elapsedTime * 1.1 + h.phase) * h.travel : 0);
      h.y = h.originY + (h.axis === "y" ? Math.sin(elapsedTime * 1.1 + h.phase) * h.travel : 0);
      h.active = pulse > 0.25;
      h.warning = pulse > -0.8 && pulse <= 0.25 && Math.cos(elapsedTime * 2.2 + h.phase) > 0;
      if (h.active && Math.hypot(player.x - h.x, player.y - h.y) < player.r + h.r - 4) {
        player.stamina = Math.max(0, player.stamina - 35 * dt);
        player.vx *= 0.85;
        player.vy *= 0.85;
        shakeMag = Math.max(shakeMag, 3);
        damageFlashEl.style.opacity = "0.42";
      }
    }

    for (const s of shards) {
      if (!s.collected && Math.hypot(player.x - s.x, player.y - s.y) < player.r + 18) {
        s.collected = true;
        shardsCollected++;
        audio.playShard();
        shakeMag = Math.max(shakeMag, 4);
        if (shardsCollected >= shards.length) exitOpen = true;
      }
    }

    if (exitOpen && Math.hypot(player.x - exitPos.x, player.y - exitPos.y) < 32) {
      endGame(true);
      return;
    }

    // Approaching Horror Entities AI & Collision
    let closestDist = Infinity;
    let anyChasing = false;
    for (const ent of entities) {
      const dist = Math.hypot(player.x - ent.x, player.y - ent.y);
      if (dist < closestDist) closestDist = dist;

      const sees =
        dist < (player.flashlightOn ? 380 : 210) &&
        hasLineOfSight(ent.x, ent.y, player.x, player.y);
      const hears = player.sprinting && dist < 270;

      if (sees || hears) {
        ent.state = "chase";
        ent.alertTimer = 3.2;
        ent.targetX = player.x;
        ent.targetY = player.y;
        anyChasing = true;
      } else if (ent.alertTimer > 0) {
        ent.alertTimer -= dt;
        if (ent.alertTimer <= 0) ent.state = "patrol";
        else anyChasing = true;
      }

      let tx = ent.targetX;
      let ty = ent.targetY;
      if (ent.state === "patrol") {
        const pt = currentLevel.patrol[ent.patrolIdx];
        tx = pt[0] * TILE + TILE / 2;
        ty = pt[1] * TILE + TILE / 2;
        if (Math.hypot(tx - ent.x, ty - ent.y) < 28) {
          ent.patrolIdx = (ent.patrolIdx + 1) % currentLevel.patrol.length;
        }
      }

      const dirAngle = Math.atan2(ty - ent.y, tx - ent.x);
      ent.angle = dirAngle;
      const eSpd = ent.state === "chase" ? currentLevel.enemyChaseSpeed : currentLevel.enemySpeed;
      const prevX = ent.x;
      const prevY = ent.y;
      moveWithCollisions(ent, Math.cos(dirAngle) * eSpd * dt, Math.sin(dirAngle) * eSpd * dt);
      if (Math.hypot(ent.x - prevX, ent.y - prevY) < eSpd * dt * 0.2) {
        moveWithCollisions(ent, -Math.sin(dirAngle) * eSpd * dt * 0.8, Math.cos(dirAngle) * eSpd * dt * 0.8);
      }

      // Collision check with player
      if (dist < player.r + ent.r - 3) {
        endGame(false);
        return;
      }
    }

    // Keep legacy enemy reference synced to closest entity
    enemy.state = anyChasing ? "chase" : "patrol";
    if (entities[0]) {
      enemy.x = entities[0].x;
      enemy.y = entities[0].y;
    }

    const proximity = Math.max(0, 1 - closestDist / 320);
    if (proximity > 0.08) {
      audio.heartbeatTimer -= dt;
      if (audio.heartbeatTimer <= 0) {
        audio.playHeartbeat(proximity);
        audio.heartbeatTimer = Math.max(0.32, 1.05 - proximity * 0.72);
      }
      shakeMag = Math.max(shakeMag, proximity * 4.5);
      damageFlashEl.style.opacity = String(proximity * 0.55);
    } else {
      damageFlashEl.style.opacity = "0";
    }

    flickerTimer -= dt;
    if (flickerTimer <= 0) {
      if (proximity > 0.45 && Math.random() < 0.35) {
        flickerAmount = 0.25 + Math.random() * 0.5;
        flickerTimer = 0.07;
      } else if (player.battery < 22 && Math.random() < 0.28) {
        flickerAmount = 0.45 + Math.random() * 0.4;
        flickerTimer = 0.08;
      } else {
        flickerAmount = 1;
        flickerTimer = 0.12;
      }
    }

    // Atmospheric lightning flashes
    lightningTimer -= dt;
    if (lightningTimer <= 0) {
      lightningAlpha = 0.65 + Math.random() * 0.3;
      lightningTimer = 7 + Math.random() * 9;
      shakeMag = Math.max(shakeMag, 3.5);
      audio.playTone(95, 0.45, "sawtooth", 0.06, 36);
    }
    if (lightningAlpha > 0) {
      lightningAlpha = Math.max(0, lightningAlpha - dt * 1.45);
    }

    // Drift dust motes
    const worldW = COLS * TILE;
    const worldH = ROWS * TILE;
    for (const m of dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < 0) { m.y = worldH; m.x = Math.random() * worldW; }
      if (m.x < 0) m.x = worldW;
      if (m.x > worldW) m.x = 0;
    }

    // Subtle film static update
    if (Math.random() < 0.35) refreshNoise();

    shakeMag = Math.max(0, shakeMag - 12 * dt);
    updateHUD();
  }

  function cycleNearbyMirror() {
    const inRange = interactiveMirrors.filter(
      (m) => !m.used && Math.hypot(player.x - m.x, player.y - m.y) <= 96
    );
    if (inRange.length === 0) return;
    const idx = inRange.indexOf(nearbyMirror);
    nearbyMirror = inRange[(idx + 1) % inRange.length];
    audio.playClick();
  }

  function detectEntityWithMirror() {
    if (!nearbyMirror || nearbyMirror.used) {
      statusMessage = "NO MIRROR SELECTED — MOVE CLOSER";
      statusMessageTimer = 1.8;
      audio.playTone(150, 0.16, "square", 0.05, 95);
      return;
    }

    const m = nearbyMirror;
    const visibleTargets = getMirrorTargets(m);
    const target = visibleTargets.find(({ entity }) => !entity.detected) || visibleTargets[0] || null;
    const found = target ? target.entity : null;

    if (found) {
      revealEnemyTimer = 3.5;
      revealedEntityId = found.id;
      const newlyDetected = !found.detected;
      if (newlyDetected) {
        found.detected = true;
        targetsDetected++;
        detectionScore += 100;
        player.battery = Math.min(100, player.battery + 20);
      }
      lightningAlpha = Math.max(lightningAlpha, 0.45);
      shakeMag = Math.max(shakeMag, 3.5);
      if (currentLevel.isTutorial && tutorialStep < 2) {
        tutorialStep = 2;
        statusMessage = "TUTORIAL COMPLETE! COLLECT SHARDS & EXIT";
        statusMessageTimer = 4.0;
      } else if (newlyDetected) {
        statusMessage = `ENTITY ${found.id + 1} LOCATED • ${targetsDetected}/${entities.length} • +100`;
        statusMessageTimer = 2.8;
      } else {
        statusMessage = `ENTITY ${found.id + 1} ALREADY LOCATED • ${targetsDetected}/${entities.length}`;
        statusMessageTimer = 2.6;
      }
      audio.playShard();
    } else {
      shakeMag = Math.max(shakeMag, 2.5);
      statusMessage = "NO ENTITY IN REFLECTION — ROTATE [Z/C]";
      statusMessageTimer = 2.0;
      audio.playTone(130, 0.22, "sawtooth", 0.06, 72);
    }
  }

  function getMirrorTargets(mirror) {
    const nx = Math.sin(mirror.angle);
    const ny = -Math.cos(mirror.angle);
    const halfAngle = Math.cos(Math.PI / 4);
    return entities
      .map((ent) => {
        const dx = ent.x - mirror.x;
        const dy = ent.y - mirror.y;
        const dist = Math.hypot(dx, dy);
        const facing = dist > 0 ? (dx * nx + dy * ny) / dist : 0;
        return { ent, dx, dy, dist, facing };
      })
      .filter(({ ent, dist, facing }) =>
        dist <= 340 && facing >= halfAngle && hasLineOfSight(mirror.x, mirror.y, ent.x, ent.y)
      )
      .sort((a, b) => a.dist - b.dist)
      .map(({ ent, dx, dy }) => ({
        entity: ent,
        reflectionX: dx - 2 * (dx * nx + dy * ny) * nx,
        reflectionY: dy - 2 * (dx * nx + dy * ny) * ny,
      }));
  }

  function rotateMirror(mirror, deltaAngle) {
    mirror.angle = (mirror.angle + deltaAngle) % (Math.PI * 2);
    const deg = Math.round((((mirror.angle * 180) / Math.PI) % 360 + 360) % 360);
    if (currentLevel.isTutorial && tutorialStep === 0) {
      tutorialStep = 1;
      statusMessage = "STEP 2: WATCH REFLECTION & PRESS [SPACE]";
      statusMessageTimer = 4.0;
    } else {
      statusMessage = `MIRROR ROTATED • ${deg}°`;
      statusMessageTimer = 1.4;
    }
    audio.playClick();
  }

  function activateMirror(mirror) {
    mirror.used = true;
    player.battery = Math.min(100, player.battery + 28);
    revealEnemyTimer = 2.8;
    revealedEntityId = entities.length > 0 ? entities[0].id : null;
    lightningAlpha = Math.max(lightningAlpha, 0.55);
    shakeMag = Math.max(shakeMag, 4.5);
    statusMessage = "MIRROR REVEALED STALKER • +BATTERY";
    statusMessageTimer = 2.6;
    audio.playShard();
  }

  function updateHUD() {
    hudLevelEl.textContent = `LEVEL ${currentLevelIdx + 1} • ${currentLevel.name}`;
    hudShardsEl.textContent = `${shardsCollected} / ${shards.length} • ${detectionScore} PTS`;
    barBatteryEl.style.width = `${player.battery}%`;
    barStaminaEl.style.width = `${player.stamina}%`;
    if (statusMessageTimer > 0) {
      hudStatusEl.textContent = statusMessage;
      hudStatusEl.style.color = "#7ce0ff";
    } else if (hazards.some((h) => h.active && Math.hypot(player.x - h.x, player.y - h.y) < h.r + player.r + 30)) {
      hudStatusEl.textContent = "GLASS HAZARD: RED IS ACTIVE — KEEP CLEAR";
      hudStatusEl.style.color = "#ff6978";
    } else if (hazards.some((h) => h.warning && Math.hypot(player.x - h.x, player.y - h.y) < h.r + player.r + 30)) {
      hudStatusEl.textContent = "GLASS HAZARD MOVING — WAIT FOR RED TO FADE";
      hudStatusEl.style.color = "#ffe082";
    } else if (currentLevel.isTutorial && tutorialStep === 0) {
      hudStatusEl.textContent = "STEP 1: MOVE TO MIRROR & ROTATE [Z / C]";
      hudStatusEl.style.color = "#ffe082";
    } else if (currentLevel.isTutorial && tutorialStep === 1) {
      hudStatusEl.textContent = "STEP 2: OBSERVE REFLECTION & PRESS [SPACE]";
      hudStatusEl.style.color = "#ffe082";
    } else if (exitOpen) {
      hudStatusEl.textContent = `${targetsDetected}/${entities.length} ENTITIES FOUND • EXIT OPEN EAST`;
      hudStatusEl.style.color = targetsDetected === entities.length ? "#7ce0ff" : "#ffe082";
    } else if (enemy.state === "chase") {
      hudStatusEl.textContent = "IT SEES YOU";
      hudStatusEl.style.color = "#ff3b4e";
    } else {
      hudStatusEl.textContent = "FIND THE SHARDS";
      hudStatusEl.style.color = "#e8f1f5";
    }
  }

  // -----------------------------
  // Render Loop
  // -----------------------------
  function render() {
    ctx.fillStyle = "#030508";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sx = (Math.random() - 0.5) * shakeMag * 2;
    const sy = (Math.random() - 0.5) * shakeMag * 2;

    ctx.save();
    ctx.translate(Math.round(viewOffsetX + sx), Math.round(viewOffsetY + sy));
    ctx.scale(viewScale, viewScale);

    // Subtle maze outer frame glow
    ctx.strokeStyle = "rgba(124, 224, 255, 0.14)";
    ctx.lineWidth = 4;
    ctx.strokeRect(-2, -2, COLS * TILE + 4, ROWS * TILE + 4);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const px = x * TILE;
        const py = y * TILE;
        ctx.fillStyle = (x + y) % 2 === 0 ? "#10161d" : "#0b1117";
        ctx.fillRect(px, py, TILE, TILE);
        ctx.strokeStyle = "rgba(130, 175, 200, 0.05)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, TILE, TILE);
      }
    }

    if (exitOpen) {
      const pulse = 0.7 + Math.sin(elapsedTime * 5) * 0.3;
      ctx.save();
      ctx.fillStyle = `rgba(124, 224, 255, ${0.42 * pulse})`;
      ctx.shadowColor = "#7ce0ff";
      ctx.shadowBlur = 22;
      ctx.fillRect(20 * TILE, 13 * TILE, TILE, TILE);
      ctx.strokeStyle = "#bdf4ff";
      ctx.lineWidth = 3;
      ctx.strokeRect(20 * TILE + 2, 13 * TILE + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = "#e8fbff";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("EXIT", 20 * TILE + TILE / 2, 13 * TILE + TILE / 2);
      ctx.restore();
    } else {
      ctx.fillStyle = "#1b1416";
      ctx.fillRect(20 * TILE, 13 * TILE, TILE, TILE);
      ctx.strokeStyle = "rgba(255, 59, 78, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(20 * TILE + 4, 13 * TILE + 4, TILE - 8, TILE - 8);
    }

    renderReflections();
    renderHazards();
    renderInteractiveMirrors();

    for (const s of shards) {
      if (s.collected) continue;
      const bob = Math.sin(elapsedTime * 3.2 + s.pulse) * 4;
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.rotate(elapsedTime * 1.4 + s.pulse);
      ctx.fillStyle = "#b8f2ff";
      ctx.shadowColor = "#7ce0ff";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = getTile(x, y);
        if (t !== "1" && t !== "2") continue;
        const px = x * TILE;
        const py = y * TILE;
        if (t === "2") {
          const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
          grad.addColorStop(0, "#1c2c38");
          grad.addColorStop(0.45, "#426a82");
          grad.addColorStop(0.55, "#8cc8e0");
          grad.addColorStop(1, "#16222b");
          ctx.fillStyle = grad;
          ctx.fillRect(px, py, TILE, TILE);
          ctx.strokeStyle = "rgba(180, 235, 255, 0.55)";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
        } else {
          ctx.fillStyle = "#0a0d12";
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = "#121821";
          ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
          ctx.strokeStyle = "rgba(95, 120, 145, 0.22)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        }
      }
    }

    // Floating atmospheric dust motes
    for (const m of dustMotes) {
      ctx.fillStyle = `rgba(190, 225, 240, ${m.a})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    renderEnemy();
    renderPlayer();
    ctx.restore();

    renderLighting();

    // Lightning flash overlay
    if (lightningAlpha > 0) {
      ctx.fillStyle = `rgba(185, 220, 255, ${lightningAlpha * 0.28})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Subtle film static grain
    const pat = ctx.createPattern(noiseCanvas, "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (exitOpen && state === "playing") renderExitCompass();

    if (revealEnemyTimer > 0 && state === "playing") {
      const revealedEntity = entities.find((ent) => ent.id === revealedEntityId);
      if (revealedEntity) {
        const ex = viewOffsetX + revealedEntity.x * viewScale;
        const ey = viewOffsetY + revealedEntity.y * viewScale;
        const alpha = Math.min(1, revealEnemyTimer / 1.2) * (0.55 + Math.sin(elapsedTime * 12) * 0.25);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 59, 78, ${alpha})`;
        ctx.fillStyle = `rgba(255, 59, 78, ${alpha * 0.35})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ex, ey, 22 * viewScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function renderHazards() {
    for (const h of hazards) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 224, 130, 0.28)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      if (h.axis === "x") {
        ctx.moveTo(h.originX - h.travel, h.originY);
        ctx.lineTo(h.originX + h.travel, h.originY);
      } else {
        ctx.moveTo(h.originX, h.originY - h.travel);
        ctx.lineTo(h.originX, h.originY + h.travel);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(h.x, h.y);
      if (h.active) {
        const pulse = 0.65 + Math.sin(elapsedTime * 10 + h.phase) * 0.35;
        ctx.fillStyle = `rgba(255, 42, 68, ${0.34 * pulse})`;
        ctx.strokeStyle = `rgba(255, 80, 100, ${0.9 * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.warning) {
        ctx.fillStyle = "rgba(255, 190, 75, 0.2)";
        ctx.strokeStyle = "rgba(255, 210, 115, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = "rgba(155, 205, 228, 0.28)";
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, h.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  function renderInteractiveMirrors() {
    for (const m of interactiveMirrors) {
      const pulse = m.used ? 0.25 : 0.7 + Math.sin(elapsedTime * 3 + m.pulse) * 0.3;
      ctx.save();
      ctx.translate(m.x, m.y);

      // Rotate mirror frame & glass to its current angle
      ctx.save();
      ctx.rotate(m.angle);

      ctx.fillStyle = m.used ? "#1a2229" : "#223444";
      ctx.strokeStyle = m.used ? "rgba(120,145,160,0.4)" : `rgba(140, 228, 255, ${0.7 * pulse})`;
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -6, 32, 12);
      ctx.strokeRect(-16, -6, 32, 12);

      const glassGrad = ctx.createLinearGradient(-13, 0, 13, 0);
      if (m.used) {
        glassGrad.addColorStop(0, "#10161c");
        glassGrad.addColorStop(1, "#1c2630");
      } else {
        glassGrad.addColorStop(0, "#1b3a4f");
        glassGrad.addColorStop(0.5, "#96e8ff");
        glassGrad.addColorStop(1, "#163042");
      }
      ctx.fillStyle = glassGrad;
      ctx.fillRect(-13, -3, 26, 6);

      // Reflection direction ray / arrow from the mirror normal
      if (!m.used) {
        ctx.strokeStyle = nearbyMirror === m ? "rgba(255, 224, 130, 0.85)" : "rgba(124, 224, 255, 0.55)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(0, -48);
        ctx.stroke();
        ctx.setLineDash([]);

        // Arrowhead
        ctx.fillStyle = nearbyMirror === m ? "#ffe082" : "#7ce0ff";
        ctx.beginPath();
        ctx.moveTo(0, -54);
        ctx.lineTo(-4, -45);
        ctx.lineTo(4, -45);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Live Mirror Reflection Mechanic: show approaching entities reflected across this mirror's rotated plane
      if (!m.used) {
        for (const target of getMirrorTargets(m)) {
          const ent = target.entity;
          const rx = target.reflectionX;
          const ry = target.reflectionY;
          const alpha = Math.max(0.2, (1 - Math.hypot(rx, ry) / 340) * 0.85);

          ctx.save();
          ctx.globalAlpha = alpha;
          // Dashed reflection sightline from mirror to reflected entity image
          ctx.strokeStyle = "rgba(255, 70, 90, 0.35)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(rx, ry);
          ctx.stroke();
          ctx.setLineDash([]);

          // Ghostly reflected entity silhouette
          ctx.fillStyle = "rgba(255, 45, 70, 0.48)";
          ctx.shadowColor = "#ff2a44";
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(rx, ry, ent.r * 0.88, 0, Math.PI * 2);
          ctx.fill();

          // Bright reflected eyes
          ctx.fillStyle = "#ffdfe4";
          ctx.beginPath();
          ctx.arc(rx - 3.5, ry - 2, 1.8, 0, Math.PI * 2);
          ctx.arc(rx + 3.5, ry - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (!m.used && nearbyMirror === m && state === "playing") {
        // Clear pulsing selection ring
        const glow = 0.75 + Math.sin(elapsedTime * 8) * 0.25;
        ctx.strokeStyle = `rgba(255, 224, 130, ${glow})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + Math.sin(elapsedTime * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "rgba(6, 12, 18, 0.92)";
        ctx.strokeStyle = "#ffe082";
        ctx.lineWidth = 1.2;
        ctx.fillRect(-74, -46, 148, 17);
        ctx.strokeRect(-74, -46, 148, 17);
        ctx.fillStyle = "#ffe8a3";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("[Z/C] ROTATE • [SPACE] DETECT", 0, -37.5);
      }

      ctx.restore();
    }
  }

  function renderPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    // Subtle shoulders / jacket silhouette
    ctx.fillStyle = "#263847";
    ctx.beginPath();
    ctx.ellipse(0, 0, player.r * 0.85, player.r * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    // Flashlight barrel
    ctx.fillStyle = "#7a93a6";
    ctx.fillRect(8, -4, 12, 8);
    // Head / hood
    ctx.fillStyle = "#d9ecf5";
    ctx.beginPath();
    ctx.arc(0, 0, player.r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderEnemy() {
    for (const ent of entities) {
      const sway = Math.sin(elapsedTime * 5 + ent.phase) * 3;
      const dist = Math.hypot(player.x - ent.x, player.y - ent.y);
      ctx.save();
      ctx.translate(ent.x, ent.y + sway * 0.3);
      ctx.rotate(ent.angle);

      // Eerie crimson aura
      ctx.shadowColor = "#ff243c";
      ctx.shadowBlur = ent.state === "chase" ? 22 : 12;

      // Flowing tattered wraith cloak / tendrils
      ctx.fillStyle = "rgba(18, 6, 12, 0.94)";
      ctx.beginPath();
      ctx.arc(0, 0, ent.r, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.lineTo(-ent.r - 9, 8 + sway);
      ctx.lineTo(-ent.r - 3, 0);
      ctx.lineTo(-ent.r - 10, -8 - sway);
      ctx.closePath();
      ctx.fill();

      // Pale ghostly face mask
      ctx.fillStyle = ent.state === "chase" ? "#f2d8dc" : "#c7b8be";
      ctx.beginPath();
      ctx.ellipse(4, 0, 7, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glowing eyes
      ctx.fillStyle = dist < 220 || ent.state === "chase" ? "#ff1f38" : "#ff6b7a";
      ctx.beginPath();
      ctx.arc(7, -3.5, 2.3, 0, Math.PI * 2);
      ctx.arc(7, 3.5, 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function renderReflections() {
    const ghost = player.trail[0] || player;
    for (let i = 0; i < wallSegments.length; i++) {
      const seg = wallSegments[i];
      if (!seg.mirror) continue;
      const mx = (seg.x1 + seg.x2) * 0.5;
      const my = (seg.y1 + seg.y2) * 0.5;
      const d = Math.hypot(player.x - mx, player.y - my);
      if (d > 140) continue;

      let rx = ghost.x;
      let ry = ghost.y;
      if (seg.nx !== 0) rx = seg.x1 + (seg.x1 - ghost.x);
      else ry = seg.y1 + (seg.y1 - ghost.y);

      ctx.save();
      ctx.globalAlpha = Math.max(0.08, (1 - d / 140) * 0.45);
      ctx.fillStyle = "#8fdcff";
      ctx.beginPath();
      ctx.arc(rx, ry, player.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderLighting() {
    lightCtx.globalCompositeOperation = "source-over";
    // Slightly brighten darkness during atmospheric lightning flashes
    const darkness = Math.max(0.32, 0.92 - lightningAlpha * 0.65);
    lightCtx.fillStyle = `rgba(2, 4, 8, ${darkness})`;
    lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);

    const px = viewOffsetX + player.x * viewScale;
    const py = viewOffsetY + player.y * viewScale;

    lightCtx.globalCompositeOperation = "destination-out";

    const auraR = 96 * viewScale;
    const aura = lightCtx.createRadialGradient(px, py, 8 * viewScale, px, py, auraR);
    aura.addColorStop(0, "rgba(0,0,0,0.94)");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    lightCtx.fillStyle = aura;
    lightCtx.beginPath();
    lightCtx.arc(px, py, auraR, 0, Math.PI * 2);
    lightCtx.fill();

    if (player.flashlightOn && player.battery > 0) {
      const fov = 0.72;
      const rays = 64;
      const maxDist = 420 * flickerAmount;

      lightCtx.beginPath();
      lightCtx.moveTo(px, py);
      for (let i = 0; i <= rays; i++) {
        const a = player.angle - fov / 2 + (fov * i) / rays;
        const hit = castRay(player.x, player.y, a, maxDist);
        lightCtx.lineTo(viewOffsetX + hit.x * viewScale, viewOffsetY + hit.y * viewScale);
      }
      lightCtx.closePath();

      const cone = lightCtx.createRadialGradient(px, py, 16 * viewScale, px, py, maxDist * viewScale);
      cone.addColorStop(0, "rgba(0,0,0,1)");
      cone.addColorStop(0.75, "rgba(0,0,0,0.85)");
      cone.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = cone;
      lightCtx.fill();
    }

    ctx.drawImage(lightCanvas, 0, 0);
  }

  function renderExitCompass() {
    const angle = Math.atan2(exitPos.y - player.y, exitPos.x - player.x);
    const cx = canvas.width / 2 + Math.cos(angle) * 68;
    const cy = canvas.height / 2 + Math.sin(angle) * 68;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(124, 224, 255, 0.85)";
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // -----------------------------
  // Main Loop
  // -----------------------------
  function loop(ts) {
    if (!lastTime) lastTime = ts;
    const dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame(loop);
})();
