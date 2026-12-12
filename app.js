import { empty, byTime, parseScenes, clean, encode, decode } from './logic.js';

const KEY = 'callsheet';
const $ = id => document.getElementById(id);

// A link with #sheet=... is a read-only copy and never overwrites your own draft.
let shared = location.hash.startsWith('#sheet=');
let sheet = empty();
try {
  sheet = shared ? decode(location.hash.slice(7))
    : clean(JSON.parse(localStorage.getItem(KEY)));
} catch {
  if (shared) $('status').textContent = 'This link is incomplete. Ask for it to be sent again.';
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(sheet)); }
  catch { $('status').textContent = 'This browser is blocking saving.'; }
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderList(kind, title, detail) {
  const rows = byTime(sheet[kind]).map(item => {
    const li = document.createElement('li');
    const body = document.createElement('div');
    body.append(el('strong', title(item)), el('span', detail(item)));
    li.append(el('time', item.time || 'TBC'), body);
    if (!shared) {
      const remove = el('button', 'Remove', 'remove');
      remove.onclick = () => {
        sheet[kind].splice(sheet[kind].indexOf(item), 1);
        save(); render();
      };
      li.append(remove);
    }
    return li;
  });
  $(kind).replaceChildren(...(rows.length ? rows : [el('li', `No ${kind} yet.`)]));
}

function render() {
  document.body.classList.toggle('shared', shared);
  const date = new Date(sheet.date + 'T00:00');
  $('v-date').textContent = isNaN(date) ? 'Date to be confirmed'
    : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('v-location').textContent = sheet.location || 'Location to be confirmed';
  $('v-call').textContent = sheet.call || '--:--';
  renderList('scenes', s => `Scene ${s.number}`, s => s.description);
  renderList('cast', c => c.name, c => c.character);
}

for (const field of ['date', 'location', 'call']) {
  $(field).value = sheet[field];
  $(field).oninput = e => { sheet[field] = e.target.value; save(); render(); };
}

for (const [formId, kind] of [['scene-form', 'scenes'], ['cast-form', 'cast']]) {
  $(formId).onsubmit = e => {
    e.preventDefault();
    sheet[kind].push(Object.fromEntries(new FormData(e.target)));
    save(); render();
    e.target.reset();
    e.target.querySelector('input').focus();
  };
}

$('import').onclick = () => {
  const { scenes, skipped } = parseScenes($('paste').value);
  sheet.scenes.push(...scenes);
  save(); render();
  $('paste').value = skipped.join('\n');
  $('status').textContent = `Added ${scenes.length} scene(s).` +
    (skipped.length ? ' The lines left in the box could not be read.' : '');
};

$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}#sheet=${encode(sheet)}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Call sheet', url });
    else {
      await navigator.clipboard.writeText(url);
      $('status').textContent = 'Link copied. Send a new one if you change the sheet.';
    }
  } catch (err) {
    if (err.name !== 'AbortError') prompt('Copy this link', url);
  }
};

$('print').onclick = () => window.print();
$('own').onclick = () => { location.href = location.pathname; };
window.onhashchange = () => location.reload();
render();
