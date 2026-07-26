import * as THREE from 'three';
import { TERRAIN } from '../world/Chunk.ts';
import { World } from '../world/World.ts';

export const PLAYER = {
  WALK_SPEED: 7.5,
  SPRINT_SPEED: 13.5,
  GROUND_ACCELERATION: 15,
  AIR_ACCELERATION: 4.5,
  JUMP_SPEED: 10.5,
  GRAVITY: 29,
  EYE_HEIGHT: 2.2,
  MOUSE_SENSITIVITY: 0.0018,
  MIN_PITCH: -Math.PI / 2 + 0.08,
  MAX_PITCH: Math.PI / 2 - 0.08,
  COYOTE_TIME: 0.12,
  JUMP_BUFFER_TIME: 0.14
} as const;

export interface PlayerEvents {
  onLockChange: (locked: boolean) => void;
  onPointerLockError: () => void;
  onPulse: () => void;
  onJump: () => void;
  onLand: (impact: number) => void;
  onReset: () => void;
  onStep: (sprinting: boolean) => void;
}

export class PlayerController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly velocity = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly world: World;
  private readonly canvas: HTMLCanvasElement;
  private readonly events: PlayerEvents;
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private onGround = false;
  private coyoteTimer = 0;
  private jumpBuffer = 0;
  private bobClock = 0;
  private stepClock = 0;
  private visualY = 0;
  private moving = false;
  private sprinting = false;

  private readonly keys = {
    w: false,
    a: false,
    s: false,
    d: false,
    shift: false
  };

  constructor(world: World, canvas: HTMLCanvasElement, events: PlayerEvents) {
    this.world = world;
    this.canvas = canvas;
    this.events = events;
    this.camera = new THREE.PerspectiveCamera(
      74,
      window.innerWidth / window.innerHeight,
      0.1,
      760
    );
    this.resetPosition(false);
    this.bindEvents();
  }

  requestPointerLock(): void {
    void this.canvas.requestPointerLock().catch(() => this.events.onPointerLockError());
  }

  resetPosition(notify = true): void {
    this.position.set(0, this.getWalkableHeight(0, 0) + PLAYER.EYE_HEIGHT, 0);
    this.yaw = 0;
    this.pitch = -0.04;
    this.roll = 0;
    this.velocity.set(0, 0, 0);
    this.onGround = true;
    this.visualY = 0;
    this.updateCameraTransform();
    if (notify) this.events.onReset();
  }

  update(delta: number): void {
    if (document.pointerLockElement !== this.canvas) {
      this.updateCameraFeel(delta, 0);
      return;
    }

    this.jumpBuffer = Math.max(0, this.jumpBuffer - delta);
    this.coyoteTimer = this.onGround
      ? PLAYER.COYOTE_TIME
      : Math.max(0, this.coyoteTimer - delta);

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (this.keys.w) wish.add(forward);
    if (this.keys.s) wish.sub(forward);
    if (this.keys.d) wish.add(right);
    if (this.keys.a) wish.sub(right);
    this.moving = wish.lengthSq() > 0;
    if (this.moving) wish.normalize();

    this.sprinting = this.keys.shift && this.moving && this.onGround;
    const speed = this.sprinting ? PLAYER.SPRINT_SPEED : PLAYER.WALK_SPEED;
    const acceleration = this.onGround ? PLAYER.GROUND_ACCELERATION : PLAYER.AIR_ACCELERATION;
    const blend = 1 - Math.exp(-acceleration * delta);
    const targetX = wish.x * speed;
    const targetZ = wish.z * speed;
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetX, blend);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetZ, blend);

    if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = PLAYER.JUMP_SPEED;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBuffer = 0;
      this.events.onJump();
    }

    this.velocity.y -= PLAYER.GRAVITY * delta;
    const previousX = this.position.x;
    const previousZ = this.position.z;
    const nextX = previousX + this.velocity.x * delta;
    const nextZ = previousZ + this.velocity.z * delta;
    const nextY = this.position.y + this.velocity.y * delta;
    const nextHeight = this.getWalkableHeight(nextX, nextZ);
    const previousHeight = this.getWalkableHeight(previousX, previousZ);

    // Sharp cliff faces stop horizontal motion; ordinary slopes remain fluid.
    const blocked = nextHeight - previousHeight > 1.65;
    const resolvedX = blocked ? previousX : nextX;
    const resolvedZ = blocked ? previousZ : nextZ;
    if (blocked) {
      this.velocity.x *= 0.15;
      this.velocity.z *= 0.15;
    }

    const groundY = this.getWalkableHeight(resolvedX, resolvedZ) + PLAYER.EYE_HEIGHT;
    if (nextY <= groundY) {
      const impact = Math.max(0, -this.velocity.y);
      const landed = !this.onGround;
      this.position.set(resolvedX, groundY, resolvedZ);
      this.velocity.y = 0;
      this.onGround = true;
      if (landed && impact > 3) {
        this.visualY = -Math.min(0.18, impact * 0.012);
        this.events.onLand(impact);
      }
    } else {
      this.position.set(resolvedX, nextY, resolvedZ);
      this.onGround = false;
    }

    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.updateSteps(delta, horizontalSpeed);
    this.updateCameraFeel(delta, horizontalSpeed);
  }

  getPosition(): Readonly<THREE.Vector3> {
    return this.position;
  }

  getYaw(): number {
    return this.yaw;
  }

  getSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  isSprinting(): boolean {
    return this.sprinting;
  }

  private bindEvents(): void {
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked) this.clearInput();
      this.events.onLockChange(locked);
    });
    document.addEventListener('pointerlockerror', () => this.events.onPointerLockError());

    document.addEventListener('mousemove', (event) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.yaw -= event.movementX * PLAYER.MOUSE_SENSITIVITY;
      this.pitch -= event.movementY * PLAYER.MOUSE_SENSITIVITY;
      this.pitch = THREE.MathUtils.clamp(this.pitch, PLAYER.MIN_PITCH, PLAYER.MAX_PITCH);
    });

    window.addEventListener('keydown', (event) => {
      if (document.pointerLockElement === this.canvas && event.code === 'Space') {
        event.preventDefault();
      }
      this.handleKey(event.code, true);
    });
    window.addEventListener('keyup', (event) => this.handleKey(event.code, false));
    window.addEventListener('blur', () => this.clearInput());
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
        if (pressed && this.jumpBuffer === 0) this.jumpBuffer = PLAYER.JUMP_BUFFER_TIME;
        break;
      case 'KeyQ':
        if (pressed && document.pointerLockElement === this.canvas) this.events.onPulse();
        break;
      case 'KeyR':
        if (pressed && document.pointerLockElement === this.canvas) this.resetPosition();
        break;
    }
  }

  private updateSteps(delta: number, speed: number): void {
    if (!this.onGround || speed < 1.4) {
      this.stepClock = 0;
      return;
    }
    this.stepClock += delta * speed;
    const interval = this.sprinting ? 5 : 5.8;
    if (this.stepClock >= interval) {
      this.stepClock %= interval;
      this.events.onStep(this.sprinting);
    }
  }

  private getWalkableHeight(x: number, z: number): number {
    // Low basins become waist-deep crossings instead of forcing the camera underwater.
    return Math.max(this.world.getHeightAt(x, z), TERRAIN.WATER_LEVEL - 1.05);
  }

  private updateCameraFeel(delta: number, speed: number): void {
    const movingOnGround = this.onGround && speed > 0.8;
    if (movingOnGround) this.bobClock += delta * (this.sprinting ? 13 : 9);
    const bobAmount = movingOnGround ? (this.sprinting ? 0.095 : 0.055) : 0;
    const targetVisualY = Math.sin(this.bobClock * 2) * bobAmount;
    this.visualY = THREE.MathUtils.damp(this.visualY, targetVisualY, 13, delta);
    const targetRoll = movingOnGround ? Math.sin(this.bobClock) * 0.008 : 0;
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 10, delta);
    const targetFov = this.sprinting ? 80 : 74;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, delta);
    this.camera.updateProjectionMatrix();
    this.updateCameraTransform();
  }

  private updateCameraTransform(): void {
    this.camera.position.copy(this.position);
    this.camera.position.y += this.visualY;
    const yawRotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.yaw
    );
    const pitchRotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      this.pitch
    );
    const rollRotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      this.roll
    );
    this.camera.quaternion.copy(yawRotation.multiply(pitchRotation).multiply(rollRotation));
  }

  private clearInput(): void {
    Object.assign(this.keys, { w: false, a: false, s: false, d: false, shift: false });
    this.sprinting = false;
    this.moving = false;
  }
}
