import test from 'node:test';
import assert from 'node:assert/strict';
import { readText } from '../text-reader.js';

test('reads a full pasted schedule', () => {
  const result = readText(`Date: 14 March 2027
Location: Harbour Studios, Stage 2
General call: 7am

Scenes
Scene 12 INT. KITCHEN - DAY, Maya finds the letter, 8:30am
Sc. 14A - EXT. GARDEN - DUSK, the argument @ 5pm
15 | INT. HALL | 18:45

Cast:
Priya Nair as Maya, 7am
1. Arjun Rao (Dev) 09:45
Tom Ellery - Harbour master - 0730 hrs`);
  assert.equal(result.date, '2027-03-14');
  assert.equal(result.location, 'Harbour Studios, Stage 2');
  assert.equal(result.callTime, '07:00');
  assert.deepEqual(result.scenes, [
    { number: '12', description: 'INT. KITCHEN - DAY, Maya finds the letter', time: '08:30' },
    { number: '14A', description: 'EXT. GARDEN - DUSK, the argument', time: '17:00' },
    { number: '15', description: 'INT. HALL', time: '18:45' },
  ]);
  assert.deepEqual(result.cast, [
    { name: 'Priya Nair', character: 'Maya', time: '07:00' },
    { name: 'Arjun Rao', character: 'Dev', time: '09:45' },
    { name: 'Tom Ellery', character: 'Harbour master', time: '07:30' },
  ]);
  assert.deepEqual(result.unread, []);
});

test('a time at the start of the line beats one in the description', () => {
  assert.deepEqual(readText('9:00 Scene 4 - they miss the 11:15 train').scenes[0],
    { number: '4', description: 'they miss the 11:15 train', time: '09:00' });
});

test('midnight and noon are read correctly', () => {
  const times = readText('Scene 1 A 12am\nScene 2 B 12:30 pm\nScene 3 C 12 p.m.').scenes.map((scene) => scene.time);
  assert.deepEqual(times, ['00:00', '12:30', '12:00']);
});

test('a missing time stays missing', () => {
  assert.deepEqual(readText('Scene 9 INT. CAR - NIGHT').scenes[0], { number: '9', description: 'INT. CAR - NIGHT', time: '' });
});

test('dates that could mean two days are not guessed', () => {
  const result = readText('Date: 03/04/2027');
  assert.equal(result.date, '');
  assert.deepEqual(result.unread, ['Date: 03/04/2027']);
});

test('people can be listed without a cast heading', () => {
  assert.deepEqual(readText('Priya Nair as Maya 6:15am').cast, [{ name: 'Priya Nair', character: 'Maya', time: '06:15' }]);
});

test('lines it cannot read are handed back', () => {
  assert.deepEqual(readText('Scene 1 INT. HALL 9am\nbring umbrellas').unread, ['bring umbrellas']);
});

const firstScene = (line) => readText(line).scenes[0];

test('a time range gives the start, never the end', () => {
  assert.deepEqual(firstScene('Sc 5 - INT. OFFICE - DAY - 9am-11am'), { number: '5', description: 'INT. OFFICE - DAY', time: '09:00' });
  assert.deepEqual(firstScene('Scene 7: INT. BAR - 21:00 to 23:30'), { number: '7', description: 'INT. BAR', time: '21:00' });
  assert.deepEqual(firstScene('9am - 11am Scene 8 INT. HALL'), { number: '8', description: 'INT. HALL', time: '09:00' });
});

test('a range whose start could be morning or evening is handed back', () => {
  for (const line of ['Scene 5 INT. HALL 9-11am', 'Scene 5 INT. HALL 1:30-3pm']) {
    assert.deepEqual(readText(line).unread, [line]);
    assert.equal(readText(line).scenes.length, 0);
  }
});

test('a scene number next to a time is not mistaken for a range', () => {
  assert.deepEqual(firstScene('Scene 5 - 9am'), { number: '5', description: '', time: '09:00' });
  assert.equal(firstScene('12 - 9am - INT. HALL').number, '12');
});

test('scenes shot together, and short labels', () => {
  assert.deepEqual(firstScene('Scene 12/13 INT. KITCHEN 9am'), { number: '12/13', description: 'INT. KITCHEN', time: '09:00' });
  assert.equal(firstScene('S12 INT. KITCHEN 9am').number, '12');
});

test('numbers in ordinary notes do not become scenes', () => {
  const lines = ['2 cups of coffee for crew', '10 Downing Street, London'];
  assert.deepEqual(readText(lines.join('\n')).unread, lines);
});

test('a scene under the cast heading is still a scene', () => {
  const result = readText('Cast: Priya Nair as Maya 7am\n4 INT. ROOM 10am');
  assert.deepEqual(result.cast, [{ name: 'Priya Nair', character: 'Maya', time: '07:00' }]);
  assert.equal(result.scenes[0].number, '4');
});

test('call times written without a colon', () => {
  assert.equal(readText('Crew call 0700').callTime, '07:00');
});

test('a cast list can start with "Talent:" on the same line', () => {
  const result = readText('Talent: Anu as Leela 6am');
  assert.deepEqual(result.cast, [{ name: 'Anu', character: 'Leela', time: '06:00' }]);
});

test('a call for one person is not the general call', () => {
  const line = "Call Anu's driver at 5am";
  for (const text of [line, `Cast\n${line}`]) {
    const result = readText(text);
    assert.equal(result.callTime, '');
    assert.deepEqual(result.cast, []);
    assert.deepEqual(result.unread, [line]);
  }
  assert.equal(readText(`${line}\nGeneral call: 7am`).callTime, '07:00');
});

test('a general call is still read however it is written', () => {
  for (const line of ['Call 7am', 'Call: 0700', 'Call time is 7am', 'Call at 07:00', 'Call for all crew 7am', 'Unit call 7am at the gate']) {
    assert.equal(readText(line).callTime, '07:00', line);
  }
});

test('a cast heading can share a line with the first person', () => {
  for (const heading of ['Actors', 'Cast list', 'Cast']) {
    const result = readText(`${heading}: Anu as Leela 6am`);
    assert.deepEqual(result.cast, [{ name: 'Anu', character: 'Leela', time: '06:00' }], heading);
  }
});
