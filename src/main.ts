import * as THREE from 'three';
import { World, WORLD } from './world/World.ts';
import { TERRAIN } from './world/Chunk.ts';
import { PlayerController } from './player/PlayerController.ts';
import { Hud } from './ui/Hud.ts';

/**
 * Top-level application bootstrap.
 * Wires together the renderer, scene, lighting, world generator,
 * first-person controller, and HUD.
 */

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app container');

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

// Scene + fog. Fog starts near the edge of the closest chunks and fades out
// at the render distance, hiding the chunk load boundary.
const scene = new THREE.Scene();
scene.background = new THREE.Color('#87ceeb');
scene.fog = new THREE.Fog(
  '#87ceeb',
  TERRAIN.CHUNK_SIZE * 1.5,
  TERRAIN.CHUNK_SIZE * WORLD.RENDER_DISTANCE_CHUNKS
);

// Simple skydome
const skyGeo = new THREE.SphereGeometry(400, 32, 32);
const skyMat = new THREE.MeshBasicMaterial({
  color: '#bfe3f5',
  side: THREE.BackSide,
  fog: false
});
const sky = new THREE.Mesh(skyGeo, skyMat);
scene.add(sky);

// Lighting
const ambientLight = new THREE.AmbientLight('#ffffff', 0.55);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight('#fff5e6', 1.1);
sunLight.position.set(120, 160, 80);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 300;
const shadowSize = TERRAIN.CHUNK_SIZE * (WORLD.RENDER_DISTANCE_CHUNKS + 1);
sunLight.shadow.camera.left = -shadowSize;
sunLight.shadow.camera.right = shadowSize;
sunLight.shadow.camera.top = shadowSize;
sunLight.shadow.camera.bottom = -shadowSize;
scene.add(sunLight);

// World
const world = new World(scene, TERRAIN.SEED);
world.loadInitial();

// UI
const hud = new Hud(app);

// Player
const player = new PlayerController(
  world,
  renderer.domElement,
  hud.startScreen,
  hud.instructions,
  hud.stats
);

// Main loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05); // Clamp delta to avoid big jumps

  player.update(delta);
  world.update(player.getPosition().x, player.getPosition().z);

  // Make sky follow the player so it always feels distant
  sky.position.copy(player.getPosition());

  // Update HUD coordinates
  const pos = player.getPosition();
  hud.updatePosition(pos.x, pos.y, pos.z);

  renderer.render(scene, player.camera);
}

animate();
