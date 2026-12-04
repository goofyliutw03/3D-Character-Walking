import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBest, Round, sensorIds } from '../src/energy-range/Round.ts';

test('misses and repeat activations cost pulses, but only distinct sensors complete the round', () => {
  const round = new Round();
  round.pulse(undefined);
  round.pulse('amber');
  round.pulse('amber');
  round.pulse('cyan');
  assert.equal(round.complete, false);
  assert.equal(round.activated.size, 2);
  round.pulse('violet');
  assert.equal(round.complete, true);
  round.pulse(undefined);
  assert.equal(round.pulses, 5);
  assert.equal(new Round().pulses, 0);
});

test('stored best must be a possible integer pulse count', () => {
  for (const value of [null, '', '2', '3.5', 'NaN', 'Infinity']) assert.equal(parseBest(value), undefined);
  assert.equal(parseBest(String(sensorIds.length)), 3);
});
