import * as THREE from 'three';
import { NoiseGenerator } from './noise.ts';

/** All tweakable constants for terrain generation. */
export const TERRAIN = {
  CHUNK_SIZE: 40, // World units per chunk
  GRID_SEGMENTS: 16, // Quads per chunk side (lower = more low-poly)
  MAX_HEIGHT: 28, // Maximum terrain height
  WATER_LEVEL: 1.5, // Water plane height
  NOISE_SCALE: 0.015, // Base frequency of the terrain noise
  OBJECT_DENSITY: 0.035, // Chance per candidate cell to spawn an object
  SEED: 'wanderlust-2026'
} as const;

/** Color palette used for different terrain bands. */
const COLORS = {
  waterDeep: new THREE.Color('#2e5f8e'),
  waterShallow: new THREE.Color('#5c9fd6'),
  sand: new THREE.Color('#dccb8a'),
  grass: new THREE.Color('#6ca34d'),
  grassDark: new THREE.Color('#4f7a38'),
  rock: new THREE.Color('#7d7569'),
  snow: new THREE.Color('#e8eef2'),
  trunk: new THREE.Color('#5c4033'),
  leaves: new THREE.Color('#3e6b30'),
  monolith: new THREE.Color('#a39e9a'),
  arch: new THREE.Color('#c2b59b')
} as const;

/** Terrain type at a given height. */
type TerrainBand = 'water' | 'sand' | 'grass' | 'rock' | 'snow';

export class Chunk {
  public readonly mesh: THREE.Group;
  private noise: NoiseGenerator;
  private disposed = false;

  constructor(
    public readonly cx: number,
    public readonly cz: number,
    noise: NoiseGenerator
  ) {
    this.noise = noise;
    this.mesh = new THREE.Group();
    this.mesh.name = `chunk_${cx}_${cz}`;
    this.mesh.position.set(cx * TERRAIN.CHUNK_SIZE, 0, cz * TERRAIN.CHUNK_SIZE);
    this.build();
  }

  /** Builds the chunk geometry and objects. */
  private build(): void {
    const terrain = this.buildTerrain();
    this.mesh.add(terrain);
    this.buildObjects();
  }

  /** Creates the ground mesh for this chunk. */
  private buildTerrain(): THREE.Mesh {
    const segments = TERRAIN.GRID_SEGMENTS;
    const size = TERRAIN.CHUNK_SIZE;

    const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);

    const positions = geometry.attributes.position.array as Float32Array;
    const colors: number[] = [];
    const bandCounts: Record<TerrainBand, number> = {
      water: 0,
      sand: 0,
      grass: 0,
      rock: 0,
      snow: 0
    };

    for (let i = 0; i < positions.length; i += 3) {
      const lx = positions[i]; // local x within chunk
      const lz = positions[i + 2]; // local z within chunk
      const wx = this.cx * size + lx;
      const wz = this.cz * size + lz;

      const h = this.getHeightAt(wx, wz);
      positions[i + 1] = h;

      const band = this.getTerrainBand(h);
      bandCounts[band]++;
      const color = this.getBandColor(band, wx, wz, h);
      colors.push(color.r, color.g, color.b);
    }

    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.05,
      flatShading: true
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `terrain_${this.cx}_${this.cz}`;
    mesh.receiveShadow = true;
    mesh.castShadow = true;

    // Add a water plane if this chunk contains water
    if (bandCounts.water > 0) {
      const waterGeo = new THREE.PlaneGeometry(size, size);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: COLORS.waterShallow,
        transparent: true,
        opacity: 0.65,
        roughness: 0.1,
        metalness: 0.1
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.y = TERRAIN.WATER_LEVEL;
      water.name = `water_${this.cx}_${this.cz}`;
      mesh.add(water);
    }

