import {
  AnimationMixer, BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, LoopOnce,
  LoopRepeat, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type AnimationAction, type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '../character/RiggedCharacter.ts';
import { sceneControlPolicy } from './SceneControlPolicy.ts';
import type { Environment } from './SceneSwitch';

export const dressingOutfits = ['moss-patrol', 'moon-court'] as const;
export const dressingMotions = ['Walk', 'Run', 'Jump', 'Combat Roll', 'Breaststroke', 'Freestyle', 'Butterfly', 'Archery Tableau', 'Backflip'] as const;
export type DressingCharacter = 'elf' | 'stick-figure';
export type DressingOutfit = typeof dressingOutfits[number] | 'workshop-gear';
const stickSlots = ['head', 'torso', 'wrists', 'shins'] as const;
const elfSlots = ['head', 'torso', 'panels', 'trousers', 'boots', 'wrists', 'props'] as const;
type DressingAsset = 'elf-wardrobe' | 'workshop-wardrobe';
type DressingSlot = typeof stickSlots[number] | typeof elfSlots[number];
const outfitsByCharacter: Record<DressingCharacter, readonly DressingOutfit[]> = {
  elf: dressingOutfits,
  'stick-figure': ['workshop-gear'],
};
export type DressingMotion = typeof dressingMotions[number];
interface AccessoryPart {
  object: Object3D;
  slot: DressingSlot;
  variant: DressingOutfit;
  prop?: 'held' | 'stowed';
}
const loops = new Set<DressingMotion>(['Walk', 'Run', 'Breaststroke', 'Freestyle', 'Butterfly']);

export class DressingRoomPreview {
  readonly verticalFov = 36;
  readonly camera = new PerspectiveCamera(this.verticalFov, 1, .1, 25);
  character: DressingCharacter = 'elf';
  get outfits(): readonly DressingOutfit[] { return outfitsByCharacter[this.character]; }
  get slots(): readonly DressingSlot[] { return this.character === 'elf' ? elfSlots : stickSlots; }
  private readonly selectedParts = new Map<DressingSlot, DressingOutfit | null>();
  readonly motions = dressingMotions;
  outfit: DressingOutfit = 'moss-patrol';
  phase: 'loading' | 'error' | 'ready' = 'loading';
  motion: DressingMotion | null = null;
  onChange?: () => void;
  private model?: {
    asset: GLTF; mixer: AnimationMixer; actions: Map<string, AnimationAction>;
    character: DressingCharacter; equipment: AccessoryPart[];
  };
  private rest?: () => void;
  private request = 0;
  private finished = false;
  private held = false;
  private disposed = false;

  constructor(private readonly parent: Group,
    private readonly load = (asset: DressingAsset) => new GLTFLoader().loadAsync(
      import.meta.env.BASE_URL + 'assets/dressing-room/' + asset + '.glb')) {
    this.camera.position.set(1.8, 1.85, 5.2);
    this.camera.lookAt(0, 1.18, 0);
  }

  async selectCharacter(character: DressingCharacter): Promise<void> {
    if (this.disposed || (character !== 'elf' && character !== 'stick-figure') || character === this.character) return;
    this.character = character;
    await this.select(this.outfits[0]!);
  }

  slotSelection(slot: DressingSlot): DressingOutfit | null {
    return this.selectedParts.has(slot) ? this.selectedParts.get(slot)! : this.outfit;
  }

  get preset(): DressingOutfit | 'custom' {
    return this.outfits.find(variant => this.slots.every(slot => this.slotSelection(slot) === variant)) ?? 'custom';
  }

  setAccessory(slot: DressingSlot, variant: DressingOutfit | null): boolean {
    if (this.phase !== 'ready' || !this.slots.includes(slot) ||
        (variant !== null && !this.outfits.includes(variant))) return false;
    this.selectedParts.set(slot, variant);
    this.setHeld(this.held);
    this.onChange?.();
    return true;
  }

  async select(outfit: DressingOutfit): Promise<void> {
    if (this.disposed || !this.outfits.includes(outfit)) return;
    this.outfit = outfit;
    this.selectedParts.clear();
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
      const tags: unknown[] = [];
      let invalidEquipment = false;
      asset.scene.traverse(object => {
        if (object.userData.dressingRoomCharacter !== undefined) tags.push(object.userData.dressingRoomCharacter);
        const { dressingRoomSlot, dressingRoomVariant, dressingRoomProp } = object.userData;
        if (dressingRoomSlot !== undefined || dressingRoomVariant !== undefined || dressingRoomProp !== undefined) {
          const slot = this.slots.find(value => value === dressingRoomSlot);
          const variant = this.outfits.find(value => value === dressingRoomVariant);
          if (!slot || !variant ||
              (dressingRoomProp !== undefined && dressingRoomProp !== 'held' && dressingRoomProp !== 'stowed')) {
            invalidEquipment = true;
          } else equipment.push({ object, slot, variant, prop: dressingRoomProp });
        }
        if (object instanceof Mesh) object.frustumCulled = false;
      });
      if (tags.length !== 1 || tags[0] !== this.character || invalidEquipment ||
          !this.outfits.every(variant => this.slots.every(slot => equipment.some(part =>
            part.slot === slot && part.variant === variant))) ||
          !this.outfits.every(variant => (['held', 'stowed'] as const).every(prop =>
            equipment.filter(part => part.variant === variant && part.prop === prop).length === 2)) ||
          !this.motions.every(name => asset.animations.some(clip => clip.name === name && clip.duration > 0))) {
        disposeModel(asset.scene);
        throw Error('Dressing-room asset is missing a motion or compatible accessory');
      }
      this.release();
      const mixer = new AnimationMixer(asset.scene);
      const actions = new Map(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
      this.model = { asset, mixer, actions, character: this.character, equipment };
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
    for (const { object, slot, variant, prop } of this.model?.equipment ?? []) {
      object.visible = this.slotSelection(slot) === variant &&
        (this.motion !== 'Combat Roll' || slot !== 'props' && prop !== 'stowed') &&
        (prop === 'held' ? held : prop === 'stowed' ? !held : true);
    }
  }
  private release(): void {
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
  const performer = new Group();
  environment.add(fixtures, performer);
  const plaster = new MeshStandardMaterial({ color: '#49615a' });
  const wood = new MeshStandardMaterial({ color: '#65422e' });
  const bronze = new MeshStandardMaterial({ color: '#ad8045', metalness: .45, roughness: .42 });
  const linen = new MeshStandardMaterial({ color: '#a78352' });
  const glass = new MeshStandardMaterial({ color: '#617a81', metalness: .58, roughness: .22 });
  const limestone = new MeshStandardMaterial({ color: '#a69a82', roughness: .96 });
  const box = (material: MeshStandardMaterial, size: [number, number, number], position: [number, number, number]): void => {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.position.set(...position);
    fixtures.add(mesh);
  };
  box(limestone, [8, .1, 8], [0, -.05, 0]);
  box(plaster, [7, 3, .12], [0, 1.5, -1.38]);
  box(wood, [7, .44, .052], [0, .22, -1.30]);
  box(bronze, [7, .042, .059], [0, .44, -1.26]);
  for (const x of [-2.65, -1.55, -.55, .55, 1.55, 2.65]) box(wood, [.038, 2.3, .055], [x, 1.67, -1.29]);
  box(bronze, [.78, 1.65, .08], [-1.11, 1.52, -1.27]);
  box(glass, [.71, 1.57, .03], [-1.11, 1.52, -1.22]);
  box(linen, [1, .10, .37], [1.15, .47, -.81]);
  box(wood, [1.03, .09, .39], [1.15, .395, -.81]);
  for (const x of [.75, 1.55]) for (const z of [-.69, -.93]) box(wood, [.065, .36, .065], [x, .18, z]);
  const dressingRoom = new DressingRoomPreview(performer);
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
