import { swimPoses } from '../src/character/SwimAppearance.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3, Vector3, Group } from 'three';
import { RiggedCharacter } from '../src/character/RiggedCharacter.ts';
import { assetCatalog } from '../src/character/assetCatalog.ts';
import { swimWaterlineHeight } from '../src/character/SwimController.ts';
import { releaseSceneGpuResources } from '../src/engine/ContextResources.ts';

const load = async name => {
  const b = readFileSync(new URL(`../public/assets/characters/${name}.glb`, import.meta.url));
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
};
const motion = { x: 2, y: 0.075, z: 5, heading: 0.5, speed: 0, grounded: true, action: 'idle' };

test('context loss invalidates both outfits and the land materials even when detached', async () => {
  const model = new RiggedCharacter(await load('man'), assetCatalog.man);
  try {
    const meshResources = () => {
      const resources = new Set();
      model.root.traverse(mesh => {
        if (!mesh.isMesh) return;
        resources.add(mesh.geometry);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) resources.add(material);
      });
      return resources;
    };
    const land = meshResources();
    model.update(motion, 0, { pose: 'dive', outfit: 'scuba' });
    const scuba = meshResources();
    model.update(motion, 0, { pose: 'breaststroke', outfit: 'swimwear' });
    const swimwear = meshResources();
    const counts = new Map();
    for (const resource of new Set([...land, ...scuba, ...swimwear])) {
      counts.set(resource, 0);
      resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1));
    }
    assert.ok([...scuba].some(resource => resource.isBufferGeometry && !swimwear.has(resource)));
    assert.ok([...land].some(resource => resource.isMaterial && !swimwear.has(resource)));
    releaseSceneGpuResources([model.root], model.contextResources);
    for (const count of counts.values()) assert.equal(count, 1);
    assert.deepEqual(meshResources(), swimwear);
    model.update(motion, 0);
    assert.deepEqual(meshResources(), land);
  } finally {
    model.dispose();
  }
});

test('real GLB waterlines and cached climb poses blend from each swim stroke to standing', async () => {
  for (const [variant, definition] of Object.entries(assetCatalog)) {
    const model = new RiggedCharacter(await load(variant), definition);
    try {
      const bone = name => model.root.getObjectByName(name);
      const joints = ['WristL', 'WristR', 'FootL', 'FootR'].map(bone);
      const height = name => bone(name).getWorldPosition(new Vector3()).y;
      assert.ok(Math.abs((height('Chest') + height('Neck')) / 2 - swimWaterlineHeight[variant]) < 1e-6);
      const positions = () => joints.map(joint => model.root.worldToLocal(joint.getWorldPosition(new Vector3())));
      const standing = positions();
      let cachedReach;
      for (const pose of ['dive', 'jellyfish']) {
        const appearance = { pose, outfit: 'swimwear' };
        const swim = { ...motion, action: 'jump', grounded: false, speed: 1.6 };
        model.update(swim, .05, appearance, true);
        const source = positions();
        model.update(swim, 0, appearance, false, false, 0);
        assert.ok(positions().every((point, i) => point.distanceTo(source[i]) < 1e-7));
        let previous = source;
        for (let index = 1; index <= 100; index++) {
          model.update(swim, .012, appearance, false, false, index / 100);
          const frame = positions();
          assert.ok(frame.every((point, i) => point.distanceTo(previous[i]) < .12));
          if (index === 24) {
            if (cachedReach) assert.ok(frame.every((point, i) => point.distanceTo(cachedReach[i]) < 1e-7));
            else cachedReach = frame;
            assert.ok(frame[0].z > .23 && frame[1].z > .23);
          }
          if (index === 54) assert.ok(frame[2].y - frame[3].y > .23 * definition.height);
          previous = frame;
        }
        assert.ok(previous.every((point, i) => point.distanceTo(standing[i]) < 1e-7));
        model.update(motion, 0, appearance);
        assert.ok(positions().every((point, i) => point.distanceTo(standing[i]) < 1e-7));
      }
    } finally {
      model.dispose();
    }
  }
});
test('rigged 3.1–3.4,4.1: real models normalize, animate and preserve controller position', async () => {
  for (const variant of ['man','woman','child']) {
    const character = new RiggedCharacter(await load(variant), assetCatalog[variant]);
    const box = new Box3().setFromObject(character.root);
    assert.ok(Math.abs(box.min.y) < 0.001);
    assert.ok(Math.abs(box.getSize(new Vector3()).y - assetCatalog[variant].height) < 0.001);
    const idleTime = character.mixer.time;
    character.update(motion, 0.04);
    assert.ok(character.mixer.time > idleTime);
    for (const action of ['walk', 'run', 'jump', 'idle','jump','run','walk']) {
      character.update({ ...motion, action, speed: 2 }, 0.05);
      for (let i=0;i<8;i++) character.update({ ...motion, action, speed: 2 }, 0.05);
      assert.equal(character.action, action);
      assert.deepEqual(character.root.position.toArray(), [2, 0.075, 5]);
      assert.equal(character.root.rotation.y, 0.5);
      assert.ok(character.mixer.stats.actions.inUse <= 2);
      assert.ok(new Box3().setFromObject(character.root).getSize(new Vector3()).toArray().every(Number.isFinite));
    }
    character.dispose();
  }
});
test('rigged 2.4: shared geometries/materials dispose once and detach', async () => {
  const gltf = await load('man');
  const geometries = new Set(), materials = new Set();
  gltf.scene.traverse(o => { if(o.isMesh){geometries.add(o.geometry); for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);} });
  let g=0,m=0;
  for(const x of geometries)x.addEventListener('dispose',()=>g++);
  for(const x of materials)x.addEventListener('dispose',()=>m++);
  const character = new RiggedCharacter(gltf, assetCatalog.man);
  character.setShadows(false);
  character.root.traverse(o=>{if(o.isMesh)assert.equal(o.castShadow,false);});
  character.dispose();character.dispose();
  assert.equal(g,geometries.size);assert.equal(m,materials.size);
  assert.equal(character.mixer.stats.actions.inUse,0);
});
test('rigged 2.2: missing required clips and unskinned assets are rejected', async () => {
  const gltf = await load('man');
  gltf.animations = gltf.animations.filter(a=>a.name!=='Jump');
  assert.throws(()=>new RiggedCharacter(gltf,assetCatalog.man),/Jump/);
  assert.throws(()=>new RiggedCharacter({...gltf,scene:new Group()},assetCatalog.man),/skinned/);
});

