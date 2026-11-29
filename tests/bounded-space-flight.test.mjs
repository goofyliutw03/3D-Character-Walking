import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SpaceFlightController, spaceFlight, spaceWarningDistance } from '../src/character/SpaceFlightController.ts';
import { characterCapsules } from '../src/character/motion.ts';
import { InputManager } from '../src/input/InputManager.ts';
import { createSpace } from '../src/scene/SpaceScene.ts';
import { SceneSwitch } from '../src/scene/SceneSwitch.ts';
import { isEnvironmentId } from '../src/scene/EnvironmentId.ts';
import { ProfileHistory, parseProfiles } from '../src/settings/PanelProfiles.ts';
import { SpaceWorldQuery } from '../src/world/SpaceWorldQuery.ts';

const point = (x = 0, y = 0, z = 0) => ({ x, y, z });
const bounds = { minX: -80, maxX: 80, minY: -40, maxY: 40, minZ: -60, maxZ: 60 };
const plate = { id: 'plate', minX: 10, maxX: 10.01, minY: -15, maxY: 15, minZ: -45, maxZ: 45 };
const restricted = { ...plate, id: 'restricted', minX: -16, maxX: -10 };
const volume = () => new SpaceWorldQuery({ bounds, solids: [plate], forbidden: [restricted] });
const body = characterCapsules.man;
const neutral = { x: 0, z: 0, run: false, jump: false };
const value = result => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
};
const tick = (controller, frames, intent = {}) => {
  for (let i = 0; i < frames; i++) controller.update(1 / 60, { ...neutral, ...intent });
};

test('space sweeps thin solids, forbidden zones and all boundary planes for every variant', () => {
  const query = volume();
  for (const shape of Object.values(characterCapsules)) {
    for (const [delta, name, layer, origin = point()] of [
      [point(200), 'plate', 'solid'],
      [point(-200), 'restricted', 'boundary'],
      [point(0, 200), 'space-range', 'boundary'],
      [point(0, -200), 'space-range', 'boundary'],
      [point(0, 0, 200), 'space-range', 'boundary'],
      [point(0, 0, -200), 'space-range', 'boundary'],
      [point(200), 'space-range', 'boundary', point(0, 30)],
      [point(-200), 'space-range', 'boundary', point(0, 30)],
    ]) {
      const hit = value(query.sweep(origin, delta, shape));
      assert.equal(hit.id, name);
      assert.equal(hit.layer, layer);
      assert.ok(hit.fraction > 0 && hit.fraction < 1);
    }
  }
  assert.equal(value(query.regionSample(point(-12), body)).regionId, 'restricted');
  assert.equal(query.surfaceSample().error, 'unsupported');
});

test('space inertia, normalized thrust, top speed and active braking', () => {
  const clear = new SpaceWorldQuery({ bounds: { minX: -1000, maxX: 1000, minY: -1000, maxY: 1000, minZ: -1000, maxZ: 1000 },
    solids: [], forbidden: [] });
  const controller = new SpaceFlightController(clear, body, point());
  tick(controller, 60, { x: 1, z: 1, vertical: 1 });
  assert.ok(Math.abs(controller.snapshot.speed - spaceFlight.thrust) < 1e-9);
  assert.ok(controller.snapshot.x > 0 && controller.snapshot.y > 0 && controller.snapshot.z > 0);
  tick(controller, 180, { x: 1, z: 1, vertical: 1, run: true });
  assert.ok(Math.abs(controller.snapshot.speed - spaceFlight.maxSpeed) < 1e-9);
  const before = controller.velocity;
  tick(controller, 30);
  assert.deepEqual(controller.velocity, before);
  tick(controller, 90, { x: 1, run: true, brake: true });
  assert.ok(controller.snapshot.speed < 1e-9);
  tick(controller, 60, { x: 1 });
  controller.brake();
  tick(controller, 60);
  assert.equal(controller.snapshot.speed, 0);
  tick(controller, 1, { x: 1 });
  assert.ok(controller.snapshot.speed > 0, 'activation releases the brake after coming to rest');
  assert.ok(Math.abs(spaceWarningDistance(24) - 27.4) < 1e-9);
});

