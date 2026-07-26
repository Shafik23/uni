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
  beacon: THREE.Mesh;
  position: THREE.Vector3;
  revealedUntil: number;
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
  echo: '#ffe38a',
  flower: '#e88968',
  flowerGold: '#ffd56a',
  reed: '#58785f',
  mushroom: '#d89a72',
  ruin: '#8f988d'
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
const flowerMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.flower,
  emissive: COLORS.flower,
  emissiveIntensity: 0.12,
  flatShading: true
});
const flowerGoldMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.flowerGold,
  emissive: COLORS.flowerGold,
  emissiveIntensity: 0.12,
  flatShading: true
});
const reedMaterial = new THREE.MeshStandardMaterial({ color: COLORS.reed, flatShading: true });
const mushroomMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.mushroom,
  flatShading: true
});
const ruinMaterial = new THREE.MeshStandardMaterial({
  color: COLORS.ruin,
  roughness: 0.88,
  flatShading: true
});
const sigilMaterial = new THREE.MeshBasicMaterial({
  color: '#d9d5aa',
  transparent: true,
  opacity: 0.42,
  side: THREE.DoubleSide
});
const beaconMaterial = new THREE.MeshBasicMaterial({
  color: '#fff1a8',
  transparent: true,
  opacity: 0.26,
  depthWrite: false
});

