import { unzipSync, zipSync } from 'three/addons/libs/fflate.module.js';

export type AssetKind = 'scenes' | 'characters' | 'accessories';
export type FileRole = 'glb' | 'source' | 'blend' | 'preview' | 'license';
export interface AssetReference { kind: AssetKind; id: string; version: string }
export interface AssetManifest extends AssetReference {
  schemaVersion: 1;
  name: string;
  tags: string[];
  parent: string | null;
  dependencies: AssetReference[];
  source: { version: string; author: string; license: string; location: string; licenseVerified: boolean };
  changes: string[];
  metadata: Record<string, unknown>;
  files: { name: string; role: FileRole; sha256: string }[];
}

export const packageLimit = 128 * 1024 * 1024;
const manifestLimit = 8 * 1024 * 1024;
const allowedKinds: readonly AssetKind[] = ['scenes', 'characters', 'accessories'];
const roles: readonly FileRole[] = ['glb', 'source', 'blend', 'preview', 'license'];
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/;
const filename = /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+$/;
export const slugPattern = '[a-z0-9]+(?:(?:-|_)[a-z0-9]+)*';
const slug = new RegExp('^' + slugPattern + '$');
const validSlug = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 64 && slug.test(value) && !reserved.test(value);
const nonempty = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const strings = (value: unknown) => Array.isArray(value) && value.every(nonempty);
const vector = (value: unknown) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const utf8 = new TextDecoder('utf-8', { fatal: true });
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function reference(value: unknown): value is AssetReference {
  return object(value) && allowedKinds.includes(value.kind as AssetKind) && validSlug(value.id) && validSlug(value.version);
}

function checkMetadata(kind: AssetKind, data: unknown): void {
  check(object(data), '缺少素材參數。');
  if (kind === 'scenes') {
    check(positive(data.metersPerUnit) && vector(data.spawn) && strings(data.collisionProxies) && strings(data.capabilities),
      '場景需要正數比例、三軸出生點、碰撞代理和場景能力。');
  } else if (kind === 'characters') {
    check(validSlug(data.rig) && positive(data.height) && positive(data.eyeHeight) && data.eyeHeight <= data.height &&
      Number.isFinite(data.footOffset) && object(data.clips) && Object.values(data.clips).every(nonempty),
      '角色需要有效骨架 ID、身高、眼高、腳底基準與動作對照。');
  } else {
    check((data.type === 'wearable' || data.type === 'placeable') && vector(data.position) && vector(data.rotation) &&
      Array.isArray(data.compatibleRigs) && data.compatibleRigs.every(validSlug) &&
      (data.type === 'placeable' || (nonempty(data.mount) && data.compatibleRigs.length)),
      '穿戴配件需要掛點與相容骨架。所有配件皆需要相對位置和旋轉。');
  }
}

export function verifyGlb(bytes: Uint8Array): void {
  check(bytes.length >= 20, 'GLB 標頭不完整。');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const length = header.getUint32(12, true);
  const end = 20 + length;
  check(header.getUint32(0, true) === 0x46546c67 && header.getUint32(4, true) === 2 &&
    header.getUint32(8, true) === bytes.length && header.getUint32(16, true) === 0x4e4f534a &&
    length > 0 && length % 4 === 0 && length <= 16 * 1024 * 1024 && end <= bytes.length, 'GLB 格式無效。');
  const doc = JSON.parse(utf8.decode(bytes.subarray(20, end)));
  check(doc?.asset?.version === '2.0', '需要 glTF 2.0。');
  // Refuse external resources, including extension-defined URI properties.
  const pending: unknown[] = [doc];
  while (pending.length) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
    } else if (object(value)) {
      check(!Object.hasOwn(value, 'uri'), 'GLB 含有外部或 URI 資源。請從 Blender 匯出自包含 GLB。');
      for (const [key, child] of Object.entries(value)) if (key !== 'extras') pending.push(child);
    }
  }
  const buffers = doc.buffers === undefined ? [] : doc.buffers;
  const views = doc.bufferViews === undefined ? [] : doc.bufferViews;
  const images = doc.images === undefined ? [] : doc.images;
  const binSize = end === bytes.length ? 0 : bytes.length - end - 8;
  check(end === bytes.length || (binSize > 0 && binSize % 4 === 0 && header.getUint32(end, true) === binSize &&
    header.getUint32(end + 4, true) === 0x004e4942), 'GLB 二進位區段無效。');
  check(Array.isArray(buffers) && buffers.length === Number(binSize > 0) && buffers.every((buffer) =>
    object(buffer) && positive(buffer.byteLength) && Number.isSafeInteger(buffer.byteLength) &&
    buffer.byteLength <= binSize && binSize - buffer.byteLength <= 3), 'GLB 緩衝區無效。');
  check(Array.isArray(views) && views.every((view) => {
    if (!object(view) || view.buffer !== 0 || !buffers[0] || !positive(view.byteLength) ||
        !Number.isSafeInteger(view.byteLength)) return false;
    const offset = view.byteOffset === undefined ? 0 : view.byteOffset;
    return typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0 &&
      offset + view.byteLength <= buffers[0].byteLength;
  }), 'GLB bufferView 超出緩衝區。');
  check(Array.isArray(images) && images.every((image) => object(image) && typeof image.bufferView === 'number' &&
    Number.isSafeInteger(image.bufferView) && image.bufferView >= 0 && image.bufferView < views.length), 'GLB 圖片須嵌入檔案。');
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    const { sha256Fallback } = await import('./AssetHash.ts');
    return sha256Fallback(bytes);
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (value) => value.toString(16).padStart(2, '0')).join('');
}