test('space warns before high-speed plate contact and slides at the wall', () => {
  const controller = new SpaceFlightController(volume(), body, point(-35, 0, 46));
  tick(controller, 120, { x: 1, run: true });
  assert.ok(controller.snapshot.speed > 23);
  assert.ok(controller.relocate(point(-30, 0, 45.6)));
  tick(controller, 120, { x: 1, run: true });
  tick(controller, 20, { z: -1 });
  let impact = false;
  let warning = false;
  for (let i = 0; i < 200; i++) {
    tick(controller, 1, { z: -1 });
    if (controller.warning === 'plate' && controller.snapshot.x < 9) warning = true;
    if (controller.snapshot.x >= 9.71 && controller.snapshot.x <= 9.72001 && Math.abs(controller.velocity.x) < 1e-8) {
      impact = true;
      break;
    }
  }
  assert.ok(warning && impact);
  assert.ok(controller.velocity.z < 0);
  assert.equal(value(controller.query.overlap(controller.snapshot, controller.shape)), false);
});

test('space caps frame catch-up, rejects invalid edits and resets to a validated spawn', () => {
  const controller = new SpaceFlightController(volume(), body, point());
  controller.update(5, { ...neutral, vertical: 1 });
  assert.ok(controller.droppedTime > 4.9);
  assert.ok(controller.snapshot.y > 0 && controller.snapshot.y < .1);
  const before = controller.snapshot;
  assert.equal(controller.relocate(point(10)), false);
  assert.equal(controller.relocate(point(), true), false);
  assert.equal(controller.setCapsule({ radius: .28, height: 100 }), false);
  assert.deepEqual(controller.snapshot, before);
  controller.stop();
  tick(controller, 10);
  assert.equal(controller.snapshot.y, before.y);
  assert.equal(controller.reset(), true);
  assert.equal(controller.snapshot.y, 0);
  assert.equal(controller.snapshot.speed, 0);
});

test('space near-plane sphere stops at solids, restricted volume, and extent', () => {
  const query = volume();
  for (const [target, limit, sign] of [[point(20), 9.8, 1], [point(-30), -9.8, -1], [point(0, 80), 39.8, 1]]) {
    const camera = query.constrainCamera(point(), target, .2);
    assert.ok(Math.abs(camera.x || camera.y) > Math.abs(limit) - .001);
    assert.ok(sign * (camera.x || camera.y) <= sign * limit);
    assert.equal(value(query.overlap({ ...camera, y: camera.y - .2 }, { radius: .2, height: .4 })), false);
  }
});

test('space scene uses the normal scene policy, rejects a stale switch, and stores v1 profiles', async () => {
  const initial = createSpace();
  assert.equal(isEnvironmentId(initial.id), true);
  assert.equal(initial.controls.groundNavigation, false);
  assert.equal(initial.controls.autoRun, false);
  const { query } = initial.walkableWorld;
  for (const name of ['relay-station', 'service-module', 'restricted-volume']) {
    const box = initial.environment.getObjectByName(name);
    assert.equal(value(query.regionSample(box.position, body)).regionId, name);
  }
  const sceneSwitch = new SceneSwitch(initial);
  let resolve;
  const stale = sceneSwitch.select('city', () => new Promise(complete => { resolve = complete; }), () => assert.fail());
  assert.equal(await sceneSwitch.select('space', () => assert.fail(), () => assert.fail()), true);
  const abandoned = createSpace();
  resolve(abandoned);
  assert.equal(await stale, false);
  assert.equal(abandoned.scene.children.length, 0);
  assert.equal(sceneSwitch.active, initial);
  const history = new ProfileHistory();
  history.save('city', { environment: 'city' });
  history.save('space', { environment: 'space' });
  const restored = parseProfiles(JSON.stringify(history.data), settings => isEnvironmentId(settings?.environment));
  assert.equal(restored.version, 1);
  assert.deepEqual(restored.profiles.map(profile => profile.name), ['city00', 'space00']);
  sceneSwitch.dispose();
});

test('space brake is scoped to space and follows keyboard, touch and lifecycle input', () => {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const input = new InputManager(win, doc);
  const brake = Object.assign(new EventTarget(), { setPointerCapture() {} });
  const send = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  let activated = 0;
  input.bindDirection(brake, 'brake', () => activated++);
  const key = (type, code) => send(win, type, { code });
  input.setFlightControls(true, true);
  key('keydown', 'KeyB');
  key('keydown', 'KeyQ');
  assert.equal(input.sample().brake, true);
  assert.equal(input.sample().vertical, -1);
  key('keyup', 'KeyB');
  send(brake, 'pointerdown', { button: 0, pointerId: 42 });
  assert.equal(input.sample().brake, true);
  send(brake, 'pointercancel', { pointerId: 42 });
  assert.equal(input.sample().brake, false);
  send(brake, 'click', { detail: 0 });
  assert.equal(activated, 1);
  assert.equal(input.sample().brake, false);
  send(win, 'blur');
  assert.equal(input.sample().vertical, 0);
  input.setFlightControls(true);
  key('keydown', 'KeyB');
  assert.equal(input.sample().brake, undefined);
  input.dispose();
});
