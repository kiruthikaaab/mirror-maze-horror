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
  const hudShardsEl = document.getElementById("hud-shards");
  const hudStatusEl = document.getElementById("hud-status");
  const barBatteryEl = document.getElementById("bar-battery");
  const barStaminaEl = document.getElementById("bar-stamina");
  const damageFlashEl = document.getElementById("damage-flash");

  const screenTitle = document.getElementById("screen-title");
  const screenGameOver = document.getElementById("screen-gameover");
  const screenVictory = document.getElementById("screen-victory");
  const gameoverStatsEl = document.getElementById("gameover-stats");
  const victoryStatsEl = document.getElementById("victory-stats");

  const btnStart = document.getElementById("btn-start");
  const btnRetry = document.getElementById("btn-retry");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnMute = document.getElementById("btn-mute");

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

      // Low ominous drone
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

      this.ambientGain.gain.value = this.muted ? 0 : 0.06;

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
        this.ambientGain.gain.setTargetAtTime(m ? 0 : 0.06, this.ctx.currentTime, 0.15);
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
  // Maze Map (1 = Dark Wall, 2 = Mirror Wall, 0 = Floor, E = Exit)
  // -----------------------------
  const TILE = 64;
  const MAP_STR = [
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
  ];

  const ROWS = MAP_STR.length;
  const COLS = MAP_STR[0].length;
  const WORLD_W = COLS * TILE;
  const WORLD_H = ROWS * TILE;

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

  // -----------------------------
  // Game State
  // -----------------------------
  let state = "title"; // title | playing | gameover | victory
  let lastTime = 0;
  let elapsedTime = 0;
  let shakeMag = 0;
  let flickerTimer = 0;
  let flickerAmount = 1;

  const keys = Object.create(null);
  const mouse = { x: 0, y: 0 };

  const player = {
    x: 0,
    y: 0,
    r: 14,
    angle: 0,
    speed: 145,
    sprintSpeed: 230,
    stamina: 100,
    battery: 100,
    flashlightOn: true,
    moving: false,
    sprinting: false,
    trail: [], // delayed reflection positions
  };

  const enemy = {
    x: 0,
    y: 0,
    r: 16,
    angle: 0,
    speed: 88,
    chaseSpeed: 142,
    state: "patrol", // patrol | chase
    alertTimer: 0,
    targetX: 0,
    targetY: 0,
    patrolIdx: 0,
    visible: false,
  };

  const PATROL_POINTS = [
    [10, 1],
    [19, 1],
    [19, 11],
    [10, 13],
    [1, 11],
    [1, 5],
    [10, 7],
    [15, 5],
  ];

  const SHARD_SPAWNS = [
    [1, 1],
    [19, 1],
    [10, 5],
    [1, 13],
    [15, 11],
  ];

  let shards = [];
  let shardsCollected = 0;
  let exitOpen = false;
  let exitPos = { x: 20 * TILE + TILE / 2, y: 13 * TILE + TILE / 2 };

  const cam = { x: 0, y: 0 };

  // Pre-build wall segments for raycasting & reflections
  const wallSegments = [];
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

  // -----------------------------
  // Resize Handling
  // -----------------------------
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
  }
  window.addEventListener("resize", resize);
  resize();

  // -----------------------------
  // Input Handling
  // -----------------------------
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (state === "playing") {
      if (k === "f") {
        player.flashlightOn = !player.flashlightOn;
        audio.playClick();
      }
      if (k === "m") {
        audio.toggleMute();
      }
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

  btnStart.addEventListener("click", startGame);
  btnRetry.addEventListener("click", startGame);
  btnPlayAgain.addEventListener("click", startGame);
  btnMute.addEventListener("click", () => audio.toggleMute());

  // -----------------------------
  // Setup / Reset
  // -----------------------------
  function resetGame() {
    elapsedTime = 0;
    shakeMag = 0;
    shardsCollected = 0;
    exitOpen = false;

    player.x = 1 * TILE + TILE / 2;
    player.y = 7 * TILE + TILE / 2;
    player.angle = 0;
    player.stamina = 100;
    player.battery = 100;
    player.flashlightOn = true;
    player.trail = [];

    enemy.x = 18 * TILE + TILE / 2;
    enemy.y = 3 * TILE + TILE / 2;
    enemy.state = "patrol";
    enemy.alertTimer = 0;
    enemy.patrolIdx = 0;

    shards = SHARD_SPAWNS.map(([tx, ty], i) => ({
      id: i,
      x: tx * TILE + TILE / 2,
      y: ty * TILE + TILE / 2,
      collected: false,
      pulse: i * 1.1,
    }));

    cam.x = player.x - canvas.width / 2;
    cam.y = player.y - canvas.height / 2;

    damageFlashEl.style.opacity = "0";
    updateHUD();
  }

  function startGame() {
    audio.init();
    resetGame();
    state = "playing";
    screenTitle.classList.add("hidden");
    screenGameOver.classList.add("hidden");
    screenVictory.classList.add("hidden");
    hudEl.classList.remove("hidden");
  }

  function endGame(victory) {
    state = victory ? "victory" : "gameover";
    hudEl.classList.add("hidden");
    if (victory) {
      audio.playVictory();
      victoryStatsEl.textContent = `Escaped in ${elapsedTime.toFixed(1)}s with all ${shards.length} shards.`;
      screenVictory.classList.remove("hidden");
    } else {
      audio.playJumpscare();
      damageFlashEl.style.opacity = "1";
      gameoverStatsEl.textContent = `Shards collected: ${shardsCollected} / ${shards.length}`;
      screenGameOver.classList.remove("hidden");
    }
  }

  // -----------------------------
  // Physics & Line-of-Sight
  // -----------------------------
  function moveWithCollisions(ent, dx, dy) {
    const r = ent.r;
    // X axis
    let nx = ent.x + dx;
    if (!collidesWall(nx, ent.y, r)) ent.x = nx;
    // Y axis
    let ny = ent.y + dy;
    if (!collidesWall(ent.x, ny, r)) ent.y = ny;
  }

  function collidesWall(cx, cy, r) {
    const minX = Math.floor((cx - r) / TILE);
    const maxX = Math.floor((cx + r) / TILE);
    const minY = Math.floor((cy - r) / TILE);
    const maxY = Math.floor((cy + r) / TILE);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (x === 20 && y === 13 && !exitOpen) return true; // Locked exit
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

    // Player aim
    const worldMouseX = mouse.x + cam.x;
    const worldMouseY = mouse.y + cam.y;
    player.angle = Math.atan2(worldMouseY - player.y, worldMouseX - player.x);

    // Movement input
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
      const spd = wantsSprint ? player.sprintSpeed : player.speed;
      moveWithCollisions(player, ix * spd * dt, iy * spd * dt);

      audio.stepTimer -= dt;
      if (audio.stepTimer <= 0) {
        audio.playStep(wantsSprint);
        audio.stepTimer = wantsSprint ? 0.26 : 0.42;
      }
    }

    // Stamina
    if (player.sprinting) {
      player.stamina = Math.max(0, player.stamina - 28 * dt);
    } else {
      player.stamina = Math.min(100, player.stamina + (player.moving ? 11 : 22) * dt);
    }

    // Delayed trail for eerie mirror reflection
    player.trail.push({ x: player.x, y: player.y, angle: player.angle });
    if (player.trail.length > 18) player.trail.shift();

    // Battery & subtle flicker
    if (player.flashlightOn) {
      player.battery = Math.max(0, player.battery - 2.6 * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        audio.playClick();
      }
    } else {
      player.battery = Math.min(100, player.battery + 6.5 * dt);
    }

    // Collect shards
    for (const s of shards) {
      if (!s.collected && Math.hypot(player.x - s.x, player.y - s.y) < player.r + 18) {
        s.collected = true;
        shardsCollected++;
        audio.playShard();
        shakeMag = Math.max(shakeMag, 4);
        if (shardsCollected >= shards.length) {
          exitOpen = true;
        }
      }
    }

    // Exit check
    if (exitOpen && Math.hypot(player.x - exitPos.x, player.y - exitPos.y) < 32) {
      endGame(true);
      return;
    }

    // Enemy AI
    const distToPlayer = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    const seesPlayer =
      distToPlayer < (player.flashlightOn ? 380 : 210) &&
      hasLineOfSight(enemy.x, enemy.y, player.x, player.y);
    const hearsPlayer = player.sprinting && distToPlayer < 260;

    if (seesPlayer || hearsPlayer) {
      enemy.state = "chase";
      enemy.alertTimer = 3.2;
      enemy.targetX = player.x;
      enemy.targetY = player.y;
    } else if (enemy.alertTimer > 0) {
      enemy.alertTimer -= dt;
      if (enemy.alertTimer <= 0) enemy.state = "patrol";
    }

    let tx = enemy.targetX;
    let ty = enemy.targetY;
    if (enemy.state === "patrol") {
      const pt = PATROL_POINTS[enemy.patrolIdx];
      tx = pt[0] * TILE + TILE / 2;
      ty = pt[1] * TILE + TILE / 2;
      if (Math.hypot(tx - enemy.x, ty - enemy.y) < 28) {
        enemy.patrolIdx = (enemy.patrolIdx + 1) % PATROL_POINTS.length;
      }
    }

    const dirAngle = Math.atan2(ty - enemy.y, tx - enemy.x);
    enemy.angle = dirAngle;
    const eSpd = enemy.state === "chase" ? enemy.chaseSpeed : enemy.speed;
    const ex = Math.cos(dirAngle) * eSpd * dt;
    const ey = Math.sin(dirAngle) * eSpd * dt;
    const prevX = enemy.x;
    const prevY = enemy.y;
    moveWithCollisions(enemy, ex, ey);
    // Simple wall-slide nudge if stuck
    if (Math.hypot(enemy.x - prevX, enemy.y - prevY) < eSpd * dt * 0.2) {
      moveWithCollisions(enemy, -Math.sin(dirAngle) * eSpd * dt * 0.8, Math.cos(dirAngle) * eSpd * dt * 0.8);
    }

    // Proximity horror effects
    const proximity = Math.max(0, 1 - distToPlayer / 320);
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

    // Flicker light when stalker is close or battery low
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

    // Catch check
    if (distToPlayer < player.r + enemy.r - 3) {
      endGame(false);
      return;
    }

    // Camera follow with subtle shake
    shakeMag = Math.max(0, shakeMag - 12 * dt);
    const sx = (Math.random() - 0.5) * shakeMag * 2;
    const sy = (Math.random() - 0.5) * shakeMag * 2;
    cam.x += (player.x - canvas.width / 2 - cam.x) * 0.14 + sx;
    cam.y += (player.y - canvas.height / 2 - cam.y) * 0.14 + sy;

    updateHUD();
  }

  function updateHUD() {
    hudShardsEl.textContent = `${shardsCollected} / ${shards.length}`;
    barBatteryEl.style.width = `${player.battery}%`;
    barStaminaEl.style.width = `${player.stamina}%`;
    if (exitOpen) {
      hudStatusEl.textContent = "EXIT UNLOCKED — RUN EAST";
      hudStatusEl.style.color = "#7ce0ff";
    } else if (enemy.state === "chase") {
      hudStatusEl.textContent = "IT SEES YOU";
      hudStatusEl.style.color = "#ff3b4e";
    } else {
      hudStatusEl.textContent = "FIND THE SHARDS";
      hudStatusEl.style.color = "#e6eef2";
    }
  }

  // -----------------------------
  // Render Loop
  // -----------------------------
  function render() {
    ctx.fillStyle = "#040608";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

    // Floor tiles
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const px = x * TILE;
        const py = y * TILE;
        const checker = (x + y) % 2 === 0;
        ctx.fillStyle = checker ? "#10161d" : "#0c1218";
        ctx.fillRect(px, py, TILE, TILE);
        ctx.strokeStyle = "rgba(130, 175, 200, 0.04)";
        ctx.strokeRect(px, py, TILE, TILE);
      }
    }

    // Exit portal
    if (exitOpen) {
      const pulse = 0.7 + Math.sin(elapsedTime * 5) * 0.3;
      ctx.fillStyle = `rgba(124, 224, 255, ${0.35 * pulse})`;
      ctx.fillRect(20 * TILE, 13 * TILE, TILE, TILE);
      ctx.strokeStyle = "#7ce0ff";
      ctx.lineWidth = 3;
      ctx.strokeRect(20 * TILE + 2, 13 * TILE + 2, TILE - 4, TILE - 4);
    } else {
      ctx.fillStyle = "#1b1416";
      ctx.fillRect(20 * TILE, 13 * TILE, TILE, TILE);
      ctx.strokeStyle = "rgba(255, 59, 78, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(20 * TILE + 4, 13 * TILE + 4, TILE - 8, TILE - 8);
    }

    // Mirror reflections (drawn before walls get clipped or lightly over nearby glass)
    renderReflections();

    // Shards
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

    // Walls
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = getTile(x, y);
        if (t !== "1" && t !== "2") continue;
        const px = x * TILE;
        const py = y * TILE;
        if (t === "2") {
          // Mirror wall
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
          // Solid dark wall
          ctx.fillStyle = "#0a0d11";
          ctx.fillRect(px, py, TILE, TILE);
          ctx.strokeStyle = "rgba(80, 100, 120, 0.2)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        }
      }
    }

    // Entity (Stalker)
    renderEnemy();

    // Player
    renderPlayer();

    ctx.restore();

    // Dynamic lighting & flashlight mask
    renderLighting();

    // Subtle compass arrow toward exit once unlocked
    if (exitOpen && state === "playing") {
      renderExitCompass();
    }
  }

  function renderPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    ctx.fillStyle = "#d9ecf5";
    ctx.beginPath();
    ctx.arc(0, 0, player.r, 0, Math.PI * 2);
    ctx.fill();
    // Flashlight barrel
    ctx.fillStyle = "#556878";
    ctx.fillRect(8, -4, 10, 8);
    ctx.restore();
  }

  function renderEnemy() {
    const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.angle);
    ctx.fillStyle = "rgba(15, 5, 10, 0.92)";
    ctx.shadowColor = "#ff2a44";
    ctx.shadowBlur = enemy.state === "chase" ? 20 : 10;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.r, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eyes
    ctx.fillStyle = dist < 240 ? "#ff2a44" : "#ff6b7a";
    ctx.beginPath();
    ctx.arc(7, -5, 3, 0, Math.PI * 2);
    ctx.arc(7, 5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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
      if (seg.nx !== 0) {
        rx = seg.x1 + (seg.x1 - ghost.x);
      } else {
        ry = seg.y1 + (seg.y1 - ghost.y);
      }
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
    lightCtx.fillStyle = "rgba(2, 4, 7, 0.95)";
    lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);

    const px = player.x - cam.x;
    const py = player.y - cam.y;

    lightCtx.globalCompositeOperation = "destination-out";

    // Soft personal aura
    const aura = lightCtx.createRadialGradient(px, py, 8, px, py, 88);
    aura.addColorStop(0, "rgba(0,0,0,0.92)");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    lightCtx.fillStyle = aura;
    lightCtx.beginPath();
    lightCtx.arc(px, py, 88, 0, Math.PI * 2);
    lightCtx.fill();

    // Raycasted flashlight cone
    if (player.flashlightOn && player.battery > 0) {
      const fov = 0.72;
      const rays = 64;
      const maxDist = 420 * flickerAmount;

      lightCtx.beginPath();
      lightCtx.moveTo(px, py);
      for (let i = 0; i <= rays; i++) {
        const a = player.angle - fov / 2 + (fov * i) / rays;
        const hit = castRay(player.x, player.y, a, maxDist);
        lightCtx.lineTo(hit.x - cam.x, hit.y - cam.y);
      }
      lightCtx.closePath();

      const cone = lightCtx.createRadialGradient(px, py, 16, px, py, maxDist);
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

  resetGame();
  requestAnimationFrame(loop);
})();
