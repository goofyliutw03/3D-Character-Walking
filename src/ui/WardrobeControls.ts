import type { DressingOutfit, DressingRoomPreview, DressingView, EquipmentSlot } from '../scene/DressingRoom';
import { dressingDyes, type DyeChannel } from '../scene/DressingDyes';

const outfits: Record<DressingOutfit, string> = {
  'moss-patrol': '苔綠林巡', 'moon-court': '墨青月庭', 'workshop-gear': '琥珀工坊',
};
const slots: Record<EquipmentSlot, string> = {
  head: '頭件', torso: '上身', panels: '衣片', trousers: '長褲', boots: '靴子',
  'left-wrist': '左護腕', 'right-wrist': '右護腕', bow: '弓', back: '背具', shins: '護脛',
};
const views: Record<DressingView, string> = { full: '全身', head: '頭部', wrists: '手腕', boots: '鞋履', back: '背面' };
const dyeLabels: Record<DyeChannel, string> = { cloth: '布', leather: '皮', metal: '金屬' };
const colorLabels = ['陶紅', '霧藍', '苔金', '灰紫'];

export const wardrobeContent = `
  <fieldset class="wardrobe-view">
    <legend>鏡位</legend>
    ${Object.entries(views).map(([view, label]) => `<button type="button" data-dress-view="${view}">${label}</button>`).join('')}
    <button type="button" data-dress-adjust="left" aria-label="向左旋轉">↶</button>
    <button type="button" data-dress-adjust="right" aria-label="向右旋轉">↷</button>
    <button type="button" data-dress-adjust="in" aria-label="放大">＋</button>
    <button type="button" data-dress-adjust="out" aria-label="縮小">−</button>
    <button type="button" data-dress-adjust="reset">重設鏡位</button>
  </fieldset>
  <fieldset class="wardrobe-editor">
    <legend>衣櫃</legend>
    <div class="wardrobe-tools">
      <label>部位 <select id="wardrobe-slot"></select></label>
      <button type="button" id="wardrobe-helmet" aria-pressed="false">暫隱頭件</button>
    </div>
    <div class="wardrobe-cards" role="group" aria-label="試穿選項"></div>
    <div class="wardrobe-tools" id="wardrobe-piece-controls" hidden>
      <button type="button" data-independent-piece="torso" aria-pressed="false">獨立上身</button>
      <button type="button" data-independent-piece="head" aria-pressed="false">獨立頭盔</button>
      <span id="wardrobe-piece-status" role="status"></span>
    </div>
    <div class="wardrobe-dyes"></div>
    <div class="wardrobe-tools">
      <button type="button" id="wardrobe-apply">套用試穿</button>
      <button type="button" id="wardrobe-cancel">取消試穿</button>
      <span id="wardrobe-trial" role="status"></span>
    </div>
    <div class="wardrobe-tools" role="group" aria-label="本機穿搭">
      ${[1, 2].map(index => `<button type="button" data-load-look="${index}">穿搭 ${index}</button>
        <button type="button" data-save-look="${index}">儲存穿搭 ${index}</button>`).join('')}
      <span id="wardrobe-save-status" role="status"></span>
    </div>
  </fieldset>`;

