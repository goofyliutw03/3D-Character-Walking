import * as THREE from 'three';
import type { PulseModule } from './Mission';

const tints = { standard: 0xc5f8ff, rapid: 0x62ffe1, heavy: 0xffb45e };
type Profile = PulseModule | 'standard';

export function createPulseEmitter(camera: THREE.PerspectiveCamera) {
  const mount = new THREE.Group();
  const body = new THREE.MeshBasicMaterial({ color: 0x263941, depthTest: false, depthWrite: false });
  const glow = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false });
  const profiles = {
    standard: new THREE.Group(),
    rapid: new THREE.Group(),
    heavy: new THREE.Group(),
  };
  const flashTint = new THREE.Color(0xfff2bd);
  const emptyTint = new THREE.Color(0x47555d);
  const readyTint = new THREE.Color();
  const originDepth = { standard: -.64, rapid: -.61, heavy: -.65 };

  function part(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, 0, z);
    mesh.renderOrder = material === glow ? 3 : 2;
    group.add(mesh);
    return mesh;
  }

  part(profiles.standard, new THREE.BoxGeometry(.34, .26, .9), body);
  part(profiles.standard, new THREE.OctahedronGeometry(.16), glow, 0, -.48);
  for (const x of [-.18, .18]) {
    part(profiles.rapid, new THREE.BoxGeometry(.19, .21, 1.05), body, x);
    part(profiles.rapid, new THREE.BoxGeometry(.11, .09, .72), glow, x, -.24).position.y = .12;
  }
  part(profiles.heavy, new THREE.BoxGeometry(.63, .34, .86), body);
  part(profiles.heavy, new THREE.TorusGeometry(.23, .047, 6, 6), glow, 0, -.49);
  part(profiles.heavy, new THREE.IcosahedronGeometry(.13), glow, 0, -.51);
  mount.rotation.set(.46, .25, -.14);
  mount.add(...Object.values(profiles));
  mount.visible = false;
  camera.add(mount);

  return {
    worldOrigin(profile: Profile, result: THREE.Vector3) {
      return mount.localToWorld(result.set(0, 0, originDepth[profile]));
    },
    update(profile: Profile | undefined, charge: number, flash: number) {
      mount.visible = profile !== undefined;
      if (!profile) return;
      for (const key of Object.keys(profiles) as Profile[]) profiles[key].visible = key === profile;
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const halfWidth = halfHeight * camera.aspect;
      const size = Math.min(halfHeight, halfWidth);
      mount.position.set(halfWidth * .65, -halfHeight * .64 - size * .045 * flash, -1);
      mount.scale.setScalar(size * .39);
      readyTint.setHex(tints[profile]);
      glow.color.copy(emptyTint).lerp(readyTint, charge).lerp(flashTint, flash);
    },
  };
}
