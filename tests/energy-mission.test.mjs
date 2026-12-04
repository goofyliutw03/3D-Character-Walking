import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { extraction, Mission, relay } from '../src/energy-range/Mission.ts';
import { salvageCover, salvageSet } from '../src/energy-range/SalvageSet.ts';
import { createPulseEmitter } from '../src/energy-range/PulseEmitter.ts';

test('all emitter profiles stay inside the lower-right field of view during a pulse', () => {
  const camera = new PerspectiveCamera(65, 1, .05, 50);
  const emitter = createPulseEmitter(camera);
  const vertex = new Vector3();
  for (const aspect of [.55, 1, 1.8, 2.5]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const profile of ['standard', 'rapid', 'heavy']) {
      for (const flash of [0, 1]) {
        emitter.update(profile, 1, flash);
        camera.updateMatrixWorld(true);
        camera.traverseVisible(mesh => {
          const positions = mesh.geometry?.attributes.position;
          if (!positions) return;
          for (let index = 0; index < positions.count; index++) {
            vertex.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld).project(camera);
            assert.ok(vertex.x > .25 && vertex.x < .97 && vertex.y > -.97 && vertex.y < -.25,
              `${profile} at aspect ${aspect}, flash ${flash}: ${vertex.x}, ${vertex.y}`);
          }
        });
      }
    }
  }
  emitter.update(undefined, 1, 0);
  assert.equal(camera.children[0].visible, false);
});

test('salvage barriers stop rays from both sides while leaving room to flank', () => {
  const { group, solids, cache, beacon, terminal } = salvageSet();
  group.updateMatrixWorld(true);
  assert.ok(!solids.includes(cache));
  assert.ok(!solids.includes(beacon));
  assert.ok(terminal.children.every(child => !solids.includes(child)));

  for (const { x, z, width } of salvageCover) {
    for (const side of [-1, 1]) {
      const direction = new Vector3(0, 0, side);
      const ray = new Raycaster(new Vector3(x, 1.6, z - side * 0.8), direction, 0, 1.6);
      assert.ok(ray.intersectObjects(solids, false).length > 0);
      ray.ray.origin.x -= width / 2 + 0.32;
      assert.equal(ray.intersectObjects(solids, false).length, 0);
    }
  }
});

test('loot unlocks both modules and clearing both waves unlocks extraction', () => {
  const mission = new Mission();
  assert.equal(mission.activateRelay(relay.x, relay.z), false);
  mission.tick(5, index => index === 0);
  mission.equip('rapid');
  assert.equal(mission.module, undefined);
  mission.fire(0, 0);
  mission.fire(0, 0);
  assert.equal(mission.wave, 0);
  mission.fire(0, 1);
  assert.equal(mission.wave, 0);
  assert.equal(mission.activateRelay(relay.x, relay.z), false);
  mission.tick(20, () => assert.fail('no drone should attack during the transition'));
  assert.equal(mission.shield, 3);
  assert.equal(mission.visit(extraction.x, extraction.z), false);
  const { x, z } = mission.loot;
  assert.equal(mission.visit(x, z), true);
  assert.equal(mission.visit(x, z), false);
  assert.equal(mission.shield, 4);
  assert.equal(mission.module, 'heavy');
  assert.equal(mission.relayReady, true);
  assert.equal(mission.activateRelay(extraction.x, extraction.z), false);
  assert.equal(mission.visit(relay.x, relay.z), false);
  assert.equal(mission.wave, 0);
  assert.equal(mission.activateRelay(relay.x, relay.z), true);
  assert.equal(mission.wave, 1);
  assert.equal(mission.relayReady, false);
  assert.equal(mission.activateRelay(relay.x, relay.z), false);
  assert.equal(mission.fire(0, 0), true);
  assert.equal(mission.drones[0].armor, 0);
  mission.equip('rapid');
  assert.equal(mission.fire(699, 1), false);
  assert.equal(mission.fire(700, 1), true);
  assert.equal(mission.drones[1].armor, 5);
  assert.equal(mission.fire(949, 1), false);
  assert.equal(mission.fire(950, 1), true);
  mission.equip('heavy');
  assert.equal(mission.fire(1200, 1), true);
  assert.equal(mission.drones[1].armor, 2);
  assert.equal(mission.surgePhase, 'warning');
  mission.tick(2.25, () => false);
  assert.equal(mission.surgePhase, 'open');
  mission.fire(1900, 1);
  mission.fire(2600, 2);
  assert.equal(mission.outcome, 'active');
  assert.equal(mission.visit(x, z), false);
  assert.equal(mission.visit(0, 4), false);
  assert.equal(mission.visit(extraction.x, extraction.z), true);
  assert.equal(mission.outcome, 'won');
  mission.tick(5, () => true);
  assert.equal(mission.shield, 4);
});

