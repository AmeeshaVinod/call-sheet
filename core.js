// Pure data logic: no DOM and no network, so the browser, the API and the tests all share it.

const DAY = 24 * 60;
// People are often called before the general call (make-up, rigging). Anything up to
// this long before it counts as the same shoot; earlier than that means "after midnight".
const PRE_CALL_WINDOW = 6 * 60;
const MAX_ROWS = 200;

export const SCENE_FIELDS = ['number', 'description', 'time'];
export const CAST_FIELDS = ['name', 'character', 'time'];

export const emptySheet = () => ({ date: '', location: '', callTime: '', scenes: [], cast: [] });

const cleanText = (value, max) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, max) : '';

export const cleanTime = (value) =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';

export function cleanDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : '';
}

export const isBlankRow = (row) => Object.values(row).every((value) => !value);

/** Turn anything (saved data, a shared link, an AI reply) into a valid sheet. */
export function normaliseSheet(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rows = (list, fields) =>
    (Array.isArray(list) ? list : []).slice(0, MAX_ROWS).map((item) =>
      Object.fromEntries(
        fields.map((field) => [
          field,
          field === 'time' ? cleanTime(item?.time) : cleanText(item?.[field], field === 'number' ? 12 : 300),
        ]),
      ),
    );
  return {
    date: cleanDate(source.date),
    location: cleanText(source.location, 300),
    callTime: cleanTime(source.callTime),
    scenes: rows(source.scenes, SCENE_FIELDS),
    cast: rows(source.cast, CAST_FIELDS),
  };
}

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Minutes from the start of the shoot date. Below 0 is the day before, 1440 and up the day after. */
export function shootMinutes(time, callTime) {
  const minutes = toMinutes(time);
  if (!callTime) return minutes;
  const call = toMinutes(callTime);
  const afterCall = (minutes - call + DAY) % DAY;
  return call + (afterCall >= DAY - PRE_CALL_WINDOW ? afterCall - DAY : afterCall);
}

/** -1, 0 or 1: which calendar day a time falls on, compared with the shoot date. */
export const dayOffset = (time, callTime) =>
  time ? Math.floor(shootMinutes(time, callTime) / DAY) : 0;

/** Filled rows in shoot order. Rows with no time go last, otherwise in the order entered. */
export function inTimeOrder(rows, callTime) {
  const key = (row) => (row.time ? shootMinutes(row.time, callTime) : Infinity);
  return rows
    .filter((row) => !isBlankRow(row))
    .map((row) => ({ row, at: key(row) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map(({ row }) => row);
}

export const isEmptySheet = (sheet) =>
  !sheet.date && !sheet.location && !sheet.callTime &&
  sheet.scenes.every(isBlankRow) && sheet.cast.every(isBlankRow);

/** In the reader's own style: "6:05 am" or "06:05", never a bare "6:05" that could be either. */
export function formatTime(time, locale) {
  const { hour12 } = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions();
  return new Intl.DateTimeFormat(locale, {
    hour: hour12 ? 'numeric' : '2-digit', minute: '2-digit', timeZone: 'UTC',
  }).format(new Date(`2000-01-01T${time}:00Z`));
}

export const formatDate = (date, locale) =>
  new Intl.DateTimeFormat(locale, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

/**
 * Add parsed rows to a sheet. Day details already filled in are kept, and reported in `kept`
 * when the pasted text said something different. Rows already on the sheet are not repeated.
 */
export function mergeSheets(current, incoming) {
  const result = structuredClone(current);
  const kept = [];
  for (const field of ['date', 'location', 'callTime']) {
    if (!incoming[field]) continue;
    if (!result[field]) result[field] = incoming[field];
    else if (result[field] !== incoming[field]) kept.push(field);
  }
  const added = {};
  for (const list of ['scenes', 'cast']) {
    const rows = result[list].filter((row) => !isBlankRow(row));
    const seen = new Set(rows.map((row) => JSON.stringify(Object.values(row))));
    const fresh = incoming[list].filter((row) => {
      const id = JSON.stringify(Object.values(row));
      if (isBlankRow(row) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    result[list] = [...rows, ...fresh];
    added[list] = fresh;
  }
  return { sheet: result, added, kept };
}

// ---- Share links -----------------------------------------------------------
// The whole sheet travels inside the link, after the "#", so there is no database and
// the host never receives it. Plain base64 rather than compression: it opens on old phones.

export function encodeSheet(sheet, sharedAt = Date.now()) {
  const filled = (rows, fields) =>
    rows.filter((row) => !isBlankRow(row)).map((row) => fields.map((field) => row[field]));
  const json = JSON.stringify([
    1, sharedAt, sheet.date, sheet.location, sheet.callTime,
    filled(sheet.scenes, SCENE_FIELDS), filled(sheet.cast, CAST_FIELDS),
  ]);
  const binary = Array.from(new TextEncoder().encode(json), (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Returns { sheet, sharedAt }, or null when the link is damaged or cut short. */
export function decodeSheet(code) {
  try {
    const binary = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data[0] !== 1) return null;
    const [, sharedAt, date, location, callTime, scenes, cast] = data;
    const unpack = (rows, fields) =>
      (Array.isArray(rows) ? rows : []).map((row) =>
        Object.fromEntries(fields.map((field, i) => [field, Array.isArray(row) ? row[i] : ''])));
    const sheet = normaliseSheet({
      date, location, callTime, scenes: unpack(scenes, SCENE_FIELDS), cast: unpack(cast, CAST_FIELDS),
    });
    const validStamp = Number.isFinite(sharedAt) && Math.abs(sharedAt) < 8.64e15;
    return { sheet, sharedAt: validStamp ? sharedAt : null };
  } catch {
    return null;
  }
}
