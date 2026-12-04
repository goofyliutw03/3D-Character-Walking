import archiveUrl from './archive.room.json?url&no-inline';
import workshopUrl from './workshop.room.json?url&no-inline';
import { DetectiveCase, initialProgress } from './DetectiveCase.ts';
import type { Evidence, Room } from './DetectiveCase.ts';
import { loadProgress, savePrefix, saveProgress } from './DetectiveStorage.ts';
import { RoomView } from './RoomView.ts';
import type { Action, Palette } from './RoomView.ts';
import './detective.css';

const rooms = {
  archive: { title: '檔案室', url: archiveUrl, next: 'workshop' },
  workshop: { title: '工作室', url: workshopUrl, next: 'archive' },
} as const;
const evidence = {
  register: { label: '查看借閱簿', detail: '借閱簿記著樣本盒已移交工作室。', color: 'gold' },
  receipt: { label: '查看交接單', detail: '交接單記著樣本盒放在紫色收納櫃。', color: 'gold' },
  cabinet: { label: '打開收納櫃', detail: '找到樣本盒。案件已結案。', color: 'violet' },
};
const viewport = document.querySelector<HTMLElement>('#viewport')!;
const title = document.querySelector<HTMLElement>('#room')!;
const actions = document.querySelector<HTMLElement>('#actions')!;
const clues = document.querySelector<HTMLElement>('#clues')!;
const status = document.querySelector<HTMLElement>('#status')!;
const storage = document.querySelector<HTMLElement>('#storage')!;
const graphics = document.querySelector<HTMLElement>('#graphics')!;

let progress = initialProgress();
try {
  progress = loadProgress(localStorage, () => {
    storage.textContent = '部分存檔資料損壞，已保留可讀取的案件進度。';
  });
} catch { storage.textContent = '瀏覽器儲存不可用，目前進度只保留到關閉頁面。'; }
const game = new DetectiveCase(progress);

let view: RoomView | undefined;
function showGraphicsFallback(): void {
  viewport.hidden = true;
  graphics.textContent = '3D 畫面無法啟用，仍可使用房間按鈕完成案件。';
}
try { view = new RoomView(viewport, action => void activate(action), message => { graphics.textContent = message; }); }
catch { showGraphicsFallback(); }

function save(): void {
  try {
    saveProgress(localStorage, game.progress);
    storage.textContent = '';
  } catch { storage.textContent = '進度無法儲存，關閉前請留在此頁。'; }
}

function showClues(): void {
  const items = game.progress.clues.map(clue => {
    const item = document.createElement('li');
    item.textContent = evidence[clue].detail;
    return item;
  });
  if (!items.length) {
    const item = document.createElement('li');
    item.textContent = '尚未取得線索';
    items.push(item);
  }
  clues.replaceChildren(...items);
}

function button(label: string, color: string, onClick: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = color;
  control.textContent = label;
  control.addEventListener('click', onClick);
  return control;
}

function showRoom(): void {
  const { room, solved } = game.progress;
  const data = rooms[room];
  title.textContent = data.title;
  const roomEvidence: Evidence[] = room === 'archive' ? ['register'] : ['receipt', 'cabinet'];
  actions.replaceChildren(...roomEvidence.map(action => {
    const { label, color } = evidence[action];
    return button(label, color, () => void activate(action));
  }), button(`前往${rooms[data.next].title}`, 'teal', () => void activate('door')));
  showClues();
  status.textContent = solved ? evidence.cabinet.detail : '';
}

async function openRoom(room: Room, arrivingFromAnotherRoom: boolean): Promise<void> {
  if (game.loading) return;
  status.textContent = `正在載入${rooms[room].title}…`;
  for (const control of actions.children) control.setAttribute('aria-disabled', 'true');
  let palette: Palette | undefined;
  const opened = await game.enter(room, async () => {
    const response = await fetch(rooms[room].url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Error('Room load failed');
    const data = await response.json() as Palette | null;
    if (!data || ![data.floor, data.wall, data.rug].every(color => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color))) {
      throw Error('Invalid room palette');
    }
    palette = data;
  });
  if (opened) {
    if (palette) {
      try { view?.show(room, palette); }
      catch { showGraphicsFallback(); }
    }
    if (arrivingFromAnotherRoom) save();
    const moveFocus = actions.contains(document.activeElement);
    showRoom();
    if (moveFocus) title.focus();
  } else {
    status.textContent = `無法載入${rooms[room].title}。請再試一次。`;
    for (const control of actions.children) control.removeAttribute('aria-disabled');
  }
}

async function activate(action: Action): Promise<void> {
  if (game.loading) return;
  if (action === 'door') {
    await openRoom(rooms[game.progress.room].next, true);
    return;
  }
  const before = game.progress;
  if (game.inspect(action)) {
    if (game.progress !== before) save();
    showClues();
    status.textContent = evidence[action].detail;
  } else if (action === 'cabinet') {
    status.textContent = '需要兩件線索，才能確認可打開這個櫃子。';
  }
}

window.addEventListener('storage', event => {
  if (!event.key?.startsWith(savePrefix)) return;
  try {
    const saved = loadProgress(localStorage);
    if (!game.mergeEvidence(saved)) return;
    showClues();
    if (saved.solved && !game.loading) status.textContent = evidence.cabinet.detail;
  } catch { storage.textContent = '目前無法讀取其他分頁的案件進度。'; }
});

showClues();
actions.append(button('重試載入房間', 'teal', () => void openRoom(game.progress.room, false)));
void openRoom(game.progress.room, false);
