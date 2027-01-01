import {
  CAST_FIELDS, SCENE_FIELDS, dayOffset, decodeSheet, emptySheet, encodeSheet, formatDate, formatTime,
  inTimeOrder, isBlankRow, isEmptySheet, mergeSheets, normaliseSheet,
} from './core.js';
import { readText } from './text-reader.js';

const STORAGE_KEY = 'call-sheet:v1';
const SHARE_PREFIX = '#s=';
const $ = (id) => document.getElementById(id);

const LISTS = {
  scenes: {
    fields: SCENE_FIELDS, noun: 'Scene',
    labels: { number: 'Scene no.', description: 'Description', time: 'Time' },
  },
  cast: {
    fields: CAST_FIELDS, noun: 'Cast member',
    labels: { name: 'Name', character: 'Character', time: 'Call time' },
  },
};

let sheet = emptySheet();
let viewed = null; // the sheet from a shared link, kept apart from the one being edited

/** Small DOM helper. Text always goes in as text, so shared sheets cannot inject HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== ''));
  return node;
}
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// ---- Saving ----------------------------------------------------------------

function load() {
  try {
    return normaliseSheet(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return emptySheet();
  }
}

function save() {
  const status = $('save-status');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sheet));
    status.textContent = 'Saved in this browser';
    status.className = 'good';
  } catch {
    status.textContent = 'Not saved: browser storage is off or full';
    status.className = 'problem';
  }
}

// ---- The sheet people read -------------------------------------------------

function timeCell(time, callTime) {
  const offset = dayOffset(time, callTime);
  return el('div', { className: 'when' },
    time ? formatTime(time) : el('span', { className: 'tag caution' }, 'Time TBC'),
    offset ? el('span', { className: 'tag info' }, offset > 0 ? 'Next day' : 'Day before') : null);
}

/** The call time with its digits large and any am/pm small, wherever the language puts it. */
function bigTime(time) {
  const text = formatTime(time);
  const digits = text.match(/\d[\d:.]*\d/)?.[0] ?? text;
  const [before, after] = text.split(digits);
  return el('strong', {}, before && el('small', {}, before), digits, after && el('small', {}, after));
}

function listSection(title, rows, callTime, none, describe) {
  const items = inTimeOrder(rows, callTime).map((row) => {
    const [main, detail] = describe(row);
    return el('li', {}, timeCell(row.time, callTime),
      el('div', { className: 'what' }, el('strong', {}, main), detail ? el('span', {}, detail) : null));
  });
  return el('section', { className: 'card' }, el('h2', {}, title),
    items.length ? el('ol', {}, ...items) : el('p', { className: 'sheet-none' }, none));
}

