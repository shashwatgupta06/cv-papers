/* CV Papers — browse every arXiv computer-vision / VLM / VLA paper; keep a library with categories, flags and notes.
   Data: data/meta.json, data/idx/<year>.json (search rows), data/abs/<yyyy-mm>.json (abstracts, on demand).
   Library: localStorage, optionally synced to a private GitHub gist with the user's own token. */
'use strict';

/* ---------------- icons ---------------- */
const P = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  bookmarkf: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" fill="currentColor"/>',
  books: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM15.5 5.2l3.8-1 3.9 15.5-3.8 1z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  quote: '<path d="M5 11h4v6H5zM5 11c0-3 1-5 4-6M14 11h4v6h-4zM14 11c0-3 1-5 4-6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  up: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  all: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
};
const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = ymd => { const y = Math.floor(ymd / 10000), m = Math.floor(ymd / 100) % 100, d = ymd % 100; return `${d > 1 ? d + ' ' : ''}${MONTHS[m - 1] || ''} ${y}`; };
const nf = new Intl.NumberFormat();
const now = () => Date.now();
const uid = p => p + '-' + Math.random().toString(36).slice(2, 9);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isWide = () => matchMedia('(min-width: 900px)').matches;
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function monthOf(id) {
  let m = /^(\d\d)(\d\d)\.\d+/.exec(id);
  if (m) return `20${m[1]}-${m[2]}`;
  m = /^[a-z-]+(?:\.[A-Z]{2})?\/(\d\d)(\d\d)\d+/.exec(id);
  if (m) { const yy = +m[1]; return `${yy > 90 ? 1900 + yy : 2000 + yy}-${m[2]}`; }
  return null;
}

const COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown', 'gray'];
const cvar = c => `var(--${COLORS.includes(c) ? c : 'gray'})`;

/* ---------------- library (local + gist sync) ---------------- */
const LIB_KEY = 'cvp.lib.v1', SYNC_KEY = 'cvp.sync.v1', UI_KEY = 'cvp.ui.v1';
const GIST_FILE = 'cv-papers-library.json';
function defaultLib() {
  const t = 1;
  const flags = {};
  [['important', 'Important', 'red'], ['to-read', 'To read', 'orange'], ['reading', 'Reading', 'yellow'],
   ['read', 'Read', 'green'], ['implement', 'Implement', 'blue'], ['revisit', 'Revisit', 'purple']]
    .forEach(([id, name, color], i) => { flags[id] = { id, name, color, order: i, updated: t }; });
  return { version: 1, papers: {}, cats: {}, flags };
}
let LIB = store.get(LIB_KEY, null) || defaultLib();
const live = obj => Object.values(obj).filter(x => !x.deleted);
const liveCats = () => live(LIB.cats).sort((a, b) => a.name.localeCompare(b.name));
const liveFlags = () => live(LIB.flags).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
const saved = id => { const p = LIB.papers[id]; return p && !p.deleted ? p : null; };
function persist() {
  if (!store.set(LIB_KEY, LIB)) toast('Could not save in this browser — export your library to keep it.');
  scheduleSync();
}
function libChanged() { persist(); renderNav(); if (S.view === 'library') renderLibrary(); else refreshRows(); }

function snapshotOf(id) {
  const i = ID2I.get(id);
  if (i !== undefined) { const r = ROWS[i]; return { title: r[1], auth: r[2], ymd: r[3], bits: r[4], venue: r[5], cat: r[6] }; }
  const p = LIB.papers[id];
  return p ? { title: p.title, auth: p.auth, ymd: p.ymd, bits: p.bits, venue: p.venue, cat: p.cat } : null;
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
    const p = LIB.papers[id];
    const before = { ...p };
    p.deleted = true; p.updated = now();
    libChanged();
    toast('Removed from library', 'Undo', () => { LIB.papers[id] = { ...before, updated: now() }; libChanged(); if (sheetPaper === id) renderPaper(id); });
  } else {
    ensureSaved(id); libChanged(); toast('Saved to library');
  }
}
function setPaper(id, patch) { const p = ensureSaved(id); Object.assign(p, patch, { updated: now() }); libChanged(); }

function mergeLibs(a, b) {
  const out = { version: 1, papers: {}, cats: {}, flags: {} };
  for (const k of ['papers', 'cats', 'flags']) {
    const A = a[k] || {}, B = b[k] || {};
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const x = A[id], y = B[id];
      out[k][id] = !x ? y : !y ? x : ((y.updated || 0) > (x.updated || 0) ? y : x);
    }
  }
  return out;
}

