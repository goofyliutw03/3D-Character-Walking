import { isEnvironmentId } from '../scene/EnvironmentId.ts';
import type { ViewerApp } from '../engine/ViewerApp';

type SceneViewer = Pick<ViewerApp, 'selectEnvironment' | 'environmentId' | 'cityFeatures' |
  'waterwayGateClosed' | 'getSwimAppearance' | 'getTerrainSettings' | 'getTimeOfDay'>;

interface SceneHooks {
  syncDressingRoom(): void;
  syncSolar(): void;
  syncHeadlamp(): void;
  syncEnvironmentLights(): void;
  syncLampControls(): void;
  changed(): void;
}

export class SceneControls {
  private request = 0;
  private operation = Promise.resolve();

  constructor(private readonly viewer: SceneViewer, private readonly environment: HTMLSelectElement,
    private readonly environmentStatus: HTMLElement, private readonly viewport: HTMLElement,
    private readonly lampFieldset: HTMLElement, private readonly lighting: HTMLSelectElement,
    private readonly signal: AbortSignal, private readonly hooks: SceneHooks) {
    environment.addEventListener('change', () => { this.operation = this.changeEnvironment(); }, { signal });
  }

  settled(): Promise<void> { return this.operation; }

  private async changeEnvironment(): Promise<void> {
    const { environment, environmentStatus, viewer, signal, hooks } = this;
    const id = isEnvironmentId(environment.value) ? environment.value : 'city';
    const request = ++this.request;
    environmentStatus.textContent = 'Preparing environment…';
    let ready = false;
    try {
      ready = await viewer.selectEnvironment(id);
    } catch (error) {
      if (!signal.aborted && request === this.request) console.error('Environment switch failed', error);
    }
    if (signal.aborted || request !== this.request) return;
    this.sync(ready);
    hooks.changed();
  }

