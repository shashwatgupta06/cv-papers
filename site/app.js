/* CV Papers — every arXiv computer-vision / VLM / VLA paper, with a reading library.
   Data: data/meta.json, data/idx/<year>.json (search rows), data/abs/<yyyy-mm>.json (abstracts, on demand).
   Library (papers, categories, flags, highlights, notes, Claude threads, reading progress): localStorage,
   optionally synced to a private GitHub gist. Claude answers come from the owner's papers-ai service. */
'use strict';

/* ---------------- icons ---------------- */
const P = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  bookmarkf: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" fill="currentColor"/>',
  books: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM15.5 5.2l3.8-1 3.9 15.5-3.8 1z"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  quote: '<path d="M5 11h4v6H5zM5 11c0-3 1-5 4-6M14 11h4v6h-4zM14 11c0-3 1-5 4-6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  up: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
  send: '<path d="M4 12l16-8-6 16-2-7z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  toc: '<path d="M4 6h16M4 12h10M4 18h13"/>',
};
const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = ymd => { const y = Math.floor(ymd / 10000), m = Math.floor(ymd / 100) % 100, d = ymd % 100; return `${d > 1 ? d + ' ' : ''}${MONTHS[m - 1] || ''} ${y}`; };
const nf = new Intl.NumberFormat();
const now = () => Date.now();
const uid = p => p + '-' + Math.random().toString(36).slice(2, 9) + now().toString(36).slice(-3);
const ago = t => { const s = (now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; if (s < 86400 * 30) return Math.round(s / 86400) + ' d ago'; return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }); };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isPhone = () => matchMedia('(max-width: 899px)').matches;
function debounce(fn, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); fn(...a); }; return d; }
function monthOf(id) {
  let m = /^(\d\d)(\d\d)\.\d+/.exec(id);
  if (m) return `20${m[1]}-${m[2]}`;
  m = /^[a-z-]+(?:\.[A-Z]{2})?\/(\d\d)(\d\d)\d+/.exec(id);
  if (m) { const yy = +m[1]; return `${yy > 90 ? 1900 + yy : 2000 + yy}-${m[2]}`; }
  return null;
}
const COLORS = { red: '#FF453A', orange: '#FF9F0A', yellow: '#FFD60A', green: '#30D158', teal: '#40C8E0', blue: '#0A84FF', purple: '#BF5AF2', pink: '#FF375F', brown: '#AC8E68', gray: '#98989D' };
const ccol = c => COLORS[c] || COLORS.gray;
const HL = [
  { id: 'key', name: 'Key idea', c: '#FFD60A' }, { id: 'got', name: 'Got it', c: '#30D158' }, { id: 'def', name: 'Definition', c: '#64D2FF' },
  { id: 'confusing', name: 'Confusing', c: '#FF453A' }, { id: 'asked', name: 'Asked Claude', c: '#BF5AF2' },
];
const hlOf = id => HL.find(h => h.id === id) || HL[0];

/* ---------------- markdown with math ---------------- */
function renderMd(text) {
  const src = String(text || '');
  const math = [];
  // protect math from the markdown parser
  const prot = src.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g, (m, a, b, c, d) => {
    math.push({ tex: a || b || c || d, display: !!(a || b) }); return `\u0000M${math.length - 1}\u0000`;
  });
  let html = window.marked ? marked.parse(prot, { breaks: true, gfm: true }) : esc(prot).replace(/\n/g, '<br>');
  html = html.replace(/\u0000M(\d+)\u0000/g, (_, i) => {
    const m = math[+i];
    try { return window.katex ? katex.renderToString(m.tex, { displayMode: m.display, throwOnError: false, output: 'html' }) : esc(m.tex); } catch { return esc(m.tex); }
  });
  return window.DOMPurify ? DOMPurify.sanitize(html, { ADD_ATTR: ['target'] }) : html;
}

/* ---------------- library ---------------- */
const LIB_KEY = 'cvp.lib.v1', SYNC_KEY = 'cvp.sync.v1', UI_KEY = 'cvp.ui.v2', AI_KEY = 'cvp.ai.v1';
const GIST_FILE = 'cv-papers-library.json';
function defaultLib() {
  const flags = {};
  [['important', 'Important', 'red'], ['to-read', 'To read', 'orange'], ['reading', 'Reading', 'yellow'],
   ['read', 'Read', 'green'], ['implement', 'Implement', 'blue'], ['revisit', 'Revisit', 'purple']]
    .forEach(([id, name, color], i) => { flags[id] = { id, name, color, order: i, updated: 1 }; });
  return { version: 2, papers: {}, cats: {}, flags, ann: {}, reads: {}, last: null };
}
function normLib(l) { const d = defaultLib(); l = l || d; for (const k of ['papers', 'cats', 'flags', 'ann', 'reads']) l[k] = l[k] || (k === 'flags' ? d.flags : {}); if (!('last' in l)) l.last = null; l.version = 2; return l; }
let LIB = normLib(store.get(LIB_KEY, null));
const live = obj => Object.values(obj).filter(x => !x.deleted);
const liveCats = () => live(LIB.cats).sort((a, b) => a.name.localeCompare(b.name));
const liveFlags = () => live(LIB.flags).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
const saved = id => { const p = LIB.papers[id]; return p && !p.deleted ? p : null; };
const annsOf = id => live(LIB.ann).filter(a => a.paper === id);
const listeners = new Set();
function persist() {
  if (!store.set(LIB_KEY, LIB)) toast('Could not save in this browser — export your library to keep it.');
  scheduleSync();
}
function libChanged(what) { persist(); for (const f of listeners) f(what); }

function snapshotOf(id) {
  const i = ID2I.get(id);
  if (i !== undefined) { const r = ROWS[i]; return { id, title: r[1], auth: r[2], ymd: r[3], bits: r[4], venue: r[5], cat: r[6] }; }
  const p = LIB.papers[id];
  if (p) return { id, title: p.title, auth: p.auth, ymd: p.ymd, bits: p.bits, venue: p.venue, cat: p.cat };
  const r = LIB.reads[id];
  return r && r.title ? { id, title: r.title, auth: r.auth || '', ymd: r.ymd || 0, bits: r.bits || 0, venue: r.venue || '', cat: '' } : null;
}
function ensureSaved(id) {
  let p = saved(id);
  if (p) return p;
  const old = LIB.papers[id];
  p = { id, ...snapshotOf(id), cats: [], flags: [], note: '', added: now(), updated: now() };
  if (old && old.deleted) { p.cats = old.cats || []; p.flags = old.flags || []; p.note = old.note || ''; }
  LIB.papers[id] = p;
  return p;
}
function toggleSave(id) {
  if (saved(id)) {
    const p = LIB.papers[id], before = { ...p };
    p.deleted = true; p.updated = now(); libChanged('papers');
    toast('Removed from library', 'Undo', () => { LIB.papers[id] = { ...before, updated: now() }; libChanged('papers'); });
  } else { ensureSaved(id); libChanged('papers'); toast('Saved to library'); }
}
function setPaper(id, patch) { const p = ensureSaved(id); Object.assign(p, patch, { updated: now() }); libChanged('papers'); }

/* reading state: grey = never opened, blue = reading (with %), green = read */
function readState(id) {
  const r = LIB.reads[id];
  if (!r || !r.opened) return { cls: 'new', label: 'Not opened', frac: 0 };
  if (r.done) return { cls: 'read', label: 'Read', frac: 1 };
  return { cls: 'reading', label: `${Math.round((r.frac || 0) * 100)}% read`, frac: r.frac || 0 };
}
function touchRead(id, patch) {
  const s = snapshotOf(id) || {};
  const r = LIB.reads[id] || { id, opened: now(), frac: 0, done: false };
  Object.assign(r, { title: s.title || r.title, auth: s.auth || r.auth, ymd: s.ymd || r.ymd, bits: s.bits ?? r.bits, venue: s.venue ?? r.venue }, patch, { updated: now() });
  LIB.reads[id] = r;
  return r;
}

function mergeLibs(a, b) {
  a = normLib(a); b = normLib(b);
  const out = { version: 2 };
  for (const k of ['papers', 'cats', 'flags', 'ann', 'reads']) {
    out[k] = {};
    const A = a[k], B = b[k];
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const x = A[id], y = B[id];
      out[k][id] = !x ? y : !y ? x : ((y.updated || 0) > (x.updated || 0) ? y : x);
    }
  }
  out.last = !a.last ? b.last : !b.last ? a.last : ((b.last.t || 0) > (a.last.t || 0) ? b.last : a.last);
  return out;
}

