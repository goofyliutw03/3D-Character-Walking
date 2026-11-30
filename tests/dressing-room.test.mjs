import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AnimationMixer, Box3, Group, LoopOnce, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DressingRoomPreview, dressingMotions, dressingOutfits } from '../src/scene/DressingRoom.ts';

async function load(outfit) {
  const file = readFileSync(new URL(`../public/assets/dressing-room/${outfit}.glb`, import.meta.url));
  return new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
}

test('independent tunic shares the validated skeleton and helmet follows the original rigid mount', async () => {
  const group = new Group();
  const assets = new Map();
  const preview = new DressingRoomPreview(group, async id => {
    const asset = await load(id);
    assets.set(id, asset);
    return asset;
  });
  await preview.select('moss-patrol');
  const original = new Map();
  group.traverse(node => {
    if (['moss-patrol/torso', 'moss-patrol/head'].includes(node.userData.dressingRoomEquipmentId)) {
      original.set(node.userData.name, node);
    }
  });
  assert.equal(original.size, 14);
  preview.play('Run');
  preview.update(.2);
  await Promise.all(['torso', 'head'].map(slot => preview.setIndependentPiece(slot, true)));
  assert.equal(preview.piecePhase('torso'), 'independent');
  assert.equal(preview.piecePhase('head'), 'independent');
  const pairs = [];
  group.traverse(node => {
    const bundled = original.get(node.userData.name);
    if (bundled && node !== bundled) pairs.push([node, bundled]);
  });
  assert.equal(pairs.length, original.size);
  for (const time of [.1, .25, .4]) {
    preview.update(time);
    group.updateMatrixWorld(true);
    for (const [piece, bundled] of pairs) {
      assert.equal(piece.parent, bundled.parent);
      assert.ok(piece.visible && !bundled.visible);
      assert.equal(piece.skeleton, bundled.skeleton);
      const from = new Vector3(), to = new Vector3();
      for (let index = 0; index < piece.geometry.attributes.position.count; index++) {
        piece.getVertexPosition(index, from).applyMatrix4(piece.matrixWorld);
        bundled.getVertexPosition(index, to).applyMatrix4(bundled.matrixWorld);
        assert.ok(from.distanceTo(to) < 1e-5, bundled.userData.name);
      }
    }
  }
  assert.equal(preview.motion, 'Run');
  preview.tryDye('torso', 'cloth', '#a76463');
  const [jacket, bundledJacket] = pairs.find(([, mesh]) => mesh.userData.name.endsWith('Short jacket'));
  assert.notEqual(jacket.material, bundledJacket.material);
  assert.ok(jacket.material.color.equals(bundledJacket.material.color));
  assert.equal(jacket.material.color.getHexString(), 'a76463');
  const released = [];
  jacket.geometry.addEventListener('dispose', () => released.push('geometry'));
  jacket.material.addEventListener('dispose', () => released.push('material'));
  let sharedDisposals = 0;
  const shared = jacket.skeleton;
  const originalDispose = shared.dispose.bind(shared);
  shared.dispose = () => { sharedDisposals++; originalDispose(); };
  await preview.setIndependentPiece('torso', false);
  assert.deepEqual(released.sort(), ['geometry', 'material']);
  assert.equal(sharedDisposals, 0);
  assert.ok(bundledJacket.visible);
  assert.equal(preview.motion, 'Run');
  preview.toggleHelmet();
  assert.ok(pairs.filter(([piece]) => !piece.isSkinnedMesh).every(([piece]) => !piece.visible));
  preview.dispose();
  assert.equal(sharedDisposals, 1);
  assert.equal(group.children.length, 0);
});

