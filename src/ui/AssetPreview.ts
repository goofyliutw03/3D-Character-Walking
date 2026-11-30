import { Box3, HemisphereLight, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '../character/RiggedCharacter.ts';

export async function showAssetPreview(
  host: HTMLElement, angle: HTMLInputElement, bytes: Uint8Array<ArrayBuffer>, isCurrent: () => boolean,
): Promise<() => void> {
  const { scene: model } = await new GLTFLoader().parseAsync(bytes.slice().buffer, '');
  if (!isCurrent()) {
    disposeModel(model);
    return () => {};
  }
  const scene = new Scene();
  scene.add(model, new HemisphereLight('#fff9ef', '#a8b4ca', 3));
  const camera = new PerspectiveCamera(42, 1, 0.01, 100);
  let renderer: WebGLRenderer | undefined;
  let resize: ResizeObserver | undefined;
  function render(): void {
    if (!renderer) return;
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    const radians = Number(angle.value) * Math.PI / 180;
    camera.position.set(Math.sin(radians) * 3.8, 1.5, Math.cos(radians) * 3.8);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  const dispose = () => {
    resize?.disconnect();
    angle.removeEventListener('input', render);
    disposeModel(model);
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
  };
  try {
    const sphere = new Box3().setFromObject(model).getBoundingSphere(new Sphere());
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0 || !sphere.center.toArray().every(Number.isFinite)) {
      throw new Error('GLB 沒有可預覽的可見幾何。');
    }
    const scale = 1 / sphere.radius;
    model.position.copy(new Vector3().copy(sphere.center).multiplyScalar(-scale));
    model.scale.setScalar(scale);
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(renderer.domElement);
    resize = new ResizeObserver(render);
    resize.observe(host);
    angle.addEventListener('input', render);
    render();
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
