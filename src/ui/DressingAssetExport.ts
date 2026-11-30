import { Group, Mesh, SkinnedMesh } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '../character/RiggedCharacter.ts';

export async function exportDressingHead(
  wardrobe: Uint8Array<ArrayBuffer>, variant: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const { scene } = await new GLTFLoader().parseAsync(wardrobe.buffer, '');
  try {
    const attachment = new Group();
    attachment.name = 'Accessory mount';
    scene.traverse(node => {
      if (node.userData.dressingRoomSlot !== 'head' || node.userData.dressingRoomVariant !== variant) return;
      if (!(node instanceof Mesh) || node instanceof SkinnedMesh || node.children.length) {
        throw new Error('這件頭部配件需要原骨架才能匯出。');
      }
      // Each configured head preset is authored in its common mount's local frame.
      const part = node.clone();
      part.visible = true;
      attachment.add(part);
    });
    if (!attachment.children.length) throw new Error('找不到頭部配件。');
    const glb = await new GLTFExporter().parseAsync(attachment, { binary: true });
    if (!(glb instanceof ArrayBuffer)) throw new Error('無法產生配件 GLB。');
    return new Uint8Array(glb);
  } finally {
    disposeModel(scene);
  }
}
