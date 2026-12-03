import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProfileHistory, parseProfiles } from '../src/settings/PanelProfiles.ts';
test('temp survives clean selection, changes autosave and eleven blocks bounded',()=>{
 const h=new ProfileHistory(); h.change({v:1}); h.save('city',{v:1},1); h.change({v:2});
 h.select('city00',{v:2}); h.select('city00',{v:1}); assert.deepEqual(h.data.temp.settings,{v:2});
 h.change({v:3}); assert.deepEqual(h.data.temp.settings,{v:3});
 for(let i=0;i<101;i++)h.save('city',{v:i},i+2);
 assert.equal(h.data.profiles.length,10); assert.equal(h.data.profiles.at(-1).name,'city01');
 assert.equal(h.data.profiles[0].settings.v,91);
 assert.ok(parseProfiles(JSON.stringify(h.data),s=>typeof s?.v==='number'));
 assert.throws(()=>parseProfiles('{',()=>true));
 assert.throws(()=>parseProfiles('{"version":2}',()=>true));
});
import { ProfileStorage } from '../src/settings/ProfileStorage.ts';
test('storage fallback, refusal and serialized writes',async()=>{
 const order=[]; let active=0;
 const storage=new ProfileStorage([async()=>{throw Error('insecure')},async()=>({name:'IDB',read:async()=>null,write:async text=>{assert.equal(active++,0);await new Promise(r=>setTimeout(r,3));order.push(text);active--;if(text==='bad')throw Error('quota');}})]);
 assert.equal(await storage.read(),null);assert.equal(storage.mode,'IDB');
 const writes=['one','bad','three'].map(t=>storage.write(t));
 const outcomes=await Promise.allSettled(writes);
 assert.deepEqual(order,['one','bad','three']);assert.equal(outcomes[1].status,'rejected');assert.equal(outcomes[2].status,'fulfilled');
 const denied=new ProfileStorage([async()=>{throw Error('denied')}]);
 await assert.rejects(denied.read());await assert.rejects(denied.write('{}'));
});
import { validViewerSettings } from '../src/settings/validateViewerSettings.ts';
import { sanitizePanelSnapshot } from '../src/settings/sanitizePanelSnapshot.ts';
import { PanelProfiles } from '../src/ui/PanelProfiles.ts';
const citySettings=()=>({environment:'city',scenes:{city:{time:'day',solar:{enabled:false,hour:12,season:'spring',latitude:25},lights:[],headlamp:null}},variant:'man',camera:'overview',following:false,obstruction:'zoom',groundPenetration:true,sensitivity:{thirdHorizontal:1,thirdVertical:1,firstHorizontal:1,firstVertical:1},walkSpeed:1.8,expression:{emotion:'none',speech:''},traffic:{enabled:false,paused:false,npcCount:6,vehicleCount:4,lod:true},particles:{color:'#66ddff',speed:8,size:.14,lifetime:3,maxCount:32,lightEnabled:true,lightColor:'#66ddff',lightIntensity:20,lightRadius:5,lightDecay:2},water:{enabled:true,paused:false,waveStrength:1,flowSpeed:1,quality:'standard'},waterLens:true,shadows:true,lamps:[2],lampDetection:{enabled:false,radius:10},inspector:{enabled:false,pattern:'',ranges:'',uncheckedPaths:[],expandedPaths:{}}});
test('legacy profiles recover an all-null camera pose while keeping the other settings', () => {
  const history = new ProfileHistory();
  const clean = citySettings();
  const broken = { ...clean, cameraPose: { position: [null, null, null], target: [null, null, null], yaw: 0, pitch: 0, zoom: 1 } };
  history.change(broken);
  history.save('city', broken);
  const text = JSON.stringify(history.data);
  const recoverViewerSettings = runtime => {
    const repaired = sanitizePanelSnapshot({ runtime }).value.runtime;
    return validViewerSettings(repaired) ? repaired : undefined;
  };
  assert.throws(() => parseProfiles(text, validViewerSettings));
  const recovered = parseProfiles(text, validViewerSettings, recoverViewerSettings);
  assert.deepEqual(recovered.profiles[0].settings, clean);
  assert.deepEqual(recovered.temp.settings, clean);
  assert.equal(recoverViewerSettings({ ...broken, walkSpeed: -1 }), undefined);
});
test('panel snapshot reports nested invalid values and saves recoverable edits', () => {
  const previous = {
    runtime: citySettings(),
    fields: { 'walk-speed': '1.8', 'object-pattern': '' },
    layout: { width: 300, collapsed: false, open: { camera: true } },
  };
  const current = structuredClone(previous);
  current.runtime.cameraPose = { position: [NaN, 1, 2], target: [0, 0, 0], yaw: 0, pitch: 0, zoom: 1 };
  current.runtime.scenes.city.solar.hour = Infinity;
  current.runtime.lamps = [null];
  current.runtime.walkSpeed = 2;
  current.fields['walk-speed'] = '2';
  current.fields['object-pattern'] = null;
  current.layout.open.camera = undefined;
  const { value, issues } = sanitizePanelSnapshot(current, previous);
  assert.deepEqual(issues, [
    'runtime.scenes.city.solar.hour (Infinity)', 'runtime.lamps.0 (null)',
    'runtime.cameraPose.position.0 (NaN)', 'fields.object-pattern (null)', 'layout.open.camera (undefined)',
  ]);
  assert.ok(validViewerSettings(value.runtime));
  assert.equal(value.runtime.walkSpeed, 2);
  assert.equal(value.fields['walk-speed'], '2');
  assert.equal(value.runtime.scenes.city.headlamp, null);
  assert.deepEqual(value.runtime.lamps, previous.runtime.lamps);
  assert.deepEqual(value.layout.open, previous.layout.open);
  assert.ok(!('cameraPose' in value.runtime));
  assert.deepEqual(sanitizePanelSnapshot(JSON.parse(JSON.stringify(value))).issues, []);
  assert.equal(current.fields['object-pattern'], null);
});
test('panel integrity check reports a fault and autosaves a valid temp without user input', async (t) => {
  const status = { textContent: '' };
  const root = {
    querySelector: selector => selector === '#profile-status' ? status : {},
    querySelectorAll: () => [],
  };
  const runtime = citySettings();
  const viewer = { getPanelSettings: () => structuredClone(runtime) };
  const panel = { getSettings: () => ({ width: 300, collapsed: false }) };
  const profiles = new PanelProfiles(root, viewer, panel, () => {});
  const writes = [];
  profiles.storage = { mode: 'test', write: async text => { writes.push(JSON.parse(text)); } };
  profiles.render = () => {};
  profiles.busy = false;
  t.mock.method(console, 'error', () => {});
  try {
    runtime.water.flowSpeed = NaN;
    runtime.walkSpeed = 2.2;
    profiles.autosave(true);
    await profiles.queue;
    assert.match(status.textContent, /Saved valid settings to temp.*runtime.water.flowSpeed \(NaN\)/);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].temp.settings.runtime.walkSpeed, 2.2);
    assert.equal(writes[0].temp.settings.runtime.water.flowSpeed, 1);
    assert.ok(validViewerSettings(writes[0].temp.settings.runtime));
    assert.deepEqual(writes[0].profiles, []);
    profiles.autosave(true);
    await profiles.queue;
    assert.equal(writes.length, 1);
  } finally {
    profiles.dispose();
  }
});
test('panel integrity check does not save another scene when the active scene has no valid snapshot', async (t) => {
  const status = { textContent: '' };
  const root = {
    querySelector: selector => selector === '#profile-status' ? status : {},
    querySelectorAll: () => [],
  };
  const runtime = citySettings();
  const viewer = { getPanelSettings: () => structuredClone(runtime) };
  const panel = { getSettings: () => ({ width: 300, collapsed: false }) };
  const profiles = new PanelProfiles(root, viewer, panel, () => {});
  const writes = [];
  profiles.storage = { mode: 'test', write: async text => { writes.push(text); } };
  profiles.busy = false;
  t.mock.method(console, 'error', () => {});
  try {
    runtime.environment = 'cave';
    runtime.walkSpeed = NaN;
    profiles.autosave(true);
    await profiles.queue;
    assert.match(status.textContent, /no valid snapshot to save/);
    assert.deepEqual(writes, []);
  } finally {
    profiles.dispose();
  }
});
test('disposing while profiles load prevents initialization from starting the integrity timer', async () => {
  const root = { querySelector: () => ({}), querySelectorAll: () => [] };
  const viewer = { getPanelSettings: citySettings };
  const panel = { getSettings: () => ({ width: 300, collapsed: false }) };
  const profiles = new PanelProfiles(root, viewer, panel, () => {});
  let finishRead;
  profiles.storage = { mode: 'test', read: () => new Promise(resolve => { finishRead = resolve; }) };
  const initializing = profiles.initialize();
  profiles.dispose();
  finishRead(null);
  await initializing;
  assert.equal(root.inert, true);
  assert.equal(profiles.integrityTimer, undefined);
});
test('the integrity timer keeps a named profile selected after an explicit repaired save', async (t) => {
  const save = new EventTarget();
  const root = Object.assign(new EventTarget(), {
    querySelector: selector => selector === '#panel-save' ? save : new EventTarget(),
    querySelectorAll: () => [],
  });
  const documentStub = Object.assign(new EventTarget(), { querySelector: () => null });
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: documentStub, configurable: true });
  t.after(() => {
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete globalThis.document;
  });
  const runtime = citySettings();
  const viewer = {
    getPanelSettings: () => structuredClone(runtime),
    capture3DDebug: () => { throw Error('Debug capture unavailable in this test'); },
  };
  const panel = { getSettings: () => ({ width: 300, collapsed: false }) };
  const profiles = new PanelProfiles(root, viewer, panel, () => {});
  const writes = [];
  profiles.storage = { mode: 'test', read: async () => null, write: async text => { writes.push(text); } };
  profiles.render = () => {};
  t.mock.method(console, 'error', () => {});
  try {
    await profiles.initialize();
    runtime.walkSpeed = 2.2;
    runtime.water.flowSpeed = NaN;
    save.dispatchEvent(new Event('click'));
    await profiles.queue;
    assert.equal(profiles.history.selected, 'city00');
    profiles.autosave(true);
    await profiles.queue;
    assert.equal(profiles.history.selected, 'city00');
    assert.equal(writes.length, 1);
  } finally {
    profiles.dispose();
  }
});
test('profile master mouse sensitivity is optional and bounded independently of per-axis settings',()=>{
 assert.equal(validViewerSettings(citySettings()),true);
 for(const value of [.5,1.5,2]) assert.equal(validViewerSettings({...citySettings(),mouseSensitivity:value}),true);
 for(const value of [0,2.1,NaN,null,'1.5']) assert.equal(validViewerSettings({...citySettings(),mouseSensitivity:value}),false);
});
test('runtime contract rejects corrupt or out of range settings before applying',()=>{
 assert.equal(validViewerSettings(citySettings()),true);
 for(const mutate of [s=>s.walkSpeed=NaN,s=>s.sensitivity.firstVertical=0,s=>s.traffic.npcCount=25,s=>s.particles.lightIntensity=201,s=>s.water.quality='ultra',s=>s.scenes.city.solar.hour=24,s=>s.lampDetection.radius=-1,s=>s.expression.speech='x'.repeat(161),s=>delete s.scenes.city,s=>s.following=1]){
  const s=citySettings();mutate(s);assert.equal(validViewerSettings(s),false);
 }
 const s=citySettings(); s.scenes.city.solar.latitude=-90;assert.equal(validViewerSettings(s),true);
});