export function bindWardrobeControls(root: HTMLElement, getRoom: () => DressingRoomPreview | undefined,
  signal: AbortSignal): () => void {
  let room: DressingRoomPreview | undefined;
  const current = (): DressingRoomPreview | undefined => room === getRoom() ? room : undefined;
  const dressingCharacter = root.querySelector<HTMLSelectElement>('#dressing-character')!;
  const syncWardrobe = bindWardrobe(root, current, signal);
  const dressingMotion = root.querySelector<HTMLSelectElement>('#dressing-motion')!;
  const dressingPlay = root.querySelector<HTMLButtonElement>('#dressing-play')!;
  const dressingStop = root.querySelector<HTMLButtonElement>('#dressing-stop')!;
  const dressingRetry = root.querySelector<HTMLButtonElement>('#dressing-retry')!;
  const dressingStatus = root.querySelector<HTMLElement>('#dressing-status')!;
  const refresh = (): void => {
    if (signal.aborted || room !== getRoom()) return;
    root.hidden = !room;
    syncWardrobe();
    if (!room) return;
    dressingCharacter.value = room.character;
    dressingPlay.disabled = room.phase !== 'ready';
    dressingStop.disabled = !room.motion;
    const retryHadFocus = root.ownerDocument.activeElement === dressingRetry;
    dressingRetry.hidden = room.phase !== 'error';
    if (dressingRetry.hidden && retryHadFocus) dressingCharacter.focus();
    const motion = room.motion;
    const statusText = room.phase === 'loading' ? '正在載入裝備…'
      : room.phase === 'error' ? '裝備載入失敗，可重試。'
      : motion ? '播放中 · ' + Array.from(dressingMotion.options).find(option => option.value === motion)?.text : '待機';
    if (dressingStatus.textContent !== statusText) dressingStatus.textContent = statusText;
  };
  dressingCharacter.addEventListener('change', () => {
    const character = dressingCharacter.value;
    if (character === 'elf' || character === 'stick-figure') void current()?.selectCharacter(character);
  }, { signal });
  dressingPlay.addEventListener('click', () => {
    const room = current();
    const motion = room?.motions.find(value => value === dressingMotion.value);
    if (motion) room?.play(motion);
  }, { signal });
  dressingStop.addEventListener('click', () => current()?.stop(), { signal });
  dressingRetry.addEventListener('click', () => {
    const room = current();
    if (room) void room.select(room.outfit, true);
  }, { signal });
  const detach = (): void => {
    if (room?.onChange === refresh) room.onChange = undefined;
    room = undefined;
  };
  signal.addEventListener('abort', detach, { once: true });
  return () => {
    if (signal.aborted) return;
    const active = getRoom();
    if (active !== room) {
      detach();
      room = active;
      if (room) room.onChange = refresh;
    }
    refresh();
  };
}

