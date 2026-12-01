/* vA: outside AI engines and the "外部AI対戦" entrance.
   The patch carries NO outside AI. The player loads one from files on their own
   computer (a package: one .js that registers the engine, plus its data files such
   as .wasm). Packages are kept in IndexedDB and loaded again on the next start.

   Package contract (the .js runs as a page script):
     LocalExternalAI.register({
       id: 'cc2', label: 'Cold Clear 2 S2',
       async create(files, {strength}) -> bot   // files: {name: ArrayBuffer}
     });
     bot.begin(input) -> job                      // one search; a new begin drops the old one
       input: {board: 40 rows (row 0 = bottom, cell null | 'G'), current, hold, queue (≤13),
               b2b, combo, incoming: [rows...]}   // pieces lower case
     job.step(ms) -> done (search about ms), job.stop() (finish now), job.result() ->
       {piece, usedHold, cells: [[x, y], ...] (y = 0 bottom)} | null
   bot-ai.js asks LocalExternalAI.planner() for the placement of a game whose _aiEngine
   names a loaded engine; the native sandbox still checks it and plays its exact keys.
   v4.8276 (user: heavy lag, CC2 weak against a player): the package runs in its own Web
   Worker (the app CSP allows blob: workers since v4.8267) and searches there without
   blocking the game; the BOT takes the best move found so far at the PPS clock. A package
   that can not run in a worker falls back to main-thread slices. */
