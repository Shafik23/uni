import * as THREE from 'three';
import { World } from '../world/World.ts';

/** Player movement constants. Easy to tweak. */
export const PLAYER = {
  WALK_SPEED: 8,
  SPRINT_SPEED: 16,
  JUMP_SPEED: 10,
  GRAVITY: 28,
  EYE_HEIGHT: 2.2,
  PLAYER_RADIUS: 0.6,
  MOUSE_SENSITIVITY: 0.002,
  MIN_PITCH: -Math.PI / 2 + 0.05,
  MAX_PITCH: Math.PI / 2 - 0.05
} as const;

/**
 * First-person controller with pointer-lock mouse look, WASD movement,
 * sprint, jump, gravity, and simple ground collision against the procedural world.
 */
export class PlayerController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly velocity = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private onGround = false;
  private world: World;
  private canvas: HTMLCanvasElement;
  private startScreen: HTMLElement;
  private instructions: HTMLElement;
  private hud: HTMLElement;

  // Input state
  private keys = {
    w: false,
    a: false,
    s: false,
    d: false,
    shift: false,
    space: false
  };

  private resetRequested = false;

  constructor(
    world: World,
    canvas: HTMLCanvasElement,
    startScreen: HTMLElement,
    instructions: HTMLElement,
    hud: HTMLElement
  ) {
    this.world = world;
    this.canvas = canvas;
    this.startScreen = startScreen;
    this.instructions = instructions;
    this.hud = hud;

    this.camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    this.resetPosition();

    this.bindEvents();
  }

  /** Resets the player to the starting position. */
  resetPosition(): void {
    this.camera.position.set(0, this.getGroundHeight(0, 0) + PLAYER.EYE_HEIGHT, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.velocity.set(0, 0, 0);
    this.updateCameraRotation();
  }

  private getGroundHeight(x: number, z: number): number {
    return this.world.getHeightAt(x, z);
  }

  private bindEvents(): void {
    // Pointer lock
    this.startScreen.addEventListener('click', () => {
      this.canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === this.canvas) {
        this.startScreen.style.display = 'none';
        this.instructions.style.opacity = '0.2';
        this.hud.style.display = 'block';
      } else {
        this.startScreen.style.display = 'flex';
        this.instructions.style.opacity = '1';
        this.hud.style.display = 'none';
      }
    });

    // Mouse look
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.yaw -= e.movementX * PLAYER.MOUSE_SENSITIVITY;
      this.pitch -= e.movementY * PLAYER.MOUSE_SENSITIVITY;
      this.pitch = THREE.MathUtils.clamp(this.pitch, PLAYER.MIN_PITCH, PLAYER.MAX_PITCH);
      this.updateCameraRotation();
    });

    // Keyboard input
    window.addEventListener('keydown', (e) => this.handleKey(e.code, true));
    window.addEventListener('keyup', (e) => this.handleKey(e.code, false));

    // Window resize
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  private handleKey(code: string, pressed: boolean): void {
    switch (code) {
      case 'KeyW':
        this.keys.w = pressed;
        break;
      case 'KeyA':
        this.keys.a = pressed;
        break;
      case 'KeyS':
        this.keys.s = pressed;
        break;
      case 'KeyD':
        this.keys.d = pressed;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.shift = pressed;
        break;
      case 'Space':
        this.keys.space = pressed;
        break;
      case 'KeyR':
        if (pressed) this.resetRequested = true;
        break;
    }
  }

  private updateCameraRotation(): void {
    const q = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch));
    this.camera.quaternion.copy(q);
  }

  /** Call once per frame with the delta time in seconds. */
  update(delta: number): void {
    if (this.resetRequested) {
      this.resetPosition();
      this.resetRequested = false;
    }

    if (document.pointerLockElement !== this.canvas) return;

    // Build wish direction from keyboard input, relative to camera yaw
    const wish = new THREE.Vector3();
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    forward.y = 0;
    right.y = 0;
    forward.normalize();
    right.normalize();

    if (this.keys.w) wish.add(forward);
    if (this.keys.s) wish.sub(forward);
    if (this.keys.d) wish.add(right);
    if (this.keys.a) wish.sub(right);
    if (wish.lengthSq() > 0) wish.normalize();

    const speed = this.keys.shift ? PLAYER.SPRINT_SPEED : PLAYER.WALK_SPEED;

    // Apply horizontal movement with simple acceleration
    const targetVelocity = wish.clone().multiplyScalar(speed);
    const smoothing = 12 * delta; // higher = snappier
    this.velocity.x += (targetVelocity.x - this.velocity.x) * smoothing;
    this.velocity.z += (targetVelocity.z - this.velocity.z) * smoothing;

    // Jump
    if (this.keys.space && this.onGround) {
      this.velocity.y = PLAYER.JUMP_SPEED;
      this.onGround = false;
    }

    // Gravity
    this.velocity.y -= PLAYER.GRAVITY * delta;

    // Integrate
    const prevX = this.camera.position.x;
    const prevZ = this.camera.position.z;
    const nextX = prevX + this.velocity.x * delta;
    const nextZ = prevZ + this.velocity.z * delta;
    const nextY = this.camera.position.y + this.velocity.y * delta;

    // Ground collision
    const groundH = this.getGroundHeight(nextX, nextZ);
    const groundY = groundH + PLAYER.EYE_HEIGHT;

    if (nextY <= groundY) {
      this.camera.position.set(nextX, groundY, nextZ);
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.camera.position.set(nextX, nextY, nextZ);
      this.onGround = false;
    }

    // Simple wall collision: revert horizontal movement if the slope is too steep
    const prevH = this.getGroundHeight(prevX, prevZ);
    const nextH = this.getGroundHeight(nextX, nextZ);
    if (Math.abs(nextH - prevH) > 3) {
      this.camera.position.x = prevX;
      this.camera.position.z = prevZ;
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  /** Returns the player's current world position for the HUD. */
  getPosition(): THREE.Vector3 {
    return this.camera.position.clone();
  }
}
