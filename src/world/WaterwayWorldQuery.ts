import { capsuleBoxOverlap } from './CapsuleBox.ts';
import { GroundWorldQuery, type GroundData } from './GroundWorldQuery.ts';
import { PoolWorldQuery, pool } from './PoolWorldQuery.ts';
import type { Capsule, Point3 } from './WorldQuery.ts';

export const channel = Object.freeze({
  ...pool, minX: -2, maxX: 2, minZ: -8, maxZ: 8, exitZ: 9.2,
});

export const waterwaySpawn = { x: 0, y: channel.deck, z: channel.exitZ };
export const waterwayBounds = { minX: -5, maxX: 5, minY: channel.bottom, maxY: 5, minZ: -11, maxZ: 11 };
const { minX, maxX, minZ, maxZ, bottom, deck } = channel;
export const waterwaySolids = [
  { id: 'channel-floor', minX: -5, maxX: 5, minY: bottom - .5, maxY: bottom, minZ: -11, maxZ: 11 },
  { id: 'west-bank', minX: -5, maxX: minX, minY: bottom, maxY: deck, minZ: -11, maxZ: 11 },
  { id: 'east-bank', minX: maxX, maxX: 5, minY: bottom, maxY: deck, minZ: -11, maxZ: 11 },
  { id: 'north-bank', minX, maxX, minY: bottom, maxY: deck, minZ: -11, maxZ: minZ },
  { id: 'exit-bank', minX, maxX, minY: bottom, maxY: deck, minZ: maxZ, maxZ: 11 },
  { id: 'bridge', minX, maxX, minY: deck - .3, maxY: deck, minZ: -4.5, maxZ: -3 },
  { id: 'low-culvert', minX, maxX, minY: bottom + .6, maxY: deck, minZ: -8, maxZ: -7 },
];
export const waterwayGate = { id: 'sluice', minX, maxX, minY: bottom, maxY: deck + 1, minZ: -.2, maxZ: .2 };
const surfaces = waterwaySolids.map(solid => ({ ...solid, height: solid.maxY }));
const openData: GroundData = { bounds: waterwayBounds, solids: waterwaySolids, surfaces };
const closedData: GroundData = { ...openData, solids: [...waterwaySolids, waterwayGate] };

export class WaterwayWorldQuery extends PoolWorldQuery {
  private readonly openGeometry = this.geometry;
  private readonly closedGeometry = new GroundWorldQuery(closedData);
  private closed = false;

  constructor() { super(channel, openData, waterwaySpawn); }

  get gateClosed(): boolean { return this.closed; }

  toggleGate(position: Point3, capsule: Capsule): boolean {
    if (!this.clear(position, capsule) || (!this.closed && capsuleBoxOverlap(position, capsule, waterwayGate))) return false;
    this.closed = !this.closed;
    this.geometry = this.closed ? this.closedGeometry : this.openGeometry;
    return true;
  }

  override entryAllowed(position: Point3, capsule: Capsule): boolean {
    return position.z >= channel.maxZ - channel.exitReach && Math.abs(position.x) + capsule.radius <= channel.exitHalfWidth;
  }

  override currentAt(position: Point3): Point3 {
    return { x: 0, y: 0, z: position.z < 0 ? .55 : .9 };
  }

  override regionSample: PoolWorldQuery['regionSample'] = (position, capsule) => {
    const result = this.geometry.regionSample(position, capsule);
    if (!result.ok || !result.value.allowed) return result;
    const regionId = this.waterAt(position)?.submerged ? position.z < 0 ? 'upstream' : 'downstream' : 'dry';
    return { ok: true, value: { ...result.value, regionId } };
  };

  groundSegment(start: Point3, end: Point3, capsule: Capsule) {
    if (start.y !== deck || end.y !== deck) return { ok: true, value: false } as const;
    return this.geometry.groundSegment(start, end, capsule);
  }
}