test('terrain profiles roundtrip with bounded settings while original city profiles remain valid',()=>{
 const s=citySettings(); s.environment='terrain';
 s.scenes.terrain={...structuredClone(s.scenes.city),terrain:{quality:'low',wind:false}};
 assert.equal(validViewerSettings(s),true);
 const h=new ProfileHistory(); assert.equal(h.save('terrain',s,1),'terrain00');
 assert.ok(parseProfiles(JSON.stringify(h.data),validViewerSettings));
 assert.ok(validViewerSettings(citySettings()));
 for(const patch of [{quality:'ultra'},{wind:1}]) {
  const bad=structuredClone(s);Object.assign(bad.scenes.terrain.terrain,patch);
  assert.equal(validViewerSettings(bad),false);
 }
});

test('camera position, orbit target, look offsets and projectile direction roundtrip in v1 profiles', () => {
  const settings = citySettings();
  settings.cameraPose = { position: [7, 4, 9], target: [1, 2, 3], yaw: -.4, pitch: .2, zoom: 1.5 };
  settings.projectileAim = 'camera';
  const history = new ProfileHistory();
  history.change(settings);
  history.save('city', settings);
  const restored = parseProfiles(JSON.stringify(history.data), validViewerSettings);
  assert.deepEqual(restored.temp.settings, settings);
  assert.deepEqual(restored.profiles[0].settings, settings);
  assert.equal(validViewerSettings(citySettings()), true);
  for (const patch of [{ position: [1, 2] }, { target: [1, 2, Infinity] }, { zoom: 0 }]) {
    assert.equal(validViewerSettings({ ...settings, cameraPose: { ...settings.cameraPose, ...patch } }), false);
  }
  assert.equal(validViewerSettings({ ...settings, projectileAim: 'invalid' }), false);
});
test('flight profiles validate and roundtrip without migrating existing v1 city data',()=>{
 const s=citySettings();s.environment='flight';s.scenes.flight=structuredClone(s.scenes.city);
 assert.equal(validViewerSettings(s),true);
 const h=new ProfileHistory();h.save('flight',s,1);
 assert.ok(parseProfiles(JSON.stringify(h.data),validViewerSettings));
 const bad=structuredClone(s);bad.scenes.flight.lights=[{id:'illegal'}];assert.equal(validViewerSettings(bad),false);
 assert.equal(validViewerSettings(citySettings()),true);
});
test('profiles preserve the dressing room snapshot as both the active and a visited scene', () => {
  const city = citySettings();
  city.scenes['dressing-room'] = structuredClone(city.scenes.city);
  const dressingRoom = { ...city, environment: 'dressing-room' };
  const history = new ProfileHistory();
  history.save('dressing-room', dressingRoom);
  history.save('city', city);
  const restored = parseProfiles(JSON.stringify(history.data), validViewerSettings);
  assert.deepEqual(restored.profiles.map(profile => profile.settings), [dressingRoom, city]);

  for (const invalid of [{ headlamp: {} }, { lights: [{ id: 'sun' }] }]) {
    const bad = structuredClone(city);
    Object.assign(bad.scenes['dressing-room'], invalid);
    assert.equal(validViewerSettings(bad), false);
  }
});
test('OPFS refusal writes fallback and newer fallback wins on reload',async()=>{
 let primary=null,secondary=null;const factories=[async()=>({name:'OPFS test',read:async()=>primary,write:async()=>{throw Error('denied')}}),async()=>({name:'IndexedDB test',read:async()=>secondary,write:async t=>{secondary=t;}})];
 const store=new ProfileStorage(factories);await store.read();await store.write('{"temp":{"createdAt":2},"profiles":[]}');assert.match(store.mode,/IndexedDB/);
 primary='{"temp":{"createdAt":1},"profiles":[]}';const reloaded=new ProfileStorage(factories);assert.equal(await reloaded.read(),secondary);
 primary='{broken';const damaged=new ProfileStorage(factories);assert.equal(await damaged.read(),'{broken');
});

