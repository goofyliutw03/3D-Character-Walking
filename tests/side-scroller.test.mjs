import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraFrame, halfWidth, platforms, playerHeight, Run } from '../src/side-scroller/Run.ts';

function advance(run, frames, direction = 0, jump = false) {
  for (let frame = 0; frame < frames; frame++) run.step(direction, jump && frame === 0);
}

test('a run can jump both raised platforms, activate the checkpoint, and reach the exit', () => {
  const run = new Run();
  advance(run, 110, 1);
  advance(run, 100, 1, true);
  assert.equal(run.checkpoint, true);
  assert.equal(run.y, platforms[1].top);
  advance(run, 35, 1);
  advance(run, 100, 1, true);
  advance(run, 2);
  assert.equal(run.y, platforms[2].top);
  advance(run, 35, 1);
  advance(run, 95, 1, true);
  advance(run, 130, 1);
  assert.equal(run.finished, true);
  assert.equal(run.falls, 0);
  const finishX = run.x;
  advance(run, 30, -1);
  assert.equal(run.x, finishX);
});

test('platform sides block approach and support ends past the edge', () => {
  const run = new Run();
  run.x = 9;
  advance(run, 15, 1);
  assert.equal(run.x, platforms[1].left - halfWidth);
  assert.ok(run.y < 0);
  advance(run, 120);
  assert.deepEqual([run.x, run.y, run.falls], [2, 0, 1]);
});

test('jumping into an underside stops ascent', () => {
  const run = new Run();
  run.x = 11;
  run.y = -2.6;
  run.grounded = false;
  run.vy = 8;
  for (let step = 0; step < 15 && run.vy > 0; step++) run.step(0, false);
  assert.equal(run.vy, 0);
  assert.equal(run.y, platforms[1].bottom - playerHeight);
  assert.equal(run.grounded, false);
});

test('walking left and falling after activation respawns at the checkpoint', () => {
  const run = new Run();
  run.x = 12;
  run.y = platforms[1].top;
  run.step(0, false);
  advance(run, 45, -1);
  assert.ok(run.x < 12);
  assert.equal(run.facing, -1);
  advance(run, 10, -1);
  advance(run, 120);
  assert.deepEqual([run.x, run.y, run.falls], [12, platforms[1].top, 1]);
});

test('fixed side view keeps the runner visible at both bounds and follows through the center', () => {
  for (const aspect of [0.6, 1.8, 5]) {
    for (const x of [0, 17, 34]) {
      const view = cameraFrame(aspect, x);
      assert.equal(view.width / view.height, aspect);
      assert.ok(Math.abs(x - view.x) <= view.width / 2);
      if (x === 17) assert.equal(view.x, x);
    }
  }
});

test('a jump from the first platform lip still activates the checkpoint', () => {
  const run = new Run();
  advance(run, 120, 1);
  advance(run, 105, 1, true);
  assert.ok(run.x > 13);
  assert.equal(run.y, platforms[1].top);
  assert.equal(run.checkpoint, true);
  for (let step = 0; step < 180 && run.falls === 0; step++) run.step(1, false);
  assert.equal(run.falls, 1);
  assert.equal(run.x, 12);
});