test('independent equipment load uses the latest request and keeps bundled pieces on failure', async () => {
  const pending = [];
  const group = new Group();
  const preview = new DressingRoomPreview(group, id => id === 'elf-wardrobe' ? load(id) :
    new Promise((resolve, reject) => pending.push({ resolve, reject })));
  await preview.select('moss-patrol');
  const first = preview.setIndependentPiece('torso', true);
  await preview.setIndependentPiece('torso', false);
  const second = preview.setIndependentPiece('torso', true);
  const stale = await load('elf-patrol-torso');
  let staleDisposed = false;
  stale.scene.traverse(node => node.geometry?.addEventListener('dispose', () => { staleDisposed = true; }));
  pending[1].reject(Error('network'));
  await second;
  pending[0].resolve(stale);
  await first;
  assert.ok(staleDisposed);
  assert.equal(preview.piecePhase('torso'), 'error');
  const jacket = [];
  group.traverse(node => {
    if (node.userData.name?.endsWith('Short jacket')) jacket.push(node);
  });
  assert.ok(jacket.some(node => node.visible && node.userData.dressingRoomVariant === 'moss-patrol'));
  const retry = preview.setIndependentPiece('torso', true);
  const invalid = await load('elf-patrol-torso');
  invalid.scene.traverse(node => {
    if (node.isSkinnedMesh) node.skeleton.boneInverses[0].elements[12] += .01;
  });
  pending[2].resolve(invalid);
  await retry;
  assert.equal(preview.piecePhase('torso'), 'error');
  const last = preview.setIndependentPiece('torso', true);
  preview.dispose();
  pending[3].resolve(await load('elf-patrol-torso'));
  await last;
  assert.equal(group.children.length, 0);
});

