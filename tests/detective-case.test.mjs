import assert from 'node:assert/strict';
import test from 'node:test';
import { DetectiveCase, initialProgress } from '../src/detective/DetectiveCase.ts';
import { loadProgress, savePrefix, saveProgress } from '../src/detective/DetectiveStorage.ts';

test('a case needs both clues and a cabinet visit to finish, and reloads the completed state', async () => {
  const game = new DetectiveCase(initialProgress());
  assert.equal(game.inspect('cabinet'), false);
  assert.equal(game.inspect('receipt'), false);
  assert.equal(game.inspect('register'), true);
  await game.enter('workshop', async () => {});
  assert.equal(game.inspect('cabinet'), false);
  assert.equal(game.inspect('receipt'), true);
  assert.equal(game.inspect('cabinet'), true);
  assert.equal(game.progress.solved, true);
  const records = new Map();
  saveProgress({ setItem: (key, value) => records.set(key, value) }, game.progress);
  assert.deepEqual(loadProgress({ getItem: key => records.get(key) ?? null }), game.progress);
});

test('failed room preparation preserves progress and a retry can commit', async () => {
  const game = new DetectiveCase(initialProgress());
  game.inspect('register');
  const before = game.progress;
  let fail;
  const first = game.enter('workshop', () => new Promise((_, reject) => { fail = reject; }));
  assert.equal(await game.enter('workshop', async () => assert.fail()), false);
  assert.equal(game.progress, before);
  assert.equal(game.inspect('register'), false);
  fail(Error('offline'));
  assert.equal(await first, false);
  assert.equal(game.progress, before);
  assert.equal(await game.enter('workshop', async () => {}), true);
  assert.deepEqual(game.progress, { ...before, room: 'workshop' });
});

test('damaged fields do not discard valid room or clue progress on reload', () => {
  const records = new Map([[savePrefix + 'receipt', '0']]);
  const storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
  const progress = { ...initialProgress(), room: 'workshop', clues: ['register'] };
  saveProgress(storage, progress);
  let reported = false;
  assert.deepEqual(loadProgress(storage, () => { reported = true; }), progress);
  assert.equal(reported, true);
  records.set(savePrefix + 'room', 'unknown');
  assert.deepEqual(loadProgress(storage), { ...progress, room: 'archive' });
});

test('an invalid completion record cannot become valid when the clues are acquired later', async () => {
  const records = new Map([[savePrefix + 'solved', '1']]);
  const storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
  const game = new DetectiveCase(loadProgress(storage));
  game.inspect('register');
  await game.enter('workshop', async () => {});
  game.inspect('receipt');
  saveProgress(storage, game.progress);
  assert.deepEqual(loadProgress(storage), game.progress);
});

test('a stale tab can save its room without losing another tab’s clues or solved flag', async () => {
  const records = new Map();
  const storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
  const first = new DetectiveCase(initialProgress());
  const stale = new DetectiveCase(initialProgress());
  first.inspect('register');
  await first.enter('workshop', async () => {});
  first.inspect('receipt');
  first.inspect('cabinet');
  saveProgress(storage, first.progress);
  saveProgress(storage, stale.progress);
  const saved = loadProgress(storage);
  assert.deepEqual(saved, { ...first.progress, room: 'archive' });
  stale.mergeEvidence(saved);
  assert.deepEqual(stale.progress, saved);
});