test('swim appearance round-trips in v1 profiles and rejects unsupported combinations', () => {
 const original = citySettings();
 const settings = citySettings();
 settings.environment = 'swim';
 settings.scenes.swim = structuredClone(settings.scenes.city);
 settings.swimAppearance = { pose: 'jellyfish', outfit: 'scuba' };
 const history = new ProfileHistory();
 history.save('city', original);
 history.save('swim', settings);
 const restored = parseProfiles(JSON.stringify(history.data), validViewerSettings);
 assert.deepEqual(restored.profiles[1].settings.swimAppearance, settings.swimAppearance);
 assert.equal(restored.profiles[0].settings.swimAppearance, undefined);
 for (const invalid of [null, { pose: 'crawl', outfit: 'scuba' }, { pose: 'dive', outfit: 'streetwear' }]) {
   assert.equal(validViewerSettings({ ...settings, swimAppearance: invalid }), false);
 }
});

function profilePanel(t, apply) {
  const document = Object.assign(new EventTarget(), { querySelector: () => null, createElement: () => ({}) });
  const priorDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true });
  t.after(() => {
    if (priorDocument) Object.defineProperty(globalThis, 'document', priorDocument);
    else delete globalThis.document;
  });

  const select = Object.assign(new EventTarget(), { value: 'temp', replaceChildren() {}, append() {} });
  const status = { textContent: '' };
  const controls = {
    '#panel-profile': select, '#profile-status': status,
    '#panel-save': new EventTarget(), '#panel-reset': new EventTarget(),
  };
  const root = Object.assign(new EventTarget(), {
    querySelector: key => controls[key], querySelectorAll: () => [], inert: false,
  });
  const runtime = citySettings();
  const layout = { width: 300, collapsed: false, open: {} };
  const sync = t.mock.fn();
  const capture = t.mock.fn(() => runtime);
  const viewer = { getPanelSettings: capture, applyPanelSettings: t.mock.fn(apply) };
  const panel = new PanelProfiles(root, viewer, { getSettings: () => layout, applySettings() {} }, sync);
  const history = new ProfileHistory();
  history.reset({ runtime, fields: {}, layout });
  history.save('city', { runtime: { ...runtime, walkSpeed: 3 }, fields: {}, layout });
  const stored = JSON.stringify(history.data);
  panel.storage.read = async () => stored;
  const write = t.mock.method(panel.storage, 'write', async () => {});
  t.after(() => panel.dispose());
  return { panel, select, status, sync, capture, write, viewer };
}