test('exported choreography preserves ground contact, vertical backflips and three distinct swim cycles', async () => {
  for (const [asset, outfit] of [
    ['elf-wardrobe', 'moss-patrol'], ['elf-wardrobe', 'moon-court'],
    ['workshop-wardrobe', 'workshop-gear'],
  ]) {
    const { scene, animations } = await load(asset);
    const pelvis = scene.getObjectByName('pelvis');
    const rig = scene.getObjectByName(asset === 'elf-wardrobe' ? 'Elf_rig' : 'Stick_figure_rig');
    const wrists = ['handL', 'handR'].map(name => scene.getObjectByName(name));
    const feet = ['footL', 'footR'].map(name => scene.getObjectByName(name));
    const meshes = [];
    const soles = [];
    scene.traverse(node => {
      const variant = node.userData.dressingRoomVariant;
      if (!node.isMesh || variant && variant !== outfit || node.userData.dressingRoomProp === 'held') return;
      meshes.push(node);
      if (/Toe_and_sole|^Foot/.test(node.name)) soles.push(node);
    });
    assert.equal(soles.length, 2, outfit);
    const mixer = new AnimationMixer(scene);
    const bounds = new Box3();
    function sample(name, rate, measure) {
      const clip = animations.find(animation => animation.name === name);
      const action = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const segments = Math.ceil(clip.duration * rate);
      const samples = [];
      for (let i = 0; i <= segments; i++) {
        mixer.setTime(i / segments * clip.duration);
        scene.updateMatrixWorld(true);
        samples.push(measure());
      }
      action.stop();
      return samples;
    }
    const floor = nodes => Math.min(...nodes.map(node => bounds.setFromObject(node, true).min.y));
    const grounded = (frames, name) => {
      frames.forEach(({ floorY }, frame) =>
        assert.ok(floorY >= -.009, `${outfit} ${name} frame ${frame} floor ${floorY}`));
      for (const frame of [frames[0], frames.at(-1)]) {
        assert.ok(Math.abs(frame.soleY) < .012, `${outfit} ${name} rest sole ${frame.soleY}`);
      }
    };
    const measureGround = (support = meshes) => ({
      floorY: floor(support),
      soleY: floor(soles),
      root: pelvis.getWorldPosition(new Vector3()),
      rotation: rig.quaternion.clone(),
    });
    const jump = sample('Jump', 96, measureGround);
    grounded(jump, 'Jump');
    assert.ok(Math.max(...jump.map(frame => frame.soleY)) > .43, outfit);
    assert.ok(Math.min(...jump.slice(3, jump.length * .28).map(frame => frame.root.y)) < jump[0].root.y - .07, outfit);
    const rollSupport = meshes.filter(mesh =>
      mesh.userData.dressingRoomSlot !== 'props' && mesh.userData.dressingRoomProp !== 'stowed');
    const body = rollSupport.filter(mesh => !mesh.userData.dressingRoomVariant);
    const roll = sample('Combat Roll', 96, () => ({
      ...measureGround(rollSupport),
      bodyFloor: floor(body),
    }));
    grounded(roll, 'Combat Roll');
    assert.ok(Math.max(...roll.map(frame => frame.floorY)) < .055, outfit);
    assert.ok(Math.max(...roll.map(frame => frame.bodyFloor)) < .095, `${outfit} roll without accessories`);
    assert.ok(roll.every(frame => Math.hypot(frame.root.x, frame.root.z) < .008), outfit);

    const flip = sample('Backflip', 96, measureGround);
    grounded(flip, 'Backflip');
    const origin = flip[0].root;
    let turn = 0;
    let onset;
    let upright;
    for (let i = 1; i < flip.length; i++) {
      const frame = flip[i];
      assert.ok(Math.hypot(frame.root.x - origin.x, frame.root.z - origin.z) < .008, outfit);
      const delta = flip[i-1].rotation.clone().invert().multiply(frame.rotation);
      turn += 2 * Math.atan2(delta.x * Math.sign(delta.w), Math.abs(delta.w));
      if (!onset && turn < -.006) onset = frame;
      if (!upright && turn < -2*Math.PI + .006) upright = frame;
      if (onset && !upright) assert.ok(frame.root.y > origin.y + .50, outfit);
      if (i > 1 && flip[i-1].root.y - frame.root.y > .006 && frame.root.y > origin.y + .08) {
        assert.ok(upright, `${outfit} descended before completing the turn`);
      }
    }
    assert.ok(onset && onset.root.y - origin.y >= .50 && onset.root.y - origin.y <= 1, outfit);
    assert.ok(upright && upright.root.y - origin.y > .80, outfit);
    assert.ok(Math.abs(turn + 2*Math.PI) < .008, outfit);
    assert.ok(flip.at(-1).root.distanceTo(origin) < .008, outfit);

    const strokes = {};
    for (const name of ['Breaststroke', 'Freestyle', 'Butterfly']) {
      const frames = sample(name, 36, () => [...wrists, ...feet].map(bone => bone.getWorldPosition(new Vector3())));
      frames[0].forEach((point, i) => assert.ok(point.distanceTo(frames.at(-1)[i]) < .005, name));
      strokes[name] = {
        armOffset: Math.max(...frames.map(([l, r]) => Math.abs(l.z - r.z))),
        span: Math.max(...frames.map(([l, r]) => Math.abs(l.x - r.x))),
        kickSpan: Math.max(...frames.map(([, , l, r]) => Math.abs(l.x - r.x))),
      };
    }
    assert.ok(strokes.Freestyle.armOffset > .45, outfit);
    assert.ok(strokes.Breaststroke.armOffset < .04 && strokes.Butterfly.armOffset < .04, outfit);
    assert.ok(strokes.Breaststroke.kickSpan > strokes.Butterfly.kickSpan + .10, outfit);
    assert.ok(strokes.Butterfly.span > .8, outfit);
  }
});