const trunkGeometry = new THREE.CylinderGeometry(0.24, 0.4, 1, 5);
const crownGeometry = new THREE.ConeGeometry(1, 1, 7);
const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
const crystalGeometry = new THREE.OctahedronGeometry(1, 0);
const flowerGeometry = new THREE.TetrahedronGeometry(1, 0);
const reedGeometry = new THREE.CylinderGeometry(0.035, 0.08, 1, 5);
const mushroomStemGeometry = new THREE.CylinderGeometry(0.08, 0.12, 1, 5);
const mushroomCapGeometry = new THREE.SphereGeometry(1, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
const ruinPillarGeometry = new THREE.BoxGeometry(1, 1, 1);
const ruinRingGeometry = new THREE.TorusGeometry(2.7, 0.18, 6, 18);
const echoCoreGeometry = new THREE.OctahedronGeometry(0.72, 0);
const echoRingGeometry = new THREE.TorusGeometry(1.15, 0.045, 5, 24);
const echoSigilGeometry = new THREE.RingGeometry(2.45, 2.8, 24, 1);
const echoBeaconGeometry = new THREE.CylinderGeometry(0.08, 0.32, 32, 6, 1, true);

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
    this.buildLandmark();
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
    const flowers: THREE.Matrix4[] = [];
    const goldFlowers: THREE.Matrix4[] = [];
    const reeds: THREE.Matrix4[] = [];
    const mushroomStems: THREE.Matrix4[] = [];
    const mushroomCaps: THREE.Matrix4[] = [];
    const half = TERRAIN.CHUNK_SIZE / 2;
    const originX = this.cx * TERRAIN.CHUNK_SIZE;
    const originZ = this.cz * TERRAIN.CHUNK_SIZE;

    for (let lx = -half + 3; lx <= half - 3; lx += 6) {
      for (let lz = -half + 3; lz <= half - 3; lz += 6) {
        const baseWx = originX + lx;
        const baseWz = originZ + lz;
        const jitterX = (this.noise.randomAt(baseWx + 619, baseWz - 211) - 0.5) * 2.8;
        const jitterZ = (this.noise.randomAt(baseWx - 419, baseWz + 311) - 0.5) * 2.8;
        const px = lx + jitterX;
        const pz = lz + jitterZ;
        const wx = originX + px;
        const wz = originZ + pz;
        if (Math.hypot(wx, wz) < 10.5) continue;
        const chance = this.noise.randomAt(wx * 3 + 17, wz * 3 - 11);
        if (chance > TERRAIN.OBJECT_DENSITY) continue;

        const sample = sampleTerrain(this.noise, wx, wz);
        const size = 0.72 + this.noise.randomAt(wx - 43, wz + 91) * 0.76;
        const angle = this.noise.randomAt(wx + 211, wz - 137) * Math.PI * 2;
        const selector = this.noise.randomAt(wx - 809, wz + 503);

        if (sample.biome === 'tideline') {
          if (sample.height < TERRAIN.WATER_LEVEL - 0.7) continue;
          const reedHeight = 0.8 + size * 0.8;
          reeds.push(
            this.matrix(px, sample.height + reedHeight / 2, pz, 1, reedHeight, angle)
          );
        } else if (
          sample.biome === 'aether' ||
          (sample.biome === 'highlands' && selector > 0.67)
        ) {
          const float = sample.biome === 'aether' ? 0.6 + selector * 1.2 : 0;
          crystals.push(
            this.matrix(
              px,
              sample.height + size + float,
              pz,
              0.45 * size,
              1.7 * size,
              angle
            )
          );
        } else if (
          (sample.biome === 'grove' && selector < 0.84) ||
          (sample.biome === 'meadow' && selector < 0.34)
        ) {
          const trunkHeight = 2.6 + size * 1.7;
          treeTrunks.push(
            this.matrix(px, sample.height + trunkHeight / 2, pz, 1, trunkHeight, angle)
          );
          const crownHeight = 3.2 + size * 1.8;
          const crown = this.matrix(
            px,
            sample.height + trunkHeight + crownHeight * 0.36,
            pz,
            1.3 + size * 0.5,
            crownHeight,
            angle
          );
          (selector < 0.18 ? lightCrowns : treeCrowns).push(crown);
        } else if (sample.biome === 'grove' && selector > 0.84) {
          const stemHeight = 0.35 + size * 0.28;
          mushroomStems.push(
            this.matrix(px, sample.height + stemHeight / 2, pz, 1, stemHeight, angle)
          );
          mushroomCaps.push(
            this.matrix(px, sample.height + stemHeight, pz, 0.28 + size * 0.1, 0.22, angle)
          );
        } else if (sample.biome === 'meadow' && selector > 0.68) {
          const flower = this.matrix(
            px,
            sample.height + 0.18,
            pz,
            0.14 + size * 0.05,
            0.24 + size * 0.06,
            angle
          );
          (selector > 0.88 ? goldFlowers : flowers).push(flower);
        } else if (selector < 0.74) {
          rocks.push(
            this.matrix(
              px,
              sample.height + size * 0.42,
              pz,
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
    this.addInstances('flowers', flowerGeometry, flowerMaterial, flowers, false);
    this.addInstances('gold_flowers', flowerGeometry, flowerGoldMaterial, goldFlowers, false);
    this.addInstances('reeds', reedGeometry, reedMaterial, reeds, false);
    this.addInstances('mushroom_stems', mushroomStemGeometry, trunkMaterial, mushroomStems, false);
    this.addInstances('mushroom_caps', mushroomCapGeometry, mushroomMaterial, mushroomCaps, false);
  }

  private buildLandmark(): void {
    if (this.cx === 0 && this.cz === 0) return;
    if (this.noise.hash2(this.cx * 29 + 7, this.cz * 31 - 3) < 0.84) return;

    const half = TERRAIN.CHUNK_SIZE / 2 - 9;
    const x = (this.noise.hash2(this.cx * 101 + 13, this.cz * 59 - 17) * 2 - 1) * half;
    const z = (this.noise.hash2(this.cx * 47 - 19, this.cz * 107 + 23) * 2 - 1) * half;
    const wx = this.cx * TERRAIN.CHUNK_SIZE + x;
    const wz = this.cz * TERRAIN.CHUNK_SIZE + z;
    const sample = sampleTerrain(this.noise, wx, wz);
    if (sample.height < TERRAIN.WATER_LEVEL - 0.35) return;

    const landmark = new THREE.Group();
    landmark.name = `landmark_${sample.biome}_${this.cx}_${this.cz}`;
    landmark.position.set(x, sample.height, z);
    landmark.rotation.y = this.noise.hash2(this.cx - 71, this.cz + 91) * Math.PI * 2;

    if (sample.biome === 'aether') {
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const shard = new THREE.Mesh(crystalGeometry, crystalMaterial);
        shard.position.set(Math.cos(angle) * 3.4, 3.5 + (i % 2) * 1.1, Math.sin(angle) * 3.4);
        shard.scale.set(0.65, 2.2, 0.65);
        shard.rotation.z = angle * 0.2;
        shard.castShadow = true;
        landmark.add(shard);
      }
      const crown = new THREE.Mesh(ruinRingGeometry, echoRingMaterial);
      crown.position.y = 5.8;
      crown.rotation.x = Math.PI / 2;
      landmark.add(crown);
    } else if (sample.biome === 'grove') {
      const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
      trunk.position.y = 4.5;
      trunk.scale.set(2.2, 9, 2.2);
      trunk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(3.9, 1), leafLightMaterial);
      this.ownedGeometries.push(crown.geometry);
      crown.position.y = 9.2;
      crown.scale.y = 1.35;
      crown.castShadow = true;
      landmark.add(trunk, crown);
      for (let i = 0; i < 6; i++) {
        const stone = new THREE.Mesh(rockGeometry, ruinMaterial);
        const angle = (i / 6) * Math.PI * 2;
        stone.position.set(Math.cos(angle) * 5.2, 0.45, Math.sin(angle) * 5.2);
        stone.scale.set(0.65, 0.8, 0.65);
        landmark.add(stone);
      }
    } else {
      const pillarHeight = sample.biome === 'highlands' ? 7.5 : 5.8;
      const spread = sample.biome === 'tideline' ? 3.8 : 3.1;
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(ruinPillarGeometry, ruinMaterial);
        pillar.position.set(side * spread, pillarHeight / 2, 0);
        pillar.scale.set(0.85, pillarHeight, 0.85);
        pillar.rotation.z = side * -0.08;
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        landmark.add(pillar);
      }
      const harp = new THREE.Mesh(ruinRingGeometry, ruinMaterial);
      harp.position.y = pillarHeight - 0.4;
      harp.scale.setScalar(sample.biome === 'tideline' ? 1.25 : 1);
      landmark.add(harp);
    }

    this.mesh.add(landmark);
  }

  private buildEcho(): void {
    const chance = this.noise.hash2(this.cx * 17 + 5, this.cz * 17 - 9);
    if (chance < 0.48 && (this.cx !== 0 || this.cz !== 0)) return;

    const key = `${this.cx},${this.cz}`;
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

    const shrine = new THREE.Group();
    shrine.name = `shrine_${key}`;
    shrine.position.set(best.x, best.height, best.z);
    const sigil = new THREE.Mesh(echoSigilGeometry, sigilMaterial);
    sigil.rotation.x = -Math.PI / 2;
    sigil.position.y = 0.045;
    shrine.add(sigil);
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2 + 0.35;
      const monolith = new THREE.Mesh(ruinPillarGeometry, ruinMaterial);
      const height = 1.8 + this.noise.hash2(this.cx * 11 + i, this.cz * 13 - i) * 1.8;
      monolith.position.set(Math.cos(angle) * 3.7, height / 2, Math.sin(angle) * 3.7);
      monolith.scale.set(0.42, height, 0.56);
      monolith.rotation.set(0.08 * Math.sin(angle), -angle, 0.12 * Math.cos(angle));
      monolith.castShadow = true;
      monolith.receiveShadow = true;
      shrine.add(monolith);
    }
    this.mesh.add(shrine);

    if (this.collectedEchoes.has(key)) return;

    const group = new THREE.Group();
    group.name = `echo_${key}`;
    group.position.y = 2.1;

    const core = new THREE.Mesh(echoCoreGeometry, echoMaterial);
    core.castShadow = true;
    const horizontalRing = new THREE.Mesh(echoRingGeometry, echoRingMaterial);
    horizontalRing.rotation.x = Math.PI / 2;
    const verticalRing = new THREE.Mesh(echoRingGeometry, echoRingMaterial);
    verticalRing.rotation.y = Math.PI / 2;
    group.add(core, horizontalRing, verticalRing);
    shrine.add(group);

    const beacon = new THREE.Mesh(echoBeaconGeometry, beaconMaterial);
    beacon.position.y = 17;
    beacon.visible = false;
    shrine.add(beacon);

    this.echoes.push({
      key,
      node: group,
      beacon,
      position: new THREE.Vector3(
        this.cx * TERRAIN.CHUNK_SIZE + best.x,
        best.height + 2.1,
        this.cz * TERRAIN.CHUNK_SIZE + best.z
      ),
      revealedUntil: 0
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
    matrices: THREE.Matrix4[],
    shadows = true
  ): void {
    if (matrices.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.name = `${name}_${this.cx}_${this.cz}`;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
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
