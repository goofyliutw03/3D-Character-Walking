import type { Progress } from './DetectiveCase.ts';

export const savePrefix = 'walk-studio:detective-case:v1:';
const completionEvidence = 'register,receipt';

export function loadProgress(storage: Pick<Storage, 'getItem'>, reportDamage?: () => void): Progress {
  const savedRoom = storage.getItem(savePrefix + 'room');
  const register = storage.getItem(savePrefix + 'register');
  const receipt = storage.getItem(savePrefix + 'receipt');
  const completion = storage.getItem(savePrefix + 'solved');
  const solved = completion === completionEvidence;
  if ((savedRoom !== null && savedRoom !== 'archive' && savedRoom !== 'workshop')
    || [register, receipt].some(flag => flag !== null && flag !== '1')
    || (completion !== null && !solved)) reportDamage?.();

  const clues: Array<Progress['clues'][number]> = [];
  if (solved || register === '1') clues.push('register');
  if (solved || receipt === '1') clues.push('receipt');
  return { version: 1, room: savedRoom === 'workshop' ? 'workshop' : 'archive', clues, solved };
}

export function saveProgress(storage: Pick<Storage, 'setItem'>, progress: Progress): void {
  // Evidence only advances, so a second tab can write its room without erasing it.
  for (const clue of progress.clues) storage.setItem(savePrefix + clue, '1');
  if (progress.solved) storage.setItem(savePrefix + 'solved', completionEvidence);
  storage.setItem(savePrefix + 'room', progress.room);
}