test('elite surge locks the core, respects cover and reopens a repeatable counter window', () => {
  const mission = new Mission();
  mission.fire(0, 0);
  mission.fire(0, 1);
  mission.visit(mission.loot.x, mission.loot.z);
  mission.activateRelay(relay.x, relay.z);
  mission.fire(0, 0);
  mission.fire(700, 2);
  mission.fire(1400, 1);
  mission.tick(3, () => false);
  assert.equal(mission.surgePhase, undefined);
  mission.fire(2100, 1);
  assert.equal(mission.surgePhase, 'warning');
  assert.equal(mission.drones[1].charge, 0);
  assert.equal(mission.fire(2800, 1), true);
  assert.equal(mission.drones[1].armor, 2);
  assert.equal(mission.extracting, false);
  mission.tick(2, () => assert.fail('warning must finish before discharge'));
  mission.tick(.25, () => false);
  assert.equal(mission.shield, 4);
  assert.equal(mission.surgePhase, 'open');
  mission.equip('rapid');
  mission.fire(3500, 1);
  assert.equal(mission.drones[1].armor, 1);
  mission.tick(2.8, () => assert.fail('no discharge while the core is open'));
  assert.equal(mission.surgePhase, 'warning');
  mission.tick(2.25, index => index === 1);
  assert.equal(mission.shield, 3);
  assert.equal(mission.surgePhase, 'open');
  mission.fire(3750, 1);
  assert.equal(mission.surgePhase, undefined);
  assert.equal(mission.extracting, true);
});

test('cover prevents damage, defeat stops combat and restart restores the opening wave', () => {
  const mission = new Mission();
  mission.tick(5, () => false);
  assert.equal(mission.shield, 4);
  mission.tick(5, () => true);
  mission.tick(5, () => true);
  assert.equal(mission.outcome, 'lost');
  assert.equal(mission.shield, 0);
  assert.equal(mission.fire(0, 0), false);
  assert.equal(mission.drones[0].armor, 1);
  const restart = new Mission();
  assert.equal(restart.outcome, 'active');
  assert.equal(restart.wave, 0);
  assert.equal(restart.shield, 4);
  assert.equal(restart.module, undefined);
  assert.equal(restart.readyAt, 0);
  assert.equal(restart.relayReady, false);
  assert.equal(restart.activateRelay(relay.x, relay.z), false);
});

test('a pulse that misses still starts the equipped module cooldown', () => {
  const mission = new Mission();
  mission.fire(0, 0);
  mission.fire(0, 1);
  mission.visit(mission.loot.x, mission.loot.z);
  mission.activateRelay(relay.x, relay.z);
  assert.equal(mission.fire(100), true);
  assert.equal(mission.chargeAt(100), 0);
  mission.equip('rapid');
  assert.equal(mission.chargeAt(450), 0.5);
  assert.equal(mission.fire(799, 0), false);
  assert.ok(mission.chargeAt(799) < 1);
  assert.equal(mission.drones[0].armor, 2);
  assert.equal(mission.chargeAt(800), 1);
  assert.equal(mission.fire(800, 0), true);
  assert.equal(mission.chargeAt(925), 0.5);
});
