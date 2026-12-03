import type { ViewerApp } from '../engine/ViewerApp';
import type { ViewerSettings } from '../settings/ViewerSettings';
import { validViewerSettings } from '../settings/validateViewerSettings.ts';
import { ProfileHistory, parseProfiles } from '../settings/PanelProfiles.ts';
import { ProfileStorage } from '../settings/ProfileStorage.ts';
import { sanitizePanelSnapshot } from '../settings/sanitizePanelSnapshot.ts';
import type { ControlPanel } from './ControlPanel';
import type { FpsBoundary } from './FpsHealth';

interface PanelSettings {
  runtime: ViewerSettings;
  fields: Record<string, string | boolean>;
  layout: { width: number; collapsed: boolean; open: Record<string, boolean> };
}
export const profileControlsContent = `<div class="profile-toolbar">
  <button id="panel-reset" type="button">Panel.Reset</button>
  <label class="sr-only" for="panel-profile">Panel profile</label><select id="panel-profile"><option value="temp">temp</option></select>
  <button id="panel-save" type="button">Save</button></div>
  <p id="profile-status" class="hint" role="status">Loading local profiles…</p>
  <p class="hint profile-help">Profiles stay in this browser for this site address and port. Save also downloads a 3D debug JSON.</p>`;

function downloadDebugJson(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-3d-debug.json`;
  try { link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}

export class PanelProfiles {
  private history = new ProfileHistory<PanelSettings>();
  private readonly storage = new ProfileStorage();
  private readonly events = new AbortController();
  private readonly select: HTMLSelectElement;
  private readonly status: HTMLElement;
  private readonly buttons: HTMLButtonElement[];
  private readonly defaults: PanelSettings;
  private busy = true;
  private protectedRead = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private integrityTimer: ReturnType<typeof setInterval> | undefined;
  private automaticPending = false;
  private automaticRequested = false;
  private queue: Promise<void> = Promise.resolve();
  private last = '';
  private issues = '';
  private savedIssues = '';
  private usingPreviousSnapshot = false;
  private message = '';
  private readonly lastValid = new Map<ViewerSettings['environment'], PanelSettings>();
  private lastKnownGood: PanelSettings | undefined;
  constructor(private readonly root: HTMLElement, private readonly viewer: ViewerApp,
    private readonly panel: ControlPanel, private readonly sync: (settings: ViewerSettings) => void,
    private readonly settled: () => Promise<void> = () => Promise.resolve()) {
    this.select = root.querySelector<HTMLSelectElement>('#panel-profile')!;
    this.status = root.querySelector<HTMLElement>('#profile-status')!;
    this.buttons = ['panel-save','panel-reset'].map(id=>root.querySelector<HTMLButtonElement>('#'+id)!);
    this.defaults = this.checkedCapture();
    this.last = JSON.stringify(this.defaults);
    this.disable(true);
  }
  private fields(): (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] {
    return [...this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input[id],select[id],textarea[id]')]
      .filter(el => el.id !== 'auto-run' && el.id !== 'panel-profile');
  }
  private details(): HTMLDetailsElement[] { return [...this.root.querySelectorAll<HTMLDetailsElement>('details[id]')]; }
  private capture(): PanelSettings {
    const fields: PanelSettings['fields'] = {};
    for (const el of this.fields()) fields[el.id] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
    return { runtime: this.viewer.getPanelSettings(), fields,
      layout: { ...this.panel.getSettings(), open: Object.fromEntries(this.details().map(el=>[el.id,el.open])) } };
  }
  downloadFpsSnapshot(boundary: FpsBoundary, viewport: HTMLElement): void {
    const panel = this.capture();
    const capturedAt = new Date().toISOString();
    const debug = this.viewer.capture3DDebug(panel.runtime);
    const timestamp = capturedAt.replace(/[:.]/g, '-');
    downloadDebugJson(`fps-${boundary.from}-to-${boundary.to}-${timestamp}`,
      JSON.stringify({ version: 1, capturedAt, performance: boundary, panel, ...debug,
        viewport: { floating: viewport.hasAttribute('data-floating'), width: viewport.clientWidth, height: viewport.clientHeight } }, null, 2));
  }
  private valid = (value: unknown): value is PanelSettings => {
    if (!value || typeof value !== 'object') return false;
    const s = value as PanelSettings;
    return validViewerSettings(s.runtime) && !!s.fields && typeof s.fields==='object' && !Array.isArray(s.fields) &&
      Object.entries(s.fields).length<=200 && Object.entries(s.fields).every(([key,v]) => key.length<100 && (typeof v==='boolean'||typeof v==='string'&&v.length<=20000)) &&
      !!s.layout && Number.isFinite(s.layout.width) && s.layout.width>=260 && s.layout.width<=520 && typeof s.layout.collapsed==='boolean' &&
      !!s.layout.open && typeof s.layout.open==='object' && Object.keys(s.layout.open).length<=20000 && Object.values(s.layout.open).every(v=>typeof v==='boolean');
  };
  private recover = (value: unknown): PanelSettings | undefined => {
    const { value: sanitized, issues } = sanitizePanelSnapshot(value);
    if (issues.length) this.reportIssues(issues);
    if (issues.length && this.valid(sanitized) && !sanitizePanelSnapshot(sanitized).issues.length) return sanitized;
  };
  private disable(value: boolean): void { this.select.disabled=value; this.buttons.forEach(b=>b.disabled=value); }
  private report(message = this.message): void {
    if (this.events.signal.aborted) return;
    this.message = message;
    const status = [this.storage.mode, message, this.issues].filter(Boolean).join(' · ');
    if (this.status.textContent !== status) this.status.textContent = status;
  }
  private reportIssues(issues: string[]): void {
    const summary = issues.slice(0, 5).join(', ') + (issues.length > 5 ? ` (+${issues.length - 5})` : '');
    const notice = summary ? `Invalid panel values: ${summary}` : '';
    if (this.issues !== notice) {
      this.issues = notice;
      if (notice) console.error('Invalid panel values', issues);
      else this.savedIssues = '';
      this.report();
    }
  }
  private checkedCapture(): PanelSettings {
    const raw = this.capture();
    const previous = this.lastValid.get(raw.runtime?.environment);
    const latest = previous ?? this.defaults;
    const { value, issues } = sanitizePanelSnapshot(raw, latest);
    this.reportIssues(issues);
    if (this.valid(value) && (issues.length === 0 || sanitizePanelSnapshot(value).issues.length === 0)) {
      this.usingPreviousSnapshot = false;
      this.lastValid.set(value.runtime.environment, value);
      this.lastKnownGood = value;
      return value;
    }
    const fallback = previous ?? this.lastKnownGood;
    if (issues.length && fallback) {
      this.usingPreviousSnapshot = true;
      return fallback;
    }
    throw Error('Invalid panel settings; no valid snapshot to save');
  }
  private render(): void {
    this.select.replaceChildren();
    for (const name of ['temp', ...this.history.data.profiles.slice().reverse().map(p=>p.name)]) {
      const option=document.createElement('option'); option.value=option.textContent=name; this.select.append(option);
    }
    this.select.value=this.history.selected;
  }
  private async persist(explicit = false, message = 'Saved'): Promise<boolean> {
    if (this.protectedRead && !explicit) { this.report('Not saved · damaged file kept; Save or Panel.Reset to replace'); return false; }
    if (this.events.signal.aborted) return false;
    await this.storage.write(JSON.stringify(this.history.data, null, 2));
    if (this.events.signal.aborted) return false;
    this.protectedRead=false; this.report(message); return true;
  }
  private async apply(settings: PanelSettings, reset = false): Promise<void> {
    const signal = this.events.signal;
    try {
      await this.viewer.applyPanelSettings(settings.runtime, reset, signal);
    } catch (error) {
      if (!signal.aborted) this.sync(this.viewer.getPanelSettings());
      throw error;
    }
    if (signal.aborted) return;
    const autoLowerResolution = this.root.querySelector<HTMLInputElement>('#auto-lower-resolution');
    if (autoLowerResolution) autoLowerResolution.checked = settings.fields['auto-lower-resolution'] !== false;
    this.sync(settings.runtime);
    for (const el of this.fields()) {
      // Applied settings are synchronized from the viewer; these fields also hold unapplied edits.
      if (!/^(particle-|position-|tour-|object-(pattern$|ranges$))/.test(el.id)) continue;
      const value=settings.fields[el.id] ?? this.defaults.fields[el.id];
      if (typeof value==='boolean' && el instanceof HTMLInputElement && el.type==='checkbox') el.checked=value;
      else if (typeof value==='string') el.value=value;
    }
    for (const el of this.details()) el.open=settings.layout.open[el.id] ?? this.defaults.layout.open[el.id] ?? false;
    this.panel.applySettings(settings.layout);
    this.last=JSON.stringify(this.checkedCapture());
  }
  private enqueue(operation: () => Promise<void>, exclusive = true): void {
    this.queue=this.queue.then(async()=>{
      if (this.events.signal.aborted) return;
      if (exclusive) { this.busy=true; this.disable(true); this.root.inert=true; }
      try { await operation(); }
      catch(error) { this.report('Not saved / applied · '+(error instanceof Error?error.message:'Unknown error')); }
      finally {
        if (exclusive && !this.events.signal.aborted) {
          this.root.inert=false; this.busy=false; this.disable(false); this.render();
        }
      }
    });
  }
  changed(): void {
    if (this.busy || this.events.signal.aborted) return;
    if (this.timer!==undefined) clearTimeout(this.timer);
    this.timer=setTimeout(()=>{
      this.timer=undefined;
      this.autosave();
    },120);
  }
  private autosave(checkOnly = false): void {
    if (this.busy || this.events.signal.aborted) return;
    if (this.automaticPending) {
      if (!checkOnly) this.automaticRequested = true;
      return;
    }
    this.automaticPending = true;
    this.enqueue(async () => {
      try {
        await this.settled();
        if (this.events.signal.aborted) return;
        const settings = this.checkedCapture();
        if (checkOnly && !this.issues) return;
        const serialized = JSON.stringify(settings);
        const newIssue = !!this.issues && this.issues !== this.savedIssues;
        if (serialized === this.last && !newIssue) return;
        if (this.issues) this.history.reset(settings);
        else this.history.change(settings);
        this.render();
        const message = this.usingPreviousSnapshot ? 'Saved previous valid settings to temp'
          : this.issues ? 'Saved valid settings to temp' : 'Autosaved to temp';
        if (await this.persist(false, message)) {
          this.last = serialized;
          this.savedIssues = this.issues;
        }
      } finally {
        this.automaticPending = false;
        if (this.automaticRequested) {
          this.automaticRequested = false;
          this.autosave();
        }
      }
    }, false);
  }
  async initialize(): Promise<void> {
    this.root.inert = true;
    try {
      const text=await this.storage.read();
      if (this.events.signal.aborted) return;
      let recoveredIssues = '';
      if (text!==null) {
        try {
          this.history = new ProfileHistory(parseProfiles(text,
            (value): value is PanelSettings => this.valid(value) && !sanitizePanelSnapshot(value).issues.length,
            this.recover));
        }
        catch(error) { this.protectedRead=true; throw error; }
        recoveredIssues = this.issues;
      }
      const initial=this.history.data.temp ?? this.history.data.profiles.at(-1);
      if(initial) {
        await this.apply(initial.settings);
        if (this.events.signal.aborted) return;
        this.history.loaded(initial.name,this.checkedCapture());
      }
      if (recoveredIssues) {
        this.issues = recoveredIssues;
        await this.persist(false, 'Saved repaired profiles');
      } else this.report('Ready');
    } catch(error) { this.report('Not restored · '+(error instanceof Error?error.message:'Storage error')); }
    if (this.events.signal.aborted) return;
    this.root.inert=false; this.busy=false; this.disable(false); this.render();
    this.integrityTimer = setInterval(() => {
      if (!document.hidden) this.autosave(true);
    }, 1000);
    const options={signal:this.events.signal};
    const save = this.buttons[0]!, reset=this.buttons[1]!;
    save.addEventListener('click',()=>this.enqueue(async()=>{
      await this.settled();
      if (this.events.signal.aborted) return;
      const settings=this.checkedCapture();
      if (this.usingPreviousSnapshot) {
        this.history.reset(settings);
        await this.persist(false, 'Saved previous valid settings to temp');
        return;
      }
      if (JSON.stringify(settings)!==this.last) this.history.change(settings);
      const name = this.history.save(settings.runtime.environment,settings);
      if (!await this.persist(true)) return;
      this.last=JSON.stringify(settings);
      try {
        const debug = this.viewer.capture3DDebug(settings.runtime);
        downloadDebugJson(name, JSON.stringify({ version: 1, profile: name, capturedAt: new Date().toISOString(), ...debug }, null, 2));
        this.report(`Saved · ${name}-3d-debug.json download requested`);
      } catch (error) {
        this.report('Profile saved · 3D debug export failed');
        console.error('3D debug export failed', error);
      }
    }),options);
    reset.addEventListener('click',()=>this.enqueue(async()=>{
      await this.settled();
      if (this.events.signal.aborted) return;
      await this.apply(this.defaults,true);
      if (this.events.signal.aborted) return;
      this.history.reset(this.checkedCapture()); await this.persist(true);
    }),options);
    this.select.addEventListener('change',()=>{
      const name=this.select.value;
      this.enqueue(async()=>{
        await this.settled();
        if (this.events.signal.aborted) return;
        const previous = this.checkedCapture();
        await this.apply(this.history.restoreTarget(name));
        if (this.events.signal.aborted) return;
        this.history.select(name, previous);
        this.history.loaded(name, this.checkedCapture());
        await this.persist();
      });
    },options);
    for (const type of ['input','change','click','keyup','pointerup','compositionend'] as const) {
      document.addEventListener(type,event=>{
        if (event.target instanceof Element && event.target.closest('.profile-toolbar')) return;
        if (event instanceof InputEvent && event.isComposing) return;
        this.changed();
      },options);
    }
    this.root.addEventListener('toggle',()=>this.changed(),{...options,capture:true});
    const viewport = document.querySelector('.viewport');
    for (const type of ['wheel', 'pointermove'] as const) {
      viewport?.addEventListener(type, event => {
        if (event instanceof PointerEvent && event.buttons === 0 && !document.pointerLockElement) return;
        this.changed();
      }, {...options, capture: true, passive: true});
    }
  }
  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.integrityTimer !== undefined) clearInterval(this.integrityTimer);
    this.events.abort();
  }
}