    return mesh;
  }

  /** Samples the procedural height at world coordinates. */
  public getHeightAt(wx: number, wz: number): number {
    const n = this.noise.fbm(wx, wz, 4, 0.5, 2.0);
    // Blend large rolling hills with smaller detail
    const detail = this.noise.valueNoise2D(wx, wz, TERRAIN.NOISE_SCALE * 4);
    const height = (n * 0.8 + detail * 0.2) * TERRAIN.MAX_HEIGHT - TERRAIN.MAX_HEIGHT * 0.25;
    return Math.max(-6, height);
  }

  /** Classifies a height value into a terrain band. */
  private getTerrainBand(h: number): TerrainBand {
    if (h < TERRAIN.WATER_LEVEL + 0.4) return 'sand';
    if (h < TERRAIN.WATER_LEVEL + 0.8) return 'grass';
    if (h < TERRAIN.MAX_HEIGHT * 0.55) return 'grass';
    if (h < TERRAIN.MAX_HEIGHT * 0.78) return 'rock';
    return 'snow';
  }

  /** Picks a color for a terrain band with slight local variation. */
  private getBandColor(band: TerrainBand, wx: number, wz: number, h: number): THREE.Color {
    const variation = (this.noise.valueNoise2D(wx * 3, wz * 3, 0.04) - 0.5) * 0.12;
    const base = (() => {
      switch (band) {
        case 'water':
          return h < TERRAIN.WATER_LEVEL - 1.5 ? COLORS.waterDeep : COLORS.waterShallow;
        case 'sand':
          return COLORS.sand;
        case 'grass':
          return h < TERRAIN.MAX_HEIGHT * 0.35 ? COLORS.grass : COLORS.grassDark;
        case 'rock':
          return COLORS.rock;
        case 'snow':
          return COLORS.snow;
      }
    })();
    return base.clone().offsetHSL(0, 0, variation);
  }

  /** Places sparse procedural objects/landmarks in the chunk. */
  private buildObjects(): void {
    const size = TERRAIN.CHUNK_SIZE;
    const step = 5; // candidate grid spacing
    const margin = 2;

    for (let x = margin; x < size - margin; x += step) {
      for (let z = margin; z < size - margin; z += step) {
        const wx = this.cx * size + x;
        const wz = this.cz * size + z;
        const rand = this.noise.randomAt(wx, wz);

        if (rand > 1 - TERRAIN.OBJECT_DENSITY) {
          const h = this.getHeightAt(wx, wz);
          // Don't place objects underwater
          if (h < TERRAIN.WATER_LEVEL + 0.3) continue;

          const typeRand = this.noise.hash2(Math.floor(wx * 2), Math.floor(wz * 2));
          const obj = this.createObject(typeRand);
          if (obj) {
            obj.position.set(x, h, z);
            this.mesh.add(obj);
          }
        }
      }
    }
  }

  /** Creates one of several simple landmark objects. */
  private createObject(rand: number): THREE.Object3D | null {
    if (rand < 0.2) {
      // Simple cube boulder
      const s = 1 + rand * 3;
      const geo = new THREE.BoxGeometry(s, s * 0.8, s);
      const mat = new THREE.MeshStandardMaterial({ color: COLORS.rock, flatShading: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.rotation.y = rand * Math.PI;
      mesh.position.y += s * 0.4;
      return mesh;
    }

    if (rand < 0.4) {
      // Tall pillar / monolith
      const h = 4 + rand * 10;
      const w = 1 + rand * 0.8;
      const geo = new THREE.BoxGeometry(w, h, w);
      const mat = new THREE.MeshStandardMaterial({ color: COLORS.monolith, flatShading: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.y += h / 2;
      mesh.rotation.y = rand * Math.PI;
      return mesh;
    }

    if (rand < 0.55) {
      // Arch made of two pillars and a lintel
      const group = new THREE.Group();
      const pillarH = 3 + rand * 3;
      const pillarW = 0.8;
      const span = 2.5;
      const mat = new THREE.MeshStandardMaterial({ color: COLORS.arch, flatShading: true });

      const left = new THREE.Mesh(new THREE.BoxGeometry(pillarW, pillarH, pillarW), mat);
      left.position.set(-span / 2, pillarH / 2, 0);
      left.castShadow = true;
      left.receiveShadow = true;

      const right = new THREE.Mesh(new THREE.BoxGeometry(pillarW, pillarH, pillarW), mat);
      right.position.set(span / 2, pillarH / 2, 0);
      right.castShadow = true;
      right.receiveShadow = true;

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + pillarW * 2, pillarW, pillarW), mat);
      lintel.position.set(0, pillarH + pillarW / 2, 0);
      lintel.castShadow = true;
      lintel.receiveShadow = true;

      group.add(left, right, lintel);
      group.rotation.y = rand * Math.PI;
      return group;
    }

    if (rand < 0.75) {
      // Low-poly tree: trunk + cone leaves
      const group = new THREE.Group();
      const trunkH = 2 + rand * 1.5;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.35, trunkH, 6),
        new THREE.MeshStandardMaterial({ color: COLORS.trunk, flatShading: true })
      );
      trunk.position.y = trunkH / 2;
      trunk.castShadow = true;
      trunk.receiveShadow = true;

      const leavesH = 3 + rand * 2;
      const leaves = new THREE.Mesh(
        new THREE.ConeGeometry(1.6 + rand, leavesH, 7),
        new THREE.MeshStandardMaterial({ color: COLORS.leaves, flatShading: true })
      );
      leaves.position.y = trunkH + leavesH / 2 - 0.3;
      leaves.castShadow = true;
      leaves.receiveShadow = true;

      group.add(trunk, leaves);
      return group;
    }

    if (rand < 0.9) {
      // Cluster of small rocks
      const group = new THREE.Group();
      const count = 2 + Math.floor(rand * 4);
      for (let i = 0; i < count; i++) {
        const s = 0.4 + this.noise.randomAt(i * 100, i * 100) * 0.8;
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(s, 0),
          new THREE.MeshStandardMaterial({ color: COLORS.rock, flatShading: true })
        );
        rock.position.set(
          (this.noise.randomAt(i, 0) - 0.5) * 2,
          s * 0.5,
          (this.noise.randomAt(0, i) - 0.5) * 2
        );
        rock.rotation.set(
          this.noise.randomAt(i * 7, 1) * Math.PI,
          this.noise.randomAt(i * 11, 2) * Math.PI,
          this.noise.randomAt(i * 13, 3) * Math.PI
        );
        rock.castShadow = true;
        rock.receiveShadow = true;
        group.add(rock);
      }
      return group;
    }

    // Occasional tall spire
    const h = 6 + rand * 8;
    const geo = new THREE.ConeGeometry(1, h, 6);
    const mat = new THREE.MeshStandardMaterial({ color: COLORS.monolith, flatShading: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.y += h / 2;
    return mesh;
  }

  /** Disposes geometries and materials to avoid GPU leaks. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((m) => m.dispose());
      }
    });
  }
}