let SYNC = store.get(SYNC_KEY, { token: '', gistId: '', last: 0, status: '' });
let syncing = false, syncAgain = false;
const scheduleSync = debounce(() => syncNow(), 1500);
async function gh(path, opts = {}) {
  const r = await fetch('https://api.github.com' + path, {
    ...opts, headers: { Authorization: `Bearer ${SYNC.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  });
  if (!r.ok) throw new Error(r.status === 401 ? 'GitHub rejected the token' : r.status === 404 ? 'Gist not found (check the token has gist access)' : `GitHub error ${r.status}`);
  return r.json();
}
async function syncNow(manual) {
  if (!SYNC.token) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; setSyncStatus('Syncing…');
  try {
    if (!SYNC.gistId) {
      const list = await gh('/gists?per_page=100');
      const g = list.find(g => g.files && g.files[GIST_FILE]);
      if (g) SYNC.gistId = g.id;
    }
    let remote = null;
    if (SYNC.gistId) {
      const g = await gh('/gists/' + SYNC.gistId);
      const f = g.files[GIST_FILE];
      if (f) {
        const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
        try { remote = JSON.parse(text); } catch { remote = null; }
      }
    }
    const merged = remote ? mergeLibs(LIB, remote) : LIB;
    const changedLocal = JSON.stringify(merged) !== JSON.stringify(LIB);
    LIB = merged; store.set(LIB_KEY, LIB);
    const body = JSON.stringify({ description: 'CV Papers library', files: { [GIST_FILE]: { content: JSON.stringify(LIB) } } });
    if (!SYNC.gistId) {
      const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ public: false, ...JSON.parse(body) }) });
      SYNC.gistId = g.id;
    } else if (!remote || JSON.stringify(remote) !== JSON.stringify(LIB)) {
      await gh('/gists/' + SYNC.gistId, { method: 'PATCH', body });
    }
    SYNC.last = now(); setSyncStatus('');
    if (changedLocal) { renderNav(); if (S.view === 'library') renderLibrary(); else refreshRows(); }
    if (manual) toast('Library synced');
  } catch (e) {
    setSyncStatus(e.message || 'Sync failed');
    if (manual) toast(e.message || 'Sync failed');
  } finally {
    store.set(SYNC_KEY, SYNC); syncing = false;
    if (syncAgain) { syncAgain = false; scheduleSync(); }
  }
}
function setSyncStatus(s) { SYNC.status = s; const el = $('#sync-status'); if (el) el.textContent = syncLabel(); renderFoot(); }
function syncLabel() {
  if (!SYNC.token) return 'Off — library is kept in this browser only';
  if (SYNC.status) return SYNC.status;
  return SYNC.last ? 'Synced ' + new Date(SYNC.last).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Not synced yet';
}

/* ---------------- paper index ---------------- */
let META = null;
const ROWS = [];            // [id, title, authors, yyyymmdd, topicBits, venue, primaryCat]
const HAY = [];             // lower-case search text, built lazily
const ID2I = new Map();
let loadedYears = 0, loadError = '';
const absCache = new Map();
async function loadIndex() {
  try {
    META = await (await fetch('data/meta.json', { cache: 'no-cache' })).json();
  } catch { loadError = 'Could not load the paper index.'; renderBrowse(); return; }
  renderNav(); renderBrowse();
  const years = Object.keys(META.years).sort().reverse();
  for (const y of years) {
    try {
      const rows = await (await fetch(`data/idx/${y}.json?v=${encodeURIComponent(META.built)}`)).json();
      const base = ROWS.length;
      for (let k = 0; k < rows.length; k++) { ROWS.push(rows[k]); ID2I.set(rows[k][0], base + k); }
    } catch { loadError = `Could not load ${y}.`; }
    loadedYears++;
    applyFilter(true);
    if (pendingPaper && ID2I.has(pendingPaper)) { const id = pendingPaper; pendingPaper = null; if (sheetPaper === id) renderPaper(id); }
  }
  renderProgress();
}
function hay(i) {
  let h = HAY[i];
  if (h === undefined) { const r = ROWS[i]; h = HAY[i] = (r[1] + ' \u0001 ' + r[2] + ' \u0001 ' + r[0] + ' ' + r[5]).toLowerCase(); }
  return h;
}
async function loadAbs(id) {
  const m = monthOf(id);
  if (!m) return null;
  if (!absCache.has(m)) absCache.set(m, fetch(`data/abs/${m}.json?v=${encodeURIComponent(META ? META.built : '')}`).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return (await absCache.get(m))[id] || null;
}

/* ---------------- UI state ---------------- */
const S = Object.assign({
  view: 'browse', q: '', topics: [], topicMode: 'any', sort: 'new', yFrom: 0, yTo: 0, venue: '', venueOnly: false,
  lib: { kind: 'all', id: '' }, libQ: '', libSort: 'added',
}, store.get(UI_KEY, {}));
const saveUI = debounce(() => store.set(UI_KEY, { view: S.view, q: S.q, topics: S.topics, topicMode: S.topicMode, sort: S.sort, yFrom: S.yFrom, yTo: S.yTo, venue: S.venue, venueOnly: S.venueOnly, lib: S.lib, libQ: S.libQ, libSort: S.libSort }), 300);
let RESULT = new Int32Array(0);
let pendingPaper = null, sheetPaper = null;

function tokens(q) {
  const out = [];
  q.toLowerCase().replace(/"([^"]+)"|(\S+)/g, (_, a, b) => { out.push(a || b); });
  return out;
}
function topicMask() { let m = 0; for (const t of S.topics) { const i = META ? META.topics.findIndex(x => x.name === t) : -1; if (i >= 0) m |= (1 << i); } return m >>> 0; }
function applyFilter(keepScroll) {
  if (!META) return;
  const toks = tokens(S.q);
  const mask = topicMask();
  const all = S.topicMode === 'all';
  const yf = S.yFrom ? S.yFrom * 10000 : 0, yt = S.yTo ? S.yTo * 10000 + 9999 : 99999999;
  const venue = S.venue.toLowerCase();
  const res = [];
  const scores = S.sort === 'match' && toks.length ? [] : null;
  for (let i = 0; i < ROWS.length; i++) {
    const r = ROWS[i];
    if (r[3] < yf || r[3] > yt) continue;
    if (mask) { const b = r[4] & mask; if (all ? b !== mask : !b) continue; }
    if (S.venueOnly && !r[5]) continue;
    if (venue && !r[5].toLowerCase().startsWith(venue)) continue;
    if (toks.length) {
      const h = hay(i); let ok = true;
      for (const t of toks) if (h.indexOf(t) < 0) { ok = false; break; }
      if (!ok) continue;
      if (scores) { const t1 = r[1].toLowerCase(); let s = 0; for (const t of toks) if (t1.indexOf(t) >= 0) s += 2 + (new RegExp('\\b' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(t1) ? 1 : 0); scores[i] = s; }
    }
    res.push(i);
  }
  if (S.sort === 'old') res.reverse();
  else if (scores) res.sort((a, b) => (scores[b] - scores[a]) || (ROWS[b][3] - ROWS[a][3]));
  RESULT = Int32Array.from(res);
  if (S.view === 'browse') { renderToolbar(); browseList.setCount(RESULT.length, keepScroll); }
}
const applyFilterSoon = debounce(() => { applyFilter(false); saveUI(); }, 140);

/* ---------------- virtual list ---------------- */
class VList {
  constructor(renderRow) { this.renderRow = renderRow; this.n = 0; this.el = null; this.raf = 0; this.drawn = new Map();
    addEventListener('scroll', () => this.schedule(), { passive: true }); addEventListener('resize', () => { this.rowH = 0; this.setCount(this.n, true); }); }
  mount(el) { this.el = el; this.drawn.clear(); el.innerHTML = ''; this.rowH = 0; this.setCount(this.n, true); }
  h() { if (!this.rowH) this.rowH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-h')) || 100; return this.rowH; }
  setCount(n, keepScroll) {
    this.n = n;
    if (!this.el || !this.el.isConnected) return;
    this.el.style.height = (n * this.h()) + 'px';
    this.el.hidden = n === 0;
    if (!keepScroll) { const top = this.el.getBoundingClientRect().top + scrollY - this.headerH(); if (scrollY > top) scrollTo(0, Math.max(0, top)); }
    this.redraw(true);
  }
  headerH() { return isWide() ? 0 : ($('#navbar').offsetHeight || 0); }
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.redraw(false); }); }
  redraw(force) {
    if (!this.el || !this.el.isConnected) return;
    const h = this.h(), top = this.el.getBoundingClientRect().top;
    const from = Math.max(0, Math.floor((-top) / h) - 6), to = Math.min(this.n, Math.ceil((innerHeight - top) / h) + 6);
    if (force) { this.el.innerHTML = ''; this.drawn.clear(); }
    for (const [k, node] of this.drawn) if (k < from || k >= to) { node.remove(); this.drawn.delete(k); }
    const frag = document.createDocumentFragment();
    for (let k = from; k < to; k++) {
      if (this.drawn.has(k)) continue;
      const d = document.createElement('div');
      d.className = 'prow'; d.style.top = (k * h) + 'px'; d.dataset.k = k;
      if (k === 0) d.dataset.first = '';
      d.innerHTML = this.renderRow(k);
      frag.appendChild(d); this.drawn.set(k, d);
    }
    this.el.appendChild(frag);
  }
}

function highlight(text, toks) {
  let s = esc(text);
  if (!toks.length) return s;
  const re = new RegExp('(' + toks.filter(t => t.length > 1).map(t => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return toks.some(t => t.length > 1) ? s.replace(re, '<mark>$1</mark>') : s;
}
function topicPills(bits, max) {
  if (!META || !bits) return '';
  const out = [];
  for (let i = 0; i < META.topics.length && out.length < max; i++) if (bits >> i & 1) out.push(`<span class="pill">${esc(META.topics[i].name)}</span>`);
  return out.join('');
}
function libMarks(p) {
  if (!p) return '';
  const cs = (p.cats || []).map(id => LIB.cats[id]).filter(c => c && !c.deleted);
  const fs = (p.flags || []).map(id => LIB.flags[id]).filter(f => f && !f.deleted);
  return (fs.length ? `<span class="flagdots">${fs.map(f => `<i style="background:${cvar(f.color)}" title="${esc(f.name)}"></i>`).join('')}</span>` : '') +
    cs.slice(0, 2).map(c => `<span class="pill cat" style="--c:${cvar(c.color)}">${esc(c.name)}</span>`).join('');
}
function paperRow(id, r, toks, opts = {}) {
  const p = saved(id);
  const sub = opts.note && p && p.note ? `<div class="note">${esc(p.note.split('\n')[0])}</div>` : `<div class="s">${highlight(r.auth, toks)}</div>`;
  return `<div class="body"><div class="t">${highlight(r.title, toks)}</div>${sub}
    <div class="m">${p ? libMarks(p) : ''}<span>${fmtDate(r.ymd)}</span>${r.venue ? `<span class="pill venue">${esc(r.venue)}</span>` : ''}${topicPills(r.bits, p ? 1 : 3)}</div></div>
    <button class="save${p ? ' on' : ''}" data-save="${esc(id)}" aria-label="${p ? 'Remove from library' : 'Save to library'}">${ic(p ? 'bookmarkf' : 'bookmark')}</button>`;
}
const rowObj = r => ({ title: r[1], auth: r[2], ymd: r[3], bits: r[4], venue: r[5], cat: r[6] });
const browseList = new VList(k => { const i = RESULT[k], r = ROWS[i]; return paperRow(r[0], rowObj(r), tokens(S.q)); });
let LIBITEMS = [];
const libList = new VList(k => { const p = LIBITEMS[k]; return paperRow(p.id, p, tokens(S.libQ), { note: true }); });
function refreshRows() { browseList.redraw(true); libList.redraw(true); }

/* ---------------- navigation ---------------- */
function setView(v) {
  if (S.view === v) { scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); return; }
  S.view = v; saveUI(); render(true);
}
function renderNav() {
  const cats = liveCats(), flags = liveFlags();
  const papers = live(LIB.papers);
  const cnt = { all: papers.length, notes: papers.filter(p => p.note && p.note.trim()).length };
  for (const c of cats) cnt['c:' + c.id] = 0;
  for (const f of flags) cnt['f:' + f.id] = 0;
  for (const p of papers) { for (const c of p.cats || []) if ('c:' + c in cnt) cnt['c:' + c]++; for (const f of p.flags || []) if ('f:' + f in cnt) cnt['f:' + f]++; }
  const on = (kind, id = '') => S.view === 'library' && S.lib.kind === kind && (S.lib.id || '') === id ? ' on' : '';
  const b = (attrs, icon, label, count, cls) => `<button ${attrs} class="${cls || ''}">${icon}<span class="lbl">${esc(label)}</span>${count !== undefined ? `<span class="count">${nf.format(count)}</span>` : ''}</button>`;
  $('#side-nav').innerHTML =
    b('data-view="browse"', ic('grid'), 'All papers', META ? META.total : undefined, S.view === 'browse' ? 'on' : '') +
    `<div class="side-h">Library</div>` +
    b('data-lib="all"', ic('bookmark'), 'Saved', cnt.all, on('all').trim()) +
    b('data-lib="notes"', ic('note'), 'With notes', cnt.notes, on('notes').trim()) +
    `<div class="side-h">Categories<button data-act="new-cat" aria-label="New category" title="New category">${ic('plus')}</button></div>` +
    (cats.length ? cats.map(c => b(`data-lib="cat" data-id="${esc(c.id)}"`, `<span class="dot" style="background:${cvar(c.color)}"></span>`, c.name, cnt['c:' + c.id], on('cat', c.id).trim())).join('')
      : `<div class="footnote" style="margin:2px 10px 6px">Create categories to file papers.</div>`) +
    `<div class="side-h">Flags</div>` +
    flags.map(f => b(`data-lib="flag" data-id="${esc(f.id)}"`, ic('flag').replace('class="i"', `class="i" style="color:${cvar(f.color)}"`), f.name, cnt['f:' + f.id], on('flag', f.id).trim())).join('') +
    `<div class="side-h"></div>` + b('data-view="settings"', ic('gear'), 'Settings', undefined, S.view === 'settings' ? 'on' : '');
  $('#tabbar').innerHTML = [['browse', 'grid', 'Papers'], ['library', 'books', 'Library'], ['settings', 'gear', 'Settings']]
    .map(([v, i, l]) => `<button data-view="${v}" class="${S.view === v ? 'on' : ''}">${ic(i)}<span>${l}</span></button>`).join('');
  renderFoot();
}
function renderFoot() {
  const el = $('#side-foot'); if (!el) return;
  el.textContent = (META ? `Index updated ${new Date(META.built).toLocaleDateString([], { dateStyle: 'medium' })}. ` : '') + (SYNC.token ? 'Sync: ' + syncLabel() : '');
}

function render(viewChange) {
  renderNav();
  if (S.view === 'browse') renderBrowse();
  else if (S.view === 'library') renderLibrary();
  else renderSettings();
  if (viewChange) { $('#main').classList.remove('view-in'); void $('#main').offsetWidth; $('#main').classList.add('view-in'); scrollTo(0, 0); }
}

/* ---------------- browse view ---------------- */
function filterCount() { return (S.yFrom ? 1 : 0) + (S.yTo ? 1 : 0) + (S.venue ? 1 : 0) + (S.venueOnly ? 1 : 0) + (S.topicMode === 'all' && S.topics.length > 1 ? 1 : 0); }
function renderBrowse() {
  if (S.view !== 'browse') return;
  const fc = filterCount();
  $('#navbar-in').innerHTML = `
    <div class="title-row"><h1 class="large-title">Papers</h1>
      <button class="tbtn" data-act="filters" aria-label="Filters" title="Filters">${ic('filter')}${fc ? `<span class="badge">${fc}</span>` : ''}</button></div>
    <div class="search">${ic('search')}<input id="q" type="search" placeholder="Title, author or arXiv id" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search" aria-label="Search papers">
      <button class="clear" data-act="clear-q" aria-label="Clear search" ${S.q ? '' : 'data-off'}>${ic('x')}</button></div>
    <div class="chips" id="topic-chips">${topicChips()}</div>`;
  $('#main').innerHTML = `<div id="progress"></div><div class="toolbar" id="toolbar"></div><div class="vlist" id="vlist"></div><div id="browse-empty"></div>`;
  renderProgress();
  browseList.mount($('#vlist'));
  if (META) applyFilter(true);
  $('#q').addEventListener('input', e => { S.q = e.target.value; $('[data-act=clear-q]').toggleAttribute('data-off', !S.q); applyFilterSoon(); });
}
function topicChips() {
  if (!META) return '';
  return `<button class="chip${S.topics.length ? '' : ' on'}" data-topic="">All</button>` +
    META.topics.map(t => `<button class="chip${S.topics.includes(t.name) ? ' on' : ''}" data-topic="${esc(t.name)}">${esc(t.name)} <span class="n">${t.count >= 1000 ? Math.round(t.count / 1000) + 'k' : t.count}</span></button>`).join('');
}
function renderProgress() {
  const el = $('#progress'); if (!el) return;
  if (loadError && !META) { el.innerHTML = `<div class="banner err">${ic('info')}<div class="grow">${esc(loadError)}</div><button class="btn-s" onclick="location.reload()">Retry</button></div>`; return; }
  if (!META) { el.innerHTML = `<div class="banner"><div class="spinner"></div><div class="grow">Loading the paper index…</div></div>`; return; }
  const total = Object.keys(META.years).length;
  if (loadedYears < total) {
    const loaded = ROWS.length;
    const html = `<div class="banner"><div class="spinner"></div><div class="grow">Loading papers — ${nf.format(loaded)} of ${nf.format(META.total)}. Results fill in as years arrive.<div class="bar"><i style="transform:scaleX(${(loaded / META.total).toFixed(3)})"></i></div></div></div>`;
    const bar = el.querySelector('.bar i');
    if (bar) { bar.style.transform = `scaleX(${(loaded / META.total).toFixed(3)})`; el.querySelector('.grow').firstChild.textContent = `Loading papers — ${nf.format(loaded)} of ${nf.format(META.total)}. Results fill in as years arrive.`; }
    else el.innerHTML = html;
  } else el.innerHTML = loadError ? `<div class="banner err">${ic('info')}<div class="grow">${esc(loadError)}</div></div>` : '';
}
function renderToolbar() {
  renderProgress();
  const el = $('#toolbar'); if (!el) return;
  const n = RESULT.length;
  el.innerHTML = `<span class="grow">${nf.format(n)} paper${n === 1 ? '' : 's'}</span>
    <select id="sort" aria-label="Sort">${[['new', 'Newest first'], ['old', 'Oldest first'], ['match', 'Best match']].map(([v, l]) => `<option value="${v}"${S.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  $('#sort').onchange = e => { S.sort = e.target.value; saveUI(); applyFilter(false); };
  const empty = $('#browse-empty');
  if (empty) empty.innerHTML = n || loadedYears === 0 ? '' : `<div class="empty">${ic('search')}<h3>No papers match</h3><p>Try fewer words, another topic, or widen the year range in Filters.</p></div>`;
}

/* ---------------- library view ---------------- */
function libTitle() {
  const L = S.lib;
  if (L.kind === 'notes') return 'With notes';
  if (L.kind === 'cat') return LIB.cats[L.id] && !LIB.cats[L.id].deleted ? LIB.cats[L.id].name : 'Library';
  if (L.kind === 'flag') return LIB.flags[L.id] && !LIB.flags[L.id].deleted ? LIB.flags[L.id].name : 'Library';
  return 'Library';
}
function renderLibrary() {
  if (S.view !== 'library') return;
  const L = S.lib;
  if ((L.kind === 'cat' && !(LIB.cats[L.id] && !LIB.cats[L.id].deleted)) || (L.kind === 'flag' && !(LIB.flags[L.id] && !LIB.flags[L.id].deleted))) S.lib = { kind: 'all', id: '' };
  const toks = tokens(S.libQ);
  let items = live(LIB.papers).filter(p =>
    L.kind === 'all' ? true : L.kind === 'notes' ? (p.note || '').trim() : L.kind === 'cat' ? (p.cats || []).includes(L.id) : (p.flags || []).includes(L.id));
  if (toks.length) items = items.filter(p => { const h = (p.title + ' ' + p.auth + ' ' + p.id + ' ' + (p.note || '') + ' ' + (p.venue || '')).toLowerCase(); return toks.every(t => h.includes(t)); });
  const sorts = { added: (a, b) => b.added - a.added, updated: (a, b) => b.updated - a.updated, new: (a, b) => b.ymd - a.ymd, title: (a, b) => a.title.localeCompare(b.title) };
  items.sort(sorts[S.libSort] || sorts.added);
  LIBITEMS = items;
  const isCat = S.lib.kind === 'cat';
  const narrowChips = isWide() ? '' : `<div class="chips">
      <button class="chip${S.lib.kind === 'all' ? ' on' : ''}" data-lib="all">All</button>
      <button class="chip${S.lib.kind === 'notes' ? ' on' : ''}" data-lib="notes">${ic('note')} Notes</button>
      ${liveCats().map(c => `<button class="chip${S.lib.kind === 'cat' && S.lib.id === c.id ? ' on' : ''}" data-lib="cat" data-id="${esc(c.id)}"><span class="dot" style="background:${cvar(c.color)}"></span>${esc(c.name)}</button>`).join('')}
      ${liveFlags().map(f => `<button class="chip${S.lib.kind === 'flag' && S.lib.id === f.id ? ' on' : ''}" data-lib="flag" data-id="${esc(f.id)}">${ic('flag').replace('class="i"', `class="i" style="color:${S.lib.kind === 'flag' && S.lib.id === f.id ? 'inherit' : cvar(f.color)}"`)}${esc(f.name)}</button>`).join('')}
      <button class="chip ghost" data-act="new-cat">${ic('plus')} Category</button></div>`;
  const hasInput = $('#libq') && document.activeElement === $('#libq');
  if (!hasInput) {
    $('#navbar-in').innerHTML = `
      <div class="title-row"><h1 class="large-title">${esc(libTitle())}</h1>
        ${isCat ? `<button class="tbtn" data-act="edit-cat" data-id="${esc(S.lib.id)}" aria-label="Edit category" title="Edit category">${ic('tag')}</button>` : ''}
        <button class="tbtn" data-act="export" aria-label="Export library" title="Export library">${ic('up')}</button></div>
      <div class="search">${ic('search')}<input id="libq" type="search" placeholder="Search your library and notes" value="${esc(S.libQ)}" autocomplete="off" aria-label="Search library">
        <button class="clear" data-act="clear-libq" aria-label="Clear search" ${S.libQ ? '' : 'data-off'}>${ic('x')}</button></div>${narrowChips}`;
    $('#libq').addEventListener('input', debounce(e => { S.libQ = e.target.value; $('[data-act=clear-libq]').toggleAttribute('data-off', !S.libQ); saveUI(); renderLibrary(); }, 120));
  }
  const total = live(LIB.papers).length;
  $('#main').innerHTML = `<div class="toolbar"><span class="grow">${nf.format(items.length)} paper${items.length === 1 ? '' : 's'}</span>
      <select id="libsort" aria-label="Sort">${[['added', 'Recently saved'], ['updated', 'Recently edited'], ['new', 'Newest paper'], ['title', 'Title']].map(([v, l]) => `<option value="${v}"${S.libSort === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="vlist" id="vlist"></div>
    ${items.length ? '' : total === 0
      ? `<div class="empty">${ic('bookmark')}<h3>Your library is empty</h3><p>Tap the bookmark on any paper to save it. Then file it into categories, flag it and add notes.</p></div>`
      : `<div class="empty">${ic('books')}<h3>Nothing here yet</h3><p>${toks.length ? 'No saved paper matches this search.' : 'Open a saved paper and add it to this ' + (S.lib.kind === 'flag' ? 'flag' : S.lib.kind === 'notes' ? 'list by writing a note' : 'category') + '.'}</p></div>`}`;
  $('#libsort').onchange = e => { S.libSort = e.target.value; saveUI(); renderLibrary(); };
  libList.mount($('#vlist'));
  libList.setCount(items.length, true);
}

/* ---------------- settings view ---------------- */
function renderSettings() {
  $('#navbar-in').innerHTML = `<div class="title-row"><h1 class="large-title">Settings</h1></div>`;
  const cats = liveCats(), flags = liveFlags();
  const yearsTxt = META ? `${nf.format(META.total)} papers from ${Object.keys(META.years).sort()[0]} to ${Object.keys(META.years).sort().pop()}` : 'Loading…';
  $('#main').innerHTML = `
    <div class="section-h">Sync across devices</div>
    <div class="group">
      <div class="row"><span class="sym">${ic('sync')}</span><div class="body"><div>GitHub Gist sync</div><div class="s" id="sync-status">${esc(syncLabel())}</div></div>
        ${SYNC.token ? `<button class="act" data-act="sync-now">Sync now</button>` : ''}</div>
      <button class="row" data-act="sync-setup"><div class="body act">${SYNC.token ? 'Change token or gist…' : 'Set up sync…'}</div></button>
      ${SYNC.token ? `<button class="row" data-act="sync-off"><div class="body del">Turn off sync on this device</div></button>` : ''}
    </div>
    <p class="footnote">Your library lives in this browser. With sync on it is also kept in a private (secret) gist on your GitHub account, so every device you set up sees the same library.</p>

    <div class="section-h">Categories</div>
    <div class="group">
      ${cats.map(c => `<button class="row" data-act="edit-cat" data-id="${esc(c.id)}"><span class="dot" style="background:${cvar(c.color)}"></span><div class="body">${esc(c.name)}</div><span class="val">${countIn('cats', c.id)}</span>${ic('chev')}</button>`).join('')}
      <button class="row" data-act="new-cat"><div class="body act">New category…</div></button>
    </div>

    <div class="section-h">Flags</div>
    <div class="group">
      ${flags.map(f => `<button class="row" data-act="edit-flag" data-id="${esc(f.id)}"><span class="dot" style="background:${cvar(f.color)}"></span><div class="body">${esc(f.name)}</div><span class="val">${countIn('flags', f.id)}</span>${ic('chev')}</button>`).join('')}
      <button class="row" data-act="new-flag"><div class="body act">New flag…</div></button>
    </div>

    <div class="section-h">Library file</div>
    <div class="group">
      <button class="row" data-act="export"><span class="sym" style="background:var(--blue)">${ic('up')}</span><div class="body">Export library (JSON)</div></button>
      <button class="row" data-act="import"><span class="sym" style="background:var(--green)">${ic('down')}</span><div class="body">Import library… <div class="s">Merges with what is here</div></div></button>
      <button class="row" data-act="export-bib"><span class="sym" style="background:var(--orange)">${ic('quote')}</span><div class="body">Export saved papers as BibTeX</div></button>
    </div>

    <div class="section-h">About the index</div>
    <div class="group">
      <div class="row"><div class="body">Papers</div><span class="val">${esc(yearsTxt)}</span></div>
      <div class="row"><div class="body">Updated</div><span class="val">${META ? new Date(META.built).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</span></div>
    </div>
    <p class="footnote">Every arXiv paper listed in Computer Vision (cs.CV) or Image and Video Processing (eess.IV), plus vision-language and vision-language-action papers from Robotics, Computation and Language, AI, Machine Learning, Multimedia and Graphics. Rebuilt daily from arXiv's OAI-PMH feed. Topics are assigned by keyword rules on the title and abstract; venues are read from the authors' comments. Thank you to arXiv for use of its open access interoperability.</p>`;
}
function countIn(field, id) { return nf.format(live(LIB.papers).filter(p => (p[field] || []).includes(id)).length); }

/* ---------------- sheet ---------------- */
const sheet = $('#sheet'), scrim = $('#scrim'), sheetBody = $('#sheet-body');
$('#sheet-close').innerHTML = ic('x');
let sheetOnClose = null;
function openSheet(html, { small = false, title = '', onClose = null } = {}) {
  sheetOnClose = onClose;
  const wasOpen = !sheet.hidden && !sheet.classList.contains('closing');
  sheet.classList.toggle('small', small);
  $('#sheet-title').textContent = title;
  sheetBody.innerHTML = html; sheetBody.scrollTop = 0; sheet.classList.remove('scrolled');
  if (wasOpen) return;
  sheet.classList.remove('closing', 'settling', 'dragging'); scrim.classList.remove('closing');
  sheet.style.transform = '';
  sheet.hidden = false; scrim.hidden = false;
  sheet.classList.remove('opening'); void sheet.offsetWidth; sheet.classList.add('opening');
  sheet.addEventListener('animationend', () => sheet.classList.remove('opening'), { once: true });
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  if (sheet.hidden || sheet.classList.contains('closing')) return;
  const cb = sheetOnClose; sheetOnClose = null;
  sheet.classList.remove('opening', 'settling', 'dragging');
  sheet.classList.add('closing'); scrim.classList.add('closing');
  const done = () => { if (!sheet.classList.contains('closing')) return; sheet.hidden = true; scrim.hidden = true; sheet.classList.remove('closing'); scrim.classList.remove('closing'); sheet.style.transform = ''; document.body.style.overflow = ''; };
  if (reduceMotion.matches) done(); else { sheet.addEventListener('animationend', done, { once: true }); setTimeout(done, 450); }
  if (cb) cb();
}
$('#sheet-close').onclick = closeSheet;
scrim.onclick = closeSheet;
sheetBody.addEventListener('scroll', () => sheet.classList.toggle('scrolled', sheetBody.scrollTop > 40), { passive: true });
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  if (e.key === '/' && sheet.hidden &&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    const q = $('#q') || $('#libq'); if (q) { e.preventDefault(); q.focus(); }
  }
});
// drag the sheet down to dismiss (phones)
(() => {
  let y0 = null, dy = 0, t0 = 0;
  const startOk = e => !isWide() && (e.target.closest('.sheet-bar') || e.target.closest('.grabber') || sheetBody.scrollTop <= 0);
  sheet.addEventListener('touchstart', e => { if (!startOk(e) || e.target.closest('textarea,input,select')) return; y0 = e.touches[0].clientY; dy = 0; t0 = now(); }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 0 && sheetBody.scrollTop <= 0) { sheet.classList.add('dragging'); sheet.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  sheet.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null; sheet.classList.remove('dragging');
    const fast = dy / Math.max(1, now() - t0) > .6;
    if (dy > 140 || (fast && dy > 40)) {
      sheet.classList.add('settling'); sheet.style.transform = 'translateY(100%)'; scrim.classList.add('closing');
      const cb = sheetOnClose; sheetOnClose = null;
      setTimeout(() => { sheet.hidden = true; scrim.hidden = true; sheet.classList.remove('settling'); scrim.classList.remove('closing'); sheet.style.transform = ''; document.body.style.overflow = ''; }, 360);
      if (cb) cb();
    } else if (dy > 0) {
      sheet.classList.add('settling'); sheet.style.transform = '';
      setTimeout(() => sheet.classList.remove('settling'), 360);
    }
  });
})();

/* ---------------- paper detail ---------------- */
function openPaper(id) {
  sheetPaper = id;
  if (location.hash !== '#paper=' + id) history.replaceState(null, '', '#paper=' + id);
  if (!snapshotOf(id)) pendingPaper = id;
  openSheet('', { onClose: () => { sheetPaper = null; if (location.hash.startsWith('#paper=')) history.replaceState(null, '', location.pathname + location.search); } });
  renderPaper(id);
}
function renderPaper(id) {
  const r = snapshotOf(id);
  const p = saved(id);
  if (!r) {
    sheetBody.innerHTML = `<div class="empty">${loadedYears < (META ? Object.keys(META.years).length : 1) ? '<div class="spinner" style="margin:0 auto 14px"></div><h3>Finding this paper…</h3>' : `${ic('info')}<h3>Paper not in the index</h3><p><a href="https://arxiv.org/abs/${esc(id)}" target="_blank" rel="noopener">Open ${esc(id)} on arXiv</a></p>`}</div>`;
    return;
  }
  $('#sheet-title').textContent = r.title;
  const cats = liveCats(), flags = liveFlags();
  const pc = p ? p.cats || [] : [], pf = p ? p.flags || [] : [];
  sheetBody.innerHTML = `
    <h2 class="d-title">${esc(r.title)}</h2>
    <div class="d-auth" id="d-auth">${esc(r.auth)}</div>
    <div class="d-meta"><span>${fmtDate(r.ymd)}</span><span>· arXiv ${esc(id)}</span>${r.venue ? `<span class="pill venue">${esc(r.venue)}</span>` : ''}${topicPills(r.bits, 8)}</div>
    <div class="d-actions">
      <button data-save="${esc(id)}" class="${p ? 'on' : ''}">${ic(p ? 'bookmarkf' : 'bookmark')}${p ? 'Saved' : 'Save'}</button>
      <a href="https://arxiv.org/pdf/${esc(id)}" target="_blank" rel="noopener">${ic('doc')}PDF</a>
      <a href="https://arxiv.org/abs/${esc(id)}" target="_blank" rel="noopener">${ic('ext')}arXiv</a>
      <button data-act="cite" data-id="${esc(id)}">${ic('quote')}BibTeX</button>
    </div>
    <div class="section-h" style="margin-top:4px">Abstract</div>
    <div class="prose loading" id="d-abs"><div class="spinner"></div>Loading abstract…</div>
    <div class="links">
      <a href="https://arxiv.org/html/${esc(id)}" target="_blank" rel="noopener">HTML</a>
      <a href="https://www.alphaxiv.org/abs/${esc(id)}" target="_blank" rel="noopener">alphaXiv</a>
      <a href="https://huggingface.co/papers/${esc(id)}" target="_blank" rel="noopener">Hugging Face</a>
      <a href="https://www.semanticscholar.org/arxiv/${esc(id)}" target="_blank" rel="noopener">Semantic Scholar</a>
      <a href="https://scholar.google.com/scholar?q=${encodeURIComponent(r.title)}" target="_blank" rel="noopener">Google Scholar</a>
    </div>
    <div class="section-h">Categories</div>
    <div class="picker">
      ${cats.map(c => `<button class="chip${pc.includes(c.id) ? ' on' : ''}" data-pcat="${esc(c.id)}"><span class="dot" style="background:${pc.includes(c.id) ? '#fff' : cvar(c.color)}"></span>${esc(c.name)}</button>`).join('')}
      <button class="chip ghost" data-act="new-cat" data-for="${esc(id)}">${ic('plus')} New category</button>
    </div>
    <div class="section-h">Flags</div>
    <div class="picker">
      ${flags.map(f => `<button class="chip flag${pf.includes(f.id) ? ' on' : ''}" style="--c:${cvar(f.color)}" data-pflag="${esc(f.id)}">${ic('flag').replace('class="i"', `class="i" style="color:${pf.includes(f.id) ? '#fff' : cvar(f.color)}"`)}${esc(f.name)}</button>`).join('')}
    </div>
    <div class="section-h">Notes</div>
    <textarea class="note" id="d-note" placeholder="Your notes on this paper — ideas, results to check, how it relates to your work…">${esc(p ? p.note : '')}</textarea>
    <div class="saved-at" id="d-saved">${p ? `Saved ${new Date(p.added).toLocaleDateString([], { dateStyle: 'medium' })}` : 'Choosing a category, a flag or writing a note saves the paper.'}</div>`;
  const note = $('#d-note');
  const saveNote = debounce(() => { setPaper(id, { note: note.value }); const s = $('#d-saved'); if (s) s.textContent = 'Note saved'; refreshSaveButton(id); }, 600);
  note.addEventListener('input', () => { const s = $('#d-saved'); if (s) s.textContent = 'Editing…'; saveNote(); });
  loadAbs(id).then(a => {
    if (sheetPaper !== id) return;
    const el = $('#d-abs'); if (!el) return;
    el.classList.remove('loading');
    if (!a) { el.innerHTML = `<p>Abstract not available. <a href="https://arxiv.org/abs/${esc(id)}" target="_blank" rel="noopener">Read it on arXiv</a>.</p>`; return; }
    el.innerHTML = `<p>${esc(a[0])}</p>${a[2] ? `<p style="color:var(--secondary);font-size:13px;margin-top:10px">Comments: ${esc(a[2])}</p>` : ''}${a[3] ? `<p style="color:var(--secondary);font-size:13px">Journal: ${esc(a[3])}</p>` : ''}`;
    $('#d-auth').textContent = a[1].join(', ');
  });
}
function refreshSaveButton(id) {
  const b = sheetBody.querySelector(`.d-actions [data-save]`);
  if (!b || sheetPaper !== id) return;
  const p = saved(id);
  b.className = p ? 'on' : ''; b.innerHTML = `${ic(p ? 'bookmarkf' : 'bookmark')}${p ? 'Saved' : 'Save'}`;
}

async function bibtex(id) {
  const r = snapshotOf(id); const a = await loadAbs(id);
  const authors = a ? a[1] : (r.auth || '').replace(/ \+\d+$/, '').split(', ');
  const year = Math.floor(r.ymd / 10000);
  const key = ((authors[0] || 'anon').split(' ').pop() || 'anon').toLowerCase().replace(/[^a-z]/g, '') + year + ((r.title.match(/[A-Za-z]{4,}/) || ['paper'])[0]).toLowerCase();
  return `@article{${key},\n  title = {${r.title}},\n  author = {${authors.join(' and ')}},\n  journal = {arXiv preprint arXiv:${id}},\n  year = {${year}},\n  url = {https://arxiv.org/abs/${id}}\n}`;
}
async function copyText(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch { openSheet(`<div class="form-title">Copy</div><textarea class="note" readonly>${esc(t)}</textarea>`, { small: true }); }
}

/* ---------------- category / flag editors ---------------- */
function editorSheet(kind, item, forPaper) {
  const isNew = !item;
  const color = item ? item.color : COLORS[(kind === 'cat' ? liveCats().length : liveFlags().length) % COLORS.length];
  const noun = kind === 'cat' ? 'category' : 'flag';
  openSheet(`
    <div class="form-title">${isNew ? 'New ' + noun : 'Edit ' + noun}</div>
    <p class="form-text">${kind === 'cat' ? 'Categories are folders for papers — a paper can sit in several. Use “Parent / Child” names for sub-categories.' : 'Flags mark a paper’s status, like To read or Important.'}</p>
    <input class="field" id="ed-name" value="${esc(item ? item.name : '')}" placeholder="${kind === 'cat' ? 'e.g. VLM / Hallucination' : 'e.g. Reproduce'}" maxlength="80" autocomplete="off">
    <div class="group" style="margin-top:8px"><div class="row"><div class="body">Colour</div>
      <div class="swatches" id="ed-colors">${COLORS.map(c => `<button data-c="${c}" class="${c === color ? 'on' : ''}" style="background:${cvar(c)}" aria-label="${c}"></button>`).join('')}</div></div></div>
    <div class="form-actions">${isNew ? '' : `<button class="btn destructive" id="ed-del">Delete</button>`}<button class="btn primary" id="ed-ok">${isNew ? 'Create' : 'Done'}</button></div>`, { small: true });
  let chosen = color;
  $('#ed-colors').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; chosen = b.dataset.c; $('#ed-colors').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
  const name = $('#ed-name');
  setTimeout(() => name.focus(), reduceMotion.matches ? 0 : 350);
  const ok = () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return; }
    const coll = kind === 'cat' ? LIB.cats : LIB.flags;
    let it = item;
    if (!it) { it = { id: uid(kind === 'cat' ? 'c' : 'f'), order: 100 + liveFlags().length }; coll[it.id] = it; }
    Object.assign(it, { name: n, color: chosen, updated: now() });
    if (forPaper && isNew) { const p = ensureSaved(forPaper); const f = kind === 'cat' ? 'cats' : 'flags'; p[f] = [...new Set([...(p[f] || []), it.id])]; p.updated = now(); }
    libChanged();
    if (forPaper) openPaperAgain(forPaper); else { closeSheet(); if (S.view === 'settings') renderSettings(); }
    toast(isNew ? `${n} created` : 'Saved');
  };
  $('#ed-ok').onclick = ok;
  name.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  if (!isNew) $('#ed-del').onclick = () => {
    const users = live(LIB.papers).filter(p => (p[kind === 'cat' ? 'cats' : 'flags'] || []).includes(item.id)).length;
    if (users && !confirm(`Delete “${item.name}”? It is removed from ${users} paper${users === 1 ? '' : 's'}; the papers stay in your library.`)) return;
    const before = { ...item };
    item.deleted = true; item.updated = now();
    libChanged(); closeSheet(); if (S.view === 'settings') renderSettings();
    toast(`${item.name} deleted`, 'Undo', () => { Object.assign(item, before, { deleted: false, updated: now() }); libChanged(); if (S.view === 'settings') renderSettings(); });
  };
}
function openPaperAgain(id) { sheetPaper = id; openSheet('', { onClose: () => { sheetPaper = null; if (location.hash.startsWith('#paper=')) history.replaceState(null, '', location.pathname); } }); renderPaper(id); }

function filtersSheet() {
  const ys = META ? Object.keys(META.years).sort() : [];
  const opt = (v, sel, label) => `<option value="${v}"${String(sel) === String(v) ? ' selected' : ''}>${label}</option>`;
  const VEN = ['CVPR', 'ICCV', 'ECCV', 'NeurIPS', 'ICLR', 'ICML', 'AAAI', 'IJCAI', 'WACV', 'BMVC', 'ACCV', '3DV', 'TPAMI', 'IJCV', 'TIP', 'ACM MM', 'MICCAI', 'CoRL', 'RSS', 'ICRA', 'IROS', 'RA-L', 'SIGGRAPH', 'ACL', 'EMNLP', 'TMLR'];
  openSheet(`<div class="form-title">Filters</div>
    <div class="filters">
      <label>Years</label>
      <div class="yr"><select id="f-from" aria-label="From year">${opt(0, S.yFrom, 'Any')}${ys.map(y => opt(y, S.yFrom, y)).join('')}</select><span>to</span>
        <select id="f-to" aria-label="To year">${opt(0, S.yTo, 'Any')}${ys.map(y => opt(y, S.yTo, y)).join('')}</select></div>
      <label>Venue (read from the authors’ comments)</label>
      <div class="yr"><select id="f-venue" aria-label="Venue">${opt('', S.venue, 'Any venue')}${VEN.map(v => opt(v, S.venue, v)).join('')}</select></div>
      <div class="group" style="margin-top:8px">
        <label class="row"><div class="body">Only papers with a known venue</div><input type="checkbox" id="f-vonly" ${S.venueOnly ? 'checked' : ''} class="switch"></label>
        <label class="row"><div class="body">Match all selected topics<div class="s">Off: a paper with any of them matches</div></div><input type="checkbox" id="f-all" ${S.topicMode === 'all' ? 'checked' : ''} class="switch"></label>
      </div>
    </div>
    <div class="form-actions"><button class="btn plain" id="f-reset">Reset</button><button class="btn primary" id="f-ok">Show papers</button></div>`, { small: true });
  $('#f-ok').onclick = () => {
    S.yFrom = +$('#f-from').value; S.yTo = +$('#f-to').value; if (S.yFrom && S.yTo && S.yFrom > S.yTo) [S.yFrom, S.yTo] = [S.yTo, S.yFrom];
    S.venue = $('#f-venue').value; S.venueOnly = $('#f-vonly').checked; S.topicMode = $('#f-all').checked ? 'all' : 'any';
    saveUI(); closeSheet(); renderBrowse();
  };
  $('#f-reset').onclick = () => { Object.assign(S, { yFrom: 0, yTo: 0, venue: '', venueOnly: false, topicMode: 'any' }); saveUI(); closeSheet(); renderBrowse(); };
}

function syncSheet() {
  openSheet(`<div class="form-title">Sync with GitHub</div>
    <p class="form-text">Create a GitHub token that can only manage gists: <a href="https://github.com/settings/tokens/new?scopes=gist&description=CV%20Papers%20library" target="_blank" rel="noopener">github.com → New token (gist scope)</a>. Paste it here on each device. The token stays in this browser and is sent only to api.github.com.</p>
    <input class="field" id="s-token" type="password" placeholder="Token (ghp_… or github_pat_…)" value="${esc(SYNC.token)}" autocomplete="off" spellcheck="false">
    <input class="field" id="s-gist" placeholder="Gist id (optional — found or created automatically)" value="${esc(SYNC.gistId)}" autocomplete="off" spellcheck="false">
    <div class="form-actions"><button class="btn plain" id="s-cancel">Cancel</button><button class="btn primary" id="s-ok">Save and sync</button></div>`, { small: true });
  $('#s-cancel').onclick = closeSheet;
  $('#s-ok').onclick = () => {
    SYNC.token = $('#s-token').value.trim(); SYNC.gistId = $('#s-gist').value.trim(); SYNC.status = '';
    store.set(SYNC_KEY, SYNC); closeSheet(); renderSettings(); syncNow(true);
  };
}

/* ---------------- export / import ---------------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#import-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || typeof data.papers !== 'object') throw new Error();
    LIB = mergeLibs(LIB, data); libChanged(); if (S.view === 'settings') renderSettings();
    toast(`Imported — ${nf.format(live(LIB.papers).length)} papers in library`);
  } catch { toast('That file is not a CV Papers library export'); }
};

/* ---------------- toast ---------------- */
let toastT = 0;
function toast(msg, action, fn) {
  const t = $('#toast');
  clearTimeout(toastT);
  t.classList.remove('closing');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { fn(); hide(); };
  t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  const hide = () => { t.classList.add('closing'); setTimeout(() => { if (t.classList.contains('closing')) { t.hidden = true; t.classList.remove('closing'); } }, 260); };
  toastT = setTimeout(hide, action ? 5000 : 2200);
}

/* ---------------- events ---------------- */
document.addEventListener('click', async e => {
  const t = e.target;
  const sv = t.closest('[data-save]');
  if (sv) { e.stopPropagation(); const id = sv.dataset.save; toggleSave(id); if (sheetPaper === id) refreshSaveButton(id); return; }
  const v = t.closest('[data-view]');
  if (v) { setView(v.dataset.view); return; }
  const l = t.closest('[data-lib]');
  if (l) { S.lib = { kind: l.dataset.lib, id: l.dataset.id || '' }; saveUI(); if (S.view !== 'library') { S.view = 'library'; render(true); } else { renderNav(); $('#navbar-in').innerHTML = ''; renderLibrary(); scrollTo(0, 0); } return; }
  const tp = t.closest('[data-topic]');
  if (tp) {
    const name = tp.dataset.topic;
    if (!name) S.topics = []; else S.topics = S.topics.includes(name) ? S.topics.filter(x => x !== name) : [...S.topics, name];
    $('#topic-chips').querySelectorAll('[data-topic]').forEach(b => b.classList.toggle('on', b.dataset.topic ? S.topics.includes(b.dataset.topic) : !S.topics.length));
    saveUI(); applyFilter(false); return;
  }
  const pc = t.closest('[data-pcat]');
  if (pc && sheetPaper) { const id = sheetPaper, c = pc.dataset.pcat, p = ensureSaved(id); const has = (p.cats || []).includes(c); setPaper(id, { cats: has ? p.cats.filter(x => x !== c) : [...(p.cats || []), c] });
    pc.classList.toggle('on', !has); pc.querySelector('.dot').style.background = !has ? '#fff' : cvar(LIB.cats[c].color); refreshSaveButton(id); return; }
  const pf = t.closest('[data-pflag]');
  if (pf && sheetPaper) { const id = sheetPaper, f = pf.dataset.pflag, p = ensureSaved(id); const has = (p.flags || []).includes(f); setPaper(id, { flags: has ? p.flags.filter(x => x !== f) : [...(p.flags || []), f] });
    pf.classList.toggle('on', !has); pf.querySelector('svg').style.color = !has ? '#fff' : cvar(LIB.flags[f].color); refreshSaveButton(id); return; }
  const a = t.closest('[data-act]');
  if (a) {
    const act = a.dataset.act;
    if (act === 'filters') filtersSheet();
    else if (act === 'clear-q') { S.q = ''; $('#q').value = ''; a.setAttribute('data-off', ''); applyFilter(false); saveUI(); $('#q').focus(); }
    else if (act === 'clear-libq') { S.libQ = ''; $('#libq').value = ''; a.setAttribute('data-off', ''); saveUI(); renderLibrary(); }
    else if (act === 'new-cat') editorSheet('cat', null, a.dataset.for);
    else if (act === 'edit-cat') editorSheet('cat', LIB.cats[a.dataset.id]);
    else if (act === 'new-flag') editorSheet('flag', null);
    else if (act === 'edit-flag') editorSheet('flag', LIB.flags[a.dataset.id]);
    else if (act === 'cite') copyText(await bibtex(a.dataset.id), 'BibTeX copied');
    else if (act === 'export') download(`cv-papers-library-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(LIB, null, 1), 'application/json');
    else if (act === 'export-bib') { const ps = live(LIB.papers); if (!ps.length) { toast('No saved papers yet'); return; } const bibs = []; for (const p of ps) bibs.push(await bibtex(p.id)); download('cv-papers-library.bib', bibs.join('\n\n'), 'application/x-bibtex'); }
    else if (act === 'import') $('#import-file').click();
    else if (act === 'sync-setup') syncSheet();
    else if (act === 'sync-now') syncNow(true);
    else if (act === 'sync-off') { if (confirm('Turn off sync on this device? Your library stays here and in the gist.')) { SYNC = { token: '', gistId: '', last: 0, status: '' }; store.set(SYNC_KEY, SYNC); renderSettings(); renderFoot(); } }
    return;
  }
  const row = t.closest('.prow');
  if (row) {
    const k = +row.dataset.k;
    const id = S.view === 'library' ? LIBITEMS[k] && LIBITEMS[k].id : ROWS[RESULT[k]] && ROWS[RESULT[k]][0];
    if (id) openPaper(id);
  }
});
addEventListener('hashchange', () => { const m = /^#paper=(.+)$/.exec(location.hash); if (m && sheetPaper !== decodeURIComponent(m[1])) openPaper(decodeURIComponent(m[1])); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && SYNC.token && now() - SYNC.last > 60000) syncNow(); });
addEventListener('storage', e => { if (e.key === LIB_KEY && e.newValue) { try { LIB = JSON.parse(e.newValue); renderNav(); if (S.view === 'library') renderLibrary(); else refreshRows(); } catch {} } });
matchMedia('(min-width: 900px)').addEventListener('change', () => render(false));

/* ---------------- start ---------------- */
render(false);
loadIndex();
{ const m = /^#paper=(.+)$/.exec(location.hash); if (m) openPaper(decodeURIComponent(m[1])); }
if (SYNC.token) syncNow();
