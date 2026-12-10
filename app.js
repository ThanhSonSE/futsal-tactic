(() => {
  'use strict';

  // ---------- Constants ----------
  const NS = 'http://www.w3.org/2000/svg';
  const W = 200, H = 400; // 1 unit = 0.1 m (futsal pitch 20m x 40m)
  const FONT = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  const TEAM = {
    home: { fill: '#2563eb', gk: '#f59e0b' },
    away: { fill: '#dc2626', gk: '#10b981' },
  };
  const DRAW_COLORS = ['#facc15', '#ffffff', '#0f172a', '#f472b6', '#38bdf8', '#fb923c'];
  // Home team positions (attacking upward, own goal at bottom). Index 0 = goalkeeper.
  const FORMATIONS = {
    '1-2-1 (Kim cương)': [[100, 384], [100, 322], [42, 272], [158, 272], [100, 222]],
    '2-2 (Hình vuông)': [[100, 384], [62, 322], [138, 322], [62, 250], [138, 250]],
    '3-1': [[100, 384], [44, 302], [100, 326], [156, 302], [100, 232]],
    '4-0 (Xoay vòng)': [[100, 384], [30, 284], [76, 304], [124, 304], [170, 284]],
    '1-1-2': [[100, 384], [100, 324], [100, 272], [55, 226], [145, 226]],
    'Phòng ngự lùi sâu': [[100, 386], [70, 345], [130, 345], [55, 300], [145, 300]],
    'Pressing tầm cao': [[100, 360], [100, 250], [45, 190], [155, 190], [100, 150]],
  };
  const HOME = ['h0', 'h1', 'h2', 'h3', 'h4'];
  const AWAY = ['a0', 'a1', 'a2', 'a3', 'a4'];
  const PIECES = [...AWAY, ...HOME, 'ball'];
  const STORE_KEY = 'futsal-board-v1';
  const LIB_KEY = 'futsal-library-v1';

  // ---------- DOM ----------
  const $ = (s) => document.querySelector(s);
  const svg = $('#board'), world = $('#world');
  const lPitch = $('#lPitch'), lDraw = $('#lDraw'), lPrev = $('#lPrev'), lPieces = $('#lPieces');

  // ---------- Helpers ----------
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const r1 = (v) => Math.round(v * 10) / 10;
  const rp = (p) => [r1(p[0]), r1(p[1])];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const norm = (a, b) => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function polyLength(pts) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
    return L;
  }
  // walk back from the end until a point at least minD away is found
  function tailPoint(pts, minD) {
    const end = pts[pts.length - 1];
    for (let i = pts.length - 2; i >= 0; i--) if (dist(pts[i], end) >= minD) return pts[i];
    return pts[0];
  }

  // ---------- State ----------
  function defaultPos() {
    const p = {};
    const f = FORMATIONS['1-2-1 (Kim cương)'];
    f.forEach((q, i) => { p['h' + i] = [q[0], q[1]]; p['a' + i] = [q[0], H - q[1]]; });
    p.ball = [100, 200];
    return p;
  }
  function defaultLabels() {
    const l = {};
    for (let i = 0; i < 5; i++) { l['h' + i] = String(i + 1); l['a' + i] = String(i + 1); }
    return l;
  }
  function defaultState() {
    return { v: 1, labels: defaultLabels(), showAway: true, showBall: true, frames: [{ pos: defaultPos(), draw: [] }], cur: 0 };
  }
  function validState(s) {
    return s && Array.isArray(s.frames) && s.frames.length > 0 && s.frames.every((f) => f.pos && Array.isArray(f.draw));
  }
  function normalize(s) {
    s.labels = Object.assign(defaultLabels(), s.labels || {});
    if (s.showAway === undefined) s.showAway = true;
    if (s.showBall === undefined) s.showBall = true;
    const dp = defaultPos();
    s.frames.forEach((f) => { for (const id of PIECES) if (!Array.isArray(f.pos[id])) f.pos[id] = dp[id]; });
    s.cur = clamp(s.cur | 0, 0, s.frames.length - 1);
    return s;
  }
  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (validState(s)) return normalize(s);
    } catch (e) { /* ignore */ }
    return null;
  }

  let state = loadState() || defaultState();
  const undoStack = [], redoStack = [];
  let tool = 'move';
  let color = localStorage.getItem('futsal-color') || DRAW_COLORS[0];
  let rot = 0; // 0 portrait, 90 landscape
  let playing = false, playToken = 0;
  const active = new Map();
  let lastTap = { id: null, t: 0 };
  const frame = () => state.frames[state.cur];

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* quota */ }
    }, 150);
  }
  function pushUndo() {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
  }
  function mutate(fn) {
    pushUndo();
    fn();
    render();
    save();
  }
  function undo() {
    if (!undoStack.length || playing) return;
    redoStack.push(JSON.stringify(state));
    state = JSON.parse(undoStack.pop());
    render(); save();
  }
  function redo() {
    if (!redoStack.length || playing) return;
    undoStack.push(JSON.stringify(state));
    state = JSON.parse(redoStack.pop());
    render(); save();
  }

  // ---------- Pitch ----------
  function drawPitch() {
    const g = lPitch;
    el('rect', { x: -60, y: -60, width: W + 120, height: H + 120, fill: '#17572e' }, g);
    for (let i = 0; i < 10; i++) el('rect', { x: 0, y: i * 40, width: W, height: 40, fill: i % 2 ? '#2f8a49' : '#2a7f43' }, g);
    const line = { fill: 'none', stroke: '#ffffff', 'stroke-width': 1.4, 'stroke-opacity': 0.92 };
    el('rect', Object.assign({ x: 0, y: 0, width: W, height: H }, line), g);
    el('line', Object.assign({ x1: 0, y1: 200, x2: W, y2: 200 }, line), g);
    el('circle', Object.assign({ cx: 100, cy: 200, r: 30 }, line), g);
    el('circle', { cx: 100, cy: 200, r: 1.8, fill: '#fff' }, g);
    // penalty areas (6 m arcs)
    el('path', Object.assign({ d: 'M24.2 0A60 60 0 0 0 84.2 60H115.8A60 60 0 0 0 175.8 0' }, line), g);
    el('path', Object.assign({ d: 'M24.2 400A60 60 0 0 1 84.2 340H115.8A60 60 0 0 1 175.8 400' }, line), g);
    // penalty spots 6 m & 10 m
    for (const y of [60, 100, 340, 300]) el('circle', { cx: 100, cy: y, r: 1.5, fill: '#fff' }, g);
    // corner arcs
    el('path', Object.assign({ d: 'M0 2.5A2.5 2.5 0 0 0 2.5 0M197.5 0A2.5 2.5 0 0 0 200 2.5M0 397.5A2.5 2.5 0 0 1 2.5 400M197.5 400A2.5 2.5 0 0 1 200 397.5' }, line), g);
    // substitution zone marks
    el('path', Object.assign({ d: 'M0 150h-4M0 250h-4M0 145v10M0 245v10' }, line), g);
    // goals
    for (const top of [true, false]) {
      const y = top ? -20 : 400;
      el('rect', { x: 85, y, width: 30, height: 20, fill: 'rgba(255,255,255,0.12)' }, g);
      let net = '';
      for (let x = 90; x < 115; x += 5) net += `M${x} ${y}v20`;
      for (let yy = y + 5; yy < y + 20; yy += 5) net += `M85 ${yy}h30`;
      el('path', { d: net, stroke: '#ffffff', 'stroke-opacity': 0.35, 'stroke-width': 0.6, fill: 'none' }, g);
      el('path', { d: top ? 'M85 0V-20H115V0' : 'M85 400V420H115V400', fill: 'none', stroke: '#fff', 'stroke-width': 2 }, g);
    }
  }

  // ---------- Pieces ----------
  const pieceEls = {};
  function buildPieces() {
    for (const id of PIECES) {
      const g = el('g', { class: 'piece', 'data-id': id }, lPieces);
      if (id === 'ball') {
        el('circle', { r: 13, fill: 'transparent' }, g);
        el('circle', { r: 5, cy: 0.8, fill: 'rgba(0,0,0,0.35)' }, g);
        el('circle', { r: 5, fill: '#ffffff', stroke: '#111827', 'stroke-width': 1 }, g);
        el('path', { d: 'M0-2.3L2.2-0.7 1.35 1.9H-1.35L-2.2-0.7Z', fill: '#111827' }, g);
      } else {
        const team = id[0] === 'h' ? 'home' : 'away';
        const gk = id[1] === '0';
        el('circle', { r: 17, fill: 'transparent' }, g);
        el('circle', { r: 9.5, cy: 1.3, fill: 'rgba(0,0,0,0.3)' }, g);
        el('circle', { r: 9.5, fill: gk ? TEAM[team].gk : TEAM[team].fill, stroke: '#ffffff', 'stroke-width': 1.6 }, g);
        el('text', { 'text-anchor': 'middle', dy: '0.35em', fill: '#ffffff', 'font-size': 9, 'font-weight': 700, 'font-family': FONT }, g);
      }
      pieceEls[id] = g;
    }
  }
  function visible(id) {
    if (id === 'ball') return state.showBall;
    return id[0] !== 'a' || state.showAway;
  }
  function placePiece(id, q) {
    pieceEls[id].setAttribute('transform', `translate(${q[0]} ${q[1]})`);
  }
  function renderPieces(pos) {
    for (const id of PIECES) {
      const g = pieceEls[id];
      placePiece(id, pos[id]);
      g.setAttribute('display', visible(id) ? 'inline' : 'none');
      const t = g.querySelector('text');
      if (t) {
        const label = state.labels[id] || '';
        t.textContent = label;
        t.setAttribute('font-size', label.length <= 2 ? 9 : label.length === 3 ? 7 : 5.6);
        t.setAttribute('transform', rot ? `rotate(${-rot})` : '');
      }
    }
  }

  // ---------- Drawings ----------
  function arrowHead(tip, u, c, parent, size = 8) {
    const n = [-u[1], u[0]];
    const b = [tip[0] - u[0] * size, tip[1] - u[1] * size];
    const w = size * 0.55;
    el('polygon', {
      points: `${tip[0]},${tip[1]} ${b[0] + n[0] * w},${b[1] + n[1] * w} ${b[0] - n[0] * w},${b[1] - n[1] * w}`,
      fill: c,
    }, parent);
  }
  function smoothPath(pts) {
    if (pts.length < 3) return `M${pts.map((p) => p.join(' ')).join('L')}`;
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
      d += `Q${pts[i][0]} ${pts[i][1]} ${r1(m[0])} ${r1(m[1])}`;
    }
    const l = pts[pts.length - 1];
    return d + `L${l[0]} ${l[1]}`;
  }
  function drawShape(d, parent, i) {
    const g = el('g', i != null ? { 'data-i': i } : null, parent);
    const c = d.c;
    if (d.t === 'zone') {
      const [a, b] = d.p;
      const attrs = {
        cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2,
        rx: Math.abs(a[0] - b[0]) / 2, ry: Math.abs(a[1] - b[1]) / 2,
      };
      el('ellipse', Object.assign({ fill: c, 'fill-opacity': 0.22, stroke: c, 'stroke-width': 1.6, 'stroke-dasharray': '5 3' }, attrs), g);
      return g;
    }
    const pts = d.p;
    if (pts.length < 2) return g;
    const tip = pts[pts.length - 1];
    const u = norm(tailPoint(pts, 8), tip);
    const head = 8;
    const base = [tip[0] - u[0] * head * 0.6, tip[1] - u[1] * head * 0.6];
    let pd;
    if (d.t === 'curve') {
      const body = pts.filter((p, k) => k === 0 || dist(p, tip) > head * 0.6);
      body.push(base);
      pd = smoothPath(body);
    } else if (d.t === 'drib') {
      const s = pts[0];
      const uu = norm(s, base), n = [-uu[1], uu[0]];
      const len = dist(s, base);
      const waveLen = Math.max(0, len - 7);
      const cycles = Math.max(1, Math.round(waveLen / 10));
      const wl = waveLen / cycles;
      pd = `M${s[0]} ${s[1]}`;
      if (waveLen > 4) {
        for (let k = 1; k <= waveLen; k += 1) {
          const off = 3 * Math.sin((2 * Math.PI * k) / wl);
          pd += `L${r1(s[0] + uu[0] * k + n[0] * off)} ${r1(s[1] + uu[1] * k + n[1] * off)}`;
        }
      }
      pd += `L${r1(base[0])} ${r1(base[1])}`;
    } else {
      pd = `M${pts[0][0]} ${pts[0][1]}L${r1(base[0])} ${r1(base[1])}`;
    }
    el('path', {
      d: pd, fill: 'none', stroke: c, 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'stroke-dasharray': d.t === 'pass' ? '6 4.5' : null,
    }, g);
    arrowHead(tip, u, c, g, head);
    if (i != null) el('path', { d: pd, fill: 'none', stroke: 'transparent', 'stroke-width': 16 }, g);
    return g;
  }
  function renderDrawings(list) {
    lDraw.textContent = '';
    list.forEach((d, i) => drawShape(d, lDraw, i));
  }
  function renderPreview(d) {
    lPrev.textContent = '';
    if (d.t === 'zone' || d.p.length >= 2) drawShape(d, lPrev, null);
  }

  // ---------- Render / UI ----------
  function render() {
    const f = frame();
    renderPieces(f.pos);
    renderDrawings(f.draw);
    updateUI();
  }
  function updateUI() {
    $('#stepLabel').textContent = `Bước ${state.cur + 1}/${state.frames.length}`;
    $('#prevBtn').disabled = playing || state.cur === 0;
    $('#nextBtn').disabled = playing || state.cur >= state.frames.length - 1;
    $('#addBtn').disabled = playing;
    $('#undoBtn').disabled = playing || !undoStack.length;
    $('#redoBtn').disabled = playing || !redoStack.length;
    $('#menuBtn').disabled = playing;
    const pb = $('#playBtn');
    pb.classList.toggle('playing', playing);
    $('#playIcon').innerHTML = playing
      ? '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'
      : '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>';
    document.querySelectorAll('.tool[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
    $('#colorDot').style.background = color;
    $('#awayBtn').textContent = state.showAway ? '👁️ Ẩn đội khách' : '👁️ Hiện đội khách';
    $('#ballBtn').textContent = state.showBall ? '⚽ Ẩn bóng' : '⚽ Hiện bóng';
  }

  let toastTimer = 0;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- Orientation ----------
  function applyOrientation() {
    const stage = $('#stage');
    const landscape = stage.clientWidth > stage.clientHeight * 1.15;
    rot = landscape ? 90 : 0;
    if (landscape) {
      svg.setAttribute('viewBox', '-24 -14 448 228');
      world.setAttribute('transform', `translate(${H} 0) rotate(90)`);
    } else {
      svg.setAttribute('viewBox', '-14 -24 228 448');
      world.removeAttribute('transform');
    }
    renderPieces(playing ? currentAnimPos || frame().pos : frame().pos);
  }

  // ---------- Pointer interaction ----------
  function toWorld(e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(world.getScreenCTM().inverse());
    return [p.x, p.y];
  }
  function nearestPiece(p, maxD, exclude, allowBall) {
    let best = null, bd = maxD;
    for (const id of PIECES) {
      if (!visible(id) || id === exclude || (id === 'ball' && !allowBall)) continue;
      const d = dist(p, frame().pos[id]);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  function onDown(e) {
    if (playing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    closeColors();
    const p = toWorld(e);
    if (tool === 'move') {
      const g = e.target.closest && e.target.closest('.piece');
      if (!g) return;
      const id = g.dataset.id;
      const q = frame().pos[id];
      active.set(e.pointerId, { k: 'drag', id, off: [q[0] - p[0], q[1] - p[1]], start: p, moved: false });
      lPieces.appendChild(g);
    } else if (tool === 'erase') {
      const a = { k: 'erase', pushed: false };
      active.set(e.pointerId, a);
      eraseAt(e, a);
    } else {
      for (const a of active.values()) if (a.k === 'draw') return; // one stroke at a time
      let from = null, s = rp(p);
      if (tool !== 'zone') {
        from = nearestPiece(p, 15, null, false) || nearestPiece(p, 10, null, true);
        if (from) s = [...frame().pos[from]];
      }
      const d = { t: tool, c: color, p: tool === 'curve' ? [s] : [s, s] };
      if (from) d.from = from;
      active.set(e.pointerId, { k: 'draw', d });
    }
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }

  function onMove(e) {
    const a = active.get(e.pointerId);
    if (!a) return;
    const p = toWorld(e);
    if (a.k === 'drag') {
      if (!a.moved) {
        if (dist(p, a.start) < 2) return;
        a.moved = true;
        pushUndo();
      }
      const q = [clamp(r1(p[0] + a.off[0]), -10, W + 10), clamp(r1(p[1] + a.off[1]), -18, H + 18)];
      frame().pos[a.id] = q;
      placePiece(a.id, q);
    } else if (a.k === 'erase') {
      eraseAt(e, a);
    } else if (a.k === 'draw') {
      const pts = a.d.p;
      if (a.d.t === 'curve') {
        if (dist(p, pts[pts.length - 1]) >= 3) pts.push(rp(p));
      } else {
        pts[1] = rp(p);
      }
      renderPreview(a.d);
    }
  }

  function onUp(e) {
    const a = active.get(e.pointerId);
    if (!a) return;
    active.delete(e.pointerId);
    if (a.k === 'drag') {
      lPieces.appendChild(pieceEls.ball);
      if (a.moved) { save(); updateUI(); return; }
      if (e.type !== 'pointerup' || a.id === 'ball') return;
      const now = Date.now();
      if (lastTap.id === a.id && now - lastTap.t < 400) {
        lastTap = { id: null, t: 0 };
        renamePiece(a.id);
      } else {
        lastTap = { id: a.id, t: now };
      }
    } else if (a.k === 'erase') {
      if (a.pushed) { save(); updateUI(); }
    } else if (a.k === 'draw') {
      lPrev.textContent = '';
      if (e.type !== 'pointerup') return;
      const d = finalizeDraw(a.d);
      if (!d) return;
      mutate(() => frame().draw.push(d));
    }
  }

  function eraseAt(e, a) {
    const t = document.elementFromPoint(e.clientX, e.clientY);
    const h = t && t.closest && t.closest('[data-i]');
    if (!h || !lDraw.contains(h)) return;
    if (!a.pushed) { pushUndo(); a.pushed = true; }
    frame().draw.splice(+h.dataset.i, 1);
    renderDrawings(frame().draw);
  }

  function finalizeDraw(d) {
    const pts = d.p;
    if (d.t === 'zone') {
      const [a, b] = pts;
      return Math.abs(a[0] - b[0]) < 8 || Math.abs(a[1] - b[1]) < 8 ? null : d;
    }
    if (pts.length < 2 || polyLength(pts) < 12) return null;
    // Arrow ending on a player: stop at the edge of that player
    const end = pts[pts.length - 1];
    const tgt = nearestPiece(end, 14, d.from, false);
    if (tgt) {
      const c = frame().pos[tgt];
      const back = d.t === 'curve' ? tailPoint(pts, 12) : pts[0];
      const u = norm(back, c);
      const ne = rp([c[0] - u[0] * 12, c[1] - u[1] * 12]);
      if (dist(ne, pts[0]) < 8) return null;
      pts[pts.length - 1] = ne;
      d.to = tgt;
    }
    return d;
  }

  function renamePiece(id) {
    const cur = state.labels[id] || '';
    const team = id[0] === 'h' ? 'đội nhà' : 'đội khách';
    const v = window.prompt(`Số áo / tên ngắn (tối đa 4 ký tự) – ${team}:`, cur);
    if (v == null) return;
    const val = v.trim().slice(0, 4);
    mutate(() => { state.labels[id] = val; });
  }

  // ---------- Steps ----------
  // Next step positions: players/ball follow the arrows drawn in this step
  function nextPositions(f) {
    const pos = clone(f.pos);
    for (const d of f.draw) {
      if (d.t === 'zone') continue;
      const end = d.p[d.p.length - 1];
      if (d.t === 'pass') { pos.ball = [...end]; continue; }
      if (!d.from) continue;
      if (d.from === 'ball') { pos.ball = [...end]; continue; }
      pos[d.from] = [...end];
      if (d.t === 'drib') {
        const u = norm(tailPoint(d.p, 8), end);
        pos.ball = rp([end[0] + u[0] * 11, end[1] + u[1] * 11]);
      }
    }
    return pos;
  }
  function addStep() {
    if (playing) return;
    const f = frame();
    const hadArrows = f.draw.some((d) => d.t !== 'zone' && (d.from || d.t === 'pass'));
    mutate(() => {
      state.frames.splice(state.cur + 1, 0, { pos: nextPositions(f), draw: [] });
      state.cur++;
    });
    toast(hadArrows ? `Đã tạo bước ${state.cur + 1} – cầu thủ đã chạy theo mũi tên` : `Đã tạo bước ${state.cur + 1}`);
  }
  function goStep(delta) {
    if (playing) return;
    const n = clamp(state.cur + delta, 0, state.frames.length - 1);
    if (n === state.cur) return;
    state.cur = n;
    render(); save();
  }

  // ---------- Playback ----------
  let currentAnimPos = null;
  function pathFn(pts) {
    const seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); seg.push(l); total += l; }
    return (k) => {
      if (total === 0) return pts[pts.length - 1];
      let d = k * total;
      for (let i = 0; i < seg.length; i++) {
        if (d <= seg[i] || i === seg.length - 1) {
          const t = seg[i] ? Math.min(1, d / seg[i]) : 1;
          const a = pts[i], b = pts[i + 1];
          return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        }
        d -= seg[i];
      }
      return pts[pts.length - 1];
    };
  }
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function animateStep(fa, fb, ms, tok) {
    const paths = {};
    for (const id of PIECES) {
      const a = fa.pos[id], b = fb.pos[id];
      let pts = [a, b];
      const arrow = fa.draw.find((d) => d.from === id && d.t === 'curve' && dist(d.p[d.p.length - 1], b) < 2);
      if (arrow) pts = [a, ...arrow.p.slice(1)];
      paths[id] = pathFn(pts);
    }
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now) => {
        if (tok !== playToken) return resolve(false);
        const t = Math.min(1, (now - t0) / ms);
        const k = ease(t);
        const pos = {};
        for (const id of PIECES) pos[id] = paths[id](k);
        currentAnimPos = pos;
        renderPieces(pos);
        if (t < 1) requestAnimationFrame(step); else resolve(true);
      };
      requestAnimationFrame(step);
    });
  }

  async function play() {
    if (playing) { stopPlay(); return; }
    if (state.frames.length < 2) {
      toast('Cần ít nhất 2 bước. Vẽ mũi tên rồi bấm + để thêm bước.', 3000);
      return;
    }
    closeColors();
    playing = true;
    const tok = ++playToken;
    updateUI();
    const fr = state.frames;
    for (let i = 0; i < fr.length - 1; i++) {
      $('#stepLabel').textContent = `Bước ${i + 1}/${fr.length}`;
      renderPieces(fr[i].pos);
      renderDrawings(fr[i].draw);
      await wait(i === 0 ? 500 : 350);
      if (tok !== playToken) return;
      const ok = await animateStep(fr[i], fr[i + 1], 1200, tok);
      if (!ok) return;
    }
    await wait(250);
    if (tok !== playToken) return;
    state.cur = fr.length - 1;
    playing = false;
    currentAnimPos = null;
    render(); save();
  }
  function stopPlay() {
    playToken++;
    playing = false;
    currentAnimPos = null;
    render();
  }

  // ---------- Formations ----------
  function applyFormation(team, name) {
    const f = FORMATIONS[name];
    mutate(() => {
      f.forEach((q, i) => {
        frame().pos[(team === 'home' ? 'h' : 'a') + i] = team === 'home' ? [q[0], q[1]] : [q[0], H - q[1]];
      });
      if (team === 'away') state.showAway = true;
    });
    closeSheet();
    toast(`Đội ${team === 'home' ? 'nhà' : 'khách'}: ${name}`);
  }
  function buildFormationChips() {
    for (const team of ['home', 'away']) {
      const box = $(team === 'home' ? '#fHome' : '#fAway');
      for (const name of Object.keys(FORMATIONS)) {
        const b = document.createElement('button');
        b.className = 'chip';
        b.textContent = name;
        b.onclick = () => applyFormation(team, name);
        box.appendChild(b);
      }
    }
  }

  // ---------- Library (saved tactics) ----------
  function getLib() {
    try { return JSON.parse(localStorage.getItem(LIB_KEY)) || []; } catch (e) { return []; }
  }
  function setLib(lib) { localStorage.setItem(LIB_KEY, JSON.stringify(lib)); }
  function renderLib() {
    const box = $('#lib');
    box.textContent = '';
    const lib = getLib();
    lib.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'lib-item';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = item.name;
      const small = document.createElement('small');
      small.textContent = `${item.state.frames.length} bước · ${new Date(item.date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`;
      name.appendChild(small);
      const open = document.createElement('button');
      open.textContent = 'Mở';
      open.onclick = () => {
        mutate(() => { state = normalize(clone(item.state)); state.cur = 0; });
        closeSheet();
        toast(`Đã mở “${item.name}”`);
      };
      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = 'Xoá';
      del.onclick = () => {
        if (!confirm(`Xoá chiến thuật “${item.name}”?`)) return;
        const l = getLib(); l.splice(i, 1); setLib(l); renderLib();
      };
      row.append(name, open, del);
      box.appendChild(row);
    });
  }
  function saveToLib() {
    const name = prompt('Tên chiến thuật:', `Chiến thuật ${getLib().length + 1}`);
    if (!name || !name.trim()) return;
    const lib = getLib();
    const n = name.trim().slice(0, 60);
    const idx = lib.findIndex((x) => x.name === n);
    const item = { name: n, date: Date.now(), state: clone(state) };
    if (idx >= 0) {
      if (!confirm(`Đã có “${n}”. Ghi đè?`)) return;
      lib[idx] = item;
    } else lib.unshift(item);
    try { setLib(lib); } catch (e) { toast('Bộ nhớ đầy, hãy xoá bớt chiến thuật cũ'); return; }
    renderLib();
    toast(`Đã lưu “${n}”`);
  }

  // ---------- Share link ----------
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function shareLink() {
    const s = clone(state);
    s.cur = 0;
    const url = `${location.origin}${location.pathname}#t=${b64urlEncode(JSON.stringify(s))}`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Chiến thuật sân 5', url }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã sao chép link – dán vào Zalo/Messenger để gửi');
    } catch (e) {
      prompt('Sao chép link này:', url);
    }
  }
  function loadFromHash() {
    const m = location.hash.match(/^#t=([\w-]+)/);
    if (!m) return;
    try {
      const s = JSON.parse(b64urlDecode(m[1]));
      if (!validState(s)) throw new Error('bad');
      pushUndo();
      state = normalize(s);
      toast('Đã mở chiến thuật được chia sẻ', 2600);
    } catch (e) {
      toast('Link chiến thuật không hợp lệ');
    }
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ---------- Export PNG ----------
  async function exportPng() {
    try {
      const vb = svg.viewBox.baseVal;
      const scale = 5;
      const c = svg.cloneNode(true);
      c.setAttribute('width', vb.width * scale);
      c.setAttribute('height', vb.height * scale);
      c.removeAttribute('style');
      const xml = new XMLSerializer().serializeToString(c);
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = vb.width * scale;
      canvas.height = vb.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#17572e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      const fname = `chien-thuat-buoc-${state.cur + 1}.png`;
      const file = new File([blob], fname, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Chiến thuật sân 5' }); return; }
        catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Đã tải ảnh xuống');
    } catch (e) {
      console.error(e);
      toast('Không xuất được ảnh trên trình duyệt này');
    }
  }

  // ---------- Sheet / colours ----------
  function openSheet() { if (playing) return; closeColors(); renderLib(); updateUI(); $('#sheet').classList.add('open'); }
  function closeSheet() { $('#sheet').classList.remove('open'); }
  function buildColors() {
    const box = $('#colors');
    for (const c of DRAW_COLORS) {
      const b = document.createElement('button');
      b.className = 'sw';
      b.style.background = c;
      b.dataset.c = c;
      b.onclick = () => {
        color = c;
        localStorage.setItem('futsal-color', c);
        if (tool === 'move' || tool === 'erase') tool = 'run';
        closeColors();
        updateUI();
      };
      box.appendChild(b);
    }
  }
  function toggleColors() {
    const box = $('#colors');
    box.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    box.classList.toggle('open');
  }
  function closeColors() { $('#colors').classList.remove('open'); }

  const TOOL_HINTS = {
    move: 'Kéo cầu thủ hoặc bóng để di chuyển',
    run: 'Chạy: kéo từ cầu thủ tới vị trí mới',
    pass: 'Chuyền: kéo từ cầu thủ tới người nhận',
    drib: 'Rê bóng: kéo từ cầu thủ cầm bóng',
    curve: 'Vẽ đường cong tự do có mũi tên',
    zone: 'Kéo để khoanh vùng',
    erase: 'Chạm hoặc vuốt qua nét vẽ để xoá',
  };

  // ---------- Wire up ----------
  function init() {
    drawPitch();
    buildPieces();
    buildFormationChips();
    buildColors();
    loadFromHash();

    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    svg.addEventListener('lostpointercapture', onUp);
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    // iOS: block page gestures
    document.addEventListener('gesturestart', (e) => e.preventDefault());

    document.querySelectorAll('.tool[data-tool]').forEach((b) => {
      b.onclick = () => {
        if (playing) return;
        tool = b.dataset.tool;
        closeColors();
        updateUI();
        toast(TOOL_HINTS[tool], 1600);
      };
    });
    $('#colorBtn').onclick = toggleColors;
    $('#undoBtn').onclick = undo;
    $('#redoBtn').onclick = redo;
    $('#prevBtn').onclick = () => goStep(-1);
    $('#nextBtn').onclick = () => goStep(1);
    $('#addBtn').onclick = addStep;
    $('#playBtn').onclick = play;
    $('#menuBtn').onclick = openSheet;

    $('#sheet').addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b) return;
      switch (b.dataset.action) {
        case 'close': closeSheet(); break;
        case 'toggleAway': mutate(() => { state.showAway = !state.showAway; }); break;
        case 'toggleBall': mutate(() => { state.showBall = !state.showBall; }); break;
        case 'clearDraw':
          if (!frame().draw.length) { toast('Bước này chưa có nét vẽ'); break; }
          mutate(() => { frame().draw = []; }); closeSheet(); toast('Đã xoá nét vẽ (bấm ↶ để hoàn tác)'); break;
        case 'delStep':
          if (state.frames.length < 2) { toast('Chỉ còn 1 bước, không thể xoá'); break; }
          mutate(() => { state.frames.splice(state.cur, 1); state.cur = Math.min(state.cur, state.frames.length - 1); });
          closeSheet(); toast('Đã xoá bước'); break;
        case 'save': saveToLib(); break;
        case 'shareLink': shareLink(); break;
        case 'exportPng': closeSheet(); exportPng(); break;
        case 'reset':
          if (!confirm('Đặt lại toàn bộ bảng? (có thể hoàn tác)')) break;
          mutate(() => { state = defaultState(); }); closeSheet(); break;
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (e.key === 'Escape') { closeSheet(); closeColors(); }
      else if (e.key === ' ' && !$('#sheet').classList.contains('open')) { e.preventDefault(); play(); }
    });

    new ResizeObserver(applyOrientation).observe($('#stage'));
    applyOrientation();
    render();

    if (!localStorage.getItem('futsal-seen')) {
      localStorage.setItem('futsal-seen', '1');
      setTimeout(() => toast('Kéo cầu thủ để di chuyển · Chạm đúp để đổi số áo · ☰ để chọn đội hình', 4500), 400);
    }

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  init();
})();
