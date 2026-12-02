import { assetCatalog } from '../character/assetCatalog';
import {
  packageLimit, readPackage, sha256, slugPattern, verifyGlb, writePackage,
  type AssetKind, type AssetManifest,
} from './AssetPackage.ts';

export const assetTransferContent = `
  <div id="asset-transfer" class="asset-transfer">
    <label>素材類別 <select data-asset-kind>
      <option value="scenes">場景</option><option value="characters">角色</option><option value="accessories">配件</option>
    </select></label>
    <label>內建素材 <select data-asset-built-in></select></label>
    <button type="button" data-asset-load>載入內建素材</button>
    <label>GLB 匯入方式 <select data-asset-import-mode><option value="new">新增素材</option><option value="revision">替換目前模型，建立新版本</option></select></label>
    <label>匯入 ZIP 或 Blender GLB <input type="file" accept=".zip,.glb" data-asset-file></label>
    <p class="hint" data-asset-model></p>
    <form data-asset-form>
      <details open><summary>版本與參數</summary>
        <div data-asset-common></div>
        <fieldset><legend data-asset-legend>場景參數</legend><div data-asset-parameters></div></fieldset>
      </details>
      <div class="asset-transfer-actions">
        <button type="button" data-asset-preview disabled>預覽模型</button>
        <button type="submit" disabled>匯出 Blender ZIP</button>
      </div>
    </form>
    <p class="hint" role="status" aria-live="polite" data-asset-status></p>
    <dialog data-asset-dialog aria-label="素材模型預覽">
      <button type="button" data-asset-close>關閉預覽</button>
      <div data-asset-canvas></div>
      <label>旋轉角度 <input data-asset-angle type="range" min="-180" max="180" value="25"></label>
    </dialog>
  </div>`;

type FieldType = 'text' | 'id' | 'number' | 'list' | 'boolean' | 'choice';
interface Field {
  key: string;
  label: string;
  type: FieldType;
  value?: string | number;
  options?: readonly (readonly [string, string])[];
  required?: boolean;
}
const commonFields: Field[] = [
  { key: 'id', label: '素材 ID', type: 'id', required: true },
  { key: 'name', label: '顯示名稱', type: 'text', required: true },
  { key: 'version', label: '版本', type: 'id', value: 'v1', required: true },
  { key: 'parent', label: '父版本（選填）', type: 'id' },
  { key: 'tags', label: '標籤（逗號分隔）', type: 'list' },
  { key: 'changes', label: '修改紀錄（逗號分隔）', type: 'list' },
  { key: 'source.version', label: '來源版本', type: 'text', required: true },
  { key: 'source.author', label: '作者', type: 'text', required: true },
  { key: 'source.license', label: '授權', type: 'text', required: true },
  { key: 'source.location', label: '來源位置', type: 'text', required: true },
  { key: 'source.licenseVerified', label: '已核對素材授權', type: 'boolean', required: true },
];
const axes = ['X', 'Y', 'Z'];
const vectorFields = (key: string, label: string): Field[] => axes.map((axis, index) => ({
  key: key + '.' + index, label: label + ' ' + axis, type: 'number', value: 0, required: true,
}));
const motionNames = { idle: '待機', walk: '走路', run: '跑步', jump: '跳躍' };
const fieldsByKind: Record<AssetKind, Field[]> = {
  scenes: [
    { key: 'metersPerUnit', label: '每單位公尺數', type: 'number', value: 1, required: true },
    ...vectorFields('spawn', '出生點'),
    { key: 'collisionProxies', label: '碰撞代理節點（逗號分隔）', type: 'list' },
    { key: 'capabilities', label: '場景能力（逗號分隔）', type: 'list' },
  ],
  characters: [
    { key: 'rig', label: '骨架 ID', type: 'id', required: true },
    { key: 'height', label: '身高（公尺）', type: 'number', value: 1.8, required: true },
    { key: 'eyeHeight', label: '眼高（公尺）', type: 'number', value: 1.58, required: true },
    { key: 'footOffset', label: '腳底偏移（公尺）', type: 'number', value: 0, required: true },
    ...Object.entries(motionNames).map(([key, name]): Field =>
      ({ key: 'clips.' + key, label: name + '動作名稱', type: 'text' })),
  ],
  accessories: [
    { key: 'type', label: '配件類型', type: 'choice', options: [['wearable', '穿戴'], ['placeable', '可擺放']] },
    { key: 'mount', label: '掛點名稱', type: 'text' },
    { key: 'compatibleRigs', label: '相容骨架 ID（逗號分隔）', type: 'list' },
    ...vectorFields('position', '相對位置（公尺）'),
    ...vectorFields('rotation', '相對旋轉（弧度）'),
  ],
};
const labels: Record<AssetKind, string> = { scenes: '場景', characters: '角色', accessories: '配件' };

