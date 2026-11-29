import { BoxGeometry, BufferGeometry, Color, EdgesGeometry, Float32BufferAttribute, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, Points, PointsMaterial, Scene, DirectionalLight } from 'three';
import type { SolidBox } from '../world/CapsuleBox.ts';
import { SpaceWorldQuery, type SpaceData } from '../world/SpaceWorldQuery.ts';
import { sceneControlPolicy } from './SceneControlPolicy.ts';
import type { Environment } from './SceneSwitch.ts';
import { solarPosition, validSolar, type SolarSettings } from './SolarPosition.ts';
import type { TimeOfDay } from './CityScene.ts';

export function createSpace(): Environment {
  const scene = new Scene();
  scene.background = new Color('#080e24');
  const environment = new Group();
  environment.name = 'Bounded space';
  scene.add(environment, new HemisphereLight('#c3e1ff', '#71679e', 1.7));
  const sun = new DirectionalLight('#fff0d7', 2.8);
  let disposed = false;
  let solar: SolarSettings = { enabled: false, hour: 12, season: 'spring', latitude: 25 };
  let time: TimeOfDay = 'day';
  const syncLighting = (): void => {
    const direction = solarPosition(solar.enabled ? solar.hour : { day: 12, evening: 17, night: 0 }[time],
      solar.season, solar.latitude);
    sun.position.set(direction.x * 45, direction.y * 45, direction.z * 45);
    sun.intensity = 1.3 + 1.5 * Math.max(0, direction.y);
  };
  syncLighting();
  scene.add(sun);

  const data: SpaceData = {
    bounds: { minX: -60, maxX: 60, minY: -40, maxY: 40, minZ: -60, maxZ: 60 },
    solids: [
      { id: 'relay-station', minX: -10, maxX: 10, minY: -7, maxY: 5, minZ: -35, maxZ: -22 },
      { id: 'service-module', minX: 20, maxX: 31, minY: 8, maxY: 17, minZ: -14, maxZ: -3 },
    ],
    forbidden: [{ id: 'restricted-volume', minX: -35, maxX: -21, minY: -18, maxY: -4, minZ: -18, maxZ: 2 }],
  };
  const makeBox = (box: SolidBox, color: string, solid = false): void => {
    const geometry = new BoxGeometry(box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ);
    const outline = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color }));
    const center = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2] as const;
    outline.position.set(...center);
    outline.name = solid ? box.id + ' outline' : box.id;
    outline.userData.cameraObstruction = false;
    outline.raycast = () => {};
    environment.add(outline);
    if (solid) {
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: '#243a5b', roughness: .65, metalness: .35 }));
      mesh.position.set(...center);
      mesh.name = box.id;
      environment.add(mesh);
    } else geometry.dispose();
  };
  makeBox({ id: 'space-range', ...data.bounds }, '#6398dc');
  for (const box of data.solids) makeBox(box, '#9bd9fc', true);
  for (const box of data.forbidden) makeBox(box, '#ff7864');

  const positions: number[] = [];
  const count = 950;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count;
    const horizontal = Math.sqrt(1 - y * y) * 106;
    positions.push(Math.cos(i * goldenAngle) * horizontal, y * 106, Math.sin(i * goldenAngle) * horizontal);
  }
  const starsGeometry = new BufferGeometry();
  starsGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const stars = new Points(starsGeometry, new PointsMaterial({ color: '#d1ddfa', size: 1.4, sizeAttenuation: false }));
  stars.name = 'Stars';
  stars.raycast = () => {};
  stars.userData.cameraObstruction = false;
  scene.add(stars);

  return {
    id: 'space', scene, environment, spawn: { x: 0, y: 0, z: 8 }, cityFeatures: false,
    controls: sceneControlPolicy('open', { groundNavigation: false, autoRun: false }),
    walkableWorld: { bounds: data.bounds, obstacles: [], groundHeight: () => 0, query: new SpaceWorldQuery(data) },
    solar: {
      getSettings: () => ({ ...solar }),
      configure(patch) {
        const next = { ...solar, ...patch };
        if (disposed || !validSolar(next)) return false;
        solar = next;
        syncLighting();
        return true;
      },
      getTime: () => time,
      setTime(next) {
        if (disposed || !['day', 'evening', 'night'].includes(next)) return false;
        time = next;
        solar.enabled = false;
        syncLighting();
        return true;
      },
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      environment.traverse(object => {
        if (object instanceof Mesh || object instanceof LineSegments) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
      stars.geometry.dispose();
      stars.material.dispose();
      sun.dispose();
      scene.clear();
    },
  };
}