/* ---------------- gist sync ---------------- */
let SYNC = store.get(SYNC_KEY, { token: '', gistId: '', last: 0, status: '' });
let syncing = false, syncAgain = false;
const scheduleSync = debounce(() => syncNow(), 2000);
async function gh(path, opts = {}) {
  const r = await fetch('https://api.github.com' + path, { ...opts, headers: { Authorization: `Bearer ${SYNC.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(r.status === 401 ? 'GitHub rejected the token' : r.status === 404 ? 'Gist not found (does the token have gist access?)' : `GitHub error ${r.status}`);
  return r.json();
}
async function syncNow(manual) {
  if (!SYNC.token) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; setStatus();
  try {
    if (!SYNC.gistId) { const g = (await gh('/gists?per_page=100')).find(g => g.files && g.files[GIST_FILE]); if (g) SYNC.gistId = g.id; }
    let remote = null;
    if (SYNC.gistId) {
      const f = (await gh('/gists/' + SYNC.gistId)).files[GIST_FILE];
      if (f) { try { remote = JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content); } catch { remote = null; } }
    }
    const merged = remote ? mergeLibs(LIB, remote) : LIB;
    const changedLocal = JSON.stringify(merged) !== JSON.stringify(LIB);
    LIB = normLib(merged); store.set(LIB_KEY, LIB);
    const body = JSON.stringify({ description: 'CV Papers library', files: { [GIST_FILE]: { content: JSON.stringify(LIB) } } });
    if (!SYNC.gistId) SYNC.gistId = (await gh('/gists', { method: 'POST', body: JSON.stringify({ public: false, ...JSON.parse(body) }) })).id;
    else if (!remote || JSON.stringify(normLib(remote)) !== JSON.stringify(LIB)) await gh('/gists/' + SYNC.gistId, { method: 'PATCH', body });
    SYNC.last = now(); SYNC.status = '';
    if (changedLocal) for (const f of listeners) f('sync');
    if (manual) toast('Library synced');
  } catch (e) { SYNC.status = e.message || 'Sync failed'; if (manual) toast(SYNC.status); }
  finally { store.set(SYNC_KEY, SYNC); syncing = false; setStatus(); if (syncAgain) { syncAgain = false; scheduleSync(); } }
}
function syncLabel() {
  if (!SYNC.token) return 'Off — kept in this browser only';
  if (syncing) return 'Syncing…';
  if (SYNC.status) return SYNC.status;
  return SYNC.last ? 'Synced ' + ago(SYNC.last) : 'Not synced yet';
}

/* ---------------- Claude (papers-ai service) ---------------- */
let AI = Object.assign({ url: 'https://papers.34-60-66-205.sslip.io', token: '', model: 'default', ok: null }, store.get(AI_KEY, {}));
const saveAI = () => store.set(AI_KEY, { url: AI.url, token: AI.token, model: AI.model });
async function aiFetch(path, opts = {}) {
  const r = await fetch(AI.url.replace(/\/$/, '') + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(AI.token ? { Authorization: 'Bearer ' + AI.token } : {}) } });
  if (r.status === 401) { AI.ok = false; setStatus(); throw new Error('Sign in to Claude in Settings'); }
  if (!r.ok) { let m = `Claude service error ${r.status}`; try { m = (await r.json()).detail || m; } catch {} throw new Error(m); }
  return r.json();
}
async function aiCheck() {
  if (!AI.token) { AI.ok = null; setStatus(); return; }
  try { await aiFetch('/api/me'); AI.ok = true; } catch { AI.ok = AI.ok === false ? false : 'down'; }
  setStatus();
}

/* ---------------- paper index ---------------- */
let META = null;
const ROWS = [];        // [id, title, authors, yyyymmdd, topicBits, venue, primaryCat]
const HAY = [];
const ID2I = new Map();
let loadedYears = 0, loadError = '';
const absCache = new Map();
async function loadIndex() {
  try { META = await (await fetch('data/meta.json', { cache: 'no-cache' })).json(); }
  catch { loadError = 'Could not load the paper index.'; setStatus(); route(); return; }
  if (VIEW.name !== 'read') setHeader();
  setStatus();
  for (const f of listeners) f('meta');
  const years = Object.keys(META.years).sort().reverse();
  for (const y of years) {
    try {
      const rows = await (await fetch(`data/idx/${y}.json?v=${encodeURIComponent(META.built)}`)).json();
      const base = ROWS.length;
      for (let k = 0; k < rows.length; k++) { ROWS.push(rows[k]); ID2I.set(rows[k][0], base + k); }
    } catch { loadError = `Could not load ${y}.`; }
    loadedYears++;
    setStatus();
    for (const f of listeners) f('rows');
  }
}
const indexDone = () => META && loadedYears >= Object.keys(META.years).length;
function hay(i) { let h = HAY[i]; if (h === undefined) { const r = ROWS[i]; h = HAY[i] = (r[1] + ' \u0001 ' + r[2] + ' \u0001 ' + r[0] + ' ' + r[5]).toLowerCase(); } return h; }
async function loadAbs(id) {
  const m = monthOf(id);
  if (!m) return null;
  if (!absCache.has(m)) absCache.set(m, fetch(`data/abs/${m}.json?v=${encodeURIComponent(META ? META.built : '')}`).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return (await absCache.get(m))[id] || null;
}
function topicNames(bits, max = 99) {
  if (!META || !bits) return [];
  const out = [];
  for (let i = 0; i < META.topics.length && out.length < max; i++) if (bits >> i & 1) out.push(META.topics[i].name);
  return out;
}

/* ---------------- UI state ---------------- */
const S = Object.assign({ q: '', topics: [], topicMode: 'any', sort: 'new', yFrom: 0, yTo: 0, venue: '', venueOnly: false, unseen: false, libQ: '', libSort: 'added', libGroup: 'topic', nbQ: '' }, store.get(UI_KEY, {}));
const saveUI = debounce(() => store.set(UI_KEY, { q: S.q, topics: S.topics, topicMode: S.topicMode, sort: S.sort, yFrom: S.yFrom, yTo: S.yTo, venue: S.venue, venueOnly: S.venueOnly, unseen: S.unseen, libQ: S.libQ, libSort: S.libSort, libGroup: S.libGroup }), 300);
let VIEW = { name: 'home' };

/* ---------------- header, status, tabs ---------------- */
const TABS = [['home', 'home', 'Home'], ['browse', 'search', 'Browse'], ['library', 'books', 'Library'], ['notebook', 'note', 'Notebook'], ['settings', 'gear', 'Settings']];
function renderTabs() {
  const cur = VIEW.name === 'read' ? '' : VIEW.name;
  const html = (cls) => TABS.map(([v, i, l]) => `<button data-go="#/${v}" class="${cur === v ? 'on' : ''}">${ic(i)}<span>${l}</span></button>`).join('');
  $('#tabs').innerHTML = html(); $('#tabbar').innerHTML = html();
}
function setHeader(title, sub) {
  $('#htitle').firstChild.textContent = title || 'CV Papers';
  $('#hsub').textContent = sub || (META ? `${nf.format(META.total)} computer vision, VLM and VLA papers on arXiv · updated ${new Date(META.built).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Loading the index…');
}
function setStatus() {
  let cls = 'ok', txt;
  if (loadError) { cls = 'bad'; txt = loadError; }
  else if (!META || !indexDone()) { cls = 'run'; txt = META ? `Loading index ${Math.round(ROWS.length / META.total * 100)}%` : 'Loading index…'; }
  else if (syncing) { cls = 'run'; txt = 'Syncing library'; }
  else if (SYNC.token && SYNC.status) { cls = 'bad'; txt = 'Sync: ' + SYNC.status; }
  else if (AI.ok === false) { cls = 'warn'; txt = 'Claude: sign in again'; }
  else if (AI.ok === 'down') { cls = 'warn'; txt = 'Claude service unreachable'; }
  else { txt = (SYNC.token ? 'Synced' : 'Library in this browser') + (AI.ok === true ? ' · Claude ready' : ''); }
  $('#status').innerHTML = `<span class="dot ${cls}"></span><span>${esc(txt)}</span>`;
  $('#foot-sync').textContent = SYNC.token ? ' and in your private gist' : '';
}

/* ---------------- router ---------------- */
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, a, b, c] = h.split('/').map(decodeURIComponent);
  const prev = VIEW.name;
  if (name === 'read' && a) { VIEW = { name: 'read', id: a, ann: b === 'ann' ? c : '' }; }
  else if (name === 'library') VIEW = { name: 'library', kind: a || 'all', id: b || '' };
  else if (['browse', 'notebook', 'settings'].includes(name)) VIEW = { name };
  else VIEW = { name: 'home' };
  if (prev === 'read' && VIEW.name !== 'read') window.Reader && Reader.close();
  if (VIEW.name !== 'read') window.BACK = location.hash || '#/home';
  renderTabs();
  const main = $('#main');
  if (VIEW.name !== 'read') setHeader();
  if (VIEW.name === 'read') { window.Reader.open(VIEW.id, { ann: VIEW.ann, keepView: prev === 'read' }); }
  else ({ home: renderHome, browse: renderBrowse, library: renderLibrary, notebook: renderNotebook, settings: renderSettings })[VIEW.name]();
  if (prev !== VIEW.name || VIEW.name === 'library') { main.classList.remove('view-in'); void main.offsetWidth; main.classList.add('view-in'); clearTimeout(route.t); route.t = setTimeout(() => main.classList.remove('view-in'), 1000); if (VIEW.name !== 'read') scrollTo(0, 0); }
  bindTilt();
}
const go = h => { if (location.hash === h) route(); else location.hash = h; };
addEventListener('hashchange', route);

/* ---------------- shared bits ---------------- */
function ring(frac, label) {
  const off = (314 * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1);
  return `<svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="gr" x1="0" x2="1"><stop offset="0" stop-color="#0A84FF"/><stop offset="1" stop-color="#64D2FF"/></linearGradient></defs>
    <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="10"/>
    <circle class="p" cx="60" cy="60" r="50" fill="none" stroke="url(#gr)" stroke-width="10" stroke-linecap="round" stroke-dasharray="314" stroke-dashoffset="${off}" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" fill="#fff" font-size="20" font-weight="600">${esc(label)}</text></svg>`;
}
function hbars(rows, max, onclick) {
  if (!rows.length) return '<div class="nodata">No data yet</div>';
  return `<div class="hb">${rows.map(r => `<${onclick ? `button data-go="${esc(r.go || '')}"` : 'div'} class="hrow"><span title="${esc(r.label)}">${esc(r.label)}</span><div class="bar"><i style="width:${max ? Math.max(3, r.value / max * 100) : 0}%;${r.color ? `background:${r.color}` : ''}"></i></div><span>${nf.format(r.value)}</span></${onclick ? 'button' : 'div'}>`).join('')}</div>`;
}
function stHtml(id) { const s = readState(id); return `<span class="st ${s.cls}">${esc(s.label)}</span>`; }
function chk(id) {
  const s = readState(id);
  return s.cls === 'read' ? '<span class="chk y">✓</span>' : s.cls === 'reading' ? `<span class="chk r" style="--p:${Math.round(s.frac * 100)}%"></span>` : '<span class="chk n">·</span>';
}

/* ---------------- virtual list ---------------- */
class VList {
  constructor(renderRow, getId) {
    this.renderRow = renderRow; this.getId = getId; this.n = 0; this.el = null; this.raf = 0; this.drawn = new Map();
    addEventListener('scroll', () => this.schedule(), { passive: true });
    addEventListener('resize', () => { this.rowH = 0; this.setCount(this.n, true); });
  }
  mount(el) { this.el = el; this.drawn.clear(); el.innerHTML = ''; this.rowH = 0; this.setCount(this.n, true); }
  h() { if (!this.rowH) this.rowH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-h')) || 92; return this.rowH; }
  setCount(n, keepScroll) {
    this.n = n;
    if (!this.el || !this.el.isConnected) return;
    this.el.style.height = (n * this.h()) + 'px';
    if (!keepScroll) { const top = this.el.getBoundingClientRect().top + scrollY - 20; if (scrollY > top) scrollTo(0, Math.max(0, top)); }
    this.redraw(true);
  }
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.redraw(false); }); }
  redraw(force) {
    if (!this.el || !this.el.isConnected) return;
    const h = this.h(), top = this.el.getBoundingClientRect().top;
    const from = Math.max(0, Math.floor(-top / h) - 6), to = Math.min(this.n, Math.ceil((innerHeight - top) / h) + 6);
    if (force) { this.el.innerHTML = ''; this.drawn.clear(); }
    for (const [k, node] of this.drawn) if (k < from || k >= to) { node.remove(); this.drawn.delete(k); }
    const frag = document.createDocumentFragment();
    for (let k = from; k < to; k++) {
      if (this.drawn.has(k)) continue;
      const d = document.createElement('div');
      const id = this.getId(k);
      d.className = 'prow' + (readState(id).cls !== 'new' ? ' seen' : ''); d.style.top = (k * h) + 'px'; d.dataset.id = id;
      d.innerHTML = this.renderRow(k);
      frag.appendChild(d); this.drawn.set(k, d);
    }
    this.el.appendChild(frag);
  }
}
function highlight(text, toks) {
  const s = esc(text);
  const t = toks.filter(x => x.length > 1);
  if (!t.length) return s;
  return s.replace(new RegExp('(' + t.map(x => esc(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi'), '<mark class="q">$1</mark>');
}
function libMarks(p) {
  if (!p) return '';
  const fs = (p.flags || []).map(id => LIB.flags[id]).filter(f => f && !f.deleted);
  const cs = (p.cats || []).map(id => LIB.cats[id]).filter(c => c && !c.deleted);
  return fs.map(f => `<span class="tag"><span class="sw" style="background:${ccol(f.color)}"></span>${esc(f.name)}</span>`).join('') +
    cs.slice(0, 2).map(c => `<span class="tag"><span class="sw" style="background:${ccol(c.color)}"></span>${esc(c.name)}</span>`).join('');
}
function paperRow(r, toks, opts = {}) {
  const p = saved(r.id), st = readState(r.id);
  const na = opts.counts ? annsOf(r.id).length : 0;
  const sub = opts.note && p && p.note ? `<div class="note">${esc(p.note.split('\n')[0])}</div>` : `<div class="s">${highlight(r.auth, toks)}</div>`;
  return `<div class="sdot"><i class="${st.cls}" title="${esc(st.label)}"></i></div>
    <div class="body"><div class="t">${highlight(r.title, toks)}</div>${sub}
      <div class="m">${st.cls !== 'new' ? `<span class="st ${st.cls}">${esc(st.label)}</span>` : ''}${libMarks(p)}<span>${fmtDate(r.ymd)}</span>${r.venue ? `<span class="tag acc">${esc(r.venue)}</span>` : ''}${topicNames(r.bits, p ? 1 : 2).map(t => `<span class="tag">${esc(t)}</span>`).join('')}${na ? `<span class="tag">${na} highlight${na === 1 ? '' : 's'}</span>` : ''}</div></div>
    <button class="save${p ? ' on' : ''}" data-save="${esc(r.id)}" aria-label="${p ? 'Remove from library' : 'Save to library'}" title="${p ? 'Saved' : 'Save'}">${ic(p ? 'bookmarkf' : 'bookmark')}</button>`;
}
const rowObj = r => ({ id: r[0], title: r[1], auth: r[2], ymd: r[3], bits: r[4], venue: r[5], cat: r[6] });

/* ---------------- Home ---------------- */
function homeData() {
  const papers = live(LIB.papers), anns = live(LIB.ann), reads = Object.values(LIB.reads).filter(r => r.opened);
  const readN = papers.filter(p => readState(p.id).cls === 'read').length;
  const queue = papers.filter(p => (p.flags || []).includes('to-read'));
  const notes = anns.filter(a => (a.note || '').trim()).length + papers.filter(p => (p.note || '').trim()).length;
  const answers = anns.reduce((n, a) => n + (a.thread || []).filter(m => m.role === 'ai' && m.status === 'done').length, 0);
  return { papers, anns, reads, readN, queue, notes, answers };
}
function renderHome() {
  const d = homeData();
  const frac = d.papers.length ? d.readN / d.papers.length : 0;
  const weekAgo = now() - 7 * 86400e3;
  const openedWeek = d.reads.filter(r => r.updated > weekAgo).length;
  const hlWeek = d.anns.filter(a => a.created > weekAgo).length;
  // topics of the library
  const tc = new Map();
  for (const p of d.papers) for (const t of topicNames(p.bits)) tc.set(t, (tc.get(t) || 0) + 1);
  const topics = [...tc].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }));
  const flags = liveFlags().map(f => ({ label: f.name, value: d.papers.filter(p => (p.flags || []).includes(f.id)).length, color: ccol(f.color), go: `#/library/flag/${f.id}` })).filter(x => x.value);
  const cats = liveCats().map(c => ({ label: c.name, value: d.papers.filter(p => (p.cats || []).includes(c.id)).length, color: ccol(c.color), go: `#/library/cat/${c.id}` }));
  const hlc = HL.map(h => ({ label: h.name, value: d.anns.filter(a => a.color === h.id).length, color: h.c }));
  const recentNotes = d.anns.filter(a => (a.note || '').trim() || (a.thread || []).length).sort((a, b) => b.updated - a.updated).slice(0, 4);
  const cont = d.reads.filter(r => !r.done).sort((a, b) => b.updated - a.updated).slice(0, 6);
  const queue = d.queue.sort((a, b) => (readState(a.id).cls === 'read') - (readState(b.id).cls === 'read') || b.added - a.added).slice(0, 8);
  $('#main').innerHTML = `
  <div class="layout"><div class="main">
    <div class="grid g4">
      <div class="glass card hero tilt">${ring(frac, Math.round(frac * 100) + '%')}
        <div><div class="k">Library read</div><div class="v">${nf.format(d.readN)}<small>/ ${nf.format(d.papers.length)}</small></div>
        <div class="muted" style="margin-top:6px">${d.papers.length ? 'saved papers you have finished' : 'Save papers from Browse to start'}</div></div></div>
      <div class="glass card tilt"><div class="k">To read</div><div class="v">${nf.format(d.queue.filter(p => readState(p.id).cls !== 'read').length)}<small>/ ${nf.format(d.queue.length)}</small></div><div class="muted">flagged To read, not finished</div></div>
      <div class="glass card tilt"><div class="k">Highlights</div><div class="v">${nf.format(d.anns.length)}</div><div class="muted">${nf.format(d.notes)} notes · ${nf.format(d.answers)} Claude answers</div></div>
      <div class="glass card tilt"><div class="k">This week</div><div class="meters">
        <b>Opened</b><div class="bar"><i style="width:${Math.min(100, openedWeek / 10 * 100)}%"></i></div><span class="meta">${openedWeek} paper${openedWeek === 1 ? '' : 's'} · goal 10</span>
        <b>Highlighted</b><div class="bar"><i style="width:${Math.min(100, hlWeek / 30 * 100)}%"></i></div><span class="meta">${hlWeek} passage${hlWeek === 1 ? '' : 's'} · goal 30</span></div></div>
    </div>
    <div class="sect">Your reading</div>
    <div class="grid g3">
      <div class="glass card tilt"><div class="k">Topics you save</div><div class="v">${topics.length ? esc(topics[0].label) : '–'}</div><div class="muted">${topics.length ? 'your most saved topic' : 'no data yet'}</div><div style="margin-top:14px">${hbars(topics, topics[0]?.value || 0)}</div></div>
      <div class="glass card tilt"><div class="k">Highlight colours</div><div class="v">${nf.format(d.anns.length)}</div><div class="muted">passages marked while reading</div><div style="margin-top:14px">${hbars(hlc.filter(x => x.value), Math.max(1, ...hlc.map(x => x.value)))}</div></div>
      <div class="glass card tilt"><div class="k">Latest notes</div><div class="v">${nf.format(d.notes)}</div><div class="muted">notes and questions</div><div style="margin-top:10px">${recentNotes.length ? recentNotes.map(a => `<button class="srow" data-go="#/read/${esc(a.paper)}/ann/${esc(a.id)}"><span>${esc((a.note || a.quote || '').slice(0, 70))}</span><span class="n">${ago(a.updated)}</span></button>`).join('') : '<div class="nodata">No notes yet — select text in a paper to start</div>'}</div></div>
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div class="glass card tilt"><h2>Library breakdown <button class="act" data-go="#/library">Open library</button></h2>
        <div class="k" style="margin-bottom:10px">Flags</div>${hbars(flags, Math.max(1, ...flags.map(x => x.value)), true)}
        <div class="k" style="margin:18px 0 10px">Categories</div>${cats.length ? hbars(cats, Math.max(1, ...cats.map(x => x.value)), true) : '<div class="nodata">No categories yet</div>'}</div>
      <div class="glass card tilt"><h2>Continue reading</h2>${cont.length ? `<table><thead><tr><th>Paper</th><th>State</th><th style="width:26%">Progress</th></tr></thead><tbody>
        ${cont.map(r => `<tr data-go="#/read/${esc(r.id)}"><td class="t" title="${esc(r.title)}">${esc(r.title)}</td><td>${stHtml(r.id)}</td><td><div class="bar"><i style="width:${Math.round((r.frac || 0) * 100)}%"></i></div></td></tr>`).join('')}</tbody></table>` : '<div class="nodata">– Nothing in progress. Open any paper to start reading.</div>'}</div>
    </div>
  </div>
  <aside class="side match">
    <div class="glass card"><h2>Reading queue <button class="act" data-go="#/library/flag/to-read">All</button></h2>
      ${queue.length ? queue.map(p => mini(p)).join('') : '<div class="nodata">– Flag papers “To read” to build your queue</div>'}</div>
    <div class="glass card fill"><h2>Your library <button class="act" data-go="#/library">Open</button></h2><div class="scroll" id="quick"></div></div>
  </aside></div>`;
  fillQuick();
  matchSide();
}
/* side panel ends where the main column ends; its long card scrolls inside (wide screens only) */
let sideRO = null;
function matchSide() {
  if (sideRO) sideRO.disconnect();
  const side = $('.side.match'), main = side && side.parentElement.querySelector('.main');
  if (!side || !main) return;
  const apply = () => { side.style.height = matchMedia('(min-width: 1201px)').matches ? main.offsetHeight + 'px' : ''; };
  sideRO = new ResizeObserver(apply); sideRO.observe(main); apply();
}
/* compact paper item used in side panels */
function mini(p, extra) {
  const st = readState(p.id), t = topicNames(bitsOf(p), 1)[0];
  return `<button class="mini" data-go="#/read/${esc(p.id)}"><span class="mk">${chk(p.id)}</span><span class="mt" title="${esc(p.title)}">${esc(p.title || p.id)}</span>
    <span class="mm"><span class="st ${st.cls}">${esc(st.label)}</span>${t ? `<span>${esc(t)}</span>` : ''}${extra ? `<span>${esc(extra)}</span>` : ''}</span></button>`;
}
/* topic bits of a saved paper, from the live index when it is loaded */
function bitsOf(p) { const i = ID2I.get(p.id); return i !== undefined ? ROWS[i][4] : (p.bits || 0); }
/* primary topic: the first matching topic in the index's order (VLM, VLA, … come first) */
function primaryTopic(p) { const t = topicNames(bitsOf(p), 1)[0]; return t || 'Other'; }
function topicGroups(papers) {
  const g = new Map();
  for (const p of papers) { const t = primaryTopic(p); if (!g.has(t)) g.set(t, []); g.get(t).push(p); }
  const order = META ? META.topics.map(t => t.name) : [];
  return [...g].sort((x, y) => (x[0] === 'Other') - (y[0] === 'Other') || order.indexOf(x[0]) - order.indexOf(y[0]));
}
function fillQuick() {
  const el = $('#quick'); if (!el) return;
  const papers = live(LIB.papers);
  if (!papers.length) { el.innerHTML = '<div class="nodata">– Save papers from Browse; they are grouped here by topic</div><div style="margin-top:12px"><button class="btn primary" data-go="#/browse">Browse papers</button></div>'; return; }
  const groups = topicGroups(papers);
  const recent = papers.slice().sort((a, b) => b.added - a.added).slice(0, 12);
  el.innerHTML = `<div class="k" style="margin-bottom:6px">By topic</div>
    ${groups.map(([t, ps]) => `<button class="srow" data-go="#/library/topic/${encodeURIComponent(t)}"><span>${esc(t)}</span><span class="n">${ps.length} · ${ps.filter(p => readState(p.id).cls === 'read').length} read</span></button>`).join('')}
    ${liveCats().length ? `<div class="k" style="margin:16px 0 8px">Categories</div><div class="picker">${liveCats().map(c => `<button class="chip" data-go="#/library/cat/${esc(c.id)}"><span class="sw" style="background:${ccol(c.color)}"></span>${esc(c.name)}</button>`).join('')}</div>` : ''}
    <div class="k" style="margin:16px 0 6px">Recently saved</div>
    ${recent.map(p => mini(p, 'saved ' + ago(p.added))).join('')}`;
}

/* ---------------- Browse ---------------- */
let RESULT = new Int32Array(0);
const tokens = q => { const out = []; q.toLowerCase().replace(/"([^"]+)"|(\S+)/g, (_, a, b) => { out.push(a || b); }); return out; };
function topicMask() { let m = 0; for (const t of S.topics) { const i = META ? META.topics.findIndex(x => x.name === t) : -1; if (i >= 0) m |= (1 << i); } return m >>> 0; }
function applyFilter(keepScroll) {
  if (!META) return;
  const toks = tokens(S.q), mask = topicMask(), all = S.topicMode === 'all';
  const yf = S.yFrom ? S.yFrom * 10000 : 0, yt = S.yTo ? S.yTo * 10000 + 9999 : 99999999, venue = S.venue.toLowerCase();
  const res = [], scores = S.sort === 'match' && toks.length ? [] : null;
  for (let i = 0; i < ROWS.length; i++) {
    const r = ROWS[i];
    if (r[3] < yf || r[3] > yt) continue;
    if (mask) { const b = r[4] & mask; if (all ? b !== mask : !b) continue; }
    if (S.venueOnly && !r[5]) continue;
    if (venue && !r[5].toLowerCase().startsWith(venue)) continue;
    if (S.unseen && LIB.reads[r[0]] && LIB.reads[r[0]].opened) continue;
    if (toks.length) {
      const h = hay(i); let ok = true;
      for (const t of toks) if (h.indexOf(t) < 0) { ok = false; break; }
      if (!ok) continue;
      if (scores) { const t1 = r[1].toLowerCase(); let s = 0; for (const t of toks) if (t1.indexOf(t) >= 0) s += 2; scores[i] = s; }
    }
    res.push(i);
  }
  if (S.sort === 'old') res.reverse();
  else if (scores) res.sort((a, b) => (scores[b] - scores[a]) || (ROWS[b][3] - ROWS[a][3]));
  RESULT = Int32Array.from(res);
  const c = $('#bcount'); if (c) c.textContent = `${nf.format(RESULT.length)} paper${RESULT.length === 1 ? '' : 's'}${indexDone() ? '' : ' so far'}`;
  const e = $('#bempty'); if (e) e.innerHTML = RESULT.length || !ROWS.length ? '' : '<div class="empty"><b>No papers match</b>Try fewer words, another topic or a wider year range.</div>';
  browseList.setCount(RESULT.length, keepScroll);
}
const applyFilterSoon = debounce(() => { applyFilter(false); saveUI(); }, 140);
const browseList = new VList(k => { const r = ROWS[RESULT[k]]; return paperRow(rowObj(r), tokens(S.q)); }, k => ROWS[RESULT[k]][0]);
function renderBrowse() {
  const ys = META ? Object.keys(META.years).sort() : [];
  const opt = (v, sel, l) => `<option value="${esc(v)}"${String(sel) === String(v) ? ' selected' : ''}>${esc(l)}</option>`;
  const VEN = ['CVPR', 'ICCV', 'ECCV', 'NeurIPS', 'ICLR', 'ICML', 'AAAI', 'IJCAI', 'WACV', 'BMVC', 'ACCV', '3DV', 'TPAMI', 'IJCV', 'TIP', 'ACM MM', 'MICCAI', 'CoRL', 'RSS', 'ICRA', 'IROS', 'RA-L', 'SIGGRAPH', 'ACL', 'EMNLP', 'TMLR'];
  const recent = Object.values(LIB.reads).filter(r => r.opened).sort((a, b) => b.updated - a.updated).slice(0, 40);
  $('#main').innerHTML = `
  <div class="layout"><div class="main">
    <div class="toolbar"><div class="search">${ic('search')}<input id="q" type="search" placeholder="Search titles, authors or an arXiv id" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search" aria-label="Search papers">
      <button class="clear" data-act="clear-q" aria-label="Clear" ${S.q ? '' : 'data-off'}>${ic('x')}</button></div>
      <select class="sel" id="sort" aria-label="Sort">${opt('new', S.sort, 'Newest first')}${opt('old', S.sort, 'Oldest first')}${opt('match', S.sort, 'Best match')}</select></div>
    <div class="chips" id="topic-chips" style="margin-bottom:14px">${META ? `<button class="chip${S.topics.length ? '' : ' on'}" data-topic="">All topics</button>` + META.topics.map(t => `<button class="chip${S.topics.includes(t.name) ? ' on' : ''}" data-topic="${esc(t.name)}">${esc(t.name)} <span class="n">${t.count >= 1000 ? Math.round(t.count / 1000) + 'k' : t.count}</span></button>`).join('') : ''}</div>
    <div class="toolbar" style="margin-bottom:10px"><span class="muted" id="bcount"></span><span class="grow" style="flex:1"></span>
      <span class="muted" style="display:flex;gap:12px;align-items:center"><span style="display:flex;gap:6px;align-items:center"><i class="dot"></i>not opened</span><span style="display:flex;gap:6px;align-items:center"><i class="dot run"></i>reading</span><span style="display:flex;gap:6px;align-items:center"><i class="dot ok"></i>read</span></span></div>
    <div class="glass listcard"><div class="vlist" id="vlist"></div><div id="bempty"></div></div>
  </div>
  <aside class="side">
    <div class="glass card"><h2>Filters <button class="act" data-act="reset-filters">Reset</button></h2>
      <div class="k" style="margin-bottom:8px">Years</div>
      <div style="display:flex;gap:8px;align-items:center"><select class="sel" id="f-from" style="flex:1">${opt(0, S.yFrom, 'Any')}${ys.map(y => opt(y, S.yFrom, y)).join('')}</select><span class="faint">to</span><select class="sel" id="f-to" style="flex:1">${opt(0, S.yTo, 'Any')}${ys.map(y => opt(y, S.yTo, y)).join('')}</select></div>
      <div class="k" style="margin:16px 0 8px">Venue (from authors’ comments)</div>
      <select class="sel" id="f-venue" style="width:100%">${opt('', S.venue, 'Any venue')}${VEN.map(v => opt(v, S.venue, v)).join('')}</select>
      <div class="srow2" style="margin-top:8px"><div class="grow"><div class="ttl">Only with a known venue</div></div><input type="checkbox" class="switch" id="f-vonly" ${S.venueOnly ? 'checked' : ''}></div>
      <div class="srow2"><div class="grow"><div class="ttl">Hide papers I have opened</div></div><input type="checkbox" class="switch" id="f-unseen" ${S.unseen ? 'checked' : ''}></div>
      <div class="srow2"><div class="grow"><div class="ttl">Match all selected topics</div><div class="sub">Off: any of them</div></div><input type="checkbox" class="switch" id="f-all" ${S.topicMode === 'all' ? 'checked' : ''}></div>
    </div>
    <div class="glass card fill"><h2>Recently opened</h2><div class="scroll">${recent.length ? recent.map(r => mini(r, ago(r.updated))).join('') : '<div class="nodata">– Papers you open appear here</div>'}</div></div>
  </aside></div>`;
  browseList.mount($('#vlist'));
  applyFilter(true);
  $('#q').addEventListener('input', e => { S.q = e.target.value; $('[data-act=clear-q]').toggleAttribute('data-off', !S.q); applyFilterSoon(); });
  $('#sort').onchange = e => { S.sort = e.target.value; saveUI(); applyFilter(false); };
  const f = () => { S.yFrom = +$('#f-from').value; S.yTo = +$('#f-to').value; if (S.yFrom && S.yTo && S.yFrom > S.yTo) [S.yFrom, S.yTo] = [S.yTo, S.yFrom]; S.venue = $('#f-venue').value; S.venueOnly = $('#f-vonly').checked; S.unseen = $('#f-unseen').checked; S.topicMode = $('#f-all').checked ? 'all' : 'any'; saveUI(); applyFilter(false); };
  for (const id of ['f-from', 'f-to', 'f-venue', 'f-vonly', 'f-unseen', 'f-all']) $('#' + id).onchange = f;
}

/* ---------------- Library ---------------- */
let LIBITEMS = [];
const libList = new VList(k => paperRow(LIBITEMS[k], tokens(S.libQ), { note: true, counts: true }), k => LIBITEMS[k].id);
function renderLibrary() {
  const kind = VIEW.kind, id = VIEW.id;
  const cats = liveCats(), flags = liveFlags(), papers = live(LIB.papers);
  const valid = kind === 'all' || kind === 'notes' || kind === 'unread' || (kind === 'topic' && id) || (kind === 'cat' && cats.some(c => c.id === id)) || (kind === 'flag' && flags.some(f => f.id === id));
  if (!valid) { go('#/library'); return; }
  const count = fn => papers.filter(fn).length;
  const inK = (p, k, i) => k === 'all' ? true : k === 'topic' ? (i === 'Other' ? !bitsOf(p) : topicNames(bitsOf(p)).includes(i)) : k === 'notes' ? ((p.note || '').trim() || annsOf(p.id).length) : k === 'unread' ? readState(p.id).cls !== 'read' : k === 'cat' ? (p.cats || []).includes(i) : (p.flags || []).includes(i);
  const title = kind === 'topic' ? id : kind === 'cat' ? LIB.cats[id].name : kind === 'flag' ? LIB.flags[id].name : kind === 'notes' ? 'With notes' : kind === 'unread' ? 'Not finished' : 'Library';
  setHeader(title, `${nf.format(papers.length)} saved papers · ${nf.format(live(LIB.ann).length)} highlights`);
  const toks = tokens(S.libQ);
  let items = papers.filter(p => inK(p, kind, id));
  if (toks.length) items = items.filter(p => { const h = (p.title + ' ' + p.auth + ' ' + p.id + ' ' + (p.note || '') + ' ' + (p.venue || '') + ' ' + annsOf(p.id).map(a => a.quote + ' ' + (a.note || '')).join(' ')).toLowerCase(); return toks.every(t => h.includes(t)); });
  const sorts = { added: (a, b) => b.added - a.added, updated: (a, b) => b.updated - a.updated, opened: (a, b) => ((LIB.reads[b.id] || {}).updated || 0) - ((LIB.reads[a.id] || {}).updated || 0), new: (a, b) => b.ymd - a.ymd, title: (a, b) => a.title.localeCompare(b.title) };
  items.sort(sorts[S.libSort] || sorts.added);
  LIBITEMS = items;
  const grouped = S.libGroup !== 'none' && kind !== 'topic' && items.length > 0;
  const groups = grouped ? topicGroups(items) : [];
  const nav = (k, i, label, n, sw) => `<button class="srow" data-go="#/library/${k}${i ? '/' + esc(encodeURIComponent(i)) : ''}" style="${kind === k && (id || '') === (i || '') ? 'color:#fff;font-weight:600' : ''}"><span>${sw ? `<span class="chk" style="background:${sw};width:10px;height:10px;margin-right:12px"></span>` : ''}${esc(label)}</span><span class="n">${nf.format(n)}</span></button>`;
  const opt = (v, l) => `<option value="${v}"${S.libSort === v ? ' selected' : ''}>${l}</option>`;
  $('#main').innerHTML = `
  <div class="layout"><div class="main">
    <div class="toolbar"><div class="search">${ic('search')}<input id="libq" type="search" placeholder="Search your library, highlights and notes" value="${esc(S.libQ)}" autocomplete="off" aria-label="Search library">
      <button class="clear" data-act="clear-libq" aria-label="Clear" ${S.libQ ? '' : 'data-off'}>${ic('x')}</button></div>
      <select class="sel" id="libgroup" aria-label="Group"><option value="topic"${S.libGroup !== 'none' ? ' selected' : ''}>Group by topic</option><option value="none"${S.libGroup === 'none' ? ' selected' : ''}>Single list</option></select>
      <select class="sel" id="libsort" aria-label="Sort">${opt('added', 'Recently saved')}${opt('opened', 'Recently read')}${opt('updated', 'Recently edited')}${opt('new', 'Newest paper')}${opt('title', 'Title')}</select>
      ${kind === 'cat' ? `<button class="btn glassy" data-act="edit-cat" data-id="${esc(id)}">${ic('tag')}Edit category</button>` : ''}</div>
    ${isPhone() ? `<div class="chips" style="margin-bottom:14px"><button class="chip${kind === 'all' ? ' on' : ''}" data-go="#/library">All</button><button class="chip${kind === 'unread' ? ' on' : ''}" data-go="#/library/unread">Not finished</button><button class="chip${kind === 'notes' ? ' on' : ''}" data-go="#/library/notes">Notes</button>${cats.map(c => `<button class="chip${kind === 'cat' && id === c.id ? ' on' : ''}" data-go="#/library/cat/${esc(c.id)}"><span class="sw" style="background:${ccol(c.color)}"></span>${esc(c.name)}</button>`).join('')}${flags.map(f => `<button class="chip${kind === 'flag' && id === f.id ? ' on' : ''}" data-go="#/library/flag/${esc(f.id)}"><span class="sw" style="background:${ccol(f.color)}"></span>${esc(f.name)}</button>`).join('')}<button class="chip ghost" data-act="new-cat">${ic('plus')}Category</button></div>` : ''}
    <div class="toolbar" style="margin-bottom:10px"><span class="muted">${nf.format(items.length)} paper${items.length === 1 ? '' : 's'}${grouped ? ` in ${groups.length} topic${groups.length === 1 ? '' : 's'}` : ''}</span></div>
    ${grouped ? `<div class="chips" style="margin-bottom:14px">${groups.map(([t, ps], gi) => `<button class="chip" data-jump="tg-${gi}">${esc(t)} <span class="n">${ps.length}</span></button>`).join('')}</div>
      ${groups.map(([t, ps], gi) => `<div class="glass listcard tgroup" id="tg-${gi}" style="margin-bottom:16px"><h2 style="padding:14px 20px 4px;margin:0">${esc(t)}<span class="muted" style="font-weight:450">${ps.length} paper${ps.length === 1 ? '' : 's'} · ${ps.filter(p => readState(p.id).cls === 'read').length} read</span></h2>
        <div class="plist">${ps.map(p => `<div class="prow${readState(p.id).cls !== 'new' ? ' seen' : ''}" data-id="${esc(p.id)}">${paperRow({ ...p, bits: bitsOf(p) }, tokens(S.libQ), { note: true, counts: true })}</div>`).join('')}</div></div>`).join('')}` : ''}
    <div class="glass listcard" ${grouped ? 'hidden' : ''}><div class="vlist" id="vlist"></div>
      ${items.length ? '' : papers.length ? `<div class="empty"><b>Nothing here yet</b>${toks.length ? 'No saved paper matches this search.' : 'Open a paper and file it here from its Paper tab.'}</div>` : '<div class="empty"><b>Your library is empty</b>Tap the bookmark on any paper in Browse to save it, then file it into categories, flag it and take notes.</div>'}</div>
  </div>
  <aside class="side">
    <div class="glass card"><h2>Library</h2>${nav('all', '', 'All saved', papers.length)}${nav('unread', '', 'Not finished', count(p => readState(p.id).cls !== 'read'))}${nav('notes', '', 'With notes or highlights', count(p => (p.note || '').trim() || annsOf(p.id).length))}</div>
    <div class="glass card fill"><h2>Topics</h2><div class="scroll">
      ${topicGroups(papers).length ? topicGroups(papers).map(([t, ps]) => nav('topic', t, t, papers.filter(p => t === 'Other' ? !bitsOf(p) : topicNames(bitsOf(p)).includes(t)).length)).join('') : '<div class="nodata">– Saved papers are grouped here by topic</div>'}
      <div class="k" style="margin:18px 0 6px;display:flex;justify-content:space-between">Categories <button class="act" data-act="new-cat" style="color:var(--acc);text-transform:none;letter-spacing:0">New</button></div>
      ${cats.length ? cats.map(c => nav('cat', c.id, c.name, count(p => (p.cats || []).includes(c.id)), ccol(c.color))).join('') : '<div class="nodata">– Create categories to file papers. Use “Parent / Child” for sub-categories.</div>'}
      <div class="k" style="margin:18px 0 6px">Flags</div>${flags.map(f => nav('flag', f.id, f.name, count(p => (p.flags || []).includes(f.id)), ccol(f.color))).join('')}</div></div>
  </aside></div>`;
  libList.mount($('#vlist'));
  libList.setCount(grouped ? 0 : items.length, true);
  $('#libgroup').onchange = e => { S.libGroup = e.target.value; saveUI(); renderLibrary(); };
  $('#libq').addEventListener('input', debounce(e => { S.libQ = e.target.value; saveUI(); const pos = e.target.selectionStart; renderLibrary(); const q = $('#libq'); q.focus(); q.setSelectionRange(pos, pos); }, 200));
  $('#libsort').onchange = e => { S.libSort = e.target.value; saveUI(); renderLibrary(); };
}

/* ---------------- Notebook ---------------- */
function renderNotebook() {
  const anns = live(LIB.ann);
  const byPaper = new Map();
  for (const a of anns) { if (!byPaper.has(a.paper)) byPaper.set(a.paper, []); byPaper.get(a.paper).push(a); }
  const papers = [...byPaper.keys()].map(id => ({ id, s: snapshotOf(id) || { title: id }, anns: byPaper.get(id), r: LIB.reads[id] || {} })).sort((a, b) => (b.r.updated || 0) - (a.r.updated || 0));
  const noteN = anns.filter(a => (a.note || '').trim()).length;
  const ansN = anns.reduce((n, a) => n + (a.thread || []).filter(m => m.role === 'ai' && m.status === 'done').length, 0);
  const readN = Object.values(LIB.reads).filter(r => r.done).length;
  const openedN = Object.values(LIB.reads).filter(r => r.opened).length;
  setHeader('Notebook', 'Every highlight, note and Claude answer across your papers');
  $('#main').innerHTML = `
  <div class="layout"><div class="main">
    <div class="grid g4">
      <div class="glass card hero tilt">${ring(openedN ? readN / openedN : 0, openedN ? Math.round(readN / openedN * 100) + '%' : '–')}<div><div class="k">Finished</div><div class="v">${nf.format(readN)}<small>/ ${nf.format(openedN)}</small></div><div class="muted" style="margin-top:6px">papers opened and read to the end</div></div></div>
      <div class="glass card tilt"><div class="k">Highlights</div><div class="v">${nf.format(anns.length)}</div><div class="muted">in ${nf.format(papers.length)} papers</div></div>
      <div class="glass card tilt"><div class="k">Notes</div><div class="v">${nf.format(noteN)}</div><div class="muted">on highlights</div></div>
      <div class="glass card tilt"><div class="k">Claude</div><div class="v">${nf.format(ansN)}</div><div class="muted">answers saved on passages</div></div>
    </div>
    <div class="sect">Search everything</div>
    <div class="toolbar"><div class="search">${ic('search')}<input id="nbq" type="search" placeholder="Search highlights, notes and answers" value="${esc(S.nbQ)}" autocomplete="off" aria-label="Search notebook"></div>
      <select class="sel" id="nbcol" aria-label="Colour"><option value="">All colours</option>${HL.map(h => `<option value="${h.id}">${h.name}</option>`).join('')}<option value="notes">With notes</option><option value="claude">With Claude</option></select>
      <button class="btn glassy" data-act="export-all-md">${ic('down')}Export Markdown</button></div>
    <div class="glass card" id="nbres"></div>
  </div>
  <aside class="side">
    <div class="glass card fill"><h2>Papers</h2><div class="scroll">${papers.length ? papers.map(p => mini({ id: p.id, title: p.s.title, bits: p.s.bits }, `${p.anns.length} highlight${p.anns.length === 1 ? '' : 's'}`)).join('') : '<div class="nodata">– Highlight passages while reading and they gather here</div>'}</div></div>
  </aside></div>`;
  const draw = () => {
    const toks = tokens(S.nbQ), col = $('#nbcol').value;
    let list = anns.filter(a => !col || (col === 'notes' ? (a.note || '').trim() : col === 'claude' ? (a.thread || []).length : a.color === col));
    if (toks.length) list = list.filter(a => { const h = (a.quote + ' ' + (a.note || '') + ' ' + (a.thread || []).map(m => m.text).join(' ') + ' ' + ((snapshotOf(a.paper) || {}).title || '')).toLowerCase(); return toks.every(t => h.includes(t)); });
    list.sort((a, b) => b.updated - a.updated);
    $('#nbres').innerHTML = list.length ? list.slice(0, 300).map(a => annItem(a, true)).join('') + (list.length > 300 ? `<div class="nodata">Showing 300 of ${nf.format(list.length)} — refine the search</div>` : '') : `<div class="empty"><b>${anns.length ? 'No matches' : 'Nothing yet'}</b>${anns.length ? 'Try other words or another colour.' : 'Open a paper, select a passage and pick a colour.'}</div>`;
  };
  $('#nbq').addEventListener('input', debounce(e => { S.nbQ = e.target.value; draw(); }, 150));
  $('#nbcol').onchange = draw;
  draw();
}
function annItem(a, withPaper) {
  const h = hlOf(a.color), n = (a.thread || []).filter(m => m.role === 'ai').length;
  const label = a.kind === 'figure' ? '[Figure] ' : a.kind === 'paper' ? '[Whole paper] ' : '';
  return `<button class="hitem" data-go="#/read/${esc(a.paper)}/ann/${esc(a.id)}" style="--qc:${h.c}">
    <div class="q">${esc(label + (a.quote || '').slice(0, 400))}</div>${(a.note || '').trim() ? `<div class="nt">${esc(a.note.slice(0, 240))}</div>` : ''}
    <div class="mt"><span>${esc(h.name)}</span>${n ? `<span>${n} Claude answer${n === 1 ? '' : 's'}</span>` : ''}<span>${ago(a.updated)}</span>${withPaper ? `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((snapshotOf(a.paper) || {}).title || a.paper)}</span>` : ''}</div></button>`;
}
function annsMarkdown(list) {
  const by = new Map();
  for (const a of list) { if (!by.has(a.paper)) by.set(a.paper, []); by.get(a.paper).push(a); }
  let md = '';
  for (const [id, as] of by) {
    const s = snapshotOf(id) || { title: id };
    md += `# ${s.title}\n\narXiv: https://arxiv.org/abs/${id}\n\n`;
    as.sort((x, y) => (x.start || 0) - (y.start || 0));
    for (const a of as) {
      md += `> ${(a.kind === 'figure' ? '[Figure] ' : a.kind === 'paper' ? '[Whole paper] ' : '') + (a.quote || '').replace(/\n/g, ' ')}\n\n*${hlOf(a.color).name}*\n\n`;
      if ((a.note || '').trim()) md += `**Note:** ${a.note}\n\n`;
      for (const m of a.thread || []) if (m.text) md += m.role === 'user' ? `**Q:** ${m.text}\n\n` : `**Claude:** ${m.text}\n\n`;
      md += '---\n\n';
    }
  }
  return md;
}

