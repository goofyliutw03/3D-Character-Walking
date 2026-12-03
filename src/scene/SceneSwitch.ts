import { Scene, type Box3, type Group, type Vector3 } from 'three';
import type { WalkableWorld } from '../character/motion';
import type { SolarSettings } from './SolarPosition';
import type { TimeOfDay } from './CityScene';
import type { EnvironmentLight } from './EnvironmentLights';
import type { Headlamp } from './Headlamp';
import { sceneControlPolicy, type SceneControlPolicy } from './SceneControlPolicy.ts';

import type { DressingRoomPreview } from './DressingRoom';
import type { EnvironmentId } from './EnvironmentId.ts';
import type { SwimExit } from '../character/SwimController.ts';
import type { WaterVolume } from '../water/WaterVolume.ts';
import type { Capsule, Point3 } from '../world/WorldQuery.ts';
export type { EnvironmentId } from './EnvironmentId.ts';
export interface TerrainSettings { quality: 'standard' | 'low'; wind: boolean }
export interface Environment {
  readonly id: EnvironmentId;
  readonly scene: Scene;
  readonly environment: Group;
  readonly walkableWorld: WalkableWorld;
  readonly spawn: { x: number; y?: number; z: number };
  readonly targetSpawn?: { x: number; z: number };
  readonly cityFeatures: boolean;
  readonly dressingRoom?: DressingRoomPreview;
  readonly controls?: SceneControlPolicy;
  readonly ceiling?: number;
  readonly maxPlacementHeight?: number;
  readonly cameraGroundHeight?: (position: { x: number; y: number; z: number }) => number;
  readonly headlamp?: Headlamp;
  readonly lights?: readonly EnvironmentLight[];
  readonly swim?: {
    water: WaterVolume;
    exit: SwimExit;
    nearBodyCollision(position: Point3, reach: number): boolean;
    fitBody(body: Box3, position: Point3, capsule?: Capsule, holdDepth?: boolean): Point3 | undefined;
    constrainCamera(position: Vector3, clearance: number): void;
    updateCamera(position: Point3): boolean;
  };
  readonly waterwayGate?: { readonly closed: boolean; toggle(position: Point3, capsule: Capsule): boolean };
  readonly terrain?: {
    getSettings(): TerrainSettings;
    configure(patch: Partial<TerrainSettings>): boolean;
  };
  readonly solar?: {
    getSettings(): SolarSettings;
    configure(patch: Partial<SolarSettings>): boolean;
    getTime(): TimeOfDay;
    setTime(time: TimeOfDay): boolean;
  };
  update?(delta: number, reducedMotion: boolean): void;
  updateCamera?(position: Point3): boolean;
  dispose(): void;
}

export class SceneSwitch {
  readonly root = new Scene();
  private version = 0;
  private current: Environment;

  constructor(initial: Environment) {
    this.current = initial;
    this.root.add(initial.scene);
    this.syncAppearance();
  }

  get active(): Environment { return this.current; }
  get controls(): SceneControlPolicy {
    return this.current.controls ?? sceneControlPolicy(this.current.ceiling === undefined ? 'open' : 'enclosed');
  }

  syncAppearance(): void {
    this.root.background = this.current.scene.background;
    this.root.fog = this.current.scene.fog;
  }

  cancel(): void { this.version++; }

  async select(id: EnvironmentId, prepare: () => Promise<Environment>, bind: (next: Environment) => void,
    options?: { signal?: AbortSignal; beforeRollback?(error: unknown): void }): Promise<boolean> {
    if (options?.signal?.aborted) return false;
    const version = ++this.version;
    if (id === this.current.id) return true;
    let next: Environment;
    try {
      next = await prepare();
    } catch {
      return false;
    }
    if (version !== this.version || options?.signal?.aborted) {
      next.dispose();
      return false;
    }
    const previous = this.current;
    previous.scene.removeFromParent();
    this.root.add(next.scene);
    this.current = next;
    this.syncAppearance();
    try { bind(next); }
    catch (error) {
      next.scene.removeFromParent();
      this.root.add(previous.scene);
      this.current = previous;
      this.syncAppearance();
      try {
        options?.beforeRollback?.(error);
        bind(previous);
      } finally { next.dispose(); }
      return false;
    }
    previous.dispose();
    return true;
  }

  dispose(): void {
    this.cancel();
    this.current.scene.removeFromParent();
    this.current.dispose();
  }
}
