# Agent Guidelines

This repository contains a small WebGL prototype built with Vite + TypeScript + Three.js.

## Project Structure

- `src/main.ts` — Application entry point, renderer, scene, lighting, and main loop.
- `src/world/World.ts` — Infinite chunk manager; loads/unloads terrain around the player.
- `src/world/Chunk.ts` — Single chunk geometry, terrain coloring, water plane, and object placement.
- `src/world/noise.ts` — Seeded pseudo-random generator and value noise / FBM utilities.
- `src/player/PlayerController.ts` — First-person pointer-lock controls, movement, gravity, and collision.
- `src/ui/Hud.ts` — Start screen, instructions, coordinate/seed readout, and crosshair.

## Common Commands

```bash
npm install   # Install dependencies
npm run dev   # Start the Vite development server
npm run build # Type-check and build for production
```

## Coding Conventions

- Use TypeScript with strict mode enabled.
- Keep visuals intentionally simple: flat colors, primitive geometry, low-poly style.
- Deterministic procedural generation: the same seed and coordinates must always produce the same result.
- Reuse/dispose Three.js geometries and materials to avoid GPU leaks.
- Avoid external art assets and heavy UI frameworks.

## Key Constants to Tweak

Editable values are grouped at the top of the relevant modules:

- `src/world/Chunk.ts` → `TERRAIN` (chunk size, grid segments, max height, water level, noise scale, object density, seed).
- `src/world/World.ts` → `WORLD` (render distance in chunks).
- `src/player/PlayerController.ts` → `PLAYER` (speed, jump strength, gravity, eye height, mouse sensitivity).
