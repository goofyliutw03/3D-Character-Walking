import {
  AnimationMixer, BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, LoopOnce,
  LoopRepeat, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type AnimationAction, type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '../character/RiggedCharacter.ts';
import { sceneControlPolicy } from './SceneControlPolicy.ts';
import { dressingDyes, type DressingDye, type DyeChannel } from './DressingDyes.ts';
import { captureDressingPiece, dressingPieceSlots, mountDressingPiece, type DressingPieceSlot } from './DressingPieces.ts';
import type { Environment } from './SceneSwitch';

export const dressingOutfits = ['moss-patrol', 'moon-court'] as const;
export const dressingMotions = ['Walk', 'Run', 'Jump', 'Combat Roll', 'Breaststroke', 'Freestyle', 'Butterfly', 'Archery Tableau', 'Backflip'] as const;
export type DressingCharacter = 'elf' | 'stick-figure';
export type DressingOutfit = typeof dressingOutfits[number] | 'workshop-gear';
const stickSlots = ['head', 'torso', 'wrists', 'shins'] as const;
const elfSlots = ['head', 'torso', 'panels', 'trousers', 'boots', 'wrists', 'props'] as const;
type DressingAsset = 'elf-wardrobe' | 'workshop-wardrobe' | `elf-patrol-${DressingPieceSlot}`;
type DressingSlot = typeof stickSlots[number] | typeof elfSlots[number];
const outfitsByCharacter: Record<DressingCharacter, readonly DressingOutfit[]> = {
  elf: dressingOutfits,
  'stick-figure': ['workshop-gear'],
};
export type DressingMotion = typeof dressingMotions[number];
export type EquipmentSlot = Exclude<DressingSlot, 'wrists' | 'props'> | 'left-wrist' | 'right-wrist' | 'bow' | 'back';
export type DressingView = 'full' | 'head' | 'wrists' | 'boots' | 'back';
interface Look {
  parts: Partial<Record<EquipmentSlot, DressingOutfit | null>>;
  dyes: Record<string, Partial<Record<DyeChannel, DressingDye>>>;
}
const storageKey = 'walk-studio.dressing-room.v2';
const channels: readonly DyeChannel[] = ['cloth', 'leather', 'metal'];
const views: Record<DressingView, readonly [number, number, number]> = {
  full: [1.12, 4.2, .33], head: [1.62, .98, .12], wrists: [1.00, 2.2, 0],
  boots: [.30, 1.65, .28], back: [1.12, 4.2, Math.PI],
};
function equipmentSlot(slot: DressingSlot, object: Object3D, prop?: AccessoryPart['prop']): EquipmentSlot {
  if (prop) return 'bow';
  if (slot === 'wrists') return /[ _]L(?:\d+)?$/.test(object.name) ? 'left-wrist' : 'right-wrist';
  return slot === 'props' || (slot === 'torso' && /Backpack$/.test(object.name)) ? 'back' : slot;
}
function dyeChannel(material: MeshStandardMaterial): DyeChannel | undefined {
  if (/leather/i.test(material.name)) return 'leather';
  if (/linen|wool|midnight teal/i.test(material.name)) return 'cloth';
  if (/silver|brass|steel|enamel|visor/i.test(material.name)) return 'metal';
}
interface AccessoryPart {
  object: Object3D;
  slot: DressingSlot;
  variant: DressingOutfit;
  equipment: EquipmentSlot;
  dyes: { material: MeshStandardMaterial; original: Color; channel: DyeChannel }[];
  prop?: 'held' | 'stowed';
}
interface IndependentPiece {
  phase: 'bundled' | 'loading' | 'independent' | 'error';
  mount?: ReturnType<typeof mountDressingPiece>;
  parts?: AccessoryPart[];
}
const loops = new Set<DressingMotion>(['Walk', 'Run', 'Breaststroke', 'Freestyle', 'Butterfly']);

export class DressingRoomPreview {
  readonly verticalFov = 36;
  readonly camera = new PerspectiveCamera(this.verticalFov, 1, .1, 25);
  character: DressingCharacter = 'elf';
  get outfits(): readonly DressingOutfit[] { return outfitsByCharacter[this.character]; }
  get slots(): readonly DressingSlot[] { return this.character === 'elf' ? elfSlots : stickSlots; }
  get equipmentSlots(): readonly EquipmentSlot[] {
    const shared = ['left-wrist', 'right-wrist', 'bow', 'back'] as const;
    return this.character === 'elf' ? ['head', 'torso', 'panels', 'trousers', 'boots', ...shared]
      : ['head', 'torso', 'shins', ...shared];
  }
  private readonly applied = new Map<DressingCharacter, Look>();
  private draft?: Look;
  private helmetHidden = false;
  private readonly pieces = new Map<DressingPieceSlot, IndependentPiece>();
  private angle = 0;
  private zoom = 1;
  view: DressingView = 'full';
  readonly motions = dressingMotions;
  outfit: DressingOutfit = 'moss-patrol';
  phase: 'loading' | 'error' | 'ready' = 'loading';
  motion: DressingMotion | null = null;
  onChange?: () => void;
  private model?: {
    asset: GLTF; mixer: AnimationMixer; actions: Map<string, AnimationAction>;
    character: DressingCharacter; equipment: AccessoryPart[];
    hair: Object3D[];
    pieceReferences: Map<DressingPieceSlot, ReturnType<typeof captureDressingPiece>[]>;
  };
  private rest?: () => void;
  private request = 0;
  private finished = false;
  private held = false;
  private disposed = false;

  constructor(private readonly parent: Group,
    private readonly load = (asset: DressingAsset) => new GLTFLoader().loadAsync(
      import.meta.env.BASE_URL + 'assets/dressing-room/' + asset + '.glb'),
    private readonly backdrop?: Group) {
    this.setView('full');
  }

  setView(view: DressingView): void {
    this.view = view;
    this.angle = 0;
    this.zoom = 1;
    this.updateCamera();
    this.onChange?.();
  }

  adjustView(angle: number, zoom: number): void {
    this.angle += angle;
    this.zoom = Math.min(1.65, Math.max(.62, this.zoom * zoom));
    this.updateCamera();
  }

  private updateCamera(): void {
    const [height, distance, azimuth] = views[this.view];
    const radius = distance / this.zoom;
    this.camera.position.set(Math.sin(azimuth + this.angle) * radius,
      height + (this.view === 'full' || this.view === 'back' ? .67 : .12),
      Math.cos(azimuth + this.angle) * radius);
    this.camera.lookAt(0, height, 0);
    if (this.backdrop) this.backdrop.visible = this.camera.position.z > -1.15;
  }

  get tryingOn(): boolean { return !!this.draft; }
  get headHidden(): boolean { return this.helmetHidden; }
  piecePhase(slot: DressingPieceSlot): IndependentPiece['phase'] {
    return this.pieces.get(slot)?.phase ?? 'bundled';
  }

  async setIndependentPiece(slot: DressingPieceSlot, enabled: boolean): Promise<void> {
    const model = this.model;
    if (this.disposed || this.phase !== 'ready' || model?.character !== 'elf' ||
        this.character !== 'elf' || !dressingPieceSlots.includes(slot)) return;
    const previous = this.pieces.get(slot);
    if (!enabled) {
      this.pieces.delete(slot);
      previous?.mount?.dispose();
      this.refreshLook();
      return;
    }
    if (previous?.mount) return;
    const piece: IndependentPiece = { phase: 'loading' };
    this.pieces.set(slot, piece);
    this.onChange?.();
    const isCurrent = () => this.pieces.get(slot) === piece && this.model === model && this.character === 'elf';
    let asset: GLTF | undefined;
    try {
      asset = await this.load(`elf-patrol-${slot}`);
      if (!isCurrent()) {
        disposeModel(asset.scene);
        return;
      }
      piece.mount = mountDressingPiece(asset, this.equipmentId(slot, 'moss-patrol'), model.pieceReferences.get(slot) ?? []);
      piece.parts = [...piece.mount.replacement.values()].map(object => {
        const dyes: AccessoryPart['dyes'] = [];
        for (const material of [object.material].flat()) {
          if (!(material instanceof MeshStandardMaterial)) continue;
          const channel = dyeChannel(material);
          if (channel) dyes.push({ material, original: material.color.clone(), channel });
        }
        return { object, slot, equipment: slot, variant: 'moss-patrol', dyes };
      });
      piece.phase = 'independent';
    } catch {
      if (piece.mount) piece.mount.dispose();
      else if (asset) disposeModel(asset.scene);
      if (!isCurrent()) return;
      piece.mount = undefined;
      piece.parts = undefined;
      piece.phase = 'error';
    }
    this.refreshLook();
  }

  equipmentId(slot: EquipmentSlot, variant: DressingOutfit): string { return variant + '/' + slot; }
  equipmentSelection(slot: EquipmentSlot): DressingOutfit | null {
    const choices = (this.draft ?? this.applied.get(this.character))?.parts;
    return choices && slot in choices ? choices[slot] ?? null : this.outfit;
  }

  private legacySlot(slot: EquipmentSlot): DressingSlot {
    return slot === 'left-wrist' || slot === 'right-wrist' ? 'wrists'
      : slot === 'bow' || slot === 'back' ? this.character === 'elf' ? 'props' : 'torso' : slot;
  }

  tryEquipment(slot: EquipmentSlot, variant: DressingOutfit | null): void {
    if (this.phase !== 'ready' || !this.equipmentSlots.includes(slot) ||
      (variant !== null && !this.outfits.includes(variant))) return;
    this.editLook().parts[slot] = variant;
    this.refreshLook();
  }

  tryOutfit(variant: DressingOutfit): void {
    if (this.phase !== 'ready' || !this.outfits.includes(variant)) return;
    this.draft = { parts: Object.fromEntries(this.equipmentSlots.map(slot => [slot, variant])), dyes: {} };
    this.refreshLook();
  }

  private editLook(): Look {
    if (!this.draft) this.draft = {
      parts: Object.fromEntries(this.equipmentSlots.map(slot => [slot, this.equipmentSelection(slot)])),
      dyes: structuredClone(this.applied.get(this.character)?.dyes ?? {}),
    };
    return this.draft;
  }

  applyLook(): void {
    if (!this.draft) return;
    this.applied.set(this.character, this.draft);
    this.cancelLook();
  }

  cancelLook(): void {
    this.draft = undefined;
    this.refreshLook();
  }

  toggleHelmet(): void {
    if (this.phase !== 'ready') return;
    this.helmetHidden = !this.helmetHidden;
    this.refreshLook();
  }

  dyeChannels(slot: EquipmentSlot): readonly DyeChannel[] {
    const variant = this.equipmentSelection(slot);
    return channels.filter(channel => this.model?.equipment.some(part =>
      part.equipment === slot && part.variant === variant && part.dyes.some(entry => entry.channel === channel)));
  }

  dyeSelection(slot: EquipmentSlot, channel: DyeChannel): DressingDye | undefined {
    const variant = this.equipmentSelection(slot);
    return variant ? (this.draft ?? this.applied.get(this.character))?.dyes[this.equipmentId(slot, variant)]?.[channel] : undefined;
  }

  tryDye(slot: EquipmentSlot, channel: DyeChannel, dye?: DressingDye): void {
    const variant = this.equipmentSelection(slot);
    if (this.phase !== 'ready' || !variant || !this.dyeChannels(slot).includes(channel) ||
      (dye !== undefined && !dressingDyes.includes(dye))) return;
    const colors = this.editLook().dyes[this.equipmentId(slot, variant)] ??= {};
    if (dye === undefined) delete colors[channel];
    else colors[channel] = dye;
    this.refreshLook();
  }

  hasSavedLook(index: 1 | 2): boolean {
    return this.readSavedLook(index) !== undefined;
  }

  private readSavedLook(index: 1 | 2): Partial<Look> | undefined {
    try {
      const data: unknown = JSON.parse(globalThis.localStorage.getItem(this.lookKey(index)) ?? 'null');
      if (data && typeof data === 'object' && 'parts' in data &&
        data.parts && typeof data.parts === 'object' && !Array.isArray(data.parts)) return data as Partial<Look>;
    } catch { /* A missing, inaccessible or malformed entry is unavailable. */ }
  }

  private lookKey(index: 1 | 2): string {
    return storageKey + '/' + this.character + '/' + index;
  }

  saveLook(index: 1 | 2): boolean {
    if (this.phase !== 'ready' || this.draft) return false;
    const next: Look = {
      parts: Object.fromEntries(this.equipmentSlots.map(slot => [slot, this.equipmentSelection(slot)])),
      dyes: this.applied.get(this.character)?.dyes ?? {},
    };
    try {
      globalThis.localStorage.setItem(this.lookKey(index), JSON.stringify(next));
    } catch { return false; }
    this.onChange?.();
    return true;
  }

  loadLook(index: 1 | 2): boolean {
    const value = this.readSavedLook(index);
    if (this.phase !== 'ready' || !value?.parts) return false;
    const next: Look = { parts: {}, dyes: {} };
    for (const slot of this.equipmentSlots) {
      const variant = value.parts[slot];
      if (variant === null || (variant && this.outfits.includes(variant))) next.parts[slot] = variant;
      for (const outfit of this.outfits) {
        const id = this.equipmentId(slot, outfit);
        const colors = value.dyes?.[id];
        for (const channel of channels) {
          const color = colors?.[channel];
          if (color && dressingDyes.includes(color)) (next.dyes[id] ??= {})[channel] = color;
        }
      }
    }
    this.applied.set(this.character, next);
    this.cancelLook();
    return true;
  }

  private refreshLook(): void {
    this.setHeld(this.held);
    this.onChange?.();
  }

  async selectCharacter(character: DressingCharacter): Promise<void> {
    if (this.disposed || (character !== 'elf' && character !== 'stick-figure') || character === this.character) return;
    this.releasePieces();
    this.character = character;
    this.helmetHidden = false;
    await this.select(this.outfits[0]!, true);
  }

  slotSelection(slot: DressingSlot): DressingOutfit | null {
    const actual = this.equipmentSlots.find(value => this.legacySlot(value) === slot);
    return actual ? this.equipmentSelection(actual) : this.outfit;
  }

  get preset(): DressingOutfit | 'custom' {
    return this.outfits.find(variant => this.equipmentSlots.every(slot => this.equipmentSelection(slot) === variant)) ?? 'custom';
  }

  setAccessory(slot: DressingSlot, variant: DressingOutfit | null): boolean {
    if (this.phase !== 'ready' || !this.slots.includes(slot) ||
        (variant !== null && !this.outfits.includes(variant))) return false;
    const applied = this.applied.get(this.character) ?? { parts: {}, dyes: {} };
    this.applied.set(this.character, applied);
    for (const actual of this.equipmentSlots) {
      if (this.legacySlot(actual) !== slot) continue;
      applied.parts[actual] = variant;
      if (this.draft) this.draft.parts[actual] = variant;
    }
    this.refreshLook();
    return true;
  }

  async select(outfit: DressingOutfit, keepApplied = false): Promise<void> {
    if (this.disposed || !this.outfits.includes(outfit)) return;
    this.outfit = outfit;
    this.draft = undefined;
    if (!keepApplied) this.applied.delete(this.character);
    if (this.phase === 'ready' && this.model?.character === this.character) {
      this.setHeld(this.held);
      this.onChange?.();
      return;
    }
    const request = ++this.request;
    this.phase = 'loading';
    if (this.model) this.model.asset.scene.visible = this.model.character === this.character;
    this.stop();
    try {
      const asset = await this.load(this.character === 'elf' ? 'elf-wardrobe' : 'workshop-wardrobe');
      if (this.disposed || request !== this.request) {
        disposeModel(asset.scene);
        return;
      }
      const equipment: AccessoryPart[] = [];
      const hair: Object3D[] = [];
      const tags: unknown[] = [];
      let invalidEquipment = false;
      asset.scene.traverse(object => {
        if (/^Hair[ _]·[ _](Crown|Swept[ _]part)$/.test(object.name)) hair.push(object);
        if (object.userData.dressingRoomCharacter !== undefined) tags.push(object.userData.dressingRoomCharacter);
        const { dressingRoomSlot, dressingRoomVariant, dressingRoomProp } = object.userData;
        if (dressingRoomSlot !== undefined || dressingRoomVariant !== undefined || dressingRoomProp !== undefined) {
          const slot = this.slots.find(value => value === dressingRoomSlot);
          const variant = this.outfits.find(value => value === dressingRoomVariant);
          if (!slot || !variant ||
              (dressingRoomProp !== undefined && dressingRoomProp !== 'held' && dressingRoomProp !== 'stowed')) {
            invalidEquipment = true;
          } else {
            const { dressingRoomEquipment, dressingRoomEquipmentId } = object.userData;
            const declared = dressingRoomEquipment !== undefined || dressingRoomEquipmentId !== undefined;
            const actual = declared ? this.equipmentSlots.find(value => value === dressingRoomEquipment)
              : equipmentSlot(slot, object, dressingRoomProp);
            if (!actual || this.legacySlot(actual) !== slot || !!dressingRoomProp !== (actual === 'bow') ||
              (declared && dressingRoomEquipmentId !== this.equipmentId(actual, variant))) {
              invalidEquipment = true;
            } else equipment.push({ object, slot, variant, prop: dressingRoomProp, equipment: actual, dyes: [] });
          }
        }
        if (object instanceof Mesh) object.frustumCulled = false;
      });
      if (tags.length !== 1 || tags[0] !== this.character || invalidEquipment ||
          !this.outfits.every(variant => this.slots.every(slot => equipment.some(part =>
            part.slot === slot && part.variant === variant))) ||
          !this.outfits.every(variant => this.equipmentSlots.every(slot => equipment.some(part =>
            part.equipment === slot && part.variant === variant))) ||
          !this.outfits.every(variant => (['held', 'stowed'] as const).every(prop =>
            equipment.filter(part => part.variant === variant && part.prop === prop).length === 2)) ||
          !this.motions.every(name => asset.animations.some(clip => clip.name === name && clip.duration > 0))) {
        disposeModel(asset.scene);
        throw Error('Dressing-room asset is missing a motion or compatible accessory');
      }
      this.release();
      const originals = new Set<MeshStandardMaterial>();
      const clones = new Map<string, MeshStandardMaterial>();
      for (const part of equipment) {
        const tintable = (material: MeshStandardMaterial): MeshStandardMaterial => {
          const channel = dyeChannel(material);
          if (!channel) return material;
          const key = this.equipmentId(part.equipment, part.variant) + '/' + material.uuid;
          let clone = clones.get(key);
          if (!clone) {
            clone = material.clone();
            clones.set(key, clone);
            originals.add(material);
          }
          part.dyes.push({ material: clone, original: material.color.clone(), channel });
          return clone;
        };
        part.object.traverse(object => {
          if (!(object instanceof Mesh)) return;
          object.material = Array.isArray(object.material)
            ? object.material.map(tintable) : tintable(object.material);
        });
      }
      asset.scene.traverse(object => {
        if (object instanceof Mesh) {
          for (const material of [object.material].flat()) originals.delete(material);
        }
      });
      for (const material of originals) material.dispose();
      const mixer = new AnimationMixer(asset.scene);
      const actions = new Map(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
      const pieceReferences = new Map(dressingPieceSlots.map(slot => [
        slot, equipment.filter(part => part.equipment === slot && part.variant === 'moss-patrol')
          .map(part => captureDressingPiece(part.object, asset.scene)),
      ]));
      this.model = { asset, mixer, actions, character: this.character, equipment, hair, pieceReferences };
      const transforms: (() => void)[] = [];
      asset.scene.traverse(object => {
        const position = object.position.clone(), quaternion = object.quaternion.clone(), scale = object.scale.clone();
        transforms.push(() => {
          object.position.copy(position); object.quaternion.copy(quaternion); object.scale.copy(scale);
        });
      });
      this.rest = () => transforms.forEach(restore => restore());
      mixer.addEventListener('finished', () => { this.finished = true; });
      this.setHeld(false);
      this.parent.add(asset.scene);
      this.phase = 'ready';
    } catch {
      if (this.disposed || request !== this.request) return;
      this.phase = 'error';
    }
    this.onChange?.();
  }

  play(name: DressingMotion): void {
    if (this.phase !== 'ready' || !this.motions.includes(name)) return;
    this.stop(false);
    this.motion = name;
    if (name === 'Combat Roll') this.setHeld(false);
    const action = this.model!.actions.get(name)!;
    action.setLoop(loops.has(name) ? LoopRepeat : LoopOnce, loops.has(name) ? Infinity : 1);
    action.reset().play();
    this.model!.mixer.update(0);
    this.onChange?.();
  }

  stop(notify = true): void {
    this.motion = null;
    this.finished = false;
    this.model?.mixer.stopAllAction();
    this.rest?.();
    this.setHeld(false);
    if (notify) this.onChange?.();
  }

  update(delta: number): void {
    if (!this.motion || !this.model) return;
    const model = this.model;
    model.mixer.update(delta);
    if (this.finished) {
      this.stop();
      return;
    }
    const archery = this.motion === 'Archery Tableau';
    const action = model.actions.get('Archery Tableau')!;
    const held = archery && action.time >= 5 / 24 && action.time < action.getClip().duration - 4 / 24;
    if (held !== this.held) this.setHeld(held);
  }

  private setHeld(held: boolean): void {
    this.held = held;
    const bundled = this.model?.equipment ?? [];
    const independent = [...this.pieces.values()].flatMap(piece => piece.parts ?? []);
    for (const part of [...bundled, ...independent]) {
      const { object, equipment, variant, prop, dyes } = part;
      const replaced = (equipment === 'torso' || equipment === 'head') && variant === 'moss-patrol' &&
        this.pieces.get(equipment)?.mount && !independent.includes(part);
      object.visible = this.equipmentSelection(equipment) === variant &&
        !replaced &&
        (!this.helmetHidden || equipment !== 'head') &&
        (this.motion !== 'Combat Roll' || equipment !== 'bow' && (equipment !== 'back' || this.character !== 'elf')) &&
        (prop === 'held' ? held : prop === 'stowed' ? !held : true);
      for (const { material, original, channel } of dyes) {
        const color = this.dyeSelection(equipment, channel);
        if (color && this.equipmentSelection(equipment) === variant) material.color.set(color);
        else material.color.copy(original);
      }
    }
    for (const hair of this.model?.hair ?? []) hair.visible = this.helmetHidden || this.equipmentSelection('head') !== 'moss-patrol';
  }
  private releasePieces(): void {
    for (const piece of this.pieces.values()) piece.mount?.dispose();
    this.pieces.clear();
  }

  private release(): void {
    this.releasePieces();
    if (!this.model) return;
    this.model.mixer.stopAllAction();
    this.model.mixer.uncacheRoot(this.model.asset.scene);
    disposeModel(this.model.asset.scene);
    this.model = undefined;
    this.rest = undefined;
  }

  dispose(): void {
    this.disposed = true;
    this.request++;
    this.onChange = undefined;
    this.release();
  }
}

export function createDressingRoom(): Environment {
  const scene = new Scene();
  scene.background = new Color('#263a38');
  const environment = new Group();
  scene.add(environment, new HemisphereLight('#ffeed3', '#7b8e9a', 1.8));
  const key = new DirectionalLight('#ffe2b7', 2.3);
  key.position.set(-3, 5, 4);
  scene.add(key);
  const fill = new DirectionalLight('#bcdfff', 1.0);
  fill.position.set(4, 2, 1);
  scene.add(fill);
  const fixtures = new Group();
  const backdrop = new Group();
  const performer = new Group();
  environment.add(fixtures, performer);
  fixtures.add(backdrop);
  const plaster = new MeshStandardMaterial({ color: '#49615a' });
  const wood = new MeshStandardMaterial({ color: '#65422e' });
  const bronze = new MeshStandardMaterial({ color: '#ad8045', metalness: .45, roughness: .42 });
  const linen = new MeshStandardMaterial({ color: '#a78352' });
  const glass = new MeshStandardMaterial({ color: '#617a81', metalness: .58, roughness: .22 });
  const limestone = new MeshStandardMaterial({ color: '#a69a82', roughness: .96 });
  const box = (material: MeshStandardMaterial, size: [number, number, number], position: [number, number, number], group = backdrop): void => {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.position.set(...position);
    group.add(mesh);
  };
  box(limestone, [8, .1, 8], [0, -.05, 0], fixtures);
  box(plaster, [7, 3, .12], [0, 1.5, -1.38]);
  box(wood, [7, .44, .052], [0, .22, -1.30]);
  box(bronze, [7, .042, .059], [0, .44, -1.26]);
  for (const x of [-2.65, -1.55, -.55, .55, 1.55, 2.65]) box(wood, [.038, 2.3, .055], [x, 1.67, -1.29]);
  box(bronze, [.78, 1.65, .08], [-1.11, 1.52, -1.27]);
  box(glass, [.71, 1.57, .03], [-1.11, 1.52, -1.22]);
  box(linen, [1, .10, .37], [1.15, .47, -.81]);
  box(wood, [1.03, .09, .39], [1.15, .395, -.81]);
  for (const x of [.75, 1.55]) for (const z of [-.69, -.93]) box(wood, [.065, .36, .065], [x, .18, z]);
  const dressingRoom = new DressingRoomPreview(performer, undefined, backdrop);
  void dressingRoom.select('moss-patrol');
  return {
    id: 'dressing-room', scene, environment, dressingRoom, cityFeatures: false,
    spawn: { x: 0, z: 0 },
    controls: sceneControlPolicy('enclosed', { groundNavigation: false, autoRun: false }),
    walkableWorld: { bounds: { minX: -3, maxX: 3, minZ: -1, maxZ: 3 }, obstacles: [], groundHeight: () => 0 },
    dispose() {
      dressingRoom.dispose();
      disposeModel(fixtures);
      scene.clear();
    },
  };
}
