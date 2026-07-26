/**
 * Seeded pseudo-random number generator and smooth value noise.
 * Deterministic: the same (x, z) coordinates always produce the same output
 * for a given seed string.
 */

export class SeededRandom {
  private seed: number;

  constructor(seedString: string) {
    // FNV-1a 32-bit hash of the seed string
    let hash = 2166136261;
    for (let i = 0; i < seedString.length; i++) {
      hash ^= seedString.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    this.seed = (hash >>> 0) || 1;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    // Mulberry32 generator
    let t = (this.seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    this.seed = t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Re-seed with a new string. */
  setSeed(seedString: string): void {
    let hash = 2166136261;
    for (let i = 0; i < seedString.length; i++) {
      hash ^= seedString.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    this.seed = (hash >>> 0) || 1;
  }
}

/** Deterministic noise helper bound to a seed. */
export class NoiseGenerator {
  private seedHash: number;

  constructor(seed: string) {
    this.seedHash = this.hashString(seed);
  }

  /**
   * Deterministic float hash for integer coordinates.
   * Returns a value in [0, 1).
   */
  hash2(x: number, z: number): number {
    let hash = this.seedHash;
    hash ^= Math.imul(x | 0, 0x9e3779b1);
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash ^= Math.imul(z | 0, 0xc2b2ae35);
    hash = Math.imul(hash ^ (hash >>> 13), 0x27d4eb2d);
    hash = (hash ^ (hash >>> 15)) >>> 0;
    let t = (hash += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private hashString(value: string): number {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) || 1;
  }

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  /**
   * Smooth 2D value noise. Returns a value roughly in [0, 1).
   * @param x World x coordinate.
   * @param z World z coordinate.
   * @param frequency Number of lattice cells per world unit.
   */
  valueNoise2D(x: number, z: number, frequency: number): number {
    const sx = x * frequency;
    const sz = z * frequency;
    const x0 = Math.floor(sx);
    const z0 = Math.floor(sz);
    const x1 = x0 + 1;
    const z1 = z0 + 1;
    const xf = sx - x0;
    const zf = sz - z0;

    const h00 = this.hash2(x0, z0);
    const h10 = this.hash2(x1, z0);
    const h01 = this.hash2(x0, z1);
    const h11 = this.hash2(x1, z1);

    const u = this.fade(xf);
    const v = this.fade(zf);

    const n0 = this.lerp(h00, h10, u);
    const n1 = this.lerp(h01, h11, u);
    return this.lerp(n0, n1, v);
  }

  /**
   * Fractal Brownian Motion: layered value noise for more natural terrain.
   */
  fbm(x: number, z: number, octaves: number, persistence: number, lacunarity: number): number {
    let total = 0;
    let amplitude = 1;
    let frequency = 1;
    let maxValue = 0;
    for (let i = 0; i < octaves; i++) {
      total += this.valueNoise2D(x, z, frequency) * amplitude;
      maxValue += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }
    return total / maxValue;
  }

  /** Deterministic float in [0, 1) for a world coordinate pair. Useful for object placement. */
  randomAt(x: number, z: number): number {
    return this.hash2(Math.floor(x), Math.floor(z));
  }
}
