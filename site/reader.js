/* CV Papers reader: arXiv HTML (or PDF) with highlights, notes, Claude threads, outline and resume.
   Highlights are anchored to a text model of the paper in which each <math> element counts as $alttext$
   (PDF: per page, over pdf.js's text layer). Stored as { start, end, quote, prefix, suffix [, page] }. */
'use strict';
(() => {
  const QUICK = ['Explain this simply', 'Why is this true?', 'Give me a small worked example', 'Walk through the math step by step', 'How does this connect to the rest of the paper?'];
  const QUICK_FIG = ['What does this figure show?', 'What is the key takeaway?', 'Explain each part of the figure'];
  const QUICK_PAPER = ['Summarise the key contributions', 'Explain the method step by step', 'What are the limitations?', 'How does it compare with prior work?', 'What would I need to reproduce it?'];
  const MODELS = [['default', 'Default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

  let R = null; // current reader state
  const polling = new Set();

  /* ---------------- text model ---------------- */
  function buildModel(root) {
    const segs = [];
    let pos = 0;
    const walk = (node) => {
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { const t = c.nodeValue; if (t) { segs.push({ node: c, s: pos, e: pos + t.length, text: t }); pos += t.length; } }
        else if (c.nodeType === 1) {
          if (c.classList && (c.classList.contains('figask') || c.classList.contains('pnum'))) continue;
          if (c.localName === 'math') { const t = '$' + (c.getAttribute('alttext') || c.textContent || '').trim() + '$'; segs.push({ node: c, s: pos, e: pos + t.length, text: t, atomic: true }); pos += t.length; continue; }
          if (c.localName === 'script' || c.localName === 'style' || c.localName === 'svg') continue;
          walk(c);
          if (/^(P|DIV|LI|H[1-6]|FIGCAPTION|TD|TR|BR|SECTION|FIGURE|TABLE)$/i.test(c.tagName)) { segs.push({ node: null, s: pos, e: pos + 1, text: '\n', virt: true }); pos += 1; }
        }
      }
    };
    walk(root);
    return { segs, text: segs.map(s => s.text).join('') };
  }
  function textWithMath(el) {
    if (!el) return '';
    const m = buildModel(el);
    return m.text.replace(/\n{3,}/g, '\n\n').trim();
  }
  // DOM point -> offset in the model
  function pointToOffset(model, node, offset, isEnd) {
    const math = node.nodeType === 1 ? node.closest && node.closest('math') : node.parentElement && node.parentElement.closest('math');
    if (math) { const sg = model.segs.find(s => s.node === math); if (sg) return isEnd ? sg.e : sg.s; }
    if (node.nodeType === 3) { const sg = model.segs.find(s => s.node === node); if (sg) return sg.s + Math.min(offset, sg.text.length); }
    // element container: find first real segment at or after the boundary
    const range = document.createRange();
    try { range.setStart(node, offset); } catch { return null; }
    for (const sg of model.segs) {
      if (!sg.node) continue;
      const r = range.comparePoint(sg.node, 0);
      if (r >= 0) return sg.s;
    }
    return model.text.length;
  }
  function locate(model, a) {
    const txt = model.text;
    if (a.start != null && txt.slice(a.start, a.end) === a.quote) return [a.start, a.end];
    if (!a.quote) return null;
    let best = null, bestScore = -1, i = txt.indexOf(a.quote);
    let guard = 0;
    while (i >= 0 && guard++ < 200) {
      let score = 0;
      const pre = txt.slice(Math.max(0, i - (a.prefix || '').length), i), suf = txt.slice(i + a.quote.length, i + a.quote.length + (a.suffix || '').length);
      for (let k = 1; k <= pre.length && pre[pre.length - k] === a.prefix[a.prefix.length - k]; k++) score++;
      for (let k = 0; k < suf.length && suf[k] === a.suffix[k]; k++) score++;
      score -= Math.abs(i - (a.start || 0)) / 1e6;
      if (score > bestScore) { bestScore = score; best = i; }
      i = txt.indexOf(a.quote, i + 1);
    }
    return best == null ? null : [best, best + a.quote.length];
  }

  /* ---------------- painting ---------------- */
  function unwrap(root) {
    for (const m of [...root.querySelectorAll('mark.hl')]) { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }
  }
  function markClass(a) {
    return `hl ${a.color}${(a.note || '').trim() ? ' noted' : ''}${(a.thread || []).length ? ' threaded' : ''}`;
  }
  function paintRoot(root, page) {
    if (!root) return;
    unwrap(root);
    const model = buildModel(root);
    const anns = annsOf(R.id).filter(a => a.kind === 'text' && (page == null ? a.page == null : a.page === page));
    const spans = [];
    for (const a of anns) { const loc = locate(model, a); a._found = !!loc; if (loc && loc[1] > loc[0]) spans.push({ a, s: loc[0], e: loc[1] }); }
    spans.sort((x, y) => (x.a.created || 0) - (y.a.created || 0));
    // per segment, split into pieces and wrap covered pieces with the latest covering annotation
    for (let si = model.segs.length - 1; si >= 0; si--) {
      const sg = model.segs[si];
      if (!sg.node) continue;
      const cover = spans.filter(x => x.s < sg.e && x.e > sg.s);
      if (!cover.length) continue;
      if (sg.atomic) { const top = cover[cover.length - 1]; wrapNode(sg.node, top.a); continue; }
      const cuts = new Set([sg.s, sg.e]);
      for (const x of cover) { if (x.s > sg.s && x.s < sg.e) cuts.add(x.s); if (x.e > sg.s && x.e < sg.e) cuts.add(x.e); }
      const pts = [...cuts].sort((p, q) => p - q);
      // split from the end so earlier offsets stay valid
      const pieces = [];
      let node = sg.node;
      for (let k = pts.length - 2; k >= 0; k--) {
        const from = pts[k] - sg.s;
        const piece = from > 0 ? node.splitText(from) : node;
        pieces.unshift({ node: piece, s: pts[k], e: pts[k + 1] });
        if (from === 0) break;
      }
      for (const pc of pieces) {
        const cv = spans.filter(x => x.s <= pc.s && x.e >= pc.e);
        if (cv.length && pc.node.nodeValue) wrapNode(pc.node, cv[cv.length - 1].a);
      }
    }
  }
  function wrapNode(node, a) {
    const m = document.createElement('mark');
    m.className = markClass(a); m.dataset.ann = a.id;
    node.parentNode.insertBefore(m, node); m.appendChild(node);
  }
  function paintAll() {
    if (!R) return;
    if (R.mode === 'html') paintRoot(R.pin, null);
    else for (const [n, pg] of R.pages) if (pg.textReady) paintRoot(pg.text, n);
    updateFab();
  }
  const rootOf = a => R.mode === 'html' ? R.pin : (a.page != null && R.pages.get(a.page) && R.pages.get(a.page).textReady ? R.pages.get(a.page).text : null);

  /* ---------------- open / close ---------------- */
  function open(id, opts = {}) {
    if (R && R.id === id && opts.keepView) { if (opts.ann) focusAnn(opts.ann, true); return; }
    close();
    const s = snapshotOf(id);
    R = { id, mode: null, pin: null, pages: new Map(), tab: 'paper', cur: null, userScrolled: false, ready: false, filter: '', abs: null, outline: [] };
    touchRead(id, { opened: (LIB.reads[id] && LIB.reads[id].opened) || now() });
    LIB.last = { paper: id, t: now(), block: (LIB.reads[id] || {}).block || 0, off: (LIB.reads[id] || {}).off || 0 };
    persist();
    R.titled = !!s;
    setHeader(s ? s.title : 'arXiv ' + id, s ? `${s.auth} · ${fmtDate(s.ymd)}${s.venue ? ' · ' + s.venue : ''}` : '');
    $('#main').innerHTML = `
      <div class="rbar"><button class="btn glassy" data-r="back">${ic('back')}Back</button><div class="grow"></div>
        <button class="btn glassy" data-r="save" id="r-save"></button>
        <button class="btn glassy" data-r="done" id="r-done"></button>
        <a class="btn glassy" href="https://arxiv.org/pdf/${esc(id)}" target="_blank" rel="noopener">${ic('doc')}PDF</a></div>
      <div class="reader">
        <div class="glass paper" id="paper"><div class="paper-in" id="pin"><div class="loading"><div class="spinner"></div>Opening the paper from arXiv…</div></div></div>
        <aside class="glass rpanel" id="rpanel"><div class="grab"></div>
          <div class="seg" id="rseg"><span class="thumb"></span>
            <button data-tab="paper">Paper</button><button data-tab="notes">Notes <span class="cnt" id="cnt-notes"></span></button><button data-tab="ask">${ic('sparkle')}Ask</button><button data-tab="toc">Contents</button></div>
          <div class="pbody" id="pbody"></div></aside>
      </div>
      <button class="fab glass" id="fab" data-r="panel">${ic('list')}Notes <span class="badge" id="fab-n">0</span></button>`;
    $('#ptop').hidden = false;
    updateTopButtons();
    setTab('paper');
    loadAbs(id).then(a => { if (R && R.id === id) { R.abs = a; if (a && !s) setHeader(LIB.reads[id]?.title || 'arXiv ' + id, a[1].slice(0, 5).join(', ')); if (R.tab === 'paper') renderPanel(); } });
    loadPaper(id);
    addEventListener('scroll', onScroll, { passive: true });
    for (const ev of ['wheel', 'touchmove', 'keydown']) addEventListener(ev, markUser, { passive: true });
    document.addEventListener('selectionchange', onSelChange);
    document.addEventListener('mouseup', onMouseUp);
    R.pendingAnn = opts.ann || '';
  }
  function close() {
    if (!R) return;
    saveProgress.flush && saveProgress.flush();
    removeEventListener('scroll', onScroll);
    for (const ev of ['wheel', 'touchmove', 'keydown']) removeEventListener(ev, markUser);
    document.removeEventListener('selectionchange', onSelChange);
    document.removeEventListener('mouseup', onMouseUp);
    hideSelbar(true);
    if (R.io) R.io.disconnect();
    $('#ptop').hidden = true;
    $$('.rscrim').forEach(x => x.remove());
    R = null;
  }
  const markUser = () => { if (R) R.userScrolled = true; };

  async function loadPaper(id) {
    try {
      const res = await fetch(`https://arxiv.org/html/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('no-html');
      const html = await res.text();
      if (!R || R.id !== id) return;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const art = doc.querySelector('article.ltx_document') || doc.querySelector('.ltx_page_content');
      if (!art) throw new Error('no-article');
      art.querySelectorAll('script, style, link, nav, form, button, input, .ltx_page_footer, .ltx_page_navbar, #header, .package-alerts, .ltx_ERROR.undefined').forEach(n => n.remove());
      for (const el of art.querySelectorAll('[src]')) { const v = el.getAttribute('src'); if (v && !v.startsWith('data:')) el.setAttribute('src', new URL(v, res.url).href); el.setAttribute('loading', 'lazy'); }
      for (const el of art.querySelectorAll('a[href]')) { const v = el.getAttribute('href'); if (v && !v.startsWith('#')) { el.setAttribute('href', new URL(v, res.url).href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); } }
      const clean = DOMPurify.sanitize(art.outerHTML, { USE_PROFILES: { html: true, mathMl: true, svg: true }, ADD_ATTR: ['target', 'alttext', 'loading'], FORBID_TAGS: ['style'] });
      R.mode = 'html';
      R.base = res.url;
      R.pin = $('#pin');
      R.pin.innerHTML = clean;
      decorateHtml();
      R.ready = true;
      paintAll();
      afterLoad();
    } catch (e) {
      if (!R || R.id !== id) return;
      loadPdf(id);
    }
  }
  function decorateHtml() {
    // outline
    R.outline = $$('h2, h3', R.pin).filter(h => h.closest('section')).map((h, i) => { if (!h.id) h.id = 'sec-' + i; return { id: h.id, level: h.localName === 'h2' ? 2 : 3, text: h.textContent.replace(/\s+/g, ' ').trim() }; });
    // ask-about-figure buttons
    $$('figure', R.pin).forEach((f, i) => {
      if (!f.querySelector('img, svg') || f.closest('figure') !== f && f.parentElement.closest('figure')) return;
      if (!f.id) f.id = 'fig-' + i;
      const b = document.createElement('button');
      b.className = 'figask'; b.title = 'Ask Claude about this figure'; b.setAttribute('aria-label', 'Ask Claude about this figure');
      b.dataset.fig = f.id; b.innerHTML = ic('sparkle');
      f.appendChild(b);
    });
    R.pin.addEventListener('click', onPaperClick);
  }

  /* ---------------- PDF ---------------- */
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  async function loadPdf(id) {
    const pin = $('#pin');
    pin.innerHTML = '<div class="loading"><div class="spinner"></div>No HTML version — opening the PDF…</div>';
    try {
      if (!window.pdfjsLib) { await loadScript(PDFJS + 'pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; }
      const pdf = await pdfjsLib.getDocument({ url: `https://arxiv.org/pdf/${encodeURIComponent(id)}` }).promise;
      if (!R || R.id !== id) return;
      R.mode = 'pdf'; R.pdf = pdf; R.pin = pin;
      const first = await pdf.getPage(1);
      const vp1 = first.getViewport({ scale: 1 });
      pin.innerHTML = '<div class="pdfpages" id="pdfpages"></div>';
      const host = $('#pdfpages');
      const width = Math.min(pin.clientWidth, 900);
      for (let n = 1; n <= pdf.numPages; n++) {
        const div = document.createElement('div');
        div.className = 'pdfpage'; div.dataset.page = n;
        div.style.width = width + 'px'; div.style.height = Math.round(width * vp1.height / vp1.width) + 'px';
        div.innerHTML = `<span class="pnum">${n} / ${pdf.numPages}</span>`;
        host.appendChild(div);
        R.pages.set(n, { div, rendered: false, textReady: false, text: null, str: '' });
      }
      R.outline = [];
      try { const ol = await pdf.getOutline(); if (ol) for (const it of ol.slice(0, 40)) { let page = null; try { const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest; if (dest) page = (await pdf.getPageIndex(dest[0])) + 1; } catch {} if (page) R.outline.push({ page, level: 2, text: it.title }); } } catch {}
      R.io = new IntersectionObserver(ents => { for (const en of ents) if (en.isIntersecting) renderPage(+en.target.dataset.page); }, { rootMargin: '800px 0px' });
      for (const [, pg] of R.pages) R.io.observe(pg.div);
      R.pin.addEventListener('click', onPaperClick);
      R.ready = true;
      afterLoad();
    } catch (e) {
      if (!R || R.id !== id) return;
      pin.innerHTML = `<div class="empty"><b>Could not open this paper here</b>arXiv did not return an HTML or PDF version we can display.<br><br><a class="btn primary" href="https://arxiv.org/abs/${esc(id)}" target="_blank" rel="noopener">${ic('ext')}Open on arXiv</a></div>`;
    }
  }
  async function renderPage(n) {
    const pg = R && R.pages.get(n);
    if (!pg || pg.rendered) return;
    pg.rendered = true;
    const page = await R.pdf.getPage(n);
    const width = pg.div.clientWidth;
    const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    pg.div.style.height = vp.height + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
    pg.div.prepend(canvas);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    const tl = document.createElement('div');
    tl.className = 'textLayer'; tl.style.setProperty('--scale-factor', vp.scale);
    pg.div.appendChild(tl);
    const tc = await page.getTextContent();
    pg.str = tc.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join('');
    await pdfjsLib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] }).promise;
    pg.text = tl; pg.textReady = true;
    if (R) { paintRoot(tl, n); updateFab(); if (R.pendingAnn) focusAnn(R.pendingAnn, true); }
  }
  async function pdfText(from, to) {
    let out = '';
    for (let n = from; n <= to && n <= R.pdf.numPages; n++) {
      const pg = R.pages.get(n);
      if (!pg.str) { const tc = await (await R.pdf.getPage(n)).getTextContent(); pg.str = tc.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join(''); }
      out += `\n[Page ${n}]\n` + pg.str;
    }
    return out;
  }

  /* ---------------- after load: resume / focus ---------------- */
  function afterLoad() {
    const id = R.id;
    if (R.pendingAnn) { focusAnn(R.pendingAnn, true); return; }
    const res = window.__resume && window.__resume.paper === id ? window.__resume : LIB.reads[id];
    window.__resume = null;
    if (res && (res.block || res.off)) {
      const apply = () => { if (R && R.id === id && !R.userScrolled) restorePos(res.block || 0, res.off || 0); };
      for (const t of [0, 300, 900, 2000, 3500]) setTimeout(apply, t);
      if (res.block > 0) setTimeout(() => toast('Back where you left off'), 400);
    }
  }
  function blocks() {
    if (R.mode === 'pdf') return [...R.pages.values()].map(p => p.div);
    if (!R.blocks) R.blocks = $$('p, h1, h2, h3, h4, figure, li, .ltx_equation, .ltx_equationgroup, table.ltx_tabular', R.pin);
    return R.blocks;
  }
  function currentPos() {
    const bl = blocks();
    let lo = 0, hi = bl.length - 1, idx = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (bl[mid].getBoundingClientRect().bottom > 90) { idx = mid; hi = mid - 1; } else lo = mid + 1; }
    const r = bl[idx] ? bl[idx].getBoundingClientRect() : { top: 0, height: 1 };
    return { block: idx, off: Math.max(0, Math.min(1, (90 - r.top) / Math.max(1, r.height))) };
  }
  function restorePos(block, off) {
    const el = blocks()[block];
    if (!el) return;
    const r = el.getBoundingClientRect();
    scrollTo(0, scrollY + r.top - 90 + off * r.height);
  }
  function fracNow() {
    const p = $('#paper'); if (!p) return 0;
    const r = p.getBoundingClientRect();
    return Math.max(0, Math.min(1, (innerHeight - r.top) / Math.max(1, r.height)));
  }
  let rafS = 0;
  function onScroll() {
    if (rafS) return;
    rafS = requestAnimationFrame(() => {
      rafS = 0;
      if (!R || !R.ready) return;
      const f = fracNow();
      const bar = $('#ptop i'); if (bar) bar.style.transform = `scaleX(${f.toFixed(4)})`;
      if (R.userScrolled) saveProgress();
      if (R.tab === 'toc') markCurrentSection();
    });
  }
  const saveProgress = debounce(() => {
    if (!R || !R.ready || !R.userScrolled) return;
    const f = fracNow(), pos = currentPos();
    const r = LIB.reads[R.id] || {};
    const wasDone = r.done;
    touchRead(R.id, { frac: Math.max(r.frac || 0, f), block: pos.block, off: pos.off, done: r.done || f > 0.97 });
    LIB.last = { paper: R.id, t: now(), block: pos.block, off: pos.off };
    persist();
    if (!wasDone && LIB.reads[R.id].done) { updateTopButtons(); toast('Marked as read'); }
  }, 1200);
  addEventListener('pagehide', () => saveProgress.flush && saveProgress.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveProgress.flush) saveProgress.flush(); });

  function updateTopButtons() {
    if (!R) return;
    const p = saved(R.id), st = readState(R.id);
    const sb = $('#r-save'), db = $('#r-done');
    if (sb) { sb.innerHTML = `${ic(p ? 'bookmarkf' : 'bookmark')}${p ? 'Saved' : 'Save'}`; sb.classList.toggle('on', !!p); }
    if (db) { db.innerHTML = `${ic('check')}${st.cls === 'read' ? 'Read' : 'Mark read'}`; db.classList.toggle('on', st.cls === 'read'); }
  }

  /* ---------------- selection ---------------- */
  let selT = 0;
  function onSelChange() { clearTimeout(selT); selT = setTimeout(checkSelection, isPhone() ? 450 : 250); }
  function onMouseUp(e) { if (e.target.closest && (e.target.closest('.selbar') || e.target.closest('.rpanel'))) return; setTimeout(checkSelection, 10); }
  function selectionInfo() {
    const sel = getSelection();
    if (!R || !R.ready || !sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    let root, page = null;
    if (R.mode === 'html') { root = R.pin; if (!root.contains(range.commonAncestorContainer)) return null; }
    else {
      const sp = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).closest('.pdfpage');
      if (!sp || !R.pin.contains(sp)) return null;
      page = +sp.dataset.page; root = R.pages.get(page).text; if (!root) return null;
    }
    const model = buildModel(root);
    const s = pointToOffset(model, range.startContainer, range.startOffset, false);
    let e = root.contains(range.endContainer) ? pointToOffset(model, range.endContainer, range.endOffset, true) : model.text.length;
    if (s == null || e == null || e <= s) return null;
    let quote = model.text.slice(s, e);
    // trim whitespace
    const lead = quote.length - quote.trimStart().length, trail = quote.length - quote.trimEnd().length;
    const start = s + lead, end = e - trail;
    if (end <= start) return null;
    quote = model.text.slice(start, end);
    return { start, end, quote, prefix: model.text.slice(Math.max(0, start - 40), start), suffix: model.text.slice(end, end + 40), page, rect: range.getBoundingClientRect() };
  }
  function checkSelection() {
    const info = selectionInfo();
    if (!info) { hideSelbar(); return; }
    R.sel = info;
    showSelbar(info.rect);
  }
  function showSelbar(rect) {
    let bar = $('.selbar');
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'selbar';
      bar.innerHTML = HL.filter(h => h.id !== 'asked').map(h => `<button class="c" data-hl="${h.id}" title="${h.name}" aria-label="Highlight: ${h.name}"><i style="background:${h.c}"></i></button>`).join('') +
        `<span class="sep"></span><button class="b" data-sel="note">${ic('pen')}Note</button><button class="b" data-sel="ask">${ic('sparkle')}Ask</button><button class="b" data-sel="copy" title="Copy">${ic('copy')}</button>`;
      bar.addEventListener('mousedown', e => e.preventDefault());
      bar.addEventListener('click', onSelbar);
      document.body.appendChild(bar);
    }
    bar.classList.remove('closing');
    if (!isPhone()) {
      const w = bar.offsetWidth || 340;
      let x = rect.left + rect.width / 2 - w / 2, y = rect.top - 54;
      if (y < 10) y = rect.bottom + 10;
      x = Math.max(10, Math.min(innerWidth - w - 10, x));
      bar.style.left = x + 'px'; bar.style.top = y + 'px';
    }
  }
  function hideSelbar(now_) {
    const bar = $('.selbar'); if (!bar) return;
    if (now_ || reduceMotion.matches) { bar.remove(); return; }
    if (bar.classList.contains('closing')) return;
    bar.classList.add('closing'); setTimeout(() => bar.classList.contains('closing') && bar.remove(), 170);
  }
  function onSelbar(e) {
    const b = e.target.closest('button'); if (!b || !R || !R.sel) return;
    const info = R.sel;
    if (b.dataset.sel === 'copy') { copyText(info.quote, 'Copied'); hideSelbar(); return; }
    const color = b.dataset.hl || (b.dataset.sel === 'ask' ? 'asked' : 'key');
    const a = createAnn(info, color);
    getSelection().removeAllRanges(); hideSelbar(); R.sel = null;
    if (b.dataset.sel === 'note') openAnn(a.id, 'note');
    else if (b.dataset.sel === 'ask') openAnn(a.id, 'ask');
  }
  function createAnn(info, color, extra = {}) {
    const t = now();
    const a = { id: uid('a'), paper: R.id, kind: 'text', color, start: info.start, end: info.end, quote: info.quote, prefix: info.prefix, suffix: info.suffix, note: '', thread: [], created: t, updated: t, ...extra };
    if (info.page != null) a.page = info.page;
    LIB.ann[a.id] = a;
    if (!saved(R.id)) { /* reading a paper you highlight is worth keeping */ ensureSaved(R.id); updateTopButtons(); }
    libChanged('ann');
    paintAll();
    return a;
  }

  function onPaperClick(e) {
    const fb = e.target.closest('.figask');
    if (fb) { e.preventDefault(); askFigure(fb.dataset.fig); return; }
    const m = e.target.closest('mark.hl');
    if (m && getSelection().isCollapsed) { openAnn(m.dataset.ann); }
  }
  function askFigure(figId) {
    const f = document.getElementById(figId); if (!f) return;
    let a = annsOf(R.id).find(x => x.kind === 'figure' && x.fig === figId);
    if (!a) {
      const img = f.querySelector('img');
      const cap = textWithMath(f.querySelector('figcaption')) || 'Figure';
      const model = buildModel(R.pin);
      let start = 0; const first = model.segs.find(sg => sg.node && f.contains(sg.node)); if (first) start = first.s;
      a = { id: uid('a'), paper: R.id, kind: 'figure', fig: figId, color: 'asked', quote: cap.slice(0, 600), start, end: start, image: img ? img.src : '', note: '', thread: [], created: now(), updated: now() };
      LIB.ann[a.id] = a; ensureSaved(R.id); libChanged('ann'); updateTopButtons();
    }
    openAnn(a.id, 'ask');
  }

  /* ---------------- panel ---------------- */
  function setTab(tab) {
    if (!R) return;
    R.tab = tab;
    const seg = $('#rseg'); if (!seg) return;
    const btns = $$('button', seg), i = btns.findIndex(b => b.dataset.tab === tab);
    btns.forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const th = $('.thumb', seg); th.style.width = `calc((100% - 8px) / ${btns.length})`; th.style.transform = `translateX(${i * 100}%)`;
    renderPanel();
  }
  function openPanel() {
    const p = $('#rpanel'); if (!p || p.classList.contains('open')) return;
    if (matchMedia('(max-width: 1200px)').matches) {
      p.classList.add('open');
      const sc = document.createElement('div'); sc.className = 'rscrim'; sc.onclick = closePanel; document.body.appendChild(sc);
    }
  }
  function closePanel() {
    const p = $('#rpanel'); if (p) p.classList.remove('open');
    $$('.rscrim').forEach(sc => { sc.classList.add('closing'); setTimeout(() => sc.remove(), 300); });
  }
  function openAnn(annId, focus) {
    R.cur = annId;
    const a = LIB.ann[annId];
    if (a && a.kind === 'paper') { setTab('ask'); }
    else setTab('notes');
    openPanel();
    setTimeout(() => {
      if (focus === 'note') $('#a-note') && $('#a-note').focus();
      if (focus === 'ask') $('#a-q') && $('#a-q').focus();
    }, isPhone() ? 450 : 60);
  }
  function focusAnn(annId, scroll) {
    const a = LIB.ann[annId];
    if (!a || !R) return;
    if (a.kind === 'figure') { const f = document.getElementById(a.fig); if (f && scroll) f.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
    else if (R.mode === 'pdf' && a.page && !(R.pages.get(a.page) || {}).textReady) {
      const pg = R.pages.get(a.page); if (pg) { pg.div.scrollIntoView({ block: 'start' }); R.pendingAnn = annId; renderPage(a.page); } return;
    } else {
      const m = R.pin && R.pin.querySelector(`mark[data-ann="${CSS.escape(annId)}"]`);
      if (m && scroll) { m.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' }); $$(`mark[data-ann="${CSS.escape(annId)}"]`, R.pin).forEach(x => { x.classList.add('flash'); setTimeout(() => x.classList.remove('flash'), 1400); }); }
    }
    R.pendingAnn = '';
    R.userScrolled = true;
    if (R.cur !== annId) openAnn(annId);
  }
  function updateFab() {
    if (!R) return;
    const n = annsOf(R.id).filter(a => a.kind !== 'paper').length;
    const f = $('#fab-n'); if (f) f.textContent = n;
    const c = $('#cnt-notes'); if (c) c.textContent = n || '';
  }

  function renderPanel() {
    if (!R) return;
    const body = $('#pbody'); if (!body) return;
    const keepFocus = document.activeElement && body.contains(document.activeElement) ? document.activeElement.id : '';
    if (R.tab === 'paper') body.innerHTML = paperTab();
    else if (R.tab === 'notes') body.innerHTML = R.cur && LIB.ann[R.cur] && !LIB.ann[R.cur].deleted && LIB.ann[R.cur].kind !== 'paper' ? annEditor(LIB.ann[R.cur]) : notesList();
    else if (R.tab === 'ask') body.innerHTML = askTab();
    else body.innerHTML = tocTab();
    bindPanel(body);
    if (keepFocus && $('#' + keepFocus)) $('#' + keepFocus).focus();
    updateFab();
  }
  function paperTab() {
    const s = snapshotOf(R.id) || { title: R.id, auth: '', ymd: 0, bits: 0, venue: '' };
    const p = saved(R.id), st = readState(R.id), a = R.abs;
    const pc = p ? p.cats || [] : [], pf = p ? p.flags || [] : [];
    const L = (u, t) => `<a class="chip" href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`;
    return `<div class="lbl">Paper</div>
      <div style="font-size:16px;font-weight:650;line-height:1.35;margin-bottom:6px">${esc(s.title)}</div>
      <div class="muted" style="margin-bottom:12px">${esc(a ? a[1].join(', ') : s.auth)}</div>
      <div class="kv"><span>Published</span><span>${s.ymd ? fmtDate(s.ymd) : '–'}</span><span>arXiv</span><span>${esc(R.id)}</span>${s.venue ? `<span>Venue</span><span>${esc(s.venue)}</span>` : ''}<span>Status</span><span><span class="st ${st.cls}">${esc(st.label)}</span></span>
        <span>Topics</span><span>${topicNames(s.bits).map(t => `<span class="tag" style="margin:0 4px 4px 0;display:inline-block">${esc(t)}</span>`).join('') || '–'}</span></div>
      <div class="form-row" style="margin-top:14px"><button class="btn glassy" data-p="bib">${ic('quote')}BibTeX</button><a class="btn glassy" href="https://arxiv.org/abs/${esc(R.id)}" target="_blank" rel="noopener">${ic('ext')}arXiv</a></div>
      <div class="lbl">Categories</div>
      <div class="picker">${liveCats().map(c => `<button class="chip${pc.includes(c.id) ? ' on' : ''}" data-pcat="${esc(c.id)}"><span class="sw" style="background:${pc.includes(c.id) ? '#fff' : ccol(c.color)}"></span>${esc(c.name)}</button>`).join('')}<button class="chip ghost" data-p="newcat">${ic('plus')}New</button></div>
      <div class="lbl">Flags</div>
      <div class="picker">${liveFlags().map(f => `<button class="chip${pf.includes(f.id) ? ' on' : ''}" data-pflag="${esc(f.id)}"><span class="sw" style="background:${pf.includes(f.id) ? '#fff' : ccol(f.color)}"></span>${esc(f.name)}</button>`).join('')}</div>
      <div class="lbl">Paper note</div>
      <textarea class="field" id="p-note" placeholder="Your overall notes on this paper — Markdown and $math$ work">${esc(p ? p.note : '')}</textarea>
      <div class="saved-at" id="p-saved">${p ? 'Saved ' + ago(p.added) : 'Choosing a category, a flag or writing a note saves the paper.'}</div>
      <div class="lbl">Abstract</div><div class="abstract">${a ? esc(a[0]) : '<span class="faint">Loading…</span>'}</div>
      <div class="lbl">Elsewhere</div><div class="picker">${L(`https://arxiv.org/html/${esc(R.id)}`, 'arXiv HTML')}${L(`https://www.alphaxiv.org/abs/${esc(R.id)}`, 'alphaXiv')}${L(`https://huggingface.co/papers/${esc(R.id)}`, 'Hugging Face')}${L(`https://www.semanticscholar.org/arxiv/${esc(R.id)}`, 'Semantic Scholar')}${L(`https://scholar.google.com/scholar?q=${encodeURIComponent(s.title)}`, 'Google Scholar')}</div>`;
  }
  function notesList() {
    const all = annsOf(R.id).filter(a => a.kind !== 'paper');
    const f = R.filter;
    const list = all.filter(a => !f || (f === 'notes' ? (a.note || '').trim() : f === 'claude' ? (a.thread || []).length : a.color === f))
      .sort((x, y) => ((x.page || 0) - (y.page || 0)) || ((x.start || 0) - (y.start || 0)));
    const orphan = all.filter(a => a.kind === 'text' && a._found === false).length;
    return `<div class="lbl">In this paper <button class="act" data-p="export" style="color:var(--acc);font-size:12px;text-transform:none;letter-spacing:0">Export Markdown</button></div>
      <div class="chips" style="margin-bottom:8px"><button class="chip${!f ? ' on' : ''}" data-flt="">All <span class="n">${all.length}</span></button>${HL.map(h => { const n = all.filter(a => a.color === h.id).length; return n ? `<button class="chip${f === h.id ? ' on' : ''}" data-flt="${h.id}"><span class="sw" style="background:${h.c}"></span>${h.name} <span class="n">${n}</span></button>` : ''; }).join('')}<button class="chip${f === 'notes' ? ' on' : ''}" data-flt="notes">Notes</button><button class="chip${f === 'claude' ? ' on' : ''}" data-flt="claude">Claude</button></div>
      ${orphan ? `<div class="muted" style="margin:6px 0">${orphan} highlight${orphan === 1 ? '' : 's'} could not be placed in this version of the paper; they are still listed.</div>` : ''}
      ${list.length ? list.map(a => annItem(a, false).replace('data-go=', 'data-open-ann="' + esc(a.id) + '" data-x=')).join('') : `<div class="empty"><b>${all.length ? 'Nothing with this filter' : 'No highlights yet'}</b>${all.length ? '' : 'Select text in the paper and pick a colour. Tap the sparkle on a figure to ask about it.'}</div>`}`;
  }
  function annEditor(a) {
    const h = hlOf(a.color);
    const kindLbl = a.kind === 'figure' ? 'Figure' : 'Highlight';
    return `<button class="btn glassy" data-p="backlist" style="height:32px;margin-bottom:14px">${ic('back')}All notes</button>
      <div class="lbl">${kindLbl}<button class="act" data-p="goto" style="color:var(--acc);font-size:12px;text-transform:none;letter-spacing:0">Show in paper</button></div>
      <div class="quote" style="--qc:${h.c}">${esc(a.quote)}</div>
      ${a.kind === 'text' ? `<div class="colors">${HL.map(x => `<button class="${a.color === x.id ? 'on' : ''}" data-col="${x.id}"><i style="background:${x.c}"></i>${x.name}</button>`).join('')}</div>` : ''}
      <div class="lbl">Note</div>
      <textarea class="field" id="a-note" placeholder="Your note — Markdown and $math$ work. Saves as you type.">${esc(a.note || '')}</textarea>
      <div class="saved-at" id="a-saved"></div>
      <div class="lbl">Ask Claude</div>
      ${threadHtml(a, a.kind === 'figure' ? QUICK_FIG : QUICK)}
      <div style="margin-top:22px"><button class="btn danger" data-p="delann">${ic('trash')}Delete ${a.kind === 'figure' ? 'figure thread' : 'highlight'}</button></div>`;
  }
  function paperAnn(create) {
    let a = annsOf(R.id).find(x => x.kind === 'paper');
    if (!a && create) { a = { id: uid('a'), paper: R.id, kind: 'paper', color: 'asked', quote: 'Whole paper', start: -1, end: -1, note: '', thread: [], created: now(), updated: now() }; LIB.ann[a.id] = a; }
    return a;
  }
  function askTab() {
    const a = paperAnn(false) || { id: '', thread: [] };
    const threads = annsOf(R.id).filter(x => x.kind !== 'paper' && (x.thread || []).length);
    return `<div class="lbl">Ask about the whole paper</div>
      <div class="muted" style="margin-bottom:10px">Claude reads the full paper text${R.mode === 'pdf' ? ' (from the PDF)' : ''}, the abstract and the outline. To ask about one passage, select it and tap Ask; for a figure, tap its sparkle.</div>
      ${threadHtml(a, QUICK_PAPER)}
      ${threads.length ? `<div class="lbl" style="margin-top:22px">Questions on passages</div>${threads.map(x => annItem(x, false).replace('data-go=', 'data-open-ann="' + esc(x.id) + '" data-x=')).join('')}` : ''}`;
  }
  function threadHtml(a, quick) {
    const msgs = a.thread || [];
    const running = msgs.some(m => m.status === 'running');
    const signed = !!AI.token;
    return `<div class="thread" id="thread" data-ann="${esc(a.id)}">${msgs.map((m, i) => msgHtml(m, i)).join('')}</div>
      ${signed ? `${msgs.length ? '' : `<div class="quick">${quick.map(q => `<button data-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div>`}
      <div class="askrow"><textarea class="field" id="a-q" placeholder="${msgs.length ? 'Ask a follow-up…' : 'Ask a question…'}" rows="1"></textarea>
        <button class="btn primary" data-p="send" ${running ? 'disabled' : ''} aria-label="Send">${ic('send')}</button></div>
      <div style="display:flex;justify-content:flex-end;margin-top:8px"><select class="sel" id="a-model" aria-label="Model" style="height:30px;font-size:12px">${MODELS.map(([v, l]) => `<option value="${v}"${(AI.model || 'default') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`
      : `<div class="empty" style="padding:14px"><b>Sign in to ask Claude</b>Answers run on your own server. <a href="#/settings">Open Settings</a></div>`}`;
  }
  function msgHtml(m, i) {
    if (m.role === 'user') return `<div class="msg user">${esc(m.text)}</div>`;
    const running = m.status === 'running';
    const body = m.text ? `<div class="md">${renderMd(m.text)}</div>` : (running ? `<div style="display:flex;gap:10px;align-items:center;color:var(--sub)"><div class="spinner"></div>${m.queue ? `Waiting — ${m.queue} question${m.queue === 1 ? '' : 's'} ahead` : 'Thinking…'}</div>` : '');
    return `<div class="msg ai${m.status === 'error' ? ' err' : ''}" data-mi="${i}">${body}<div class="meta">${esc((MODELS.find(x => x[0] === m.model) || [, 'Default'])[1])}${running && m.text ? ' · writing…' : ''}${m.status === 'error' ? ' · error' : ''}<span style="margin-left:auto">${m.t ? ago(m.t) : ''}</span>${m.text && !running ? `<button class="ibtn" style="width:24px;height:24px;font-size:13px" data-copymsg="${i}" title="Copy">${ic('copy')}</button>` : ''}</div></div>`;
  }
  function tocTab() {
    if (!R.outline.length) return `<div class="empty"><b>No outline</b>${R.ready ? 'This paper has no section headings we can read.' : 'Loading…'}</div>`;
    return `<div class="lbl">Contents</div><div class="outline" id="outline">${R.outline.map((o, i) => `<button class="l${o.level}" data-toc="${i}">${esc(o.text)}</button>`).join('')}</div>`;
  }
  function markCurrentSection() {
    const ol = $('#outline'); if (!ol || R.mode !== 'html') return;
    let cur = 0;
    R.outline.forEach((o, i) => { const el = document.getElementById(o.id); if (el && el.getBoundingClientRect().top < 140) cur = i; });
    $$('button', ol).forEach((b, i) => b.classList.toggle('cur', i === cur));
  }

  function bindPanel(body) {
    const pn = $('#p-note');
    if (pn) { const save = debounce(() => { setPaper(R.id, { note: pn.value }); const s = $('#p-saved'); if (s) s.textContent = 'Note saved'; updateTopButtons(); }, 700); pn.addEventListener('input', () => { const s = $('#p-saved'); if (s) s.textContent = 'Editing…'; save(); }); }
    const an = $('#a-note');
    if (an) { const id = R.cur; const save = debounce(() => { const a = LIB.ann[id]; if (!a) return; a.note = an.value; a.updated = now(); libChanged('ann'); repaintMarks(id); const s = $('#a-saved'); if (s) s.textContent = 'Note saved'; }, 700); an.addEventListener('input', () => { const s = $('#a-saved'); if (s) s.textContent = 'Editing…'; save(); }); }
    const q = $('#a-q');
    if (q) {
      q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = Math.min(160, q.scrollHeight) + 'px'; });
      q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !isPhone()) { e.preventDefault(); sendFromPanel(); } });
    }
    const ms = $('#a-model'); if (ms) ms.onchange = () => { AI.model = ms.value; saveAI(); };
    if (R.tab === 'toc') markCurrentSection();
  }
  function repaintMarks(id) {
    const a = LIB.ann[id]; if (!a || !R || !R.pin) return;
    $$(`mark[data-ann="${CSS.escape(id)}"]`, R.pin).forEach(m => { m.className = markClass(a); });
  }
  function sendFromPanel(text) {
    const q = $('#a-q');
    const question = (text || (q ? q.value : '')).trim();
    if (!question) { q && q.focus(); return; }
    const th = $('#thread');
    let a = th && th.dataset.ann ? LIB.ann[th.dataset.ann] : null;
    if (!a && R.tab === 'ask') a = paperAnn(true);
    if (!a) return;
    ask(a, question, ($('#a-model') || {}).value || AI.model || 'default');
  }

  /* ---------------- Claude ---------------- */
  function sectionOf(a) {
    if (R.mode === 'pdf') return null;
    let el = null;
    if (a.kind === 'figure') el = document.getElementById(a.fig);
    else el = R.pin.querySelector(`mark[data-ann="${CSS.escape(a.id)}"]`);
    const sec = el && (el.closest('section.ltx_subsection') || el.closest('section.ltx_section') || el.closest('section'));
    if (!sec) return null;
    const h = sec.querySelector('h2, h3, h4');
    return { heading: h ? h.textContent.replace(/\s+/g, ' ').trim() : '', text: textWithMath(sec).slice(0, 16000) };
  }
  async function ask(a, question, model) {
    if (!AI.token) { toast('Sign in to Claude in Settings first'); return; }
    a.thread = a.thread || [];
    const history = a.thread.filter(m => m.status !== 'error' && m.text).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
    a.thread.push({ role: 'user', text: question, t: now() });
    const msg = { role: 'ai', text: '', status: 'running', model, t: now(), job: '' };
    a.thread.push(msg);
    a.updated = now();
    libChanged('ann');
    repaintMarks(a.id);
    renderPanel();
    scrollThread();
    const s = snapshotOf(R.id) || { title: R.id, auth: '' };
    const payload = {
      paper: { id: R.id, title: s.title, authors: R.abs ? R.abs[1].join(', ') : s.auth, abstract: R.abs ? R.abs[0] : '' },
      outline: R.outline.map(o => (o.level === 3 ? '  - ' : '- ') + o.text).join('\n'),
      kind: a.kind, question, model, history, note: a.note || '',
    };
    try {
      if (a.kind === 'text') {
        payload.selection = a.quote;
        if (R.mode === 'pdf' && a.page) payload.section = { heading: `Pages ${Math.max(1, a.page - 1)}–${a.page + 1}`, text: (await pdfText(Math.max(1, a.page - 1), a.page + 1)).slice(0, 16000) };
        else payload.section = sectionOf(a);
      } else if (a.kind === 'figure') {
        payload.caption = a.quote; payload.image = a.image || ''; payload.section = sectionOf(a);
      } else {
        payload.full_text = R.mode === 'pdf' ? await pdfText(1, R.pdf.numPages) : textWithMath(R.pin);
      }
      const r = await aiFetch('/api/ask', { method: 'POST', body: JSON.stringify(payload) });
      msg.job = r.job;
      persist();
      poll(a.id, a.thread.length - 1);
    } catch (e) {
      msg.status = 'error'; msg.text = '[' + (e.message || 'Could not reach the Claude service') + ']';
      a.updated = now(); libChanged('ann'); updateThread(a.id);
    }
  }
  async function poll(annId, mi) {
    const key = annId + ':' + mi;
    if (polling.has(key)) return;
    polling.add(key);
    try {
      for (let n = 0; n < 1200; n++) {
        const a = LIB.ann[annId]; const m = a && a.thread && a.thread[mi];
        if (!m || m.status !== 'running' || !m.job) break;
        let j;
        try { j = await aiFetch('/api/jobs/' + encodeURIComponent(m.job)); }
        catch (e) { if (/Unknown job|404/.test(e.message)) { m.status = 'error'; m.text = (m.text || '') + '\n\n[The answer was lost on the server.]'; a.updated = now(); libChanged('ann'); updateThread(annId); break; } await new Promise(r => setTimeout(r, 4000)); continue; }
        const changed = j.text !== m.text || j.status !== m.status || j.queue !== m.queue;
        m.text = j.text; m.queue = j.queue || 0;
        if (j.status !== 'running') { m.status = j.status === 'done' ? 'done' : 'error'; delete m.queue; a.updated = now(); libChanged('ann'); updateThread(annId); break; }
        if (changed) updateThread(annId, mi);
        await new Promise(r => setTimeout(r, document.visibilityState === 'visible' ? 900 : 5000));
      }
    } finally { polling.delete(key); }
  }
  function updateThread(annId, mi) {
    const th = $('#thread');
    if (!R || !th || th.dataset.ann !== annId) return;
    const a = LIB.ann[annId];
    if (mi != null) {
      const el = th.querySelector(`[data-mi="${mi}"]`);
      if (el) { const atBottom = isNearBottom(); el.outerHTML = msgHtml(a.thread[mi], mi); if (atBottom) scrollThread(); return; }
    }
    renderPanel(); scrollThread();
  }
  function isNearBottom() { const b = $('#pbody'); if (!b) return false; if (matchMedia('(min-width: 1201px)').matches && b.scrollHeight <= b.clientHeight + 4) return true; return b.scrollHeight - b.scrollTop - b.clientHeight < 80; }
  function scrollThread() {
    const b = $('#pbody'), th = $('#thread'); if (!b || !th) return;
    const last = th.lastElementChild; if (!last) return;
    // scroll only the panel, never the page
    const target = b.scrollTop + last.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom + 120;
    if (target > b.scrollTop) b.scrollTo({ top: target, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }
  function resumeJobs() {
    for (const a of live(LIB.ann)) (a.thread || []).forEach((m, i) => { if (m.status === 'running' && m.job) poll(a.id, i); });
  }

  /* ---------------- clicks ---------------- */
  document.addEventListener('click', async e => {
    if (!R) return;
    const t = e.target;
    const rb = t.closest('[data-r]');
    if (rb) {
      const act = rb.dataset.r;
      if (act === 'back') go(window.BACK || '#/home');
      else if (act === 'save') { toggleSave(R.id); updateTopButtons(); if (R.tab === 'paper') renderPanel(); }
      else if (act === 'done') { const st = readState(R.id); touchRead(R.id, { done: st.cls !== 'read', frac: st.cls !== 'read' ? 1 : Math.min(0.9, LIB.reads[R.id].frac || 0) }); persist(); updateTopButtons(); toast(st.cls !== 'read' ? 'Marked as read' : 'Marked as not finished'); if (R.tab === 'paper') renderPanel(); }
      else if (act === 'panel') openPanel();
      return;
    }
    const tb = t.closest('#rseg [data-tab]');
    if (tb) { if (tb.dataset.tab === 'notes' && R.tab === 'notes') R.cur = null; setTab(tb.dataset.tab); return; }
    if (!t.closest('#rpanel')) return;
    const oa = t.closest('[data-open-ann]');
    if (oa) { e.preventDefault(); const id = oa.dataset.openAnn; R.cur = id; setTab(LIB.ann[id] && LIB.ann[id].kind === 'paper' ? 'ask' : 'notes'); focusAnn(id, true); if (isPhone()) setTimeout(openPanel, 500); return; }
    const pc = t.closest('[data-pcat]');
    if (pc) { const c = pc.dataset.pcat, p = ensureSaved(R.id), has = (p.cats || []).includes(c); setPaper(R.id, { cats: has ? p.cats.filter(x => x !== c) : [...(p.cats || []), c] }); updateTopButtons(); renderPanel(); return; }
    const pf = t.closest('[data-pflag]');
    if (pf) { const f = pf.dataset.pflag, p = ensureSaved(R.id), has = (p.flags || []).includes(f); setPaper(R.id, { flags: has ? p.flags.filter(x => x !== f) : [...(p.flags || []), f] }); updateTopButtons(); renderPanel(); return; }
    const fl = t.closest('[data-flt]');
    if (fl) { R.filter = fl.dataset.flt; renderPanel(); return; }
    const col = t.closest('[data-col]');
    if (col && R.cur) { const a = LIB.ann[R.cur]; a.color = col.dataset.col; a.updated = now(); libChanged('ann'); repaintMarks(a.id); renderPanel(); return; }
    const qk = t.closest('[data-quick]');
    if (qk) { sendFromPanel(qk.dataset.quick); return; }
    const cm = t.closest('[data-copymsg]');
    if (cm) { const th = $('#thread'); const a = LIB.ann[th.dataset.ann]; copyText(a.thread[+cm.dataset.copymsg].text, 'Answer copied'); return; }
    const toc = t.closest('[data-toc]');
    if (toc) {
      const o = R.outline[+toc.dataset.toc];
      if (R.mode === 'pdf') { const pg = R.pages.get(o.page); pg && pg.div.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
      else { const el = document.getElementById(o.id); el && el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
      R.userScrolled = true; if (isPhone()) closePanel(); return;
    }
    const pb = t.closest('[data-p]');
    if (!pb) return;
    const act = pb.dataset.p;
    if (act === 'send') sendFromPanel();
    else if (act === 'backlist') { R.cur = null; renderPanel(); }
    else if (act === 'goto') { focusAnn(R.cur, true); if (isPhone()) closePanel(); }
    else if (act === 'bib') copyText(await bibtex(R.id), 'BibTeX copied');
    else if (act === 'newcat') editorModal('cat', null, it => { const p = ensureSaved(R.id); p.cats = [...new Set([...(p.cats || []), it.id])]; p.updated = now(); libChanged('papers'); renderPanel(); updateTopButtons(); });
    else if (act === 'export') { const l = annsOf(R.id); if (!l.length) { toast('No highlights in this paper yet'); return; } download(`${R.id}-notes.md`, annsMarkdown(l), 'text/markdown'); }
    else if (act === 'delann') {
      const a = LIB.ann[R.cur]; if (!a) return;
      const before = JSON.parse(JSON.stringify(a));
      $$(`mark[data-ann="${CSS.escape(a.id)}"]`, R.pin || document).forEach(m => m.classList.add('fading'));
      setTimeout(() => {
        a.deleted = true; a.updated = now(); libChanged('ann'); R.cur = null; paintAll(); renderPanel();
        toast('Highlight deleted', 'Undo', () => { LIB.ann[before.id] = { ...before, deleted: false, updated: now() }; libChanged('ann'); paintAll(); if (R) renderPanel(); });
      }, reduceMotion.matches ? 0 : 280);
    }
  });
  // drag the phone panel down to close
  (() => {
    let y0 = null, dy = 0;
    document.addEventListener('touchstart', e => { const p = e.target.closest && e.target.closest('#rpanel'); if (!p || !p.classList.contains('open')) return; const b = $('#pbody'); if (!e.target.closest('.grab, .seg') && b && b.scrollTop > 0) return; y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
    document.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); const p = $('#rpanel'); if (p && dy > 0) { p.style.transition = 'none'; p.style.transform = `translateY(${dy}px)`; } }, { passive: true });
    document.addEventListener('touchend', () => { if (y0 == null) return; y0 = null; const p = $('#rpanel'); if (!p) return; p.style.transition = ''; p.style.transform = ''; if (dy > 120) closePanel(); });
  })();
  listeners.add(what => {
    if (!R || VIEW.name !== 'read') return;
    if (what === 'sync' || what === 'storage' || what === 'import') { paintAll(); renderPanel(); updateTopButtons(); }
    else if (what === 'cat' || what === 'flag') { if (R.tab === 'paper') renderPanel(); }
    else if (what === 'rows' && indexDone() && R.tab === 'paper' && !R.paperFresh) { R.paperFresh = true; renderPanel(); }
    if (what === 'rows' && !R.titled) { const s = snapshotOf(R.id); if (s) { R.titled = true; setHeader(s.title, `${s.auth} · ${fmtDate(s.ymd)}${s.venue ? ' · ' + s.venue : ''}`); if (R.tab === 'paper') renderPanel(); } }
  });

  window.Reader = { open, close };
  window.addEventListener('DOMContentLoaded', () => setTimeout(resumeJobs, 1500));
})();
