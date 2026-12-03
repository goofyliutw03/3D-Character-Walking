import assert from 'node:assert/strict';
import test from 'node:test';
import { Cache } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { showAssetPreview } from '../src/ui/AssetPreview.ts';

const imageUri = 'data:image/png;base64,AA==';

function previewBytes() {
  const data = Buffer.alloc(40);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, index) => data.writeFloatLE(value, index * 4));
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }, { nodes: [1, 2, 3] }],
    nodes: [0, 1, 2, 3].map(mesh => ({ mesh })),
    meshes: [0, 1, 2, 3].map(material => ({ primitives: [{ attributes: { POSITION: 0 }, material }] })),
    materials: [0, 1, 2, 3].map(index => ({ pbrMetallicRoughness: { baseColorTexture: { index } } })),
    textures: [{ source: 0 }, { source: 0, sampler: 0 }, { source: 1 }, { source: 2 }],
    samplers: [{ wrapS: 33071 }],
    images: [{ bufferView: 1, mimeType: 'image/png' }, { bufferView: 2, mimeType: 'image/png' }, { uri: imageUri }],
    buffers: [{ byteLength: data.length }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 1 },
      { buffer: 0, byteOffset: 37, byteLength: 1 },
    ],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  }));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, 32);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + padding.length + data.length, 8);
  header.writeUInt32LE(json.length + padding.length, 12);
  header.write('JSON', 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(data.length);
  bin.write('BIN\0', 4);
  return new Uint8Array(Buffer.concat([header, json, padding, bin, data]));
}

test('stale asset preview closes embedded bitmaps once across all scenes and preserves cached URI images', async t => {
  const oldCacheEnabled = Cache.enabled;
  const previousSelf = globalThis.self;
  const previousDecode = globalThis.createImageBitmap;
  const cacheKey = 'image-bitmap:' + imageUri;
  const shared = { close: t.mock.fn() };
  const bitmaps = [];
  Cache.enabled = true;
  Cache.add(cacheKey, shared);
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => {
    const bitmap = { close: t.mock.fn() };
    bitmaps.push(bitmap);
    return bitmap;
  };
  t.after(() => {
    Cache.remove(cacheKey);
    Cache.enabled = oldCacheEnabled;
    globalThis.self = previousSelf;
    globalThis.createImageBitmap = previousDecode;
  });

  const angle = new EventTarget();
  const cleanup = await showAssetPreview({}, angle, previewBytes(), () => false);
  cleanup();
  cleanup();
  assert.deepEqual(bitmaps.map(bitmap => bitmap.close.mock.callCount()), [1, 1]);
  assert.equal(Cache.get(cacheKey), shared);
  assert.equal(shared.close.mock.callCount(), 0);
});

test('asset preview closes bitmaps that finish decoding after parse rejection', async t => {
  const previousSelf = globalThis.self;
  const previousDecode = globalThis.createImageBitmap;
  const failure = new Error('preview parse failed');
  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const bitmaps = [];
  let underlyingParse;
  const parseAsync = GLTFLoader.prototype.parseAsync;
  t.mock.method(GLTFLoader.prototype, 'parseAsync', function (...args) {
    underlyingParse = parseAsync.apply(this, args);
    return Promise.race([underlyingParse, started.promise.then(() => { throw failure; })]);
  });
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async blob => {
    if (blob.type !== 'image/png') return {};
    const bitmap = { close: t.mock.fn() };
    bitmaps.push(bitmap);
    started.resolve();
    await resume.promise;
    return bitmap;
  };
  t.after(() => {
    globalThis.self = previousSelf;
    globalThis.createImageBitmap = previousDecode;
    resume.resolve();
  });

  await assert.rejects(showAssetPreview({}, new EventTarget(), previewBytes(), () => true), failure);
  resume.resolve();
  await underlyingParse;
  assert.deepEqual(bitmaps.map(bitmap => bitmap.close.mock.callCount()).sort(), [0, 1, 1]);
});
