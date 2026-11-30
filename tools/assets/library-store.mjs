import { randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  checkCatalog, checkRef, checkReferences, digest, directories, json, jsonSizeLimit, kinds, plainPath,
  readBundle, refKey, requireValid, schemaVersion, validSlug,
} from './library-format.mjs';

const marker = 'library.json';
const backupName = 'backup.json';
const lockName = '.asset-library-lock';
const catalogName = (kind) => kind + '.json';
const libraryFormat = { schemaVersion, format: 'viewer-asset-library' };
function serializeJson(value) {
  const data = JSON.stringify(value, null, 2) + '\n';
  requireValid(Buffer.byteLength(data) <= jsonSizeLimit, 'JSON exceeds size limit');
  return data;
}

const writeJson = (path, value) => writeFile(path, serializeJson(value), { flag: 'wx' });

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function newRoot(destination, populate, source) {
  const target = resolve(destination);
  const parent = await realpath(dirname(target));
  const published = join(parent, basename(target));
  if (source) {
    const distance = relative(await realpath(source), published);
    const outside = isAbsolute(distance) || distance === '..' || distance.startsWith('..' + sep);
    requireValid(outside, 'Snapshot destination must be outside the source library');
  }
  requireValid(!await exists(published), 'Destination already exists: ' + published);
  const scratch = await mkdtemp(join(parent, '.asset-library-'));
  try {
    await populate(scratch);
    requireValid(!await exists(published), 'Destination already exists: ' + published);
    await rename(scratch, published);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function initLibrary(destination) {
  await newRoot(destination, async (root) => {
    await writeJson(join(root, marker), libraryFormat);
    for (const kind of kinds) {
      await mkdir(join(root, kind));
      await writeJson(join(root, catalogName(kind)), { schemaVersion, kind, assets: [] });
    }
  });
}

export async function validateLibrary(root) {
  await plainPath(root, true);
  requireValid(isDeepStrictEqual(await json(join(root, marker)), libraryFormat), 'Unsupported library format');
  const versions = new Map();
  const catalogs = new Map();
  for (const kind of kinds) {
    const category = join(root, kind);
    await plainPath(category, true);
    for (const id of await directories(category)) {
      const asset = join(category, id);
      for (const version of await directories(asset)) {
        const ref = { kind, id, version };
        const key = refKey(ref);
        const manifest = await readBundle(join(root, key));
        requireValid(refKey(manifest) === key, 'Manifest identity differs from directory: ' + key);
        versions.set(key, manifest);
      }
    }
    const catalog = await json(join(root, catalogName(kind)));
    checkCatalog(catalog, kind, versions);
    catalogs.set(kind, catalog);
  }
  checkReferences(versions);
  return { catalogs, versions };
}

async function withLock(root, operation) {
  await plainPath(root, true);
  requireValid(isDeepStrictEqual(await json(join(root, marker)), libraryFormat), 'Unsupported library format');
  const lock = join(root, lockName);
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Library is locked: ' + lock, { cause: error });
    throw error;
  }
  try {
    return await operation(lock);
  } finally {
    await rm(lock, { recursive: true });
  }
}

function activeVersion(catalog, id) {
  return catalog.assets.find((asset) => asset.id === id)?.activeVersion ?? null;
}

function checkExpected(catalog, ref, expected) {
  requireValid(expected === null || validSlug(expected), 'Expected version is required (use "-" for a new asset)');
  const active = activeVersion(catalog, ref.id);
  requireValid(active === expected || active === ref.version, 'Active version conflict: expected ' + expected + ', found ' + active);
}

function prepareActivation(catalog, manifest) {
  if (activeVersion(catalog, manifest.id) === manifest.version) return undefined;
  const entry = { id: manifest.id, name: manifest.name, tags: manifest.tags, activeVersion: manifest.version };
  const assets = [...catalog.assets.filter((asset) => asset.id !== manifest.id), entry];
  assets.sort((first, second) => first.id.localeCompare(second.id));
  return serializeJson({ ...catalog, assets });
}

async function setActive(root, kind, data) {
  if (data === undefined) return;
  const temporary = join(root, '.catalog-' + randomUUID() + '.tmp');
  try {
    await writeFile(temporary, data, { flag: 'wx' });
    await rename(temporary, join(root, catalogName(kind)));
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function importVersion(root, bundle, expected) {
  await withLock(root, async (lock) => {
    const { catalogs, versions } = await validateLibrary(root);
    await readBundle(bundle, false);
    const staged = join(lock, 'bundle');
    await cp(bundle, staged, { recursive: true, errorOnExist: true, force: false });
    const manifest = await readBundle(staged);
    const catalog = catalogs.get(manifest.kind);
    checkExpected(catalog, manifest, expected);
    const nextCatalog = prepareActivation(catalog, manifest);
    const key = refKey(manifest);
    const previous = versions.get(key);
    if (previous) {
      requireValid(isDeepStrictEqual(previous, manifest), 'Immutable version conflict: ' + key);
    } else {
      versions.set(key, manifest);
      checkReferences(versions);
      const destination = join(root, key);
      if (!await exists(dirname(destination))) await mkdir(dirname(destination));
      await rename(staged, destination);
    }
    await setActive(root, manifest.kind, nextCatalog);
  });
}

export async function activateVersion(root, ref, expected) {
  checkRef(ref);
  await withLock(root, async () => {
    const { catalogs, versions } = await validateLibrary(root);
    const catalog = catalogs.get(ref.kind);
    requireValid(activeVersion(catalog, ref.id) !== null, 'Asset is not registered: ' + ref.id);
    const manifest = versions.get(refKey(ref));
    requireValid(manifest, 'Missing version: ' + refKey(ref));
    checkExpected(catalog, ref, expected);
    await setActive(root, manifest.kind, prepareActivation(catalog, manifest));
  });
}

const catalogFiles = [marker, ...kinds.map(catalogName)];

async function backupInventory(root, versions) {
  const records = [...catalogFiles, ...[...versions.keys()].sort().map((key) => key + '/manifest.json')];
  const files = {};
  for (const file of records) files[file] = await digest(join(root, file));
  return { schemaVersion, files };
}

async function copyLibrary(source, staged, versions) {
  for (const file of catalogFiles) await cp(join(source, file), join(staged, file));
  for (const kind of kinds) await mkdir(join(staged, kind));
  for (const key of versions.keys()) {
    await cp(join(source, key), join(staged, key), { recursive: true });
  }
  return validateLibrary(staged);
}

export async function snapshotLibrary(source, destination) {
  await withLock(source, async () => {
    const { versions } = await validateLibrary(source);
    const inventory = await backupInventory(source, versions);
    await newRoot(destination, async (staged) => {
      const copy = await copyLibrary(source, staged, versions);
      requireValid(isDeepStrictEqual(inventory, await backupInventory(staged, copy.versions)), 'Backup differs from source');
      await writeJson(join(staged, backupName), inventory);
    }, source);
  });
}

export async function restoreLibrary(source, destination) {
  const { versions } = await validateLibrary(source);
  const inventory = await json(join(source, backupName));
  requireValid(isDeepStrictEqual(inventory, await backupInventory(source, versions)), 'Backup inventory mismatch');
  await newRoot(destination, async (staged) => {
    const copy = await copyLibrary(source, staged, versions);
    requireValid(isDeepStrictEqual(inventory, await backupInventory(staged, copy.versions)), 'Backup inventory mismatch');
  }, source);
}

export async function recoverLibrary(root) {
  // The maintainer must establish that no tool process is still running.
  await validateLibrary(root);
  const lock = join(root, lockName);
  if (await exists(lock)) {
    await plainPath(lock, true);
    await rm(lock, { recursive: true });
  }
  for (const name of await readdir(root)) {
    if (/^\.catalog-[0-9a-f-]{36}\.tmp$/.test(name)) {
      const temporary = join(root, name);
      await plainPath(temporary);
      await rm(temporary);
    }
  }
}
