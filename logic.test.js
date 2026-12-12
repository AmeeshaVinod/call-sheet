import test from 'node:test';
import assert from 'node:assert/strict';
import { byTime, toTime, parseScenes, encode, decode } from './logic.js';

test('sorts by time, unknown times last', () => {
  assert.deepEqual(byTime([{ time: '' }, { time: '14:00' }, { time: '07:30' }]).map(x => x.time),
    ['07:30', '14:00', '']);
});

test('reads common time formats', () => {
  assert.equal(toTime('12am'), '00:00');
  assert.equal(toTime('2.15 PM'), '14:15');
  assert.equal(toTime('25:00'), '');
});

test('parses scene lines and reports bad ones', () => {
  const { scenes, skipped } = parseScenes('Scene 12A, Kitchen, night, 9:30pm\n3 - Rooftop - 07:00\nlunch');
  assert.deepEqual(scenes[0], { number: '12A', description: 'Kitchen, night', time: '21:30' });
  assert.equal(scenes[1].description, 'Rooftop');
  assert.deepEqual(skipped, ['lunch']);
});

test('share link round-trips and drops junk', () => {
  const out = decode(encode({ location: 'Kochi ✓ #2', cast: [{ name: 'A', extra: 1 }], scenes: 'bad' }));
  assert.equal(out.location, 'Kochi ✓ #2');
  assert.deepEqual(out.cast, [{ name: 'A', character: '', time: '' }]);
  assert.deepEqual(out.scenes, []);
});
