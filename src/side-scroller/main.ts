import * as THREE from 'three';
import { cameraFrame, halfWidth, platforms, playerHeight, Run, stepSeconds } from './Run';
import './style.css';

const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const controls = [...document.querySelectorAll<HTMLButtonElement>('[data-action]')];

function startGame(renderer: THREE.WebGLRenderer) {
  let run = new Run();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb6c9bd);
  const camera = new THREE.OrthographicCamera();
  scene.add(new THREE.HemisphereLight(0xf5fff6, 0x506055, 2.1));
  const sunlight = new THREE.DirectionalLight(0xfff0cf, 2.2);
  sunlight.position.set(-4, 9, 6);
  scene.add(sunlight);

  function box(width: number, height: number, depth: number, x: number, y: number, z: number, color: number, parent: THREE.Object3D = scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  box(42, 10, 0.25, 17, 0, -3.4, 0x809b8b);
  box(42, 0.2, 6, 17, -5.2, -1, 0x4b685d);
  for (let x = -2; x <= 38; x += 4) {
    box(0.13, 10, 0.32, x, 0, -3.1, 0x526e64);
    box(3.2, 2.7, 0.12, x + 2, 2.9, -3.22, 0xaac2af);
    box(2.8, 0.44, 0.8, x + 2, -1.2, -2.25, 0x53665a);
    for (const offset of [-0.85, 0, 0.85]) {
      const foliage = box(0.43, 0.65, 0.42, x + 2 + offset, -0.7, -2.25, 0x608e62);
      foliage.rotation.z = offset * 0.45;
    }
  }
  for (const y of [1.4, 4.4]) box(42, 0.14, 0.3, 17, y, -3.08, 0x526e64);
  for (const platform of platforms) {
    const width = platform.right - platform.left;
    const x = (platform.left + platform.right) / 2;
    box(width, platform.top - platform.bottom, 2.1, x, (platform.top + platform.bottom) / 2, 0, 0x536962);
    box(width, 0.12, 2.14, x, platform.top - 0.06, 0, 0x93a899);
    box(width, 0.14, 0.03, x, platform.top - 0.24, 1.065, 0xc3a567);
  }

  box(0.09, 1.4, 0.09, 12, 1.6, -0.7, 0x324e48);
  const checkpointLamp = box(0.42, 0.3, 0.15, 12, 2.29, -0.7, 0xe3b554);
  for (const x of [31, 32.8]) box(0.14, 2.55, 0.28, x, 1.975, -0.65, 0x35675b);
  box(1.94, 0.28, 0.28, 31.9, 3.25, -0.65, 0x35675b);
  const exitLamp = box(0.7, 0.13, 0.07, 31.9, 3.25, -0.48, 0xade4a2);

  const player = new THREE.Group();
  scene.add(player);
  box(halfWidth * 1.55, 0.56, 0.43, 0, 0.55, 0, 0xc16d36, player);
  box(0.41, 0.32, 0.39, 0, playerHeight - 0.16, 0, 0xe4b75d, player);
  box(0.06, 0.1, 0.29, 0.213, 1.005, 0, 0x344a47, player);
  const boots = [-0.14, 0.14].map(x => box(0.2, 0.3, 0.37, x, 0.15, 0, 0x283d38, player));

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  viewport.append(renderer.domElement);
  let aspect = 1;
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    aspect = width / height;
    renderer.setSize(width, height, false);
  }).observe(viewport);

  const keyActions: Record<string, string> = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
  };
  const heldKeys = new Map<string, string>();
  const pointers = new Map<number, string>();
  let jumpQueued = false;
  let contextState: 'ready' | 'lost' | 'restoring' = 'ready';

  function clearInput() {
    heldKeys.clear();
    pointers.clear();
    jumpQueued = false;
  }

  window.addEventListener('keydown', event => {
    if (contextState !== 'ready' || event.altKey || event.ctrlKey || event.metaKey) return;
    let action = Object.hasOwn(keyActions, event.code) ? keyActions[event.code] : undefined;
    if (event.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(event.code)) {
      const buttonAction = event.target.dataset.action;
      if (buttonAction !== 'left' && buttonAction !== 'right') {
        if (event.repeat && (buttonAction === 'jump' || event.target === restart)) event.preventDefault();
        return;
      }
      action = buttonAction;
    }
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;
    heldKeys.set(event.code, action);
    if (action === 'jump') jumpQueued = true;
  });
  window.addEventListener('keyup', event => heldKeys.delete(event.code));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', clearInput);

  for (const button of controls) {
    const action = button.dataset.action!;
    button.addEventListener('blur', () => {
      heldKeys.delete('Enter');
      heldKeys.delete('Space');
    });
    button.addEventListener('pointerdown', event => {
      if (contextState !== 'ready' || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, action);
      if (action === 'jump') jumpQueued = true;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => pointers.delete((event as PointerEvent).pointerId));
    }
    button.addEventListener('click', event => {
      if (contextState !== 'ready' || event.detail !== 0 || action !== 'jump') return;
      jumpQueued = true;
    });
  }

  restart.addEventListener('click', () => {
    if (contextState !== 'ready') return;
    clearInput();
    run = new Run();
  });

  const held = (action: string) =>
    [...heldKeys.values()].includes(action) || [...pointers.values()].includes(action);

  let previousTime: number | undefined;
  let accumulator = 0;
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextState = 'lost';
    clearInput();
    previousTime = undefined;
    accumulator = 0;
    for (const button of [...controls, restart]) button.disabled = true;
    status.textContent = '3D 畫面暫停，等待恢復。';
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextState = 'restoring';
  });
  renderer.setAnimationLoop(time => {
    if (contextState === 'lost') return;
    accumulator += previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.05);
    previousTime = time;
    const direction = Number(held('right')) - Number(held('left'));
    while (accumulator >= stepSeconds) {
      run.step(direction, jumpQueued);
      jumpQueued = false;
      accumulator -= stepSeconds;
    }

    player.position.set(run.x, run.y, 0);
    player.scale.x = run.facing;
    const stride = direction && run.grounded && !run.finished ? Math.sin(time / 65) * 0.26 : 0;
    boots[0].position.z = stride;
    boots[1].position.z = -stride;

    checkpointLamp.material.color.setHex(run.checkpoint ? 0x87d69c : 0xe3b554);
    exitLamp.material.color.setHex(run.finished ? 0xefffba : 0xade4a2);
    const checkpointStatus = run.checkpoint ? '檢查點已啟用' : '檢查點未啟用';
    const message = run.finished ? '已抵達出口' : run.falls ? `${checkpointStatus} · 重試 ${run.falls} 次` : checkpointStatus;
    if (status.textContent !== message) status.textContent = message;

    const frame = cameraFrame(aspect, run.x);
    camera.left = -frame.width / 2;
    camera.right = frame.width / 2;
    camera.top = frame.height / 2;
    camera.bottom = -frame.height / 2;
    camera.position.set(frame.x, 3.4, 14);
    camera.lookAt(frame.x, 1.2, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    if (contextState === 'restoring') {
      contextState = 'ready';
      for (const button of [...controls, restart]) button.disabled = false;
    }
  });
}

let renderer: THREE.WebGLRenderer | undefined;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  status.textContent = '此瀏覽器無法啟動 3D 畫面。';
  for (const button of [...controls, restart]) button.disabled = true;
}
if (renderer) startGame(renderer);
