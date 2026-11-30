import { Matrix4, Mesh, SkinnedMesh, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '../character/RiggedCharacter.ts';

export const dressingPieceSlots = ['torso', 'head'] as const;
export type DressingPieceSlot = typeof dressingPieceSlots[number];

const sourceName = (object: Object3D): string => object.userData.name ?? '';
const equalMatrix = (left: Matrix4, right: Matrix4): boolean =>
  left.elements.every((value, index) => Math.abs(value - right.elements[index]!) < 1e-5);

function restPath(object: Object3D, scene: Object3D) {
  const path = [];
  for (let node: Object3D | null = object; node && node !== scene; node = node.parent) {
    node.updateMatrix();
    path.push({ name: sourceName(node), local: node.matrix.clone() });
  }
  return path;
}

function matchesPath(object: Object3D, scene: Object3D, expected: ReturnType<typeof restPath>): boolean {
  const actual = restPath(object, scene);
  return actual.length === expected.length &&
    actual.every(({ name, local }, i) => name === expected[i]!.name && equalMatrix(local, expected[i]!.local));
}

export function captureDressingPiece(object: Object3D, scene: Object3D) {
  const joints = object instanceof SkinnedMesh ? object.skeleton.bones.map(bone => restPath(bone, scene)) : [];
  const ids = new Set(joints.map(path => path[0]?.name));
  return { object, path: restPath(object, scene), joints, uniqueJoints: ids.size === joints.length && !ids.has('') };
}

type Reference = ReturnType<typeof captureDressingPiece>;

export function mountDressingPiece(asset: GLTF, id: string, references: readonly Reference[]) {
  const replacement = new Map<Reference, Mesh>();
  asset.scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const reference = references.find(value => sourceName(value.object) === sourceName(object));
    if (!reference || replacement.has(reference) || !object.parent ||
        object.userData.dressingRoomEquipmentId !== id || !matchesPath(object, asset.scene, reference.path)) {
      throw Error('Incompatible equipment or attachment path');
    }
    const bundled = reference.object;
    if (object instanceof SkinnedMesh && bundled instanceof SkinnedMesh) {
      const source = object.skeleton;
      const target = bundled.skeleton;
      if (!reference.uniqueJoints || source.bones.length !== reference.joints.length ||
          !source.bones.every((bone, i) => matchesPath(bone, asset.scene, reference.joints[i]!)) ||
          source.boneInverses.length !== target.boneInverses.length ||
          !source.boneInverses.every((inverse, i) => equalMatrix(inverse, target.boneInverses[i]!)) ||
          !equalMatrix(object.bindMatrix, bundled.bindMatrix) || object.bindMode !== bundled.bindMode) {
        throw Error('Incompatible equipment skeleton or inverse bind');
      }
    } else if (object instanceof SkinnedMesh || !(bundled instanceof Mesh) || bundled instanceof SkinnedMesh) {
      throw Error('Incompatible equipment mesh type');
    }
    replacement.set(reference, object);
  });
  if (!references.length || replacement.size !== references.length || asset.animations.length) {
    throw Error('Incomplete independent equipment');
  }

  const restore: (() => void)[] = [];
  for (const [reference, mesh] of replacement) {
    const parent = mesh.parent!;
    if (mesh instanceof SkinnedMesh && reference.object instanceof SkinnedMesh) {
      const owned = mesh.skeleton;
      mesh.skeleton = reference.object.skeleton;
      restore.push(() => { mesh.skeleton = owned; });
    }
    mesh.frustumCulled = false;
    reference.object.parent!.add(mesh);
    restore.push(() => parent.add(mesh));
  }
  return {
    replacement,
    dispose() {
      for (const undo of restore) undo();
      disposeModel(asset.scene);
    },
  };
}