test('failed profile restore keeps the previous selection and leaves storage untouched', async t => {
  const fixture = profilePanel(t, async settings => {
    if (settings.walkSpeed === 3) throw Error('Character needs more clearance');
  });
  await fixture.panel.initialize();
  fixture.select.value = 'city00';
  fixture.select.dispatchEvent(new Event('change'));
  await fixture.panel.queue;
  assert.equal(fixture.select.value, 'temp');
  assert.equal(fixture.write.mock.callCount(), 0);
  assert.match(fixture.status.textContent, /Character needs more clearance/);
});

test('disposing during initial restore prevents late UI synchronization and capture', async t => {
  const entered = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const fixture = profilePanel(t, () => { entered.resolve(); return finish.promise; });
  const initialization = fixture.panel.initialize();
  await entered.promise;
  const captures = fixture.capture.mock.callCount();
  fixture.panel.dispose();
  finish.resolve();
  await initialization;
  assert.equal(fixture.sync.mock.callCount(), 0);
  assert.equal(fixture.capture.mock.callCount(), captures);
});

test('successful profile restore commits selection and temp only after applying', async t => {
  const entered = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const fixture = profilePanel(t, async settings => {
    if (settings.walkSpeed === 3) {
      entered.resolve();
      await finish.promise;
    }
  });
  await fixture.panel.initialize();
  fixture.select.value = 'city00';
  fixture.select.dispatchEvent(new Event('change'));
  await entered.promise;
  assert.equal(fixture.write.mock.callCount(), 0);
  finish.resolve();
  await fixture.panel.queue;
  assert.equal(fixture.select.value, 'city00');
  assert.equal(fixture.write.mock.callCount(), 1);
  const saved = JSON.parse(fixture.write.mock.calls[0].arguments[0]);
  assert.equal(saved.temp.settings.runtime.walkSpeed, 1.8);
});