/* ---------------- Settings ---------------- */
function renderSettings() {
  setHeader('Settings', 'Sync, Claude, categories, flags and your library file');
  const cats = liveCats(), flags = liveFlags();
  const yearsTxt = META ? `${nf.format(META.total)} papers, ${Object.keys(META.years).sort()[0]}–${Object.keys(META.years).sort().pop()}` : 'Loading…';
  const cnt = (f, id) => nf.format(live(LIB.papers).filter(p => (p[f] || []).includes(id)).length);
  $('#main').innerHTML = `
  <div class="grid g2">
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="glass card"><h2>Claude</h2>
        <div class="srow2"><span class="dot ${AI.ok === true ? 'ok' : AI.ok === false ? 'bad' : AI.ok === 'down' ? 'warn' : ''}"></span><div class="grow"><div class="ttl">${AI.ok === true ? 'Signed in' : AI.token ? (AI.ok === 'down' ? 'Service unreachable' : 'Sign in again') : 'Not signed in'}</div><div class="sub">Answers run on your own server with your Claude subscription</div></div>${AI.token ? '<button class="btn glassy" data-act="ai-signout">Sign out</button>' : ''}</div>
        ${AI.ok === true ? '' : `<div class="form-row"><input class="field" id="ai-pw" type="password" placeholder="Password" autocomplete="current-password"><button class="btn primary" data-act="ai-signin">Sign in</button></div>`}
        <div class="srow2"><div class="grow"><div class="ttl">Default model</div><div class="sub">Default suits most questions; Opus for hard derivations, Haiku for quick ones</div></div>
          <select class="sel" id="ai-model">${[['default', 'Default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']].map(([v, l]) => `<option value="${v}"${AI.model === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="srow2"><div class="grow"><div class="ttl">Service address</div><div class="sub">${esc(AI.url)}</div></div><button class="btn glassy" data-act="ai-url">Change</button></div>
      </div>
      <div class="glass card"><h2>Sync across devices</h2>
        <div class="srow2"><span class="dot ${SYNC.token ? (SYNC.status ? 'bad' : 'ok') : ''}"></span><div class="grow"><div class="ttl">GitHub Gist sync</div><div class="sub" id="sync-status">${esc(syncLabel())}</div></div>${SYNC.token ? '<button class="btn glassy" data-act="sync-now">Sync now</button>' : ''}</div>
        <div class="muted" style="margin:10px 0">Highlights, notes, threads, categories and reading progress are kept in a private gist on your GitHub account, so every device you set up sees the same library. Create a token with only gist access: <a href="https://github.com/settings/tokens/new?scopes=gist&description=CV%20Papers%20library" target="_blank" rel="noopener">github.com → new token (gist)</a>.</div>
        <div class="form-row"><input class="field" id="s-token" type="password" placeholder="Token (ghp_… or github_pat_…)" value="${esc(SYNC.token)}" autocomplete="off" spellcheck="false"><button class="btn primary" data-act="sync-save">${SYNC.token ? 'Update' : 'Turn on'}</button>${SYNC.token ? '<button class="btn danger" data-act="sync-off">Turn off</button>' : ''}</div>
      </div>
      <div class="glass card"><h2>Library file</h2>
        <div class="srow2"><div class="grow"><div class="ttl">Export library</div><div class="sub">Everything, as JSON</div></div><button class="btn glassy" data-act="export">${ic('up')}Export</button></div>
        <div class="srow2"><div class="grow"><div class="ttl">Import library</div><div class="sub">Merges with what is here</div></div><button class="btn glassy" data-act="import">${ic('down')}Import</button></div>
        <div class="srow2"><div class="grow"><div class="ttl">Saved papers as BibTeX</div></div><button class="btn glassy" data-act="export-bib">${ic('quote')}BibTeX</button></div>
        <div class="srow2"><div class="grow"><div class="ttl">All highlights and notes</div></div><button class="btn glassy" data-act="export-all-md">${ic('down')}Markdown</button></div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="glass card"><h2>Categories <button class="act" data-act="new-cat">New category</button></h2>
        ${cats.length ? cats.map(c => `<button class="srow" data-act="edit-cat" data-id="${esc(c.id)}"><span><span class="chk" style="background:${ccol(c.color)};width:10px;height:10px;margin-right:12px"></span>${esc(c.name)}</span><span class="n">${cnt('cats', c.id)}</span></button>`).join('') : '<div class="nodata">– No categories yet</div>'}</div>
      <div class="glass card"><h2>Pets</h2><div data-pets-box>${window.Pets ? Pets.settings() : ''}</div></div>
      <div class="glass card"><h2>Flags <button class="act" data-act="new-flag">New flag</button></h2>
        ${flags.map(f => `<button class="srow" data-act="edit-flag" data-id="${esc(f.id)}"><span><span class="chk" style="background:${ccol(f.color)};width:10px;height:10px;margin-right:12px"></span>${esc(f.name)}</span><span class="n">${cnt('flags', f.id)}</span></button>`).join('')}</div>
      <div class="glass card"><h2>About the index</h2><div class="kv"><span>Papers</span><span>${esc(yearsTxt)}</span><span>Updated</span><span>${META ? new Date(META.built).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '–'}</span></div>
        <div class="muted" style="margin-top:12px">Every arXiv paper in Computer Vision (cs.CV) or Image and Video Processing (eess.IV), plus vision, VLM and VLA papers from Robotics, Language, AI, Machine Learning, Multimedia and Graphics. Rebuilt daily from arXiv’s OAI-PMH feed. Papers open from arXiv’s HTML version when it exists (most papers since late 2023), otherwise from the PDF.</div></div>
    </div>
  </div>`;
  $('#ai-model').onchange = e => { AI.model = e.target.value; saveAI(); toast('Default model saved'); };
}

/* ---------------- modal + editors ---------------- */
function modal(html, onReady) {
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const m = document.createElement('div'); m.className = 'modal glass'; m.innerHTML = html;
  document.body.append(scrim, m);
  const close = () => { scrim.classList.add('closing'); m.classList.add('closing'); setTimeout(() => { scrim.remove(); m.remove(); }, reduceMotion.matches ? 0 : 220); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  scrim.onclick = close; document.addEventListener('keydown', key);
  onReady && onReady(m, close);
  return close;
}
function confirmBox(title, text, okLabel, danger) {
  return new Promise(res => modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="acts"><button class="btn glassy" data-x="0">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-x="1">${esc(okLabel)}</button></div>`,
    (m, close) => m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { close(); res(b.dataset.x === '1'); })));
}
function editorModal(kind, item, onCreated) {
  const isNew = !item, noun = kind === 'cat' ? 'category' : 'flag';
  const keys = Object.keys(COLORS);
  let chosen = item ? item.color : keys[(kind === 'cat' ? liveCats().length : liveFlags().length) % keys.length];
  modal(`<h3>${isNew ? 'New ' + noun : 'Edit ' + noun}</h3><p>${kind === 'cat' ? 'Categories are folders for papers; a paper can be in several. Use “Parent / Child” names for sub-categories.' : 'Flags mark a paper’s status, like To read or Important.'}</p>
    <input class="field" id="ed-name" value="${esc(item ? item.name : '')}" placeholder="${kind === 'cat' ? 'e.g. VLM / Hallucination' : 'e.g. Reproduce'}" maxlength="80" autocomplete="off">
    <div class="k" style="margin:16px 0 8px">Colour</div><div class="swatches" id="ed-colors">${keys.map(c => `<button data-c="${c}" class="${c === chosen ? 'on' : ''}" style="background:${COLORS[c]}" aria-label="${c}"></button>`).join('')}</div>
    <div class="acts">${isNew ? '' : '<button class="btn danger" id="ed-del" style="margin-right:auto">Delete</button>'}<button class="btn glassy" id="ed-cancel">Cancel</button><button class="btn primary" id="ed-ok">${isNew ? 'Create' : 'Save'}</button></div>`, (m, close) => {
    const name = m.querySelector('#ed-name');
    setTimeout(() => name.focus(), 50);
    m.querySelector('#ed-colors').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; chosen = b.dataset.c; m.querySelectorAll('#ed-colors button').forEach(x => x.classList.toggle('on', x === b)); };
    m.querySelector('#ed-cancel').onclick = close;
    const ok = () => {
      const n = name.value.trim(); if (!n) { name.focus(); return; }
      const coll = kind === 'cat' ? LIB.cats : LIB.flags;
      let it = item;
      if (!it) { it = { id: uid(kind === 'cat' ? 'c' : 'f'), order: 100 + liveFlags().length }; coll[it.id] = it; }
      Object.assign(it, { name: n, color: chosen, updated: now() });
      libChanged(kind); close(); toast(isNew ? `${n} created` : 'Saved');
      if (isNew && onCreated) onCreated(it);
    };
    m.querySelector('#ed-ok').onclick = ok;
    name.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
    if (!isNew) m.querySelector('#ed-del').onclick = async () => {
      close();
      const users = live(LIB.papers).filter(p => (p[kind === 'cat' ? 'cats' : 'flags'] || []).includes(item.id)).length;
      if (users && !await confirmBox(`Delete “${item.name}”?`, `It is removed from ${users} paper${users === 1 ? '' : 's'}; the papers stay in your library.`, 'Delete', true)) return;
      const before = { ...item };
      item.deleted = true; item.updated = now(); libChanged(kind);
      toast(`${item.name} deleted`, 'Undo', () => { Object.assign(item, before, { deleted: false, updated: now() }); libChanged(kind); });
    };
  });
}

