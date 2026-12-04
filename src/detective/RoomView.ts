import {
  AmbientLight, BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group, Mesh,
  MeshStandardMaterial, OrthographicCamera, Raycaster, Scene, Vector2, WebGLRenderer,
} from 'three';
import type { Evidence, Room } from './DetectiveCase.ts';

export type Action = Evidence | 'door';
export interface Palette { floor: string; wall: string; rug: string }

export class RoomView {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-6, 6, 5, -5, 0.1, 80);
  private readonly renderer: WebGLRenderer;
  private readonly resize: ResizeObserver;
  private readonly raycaster = new Raycaster();
  private room?: Group;
  private marker?: Mesh;
  private lost = false;

  constructor(container: HTMLElement, activate: (action: Action) => void, graphics: (message: string) => void) {
    this.renderer = new WebGLRenderer({ antialias: true });
    const canvas = this.renderer.domElement;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.append(canvas);
    const light = new DirectionalLight(0xffe2b4, 3);
    light.position.set(-3, 8, 4);
    this.scene.add(new AmbientLight(0xbddcf2, 1.8), light);
    this.scene.background = new Color('#222c2d');
    this.camera.position.set(8, 9, 11);
    this.camera.lookAt(0, 0.9, 0);
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.lost = true;
      graphics('3D 畫面暫停，可繼續使用房間按鈕。');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      graphics('');
      this.render();
    });
    canvas.addEventListener('click', event => {
      if (!this.room || this.lost) return;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      this.raycaster.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), this.camera);
      const hit = this.raycaster.intersectObjects(this.room.children, true)
        .find(candidate => candidate.object !== this.marker);
      if (!hit) return;
      const action = hit.object.userData.action as Action | undefined;
      if (action) activate(action);
      if (hit.object.userData.ground && this.marker) {
        this.marker.position.set(hit.point.x, 0.27, hit.point.z);
        this.render();
      }
    });
    this.resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const aspect = width / height;
      const halfHeight = Math.max(5.4, 5.7 / aspect);
      this.camera.left = -halfHeight * aspect;
      this.camera.right = halfHeight * aspect;
      this.camera.top = halfHeight;
      this.camera.bottom = -halfHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      this.render();
    });
    this.resize.observe(container);
  }

  show(room: Room, palette: Palette): void {
    const group = new Group();
    function box(width: number, height: number, depth: number, color: string, x: number, y: number, z: number, action?: Action) {
      const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshStandardMaterial({ color }));
      mesh.position.set(x, y, z);
      if (action) mesh.userData.action = action;
      group.add(mesh);
      return mesh;
    }
    box(8, 0.34, 6, palette.floor, 0, -0.17, 0).userData.ground = true;
    box(7.9, 2.75, 0.22, palette.wall, 0, 1.35, -2.91);
    box(0.22, 2.75, 6, palette.wall, -3.9, 1.35, 0);
    box(4.6, 0.024, 2.25, palette.rug, 0.1, 0.012, 0.9).userData.ground = true;
    box(1.18, 2.15, 0.22, '#65b8b1', 2.65, 1.075, -2.73, 'door');
    box(0.1, 0.1, 0.12, '#f5c26a', 2.28, 1.02, -2.55, 'door');
    box(2.1, 0.84, 1.05, '#513d30', -1.7, 0.42, -1.12);
    box(2.22, 0.1, 1.17, '#9d6758', -1.7, 0.89, -1.12);
    const clue = room === 'archive' ? 'register' : 'receipt';
    box(0.93, 0.13, 0.66, '#ffcc74', -1.65, 1, -1.04, clue);
    box(0.58, 0.015, 0.07, '#94643e', -1.65, 1.073, -1, clue);
    if (room === 'archive') {
      box(1.7, 2, 0.56, '#725c4a', 0.35, 1, -2.55);
      for (const x of [-0.2, 0.27, 0.73]) box(0.28, 0.54, 0.1, '#b67e65', x, 1.42, -2.22);
    } else {
      box(1.48, 1.5, 0.92, '#b68ad0', 1.55, 0.75, -1.21, 'cabinet');
      box(0.28, 0.14, 0.1, '#533e65', 1.55, 0.9, -0.72, 'cabinet');
    }
    const marker = new Mesh(new CylinderGeometry(0.18, 0.24, 0.52, 12), new MeshStandardMaterial({ color: '#fbf0cf' }));
    marker.position.set(1.7, 0.27, 1.35);
    group.add(marker);
    if (this.room) {
      this.room.removeFromParent();
      this.room.traverse(object => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        (object.material as MeshStandardMaterial).dispose();
      });
    }
    this.room = group;
    this.marker = marker;
    this.scene.add(group);
    this.render();
  }

  private render(): void {
    if (!this.lost) this.renderer.render(this.scene, this.camera);
  }
}
