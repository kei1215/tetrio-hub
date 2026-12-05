/* vA: 40 LINES "10 PC assist" (user 2026-12-01: 40Lの項目に10PC補助(英語で)を追加 / butter10PCが見てる位置に置くというもの /
   1PC後のにまとめて表示 / 置きミスをした場合はそこからできるものがある場合は出して / 段数が足らなくなるなら諦める).
   A checkbox in the 40 LINES OPTIONS. While a 40 LINES game is played by the player, every piece of the current perfect clear
   is drawn on the board at once (numbered in order; H = from hold), planned like Butter 40L 10PC (the seeded queue). After a
   placement off the plan (or another hold), a PC is planned again from that board; when none fits in the lines left the assist
   gives up for this game. The planning (pc-assist-core.js, the Butter solver) runs in a Worker. */
(() => {
  'use strict';
  const KEY = 'qp-40l-pc-assist';
  const on = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
  // ---- the checkbox in 40 LINES > OPTIONS ----
  const addBox = () => {
    if (document.getElementById('pcassist_40l')) return;
    const ref = document.getElementById('stride_40l'); if (!ref) return;
    const box = document.createElement('div');
    box.className = 'checkbox' + (on() ? ' checked' : ''); box.id = 'pcassist_40l';
    box.dataset.hover = 'tap'; box.dataset.hit = 'click';
    box.title = 'Show where Butter 10PC would place every piece of the next perfect clear (all at once, numbered; H = hold). After a misdrop it shows a perfect clear from that board if there is one, and gives up when the lines left are not enough.';
    box.textContent = '10 PC assist';
    box.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); const v = !on(); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch {} box.classList.toggle('checked', v); if (!v) hide(); }, true);
    ref.parentNode.insertBefore(box, ref.nextSibling);
  };
  try { window.LocalPCAssist?.stop?.(); } catch {}
  const timers = [setInterval(addBox, 1000)]; addBox();

  // ---- planner worker ----
  let worker = null, workerFail = false, seqNo = 0, lastMsg = null;
  const pending = new Map();
  async function ensureWorker() {
    if (worker || workerFail) return worker;
    try {
      const src = await (await fetch('https://tetrio-hub.pages.dev/bookmarklets/offline-va5.42/engine/pc-assist-core.js')).text();
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      worker.onmessage = (e) => { const m = e.data || {}; const f = pending.get(m.n); pending.delete(m.n); if (f) f(m); };
      worker.onerror = (e) => { console.warn('[10 PC assist]', e.message || e); };
    } catch (error) { workerFail = true; console.warn('[10 PC assist] worker: ' + error.message); }
    return worker;
  }
  // a newer request (a new game, a misdrop) drops the one still being planned: the worker is made again
  const ask = async (msg) => { if (pending.size && worker) { try { worker.terminate(); } catch {} worker = null; for (const f of pending.values()) f({ stale: true }); pending.clear(); }
    const w = await ensureWorker(); if (!w) return { pcs: [] }; const n = ++seqNo; lastMsg = msg; return new Promise((resolve) => { pending.set(n, resolve); w.postMessage({ ...msg, n }); }); };

  // ---- game state ----
  const lower = (p) => String(p?.type || p || '').toLowerCase();
  const holdOf = (st) => { try { const h = window.LocalAIInformation?.holdPiece?.(st.hold); if (h) return lower(h); } catch {} const h = st?.hold; return h ? lower(h.piece || h.type || h) || null : null; };
  function rowsOf(board) { const out = []; for (let r = 0; r < board.length; r++) { const row = board[board.length - 1 - r]; let m = 0; for (let x = 0; x < 10; x++) if (row[x] != null) m |= 1 << x; out.push(m); } while (out.length < 44) out.push(0); return out.slice(0, 44); }
  function seqOf(game) {
    const st = game.ejectState?.()?.game; if (!st) return null;
    let t = Number(st.rng); if (!Array.isArray(st.bag) || !(t > 0)) return null;
    const out = [lower(st.falling?.type || game.state?.falling?.type), ...st.bag.map(lower)];
    const nf = () => { t = 16807 * t % 2147483647; return (t - 1) / 2147483646; };
    while (out.length < 140) { const a = ['z', 'l', 'o', 's', 'i', 'j', 't']; for (let i = a.length - 1; i > 0; i--) { const r = Math.floor(nf() * (i + 1)); [a[i], a[r]] = [a[r], a[i]]; } out.push(...a); }
    return out;
  }
  // started: before the countdown ends the falling piece is a stand-in (an I) and the queue is not the game's yet
  const isTarget = (g) => { const o = g?.options || {}; return !!g && g.isPlaying?.() && g.state?.started === true && o.objective_type === 'lines' && !o.zenith && (!o.bagtype || o.bagtype === '7-bag') && !g._localAIPlayerName && !g._aiEngine && !(window.LocalNative?.replayActive?.()); };
  const linesLeft = (g) => { const o = g.options || {}; const goal = Number(o.objective_count ?? o.objective?.count ?? 40) || 40; return Math.max(0, goal - (Number(g.state?.stats?.lines) || 0)); };

  let S = null; // { game, pcs, pc, start (pieces placed when the PC started), rows0 (board then), hold0, busy, gaveUp, note }
  const FULL = (1 << 10) - 1;
  // the board expected after the first k moves of the PC, and where each of the PC's start rows is now (-1 = cleared)
  function expect(rows0, moves, k) {
    let rows = rows0.slice();
    for (let j = 0; j < k; j++) for (const [x, y] of moves[j].cells) rows[y] |= 1 << x;
    // clear full rows: the rows of the PC's start board that are full now
    const keep = []; const now = new Array(rows0.length).fill(-1); let c = 0;
    for (let y = 0; y < rows.length; y++) if (rows[y] !== FULL) { keep.push(rows[y]); if (y < now.length) now[y] = c; c++; }
    while (keep.length < 44) keep.push(0);
    return { rows: keep.slice(0, 44), map: now };
  }
  // the start board is simulated without clears (cells keep their start rows), so expect() fills rows in place and clears at the end
  function replan(game, why) {
    if (!S || S.busy) return;
    const left = linesLeft(game); const seq = seqOf(game); if (!seq) return;
    const placed = game.state.stats.piecesplaced, rows = rowsOf(game.state.board), hold = holdOf(game.state);
    S.busy = true; S.note = why;
    ask({ rows, seq, hold, linesLeft: left }).then((r) => {
      if (r.pcs && r.pcs.length) S.holdAt = holdsOf(r.pcs, seq, hold);
      if (r.stale || !S || S.game !== game) return; S.busy = false;
      if (!r.pcs || !r.pcs.length) { S.gaveUp = true; S.pcs = null; S.note = 'gave up: no perfect clear fits in the ' + left + ' lines left'; return; }
      S.pcs = r.pcs; S.pc = 0; S.start = placed; S.rows0 = rows; S.map = rows.map((_, y) => y); S.note = /misdrop/.test(why) ? 'misdrop' : '';
      if (game.state.stats.piecesplaced !== placed) S.check = true; // a piece went down while it planned: check it again
    });
  }
  function tick() {
    if (!on()) { if (S) { S = null; hide(); } return; }
    const game = window.OriginalReplay?.game?.();
    if (!isTarget(game)) { if (S) { S = null; hide(); } return; }
    if (!S || S.game !== game) { S = { game, pcs: null, pc: 0, start: 0, rows0: null, busy: false, gaveUp: false, note: 'planning…', lastPlaced: -1 }; }
    const placed = game.state.stats.piecesplaced;
    if (S.gaveUp) { draw(game); return; }
    if (!S.pcs) { if (!S.busy && game.state.falling) replan(game, 'planning…'); draw(game); return; }
    if (placed !== S.lastPlaced || S.check) {
      S.lastPlaced = placed; S.check = false;
      const moves = S.pcs[S.pc], k = placed - S.start, actual = rowsOf(game.state.board);
      let ok = k >= 0 && k <= moves.length;
      if (ok) { const e = expect(S.rows0, moves, k); ok = e.rows.every((m, y) => m === actual[y]); S.map = e.map; }
      if (ok && k === moves.length) { // this PC is done: the next one starts on an empty board
        if (S.pc + 1 < S.pcs.length) { S.pc++; S.start = placed; S.rows0 = new Array(44).fill(0); S.map = S.rows0.map((_, y) => y); }
        else { S.pcs = null; S.note = linesLeft(game) ? 'planning…' : '10 PC!'; if (!linesLeft(game)) S.gaveUp = true; }
      }
      // the hold must also be what the plan has there (another hold shifts the queue for the rest of the plan)
      if (ok && S.pcs) { const want = planHold(S.pcs[S.pc], placed - S.start); if (want !== undefined && want !== holdOf(game.state)) ok = false; }
      if (!ok) { S.pcs = null; replan(game, 'misdrop: planning from here…'); }
    }
    draw(game);
  }
  // the hold piece after k moves of the PC, from the moves (undefined when it can not be told)
  function planHold(moves, k) { if (!S.holdAt) return undefined; return S.holdAt[S.pc]?.[k]; }
  // the hold piece after each move of each PC (the solvers' rule: a hold with an empty hold also takes the next piece)
  function holdsOf(pcs, seq, hold) { let i = 0, hd = hold || null; return pcs.map((moves) => { const out = [hd]; for (const m of moves) { if (m.hold) { if (hd) { hd = seq[i]; i += 1; } else { hd = seq[i]; i += 2; } } else i += 1; out.push(hd); } return out; }); }
  timers.push(setInterval(() => { try { tick(); } catch (e) { lastErr = String(e?.message || e); console.warn('[10 PC assist]', lastErr); } }, 50));
  let lastErr = '';

  // ---- drawing (the same board geometry as the AI preview) ----
  let canvas = null, ctx = null, label = null;
  function hide() { if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height); if (label) label.style.display = 'none'; }
  const COLORS = { z: '#ff5b5b', s: '#7ee36a', l: '#ffa23f', j: '#5b7bff', i: '#4fe0e6', o: '#ffd94f', t: '#c66bff' };
  function draw(game) {
    if (game.state?.pause) { hide(); return; }   // not over the pause menu
    let geom = null; try { geom = window.LocalNative?.previewGeometry?.(game); } catch {}
    if (!geom) { hide(); return; }
    if (!canvas) { canvas = document.createElement('canvas'); canvas.id = 'qp-pc-assist'; canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:10001;pointer-events:none'; document.body.appendChild(canvas); ctx = canvas.getContext('2d'); }
    if (!label) { label = document.createElement('div'); label.style.cssText = 'position:fixed;z-index:10002;pointer-events:none;font:bold 12px system-ui;color:#fff;background:rgba(10,14,22,.85);border:1px solid #7ddce3;border-radius:5px;padding:3px 7px;white-space:nowrap'; document.body.appendChild(label); }
    const dpr = Math.max(1, Math.min(2, devicePixelRatio || 1)), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
    const source = document.querySelector('#pixi canvas') || document.querySelector('canvas:not(#qp-spin-canvas):not(#qp-pc-assist)'), rect = source?.getBoundingClientRect();
    const scale = rect && source?.width ? rect.width / (source.width / dpr) : 1;
    const px = (x, y) => ({ x: (rect?.left || 0) + scale * (geom.a.x + x * (geom.b.x - geom.a.x) + (y - geom.buffer) * (geom.c.x - geom.a.x)), y: (rect?.top || 0) + scale * (geom.a.y + x * (geom.b.y - geom.a.y) + (y - geom.buffer) * (geom.c.y - geom.a.y)) });
    const size = Math.hypot((geom.b.x - geom.a.x) * scale, (geom.b.y - geom.a.y) * scale);
    const BH = game.state.board.length;
    const top = px(0, geom.buffer); label.style.display = 'block'; label.style.left = Math.max(4, top.x) + 'px'; label.style.top = Math.max(4, top.y - 26) + 'px';
    if (!S || !S.pcs) { label.textContent = '10 PC assist: ' + (S?.note || ''); return; }
    const moves = S.pcs[S.pc], k = S.game.state.stats.piecesplaced - S.start, map = S.map || S.rows0.map((_, y) => y);
    label.textContent = '10 PC assist: PC ' + (S.pc + 1) + ' / ' + S.pcs.length + (S.note && /misdrop/.test(S.note) ? ' (from the misdrop)' : '');
    for (let j = moves.length - 1; j >= Math.max(0, k); j--) {
      const m = moves[j], col = COLORS[m.t] || '#fff', next = j === k;
      ctx.globalAlpha = next ? 1 : .75; ctx.lineWidth = next ? 3 : 1.6; ctx.setLineDash(next ? [] : [4, 3]); ctx.strokeStyle = col; ctx.fillStyle = col + (next ? '55' : '22');
      let tagAt = null;
      for (const [x, r] of m.cells) { const cr = map[r]; if (cr == null || cr < 0) continue; const y = BH - 1 - cr; if (y < geom.buffer) continue;
        const a = px(x, y), b = px(x + 1, y), c = px(x + 1, y + 1), d = px(x, y + 1);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill(); ctx.stroke(); if (!tagAt) tagAt = [x, y]; }
      ctx.setLineDash([]);
      if (tagAt) { const p = px(tagAt[0] + .5, tagAt[1] + .5); ctx.font = `bold ${Math.max(9, Math.min(16, size * .6))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = '#101015'; ctx.fillStyle = '#fff'; const tag = (j - k + 1) + (m.hold ? 'H' : ''); ctx.strokeText(tag, p.x, p.y); ctx.fillText(tag, p.x, p.y); }
    }
    ctx.globalAlpha = 1;
  }
  window.LocalPCAssist = { state: () => S, _w: () => worker, debug: () => ({ worker: !!worker, workerFail, pending: pending.size, lastErr, lastMsg }), stop: () => { timers.forEach(clearInterval); try { worker?.terminate(); } catch {} hide(); }, replan: () => { const g = window.OriginalReplay?.game?.(); if (S && g) { S.pcs = null; S.busy = false; replan(g, 'planning…'); } } };
})();