test('three aquatic poses and both outfits fit all shipped rigs and restore land animation', async () => {
  for (const variant of ['man', 'woman', 'child']) {
    const gltf = await load(variant);
    const model = new RiggedCharacter(gltf, assetCatalog[variant]);
    try {
      const original = new Map();
      gltf.scene.traverse(mesh => { if (mesh.isMesh) original.set(mesh, mesh.material); });
      const frame = { ...motion, y: -2, speed: 2, grounded: false, action: 'jump' };
      for (const outfit of ['swimwear', 'scuba']) {
        const signatures = new Set();
        for (const pose of ['breaststroke', 'dive', 'jellyfish']) {
          const appear = { pose, outfit };
          model.update(frame, .05, appear, true);
          const wrist = model.root.getObjectByName('WristL');
          const foot = model.root.getObjectByName('FootL');
          const initialWrist = wrist.getWorldPosition(new Vector3());
          const initialFoot = foot.getWorldPosition(new Vector3());
          for (let i = 0; i < 7; i++) model.update(frame, .05, appear, true);
          const endWrist = wrist.getWorldPosition(new Vector3());
          const endFoot = foot.getWorldPosition(new Vector3());
          const signature = [...endWrist.toArray(), ...endFoot.toArray()];
          assert.ok(signature.every(Number.isFinite));
          signatures.add(signature.map(value => value.toFixed(3)).join(','));
          if (pose === 'breaststroke') assert.ok(endWrist.distanceTo(initialWrist) > .08);
          if (pose === 'dive') assert.ok(endFoot.distanceTo(initialFoot) > .015);
          assert.deepEqual(model.root.position.toArray(), [frame.x, frame.y, frame.z]);
          assert.ok(model.eyeHeight < assetCatalog[variant].eyeHeight);
          assert.equal(!!model.root.getObjectByName('Air cylinder'), outfit === 'scuba');
          assert.equal(!!model.root.getObjectByName('Swim cap'), outfit === 'swimwear');
          const lens = model.root.getObjectByName(outfit === 'scuba' ? 'Dive mask lens' : 'Swim goggles lens');
          const head = model.root.getObjectByName('Head');
          assert.ok(lens.getWorldPosition(new Vector3()).distanceTo(head.getWorldPosition(new Vector3())) < .25);
          assert.ok([...original].some(([mesh, material]) => mesh.material !== material));
        }
        assert.equal(signatures.size, 3);
      }
      model.update({ ...motion, action: 'walk' }, .05);
      assert.equal(model.action, 'walk');
      assert.equal(model.eyeForward, assetCatalog[variant].eyeForward);
      assert.equal(model.root.getObjectByName('Air cylinder'), undefined);
      assert.equal(model.root.getObjectByName('Swim cap'), undefined);
      for (const [mesh, material] of original) assert.equal(mesh.material, material);
    } finally {
      model.dispose();
    }
  }
});

