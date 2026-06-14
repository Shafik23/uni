# Free World Explorer

_A minimalist, endless first-person walking simulator built with **Vite**, **TypeScript**, and **Three.js**._

> **"uni"** is short for **universe** — an open-ended world to wander through.

The world is procedurally generated from a seed, with low-poly terrain, water, sparse landmarks, and a simple sky. The focus is on the feeling of freedom and open-ended exploration rather than graphical fidelity.

## Quick Start

```bash
npm install
npm run dev
```

Click the start screen to enter pointer-lock and begin walking.

## Controls

| Input | Action |
|-------|--------|
| `WASD` | Move |
| `Mouse` | Look around |
| `Shift` | Sprint |
| `Space` | Jump |
| `Esc` | Release cursor |
| `R` | Reset position |

## Project Structure

- `src/main.ts` — Renderer, scene, lights, fog, skydome, and main loop.
- `src/world/World.ts` — Infinite chunk manager.
- `src/world/Chunk.ts` — Terrain generation and object placement.
- `src/world/noise.ts` — Seeded random/noise utilities.
- `src/player/PlayerController.ts` — First-person controls and physics.
- `src/ui/Hud.ts` — Start screen, instructions, and HUD.

## Building

```bash
npm run build
```

Output is written to `dist/`.