test('both elf presets animate nine motions and reset after one-shots', async () => {
  const stage = new Group();
  const preview = new DressingRoomPreview(stage, load);
  try {
    for (const outfit of dressingOutfits) {
      preview.stop();
      await preview.select(outfit);
      assert.equal(preview.phase, 'ready');
      assert.equal(stage.children.length, 1);
      const model = stage.children[0];
      const rig = model.getObjectByName('Elf_rig');
      assert.ok(rig);
      const restingRotation = new Quaternion().copy(rig.quaternion);
      const held = [], stowed = [], soles = [];
      model.traverse(node => {
        if (node.isSkinnedMesh && node.name.includes('Toe_and_sole') && node.userData.dressingRoomVariant === outfit) soles.push(node);
        if (node.userData.dressingRoomProp === 'held' && node.userData.dressingRoomVariant === outfit) held.push(node);
        if (node.userData.dressingRoomProp === 'stowed' && node.userData.dressingRoomVariant === outfit) stowed.push(node);
      });
      assert.equal(soles.length, 2);
      for (const clip of dressingMotions) {
        preview.play(clip);
        preview.update(clip === 'Jump' ? .68 : .38);
        assert.equal(preview.motion, clip);
        assert.ok(held.every(node => node.visible === (clip === 'Archery Tableau')));
        assert.ok(stowed.every(node => node.visible === !['Archery Tableau', 'Combat Roll'].includes(clip)));
        if (clip === 'Jump') assert.ok(rig.position.y > .05);
        if (['Breaststroke', 'Freestyle', 'Butterfly'].includes(clip)) assert.ok(rig.quaternion.angleTo(restingRotation) > 1);
        preview.update(10);
        assert.equal(preview.motion, ['Walk', 'Run', 'Breaststroke', 'Freestyle', 'Butterfly'].includes(clip) ? clip : null);
        preview.stop();
        assert.ok(rig.quaternion.angleTo(restingRotation) < .001);
        assert.ok(stowed.every(node => node.visible));
      }
      preview.play('Jump');
      const bounds = new Box3();
      for (let frame = 1; frame <= 168; frame++) {
        preview.update(1 / 120);
        model.updateMatrixWorld(true);
        for (const sole of soles) {
          assert.ok(bounds.setFromObject(sole, true).min.y > -.005, outfit + ' jump frame ' + frame + ' sole height ' + bounds.min.y);
        }
      }
    }
  } finally {
    preview.dispose();
  }
  assert.equal(stage.children.length, 0);
});

test('failed outfits can retry and a stale model cannot replace the current scene', async () => {
  const parent = new Group();
  let resolveFirst;
  const waiting = new Promise(resolve => { resolveFirst = resolve; });
  let attempts = 0;
  const preview = new DressingRoomPreview(parent, outfit => {
    if (outfit === 'elf-wardrobe') return waiting;
    return ++attempts === 1 ? Promise.reject(Error('temporary failure')) : load(outfit);
  });
  const pending = preview.select('moss-patrol');
  try {
    await preview.selectCharacter('stick-figure');
    assert.equal(preview.phase, 'error');
    await preview.select('workshop-gear');
    assert.equal(preview.phase, 'ready');
    const current = parent.children[0];
    resolveFirst(await load('elf-wardrobe'));
    await pending;
    assert.deepEqual(parent.children, [current]);
  } finally {
    preview.dispose();
  }
});




test('stick figure wears only Workshop gear, toggles individual parts, and shares the nine motions', async () => {
  const parent = new Group();
  const requests = [];
  const preview = new DressingRoomPreview(parent, outfit => {
    requests.push(outfit);
    return load(outfit);
  });
  try {
    await preview.select('moss-patrol');
    await preview.select('workshop-gear');
    assert.deepEqual(requests, ['elf-wardrobe']);
    await preview.selectCharacter('stick-figure');
    assert.equal(preview.phase, 'ready');
    assert.deepEqual(preview.outfits, ['workshop-gear']);
    const model = parent.children[0];
    const gear = preview.slots.map(slot => {
      const parts = [];
      model.traverse(node => { if (node.userData.dressingRoomSlot === slot) parts.push(node); });
      assert.ok(parts.length);
      return [slot, parts];
    });
    for (const [slot, parts] of gear) {
      assert.ok(preview.setAccessory(slot, null));
      assert.ok(parts.every(part => !part.visible));
      assert.ok(preview.setAccessory(slot, 'workshop-gear'));
      assert.ok(parts.some(part => part.visible));
    }
    preview.setAccessory('torso', null);
    for (const clip of dressingMotions) {
      preview.play(clip);
      preview.update(.42);
      assert.equal(preview.motion, clip);
      assert.ok(gear[1][1].every(part => !part.visible));
    }
    preview.setAccessory('torso', 'workshop-gear');
    preview.play('Combat Roll');
    preview.update(.9);
    model.traverse(node => {
      if (node.userData.dressingRoomEquipment === 'back') assert.ok(node.visible);
      if (node.userData.dressingRoomEquipment === 'bow') assert.equal(node.visible, false);
    });
    const rig = model.getObjectByName('Stick_figure_rig');
    assert.ok(rig);
    preview.play('Jump');
    preview.update(.68);
    assert.ok(rig.position.y > .1);
    const arm = model.getObjectByName('forearmR');
    assert.ok(arm);
    preview.play('Archery Tableau');
    const before = arm.quaternion.clone();
    preview.update(.45);
    assert.ok(before.angleTo(arm.quaternion) > .2);
    await preview.select('moon-court');
    assert.deepEqual(requests, ['elf-wardrobe', 'workshop-wardrobe']);
    await preview.selectCharacter('elf');
    assert.equal(preview.phase, 'ready');
    assert.deepEqual(preview.outfits, ['moss-patrol', 'moon-court']);
    assert.deepEqual(requests, ['elf-wardrobe', 'workshop-wardrobe', 'elf-wardrobe']);
  } finally {
    preview.dispose();
  }
});

