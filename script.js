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

  let lastTime = 0;
  let elapsed = 0;

  function setState(nextState) {
    state.current = nextState;
    state.buttons = [];
  }

  function clearCanvas() {
    ctx.fillStyle = COLORS.bgDeep;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function update(dt) {
    elapsed += dt;
  }

  function render() {
    clearCanvas();

    // Subtle background grid
    ctx.strokeStyle = "rgba(51, 209, 198, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    ctx.fillStyle = COLORS.brassBright;
    ctx.font = "700 28px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HYDRA METRONOME (G1552)", WIDTH / 2, HEIGHT / 2);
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
