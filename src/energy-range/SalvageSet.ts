import * as THREE from 'three';
import { extraction, relay } from './Mission.ts';

export const salvageCover = [
  { x: -2.9, z: 1.55, width: 1.55, depth: 0.65 },
  { x: 4.4, z: -1.15, width: 1.25, depth: 0.65 },
] as const;

export function salvageSet() {
  const group = new THREE.Group();
  const ink = new THREE.LineBasicMaterial({ color: 0x211829 });
  const rust = new THREE.MeshToonMaterial({ color: 0xda6936 });
  const steel = new THREE.MeshToonMaterial({ color: 0x3c5574 });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffba58 });
  const iron = new THREE.MeshToonMaterial({ color: 0x273246 });
  const enamel = new THREE.MeshToonMaterial({ color: 0x557d82 });
  const mint = new THREE.MeshBasicMaterial({ color: 0x65dfbc });
  const cream = new THREE.MeshBasicMaterial({ color: 0xffdfa2 });

  function panel(x: number, y: number, z: number, width: number, height: number, depth: number, material: THREE.Material) {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), ink));
    group.add(mesh);
    return mesh;
  }

  for (const x of [-5, -2.5, 0, 2.5, 5]) {
    panel(x, 1.7, -5.85, 2.3, 3.15, 0.13, x === 0 ? rust : steel);
    panel(x, 3.15, -5.72, 1.8, 0.1, 0.08, amber);
  }
  for (const z of [-4, 0, 4]) {
    panel(-5.83, 1.7, z, 0.16, 3.1, 2.9, rust);
    panel(5.83, 1.7, z, 0.16, 3.1, 2.9, steel);
  }
  for (let x = -0.36; x <= 1.4; x += 0.28) {
    panel(x, 1.87, -1.611, 0.13, 0.46, 0.018, amber).rotation.z = -0.42;
  }
  const solids = [...group.children] as THREE.Mesh[];
  for (const { x, z, width, depth } of salvageCover) {
    solids.push(panel(x, 1.15, z, width, 2.3, depth, rust));
    for (const face of [-1, 1]) {
      for (const offset of [-0.42, 0, 0.42]) {
        panel(x + offset, 1.93, z + face * (depth / 2 + 0.012), 0.17, 0.32, 0.024, amber)
          .rotation.z = -face * 0.5;
      }
    }
  }
  const route = new THREE.MeshBasicMaterial({ color: 0x79ccca });
  for (const x of [-4.45, 2.12]) {
    for (const z of [3.4, 2.3, 1.2, 0.1, -1, -2.1, -3.2, -4.3]) {
      panel(x, 0.013, z, 0.11, 0.01, 0.52, route);
    }
  }
  // Mount scenery against the existing wall and cover silhouettes.
  function sign(label: string, x: number, y: number, z: number, width: number, facing: number, color: string) {
    const canvas = globalThis.document?.createElement('canvas');
    if (!canvas) return;
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#202738';
    context.fillRect(0, 0, 512, 96);
    context.fillStyle = color;
    context.fillRect(12, 12, 8, 72);
    context.font = 'bold 56px "Microsoft JhengHei", sans-serif';
    context.textBaseline = 'middle';
    context.fillText(label, 38, 50, 452);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 96 / 512),
      new THREE.MeshBasicMaterial({ map }));
    plaque.position.set(x, y, z);
    plaque.rotation.y = facing;
    group.add(plaque);
  }

  panel(0, 3.21, 5.78, 3.9, 0.48, 0.19, iron);
  for (const x of [-1.86, 1.86]) {
    panel(x, 1.57, 5.78, 0.22, 3.07, 0.19, rust);
    panel(x, 2.65, 5.66, 0.095, 0.44, 0.026, cream);
  }
  sign('赤鐵回收站', 0, 3.21, 5.676, 2.26, Math.PI, '#ffbd75');

  panel(-2.5, 1.63, -5.72, 2.11, 2.84, 0.22, iron);
  panel(-2.5, 1.32, -5.58, 1.76, 1.78, 0.1, enamel);
  panel(-2.5, 1.27, -5.51, 1.45, 1.16, 0.06, iron);
  for (let y = 0.83; y <= 1.72; y += 0.17) {
    panel(-2.5, y, -5.46, 1.39, 0.065, 0.04, steel);
  }
  sign('回收壓床', -2.5, 2.53, -5.602, 1.66, 0, '#ffbd75');
  for (const x of [-3.42, -1.58]) {
    panel(x, 1.39, -5.55, 0.12, 1.65, 0.13, rust);
    panel(x, 2.28, -5.48, 0.12, 0.13, 0.06, amber);
  }
  for (const { x, z, width, depth } of salvageCover) {
    for (const face of [-1, 1]) {
      const front = z + face * (depth / 2 + 0.012);
      panel(x, 0.85, front, width * 0.86, 0.84, 0.023, iron);
      for (const offset of [-0.3, 0, 0.3]) {
        panel(x + width * offset, 0.85, front + face * 0.015, 0.075, 0.67, 0.016, enamel);
      }
    }
  }

  panel(extraction.x, 2.42, 5.77, 2.25, 0.48, 0.2, iron);
  sign('撤離區', extraction.x, 2.42, 5.663, 1.94, Math.PI, '#65dfbc');
  for (const offset of [-1, 1]) {
    panel(extraction.x + offset, 1.41, 5.79, 0.11, 1.38, 0.16, enamel);
    panel(extraction.x + offset * 0.7, 0.021, extraction.z + 0.67, 0.33, 0.008, 0.075, mint);
  }
  for (const x of [-3.4, 3.4]) {
    for (const z of [-3.5, 0, 3.5]) {
      panel(x, 3.68, z, 1.82, 0.14, 0.3, iron);
      panel(x, 3.594, z, 1.54, 0.025, 0.12, cream);
    }
  }
  const bayLight = new THREE.DirectionalLight(0xffcb98, 0.85);
  bayLight.position.set(-3, 6, 4);
  group.add(bayLight);

  const cache = panel(0, 0.35, 0, 0.37, 0.43, 0.37, new THREE.MeshBasicMaterial({ color: 0xd18aff }));
  const beacon = new THREE.Mesh(new THREE.RingGeometry(0.71, 0.89, 24),
    new THREE.MeshBasicMaterial({ color: 0x54ffcb, side: THREE.DoubleSide }));
  beacon.rotation.x = -Math.PI / 2;
  group.add(beacon);
  const terminal = new THREE.Group();
  terminal.position.set(relay.x, 0, relay.z);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.04, 6), steel);
  pedestal.position.y = 0.52;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.48), rust);
  housing.position.y = 1.13;
  housing.add(new THREE.LineSegments(new THREE.EdgesGeometry(housing.geometry), ink));
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.17, 0.492), amber);
  housing.add(screen);
  const signal = new THREE.Mesh(new THREE.OctahedronGeometry(0.29), amber);
  signal.position.y = 1.35;
  const boundary = new THREE.Mesh(new THREE.RingGeometry(1.13, 1.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xffba58, side: THREE.DoubleSide }));
  boundary.rotation.x = -Math.PI / 2;
  boundary.position.y = 0.026;
  terminal.add(pedestal, housing, signal, boundary);
  group.add(terminal);
  return { group, solids, cache, beacon, terminal };
}
