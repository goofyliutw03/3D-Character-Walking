import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { sha256Fallback } from '../src/ui/AssetHash.ts';
import { unzipSync, zipSync } from 'three/addons/libs/fflate.module.js';
import { readPackage, sha256, verifyGlb, writePackage } from '../src/ui/AssetPackage.ts';

const encoder = new TextEncoder();
const scene = { metersPerUnit: 1, spawn: [0, 0, 0], collisionProxies: [], capabilities: ['editable-components'] };
const character = { rig: 'quaternius', height: 1.8, eyeHeight: 1.58, footOffset: 0, clips: { idle: 'Idle' } };
const accessory = { type: 'wearable', mount: 'Head', position: [0, 0, 0], rotation: [0, 0, 0], compatibleRigs: ['quaternius'] };
const model = new Uint8Array(await readFile(new URL('../public/assets/city/buildings.glb', import.meta.url)));
const hash = await sha256(model);
const manifest = (kind, metadata) => ({
  schemaVersion: 1, kind, metadata, id: 'test-asset', name: '範例', version: 'v2', parent: 'v1',
  tags: ['demo'], changes: ['Blender edit'], dependencies: [{ kind: 'scenes', id: 'linked', version: 'v1' }],
  source: { version: 'source-v1', author: 'Project', license: 'CC0-1.0', location: 'local', licenseVerified: true },
  files: [{ name: 'model.glb', role: 'glb', sha256: hash }],
});
const zipFile = (bytes) => new File([bytes], 'asset.zip');

test('asset panel packages preserve class parameters, fixed references and actual binary model', async () => {
  for (const [kind, metadata] of [['scenes', scene], ['characters', character], ['accessories', accessory]]) {
    const original = manifest(kind, metadata);
    const zip = await writePackage(original, { 'model.glb': model });
    const result = await readPackage(zipFile(zip));
    assert.deepEqual(result.manifest, original);
    assert.deepEqual(result.model, model);
  }
});

test('invalid parameter types, untrusted ZIP paths and changed model hashes are rejected', async () => {
  await assert.rejects(writePackage(manifest('accessories', { ...accessory, mount: '' }), { 'model.glb': model }), /挂|掛點/);
  const invalidType = manifest('accessories', { ...accessory, type: ['wearable'] });
  await assert.rejects(readPackage(zipFile(zipSync({
    'manifest.json': encoder.encode(JSON.stringify(invalidType)), 'model.glb': model,
  }, { level: 0 }))), /配件/);
  await assert.rejects(writePackage(manifest('characters', { ...character, eyeHeight: 2 }), { 'model.glb': model }), /眼高/);
  await assert.rejects(readPackage(zipFile(zipSync({ '../model.glb': model }, { level: 0 }))), /ZIP 路徑/);
  await assert.rejects(readPackage(zipFile(zipSync({ 'model.glb': model }, { level: 6 }))), /無壓縮/);
  const zip = await writePackage(manifest('scenes', scene), { 'model.glb': model });
  const contents = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  contents['model.glb'][0] ^= 1;
  await assert.rejects(readPackage(zipFile(zipSync(contents, { level: 0 }))), /SHA-256/);
});

test('GLB inspection rejects external resources before invoking the renderer', () => {
  const data = encoder.encode(JSON.stringify({
    asset: { version: '2.0' }, extensions: { EXAMPLE_external: { uri: 'https://example.invalid/asset.bin' } },
  }));
  const length = Math.ceil(data.length / 4) * 4;
  const bytes = new Uint8Array(20 + length).fill(32);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, length, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(data, 20);
  assert.throws(() => verifyGlb(bytes), /外部或 URI/);
});

test('local HTTP SHA-256 matches the native digest across padding boundaries and a real GLB', async () => {
  for (const bytes of [new Uint8Array(), encoder.encode('abc'), ...[55, 56, 63, 64, 65].map(length => model.subarray(3, length + 3)), model]) {
    assert.equal(await sha256Fallback(bytes), createHash('sha256').update(bytes).digest('hex'));
  }
});
