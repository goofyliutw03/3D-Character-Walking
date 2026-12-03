import { environmentLightsContent } from './EnvironmentLightControls';
import { tourControlsContent } from './TourControls';
import { characterEditorContent } from './CharacterEditor';
import { solarControlsContent } from './SolarControls';
import { headlampControlsContent } from './HeadlampControls';
import { emotions, speechLimit } from '../expression/ExpressionManager';
import { renderFunctionTree } from './FunctionTree';
import { assetTransferContent } from './AssetTransfer.ts';

export function controlPanelContent(obstructionHint: string): string {
  return renderFunctionTree([
    { id: 'asset-library', label: '素材匯入與匯出', open: false, content: assetTransferContent },
    { id: 'character', label: 'Character', open: true, children: [
      { id: 'character-choice', label: 'Selection', open: true, content: `<span class="tag" id="character-source">LOADING</span><label class="select-label" for="character">Choose a character</label>
        <select id="character"><option value="man">Man</option><option value="woman">Woman</option><option value="child">Child</option></select>
        ` },
      { id: 'character-tour', label: 'Automatic tour', open: false, content: tourControlsContent },
      { id: 'auto-run', label: 'Automatic run', open: true, content: `<label class="toggle-row" for="auto-run"><span>Auto run</span><input id="auto-run" type="checkbox"></label>
        <button id="auto-run-resume" type="button" hidden>Resume auto run</button>
        <output id="auto-run-status" aria-live="polite">Off</output>
        <output id="mouse-lock-status" role="status">Mouse unlocked</output>
        <p class="hint">PC: Y starts and locks the mouse; Y stops and unlocks. Esc pauses and unlocks. Click the scene to retry lock. Mobile keeps touch gestures.</p>
        ${(['thirdHorizontal', 'thirdVertical', 'firstHorizontal', 'firstVertical'] as const).map((key, index) => `<label class="select-label" for="look-${key}">${['Third person horizontal','Third person vertical','First person horizontal','First person vertical'][index]} ×</label><input id="look-${key}" type="number" min="0.1" max="5" step="0.1" value="1">`).join('')}
        <button id="touch-reverse" type="button">反向 180°</button>
        <button id="touch-look-reset" type="button">鏡頭歸位</button>
        <p class="hint">手機自動奔跑：單指左右拖曳轉向，上下調整視角。雙指同向拖曳環繞觀察，張開拉近、捏合拉遠。拉近到底後繼續張開可進入第一人稱並暫停；單指拖曳觀看，捏合退出並恢復原跑停狀態。以 Auto run 開關及 Stop 控制奔跑。</p>
        <p class="hint">Focus the scene and press Y to start, resume, or stop auto run. In first and third person, move the mouse to look around while stationary. While auto running in first person, third person, or fisheye, move the mouse to steer and tilt the view. Hold Ctrl to look around while keeping your heading. Middle click reverses and F1 resets the view. Zoom fully in from third person or fisheye, then scroll in again to inspect in first person. Press Y to run from there or scroll out to return.</p>` },
      { id: 'character-editor', label: 'Position & manual speed', open: false, content: characterEditorContent },
      { id: 'character-assets', label: 'Asset & action status', open: false, content: `<p class="hint" id="character-asset-hint">Loading a local rigged character. Procedural preview is available.</p>
        <a class="asset-credits" href="/assets/characters/ATTRIBUTION.md" target="_blank" rel="noopener">Character sources & modifications ↗</a>
        <p id="character-status" class="character-status" role="status" aria-live="polite" aria-atomic="true">Man · Idle</p>
        <p class="hint">Movement controls are below the scene. Keyboard: WASD / arrows, Shift to run, Space to jump. Directions follow the street axes. Keyboard-activate a direction to keep moving; Stop ends it.</p>` }
    ] },
    { id: 'expression', label: 'Expression', open: false, children: [
      { id: 'mood', label: 'Mood', open: true, content: `<label class="select-label" for="emotion">Mood</label>
        <select id="emotion">${Object.entries(emotions).map(([value, mood]) => `<option value="${value}">${mood.icon ? `${mood.icon} ` : ''}${mood.label}</option>`).join('')}</select>
        ` },
      { id: 'speech', label: 'Speech bubble', open: true, content: `<label class="select-label" for="speech">Your character’s words</label>
        <textarea id="speech" rows="3" aria-describedby="speech-help speech-count" placeholder="A thought for the neighborhood…"></textarea>
        <div class="speech-toolbar"><span id="speech-count">0 / ${speechLimit}</span><button id="clear-speech" type="button">Clear speech</button></div>
        <p id="speech-help" class="hint">Up to 160 characters. Saved with panel profiles in this browser. Your character stops while you edit. Overlays are hidden in First person.</p>
        <p id="expression-status" class="expression-status" role="status" aria-live="polite" aria-atomic="true">Mood: None. No speech.</p>` }
    ] },
    { id: 'particles', label: 'Particle interaction', open: false, children: [
      { id: 'actors', label: 'Caster & Target', open: true, content: `<label for="projectile-aim">Projectile direction</label>
        <select id="projectile-aim"><option value="target">Toward Target</option><option value="camera">Along camera view</option></select>
        <p id="target-status" role="status" aria-live="polite">Target · Loading · procedural preview</p>
        <button id="retry-target" type="button" hidden>Retry target</button>
        ` },
      { id: 'particle-appearance', label: 'Appearance', open: true, content: `<div class="particle-settings"><label for="particle-color">Color<input id="particle-color" type="color" value="#66ddff"></label><label for="particle-size">Size · m<input id="particle-size" type="number" min="0.03" max="0.5" step="0.01" value="0.14"></label></div>` },
      { id: 'particle-lighting', label: 'Light', open: true, content: `<div class="particle-settings">
        <label class="toggle-row" for="particle-light-enabled"><span>Light up surroundings</span><input id="particle-light-enabled" type="checkbox" checked></label>
        <label for="particle-light-color">Light color<input id="particle-light-color" type="color" value="#66ddff"></label>
        <label for="particle-light-intensity">Intensity · cd<input id="particle-light-intensity" type="number" min="0" max="200" step="1" value="20"></label>
        <label for="particle-light-radius">Light radius · m<input id="particle-light-radius" type="number" min="0.1" max="30" step="0.1" value="5"></label>
        <label for="particle-light-decay">Decay<input id="particle-light-decay" type="number" min="0" max="4" step="0.1" value="2"></label>
        </div><p class="hint">Up to 8 effects light their surroundings at once. Extra shots still appear; lighting resumes as slots become free. No light shadows.</p>` },
      { id: 'particle-motion', label: 'Motion & limits', open: true, content: `<div class="particle-settings"><label for="particle-speed">Speed · m/s<input id="particle-speed" type="number" min="0.5" max="30" step="0.5" value="8"></label><label for="particle-lifetime">Lifetime · s<input id="particle-lifetime" type="number" min="0.1" max="10" step="0.1" value="3"></label><label for="particle-limit">Effect limit<input id="particle-limit" type="number" min="1" max="128" step="1" value="32"></label></div>
        <button id="apply-particles" type="button">Apply settings</button>
        <p id="particle-settings-status" class="hint" role="status" aria-live="polite">Settings apply to new shots.</p>` }
    ] },
    { id: 'camera', label: 'Camera', open: false, children: [
      { id: 'camera-views', label: 'View presets', open: true, content: `<div class="camera-options" role="group" aria-label="Camera views">
          <button data-camera="overview" aria-pressed="true"><span class="view-icon">◇</span><span>Overview<small>See the whole neighborhood</small></span><span class="selection-dot"></span></button>
          <button data-camera="street" aria-pressed="false"><span class="view-icon">↗</span><span>Street level<small>Step into the scene</small></span><span class="selection-dot"></span></button>
          <button data-camera="overhead" aria-pressed="false"><span class="view-icon">⊞</span><span>From above<small>A bird’s-eye perspective</small></span><span class="selection-dot"></span></button>
          <button data-camera="first-person" aria-pressed="false"><span class="view-icon">◎</span><span>First person<small>See through your character’s eyes</small></span><span class="selection-dot"></span></button>
          <button data-camera="third-person" aria-pressed="false"><span class="view-icon">◉</span><span>Third person<small>Follow behind your character</small></span><span class="selection-dot"></span></button>
          <button data-camera="front" aria-pressed="false"><span class="view-icon">◌</span><span>Front<small>Face your character</small></span><span class="selection-dot"></span></button>
          <button data-camera="character-overhead" aria-pressed="false"><span class="view-icon">⊙</span><span>Character overhead<small>Look straight down at your character</small></span><span class="selection-dot"></span></button>
          <button data-camera="low-angle" aria-pressed="false"><span class="view-icon">↟</span><span>Low angle<small>A view from near the ground</small></span><span class="selection-dot"></span></button>
          <button data-camera="fisheye" aria-pressed="false"><span class="view-icon">◍</span><span>Fisheye<small>160° circular wide view</small></span><span class="selection-dot"></span></button>
        </div>` },
      { id: 'camera-follow', label: 'Follow', open: true, content: `<span class="tag" id="camera-mode">ORBIT</span><label class="toggle-row follow-row" for="follow"><span>Follow character</span><input id="follow" type="checkbox"></label>
        <p class="hint" id="camera-hint">Choose a starting angle, then explore.</p>
        ` },
      { id: 'camera-obstruction', label: 'Objects block mode', open: true, content: `<label class="select-label" for="obstruction-mode">Objects block mode</label>
        <select id="obstruction-mode" aria-describedby="obstruction-hint">
          <option value="zoom">1 · Auto zoom (default)</option>
          <option value="transparent">2 · Transparent blockers · 75%</option>
          <option value="wireframe">3 · Wireframe scene</option>
          <option value="xray">4 · X-ray character · 50%</option>
        </select>
        <p class="hint" id="obstruction-hint">${obstructionHint}</p>
        <label class="toggle-row" for="ground-penetration"><span>點擊穿透環境</span><input id="ground-penetration" type="checkbox" checked aria-describedby="ground-penetration-hint"></label>
        <p class="hint" id="ground-penetration-hint">開啟時點地可穿透牆壁與天花板；關閉時環境會遮擋點擊。角色與指定控制物件仍會攔截。</p>
        ` }
    ] },
    { id: 'scene', label: 'Scene display', open: false, children: [
      { id: 'fps-diagnostics', label: '效能記錄', open: true, content: `<label class="toggle-row" for="auto-lower-resolution"><span>Auto lower 3D model resolution if FPS &lt; 30</span><input id="auto-lower-resolution" type="checkbox" checked aria-describedby="auto-lower-resolution-hint"></label>
        <p class="hint" id="auto-lower-resolution-hint">低於 30 FPS 時降低 3D 畫面解析度。取消勾選即恢復原始解析度。</p>
        <label class="toggle-row" for="fps-recording"><span>自動下載 FPS 診斷 JSON</span><input id="fps-recording" type="checkbox" aria-describedby="fps-recording-hint"></label>
        <p class="hint" id="fps-recording-hint">FPS 跨越 30 或 15 門檻時，記錄 Panel 與 3D 狀態。瀏覽器可能要求允許自動下載。</p>
        <p class="hint" id="fps-recording-status" role="status"></p>` },
      { id: 'environment', label: 'Environment', open: true, content: `<label class="select-label" for="environment">Active environment</label>
        <select id="environment"><option value="city">City street</option><option value="cave">Rock chamber</option><option value="terrain">Natural terrain</option><option value="flight">Bounded flight</option><option value="room">莊園豪宅</option><option value="swim">Tidal Pool</option><option value="pool">Bounded pool</option><option value="waterway">Underground waterway</option><option value="space">Bounded space</option><option value="dressing-room">化妝室</option></select>
        <fieldset id="swim-controls" hidden><legend>Swimming</legend>
          <label for="swim-pose">游泳姿態</label>
          <select id="swim-pose"><option value="breaststroke">蛙式</option><option value="dive">一般潛水</option><option value="jellyfish">水母漂浮</option></select>
          <label for="swim-outfit">水域服裝</label>
          <select id="swim-outfit"><option value="swimwear">運動泳裝</option><option value="scuba">潛水裝</option></select>
          <p id="swim-status" class="hint" role="status"></p>
          <p class="hint">第三人稱與魚眼：Y 啟停自動游泳，滑鼠俯仰控制深度，I／O 螺旋下潛或上升。水面朝金色平台游動可上岸。</p>
          <button id="swim-exit" type="button">Climb onto the platform</button>
          <p id="swim-climb-hint" class="hint"></p>
          <button id="waterway-gate" type="button" hidden>Close sluice gate</button>
          <p id="swim-result" class="hint" role="status"></p>
        </fieldset>
        <fieldset id="flight-controls" hidden><legend>Flight mode</legend>
          <button id="flight-takeoff" type="button">Take off</button><button id="flight-land" type="button">Land below · 2m</button>
          <p class="hint">WASD / arrows: world directions. E / Space: ascend. Q: descend. Shift / Run: boost (24m/s); cruise 8m/s. Release to slow; Stop brakes. Upright posture uses the existing Jump animation fallback.</p>
          <p id="flight-status" class="hint" role="status">Flight ready.</p>
          <p id="flight-result" class="hint" role="status"></p>
        </fieldset>
        <fieldset id="terrain-controls" hidden><legend>Terrain vegetation</legend>
          <label for="terrain-quality">Vegetation quality</label><select id="terrain-quality"><option value="standard">Standard · 384 grass clumps</option><option value="low">Low · 96 grass clumps</option></select>
          <label><input id="terrain-wind" type="checkbox" checked> Grass wind</label>
          <p class="hint">Static hills share movement, picking and shadow heights. Quality changes vegetation only; reduced motion freezes wind.</p>
        </fieldset>
        <button id="scan-environment" type="button">Scan environment</button>
        <p id="environment-status" class="hint" role="status">City street ready.</p>` },
      { id: 'city-buildings', label: 'City buildings', open: true, content: `<p id="building-status" class="hint" role="status" aria-live="polite">Loading original Blender buildings…</p><button id="retry-buildings" type="button" hidden>Retry buildings</button><a class="asset-credits" href="/assets/city/ATTRIBUTION.md" target="_blank" rel="noopener">Original buildings & hybrid scene credits ↗</a>` },
      { id: 'traffic-simulation', label: 'City traffic', open: false, content: `
        <label class="toggle-row" for="traffic-enabled"><span>Enable simulation</span><input id="traffic-enabled" type="checkbox"></label>
        <label class="toggle-row" for="traffic-paused"><span>Pause traffic & pedestrians</span><input id="traffic-paused" type="checkbox"></label>
        <div class="particle-settings"><label for="traffic-npcs">Pedestrians · 0–24<input id="traffic-npcs" type="number" min="0" max="24" step="1" value="6"></label>
        <label for="traffic-vehicles">Vehicles · 0–8<input id="traffic-vehicles" type="number" min="0" max="8" step="1" value="4"></label></div>
        <label class="toggle-row" for="traffic-lod"><span>Distance LOD</span><input id="traffic-lod" type="checkbox" checked></label>
        <div class="object-filter-actions"><button id="traffic-reset" type="button">Reset simulation</button></div>
        <p class="hint" id="traffic-status" role="status" aria-live="polite">Simulation off · 6 pedestrians · 4 vehicles.</p>
        <p class="hint">Procedural characters follow a surface NavMesh. Pedestrians take turns crossing; vehicles wait for clearance. Counts reset the simulation. Distant models use fewer parts. Your character and Target stay independent.</p>` },
      { id: 'scene-objects', label: 'Scene objects', open: false, content: '<div id="scene-object-inspector"></div>' },
      { id: 'atmosphere', label: 'Lighting & shadows', open: true, content: `<label class="select-label" for="lighting">Time of day</label>
        ${solarControlsContent}
        ${environmentLightsContent}
        ${headlampControlsContent}
        <select id="lighting"><option value="day">☀ &nbsp; Soft daylight</option><option value="evening">◐ &nbsp; Golden hour</option><option value="night">☾ &nbsp; Night</option></select>
        <label class="toggle-row" for="shadows"><span>Cast shadows</span><input id="shadows" type="checkbox" checked></label>
        <fieldset id="lamp-shadows" disabled aria-describedby="lamp-shadow-help"><legend>Night shadow lights</legend>
        <label class="toggle-row" for="lamp-shadow-auto"><span>陰影自動觸發偵測</span><input id="lamp-shadow-auto" type="checkbox"></label>
        <label class="select-label" for="lamp-shadow-radius">偵測半徑 · <output id="lamp-shadow-radius-value" for="lamp-shadow-radius">10 m</output></label>
        <input id="lamp-shadow-radius" type="range" min="1" max="30" step="0.5" value="10" disabled>
        ${[-4.4, 4.4].flatMap((x, side) => [-17, 3, 20].map((z, index) => {
          const id = side * 3 + index + 1;
          return `<label class="toggle-row" for="lamp-shadow-${id}"><span>Light ${id} · x ${x}, z ${z} m</span><input id="lamp-shadow-${id}" data-lamp-shadow="${id}" type="checkbox"${id === 2 ? ' checked' : ''}></label>`;
        })).join('')}</fieldset>
        <p id="lamp-shadow-help" class="hint">Night + Cast shadows only. Checked lights are candidates. Auto off: all cast simultaneously. Auto on: candidates within the full 3D radius cast. Clear all for no lamp shadows. Default: Light 2. More lights increase GPU cost. Selection stays when disabled.</p>` },
      { id: 'water-feature', label: 'Water feature', open: true, content: `
        <p id="water-feature-hint" class="hint">A small cascade at the far end of the street. Walk around the stone basin.</p>
        <label class="toggle-row" for="water-enabled"><span>Dynamic water</span><input id="water-enabled" type="checkbox" checked></label>
        <label class="toggle-row" for="water-paused"><span>Pause water animation</span><input id="water-paused" type="checkbox"></label>
        <label class="toggle-row" for="water-lens"><span>Camera mist & droplets</span><input id="water-lens" type="checkbox" checked></label>
        <p id="water-lens-hint" class="hint">Move the camera close to the cascade to catch a little spray. Droplets drain away when you leave.</p>
        <label class="select-label" for="water-quality">Water quality</label>
        <select id="water-quality"><option value="standard">Standard</option><option value="low">Low</option></select>
        <label class="select-label" for="water-wave">Wave strength · <output id="water-wave-value" for="water-wave">1.0</output></label>
        <input id="water-wave" type="range" min="0" max="2" step="0.1" value="1">
        <label class="select-label" for="water-flow">Flow speed · <output id="water-flow-value" for="water-flow">1.0</output></label>
        <input id="water-flow" type="range" min="0" max="3" step="0.1" value="1">
        <p class="hint" id="water-settings-status" role="status" aria-live="polite">Dynamic water · Standard quality.</p>
        <a class="asset-credits" href="./water.html" target="_blank" rel="noopener">Open water study ↗</a>` }
    ] }
  ]);
}