interface BuiltIn {
  id: string;
  name: string;
  path: string;
  credits: string;
  license: 'CC0-1.0' | 'MIT';
  headVariant?: string;
  author: string;
  metadata: Record<string, unknown>;
}
const builtIns: Record<AssetKind, BuiltIn[]> = {
  scenes: [{
    id: 'city-buildings', name: '城市建築（可編輯部件）', path: 'assets/city/buildings.glb',
    credits: 'assets/city/ATTRIBUTION.md', license: 'CC0-1.0', author: '3D Character Walk Viewer project',
    metadata: { metersPerUnit: 1, spawn: [0, 0, 0], collisionProxies: [], capabilities: ['editable-components'] },
  }],
  characters: Object.entries(assetCatalog).map(([id, asset]) => ({
    id, name: asset.label, path: asset.url.slice(1), credits: 'assets/characters/ATTRIBUTION.md', license: 'CC0-1.0', author: 'Quaternius',
    metadata: { rig: 'quaternius', height: asset.height, eyeHeight: asset.eyeHeight, footOffset: 0, clips: asset.clips },
  })),
  accessories: [
    { id: 'moss-patrol-head', name: '苔綠林巡頭件', headVariant: 'moss-patrol', rig: 'elf', mount: 'Mount · Head' },
    { id: 'moon-court-head', name: '墨青月庭頭件', headVariant: 'moon-court', rig: 'elf', mount: 'Mount · Head' },
    { id: 'workshop-head', name: '琥珀工坊頭件', headVariant: 'workshop-gear', rig: 'stick-figure', mount: 'head' },
  ].map(({ rig, mount, ...item }) => ({
    ...item, author: '3D Character Walk Viewer contributors',
    credits: 'assets/dressing-room/HEADPIECE-LICENSE.md', license: 'MIT' as const,
    path: 'assets/dressing-room/' + (rig === 'elf' ? 'elf-wardrobe.glb' : 'workshop-wardrobe.glb'),
    metadata: { type: 'wearable', mount, compatibleRigs: [rig], position: [0, 0, 0], rotation: [0, 0, 0] },
  })),
};

type Input = HTMLInputElement | HTMLSelectElement;
type Assets = Awaited<ReturnType<typeof readPackage>>;

function renderFields(container: HTMLElement, fields: Field[]): Map<string, Input> {
  const controls = new Map<string, Input>();
  container.replaceChildren();
  for (const field of fields) {
    const label = document.createElement('label');
    label.textContent = field.label + ' ';
    let control: Input;
    if (field.type === 'choice') {
      control = document.createElement('select');
      for (const [value, name] of field.options ?? []) control.add(new Option(name, value));
    } else {
      control = document.createElement('input');
      control.type = field.type === 'boolean' ? 'checkbox' : field.type === 'number' ? 'number' : 'text';
      if (field.type === 'number') control.step = 'any';
      if (field.type === 'id') {
        control.pattern = slugPattern;
        control.maxLength = 64;
      }
      control.value = String(field.value ?? '');
    }
    control.required = field.required ?? false;
    controls.set(field.key, control);
    label.append(control);
    container.append(label);
  }
  return controls;
}

