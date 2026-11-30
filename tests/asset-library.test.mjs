import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  activateVersion, importVersion, initLibrary, recoverLibrary, restoreLibrary, snapshotLibrary, validateLibrary,
} from '../tools/assets/library-store.mjs';

const scene = { kind: 'scenes', id: 'city-buildings', version: 'v1' };
const character = { kind: 'characters', id: 'man', version: 'v1' };
const accessory = { kind: 'accessories', id: 'hat', version: 'v1' };
const metadata = {
  scenes: { metersPerUnit: 1, spawn: [0, 0, 0], collisionProxies: [], capabilities: ['editable-components'] },
  characters: { rig: 'quaternius', height: 1.8, eyeHeight: 1.58, footOffset: 0, clips: { idle: 'Idle' } },
  accessories: { type: 'wearable', mount: 'Head', position: [0, 0, 0], rotation: [0, 0, 0], compatibleRigs: ['quaternius'] },
};
const manifestAt = (folder) => join(folder, 'manifest.json');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function minimalGlb(data = {}, binary = Buffer.alloc(0)) {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, ...data }));
  const padding = (4 - json.length % 4) % 4;
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  const binHeader = Buffer.alloc(binary.length ? 8 : 0);
  if (binary.length) {
    binHeader.writeUInt32LE(binary.length, 0);
    binHeader.write('BIN\0', 4);
  }
  header.writeUInt32LE(20 + json.length + padding + binHeader.length + binary.length, 8);
  header.writeUInt32LE(json.length + padding, 12);
  header.write('JSON', 16);
  return Buffer.concat([header, json, Buffer.alloc(padding, 32), binHeader, binary]);
}

async function bundle(folder, ref, overrides = {}, glb = minimalGlb()) {
  await mkdir(folder);
  const source = Buffer.from('Source fixture');
  const manifest = {
    schemaVersion: 1, ...ref, name: ref.id, tags: ['sample'], parent: null, dependencies: [],
    source: { version: 'initial', author: 'Test author', license: 'CC0-1.0', location: 'local fixture', licenseVerified: true },
    changes: [], metadata: metadata[ref.kind],
    files: [
      { name: 'model.glb', sha256: sha256(glb), role: 'glb' },
      { name: 'source.txt', sha256: sha256(source), role: 'source' },
    ],
    ...overrides,
  };
  await writeFile(join(folder, 'model.glb'), glb);
  await writeFile(join(folder, 'source.txt'), source);
  await writeFile(manifestAt(folder), JSON.stringify(manifest));
  return folder;
}

async function workspace(t) {
  const scratch = await mkdtemp(join(tmpdir(), 'viewer-assets-'));
  t.after(() => rm(scratch, { recursive: true }));
  return scratch;
}
async function active(root, ref) {
  const { catalogs } = await validateLibrary(root);
  return catalogs.get(ref.kind).assets.find(({ id }) => id === ref.id)?.activeVersion;
}

test('three catalogs retain fixed references, real GLBs, source and rollback after restore', async (t) => {
  const scratch = await workspace(t);
  const root = join(scratch, 'library');
  const backup = join(scratch, 'backup');
  const restored = join(scratch, 'restored');
  await initLibrary(root);
  const cityGlb = await readFile(new URL('../public/assets/city/buildings.glb', import.meta.url));
  const manGlb = await readFile(new URL('../public/assets/characters/man.glb', import.meta.url));
  await importVersion(root, await bundle(join(scratch, 'city'), scene, {}, cityGlb), null);
  await importVersion(root, await bundle(join(scratch, 'man'), character, {}, manGlb), null);
  await importVersion(root, await bundle(join(scratch, 'hat'), accessory, { dependencies: [character] }), null);
  await importVersion(root, await bundle(join(scratch, 'man2'), { ...character, version: 'v2' }, { parent: 'v1' }, manGlb), 'v1');
  await assert.rejects(snapshotLibrary(root, join(root, 'nested')), /outside the source/);
  await snapshotLibrary(root, backup);
  await restoreLibrary(backup, restored);
  await assert.rejects(restoreLibrary(backup, restored), /already exists/);
  assert.equal(await active(restored, character), 'v2');
  await activateVersion(restored, character, 'v2');
  assert.equal(await active(restored, character), 'v1');
  assert.equal(await active(root, character), 'v2');
  assert.equal(await readFile(join(restored, 'characters', 'man', 'v1', 'source.txt'), 'utf8'), 'Source fixture');
  assert.deepEqual((await validateLibrary(restored)).versions.get('accessories/hat/v1').dependencies, [character]);
});

