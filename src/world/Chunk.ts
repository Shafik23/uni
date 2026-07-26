import * as THREE from 'three';
import { NoiseGenerator } from './noise.ts';

export const TERRAIN = {
  CHUNK_SIZE: 48,
  GRID_SEGMENTS: 24,
  BASE_HEIGHT: 5,
  MAX_HEIGHT: 22,
  WATER_LEVEL: 2,
  NOISE_SCALE: 0.0045,
  OBJECT_DENSITY: 0.52,
  SEED: 'luminous-frontier-26'
} as const;

export type Biome = 'tideline' | 'meadow' | 'grove' | 'highlands' | 'aether';

export interface TerrainSample {
  height: number;
  moisture: number;
  biome: Biome;
}

export interface EchoRecord {
  key: string;
  node: THREE.Group;
  position: THREE.Vector3;
}

const COLORS = {
  tideline: new THREE.Color('#c9b889'),
  meadow: new THREE.Color('#6f9860'),
  meadowLight: new THREE.Color('#93ad68'),
  grove: new THREE.Color('#3f725b'),
  highlands: new THREE.Color('#758078'),
  snow: new THREE.Color('#dbe4d0'),
  aether: new THREE.Color('#7772a8'),
  bark: '#574936',
  leaves: '#315e4d',
  leavesLight: '#66835d',
  stone: '#707b72',
  crystal: '#8ff3df',
  echo: '#ffe38a'
} as const;

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.96,
  metalness: 0,
  flatShading: true
});
const trunkMaterial = new THREE.MeshStandardMaterial({ color: COLORS.bark, flatShading: true });
const leafMaterial = new THREE.MeshStandardMaterial({ color: COLORS.leaves, flatShading: true });
const leafLightMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.leavesLight,
  flatShading: true
});
const rockMaterial = new THREE.MeshStandardMaterial({ color: COLORS.stone, flatShading: true });
const crystalMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.crystal,
  emissive: COLORS.crystal,
  emissiveIntensity: 0.42,
  roughness: 0.32
});
const echoMaterial = new THREE.MeshBasicMaterial({ color: COLORS.echo });
const echoRingMaterial = new THREE.MeshBasicMaterial({
  color: '#fff3bd',
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide
});

const trunkGeometry = new THREE.CylinderGeometry(0.24, 0.4, 1, 5);
const crownGeometry = new THREE.ConeGeometry(1, 1, 7);
const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
const crystalGeometry = new THREE.OctahedronGeometry(1, 0);
const echoCoreGeometry = new THREE.OctahedronGeometry(0.72, 0);
const echoRingGeometry = new THREE.TorusGeometry(1.15, 0.045, 5, 24);

export function sampleTerrain(noise: NoiseGenerator, wx: number, wz: number): TerrainSample {
  const macro = noise.fbm(
    wx * TERRAIN.NOISE_SCALE,
    wz * TERRAIN.NOISE_SCALE,
    5,
    0.52,
    2.04
  );
  const ridgeNoise = noise.valueNoise2D(wx + 741, wz - 389, 0.008);
  const ridge = 1 - Math.abs(ridgeNoise * 2 - 1);
  const detail = noise.fbm(wx * 0.019, wz * 0.019, 3, 0.46, 2.2);

  let height =
    TERRAIN.WATER_LEVEL +
    2.2 +
    (macro - 0.48) * 18 +
    Math.max(0, ridge - 0.56) * 6 +
    (detail - 0.5) * 1.8;

  // A gentle, guaranteed dry landing area keeps every run immediately playable.
  const originDistance = Math.hypot(wx, wz);
  const sanctuaryBlend = THREE.MathUtils.smoothstep(originDistance, 18, 58);
  const sanctuaryHeight = TERRAIN.BASE_HEIGHT + Math.sin(wx * 0.06) * Math.cos(wz * 0.06) * 0.3;
  height = THREE.MathUtils.lerp(sanctuaryHeight, height, sanctuaryBlend);
  height = THREE.MathUtils.clamp(height, -2.5, TERRAIN.MAX_HEIGHT);

  const moisture = noise.fbm((wx - 900) * 0.006, (wz + 420) * 0.006, 3, 0.55, 2);
  const anomaly = noise.valueNoise2D(wx - 1337, wz + 808, 0.0028);

  let biome: Biome;
  if (height < TERRAIN.WATER_LEVEL + 0.65) biome = 'tideline';
  else if (height > 15) biome = 'highlands';
  else if (anomaly > 0.7 && height > TERRAIN.WATER_LEVEL + 2) biome = 'aether';
  else if (moisture > 0.54) biome = 'grove';
  else biome = 'meadow';

  return { height, moisture, biome };
}