/* ---------------- export / import ---------------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function bibtex(id) {
  const r = snapshotOf(id) || { title: id, auth: '', ymd: 0 }; const a = await loadAbs(id);
  const authors = a ? a[1] : (r.auth || '').replace(/ \+\d+$/, '').split(', ');
  const year = Math.floor(r.ymd / 10000) || '';
  const key = ((authors[0] || 'anon').split(' ').pop() || 'anon').toLowerCase().replace(/[^a-z]/g, '') + year + ((r.title.match(/[A-Za-z]{4,}/) || ['paper'])[0]).toLowerCase();
  return `@article{${key},\n  title = {${r.title}},\n  author = {${authors.join(' and ')}},\n  journal = {arXiv preprint arXiv:${id}},\n  year = {${year}},\n  url = {https://arxiv.org/abs/${id}}\n}`;
}
async function copyText(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch { modal(`<h3>Copy</h3><textarea class="field" readonly style="min-height:200px">${esc(t)}</textarea><div class="acts"><button class="btn primary" data-x>Done</button></div>`, (m, close) => m.querySelector('[data-x]').onclick = close); } }
$('#import-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const data = JSON.parse(await f.text()); if (!data || typeof data.papers !== 'object') throw new Error(); LIB = normLib(mergeLibs(LIB, data)); libChanged('import'); toast(`Imported — ${nf.format(live(LIB.papers).length)} papers in library`); }
  catch { toast('That file is not a CV Papers library export'); }
};

/* ---------------- toast ---------------- */
let toastT = 0;
function toast(msg, action, fn) {
  const t = $('#toast');
  clearTimeout(toastT);
  t.classList.remove('closing');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  const hide = () => { t.classList.add('closing'); setTimeout(() => { if (t.classList.contains('closing')) { t.hidden = true; t.classList.remove('closing'); } }, 260); };
  if (action) t.querySelector('button').onclick = () => { fn(); hide(); };
  t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  toastT = setTimeout(hide, action ? 5000 : 2400);
}