test('retry and recovery preserve immutable versions and compare the active pointer', async (t) => {
  const scratch = await workspace(t);
  const root = join(scratch, 'library');
  await initLibrary(root);
  const first = await bundle(join(scratch, 'first'), scene);
  const nextRef = { ...scene, version: 'v2' };
  const next = await bundle(join(scratch, 'next'), nextRef, { parent: 'v1' });
  await importVersion(root, first, null);
  await importVersion(root, first, null);
  const competing = await bundle(join(scratch, 'conflict'), scene, { changes: ['new content'] });
  await assert.rejects(importVersion(root, competing, 'v1'), /Immutable version conflict/);
  await assert.rejects(importVersion(root, next, null), /Active version conflict/);
  const lock = join(root, '.asset-library-lock');
  await mkdir(lock);
  await cp(next, join(lock, 'bundle'), { recursive: true });
  await rename(join(lock, 'bundle'), join(root, 'scenes', scene.id, 'v2'));
  await assert.rejects(importVersion(root, next, 'v1'), /locked/);
  assert.equal(await active(root, scene), 'v1');
  await recoverLibrary(root);
  await importVersion(root, next, 'v1');
  assert.equal(await active(root, scene), 'v2');
  await assert.rejects(activateVersion(root, scene, 'v3'), /Active version conflict/);
  await activateVersion(root, scene, 'v2');
  assert.equal(await active(root, scene), 'v1');
});

test('rejects malformed inventory, external resources, missing references and altered backups', async (t) => {
  const scratch = await workspace(t);
  const root = join(scratch, 'library');
  await initLibrary(root);
  const missing = await bundle(join(scratch, 'missing'), scene);
  await rm(join(missing, 'source.txt'));
  await assert.rejects(importVersion(root, missing, null), /ENOENT/);
  const external = await bundle(join(scratch, 'external'), scene, {}, minimalGlb({ images: [{ uri: 'texture.png' }] }));
  await assert.rejects(importVersion(root, external, null), /embedded images/);
  const malformed = minimalGlb({
    buffers: [{ byteLength: 4 }], bufferViews: [{ buffer: 0, byteOffset: 3, byteLength: 2 }],
    images: [{ bufferView: 0, mimeType: 'image/png' }],
  }, Buffer.alloc(4));
  const brokenView = await bundle(join(scratch, 'broken-view'), scene, {}, malformed);
  await assert.rejects(importVersion(root, brokenView, null), /Invalid GLB buffer view/);
  const insecure = await bundle(join(scratch, 'insecure'), scene, { files: [{ name: '../model.glb' }] });
  await assert.rejects(importVersion(root, insecure, null), /file name/);
  const dangling = await bundle(join(scratch, 'dangling'), scene, { dependencies: [character] });
  await assert.rejects(importVersion(root, dangling, null), /Missing version/);
  const cyclic = await bundle(join(scratch, 'cyclic'), scene, { dependencies: [scene] });
  await assert.rejects(importVersion(root, cyclic, null), /Cyclic asset reference/);
  const good = await bundle(join(scratch, 'good'), scene);
  await importVersion(root, good, null);
  const backup = join(scratch, 'backup');
  const destination = join(scratch, 'restore');
  await snapshotLibrary(root, backup);
  await writeFile(join(backup, 'scenes', scene.id, scene.version, 'source.txt'), 'tampered');
  await assert.rejects(restoreLibrary(backup, destination), /SHA-256 mismatch/);
  await initLibrary(destination);
  assert.equal(await active(root, scene), 'v1');
});

test('an oversized catalog is rejected before publishing the new version', async (t) => {
  const scratch = await workspace(t);
  const root = join(scratch, 'library');
  await initLibrary(root);
  const name = '城'.repeat(1_500_000);
  const first = await bundle(join(scratch, 'large-one'), scene, { name });
  await importVersion(root, first, null);
  const second = await bundle(join(scratch, 'large-two'), { ...scene, id: 'other' }, { name });
  await assert.rejects(importVersion(root, second, null), /JSON exceeds size limit/);
  const { catalogs, versions } = await validateLibrary(root);
  assert.equal(catalogs.get('scenes').assets.length, 1);
  assert.equal(versions.size, 1);
});

test('restore refuses a backup with a missing unreferenced rollback version', async (t) => {
  const scratch = await workspace(t);
  const root = join(scratch, 'library');
  const backup = join(scratch, 'backup');
  const restored = join(scratch, 'restored');
  await initLibrary(root);
  await importVersion(root, await bundle(join(scratch, 'first'), scene), null);
  await importVersion(root, await bundle(join(scratch, 'second'), { ...scene, version: 'v2' }, { parent: 'v1' }), 'v1');
  await importVersion(root, await bundle(join(scratch, 'third'), { ...scene, version: 'v3' }, { parent: 'v1' }), 'v2');
  await snapshotLibrary(root, backup);
  await rename(join(backup, 'scenes', scene.id, 'v2'), join(scratch, 'missing-version'));
  await assert.rejects(restoreLibrary(backup, restored), /Backup inventory mismatch/);
  await initLibrary(restored);
});
