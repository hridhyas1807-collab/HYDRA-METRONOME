/* HYDRA METRONOME (G1552)
 * Confluent-canal metronome resource & rhythm-physics game
 */

(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 1200;
  const HEIGHT = 720;

  const COLORS = {
    bgDeep: "#071923",
    bgCanal: "#0c2e40",
    waterLight: "#1b6a82",
    waterFoam: "#53d8fb",
    brass: "#d4a64a",
    brassBright: "#f4d27a",
    brassDark: "#7a581c",
    teal: "#33d1c6",
    coral: "#ff6b6b",
    emerald: "#4ade80",
    text: "#e9f4f8",
    muted: "#95b2c2",
  };

  const GameState = {
    MENU: "MENU",
    LEVEL_SELECT: "LEVEL_SELECT",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_WON: "GAME_WON",
    GAME_OVER: "GAME_OVER",
  };

  const state = {
    current: GameState.MENU,
    unlockedLevel: 1,
    currentLevelIndex: 0,
    score: 0,
    lives: 3,
    timer: 0,
    waterLevel: 0.25,
    muted: false,
    buttons: [],
    feedback: [],
    particles: [],
  };

  const levelRuntime = {
    weights: [],
    selectedWeightIndex: 0,
    bumpers: [],
    platforms: [],
    floodgates: [],
    hazards: [],
    nodes: [],
    channels: [],
    bpm: 72,
    beatPhase: 0,
    beatTimer: 0,
    tempoSchedule: null,
    waterRiseRate: 0,
    hintText: "",
  };

  function createWeight(railX, railY, railWidth, aimAngle = -Math.PI / 4) {
    return {
      railX,
      railY,
      railWidth,
      x: railX,
      y: railY,
      vx: 0,
      vy: 0,
      radius: 15,
      launched: false,
      reboundCount: 0,
      aimAngle,
      trail: [],
    };
  }

  function resetWeight(w) {
    w.x = Math.max(w.railX - w.railWidth / 2, Math.min(w.railX + w.railWidth / 2, w.x));
    w.y = w.railY;
    w.vx = 0;
    w.vy = 0;
    w.launched = false;
    w.reboundCount = 0;
    w.trail = [];
  }

  function launchWeight(w) {
    if (w.launched) return;
    const speed = 560;
    w.vx = Math.cos(w.aimAngle) * speed;
    w.vy = Math.sin(w.aimAngle) * speed;
    w.launched = true;
    w.reboundCount = 0;
    w.trail = [];
  }

  function updateWeights(dt) {
    for (const w of levelRuntime.weights) {
      if (!w.launched) continue;

      w.trail.push({ x: w.x, y: w.y });
      if (w.trail.length > 14) w.trail.shift();

      w.x += w.vx * dt;
      w.y += w.vy * dt;

      // Keep inside playfield bounds (top HUD is 72px)
      if (w.x - w.radius < 12) {
        w.x = 12 + w.radius;
        w.vx = Math.abs(w.vx);
      } else if (w.x + w.radius > WIDTH - 12) {
        w.x = WIDTH - 12 - w.radius;
        w.vx = -Math.abs(w.vx);
      }
      if (w.y - w.radius < 78) {
        w.y = 78 + w.radius;
        w.vy = Math.abs(w.vy);
      } else if (w.y + w.radius > HEIGHT - 12) {
        resetWeight(w);
      }

      resolveBumperCollisions(w);
      checkHazardCollisions(w);
      checkPlatformCollisions(w);
    }
  }

  function renderWeights() {
    for (let i = 0; i < levelRuntime.weights.length; i++) {
      const w = levelRuntime.weights[i];
      const isSelected = i === levelRuntime.selectedWeightIndex;

      // Brass rail
      ctx.save();
      ctx.strokeStyle = isSelected ? COLORS.brassBright : COLORS.brassDark;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w.railX - w.railWidth / 2, w.railY);
      ctx.lineTo(w.railX + w.railWidth / 2, w.railY);
      ctx.stroke();

      // Aim guide when not launched
      if (!w.launched) {
        ctx.strokeStyle = isSelected ? "rgba(51, 209, 198, 0.55)" : "rgba(51, 209, 198, 0.2)";
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(w.x, w.y);
        ctx.lineTo(w.x + Math.cos(w.aimAngle) * 110, w.y + Math.sin(w.aimAngle) * 110);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Motion trail
      for (let t = 0; t < w.trail.length; t++) {
        const pt = w.trail[t];
        const alpha = ((t + 1) / w.trail.length) * 0.35;
        ctx.fillStyle = w.reboundCount > 0 ? `rgba(51, 209, 198, ${alpha})` : `rgba(244, 210, 122, ${alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, w.radius * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pendulum weight body
      ctx.fillStyle = w.reboundCount > 0 ? COLORS.teal : COLORS.brassBright;
      ctx.strokeStyle = isSelected ? "#ffffff" : COLORS.brassDark;
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner rivet
      ctx.fillStyle = COLORS.bgDeep;
      ctx.beginPath();
      ctx.arc(w.x, w.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function createBumper(x, y, length, angle, moveAxis = null, moveAmp = 0, moveSpeed = 0) {
    return {
      baseX: x,
      baseY: y,
      x,
      y,
      length,
      angle,
      thickness: 10,
      moveAxis,
      moveAmp,
      moveSpeed,
      flash: 0,
    };
  }

  function updateBumpers(dt) {
    for (const b of levelRuntime.bumpers) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3);
      if (b.moveAxis === "x") {
        b.x = b.baseX + Math.sin(elapsed * b.moveSpeed) * b.moveAmp;
      } else if (b.moveAxis === "y") {
        b.y = b.baseY + Math.sin(elapsed * b.moveSpeed) * b.moveAmp;
      }
    }
  }

  function renderBumpers() {
    for (const b of levelRuntime.bumpers) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      ctx.fillStyle = b.flash > 0 ? COLORS.teal : COLORS.brass;
      ctx.strokeStyle = b.flash > 0 ? "#ffffff" : COLORS.brassBright;
      ctx.lineWidth = 2;
      roundRect(ctx, -b.length / 2, -b.thickness / 2, b.length, b.thickness, 5);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq === 0) return { x: ax, y: ay };
    let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return { x: ax + t * abx, y: ay + t * aby };
  }

  function resolveBumperCollisions(w) {
    for (const b of levelRuntime.bumpers) {
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      const half = b.length / 2;
      const ax = b.x - cos * half;
      const ay = b.y - sin * half;
      const bx = b.x + cos * half;
      const by = b.y + sin * half;

      const cp = closestPointOnSegment(w.x, w.y, ax, ay, bx, by);
      const dx = w.x - cp.x;
      const dy = w.y - cp.y;
      const dist = Math.hypot(dx, dy);
      const minDist = w.radius + b.thickness / 2;

      if (dist < minDist && dist > 0.0001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        w.x += nx * overlap;
        w.y += ny * overlap;

        const dot = w.vx * nx + w.vy * ny;
        if (dot < 0) {
          w.vx -= 2 * dot * nx;
          w.vy -= 2 * dot * ny;
          w.reboundCount += 1;
          b.flash = 1;
          spawnParticles(cp.x, cp.y, COLORS.teal, 10);
          if (typeof playSound === "function") playSound("rebound");
        }
      }
    }
  }

  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 160;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
        size: 2 + Math.random() * 3,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  function renderParticles() {
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function updateMetronome(dt) {
    if (levelRuntime.tempoSchedule) {
      const sched = levelRuntime.tempoSchedule;
      sched.timer += dt;
      if (sched.timer >= sched.interval) {
        sched.timer -= sched.interval;
        sched.index = (sched.index + 1) % sched.bpms.length;
        levelRuntime.bpm = sched.bpms[sched.index];
        addFeedback(WIDTH / 2, 118, `TEMPO SHIFT: ${levelRuntime.bpm} BPM`, COLORS.brassBright);
      }
    }

    const beatInterval = 60 / levelRuntime.bpm;
    levelRuntime.beatTimer += dt;
    if (levelRuntime.beatTimer >= beatInterval) {
      levelRuntime.beatTimer -= beatInterval;
      if (typeof playSound === "function") playSound("tick");
    }
    levelRuntime.beatPhase = levelRuntime.beatTimer / beatInterval;
  }

  function isInSyncWindow(tolerance = 0.28) {
    const p = levelRuntime.beatPhase;
    return p <= tolerance || p >= 1 - tolerance;
  }

  function renderMetronomeNodes() {
    const swing = Math.sin(levelRuntime.beatPhase * Math.PI * 2) * 0.45;
    const onBeat = isInSyncWindow(0.22);

    for (const node of levelRuntime.nodes) {
      ctx.save();
      ctx.translate(node.x, node.y);

      // Brass housing
      ctx.fillStyle = "#102836";
      ctx.strokeStyle = onBeat ? COLORS.teal : COLORS.brass;
      ctx.lineWidth = onBeat ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Swinging pendulum arm
      ctx.rotate(swing);
      ctx.strokeStyle = COLORS.brassBright;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(0, -22);
      ctx.stroke();

      ctx.fillStyle = onBeat ? COLORS.teal : COLORS.brassBright;
      ctx.beginPath();
      ctx.arc(0, -14, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function createPlatform(x, y, radius = 34, tolerance = 0.3) {
    return {
      x,
      y,
      radius,
      tolerance,
      activated: false,
      pulse: 0,
    };
  }

  function addFeedback(x, y, text, color = COLORS.teal) {
    state.feedback.push({ x, y, text, color, life: 1.1 });
  }

  function updateFeedback(dt) {
    for (let i = state.feedback.length - 1; i >= 0; i--) {
      const f = state.feedback[i];
      f.y -= 28 * dt;
      f.life -= dt;
      if (f.life <= 0) state.feedback.splice(i, 1);
    }
  }

  function renderFeedback() {
    for (const f of state.feedback) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.fillStyle = f.color;
      ctx.font = "700 16px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function checkPlatformCollisions(w) {
    for (const p of levelRuntime.platforms) {
      if (p.activated) continue;
      const dist = Math.hypot(w.x - p.x, w.y - p.y);
      if (dist <= w.radius + p.radius) {
        if (w.reboundCount < 1) {
          addFeedback(p.x, p.y - 36, "DIRECT HIT! REBOUND REQUIRED", COLORS.coral);
          spawnParticles(p.x, p.y, COLORS.coral, 10);
          if (typeof playSound === "function") playSound("fail");
          resetWeight(w);
          return;
        }

        if (isInSyncWindow(p.tolerance)) {
          p.activated = true;
          p.pulse = 1;
          state.score += 250 + w.reboundCount * 50;
          addFeedback(p.x, p.y - 36, `SYNCED! +${250 + w.reboundCount * 50}`, COLORS.emerald);
          spawnParticles(p.x, p.y, COLORS.emerald, 20);
          if (typeof playSound === "function") playSound("sync");
          resetWeight(w);
          checkLevelCompletion();
        } else {
          state.lives -= 1;
          addFeedback(p.x, p.y - 36, "OFF BEAT! WATCH TEMPO", COLORS.coral);
          spawnParticles(p.x, p.y, COLORS.coral, 12);
          if (typeof playSound === "function") playSound("fail");
          resetWeight(w);
          if (state.lives <= 0) {
            setState(GameState.GAME_OVER);
          }
        }
        return;
      }
    }
  }

  function checkLevelCompletion() {
    if (levelRuntime.platforms.length > 0 && levelRuntime.platforms.every((p) => p.activated)) {
      state.score += Math.max(0, Math.floor(state.timer * 5));
      if (state.currentLevelIndex + 1 >= 3) {
        setState(GameState.GAME_WON);
      } else {
        state.unlockedLevel = Math.max(state.unlockedLevel, state.currentLevelIndex + 2);
        setState(GameState.LEVEL_COMPLETE);
      }
    }
  }

  function renderPlatforms() {
    const onBeat = isInSyncWindow(0.28);
    for (const p of levelRuntime.platforms) {
      ctx.save();
      // Outer sync ring
      const ringRadius = p.radius + 8 + Math.sin(levelRuntime.beatPhase * Math.PI * 2) * 4;
      ctx.strokeStyle = p.activated
        ? COLORS.emerald
        : onBeat
          ? "rgba(51, 209, 198, 0.9)"
          : "rgba(212, 166, 74, 0.35)";
      ctx.lineWidth = p.activated ? 3 : onBeat ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Platform disc
      ctx.fillStyle = p.activated ? "rgba(74, 222, 128, 0.28)" : "rgba(12, 46, 64, 0.88)";
      ctx.strokeStyle = p.activated ? COLORS.emerald : COLORS.brassBright;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.activated ? COLORS.emerald : COLORS.text;
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.activated ? "SYNCED" : "TARGET", p.x, p.y);
      ctx.restore();
    }
  }

  function loadLevel(index) {
    state.currentLevelIndex = index;
    state.lives = 3;
    state.feedback = [];
    state.particles = [];
    levelRuntime.selectedWeightIndex = 0;
    levelRuntime.beatTimer = 0;
    levelRuntime.beatPhase = 0;
    levelRuntime.floodgates = [];
    levelRuntime.hazards = [];
    levelRuntime.tempoSchedule = null;

    if (index === 0) {
      // LEVEL 1: CANAL APPRENTICE (Tutorial)
      state.timer = 120;
      state.waterLevel = 0.15;
      levelRuntime.bpm = 72;
      levelRuntime.waterRiseRate = 0;
      levelRuntime.channels = [{ y: 360, h: 150, curve: 18 }];
      levelRuntime.nodes = [{ x: 600, y: 155 }];
      levelRuntime.weights = [createWeight(600, 610, 320, -Math.PI / 3)];
      levelRuntime.bumpers = [
        createBumper(320, 260, 140, Math.PI / 5),
        createBumper(880, 260, 140, -Math.PI / 5),
      ];
      levelRuntime.platforms = [
        createPlatform(230, 420, 36, 0.36),
        createPlatform(970, 420, 36, 0.36),
      ];
      levelRuntime.hintText =
        "TUTORIAL: Slide weight (A/D or Drag), aim at a brass bumper (W/S), press SPACE on the beat!";
    } else if (index === 1) {
      // LEVEL 2: BRAIDED CURRENT (Intermediate)
      state.timer = 110;
      state.waterLevel = 0.25;
      levelRuntime.bpm = 88;
      levelRuntime.tempoSchedule = {
        bpms: [88, 104, 80],
        interval: 12,
        timer: 0,
        index: 0,
      };
      levelRuntime.waterRiseRate = 0.002;
      levelRuntime.channels = [
        { y: 240, h: 110, curve: 32 },
        { y: 450, h: 115, curve: -32 },
      ];
      levelRuntime.nodes = [
        { x: 400, y: 150 },
        { x: 800, y: 150 },
      ];
      levelRuntime.weights = [
        createWeight(340, 610, 240, -Math.PI / 3),
        createWeight(860, 610, 240, (-2 * Math.PI) / 3),
      ];
      levelRuntime.bumpers = [
        createBumper(240, 250, 125, Math.PI / 4, "y", 40, 1.4),
        createBumper(600, 220, 140, 0, "x", 65, 1.2),
        createBumper(960, 250, 125, -Math.PI / 4, "y", 40, 1.4),
      ];
      levelRuntime.platforms = [
        createPlatform(170, 410, 32, 0.26),
        createPlatform(600, 410, 32, 0.26),
        createPlatform(1030, 410, 32, 0.26),
      ];
      levelRuntime.hintText =
        "BRAIDED CURRENT: Click either weight or press TAB to switch. Watch moving bumpers!";
    } else if (index === 2) {
      // LEVEL 3: HYDRA'S FINAL RHYTHM (Advanced)
      state.timer = 105;
      state.waterLevel = 0.28;
      levelRuntime.bpm = 104;
      levelRuntime.tempoSchedule = {
        bpms: [104, 122, 92, 130],
        interval: 8,
        timer: 0,
        index: 0,
      };
      levelRuntime.waterRiseRate = 0.0055;
      levelRuntime.channels = [
        { y: 200, h: 92, curve: 34 },
        { y: 360, h: 96, curve: -36 },
        { y: 520, h: 92, curve: 28 },
      ];
      levelRuntime.nodes = [
        { x: 300, y: 145 },
        { x: 600, y: 145 },
        { x: 900, y: 145 },
      ];
      levelRuntime.weights = [
        createWeight(320, 620, 220, -Math.PI / 3),
        createWeight(880, 620, 220, (-2 * Math.PI) / 3),
      ];
      levelRuntime.bumpers = [
        createBumper(210, 250, 120, Math.PI / 4, "y", 42, 1.7),
        createBumper(470, 200, 120, -Math.PI / 6, "x", 50, 1.5),
        createBumper(730, 200, 120, Math.PI / 6, "x", 50, 1.5),
        createBumper(990, 250, 120, -Math.PI / 4, "y", 42, 1.7),
      ];
      levelRuntime.floodgates = [
        createFloodgate(420, 360, 76, 22, 55, 1.8),
        createFloodgate(780, 360, 76, 22, 55, -1.8),
        createFloodgate(600, 495, 90, 20, 0, 0),
      ];
      levelRuntime.platforms = [
        createPlatform(145, 420, 30, 0.22),
        createPlatform(440, 280, 30, 0.22),
        createPlatform(760, 280, 30, 0.22),
        createPlatform(1055, 420, 30, 0.22),
      ];
      levelRuntime.hintText =
        "HYDRA'S FINAL RHYTHM: Avoid silted floodgates, beat the rising water, and sync all 4 platforms!";
    }
  }

  function createFloodgate(x, y, w, h, moveAmp = 0, moveSpeed = 0) {
    return {
      baseX: x,
      baseY: y,
      x,
      y,
      w,
      h,
      moveAmp,
      moveSpeed,
    };
  }

  function updateHazards(dt) {
    for (const fg of levelRuntime.floodgates) {
      if (fg.moveAmp > 0) {
        fg.x = fg.baseX + Math.sin(elapsed * fg.moveSpeed) * fg.moveAmp;
      }
    }
  }

  function checkHazardCollisions(w) {
    for (const fg of levelRuntime.floodgates) {
      const closestX = Math.max(fg.x - fg.w / 2, Math.min(w.x, fg.x + fg.w / 2));
      const closestY = Math.max(fg.y - fg.h / 2, Math.min(w.y, fg.y + fg.h / 2));
      const dist = Math.hypot(w.x - closestX, w.y - closestY);
      if (dist <= w.radius) {
        state.lives -= 1;
        addFeedback(fg.x, fg.y - 24, "SILTED FLOODGATE! -1 LIFE", COLORS.coral);
        spawnParticles(w.x, w.y, COLORS.coral, 14);
        if (typeof playSound === "function") playSound("fail");
        resetWeight(w);
        if (state.lives <= 0) {
          setState(GameState.GAME_OVER);
        }
        return;
      }
    }
  }

  function renderHazards() {
    for (const fg of levelRuntime.floodgates) {
      ctx.save();
      ctx.fillStyle = "#2b1d16";
      ctx.strokeStyle = COLORS.coral;
      ctx.lineWidth = 2;
      roundRect(ctx, fg.x - fg.w / 2, fg.y - fg.h / 2, fg.w, fg.h, 6);
      ctx.fill();
      ctx.stroke();

      // Hazard stripes
      ctx.fillStyle = "rgba(255, 107, 107, 0.35)";
      ctx.fillRect(fg.x - fg.w / 2 + 6, fg.y - 4, fg.w - 12, 8);
      ctx.restore();
    }
  }

  function renderHUD() {
    const levelNames = ["1: CANAL APPRENTICE", "2: BRAIDED CURRENT", "3: HYDRA'S FINAL RHYTHM"];
    const syncedCount = levelRuntime.platforms.filter((p) => p.activated).length;
    const totalCount = levelRuntime.platforms.length;
    const onBeat = isInSyncWindow(0.25);

    ctx.save();
    ctx.fillStyle = "rgba(6, 19, 28, 0.88)";
    ctx.fillRect(0, 0, WIDTH, 68);
    ctx.strokeStyle = "rgba(212, 166, 74, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 68);
    ctx.lineTo(WIDTH, 68);
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // Level & Objectives
    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "700 15px 'Segoe UI', sans-serif";
    ctx.fillText(levelNames[state.currentLevelIndex] || "LEVEL", 18, 22);

    ctx.fillStyle = COLORS.teal;
    ctx.font = "600 13px 'Segoe UI', sans-serif";
    ctx.fillText(`SYNCED: ${syncedCount}/${totalCount} PLATFORMS`, 18, 46);

    // Score & Timer
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 16px 'Segoe UI', sans-serif";
    ctx.fillText(`SCORE: ${state.score}`, 290, 22);

    ctx.fillStyle = state.timer < 20 ? COLORS.coral : COLORS.muted;
    ctx.font = "600 14px 'Segoe UI', sans-serif";
    ctx.fillText(`TIME: ${Math.ceil(state.timer)}s`, 290, 46);

    // Metronome BPM + Beat Dot
    ctx.fillStyle = onBeat ? COLORS.teal : COLORS.brassBright;
    ctx.beginPath();
    ctx.arc(465, 34, onBeat ? 9 : 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.text;
    ctx.font = "700 15px 'Segoe UI', sans-serif";
    ctx.fillText(`${levelRuntime.bpm} BPM`, 484, 22);
    ctx.fillStyle = onBeat ? COLORS.teal : COLORS.muted;
    ctx.font = "600 12px 'Segoe UI', sans-serif";
    ctx.fillText(onBeat ? "BEAT WINDOW: OPEN" : "WAIT FOR BEAT", 484, 46);

    // Water Level Bar
    ctx.fillStyle = COLORS.muted;
    ctx.font = "600 12px 'Segoe UI', sans-serif";
    ctx.fillText(`WATER: ${Math.round(state.waterLevel * 100)}%`, 660, 20);
    ctx.fillStyle = "#0e2938";
    roundRect(ctx, 660, 34, 150, 14, 4);
    ctx.fill();
    ctx.fillStyle = state.waterLevel > 0.75 ? COLORS.coral : COLORS.waterFoam;
    roundRect(ctx, 660, 34, 150 * Math.min(1, state.waterLevel), 14, 4);
    ctx.fill();

    // Lives
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 14px 'Segoe UI', sans-serif";
    ctx.fillText("LIVES:", 845, 34);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < state.lives ? COLORS.coral : "rgba(255, 255, 255, 0.15)";
      ctx.beginPath();
      ctx.arc(912 + i * 22, 34, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    drawButton(WIDTH - 196, 16, 84, 36, state.muted ? "UNMUTE" : "MUTE", () => {
      state.muted = !state.muted;
    }, "secondary");

    drawButton(WIDTH - 100, 16, 84, 36, "PAUSE", () => {
      setState(GameState.PAUSED);
    }, "secondary");
  }

  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playSound(type) {
    if (state.muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === "tick") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === "rebound") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.08);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "sync") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.07);
      osc.frequency.setValueAtTime(783.99, now + 0.14);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now);
      osc.stop(now + 0.34);
    } else if (type === "fail") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.2);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  function renderOverlay(title, subtitle, buttons) {
    ctx.save();
    ctx.fillStyle = "rgba(5, 16, 24, 0.78)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "#0b2230";
    ctx.strokeStyle = COLORS.brassBright;
    ctx.lineWidth = 2;
    roundRect(ctx, WIDTH / 2 - 260, 170, 520, 360, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "800 36px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, WIDTH / 2, 235);

    ctx.fillStyle = COLORS.text;
    ctx.font = "500 16px 'Segoe UI', sans-serif";
    ctx.fillText(subtitle, WIDTH / 2, 280);
    ctx.restore();

    buttons.forEach((btn, idx) => {
      drawButton(
        WIDTH / 2 - 125,
        325 + idx * 60,
        250,
        46,
        btn.label,
        btn.onClick,
        btn.variant || "primary"
      );
    });
  }

  let lastTime = 0;
  let elapsed = 0;

  function setState(nextState) {
    state.current = nextState;
    state.buttons = [];
  }

  function renderMenu() {
    ctx.save();
    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "800 54px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HYDRA METRONOME", WIDTH / 2, 165);

    ctx.fillStyle = COLORS.teal;
    ctx.font = "600 18px 'Segoe UI', sans-serif";
    ctx.fillText("G1552  •  CONFLUENT-CANAL RHYTHM & REBOUND ENGINEERING", WIDTH / 2, 208);

    ctx.fillStyle = "rgba(12, 46, 64, 0.72)";
    ctx.strokeStyle = "rgba(212, 166, 74, 0.45)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, WIDTH / 2 - 310, 245, 620, 150, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.text;
    ctx.font = "400 16px 'Segoe UI', sans-serif";
    ctx.fillText("Slide pendulum weights along metronome arrays and launch them", WIDTH / 2, 282);
    ctx.fillText("off angled brass bumpers to synchronize platforms to shifting tempos.", WIDTH / 2, 308);
    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "600 15px 'Segoe UI', sans-serif";
    ctx.fillText("RULE: Direct hits fail! Indirect bumper rebounds are required.", WIDTH / 2, 344);
    ctx.fillStyle = COLORS.muted;
    ctx.font = "400 14px 'Segoe UI', sans-serif";
    ctx.fillText("Controls: Mouse Drag / WASD / Arrows • Space: Launch • R: Restart • Esc: Pause", WIDTH / 2, 374);

    drawButton(WIDTH / 2 - 130, 430, 260, 52, "START EXPEDITION", () => {
      loadLevel(0);
      setState(GameState.PLAYING);
    });

    drawButton(
      WIDTH / 2 - 130,
      498,
      260,
      48,
      "SELECT CANAL LOCK",
      () => setState(GameState.LEVEL_SELECT),
      "secondary"
    );
    ctx.restore();
  }

  function renderLevelSelect() {
    ctx.save();
    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "700 38px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SELECT AQUEDUCT SECTOR", WIDTH / 2, 120);

    const titles = [
      "1. CANAL APPRENTICE (Tutorial)",
      "2. BRAIDED CURRENT (Intermediate)",
      "3. HYDRA'S FINAL RHYTHM (Hard)",
    ];

    for (let i = 0; i < 3; i++) {
      const unlocked = i + 1 <= state.unlockedLevel;
      const label = unlocked ? titles[i] : `${titles[i]} [LOCKED]`;
      drawButton(
        WIDTH / 2 - 220,
        200 + i * 82,
        440,
        58,
        label,
        () => {
          if (unlocked) {
            loadLevel(i);
            setState(GameState.PLAYING);
          }
        },
        unlocked ? "primary" : "secondary"
      );
    }

    drawButton(WIDTH / 2 - 110, 480, 220, 46, "BACK TO MENU", () => setState(GameState.MENU), "secondary");
    ctx.restore();
  }

  function drawButton(x, y, w, h, label, onClick, variant = "primary") {
    state.buttons.push({ x, y, w, h, onClick });
    const hover =
      pointer.x >= x &&
      pointer.x <= x + w &&
      pointer.y >= y &&
      pointer.y <= y + h;

    ctx.save();
    ctx.fillStyle =
      variant === "primary"
        ? hover
          ? "rgba(212, 166, 74, 0.34)"
          : "rgba(212, 166, 74, 0.2)"
        : hover
          ? "rgba(51, 209, 198, 0.25)"
          : "rgba(12, 46, 64, 0.78)";
    ctx.strokeStyle = variant === "primary" ? COLORS.brassBright : COLORS.teal;
    ctx.lineWidth = hover ? 2.5 : 1.5;

    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.text;
    ctx.font = "600 18px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + w / 2, y + h / 2);
    ctx.restore();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  const pointer = {
    x: 0,
    y: 0,
    down: false,
    draggingWeightIndex: -1,
  };

  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener("mousemove", (e) => {
    const pos = getCanvasPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;

    if (
      state.current === GameState.PLAYING &&
      pointer.down &&
      pointer.draggingWeightIndex >= 0
    ) {
      const w = levelRuntime.weights[pointer.draggingWeightIndex];
      if (w && !w.launched) {
        w.x = Math.max(w.railX - w.railWidth / 2, Math.min(w.railX + w.railWidth / 2, pos.x));
        const dy = pos.y - w.y;
        const dx = pos.x - w.x;
        if (Math.abs(dy) > 12) {
          w.aimAngle = Math.max(-Math.PI + 0.25, Math.min(-0.25, Math.atan2(dy, dx || 0.001)));
        }
      }
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    const pos = getCanvasPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.down = true;

    for (let i = state.buttons.length - 1; i >= 0; i--) {
      const b = state.buttons[i];
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
        b.onClick();
        return;
      }
    }

    if (state.current === GameState.PLAYING) {
      for (let i = 0; i < levelRuntime.weights.length; i++) {
        const w = levelRuntime.weights[i];
        const dist = Math.hypot(pos.x - w.x, pos.y - w.y);
        if (dist <= w.radius + 14) {
          levelRuntime.selectedWeightIndex = i;
          pointer.draggingWeightIndex = i;
          return;
        }
      }
    }
  });

  canvas.addEventListener("mouseup", () => {
    pointer.down = false;
    pointer.draggingWeightIndex = -1;
  });

  const keys = {};

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;

    if (e.code === "Escape") {
      if (state.current === GameState.PLAYING) {
        setState(GameState.PAUSED);
      } else if (state.current === GameState.PAUSED) {
        setState(GameState.PLAYING);
      }
      return;
    }

    if (e.code === "KeyR" && (state.current === GameState.PLAYING || state.current === GameState.PAUSED || state.current === GameState.GAME_OVER)) {
      if (typeof loadLevel === "function") {
        loadLevel(state.currentLevelIndex);
        setState(GameState.PLAYING);
      }
      return;
    }

    if (state.current !== GameState.PLAYING) return;

    if (e.code === "Space") {
      e.preventDefault();
      const w = levelRuntime.weights[levelRuntime.selectedWeightIndex];
      if (w) {
        if (!w.launched) {
          launchWeight(w);
        } else {
          resetWeight(w);
        }
      }
    }

    if (e.code === "Tab" && levelRuntime.weights.length > 1) {
      e.preventDefault();
      levelRuntime.selectedWeightIndex =
        (levelRuntime.selectedWeightIndex + 1) % levelRuntime.weights.length;
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  function handleKeyboardMovement(dt) {
    const w = levelRuntime.weights[levelRuntime.selectedWeightIndex];
    if (!w || w.launched) return;

    const slideSpeed = 240;
    const aimSpeed = 1.6;
    if (keys.ArrowLeft || keys.KeyA) {
      w.x = Math.max(w.railX - w.railWidth / 2, w.x - slideSpeed * dt);
    }
    if (keys.ArrowRight || keys.KeyD) {
      w.x = Math.min(w.railX + w.railWidth / 2, w.x + slideSpeed * dt);
    }
    if (keys.ArrowUp || keys.KeyW) {
      w.aimAngle = Math.max(-Math.PI + 0.25, w.aimAngle - aimSpeed * dt);
    }
    if (keys.ArrowDown || keys.KeyS) {
      w.aimAngle = Math.min(-0.25, w.aimAngle + aimSpeed * dt);
    }
  }

  function clearCanvas() {
    ctx.fillStyle = COLORS.bgDeep;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function update(dt) {
    elapsed += dt;
    updateParticles(dt);
    updateFeedback(dt);
    if (state.current === GameState.PLAYING) {
      state.timer -= dt;
      if (state.timer <= 0) {
        state.timer = 0;
        setState(GameState.GAME_OVER);
        return;
      }
      if (levelRuntime.waterRiseRate > 0) {
        state.waterLevel = Math.min(1, state.waterLevel + levelRuntime.waterRiseRate * dt);
        if (state.waterLevel >= 1) {
          setState(GameState.GAME_OVER);
          return;
        }
      }
      handleKeyboardMovement(dt);
      updateMetronome(dt);
      updateBumpers(dt);
      updateHazards(dt);
      updateWeights(dt);
    }
  }

  function renderAqueductBackground(channels) {
    ctx.save();
    // Stone delta bed
    const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    grad.addColorStop(0, "#081e2b");
    grad.addColorStop(1, "#05121a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Draw braided aqueduct channels
    const activeChannels = channels || [
      { y: 220, h: 110, curve: 28 },
      { y: 420, h: 115, curve: -26 },
    ];

    for (const ch of activeChannels) {
      // Stone embankment border
      ctx.beginPath();
      ctx.moveTo(0, ch.y - ch.h / 2 - 10);
      ctx.bezierCurveTo(
        WIDTH * 0.33,
        ch.y - ch.h / 2 - 10 + ch.curve,
        WIDTH * 0.66,
        ch.y - ch.h / 2 - 10 - ch.curve,
        WIDTH,
        ch.y - ch.h / 2 - 10
      );
      ctx.lineTo(WIDTH, ch.y + ch.h / 2 + 10);
      ctx.bezierCurveTo(
        WIDTH * 0.66,
        ch.y + ch.h / 2 + 10 - ch.curve,
        WIDTH * 0.33,
        ch.y + ch.h / 2 + 10 + ch.curve,
        0,
        ch.y + ch.h / 2 + 10
      );
      ctx.closePath();
      ctx.fillStyle = "#122a38";
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 166, 74, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner canal water
      ctx.beginPath();
      ctx.moveTo(0, ch.y - ch.h / 2);
      ctx.bezierCurveTo(
        WIDTH * 0.33,
        ch.y - ch.h / 2 + ch.curve,
        WIDTH * 0.66,
        ch.y - ch.h / 2 - ch.curve,
        WIDTH,
        ch.y - ch.h / 2
      );
      ctx.lineTo(WIDTH, ch.y + ch.h / 2);
      ctx.bezierCurveTo(
        WIDTH * 0.66,
        ch.y + ch.h / 2 - ch.curve,
        WIDTH * 0.33,
        ch.y + ch.h / 2 + ch.curve,
        0,
        ch.y + ch.h / 2
      );
      ctx.closePath();
      ctx.fillStyle = COLORS.bgCanal;
      ctx.fill();

      // Animated water current streaks
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = "rgba(83, 216, 251, 0.2)";
      ctx.lineWidth = 2;
      const offset = (elapsed * 75) % 120;
      for (let sx = -120 + offset; sx < WIDTH + 120; sx += 120) {
        for (let row = -1; row <= 1; row++) {
          const sy = ch.y + row * (ch.h * 0.26);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + 30, sy + Math.sin(elapsed * 2 + sx * 0.02) * 6, sx + 64, sy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Rising water level indicator overlay (subtle tint from bottom)
    if (state.waterLevel > 0.05) {
      const waterY = HEIGHT - state.waterLevel * 180;
      const waterGrad = ctx.createLinearGradient(0, waterY, 0, HEIGHT);
      waterGrad.addColorStop(0, "rgba(27, 106, 130, 0.06)");
      waterGrad.addColorStop(1, "rgba(27, 106, 130, 0.28)");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, waterY, WIDTH, HEIGHT - waterY);
    }
    ctx.restore();
  }

  function render() {
    clearCanvas();
    state.buttons = [];

    if (state.current === GameState.MENU) {
      renderAqueductBackground();
      renderMenu();
      return;
    }

    if (state.current === GameState.LEVEL_SELECT) {
      renderAqueductBackground();
      renderLevelSelect();
      return;
    }

    renderAqueductBackground(levelRuntime.channels);
    renderMetronomeNodes();
    renderPlatforms();
    renderHazards();
    renderBumpers();
    renderWeights();
    renderParticles();
    renderFeedback();
    renderHUD();

    if (state.current === GameState.PAUSED) {
      renderOverlay("PAUSED", "Aqueduct mechanisms halted.", [
        { label: "RESUME", onClick: () => setState(GameState.PLAYING) },
        {
          label: "RESTART LEVEL",
          onClick: () => {
            loadLevel(state.currentLevelIndex);
            setState(GameState.PLAYING);
          },
          variant: "secondary",
        },
        { label: "MAIN MENU", onClick: () => setState(GameState.MENU), variant: "secondary" },
      ]);
    } else if (state.current === GameState.LEVEL_COMPLETE) {
      renderOverlay("CANAL LOCK SYNCHRONIZED", `Score: ${state.score}`, [
        {
          label: "NEXT LEVEL",
          onClick: () => {
            loadLevel(state.currentLevelIndex + 1);
            setState(GameState.PLAYING);
          },
        },
        {
          label: "REPLAY LEVEL",
          onClick: () => {
            loadLevel(state.currentLevelIndex);
            setState(GameState.PLAYING);
          },
          variant: "secondary",
        },
      ]);
    } else if (state.current === GameState.GAME_WON) {
      renderOverlay("HYDRA'S RHYTHM MASTERED!", `Final Score: ${state.score}`, [
        {
          label: "PLAY AGAIN",
          onClick: () => {
            state.score = 0;
            loadLevel(0);
            setState(GameState.PLAYING);
          },
        },
        { label: "MAIN MENU", onClick: () => setState(GameState.MENU), variant: "secondary" },
      ]);
    } else if (state.current === GameState.GAME_OVER) {
      renderOverlay("AQUEDUCT FLOODED", `Final Score: ${state.score}`, [
        {
          label: "RETRY LEVEL (R)",
          onClick: () => {
            loadLevel(state.currentLevelIndex);
            setState(GameState.PLAYING);
          },
        },
        { label: "MAIN MENU", onClick: () => setState(GameState.MENU), variant: "secondary" },
      ]);
    }

    if (levelRuntime.hintText) {
      ctx.save();
      ctx.fillStyle = "rgba(7, 25, 35, 0.82)";
      ctx.strokeStyle = "rgba(51, 209, 198, 0.4)";
      ctx.lineWidth = 1;
      roundRect(ctx, 180, HEIGHT - 46, WIDTH - 360, 32, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.text;
      ctx.font = "500 13px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(levelRuntime.hintText, WIDTH / 2, HEIGHT - 30);
      ctx.restore();
    }
  }

  function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
})();