test('an asset returned for the wrong character is rejected on load', async () => {
  const parent = new Group();
  const preview = new DressingRoomPreview(parent, () => load('workshop-wardrobe'));
  try {
    await preview.select('moss-patrol');
    assert.equal(preview.phase, 'error');
    assert.equal(parent.children.length, 0);
  } finally {
    preview.dispose();
  }
});

test('declared equipment identifiers survive a change in Blender display names', async () => {
  const preview = new DressingRoomPreview(new Group(), async file => {
    const asset = await load(file);
    asset.scene.traverse(node => {
      if (node.userData.dressingRoomEquipment === 'left-wrist') node.name += '_renamed';
    });
    return asset;
  });
  try {
    await preview.select('moss-patrol');
    assert.equal(preview.phase, 'ready');
    preview.tryEquipment('left-wrist', 'moon-court');
    assert.equal(preview.equipmentSelection('left-wrist'), 'moon-court');
    assert.equal(preview.equipmentSelection('right-wrist'), 'moss-patrol');
  } finally {
    preview.dispose();
  }
});




test('elf accessories switch immediately on the same playing rig and support both mixed seams', async () => {
  const stage = new Group();
  let loads = 0;
  const preview = new DressingRoomPreview(stage, file => { loads++; return load(file); });
  await preview.select('moss-patrol');
  try {
    const model = stage.children[0];
    const rig = model.getObjectByName('Elf_rig');
    const parts = (slot, variant) => {
      const found = [];
      model.traverse(object => {
        if (object.userData.dressingRoomSlot === slot &&
            object.userData.dressingRoomVariant === variant) found.push(object);
      });
      assert.ok(found.length);
      return found;
    };
    preview.play('Archery Tableau');
    preview.update(.5);
    const posed = rig.getObjectByName('forearmR').quaternion.clone();
    for (const variant of ['moon-court', null, 'moss-patrol', 'moon-court']) {
      assert.ok(preview.setAccessory('head', variant));
      for (const option of dressingOutfits) {
        assert.ok(parts('head', option).every(part => part.visible === (variant === option)));
      }
    }
    assert.equal(preview.preset, 'custom');
    assert.equal(preview.motion, 'Archery Tableau');
    assert.ok(posed.angleTo(rig.getObjectByName('forearmR').quaternion) < .001);
    assert.ok(preview.setAccessory('props', null));
    preview.update(.03);
    assert.ok(parts('props', 'moss-patrol').every(part => !part.visible));
    assert.equal(preview.setAccessory('head', 'workshop-gear'), false);
    preview.stop();
    const bounds = objects => objects.reduce((result, object) =>
      result.union(new Box3().setFromObject(object, true)), new Box3());
    for (const [base, alternate] of [['moss-patrol', 'moon-court'], ['moon-court', 'moss-patrol']]) {
      await preview.select(base);
      assert.equal(preview.preset, base);
      assert.ok(preview.setAccessory('panels', alternate));
      assert.ok(preview.setAccessory('boots', alternate));
      model.updateMatrixWorld(true);
      assert.ok(bounds(parts('torso', base)).intersectsBox(bounds(parts('panels', alternate))));
      assert.ok(bounds(parts('trousers', base)).intersectsBox(bounds(parts('boots', alternate))));
    }
    assert.equal(loads, 1);
    assert.deepEqual(stage.children, [model]);
  } finally {
    preview.dispose();
  }
});