function setValue(control: Input, value: unknown): void {
  if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = value === true;
  else if (Array.isArray(value)) control.value = value.join(', ');
  else if (typeof value === 'string' || typeof value === 'number') control.value = String(value);
}

function readPath(object: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) =>
    value !== null && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, object);
}

export function bindAssetTransfer(root: HTMLElement, signal: AbortSignal): void {
  if (signal.aborted) return;
  const find = <T extends HTMLElement>(key: string) => root.querySelector<T>('[data-asset-' + key + ']')!;
  const kind = find<HTMLSelectElement>('kind');
  const builtIn = find<HTMLSelectElement>('built-in');
  const load = find<HTMLButtonElement>('load');
  const file = find<HTMLInputElement>('file');
  const importMode = find<HTMLSelectElement>('import-mode');
  const status = find<HTMLElement>('status');
  const model = find<HTMLElement>('model');
  const form = find<HTMLFormElement>('form');
  const preview = find<HTMLButtonElement>('preview');
  const exportButton = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const dialog = find<HTMLDialogElement>('dialog');
  const angle = find<HTMLInputElement>('angle');
  const common = renderFields(find('common'), commonFields);
  let parameters = new Map<string, Input>();
  let asset: Assets | undefined;
  let request = 0;
  let previewRequest = 0;
  let stopPreview: (() => void) | undefined;

  const category = () => kind.value as AssetKind;
  const note = (message: string) => { status.textContent = message; };
  const error = (cause: unknown) => note(cause instanceof Error ? cause.message : String(cause));
  const text = (controls: Map<string, Input>, key: string) => controls.get(key)!.value.trim();
  const list = (controls: Map<string, Input>, key: string): string[] => {
    const current = controls.get(key)!.value;
    const prior = readPath(controls === common ? asset?.manifest : asset?.manifest.metadata, key);
    if (Array.isArray(prior) && current === prior.join(', ')) return prior;
    return current.split(',').map(value => value.trim()).filter(Boolean);
  };
  const number = (key: string) => (parameters.get(key) as HTMLInputElement).valueAsNumber;
  const vector = (key: string) => axes.map((_, index) => number(key + '.' + index));
  const refresh = () => {
    preview.disabled = exportButton.disabled = !asset;
    importMode.options[1]!.disabled = !asset;
    if (!asset) importMode.value = 'new';
    model.textContent = asset ? '主模型：' + asset.manifest.files.find(entry => entry.role === 'glb')?.name : '請選擇素材。';
  };
  function syncAccessoryType(): void {
    if (category() !== 'accessories') return;
    const wearable = text(parameters, 'type') === 'wearable';
    for (const key of ['mount', 'compatibleRigs']) {
      parameters.get(key)!.closest('label')!.hidden = !wearable;
      parameters.get(key)!.required = wearable;
    }
  }
  function configure(): void {
    find('legend').textContent = labels[category()] + '參數';
    parameters = renderFields(find('parameters'), fieldsByKind[category()]);
    parameters.get('type')?.addEventListener('change', syncAccessoryType);
    syncAccessoryType();
    builtIn.replaceChildren(...builtIns[category()].map(item => new Option(item.name, item.id)));
    const hasBuiltIns = builtIn.options.length > 0;
    load.hidden = builtIn.closest('label')!.hidden = !hasBuiltIns;
    if (category() === 'characters') {
      const selection = document.querySelector<HTMLSelectElement>('select#character')?.value;
      if (selection) builtIn.value = selection;
    }
  }
  function adopt(next: Assets, message: string): void {
    if (dialog.open && next.model !== asset?.model) dialog.close();
    asset = next;
    kind.value = next.manifest.kind;
    configure();
    if (Array.from(builtIn.options).some(option => option.value === next.manifest.id)) builtIn.value = next.manifest.id;
    for (const [key, input] of common) setValue(input, readPath(next.manifest, key) ?? '');
    for (const [key, input] of parameters) setValue(input, readPath(next.manifest.metadata, key) ?? input.value);
    syncAccessoryType();
    refresh();
    note(message);
  }
  function draft(id: string, name: string): AssetManifest {
    return {
      schemaVersion: 1, kind: category(), id, name, version: 'v1', parent: null, dependencies: [],
      tags: [], changes: [], files: [], metadata: {},
      source: { version: '', author: '', license: '', location: '', licenseVerified: false },
    };
  }
  async function builtInBytes(path: string): Promise<Uint8Array<ArrayBuffer>> {
    const response = await fetch(import.meta.env.BASE_URL + path, { signal });
    if (!response.ok) throw new Error('無法讀取內建素材：' + path);
    return new Uint8Array(await response.arrayBuffer());
  }
  async function loadSelection(): Promise<void> {
    const token = ++request;
    const item = builtIns[category()].find(({ id }) => id === builtIn.value);
    if (!item) return;
    note('讀取內建素材中…');
    try {
      const manifest = draft(item.id, item.name);
      const [sourceModel, credits] = await Promise.all([builtInBytes(item.path), builtInBytes(item.credits)]);
      verifyGlb(sourceModel);
      const bytes = item.headVariant
        ? await (await import('./DressingAssetExport.ts')).exportDressingHead(sourceModel, item.headVariant)
        : sourceModel;
      if (item.headVariant) verifyGlb(bytes);
      manifest.metadata = item.metadata;
      manifest.source = { version: 'viewer-built-in-v1', author: item.author,
        license: item.license, location: item.credits, licenseVerified: true };
      manifest.files = [{ name: 'model.glb', role: 'glb', sha256: await sha256(bytes) }];
      const licenseFile = item.license === 'MIT' ? 'headpiece-license.md' : 'attribution.md';
      const contents: Assets['contents'] = { 'model.glb': bytes, [licenseFile]: credits };
      manifest.files.push({ name: licenseFile, role: 'license', sha256: await sha256(credits) });
      if (token === request) adopt({ manifest, contents, model: bytes }, '已載入內建素材，可預覽或匯出。');
    } catch (cause) {
      if (token === request) error(cause);
    }
  }
  async function importSelection(selected: File): Promise<void> {
    const token = ++request;
    const asRevision = importMode.value === 'revision';
    note('驗證素材中…');
    try {
      if (selected.name.toLowerCase().endsWith('.zip')) {
        const next = await readPackage(selected);
        if (token === request) adopt(next, '封裝與雜湊已驗證。可預覽或匯出。');
        return;
      }
      if (!selected.name.toLowerCase().endsWith('.glb') || selected.size > packageLimit) throw new Error('請選擇 128 MiB 以內的 GLB 或 ZIP。');
      const manifest = draft('', selected.name.slice(0, -4));
      const bytes = new Uint8Array(await selected.arrayBuffer());
      verifyGlb(bytes);
      const hash = await sha256(bytes);
      manifest.files = [{ name: 'model.glb', role: 'glb', sha256: hash }];
      if (token !== request) return;
      if (asRevision && asset?.manifest.kind === manifest.kind) {
        // A Blender round trip retains the original source and dependencies.
        const original = asset.manifest;
        const previous = asset;
        const files = original.files
          .filter(entry => entry.role !== 'blend' && entry.role !== 'preview')
          .map(entry => entry.role === 'glb' ? { ...entry, sha256: hash } : entry);
        const contents = Object.fromEntries(files.map(entry =>
          [entry.name, entry.role === 'glb' ? bytes : previous.contents[entry.name]]));
        const source = { ...original.source, licenseVerified: false };
        adopt({ manifest: { ...original, version: '', parent: original.version || original.parent, source, files }, contents, model: bytes },
          '已載入 Blender 更新模型。請輸入新版本並重新核對授權。舊版 Blender 原始檔和預覽圖未沿用。');
      } else {
        adopt({ manifest, contents: { 'model.glb': bytes }, model: bytes }, 'GLB 已驗證。請補填參數和來源授權。');
      }
    } catch (cause) {
      if (token === request) error(cause);
    }
  }
  function metadata(): Record<string, unknown> {
    const existing = asset?.manifest.metadata ?? {};
    if (category() === 'scenes') return {
      ...existing, metersPerUnit: number('metersPerUnit'), spawn: vector('spawn'),
      collisionProxies: list(parameters, 'collisionProxies'), capabilities: list(parameters, 'capabilities'),
    };
    if (category() === 'characters') {
      const clips = { ...(existing.clips as Record<string, string> | undefined) };
      for (const action of Object.keys(motionNames)) {
        const name = text(parameters, 'clips.' + action);
        if (name) clips[action] = name;
        else delete clips[action];
      }
      return { ...existing, rig: text(parameters, 'rig'), height: number('height'),
        eyeHeight: number('eyeHeight'), footOffset: number('footOffset'), clips };
    }
    const type = text(parameters, 'type');
    return { ...existing, type, mount: type === 'wearable' ? text(parameters, 'mount') : (existing.mount ?? ''),
      compatibleRigs: type === 'wearable' ? list(parameters, 'compatibleRigs') : (existing.compatibleRigs ?? []),
      position: vector('position'), rotation: vector('rotation') };
  }
  async function exportSelection(): Promise<void> {
    const current = asset;
    if (!current) return;
    const token = ++request;
    const manifest: AssetManifest = {
      ...current.manifest, id: text(common, 'id'), name: text(common, 'name'), version: text(common, 'version'),
      parent: text(common, 'parent') || null, tags: list(common, 'tags'), changes: list(common, 'changes'),
      source: { version: text(common, 'source.version'), author: text(common, 'source.author'),
        location: text(common, 'source.location'), license: text(common, 'source.license'),
        licenseVerified: (common.get('source.licenseVerified') as HTMLInputElement).checked },
      metadata: metadata(),
    };
    try {
      note('準備 ZIP 中…');
      const blob = await writePackage(manifest, current.contents);
      if (token !== request) return;
      asset = { ...current, manifest };
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = manifest.id + '-' + manifest.version + '.zip';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      note('已匯出 ZIP。解壓後可用 Blender 開啟 GLB，或交由本機素材庫工具入庫。');
    } catch (cause) {
      if (token === request) error(cause);
    }
  }
  const clearPreview = () => {
    previewRequest++;
    stopPreview?.();
    stopPreview = undefined;
  };
  signal.addEventListener('abort', () => {
    request++;
    clearPreview();
    if (dialog.open) dialog.close();
  }, { once: true });
  kind.addEventListener('change', () => {
    request++;
    asset = undefined;
    form.reset();
    configure();
    refresh();
    note('');
  }, { signal });
  load.addEventListener('click', () => { void loadSelection(); }, { signal });
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected) void importSelection(selected);
  }, { signal });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void exportSelection();
  }, { signal });
  preview.addEventListener('click', async () => {
    if (!asset || dialog.open) return;
    const current = asset;
    const token = ++previewRequest;
    const isCurrent = () => dialog.open && token === previewRequest && current.model === asset?.model;
    stopPreview?.();
    stopPreview = undefined;
    dialog.showModal();
    note('解碼預覽中…');
    try {
      const { showAssetPreview } = await import('./AssetPreview.ts');
      if (!isCurrent()) return;
      const cleanup = await showAssetPreview(find('canvas'), angle, current.model, isCurrent);
      if (isCurrent()) {
        stopPreview = cleanup;
        note('模型預覽已載入。');
      } else cleanup();
    } catch (cause) {
      if (!isCurrent()) return;
      dialog.close();
      error(cause);
    }
  }, { signal });
  find('close').addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearPreview();
  }, { signal });
  configure();
  refresh();
}