/* ---------------- card tilt ---------------- */
function bindTilt() {
  if (reduceMotion.matches || matchMedia('(hover: none)').matches) return;
  $$('.glass.tilt').forEach(el => {
    if (el.dataset.tilt) return; el.dataset.tilt = '1';
    el.addEventListener('mousemove', e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, amp = Math.max(1, 3.5 - r.width / 500);
      el.style.transform = `perspective(1400px) rotateX(${(0.5 - y) * amp}deg) rotateY(${(x - 0.5) * amp}deg) translateZ(4px)`; el.classList.add('hov'); });
    el.addEventListener('mouseleave', () => { el.style.transform = ''; el.classList.remove('hov'); });
  });
}

/* ---------------- events ---------------- */
document.addEventListener('click', async e => {
  const t = e.target;
  const sv = t.closest('[data-save]');
  if (sv && !t.closest('.rpanel')) { e.stopPropagation(); toggleSave(sv.dataset.save); return; }
  const g = t.closest('[data-go]');
  if (g && g.dataset.go) { e.preventDefault(); go(g.dataset.go); return; }
  const jp = t.closest('[data-jump]');
  if (jp) { const el = document.getElementById(jp.dataset.jump); if (el) el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' }); return; }
  const tp = t.closest('[data-topic]');
  if (tp) {
    const name = tp.dataset.topic;
    S.topics = !name ? [] : S.topics.includes(name) ? S.topics.filter(x => x !== name) : [...S.topics, name];
    $$('#topic-chips [data-topic]').forEach(b => b.classList.toggle('on', b.dataset.topic ? S.topics.includes(b.dataset.topic) : !S.topics.length));
    saveUI(); applyFilter(false); return;
  }
  const a = t.closest('[data-act]');
  if (a) {
    const act = a.dataset.act;
    if (act === 'clear-q') { S.q = ''; $('#q').value = ''; a.setAttribute('data-off', ''); applyFilter(false); saveUI(); $('#q').focus(); }
    else if (act === 'clear-libq') { S.libQ = ''; saveUI(); renderLibrary(); }
    else if (act === 'reset-filters') { Object.assign(S, { yFrom: 0, yTo: 0, venue: '', venueOnly: false, unseen: false, topicMode: 'any', topics: [] }); saveUI(); renderBrowse(); }
    else if (act === 'new-cat') editorModal('cat', null);
    else if (act === 'edit-cat') editorModal('cat', LIB.cats[a.dataset.id]);
    else if (act === 'new-flag') editorModal('flag', null);
    else if (act === 'edit-flag') editorModal('flag', LIB.flags[a.dataset.id]);
    else if (act === 'export') download(`cv-papers-library-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(LIB, null, 1), 'application/json');
    else if (act === 'import') $('#import-file').click();
    else if (act === 'export-bib') { const ps = live(LIB.papers); if (!ps.length) { toast('No saved papers yet'); return; } const bibs = []; for (const p of ps) bibs.push(await bibtex(p.id)); download('cv-papers-library.bib', bibs.join('\n\n'), 'application/x-bibtex'); }
    else if (act === 'export-all-md') { const l = live(LIB.ann); if (!l.length) { toast('No highlights yet'); return; } download('cv-papers-notes.md', annsMarkdown(l), 'text/markdown'); }
    else if (act === 'sync-save') { SYNC.token = $('#s-token').value.trim(); SYNC.status = ''; store.set(SYNC_KEY, SYNC); renderSettings(); syncNow(true); }
    else if (act === 'sync-now') syncNow(true);
    else if (act === 'sync-off') { if (await confirmBox('Turn off sync on this device?', 'Your library stays here and in the gist.', 'Turn off')) { SYNC = { token: '', gistId: '', last: 0, status: '' }; store.set(SYNC_KEY, SYNC); renderSettings(); setStatus(); } }
    else if (act === 'ai-signin') {
      const pw = $('#ai-pw').value; if (!pw) { $('#ai-pw').focus(); return; }
      a.disabled = true;
      try { const r = await aiFetch('/api/login', { method: 'POST', body: JSON.stringify({ password: pw }) }); AI.token = r.token; AI.ok = true; saveAI(); toast('Signed in to Claude'); }
      catch (err) { toast(err.message.includes('401') || err.message.includes('Sign in') ? 'Wrong password' : err.message); }
      a.disabled = false; setStatus(); renderSettings();
    }
    else if (act === 'ai-signout') { AI.token = ''; AI.ok = null; saveAI(); setStatus(); renderSettings(); }
    else if (act === 'ai-url') modal(`<h3>Claude service address</h3><p>The papers-ai service that runs Claude for you.</p><input class="field" id="ai-u" value="${esc(AI.url)}"><div class="acts"><button class="btn glassy" data-x="0">Cancel</button><button class="btn primary" data-x="1">Save</button></div>`,
      (m, close) => m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { if (b.dataset.x === '1') { AI.url = m.querySelector('#ai-u').value.trim() || AI.url; saveAI(); aiCheck(); renderSettings(); } close(); }));
    return;
  }
  const row = t.closest('.prow');
  if (row && row.dataset.id) go('#/read/' + encodeURIComponent(row.dataset.id));
});
listeners.add(what => {
  setStatus();
  if (what === 'rows' || what === 'meta') {
    if (VIEW.name === 'browse') { if (what === 'meta') renderBrowse(); else applyFilter(true); }
    else if (VIEW.name === 'home') fillQuick();
    return;
  }
  if (VIEW.name === 'read') return; // the reader updates itself
  if (VIEW.name === 'browse') browseList.redraw(true);
  else if (VIEW.name === 'library' && !(document.activeElement && document.activeElement.id === 'libq')) renderLibrary();
  else if (VIEW.name === 'home') renderHome();
  else if (VIEW.name === 'settings' && !document.activeElement?.matches('input')) renderSettings();
  else if (VIEW.name === 'notebook' && !document.activeElement?.matches('input')) renderNotebook();
  bindTilt();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (SYNC.token && now() - SYNC.last > 60000) syncNow(); } else scheduleSync.flush && SYNC.token && scheduleSync.flush(); });
addEventListener('storage', e => { if (e.key === LIB_KEY && e.newValue) { try { LIB = normLib(JSON.parse(e.newValue)); for (const f of listeners) f('storage'); } catch {} } });
addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { const q = $('#q') || $('#libq') || $('#nbq'); if (q) { e.preventDefault(); q.focus(); } }
});

/* ---------------- start ---------------- */
function start() {
  // Resume: on app launch (not on reloads within the session) go back to where you were reading.
  let launched = false;
  try { launched = sessionStorage.getItem('cvp-launched'); sessionStorage.setItem('cvp-launched', '1'); } catch {}
  // an explicit #/home (e.g. from Control Center) always lands on home; only a bare launch resumes
  if (!launched && (!location.hash || location.hash === '#/') && LIB.last && LIB.last.paper && now() - (LIB.last.t || 0) < 30 * 86400e3) {
    history.replaceState(null, '', '#/read/' + encodeURIComponent(LIB.last.paper));
    window.__resume = LIB.last;
  }
  // old v1 links: #paper=<id>
  const old = /^#paper=(.+)$/.exec(location.hash);
  if (old) history.replaceState(null, '', '#/read/' + old[1]);
  setHeader(); setStatus(); route();
  loadIndex();
  if (SYNC.token) syncNow();
  aiCheck();
}
/* Home-screen app: at launch and on return iOS reports a short viewport until the first scroll; a 1px nudge fixes it */
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function nudgeViewport() {
  if (!standalone) return;
  requestAnimationFrame(() => { const y = scrollY; scrollTo(0, y + 1); requestAnimationFrame(() => scrollTo(0, y)); });
}
addEventListener('pageshow', nudgeViewport);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(nudgeViewport, 60); });
window.addEventListener('DOMContentLoaded', () => { start(); nudgeViewport(); setTimeout(nudgeViewport, 350); });
window.__appOk = true;   // the app started; sw-client only self-heals when this never ran