(() => {
 'use strict';
 const DB = 'qp-external-ai', STORE = 'packages';
 const defs = {}, bots = {}, errors = {}, loading = {};
 // v5.19: one engine per board (key id#slot). With one shared worker, the two boards of a CC1-vs-CC1 match overwrote each
 // other's search and one side never got a move.
 const keyOf = (id, slot) => id + '#' + (slot || 0), dropBots = id => { for (const k of Object.keys(bots)) if (k.split('#')[0] === id) { try { bots[k]?.terminate?.(); } catch {} delete bots[k]; } };
 // v4.8283 (user: 強さを 0 にしても全く弱くならない): 「外部AIの強さ」 is a level 0-100 (blank = 100) for
 // every engine. It was a raw package number (nodes / ms) and 0 was thrown away (kept full strength);
 // a smaller search alone hardly weakens CC1 either (Node: APP 0.65 at 3 ms and at 3000 ms).
 // Now: below 50 the package searches at its minimum, and bot-ai.js misplaces pieces on purpose,
 // (1-level)^2 x 35% of pieces (level()).
 const levelKey = id => 'qp-local-ai-ext-level-' + id;
 // Butter has no level (user 2026-11-16: butterにレベル設定はなくしてほしい): always full, the input is locked for it.
 const noLevel = id => /^va-tree/.test(String(id || ''));
 const levelOf = id => { if (noLevel(id)) return 100; try { const raw = localStorage.getItem(levelKey(id)); if (raw === null || raw === '') return 100; const v = Number(raw); return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; } catch { return 100; } };
 // package option (its own unit): 1 = the package's minimum search; null = its default
 // the standard Butter (id va-tree, no player data) has its own 4 levels (2026-11-23, user: BUTTERの通常盤…は強さを選べる
 // ように): EASY / NORMAL / HARD / MAX, the package's search per move (CUSTOM room BUTTER STRENGTH, /set butter <level>,
 // the select below). It goes with every move (input.butter), so a change applies from the next move without
 // making the bot again (CUSTOM / VS AI rooms never call load()). Learned Butters (va-tree-<name>) ignore it.
 const BUTTER_LEVELS = ['easy', 'normal', 'hard', 'max'];
 const butterLevel = () => { try { const v = localStorage.getItem('qp-butter-strength'); return BUTTER_LEVELS.includes(v) ? v : 'max'; } catch { return 'max'; } };
 // v5.21 (user: CCの強さ設定をルーム設定に追加 / MAXは全部13個): one level for Cold Clear 1 / 2 (every outside AI
 // but Butter), set in the CUSTOM room (CC STRENGTH, /set cc) or the select below. A smaller search hardly
 // weakens CC (see above), so the level is the number of next pieces it is given:
 // EASY 1, NORMAL 3, HARD = the pieces on screen (as before), MAX = 13 from the real queue (local only).
 // It goes with every move, so a change applies from the next move without making the bot again.
 const CC_LEVELS = ['easy', 'normal', 'hard', 'max'];
 const ccLevel = () => { try { const v = localStorage.getItem('qp-cc-strength'); return CC_LEVELS.includes(v) ? v : 'hard'; } catch { return 'hard'; } };
 const strength = () => null; // the old 0-100 level (below 50 = minimum search) is replaced by ccLevel()
 const level = game => (game?._aiEngine && defs[game._aiEngine] ? levelOf(game._aiEngine) / 100 : 1);
 const lower = t => String(t || '').toLowerCase();

 // ---- package store (IndexedDB) ----
 const db = () => new Promise((resolve, reject) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'name' }); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
 async function tx(mode, fn) { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s); t.oncomplete = () => resolve(out?.result ?? out); t.onerror = () => reject(t.error); }); }
 const allPackages = () => tx('readonly', s => s.getAll());
 const savePackage = pkg => tx('readwrite', s => s.put(pkg));
 const deletePackage = name => tx('readwrite', s => s.delete(name));

 // Run a package script; register() inside it records the definition.
 let pendingFiles = null, pendingScript = null;
 async function runPackage(pkg) {
  pendingFiles = pkg.files; pendingScript = pkg.script;
  const url = URL.createObjectURL(new Blob([pkg.script], { type: 'text/javascript' }));
  try {
   await new Promise((resolve, reject) => { const tag = document.createElement('script'); tag.src = url; tag.onload = resolve; tag.onerror = () => reject(Error('外部AIのスクリプトを実行できません: ' + pkg.name)); document.head.appendChild(tag); });
  } finally { URL.revokeObjectURL(url); pendingFiles = null; pendingScript = null; }
 }
 const STD_BUTTER = /^va-tree(-v[23]|-40l|-40l-pc|-blitz-pc|-blitz-ws)?$/, stale = new Set();
 function register(def) {
  if (!def || !/^[a-z0-9_-]{1,32}$/.test(String(def.id || '')) || typeof def.create !== 'function') throw Error('外部AIの登録が不正です(id と create が必要)');
  // A def that brings its own files / script (the built-in CC2) keeps them, even when it
  // registers while a stored package is being loaded (pendingFiles belongs to that package).
  // v5.22 (user 2026-11-27: すでに入れている場合強制アプデも起こして欲しい): an installed copy of the standard Butter
  // (va-tree, -v2, -v3; from the easy install) never replaces the built-in one, which is always the newest.
  if (pendingScript && STD_BUTTER.test(def.id) && defs[def.id]?.builtin) return;
  defs[def.id] = { ...def, files: def.files || pendingFiles || {}, script: def.script || pendingScript || null };
  // v5.22 (user 2026-11-28: 自作バターが定期的に固まる): the automatic re-learn of a player's Butter installs the new
  // data between rounds; dropping the running Butter made the next round load it again (worker + warm-up), a stall
  // every round. While that flag is set the running Butter is kept; the new one is used from the next app start or
  // from a match started anew.
  if (window.__qpKeepBots && Object.keys(bots).some(k => k.split('#')[0] === def.id)) { stale.add(def.id); delete errors[def.id]; return; }
  dropBots(def.id); delete errors[def.id];
 }
 // ---- worker host: the package script + files run in a Worker; results come back per slice ----
 const WORKER_SRC = `'use strict';
let defs = {}, bot = null, job = null, cur = 0;
// The next slice is queued with a MessageChannel, not setTimeout: worker timers can be
// throttled (seen: 60 ms of search in 400 ms), a channel message is not.
const tick = new MessageChannel(); let next = null; tick.port1.onmessage = () => { const f = next; next = null; f && f(); };
const later = (f) => { next = f; tick.port2.postMessage(0); };
self.LocalExternalAI = { register(d) { defs[d.id] = d; } };
const post = (n, final) => { let r = null; try { r = job.result(); } catch {} postMessage({ t: 'res', n, r, done: !!(final || job.done), spent: job.spent || 0 }); };
const run = (n) => { if (!job || cur !== n) return; let d = false; try { d = job.step(25); } catch { d = true; }
 post(n, d); if (d) { job = null; return; } later(() => run(n)); };
onmessage = async (e) => { const m = e.data;
 if (m.t === 'load') { try { const u = URL.createObjectURL(new Blob([m.script], { type: 'text/javascript' })); importScripts(u); URL.revokeObjectURL(u);
   const d = defs[m.id]; if (!d) throw Error('register がありません'); bot = await d.create(m.files, { strength: m.strength });
   // Warm-up search (the first searches of a fresh wasm are several times slower): max 2 s for a wasm AI, 0.3 s for
   // Butter (plain JS; v5.22, user: 開幕が全く動かないまたは遅い: the 2 s kept every Butter still at the start)
   const WARM = /^va-tree/.test(m.id) ? 300 : 2000;
   try { const e0 = Array.from({ length: 40 }, () => Array(10).fill(null)), w = bot.begin({ board: e0, current: 't', hold: null, queue: ['i', 'o', 's', 'z', 'l', 'j'], b2b: 0, combo: 0, incoming: [] }), t0 = performance.now();
    for (let k = 0; k < 2 && performance.now() - t0 < WARM; k++) { let j = k ? bot.begin({ board: e0, current: 'i', hold: null, queue: ['t', 'o', 's', 'z', 'l', 'j'], b2b: 0, combo: 0, incoming: [] }) : w; while (!j.step(50) && performance.now() - t0 < WARM); } } catch {}
   postMessage({ t: 'ready' }); }
  catch (err) { postMessage({ t: 'error', msg: String(err && err.message || err) }); } }
 else if (m.t === 'begin') { try { job = bot.begin(m.input); cur = m.n; run(m.n); } catch (err) { postMessage({ t: 'res', n: m.n, r: null, done: true, spent: 0 }); } }
 else if (m.t === 'stop') { if (job && cur === m.n) { try { job.stop(); } catch {} post(m.n, true); job = null; } }
};`;
 async function workerBot(def) {
  if (!def.script || typeof Worker !== 'function') return null;
  let w;
  try {
   w = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
   await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('外部AIのワーカーが応答しません')), 15000);
    w.onmessage = (e) => { if (e.data.t === 'ready') { clearTimeout(t); resolve(); } else if (e.data.t === 'error') { clearTimeout(t); reject(Error(e.data.msg)); } };
    w.onerror = (ev) => { clearTimeout(t); reject(Error(ev.message || 'worker')); };
    w.postMessage({ t: 'load', id: def.id, script: def.script, files: def.files, strength: strength(def.id) });
   });
  } catch (error) { console.warn('外部AIをワーカーで動かせません(画面のスレッドで動かします): ' + error.message); try { w?.terminate(); } catch {} return null; }
  let n = 0, last = {}, spec = null;
  const specKey = (i) => JSON.stringify([i.board, i.current, i.hold, i.queue, i.b2b, i.combo, i.incoming]);
  w.onmessage = (e) => { const m = e.data; if (m.t === 'res' && m.n === n) last = m; };
  return {
   worker: true,
   // v5.30 (user: V3は途中テンプレが一切ない): at ~7.5 PPS Butter got ~50 ms of search a piece (the rest of the 133 ms went
   // on moving the piece), too little for the mid-game templates. While a piece is moving, the search for the board it
   // leaves starts here (speculate); when the next real input is that board (same pieces, B2B, combo, garbage), that
   // search is taken over with the time it already had, else a fresh one starts.
   speculate(input) { const j = this.begin(input); spec = { key: specKey(input), my: n, job: j }; },
   begin(input) {
    if (spec) { const s = spec; spec = null; if (s.my === n && s.key === specKey(input)) { s.job.spec = true; return s.job; } }
    const my = ++n; last = {}; w.postMessage({ t: 'begin', n: my, input });
    const live = () => my === n;
    // A worker that does not answer within 1.5 s of stop() counts as finished (no move).
    let stoppedAt = 0; const late = () => stoppedAt && performance.now() - stoppedAt > 1500;
    return { get done() { return live() && (!!last.done || late()); }, get spent() { return last.spent || 0; },
     step() { return this.done; }, stop() { if (live() && !last.done && !stoppedAt) { stoppedAt = performance.now(); w.postMessage({ t: 'stop', n: my }); } },
     result() { return live() ? last.r || null : null; } };
   },
   terminate() { try { w.terminate(); } catch {} },
  };
 }
 async function load(id, slot = 0) {
  const k = keyOf(id, slot);
  if (bots[k]) return bots[k];
  if (loading[k]) return loading[k];
  const def = defs[id]; if (!def) throw Error('外部AI「' + id + '」が読み込まれていません');
  return (loading[k] = (async () => {
   try { const b = (await workerBot(def)) || await def.create(def.files, { strength: strength(id) }); if (defs[id] === def) bots[k] = b; return b; }
   catch (error) { errors[id] = error; throw error; } finally { delete loading[k]; }
  })());
 }
 // Files chosen by the player: one .js (the package) + its data files.
 async function addFiles(fileList) {
  const list = [...fileList], js = list.filter(f => /\.m?js$/i.test(f.name));
  if (js.length !== 1) throw Error('外部AIの .js ファイルを1つ選んでください(データファイルも一緒に)');
  const files = {};
  for (const f of list) if (f !== js[0]) files[f.name] = await f.arrayBuffer();
  const pkg = { name: js[0].name, script: await js[0].text(), files, added: Date.now() };
  const before = new Set(Object.keys(defs));
  await runPackage(pkg);
  const added = Object.keys(defs).filter(id => !before.has(id) || defs[id].files === files);
  if (!added.length) throw Error('このスクリプトは外部AIを登録しませんでした');
  pkg.ids = added; await savePackage(pkg);
  return added;
 }
 async function restore() {
  try { for (const pkg of await allPackages()) { try {
   // an installed standard Butter is updated to the built-in script (forced update) and saved that way
   const b = defs['va-tree']?.builtin ? defs['va-tree'].script : null;
   if (b && (pkg.ids || []).length && pkg.ids.every(id => STD_BUTTER.test(id)) && pkg.script !== b) { pkg.script = b; pkg.ids = Object.keys(defs).filter(id => STD_BUTTER.test(id)); try { await savePackage(pkg); } catch {} }
   await runPackage(pkg); } catch (error) { console.warn(error); } } } catch (error) { console.warn('外部AIの復元: ' + error.message); }
 }

 // ---- BOT hook ----
 // Native board: rows top-first. Engines: 40 rows, row 0 = bottom.
 function inputOf(base, width, real, game, opts) {
  const g = base.game, H = g.board.length, board = [];
  // v5.19 (user: 幅が何でも動かせるように): Butter gets the real width; other engines a 10-wide board (outside cells filled).
  const BW = (g.board[0] || []).length || 10, CW = width === 'real' ? BW : 10;
  for (let k = 0; k < 40; k++) { const y = H - 1 - k; board.push(Array.from({ length: CW }, (_, x) => x >= BW ? 'G' : (y >= 0 && g.board[y][x] !== null && g.board[y][x] !== undefined) ? 'G' : null)); }
  const info = window.LocalAIInformation;
  const incoming = (g.impendingdamage || []).filter(d => d && d.active !== false && d.amt > 0).map(d => Math.round(d.amt));
  return { board, width: CW, current: lower(g.falling?.type), hold: info?.holdPiece?.(g.hold) || null, queue: (real || info?.known?.(base) || []).map(lower).slice(0, 13),
   b2b: Math.max(0, Number(g.stats?.btb) || 0), combo: Math.max(0, Number(g.stats?.combo) || 0), incoming, butter: butterLevel(),
   // v5.19 (user: BUTTERのみS1対応): the room's B2B rule (S1 = chaining, no charging / S2 = charging). Only Butter reads it.
   // v5.31: the mode (Butter plays 40 LINES with a 6-3 stack, user: 40Lのみで63積みを使ってほしい)
   mode: (() => { const o = game?.options || {}; return o.zenith ? 'qp' : o.objective_type === 'lines' ? '40l' : o.levels && !o.zenlevels ? 'blitz' : null; })(),
   rules: { charging: !!g.setoptions?.b2bcharging, chargeAt: Number(g.setoptions?.b2bcharge_at ?? 4), chargeBase: Number(g.setoptions?.b2bcharge_base ?? 3),
    // perfect clear: the room's attack and B2B bonus (allclears off = no bonus)
    pcAttack: g.setoptions?.allclears === false ? 0 : Number(g.setoptions?.allclear_garbage ?? 5), pcB2B: g.setoptions?.allclears === false ? 0 : Number(g.setoptions?.allclear_b2b ?? 1) },
   // the opponent (user 2026-11-28: もう勝てると思ったら B2B を切る): stack height and garbage waiting for them; Butter breaks
   // its B2B when the released charge fills what is left of their board
   // v5.35: gravity in rows a frame (Butter plans 20G-style moves from 0.5 G)
   gravity: Number(opts?.gravity) || 0,
   // v5.41: the visible board height (Butter's danger line; Volatile reversed is 14)
   visibleHeight: Number(game?.options?.boardheight) || 20,
   // v5.39 (user: シード見ていいから40L10PCもできるようにしてほしい): 40 LINES gives the whole piece order (the queue, then the next
   // bags from the game's seeded RNG: Park-Miller, 7-bag shuffle), for Butter 40L 10PC
   seedQueue: (() => { try { const o = game?.options || {}; if (o.zenith || o.objective_type !== 'lines' || (o.bagtype && o.bagtype !== '7-bag')) return undefined; const st = game?.ejectState?.()?.game || g;
    let t = Number(st.rng); if (!Array.isArray(st.bag) || !(t > 0)) return undefined; const out = st.bag.map(p => lower(p?.type || p));
    const nf = () => { t = 16807 * t % 2147483647; return (t - 1) / 2147483646; };
    while (out.length < 130) { const a = ['z', 'l', 'o', 's', 'i', 'j', 't']; for (let i = a.length - 1; i > 0; i--) { const r = Math.floor(nf() * (i + 1)); [a[i], a[r]] = [a[r], a[i]]; } out.push(...a); }
    return out; } catch { return undefined; } })(),
   // v5.37 (user: 裏DUOで相手が死にそうなら火力を送るの止める): reverse DUO (attacks go to the partner) with the partner down, high or
   // about to take a lot: Butter clears nothing and survives (see package-entry.js holdFire)
   holdFire: (() => { try { const o = game?.options || {}; if (!(o.zenith_mods || []).includes('duo_reversed')) return undefined; const ally = game?.source?.self?.zthm?.duoOtherSideGame, as = ally?.state; if (!as) return undefined;
    if (as.zenith?.incapacitated) return undefined;   // down: Butter has to clear lines to revive them
    const ab = as.board || [], t = ab.findIndex(r => r && r.some(c => c !== null && c !== undefined)), h = t < 0 ? 0 : ab.length - t;
    const ainc = (as.impendingdamage || []).filter(d => d && d.active !== false && d.amt > 0).reduce((a, d) => a + d.amt, 0);
    return h + ainc >= (Number(localStorage.getItem('qp-duo-holdfire-h')) || 12) || undefined; } catch { return undefined; } })(),
   opponent: oppOf(game),
   // v5.35: lines still to clear in 40 LINES (Butter stops building a quad for the last 1-3)
   linesLeft: (() => { const o = game?.options || {}; if (o.zenith || o.objective_type !== 'lines') return undefined; const n = Number(o.objective_count ?? 40) - (Number(g.stats?.lines) || 0); return n > 0 ? n : undefined; })() };
 }
 function oppOf(game) {
  try { const peer = game?._localTLPeer, ps = peer?.state; if (!ps || !peer.isPlaying?.()) return undefined;
   const pb = ps.board || [], top = pb.findIndex(r => r && r.some(c => c !== null && c !== undefined)), height = top < 0 ? 0 : pb.length - top;
   const incoming = (ps.impendingdamage || []).filter(d => d && d.active !== false && d.amt > 0).reduce((a, d) => a + d.amt, 0);
   // v5.31 (user: 相手の火力の状態を見て組むか考えてほしい): their B2B and REN (what they can send soon)
   const st = ps.stats || {};
   return { height: Math.min(40, height), incoming: Math.round(incoming), b2b: Math.max(0, Number(st.btb) || 0), combo: Math.max(0, Number(st.combo) || 0) }; } catch { return undefined; }
 }
 function planner(game, base, opts) {
  const bot = bots[keyOf(game?._aiEngine, game?._aiSlot)];
  if (!bot) return null;
  const stats = game._aiExternalStats || (game._aiExternalStats = { asked: 0, placed: 0, unmatched: 0, early: 0, ms: 0 });
  stats.asked++;
  const butter = /^va-tree/.test(game._aiEngine);
  let queue = null;
  // v5.22 (user 2026-11-27: Butterが弱い / 2026-11-23: CC1と同じようにしていいよ): Butter sees 13 from the real queue, like CC MAX.
  if (butter) { try { queue = (game.ejectState?.()?.game?.bag || []).slice(0, 13); } catch {} const shown = window.LocalAIInformation?.known?.(base) || []; if (!queue || queue.length < shown.length) queue = shown; }
  else {
   const lvl = ccLevel(), shown = window.LocalAIInformation?.known?.(base) || [];
   if (lvl === 'max') { try { queue = (game.ejectState?.()?.game?.bag || []).slice(0, 13); } catch {} if (!queue || queue.length < shown.length) queue = shown; }
   else if (lvl === 'easy' || lvl === 'normal') queue = shown.slice(0, lvl === 'easy' ? 1 : 3);
  }
  const input = inputOf(base, butter ? 'real' : null, queue, game, opts), job = bot.begin(input);
  if (job.spec) stats.spec = (stats.spec || 0) + 1;
  let out, early = false, specDone = false;
  // the board this move leaves (v5.30, see speculate): pieces from the real bag, B2B / combo the way the game counts them
  // (B2B +1 on a spin or a quad, 0 on another clear; combo +1 after a clear that follows a clear)
  const speculate = (p) => {
   if (specDone || !butter || !bot.speculate || !(job.done || early)) return; specDone = true;
   let more = null; try { more = (game.ejectState?.()?.game?.bag || []).slice(0, 15).map(lower); } catch {}
   if (!more || more.length < 14) return;
   const B = input.board.map(r => r.slice()), W = input.width;
   for (const [x, y] of p.cells) { if (!B[y] || B[y][x] !== null) return; B[y][x] = 'G'; }
   const kept = B.filter(r => r.some(c => c === null)), lines = B.length - kept.length; while (kept.length < B.length) kept.push(Array(W).fill(null));
   const q = more.slice(); let cur, hold = input.hold;
   if (p.usedHold) { if (hold) { hold = input.current; cur = q.shift(); } else { hold = input.current; q.shift(); cur = q.shift(); } } else cur = q.shift();
   const prevClear = !!game._extLastClear; game._extLastClear = lines > 0;
   const b2b = lines ? (lines >= 4 || p.spin ? input.b2b + 1 : 0) : input.b2b, combo = lines ? (prevClear ? input.combo + 1 : 0) : 0;
   // v5.39: the seed order and lines left move on with it (Butter 40L 10PC)
   const used = p.usedHold && !input.hold ? 2 : 1, seedQueue = input.seedQueue ? input.seedQueue.slice(used) : undefined, linesLeft = input.linesLeft != null ? input.linesLeft - lines : undefined;
   try { bot.speculate({ ...input, board: kept, current: cur, hold, queue: q.slice(0, 13), b2b, combo, seedQueue, linesLeft }); } catch {}
  };
  const convert = () => {
   if (out !== undefined) return out;
   const p = job.result();
   // A worker search still finishing after stop() has no move yet: do not keep that null.
   if (!p) { if (job.done || !bot.worker) out = null; return null; }
   out = null;
   const H = base.game.board.length, type = lower(p.piece);
   const m = window.LocalSpinPlanner?.matchCells?.(opts.engine, { board: base.game.board }, type, p.cells.map(([x, yb]) => [x, H - 1 - yb]), opts);
   if (!m) { stats.unmatched++; return out; }
   stats.placed++; stats.ms += job.spent || 0;
   out = { ...m, hold: !!p.usedHold };
   try { speculate(p); } catch {}
   game._localExternalPlan = { engine: game._aiEngine, ...out };
   return out;
  };
  return {
   // external: bot-ai lets it think until the PPS clock (no in-thread slice cap)
   external: true,
   // Butter (anytime search): bot-ai may stop it at the PPS clock once it has a move (v5.29)
   anytime: butter, get ready() { try { return !!job.result(); } catch { return false; } },
   // v5.35 (user: 40Lたまに止まる): a move taken at the clock (stop) starts the next speculative search, which makes this job
   // stale: job.done then never turned true and the piece hung until its lock deadline (~17 s). Once a move is taken, done.
   get done() { return job.done || (early && !!out); }, get spent() { return job.spent || 0; },
   // A non-realtime caller (step(1e9) in one synchronous loop) gets the full search.
   step(ms = 4) { return job.step(ms >= 1e6 ? 1e6 : Math.max(ms, 6)); },
   // An early finish with too little search returns no move (Cold Clear 2 needs
   // ~60 ms in Node, more in the browser). Top it up first: at most 120 ms here,
   // up to 250 ms of search in all, then finish early.
   stop() {
    // A worker search can not be waited for here (its messages arrive between frames):
    // take the best move it has sent so far.
    // bot-ai keeps waiting (frame by frame, nothing blocks) until done turns true.
    // 2026-11-29 (user: 上手いプレイをしてるけど遅れてる / 思考時間以外にも問題): waiting for the worker to confirm the stop
    // cost ~0.15-0.2 s a piece (Butter spent ~470 ms per move when asked to stop at ~310 ms, Turnbase TTRM). The worker posts its
    // best move after every slice, so Butter's is taken now (Cold Clear still waits: its early slices have no usable move);
    // only with no move yet keep waiting frame by frame.
    if (bot.worker) { if (!job.done && !early) { early = true; stats.early++; } job.stop(); return butter || job.done ? convert() : null; }
    if (!job.done) {
     stats.early++;
     const t0 = performance.now();
     while (!job.done && (job.spent || 0) < 250 && performance.now() - t0 < 120) job.step(8);
     if (!job.done) job.stop();
    }
    return convert();
   },
   result() { return convert(); },
  };
 }
 const active = game => !!game?._aiEngine && !!bots[keyOf(game._aiEngine, game._aiSlot)];

 // ---- Entrance: 外部AI対戦 (TL / CUSTOM room: player / vA AI / loaded outside AI) ----
 const css = `#qp-ext-ai{position:fixed;left:12px;bottom:72px;z-index:2147483647;font:12px/1.4 sans-serif;color:#e8e8f0}
#qp-ext-ai>button{display:none;background:#3b2a6b;color:#fff;border:1px solid #8c7bd8;border-radius:6px;padding:6px 10px;cursor:pointer}
#qp-ext-ai .p{display:none;margin-top:6px;background:#1b1830ee;border:1px solid #6d5fb5;border-radius:8px;padding:10px;width:300px}
#qp-ext-ai.open .p{display:block}#qp-ext-ai.float>button{display:inline-block}#qp-ext-ai label{display:block;margin:4px 0}#qp-ext-ai select,#qp-ext-ai input[type=number]{width:100%;background:#0f0d1c;color:#fff;border:1px solid #555;border-radius:4px;padding:3px}
#qp-ext-ai .row{display:flex;gap:6px;margin-top:8px}#qp-ext-ai .row button{flex:1;padding:5px;border-radius:4px;border:1px solid #777;background:#2a2547;color:#fff;cursor:pointer}
#qp-ext-ai .s{margin-top:6px;opacity:.85;white-space:pre-wrap}#qp-ext-ai .n{opacity:.7;margin-top:4px}
#qp-ext-ai.intab{position:static;z-index:auto}#qp-ext-ai.intab>button{display:none!important}#qp-ext-ai.intab .p{display:block;width:auto;margin-top:4px}`;
 function sideOptions() {
  const out = [['player', 'プレイヤー(キーボード)']];
  for (const p of window.LocalBotLearning?.profiles?.() || []) out.push(['ai:' + p.id, 'vA AI: ' + p.name]);
  for (const [id, d] of Object.entries(defs)) out.push(['ext:' + id, '外部AI: ' + (d.label || id)]);
  return out;
 }
 function panel() {
  if (document.getElementById('qp-ext-ai')) return;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'qp-ext-ai';
  root.innerHTML = `<button type="button">外部AI対戦</button><div class="p">
<label>左 <select data-k="left"></select></label><label>右 <select data-k="right"></select></label>
<label>ルール <select data-k="mode"><option value="league">TL</option><option value="s1">TL S1(前シーズン)</option><option value="custom">CUSTOM ルーム</option><option value="vsai">VS AI ルーム(右の一覧から AI を招待)</option><option value="qp">QP SOLO(右の外部AIが遊ぶ)</option><option value="qp-duo">QP DUO(左=自分か AI、右の AI が相方)</option><option value="qp-duo-rev">QP 裏DUO(左=自分か AI、右の AI が相方)</option><option value="40l">40 LINES(右の外部AIが遊ぶ)</option><option value="blitz">BLITZ(右の外部AIが遊ぶ)</option></select></label>
<label>FT <input data-k="ft" type="number" min="1" max="99" step="1" value="7"></label>
<label data-k="ccstrrow">CC の強さ(見せるNEXT) <select data-k="ccstr"><option value="easy">EASY(1個)</option><option value="normal">NORMAL(3個)</option><option value="hard">HARD(画面の数)</option><option value="max">MAX(13個)</option></select></label>
<label data-k="bstrrow">Butter の強さ(通常版のみ) <select data-k="bstr"><option value="easy">EASY</option><option value="normal">NORMAL</option><option value="hard">HARD</option><option value="max">MAX</option></select></label>
<label>BOT の動き <select data-k="botmove"><option value="player">プレーヤーの操作感度を守る</option><option value="fast">BOT 高速(最大感度: 1フレームでまとめ入力)</option></select></label>
<label><input data-k="mute" type="checkbox"> ルームの音を消す(開始・カウントダウン・入退室・チャット・ロビー曲)</label>
<label><input data-k="split" type="checkbox"> 左右で別のミノ順(OFF = TL と同じく同じ順)</label>
<div class="row"><button data-a="start" type="button">開始</button><button data-a="stop" type="button">終了</button></div>
<div class="row"><button data-a="add" type="button">外部AIを読み込む</button><button data-a="del" type="button">外部AIを外す</button></div>
<div class="row"><select data-k="cat"><option value="">かんたんインストール…</option></select><button data-a="inst" type="button">インストール</button></div>
<input data-k="files" type="file" multiple accept=".js,.mjs,.wasm,.json,.bin" style="display:none">
<div class="s"></div></div>`;
  document.body.appendChild(root);
  const $ = q => root.querySelector(q), status = t => { $('.s').textContent = t; };
  // The entrance sits next to "AI管理を開く" in the offline panel (TETR.IO's footer
  // covers the bottom-left corner); without that panel a floating button is used.
  const util = document.getElementById('local-utility-actions');
  if (util && !document.getElementById('local-ext-ai-open')) { const b = document.createElement('button'); b.id = 'local-ext-ai-open'; b.type = 'button'; b.textContent = '外部AI対戦'; b.onclick = () => $('button').onclick(); util.appendChild(b); }
  else root.classList.add('float');
  const extOf = v => (String(v).startsWith('ext:') ? String(v).slice(4) : null);
  const fill = () => {
   for (const k of ['left', 'right']) { const sel = $(`select[data-k="${k}"]`), keep = sel.value; sel.innerHTML = ''; for (const [v, t] of sideOptions()) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); } sel.value = keep; if (!sel.value) sel.selectedIndex = k === 'left' ? 0 : sel.options.length - 1; }
   try { const f = localStorage.getItem('qp-local-ai-ext-ft'); if (f) $('input[data-k="ft"]').value = f; } catch {}
   { const es = [extOf($('select[data-k="right"]').value), extOf($('select[data-k="left"]').value)].filter(Boolean), cr = $('label[data-k="ccstrrow"]'); if (cr) cr.style.display = es.some(e => !noLevel(e)) ? '' : 'none'; const cs = $('select[data-k="ccstr"]'); if (cs) cs.value = ccLevel(); }
   const base = [extOf($('select[data-k="right"]').value), extOf($('select[data-k="left"]').value)].some(e => STD_BUTTER.test(e || '')), br = $('label[data-k="bstrrow"]'); if (br) br.style.display = base ? '' : 'none'; const bs = $('select[data-k="bstr"]'); if (bs) bs.value = butterLevel();
  };
  // In the Tab panel (2026-11-13): the same controls as a section under the vAI
  // test settings; the floating panel stays only where there is no Tab panel.
  let docked = null;
  const dock = () => {
   const tab = document.getElementById('local-panel'); if (!tab || docked) return !!docked;
   docked = document.createElement('details'); docked.id = 'qp-ext-ai-tab';
   const sum = document.createElement('summary'); sum.textContent = '外部AI対戦'; docked.appendChild(sum);
   root.classList.add('intab'); root.classList.remove('float'); docked.appendChild(root);
   const after = document.getElementById('qp-ai-test-settings') || document.getElementById('local-ai-quick');
   if (after && after.parentNode === tab) after.after(docked); else tab.appendChild(docked);
   docked.addEventListener('toggle', async () => { if (!docked.open) return; fill(); try { await window.LocalAI?.load?.(); fill(); } catch {} });
   return true;
  };
  window.addEventListener('qp-ext-ai-refresh', () => { try { fill(); } catch {} });
  for (const k of ['left', 'right']) $(`select[data-k="${k}"]`).addEventListener('change', () => { try { fill(); } catch {} }); // Butter: level input locked // Butter learned a player (butter-preinstalled.js)
  if (!dock()) { const mo = new MutationObserver(() => { if (dock()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true }); }
  $('button').onclick = async () => { if (docked) { docked.open = true; docked.scrollIntoView?.({ block: 'nearest' }); return; } root.classList.toggle('open'); if (root.classList.contains('open')) { fill(); try { await window.LocalAI?.load?.(); fill(); } catch {} } };
  { const bm = $('select[data-k="botmove"]'); if (bm) { try { bm.value = localStorage.getItem('qp-bot-move') === 'fast' ? 'fast' : 'player'; } catch {} bm.addEventListener('change', () => { try { localStorage.setItem('qp-bot-move', bm.value); } catch {} }); } }
  for (const [k, key] of [['mute', 'qp-local-room-mute'], ['split', 'qp-local-ai-seed-split']]) { const box = $(`input[data-k="${k}"]`); box.checked = localStorage.getItem(key) === '1'; box.onchange = () => localStorage.setItem(key, box.checked ? '1' : '0'); window.addEventListener('qp-ai-settings-changed', () => { box.checked = localStorage.getItem(key) === '1'; }); }
  $('[data-a="stop"]').onclick = () => { try { window.LocalAIRoom?.stop?.(); try { window.LocalNative?.resetResults?.(); window.LocalNative?.view?.('play1p'); } catch {} status('終了しました'); } catch (e) { status(e.message); } };
  // v4.8285 (user: アプリ内でそれぞれのAIをインストールする簡単な窓口): one-click install of the
  // published packages (docs/ext-ai/catalog.json on tetrio-hub Pages); same store as 外部AIを読み込む.
  const CAT = 'https://kei1215.github.io/tetrio-hub/ext-ai/';
  fetch(CAT + 'catalog.json', { cache: 'no-store' }).then(r => r.json()).then(list => {
   const sel = $('select[data-k="cat"]');
   list.forEach((pkg, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = pkg.label; sel.appendChild(o); });
   $('[data-a="inst"]').onclick = async () => {
    const pkg = list[Number(sel.value)]; if (!pkg) return status('インストールするAIを選んでください');
    status(pkg.label + ' をダウンロード中…');
    try {
     const files = [];
     for (const name of pkg.files) { const r = await fetch(CAT + name); if (!r.ok) throw Error(name + ' ' + r.status); files.push(new File([await r.arrayBuffer()], name)); }
     const ids = await addFiles(files); fill(); status('インストールしました: ' + ids.map(id => defs[id].label || id).join(', '));
    } catch (e) { status('インストールできませんでした: ' + e.message); }
   };
  }).catch(() => { const sel = $('select[data-k="cat"]'); if (sel) sel.options[0].textContent = 'かんたんインストール(ネット接続が必要)'; });
  $('[data-a="add"]').onclick = () => $('input[data-k="files"]').click();
  $('input[data-k="files"]').onchange = async ev => { try { const ids = await addFiles(ev.target.files); fill(); status('読み込みました: ' + ids.map(id => defs[id].label || id).join(', ')); } catch (e) { status('読み込めません: ' + e.message); } ev.target.value = ''; };
  $('[data-a="del"]').onclick = async () => {
   const id = extOf($('select[data-k="right"]').value) || extOf($('select[data-k="left"]').value);
   if (!id) { status('外す外部AIを左右どちらかで選んでください'); return; }
   try { for (const pkg of await allPackages()) if ((pkg.ids || []).includes(id)) await deletePackage(pkg.name); delete defs[id]; dropBots(id); fill(); status('外しました(次の起動からは読み込みません)'); } catch (e) { status(e.message); }
  };
  $('[data-a="start"]').onclick = async () => {
   try {
    const L = $('select[data-k="left"]').value, R = $('select[data-k="right"]').value;
    if (L === 'player' && R === 'player') throw Error('片側は AI にしてください');
    await window.LocalAI?.load?.();
    const engines = [extOf(L), extOf(R)];
    { const cs = $('select[data-k="ccstr"]'); if (cs && engines.some(e => e && !noLevel(e)) && CC_LEVELS.includes(cs.value)) try { localStorage.setItem('qp-cc-strength', cs.value); } catch {} }
    { const bs = $('select[data-k="bstr"]'); if (bs && engines.some(e => STD_BUTTER.test(e || '')) && BUTTER_LEVELS.includes(bs.value)) try { localStorage.setItem('qp-butter-strength', bs.value); } catch {} }
    for (const id of new Set(engines.filter(Boolean))) {
     status((defs[id]?.label || id) + ' を準備中…'); await load(id, 0); await load(id, 1);
    }
    const profiles = window.LocalBotLearning?.profiles?.() || [];
    if (engines.some(Boolean) && !profiles.length) throw Error('vA の AI プロファイルが1つもありません(外部AIのキー操作役に使います)');
    // An outside AI side borrows a vA profile only for the key driver; the outside AI decides every placement.
    // Same PPS: an outside AI borrows the other side's vA profile (its key driver and pace) when there is one.
    const other = i => [L, R][1 - i], drv = i => (String(other(i)).startsWith('ai:') ? other(i) : 'ai:' + profiles[0].id);
    const side = (v, e, i) => (e ? drv(i) : v);
    // the AI list shows "Butter <player>", the game itself just "Butter" (user: 表記名はAI選択画面ではプレーヤー名が入った butter、プレイ中は butter だけ)
    const labels = engines.map(e => (e ? (/^va-tree/.test(e) ? 'Butter' : defs[e].label || e) : null)); // in the match every Butter (self-made too) is just Butter
    try { localStorage.setItem('qp-local-ai-ext-ft', String($('input[data-k="ft"]').value)); } catch {}
    const ft = Number($('input[data-k="ft"]').value); if (Number.isInteger(ft) && ft >= 1 && ft <= 99) window.LocalAIRoom.ft?.(ft);
    // v5.31 (user: Blitz 40Lもプレイできるようにすること): 40 LINES / BLITZ with the outside AI chosen on the right (or left)
    if (['40l', 'blitz'].includes($('select[data-k="mode"]').value)) {
     const sm = $('select[data-k="mode"]').value, id = engines[1] || engines[0];
     if (!id) throw Error((sm === '40l' ? '40 LINES' : 'BLITZ') + ' は右か左で外部AIを選んでください');
     if (typeof window.LocalStartRL !== 'function') throw Error('開始器を読み込めません');
     await window.LocalStartRL(sm, profiles[0].id, 1, [], 1, 'bot', id);
     status((sm === '40l' ? '40 LINES' : 'BLITZ') + ' 開始: ' + (defs[id]?.label || id));
     return;
    }
    // v5.37 (user: QPduoで片方をAI片方をプレーヤーで / 外部AIもできるように): QP DUO, you on the left, the AI chosen on the
    // right (or left) as the partner: an outside AI, or a vA profile. The MODS (All-Spin, Warlock …) are the cards on the QP screen.
    // v5.38 (user: 裏duoの選択を追加): QP 裏DUO is its own rule; the DUO card on the QP screen is not needed
    if (['qp-duo', 'qp-duo-rev'].includes($('select[data-k="mode"]').value)) {
     const rev = $('select[data-k="mode"]').value === 'qp-duo-rev';
     // v5.41 (user: bot同士のduo裏duoもできるように): both sides AI → the left board is a BOT too, the right one its partner
     const both = L !== 'player' && R !== 'player';
     const id = both ? engines[1] : (engines[1] || engines[0]), vaSide = both ? (String(R).startsWith('ai:') ? R : null) : [R, L].find(v => String(v).startsWith('ai:'));
     const pid = vaSide ? String(vaSide).slice(3) : (both ? String(side(L, engines[0], 0)).slice(3) || profiles[0]?.id : profiles[0]?.id);
     const main = both ? { profileId: String(side(L, engines[0], 0)).slice(3), engine: engines[0] || null } : null;
     if (!id && !vaSide) throw Error('QP DUO は右か左で相方の AI を選んでください');
     if (typeof window.LocalStartDuoAI !== 'function') throw Error('QP DUO の開始器を読み込めません');
     const mods = [...document.querySelectorAll('#zenithmenu .zenith_card[data-card].active')].map(c => c.dataset.card + (c.classList.contains('qp-local-reverse') ? '_reversed' : ''));
     { const k = mods.findIndex(m => /^duo(_reversed)?$/.test(m)); if (k >= 0) mods.splice(k, 1); mods.push(rev ? 'duo_reversed' : 'duo'); }
     await window.LocalStartDuoAI(pid, id || null, mods, main);
     status((rev ? 'QP 裏DUO' : 'QP DUO') + ' 開始: ' + (main ? (labels[0] || 'AI') + ' + ' : '') + '相方 ' + (id ? (defs[id]?.label || id) : (profiles.find(p => p.id === pid)?.name || 'AI')) + (mods.length ? '(MOD ' + mods.join(', ') + ')' : ''));
     return;
    }
    if ($('select[data-k="mode"]').value === 'qp') {
     // v5.07 (user: 外部AIもQPできる様に): QP SOLO with the outside AI chosen on the right (or left).
     // The MODS are the cards chosen on the QP screen; a vA profile only drives the keys.
     const id = engines[1] || engines[0];
     if (!id) throw Error('QP は右か左で外部AIを選んでください');
     if (typeof window.LocalStartRL !== 'function') throw Error('QP の開始器を読み込めません');
     const mods = [...document.querySelectorAll('#zenithmenu .zenith_card[data-card].active')].map(c => c.dataset.card + (c.classList.contains('qp-local-reverse') ? '_reversed' : ''));
     await window.LocalStartRL('qp', profiles[0].id, 1, mods, 1, 'bot', id);
     status('QP 開始: ' + (defs[id]?.label || id) + (mods.length ? '(MOD ' + mods.join(', ') + ')' : ''));
     return;
    }
    // v5.16 (user: Custom ルームを正常に): CUSTOM opens the native room lobby (local-custom-room.js); START there.
    if ($('select[data-k="mode"]').value === 'vsai' && window.LocalCustomRoom) { window.LocalCustomRoom.open({ vsai: true }); status('VS AI ルームを開きました'); return; }
    if ($('select[data-k="mode"]').value === 'custom' && window.LocalCustomRoom) { window.LocalCustomRoom.open({ left: side(L, engines[0], 0), right: side(R, engines[1], 1), labels, engines }); status('CUSTOM ルームを開きました(/help でコマンド)'); return; }
    for (const id of stale) dropBots(id); stale.clear(); // a new match takes the re-learned Butter
    window.LocalAIRoom.start({ left: side(L, engines[0], 0), right: side(R, engines[1], 1), mode: $('select[data-k="mode"]').value, labels, engines });
    status('開始: ' + [L, R].map(v => sideOptions().find(o => o[0] === v)?.[1] || v).join(' vs '));
   } catch (e) { status('開始できません: ' + e.message); }
  };
 }
 // Every round (also auto-advanced ones) re-applies the chosen engines to the new games.
 window.addEventListener('local-ai-match-start', ev => {
  const { games, config } = ev.detail || {};
  (games || []).forEach((g, i) => { g._aiEngine = config?.engines?.[i] || null; g._aiSlot = i; g._aiExternalStats = null; if (g._aiEngine && defs[g._aiEngine]) load(g._aiEngine, i).catch(() => {}); });
 });
 window.LocalExternalAI = { refresh: () => { for (const id of stale) dropBots(id); stale.clear(); }, register, load, planner, active, level, inputOf, addFiles, restore, engines: () => Object.keys(defs), label: id => defs[id]?.label || id };
 const mount = () => { if (document.body) panel(); else setTimeout(mount, 200); };
 if (typeof document !== 'undefined') { mount(); restore(); }
})();
