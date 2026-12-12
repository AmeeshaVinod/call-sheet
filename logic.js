// Pure functions: no DOM, so they are easy to test.
export const empty = () => ({ date: '', location: '', call: '', scenes: [], cast: [] });

export const byTime = list =>
  [...list].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));

// "7", "7:30", "7.30pm", "14:00" -> "HH:MM", or '' if it isn't a time
export function toTime(text) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!m) return '';
  let h = Number(m[1]);
  const min = Number(m[2] || 0), half = m[3]?.toLowerCase();
  if (min > 59 || h > 23 || (half && (h < 1 || h > 12))) return '';
  if (half) h = (h % 12) + (half === 'pm' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// One scene per line: "12A, Kitchen argument, 9:30am"
export function parseScenes(text) {
  const scenes = [], skipped = [];
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^(?:sc(?:ene)?\.?\s*)?(\d+[a-z]?)\s*[,|\-–:.)]?\s+(.*?)[\s,|\-–@]+(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)$/i
      .exec(line.replace(/,(?=\S)/g, ', '));
    const time = m ? toTime(m[3]) : '';
    if (time) scenes.push({ number: m[1], description: m[2].trim(), time });
    else skipped.push(line);
  }
  return { scenes, skipped };
}

// Stored and shared data is untrusted: keep only known string fields.
export function clean(data) {
  const str = v => (typeof v === 'string' ? v : '');
  const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, str(o?.[k])]));
  const list = (v, keys) => (Array.isArray(v) ? v.map(o => pick(o, keys)) : []);
  return {
    ...pick(data, ['date', 'location', 'call']),
    scenes: list(data?.scenes, ['number', 'description', 'time']),
    cast: list(data?.cast, ['name', 'character', 'time']),
  };
}

export const encode = sheet => encodeURIComponent(JSON.stringify(sheet));
export const decode = text => clean(JSON.parse(decodeURIComponent(text)));
