import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WaterBenchmark } from '../src/water/WaterBenchmark.ts';
import { WaterPrototype } from '../src/water/WaterPrototype.ts';

function createPrototype() {
  const elements = new Map();
  const prototype = Object.assign(Object.create(WaterPrototype.prototype), {
    benchmark: new WaterBenchmark(),
    viewport: { clientWidth: 960, clientHeight: 600 },
    element(id) {
      if (!elements.has(id)) elements.set(id, {});
      return elements.get(id);
    },
    status: {},
    report: { textContent: 'previous report' },
    controls: { enabled: true },
    water: {
      settings: { enabled: true, paused: true, quality: 'low', waveStrength: 1.5, flowSpeed: 2 },
      configure(settings) { this.settings = { ...this.settings, ...settings }; },
    },
    renderer: {
      setAnimationLoop(callback) { this.loop = callback; },
      setPixelRatio(value) { this.dpr = value; },
      setSize(...size) { this.size = size; },
      domElement: { style: {} },
      getContext: () => ({ getExtension: () => null, getParameter: () => 'test renderer' }),
    },
    camera: {
      position: { set() {} },
      lookAt() {},
      updateProjectionMatrix() {},
    },
    lens: { clear() { this.cleared = true; } },
    setView() {},
  });
  prototype.controls.target = { set() {} };
  return prototype;
}

test('water prototype cancels an active comparison and keeps reload required', (t) => {
  globalThis.document = { hidden: false };
  globalThis.window = { innerWidth: 1200, innerHeight: 800, devicePixelRatio: 2 };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });

  const prototype = createPrototype();
  const settings = { ...prototype.water.settings };

  document.hidden = true;
  prototype.startBenchmark();
  assert.match(prototype.status.textContent, /前景/);
  document.hidden = false;
  for (const [width, height] of [[959, 600], [960, 599]]) {
    Object.assign(prototype.viewport, { clientWidth: width, clientHeight: height });
    prototype.startBenchmark();
    assert.match(prototype.status.textContent, /960×600/);
    assert.equal(prototype.benchmark.running, false);
  }

  Object.assign(prototype.viewport, { clientWidth: 960, clientHeight: 600 });
  prototype.startBenchmark();
  assert.equal(prototype.benchmark.running, true);
  assert.deepEqual(prototype.renderer.size, [960, 600, false]);
  assert.equal(prototype.renderer.dpr, 1);
  assert.equal(prototype.element('cancel').disabled, false);
  prototype.cancel('manual');
  assert.deepEqual(prototype.water.settings, settings);
  assert.equal(prototype.controls.enabled, true);
  assert.equal(prototype.element('water-settings').disabled, false);
  assert.equal(prototype.element('benchmark').disabled, false);
  assert.equal(prototype.element('resources').disabled, false);

  prototype.startBenchmark();
  const loss = new Event('webglcontextlost', { cancelable: true });
  prototype.handleContextLoss(loss);
  assert.equal(loss.defaultPrevented, true);
  assert.equal(prototype.benchmark.running, false);
  assert.equal(prototype.renderer.loop, null);
  assert.equal(prototype.lens.cleared, true);
  assert.deepEqual(prototype.water.settings, settings);
  assert.equal(prototype.saved, undefined);
  assert.equal(prototype.fixedViewport, undefined);
  assert.match(JSON.parse(prototype.report.textContent).status, /WebGL context lost/);
  assert.match(prototype.status.textContent, /重新整理/);
  assert.equal(prototype.controls.enabled, false);
  for (const id of ['water-settings', 'benchmark', 'cancel', 'resources']) {
    assert.equal(prototype.element(id).disabled, true, id);
  }

  const report = prototype.report.textContent;
  const status = prototype.status.textContent;
  prototype.startBenchmark();
  prototype.checkResources();
  prototype.resize();
  prototype.frame(1000);
  assert.equal(prototype.benchmark.running, false);
  assert.deepEqual(prototype.renderer.size, [960, 600, false]);
  assert.equal(prototype.report.textContent, report);
  assert.equal(prototype.status.textContent, status);
});

test('water prototype blocks diagnostics after idle context loss and preserves the prior report', () => {
  const prototype = createPrototype();
  prototype.handleContextLoss(new Event('webglcontextlost', { cancelable: true }));
  const status = prototype.status.textContent;
  prototype.startBenchmark();
  prototype.checkResources();
  assert.equal(prototype.renderer.loop, null);
  assert.equal(prototype.element('benchmark').disabled, true);
  assert.equal(prototype.element('resources').disabled, true);
  assert.equal(prototype.element('cancel').disabled, true);
  assert.equal(prototype.report.textContent, 'previous report');
  assert.match(status, /重新整理/);
  assert.equal(prototype.status.textContent, status);
});
