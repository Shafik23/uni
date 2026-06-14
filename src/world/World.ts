import * as THREE from 'three';
import { Chunk, TERRAIN } from './Chunk.ts';
import { NoiseGenerator } from './noise.ts';

/** How many chunks around the player to keep loaded. */
export const WORLD = {
  RENDER_DISTANCE_CHUNKS: 5 // Total loaded width = 2*5 + 1 chunks
} as const;

/**
 * Manages an endless grid of terrain chunks around the player.
 * Chunks are generated deterministically from a seed and the player's
 * current chunk coordinates.
 */
export class World {
  private scene: THREE.Scene;
  private chunks = new Map<string, Chunk>();
  private noise: NoiseGenerator;
  private currentChunkX = Number.MIN_SAFE_INTEGER;
  private currentChunkZ = Number.MIN_SAFE_INTEGER;

  constructor(scene: THREE.Scene, seed = TERRAIN.SEED) {
    this.scene = scene;
    this.noise = new NoiseGenerator(seed);
  }

  /** Updates the loaded chunk set based on the player's world position. */
  update(playerX: number, playerZ: number): void {
    const cx = Math.floor(playerX / TERRAIN.CHUNK_SIZE);
    const cz = Math.floor(playerZ / TERRAIN.CHUNK_SIZE);

    if (cx === this.currentChunkX && cz === this.currentChunkZ) return;
    this.currentChunkX = cx;
    this.currentChunkZ = cz;

    const range = WORLD.RENDER_DISTANCE_CHUNKS;
    const needed = new Set<string>();

    for (let x = cx - range; x <= cx + range; x++) {
      for (let z = cz - range; z <= cz + range; z++) {
        const key = `${x},${z}`;
        needed.add(key);
        if (!this.chunks.has(key)) {
          this.createChunk(x, z);
        }
      }
    }

    // Unload chunks that are too far away
    for (const [key, chunk] of this.chunks) {
      if (!needed.has(key)) {
        this.scene.remove(chunk.mesh);
        chunk.dispose();
        this.chunks.delete(key);
      }
    }
  }

  /** Samples terrain height at any world coordinate. Falls back to noise if chunk not loaded. */
  getHeightAt(wx: number, wz: number): number {
    // Prefer computing deterministically from noise so the player never falls through
    // an unloaded chunk. This mirrors the logic in Chunk.getHeightAt.
    const n = this.noise.fbm(wx, wz, 4, 0.5, 2.0);
    const detail = this.noise.valueNoise2D(wx, wz, TERRAIN.NOISE_SCALE * 4);
    const height = (n * 0.8 + detail * 0.2) * TERRAIN.MAX_HEIGHT - TERRAIN.MAX_HEIGHT * 0.25;
    return Math.max(-6, height);
  }

  /** Initial chunk load at the origin. */
  loadInitial(): void {
    this.update(0, 0);
  }

  private createChunk(cx: number, cz: number): void {
    const chunk = new Chunk(cx, cz, this.noise);
    this.chunks.set(`${cx},${cz}`, chunk);
    this.scene.add(chunk.mesh);
  }
}