function colorForSample(
  noise: NoiseGenerator,
  sample: TerrainSample,
  wx: number,
  wz: number
): THREE.Color {
  let base: THREE.Color;
  switch (sample.biome) {
    case 'tideline':
      base = COLORS.tideline;
      break;
    case 'grove':
      base = COLORS.grove;
      break;
    case 'highlands':
      base = sample.height > TERRAIN.MAX_HEIGHT - 2 ? COLORS.snow : COLORS.highlands;
      break;
    case 'aether':
      base = COLORS.aether;
      break;
    case 'meadow':
      base = sample.moisture < 0.42 ? COLORS.meadowLight : COLORS.meadow;
      break;
  }
  const variation = (noise.valueNoise2D(wx + 31, wz - 73, 0.08) - 0.5) * 0.11;
  return base.clone().offsetHSL(0, 0, variation);
}

export class Chunk {
  public readonly mesh = new THREE.Group();
  public readonly echoes: EchoRecord[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private disposed = false;

  constructor(
    public readonly cx: number,
    public readonly cz: number,
    private readonly noise: NoiseGenerator,
    private readonly collectedEchoes: ReadonlySet<string>
  ) {
    this.mesh.name = `chunk_${cx}_${cz}`;
    this.mesh.position.set(cx * TERRAIN.CHUNK_SIZE, 0, cz * TERRAIN.CHUNK_SIZE);
    this.build();
  }

  private build(): void {
    this.mesh.add(this.buildTerrain());
    this.buildObjects();
    this.buildEcho();
  }

  private buildTerrain(): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(
      TERRAIN.CHUNK_SIZE,
      TERRAIN.CHUNK_SIZE,
      TERRAIN.GRID_SEGMENTS,
      TERRAIN.GRID_SEGMENTS
    );
    geometry.rotateX(-Math.PI / 2);
    this.ownedGeometries.push(geometry);

    const positions = geometry.attributes.position.array as Float32Array;
    const colors: number[] = [];
    const originX = this.cx * TERRAIN.CHUNK_SIZE;
    const originZ = this.cz * TERRAIN.CHUNK_SIZE;

    for (let i = 0; i < positions.length; i += 3) {
      const wx = originX + positions[i];
      const wz = originZ + positions[i + 2];
      const sample = sampleTerrain(this.noise, wx, wz);
      positions[i + 1] = sample.height;
      const color = colorForSample(this.noise, sample, wx, wz);
      colors.push(color.r, color.g, color.b);
    }

    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, terrainMaterial);
    mesh.name = `terrain_${this.cx}_${this.cz}`;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  private buildObjects(): void {
    const treeTrunks: THREE.Matrix4[] = [];
    const treeCrowns: THREE.Matrix4[] = [];
    const lightCrowns: THREE.Matrix4[] = [];
    const rocks: THREE.Matrix4[] = [];
    const crystals: THREE.Matrix4[] = [];
    const half = TERRAIN.CHUNK_SIZE / 2;
    const originX = this.cx * TERRAIN.CHUNK_SIZE;
    const originZ = this.cz * TERRAIN.CHUNK_SIZE;

    for (let lx = -half + 4; lx <= half - 4; lx += 7) {
      for (let lz = -half + 4; lz <= half - 4; lz += 7) {
        const wx = originX + lx;
        const wz = originZ + lz;
        const chance = this.noise.randomAt(wx * 3 + 17, wz * 3 - 11);
        if (chance > TERRAIN.OBJECT_DENSITY) continue;

        const sample = sampleTerrain(this.noise, wx, wz);
        if (sample.height < TERRAIN.WATER_LEVEL + 0.65) continue;

        const size = 0.72 + this.noise.randomAt(wx - 43, wz + 91) * 0.76;
        const angle = this.noise.randomAt(wx + 211, wz - 137) * Math.PI * 2;
        const selector = this.noise.randomAt(wx - 809, wz + 503);

        if (sample.biome === 'aether' || (sample.biome === 'highlands' && selector > 0.67)) {
          crystals.push(this.matrix(lx, sample.height + size, lz, 0.45 * size, 1.7 * size, angle));
        } else if (
          (sample.biome === 'grove' && selector < 0.84) ||
          (sample.biome === 'meadow' && selector < 0.34)
        ) {
          const trunkHeight = 2.6 + size * 1.7;
          treeTrunks.push(
            this.matrix(lx, sample.height + trunkHeight / 2, lz, 1, trunkHeight, angle)
          );
          const crownHeight = 3.2 + size * 1.8;
          const crown = this.matrix(
            lx,
            sample.height + trunkHeight + crownHeight * 0.36,
            lz,
            1.3 + size * 0.5,
            crownHeight,
            angle
          );
          (selector < 0.18 ? lightCrowns : treeCrowns).push(crown);
        } else if (selector < 0.74) {
          rocks.push(
            this.matrix(
              lx,
              sample.height + size * 0.42,
              lz,
              size,
              size * (0.55 + selector * 0.35),
              angle
            )
          );
        }
      }
    }

    this.addInstances('trunks', trunkGeometry, trunkMaterial, treeTrunks);
    this.addInstances('crowns', crownGeometry, leafMaterial, treeCrowns);
    this.addInstances('light_crowns', crownGeometry, leafLightMaterial, lightCrowns);
    this.addInstances('rocks', rockGeometry, rockMaterial, rocks);
    this.addInstances('crystals', crystalGeometry, crystalMaterial, crystals);
  }