function renderSheet(data, sharedAt = null) {
  // Also the file name when the sheet is saved as a PDF.
  document.title = data.date ? `Call sheet, ${formatDate(data.date)}` : 'Call sheet';
  if (isEmptySheet(data)) {
    $('sheet').replaceChildren(el('div', { className: 'card sheet-message' },
      el('h1', {}, 'Nothing on the sheet yet'),
      el('p', {}, 'Add the shoot day, scenes and cast, and the call sheet builds itself here in time order.')));
    return;
  }
  const mapLink = data.location && el('a', {
    href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.location)}`,
    target: '_blank', rel: 'noopener noreferrer', className: 'no-print',
  }, 'Open in Maps');

  $('sheet').replaceChildren(
    el('div', { className: 'card' }, el('div', { className: 'sheet-head' },
      el('div', {}, el('h1', {}, data.date ? formatDate(data.date) : 'Date to be confirmed'),
        el('p', {}, data.location || 'Location to be confirmed'), mapLink)),
    el('div', { className: 'sheet-call' }, el('span', {}, 'General call'),
      data.callTime ? bigTime(data.callTime) : el('strong', {}, 'TBC'))),
    listSection('Scenes', data.scenes, data.callTime, 'No scenes listed.', (row) =>
      row.number ? [`Scene ${row.number}`, row.description] : [row.description || 'Scene to be confirmed', '']),
    listSection('Cast', data.cast, data.callTime, 'No cast listed.', (row) =>
      row.name ? [row.name, row.character] : [row.character || 'Cast to be confirmed', '']),
  );
  if (sharedAt) {
    const stamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(sharedAt);
    $('sheet').append(el('p', { className: 'sheet-foot' }, `Link made ${stamp}. Later changes are not shown here.`));
  }
}

// ---- Editing ---------------------------------------------------------------

function renderRows(list) {
  const { fields, noun, labels } = LISTS[list];
  const rows = sheet[list].map((row, index) => {
    const group = el('div', { className: `row row-${list}` });
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', `${noun} ${index + 1}`);
    for (const field of fields) {
      const input = el('input', {
        type: field === 'time' ? 'time' : 'text', value: row[field], maxLength: field === 'number' ? 12 : 300,
      });
      Object.assign(input.dataset, { list, index, field });
      group.append(el('label', { className: `f-${field}` }, labels[field], input));
    }
    const remove = el('button', { type: 'button', className: 'remove' }, 'Remove');
    remove.setAttribute('aria-label', `Remove ${noun.toLowerCase()} ${index + 1}`);
    remove.addEventListener('click', () => removeRow(list, index));
    group.append(remove);
    return group;
  });
  $(list).replaceChildren(...rows);
}

/** Start each list with a blank row, so there is always somewhere to type. */
function ensureRows() {
  for (const list of ['scenes', 'cast']) if (!sheet[list].length) sheet[list].push(blankRow(list));
}

function renderEditor() {
  ensureRows();
  // Only checked on a redraw, so the page does not jump while someone is typing.
  const empty = isEmptySheet(sheet);
  $('start-tiles').hidden = !empty;
  $('paste-more').hidden = empty;
  $('clear').hidden = empty;
  for (const field of ['date', 'callTime', 'location']) $('editor').elements[field].value = sheet[field];
  renderRows('scenes');
  renderRows('cast');
}

function changed({ redraw = false } = {}) {
  if (redraw) renderEditor();
  renderSheet(sheet);
  save();
}

const blankRow = (list) => Object.fromEntries(LISTS[list].fields.map((field) => [field, '']));

function addRow(list) {
  sheet[list].push(blankRow(list));
  renderRows(list);
  $(list).lastElementChild.querySelector('input').focus();
}

function removeRow(list, index) {
  const [row] = sheet[list].splice(index, 1);
  changed({ redraw: true });
  document.querySelector(`[data-add="${list}"]`).focus();
  if (isBlankRow(row)) return;
  toast(`${LISTS[list].noun} removed`, () => {
    if (sheet[list].length === 1 && isBlankRow(sheet[list][0])) sheet[list].pop();
    sheet[list].splice(index, 0, row);
    changed({ redraw: true });
  });
}

/** Swap in a whole new sheet, with an undo that lasts until the next edit. */
function replaceSheet(next, message) {
  const before = sheet;
  sheet = next;
  changed({ redraw: true });
  toast(message, () => { sheet = before; changed({ redraw: true }); }, { untilEdit: true });
}

let toastTimer;
let undo = null;
let toastUntilEdit = false;
function toast(message, onUndo, { untilEdit = false } = {}) {
  clearTimeout(toastTimer);
  undo = onUndo;
  toastUntilEdit = untilEdit;
  $('toast-text').textContent = message;
  $('toast-undo').hidden = !onUndo;
  $('toast').hidden = false;
  toastTimer = setTimeout(hideToast, 10_000);
}
function hideToast() {
  clearTimeout(toastTimer);
  undo = null;
  $('toast').hidden = true;
}

function exampleSheet() {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return normaliseSheet({
    date: `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`,
    location: 'Harbour Studios, Stage 2, Dock Road',
    callTime: '07:00',
    scenes: [
      { number: '14A', description: 'EXT. ROOFTOP - DUSK. Maya and Dev argue', time: '17:30' },
      { number: '12', description: 'INT. KITCHEN - DAY. Maya finds the letter', time: '08:30' },
      { number: '13', description: 'INT. HALLWAY - DAY. Dev comes home early', time: '11:15' },
      { number: '21', description: 'EXT. HARBOUR - NIGHT. The boat leaves', time: '00:30' },
    ],
    cast: [
      { name: 'Arjun Rao', character: 'Dev', time: '09:45' },
      { name: 'Priya Nair', character: 'Maya', time: '06:15' },
      { name: 'Tom Ellery', character: 'Harbour master', time: '' },
    ],
  });
}

// ---- Paste helper ----------------------------------------------------------

let aiReady = false;

async function openPaste() {
  $('paste-result').textContent = '';
  $('paste-help').textContent = 'Checking whether the AI helper is available…';
  $('paste-dialog').showModal();
  $('paste-text').focus();
  aiReady = await fetch('api/parse', { signal: AbortSignal.timeout(5000) })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => body?.ai === true)
    .catch(() => false);
  $('paste-help').textContent = aiReady
    ? 'Paste it however it was written. The text is sent to Claude, an AI service by Anthropic, which sorts it into scenes and cast. Check the times afterwards.'
    : 'The AI helper is not set up here, so a simple reader in your browser will be used. It works best with one scene or person per line.';
}

async function readPasted(text) {
  if (aiReady) {
    try {
      const response = await fetch('api/parse', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }), signal: AbortSignal.timeout(58_000),
      });
      if (response.ok) {
        const body = await response.json();
        const unread = Array.isArray(body.unread) ? body.unread.filter((line) => typeof line === 'string') : [];
        return { found: normaliseSheet(body), unread, note: '' };
      }
    } catch { /* fall through to the built-in reader */ }
    const { unread, ...rest } = readText(text);
    return { found: normaliseSheet(rest), unread, note: 'The AI helper did not answer, so the simple reader was used.' };
  }
  const { unread, ...rest } = readText(text);
  return { found: normaliseSheet(rest), unread, note: '' };
}

async function submitPaste(event) {
  event.preventDefault();
  const button = $('paste-submit');
  const result = $('paste-result');
  button.disabled = true;
  result.textContent = 'Reading the list…';
  const { found, unread, note } = await readPasted($('paste-text').value);
  button.disabled = false;

  const { sheet: merged, added, kept } = mergeSheets(sheet, found);
  const filled = ['date', 'location', 'callTime'].some((field) => merged[field] !== sheet[field]);
  const rows = [...added.scenes, ...added.cast];
  if (!rows.length && !filled) {
    result.textContent = [note, 'Nothing new was found. Try one scene per line, starting with its number.'].filter(Boolean).join(' ');
    return;
  }

  const untimed = rows.filter((row) => !row.time).length;
  const names = { date: 'date', location: 'location', callTime: 'general call' };
  const counts = [
    added.scenes.length && plural(added.scenes.length, 'scene', 'scenes'),
    added.cast.length && plural(added.cast.length, 'cast member', 'cast members'),
  ].filter(Boolean);
  const summary = [
    rows.length ? `Added ${counts.join(' and ')}.` : 'Filled in the shoot day.',
    untimed ? `${untimed} ${untimed === 1 ? 'has' : 'have'} no time yet.` : '',
    kept.length ? `Your ${kept.map((field) => names[field]).join(' and ')} stayed as it was.` : '',
    note,
  ].filter(Boolean).join(' ');

  replaceSheet(merged, summary);
  if (unread.length) {
    // The dialog covers the undo message, so hold it back until the dialog closes.
    const undoPaste = undo;
    hideToast();
    $('paste-dialog').addEventListener('close', () => toast(summary, undoPaste, { untilEdit: true }), { once: true });
    // Leave what was not understood in the box, so nothing goes missing unnoticed.
    $('paste-text').value = unread.join('\n');
    result.textContent = `${summary} ${plural(unread.length, 'line', 'lines')} could not be read and ${unread.length === 1 ? 'is' : 'are'} still in the box.`;
  } else {
    $('paste-text').value = '';
    $('paste-dialog').close();
  }
}

// ---- Sharing ---------------------------------------------------------------

const shareUrl = () => `${location.origin}${location.pathname}${SHARE_PREFIX}${encodeSheet(sheet)}`;

function openShare() {
  if (isEmptySheet(sheet)) {
    toast('Fill in the sheet before sharing it', null);
    return;
  }
  $('share-link').value = shareUrl();
  $('share-result').textContent = '';
  // On a phone, go straight to WhatsApp, Messages and so on. The dialog is the fallback.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    sendLink();
    return;
  }
  showShareDialog();
}

function showShareDialog() {
  $('share-native').hidden = !navigator.share;
  $('share-local').hidden = !['localhost', '127.0.0.1'].includes(location.hostname);
  $('share-dialog').showModal();
}

async function copyLink() {
  const input = $('share-link');
  input.select();
  try {
    await navigator.clipboard.writeText(input.value);
    $('share-result').textContent = 'Link copied.';
  } catch {
    $('share-result').textContent = 'Could not copy it for you. The link is selected, so copy it by hand.';
  }
}

async function sendLink() {
  const when = sheet.date ? ` for ${formatDate(sheet.date)}` : '';
  try {
    await navigator.share({ title: `Call sheet${when}`, url: $('share-link').value });
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (!$('share-dialog').open) showShareDialog();
    $('share-result').textContent = 'Could not open the share menu. Copy the link instead.';
  }
}

// ---- Theme -----------------------------------------------------------------

const THEME_KEY = 'call-sheet:theme';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let themeChoice = 'light';
try { themeChoice = localStorage.getItem(THEME_KEY) || themeChoice; } catch { /* stays light */ }

function applyTheme() {
  const dark = themeChoice === 'dark' || (themeChoice === 'system' && systemDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#000000' : '#f5f5f7';
  const label = `Switch to ${dark ? 'light' : 'dark'} theme`;
  $('theme-toggle').setAttribute('aria-label', label);
  $('theme-toggle').title = label;
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === themeChoice));
  }
}

/** The new theme spreads in a circle from the button, unless the person prefers less motion. */
function chooseTheme(button, choice) {
  themeChoice = choice;
  try { localStorage.setItem(THEME_KEY, themeChoice); } catch { /* lasts until the page closes */ }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    applyTheme();
    return;
  }
  const box = button.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(applyTheme).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 400, easing: 'ease-out', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => { /* the theme still changes, just without the animation */ });
}

// ---- Start -----------------------------------------------------------------

function showTab(tab) {
  document.body.dataset.tab = tab;
  for (const button of document.querySelectorAll('[data-show]')) {
    button.setAttribute('aria-pressed', String(button.dataset.show === tab));
  }
  window.scrollTo(0, 0);
}

function startEditing() {
  document.body.dataset.mode = 'edit';
  renderEditor();
  renderSheet(sheet);
}

function route() {
  hideToast();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  window.scrollTo(0, 0);
  sheet = load();
  viewed = null;
  if (!location.hash.startsWith(SHARE_PREFIX)) {
    startEditing();
    return;
  }
  document.body.dataset.mode = 'view';
  viewed = decodeSheet(location.hash.slice(SHARE_PREFIX.length));
  $('copy-to-edit').hidden = !viewed;
  $('print').hidden = !viewed;
  if (viewed) {
    renderSheet(viewed.sheet, viewed.sharedAt);
  } else {
    $('sheet').replaceChildren(el('div', { className: 'card sheet-message' },
      el('h1', {}, 'This link is incomplete'),
      el('p', {}, 'Part of it may have been cut off when it was sent. Ask for the link again.')));
  }
}

$('editor').addEventListener('submit', (event) => event.preventDefault());
$('editor').addEventListener('input', ({ target }) => {
  if (toastUntilEdit) hideToast();
  const { list, index, field } = target.dataset;
  if (list) sheet[list][index][field] = target.value;
  else sheet[target.name] = target.value;
  changed();
});
// Enter moves on to a fresh row, so a list can be typed without reaching for the mouse.
$('editor').addEventListener('keydown', (event) => {
  const { list } = event.target.dataset;
  if (event.key === 'Enter' && event.target.matches('input') && list) {
    event.preventDefault();
    addRow(list);
  }
});
for (const button of document.querySelectorAll('[data-add]')) button.addEventListener('click', () => addRow(button.dataset.add));
for (const button of document.querySelectorAll('[data-show]')) button.addEventListener('click', () => showTab(button.dataset.show));
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());

$('load-example').addEventListener('click', () => replaceSheet(exampleSheet(), 'Example loaded'));
$('clear').addEventListener('click', () => replaceSheet(emptySheet(), 'Sheet cleared'));
$('toast-undo').addEventListener('click', () => { const run = undo; hideToast(); run?.(); });
for (const button of document.querySelectorAll('[data-paste]')) button.addEventListener('click', openPaste);
$('paste-form').addEventListener('submit', submitPaste);
for (const button of document.querySelectorAll('[data-share]')) button.addEventListener('click', openShare);
$('share-copy').addEventListener('click', copyLink);
$('share-native').addEventListener('click', sendLink);
$('print').addEventListener('click', () => window.print());
$('copy-to-edit').addEventListener('click', () => {
  const copy = viewed.sheet;
  history.pushState(null, '', location.pathname);
  route();
  if (isEmptySheet(sheet)) { sheet = copy; changed({ redraw: true }); }
  else replaceSheet(copy, 'This copy replaced the sheet you had here');
});
// Another tab changed the sheet: pick that up, so this tab does not save an old copy over it.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY || viewed || document.body.dataset.mode !== 'edit') return;
  hideToast();
  sheet = load();
  startEditing();
});
window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);
systemDark.addEventListener('change', applyTheme);
for (const button of document.querySelectorAll('[data-theme-choice]')) button.addEventListener('click', () => chooseTheme(button, button.dataset.themeChoice));
$('theme-toggle').addEventListener('click', (event) => {
  chooseTheme(event.currentTarget, document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});
applyTheme();
route();