function bindWardrobe(root: HTMLElement, current: () => DressingRoomPreview | undefined, signal: AbortSignal): () => void {
  const slotPicker = root.querySelector<HTMLSelectElement>('#wardrobe-slot')!;
  const cards = root.querySelector<HTMLElement>('.wardrobe-cards')!;
  const dyes = root.querySelector<HTMLElement>('.wardrobe-dyes')!;
  const editor = root.querySelector<HTMLFieldSetElement>('.wardrobe-editor')!;
  const helmet = root.querySelector<HTMLButtonElement>('#wardrobe-helmet')!;
  const apply = root.querySelector<HTMLButtonElement>('#wardrobe-apply')!;
  const cancel = root.querySelector<HTMLButtonElement>('#wardrobe-cancel')!;
  const trial = root.querySelector<HTMLElement>('#wardrobe-trial')!;
  const savedStatus = root.querySelector<HTMLElement>('#wardrobe-save-status')!;
  const pieces = root.querySelector<HTMLElement>('#wardrobe-piece-controls')!;
  const pieceStatus = root.querySelector<HTMLElement>('#wardrobe-piece-status')!;
  let previousCharacter: DressingRoomPreview['character'] | undefined;
  let cardKey = '';
  let dyeKey = '';
  const sync = (): void => {
    const room = current();
    if (!room) {
      savedStatus.textContent = '';
      return;
    }
    if (room.character !== previousCharacter) {
      previousCharacter = room.character;
      slotPicker.replaceChildren(new Option('整套', ''), ...room.equipmentSlots.map(slot => new Option(slots[slot], slot)));
      savedStatus.textContent = '';
    }
    editor.disabled = room.phase !== 'ready';
    pieces.hidden = room.character !== 'elf';
    const pieceMessages: string[] = [];
    for (const button of pieces.querySelectorAll('button')) {
      const slot = button.dataset.independentPiece === 'torso' ? 'torso' : 'head';
      const phase = room.piecePhase(slot);
      button.disabled = room.equipmentSelection(slot) !== 'moss-patrol' ||
        (slot === 'head' && room.headHidden);
      button.setAttribute('aria-pressed', String(phase === 'independent' || phase === 'loading'));
      if (phase === 'loading') pieceMessages.push(`${slots[slot]}載入中`);
      if (phase === 'error') pieceMessages.push(`${slots[slot]}載入失敗，已保留整包裝備`);
    }
    pieceStatus.textContent = pieceMessages.join('、');
    helmet.setAttribute('aria-pressed', String(room.headHidden));
    apply.disabled = cancel.disabled = !room.tryingOn;
    trial.textContent = room.tryingOn ? '試穿中' : '';
    const slot = room.equipmentSlots.find(value => value === slotPicker.value);
    const nextKey = room.character + '/' + (slot ?? '');
    if (cardKey !== nextKey) {
      cardKey = nextKey;
      const choices: (DressingOutfit | null)[] = [...room.outfits];
      if (slot) choices.push(null);
      cards.replaceChildren(...choices.map(variant => {
        const card = document.createElement('button');
        card.type = 'button';
        card.dataset.variant = variant ?? '';
        card.dataset.equipment = variant && slot ? room.equipmentId(slot, variant) : variant ?? '';
        if (variant) {
          const image = document.createElement('img');
          image.alt = '';
          image.src = import.meta.env.BASE_URL + 'assets/dressing-room/cards/' + variant + '-' + (slot ?? 'full') + '.webp';
          card.append(image);
        }
        const label = document.createElement('span');
        label.textContent = variant ? outfits[variant] : '不裝備';
        card.append(label);
        return card;
      }));
    }
    const active = slot ? room.equipmentSelection(slot) : room.preset;
    for (const card of cards.querySelectorAll('button')) card.setAttribute('aria-pressed', String(card.dataset.variant === (active ?? '')));
    const channels = slot ? room.dyeChannels(slot) : [];
    const nextDyeKey = nextKey + '/' + channels.join(',');
    if (dyeKey !== nextDyeKey) {
      dyeKey = nextDyeKey;
      dyes.replaceChildren(...channels.map(channel => {
        const label = document.createElement('label');
        label.textContent = dyeLabels[channel] + '染色';
        const select = document.createElement('select');
        select.dataset.dye = channel;
        select.append(new Option('原色', ''), ...dressingDyes.map((color, index) => new Option(colorLabels[index], color)));
        label.append(select);
        return label;
      }));
    }
    for (const select of dyes.querySelectorAll('select')) {
      const channel = channels.find(value => value === select.dataset.dye);
      select.value = slot && channel ? room.dyeSelection(slot, channel) ?? '' : '';
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-dress-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.dressView === room.view));
    }
    for (const index of [1, 2] as const) {
      root.querySelector<HTMLButtonElement>(`[data-load-look="${index}"]`)!.disabled = !room.hasSavedLook(index) || room.tryingOn;
      root.querySelector<HTMLButtonElement>(`[data-save-look="${index}"]`)!.disabled = room.tryingOn;
    }
  };
  slotPicker.addEventListener('change', sync, { signal });
  window.addEventListener('storage', sync, { signal });
  dyes.addEventListener('change', event => {
    const room = current();
    const select = event.target;
    if (!room || !(select instanceof HTMLSelectElement)) return;
    const slot = room.equipmentSlots.find(value => value === slotPicker.value);
    const channel = slot && room.dyeChannels(slot).find(value => value === select.dataset.dye);
    if (slot && channel) room.tryDye(slot, channel, dressingDyes.find(color => color === select.value));
  }, { signal });
  root.addEventListener('click', event => {
    const room = current();
    if (!room || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (!button) return;
    const { variant, dressView, dressAdjust, loadLook, saveLook } = button.dataset;
    const piece = button.dataset.independentPiece;
    if (piece === 'head' || piece === 'torso') {
      const phase = room.piecePhase(piece);
      void room.setIndependentPiece(piece, phase === 'bundled' || phase === 'error');
    }
    const slot = room.equipmentSlots.find(value => value === slotPicker.value);
    if (variant !== undefined) {
      const outfit = room.outfits.find(value => value === variant);
      if (slot && (outfit || !variant)) room.tryEquipment(slot, outfit ?? null);
      else if (outfit) room.tryOutfit(outfit);
    }
    const view = (Object.keys(views) as DressingView[]).find(value => value === dressView);
    if (view) room.setView(view);
    if (dressAdjust === 'reset') room.setView(room.view);
    if (dressAdjust === 'left') room.adjustView(-Math.PI / 8, 1);
    if (dressAdjust === 'right') room.adjustView(Math.PI / 8, 1);
    if (dressAdjust === 'in') room.adjustView(0, 1.2);
    if (dressAdjust === 'out') room.adjustView(0, 1 / 1.2);
    if (button === apply) room.applyLook();
    if (button === cancel) room.cancelLook();
    if (button === helmet) room.toggleHelmet();
    if (loadLook) savedStatus.textContent = room.loadLook(loadLook === '1' ? 1 : 2) ? '已切換穿搭' : '無法讀取穿搭';
    if (saveLook) savedStatus.textContent = room.saveLook(saveLook === '1' ? 1 : 2) ? '已儲存穿搭' : '無法儲存穿搭';
  }, { signal });
  return sync;
}