  private buildEcho(): void {
    const chance = this.noise.hash2(this.cx * 17 + 5, this.cz * 17 - 9);
    if (chance < 0.48 && (this.cx !== 0 || this.cz !== 0)) return;

    const key = `${this.cx},${this.cz}`;
    if (this.collectedEchoes.has(key)) return;

    const half = TERRAIN.CHUNK_SIZE / 2 - 7;
    let best = { x: 9, z: -8, height: -Infinity };
    for (let i = 0; i < 7; i++) {
      const x =
        this.cx === 0 && this.cz === 0
          ? 9
          : (this.noise.hash2(this.cx * 71 + i, this.cz * 43 - i) * 2 - 1) * half;
      const z =
        this.cx === 0 && this.cz === 0
          ? -8
          : (this.noise.hash2(this.cx * 37 - i, this.cz * 89 + i) * 2 - 1) * half;
      const wx = this.cx * TERRAIN.CHUNK_SIZE + x;
      const wz = this.cz * TERRAIN.CHUNK_SIZE + z;
      const height = sampleTerrain(this.noise, wx, wz).height;
      if (height > best.height) best = { x, z, height };
    }

    if (best.height < TERRAIN.WATER_LEVEL + 0.7) return;
    const group = new THREE.Group();
    group.name = `echo_${key}`;
    group.position.set(best.x, best.height + 2.1, best.z);

    const core = new THREE.Mesh(echoCoreGeometry, echoMaterial);
    core.castShadow = true;
    const horizontalRing = new THREE.Mesh(echoRingGeometry, echoRingMaterial);
    horizontalRing.rotation.x = Math.PI / 2;
    const verticalRing = new THREE.Mesh(echoRingGeometry, echoRingMaterial);
    verticalRing.rotation.y = Math.PI / 2;
    group.add(core, horizontalRing, verticalRing);
    this.mesh.add(group);

    this.echoes.push({
      key,
      node: group,
      position: new THREE.Vector3(
        this.cx * TERRAIN.CHUNK_SIZE + best.x,
        best.height + 2.1,
        this.cz * TERRAIN.CHUNK_SIZE + best.z
      )
    });
  }

  private matrix(
    x: number,
    y: number,
    z: number,
    scaleXZ: number,
    scaleY: number,
    angle: number
  ): THREE.Matrix4 {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
      new THREE.Vector3(scaleXZ, scaleY, scaleXZ)
    );
  }

  private addInstances(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: THREE.Matrix4[]
  ): void {
    if (matrices.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.name = `${name}_${this.cx}_${this.cz}`;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mesh.add(mesh);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.traverse((child) => {
      if (child instanceof THREE.InstancedMesh) child.dispose();
    });
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
  }
}