test('scuba fins fit the individual GLB feet and have a waisted blade with a rounded tip', async () => {
  for (const [variant, definition] of Object.entries(assetCatalog)) {
    const character = new RiggedCharacter(await load(variant), definition);
    try {
      character.update({ ...motion, heading: 0 }, 0, { outfit: 'scuba', pose: 'dive' });
      character.root.updateMatrixWorld(true);
      const fins = character.root.getObjectsByProperty('name', 'Fin blade');
      const pockets = character.root.getObjectsByProperty('name', 'Fin foot pocket');
      assert.equal(fins.length, 2, variant);
      const feet = fins.map(fin => fin.parent.parent.getWorldPosition(new Vector3()));
      const bounds = feet.map(() => new Box3());
      character.root.traverse(mesh => {
        if (!mesh.isSkinnedMesh) return;
        let part = mesh;
        while (part && !part.name.endsWith('_Feet')) part = part.parent;
        if (!part) return;
        const point = new Vector3();
        for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) {
          mesh.localToWorld(mesh.getVertexPosition(i, point));
          const side = Math.abs(point.x - feet[0].x) < Math.abs(point.x - feet[1].x) ? 0 : 1;
          bounds[side].expandByPoint(point);
        }
      });
      for (const [index, fin] of fins.entries()) {
        const foot = bounds[index];
        const size = foot.getSize(new Vector3());
        const center = foot.getCenter(new Vector3());
        assert.ok(size.toArray().every(axis => axis > 0), variant);
        const blade = new Box3().setFromObject(fin, true);
        const pocket = new Box3().setFromObject(pockets[index], true);
        assert.equal(fin.parent.parent, pockets[index].parent.parent);
        assert.ok(Math.abs(pocket.getCenter(new Vector3()).x - center.x) < size.x * .05, variant);
        assert.ok(Math.abs(pocket.getCenter(new Vector3()).z - center.z) < size.z * .05, variant);
        assert.ok(Math.abs(blade.min.y - foot.min.y) < size.y * .05, variant);
        assert.ok(blade.min.z > foot.min.z && blade.min.z < foot.max.z && blade.intersectsBox(pocket), variant);
        assert.ok(blade.max.z > foot.max.z + size.z * .45 && blade.max.z < foot.max.z + size.z * .70, variant);
        const vertices = fin.geometry.getAttribute('position');
        const halfWidth = (min, max) => Math.max(...Array.from({ length: vertices.count }, (_, i) =>
          vertices.getZ(i) >= min && vertices.getZ(i) <= max ? Math.abs(vertices.getX(i)) : 0));
        assert.ok(halfWidth(.70, .94) > halfWidth(.18, .32) * 1.25, variant);
        assert.ok(halfWidth(.99, 1.01) < halfWidth(.70, .94) * .8, variant);
      }
    } finally {
      character.dispose();
    }
  }
});

test('both fins stay attached to their own foot through swimming, climbing and land clips', async () => {
  for (const [variant, definition] of Object.entries(assetCatalog)) {
    const character = new RiggedCharacter(await load(variant), definition);
    const appearance = { outfit: 'scuba', pose: 'breaststroke' };
    character.update(motion, .05, appearance);
    const fins = character.root.getObjectsByProperty('name', 'Fin blade');
    const pockets = character.root.getObjectsByProperty('name', 'Fin foot pocket');
    assert.equal(fins.length, 2);
    assert.equal(pockets.length, 2);
    const pieces = [...fins, ...pockets].map(mesh => {
      const mount = mesh.parent;
      const foot = mount.parent;
      assert.match(foot.name, /^Foot[LR]$/);
      return { mount, foot, position: mount.position.clone(), rotation: mount.quaternion.clone() };
    });
    const sample = (state, swimming, climb) => {
      character.update(state, .05, appearance, swimming, false, climb);
      for (const { mount, foot, position, rotation } of pieces) {
        assert.equal(mount.parent, foot);
        assert.ok(mount.position.equals(position) && mount.quaternion.equals(rotation));
        assert.ok(mount.getWorldPosition(new Vector3()).toArray().every(Number.isFinite));
      }
    };
    for (const pose of swimPoses) {
      appearance.pose = pose;
      for (let frame = 0; frame < 80; frame++) sample({ ...motion, speed: 1.7 }, true);
    }
    for (let frame = 0; frame < 40; frame++) sample(motion, true);
    for (let frame = 0; frame <= 40; frame++) sample(motion, false, frame / 40);
    for (const action of ['idle', 'walk', 'run', 'jump']) {
      for (let frame = 0; frame < 30; frame++) sample({ ...motion, action }, false);
    }
    character.dispose();
  }
});
