import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, open, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const kinds = ['scenes', 'characters', 'accessories'];
export const schemaVersion = 1;
export const jsonSizeLimit = 8 * 1024 * 1024;
const slug = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const filename = /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/;
const sha256 = /^[0-9a-f]{64}$/;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const strings = (value) => Array.isArray(value) && value.every(nonempty);
const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const positive = (value) => Number.isFinite(value) && value > 0;

export function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

export function validSlug(value) {
  return typeof value === 'string' && value.length <= 64 && slug.test(value) && !reserved.test(value);
}

export function checkRef(ref) {
  requireValid(object(ref) && kinds.includes(ref.kind) && validSlug(ref.id) && validSlug(ref.version), 'Invalid asset reference');
}

export function refKey(ref) {
  return [ref.kind, ref.id, ref.version].join('/');
}

export async function plainPath(path, directory = false) {
  const stat = await lstat(path);
  requireValid(directory ? stat.isDirectory() : stat.isFile(), 'Invalid filesystem entry: ' + path);
  return stat;
}

export async function json(path) {
  const stat = await plainPath(path);
  requireValid(stat.size <= jsonSizeLimit, 'JSON exceeds size limit: ' + path);
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function directories(path) {
  const names = await readdir(path);
  for (const name of names) {
    requireValid(validSlug(name), 'Invalid directory name: ' + name);
    await plainPath(join(path, name), true);
  }
  return names;
}

export async function digest(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function checkGlb(path, size) {
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(20);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    requireValid(bytesRead === 20 && header.readUInt32LE(0) === 0x46546c67 &&
      header.readUInt32LE(4) === 2 && header.readUInt32LE(8) === size &&
      header.readUInt32LE(16) === 0x4e4f534a, 'Invalid GLB header: ' + path);
    const length = header.readUInt32LE(12);
    requireValid(length > 0 && length % 4 === 0 && length <= Math.min(size - 20, 16 * 1024 * 1024), 'Invalid GLB JSON length');
    const bytes = Buffer.alloc(length);
    requireValid((await file.read(bytes, 0, length, 20)).bytesRead === length, 'Truncated GLB JSON');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    requireValid(data?.asset?.version === '2.0', 'GLB requires glTF 2.0');
    const chunks = [];
    for (let offset = 20 + length; offset < size;) {
      requireValid(chunks.length === 0 && offset + 8 <= size, 'Invalid GLB chunk layout');
      const chunk = Buffer.alloc(8);
      requireValid((await file.read(chunk, 0, 8, offset)).bytesRead === 8, 'Truncated GLB chunk');
      const length = chunk.readUInt32LE(0);
      requireValid(chunk.readUInt32LE(4) === 0x004e4942 && length % 4 === 0 && offset + 8 + length <= size, 'Invalid GLB BIN chunk');
      chunks.push(length);
      offset += 8 + length;
    }
    const buffers = data.buffers === undefined ? [] : data.buffers;
    const images = data.images === undefined ? [] : data.images;
    requireValid(Array.isArray(buffers) && buffers.length === chunks.length && buffers.every((buffer, index) =>
      object(buffer) && !('uri' in buffer) && Number.isSafeInteger(buffer.byteLength) &&
      buffer.byteLength > 0 && buffer.byteLength <= chunks[index] && chunks[index] - buffer.byteLength <= 3), 'GLB requires embedded buffers');
    const views = data.bufferViews === undefined ? [] : data.bufferViews;
    requireValid(Array.isArray(views) && views.every((view) => {
      if (!object(view) || !Number.isSafeInteger(view.buffer) || !buffers[view.buffer]) return false;
      const offset = view.byteOffset === undefined ? 0 : view.byteOffset;
      return Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(view.byteLength) &&
        view.byteLength > 0 && view.byteLength <= buffers[view.buffer].byteLength - offset;
    }), 'Invalid GLB buffer view');
    requireValid(Array.isArray(images) && images.every((image) =>
      object(image) && !('uri' in image) && Number.isSafeInteger(image.bufferView) &&
      image.bufferView >= 0 && image.bufferView < views.length), 'GLB requires embedded images');
  } finally {
    await file.close();
  }
}

function checkMetadata(kind, data) {
  requireValid(object(data), 'Missing asset metadata');
  if (kind === 'scenes') {
    requireValid(positive(data.metersPerUnit) && vector(data.spawn) &&
      strings(data.collisionProxies) && strings(data.capabilities), 'Invalid scene metadata');
  } else if (kind === 'characters') {
    requireValid(validSlug(data.rig) && positive(data.height) && positive(data.eyeHeight) &&
      data.eyeHeight <= data.height && Number.isFinite(data.footOffset) &&
      object(data.clips) && Object.values(data.clips).every(nonempty), 'Invalid character metadata');
  } else {
    requireValid(['wearable', 'placeable'].includes(data.type) &&
      vector(data.position) && vector(data.rotation) &&
      Array.isArray(data.compatibleRigs) && data.compatibleRigs.every(validSlug) &&
      (data.type === 'placeable' || (nonempty(data.mount) && data.compatibleRigs.length > 0)), 'Invalid accessory metadata');
  }
}

export async function readBundle(path, verifyFiles = true) {
  await plainPath(path, true);
  const manifest = await json(join(path, 'manifest.json'));
  checkRef(manifest);
  requireValid(manifest.schemaVersion === schemaVersion && nonempty(manifest.name) && strings(manifest.tags), 'Invalid manifest header');
  requireValid(manifest.parent === null || (validSlug(manifest.parent) && manifest.parent !== manifest.version), 'Invalid parent version');
  requireValid(Array.isArray(manifest.dependencies), 'Missing dependencies');
  manifest.dependencies.forEach(checkRef);
  const source = manifest.source;
  requireValid(object(source) && ['version', 'author', 'license', 'location'].every((key) => nonempty(source[key])) &&
    source.licenseVerified === true && strings(manifest.changes), 'Asset requires verified source and license metadata');
  checkMetadata(manifest.kind, manifest.metadata);

  requireValid(Array.isArray(manifest.files), 'Missing file inventory');
  const names = new Set(['manifest.json']);
  let hasGlb = false;
  for (const entry of manifest.files) {
    requireValid(object(entry) && typeof entry.name === 'string' && entry.name.length <= 128 &&
      filename.test(entry.name) && !reserved.test(entry.name) && !names.has(entry.name), 'Invalid or duplicate file name');
    requireValid(typeof entry.sha256 === 'string' && sha256.test(entry.sha256) &&
      ['glb', 'source', 'blend', 'preview', 'license'].includes(entry.role), 'Invalid file record: ' + entry.name);
    names.add(entry.name);
    if (entry.role === 'glb') {
      requireValid(!hasGlb && entry.name.endsWith('.glb'), 'A version requires exactly one GLB');
      hasGlb = true;
    }
    const file = join(path, entry.name);
    const stat = await plainPath(file);
    if (verifyFiles) {
      requireValid(await digest(file) === entry.sha256, 'SHA-256 mismatch: ' + file);
      if (entry.role === 'glb') await checkGlb(file, stat.size);
    }
  }
  requireValid(hasGlb, 'Missing GLB');
  const actual = await readdir(path);
  requireValid(actual.length === names.size && actual.every((name) => names.has(name)), 'Unexpected bundle contents: ' + path);
  return manifest;
}

export function checkReferences(versions) {
  const checked = new Set();
  const visiting = new Set();
  function visit(key) {
    requireValid(!visiting.has(key), 'Cyclic asset reference: ' + key);
    if (checked.has(key)) return;
    const version = versions.get(key);
    requireValid(version, 'Missing version: ' + key);
    visiting.add(key);
    if (version.parent !== null) visit(refKey({ ...version, version: version.parent }));
    for (const dependency of version.dependencies) visit(refKey(dependency));
    visiting.delete(key);
    checked.add(key);
  }
  for (const key of versions.keys()) visit(key);
}

export function checkCatalog(catalog, kind, versions) {
  requireValid(catalog?.schemaVersion === schemaVersion && catalog.kind === kind && Array.isArray(catalog.assets), 'Invalid catalog: ' + kind);
  const ids = new Set();
  for (const asset of catalog.assets) {
    requireValid(object(asset) && validSlug(asset.id) && !ids.has(asset.id) &&
      nonempty(asset.name) && strings(asset.tags) && validSlug(asset.activeVersion), 'Invalid catalog entry: ' + kind);
    const active = versions.get(refKey({ kind, id: asset.id, version: asset.activeVersion }));
    requireValid(active, 'Catalog points to missing version: ' + asset.id);
    requireValid(active.name === asset.name && JSON.stringify(active.tags) === JSON.stringify(asset.tags), 'Catalog metadata differs from active version: ' + asset.id);
    ids.add(asset.id);
  }
}