type PackageFiles = Record<string, Uint8Array<ArrayBuffer>>;
export interface AssetPackage { manifest: AssetManifest; contents: PackageFiles; model: Uint8Array<ArrayBuffer> }

function safeName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && filename.test(value) && !reserved.test(value);
}

async function verifyPackage(manifest: unknown, contents: PackageFiles): Promise<AssetPackage> {
  check(object(manifest) && manifest.schemaVersion === 1 && reference(manifest), '版本清單格式無效。');
  const data = manifest as unknown as AssetManifest;
  check(nonempty(data.name) && strings(data.tags) && strings(data.changes) &&
    (data.parent === null || (validSlug(data.parent) && data.parent !== data.version)) &&
    Array.isArray(data.dependencies) && data.dependencies.every(reference), '素材名稱、父版本或相依清單無效。');
  check(object(data.source) && data.source.licenseVerified === true &&
    [data.source.version, data.source.author, data.source.license, data.source.location].every(nonempty), '請填寫並核對來源與授權。');
  checkMetadata(data.kind, data.metadata);
  check(Array.isArray(data.files) && data.files.length <= 31, '封裝最多可含 31 個素材檔案。');
  let model: Uint8Array<ArrayBuffer> | undefined;
  const seen = new Set<string>();
  let total = 0;
  for (const entry of data.files) {
    check(object(entry) && safeName(entry.name) && entry.name !== 'manifest.json' && !seen.has(entry.name) &&
      roles.includes(entry.role) && typeof entry.sha256 === 'string' && /^[0-9a-f]{64}$/.test(entry.sha256), '檔案清單無效。');
    seen.add(entry.name);
    const bytes = contents[entry.name];
    check(bytes instanceof Uint8Array, '封裝缺少 ' + entry.name);
    total += bytes.length;
    check(total <= packageLimit, '封裝超過 128 MiB。');
    check(await sha256(bytes) === entry.sha256, 'SHA-256 不符：' + entry.name);
    if (entry.role === 'glb') {
      check(!model && entry.name.endsWith('.glb'), '封裝需有且僅有一個主 GLB。');
      verifyGlb(bytes);
      model = bytes;
    }
  }
  check(model && Object.keys(contents).length === seen.size, 'GLB 或封裝檔案清單不完整。');
  return { manifest: data, contents, model };
}

export async function readPackage(file: File): Promise<AssetPackage> {
  check(file.size <= packageLimit, 'ZIP 超過 128 MiB。');
  const names = new Set<string>();
  let total = 0;
  const contents = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: ({ name, size, originalSize, compression }) => {
      check(safeName(name) && !names.has(name) && names.size < 32, 'ZIP 路徑、重複檔名或檔案數量無效。');
      check(compression === 0 && size === originalSize, '請用面板匯出的無壓縮 ZIP，或直接選擇 GLB。');
      names.add(name);
      total += originalSize;
      check(total <= packageLimit && (name !== 'manifest.json' || originalSize <= manifestLimit), 'ZIP 內容超過大小限制。');
      return true;
    },
  }) as PackageFiles;
  check(contents['manifest.json'], 'ZIP 缺少 manifest.json。');
  const manifest = JSON.parse(utf8.decode(contents['manifest.json']));
  delete contents['manifest.json'];
  return verifyPackage(manifest, contents);
}

export async function writePackage(manifest: AssetManifest, contents: PackageFiles): Promise<Blob> {
  await verifyPackage(manifest, contents);
  const json = new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n');
  check(json.length <= manifestLimit, '版本清單過大。');
  const entries = { ...contents, 'manifest.json': json };
  const size = Object.entries(entries).reduce((total, [name, bytes]) => total + bytes.length + name.length * 2 + 76, 22);
  check(size <= packageLimit, 'ZIP 超過 128 MiB。');
  return new Blob([zipSync(entries, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
