import * as THREE from 'three';
import { Soundscape } from './audio/Soundscape.ts';
import { PlayerController } from './player/PlayerController.ts';
import { Hud } from './ui/Hud.ts';
import { type Biome, TERRAIN } from './world/Chunk.ts';
import { WORLD, World } from './world/World.ts';
import { SeededRandom } from './world/noise.ts';

const app = document.getElementById('app');
if (!app) throw new Error('Cannot start UNI: missing #app container.');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const skyDay = new THREE.Color('#83b9c2');
const skyDusk = new THREE.Color('#526278');
const skyTopDay = new THREE.Color('#4d879c');
const skyTopNight = new THREE.Color('#313955');
const skyBottomDay = new THREE.Color('#e8dca9');
const skyBottomDusk = new THREE.Color('#d28877');
const motePalette: Record<Biome, THREE.Color> = {
  tideline: new THREE.Color('#d7eee1'),
  meadow: new THREE.Color('#ffd56a'),
  grove: new THREE.Color('#9ed9a8'),
  highlands: new THREE.Color('#edf4e7'),
  aether: new THREE.Color('#a8f8e9')
};
const fogColor = new THREE.Color(skyDay);
scene.background = fogColor;
scene.fog = new THREE.Fog(
  fogColor,
  TERRAIN.CHUNK_SIZE * 1.55,
  TERRAIN.CHUNK_SIZE * (WORLD.RENDER_DISTANCE_CHUNKS + 0.45)
);