test('trial, split equipment, and local looks preserve the playing rig and isolate dyes', async () => {
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  } });
  const stage = new Group();
  const preview = new DressingRoomPreview(stage, load);
  const restored = new DressingRoomPreview(new Group(), load);
  try {
    await preview.select('moss-patrol');
    preview.play('Walk');
    preview.update(.25);
    const rig = stage.children[0];
    const parts = (slot, variant) => {
      const found = [];
      rig.traverse(object => {
        if (object.userData.dressingRoomEquipmentId === variant + '/' + slot) found.push(object);
      });
      assert.ok(found.length);
      return found;
    };
    preview.tryEquipment('left-wrist', 'moon-court');
    preview.tryEquipment('bow', null);
    assert.equal(preview.equipmentSelection('right-wrist'), 'moss-patrol');
    assert.ok(parts('left-wrist', 'moon-court').every(part => part.visible));
    assert.ok(parts('bow', 'moss-patrol').every(part => !part.visible));
    assert.ok(parts('back', 'moss-patrol').some(part => part.visible));
    preview.cancelLook();
    assert.equal(preview.equipmentSelection('left-wrist'), 'moss-patrol');
    assert.ok(parts('bow', 'moss-patrol').some(part => part.visible));
    preview.toggleHelmet();
    assert.ok(parts('head', 'moss-patrol').every(part => !part.visible));
    preview.toggleHelmet();
    assert.ok(parts('head', 'moss-patrol').every(part => part.visible));

    const left = parts('left-wrist', 'moss-patrol').find(part => /leather/i.test(part.material.name));
    const right = parts('right-wrist', 'moss-patrol').find(part => /leather/i.test(part.material.name));
    const base = left.material.color.getHexString();
    assert.notEqual(left.material, right.material);
    preview.tryDye('left-wrist', 'leather', '#547a8b');
    assert.equal(left.material.color.getHexString(), '547a8b');
    assert.equal(right.material.color.getHexString(), base);
    assert.equal(preview.saveLook(1), false);
    preview.applyLook();
    assert.equal(preview.saveLook(1), true);
    preview.tryOutfit('moon-court');
    preview.applyLook();
    assert.equal(preview.setAccessory('wrists', 'moss-patrol'), true);
    assert.equal(preview.equipmentSelection('left-wrist'), 'moss-patrol');
    assert.equal(preview.equipmentSelection('right-wrist'), 'moss-patrol');
    await restored.select('moon-court');
    assert.equal(restored.saveLook(2), true);
    assert.equal(preview.hasSavedLook(2), true);
    assert.equal(left.material.color.getHexString(), base);
    assert.equal(preview.loadLook(1), true);
    assert.equal(left.material.color.getHexString(), '547a8b');
    assert.equal(stage.children[0], rig);
    assert.equal(preview.motion, 'Walk');

    await restored.select('moss-patrol');
    assert.equal(restored.loadLook(1), true);
    assert.equal(restored.dyeSelection('left-wrist', 'leather'), '#547a8b');
    await restored.selectCharacter('stick-figure');
    assert.equal(restored.hasSavedLook(1), false);
    assert.equal(restored.loadLook(1), false);
    assert.equal(restored.saveLook(1), true);
    assert.equal(preview.hasSavedLook(1), true);
    await restored.selectCharacter('elf');
    assert.equal(restored.dyeSelection('left-wrist', 'leather'), '#547a8b');
    assert.equal(restored.loadLook(2), true);
    assert.equal(restored.preset, 'moon-court');
  } finally {
    restored.dispose();
    preview.dispose();
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
