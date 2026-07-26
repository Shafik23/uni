# UNI — Field Survey 026

A tiny first-person expedition across an endless low-poly frontier, built with Vite, TypeScript, and Three.js.

Seven luminous echoes are scattered through a deterministic procedural world. Follow the survey compass, send signal pulses, cross meadows and flooded tidelines, and record each recovery in the field journal.

The expedition grows with you: sustained running builds **Flow**, the second echo attunes a mid-air **wind-step**, the fourth unfolds an **aether sail**, and the seventh changes the sky.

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
| `Space` | Leap; hold airborne to glide after echo four |
| `E` | Wind-step after echo two |
| `Q` | Reveal a terrain trail and beacon to the nearest echo |
| `Tab` | Open field notes |
| `M` | Toggle sound |
| `R` | Return to origin |
| `Esc` | Pause / release the cursor |

## What is generated

- Seamless FBM and ridged-noise terrain with a safe spawn sanctuary
- Tideline, meadow, grove, highland, and rare aether biomes with distinctive flora
- Instanced trees, reeds, flowers, mushrooms, boulders, and emissive crystal formations
- Rare biome landmarks, listening shrines, and a seven-socket origin observatory
- Deterministically placed echoes that persist across chunk reloads
- Flow running, momentum-preserving jumps, wind-step, and gliding progression
- Terrain-following resonance trails and pulse-revealed sky beacons
- Streamed chunks, global water, moving celestial lights, reactive motes, stars, and procedural sound
- A one-time audiovisual chorus finale followed by unrestricted free survey

The same seed and world coordinates always produce the same terrain, biome, props, and echo placement. Gameplay uses no external art or audio assets.

## Build

```bash
npm run build
```

The command runs TypeScript in strict mode and produces the optimized app in `dist/`.
