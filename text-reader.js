// Reads a pasted scene list with plain pattern matching. Used when the AI helper is not
// set up or not reachable. It never guesses: lines it cannot read come back in `unread`.

import { cleanDate, emptySheet } from './core.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const TIME = /(?:@\s*|\bat\s+)?\b(?:(\d{1,2})[:.](\d{2})(?:\s*([ap])\.?m\b\.?)?|(\d{1,2})\s*([ap])\.?m\b\.?|([01]\d|2[0-3])([0-5]\d)\s*h(?:rs?|ours)?\b)/gi;
const EDGES = /^[\s\-–—:|,;•*·]+|[\s\-–—:|,;]+$/g;

const trimEdges = (text) => text.replace(/\(\s*\)/g, '').replace(EDGES, '').replace(/\s+/g, ' ');

function toTime(match) {
  const minute = match[2] ?? match[7] ?? '00';
  const half = (match[3] ?? match[5] ?? '').toLowerCase();
  let hour = Number(match[1] ?? match[4] ?? match[6]);
  if (half && (hour < 1 || hour > 12)) return '';
  if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0);
  return hour < 24 && Number(minute) < 60 ? `${String(hour).padStart(2, '0')}:${minute}` : '';
}

const RANGE = /^\s*(?:-|–|—|to|until|till)\s*$/i;
const SCENE_NUMBER = '\\d+[a-z]{0,2}(?:\\s*[/&]\\s*\\d+[a-z]{0,2})*';
// "Scene 5 - 9am" is scene 5 at nine, but "INT. HALL 9-11am" is a range with a bare start.
const BARE_START = /^(.*?)\b\d{1,2}\s*(?:-|–|—|to)\s*$/i;
const ONLY_A_LABEL = /^\W*(?:\d+\s*[.)]\s*)?(?:(?:scene|sc|s)\b\.?\s*#?\s*)?$/i;
const CAST_LABEL = /^(?:cast(?:\s+list)?|actors|talent)\s*:\s*/i;
// What may be left of a "Call ..." line, without its time, when it means the whole crew.
const FOR_EVERYONE = /^(?:is|at)?\s*(?:for\s+)?(?:(?:all|the|whole)\s+)*(?:crew|cast|unit|everyone|everybody|all)?$/i;

/**
 * Take the time out of a line: one at the very start wins, otherwise the last one.
 * A range gives its start time. `unclear` means the start could be morning or evening.
 */
function takeTime(line) {
  const matches = [...line.matchAll(TIME)].filter(toTime);
  if (!matches.length) return { time: '', rest: trimEdges(line) };
  const end = (match) => match.index + match[0].length;
  const joined = (i) => i > 0 && i < matches.length && RANGE.test(line.slice(end(matches[i - 1]), matches[i].index));

  let from = trimEdges(line.slice(0, matches[0].index)) === '' ? 0 : matches.length - 1;
  let to = from;
  if (joined(from)) from -= 1;
  else if (joined(to + 1)) to += 1;

  const half = (match) => match[3] ?? match[5];
  const bare = from === to && line.slice(0, matches[from].index).match(BARE_START);
  const unclear = Boolean(
    (from !== to && !half(matches[from]) && half(matches[to])) || (bare && !ONLY_A_LABEL.test(bare[1])),
  );
  const rest = `${line.slice(0, matches[from].index)} ${line.slice(end(matches[to]))}`;
  return { time: unclear ? '' : toTime(matches[from]), rest: trimEdges(rest), unclear };
}

function readDate(text) {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso) return cleanDate(iso[0]);
  const dayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?\\s+(\\d{4})\\b`, 'i'));
  const monthFirst = text.match(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i'));
  const [day, month, year] = dayFirst
    ? [dayFirst[1], dayFirst[2], dayFirst[3]]
    : monthFirst ? [monthFirst[2], monthFirst[1], monthFirst[3]] : [];
  if (!day) return ''; // 03/04/2027 means different days in different countries, so leave it out
  const monthNumber = MONTHS.indexOf(month.toLowerCase()) + 1;
  return cleanDate(`${year}-${String(monthNumber).padStart(2, '0')}-${day.padStart(2, '0')}`);
}

function readCast(text) {
  const cleaned = text.replace(/^\d+\s*[.)]\s*/, '');
  const match =
    cleaned.match(/^(.+?)\s+as\s+(.+)$/i) ??
    cleaned.match(/^(.+?)\s*\((.+?)\)$/) ??
    cleaned.match(/^(.+?)\s*(?:\s[-–—]\s|[,|:])\s*(.+)$/);
  return match
    ? { name: trimEdges(match[1]), character: trimEdges(match[2]) }
    : { name: trimEdges(cleaned), character: '' };
}

export function readText(text) {
  const sheet = emptySheet();
  const unread = [];
  let section = '';

  for (const original of text.split(/\r?\n/)) {
    let line = original.trim();
    if (!line) continue;

    const heading = line.match(/^#*\s*(scenes?(?:\s+list)?|schedule|cast(?:\s+list)?|actors|talent)\s*:?\s*$/i);
    if (heading) {
      section = /^(cast|actors|talent)/i.test(heading[1]) ? 'cast' : 'scenes';
      continue;
    }
    if (CAST_LABEL.test(line)) { // "Cast: Priya Nair as Maya 7am"
      section = 'cast';
      line = line.replace(CAST_LABEL, '');
    }
    const location = line.match(/^(?:location|loc|address|where)\s*[:\-–]\s*(.+)$/i);
    if (location) { sheet.location ||= location[1].trim(); continue; }

    const call = line.match(/^(general\s+|crew\s+|unit\s+)?call(?:\s*time)?\b(.*)$/i);
    if (call) {
      const found = takeTime(line).time;
      const bare = line.match(/\b([01]\d|2[0-3])([0-5]\d)\b/); // "Crew call 0700"
      const time = found || (bare ? `${bare[1]}:${bare[2]}` : '');
      // A plain "call" could be for one person, as in "Call Anu's driver at 5am".
      const words = takeTime(call[2]).rest.replace(/\b\d{4}\b/, '').trim();
      const forEveryone = call[1] || FOR_EVERYONE.test(words);
      if (time && forEveryone) { sheet.callTime ||= time; continue; }
      if (found) { unread.push(line); continue; }
    }

    const labelledDate = /^(?:shoot\s+)?(?:date|day)\b/i.test(line);
    const { time, rest, unclear } = takeTime(line);
    if (unclear) { unread.push(line); continue; }
    const date = readDate(line);
    if (date && (labelledDate || !time) && !/^(?:scene|sc)\b/i.test(line)) { sheet.date ||= date; continue; }

    const labelled = rest.match(new RegExp(`^(?:\\d+\\s*[.)]\\s*)?(?:(?:scene|sc)\\b\\.?|s(?=\\d))\\s*#?\\s*(${SCENE_NUMBER}|[a-z]\\d+)\\b\\s*(.*)$`, 'i'));
    // A bare number only counts as a scene when something else on the line says so.
    const setting = /\b(?:int|ext)\b/i.test(rest);
    const numbered = (setting || (section !== 'cast' && (time || section === 'scenes'))) &&
      rest.match(new RegExp(`^#?(${SCENE_NUMBER})(?:\\s*[.):|,\\-–—]\\s*|\\s+)(.+)$`, 'i'));
    const scene = labelled ?? (numbered || null);
    if (scene) {
      sheet.scenes.push({ number: scene[1].toUpperCase().replace(/\s+/g, ''), description: trimEdges(scene[2]), time });
      continue;
    }
    if (section === 'cast' && /\p{L}/u.test(rest)) { sheet.cast.push({ ...readCast(rest), time }); continue; }
    if (time && /\s+as\s+|\(.+\)$/i.test(rest)) { sheet.cast.push({ ...readCast(rest), time }); continue; }
    unread.push(line);
  }
  return { ...sheet, unread };
}
