import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayOffset, decodeSheet, emptySheet, encodeSheet, formatDate, formatTime, inTimeOrder, mergeSheets, normaliseSheet,
} from '../core.js';

const at = (...times) => times.map((time, i) => ({ number: String(i + 1), description: '', time }));
const order = (times, call) => inTimeOrder(at(...times), call).map((row) => row.time);

test('a day shoot runs in clock order, with no-time rows last', () => {
  assert.deepEqual(order(['17:30', '', '08:30', '11:15'], '07:00'), ['08:30', '11:15', '17:30', '']);
});

test('people called before the general call come first', () => {
  assert.deepEqual(order(['07:00', '05:30'], '07:00'), ['05:30', '07:00']);
});

test('on a night shoot, times after midnight come after the evening', () => {
  assert.deepEqual(order(['01:30', '19:00', '23:45', '16:30'], '18:00'), ['16:30', '19:00', '23:45', '01:30']);
  assert.equal(dayOffset('01:30', '18:00'), 1);
  assert.equal(dayOffset('16:30', '18:00'), 0);
});

test('a pre-call just before midnight belongs to the day before', () => {
  assert.equal(dayOffset('23:00', '03:00'), -1);
  assert.deepEqual(order(['04:00', '23:00'], '03:00'), ['23:00', '04:00']);
});

test('without a general call, times sort by the clock', () => {
  assert.deepEqual(order(['09:00', '01:00'], ''), ['01:00', '09:00']);
});

test('equal times keep the order entered, and blank rows are dropped', () => {
  const rows = [{ number: 'B', time: '09:00' }, { number: '', time: '' }, { number: 'A', time: '09:00' }];
  assert.deepEqual(inTimeOrder(rows, '').map((row) => row.number), ['B', 'A']);
});

test('sorting leaves the original list alone', () => {
  const rows = at('10:00', '08:00');
  inTimeOrder(rows, '');
  assert.equal(rows[0].time, '10:00');
});

test('dates do not shift with the time zone', () => {
  assert.match(formatDate('2027-03-14', 'en-GB'), /Sunday,? 14 March 2027/);
});

test('times always show which half of the day they are in', () => {
  assert.equal(formatTime('06:05', 'en-GB'), '06:05');
  assert.match(formatTime('06:05', 'en-US'), /^6:05\sAM$/);
  assert.match(formatTime('00:30', 'en-IN'), /^12:30\sam$/i);
});

test('bad data is cleaned up rather than trusted', () => {
  assert.deepEqual(normaliseSheet(null), emptySheet());
  const sheet = normaliseSheet({ date: '2027-02-30', callTime: '25:00', scenes: [null, { number: 7, time: '9am' }], cast: 'no' });
  assert.equal(sheet.date, '');
  assert.equal(sheet.callTime, '');
  assert.deepEqual(sheet.scenes[1], { number: '7', description: '', time: '' });
  assert.deepEqual(sheet.cast, []);
  assert.equal(normaliseSheet({ scenes: Array(5000).fill({}) }).scenes.length, 200);
});

test('a share link carries the whole sheet, accents and emoji included', () => {
  const sheet = normaliseSheet({
    date: '2027-03-14', location: 'Café Noé, 12 Rue de l’Été 🎬', callTime: '07:00',
    scenes: [{ number: '12A', description: 'INT. घर - DAY', time: '08:30' }],
    cast: [{ name: 'Zoë', character: 'Maya', time: '' }],
  });
  const code = encodeSheet(sheet, 1_800_000_000_000);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(decodeSheet(code), { sheet, sharedAt: 1_800_000_000_000 });
});

test('a damaged link gives null instead of half a sheet', () => {
  const code = encodeSheet(normaliseSheet({ location: 'Harbour Studios', scenes: at('09:00') }));
  for (const bad of ['', '%%%', 'abc', code.slice(0, -6), btoa('{"a":1}')]) assert.equal(decodeSheet(bad), null);
});

test('a hand-made link with a silly timestamp still opens', () => {
  assert.equal(decodeSheet(btoa(JSON.stringify([1, 1e99, '', 'Here', '', [], []]))).sharedAt, null);
});

test('merging keeps what is filled in, skips repeats and says what it kept', () => {
  const current = normaliseSheet({ location: 'Stage 2', scenes: [{ number: '1', description: 'A', time: '09:00' }, {}] });
  const incoming = normaliseSheet({
    location: 'Stage 5', callTime: '07:00',
    scenes: [{ number: '1', description: 'A', time: '09:00' }, { number: '2', description: 'B', time: '' }],
  });
  const { sheet, added, kept } = mergeSheets(current, incoming);
  assert.equal(sheet.location, 'Stage 2');
  assert.equal(sheet.callTime, '07:00');
  assert.deepEqual(kept, ['location']);
  assert.deepEqual(sheet.scenes.map((row) => row.number), ['1', '2']);
  assert.equal(added.scenes.length, 1);
  assert.equal(current.scenes.length, 2);
});