  sync(ready: boolean): void {
    const { viewer, environment, environmentStatus, viewport, lampFieldset, lighting, signal, hooks } = this;
    if (signal.aborted) return;
    const active = viewer.environmentId;
    const city = viewer.cityFeatures;
    const space = active === 'space';
    for (const id of ['position-snap', 'walk-speed']) document.querySelector<HTMLInputElement>(`#${id}`)!.disabled = space;
    for (const selector of ['label[for="position-snap"]', 'label[for="walk-speed"]', '#walk-speed', '#walk-speed-value', '#position-help']) {
      document.querySelector<HTMLElement>(selector)!.hidden = space;
    }
    document.querySelector<HTMLElement>('#space-position-help')!.hidden = !space;
    const waterway = active === 'waterway';
    const swim = active === 'swim' || active === 'pool' || waterway;
    const pool = active === 'pool';
    const gate = document.querySelector<HTMLButtonElement>('#waterway-gate')!;
    gate.hidden = !waterway;
    gate.textContent = viewer.waterwayGateClosed ? 'Open sluice gate' : 'Close sluice gate';
    environment.value = active;
    viewport.dataset.environment = active;
    const dressing = active === 'dressing-room';
    hooks.syncDressingRoom();
    environmentStatus.textContent = ready ? (dressing ? '化妝室已就緒。' : space ? 'Bounded space ready.' : waterway ? 'Underground waterway ready.' : pool ? 'Bounded Pool ready.' : swim ? 'Tidal Pool ready.' : active === 'room' ? '莊園豪宅已就緒。' : city ? 'City street ready.' : active === 'flight' ? 'Flight ready.' : active === 'terrain' ? 'Terrain ready.' : 'Cave ready.') : 'Could not switch. Current environment kept.';
    document.querySelector<HTMLElement>('#swim-controls')!.hidden = !swim;
    document.querySelector<HTMLElement>('#swim-controls')!.inert = !swim;
    document.querySelector('#swim-result')!.textContent = '';
    const appearance = viewer.getSwimAppearance();
    document.querySelector<HTMLSelectElement>('#swim-pose')!.value = appearance.pose;
    document.querySelector<HTMLSelectElement>('#swim-outfit')!.value = appearance.outfit;
    document.querySelector<HTMLSelectElement>('#swim-pose')!.disabled = pool || waterway;
    document.querySelector<HTMLSelectElement>('#swim-outfit')!.disabled = pool || waterway;
    document.querySelector<HTMLElement>('#flight-controls')!.hidden = active !== 'flight';
    document.querySelector<HTMLElement>('#flight-controls')!.inert = active !== 'flight';
    document.querySelector('#flight-result')!.textContent = '';
    const terrain = viewer.getTerrainSettings();
    document.querySelector<HTMLElement>('#terrain-controls')!.hidden = !terrain;
    document.querySelector<HTMLElement>('#terrain-controls')!.inert = !terrain;
    if (terrain) {
      document.querySelector<HTMLSelectElement>('#terrain-quality')!.value = terrain.quality;
      document.querySelector<HTMLInputElement>('#terrain-wind')!.checked = terrain.wind;
    }
    for (const id of ['city-buildings', 'traffic-simulation', 'water-feature', 'character-tour']) {
      const group = document.querySelector<HTMLElement>(`#function-${id}`)!;
      const visible = city || (swim && !waterway && id === 'water-feature');
      group.hidden = !visible;
      group.inert = !visible;
    }
    lampFieldset.hidden = !city;
    lampFieldset.inert = !city;
    lighting.value = viewer.getTimeOfDay();
    hooks.syncSolar();
    hooks.syncHeadlamp();
    hooks.syncEnvironmentLights();
    hooks.syncLampControls();
    document.querySelector('#water-feature-hint')!.textContent = swim ? 'Water quality also controls plants and bubbles.' : 'A small cascade at the far end of the street. Walk around the stone basin.';
    document.querySelector<HTMLElement>('label[for="water-lens"]')!.hidden = swim;
    document.querySelector<HTMLElement>('#water-lens-hint')!.hidden = swim;
    document.querySelector('.project-name')!.innerHTML = dressing ? '化妝室' : space ? 'Bounded space' : waterway ? 'Underground waterway' : pool ? 'Bounded pool <span>/</span> Validation area' : swim ? 'Tidal Pool <span>/</span> Validation area' : active === 'room' ? '莊園豪宅 <span>/</span> Manor estate' : city ? 'City street <span>/</span> Untitled scene' : active === 'flight' ? 'Bounded flight <span>/</span> Validation area' : active === 'terrain' ? 'Natural terrain <span>/</span> Validation area' : 'Underground <span>/</span> Validation area';
    document.querySelector('.scene-title .eyebrow')!.textContent = dressing ? '' : space ? 'ORBITAL RELAY' : waterway ? 'UNDERGROUND' : swim ? 'THE POOL' : active === 'room' ? 'THE ESTATE' : city ? 'THE NEIGHBORHOOD' : active === 'flight' ? 'THE AIRSPACE' : active === 'terrain' ? 'THE HILLS' : 'UNDERGROUND';
    document.querySelector('.scene-title h2')!.textContent = dressing ? '化妝室' : space ? 'Orbital Relay' : waterway ? 'Underground waterway' : pool ? 'Bounded pool' : swim ? 'Tidal Pool' : active === 'room' ? '莊園豪宅' : city ? 'Maple Avenue' : active === 'flight' ? 'Sky Range' : active === 'terrain' ? 'Wind Meadow' : 'Rock Chamber';
    document.querySelector('.scene-title p')!.textContent = dressing ? '切換裝備並試播角色動作。' : space ? 'Fly through the marked volume and around relay modules.' : waterway ? 'Enter and leave at the marked bank. Tap dry ground to navigate.' : pool ? 'Enter from the deck. Climb out at the marked edge.' : swim ? 'Walk off the gold platform to swim.' : active === 'room' ? '從前庭進入莊園，沿樓梯探索地下室、四層樓和屋頂陽台，或穿過後門前往花園。' : city ? 'A quiet street. An open canvas.' : active === 'flight' ? 'Finite airspace. Clear landings. Procedural clouds.' : active === 'terrain' ? 'Rolling ground. Shared heights. Moving grass.' : 'A walkable chamber with solid walls.';
  }
}
