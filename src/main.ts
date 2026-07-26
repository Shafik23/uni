import * as THREE from 'three';
import { Soundscape } from './audio/Soundscape.ts';
import { PlayerController } from './player/PlayerController.ts';
import { Hud } from './ui/Hud.ts';
import { TERRAIN } from './world/Chunk.ts';
import { WORLD, World } from './world/World.ts';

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
  dusk: { value: 0 }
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
      varying vec3 vPosition;
      void main() {
        float horizon = smoothstep(-0.18, 0.58, normalize(vPosition).y);
        vec3 color = mix(bottomColor, topColor, horizon);
        float band = pow(1.0 - abs(normalize(vPosition).y), 7.0) * dusk;
        color += vec3(0.24, 0.08, 0.06) * band;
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
const soundscape = new Soundscape();

let player!: PlayerController;
let pulseCooldown = 0;
let elapsed = 0;
const pulses: PulseEffect[] = [];
const bursts: BurstEffect[] = [];

const hud = new Hud(app, {
  onPlay: () => {
    void soundscape.unlock();
    player.requestPointerLock();
  },
  onReset: () => player.resetPosition(),
  onToggleSound: () => soundscape.toggleMuted()
});

player = new PlayerController(world, renderer.domElement, {
  onLockChange: (locked) => hud.setPlaying(locked),
  onPointerLockError: () => hud.showPointerLockError(),
  onPulse: () => triggerPulse(),
  onJump: () => soundscape.playJump(),
  onLand: (impact) => soundscape.playLand(impact),
  onReset: () => hud.showReset(),
  onStep: (sprinting) => soundscape.playStep(sprinting)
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
  const nearest = world.getNearestEcho(position as THREE.Vector3);
  const collection = world.collectNearby(position as THREE.Vector3);

  if (collection) {
    const count = collection.total;
    soundscape.playCollect(count);
    hud.recordDiscovery(count, WORLD.ECHO_GOAL, biome);
    spawnBurst(collection.position);
  }

  updateAtmosphere(position, delta);
  updateEffects(delta);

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
    sprinting: player.isSprinting()
  });

  renderer.render(scene, player.camera);
}

function triggerPulse(): void {
  if (pulseCooldown > 0) return;
  pulseCooldown = 3.5;
  const position = player.getPosition();
  const nearest = world.getNearestEcho(position as THREE.Vector3);
  soundscape.playPulse();
  hud.showPulse(nearest?.distance ?? null);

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
  pulses.push({ mesh, material, age: 0 });
}

function spawnBurst(origin: THREE.Vector3): void {
  const count = 38;
  const positions = new Float32Array(count * 3);
  const velocities: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    positions[offset] = origin.x;
    positions[offset + 1] = origin.y;
    positions[offset + 2] = origin.z;
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
    const lift = 1.8 + Math.random() * 3.5;
    const spread = 1.5 + Math.random() * 3.2;
    velocities.push(new THREE.Vector3(Math.cos(angle) * spread, lift, Math.sin(angle) * spread));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#ffe38a',
    size: 0.22,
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
    const progress = pulse.age / 1.2;
    pulse.mesh.scale.setScalar(1 + progress * 48);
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
}

function updateAtmosphere(position: Readonly<THREE.Vector3>, delta: number): void {
  const dayWave = (Math.sin(elapsed * 0.018 + 0.8) + 1) / 2;
  const dusk = THREE.MathUtils.smoothstep(0.52 - dayWave, 0, 0.48);
  fogColor.lerpColors(skyDusk, skyDay, 0.45 + dayWave * 0.55);
  scene.background = fogColor;
  if (scene.fog) scene.fog.color.copy(fogColor);
  skyUniforms.dusk.value = dusk;
  skyUniforms.topColor.value.lerpColors(
    new THREE.Color('#313955'),
    new THREE.Color('#4d879c'),
    dayWave
  );
  skyUniforms.bottomColor.value.lerpColors(
    new THREE.Color('#d28877'),
    new THREE.Color('#e8dca9'),
    dayWave
  );

  sky.position.copy(position);
  starField.position.copy(position);
  starField.material.opacity = THREE.MathUtils.damp(
    starField.material.opacity,
    Math.max(0, 0.55 - dayWave) * 1.4,
    2,
    delta
  );
  sunDisc.position.set(position.x + 155, position.y + 105, position.z - 195);

  const snap = 12;
  const lightX = Math.round(position.x / snap) * snap;
  const lightZ = Math.round(position.z / snap) * snap;
  sunTarget.position.set(lightX, 0, lightZ);
  sunLight.position.set(lightX + 72, 115, lightZ + 58);
  sunLight.intensity = 1.35 + dayWave * 1.05;
  hemisphereLight.intensity = 0.72 + dayWave * 0.7;

  water.position.x = Math.round(position.x / TERRAIN.CHUNK_SIZE) * TERRAIN.CHUNK_SIZE;
  water.position.z = Math.round(position.z / TERRAIN.CHUNK_SIZE) * TERRAIN.CHUNK_SIZE;
  water.position.y = TERRAIN.WATER_LEVEL + Math.sin(elapsed * 0.65) * 0.035;
  waterGrid.position.x = water.position.x + Math.sin(elapsed * 0.12) * 1.2;
  waterGrid.position.z = water.position.z + Math.cos(elapsed * 0.1) * 1.2;
  waterGrid.position.y = water.position.y + 0.045;
  (water.material as THREE.MeshPhysicalMaterial).opacity =
    0.66 + Math.sin(elapsed * 0.34) * 0.025;
}

function createStarField(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
  const count = 420;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const radius = 330;
    const theta = Math.random() * Math.PI * 2;
    const y = 0.08 + Math.random() * 0.9;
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
}

interface BurstEffect {
  points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  geometry: THREE.BufferGeometry;
  material: THREE.PointsMaterial;
  velocities: THREE.Vector3[];
  age: number;
}

animate();
