# HYDRA METRONOME (G1552)

A 2D HTML5 Canvas resource-management and rhythm-physics game set in a braided delta aqueduct.

## Core Mechanic
- **Confluent-Canal Metronome**: Slide pendulum weights along brass metronome rails and launch them off angled bumper walls.
- **Indirect Rebounds Required**: Direct hits on target platforms fail! You must bounce weights off at least one angled bumper (`reboundCount >= 1`) and strike the platform within the active metronome beat window.

## Levels
1. **Canal Apprentice (Tutorial)** — Calm water, 72 BPM, 1 metronome node, 2 angled bumpers, 2 target platforms.
2. **Braided Current (Intermediate)** — 2 connected metronome nodes, shifting tempos (88 / 104 / 80 BPM), moving bumpers, 3 target platforms.
3. **Hydra's Final Rhythm (Hard)** — 3 connected metronome nodes, rapid tempo shifts (104 / 122 / 92 / 130 BPM), rising water, silted floodgate locks, 4 target platforms.

## Controls
- **Mouse Drag**: Click and drag weights along their rail and adjust aim angle.
- **A / D** or **Left / Right**: Slide selected weight along its rail.
- **W / S** or **Up / Down**: Adjust launch aim angle.
- **Space**: Launch (or reset) selected weight.
- **Tab**: Switch between weights (Levels 2 & 3).
- **R**: Instant restart current level.
- **Escape**: Pause / Resume.

## Running Locally
Open `index.html` directly in any modern web browser. No build step or external dependencies required.

## GitHub Pages Deployment
1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Source**, select **Deploy from a branch** → `main` / `/ (root)` and save.
