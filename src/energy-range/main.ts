import * as THREE from 'three';
import { bestKey, parseBest, Round, type SensorId } from './Round';
import { extraction, Mission, modules, type PulseModule, waves } from './Mission';
import { salvageCover, salvageSet } from './SalvageSet';
import { createPulseEmitter } from './PulseEmitter';
import './style.css';

const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const reticle = document.querySelector<HTMLElement>('#reticle')!;
const pulseCharge = document.querySelector<HTMLElement>('#pulse-charge')!;
const chargeLabel = document.querySelector<HTMLElement>('#charge-label')!;
const chargeMeter = document.querySelector<HTMLProgressElement>('#charge-meter')!;
const status = document.querySelector<HTMLElement>('#status')!;
const bestLabel = document.querySelector<HTMLElement>('#best')!;
const inputStatus = document.querySelector<HTMLElement>('#input-status')!;
const lock = document.querySelector<HTMLButtonElement>('#lock')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const pulse = document.querySelector<HTMLButtonElement>('#pulse')!;
const relayButton = document.querySelector<HTMLButtonElement>('#relay')!;
const moduleControls = document.querySelector<HTMLElement>('#modules')!;
const moduleButtons = [...moduleControls.querySelectorAll<HTMLButtonElement>('button')];
for (const button of moduleButtons) {
  const module = modules[button.dataset.module as PulseModule];
  button.textContent = `${module.name} · 威力 ${module.damage} · ${module.cooldown / 1000} 秒`;
}
const movement = [...document.querySelectorAll<HTMLButtonElement>('[data-move]')];
const missionButton = document.querySelector<HTMLButtonElement>('#mission')!;
const objective = document.querySelector<HTMLElement>('#objective')!;
const eliteStatus = document.querySelector<HTMLElement>('#elite-status')!;

