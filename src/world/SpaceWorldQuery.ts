import type { SolidBox } from './CapsuleBox.ts';
import { capsuleBoxOverlap } from './CapsuleBox.ts';
import { GroundWorldQuery, type GroundData } from './GroundWorldQuery.ts';
import type { Capsule, Point3, QueryHit, QueryResult, RegionSample } from './WorldQuery.ts';

export interface SpaceData {
  bounds: GroundData['bounds'];
  solids: readonly SolidBox[];
  forbidden: readonly SolidBox[];
}

/** The same finite volume serves movement, warning probes and camera clearance. */
export class SpaceWorldQuery {
  readonly capabilities = { geometry: 'ground-volume', motion: ['flight'], horizontalRaycast: true } as const;
  private readonly volume: GroundWorldQuery;
  private readonly forbiddenIds: ReadonlySet<string>;

  constructor(private readonly data: SpaceData) {
    this.volume = new GroundWorldQuery({ bounds: data.bounds, solids: [...data.solids, ...data.forbidden], surfaces: [] });
    this.forbiddenIds = new Set(data.forbidden.map(box => box.id));
  }

  regionSample(position: Point3, capsule: Capsule): QueryResult<RegionSample> {
    const result = this.volume.regionSample(position, capsule);
    if (!result.ok) return result;
    const box = result.value.reason === 'solid'
      ? this.data.solids.find(box => capsuleBoxOverlap(position, capsule, box)) ??
        this.data.forbidden.find(box => capsuleBoxOverlap(position, capsule, box))
      : undefined;
    return { ok: true, value: { ...result.value, regionId: box?.id ?? 'space-range',
      reason: box && this.forbiddenIds.has(box.id) ? 'boundary' : result.value.reason } };
  }

  overlap(position: Point3, capsule: Capsule): QueryResult<boolean> { return this.volume.overlap(position, capsule); }

  sweep(position: Point3, delta: Point3, capsule: Capsule): QueryResult<QueryHit | null> {
    const result = this.volume.sweep(position, delta, capsule);
    if (!result.ok || !result.value) return result;
    const hit = result.value;
    if (hit.layer === 'boundary') return { ok: true, value: { ...hit, id: 'space-range' } };
    if (this.forbiddenIds.has(hit.id)) return { ok: true, value: { ...hit, layer: 'boundary' } };
    return result;
  }

  raycast(position: Point3, delta: Point3) { return this.volume.raycast(position, delta); }
  surfaceSample(): QueryResult<never> { return { ok: false, error: 'unsupported' }; }

  constrainCamera(anchor: Point3, desired: Point3, radius: number): Point3 {
    const start = { ...anchor, y: anchor.y - radius };
    const delta = { x: desired.x - anchor.x, y: desired.y - anchor.y, z: desired.z - anchor.z };
    const result = this.sweep(start, delta, { radius, height: radius * 2 });
    if (result.ok && !result.value) return desired;
    const fraction = result.ok ? Math.max(0, result.value!.fraction - 1e-6) : 0;
    return { x: anchor.x + delta.x * fraction, y: anchor.y + delta.y * fraction, z: anchor.z + delta.z * fraction };
  }
}
