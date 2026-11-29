import test from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/scene/PoolScene.ts';
import { PoolSwimController } from '../src/character/PoolSwimController.ts';
import { WaterwayWorldQuery, channel, waterwaySpawn } from '../src/world/WaterwayWorldQuery.ts';
import { defaultCapsule } from '../src/world/WorldQuery.ts';
import { DestinationNavigation } from '../src/navigation/DestinationNavigation.ts';

test('waterway separates bridge support and swimming space and rejects unsupported dry routes', () => {
  const query = new WaterwayWorldQuery();
  const upper = { x: 0, y: channel.deck, z: -3.75 };
  const lower = { ...upper, y: -2 };
  assert.equal(query.surfaceSample(upper).value.surfaceId, 'bridge');
  assert.equal(query.surfaceSample(lower).value.surfaceId, 'channel-floor');
  assert.equal(query.regionSample(lower, defaultCapsule).value.regionId, 'upstream');
  assert.equal(query.regionSample(upper, defaultCapsule).value.regionId, 'dry');
  assert.equal(query.sweep(lower, { x: 0, y: 2, z: 0 }, defaultCapsule).value.id, 'bridge');
  assert.equal(query.sweep({ x: 0, y: channel.bottom, z: -6 }, { x: 0, y: 0, z: -1.8 }, defaultCapsule).value.id, 'low-culvert');
  assert.equal(query.groundSegment({ ...upper, x: -3 }, { ...upper, x: 3 }, defaultCapsule).value, true);
  assert.equal(query.groundSegment({ x: -3, y: channel.deck, z: 2 }, { x: 3, y: channel.deck, z: 2 }, defaultCapsule).value, false);
});

test('sluice rejects occupancy and updates the authoritative sweep when toggled', () => {
  const query = new WaterwayWorldQuery();
  const doorway = { x: 0, y: -2, z: 0 };
  const start = { ...doorway, z: -2 };
  const delta = { x: 0, y: 0, z: 4 };
  assert.equal(query.toggleGate(doorway, defaultCapsule), false);
  assert.equal(query.sweep(start, delta, defaultCapsule).value, null);
  assert.equal(query.toggleGate(waterwaySpawn, defaultCapsule), true);
  assert.equal(query.sweep(start, delta, defaultCapsule).value.id, 'sluice');
  assert.equal(query.toggleGate(start, defaultCapsule), true);
  assert.equal(query.sweep(start, delta, defaultCapsule).value, null);
});

test('waterway scene supports dry routing and manual entry, flow and exit for three capsule sizes', () => {
  const scene = createPool(true);
  const world = scene.walkableWorld;
  const navigator = new DestinationNavigation(world);
  const from = { x: -3.5, y: channel.deck, z: 5 };
  assert.equal(navigator.select(from, { ...from, x: 3.5 }), true);
  assert.equal(navigator.select(from, { x: 0, y: channel.bottom, z: -3.75 }), false);
  for (const shape of [defaultCapsule, { radius: .25, height: 1.65 }, { radius: .21, height: 1.23 }]) {
    const motion = new PoolSwimController(world, shape);
    const walk = { x: 0, z: -1, run: false, jump: false };
    for (let i = 0; i < 180 && motion.mode === 'ground'; i++) motion.update(1 / 60, walk);
    assert.equal(motion.mode, 'swim');
    assert.equal(scene.updateCamera?.({ x: 0, y: .2, z: 7 }), false);
    assert.equal(scene.updateCamera?.({ x: 0, y: -.2, z: 7 }), true);
    const z = motion.snapshot.z;
    motion.update(2, { ...walk, z: 0 });
    assert.ok(motion.snapshot.z > z && motion.snapshot.z - z < .1);
    assert.equal(motion.climbOut(), true);
    assert.equal(motion.mode, 'ground');
    assert.equal(motion.snapshot.z, channel.exitZ);
  }
  const motion = new PoolSwimController(world, defaultCapsule);
  const run = { x: 0, z: -1, run: true, jump: false };
  for (let i = 0; i < 120 && !motion.entryBlocked; i++) motion.update(1 / 60, run, undefined, false);
  assert.equal(motion.entryBlocked, true);
  assert.equal(motion.mode, 'ground');
  assert.ok(motion.snapshot.z >= 8 && motion.snapshot.z < waterwaySpawn.z);

  assert.equal(motion.relocate({ x: 0, y: channel.deck, z: 8.25 }), true);
  const idle = { ...run, z: 0, run: false };
  motion.update(1 / 60, { ...idle, jump: true });
  for (let i = 0; i < 25; i++) motion.update(1 / 60, idle);
  for (let i = 0; i < 120 && !motion.entryBlocked; i++) motion.update(1 / 60, run, undefined, false);
  assert.equal(motion.entryBlocked, true);
  assert.equal(motion.mode, 'ground');

  assert.equal(motion.relocate({ x: -3, y: channel.deck, z: 4 }), true);
  for (let i = 0; i < 120 && !motion.entryBlocked; i++) motion.update(1 / 60, { ...run, x: 1, z: 0 });
  assert.equal(motion.entryBlocked, true);
  assert.equal(motion.mode, 'ground');
  assert.equal(motion.snapshot.z, 4);
  assert.ok(motion.snapshot.x <= channel.minX);
  scene.dispose();
});
