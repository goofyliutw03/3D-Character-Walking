import type { MovementIntent, MotionSnapshot } from './motion.ts';
import { SpaceWorldQuery } from '../world/SpaceWorldQuery.ts';
import { finitePoint, type Capsule, type Point3, type QueryHit } from '../world/WorldQuery.ts';

const step = 1 / 60;
const maxSteps = 4;
export const spaceFlight = Object.freeze({ thrust: 8, boost: 12, maxSpeed: 24, brake: 16, reactionTime: .35, margin: 1 });
const length = (v: Point3) => Math.hypot(v.x, v.y, v.z);
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const add = (a: Point3, b: Point3): Point3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (v: Point3, factor: number): Point3 => ({ x: v.x * factor, y: v.y * factor, z: v.z * factor });
const removeInward = (vector: Point3, normal: Point3, strength = 1) =>
  add(vector, scale(normal, -Math.min(0, dot(vector, normal)) * strength));

export function spaceWarningDistance(speed: number): number {
  return speed ** 2 / (2 * spaceFlight.brake) + speed * spaceFlight.reactionTime + spaceFlight.margin;
}

export class SpaceFlightController {
  private state: MotionSnapshot;
  private speedVector: Point3 = { x: 0, y: 0, z: 0 };
  private accumulator = 0;
  private walkingSpeed = 1.8;
  private discarded = 0;
  private boundary: string | null = null;
  private brakeToStop = false;

  constructor(readonly query: SpaceWorldQuery, private capsule: Capsule, readonly spawn: Point3) {
    this.state = { ...spawn, heading: 0, speed: 0, grounded: false, action: 'jump' };
    if (!this.legal(spawn)) throw Error('Invalid space spawn');
  }

  get snapshot(): Readonly<MotionSnapshot> { return { ...this.state }; }
  get shape(): Capsule { return { ...this.capsule }; }
  get velocity(): Point3 { return { ...this.speedVector }; }
  get walkSpeed(): number { return this.walkingSpeed; }
  get droppedTime(): number { return this.discarded; }
  get warning(): string | null { return this.boundary; }

  setWalkSpeed(speed: number): boolean {
    if (!Number.isFinite(speed) || speed < .5 || speed > 4) return false;
    this.walkingSpeed = speed;
    return true;
  }

  private legal(position: Point3, capsule = this.capsule): boolean {
    const result = this.query.overlap(position, capsule);
    return result.ok && !result.value;
  }

  setCapsule(capsule: Capsule): boolean {
    if (!this.legal(this.state, capsule) || !this.legal(this.spawn, capsule)) return false;
    this.capsule = { ...capsule };
    return true;
  }

  relocate(position: Point3, snap = false): boolean {
    if (snap || !this.legal(position)) return false;
    const { x, y, z } = position;
    Object.assign(this.state, { x, y, z });
    this.stop();
    return true;
  }

  reset(): boolean {
    if (!this.relocate(this.spawn)) return false;
    this.state.heading = 0;
    this.discarded = 0;
    return true;
  }

  stop(): void {
    this.speedVector = { x: 0, y: 0, z: 0 };
    this.accumulator = 0;
    this.state.speed = 0;
    this.boundary = null;
    this.brakeToStop = false;
  }

  brake(): void { this.brakeToStop = this.state.speed > 0; }

  update(delta: number, intent: MovementIntent, _speedOverride?: number): Readonly<MotionSnapshot> {
    const thrust = { x: intent.x, y: intent.vertical ?? 0, z: intent.z };
    if (!Number.isFinite(delta) || delta < 0 || delta > 3600 || !finitePoint(thrust)) return this.snapshot;
    const total = this.accumulator + delta;
    const available = Math.floor((total + 1e-10) / step);
    const steps = Math.min(maxSteps, available);
    this.accumulator = Math.max(0, total - available * step);
    this.discarded += (available - steps) * step;
    const direction = scale(thrust, 1 / Math.max(1, length(thrust)));
    for (let i = 0; i < steps; i++) {
      if (!this.advance(direction, intent.run, !!intent.brake || this.brakeToStop)) { this.stop(); break; }
      if (this.state.speed === 0) this.brakeToStop = false;
    }
    return this.snapshot;
  }

  private probe(direction: Point3, speed: number): QueryHit | null {
    if (length(direction) < 1e-10) return null;
    const delta = scale(direction, spaceWarningDistance(speed) / length(direction));
    const result = this.query.sweep(this.state, delta, this.capsule);
    return result.ok ? result.value : null;
  }

  private advance(direction: Point3, boost: boolean, brake: boolean): boolean {
    const speed = length(this.speedVector);
    const travelWarning = this.probe(this.speedVector, speed);
    const thrustWarning = this.probe(direction, Math.max(0, dot(this.speedVector, direction)));
    this.boundary = travelWarning?.id ?? thrustWarning?.id ?? null;

    let thrust = direction;
    for (const warning of [travelWarning, thrustWarning]) {
      if (warning) thrust = removeInward(thrust, warning.normal, 1 - .2 * warning.fraction);
    }
    const acceleration = boost ? spaceFlight.boost : spaceFlight.thrust;
    let velocity = brake
      ? scale(this.speedVector, speed ? Math.max(0, speed - spaceFlight.brake * step) / speed : 0)
      : add(this.speedVector, scale(thrust, acceleration * step));
    const acceleratedSpeed = length(velocity);
    if (acceleratedSpeed > spaceFlight.maxSpeed) velocity = scale(velocity, spaceFlight.maxSpeed / acceleratedSpeed);

    let position: Point3 = this.state;
    let remaining = step;
    for (let i = 0; i < 4 && length(velocity) * remaining > 1e-10; i++) {
      const delta = scale(velocity, remaining);
      const result = this.query.sweep(position, delta, this.capsule);
      if (!result.ok) return false;
      const hit = result.value;
      const fraction = hit?.fraction ?? 1;
      position = add(position, scale(delta, fraction));
      if (!hit) break;
      this.boundary = hit.id;
      remaining *= 1 - fraction;
      velocity = removeInward(velocity, hit.normal);
    }
    if (!this.legal(position)) return false;
    this.speedVector = velocity;
    this.state = { ...this.state, ...position, speed: length(velocity) };
    if (Math.hypot(velocity.x, velocity.z) > 1e-8) this.state.heading = Math.atan2(velocity.x, velocity.z);
    return true;
  }
}