const skyUniforms = {
  topColor: { value: new THREE.Color('#4d879c') },
  bottomColor: { value: new THREE.Color('#e8dca9') },
  dusk: { value: 0 },
  time: { value: 0 },
  chorus: { value: 0 }
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(420, 32, 20),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vPosition;
      void main() {
        vPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float dusk;
      uniform float time;
      uniform float chorus;
      varying vec3 vPosition;
      void main() {
        vec3 direction = normalize(vPosition);
        float horizon = smoothstep(-0.18, 0.58, direction.y);
        vec3 color = mix(bottomColor, topColor, horizon);
        float band = pow(1.0 - abs(direction.y), 7.0) * dusk;
        color += vec3(0.24, 0.08, 0.06) * band;
        float auroraBand = smoothstep(0.12, 0.42, direction.y) *
          (1.0 - smoothstep(0.62, 0.88, direction.y));
        float ribbon = pow(0.5 + 0.5 * sin(
          direction.x * 24.0 + direction.z * 13.0 + time * 0.42 +
          sin(direction.z * 11.0 - time * 0.25) * 2.2
        ), 7.0);
        vec3 aurora = mix(vec3(0.2, 0.9, 0.72), vec3(1.0, 0.74, 0.28), ribbon);
        color += aurora * ribbon * auroraBand * chorus * 0.62;
        gl_FragColor = vec4(color, 1.0);
      }
    `
  })
);
sky.renderOrder = -10;
scene.add(sky);

const starField = createStarField();
scene.add(starField);

const hemisphereLight = new THREE.HemisphereLight('#d9f0e8', '#38504a', 1.35);
scene.add(hemisphereLight);

const sunTarget = new THREE.Object3D();
scene.add(sunTarget);
const sunLight = new THREE.DirectionalLight('#ffe8b0', 2.25);
sunLight.target = sunTarget;
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1536, 1536);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 260;
sunLight.shadow.camera.left = -72;
sunLight.shadow.camera.right = 72;
sunLight.shadow.camera.top = 72;
sunLight.shadow.camera.bottom = -72;
sunLight.shadow.bias = -0.0008;
scene.add(sunLight);

const sunDisc = new THREE.Mesh(
  new THREE.IcosahedronGeometry(8, 2),
  new THREE.MeshBasicMaterial({ color: '#ffe6a3', fog: false })
);
scene.add(sunDisc);
const moonDisc = new THREE.Mesh(
  new THREE.IcosahedronGeometry(6.5, 2),
  new THREE.MeshBasicMaterial({ color: '#c8d9d6', fog: false })
);
scene.add(moonDisc);

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(430, 430, 1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshPhysicalMaterial({
    color: '#4d9da1',
    transparent: true,
    opacity: 0.72,
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
    depthWrite: false
  })
);
water.position.y = TERRAIN.WATER_LEVEL;
water.receiveShadow = true;
scene.add(water);
const waterGrid = new THREE.GridHelper(430, 86, '#b7ddd0', '#78aaa2');
const waterGridMaterials = Array.isArray(waterGrid.material)
  ? waterGrid.material
  : [waterGrid.material];
waterGridMaterials.forEach((material) => {
  material.transparent = true;
  material.opacity = 0.13;
  material.depthWrite = false;
});
waterGrid.position.y = TERRAIN.WATER_LEVEL + 0.045;
waterGrid.renderOrder = 2;
scene.add(waterGrid);

const world = new World(scene, TERRAIN.SEED);
world.loadInitial();
const observatory = createObservatory(world.getHeightAt(0, 0));
scene.add(observatory.group);
const ambientMotes = createAmbientMotes();
scene.add(ambientMotes);
const soundscape = new Soundscape();

let player!: PlayerController;
let pulseCooldown = 0;
let elapsed = 0;
let chorusStrength = 0;
let finaleTriggered = false;
const pulses: PulseEffect[] = [];
const bursts: BurstEffect[] = [];
let resonanceTrail: ResonanceTrail | null = null;

const hud = new Hud(app, {
  onPlay: () => {
    void soundscape.unlock();
    player.requestPointerLock();
  },
  onReset: () => player.resetPosition(),
  onToggleSound: () => soundscape.toggleMuted(),
  onJournalChange: (open) => player.setInputSuspended(open)
});

player = new PlayerController(world, renderer.domElement, {
  onLockChange: (locked) => hud.setPlaying(locked),
  onPointerLockError: () => hud.showPointerLockError(),
  onPulse: () => triggerPulse(),
  onJump: () => soundscape.playJump(),
  onLand: (impact) => soundscape.playLand(impact),
  onReset: () => hud.showReset(),
  onStep: (sprinting) => soundscape.playStep(sprinting),
  onWindStep: () => {
    soundscape.playWindStep();
    spawnWindStep(player.getPosition());
  }
});

const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  elapsed += delta;
  pulseCooldown = Math.max(0, pulseCooldown - delta);

  player.update(delta);
  const position = player.getPosition();
  world.update(position.x, position.z, elapsed);
  const biome = world.getBiomeAt(position.x, position.z);
  const nearest = world.getNearestEcho(position);
  const collection = world.collectNearby(position);

  if (collection) {
    const count = collection.total;
    player.setEchoCount(count);
    soundscape.playCollect(count);
    hud.recordDiscovery(count, WORLD.ECHO_GOAL, biome);
    spawnBurst(collection.position, collection.key);
    updateObservatory(count);
    if (count === 2) {
      soundscape.playUnlock(5);
      hud.showUnlock('wind-step');
    }
    if (count === 4) {
      soundscape.playUnlock(9);
      hud.showUnlock('glide');
    }
    if (count === WORLD.ECHO_GOAL && !finaleTriggered) {
      finaleTriggered = true;
      soundscape.playFinale();
      spawnFinale(collection.position);
    }
  }

  updateAtmosphere(position, biome, delta);
  updateEffects(delta);
  soundscape.updateEnvironment(biome, player.getSpeed(), finaleTriggered);

  const nearestBearing = nearest
    ? ((Math.atan2(
        nearest.position.x - position.x,
        -(nearest.position.z - position.z)
      ) *
        180) /
        Math.PI +
        360) %
      360
    : null;

  hud.updateTelemetry({
    position,
    yaw: player.getYaw(),
    biome,
    nearestBearing,
    nearestDistance: nearest?.distance ?? null,
    echoCount: world.getEchoCount(),
    echoGoal: WORLD.ECHO_GOAL,
    speed: player.getSpeed(),
    pulseCooldown,
    sprinting: player.isSprinting(),
    flow: player.getFlow(),
    gliding: player.isGliding(),
    dashing: player.isDashing(),
    windStepProgress: player.getWindStepProgress(),
    windStepUnlocked: player.isWindStepUnlocked()
  });

  renderer.render(scene, player.camera);
}

function triggerPulse(): void {
  if (pulseCooldown > 0) return;
  pulseCooldown = 3.5;
  const position = player.getPosition();
  const nearest = world.revealNearestEcho(position, elapsed);
  soundscape.playPulse();
  hud.showPulse(nearest?.distance ?? null);
  if (nearest) spawnResonanceTrail(position, nearest.position);

  const material = new THREE.MeshBasicMaterial({
    color: '#fff0a4',
    transparent: true,
    opacity: 0.32,
    wireframe: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), material);
  mesh.position.copy(position);
  scene.add(mesh);
  pulses.push({ mesh, material, age: 0, duration: 1.2, maxScale: 49 });
}

function spawnWindStep(origin: Readonly<THREE.Vector3>): void {
  const material = new THREE.MeshBasicMaterial({
    color: '#8ff3df',
    transparent: true,
    opacity: 0.36,
    wireframe: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), material);
  mesh.position.copy(origin);
  scene.add(mesh);
  pulses.push({ mesh, material, age: 0, duration: 0.45, maxScale: 8 });
}

function spawnResonanceTrail(
  origin: Readonly<THREE.Vector3>,
  target: Readonly<THREE.Vector3>
): void {
  if (resonanceTrail) disposeResonanceTrail(resonanceTrail);
  const count = 34;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const progress = i / (count - 1);
    const x = THREE.MathUtils.lerp(origin.x, target.x, progress);
    const z = THREE.MathUtils.lerp(origin.z, target.z, progress);
    positions[i * 3] = x;
    positions[i * 3 + 1] =
      Math.max(world.getHeightAt(x, z) + 1.05, TERRAIN.WATER_LEVEL + 0.4) +
      Math.sin(progress * Math.PI * 8) * 0.22;
    positions[i * 3 + 2] = z;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pointMaterial = new THREE.PointsMaterial({
    color: '#fff0a4',
    size: 0.17,
    transparent: true,
    opacity: 0.9,
    depthWrite: false
  });
  const lineMaterial = new THREE.LineBasicMaterial({
    color: '#8ff3df',
    transparent: true,
    opacity: 0.3,
    depthWrite: false
  });
  const group = new THREE.Group();
  group.add(new THREE.Points(geometry, pointMaterial), new THREE.Line(geometry, lineMaterial));
  scene.add(group);
  resonanceTrail = { group, geometry, pointMaterial, lineMaterial, age: 0 };
}

function spawnBurst(origin: THREE.Vector3, seed: string): void {
  const count = 38;
  const positions = new Float32Array(count * 3);
  const velocities: THREE.Vector3[] = [];
  const random = new SeededRandom(`${TERRAIN.SEED}:burst:${seed}`);
  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    positions[offset] = origin.x;
    positions[offset + 1] = origin.y;
    positions[offset + 2] = origin.z;
    const angle = (i / count) * Math.PI * 2 + random.next() * 0.2;
    const lift = 1.8 + random.next() * 3.5;
    const spread = 1.5 + random.next() * 3.2;
    velocities.push(new THREE.Vector3(Math.cos(angle) * spread, lift, Math.sin(angle) * spread));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#ffe38a',
    size: 0.11,
    transparent: true,
    opacity: 1,
    depthWrite: false
  });
  const points = new THREE.Points(geometry, material);
  scene.add(points);
  bursts.push({ points, geometry, material, velocities, age: 0 });
}

function updateEffects(delta: number): void {
  for (let i = pulses.length - 1; i >= 0; i--) {
    const pulse = pulses[i];
    pulse.age += delta;
    const progress = pulse.age / pulse.duration;
    pulse.mesh.scale.setScalar(1 + progress * (pulse.maxScale - 1));
    pulse.material.opacity = (1 - progress) * 0.3;
    pulse.mesh.rotation.y += delta * 0.2;
    if (progress >= 1) {
      scene.remove(pulse.mesh);
      pulse.mesh.geometry.dispose();
      pulse.material.dispose();
      pulses.splice(i, 1);
    }
  }

  for (let i = bursts.length - 1; i >= 0; i--) {
    const burst = bursts[i];
    burst.age += delta;
    const positions = burst.geometry.attributes.position.array as Float32Array;
    burst.velocities.forEach((velocity, index) => {
      const offset = index * 3;
      positions[offset] += velocity.x * delta;
      positions[offset + 1] += velocity.y * delta;
      positions[offset + 2] += velocity.z * delta;
      velocity.y -= 7.5 * delta;
      velocity.multiplyScalar(1 - delta * 0.55);
    });
    burst.geometry.attributes.position.needsUpdate = true;
    burst.material.opacity = Math.max(0, 1 - burst.age / 1.4);
    if (burst.age >= 1.4) {
      scene.remove(burst.points);
      burst.geometry.dispose();
      burst.material.dispose();
      bursts.splice(i, 1);
    }
  }

  if (resonanceTrail) {
    resonanceTrail.age += delta;
    const fade = THREE.MathUtils.clamp(1 - resonanceTrail.age / 5.5, 0, 1);
    resonanceTrail.pointMaterial.opacity = fade * (0.74 + Math.sin(elapsed * 5) * 0.18);
    resonanceTrail.pointMaterial.size = 0.15 + Math.sin(elapsed * 3.2) * 0.03;
    resonanceTrail.lineMaterial.opacity = fade * 0.3;
    if (resonanceTrail.age >= 5.5) disposeResonanceTrail(resonanceTrail);
  }
}

function disposeResonanceTrail(trail: ResonanceTrail): void {
  scene.remove(trail.group);
  trail.geometry.dispose();
  trail.pointMaterial.dispose();
  trail.lineMaterial.dispose();
  if (resonanceTrail === trail) resonanceTrail = null;
}

function spawnFinale(origin: THREE.Vector3): void {
  const finaleMaterial = new THREE.MeshBasicMaterial({
    color: '#ffd66f',
    transparent: true,
    opacity: 0.5,
    wireframe: true,
    depthWrite: false
  });
  const finaleMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), finaleMaterial);
  finaleMesh.position.copy(origin);
  scene.add(finaleMesh);
  pulses.push({
    mesh: finaleMesh,
    material: finaleMaterial,
    age: 0,
    duration: 3.4,
    maxScale: 130
  });
  for (let i = 0; i < 3; i++) {
    window.setTimeout(() => spawnBurst(origin, `finale:${i}`), 400 + i * 420);
  }
}

function updateAtmosphere(
  position: Readonly<THREE.Vector3>,
  biome: Biome,
  delta: number
): void {
  const orbitAngle = elapsed * 0.018 + 0.8;
  const dayWave = (Math.sin(orbitAngle) + 1) / 2;
  const dusk = THREE.MathUtils.smoothstep(0.52 - dayWave, 0, 0.48);
  chorusStrength = THREE.MathUtils.damp(chorusStrength, finaleTriggered ? 1 : 0, 0.72, delta);
  fogColor.lerpColors(skyDusk, skyDay, 0.45 + dayWave * 0.55);
  scene.background = fogColor;
  if (scene.fog) scene.fog.color.copy(fogColor);
  skyUniforms.dusk.value = dusk;
  skyUniforms.time.value = elapsed;
  skyUniforms.chorus.value = chorusStrength;
  skyUniforms.topColor.value.lerpColors(skyTopNight, skyTopDay, dayWave);
  skyUniforms.bottomColor.value.lerpColors(skyBottomDusk, skyBottomDay, dayWave);

  sky.position.copy(position);
  starField.position.copy(position);
  starField.material.opacity = THREE.MathUtils.damp(
    starField.material.opacity,
    Math.max(0, 0.55 - dayWave) * 1.4,
    2,
    delta
  );
  const sunX = Math.cos(orbitAngle) * 185;
  const sunY = Math.sin(orbitAngle) * 145;
  sunDisc.position.set(position.x + sunX, position.y + sunY, position.z - 175);
  moonDisc.position.set(position.x - sunX, position.y - sunY, position.z + 175);

  const snap = 12;
  const lightX = Math.round(position.x / snap) * snap;
  const lightZ = Math.round(position.z / snap) * snap;
  sunTarget.position.set(lightX, 0, lightZ);
  sunLight.position.set(
    lightX + Math.cos(orbitAngle) * 92,
    Math.max(34, 45 + Math.sin(orbitAngle) * 100),
    lightZ + 58
  );
  sunLight.intensity = 1.35 + dayWave * 1.05;
  hemisphereLight.intensity = 0.72 + dayWave * 0.7;

  ambientMotes.position.copy(position);
  ambientMotes.rotation.y += delta * (biome === 'aether' ? 0.055 : 0.018);
  ambientMotes.material.color.lerp(motePalette[biome], 1 - Math.exp(-delta * 1.8));
  ambientMotes.material.opacity = THREE.MathUtils.damp(
    ambientMotes.material.opacity,
    biome === 'grove' || biome === 'aether' ? 0.52 : 0.24,
    1.5,
    delta
  );
  observatory.sockets.forEach((socket, index) => {
    if (index >= world.getEchoCount()) return;
    socket.rotation.y += delta * (0.6 + index * 0.05);
    socket.position.y =
      1.2 + Math.sin(elapsed * 1.4 + index) * (finaleTriggered ? 0.55 : 0.16);
  });

  water.position.x = Math.round(position.x / TERRAIN.CHUNK_SIZE) * TERRAIN.CHUNK_SIZE;
  water.position.z = Math.round(position.z / TERRAIN.CHUNK_SIZE) * TERRAIN.CHUNK_SIZE;
  water.position.y = TERRAIN.WATER_LEVEL + Math.sin(elapsed * 0.65) * 0.035;
  waterGrid.position.x = Math.round(position.x / 5) * 5 + Math.sin(elapsed * 0.12) * 0.55;
  waterGrid.position.z = Math.round(position.z / 5) * 5 + Math.cos(elapsed * 0.1) * 0.55;
  waterGrid.position.y = water.position.y + 0.045;
  (water.material as THREE.MeshPhysicalMaterial).opacity =
    0.66 + Math.sin(elapsed * 0.34) * 0.025;
}

function createStarField(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const random = new SeededRandom(`${TERRAIN.SEED}:stars`);
  for (let i = 0; i < count; i++) {
    const radius = 330;
    const theta = random.next() * Math.PI * 2;
    const y = 0.08 + random.next() * 0.9;
    const horizontal = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(theta) * horizontal * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * horizontal * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#f2f0d5',
    size: 0.8,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false
  });
  return new THREE.Points(geometry, material);
}

function createAmbientMotes(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
  const count = 120;
  const positions = new Float32Array(count * 3);
  const random = new SeededRandom(`${TERRAIN.SEED}:motes`);
  for (let i = 0; i < count; i++) {
    const angle = random.next() * Math.PI * 2;
    const radius = 6 + random.next() * 34;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = -2 + random.next() * 14;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: motePalette.meadow,
    size: 0.11,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  return new THREE.Points(geometry, material);
}

function createObservatory(height: number): Observatory {
  const group = new THREE.Group();
  group.name = 'origin_observatory';
  group.position.y = height + 0.08;
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: '#63726b',
    roughness: 0.92,
    flatShading: true
  });
  const dormantMaterial = new THREE.MeshStandardMaterial({
    color: '#53645e',
    emissive: '#142c2a',
    emissiveIntensity: 0.15,
    flatShading: true
  });
  const litMaterial = new THREE.MeshStandardMaterial({
    color: '#ffe38a',
    emissive: '#ffc857',
    emissiveIntensity: 1.1,
    flatShading: true
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.14, 6, 32), stoneMaterial);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const sockets: THREE.Mesh[] = [];
  for (let i = 0; i < WORLD.ECHO_GOAL; i++) {
    const angle = (i / WORLD.ECHO_GOAL) * Math.PI * 2 - Math.PI / 2;
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.7, 6), stoneMaterial);
    pedestal.position.set(Math.cos(angle) * 5.4, 0.35, Math.sin(angle) * 5.4);
    pedestal.castShadow = true;
    const socket = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), dormantMaterial);
    socket.position.set(Math.cos(angle) * 5.4, 1.2, Math.sin(angle) * 5.4);
    socket.userData.dormantMaterial = dormantMaterial;
    socket.userData.litMaterial = litMaterial;
    sockets.push(socket);
    group.add(pedestal, socket);
  }
  return { group, sockets };
}

function updateObservatory(count: number): void {
  observatory.sockets.forEach((socket, index) => {
    socket.material =
      index < count
        ? (socket.userData.litMaterial as THREE.Material)
        : (socket.userData.dormantMaterial as THREE.Material);
  });
}

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  player.camera.aspect = width / height;
  player.camera.updateProjectionMatrix();
});

interface PulseEffect {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  material: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxScale: number;
}

interface BurstEffect {
  points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  geometry: THREE.BufferGeometry;
  material: THREE.PointsMaterial;
  velocities: THREE.Vector3[];
  age: number;
}

interface ResonanceTrail {
  group: THREE.Group;
  geometry: THREE.BufferGeometry;
  pointMaterial: THREE.PointsMaterial;
  lineMaterial: THREE.LineBasicMaterial;
  age: number;
}

interface Observatory {
  group: THREE.Group;
  sockets: THREE.Mesh[];
}

animate();
