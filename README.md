# UNI — Field Survey 026

A tiny first-person expedition across an endless low-poly frontier, built with Vite, TypeScript, and Three.js.

Seven luminous echoes are scattered through a deterministic procedural world. Follow the survey compass, send signal pulses, cross meadows and flooded tidelines, and record each recovery in the field journal.

## Run it

```bash
npm install
npm run dev
```

Open the local URL in a desktop browser, choose **Begin expedition**, and allow pointer lock.

## Controls

| Input | Action |
| --- | --- |
| `WASD` | Move |
| Mouse | Look |
| `Shift` | Run |
| `Space` | Leap |
| `Q` | Send a survey pulse |
| `Tab` | Open field notes |
| `R` | Return to origin |
| `Esc` | Pause / release the cursor |

## What is generated

- Seamless FBM and ridged-noise terrain with a safe spawn sanctuary
- Tideline, meadow, grove, highland, and rare aether biomes
- Instanced trees, boulders, and emissive crystal formations
- Deterministically placed collectible echoes that persist across chunk reloads
- Streamed chunks, global water, moving shadows, sky cycle, stars, and procedural sound

The same seed and world coordinates always produce the same terrain, biome, props, and echo placement. Gameplay uses no external art or audio assets.

## Build

```bash
npm run build
```

The command runs TypeScript in strict mode and produces the optimized app in `dist/`.
