import * as THREE from 'three';
import {
  type Biome,
  Chunk,
  type EchoRecord,
  TERRAIN,
  sampleTerrain
} from './Chunk.ts';
import { NoiseGenerator } from './noise.ts';

export const WORLD = {
  RENDER_DISTANCE_CHUNKS: 3,
  CHUNKS_PER_FRAME: 2,
  ECHO_GOAL: 7
} as const;

export interface EchoCollection {
  key: string;
  position: THREE.Vector3;
  total: number;
}

export interface NearestEcho {
  position: THREE.Vector3;
  distance: number;
}

export class World {
  private readonly chunks = new Map<string, Chunk>();
  private readonly noise: NoiseGenerator;
  private readonly collectedEchoes = new Set<string>();
  private pendingChunks: Array<[number, number]> = [];
  private pendingKeys = new Set<string>();
  private currentChunkX = Number.MIN_SAFE_INTEGER;
  private currentChunkZ = Number.MIN_SAFE_INTEGER;

  constructor(
    private readonly scene: THREE.Scene,
    seed = TERRAIN.SEED
  ) {
    this.noise = new NoiseGenerator(seed);
  }

  update(playerX: number, playerZ: number, elapsed: number): void {
    const cx = Math.floor((playerX + TERRAIN.CHUNK_SIZE / 2) / TERRAIN.CHUNK_SIZE);
    const cz = Math.floor((playerZ + TERRAIN.CHUNK_SIZE / 2) / TERRAIN.CHUNK_SIZE);

    if (cx !== this.currentChunkX || cz !== this.currentChunkZ) {
      this.currentChunkX = cx;
      this.currentChunkZ = cz;
      this.refreshChunkQueue(cx, cz);
    }

    for (let i = 0; i < WORLD.CHUNKS_PER_FRAME && this.pendingChunks.length > 0; i++) {
      const next = this.pendingChunks.shift();
      if (!next) break;
      const [x, z] = next;
      const key = `${x},${z}`;
      this.pendingKeys.delete(key);
      if (!this.chunks.has(key)) this.createChunk(x, z);
    }

    this.animateEchoes(elapsed);
  }

  getHeightAt(wx: number, wz: number): number {
    return sampleTerrain(this.noise, wx, wz).height;
  }

  getBiomeAt(wx: number, wz: number): Biome {
    return sampleTerrain(this.noise, wx, wz).biome;
  }

  getNearestEcho(position: Readonly<THREE.Vector3>): NearestEcho | null {
    let nearest: NearestEcho | null = null;
    for (const chunk of this.chunks.values()) {
      for (const echo of chunk.echoes) {
        if (!echo.node.visible || this.collectedEchoes.has(echo.key)) continue;
        const distance = Math.hypot(
          echo.position.x - position.x,
          echo.position.z - position.z
        );
        if (!nearest || distance < nearest.distance) {
          nearest = { position: echo.position, distance };
        }
      }
    }
    return nearest;
  }

  collectNearby(position: Readonly<THREE.Vector3>, radius = 2.8): EchoCollection | null {
    if (this.collectedEchoes.size >= WORLD.ECHO_GOAL) return null;
    const echo = this.findEchoWithin(position, radius);
    if (!echo) return null;
    this.collectedEchoes.add(echo.key);
    echo.node.visible = false;
    echo.beacon.visible = false;
    return {
      key: echo.key,
      position: echo.position.clone(),
      total: this.collectedEchoes.size
    };
  }

  loadInitial(): void {
    this.currentChunkX = 0;
    this.currentChunkZ = 0;
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) this.createChunk(x, z);
    }
    this.refreshChunkQueue(0, 0);
  }

  getEchoCount(): number {
    return this.collectedEchoes.size;
  }

  revealNearestEcho(
    position: Readonly<THREE.Vector3>,
    elapsed: number,
    duration = 5.5
  ): NearestEcho | null {
    const nearest = this.getNearestEcho(position);
    if (!nearest) return null;
    const echo = this.findEchoAt(nearest.position);
    if (echo) {
      echo.revealedUntil = elapsed + duration;
      echo.beacon.visible = true;
    }
    return nearest;
  }

  private refreshChunkQueue(cx: number, cz: number): void {
    const range = WORLD.RENDER_DISTANCE_CHUNKS;
    const needed = new Set<string>();
    const missing: Array<[number, number]> = [];

    for (let x = cx - range; x <= cx + range; x++) {
      for (let z = cz - range; z <= cz + range; z++) {
        const dx = x - cx;
        const dz = z - cz;
        if (Math.hypot(dx, dz) > range + 0.35) continue;
        const key = `${x},${z}`;
        needed.add(key);
        if (!this.chunks.has(key) && !this.pendingKeys.has(key)) missing.push([x, z]);
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (!needed.has(key)) {
        this.scene.remove(chunk.mesh);
        chunk.dispose();
        this.chunks.delete(key);
      }
    }

    this.pendingChunks = this.pendingChunks.filter(([x, z]) => needed.has(`${x},${z}`));
    this.pendingKeys = new Set(this.pendingChunks.map(([x, z]) => `${x},${z}`));
    missing.sort(
      ([ax, az], [bx, bz]) =>
        Math.hypot(ax - cx, az - cz) - Math.hypot(bx - cx, bz - cz)
    );
    for (const coordinates of missing) {
      this.pendingChunks.push(coordinates);
      this.pendingKeys.add(`${coordinates[0]},${coordinates[1]}`);
    }
  }

  private findEchoWithin(position: Readonly<THREE.Vector3>, radius: number): EchoRecord | null {
    for (const chunk of this.chunks.values()) {
      for (const echo of chunk.echoes) {
        if (!echo.node.visible || this.collectedEchoes.has(echo.key)) continue;
        if (
          Math.hypot(
            echo.position.x - position.x,
            echo.position.y - position.y,
            echo.position.z - position.z
          ) <= radius
        ) {
          return echo;
        }
      }
    }
    return null;
  }

  private findEchoAt(position: THREE.Vector3): EchoRecord | null {
    for (const chunk of this.chunks.values()) {
      const echo = chunk.echoes.find((candidate) => candidate.position === position);
      if (echo) return echo;
    }
    return null;
  }

  private animateEchoes(elapsed: number): void {
    for (const chunk of this.chunks.values()) {
      for (const echo of chunk.echoes) {
        if (!echo.node.visible) continue;
        echo.node.rotation.y = elapsed * 0.55;
        echo.node.children[0].rotation.x = elapsed * 0.8;
        echo.node.children[1].rotation.z = elapsed * 0.35;
        const pulse = 1 + Math.sin(elapsed * 2.6 + echo.position.x) * 0.07;
        echo.node.scale.setScalar(pulse);
        echo.node.position.y = 2.1 + Math.sin(elapsed * 1.7) * 0.22;
        echo.beacon.visible = echo.revealedUntil > elapsed;
        if (echo.beacon.visible) {
          echo.beacon.rotation.y = elapsed * 0.15;
          const beamPulse = 0.85 + Math.sin(elapsed * 3.4) * 0.15;
          echo.beacon.scale.set(beamPulse, 1, beamPulse);
        }
      }
    }
  }

  private createChunk(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    if (this.chunks.has(key)) return;
    const chunk = new Chunk(cx, cz, this.noise, this.collectedEchoes);
    this.chunks.set(key, chunk);
    this.scene.add(chunk.mesh);
  }
}