function start(renderer: THREE.WebGLRenderer) {
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x142532);
  scene.add(new THREE.HemisphereLight(0xcdf9ff, 0x3b405c, 2.4));
  const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 50);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  const emitter = createPulseEmitter(camera);
  const colliders: THREE.Mesh[] = [];
  const sensors = new Map<SensorId, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  const partition = { x: 0.5, z: -1.8, width: 2.3, depth: 0.35 };

  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
    mesh.position.set(x, y, z);
    scene.add(mesh);
    colliders.push(mesh);
  }

  box(0, -0.12, 0, 12, 0.24, 12, 0x26424e);
  box(0, 3.8, 0, 12, 0.2, 12, 0x344655);
  box(0, 1.8, -6, 12, 3.8, 0.2, 0x496373);
  box(0, 1.8, 6, 12, 3.8, 0.2, 0x496373);
  for (const x of [-6, 6]) box(x, 1.8, 0, 0.2, 3.8, 12, 0x354f60);
  box(partition.x, 1.25, partition.z, partition.width, 2.5, partition.depth, 0x526475);
  const grid = new THREE.GridHelper(11.7, 12, 0x648e94, 0x395e69);
  grid.position.y = 0.005;
  scene.add(grid);

  function sensor(id: SensorId, geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: number) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }));
    mesh.position.set(x, y, z);
    mesh.userData.sensorId = id;
    scene.add(mesh);
    colliders.push(mesh);
    sensors.set(id, mesh);
  }

  sensor('amber', new THREE.OctahedronGeometry(0.58), 0, 1.6, 0.4, 0xffb954);
  sensor('cyan', new THREE.BoxGeometry(0.85, 0.85, 0.85), -3.1, 2, -3.5, 0x48deda);
  sensor('violet', new THREE.DodecahedronGeometry(0.65), 0.9, 1.6, -4.6, 0xc091ff);

  const walls = colliders.filter(mesh => mesh.userData.sensorId === undefined);
  const salvage = salvageSet();
  salvage.group.visible = false;
  salvage.beacon.position.set(extraction.x, 0.019, extraction.z);
  scene.add(salvage.group);
  const missionWalls = [...walls, ...salvage.solids];
  const missionCover = [partition, ...salvageCover];
  const hull = new THREE.MeshStandardMaterial({ color: 0x425764, metalness: 0.55, roughness: 0.4 });
  const shell = new THREE.TorusGeometry(0.43, 0.12, 8, 24);
  const eliteShell = new THREE.TorusGeometry(0.43, 0.12, 4, 4);
  const core = new THREE.IcosahedronGeometry(0.29);
  const drones = Array.from({ length: Math.max(...waves.map(wave => wave.length)) }, (_, index) => {
    const mesh = new THREE.Mesh(core, new THREE.MeshStandardMaterial({ color: 0xff805f, emissive: 0xff4828 }));
    mesh.userData.droneIndex = index;
    const ring = new THREE.Mesh(shell, hull);
    ring.userData.droneIndex = index;
    mesh.add(ring);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  const threatRay = new THREE.Raycaster();
  const threatDirection = new THREE.Vector3();
  let mission: Mission | undefined;
  let missionTime = 0;
  let audio: AudioContext | undefined;

  function playPulse(hit: boolean) {
    try {
      audio ??= new AudioContext();
      if (audio.state !== 'running') void audio.resume().catch(() => {});
      const now = audio.currentTime;
      const tone = audio.createOscillator();
      const envelope = audio.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(hit ? 660 : 250, now);
      tone.frequency.exponentialRampToValueAtTime(hit ? 310 : 80, now + 0.13);
      envelope.gain.setValueAtTime(0.08, now);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      tone.connect(envelope).connect(audio.destination);
      tone.start(now);
      tone.stop(now + 0.14);
    } catch { /* audio is optional */ }
  }

  function placeDrones() {
    drones.forEach((mesh, index) => {
      const drone = mission?.drones[index];
      mesh.visible = !!drone?.armor;
      if (!mission || !drone?.armor) return;
      const { x, z, elite } = waves[mission.wave][index];
      mesh.position.set(x + (elite ? Math.sin(missionTime * 1.6) * 0.42 : 0), 1.55 + Math.sin(missionTime * 2 + index) * 0.27, z);
      mesh.scale.setScalar(elite ? 1.6 : 1);
      (mesh.children[0] as THREE.Mesh).geometry = elite ? eliteShell : shell;
      const phase = mission.elitePhase(index);
      mesh.material.color.setHex(phase === 'warning' ? 0xffc34d : phase === 'open' ? 0x64ffe4
        : elite ? 0xef62ba : 0xff805f);
      mesh.material.emissive.setHex(phase === 'warning' ? 0xffc34d : phase === 'open' ? 0x64ffe4 : 0xff4828);
      mesh.material.emissiveIntensity = phase === 'warning' || drone.charge >= 3 ? 2.1 : 0.35;
      mesh.rotation.y = phase === 'warning' ? 0 : missionTime + index;
      mesh.updateMatrixWorld(true);
    });
  }

  function exposed(index: number) {
    const origin = drones[index].position;
    threatDirection.subVectors(camera.position, origin);
    threatRay.far = threatDirection.length();
    threatRay.set(origin, threatDirection.normalize());
    return threatRay.intersectObjects(missionWalls, false).length === 0;
  }

  const raycaster = new THREE.Raycaster();
  const center = new THREE.Vector2();
  const beamPositions = new THREE.BufferAttribute(new Float32Array(6), 3);
  const beam = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', beamPositions),
    new THREE.LineBasicMaterial({ color: 0xa5fff2 }));
  beam.frustumCulled = false;
  beam.visible = false;
  scene.add(beam);

  let round = new Round();
  const finished = () => mission ? mission.outcome !== 'active' : round.complete;
  let best: number | undefined;
  try { best = parseBest(localStorage.getItem(bestKey)); } catch { /* storage unavailable */ }

  let available = true;
  let pulseUntil = 0;
  let damageUntil = 0;
  let previousTime: number | undefined;
  let resumeOnFrame = false;
  let drag: { id: number; x: number; y: number } | undefined;
  let lockRequested = false;
  let lockGeneration = 0;
  const keys = new Set<string>();
  const touchMoves = new Map<number, string>();
  const pulsePointers = new Set<number>();
  const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const moves = movement.map(button => button.dataset.move!);

  function clearInput() {
    keys.clear();
    touchMoves.clear();
    pulsePointers.clear();
    drag = undefined;
    previousTime = undefined;
  }

  function leaveInput() {
    clearInput();
    lockRequested = false;
    lockGeneration++;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  function resetPose() {
    camera.position.set(0, 1.6, 4);
    camera.rotation.set(0, 0, 0, 'YXZ');
  }

  function updatePulseFeedback(time: number) {
    const active = available && !finished() && mission;
    const charge = active ? active.chargeAt(missionTime * 1000) : 1;
    const label = charge < 1 ? '充能中' : '脈衝就緒';
    pulseCharge.hidden = !active;
    if (active) {
      pulseCharge.dataset.profile = active.module ?? 'standard';
      chargeMeter.value = charge;
      if (chargeLabel.textContent !== label) chargeLabel.textContent = label;
    }
    const buttonLabel = charge < 1 ? '冷卻中' : '發出脈衝';
    if (pulse.textContent !== buttonLabel) pulse.textContent = buttonLabel;
    emitter.update(active ? active.module ?? 'standard' : undefined, charge,
      Math.min(1, Math.max(0, (pulseUntil - time) / 170)));
  }

  function clearPulseFeedback() {
    pulseUntil = 0;
    beam.visible = false;
    reticle.removeAttribute('data-hit');
    reticle.removeAttribute('data-pulse');
    reticle.removeAttribute('data-target');
    reticle.removeAttribute('data-guarded');
    viewport.removeAttribute('data-damage');
    updatePulseFeedback(performance.now());
  }

  function updateStatus() {
    const phase = mission?.outcome === 'active' && available ? mission.surgePhase : undefined;
    const phaseText = phase === 'warning' ? '核心鎖定 · 躲到掩體後'
      : phase === 'open' ? '核心開啟 · 從掩體側邊回擊' : '';
    if (eliteStatus.textContent !== phaseText) eliteStatus.textContent = phaseText;
    if (mission) {
      const result = { active: '', won: '任務完成 · ', lost: '護盾耗盡 · ' }[mission.outcome];
      const remaining = mission.drones.filter(drone => drone.armor).length;
      status.textContent = `${result}第 ${mission.wave + 1}／${waves.length} 波 · 哨兵 ${remaining} · 護盾 ${mission.shield}／4 · ${mission.pulse.name}`;
      objective.textContent = mission.outcome === 'won' ? '已撤離。按重試可再次挑戰。'
        : mission.outcome === 'lost' ? '護盾耗盡。按重試可再次挑戰。'
        : mission.extracting ? '前往入口左側的綠色圓環撤離。'
        : mission.loot ? '靠近紫色補給，解鎖兩款脈衝模組並回復一格護盾。'
        : mission.relayReady ? '回到入口右側的橘色終端，走進圓環後按 E 或點「啟動終端」，引出精英。'
        : mission.wave === 1 ? '精英會鎖住核心蓄能。放電後用疾脈衝連擊或重脈衝重擊。'
        : '沿青色地面標線繞行。哨兵核心變亮時躲到掩體後。';
      salvage.cache.visible = !!mission.loot;
      if (mission.loot) salvage.cache.position.set(mission.loot.x, 0.35, mission.loot.z);
      salvage.beacon.visible = mission.extracting;
      salvage.terminal.visible = mission.relayReady;
    } else {
      status.textContent = `${round.complete ? '完成 · ' : ''}感應 ${round.activated.size}／${sensors.size} · 脈衝 ${round.pulses} 次`;
    }
    moduleControls.hidden = !mission?.module;
    for (const button of moduleButtons) {
      button.disabled = !available || finished();
      button.setAttribute('aria-pressed', String(mission?.module === button.dataset.module));
    }
    bestLabel.hidden = !!mission;
    bestLabel.textContent = best === undefined ? '最佳 —' : `最佳 ${best} 次`;
    pulse.disabled = !available || finished();
    relayButton.hidden = !mission?.relayReady;
    updateRelayButton();
    updatePulseFeedback(performance.now());
  }

  function updateRelayButton() {
    const { x, z } = camera.position;
    relayButton.disabled = !available || !mission?.canActivateRelay(x, z);
  }

  function activateRelay() {
    if (!available || document.hidden || !mission?.activateRelay(camera.position.x, camera.position.z)) return;
    placeDrones();
    viewport.focus({ preventScroll: true });
    updateStatus();
  }

  relayButton.addEventListener('click', activateRelay);

  for (const button of moduleButtons) {
    button.addEventListener('click', () => {
      if (!available || !mission) return;
      mission.equip(button.dataset.module as PulseModule);
      updateStatus();
      viewport.focus({ preventScroll: true });
    });
  }

  function saveBest() {
    best = Math.min(best ?? Infinity, round.pulses);
    try {
      const stored = parseBest(localStorage.getItem(bestKey)) ?? Infinity;
      best = Math.min(best, stored);
      if (best < stored) localStorage.setItem(bestKey, String(best));
    } catch { /* retain in memory */ }
  }

  window.addEventListener('storage', event => {
    if (event.key !== bestKey) return;
    const stored = parseBest(event.newValue);
    if (stored !== undefined) {
      best = Math.min(best ?? Infinity, stored);
      if (available) updateStatus();
    }
  });

  function aim() {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(center, camera);
    const targets = mission ? [...missionWalls, ...drones.filter(drone => drone.visible)
      .flatMap(drone => [drone, ...drone.children])] : colliders;
    return raycaster.intersectObjects(targets, false)[0];
  }

  function sensorAt(hit?: THREE.Intersection): SensorId | undefined {
    return hit?.object.userData.sensorId;
  }

  function trigger() {
    if (!available || document.hidden || finished()) return;
    const hit = aim();
    let droneHit = false;
    if (mission) {
      const index = hit?.object.userData.droneIndex;
      droneHit = typeof index === 'number' && mission.elitePhase(index) !== 'warning';
      if (!mission.fire(missionTime * 1000, typeof index === 'number' ? index : undefined)) return;
      playPulse(droneHit);
      placeDrones();
    } else {
      round.pulse(sensorAt(hit));
      if (round.complete) saveBest();
    }
    const ray = raycaster.ray;
    const from = new THREE.Vector3();
    if (mission) {
      emitter.worldOrigin(mission.module ?? 'standard', from);
      if (hit && from.clone().sub(ray.origin).dot(ray.direction) >= hit.distance) {
        ray.at(hit.distance * .5, from);
      }
    } else {
      ray.at(0.28, from).add(camera.up.clone().multiplyScalar(-0.12));
    }
    const to = hit?.point ?? ray.at(25, new THREE.Vector3());
    beamPositions.setXYZ(0, from.x, from.y, from.z);
    beamPositions.setXYZ(1, to.x, to.y, to.z);
    beamPositions.needsUpdate = true;
    pulseUntil = performance.now() + 170;
    reticle.toggleAttribute('data-hit', droneHit);
    if (finished()) leaveInput();
    updateStatus();
  }

  function look(x: number, y: number) {
    camera.rotation.y -= x;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - y, -1.4, 1.4);
  }

  function lockFailed() {
    if (!lockRequested) return;
    lockRequested = false;
    inputStatus.textContent = '滑鼠鎖定無法啟用，可拖曳畫面轉視角。';
  }

  lock.addEventListener('click', async () => {
    if (!available || finished() || lockRequested) return;
    if (document.pointerLockElement === canvas) {
      leaveInput();
      return;
    }
    viewport.focus({ preventScroll: true });
    lockRequested = true;
    const generation = ++lockGeneration;
    try {
      await canvas.requestPointerLock();
    } catch {
      if (generation === lockGeneration) lockFailed();
    }
  });
  document.addEventListener('pointerlockerror', lockFailed);
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (locked && (!lockRequested || !available || document.hidden || finished())) {
      document.exitPointerLock();
      return;
    }
    lockRequested = false;
    clearInput();
    lock.textContent = locked ? '解除滑鼠鎖定' : '鎖定滑鼠';
    inputStatus.textContent = locked ? '滑鼠已鎖定。' : '';
  });
  document.addEventListener('mousemove', event => {
    if (available && document.pointerLockElement === canvas) look(event.movementX * 0.0025, event.movementY * 0.0025);
  });
  viewport.addEventListener('pointerdown', event => {
    if (!available || finished() || event.button !== 0) return;
    if (document.pointerLockElement === canvas) {
      trigger();
      return;
    }
    if (drag !== undefined) return;
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  viewport.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    look((event.clientX - drag.x) * 0.004, (event.clientY - drag.y) * 0.004);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    viewport.addEventListener(type, event => {
      if (event.pointerId === drag?.id) drag = undefined;
    });
    for (const button of movement) button.addEventListener(type, event => touchMoves.delete(event.pointerId));
  }

  for (const button of movement) {
    button.addEventListener('pointerdown', event => {
      if (!available || finished() || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      touchMoves.set(event.pointerId, button.dataset.move!);
    });
  }
  pulse.addEventListener('pointerdown', event => {
    if (!available || finished() || event.button !== 0) return;
    pulse.setPointerCapture(event.pointerId);
    pulsePointers.add(event.pointerId);
  });
  pulse.addEventListener('pointerup', event => {
    if (!pulsePointers.delete(event.pointerId)) return;
    const bounds = pulse.getBoundingClientRect();
    if (event.clientX >= bounds.left && event.clientX <= bounds.right
      && event.clientY >= bounds.top && event.clientY <= bounds.bottom) trigger();
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    pulse.addEventListener(type, event => pulsePointers.delete(event.pointerId));
  }
  pulse.addEventListener('click', event => {
    if (event.detail === 0) trigger();
  });
  function reset(mode: boolean) {
    if (!available) return;
    leaveInput();
    damageUntil = 0;
    round = new Round();
    mission = mode ? new Mission() : undefined;
    salvage.group.visible = mode;
    document.body.toggleAttribute('data-salvage', mode);
    missionTime = 0;
    clearPulseFeedback();
    missionButton.setAttribute('aria-pressed', String(mode));
    objective.textContent = mode ? '清除兩波哨兵。核心變亮時躲到隔板後。'
      : '啟用三個感應靶。到隔板側邊找出第三個靶。';
    for (const sensor of sensors.values()) sensor.visible = !mode;
    placeDrones();
    resetPose();
    updateStatus();
    viewport.focus({ preventScroll: true });
  }
  restart.addEventListener('click', () => reset(!!mission));
  missionButton.addEventListener('click', () => reset(!mission));

  viewport.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'Escape') leaveInput();
    if (!available || finished()) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) trigger();
    }
    if (event.code === 'KeyE' && mission?.relayReady) {
      event.preventDefault();
      if (!event.repeat) activateRelay();
    }
    if (arrows.includes(event.code) || moves.includes(event.code)) {
      event.preventDefault();
      if (!event.repeat) keys.add(event.code);
    }
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  viewport.addEventListener('blur', () => {
    keys.clear();
    if (document.pointerLockElement === canvas || lockRequested) leaveInput();
  });
  window.addEventListener('blur', leaveInput);
  document.addEventListener('visibilitychange', leaveInput);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    available = false;
    resumeOnFrame = false;
    clearPulseFeedback();
    eliteStatus.textContent = '';
    damageUntil = 0;
    leaveInput();
    for (const button of [missionButton, lock, restart, pulse, relayButton, ...movement, ...moduleButtons]) button.disabled = true;
    inputStatus.textContent = '3D 畫面暫停，等待恢復。';
  });
  canvas.addEventListener('webglcontextrestored', () => { resumeOnFrame = true; });

  const held = (key: string) => keys.has(key) || [...touchMoves.values()].includes(key);
  function updatePose(delta: number) {
    const side = Number(held('KeyD')) - Number(held('KeyA'));
    const forward = Number(held('KeyW')) - Number(held('KeyS'));
    look((Number(held('ArrowRight')) - Number(held('ArrowLeft'))) * 1.65 * delta,
      (Number(held('ArrowDown')) - Number(held('ArrowUp'))) * 1.35 * delta);
    const yaw = camera.rotation.y;
    const distance = 3.3 * delta / Math.max(1, Math.hypot(side, forward));
    const pose = camera.position;
    const x = THREE.MathUtils.clamp(pose.x + (side * Math.cos(yaw) - forward * Math.sin(yaw)) * distance, -5.55, 5.55);
    const z = THREE.MathUtils.clamp(pose.z + (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * distance, -5.55, 5.55);
    const barriers = mission ? missionCover : [partition];
    const blocked = (x: number, z: number) => barriers.some(barrier =>
      Math.abs(x - barrier.x) < barrier.width / 2 + 0.28
      && Math.abs(z - barrier.z) < barrier.depth / 2 + 0.28);
    if (!blocked(x, pose.z)) pose.x = x;
    if (!blocked(pose.x, z)) pose.z = z;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  viewport.append(canvas);
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  new ResizeObserver(resize).observe(viewport);
  resize();
  resetPose();
  scene.updateMatrixWorld(true);
  updateStatus();

  renderer.setAnimationLoop(time => {
    if (!available && !resumeOnFrame) return;
    const delta = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.05);
    previousTime = time;
    if (available && !finished()) updatePose(delta);
    if (available && mission && !finished() && !document.hidden && document.hasFocus()) {
      missionTime += delta;
      salvage.cache.rotation.y = missionTime * 1.5;
      if (mission.visit(camera.position.x, camera.position.z)) updateStatus();
      if (mission.relayReady) updateRelayButton();
      const shield = mission.shield;
      const phase = mission.surgePhase;
      placeDrones();
      mission.tick(delta, exposed);
      if (phase !== mission.surgePhase) placeDrones();
      if (shield !== mission.shield) damageUntil = time + 240;
      if (shield !== mission.shield || phase !== mission.surgePhase) updateStatus();
      if (finished()) leaveInput();
    }
    for (const [id, mesh] of sensors) mesh.material.emissiveIntensity = round.activated.has(id) ? 1.6 : 0.35;
    const hit = aim();
    const target = sensorAt(hit);
    const index = hit?.object.userData.droneIndex;
    const guarded = typeof index === 'number' && mission?.elitePhase(index) === 'warning';
    reticle.toggleAttribute('data-guarded', guarded);
    reticle.toggleAttribute('data-target', mission ? typeof index === 'number' && !guarded
      : !!target && !round.activated.has(target));
    beam.visible = time < pulseUntil;
    if (!beam.visible) reticle.removeAttribute('data-hit');
    viewport.toggleAttribute('data-damage', time < damageUntil);
    reticle.toggleAttribute('data-pulse', beam.visible);
    updatePulseFeedback(time);
    renderer.render(scene, camera);
    if (resumeOnFrame) {
      clearInput();
      available = true;
      resumeOnFrame = false;
      for (const button of [missionButton, lock, restart, ...movement]) button.disabled = false;
      inputStatus.textContent = '3D 畫面已恢復。';
      updateStatus();
    }
  });
}

let renderer: THREE.WebGLRenderer | undefined;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  status.textContent = '此瀏覽器無法啟動 3D 畫面。';
  for (const button of [missionButton, lock, restart, pulse, ...movement]) button.disabled = true;
}
if (renderer) start(renderer);
