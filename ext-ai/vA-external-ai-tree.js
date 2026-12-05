(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../tetrio-hub/tools/patch/ai-src/engine/ai-spin-planner.js
  var require_ai_spin_planner = __commonJS({
    "../tetrio-hub/tools/patch/ai-src/engine/ai-spin-planner.js"(exports, module) {
      (function spinPlannerFactory(root) {
        "use strict";
        let W3 = 10, FULL = (1 << W3) - 1;
        const setWidth = (w) => {
          w = Math.max(2, Math.min(30, Math.round(Number(w)) || 10));
          if (w !== W3) {
            W3 = w;
            FULL = (1 << W3) - 1;
          }
          return W3;
        };
        let tables = null, rawTables = null;
        const tablesBy = {}, rawBy = {};
        let mode = { allow180: true, slam: false };
        function load(engine, kick = "SRS+") {
          if (tablesBy[kick]) {
            tables = tablesBy[kick];
            return tables;
          }
          if (!engine) return tables;
          const c2 = engine.cm?.constants, ks = c2?.kicksets?.[kick] || c2?.kicksets?.["SRS+"];
          if (!ks || !engine.fm?.GetPieceDefinition) return null;
          const shapes2 = {};
          for (const t of ["t", "s", "z", "l", "j", "i", "o"]) {
            shapes2[t] = [];
            for (let r = 0; r < 4; r++) {
              const d = engine.fm.GetPieceDefinition(t, r);
              shapes2[t].push(d.data.map(([x, y]) => [x - d.dx, y - d.dy]));
            }
          }
          rawBy[kick] = { shapes: shapes2, kicks: ks.kicks, ikicks: ks.i_kicks || ks.kicks, corner: c2.cornerTable?.t || null };
          tables = tablesBy[kick] = withBits({ ...rawBy[kick] });
          return tables;
        }
        function bitsOf(cells) {
          let minx = 9, maxx = -9;
          const byRow = /* @__PURE__ */ new Map();
          for (const [cx, cy] of cells) {
            minx = Math.min(minx, cx);
            maxx = Math.max(maxx, cx);
            byRow.set(cy, (byRow.get(cy) || 0) | 1 << cx + 3);
          }
          const dy = [...byRow.keys()].sort((a, b) => b - a);
          return { minx, maxx, n: dy.length, dy: Int8Array.from(dy), m: Int32Array.from(dy.map((k) => byRow.get(k))) };
        }
        function withBits(t) {
          t.bits = {};
          for (const k of Object.keys(t.shapes)) t.bits[k] = t.shapes[k].map(bitsOf);
          return t;
        }
        function legal(rows, b, x, y) {
          if (x + b.minx < 0 || x + b.maxx >= W3) return false;
          const sh = x - 3, H2 = rows.length;
          for (let k = 0; k < b.n; k++) {
            const py = y + b.dy[k];
            if (py >= H2) return false;
            if (py < 0) continue;
            if (rows[py] & (sh >= 0 ? b.m[k] << sh : b.m[k] >> -sh)) return false;
          }
          return true;
        }
        function occupied(rows, x, y) {
          return x < 0 || x >= W3 || y >= rows.length || y >= 0 && (rows[y] >> x & 1) === 1;
        }
        function spinKind(rows, type, x, y, r, kick) {
          const cells = tables.bits[type][r];
          if (legal(rows, cells, x, y + 1)) return 0;
          const immobile = !legal(rows, cells, x - 1, y) && !legal(rows, cells, x + 1, y) && !legal(rows, cells, x, y - 1);
          if (type === "t" && tables.corner) {
            const tab = tables.corner[r];
            let n = 0, front = 0;
            for (const o of tab) if (occupied(rows, x + o[0], y + o[1])) {
              n++;
              if (r === o[2] || r === o[3]) front++;
            }
            if (n >= 3) return front === 2 || kick === 3 ? 2 : 1;
          }
          return immobile ? 1 : 0;
        }
        const XO = 3, YO = 4, NX = 36, NY = 48, stamp = new Uint32Array(4 * NY * NX * 3 * 2);
        let gen = 1;
        const sid = (x, y, r, spin, layer) => (((layer * 3 + spin) * 4 + r) * NY + (y + YO)) * NX + (x + XO);
        const qx = new Int8Array(8192), qy = new Int8Array(8192), qr = new Int8Array(8192), qt = new Int8Array(8192);
        function placements(rows, type, spawnX = 4, spawnY = 19, maxTail = 3) {
          if (spawnY === 19 && rows.length >= 23) spawnY = rows.length - 23;
          const T = tables, shapes2 = T.bits[type], out = /* @__PURE__ */ new Map();
          if (spawnX === 4 && W3 !== 10) {
            const b = shapes2[0];
            spawnX = Math.floor(W3 / 2) - 1;
            if (spawnX + b.minx < 0) spawnX = -b.minx;
            if (spawnX + b.maxx >= W3) spawnX = W3 - 1 - b.maxx;
          }
          if (++gen >= 4294967280) {
            stamp.fill(0);
            gen = 1;
          }
          const table = type === "i" ? T.ikicks : T.kicks;
          let rx = 0, ry = 0, rr = 0, rk = -1;
          const rotate = (x, y, r, dir) => {
            if (type === "o") return false;
            const nr = r + dir + 4 & 3, cells = shapes2[nr];
            if (legal(rows, cells, x, y)) {
              rx = x;
              ry = y;
              rr = nr;
              rk = -1;
              return true;
            }
            const list = table[String(r) + String(nr)] || [];
            for (let k = 0; k < list.length; k++) {
              const nx = x + list[k][0], ny = y + list[k][1];
              if (legal(rows, cells, nx, ny)) {
                rx = nx;
                ry = ny;
                rr = nr;
                rk = k;
                return true;
              }
            }
            return false;
          };
          const record = (x, y, r, spin) => {
            const id = (r * NY + y + YO) * NX + x + XO;
            const old = out.get(id);
            if (!old) {
              out.set(id, { x, y, r, spin, plain: !spin });
              return;
            }
            if (!spin) old.plain = true;
            else if (spin > old.spin) old.spin = spin;
          };
          if (!legal(rows, shapes2[0], spawnX, spawnY)) return [];
          let head = 0, tail = 0;
          if (mode.slam) while (legal(rows, shapes2[0], spawnX, spawnY + 1)) spawnY++;
          qx[tail] = spawnX;
          qy[tail] = spawnY;
          qr[tail] = 0;
          tail++;
          stamp[sid(spawnX, spawnY, 0, 0, 0)] = gen;
          const ground = [];
          while (head < tail) {
            const x = qx[head], y = qy[head], r = qr[head];
            head++;
            for (let a = 0; a < 5; a++) {
              let nx, ny, nr;
              if (a === 4 && !mode.allow180) continue;
              if (a < 2) {
                nx = x + (a ? -1 : 1);
                ny = y;
                nr = r;
                if (!legal(rows, shapes2[r], nx, ny)) continue;
                if (mode.slam) while (legal(rows, shapes2[r], nx, ny + 1)) ny++;
              } else {
                if (mode.slam && legal(rows, shapes2[r], x, y + 1)) continue;
                if (!rotate(x, y, r, a === 2 ? 1 : a === 3 ? -1 : 2)) continue;
                nx = rx;
                ny = ry;
                nr = rr;
              }
              if (ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO) continue;
              const id = sid(nx, ny, nr, 0, 0);
              if (stamp[id] === gen) continue;
              stamp[id] = gen;
              qx[tail] = nx;
              qy[tail] = ny;
              qr[tail] = nr;
              tail++;
              if (tail >= 8e3) break;
            }
          }
          let gh = 0, gt = 0;
          const gx = [], gy = [], gr = [], gtail = [];
          let top = 0;
          while (top < rows.length && !rows[top]) top++;
          for (let i = 0; i < tail; i++) {
            const x = qx[i], r = qr[i], cells = shapes2[r];
            let y = qy[i];
            if (y + cells.dy[0] < top - 1) y = top - 1 - cells.dy[0];
            while (legal(rows, cells, x, y + 1)) y++;
            record(x, y, r, 0);
            const id = sid(x, y, r, 0, 1);
            if (stamp[id] === gen) continue;
            stamp[id] = gen;
            gx.push(x);
            gy.push(y);
            gr.push(r);
            gtail.push(0);
          }
          for (let i = 0; i < gx.length && i < 900; i++) {
            const x = gx[i], y = gy[i], r = gr[i], t = gtail[i];
            if (t >= maxTail) continue;
            for (let a = 0; a < 6; a++) {
              let nx, ny, nr, spin = 0;
              if (a === 4 && !mode.allow180) continue;
              if (a === 5) {
                if (!legal(rows, shapes2[r], x, y + 1)) continue;
                nx = x;
                nr = r;
                ny = y;
                while (legal(rows, shapes2[r], nx, ny + 1)) ny++;
              } else if (a < 2) {
                nx = x + (a ? -1 : 1);
                ny = y;
                nr = r;
                if (!legal(rows, shapes2[r], nx, ny)) continue;
                if (mode.slam) while (legal(rows, shapes2[r], nx, ny + 1)) ny++;
              } else {
                if (mode.slam && legal(rows, shapes2[r], x, y + 1)) continue;
                if (!rotate(x, y, r, a === 2 ? 1 : a === 3 ? -1 : 2)) continue;
                nx = rx;
                ny = ry;
                nr = rr;
                if (!legal(rows, shapes2[nr], nx, ny + 1)) spin = spinKind(rows, type, nx, ny, nr, rk);
              }
              if (ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO) continue;
              const g = !legal(rows, shapes2[nr], nx, ny + 1);
              if (g) record(nx, ny, nr, spin);
              const id = sid(nx, ny, nr, spin, 1);
              if (stamp[id] === gen) continue;
              stamp[id] = gen;
              gx.push(nx);
              gy.push(ny);
              gr.push(nr);
              gtail.push(t + 1);
            }
          }
          return [...out.values()];
        }
        function place(rows, type, p) {
          const next = rows.slice();
          for (const [cx, cy] of tables.shapes[type][p.r]) {
            const y = p.y + cy;
            if (y >= 0) next[y] |= 1 << p.x + cx;
          }
          let lines = 0;
          const kept = [];
          for (let y = 0; y < next.length; y++) {
            if (next[y] === FULL) lines++;
            else kept.push(next[y]);
          }
          while (kept.length < next.length) kept.unshift(0);
          return { rows: kept, lines };
        }
        const EDGE = 771;
        function sealedCount(rows) {
          let reach = 0, above = 0, n = 0;
          for (let y = 0; y < rows.length; y++) {
            const empty = ~rows[y] & FULL;
            let r = y === 0 ? empty : reach & empty;
            for (let k = 0; k < W3; k++) {
              const m = r | (r << 1 | r >> 1) & empty;
              if (m === r) break;
              r = m;
            }
            reach = r;
            for (let b = empty & above & ~r; b; b &= b - 1) n++;
            above |= rows[y];
          }
          return n;
        }
        function boardValue(rows, P) {
          const H2 = rows.length, heights = new Array(W3).fill(0);
          let reach = 0, above = 0, sealed = 0, tuck = 0, tuckReady = 0, trap = 0, edgeCave = 0, tuckSparse = 0;
          for (let y = 0; y < H2; y++) {
            const row = rows[y], empty = ~row & FULL;
            let r = y === 0 ? empty : reach & empty;
            for (let k = 0; k < W3; k++) {
              const n = r | (r << 1 | r >> 1) & empty;
              if (n === r) break;
              r = n;
            }
            reach = r;
            const covered = empty & above;
            if (covered) {
              let fill = 0;
              for (let b = row; b; b &= b - 1) fill++;
              for (let b = covered; b; b &= b - 1) {
                const bit = b & -b;
                if (r & bit) {
                  tuck++;
                  if (fill >= 8) tuckReady++;
                  if (bit & EDGE) edgeCave++;
                  if (fill < 7) tuckSparse++;
                } else {
                  sealed++;
                  if (fill >= 7) trap++;
                }
              }
            }
            for (let x = 0; x < W3; x++) if (!heights[x] && row >> x & 1) heights[x] = H2 - y;
            above |= row;
          }
          let peak = 0, bump = 0, dead = 0, sum = 0;
          for (let x = 0; x < W3; x++) {
            peak = Math.max(peak, heights[x]);
            sum += heights[x];
            if (x) bump += Math.abs(heights[x] - heights[x - 1]);
            const l = x ? heights[x - 1] : 99, rr = x < W3 - 1 ? heights[x + 1] : 99, d = Math.min(l, rr) - heights[x];
            if (d >= 3) dead += d - 2;
          }
          let well = 0;
          if (P.well) {
            for (const x of [0, W3 - 1]) {
              const bit = 1 << x;
              let n = 0;
              for (let y = H2 - heights[x] - 1; y >= 0 && n < 4; y--) {
                if ((rows[y] | bit) === FULL && !(rows[y] & bit)) n++;
                else break;
              }
              well = Math.max(well, n);
            }
          }
          let bumpSq = 0;
          for (let x = 1; x < W3; x++) {
            const d = heights[x] - heights[x - 1];
            bumpSq += d * d;
          }
          let ren = 0;
          if (P.ren) {
            let reach2 = 0;
            for (let y = 0; y < H2; y++) {
              const empty = ~rows[y] & FULL;
              let r = y === 0 ? empty : reach2 & empty;
              for (let k = 0; k < W3; k++) {
                const m = r | (r << 1 | r >> 1) & empty;
                if (m === r) break;
                r = m;
              }
              reach2 = r;
              let f = 0;
              for (let b = rows[y]; b; b &= b - 1) f++;
              if (f >= 8 && f < W3 && (empty & ~r) === 0) ren++;
            }
            ren = Math.min(6, ren);
          }
          let ownOver = 0;
          if (P.own) {
            let g = 0;
            for (let y = H2 - 1; y >= 0; y--) {
              let f = 0;
              for (let b = rows[y]; b; b &= b - 1) f++;
              if (f === W3 - 1) g++;
              else break;
            }
            ownOver = Math.max(0, sum / W3 - g - (P.ownCap || 4));
          }
          let dig = 0;
          if (P.dig) {
            for (let x = 0; x < W3; x++) {
              const bit = 1 << x;
              let n = 0;
              for (let y = H2 - heights[x] - 1; y >= 0 && n < 4; y--) {
                if ((rows[y] | bit) === FULL && !(rows[y] & bit)) n++;
                else break;
              }
              if (n > dig) dig = n;
            }
          }
          let gCover = 0;
          if (P.gHole && P.gRows > 0) {
            const seg = [];
            let y = H2 - 1;
            for (; y >= Math.max(0, H2 - P.gRows); y--) {
              const e = ~rows[y] & FULL;
              if (!rows[y] || e & e - 1) break;
              const c2 = 31 - Math.clz32(e);
              if (!seg.length || seg[seg.length - 1] !== c2) seg.push(c2);
            }
            if (seg.length) {
              const top = y, wk = [1, 0.6, 0.3];
              for (let k = 0; k < 3 && k < seg.length; k++) {
                const bit = 1 << seg[seg.length - 1 - k];
                let n = 0;
                for (let yy = top; yy >= 0; yy--) if (rows[yy] & bit) n++;
                gCover += wk[k] * Math.min(6, n);
              }
            }
          }
          let loose = 0;
          if (P.loose) {
            let run = 0, col = -1, acc = 0;
            for (let y = 0; y < H2 - (P.gRows || 0); y++) {
              const e = ~rows[y] & FULL;
              const one = rows[y] && e && !(e & e - 1);
              const x = one ? 31 - Math.clz32(e) : -1;
              if (one && H2 - heights[x] > y) {
                if (x === col) run++;
                else {
                  if (run && run < 4) acc += run;
                  run = 1;
                  col = x;
                }
              } else {
                if (run && run < 4) acc += run;
                run = 0;
                col = -1;
              }
            }
            if (run && run < 4) acc += run;
            loose = Math.min(6, acc);
          }
          const tShape = P.tShape ? P.tShape * tShapeValue(rows, P.tShapeTable || root.LocalTShapeTable) : 0;
          return -(P.loose || 0) * loose - (P.gHole || 0) * gCover + tShape - P.sealed * sealed - P.trap * trap - P.tuck * tuck + P.tuckReady * tuckReady - P.bump * bump - P.bumpSq * bumpSq - P.height * sum / W3 - P.peak * Math.max(0, peak - P.safePeak) - P.top * Math.max(0, peak - P.topPeak) - P.dead * dead + P.well * well - (P.edgeCave || 0) * edgeCave + (P.dig || 0) * dig + (P.ren || 0) * ren - (P.tuckSparse || 0) * tuckSparse - (P.own || 0) * ownOver * ownOver;
        }
        function tShapeKeys(rows) {
          const H2 = rows.length, top = new Array(W3).fill(H2), keys = [];
          for (let x = 0; x < W3; x++) for (let y = 0; y < H2; y++) if (rows[y] >> x & 1) {
            top[x] = y;
            break;
          }
          const occ = (x, y) => y >= H2 ? 1 : y < 0 ? 0 : rows[y] >> x & 1;
          for (let x = 0; x <= W3 - 3; x++) {
            let c2 = x;
            for (let d = 1; d < 3; d++) if (top[x + d] > top[c2]) c2 = x + d;
            const y0 = top[c2] - 1;
            let bits = 0, k = 0;
            for (let r = 1; r >= -2; r--) for (let dx = 0; dx < 3; dx++) {
              if (occ(x + dx, y0 + r)) bits |= 1 << k;
              k++;
            }
            let key = bits;
            for (const [i, yy] of [[0, y0], [1, y0 - 1]]) {
              let n = 0;
              if (yy >= 0 && yy < H2) {
                const m = rows[yy] & ~(7 << x) & FULL;
                for (let b = m; b; b &= b - 1) n++;
              }
              key |= (n >= 7 ? 2 : n >= 5 ? 1 : 0) << 12 + 2 * i;
            }
            keys.push(key | (x === 0 || x === W3 - 3 ? 1 : 0) << 16);
          }
          return keys;
        }
        function tShapeValue(rows, table) {
          if (!table) return 0;
          let m = -Infinity;
          const ks = tShapeKeys(rows), v = new Array(ks.length);
          for (let i = 0; i < ks.length; i++) {
            v[i] = table[ks[i]] || 0;
            if (v[i] > m) m = v[i];
          }
          let z = 0;
          for (const a of v) z += Math.exp(a - m);
          return m + Math.log(z) - Math.log(ks.length);
        }
        function withGarbage(rows, n, cols, gi) {
          const b = rows[rows.length - 1], hole = b && (~b & FULL & (~b & FULL) - 1) === 0 && ~b & FULL ? ~b & FULL : 1;
          const out = rows.slice(n);
          for (let i = 0; i < n; i++) {
            const c2 = cols?.[gi + i];
            out.push(FULL & ~(c2 != null ? 1 << c2 : hole));
          }
          return out;
        }
        function predictHoles(s) {
          let seed = s.seed % 2147483647;
          if (seed <= 0) seed = seed + 2147483646 || 1;
          const rnd = () => (seed = 16807 * seed % 2147483647, (seed - 1) / 2147483646), width = s.width || W3;
          let last = s.lastColumn ?? null, changed = !!s.changed;
          const out = [];
          const reroll = () => {
            const cb = s.center ? Math.round(W3 / 5) : 0;
            let n;
            if (s.nosame && last !== null) {
              n = cb + Math.floor(rnd() * (width - 1 - 2 * cb));
              if (n >= last) n++;
            } else n = cb + Math.floor(rnd() * (width - 2 * cb));
            return last = n;
          };
          if (s.timeout && !changed) {
            reroll();
            changed = true;
          }
          for (const it of s.items || []) for (let a = it.amt; a > 0 && out.length < 40; a--) {
            let c2 = last;
            if (it.column != null) c2 = it.column;
            else if (last === null || rnd() < (s.inner || 0)) {
              if (!changed) {
                c2 = reroll();
                changed = true;
              }
            }
            out.push(c2 == null ? 0 : c2);
            changed = false;
            if (a === 1 && rnd() < (s.change || 0)) {
              reroll();
              changed = true;
            }
          }
          return out;
        }
        function tPotential(rows, P) {
          let best = 0;
          for (const p of placements(rows, "t", 4, 19, 2)) {
            if (!p.spin) continue;
            const r = place(rows, "t", p).lines;
            best = Math.max(best, p.spin === 2 ? r >= 3 ? P.tstReady : r >= 2 ? P.tsdReady : r ? P.tssReady : P.slotReady : P.miniReady * r);
          }
          return best;
        }
        function attackOf(type, spin, lines, b2bBefore, combo = 1) {
          if (!lines) return 0;
          let a;
          if (spin === 2 && type === "t") a = [0, 2, 4, 6][Math.min(3, lines)];
          else if (spin) a = [0, 0, 1, 2][Math.min(3, lines)];
          else a = [0, 0, 1, 2, 4][Math.min(4, lines)];
          if (b2bBefore > 0 && (spin || lines === 4)) a += 1;
          if (combo > 1) {
            a *= 1 + 0.25 * (combo - 1);
            if (combo > 2) a = Math.max(Math.log1p(1.25 * (combo - 1)), a);
          }
          return a;
        }
        const DEFAULTS = {
          width: 24,
          sealed: 9,
          tuck: 1.5,
          tuckReady: 1,
          bump: 0.8,
          bumpSq: 0.3,
          height: 2,
          peak: 4,
          safePeak: 8,
          top: 12,
          topPeak: 12,
          dead: 1.5,
          tsdReady: 16,
          tstReady: 30,
          tssReady: 3,
          slotReady: 1.5,
          miniReady: 1.2,
          tFull: [0, 16, 38, 52],
          tMini: [0, 1, 3, 4],
          mini: [0, 1, 8, 14],
          quad: 14,
          breakClear: -30,
          dangerPeak: 15,
          depthDecay: 0.97,
          zeroSpin: -1.5,
          wastedT: 7,
          tPotK: 3,
          perFirst: 3,
          breakPerB2B: 0,
          breakDangerPerB2B: 0,
          outlook: 5,
          outlookCap: 4,
          well: 2,
          tMiniWasted: true,
          comboCashAt: 3,
          comboCashMin: 8,
          comboScale: 0.25,
          cancelLoss: 1,
          atkOther: 1,
          combo: true,
          trap: 4,
          atk: 2,
          charging: false,
          chargeAt: 4,
          chargeBase: 3,
          cashout: Infinity,
          incoming: 0,
          cancelW: 0,
          tpl: 10,
          colWeight: [0.8, 0.86, 0.95, 1, 1, 1, 1, 0.95, 0.86, 0.8]
        };
        function* search(state, P, out = {}) {
          setWidth(state.board[0]?.length || state.width || 10);
          const H2 = state.board.length, rows = new Array(H2);
          for (let y = 0; y < H2; y++) {
            let m = 0;
            for (let x = 0; x < W3; x++) if (state.board[y][x] !== null) m |= 1 << x;
            rows[y] = m;
          }
          const queue = (state.queue || []).map((t) => String(t).toLowerCase()).filter((t) => tables.shapes[t]);
          const start = { combo: Math.max(0, Number(state.combo) || 0), incoming: Math.max(0, Number(P.incoming) || 0), rows, cur: String(state.falling).toLowerCase(), hold: state.hold ? String(state.hold).toLowerCase() : null, qi: 0, acc: 0, first: null, b2b: state.b2b || 0, spins: 0 };
          if (!tables.shapes[start.cur]) return null;
          let rootH = 0;
          for (let y = 0; y < H2; y++) if (rows[y]) {
            rootH = H2 - y;
            break;
          }
          const bigWave = P.bigWave > 0 && start.incoming >= P.bigWave;
          const rootDanger = rootH + 0.5 * start.incoming + 0.5 * (P.threat || 0) >= P.dangerPeak;
          const tpl = /* @__PURE__ */ new Map();
          for (const t of P.templates || []) for (const st of t.steps) {
            const k = st.t + "|" + st.c.map((c2) => c2[0] + "," + c2[1]).sort().join(";");
            tpl.set(k, Math.max(tpl.get(k) || 0, P.tpl * (1 + Math.min(1, (t.score || 0) / 10))));
          }
          const colW = P.colWeight || null;
          let beam = [start], best = null, leaves = [];
          const depth = Math.min(P.maxDepth || 7, 1 + queue.length);
          for (let d = 0; d < depth; d++) {
            const children = [], seen = /* @__PURE__ */ new Set();
            for (const node of beam) {
              const options = [[node.cur, node.hold, node.qi, false]];
              if (state.holdAllowed !== false) {
                if (node.hold && node.hold !== node.cur) options.push([node.hold, node.cur, node.qi, true]);
                else if (!node.hold && node.qi < queue.length) options.push([queue[node.qi], node.cur, node.qi + 1, true]);
              }
              let heightBefore = 0;
              for (let y = 0; y < H2; y++) if (node.rows[y]) {
                heightBefore = H2 - y;
                break;
              }
              const danger = heightBefore + 0.5 * (node.incoming || 0) + 0.5 * (P.threat || 0) >= P.dangerPeak && (rootDanger || (node.gi || 0) > 0);
              for (const [type, hold, qi, held] of options) {
                for (const p of placements(node.rows, type, 4, 19, heightBefore >= 14 ? 6 : 3)) {
                  const res = place(node.rows, type, p);
                  let gain = 0, b2b = node.b2b, tplOff = node.tplOff, inc = node.incoming || 0, gi = node.gi || 0, brk = node.brk || null, pendS = node.pendS || 0, pendR = node.pendR || 0;
                  if (tpl.size && !tplOff) {
                    const cells = tables.shapes[type][p.r];
                    const k2 = type + "|" + cells.map(([cx, cy]) => p.x + cx + "," + (p.y + cy)).sort().join(";");
                    const v = tpl.get(k2);
                    if (v) gain += v;
                  }
                  if (res.lines) {
                    const combo = (node.combo || 0) + 1;
                    if (pendS && combo >= P.comboCashAt) {
                      gain += pendS + pendR;
                      pendS = pendR = 0;
                    }
                    let atk = attackOf(type, p.spin, res.lines, node.b2b, P.combo ? combo : 1);
                    const breaking = !p.spin && res.lines < 4;
                    const surge = breaking && P.charging && node.b2b > P.chargeAt ? node.b2b - P.chargeAt + P.chargeBase : 0;
                    const cashOk = surge > 0 && (node.b2b >= P.cashout || danger || (node.incoming || 0) > 0 && P.cancelW >= 4);
                    if (cashOk) atk += surge;
                    gain += P.atk * atk * (type === "t" && p.spin === 2 ? 1 : P.atkOther);
                    if (inc > 0) {
                      const c2 = Math.min(inc, atk);
                      if (P.cancelW > 0) gain += P.cancelW * c2;
                      else if (bigWave) gain += P.bigCancel * c2;
                      else if (P.takeMax && heightBefore + inc + (P.threat || 0) > P.takeMax) gain += (P.cancelHi || 4) * c2;
                      else gain -= P.atk * P.cancelLoss * c2;
                      inc -= c2;
                      gi += c2;
                    }
                    if (p.spin) {
                      let g = (type === "t" ? p.spin === 2 ? P.tFull : P.tMini : P.mini)[Math.min(3, res.lines)];
                      if (colW && g > 0) {
                        const cells = tables.shapes[type][p.r];
                        const cx = Math.round(cells.reduce((a, [x]) => a + x, 0) / 4 + p.x);
                        g *= colW[Math.max(0, Math.min(W3 - 1, cx))];
                      }
                      if (P.comboScale && combo > 1 && g > 0) g *= 1 + P.comboScale * (combo - 1);
                      if (P.donateSeal && type === "t") {
                        const d2 = sealedCount(res.rows) - sealedCount(node.rows);
                        if (d2 > 0) g -= P.donateSeal * d2;
                      }
                      gain += g;
                      b2b++;
                    } else if (res.lines === 4) {
                      gain += (danger ? 6 : P.quad) * (P.comboScale && combo > 1 ? 1 + P.comboScale * (combo - 1) : 1);
                      b2b++;
                    } else {
                      const pen = danger || cashOk ? -2 : P.breakClear - P.breakPerB2B * Math.min(60, node.b2b);
                      gain += pen;
                      if (!danger && !cashOk && surge > 0 && node.b2b >= P.comboCashMin) {
                        pendS = P.atk * surge;
                        pendR = -pen;
                      }
                      if (P.digRebuild && pen < 0) brk = { at: node.attack || 0, r: -pen };
                      b2b = 0;
                    }
                    if (bigWave && (node.incoming || 0) > 0) gain += (P.bigCombo || 0) * Math.min(6, combo);
                    if (res.rows.every((v) => v === 0)) gain += 12;
                    tplOff = true;
                  } else {
                    pendS = pendR = 0;
                    if (p.spin && !p.plain) gain += P.zeroSpin;
                  }
                  if (P.surviveNoClear && (node.incoming || 0) > 0 && heightBefore + (node.incoming || 0) + (P.threat || 0) > (P.takeMax || 14)) {
                    if (res.lines) gain += (P.surviveCombo || 0) * Math.min(6, (node.combo || 0) + 1) * (p.spin || res.lines === 4 ? 1 : 0.5);
                    else gain -= P.surviveNoClear;
                  }
                  let rowsOut = res.rows;
                  if (!res.lines && inc > 0 && P.cancelW === 0) {
                    const k2 = Math.min(inc, H2, P.garbageCap || inc);
                    rowsOut = withGarbage(res.rows, k2, P.garbageHoles, gi);
                    inc -= k2;
                    gi += k2;
                    let h = 0;
                    for (let y = 0; y < H2; y++) if (rowsOut[y]) {
                      h = H2 - y;
                      break;
                    }
                    if (h >= (P.topOut || 20)) gain -= P.topOutPen ?? 1e3;
                  }
                  if (type === "t" && !(p.spin && res.lines && (p.spin === 2 || !P.tMiniWasted)) && !danger) gain -= P.wastedT;
                  const nextCur = qi < queue.length ? queue[qi] : null;
                  let hash = hold ? hold.charCodeAt(0) : 1;
                  for (let y = 0; y < H2; y++) hash = Math.imul(hash, 31) + rowsOut[y] | 0;
                  const attackNow = (node.attack || 0) + (res.lines ? attackOf(type, p.spin, res.lines, node.b2b, P.combo ? (node.combo || 0) + 1 : 1) : 0);
                  if (brk && attackNow - brk.at >= P.digRebuild) {
                    gain += brk.r;
                    brk = null;
                  }
                  const acc = node.acc + gain * Math.pow(P.depthDecay, d), key = hash + ":" + (nextCur || "");
                  if (seen.has(key)) continue;
                  seen.add(key);
                  const child = { rows: rowsOut, cur: nextCur, hold, qi: qi + 1, acc, tplOff, incoming: inc, gi, pendS, pendR, combo: res.lines ? (node.combo || 0) + 1 : 0, attack: attackNow, brk, first: node.first || { x: p.x, y: p.y, r: p.r, hold: held, spin: p.spin, type }, b2b, spins: node.spins + (p.spin && res.lines ? 1 : 0) };
                  if (P.trace) child.seq = [...node.seq || [], attackNow - (node.attack || 0)];
                  child.value = acc + boardValue(rowsOut, P);
                  children.push(child);
                }
                yield;
              }
            }
            if (!children.length) break;
            children.sort((a, b) => b.value - a.value);
            const k = Math.min(children.length, Math.ceil(P.width * P.tPotK));
            for (let i = 0; i < k; i++) {
              const c2 = children[i];
              let m = 1;
              if (P.reserve && P.threat) {
                let h = 0;
                for (let y = 0; y < H2; y++) if (c2.rows[y]) {
                  h = H2 - y;
                  break;
                }
                if (h + P.threat > (P.takeMax || 14)) m += P.reserve;
              }
              c2.value += m * tPotential(c2.rows, P);
              if (P.holdT && c2.hold === "t") {
                for (const p of placements(c2.rows, "t", 4, 19, 2)) if (p.spin === 2 && place(c2.rows, "t", p).lines) {
                  c2.value += P.holdT;
                  break;
                }
              } else if (P.holdI && c2.hold === "i") {
                for (const p of placements(c2.rows, "i", 4, 19, 2)) if (place(c2.rows, "i", p).lines === 4) {
                  c2.value += P.holdI;
                  break;
                }
              }
              if (i % 8 === 7) yield;
            }
            children.length = k;
            children.sort((a, b) => b.value - a.value);
            const next = [], firsts = /* @__PURE__ */ new Map();
            for (const c2 of children) {
              const f = c2.first, id = f.x + "," + f.y + "," + f.r + "," + f.hold;
              const n = firsts.get(id) || 0;
              if (n >= P.perFirst) continue;
              firsts.set(id, n + 1);
              next.push(c2);
              if (next.length >= P.width) break;
            }
            best = next[0] || best;
            leaves = next;
            if (best) out.best = { ...best.first, value: best.value, spins: best.spins, depth: d + 1 };
            beam = next.filter((c2) => c2.cur);
            if (!beam.length) break;
            yield;
          }
          if (P.outlook > 0 && leaves.length) {
            for (const c2 of leaves) {
              let n = 0;
              for (const t of ["s", "z", "l", "j", "i", "o"]) {
                for (const p of placements(c2.rows, t, 4, 19, 2)) {
                  if (p.spin && place(c2.rows, t, p).lines) {
                    n++;
                    break;
                  }
                }
              }
              c2.value += P.outlook * Math.min(P.outlookCap, n);
              yield;
            }
            leaves.sort((a, b) => b.value - a.value);
            best = leaves[0];
          }
          return best ? { ...best.first, value: best.value, spins: best.spins, seq: best.seq } : null;
        }
        function create(engine, state, options = {}) {
          const P = { ...DEFAULTS, ...root.__spinPlannerParams || {}, ...options };
          const kick = String(P.kickset || "SRS+"), rules = { allow180: P.allow180 !== false, slam: !!P.slam };
          if (!load(engine, kick)) return null;
          const myTables = tables;
          const use = () => {
            tables = myTables;
            mode = rules;
          };
          use();
          const out = {}, it = search(state, P, out);
          let done = false, result = null, spent = 0;
          return {
            step(ms = 4) {
              if (done) return true;
              use();
              const t0 = performance.now(), end = t0 + ms;
              try {
                while (performance.now() < end) {
                  const r = it.next();
                  if (r.done) {
                    done = true;
                    result = r.value;
                    break;
                  }
                }
              } catch (error) {
                done = true;
                result = null;
              }
              spent += performance.now() - t0;
              return done;
            },
            result: () => done ? result : out.best || null,
            get done() {
              return done;
            },
            get spent() {
              return spent;
            },
            stop() {
              if (!done) {
                done = true;
                result = out.best || null;
              }
              return result;
            }
          };
        }
        function plan(engine, state, options = {}) {
          const p = create(engine, state, options);
          if (!p) return null;
          while (!p.step(50)) ;
          return p.result();
        }
        function predictAttack(engine, state, options = {}, n = 3) {
          const r = plan(engine, state, { ...options, trace: true, width: options.predWidth || 6, maxDepth: options.predDepth || 4, incoming: 0, threat: 0, templates: [], outlook: 0 });
          if (!r || !r.seq) return null;
          let soon = 0;
          for (let i = 0; i < Math.min(n, r.seq.length); i++) soon += r.seq[i];
          const total = r.seq.reduce((a, b) => a + b, 0), eat = Math.max(0, Number(state.incoming) || 0);
          return { seq: r.seq, soon: Math.max(0, soon - eat), total: Math.max(0, total - eat) };
        }
        function setTables(t) {
          rawTables = { shapes: t.shapes, kicks: t.kicks, ikicks: t.ikicks, corner: t.corner };
          tables = withBits({ ...t });
        }
        function matchCells(engine, state, type, cells, options = {}) {
          if (!load(engine, String(options.kickset || "SRS+"))) return null;
          const prev = mode;
          mode = { allow180: options.allow180 !== false, slam: !!options.slam };
          try {
            setWidth(state.board[0]?.length || 10);
            const H2 = state.board.length, rows = new Array(H2);
            for (let y = 0; y < H2; y++) {
              let m = 0;
              for (let x = 0; x < W3; x++) if (state.board[y][x] !== null && state.board[y][x] !== void 0) m |= 1 << x;
              rows[y] = m;
            }
            const key = (c2) => c2.map(([x, y]) => x + "," + y).sort().join(";"), want = key(cells), sh = tables.shapes[type];
            for (const p of placements(rows, type)) if (key(sh[p.r].map(([cx, cy]) => [p.x + cx, p.y + cy])) === want) return { x: p.x, y: p.y, r: p.r, spin: p.spin, type };
            for (const p of placements(rows, type, 4, 19, 8)) if (key(sh[p.r].map(([cx, cy]) => [p.x + cx, p.y + cy])) === want) return { x: p.x, y: p.y, r: p.r, spin: p.spin, type };
            return null;
          } finally {
            mode = prev;
          }
        }
        let workers = null, workerBroken = false, fileBroken = false, jobSeq = 0;
        const jobs = /* @__PURE__ */ new Map();
        const WORKER_GLUE = "const SP=self.LocalSpinPlanner;const jobs=new Map();let running=false,kick=null;const ch=new MessageChannel();ch.port1.onmessage=run;const later=()=>ch.port2.postMessage(0);self.onmessage=e=>{const m=e.data;if(m.cancel){jobs.delete(m.cancel);return}if(m.kick!==kick){SP.setTables(m.tables);kick=m.kick}jobs.set(m.id,{id:m.id,p:SP.create(null,m.state,m.P),last:null});if(!running){running=true;later()}};function run(){const it=jobs.values().next();if(it.done){running=false;return}const j=it.value;jobs.delete(j.id);let fin=false;try{fin=j.p.step(8)}catch(err){fin=true}const b=j.p.result();if(fin){self.postMessage({id:j.id,done:true,result:b})}else{jobs.set(j.id,j);if(b&&b!==j.last){j.last=b;self.postMessage({id:j.id,best:b})}}later()}";
        root.__spinWorkerGlue = WORKER_GLUE;
        function getWorker() {
          if (workerBroken) return null;
          if (!workers) {
            if (typeof Worker === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
              workerBroken = true;
              return null;
            }
            const glue = ";(" + String(spinPlannerFactory) + ")(self);" + WORKER_GLUE;
            const fileUrl = !fileBroken && typeof document !== "undefined" && document.querySelector?.('script[src*="/engine/ai-spin-planner.js"]') ? "/engine/ai-plan-worker.js" : null;
            try {
              const url = fileUrl || URL.createObjectURL(new Blob([glue], { type: "text/javascript" }));
              const n = Math.max(1, Math.min(4, (typeof navigator !== "undefined" && navigator.hardwareConcurrency || 2) - 1));
              workers = [];
              for (let i = 0; i < n; i++) {
                const w = new Worker(url);
                w.load = 0;
                w.onmessage = (e) => {
                  const m = e.data, j = jobs.get(m.id);
                  if (!j) return;
                  if (m.done) {
                    jobs.delete(m.id);
                    w.load = Math.max(0, w.load - 1);
                    j.finish(m.result);
                  } else j.best = m.best;
                };
                w.onerror = () => {
                  if (fileUrl && !fileBroken) {
                    fileBroken = true;
                  } else workerBroken = true;
                  try {
                    for (const x of workers || []) x.terminate();
                  } catch {
                  }
                  workers = null;
                  for (const j of jobs.values()) j.fail();
                  jobs.clear();
                };
                workers.push(w);
              }
            } catch (error) {
              workers = null;
              if (fileUrl && !fileBroken) {
                fileBroken = true;
                return getWorker();
              }
              workerBroken = true;
              return null;
            }
          }
          return workers.reduce((a, b) => b.load < a.load ? b : a);
        }
        function createAsync(engine, state, options = {}) {
          const P = { ...DEFAULTS, ...root.__spinPlannerParams || {}, ...options };
          const kick = String(P.kickset || "SRS+");
          if (!load(engine, kick)) return null;
          const raw = rawBy[kick] || rawTables, w = raw && getWorker();
          const syncOpts = options.syncWidth ? { ...options, width: Math.min(options.width || 24, options.syncWidth) } : options;
          if (!w) return create(engine, state, syncOpts);
          const id = ++jobSeq, t0 = performance.now();
          let done = false, result = null, fallback = null, spent = 0, stoppedEarly = false;
          const job = { best: null, finish(r) {
            if (done) return;
            done = true;
            result = r;
            spent = performance.now() - t0;
          }, fail() {
            if (!done) fallback = create(engine, state, syncOpts);
          } };
          jobs.set(id, job);
          const send = {};
          for (const [k, v] of Object.entries(P)) if (typeof v !== "function") send[k] = v;
          if (send.tShape && !send.tShapeTable && root.LocalTShapeTable) send.tShapeTable = root.LocalTShapeTable;
          w.load++;
          try {
            w.postMessage({ id, kick: kick + (raw === rawTables ? ":set" : ""), tables: raw, state: { board: state.board, falling: state.falling, hold: state.hold, queue: state.queue, holdAllowed: state.holdAllowed, b2b: state.b2b, combo: state.combo }, P: send });
          } catch (error) {
            jobs.delete(id);
            w.load = Math.max(0, w.load - 1);
            return create(engine, state, syncOpts);
          }
          return {
            get async() {
              return !fallback;
            },
            step(ms = 4) {
              if (fallback) return fallback.step(ms);
              return done;
            },
            result: () => fallback ? fallback.result() : done ? result : job.best,
            get done() {
              return fallback ? fallback.done : done;
            },
            get spent() {
              return fallback ? fallback.spent : spent;
            },
            get stopped() {
              return stoppedEarly;
            },
            stop() {
              if (fallback) return fallback.stop();
              if (!done) {
                done = true;
                stoppedEarly = true;
                result = job.best;
                if (jobs.delete(id)) w.load = Math.max(0, w.load - 1);
                try {
                  w.postMessage({ cancel: id });
                } catch {
                }
              }
              return result;
            }
          };
        }
        const api = { setWidth, attackOf, setTables, create, createAsync, plan, placements, place, boardValue, load, matchCells, tShapeKeys, tShapeValue, predictHoles, predictAttack, DEFAULTS, __shapes: () => tables.shapes, __raw: () => rawTables, __mode: () => mode, useRules: (r) => {
          mode = { allow180: r.allow180 !== false, slam: !!r.slam };
        } };
        if (typeof module !== "undefined") module.exports = api;
        else root.LocalSpinPlanner = api;
      })(typeof window === "undefined" ? globalThis : window);
    }
  });

  // ../tetrio-hub/tools/patch/ai-src/engine/ai-tree-planner.js
  var require_ai_tree_planner = __commonJS({
    "../tetrio-hub/tools/patch/ai-src/engine/ai-tree-planner.js"(exports, module) {
      (function treePlannerFactory(root) {
        "use strict";
        const SP2 = (typeof __require === "function" ? require_ai_spin_planner() : null) || root.LocalSpinPlanner;
        const COMBO_G = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];
        let W3 = 10, FULL = (1 << W3) - 1;
        const PIECES = ["t", "s", "z", "l", "j", "i", "o"];
        const DEFAULTS = {
          // CC1 Standard (default) board weights
          backToBack: 52,
          b2bStep: 14,
          b2bCap: 6,
          bump: -24,
          bumpSq: -7,
          rowTrans: -5,
          height: -39,
          topHalf: -150,
          topQuarter: -511,
          cavity: -173,
          cavitySq: -3,
          overhang: -34,
          overhangSq: -1,
          covered: -17,
          coveredSq: -1,
          tslot: [8, 148, 192, 407],
          wellDepth: 57,
          maxWell: 17,
          wellColumn: [20, 23, 20, 50, 59, 21, 59, 10, -10, 24],
          // rewards
          // rewards: CC1's clear values (style 'cc1') or attack x atkW (style 'atk'), plus the user's changes
          style: "cc1",
          clear: [0, -143, -100, -58, 390],
          tspin: [0, 121, 410, 602],
          b2bClear: 104,
          comboW: 150,
          allSpin: 60,
          spinKeep: 0,
          b2bBreak: 0,
          breakSafe: 15,
          breakRen: 4,
          atkW: 105,
          clear1: -90,
          clear2: -60,
          clear3: -30,
          wastedT: -152,
          tMiniSolo: -130,
          renQuad: 160,
          digW: 45,
          pcAttack: 5,
          pcB2B: 1,
          charging: true,
          chargeAt: 4,
          chargeBase: 3,
          simGarbage: true,
          garbageCap: 8,
          // take, then send (user: 火力があっても受けて死なないなら受けてからまとめ打ち): attack that would only cancel
          // garbage the board can take (stack + waiting garbage <= tankSafe rows) costs tankW per line, so the search
          // lets it in and sends the attack after (digging it with spins / REN pays digW).
          tank: true,
          tankW: 120,
          tankSafe: 14,
          // moves the player never makes (user: プレーヤーがしない動きは取り入れない、掘りクアッドが見えてない等): kinds from
          // kindOf() listed in ban are never chosen (player data sets it, see learn-core.mjs)
          ban: null,
          banW: 5e3,
          // a player's own Butter (user: 開幕テンプレが全く違う・動きが効率的すぎる、僕の動きに合ってない):
          //  openers: board shapes the player builds first (bottom row first). When the search starts from an opening
          //  (no garbage, no more cells than a shape), cells in the shape's rows but outside the best-fitting shape cost
          //  openW (no reward for matching: a reward that stops when the shape is done made the search avoid finishing).
          //  pickBeta: the move is drawn from the top lines with weight exp(pickBeta x (value - best)) like the
          //  player's own spread; misdrop: that share of moves lands one column off (the player's misdrop rate).
          openers: null,
          openW: 45,
          followKind: null,
          followBias: null,
          followW: 300,
          protect: null,
          protectW: 600,
          openBudget: 250,
          openDepth: 4,
          openMs: 25,
          pickBeta: 0,
          misdrop: 0,
          // search
          ms: 45,
          maxNodes: 1e7,
          maxIters: 1e9,
          maxTail: 3,
          merge: true,
          speculate: true,
          seed: 1,
          // keep the tree between moves (2026-11-23, user: CC1 がなぜ勝つか予測して組み直して): the next search starts from the
          // subtree of the move that was played, like CC1, so its work is not thrown away (Node vs CC1: 400 iterations a move
          // 14-9, 1000 iterations 20-4). Only when the new board, hold, B2B, combo, waiting garbage and pieces match that line.
          reuse: true,
          reuseKey: "tree"
        };
        function popc(n) {
          let c2 = 0;
          while (n) {
            n &= n - 1;
            c2++;
          }
          return c2;
        }
        function heightsOf(rows) {
          const H2 = rows.length, h = new Int8Array(W3);
          let seen = 0;
          for (let y = 0; y < H2 && seen !== FULL; y++) {
            let nb = rows[y] & ~seen;
            if (!nb) continue;
            seen |= nb;
            while (nb) {
              const b = nb & -nb;
              h[31 - Math.clz32(b)] = H2 - y;
              nb ^= b;
            }
          }
          return h;
        }
        function filled(rows, x, y) {
          return x < 0 || x >= W3 || y >= rows.length || y >= 0 && (rows[y] >> x & 1) === 1;
        }
        const TS = { S: [[0, 0], [-1, 0], [1, 0], [0, -1]], E: [[0, 0], [0, 1], [0, -1], [1, 0]], W: [[0, 0], [0, 1], [0, -1], [-1, 0]] };
        const SHAPES = [
          { n: 3, req: (o, x, h) => h[1] <= h[2] - 1, sy: (h) => h[2] + 1, ok: { dx: 1, y: (h) => h[2], rot: "S" }, rows: ["#??", "_??", "#??"] },
          { n: 3, req: (o, x, h) => h[1] <= h[0] - 1, sy: (h) => h[0] + 1, ok: { dx: 1, y: (h) => h[0], rot: "S" }, rows: ["??#", "??_", "??#"] }
        ];
        const TST = [
          { n: 3, req: (o, x, h) => h[0] <= h[1] && o(x - 1, h[1]) === o(x - 1, h[1] + 1), sy: (h) => h[1] + 1, ok: { dx: 2, y: (h) => h[1] - 2, rot: "W" }, rows: ["??#", "??_", "??_", "?__", "??_"] },
          { n: 3, req: (o, x, h) => h[2] <= h[1] && o(x + 3, h[1]) === o(x + 3, h[1] + 1), sy: (h) => h[1] + 1, ok: { dx: 0, y: (h) => h[1] - 2, rot: "E" }, rows: ["#??", "_??", "_??", "__?", "_??"] }
        ];
        const FIN = [
          { n: 4, req: (o, x, h) => h[0] <= h[1] + 1, sy: (h) => h[1] + 2, ok: { dx: 3, y: (h) => h[1] - 1, rot: "W" }, rows: ["??##?", "??__?", "??__#", "??__?", "??#_#"] },
          { n: 4, req: (o, x, h) => h[3] <= h[2] + 1 && o(x - 1, h[2]) && o(x - 1, h[2] - 2), sy: (h) => h[2] + 2, ok: { dx: 0, y: (h) => h[2] - 1, rot: "E" }, rows: ["##??", "__??", "__??", "__??", "_#??"] }
        ];
        const DET_HS = [null, null, null, [0, 0, 0], [0, 0, 0, 0]];
        function compileRows(rows) {
          const out = [];
          rows.forEach((row, k) => {
            for (let i = 0; i < row.length; i++) {
              const c2 = row[i];
              if (c2 === "#") out.push(i, k, 1);
              else if (c2 === "_") out.push(i, k, 0);
            }
          });
          return Int8Array.from(out);
        }
        function detect(o, h, shape) {
          const hs = DET_HS[shape.n];
          for (let x = 0; x + shape.n <= W3; x++) {
            for (let i = 0; i < shape.n; i++) hs[i] = h[x + i];
            if (!shape.req(o, x, hs)) continue;
            let y = shape.sy(hs), ok = true;
            const ck = shape.ck || (shape.ck = compileRows(shape.rows));
            for (let j = 0; j < ck.length; j += 3) {
              if (!!o(x + ck[j], y - ck[j + 1]) !== (ck[j + 2] === 1)) {
                ok = false;
                break;
              }
            }
            if (ok) return { x: x + shape.ok.dx, y: shape.ok.y(hs), rot: shape.ok.rot };
          }
          return null;
        }
        const fits = (o, p) => TS[p.rot].every(([dx, dy]) => !o(p.x + dx, p.y + dy));
        function caveSlot(o, p) {
          p = { ...p };
          while (fits(o, { ...p, y: p.y - 1 })) p.y--;
          const x = p.x, y = p.y;
          if (p.rot === "E") {
            if (!o(x - 1, y) && o(x - 1, y - 1) && o(x + 1, y - 1) && o(x - 1, y + 1)) return { x, y, rot: "S" };
            if (!o(x + 1, y - 1) && !o(x + 2, y - 1) && !o(x + 1, y - 2) && o(x - 1, y) && o(x + 2, y) && o(x, y - 2) && o(x + 2, y - 2)) return { x: x + 1, y: y - 1, rot: "S" };
          } else if (p.rot === "W") {
            if (!o(x + 1, y) && o(x + 1, y + 1) && o(x + 1, y - 1) && o(x - 1, y - 1)) return { x, y, rot: "S" };
            if (!o(x - 1, y - 1) && !o(x - 2, y - 1) && !o(x - 1, y - 2) && o(x + 1, y) && o(x - 2, y) && o(x - 2, y - 2) && o(x, y - 2)) return { x: x - 1, y: y - 1, rot: "S" };
          }
          return null;
        }
        function findTslot(rows, h) {
          const H2 = rows.length, o = (x, yb) => x < 0 || x >= W3 || yb < 0 || yb < H2 && (rows[H2 - 1 - yb] >> x & 1) === 1;
          let p = detect(o, h, SHAPES[0]) || detect(o, h, SHAPES[1]);
          if (!p) {
            const t = detect(o, h, TST[0]) || detect(o, h, TST[1]);
            if (t) {
              p = caveSlot(o, t);
              if (!p) {
                const c2 = o(t.x - 1, t.y - 1) + o(t.x + 1, t.y - 1) + o(t.x - 1, t.y + 1) + o(t.x + 1, t.y + 1);
                if (c2 >= 3 && !fits(o, { ...t, y: t.y - 1 })) p = t;
              }
            }
          }
          if (!p) p = detect(o, h, FIN[0]) || detect(o, h, FIN[1]);
          if (!p || !fits(o, p)) return null;
          const n = rows.slice();
          for (const [dx, dy] of TS[p.rot]) {
            const yb = p.y + dy;
            if (yb >= 0 && yb < H2) n[H2 - 1 - yb] |= 1 << p.x + dx;
          }
          const kept = n.filter((r) => r !== FULL), lines = H2 - kept.length;
          while (kept.length < H2) kept.unshift(0);
          return { lines: Math.min(3, lines), rows: kept };
        }
        function boardValue(rows, node, P, F) {
          let v = 0;
          const H2 = rows.length;
          if (node.b2b > 0) {
            v += P.backToBack + P.b2bStep * Math.min(node.b2b, P.b2bCap);
            if (P.charging && P.surgeKeep && node.b2b > P.chargeAt) {
              const s = Math.min(node.b2b, P.chargeMax || 1e9) - P.chargeAt + P.chargeBase;
              let top = 0;
              if (P.b2bBreak) {
                const hh = heightsOf(rows);
                for (let x = 0; x < W3; x++) if (hh[x] > top) top = hh[x];
              }
              if (!(P.oppRoom != null && s >= P.oppRoom) && !(P.b2bBreak && top + (node.pend || 0) >= P.breakSafe)) v += P.surgeKeep * P.atkW * s;
            }
            if (F) {
              F.backToBack = 1;
              F.b2bStep = Math.min(node.b2b, P.b2bCap);
            }
          }
          let h = heightsOf(rows);
          let hp = 0;
          for (let x = 0; x < W3; x++) if (h[x] > hp) hp = h[x];
          const eff = hp + (node.pend || 0);
          const ex = node.b2b > 0 && P.b2bRoom ? P.b2bRoom : 0;
          v += P.topQuarter * Math.max(0, eff - 15 - ex) + P.topHalf * Math.max(0, eff - 10 - ex);
          if (F) {
            F.topQuarter = Math.max(0, eff - 15);
            F.topHalf = Math.max(0, eff - 10);
          }
          let ts = (node.tAhead ? 1 : 0) + (node.hold === "t" ? 1 : 0);
          if (ts < 1) ts = 1;
          for (let i = 0; i < ts; i++) {
            const s = findTslot(rows, h);
            if (!s) break;
            v += P.tslot[s.lines];
            if (F) F["tslot" + s.lines] = (F["tslot" + s.lines] || 0) + 1;
            if (s.lines < 2) break;
            rows = s.rows;
            h = heightsOf(rows);
          }
          hp = 0;
          for (let x = 0; x < W3; x++) if (h[x] > hp) hp = h[x];
          v += P.height * hp;
          if (F) F.height = hp;
          let well = 0;
          for (let x = 1; x < W3; x++) if (h[x] <= h[well]) well = x;
          let depth = 0;
          for (let yb = h[well]; yb < 20; yb++) {
            const r = rows[H2 - 1 - yb];
            if ((r | 1 << well) !== FULL) break;
            depth++;
          }
          depth = Math.min(depth, P.maxWell);
          v += P.wellDepth * depth;
          if (depth) v += (W3 === 10 ? P.wellColumn[well] : P.wellColumn[Math.round(well * 9 / Math.max(1, W3 - 1))]) || 0;
          if (F) {
            F.wellDepth = depth;
            if (depth) F["wc" + well] = 1;
          }
          if (P.quadClean) {
            let bad = 0;
            for (let yb = h[well]; yb < hp; yb++) {
              const r = rows[H2 - 1 - yb];
              for (let x = 0; x < W3; x++) {
                if (x === well || r >> x & 1) continue;
                if (yb < h[x]) {
                  bad++;
                  break;
                }
              }
            }
            v += P.quadClean * bad;
            if (F) F.quadClean = bad;
          }
          if (P.rowTrans) {
            let t = 0;
            for (let y = 0; y < H2; y++) {
              const r = rows[y];
              if (!r) continue;
              const d = (r | 1 << W3) ^ (1 | r << 1);
              t += popc(d);
            }
            v += P.rowTrans * t;
            if (F) F.rowTrans = t;
          }
          {
            let b = -1, bs = -1, prev = well === 0 ? 1 : 0;
            for (let i = 1; i < W3; i++) {
              if (i === well) continue;
              const d = Math.abs(h[prev] - h[i]);
              b += d;
              bs += d * d;
              prev = i;
            }
            v += P.bump * Math.abs(b) + P.bumpSq * Math.abs(bs);
            if (F) {
              F.bump = Math.abs(b);
              F.bumpSq = Math.abs(bs);
            }
          }
          let cav = 0, ov = 0, cov = 0, covSq = 0;
          for (let yb = 0; yb < hp; yb++) {
            const r = rows[H2 - 1 - yb];
            for (let x = 0; x < W3; x++) {
              if (r >> x & 1 || yb >= h[x]) continue;
              if (x > 1 && h[x - 1] <= yb - 1 && h[x - 2] <= yb) {
                ov++;
                continue;
              }
              if (x < 8 && h[x + 1] <= yb - 1 && h[x + 2] <= yb) {
                ov++;
                continue;
              }
              cav++;
            }
          }
          for (let x = 0; x < W3; x++) for (let yb = h[x] - 3; yb >= 0; yb--) {
            if (!(rows[H2 - 1 - yb] >> x & 1)) {
              const c2 = Math.min(6, h[x] - yb - 1);
              cov += c2;
              covSq += c2 * c2;
            }
          }
          v += P.cavity * cav + P.cavitySq * cav * cav + P.overhang * ov + P.overhangSq * ov * ov + P.covered * cov + P.coveredSq * covSq;
          if (F) Object.assign(F, { cavity: cav, cavitySq: cav * cav, overhang: ov, overhangSq: ov * ov, covered: cov, coveredSq: covSq });
          if (P.deadHole) {
            let dead = 0;
            const g0 = node.g | 0;
            for (let yb = g0; yb < hp - 1; yb++) {
              const r = rows[H2 - 1 - yb], up = rows[H2 - 2 - yb];
              for (let x = 0; x < W3; x++) {
                if (r >> x & 1 || !(up >> x & 1)) continue;
                if ((x === 0 || r >> x - 1 & 1) && (x === W3 - 1 || r >> x + 1 & 1)) dead++;
              }
            }
            v += P.deadHole * dead;
          }
          return v;
        }
        function moveFeatures(rows, type, p, ctx, P0) {
          const P = { ...DEFAULTS, ...P0 || {} }, g = ctx.g | 0, r = lock(rows, type, p, g), F = {};
          const b2bBefore = Math.max(0, ctx.b2b | 0);
          let b2b = b2bBefore, combo = Math.max(0, ctx.combo | 0);
          if (r.lines) {
            combo++;
            const special = p.spin || r.lines === 4, fullT = type === "t" && p.spin === 2;
            if (fullT) F["tspin" + Math.min(3, r.lines)] = 1;
            else if (type === "t" && p.spin === 1) {
              if (combo < 2) F.tMiniSolo = 1;
            } else {
              F["clear" + Math.min(4, r.lines)] = 1;
              if (p.spin) F.allSpin = 1;
            }
            if (special && b2bBefore > 0) F.b2bClear = 1;
            if (p.spin && type !== "t" && b2bBefore > 0) F.spinKeep = 1;
            F.comboW = COMBO_G[Math.min(11, combo - 1)];
            if (!special && b2b > 0) b2b = 0;
            if (special) b2b++;
            if (r.lines === 4 && combo >= 2 && g > 0) F.renQuad = 1;
            if (r.dug) F.digW = r.dug;
          } else combo = 0;
          if (type === "t" && !(type === "t" && p.spin === 2 && r.lines) && !(r.lines && combo >= 2)) F.wastedT = 1;
          boardValue(r.rows, { b2b, hold: ctx.hold || null, tAhead: !!ctx.tAhead, pend: 0 }, P, F);
          return { F, lines: r.lines, rows: r.rows };
        }
        function kindOf2(type, spin, lines, dug, combo, g) {
          if (!lines) return null;
          if (type === "t" && spin === 2) return "tspin" + Math.min(3, lines);
          if (type === "t" && spin === 1) return "tmini";
          if (spin) return "allSpin";
          if (lines === 4) return dug > 0 ? combo >= 2 && g > 0 ? "renQuad" : "digQuad" : "quad";
          return null;
        }
        const KINDS = ["tspin1", "tspin2", "tspin3", "tmini", "allSpin", "quad", "digQuad", "renQuad"];
        const FIT_KEYS = [
          "backToBack",
          "b2bStep",
          "bump",
          "bumpSq",
          "rowTrans",
          "height",
          "topHalf",
          "topQuarter",
          "cavity",
          "cavitySq",
          "overhang",
          "overhangSq",
          "covered",
          "coveredSq",
          "tslot0",
          "tslot1",
          "tslot2",
          "tslot3",
          "wellDepth",
          "wc0",
          "wc1",
          "wc2",
          "wc3",
          "wc4",
          "wc5",
          "wc6",
          "wc7",
          "wc8",
          "wc9",
          "clear1",
          "clear2",
          "clear3",
          "clear4",
          "tspin1",
          "tspin2",
          "tspin3",
          "b2bClear",
          "comboW",
          "allSpin",
          "spinKeep",
          "wastedT",
          "tMiniSolo",
          "renQuad",
          "digW"
        ];
        function weightsOf(P0) {
          const P = { ...DEFAULTS, ...P0 || {} }, w = {};
          for (const k of FIT_KEYS) {
            let m;
            if (m = /^tslot(\d)$/.exec(k)) w[k] = P.tslot[+m[1]];
            else if (m = /^wc(\d)$/.exec(k)) w[k] = P.wellColumn[+m[1]];
            else if (m = /^clear(\d)$/.exec(k)) w[k] = P.clear[+m[1]];
            else if (m = /^tspin(\d)$/.exec(k)) w[k] = P.tspin[+m[1]];
            else w[k] = P[k];
          }
          return w;
        }
        function optionsOf(w) {
          const o = { tslot: [], wellColumn: [], clear: [0], tspin: [0] };
          for (const k of FIT_KEYS) {
            let m;
            const v = w[k];
            if (m = /^tslot(\d)$/.exec(k)) o.tslot[+m[1]] = v;
            else if (m = /^wc(\d)$/.exec(k)) o.wellColumn[+m[1]] = v;
            else if (m = /^clear(\d)$/.exec(k)) o.clear[+m[1]] = v;
            else if (m = /^tspin(\d)$/.exec(k)) o.tspin[+m[1]] = v;
            else o[k] = v;
          }
          return o;
        }
        function popc(n) {
          n = n - (n >> 1 & 1431655765);
          n = (n & 858993459) + (n >> 2 & 858993459);
          return (n + (n >> 4) & 252645135) * 16843009 >> 24;
        }
        function lock(rows, type, p, g) {
          const n = rows.slice(), H2 = n.length;
          for (const [cx, cy] of SP2.__shapes()[type][p.r]) {
            const y = p.y + cy;
            if (y >= 0) n[y] |= 1 << p.x + cx;
          }
          let full2 = false;
          for (let y = 0; y < H2; y++) if (n[y] === FULL) {
            full2 = true;
            break;
          }
          if (!full2) return { rows: n, lines: 0, dug: 0 };
          let lines = 0, dug = 0;
          const kept = [];
          for (let y = 0; y < H2; y++) {
            if (n[y] === FULL) {
              lines++;
              if (y >= H2 - g) dug++;
            } else kept.push(n[y]);
          }
          const out = new Array(H2 - kept.length).fill(0).concat(kept);
          return { rows: out, lines, dug };
        }
        function addGarbage(rows, n, hole) {
          const out = rows.slice(n);
          const r = FULL & ~(1 << hole);
          for (let i = 0; i < n; i++) out.push(r);
          return out;
        }
        function nextPossible(seq) {
          const can = /* @__PURE__ */ new Set();
          for (let off = 0; off < 7; off++) {
            let ok = true;
            for (let s2 = -off; s2 < seq.length && ok; s2 += 7) {
              const seen = /* @__PURE__ */ new Set();
              for (let i = Math.max(0, s2); i < Math.min(seq.length, s2 + 7); i++) {
                if (seen.has(seq[i])) ok = false;
                seen.add(seq[i]);
              }
            }
            if (!ok) continue;
            const s = seq.length - (seq.length + off) % 7;
            const used = new Set(seq.slice(Math.max(0, s)));
            for (const t of PIECES) if (!used.has(t)) can.add(t);
          }
          return can.size ? [...can] : PIECES.slice();
        }
        function rng(seed) {
          let s = seed >>> 0 || 1;
          return () => {
            s ^= s << 13;
            s >>>= 0;
            s ^= s >>> 17;
            s ^= s << 5;
            s >>>= 0;
            return s / 4294967296;
          };
        }
        let ORI = null;
        function oris() {
          if (ORI) return ORI;
          ORI = [];
          const S = SP2.__shapes(), seen = /* @__PURE__ */ new Set();
          for (const type of PIECES) for (const cells of S[type]) {
            const c2 = cells.map(([cx, cy]) => [cx, -cy]).sort((a, b) => a[1] - b[1] || a[0] - b[0]), o = c2.map(([x, k]) => [x - c2[0][0], k - c2[0][1]]), key = type + o.join(";");
            if (!seen.has(key)) {
              seen.add(key);
              ORI.push({ type, c: o });
            }
          }
          return ORI;
        }
        function tilings(rem, free, avail, cap, budget) {
          const n = rem.reduce((a, m) => a + popc(m), 0);
          if (!n) return 1;
          const O = oris(), cnt = {}, stack = [], L = rem.length;
          let found = 0, left = budget;
          const order = () => {
            const n2 = stack.length, after = stack.map(() => []);
            for (let a = 0; a < n2; a++) for (let b = 0; b < n2; b++) if (a !== b && stack[a].some(([x, k]) => stack[b].some(([X, K]) => X === x && K > k))) after[a].push(b);
            const st = new Int8Array(n2);
            const loop = (v) => {
              st[v] = 1;
              for (const w of after[v]) {
                if (st[w] === 1 || st[w] === 0 && loop(w)) return true;
              }
              st[v] = 2;
              return false;
            };
            for (let v = 0; v < n2; v++) if (!st[v] && loop(v)) return false;
            return true;
          };
          const rec = () => {
            if (found >= cap || left-- <= 0) return;
            let k = 0;
            while (k < L && !rem[k]) k++;
            if (k >= L) {
              if (order()) found++;
              return;
            }
            const x = 31 - Math.clz32(rem[k] & -rem[k]);
            for (const o of O) {
              if ((cnt[o.type] | 0) >= (avail[o.type] | 0)) continue;
              for (const [ax, ak] of o.c) {
                const cs = o.c.map(([dx, dk]) => [x + dx - ax, k + dk - ak]);
                let ok = true;
                for (const [X, K] of cs) {
                  if (X < 0 || X >= W3 || K < 0 || K >= L || !((rem[K] | free[K]) >> X & 1) || (K < k || K === k && X < x) && rem[K] >> X & 1) {
                    ok = false;
                    break;
                  }
                }
                if (!ok) continue;
                const was = cs.map(([X, K]) => rem[K] >> X & 1);
                for (const [X, K] of cs) {
                  rem[K] &= ~(1 << X);
                  free[K] &= ~(1 << X);
                }
                cnt[o.type] = (cnt[o.type] | 0) + 1;
                stack.push(cs);
                rec();
                stack.pop();
                cnt[o.type]--;
                cs.forEach(([X, K], i) => {
                  if (was[i]) rem[K] |= 1 << X;
                  else free[K] |= 1 << X;
                });
                if (found >= cap) return;
              }
            }
          };
          rec();
          return found;
        }
        let SLOTW = -1, SLOT = null;
        function slotShapes() {
          if (SLOTW === W3 && SLOT) return SLOT;
          const S = SP2.__shapes();
          SLOT = {};
          SLOTW = W3;
          for (const t of ["s", "z", "l", "j", "i"]) {
            SLOT[t] = [];
            for (let r = 0; r < 4; r++) {
              const m = /* @__PURE__ */ new Map();
              let minx = 9, maxx = -9, miny = 9, maxy = -9;
              for (const [cx, cy] of S[t][r]) {
                m.set(cy, (m.get(cy) || 0) | 1 << cx + 3);
                minx = Math.min(minx, cx);
                maxx = Math.max(maxx, cx);
                miny = Math.min(miny, cy);
                maxy = Math.max(maxy, cy);
              }
              const rs = [...m];
              SLOT[t].push({ rows: rs.map(([dy, b]) => [dy, b]), dy: Int8Array.from(rs.map((e) => e[0])), bm: Int32Array.from(rs.map((e) => e[1])), cx: Int8Array.from(S[t][r].map((e) => e[0])), cy: Int8Array.from(S[t][r].map((e) => e[1])), cells: S[t][r].map(([x, y]) => [x, y]), minx, maxx, miny, maxy });
            }
          }
          return SLOT;
        }
        const SLOT_SEEN = new Int32Array(64 * 128);
        let SLOT_STAMP = 0;
        function spinSlotBonus(rows, node, seq, P) {
          const H2 = rows.length, have = /* @__PURE__ */ new Set(), SL = slotShapes();
          if (node.hold) have.add(node.hold);
          for (let i = node.qi; i < Math.min(seq.length, node.qi + (P.spinLook || 3)); i++) have.add(seq[i]);
          let top = 0;
          while (top < H2 && !rows[top]) top++;
          const y0 = Math.max(0, top - 3), y1 = Math.min(H2, top + 5), covs = [];
          let near = false;
          for (let y = Math.max(1, y0); y < y1; y++) {
            const e = ~rows[y] & FULL;
            let c2 = e & rows[y - 1];
            while (c2) {
              const b = c2 & -c2;
              covs.push(31 - Math.clz32(b), y);
              c2 ^= b;
            }
            if (e && popc(e) <= 4) near = true;
          }
          if (!covs.length || !near) return 0;
          const fits2 = (sh, x, y) => {
            if (x + sh.minx < 0 || x + sh.maxx >= W3 || y + sh.maxy >= H2) return false;
            const dy = sh.dy, bm = sh.bm;
            for (let i = 0; i < dy.length; i++) {
              const yy = y + dy[i];
              if (yy < 0) continue;
              const b = bm[i], m = x >= 3 ? b << x - 3 : b >> 3 - x;
              if (rows[yy] & m) return false;
            }
            return true;
          };
          let best = 0, top1 = 0;
          for (let i = 1; i <= 3; i++) {
            const v = P.spinSlot[i] || 0;
            if (v > top1) top1 = v;
          }
          for (const type of have) {
            const shs = SL[type];
            if (!shs) continue;
            for (let r = 0; r < 4; r++) {
              const sh = shs[r], cxs = sh.cx, cys = sh.cy, dy = sh.dy, bm = sh.bm;
              if (++SLOT_STAMP > 2e9) {
                SLOT_SEEN.fill(0);
                SLOT_STAMP = 1;
              }
              const stamp = SLOT_STAMP;
              for (let k = 0; k < covs.length; k += 2) for (let j = 0; j < cxs.length; j++) {
                const x = covs[k] - cxs[j], y = covs[k + 1] - cys[j], key = (x + 16) * 128 + (y + 16);
                if (key >= 0 && key < SLOT_SEEN.length) {
                  if (SLOT_SEEN[key] === stamp) continue;
                  SLOT_SEEN[key] = stamp;
                }
                if (!fits2(sh, x, y) || fits2(sh, x, y + 1) || fits2(sh, x, y - 1) || fits2(sh, x - 1, y) || fits2(sh, x + 1, y)) continue;
                let lines = 0;
                for (let i = 0; i < dy.length; i++) {
                  const yy = y + dy[i];
                  if (yy < 0) continue;
                  const b = bm[i], m = x >= 3 ? b << x - 3 : b >> 3 - x;
                  if ((rows[yy] | m) === FULL) lines++;
                }
                if (!lines) continue;
                const v = P.spinSlot[Math.min(3, lines)] || 0;
                if (v > best) {
                  best = v;
                  if (best >= top1) return best;
                }
              }
            }
          }
          return best;
        }
        let TPLS = [];
        function setTemplates(list) {
          const out = [];
          for (const [name, s] of list || []) {
            const r0 = String(s).split("/");
            if (r0.some((r) => r.length !== 10)) continue;
            for (const rr of [r0, r0.map((r) => r.split("").reverse().join(""))]) {
              const h = rr.length, ch = (x, y) => y >= 0 && y < h && x >= 0 && x < 10 ? rr[h - 1 - y][x] : "#";
              const need = [], tc = [], free = /* @__PURE__ */ new Set();
              for (let y = 0; y < h; y++) for (let x = 0; x < 10; x++) {
                const c2 = ch(x, y);
                if (c2 === "T") tc.push([x, y]);
                else if (c2 !== ".") need.push([x, y]);
              }
              if (!tc.length) continue;
              for (const [x, y] of need.concat(tc)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (ch(x + dx, y + dy) === ".") free.add(x + dx + "," + (y + dy));
              let lines = 0;
              for (const y of new Set(tc.map((c2) => c2[1]))) {
                let full2 = true;
                for (let x = 0; x < 10; x++) if (ch(x, y) === ".") full2 = false;
                if (full2) lines++;
              }
              if (lines / Math.max(1, Math.round(tc.length / 4)) < 2) continue;
              out.push({ name, h, need, block: tc.concat([...free].map((k) => k.split(",").map(Number))), lines });
            }
          }
          TPLS = out;
          return out.length;
        }
        function tplTargets(rows, seq, P) {
          if (!TPLS.length || W3 !== 10) return null;
          const H2 = rows.length, at = (x, y) => y < 0 ? true : y >= H2 ? false : !!(rows[H2 - 1 - y] >> x & 1);
          let top = 0;
          for (let y = 0; y < H2; y++) if (rows[H2 - 1 - y]) top = y + 1;
          const room = 4 * Math.min(seq.length, P.tplPieces || 6), found = [], only = P.tplOnly ? new Set(P.tplOnly) : null;
          for (const t of TPLS) {
            if (only && !only.has(t.name)) continue;
            for (let oy = -t.h + 1; oy <= top; oy++) {
              let ok = true;
              for (const [x, y] of t.block) if (at(x, oy + y)) {
                ok = false;
                break;
              }
              if (!ok) continue;
              let have = 0, n = 0;
              for (const [x, y] of t.need) {
                if (oy + y < 0) continue;
                n++;
                if (at(x, oy + y)) have++;
              }
              if (!n || n - have > room || have < n * (P.tplMin ?? 0.5)) continue;
              found.push({ t, oy, have, n, score: t.lines * have / n * (P.tplKeep === t.name ? P.tplKeepW || 3 : 1) });
            }
          }
          found.sort((a, b) => b.score - a.score);
          return found.slice(0, P.tplTop || 4);
        }
        function matchTemplates(rows, frac = 1) {
          if (!TPLS.length) return [];
          const H2 = rows.length, at = (x, y) => y < 0 ? true : y >= H2 ? false : !!(rows[H2 - 1 - y] >> x & 1), best = /* @__PURE__ */ new Map();
          let top = 0;
          for (let y = 0; y < H2; y++) if (rows[H2 - 1 - y]) top = y + 1;
          for (const t of TPLS) {
            for (let oy = -t.h + 1; oy <= top; oy++) {
              let ok = true;
              for (const [x, y] of t.block) if (at(x, oy + y)) {
                ok = false;
                break;
              }
              if (!ok) continue;
              let n = 0, have = 0;
              for (const [x, y] of t.need) {
                if (oy + y < 0) continue;
                n++;
                if (at(x, oy + y)) have++;
              }
              if (n < 8 || have < n * frac) continue;
              const f = have / n;
              if (f > (best.get(t.name) || 0)) best.set(t.name, f);
            }
          }
          const out = [...best].map(([name, f]) => ({ name, frac: f })).sort((a, b) => b.frac - a.frac);
          return frac >= 1 ? out.map((o) => o.name) : out;
        }
        const TROT = [[[0, 0], [-1, 0], [1, 0], [0, -1]], [[0, 0], [0, 1], [0, -1], [-1, 0]], [[0, 0], [0, 1], [0, -1], [1, 0]]];
        function holeSlots(rows, P) {
          const H2 = rows.length, raw = SP2.__raw && SP2.__raw();
          if (!raw || W3 !== 10) return null;
          const at = (x, y) => x < 0 || x >= 10 || y < 0 ? true : y >= H2 ? false : !!(rows[H2 - 1 - y] >> x & 1);
          let top = 0;
          for (let y = 0; y < H2; y++) if (rows[H2 - 1 - y]) top = y + 1;
          if (top < 3) return null;
          const colTop = [];
          for (let x = 0; x < 10; x++) {
            let t = 0;
            for (let y = top - 1; y >= 0; y--) if (at(x, y)) {
              t = y + 1;
              break;
            }
            colTop.push(t);
          }
          const out = [], seen = /* @__PURE__ */ new Set();
          for (let ri = 0; ri < 3; ri++) for (let cy = 0; cy < top; cy++) for (let cx = 0; cx < 10; cx++) {
            const c2 = TROT[ri].map(([dx, dy]) => [cx + dx, cy + dy]);
            if (c2.some(([x, y]) => x < 0 || x > 9 || y < 0 || at(x, y))) continue;
            if (!c2.some(([x, y]) => colTop[x] > y + 1)) continue;
            if ([[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([dx, dy]) => at(cx + dx, cy + dy)).length < 3) continue;
            const ys = [...new Set(c2.map((q) => q[1]))];
            if (ys.length < 2) continue;
            const tk = new Set(c2.map(([x, y]) => x + "," + y)), need = [];
            let open = 0, ok = true;
            for (const y of ys) for (let x = 0; x < 10; x++) {
              if (tk.has(x + "," + y)) continue;
              need.push([x, y]);
              if (!at(x, y)) {
                open++;
                if (colTop[x] > y + 1) {
                  ok = false;
                }
              }
            }
            if (!ok || open > (P.holeOpen || 4)) continue;
            const key = c2.map((q) => q.join()).sort().join(";");
            if (seen.has(key)) continue;
            seen.add(key);
            const full2 = rows.slice();
            for (const [x, y] of need) full2[H2 - 1 - y] |= 1 << x;
            let reach = false;
            for (const q of SP2.placements(full2, "t", 4, 19, P.maxTail || 3)) {
              const cs = raw.shapes.t[q.r].map(([a, b]) => q.x + a + "," + (H2 - 1 - (q.y + b))).sort().join(";");
              if (cs === c2.map(([x, y]) => x + "," + y).sort().join(";")) {
                reach = true;
                break;
              }
            }
            if (!reach) continue;
            let have = 0;
            for (const [x, y] of need) if (at(x, y)) have++;
            out.push({ t: { name: "\u7A74\u30B9\u30D4\u30F3 T" + (ys.length === 3 ? "ST" : "SD"), h: 0, lines: ys.length * (P.holeK || 3), block: c2, need }, oy: 0, have, n: need.length, score: ys.length * have / need.length });
          }
          out.sort((a, b) => b.score - a.score);
          return out.slice(0, P.holeTop || 2);
        }
        function tplBonus(rows, T, P) {
          const H2 = rows.length, at = (x, y) => y < 0 ? true : y >= H2 ? false : !!(rows[H2 - 1 - y] >> x & 1);
          let best = 0;
          for (const g of T) {
            let ok = true;
            for (const [x, y] of g.t.block) if (at(x, g.oy + y)) {
              ok = false;
              break;
            }
            if (!ok) continue;
            let have = 0;
            for (const [x, y] of g.t.need) if (g.oy + y >= 0 && at(x, g.oy + y)) have++;
            let v = P.tplW * (have - g.have) * g.t.lines / 2;
            if (have >= g.n) v += P.tplDone * g.t.lines;
            if (v > best) best = v;
          }
          return best;
        }
        const KIND_IX = { tspin1: 0, tspin2: 1, tspin3: 2, tmini: 3, allSpin: 4, quad: 5, digQuad: 6, renQuad: 7 };
        const WP = [
          ["backToBack", 0],
          ["b2bStep", 1],
          ["b2bCap", 2],
          ["charging", 3],
          ["surgeKeep", 4],
          ["chargeAt", 5],
          ["chargeMax", 6],
          ["chargeBase", 7],
          ["b2bBreak", 8],
          ["oppRoom", 9],
          ["breakSafe", 10],
          ["atkW", 11],
          ["b2bRoom", 12],
          ["topQuarter", 13],
          ["topHalf", 14],
          ["height", 19],
          ["maxWell", 20],
          ["wellDepth", 21],
          ["quadClean", 32],
          ["rowTrans", 33],
          ["bump", 34],
          ["bumpSq", 35],
          ["cavity", 36],
          ["cavitySq", 37],
          ["overhang", 38],
          ["overhangSq", 39],
          ["covered", 40],
          ["coveredSq", 41],
          ["deadHole", 42],
          ["protectW", 43],
          ["pcAttack", 44],
          ["pcB2B", 45],
          ["tssNoDig", 47],
          ["tMiniAny", 52],
          ["tMini2", 53],
          ["tMiniSolo", 54],
          ["spinLink", 55],
          ["allSpin", 61],
          ["b2bClear", 62],
          ["spinKeep", 63],
          ["comboW", 64],
          ["clear1", 65],
          ["clear2", 66],
          ["clear3", 67],
          ["renQuad", 68],
          ["digOnlySpecial", 69],
          ["digW", 70],
          ["digSpecial", 71],
          ["followW", 73],
          ["banW", 91],
          ["breakRen", 101],
          ["tank", 102],
          ["tankMin", 103],
          ["cancelSpin", 104],
          ["tankSafe", 105],
          ["tankNeed", 106],
          ["tankW", 107],
          ["renSwitch", 108],
          ["simGarbage", 109],
          ["garbageCap", 110],
          ["wastedT", 111],
          ["renT", 112],
          ["renTPlain", 113],
          ["renHoldT", 114],
          ["tStack", 115],
          ["wastedI", 116],
          ["coverGarb", 117],
          ["merge", 118],
          ["spinLook", 124],
          ["openW", 125],
          ["tplW", 126],
          ["tplDone", 127],
          ["maxTail", 128],
          ["speculate", 129],
          ["maxNodes", 130],
          ["maxIters", 131],
          ["seed", 132]
        ];
        const WSLOT = /* @__PURE__ */ new Map();
        let WTAB = null;
        const numOf = (v) => v == null ? NaN : typeof v === "boolean" ? v ? 1 : 0 : typeof v === "number" ? v : typeof v === "object" ? 1 : Number(v);
        function wasmOk() {
          const m = root.__butterWasm;
          return !!(m && m.tree_begin);
        }
        function wasmTables(m) {
          const raw = SP2.__raw && SP2.__raw();
          if (!raw) return false;
          const mode = SP2.__mode ? SP2.__mode() : { allow180: true, slam: false };
          const key = raw;
          if (WTAB && WTAB.key === key && WTAB.a === mode.allow180 && WTAB.s === mode.slam) return true;
          const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          let k = 0;
          for (const t of PIECES) for (let r = 0; r < 4; r++) for (const [x, y] of raw.shapes[t][r]) {
            io[k++] = x;
            io[k++] = y;
          }
          m.set_cells();
          for (const [set, tab] of [[0, raw.kicks], [1, raw.ikicks || raw.kicks]]) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
            const l = tab && tab[String(a) + String(b)] || [];
            const io2 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
            l.forEach(([x, y], i) => {
              io2[2 * i] = x;
              io2[2 * i + 1] = y;
            });
            m.set_kicks(set, a, b, l.length);
          }
          {
            const io3 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
            let j = 0;
            const c2 = raw.corner;
            for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (let v = 0; v < 4; v++) io3[j++] = c2 && c2[r] && c2[r][i] ? c2[r][i][v] : 0;
            m.set_corner(c2 ? 1 : 0);
          }
          m.set_rules(10, mode.allow180 ? 1 : 0, mode.slam ? 1 : 0);
          WTAB = { key, a: mode.allow180, s: mode.slam };
          return true;
        }
        function wasmBegin(m, P, rows0, rootNode, seq, opens, openOn, TPLT, sig) {
          if (!wasmTables(m)) return -1;
          const pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160);
          pf.fill(NaN);
          for (const [k2, i] of WP) pf[i] = numOf(P[k2]);
          for (let i = 0; i < 4; i++) {
            pf[15 + i] = numOf(P.tslot && P.tslot[i]);
            pf[48 + i] = numOf(P.tspin && P.tspin[i]);
            pf[119 + i] = numOf(P.spinSlot && P.spinSlot[i]);
          }
          for (let i = 0; i < 10; i++) pf[22 + i] = numOf(P.wellColumn && P.wellColumn[i]);
          for (let i = 0; i < 5; i++) pf[56 + i] = numOf(P.clear && P.clear[i]);
          pf[46] = P.style === "cc1" ? 1 : 0;
          pf[72] = P.followKind && KIND_IX[P.followKind] != null ? KIND_IX[P.followKind] : -1;
          pf[82] = P.followBias ? 1 : 0;
          pf[100] = P.ban && P.ban.length || P.kindBias ? 1 : 0;
          for (const k2 in KIND_IX) {
            const i = KIND_IX[k2];
            pf[74 + i] = numOf(P.followBias && P.followBias[k2]);
            pf[83 + i] = P.ban && P.ban.includes(k2) ? 1 : 0;
            pf[92 + i] = numOf(P.kindBias && P.kindBias[k2]);
          }
          pf[123] = P.spinSlot ? 1 : 0;
          pf[133] = P.protect ? 1 : 0;
          pf[150] = rootNode.pend;
          pf[151] = openOn ? 1 : 0;
          const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          let k = 0;
          for (let y = 0; y < 40; y++) io[k++] = rows0[y];
          io[40] = rootNode.hold ? PIECES.indexOf(rootNode.hold) : -1;
          io[41] = rootNode.b2b;
          io[42] = rootNode.combo;
          io[43] = rootNode.g;
          io[44] = seq.length;
          k = 45;
          for (const t of seq) io[k++] = PIECES.indexOf(t);
          const holes = P.garbageHoles || [];
          io[k++] = holes.length;
          for (const h of holes) io[k++] = h;
          const pr = P.protect || [];
          io[k++] = pr.length;
          for (const v of pr) io[k++] = v;
          const ops = openOn ? opens : [];
          io[k++] = ops.length;
          for (const o of ops) {
            const L = o.rows.length;
            io[k++] = L;
            for (let i = 0; i < L; i++) io[k++] = o.rows[i];
            for (let i = 0; i < L; i++) io[k++] = o.empty[i] || 0;
          }
          const T = TPLT && TPLT.length ? TPLT : [];
          io[k++] = T.length;
          for (const g of T) {
            io[k++] = g.t.lines;
            io[k++] = g.oy;
            io[k++] = g.have;
            io[k++] = g.n;
            io[k++] = g.t.block.length;
            for (const [x, y] of g.t.block) {
              io[k++] = x;
              io[k++] = y;
            }
            io[k++] = g.t.need.length;
            for (const [x, y] of g.t.need) {
              io[k++] = x;
              io[k++] = y;
            }
          }
          let slot = WSLOT.get(P.reuseKey);
          if (slot === void 0) {
            slot = WSLOT.size % 4;
            WSLOT.set(P.reuseKey, slot);
          }
          const last = WSLOT.get(" sig" + slot);
          WSLOT.set(" sig" + slot, sig);
          return { slot, reused: m.tree_begin(slot, P.reuse ? 1 : 0, last === sig ? 1 : 0) };
        }
        function wasmChildren(m, slot) {
          const n = m.tree_children(slot), io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536), ev = new Float64Array(m.memory.buffer, m.out_ptr(), 4096), pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160), out = [];
          for (let i = 0; i < n; i++) {
            const k = i * 49, rows = Array.from(io.subarray(k + 9, k + 49));
            out.push({ move: { x: io[k], y: io[k + 1], r: io[k + 2], type: PIECES[io[k + 3]], hold: !!io[k + 4], spin: io[k + 5] }, dead: !!io[k + 6], rows, eval: ev[2 * i], pend: ev[2 * i + 1] });
          }
          return { list: out, nodes: pf[140], iters: pf[141], depth: pf[142], reused: pf[143] };
        }
        let WTPLS = null, WNAMES = null;
        function wasmTplTargets(m, rows0, seq, P) {
          if (!TPLS.length) return null;
          if (WTPLS !== TPLS) {
            let n = 1;
            for (const t of TPLS) n += 4 + 2 * t.block.length + 2 * t.need.length;
            const ptr = m.big_ptr(n), io2 = new Int32Array(m.memory.buffer, ptr, n);
            let k2 = 0;
            io2[k2++] = TPLS.length;
            for (const t of TPLS) {
              io2[k2++] = t.h;
              io2[k2++] = t.lines;
              io2[k2++] = t.block.length;
              for (const [x, y] of t.block) {
                io2[k2++] = x;
                io2[k2++] = y;
              }
              io2[k2++] = t.need.length;
              for (const [x, y] of t.need) {
                io2[k2++] = x;
                io2[k2++] = y;
              }
            }
            m.set_templates();
            WNAMES = /* @__PURE__ */ new Map();
            const io22 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
            TPLS.forEach((t, i) => {
              if (!WNAMES.has(t.name)) WNAMES.set(t.name, WNAMES.size);
              io22[i] = WNAMES.get(t.name);
            });
            m.set_template_names(TPLS.length);
            WTPLS = TPLS;
          }
          const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          for (let y = 0; y < 40; y++) io[y] = rows0[y];
          const only = P.tplOnly ? new Set(P.tplOnly) : null;
          TPLS.forEach((t, i) => {
            io[40 + i] = only && !only.has(t.name) ? 0 : 1;
          });
          const pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160);
          pf[152] = numOf(P.tplPieces);
          pf[153] = P.tplMin == null ? NaN : P.tplMin;
          pf[154] = numOf(P.tplKeepW);
          const keep = P.tplKeep != null && WNAMES.has(P.tplKeep) ? WNAMES.get(P.tplKeep) : -1;
          const k = m.tpl_targets(seq.length, keep, P.tplTop || 4), io3 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536), sc = new Float64Array(m.memory.buffer, m.out_ptr(), 4096), out = [];
          for (let i = 0; i < k; i++) out.push({ t: TPLS[io3[i * 4]], oy: io3[i * 4 + 1], have: io3[i * 4 + 2], n: io3[i * 4 + 3], score: sc[i] });
          return out;
        }
        const REUSE = /* @__PURE__ */ new Map();
        function sameRows(a, b) {
          if (a.length !== b.length) return false;
          for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
          return true;
        }
        function create(engine, state, options = {}) {
          const P = { ...DEFAULTS, ...root.__treePlannerParams || {}, ...options };
          if (!SP2.load(engine, String(P.kickset || "SRS+"))) return null;
          if (SP2.useRules) SP2.useRules({ allow180: P.allow180 !== false, slam: !!P.slam });
          {
            const w = SP2.setWidth ? SP2.setWidth(state.board[0]?.length || 10) : 10;
            if (w !== W3) {
              W3 = w;
              FULL = (1 << W3) - 1;
            }
            if (W3 !== 10) P.openers = null;
          }
          const H2 = state.board.length, rows0 = new Array(H2);
          for (let y = 0; y < H2; y++) {
            let m = 0;
            for (let x = 0; x < W3; x++) if (state.board[y][x] !== null) m |= 1 << x;
            rows0[y] = m;
          }
          const seq = [String(state.falling).toLowerCase(), ...(state.queue || []).map((t) => String(t).toLowerCase())].filter((t) => PIECES.includes(t));
          const holdOk = state.holdAllowed !== false, rand = rng(P.seed), holes = (P.garbageHoles || []).slice();
          const g0 = Math.max(0, Number(P.gRows) || 0);
          let rootNode = {
            rows: rows0,
            hold: state.hold ? String(state.hold).toLowerCase() : null,
            qi: 0,
            b2b: Math.max(0, state.b2b | 0),
            combo: Math.max(0, state.combo | 0),
            pend: Math.max(0, Number(P.incoming) || 0),
            g: g0,
            gi: 0,
            acc: 0,
            eval: 0,
            children: null,
            spec: null,
            depth: 0
          };
          let rootCells = 0;
          for (const m of rows0) if (m) rootCells += popc(m);
          const TPLT0 = P.tplW ? W3 === 10 && H2 === 40 && !P.noWasm && wasmOk() ? wasmTplTargets(root.__butterWasm, rows0, seq, P) : tplTargets(rows0, seq, P) : null;
          const HSL = P.tplW && P.holeSlot ? holeSlots(rows0, P) : null;
          const TPLT = HSL && HSL.length ? (TPLT0 || []).concat(HSL) : TPLT0;
          const opens = (P.openers || []).map((o) => {
            const rows = o.rows || o;
            return { rows, empty: o.empty || rows.map(() => 0), book: o.book || null, n: o.n || 1 };
          }).filter(() => P.openLive !== void 0 ? !!P.openLive : !g0), openOn = opens.length > 0;
          const seen = /* @__PURE__ */ new Map();
          let nodes = 0, done = false, spent = 0, best = null, maxDepth = 0, iters = 0;
          const pieceAt = (i, extra) => i < seq.length ? seq[i] : extra;
          const sig = JSON.stringify([openOn, P.followKind, P.followBias, P.protect, P.kindBias, P.ban, P.style, P.tank, P.tankSafe, P.charging]);
          let reused = 0;
          const WM = !P.noWasm && wasmOk() && W3 === 10 && H2 === 40 ? root.__butterWasm : null;
          let WS = null;
          if (WM) {
            const b = wasmBegin(WM, P, rows0, rootNode, seq, opens, openOn, TPLT, sig);
            if (b && b !== -1) WS = b;
          }
          if (P.reuse && !WS) {
            const prev = REUSE.get(P.reuseKey);
            REUSE.delete(P.reuseKey);
            if (prev && prev.sig === sig && prev.root.children) for (const c2 of prev.root.children) {
              if (c2.dead || c2.hold !== rootNode.hold || c2.b2b !== rootNode.b2b || c2.combo !== rootNode.combo || c2.pend !== rootNode.pend || !sameRows(c2.rows, rows0)) continue;
              const left = prev.seq.slice(c2.qi);
              let ok = left.length <= seq.length;
              for (let i = 0; ok && i < left.length; i++) if (left[i] !== seq[i]) ok = false;
              if (!ok) continue;
              const shift = c2.qi, walk = (n, mv) => {
                n.qi -= shift;
                n.depth--;
                if (n.depth === 1) mv = n.own;
                n.move = mv;
                if (n.spec && n.qi < seq.length) {
                  n.children = n.spec[seq[n.qi]] || null;
                  n.spec = null;
                }
                let k = 0;
                if (n.children) for (const ch of n.children) {
                  walk(ch, mv);
                  k++;
                }
                if (n.spec) for (const t in n.spec) for (const ch of n.spec[t]) walk(ch, mv);
                if (n.children && n.children.length) n.children.sort((a, b) => b.eval - a.eval);
                if (n.spec) for (const t in n.spec) n.spec[t].sort((a, b) => b.eval - a.eval);
                if (n.children || n.spec) n.eval = score(n);
                reused++;
              };
              walk(c2, null);
              c2.depth = 0;
              c2.move = void 0;
              c2.parent = null;
              rootNode = c2;
              break;
            }
            if (root.__reuseDbg && prev) {
              const why = !reused && prev.root.children ? prev.root.children.map((c2) => sameRows(c2.rows, rows0) ? c2.hold !== rootNode.hold ? "hold" : c2.b2b !== rootNode.b2b ? "b2b" : c2.combo !== rootNode.combo ? "combo" : c2.pend !== rootNode.pend ? "pend" : "seq" : null).find(Boolean) || "board" : null;
              root.__reuseDbg(reused ? "ok" : prev.sig !== sig ? "sig" : why);
            }
          }
          function expandWith(node, cur, next) {
            const out2 = [];
            const opts = [[cur, node.hold, 1, false]];
            if (holdOk) {
              if (node.hold && node.hold !== cur) opts.push([node.hold, cur, 1, true]);
              else if (!node.hold && next) opts.push([next, cur, 2, true]);
            }
            for (const [type, hold, adv, held] of opts) {
              for (const p of SP2.placements(node.rows, type, 4, 19, P.maxTail)) {
                const r = lock(node.rows, type, p, node.g);
                const c2 = child(node, type, p, r, hold, adv, held);
                nodes++;
                if (c2) out2.push(c2);
              }
            }
            return out2;
          }
          function child(node, type, p, r, hold, adv, held) {
            let rew = 0;
            if (P.protect && !r.lines) {
              const H3 = r.rows.length;
              for (let k = 0; k < P.protect.length; k++) if (r.rows[H3 - 1 - k] & P.protect[k]) {
                rew -= P.protectW;
                break;
              }
            }
            let b2b = node.b2b, combo = node.combo, pend = node.pend, g = node.g - r.dug, rows = r.rows, gi = node.gi, brk = !!node.brk;
            const fullT = type === "t" && p.spin === 2;
            if (r.lines) {
              combo++;
              const special = p.spin || r.lines === 4;
              let atk = SP2.attackOf(type, p.spin, r.lines, b2b, combo);
              if (!special && b2b > 0) {
                if (P.charging && b2b > P.chargeAt) atk += b2b - P.chargeAt + P.chargeBase;
                b2b = 0;
              }
              if (special) b2b++;
              let pc = true;
              for (let y = 0; y < rows.length; y++) if (rows[y]) {
                pc = false;
                break;
              }
              if (pc) {
                atk += P.pcAttack;
                b2b += P.pcB2B;
              }
              if (P.style === "cc1") {
                const b2bBefore = node.b2b, rew0 = rew;
                if (fullT) rew += r.lines === 1 && P.tssNoDig != null && !r.dug ? P.tssNoDig : P.tspin[Math.min(3, r.lines)];
                else if (type === "t" && p.spin === 1) {
                  if (P.tMiniAny != null) {
                    if (!(P.tMini2 && r.lines >= 2)) rew += P.tMiniAny;
                  } else if (combo < 2) rew += P.tMiniSolo;
                } else if (p.spin && P.spinLink != null) rew += P.spinLink;
                else {
                  rew += P.clear[Math.min(4, r.lines)];
                  if (p.spin) rew += P.allSpin;
                }
                if (special && b2bBefore > 0) rew += P.b2bClear;
                if (p.spin && type !== "t" && b2bBefore > 0 && P.spinKeep) rew += P.spinKeep;
                if (p.spin && type !== "t") {
                  const cap = 0.5 * P.tspin[2], got = rew - rew0;
                  if (got > cap) rew -= got - cap;
                }
                rew += P.comboW * COMBO_G[Math.min(11, combo - 1)];
                if (pc) rew += P.atkW * P.pcAttack;
                if (!special && b2bBefore > P.chargeAt && P.charging) rew += P.atkW * (b2bBefore - P.chargeAt + P.chargeBase);
              } else {
                rew += P.atkW * atk;
                if (!p.spin && r.lines < 4 && combo < 2) rew += [0, P.clear1, P.clear2, P.clear3][r.lines];
                if (type === "t" && p.spin === 1 && combo < 2) rew += P.tMiniSolo;
              }
              if (r.lines === 4 && combo >= 2 && node.g > 0) rew += P.renQuad;
              if (!(P.digOnlySpecial && node.b2b > 0 && !(p.spin || r.lines === 4))) rew += P.digW * r.dug;
              if (P.digSpecial && r.dug && (p.spin || r.lines === 4)) rew += P.digSpecial * r.dug;
              if (P.followKind && kindOf2(type, p.spin, r.lines, r.dug, combo, node.g) === P.followKind) rew += P.followW;
              if (P.followBias) {
                const k = kindOf2(type, p.spin, r.lines, r.dug, combo, node.g);
                if (k && P.followBias[k]) rew += P.followW * P.followBias[k];
              }
              if (P.ban && P.ban.length || P.kindBias) {
                const k = kindOf2(type, p.spin, r.lines, r.dug, combo, node.g);
                if (k) {
                  if (P.ban && P.ban.includes(k)) rew -= P.banW;
                  if (P.kindBias && P.kindBias[k]) rew += P.kindBias[k];
                }
              }
              if (P.b2bBreak && r.lines) {
                const special2 = p.spin || r.lines === 4;
                const kills = P.oppRoom != null && P.charging && node.b2b > P.chargeAt && node.b2b - P.chargeAt + P.chargeBase >= P.oppRoom;
                let t0 = node._top;
                if (t0 === void 0) {
                  t0 = 0;
                  const h0 = heightsOf(node.rows);
                  for (let x = 0; x < W3; x++) if (h0[x] > t0) t0 = h0[x];
                  node._top = t0;
                }
                const danger = t0 + node.pend >= P.breakSafe;
                if ((kills || danger) && !special2 && node.b2b > P.chargeAt && P.charging) rew += 3e3 * Math.max(0, 1 - 0.3 * node.depth);
                if (!special2 && node.b2b > 0 && !kills && !danger) {
                  rew -= P.b2bBreak;
                  brk = true;
                }
                if (brk && (combo >= P.breakRen || r.lines === 4 && combo >= 2)) {
                  rew += P.b2bBreak;
                  brk = false;
                }
              }
              if (P.tank && pend > 0 && atk > 0 && !(P.tankMin && node.combo >= 2)) {
                const h = heightsOf(rows);
                let top = 0;
                for (let x = 0; x < W3; x++) if (h[x] > top) top = h[x];
                if (P.tankMin && pend < P.tankMin) {
                  if (P.cancelSpin && p.spin && type !== "t") rew += P.cancelSpin * Math.min(pend, atk);
                } else if (top + pend <= P.tankSafe && (!P.tankNeed || b2b >= 2 || findTslot(rows, h))) rew -= P.tankW * Math.min(pend, atk);
              }
              pend = Math.max(0, pend - atk);
            } else {
              if (P.renSwitch && node.combo >= 2) {
                const s = findTslot(rows, heightsOf(rows));
                if (s && s.lines >= 2) {
                  const ts = SP2.attackOf("t", 2, s.lines, b2b, 1), last = SP2.attackOf("i", 0, 1, 0, node.combo + 1);
                  if (ts > last) rew += P.renSwitch * (ts - last);
                }
              }
              combo = 0;
              brk = false;
              if (P.simGarbage && pend > 0) {
                const n2 = Math.min(pend, P.garbageCap) | 0;
                if (n2 > 0) {
                  const hc = holes[gi] ?? wellOf(rows);
                  gi++;
                  rows = addGarbage(rows, n2, hc);
                  pend -= n2;
                  g += n2;
                }
              }
            }
            if (type === "t" && !(fullT && r.lines) && !(r.lines && combo >= 2)) rew += P.wastedT;
            if (P.renT || P.renTPlain || P.renHoldT) {
              if (r.lines && combo >= 2) {
                if (fullT && P.renT) rew += P.renT;
                else if (type === "t" && !p.spin && P.renTPlain) rew += P.renTPlain;
              }
              if (!r.lines && node.combo >= 2 && hold === "t" && P.renHoldT) rew += P.renHoldT;
            }
            if (node.combo < 2) {
              if (!r.lines && type === "t" && P.tStack) rew += P.tStack;
              if (type === "i" && P.wastedI && !(r.lines === 4 || p.spin && r.lines)) rew += P.wastedI;
            }
            if (P.coverGarb && g > 0) {
              const cov = (rs, gg) => {
                const H3 = rs.length, t = H3 - gg;
                if (t <= 0 || t >= H3) return 0;
                const hc = ~rs[t] & (1 << W3) - 1;
                if (!hc) return 0;
                for (let y = 0; y < t; y++) if (rs[y] & hc) return 1;
                return 0;
              };
              if (cov(rows, g) && !cov(node.rows, node.g)) rew += P.coverGarb;
            }
            const qi = node.qi + adv;
            const n = {
              rows,
              hold,
              qi,
              b2b,
              combo,
              pend,
              g,
              gi,
              brk,
              acc: node.acc + rew,
              eval: 0,
              children: null,
              spec: null,
              parent: node,
              depth: node.depth + 1,
              own: { x: p.x, y: p.y, r: p.r, type, hold: held, spin: p.spin },
              dead: rows[0] !== 0 || rows[1] !== 0
            };
            n.move = node.depth === 0 ? n.own : node.move;
            if (P.merge) {
              let h1 = 2166136261, h2 = qi * 31 + b2b * 7 + combo * 3 + pend * 131 + (hold ? hold.charCodeAt(0) : 0);
              for (let y = 0; y < rows.length; y++) {
                const v = rows[y];
                if (!v) continue;
                h1 = Math.imul(h1 ^ v ^ y << 10, 16777619);
                h2 = h2 * 33 + v + y | 0;
              }
              const k = h1 + ":" + h2, prev = seen.get(k);
              if (prev !== void 0 && prev >= n.acc) return null;
              seen.set(k, n.acc);
            }
            n.tAhead = seq.indexOf("t", qi) >= 0;
            n.eval = n.dead ? -1e9 : n.acc + boardValue(rows, n, P) + (openOn && !g ? openBonus(rows) : 0) + (TPLT && TPLT.length ? tplBonus(rows, TPLT, P) : 0) + (P.spinSlot ? spinSlotBonus(rows, n, seq, P) : 0);
            return n;
          }
          function openBonus(rows) {
            let best2 = Infinity;
            const H3 = rows.length;
            for (const o of opens) {
              const t = o.rows;
              let s = 0;
              for (let k = 0; k < t.length && k < H3; k++) s += popc(t[k] & ~rows[H3 - 1 - k]) + popc(o.empty[k] & rows[H3 - 1 - k]);
              if (s < best2) best2 = s;
            }
            return -P.openW * best2 / 4;
          }
          function wellOf(rows) {
            const h = heightsOf(rows);
            let w = 0;
            for (let x = 1; x < W3; x++) if (h[x] <= h[w]) w = x;
            return w;
          }
          function expand(node) {
            const cur = pieceAt(node.qi, null);
            if (cur) {
              node.children = expandWith(node, cur, pieceAt(node.qi + 1, null));
              node.children.sort((a, b) => b.eval - a.eval);
              return;
            }
            if (!P.speculate) {
              node.children = [];
              return;
            }
            const known = seq.slice(0, node.qi);
            node.spec = {};
            for (const t of nextPossible(known.length ? known : seq)) {
              const l = expandWith(node, t, null);
              l.sort((a, b) => b.eval - a.eval);
              node.spec[t] = l;
            }
            node.children = [];
          }
          function score(node) {
            if (node.spec) {
              const ks = Object.keys(node.spec);
              let s = 0, n = 0;
              for (const k of ks) {
                const l = node.spec[k];
                if (l.length) {
                  s += l[0].eval;
                  n++;
                }
              }
              return n ? s / n : -1e9;
            }
            if (node.children && node.children.length) return node.children[0].eval;
            return node.eval;
          }
          function pick(list) {
            let tot = 0;
            const k = Math.min(list.length, 8);
            for (let i = 0; i < k; i++) tot += 1 / ((i + 1) * (i + 1));
            let r = rand() * tot;
            for (let i = 0; i < k; i++) {
              r -= 1 / ((i + 1) * (i + 1));
              if (r <= 0) return list[i];
            }
            return list[0];
          }
          function iterate() {
            let node = rootNode;
            const path = [node];
            while (true) {
              if (node.spec) {
                const ks = Object.keys(node.spec).filter((k) => node.spec[k].length);
                if (!ks.length) break;
                node = pick(node.spec[ks[rand() * ks.length | 0]]);
              } else if (node.children && node.children.length) node = pick(node.children.filter((c2) => !c2.dead).length ? node.children : node.children);
              else if (node.children) break;
              else {
                expand(node);
                break;
              }
              path.push(node);
              if (node.dead) break;
            }
            iters++;
            if (node.depth > maxDepth) maxDepth = node.depth;
            for (let i = path.length - 1; i >= 0; i--) {
              const n = path[i];
              if (n.children && (n.children.length || n.spec)) {
                if (n.spec) for (const k in n.spec) n.spec[k].sort((a, b) => b.eval - a.eval);
                else n.children.sort((a, b) => b.eval - a.eval);
                n.eval = score(n);
              }
            }
            return path.length === 1 && rootNode.children && !rootNode.children.length;
          }
          function openPlan(list) {
            if (!openOn) return null;
            const H3 = rows0.length, D0 = rootCells / 4 + (rootNode.hold ? 1 : 0);
            const tEnd = Math.min(performance.now() + P.openMs, hardEnd);
            const better = (a, b) => a.ok !== b.ok ? a.ok > b.ok : a.g !== b.g ? a.g > b.g : a.ways > b.ways;
            let best2 = null;
            for (const o of opens) {
              const t = o.rows, e = o.empty, L = t.length;
              const bad = (rows) => {
                for (let k = 0; k < e.length; k++) if (rows[H3 - 1 - k] & e[k]) return true;
                return false;
              };
              const need = (rows) => {
                let c2 = 0;
                for (let k = 0; k < L; k++) c2 += popc(t[k] & ~rows[H3 - 1 - k]);
                return c2;
              };
              if (bad(rows0) || !need(rows0)) continue;
              const blocked = (rows) => {
                const top = new Int8Array(W3).fill(-1);
                for (let x = 0; x < W3; x++) for (let k = H3 - 1; k >= 0; k--) if (rows[H3 - 1 - k] >> x & 1) {
                  top[x] = k;
                  break;
                }
                let c2 = 0;
                for (let k = 0; k < L; k++) {
                  const row = rows[H3 - 1 - k];
                  for (let x = 0; x < W3; x++) {
                    if (!(t[k] >> x & 1) || row >> x & 1 || top[x] < k) continue;
                    let ok = false;
                    for (const dir of [-1, 1]) for (let s = 1, X = x + dir; s <= 3 && X >= 0 && X < W3 && !(row >> X & 1); s++, X += dir) if (top[X] < k) {
                      ok = true;
                      break;
                    }
                    if (!ok) c2++;
                  }
                }
                return c2;
              };
              const memo = /* @__PURE__ */ new Map(), tmemo = /* @__PURE__ */ new Map();
              let budget = P.openBudget;
              const leaf = (rows, hold, qi) => {
                const left = seq.slice(qi), key = rows.join(",") + "|" + hold + "|" + left.join("");
                let w = tmemo.get(key);
                if (w === void 0) {
                  const rem = [], free = [];
                  for (let k = 0; k < L + 1; k++) {
                    const b = rows[H3 - 1 - k] || 0, tk = t[k] || 0;
                    rem.push(tk & ~b);
                    free.push(FULL & ~tk & ~(e[k] || 0) & ~b);
                  }
                  const n = Math.ceil(rem.reduce((a, m) => a + popc(m), 0) / 4) + 2, avail = {};
                  for (const x of left) avail[x] = (avail[x] || 0) + 1;
                  if (hold) avail[hold] = (avail[hold] || 0) + 1;
                  const gl = D0 + seq.length - 1, B = Math.floor(gl / 7), inB = /* @__PURE__ */ new Set();
                  for (let j = 0; j < seq.length; j++) if (Math.floor((D0 + j) / 7) === B) inB.add(seq[j]);
                  const restN = 6 - gl % 7;
                  if (restN > 0) {
                    for (const x of PIECES) if (!inB.has(x)) avail[x] = (avail[x] || 0) + 1;
                  }
                  const bags = Math.max(0, Math.ceil((n - left.length - (hold ? 1 : 0) - restN) / 7));
                  if (bags) for (const x of PIECES) avail[x] = (avail[x] || 0) + bags;
                  avail.t = 0;
                  w = performance.now() > tEnd ? 0 : tilings(rem, free, avail, 4, 400);
                  tmemo.set(key, w);
                }
                return { ok: w > 0 ? 1 : 0, g: 0, ways: w };
              };
              const tKeep = !(rootNode.hold === "t" && seq[0] === "t");
              const tall = (rows) => {
                for (let k = L + 1; k < H3; k++) if (rows[H3 - 1 - k]) return true;
                return false;
              };
              const okMove = (rows, type, p) => {
                const r = lock(rows, type, p, 0);
                if (r.lines || bad(r.rows) || tall(r.rows)) return null;
                if (type === "t" && tKeep) return null;
                if (blocked(r.rows) > blocked(rows)) return null;
                return r;
              };
              const dfs = (rows, hold, qi) => {
                const cur = qi < P.openDepth ? seq[qi] : null;
                if (!cur || budget-- <= 0 || performance.now() > tEnd) return leaf(rows, hold, qi);
                const key = rows.join(",") + "|" + hold + "|" + qi;
                if (memo.has(key)) return memo.get(key);
                let out2 = leaf(rows, hold, qi);
                const opts = [[cur, hold, qi + 1]];
                if (holdOk) {
                  if (hold && hold !== cur) opts.push([hold, cur, qi + 1]);
                  else if (!hold && seq[qi + 1]) opts.push([seq[qi + 1], cur, qi + 2]);
                }
                const n02 = need(rows);
                for (const [type, h2, q2] of opts) for (const p of SP2.placements(rows, type, 4, 19, P.maxTail)) {
                  const r = okMove(rows, type, p);
                  if (!r) continue;
                  const sub = dfs(r.rows, h2, q2), v = { ok: sub.ok, g: sub.g + n02 - need(r.rows), ways: sub.ways };
                  if (better(v, out2)) out2 = v;
                }
                memo.set(key, out2);
                return out2;
              };
              const n0 = need(rows0);
              for (const c2 of list) {
                if (c2.dead) continue;
                if (performance.now() > tEnd) break;
                const m = c2.move;
                const r = okMove(rows0, m.type, m);
                if (!r) continue;
                const h2 = m.hold ? rootNode.hold ? seq[0] : seq[0] : rootNode.hold, q2 = m.hold && !rootNode.hold ? 2 : 1;
                const sub = dfs(r.rows, h2, q2), v = { ok: sub.ok, g: sub.g + n0 - need(r.rows), ways: sub.ways, c: c2 };
                if (v.ok && (!best2 || better(v, best2))) best2 = v;
              }
            }
            if (root.__openDbg) root.__openDbg(best2 && { g: best2.g, ways: best2.ways, type: best2.c.move.type }, rootCells);
            return best2 ? best2.c : null;
          }
          function bookPlan(list) {
            if (!openOn) return null;
            const H3 = rows0.length, S = SP2.__shapes();
            let doneAny = false;
            const picks = [];
            const tEnd = Math.min(performance.now() + P.openMs, hardEnd);
            const sq = seq.slice();
            {
              const D0 = Math.round(rootCells / 4) + (rootNode.hold ? 1 : 0), at = (D0 + sq.length) % 7;
              if (at === 6) {
                const inB = new Set(sq.slice(sq.length - 6));
                const left = PIECES.filter((t) => !inB.has(t));
                if (left.length === 1) sq.push(left[0]);
              }
            }
            for (const o of opens) {
              const B = o.book;
              if (!B || !B.length) continue;
              const e = o.empty, L = o.rows.length;
              const rb = new Array(L + 6);
              for (let k = 0; k < L + 6; k++) rb[k] = rows0[H3 - 1 - k] || 0;
              let bad = false;
              for (let k = 0; k < e.length; k++) if (rb[k] & e[k]) {
                bad = true;
                break;
              }
              if (bad) continue;
              let done2 = 0;
              for (let i = 0; i < B.length && !bad; i++) {
                let f = 0;
                for (const [x, k] of B[i].c) if (rb[k] >> x & 1) f++;
                if (f === 4) done2 |= 1 << i;
                else if (f) bad = true;
              }
              if (bad) continue;
              if (done2 === (1 << B.length) - 1) {
                doneAny = true;
                continue;
              }
              const dep = B.map((q, i) => {
                let m = 0;
                B.forEach((r, j) => {
                  if (j !== i && q.c.some(([x, k]) => r.c.some(([X, K]) => X === x && K < k))) m |= 1 << j;
                });
                return m;
              });
              const rmemo = /* @__PURE__ */ new Map();
              const reach = (rows, i) => {
                const key = i + "|" + rows.join(",");
                let v = rmemo.get(key);
                if (v !== void 0) return v;
                if (performance.now() > tEnd) return false;
                const full2 = new Array(H3).fill(0);
                for (let k = 0; k < rows.length; k++) full2[H3 - 1 - k] = rows[k];
                v = false;
                for (const q of SP2.placements(full2, B[i].t, 4, 19, P.maxTail)) {
                  const cs = S[B[i].t][q.r];
                  if (B[i].c.every(([x, k]) => cs.some(([cx, cy]) => q.x + cx === x && H3 - 1 - (q.y + cy) === k))) {
                    v = true;
                    break;
                  }
                }
                rmemo.set(key, v);
                return v;
              };
              const fits2 = (rows, i) => {
                let sup = false, drop = true;
                for (const [x, k] of B[i].c) {
                  if (rows[k] >> x & 1) return 0;
                  if (k === 0 || rows[k - 1] >> x & 1) sup = true;
                  if (drop) {
                    for (let K = k + 1; K < rows.length; K++) if (rows[K] >> x & 1) {
                      drop = false;
                      break;
                    }
                  }
                }
                return !sup ? 0 : drop ? 2 : 1;
              };
              const can = (rows, dn, i) => {
                if (dn >> i & 1) return false;
                const f = fits2(rows, i);
                if (!f || f === 1 && !reach(rows, i)) return false;
                if ((dep[i] & ~dn) !== 0) {
                  const n = put(rows, i);
                  for (let j = 0; j < B.length; j++) if (dep[i] >> j & 1 && !(dn >> j & 1)) {
                    const g = fits2(n, j);
                    if (g === 1 && !reach(n, j)) return false;
                  }
                }
                return true;
              };
              const put = (rows, i) => {
                const n = rows.slice();
                for (const [x, k] of B[i].c) n[k] |= 1 << x;
                return n;
              };
              const memo = /* @__PURE__ */ new Map();
              const dfs = (rows, dn, hold, qi) => {
                const cur = sq[qi];
                if (!cur) return 0;
                const key = dn + "|" + hold + "|" + qi;
                if (memo.has(key)) return memo.get(key);
                if (performance.now() > hardEnd) return 0;
                let best3 = 0;
                const opts = [[cur, hold, qi + 1]];
                if (holdOk) {
                  if (hold && hold !== cur) opts.push([hold, cur, qi + 1]);
                  else if (!hold && sq[qi + 1]) opts.push([sq[qi + 1], cur, qi + 2]);
                }
                for (const [type, h2, q2] of opts) {
                  let placed = false;
                  for (let i = 0; i < B.length; i++) if (B[i].t === type && can(rows, dn, i)) {
                    placed = true;
                    const v = 1 + dfs(put(rows, i), dn | 1 << i, h2, q2);
                    if (v > best3) best3 = v;
                  }
                  if (!placed && (type !== "t" || h2 === "t")) {
                    const v = dfs(rows, dn, h2, q2) - 0.01;
                    if (v > best3) best3 = v;
                  }
                }
                memo.set(key, best3);
                return best3;
              };
              const rem = new Array(L + 6).fill(0);
              for (let i = 0; i < B.length; i++) if (!(done2 >> i & 1)) for (const [x, k] of B[i].c) rem[k] |= 1 << x;
              const tKeep = !(rootNode.hold === "t" && seq[0] === "t");
              let best2 = null;
              const DBG = root.__bookDbg ? { cover: 0, slot: 0, tall: 0, over: 0, tk: 0, dep: 0, lines: 0, free: 0 } : null;
              for (const c2 of list) {
                if (c2.dead) continue;
                if (best2 && performance.now() > tEnd || performance.now() > hardEnd) break;
                const m = c2.move, cells = S[m.type][m.r].map(([cx, cy]) => [m.x + cx, H3 - 1 - (m.y + cy)]);
                if (cells.some(([x, k]) => k < 0 || k >= L + 6)) continue;
                const r = lock(rows0, m.type, m, 0);
                if (r.lines) continue;
                const h2 = m.hold ? seq[0] : rootNode.hold, q2 = m.hold && !rootNode.hold ? 2 : 1;
                let bi = -1;
                for (let i = 0; i < B.length; i++) if (!(done2 >> i & 1) && B[i].t === m.type && B[i].c.every(([x, k]) => cells.some(([X, K]) => X === x && K === k))) {
                  bi = i;
                  break;
                }
                let v;
                if (bi >= 0) {
                  if (!can(rb, done2, bi)) continue;
                  v = 1 + dfs(put(rb, bi), done2 | 1 << bi, h2, q2) + (m.type === "t" ? 5e-3 : 0) + (m.hold ? 0 : 1e-3);
                } else {
                  if (m.type === "t" && tKeep) {
                    if (DBG) DBG.tk++;
                    continue;
                  }
                  let ok = true;
                  for (const [x, k] of cells) {
                    if (rem[k] >> x & 1 || (e[k] || 0) >> x & 1 || k > L + 3) {
                      ok = false;
                      if (DBG) DBG[rem[k] >> x & 1 ? "cover" : (e[k] || 0) >> x & 1 ? "slot" : "tall"]++;
                      break;
                    }
                    for (let K = 0; K < k; K++) if (rem[K] >> x & 1) {
                      ok = false;
                      if (DBG) DBG.over++;
                      break;
                    }
                    if (!ok) break;
                  }
                  if (ok) for (const [x, k] of cells) {
                    if (k > 0 && k <= L && !(rb[k - 1] >> x & 1) && !cells.some(([X, K]) => X === x && K === k - 1)) {
                      ok = false;
                      if (DBG) DBG.hole = (DBG.hole | 0) + 1;
                      break;
                    }
                    for (let K = k - 1; K >= 0 && !(rb[K] >> x & 1); K--) if ((e[K] || 0) >> x & 1) {
                      ok = false;
                      if (DBG) DBG.mouth = (DBG.mouth | 0) + 1;
                      break;
                    }
                    if (!ok) break;
                  }
                  if (!ok) continue;
                  const n = rb.slice();
                  for (const [x, k] of cells) n[k] |= 1 << x;
                  v = dfs(n, done2, h2, q2) - 0.01;
                  if (DBG) {
                    DBG.free++;
                    DBG.fv = v;
                  }
                }
                if (!best2 || v > best2.v + 1e-9) best2 = { v, c: c2, book: bi >= 0 };
              }
              if (root.__bookDbg) root.__bookDbg({ done: done2.toString(2), best: best2 && { v: best2.v, book: best2.book, t: best2.c.move.type }, why: DBG, list: list.length, seq: seq.join(""), hold: rootNode.hold });
              if (best2 && best2.v > 0) picks.push({ ...best2, o });
            }
            if (!picks.length) return doneAny ? { done: true } : null;
            const top = Math.max(...picks.map((p) => p.v)), near = picks.filter((p) => p.v >= top - 0.5);
            let pick2 = near[0];
            if (near.length > 1) {
              let tot = near.reduce((a, p) => a + p.o.n, 0), r = Math.random() * tot;
              for (const p of near) {
                r -= p.o.n;
                if (r <= 0) {
                  pick2 = p;
                  break;
                }
              }
            }
            if (root.__openDbg) root.__openDbg({ book: pick2.book, v: pick2.v, type: pick2.c.move.type }, rootCells);
            return { c: pick2.c };
          }
          let hardEnd = 0;
          function wsync() {
            if (!WS) return;
            if (P.reuse) WM.tree_keep(WS.slot);
            const c2 = wasmChildren(WM, WS.slot);
            rootNode.children = c2.list;
            nodes = c2.nodes;
            iters = c2.iters;
            maxDepth = c2.depth;
            reused = c2.reused;
          }
          function result() {
            if (WS) wsync();
            else if (P.reuse) REUSE.set(P.reuseKey, { root: rootNode, seq, sig });
            const list = rootNode.children || [];
            if (!list.length) return null;
            hardEnd = performance.now() + 2 * P.openMs;
            const bp = bookPlan(list);
            if (bp && bp.c) return out(bp.c);
            const op = bp && bp.done ? null : openPlan(list);
            if (op) return out(op);
            const inc = Math.max(0, Number(P.incoming) || 0);
            const pickList = [];
            for (const c3 of list) {
              if (c3.dead) continue;
              if (inc) {
                const h = heightsOf(c3.rows);
                if (!(h[3] + c3.pend <= 20 && h[4] + c3.pend <= 20 && h[5] + c3.pend <= 20)) continue;
              }
              pickList.push(c3);
            }
            if (!pickList.length) return out(list[0]);
            let c2 = pickList[0];
            if (P.pickBeta > 0) {
              const top = pickList.slice(0, 6), w = top.map((x) => Math.exp(P.pickBeta * (x.eval - c2.eval)));
              let s = w.reduce((a, b) => a + b, 0) * Math.random();
              for (let i = 0; i < top.length; i++) {
                s -= w[i];
                if (s <= 0) {
                  c2 = top[i];
                  break;
                }
              }
            }
            if (P.misdrop > 0 && Math.random() < P.misdrop) {
              const m = c2.move, near = list.filter((x) => !x.dead && x.move.type === m.type && x.move.hold === m.hold && x.move.r === m.r && Math.abs(x.move.x - m.x) === 1);
              if (near.length) c2 = near[Math.random() * near.length | 0];
            }
            return out(c2);
          }
          function dbg(c2) {
            if (!root.__treeDebug) return;
            const r = lock(rootNode.rows, c2.move.type, c2.move, rootNode.g);
            if (!r.lines || c2.move.spin || r.lines === 4) return;
            const show = (rows) => rows.slice(-12).map((m) => Array.from({ length: W3 }, (_, x) => m >> x & 1 ? "#" : ".").join("")).join("\n");
            console.error("PLAIN", r.lines, "b2b", rootNode.b2b, "combo", rootNode.combo, "pend", rootNode.pend, "seq", seq.join(""), "hold", rootNode.hold);
            console.error(show(rootNode.rows));
            for (const k of (rootNode.children || []).slice(0, 4)) {
              let n = k, line = [];
              while (n) {
                line.push(n.move && n === k ? k.move.type + k.move.x + "," + k.move.r + (k.move.hold ? "H" : "") : "");
                n = n.children && n.children[0];
              }
              console.error(" cand", k.move.type, k.move.x, k.move.r, "acc", k.acc | 0, "eval", k.eval | 0, "own", k.eval - k.acc | 0);
            }
          }
          const out = (c2) => (dbg(c2), { ...c2.move, value: c2.eval, nodes, iters, depth: maxDepth, reused });
          return {
            step(ms = 4) {
              if (done) return true;
              const t0 = performance.now(), end = t0 + Math.min(ms, Math.max(1, P.ms - spent));
              try {
                if (WS) {
                  while (performance.now() < end) {
                    if (WM.tree_run(WS.slot, 8)) {
                      done = true;
                      break;
                    }
                  }
                } else {
                  if (!rootNode.children) expand(rootNode);
                  while (performance.now() < end) {
                    if (iterate() || nodes >= P.maxNodes || iters >= P.maxIters) {
                      done = true;
                      break;
                    }
                  }
                }
                if (spent + performance.now() - t0 >= P.ms) done = true;
              } catch (e) {
                done = true;
                if (root.__treeDebug) console.error(e);
              }
              spent += performance.now() - t0;
              if (done) best = result();
              return done;
            },
            // before the search is done (a Worker host asks after every 25 ms slice): the tree's best line only, without the
            // opener searches, which run once when it is done or stopped
            // (an app Worker takes this interim move when the PPS clock runs out and never asks for the final one: the tree is
            // kept here too, so the next move can start from it)
            result: () => {
              if (done) return best;
              if (WS) wsync();
              else if (P.reuse) REUSE.set(P.reuseKey, { root: rootNode, seq, sig });
              const l = (rootNode.children || []).filter((c2) => !c2.dead);
              return l.length ? out(l[0]) : null;
            },
            get done() {
              return done;
            },
            get tpl() {
              return TPLT && TPLT.length ? TPLT[0].t.name : null;
            },
            get spent() {
              return spent;
            },
            get nodes() {
              return nodes;
            },
            stop() {
              if (!done) {
                done = true;
                best = result();
              }
              return best;
            }
          };
        }
        function plan(engine, state, options = {}) {
          const p = create(engine, state, options);
          if (!p) return null;
          while (!p.step(50)) ;
          return p.result();
        }
        const api = { create, plan, setTemplates, matchTemplates, boardValue, findTslot, nextPossible, moveFeatures, weightsOf, optionsOf, kindOf: kindOf2, KINDS, FIT_KEYS, DEFAULTS };
        if (typeof module !== "undefined") module.exports = api;
        else root.LocalTreePlanner = api;
      })(typeof window === "undefined" ? globalThis : window);
    }
  });

  // ../tetrio-hub/tools/ai-coach/quiz/quiz-core.js
  var require_quiz_core = __commonJS({
    "../tetrio-hub/tools/ai-coach/quiz/quiz-core.js"(exports, module) {
      var QUIZ2 = (() => {
        const W3 = 10, H2 = 24;
        const SH = { i: [[0, 0], [1, 0], [2, 0], [3, 0]], o: [[0, 0], [1, 0], [0, 1], [1, 1]], t: [[0, 0], [1, 0], [2, 0], [1, 1]], s: [[0, 0], [1, 0], [1, 1], [2, 1]], z: [[1, 0], [2, 0], [0, 1], [1, 1]], j: [[0, 0], [1, 0], [2, 0], [0, 1]], l: [[0, 0], [1, 0], [2, 0], [2, 1]] };
        const ROT = {};
        for (const k in SH) {
          const out = [];
          let c2 = SH[k];
          for (let i = 0; i < 4; i++) {
            c2 = c2.map(([x, y]) => [y, -x]);
            const mx = Math.min(...c2.map((p) => p[0])), my = Math.min(...c2.map((p) => p[1]));
            const n = c2.map(([x, y]) => [x - mx, y - my]);
            const key = n.map((p) => p.join()).sort().join(";");
            if (!out.some((o) => o.key === key)) out.push({ key, cells: n });
          }
          ROT[k] = out.map((o) => o.cells);
        }
        const TS = [[[0, 0], [-1, 0], [1, 0], [0, 1]], [[0, 0], [0, 1], [0, -1], [1, 0]], [[0, 0], [-1, 0], [1, 0], [0, -1]], [[0, 0], [0, 1], [0, -1], [-1, 0]]];
        const rng = (seed) => () => {
          seed |= 0;
          seed = seed + 1831565813 | 0;
          let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
          t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
          return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
        function bagSeq(seed, n) {
          const r = rng(seed), out = [];
          while (out.length < n) {
            const b = ["z", "l", "o", "s", "i", "j", "t"];
            for (let i = b.length - 1; i > 0; i--) {
              const j = Math.floor(r() * (i + 1));
              [b[i], b[j]] = [b[j], b[i]];
            }
            out.push(...b);
          }
          return out;
        }
        const empty = () => Array.from({ length: H2 }, () => Array(W3).fill(null));
        const filled = (B, x, y) => x < 0 || x >= W3 || y < 0 || y < H2 && B[y][x] !== null;
        const fits = (B, cells) => cells.every(([x, y]) => x >= 0 && x < W3 && y >= 0 && (y >= H2 || B[y][x] === null));
        const TSH = { "t": [[[1, 0], [0, 1], [1, 1], [2, 1]], [[2, 1], [1, 0], [1, 1], [1, 2]], [[1, 2], [2, 1], [1, 1], [0, 1]], [[0, 1], [1, 2], [1, 1], [1, 0]]], "s": [[[1, 0], [2, 0], [0, 1], [1, 1]], [[2, 1], [2, 2], [1, 0], [1, 1]], [[1, 2], [0, 2], [2, 1], [1, 1]], [[0, 1], [0, 0], [1, 2], [1, 1]]], "z": [[[0, 0], [1, 0], [1, 1], [2, 1]], [[2, 0], [2, 1], [1, 1], [1, 2]], [[2, 2], [1, 2], [1, 1], [0, 1]], [[0, 2], [0, 1], [1, 1], [1, 0]]], "l": [[[2, 0], [0, 1], [1, 1], [2, 1]], [[2, 2], [1, 0], [1, 1], [1, 2]], [[0, 2], [2, 1], [1, 1], [0, 1]], [[0, 0], [1, 2], [1, 1], [1, 0]]], "j": [[[0, 0], [0, 1], [1, 1], [2, 1]], [[2, 0], [1, 0], [1, 1], [1, 2]], [[2, 2], [2, 1], [1, 1], [0, 1]], [[0, 2], [1, 2], [1, 1], [1, 0]]], "i": [[[0, 1], [1, 1], [2, 1], [3, 1]], [[2, 0], [2, 1], [2, 2], [2, 3]], [[3, 2], [2, 2], [1, 2], [0, 2]], [[1, 3], [1, 2], [1, 1], [1, 0]]], "o": [[[0, 0], [1, 0], [0, 1], [1, 1]], [[1, 0], [1, 1], [0, 0], [0, 1]], [[1, 1], [0, 1], [1, 0], [0, 0]], [[0, 1], [0, 0], [1, 1], [1, 0]]] }, KK = { "kicks": { "10": [[1, 0], [1, 1], [0, -2], [1, -2]], "12": [[1, 0], [1, 1], [0, -2], [1, -2]], "13": [[1, 0], [1, -2], [1, -1], [0, -2], [0, -1]], "20": [[0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0]], "21": [[-1, 0], [-1, -1], [0, 2], [-1, 2]], "23": [[1, 0], [1, -1], [0, 2], [1, 2]], "30": [[-1, 0], [-1, 1], [0, -2], [-1, -2]], "31": [[-1, 0], [-1, -2], [-1, -1], [0, -2], [0, -1]], "32": [[-1, 0], [-1, 1], [0, -2], [-1, -2]], "01": [[-1, 0], [-1, -1], [0, 2], [-1, 2]], "03": [[1, 0], [1, -1], [0, 2], [1, 2]], "02": [[0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0]] }, "i_kicks": { "10": [[-1, 0], [2, 0], [-1, 2], [2, -1]], "12": [[-1, 0], [2, 0], [-1, -2], [2, 1]], "13": [[1, 0]], "20": [[0, 1]], "21": [[-2, 0], [1, 0], [-2, -1], [1, 2]], "23": [[2, 0], [-1, 0], [2, -1], [-1, 2]], "30": [[1, 0], [-2, 0], [1, 2], [-2, -1]], "31": [[-1, 0]], "32": [[1, 0], [-2, 0], [1, -2], [-2, 1]], "01": [[1, 0], [-2, 0], [-2, 1], [1, -2]], "03": [[-1, 0], [2, 0], [2, 1], [-1, -2]], "02": [[0, -1]] } };
        function pathTo(B, t, target) {
          const want = target.map((c2) => c2.join()).sort().join(";"), top = H2 - 1;
          const cellsOf = (x, y, r) => TSH[t][r].map(([a, b]) => [x + a, top - (y + b)]);
          const ok = (x, y, r) => cellsOf(x, y, r).every(([a, b]) => a >= 0 && a < W3 && b >= 0 && (b >= H2 || B[b][a] === null));
          const sx = t === "o" ? 4 : 3, sy = 1, start = [sx, sy, 0];
          if (!ok(...start)) return null;
          const key = (s) => s.join(), prev = /* @__PURE__ */ new Map([[key(start), null]]), q = [start];
          const kicks = (from, to) => (t === "i" ? KK.i_kicks : KK.kicks)[String(from) + to] || [];
          for (let i = 0; i < q.length && i < 6e3; i++) {
            const [x, y, r] = q[i];
            let gy = y;
            while (ok(x, gy + 1, r)) gy++;
            if (cellsOf(x, gy, r).map((c2) => c2.join()).sort().join(";") === want) {
              const frames = [];
              let k = key(q[i]);
              const chain = [];
              while (k) {
                chain.unshift(k.split(",").map(Number));
                k = prev.get(k);
              }
              for (const [a, b, c2] of chain) frames.push(cellsOf(a, b, c2));
              if (gy !== y) frames.push(cellsOf(x, gy, r));
              return frames;
            }
            const nb = [[x - 1, y, r], [x + 1, y, r], [x, y + 1, r]];
            if (t !== "o") for (const d of [1, 3, 2]) {
              const nr = (r + d) % 4;
              if (ok(x, y, nr)) nb.push([x, y, nr]);
              else for (const [kx, ky] of kicks(r, nr)) if (ok(x + kx, y + ky, nr)) {
                nb.push([x + kx, y + ky, nr]);
                break;
              }
            }
            for (const n of nb) {
              if (!ok(...n)) continue;
              const kn = key(n);
              if (prev.has(kn)) continue;
              prev.set(kn, key(q[i]));
              q.push(n);
            }
          }
          return null;
        }
        function allPlaces(B, t) {
          const top = H2 - 1, cellsOf = (x, y, r) => TSH[t][r].map(([a, b]) => [x + a, top - (y + b)]);
          const ok = (x, y, r) => cellsOf(x, y, r).every(([a, b]) => a >= 0 && a < W3 && b >= 0 && (b >= H2 || B[b][a] === null));
          const sx = t === "o" ? 4 : 3, start = [sx, 1, 0];
          if (!ok(...start)) return [];
          const kicks = (from, to) => (t === "i" ? KK.i_kicks : KK.kicks)[String(from) + to] || [];
          const seen = /* @__PURE__ */ new Set([start.join()]), q = [start], out = /* @__PURE__ */ new Map();
          for (let i = 0; i < q.length && i < 8e3; i++) {
            const [x, y, r] = q[i];
            if (!ok(x, y + 1, r)) {
              const c2 = cellsOf(x, y, r), k = c2.map((v) => v.join()).sort().join(";");
              if (!out.has(k)) out.set(k, c2);
            }
            const nb = [[x - 1, y, r], [x + 1, y, r], [x, y + 1, r]];
            if (t !== "o") for (const d of [1, 3, 2]) {
              const nr = (r + d) % 4;
              if (ok(x, y, nr)) nb.push([x, y, nr]);
              else for (const [kx, ky] of kicks(r, nr)) if (ok(x + kx, y + ky, nr)) {
                nb.push([x + kx, y + ky, nr]);
                break;
              }
            }
            for (const n of nb) {
              if (!ok(...n)) continue;
              const kn = n.join();
              if (seen.has(kn)) continue;
              seen.add(kn);
              q.push(n);
            }
          }
          return [...out.values()];
        }
        function reach(B, cells) {
          if (!fits(B, cells)) return false;
          const mx = Math.min(...cells.map((c2) => c2[0])), sh = cells.map(([x, y]) => [x - mx, y]), w = Math.max(...sh.map((c2) => c2[0])) + 1;
          const top = H2 - 2 - Math.max(...sh.map((c2) => c2[1])), seen = /* @__PURE__ */ new Set(), q = [];
          for (let x = 0; x + w <= W3; x++) {
            const c2 = sh.map(([a, b]) => [a + x, b + top]);
            if (fits(B, c2)) {
              q.push([x, top]);
              seen.add(x + "," + top);
            }
          }
          const goal = mx + ",0";
          while (q.length) {
            const [x, dy] = q.pop();
            if (x + "," + dy === goal) return true;
            for (const [nx, ny] of [[x - 1, dy], [x + 1, dy], [x, dy - 1]]) {
              const k = nx + "," + ny;
              if (seen.has(k)) continue;
              const c2 = sh.map(([a, b]) => [a + nx, b + ny]);
              if (!fits(B, c2)) continue;
              seen.add(k);
              q.push([nx, ny]);
            }
          }
          return false;
        }
        const rests = (B, cells) => cells.some(([x, y]) => y === 0 || B[y - 1][x] !== null && !cells.some(([a, b]) => a === x && b === y - 1));
        const put = (B, cells, t) => {
          for (const [x, y] of cells) B[y][x] = t;
        };
        function clear(B) {
          const kept = B.filter((r) => r.some((v) => v === null));
          const n = H2 - kept.length;
          while (kept.length < H2) kept.push(Array(W3).fill(null));
          return { B: kept, lines: n };
        }
        function tspins(B) {
          const out = [];
          for (let r = 0; r < 4; r++) for (let y = 0; y < H2 - 2; y++) for (let x = 0; x < W3; x++) {
            const c2 = TS[r].map(([dx, dy]) => [x + dx, y + dy]);
            if (!fits(B, c2) || !rests(B, c2)) continue;
            const stuck = [[0, 1], [-1, 0], [1, 0]].every(([dx, dy]) => !fits(B, c2.map(([a, b]) => [a + dx, b + dy])));
            if (!stuck && [[x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]].filter(([a, b]) => filled(B, a, b)).length < 3) continue;
            if (c2.every(([a, b]) => {
              for (let yy = b + 1; yy < H2; yy++) if (filled(B, a, yy)) return false;
              return true;
            })) continue;
            const n = B.map((row) => row.slice());
            put(n, c2, "t");
            const lines = n.filter((row) => row.every((v) => v !== null)).length;
            if (lines < 2) continue;
            out.push({ c: c2, lines, y, r });
          }
          return out.sort((a, b) => b.lines - a.lines || b.y - a.y);
        }
        const spinName = (ts) => (ts.lines === 3 ? "T-SPIN TRIPLE" : "T-SPIN DOUBLE") + (ts.lines === 2 ? ["\uFF08T\u4E0A\u5411\u304D\uFF09", "\uFF08T\u7E26\uFF09", "\uFF08T\u4E0B\u5411\u304D\uFF09", "\uFF08T\u7E26\uFF09"][ts.r] : ts.r === 0 || ts.r === 2 ? "\uFF08T\u6A2A\uFF09" : "");
        const LN = { tspin1: 1, tspin2: 2, tspin3: 3 };
        function pickSpin(B, tpl, s, slot) {
          const want = LN[(tpl.then || [])[s]] || 0;
          let best = null, bs = -1e9;
          for (const ts of tspins(B)) {
            if (!pathTo(B, "t", ts.c)) continue;
            const sc = (ts.lines === want ? 100 : 0) + (slot ? ts.c.filter(([x, y]) => slot.has(x + "," + y)).length * 30 : 0) + ts.lines * 5 + ts.y * 0.1;
            if (sc > bs) {
              bs = sc;
              best = ts;
            }
          }
          return best;
        }
        function filler(B, t, prot) {
          let best = null;
          for (const sh of ROT[t]) for (let x = 0; x < W3; x++) {
            let c2 = sh.map(([a, b]) => [a + x, b + H2 - 3]);
            if (!fits(B, c2)) continue;
            while (fits(B, c2.map(([a, b]) => [a, b - 1]))) c2 = c2.map(([a, b]) => [a, b - 1]);
            if (c2.some(([a, b]) => b >= 20 || prot.has(a + "," + b)) || !pathTo(B, t, c2)) continue;
            const top = Math.max(...c2.map((p) => p[1]));
            if (!best || top < best.top) best = { c: c2, top };
          }
          return best && best.c;
        }
        const WHY = { w: 0 };
        function plan(tpl, seed, known, hold0, B0) {
          WHY.built = false;
          let B = B0 ? B0.map((r) => r.slice()) : empty();
          const seq = known ? known.slice() : bagSeq(seed, 60);
          let qi = 0, hold = hold0 || null;
          const steps = [];
          let left = tpl.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y]) }));
          if (B0) {
            const inB = (p) => p.c.filter(([x, y]) => B[y][x] !== null).length;
            if (left.some((p) => inB(p) > 0 && inB(p) < 4)) return WHY.w = 1, null;
            left = left.filter((p) => inB(p) === 0);
          }
          const slotCells = [];
          tpl.empty.forEach((m, y) => {
            for (let x = 0; x < W3; x++) if (m >> x & 1) slotCells.push([x, y]);
          });
          const protOf = () => {
            const s = /* @__PURE__ */ new Set();
            for (const [x, y] of left.flatMap((p) => p.c).concat(slotCells)) for (let yy = y; yy < H2; yy++) s.add(x + "," + yy);
            return s;
          };
          const can = (t) => left.findIndex((p) => p.t === t && fits(B, p.c) && rests(B, p.c) && pathTo(B, t, p.c));
          const place = (t, cells, usedHold, extra) => {
            const frames = pathTo(B, t, cells);
            put(B, cells, t);
            const r = clear(B);
            B = r.B;
            steps.push({ t, cells, frames, hold: usedHold, held: hold, next: seq.slice(qi, qi + 5), lines: r.lines, extra: !!extra, board: B.map((row) => row.slice()) });
            return r.lines;
          };
          for (let guard = 0; left.length && guard < 40; guard++) {
            const cur = seq[qi++];
            if (!cur) return known ? steps : null;
            let k = can(cur);
            if (k >= 0) {
              const p = left.splice(k, 1)[0];
              if (place(cur, p.c, false)) return WHY.w = 2, null;
              continue;
            }
            if (hold) {
              const kh = can(hold);
              if (kh >= 0) {
                const h = hold;
                hold = cur;
                const p = left.splice(kh, 1)[0];
                if (place(h, p.c, true)) return WHY.w = 3, null;
                continue;
              }
            }
            if (!hold) {
              hold = cur;
              steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) });
              continue;
            }
            const needCur = left.some((p) => p.t === cur), needHold = left.some((p) => p.t === hold);
            let t = cur, usedHold = false;
            if (needCur && !needHold) {
              t = hold;
              hold = cur;
              usedHold = true;
            } else if (needCur && needHold) {
              if (globalThis.__QDBG) console.log("W4", cur, hold, left.map((p) => p.t + JSON.stringify(p.c)).join(" "), steps.length);
              return WHY.w = 4, null;
            }
            const c2 = filler(B, t, protOf());
            if (!c2) return WHY.w = 5, null;
            if (place(t, c2, usedHold, true)) return WHY.w = 6, null;
          }
          if (left.length) return WHY.w = 7, null;
          WHY.built = true;
          if (tpl.fire) {
            const ahead = (i) => {
              const out = [];
              for (let j = i; j < tpl.fire.length; j++) for (const [x, y0] of tpl.fire[j].c) {
                let y = y0;
                for (let k = j - 1; k >= i; k--) for (const r of (tpl.fire[k].clear || []).slice().sort((a, b) => a - b)) if (y >= r) y++;
                out.push([x, y]);
              }
              return out;
            };
            for (let fi = 0; fi < tpl.fire.length; fi++) {
              const f = tpl.fire[fi];
              let done = false;
              for (let guard = 0; guard < 16 && !done; guard++) {
                const cur = seq[qi++];
                if (!cur) return steps;
                const ready = () => fits(B, f.c) && rests(B, f.c) && pathTo(B, f.t, f.c);
                if ((cur === f.t || hold === f.t) && ready()) {
                  const h = cur !== f.t;
                  if (h) hold = cur;
                  const n = place(f.t, f.c, h);
                  if (f.t === "t" && n >= 2) steps.at(-1).spin = n;
                  done = true;
                  break;
                }
                if (!hold && cur === f.t) {
                  hold = cur;
                  steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) });
                  continue;
                }
                const prot = /* @__PURE__ */ new Set();
                for (const [x, y] of ahead(fi)) for (let yy = y; yy < H2; yy++) prot.add(x + "," + yy);
                for (const [x, y] of f.c) for (let dx = -1; dx <= 1; dx++) for (let yy = y; yy < H2; yy++) prot.add(x + dx + "," + yy);
                const later = tpl.fire.slice(fi + 1).map((q) => q.t), need = (p) => p === f.t || later.includes(p);
                if (!hold && need(cur)) {
                  hold = cur;
                  steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) });
                  continue;
                }
                let t = cur, uh = false;
                if (hold && need(cur) && !need(hold)) {
                  t = hold;
                  hold = cur;
                  uh = true;
                }
                const rowsF = new Set(f.c.map(([, y]) => y));
                let c2 = null, bs = -1e9;
                for (const cc of allPlaces(B, t)) {
                  if (cc.some(([x, y]) => y >= 20 || prot.has(x + "," + y))) continue;
                  const n = B.map((r) => r.slice());
                  put(n, cc, t);
                  if (clear(n).lines) continue;
                  let holes = 0, bump = 0;
                  const hgt = [];
                  for (let x = 0; x < W3; x++) {
                    let h = 0;
                    for (let y = H2 - 1; y >= 0; y--) if (n[y][x] !== null) {
                      h = y + 1;
                      break;
                    }
                    hgt.push(h);
                    for (let y = 0; y < h; y++) if (n[y][x] === null) holes++;
                  }
                  for (let x = 0; x < W3 - 1; x++) bump += Math.abs(hgt[x] - hgt[x + 1]);
                  const sc = cc.filter(([, y]) => rowsF.has(y)).length * 50 - holes * 40 - bump * 6 - Math.max(...cc.map((q) => q[1])) * 8 - cc.reduce((a, q) => a + q[1], 0) * 2;
                  if (sc > bs) {
                    bs = sc;
                    c2 = cc;
                  }
                }
                if (!c2) c2 = filler(B, t, prot) || filler(B, t, new Set(f.c.map(([x, y]) => x + "," + y)));
                if (!c2) return steps;
                place(t, c2, uh, true);
              }
              if (!done) return steps;
            }
            return steps;
          }
          if (!(tpl.then || []).length && !tpl.fire) return steps;
          const shots = tpl.then.length || 1;
          const slot = new Set(slotCells.map(([x, y]) => x + "," + y));
          for (let s = 0; s < shots; s++) {
            const want = LN[(tpl.then || [])[s]] || 0;
            let ts = pickSpin(B, tpl, s, s === 0 ? slot : null), fb = null;
            if (s > 0 && ts && want && ts.lines !== want) {
              fb = ts;
              ts = null;
            }
            for (let guard = 0; guard < 14; guard++) {
              if (!ts && fb && guard >= 8) {
                ts = pickSpin(B, tpl, s, null);
                fb = null;
              }
              const cur = seq[qi++];
              if (!cur) return known && steps.length ? steps : s > 0 ? steps : (WHY.w = 8, null);
              if (ts && !(fits(B, ts.c) && pathTo(B, "t", ts.c))) {
                ts = pickSpin(B, tpl, s, s === 0 ? slot : null);
                if (ts && s > 0 && want && ts.lines !== want) {
                  fb = fb || ts;
                  ts = null;
                }
              }
              if (ts && (cur === "t" || hold === "t")) {
                const h = cur !== "t";
                if (h) hold = cur;
                place("t", ts.c, h);
                steps.at(-1).spin = ts.lines;
                steps.at(-1).spinName = spinName(ts);
                break;
              }
              if (!hold && cur !== "t" && ts) {
                hold = cur;
                steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) });
                continue;
              }
              if (!hold && cur === "t") {
                hold = cur;
                steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) });
                continue;
              }
              let c2 = null;
              if (!ts && cur !== "t") {
                let bs = -1e9;
                for (const cc of allPlaces(B, cur)) {
                  if (cc.some(([, y]) => y >= 20)) continue;
                  const n = B.map((r2) => r2.slice());
                  put(n, cc, cur);
                  const r = clear(n);
                  const t2 = pickSpin(r.B, tpl, s, null);
                  if (!t2 || want && t2.lines !== want) continue;
                  const sc = (t2.lines === want ? 100 : 0) + r.lines * 10 - Math.max(...cc.map((p) => p[1]));
                  if (sc > bs) {
                    bs = sc;
                    c2 = cc;
                  }
                }
              }
              if (!c2) {
                const prot = /* @__PURE__ */ new Set();
                if (ts) for (const [x, y] of ts.c) for (let yy = y; yy < H2; yy++) prot.add(x + "," + yy);
                c2 = filler(B, cur, prot);
              }
              if (!c2) return s > 0 ? steps : (WHY.w = 9, null);
              place(cur, c2, false, true);
              if (!ts) {
                const t3 = pickSpin(B, tpl, s, null);
                if (t3 && (!want || t3.lines === want)) ts = t3;
                else if (t3) fb = t3;
              }
              if (guard === 13) return s > 0 ? steps : (WHY.w = 10, null);
            }
            if (!steps.at(-1).spin) return s > 0 ? steps : (WHY.w = 11, null);
          }
          if ((/loop|ループ/i.test((tpl.name || "") + " " + (tpl.en || "")) || /LST/.test((tpl.name || "") + " " + (tpl.en || ""))) && !tpl.again) {
            for (let dy = -6; dy <= 6; dy++) {
              const book = tpl.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y + dy]) }));
              if (book.some((p) => p.c.some(([, y]) => y < 0 || y >= 20))) continue;
              const inB = (p) => p.c.filter(([x, y]) => B[y][x] !== null).length;
              if (book.some((p) => inB(p) > 0 && inB(p) < 4) || book.every((p) => inB(p) === 4)) continue;
              const emp = [];
              (tpl.empty || []).forEach((m, y) => {
                if (y + dy >= 0) emp[y + dy] = m;
              });
              const t2 = { ...tpl, book, empty: Array.from(emp, (m) => m || 0), again: true };
              const more = plan(t2, seed, seq.slice(qi), hold, B);
              if (more && more.some((x) => x.spin)) {
                WHY.built = true;
                return steps.concat(more);
              }
            }
          }
          return steps;
        }
        const MIR = { l: "j", j: "l", s: "z", z: "s" }, rv = (m) => {
          let r = 0;
          for (let x = 0; x < W3; x++) if (m >> x & 1) r |= 1 << W3 - 1 - x;
          return r;
        };
        const mirrorOf = (t) => ({ ...t, rows: (t.rows || []).map(rv), empty: (t.empty || []).map(rv), book: t.book.map((p) => ({ t: MIR[p.t] || p.t, c: p.c.map(([x, y]) => [W3 - 1 - x, y]) })), ...t.fire ? { fire: t.fire.map((p) => ({ t: MIR[p.t] || p.t, c: p.c.map(([x, y]) => [W3 - 1 - x, y]) })) } : {}, mirrored: true });
        function genSeq(tpl, seed) {
          const r = rng(seed);
          let B = empty();
          const left = tpl.book.map((p) => ({ t: p.t, c: p.c })), seq = [];
          let bag = [], hold = null;
          const can = (t) => left.findIndex((p) => p.t === t && fits(B, p.c) && rests(B, p.c) && pathTo(B, t, p.c));
          const putP = (t) => {
            const p = left.splice(can(t), 1)[0];
            put(B, p.c, t);
            const c2 = clear(B);
            B = c2.B;
            return c2.lines;
          };
          for (let g = 0; left.length && g < 60; g++) {
            if (!bag.length) bag = ["z", "l", "o", "s", "i", "j", "t"];
            const ok = bag.filter((t2) => can(t2) >= 0), need = (t2) => left.some((p) => p.t === t2);
            let t, act;
            if (ok.length) {
              t = ok[Math.floor(r() * ok.length)];
              act = "put";
            } else if (hold && can(hold) >= 0) {
              t = bag[Math.floor(r() * bag.length)];
              act = "swap";
            } else if (!hold) {
              const nb = bag.filter(need);
              t = (nb.length ? nb : bag)[Math.floor(r() * (nb.length ? nb : bag).length)];
              act = "hold";
            } else return null;
            bag.splice(bag.indexOf(t), 1);
            seq.push(t);
            if (act === "put") {
              if (putP(t)) return null;
            } else if (act === "swap") {
              const h = hold;
              hold = t;
              if (putP(h)) return null;
            } else hold = t;
          }
          if (left.length) return null;
          const rest = bag.slice();
          for (let i = rest.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [rest[i], rest[j]] = [rest[j], rest[i]];
          }
          return seq.concat(rest, bagSeq(seed + 7, 35));
        }
        function pcFrom(B0, seq, hold0, ms) {
          const t0 = Date.now();
          let N = 0, top = 0;
          for (let y = 0; y < H2; y++) for (let x = 0; x < W3; x++) if (B0[y][x] !== null) {
            N++;
            top = Math.max(top, y + 1);
          }
          if (!N || top > 6) return null;
          const okRegions = (B, h) => {
            const seen = /* @__PURE__ */ new Set();
            for (let y = 0; y < h; y++) for (let x = 0; x < W3; x++) {
              if (B[y][x] !== null || seen.has(x + "," + y)) continue;
              let n = 0;
              const st = [[x, y]];
              seen.add(x + "," + y);
              while (st.length) {
                const [a, b] = st.pop();
                n++;
                for (const [c2, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) {
                  if (c2 < 0 || c2 >= W3 || d < 0 || d >= h || B[d][c2] !== null || seen.has(c2 + "," + d)) continue;
                  seen.add(c2 + "," + d);
                  st.push([c2, d]);
                }
              }
              if (n % 4) return false;
            }
            return true;
          };
          for (let h = Math.max(2, top); h <= 6; h++) {
            if ((h * W3 - N) % 4) continue;
            const k = (h * W3 - N) / 4;
            if (k > 12) break;
            const out = [];
            const go = (B, h2, qi, hold, d) => {
              if (Date.now() - t0 > ms) return false;
              if (h2 === 0) return true;
              if (d >= k) return false;
              const cur = seq[qi];
              if (!cur) return false;
              const opts = [[cur, false, hold, qi + 1]];
              if (hold && hold !== cur) opts.push([hold, true, cur, qi + 1]);
              else if (!hold && seq[qi + 1] && seq[qi + 1] !== cur) opts.push([seq[qi + 1], true, cur, qi + 2]);
              for (const [t, uh, nh, nq] of opts) for (const cc of allPlaces(B, t)) {
                if (cc.some(([, y]) => y >= h2)) continue;
                const n = B.map((r2) => r2.slice());
                put(n, cc, t);
                const r = clear(n);
                const h22 = h2 - r.lines;
                if (!okRegions(r.B, h22)) continue;
                out.push({ t, cc, uh, B });
                if (go(r.B, h22, nq, nh, d + 1)) return true;
                out.pop();
              }
              return false;
            };
            if (go(B0.map((r) => r.slice()), h, 0, hold0, 0)) return out;
            if (Date.now() - t0 > ms) return null;
          }
          return null;
        }
        const PCWANT = /PCO|DPC|パフェ|Perfect|\bPC\b/i;
        function addPC(b, v, ms) {
          const st = b.steps, seq = b.seq;
          if (!seq) return false;
          let hold = null;
          for (let i = 0; i < st.length; i++) {
            const s = st[i];
            if (!s.cells) hold = s.t;
            else if (s.hold) hold = seq[i];
          }
          const B = st.length ? st.at(-1).board : null;
          if (!B) return false;
          const r = pcFrom(B, seq.slice(st.length), hold, ms);
          if (!r) return false;
          let qi = st.length, h = hold;
          for (const m of r) {
            if (m.uh && !h) {
              st.push({ t: seq[qi], cells: null, hold: true, held: seq[qi], next: seq.slice(qi + 1, qi + 6), lines: 0, board: m.B.map((x) => x.slice()) });
              h = seq[qi];
              qi += 2;
            } else if (m.uh) {
              h = seq[qi];
              qi++;
            } else qi++;
            const n = m.B.map((x) => x.slice());
            const frames = pathTo(m.B, m.t, m.cc);
            put(n, m.cc, m.t);
            const c2 = clear(n);
            st.push({ t: m.t, cells: m.cc, frames, hold: m.uh, held: h, next: seq.slice(qi, qi + 5), lines: c2.lines, extra: false, board: c2.B.map((x) => x.slice()) });
          }
          st.at(-1).pc = true;
          b.pc = true;
          return true;
        }
        const fired = (st, v) => {
          const sp = st.filter((x) => x.spin).map((x) => x.spin), th = v.then || [];
          return sp.length >= th.length && th.every((n, i) => !LN[n] || sp[i] === LN[n]);
        };
        function build(tpl, seed0, opt) {
          let best = null;
          const vs = (tpl.variants || [{}]).map((v) => ({ ...tpl, ...v }));
          const want = !!tpl.pc && !(opt && opt.pc === false), t0 = Date.now();
          const LIM = opt && opt.maxMs || 2500, LIM2 = opt && opt.maxMs || 3e3;
          const done = (b, v) => {
            if (!want || addPC(b, v, 250)) return true;
            return Date.now() - t0 > LIM;
          };
          let first = null;
          if (tpl.variants) {
            for (let k = 0; k < 300; k++) {
              const v0 = vs[(seed0 + k) % vs.length];
              for (const v of [v0, mirrorOf(v0)]) {
                const seq = genSeq(v, seed0 + k);
                if (!seq) continue;
                const st = plan(v, 0, seq, null);
                if (st && fired(st, v)) {
                  const b = { seed: seed0 + k, steps: st, seq, ex: st.filter((x) => x.extra).length, mirrored: !!v.mirrored };
                  if (done(b, v)) return b;
                  first = first || b;
                  break;
                }
              }
              if (first && Date.now() - t0 > LIM) return first;
            }
            if (first) return first;
          }
          for (let k = 0; k < 400; k++) {
            for (const v of vs) {
              let st = plan(v, seed0 + k), used = v;
              if (!st) {
                used = mirrorOf(v);
                st = plan(used, seed0 + k);
              }
              if (!st) continue;
              const ex = st.filter((x) => x.extra).length, ok = fired(st, used);
              if (!best || ex < best.ex || ok && !best.ok) best = { seed: seed0 + k, steps: st, seq: bagSeq(seed0 + k, 60), ex, ok, mirrored: !!used.mirrored };
              if (!ok && !ex && !want && !first) return best;
              if (ok) {
                const b = best;
                if (done(b, used)) return b;
                first = first || b;
                best = first;
                if (Date.now() - t0 > LIM) return first;
              }
            }
            if (want && first && used0(k)) return first;
            if (Date.now() - t0 > (best ? LIM : LIM2)) break;
          }
          if (first) return first;
          return best;
        }
        const used0 = (k) => k > 120;
        function nextMove(tpl, board, known, hold0) {
          const B = Array.from({ length: H2 }, (_, y) => Array.from({ length: W3 }, (_2, x) => board[y] && board[y][x] ? "g" : null));
          const st = plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null, B);
          if (!st || !st.length) return null;
          if (!st[0].cells) return st[1] && st[1].cells ? { t: st[1].t, cells: st[1].cells, hold: true, spin: st[1].spin || 0 } : null;
          return { t: st[0].t, cells: st[0].cells, hold: !!st[0].hold, spin: st[0].spin || 0 };
        }
        function movesFrom(tpl, board, known, hold0) {
          const B = Array.from({ length: H2 }, (_, y) => Array.from({ length: W3 }, (_2, x) => board[y] && board[y][x] ? "g" : null));
          const st = plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null, B);
          if (!st) return null;
          const out = [];
          for (let i = 0; i < st.length; i++) {
            if (!st[i].cells) {
              const n = st[i + 1];
              if (!n || !n.cells) break;
              out.push({ t: n.t, cells: n.cells, hold: true, spin: n.spin || 0 });
              i++;
            } else out.push({ t: st[i].t, cells: st[i].cells, hold: !!st[i].hold, spin: st[i].spin || 0 });
          }
          return { moves: out, built: WHY.built };
        }
        const fireMove = (board, known, hold0) => nextMove({ book: [], empty: [], then: ["x"] }, board, known, hold0);
        const canBuild = (tpl, known, hold0, strict) => !!plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null) && (!strict || WHY.built);
        return { build, canBuild, nextMove, movesFrom, fireMove, bagSeq, W: W3, H: H2, WHY, TSH, KK, tspins, pathTo, allPlaces, genSeq, plan };
      })();
      if (typeof module !== "undefined") module.exports = QUIZ2;
    }
  });

  // ../tetrio-hub/tools/butter/package-entry.js
  var import_ai_spin_planner = __toESM(require_ai_spin_planner());
  var import_ai_tree_planner = __toESM(require_ai_tree_planner());

  // ../tetrio-hub/tools/butter/shapes.json
  var shapes_default = { t: [[[1, 0, 241], [0, 1, 199], [1, 1, 164], [2, 1, 124]], [[2, 1, 124], [1, 0, 241], [1, 1, 41], [1, 2, 31]], [[1, 2, 31], [2, 1, 124], [1, 1, 74], [0, 1, 199]], [[0, 1, 199], [1, 2, 31], [1, 1, 146], [1, 0, 241]]], s: [[[1, 0, 201], [2, 0, 124], [0, 1, 199], [1, 1, 156]], [[2, 1, 114], [2, 2, 31], [1, 0, 241], [1, 1, 39]], [[1, 2, 156], [0, 2, 199], [2, 1, 124], [1, 1, 201]], [[0, 1, 39], [0, 0, 241], [1, 2, 31], [1, 1, 114]]], z: [[[0, 0, 199], [1, 0, 114], [1, 1, 39], [2, 1, 124]], [[2, 0, 241], [2, 1, 156], [1, 1, 201], [1, 2, 31]], [[2, 2, 124], [1, 2, 39], [1, 1, 114], [0, 1, 199]], [[0, 2, 31], [0, 1, 201], [1, 1, 156], [1, 0, 241]]], l: [[[2, 0, 241], [0, 1, 199], [1, 1, 68], [2, 1, 156]], [[2, 2, 124], [1, 0, 241], [1, 1, 17], [1, 2, 39]], [[0, 2, 31], [2, 1, 124], [1, 1, 68], [0, 1, 201]], [[0, 0, 199], [1, 2, 31], [1, 1, 17], [1, 0, 114]]], j: [[[0, 0, 241], [0, 1, 39], [1, 1, 68], [2, 1, 124]], [[2, 0, 124], [1, 0, 201], [1, 1, 17], [1, 2, 31]], [[2, 2, 31], [2, 1, 114], [1, 1, 68], [0, 1, 199]], [[0, 2, 199], [1, 2, 156], [1, 1, 17], [1, 0, 241]]], i: [[[0, 1, 199], [1, 1, 68], [2, 1, 68], [3, 1, 124]], [[2, 0, 241], [2, 1, 17], [2, 2, 17], [2, 3, 31]], [[3, 2, 124], [2, 2, 68], [1, 2, 68], [0, 2, 199]], [[1, 3, 31], [1, 2, 17], [1, 1, 17], [1, 0, 241]]], o: [[[0, 0, 193], [1, 0, 112], [0, 1, 7], [1, 1, 28]], [[1, 0, 112], [1, 1, 28], [0, 0, 193], [0, 1, 7]], [[1, 1, 28], [0, 1, 7], [1, 0, 112], [0, 0, 193]], [[0, 1, 7], [0, 0, 193], [1, 1, 28], [1, 0, 112]]] };

  // ../tetrio-hub/tools/butter/kicks-srsplus.json
  var kicks_srsplus_default = { kicks: { "10": [[1, 0], [1, 1], [0, -2], [1, -2]], "12": [[1, 0], [1, 1], [0, -2], [1, -2]], "13": [[1, 0], [1, -2], [1, -1], [0, -2], [0, -1]], "20": [[0, 1], [-1, 1], [1, 1], [-1, 0], [1, 0]], "21": [[-1, 0], [-1, -1], [0, 2], [-1, 2]], "23": [[1, 0], [1, -1], [0, 2], [1, 2]], "30": [[-1, 0], [-1, 1], [0, -2], [-1, -2]], "31": [[-1, 0], [-1, -2], [-1, -1], [0, -2], [0, -1]], "32": [[-1, 0], [-1, 1], [0, -2], [-1, -2]], "01": [[-1, 0], [-1, -1], [0, 2], [-1, 2]], "03": [[1, 0], [1, -1], [0, 2], [1, 2]], "02": [[0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0]] }, i_kicks: { "10": [[-1, 0], [2, 0], [-1, 2], [2, -1]], "12": [[-1, 0], [2, 0], [-1, -2], [2, 1]], "13": [[1, 0]], "20": [[0, 1]], "21": [[-2, 0], [1, 0], [-2, -1], [1, 2]], "23": [[2, 0], [-1, 0], [2, -1], [-1, 2]], "30": [[1, 0], [-2, 0], [1, 2], [-2, -1]], "31": [[-1, 0]], "32": [[1, 0], [-2, 0], [1, -2], [-2, 1]], "01": [[1, 0], [-2, 0], [-2, 1], [1, -2]], "03": [[-1, 0], [2, 0], [2, 1], [-1, -2]], "02": [[0, -1]] } };

  // ../tetrio-hub/tools/butter/mids.json
  var mids_default = [["\u958B\u5E55TSD", ".......J../L..ZZ.SJJJ/L...ZZSSOO/LL.IIIISOO"], ["\u958B\u5E55TSD Basic Shape", "L..ZZ.S.../L...ZZSSOO/LL.IIIISOO"], ["\u958B\u5E55TSD Using TKI", "...JJJ..../L..ZZJS.../LTTTZZSSOO/LLTIIIISOO"], ["\u958B\u5E55TSD Using TKI 2", ".......J../L..ZZ.SJJJ/LTTTZZSSOO/LLTIIIISOO"], ["\u958B\u5E55TSD Follow-up Variations", "S........./SS..ZZ.LLL/JSTTTZZLOO/JJJTIIIIOO"], ["\u958B\u5E55TSD Follow-up Variations 2", "...S....../L..SSOOZZ./LTTTSOOJZZ/LLTIIIIJJJ"], ["\u958B\u5E55TSD Follow-up Variations 3", ".....S..../L..ZZSS.OO/LTTTZZSJOO/LLTIIIIJJJ"], ["\u958B\u5E55TSD Follow-up Variations 4", ".....S..../L....SS.../LZZTTTSJJJ/LLZZTIIIIJ"], ["\u958B\u5E55TSD 6-height PC", "JIIII..LLL/JJJSS..LOO/ZZSS...#OO/#ZZ##.####"], ["\u958B\u5E55TSD 6-height PC 3", "........ZJ/.SS....ZZJ/SSIIII.ZJJ/#####..###/#####..###"], ["\u958B\u5E55TSD 6-height PC 4", "L...SS..../L.JSS...../LLJJJ.IIII/#####..###/#####..###"], ["\u958B\u5E55TSD 6-height PC 5", "JIIII...../JJJSS...OO/ZZSSTTT#OO/#ZZ##T####"], ["\u958B\u5E55TSD 6-height PC 6", "J......LLL/JJJSS..LOO/ZZSSTTT#OO/#ZZ##T####"], ["\u958B\u5E55TSD LST", "I........./I........./IL.SS...OO/ILSS...#OO/#LL##.####"], ["\u958B\u5E55TSD LST 2", "....IIIIII/...IIIIIII/#..IIIIIII/#...IIIIII/##.##III##"], ["\u958B\u5E55TSD LST 3", "........ZI/...OOJ.ZZI/#..OOJJZZI/#...JJJZZI/##.##JJZ##"], ["\u958B\u5E55TSD Flat top continuation 2", "...SZZ..../L..SSZZ.../LTTTSJJJOO/LLTIIIIJOO"], ["\u958B\u5E55TSD Imperial Cross", "........SS/.......SSZ/........ZZ/LLLIIII.ZJ/LOO###...J/#OO####.JJ"], ["\u958B\u5E55TSD Imperial Cross 2", ".......OO./.......OOZ/........ZZ/SLLIIII.ZJ/SSL###...J/#SL####.JJ"], ["\u958B\u5E55TSD Double TST", "......I.../...ZZ.IJJJ/STTTZZIOOJ/SST###IOOL/#S.####LLL"], ["\u958B\u5E55TSD Double TST 2", "JJ......../J........./JZ......../ZZ....#.../Z..##.####/##.#######"], ["\u958B\u5E55TSD Donation 2", ".........I/...ZZ.LLLI/STTTZZLOOI/SSTJJJ#OOI/.S.##J####/##.#######"], ["\u958B\u5E55TSD 8-height PC", "JTTT....../IIII....../JJJ......./..T......./........../IIII....../JTTT....../JJJ......./..T......./........../IIIILLLSS#/OOJJL#SS##/OOJ#######/##J#######"], ["\u958B\u5E55TSD Unnamed continuation 2", "L......ZZ./L......JZZ/LL.IIIIJJJ"], ["\u958B\u5E55TSD 2nd TSD", "...ZZ...../....ZZL.../...#LLL.../#..######."], ["\u958B\u5E55TSD 2nd TSD 2", "......J.../...ZZ.JJJI/S...ZZLOOI/SS.#LLLOOI/#S.######I"], ["\u958B\u5E55TSD 2nd TSD 4", "....J...../....J...L./...JJZZ.L./S...OOZZLL/SS.#OOIIII/#S.######."], ["\u958B\u5E55TSD 6-height PC 7", "......LLLI/.....TLOOI/...#TTTOOI/#..######I"], ["\u958B\u5E55TSD 6-height PC 8", "OOJJSS####/OOJSS#####/ZZJ#######/#ZZ#######"], ["\u958B\u5E55TSD 6-height PC 9", "####SSZZL#/###SSTLLL#/####TTTZZ#/##########"], ["\u958B\u5E55TSD 8-height PC 2", "......J.../...ZZ.JJJI/STTTZZLOOI/SST#LLLOOI/#S.######I"], ["\u958B\u5E55TSD Castle top continuation", ".........J/.........J/L..ZZ.S.JJ/LTTTZZSSOO/LLTIIIISOO"], ["\u958B\u5E55TSD 6-height PC 10", "OOLLL..IJJ/OOLSS..IJ#/ZZSS...IJ#/#ZZ##.#I##"], ["\u958B\u5E55TSD 6-height PC 12", ".....OOIJJ/.....OOIJ#/....TTTIJ#/#..##T#I##"], ["DT\u7832 DT Cannon as an Opener", "....T...../...TTTI.../....SSIZZ./OO.SSLIJZZ/OO.LLLIJJJ"], ["DT\u7832 DT Cannon as an Opener 2", "....T...../...TTTI.../....ZJILS./OO.ZZJILSS/OO.ZJJILLS"], ["DT\u7832 DT Cannon as an Opener 3", "..LL....SS/...LZZ.SSI/JJ.L#ZZOOI/J..####OOI/J...#####I/##.#######/##.#######"], ["DT\u7832 DT Cannon as an Opener 4", "..LL....SS/...L#I.SSZ/JJ.L#IOOZZ/J..##IOOZ#/JTTT#I####/##T#######/##.#######"], ["DT\u7832 DT Cannon as an Opener 5", "..LL....OO/...L#I.ZOO/JJ.L#IZZSS/J..##IZSS#/JTTT#I####/##T#######/##.#######"], ["DT\u7832 DT Perfect Clear", "...IIIIZ../..OOJJZZ../..OOJSZLLL/..##JSSLSS/...#ZZSSSI/##.##ZZOOI/#..####OOI/#...#####I/##.#######/##.#######"], ["DT\u7832 DT Perfect Clear 2", ".....S..../..LL.SS.../...LZZS..I/JJ.L#ZZOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["DT\u7832 DT Perfect Clear 3", "...IIIIZ../..OOJJZZ../..OOJ#ZLLL/..##J##LSS/...####SS#/##T#######/#TT#######/##T#######"], ["DT\u7832 DT C-Spin (DTTKI)", "JJ......../J........./J.ZZIIIIOO/L..ZZSSZOO/L.LLSSZZSS/LL.LZZZSSI/JJ.L#ZZOOI/J..####OOI/J...#####I/##.#######/##.#######"], ["DT\u7832 DT C-Spin (DTTKI) 2", "JJ......../J........./J.ZZIIIISS/L..ZZOOSSZ/L.LLSOOZZZ/LL.LSSZZZI/JJ.L#SZOOI/J..####OOI/J...#####I/##.#######/##.#######"], ["DT\u7832 DT C-Spin (DTTKI) 3", "..LL....SS/...LZZ.SSI/JJ.L#ZZOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["DT\u7832 DT C-Spin (DTTKI) 4", "..LLS..Z../...LSSZZ.I/JJ.L#SZOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["DT\u7832 DT C-Spin (DTTKI) 6", "......JJJ./.......ZJ./..##..ZZ##/...###Z###"], ["DT\u7832 DT DT", "..S.I...../JJSSI..ZZ./JOOSI...ZZ/JOOLISS.OO/ILLLSS..OO/ILJJJS...Z/ILLLJSS.ZZ/ILLLZZS.ZI/JJ.L#ZZOOI/J..####OOI/J...#####I/##.#######/##.#######"], ["DT\u7832 Basics 2", "OOOO....../OOO......./OOO.######/OOO..#####/OO...#####/###.######/###.######"], ["DT\u7832 TSD conversion 3", "........OO/#....Z..OO/##..ZZ...#/####Z##.##/#######.##"], ["DT\u7832 DT donation / DTD", "..########/...#######/LL.LLLLLLL/L..LLLLLLL/O...OOOOOO/OO.OOOOOOO/LL.LLLLLLL/.SSSSSSSSS/.SSSSSSSSS"], ["DT\u7832 DT donation / DTD 3", "......SS../.....SS.../#####OO.LL/#####OO..L/######TTTL/#######T##/#######.##/########.#"], ["DT\u7832 Tips", "..########/...#######/LL.LLLLLLL/L..LLLLLLL/O...OOOOOO/OO.OOOOOOO/LL.LLLLLLL"], ["DT\u7832 Tips 2", "..##....../...#....../##.#IIIIII/#..##IIIII/#...######/##.#######/##.#######"], ["DT\u7832 Variations", "JJ......../J....#..../J....#####/OO...#####/OO...#####"], ["DT\u7832 Variations 2", ".#..#...S./#####...SS/######.OOS/######.OO./#########."], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC", "LLLI....SS/LOOI...SST/JOOI..ZZTT/JJJI...ZZT"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Perfect Clear Opener (\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC) 2", "JOOL....SS/JOOL...SST/JJLL..ZZTT/IIII...ZZT"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Perfect Clear Opener (\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC) 3", "IIII....SS/JJLL...SST/JOOL..ZZTT/JOOL...ZZT"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC TST", ".....S..../####.SS.##/####.LS###/####.L####/####.LL###"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Unnamed Technique", "........S./OO......SS/OOIIII...S/####JJJ.##/####.LJ###/####.L####/####.LL###"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Unnamed Technique 2", "........S./OO......SS/OO.......S/####JJJ.##/####.LJ###/####.L####/####.LL###"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Misc", "....TOOJJJ/...TTOOLSJ/..ZZTLLLSS/...ZZIIIIS"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Misc 2", "....TLLLOO/...TTLSSOO/..ZZTSSJJJ/...ZZIIIIJ"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Misc 3", "SIIII...../SSLLL...../JSLOO..ZZ./JJJOO...ZZ"], ["\u30D1\u30D5\u30A7\u30AF\u30EA\u30C6\u30F3\u30D7\u30EC Misc 4", "JIIII....T/JJJSS...TT/OOSSL..ZZT/OOLLL...ZZ"], ["\u306B\u306F\u3061\u7832", "......Z.../I....ZZ.../I.JJJZTTT./ILLLJOOTSS/IL...OOSS."], ["\u306B\u306F\u3061\u7832 TSS", "......Z.../I....ZZ.../I.JJJZ..../ILLLJOO.SS/IL...OOSS."], ["\u306B\u306F\u3061\u7832 1", "JJ.....I../J....SSIOO/J.ZZSS#IOO/#..ZZ##ILL/#.#######L/##...####L"], ["\u306B\u306F\u3061\u7832 2 and 3", "JJ.......L/J....SSLLL/J.ZZSS#OOI/#..ZZ##OOI/#.#######I/##...####I"], ["\u306B\u306F\u3061\u7832 7-2 Stacking", "S........./SS.......I/LS.......I/L........I/LL...OOZZI/##..JOO#ZZ/#TTTJ#####/##TJJ#####"], ["\u306B\u306F\u3061\u7832 6-3 Stacking", "L.......S./L...IIIISS/LL...OOZZS/##T.JOO#ZZ/#TT.J#####/##TJJ#####"], ["\u306B\u306F\u3061\u7832 6-3 Stacking 2", "I........./I....S..../I....SSLLL/I...ZZSLOO/##..JZZ#OO/#TTTJ#####/##TJJ#####"], ["\u306B\u306F\u3061\u7832 Others", ".........I/.........I/...SS....I/..SSZL...I/...ZZL..OO/##.ZJLL#OO/#...J#####/##.JJ#####"], ["\u306B\u306F\u3061\u7832 Others 2", ".........I/.........I/...SS....I/..SSZL...I/...ZZL..OO/##TZJLL#OO/#.TTJ#####/##TJJ#####/I.IIIIIIII/I.IIIIIIII"], ["\u306B\u306F\u3061\u7832 Continuations for TST 3 2", "L........./L........./LL...OO#S./##..JOO#SS/#...J####S/##.JJ#####"], ["\u306B\u306F\u3061\u7832 Continuations for TST 3 3", "JJZ......./JZZ..IIII./JZ...OO#S./##.LLOO#SS/#...L####S/##..L#####"], ["MKO\u7A4D\u307F", "S.....Z..I/SS...ZZ..I/JS...ZLOOI/JJJ.LLLOOI"], ["MKO\u7A4D\u307F MKO (MKO\u7A4D\u307F) 2", "S.....ZI../SS...ZZI../JS...ZLIOO/JJJ.LLLIOO"], ["MKO\u7A4D\u307F 6-3 Stacking", ".....J..../.....J..../LLL.JJ..../LSTTTZIIII/#SSTZZ##OO/##S.Z###OO/##TTT#####/###T######"], ["MKO\u7A4D\u307F 6-3 Stacking 2", "I........./I........./I...JJJ..L/ISTTTZJLLL/#SSTZZ##OO/##S.Z###OO/##TTT#####/###T######"], ["MKO\u7A4D\u307F 6-3 Stacking 3", "......OO../LLL...OO.I/LSTTTZJJJI/#SSTZZ##JI/##S.Z###.I/##TTT#####/###T######"], ["MKO\u7A4D\u307F STMB Cave", "#ZZ...#OO#/##ZZ.##OO#/##...#####/###.######"], ["MKO\u7A4D\u307F Unnamed Technique", "I........./I...OO..../IL..OOS.../IL...ZSSJJ/#LL.ZZ#SJ#/##..Z##.J#/##TTT#####/###T######"], ["MKO\u7A4D\u307F Unnamed Technique 2", "I........./IOO......./IOO..J...Z/IS...JLLZZ/#SS.JJ#LZ#/##S..##L.#/##TTT#####/###T######"], ["MKO\u7A4D\u307F T Overhang", "..T......./STT...Z..I/SST..ZZ..I/JS...ZLOOI/JJJ.LLLOOI"], ["MKO\u7A4D\u307F Stacking", ".......J../.SS.LLLJJJ/SS#.LZIIII/###.ZZ##OO/###.Z###OO/##TTT#####/###T######"], ["MKO\u7A4D\u307F 6-height PC", "......IIII/.....ZLLJJ/#...ZZ#LJ#/##..Z##LJ#/##TTT#####/###T######"], ["MKO\u7A4D\u307F 8-height PC 2", "#IIIISSLLL/#####TTTOO/####SSTLOO/##########"], ["MKO\u7A4D\u307F 8-height PC 3", "#JJJIIIISS/###J#OOSSL/#####OOLLL/##########"], ["TD Notch 3", "##JJ....../##J......./##J.LL####/###..L####/###.#L####/####.#####"], ["TD Covering with S or Z 3", ".........#/L....#####/L...SS####/LL.SS#####/##.#######/##.#######/##.#######/##.#######"], ["TD C-Spin 2", "OO...ZZ.../OO....ZZ.."], ["TD Opening C-Spin", "JJ......../J........./J.TTT...../L..TS...OO/L.ZZSS..OO/LL.ZZSIIII"], ["TD Opening C-Spin 3", "JJ......../J........./J.TTT...../L..TS...../L.ZZSS..../LL.ZZSIIII"], ["TD Perfect Clear", "##...OOSLL/#....OOSSL/#T###JJJSL/#TT##ZZJ##/#T####ZZ##/##.#######"], ["TD Perfect Clear 2", "##......OO/#.....SSOO/#T###SSLLL/#TT##ZZL##/#T####ZZ##/##.#######"], ["TD Perfect Clear 3", "##TJIIII##/#TTJJJ####/##T#######"], ["TD Fixing bad overhangs 2", "...Z....../..ZZ....../..Z......./JJJ.######/##J..#####/###.######/####.#####/####.#####/####.#####/####.#####"], ["TD Fixing bad overhangs 3", "..SS....../JSS......./JJJ.######/##...#####/###.######/####.#####/####.#####/####.#####/####.#####"], ["BT\u7832 BT Cannon (BT\u7832) 2", ".......###/........##/#######.##/######..##/IIIII...II/IIIIII.III/#######.##"], ["BT\u7832 1st Bag", "LLL.....S./LOO.T...SS/JOOTTT.ZZS/JJJIIII.ZZ"], ["BT\u7832 2nd Bag", "...Z...LLI/OOZZ....LI/OOZJJSS.LI/###JSS..#I/###J#TTT##/######T###/#######.##"], ["BT\u7832 3rd bag", "S........./SSOOI..ZZ./JSOOIL..ZZ/JJJ#IL.###/####ILL.##/#######T##/######TT##/#######T##"], ["BT\u7832 3rd bag 2", "..S......./JJSSI..ZZ./JOOSIL..ZZ/JOO#IL.###/####ILL.##/#######T##/######TT##/#######T##"], ["BT\u7832 4th bag", "OO......../OO......../SZZ......I/SSZZLJJ..I/#SLLLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT\u7832 4th bag 2", "....ZZ..../S..LLZZ..I/SSOOLJJ..I/#SOOLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT\u7832 4th bag 3", "LLL......./LZ......../ZZ.......I/ZSSOOJJ..I/SS#OOJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT\u7832 5th bag", "OO......../OO......../SZZ......I/SSZZLJJ..I/#SLLLJ...I/#######.##"], ["BT\u7832 5th bag 2", "..ZZ....../SLLZZ....I/SSLOOJJ..I/#SLOOJ...I/#######.##"], ["BT\u7832 5th bag 3", "...OO...../...OO...../..SLL....I/ZZSSLJJ..I/#ZZSLJ...I/#######.##"], ["BT\u7832 5th bag 4", "....ZZ..../S..LLZZ..I/SSOOLJJ..I/#SOOLJ...I/#######.##"], ["BT\u7832 5th bag 5", "ZZ......../SZZLL....I/SSOOLJJ..I/#SOOLJ...I/#######.##"], ["BT\u7832 5th bag 6", "LLL......./LZ......../ZZ.......I/ZSSOOJJ..I/SS#OOJ...I/#######.##"], ["BT\u7832 5th bag 7", "..LS....../LLLSS....I/OOZZSJJ..I/OO#ZZJ...I/#######.##"], ["BT\u7832 5th bag 8", "JJ......../J....S..../J....SS..I/OOZZLLS..I/OO#ZZL...I/#######.##"], ["BT\u7832 5th bag 9", "...SS...../..SSJJJ..I/OOZZLLJ..I/OO#ZZL...I/#######.##"], ["BT\u7832 5th bag 10", "ZZ......../LZZ..OO..I/LJJJSOO..I/LL#JSS...I/#######.##"], ["BT\u7832 Building BT Mid-game", "##...#####/###.######/SS.SSSSSSS"], ["BT\u7832 Building BT Mid-game 2", "OOO......./OO......../OO.OOOOOOO/OO..OOOOOO/##...#####/###.######/##.#######"], ["BT\u7832 BTD", ".......###/........##/#######.##/######..##/#####...##/######.###/#######.##/SSSSSS.SSS"], ["BT\u7832 BT STSD 3", ".......III/........II/IIIIIII.II/######..SI/#####...SS/######.ZZS/######..ZZ"], ["Mr. T-Spin's STD", "I........./I....L..../I....L..../I.S..LL..J/OOSSZZTTTJ/OO.S.ZZTJJ"], ["Mr. T-Spin's STD Mr. T-Spin's STD 2", ".........I/....J....I/....J....I/L..JJ..Z.I/LTTTSSZZOO/LLTSS.Z.OO"], ["Mr. T-Spin's STD TSS", ".........I/....J....I/....J....I/L..JJ..Z.I/L...SSZZOO/LL.SS.Z.OO"], ["Mr. T-Spin's STD TST", ".ZZ......./OOZZ....../OOSS....L./.SS.....L./........LL/.ZS......#/ZZSS#IJJ.#/ZOOS#IJ..#/#OO##IJ#.#/#####I#.##"], ["Mr. T-Spin's STD TSD 2", "..Z.....LL/IZZ.....#L/IZSSOO..#L/ISSJOO..##/I##JJJTTT#/#######T##"], ["Mr. T-Spin's STD TSS 2", "........ZI/....SS.ZZI/...SS..Z#I/...JJ...#I/LLLJOO.T##/L##JOO.TT#/#######T##"], ["Mr. T-Spin's STD DT Cannon", "...I..SZZ./...I..SSZZ/LLLI...S##/LOOI##.###/JOO##..###/JJJ##...##/######.###/######.###"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP", "...ZZ....I/S...ZZJJJI/SS.OOLLLJI/.S.OOL...I"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 2", "..LL.Z..../...LZZ..../JJ.LZSIIII/J..##SSOO#/J#.###SOO#"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 3", "..S......./..SS.Z...I/...SZZLLLI/J.##Z#LOOI/JJJ###.OOI"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 3 2", "..S......./..SS.ZI.../...SZZILOO/J.##Z#ILOO/JJJ###ILL."], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 3 3", "..S......./..SS.ZI.../...SZZILLL/J.##Z#ILOO/JJJ###I.OO"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+", ".....S..../.....SS.ZJ/OO#...SZZJ/OO##.##ZJJ/#######.##"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 2", "OO#TTTJJSS/OO##T#JSS#/######J###"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 3", "OO#TTTZZLL/OO##T##ZZL/#########L"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP 6-height PC", "OOJJSS..../OOJSS...../LLL##IIII#/L#J###...#"], ["\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP 8-height PC", ".........I/..LL.....I/...LOO.SSI/JJ.LOOSSTI/J..##ZZTT#/J#.###ZZT#"], ["TST Notch 2", "..LL....../...L....../JJ.L######/J..#######/J#.#######"], ["TST Two-step stair 5", ".......OO./.......OO./........##/...IIII.##/######..##/#######.##"], ["TST Using S or Z 3", "##....LL##/###....L##/###ZSS.L##/###SS..###/######.###"], ["TST Using S or Z 4", "##....####/###....###/###LLL.###/###LS..###/###.SS.###"], ["TST Using S or Z 5", "##....LL##/##.....L##/###.SSTL##/###SSTT###/######T###"], ["TST Shachiku Train", ".....LL##./......L###/..ZZ.#L###/...ZZ#####/##TOO#####/#TTOO#####/##T#######"], ["TST Incomplete TSTs 6", "......JJJ./.......JJ./##IIIITJJJ/####.TT##./######T###/#########."], ["TST Using JZ or LS", "...S######/...S######/...S######/...S######/SS.S######"], ["TST TSD to Double TST", "..SSS#####/..SSS#####/...#######/#.########"], ["TST TSD to Double TST 4", ".J..LL..../.J...L..../JJSS.L####/#SS..I####/##OO.I####/##OO.I####/###..I####/####.#####"], ["TST STSD", "..LL######/...L######/..SL######/..SS######/...S######/##T#######/#TT#######/#.T#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Building on top of a TSD 2", "S........./SS......../LS..J...../L...J...../LL.JJ###../S...Z#####/SS.ZZ#####/#S.Z######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Building on top of a TSD 3", "#........./##......../##..S#####/#...SS####/##.ZZS####/#...ZZ####/##.#######/##.#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Building on top of a TSD 4", "....#...../...OO...../#..OO#####/#...SS####/##.SS#####/#...######/##.#######/##.#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC LT Stacking", "L..#######/L...######/LL.#######/L..#######/L...######/LL.#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC LT Stacking 5", "#........./#..#....../#..#.SS.../####SS...I/######.##I/######..#I/######..#I"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC JL Prop 4", ".Z......../ZZ.....###/ZTTTSS####/##TSS#####/#....#####/##.#######/##.#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC JL Prop 5", ".Z......../ZZ......../ZTTTSS####/##TSS#####/#....#####/##.#######"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC JL Prop 6", ".....S..../J....SS.../JJJ...S..#/##JJ.OO###/##J..OO###/##J...####/####.#####/####.#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Tips", ".Z......../ZZSS....L./ZSS...LLL#/IIII.OO###/###..OO###/###...####/####.#####/####.#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Tips 2", "....S...../....SS..../.....S...#/IIII.OO###/###..OO###/###...####/####.#####/####.#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Tips 3", "....S...../....SS..../.....S...#/IIII.OO###/###..OO###/###...####/####.#####/####.#####/ZZZZ.ZZZZZ"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Tips 4", "....S...../....SS..../.....S...#/ZZZZ.ZZZZZ"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC JZ Stacking", "JJ......../J....#####/JZZ...####/JJZZ.#####/J....#####/JZZ...####/JJZZ.#####/J....#####/JZZ...####/JJZZ.#####/J....#####/J....#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC JZ Stacking 5", "JJ......../J.....J.../JZZ...JJJ./JJZZ..IIII/J.....J.../JZZ...JJJ./JJZZ..IIII/J.....J.../JZZ...JJJ./JJZZ..IIII/J.....J.../J.....JJJ."], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC Imperial Cross", "###..#####/OO...OOOOO/OOO.OOOOOO/LL...LLLLL/LLL.LLLLLL"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 Imperial Cross (\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9) 2", "III..IIIII/II...IIIII/###.######/##...#####/###.######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 Fixing Bad Overhangs 3", "..SS....../.SS......./JJJ.######/##J..#####/###.######/####.#####/####.#####/####.#####/####.#####"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 Fixing Bad Overhangs 6", "..OO....../.SOO....../#SS......./##S.######/##...#####/###.######/ZZZ.ZZZZZZ"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 Fixing Bad Overhangs 7", "J........./JJJ......./OO.....###/OO.#######/#...######/##.#######/##.#######/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 C-Spin", "..JJJ...../...SJ#####/##.SS#####/#...S#####/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 C-Spin 2", "..IIII..../...SLL####/##.SSL####/#...SL####/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 C-Spin 3", "..JJJ...../...SJ#####/##.SS#####/#TTTS#####/##T#######"], ["\u6B04\u5E72", "....SS..J./###SS...J#/######.JJ#/#######.##/#######.##/#######.##/#######.##"], ["\u6B04\u5E72 TSS", "....SS..J./###SS...J#/######.JJ#/#######.##/#######.##/#######.##"], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan", ".....SS.../....SS...Z/#######.ZZ/########Z./#########."], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan 2", ".....JJ.../.....J...Z/#####J#.ZZ/########Z./#########."], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan 3", "....LLL.../####L#...Z/#######.ZZ/########Z./#########."], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan 5", ".......###/IIII...###/###...Z###/####.ZZ###/#####Z.###/######.###"], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan 7", "....SS..../...SS...Z./######.ZZ./#######Z../########.."], ["\u968E\u6BB5\u7A4D\u307F Building Kaidan 8", "....SS..../...SS...ZI/######.ZZI/#######Z.I/########.I"], ["\u968E\u6BB5\u7A4D\u307F Fixing Parity 2", "......Z.../.....ZZLLI/#....ZOOLI/##S...OOLI/##SS.####I/##.S######/##.#######/##.#######/##.#######"], ["\u968E\u6BB5\u7A4D\u307F Fixing Parity 3", "....SS..../...SSZOO../#...ZZOOLL/##.TZIIIIL/##.TT####L/##.T######/##.#######/##.#######/##.#######"], ["\u968E\u6BB5\u7A4D\u307F Fixing Parity 4", "S........./SS......../#S......../##..Z...../##.ZZ####./##IZ######/##I#######/##I#######/##I#######"], ["\u968E\u6BB5\u7A4D\u307F SZ Prop", "....SS..../...SS...ZI/######.ZZI/######.Z.I/########.I"], ["\u968E\u6BB5\u7A4D\u307F SZ Prop 3", "..OO....../..OO...###/###...Z###/####.ZZ###/#####Z.###"], ["STMB\u30B1\u30A4\u30D6", "........S./........SS/####ZZ...S/#####ZZ.##/#####...##/#####...##/#####...##"], ["STMB\u30B1\u30A4\u30D6 2 TSDs 3", "..S......./..SS..ZZ../###S...ZZ#/#####.JJJ#/#####...J#/######.###"], ["STMB\u30B1\u30A4\u30D6 Cut Copy 3", ".SS......./SS...IIII./#ZZ...####/##ZZ.#####/###.######"], ["STMB\u30B1\u30A4\u30D6 Cut Copy 4", "...Z....../..ZZ....##/##Z...LL##/####.SSL##/####SS.L##/#######.##/#######.##"], ["STMB\u30B1\u30A4\u30D6 Magic Key 2", "###O....../##OOO#####/###O######/###O######/###OO#####/###O######"], ["STMB\u30B1\u30A4\u30D6 Magic Key 4", ".......L../.....LLL../#ZZ...####/#JZZ.#####/#JJJ.#####/###..#####/####.#####"], ["STMB\u30B1\u30A4\u30D6 Magic Key 6", "....LL#.../ZZ...L####/JZZ.#L####/JJJ.######/##..######/###.######"], ["STMB\u30B1\u30A4\u30D6 Stacking vs. STMB 2", "#....Z..../##..ZZ..../####Z...SS/######.SS#/######...#/#######.##/#######.##/#######.##"], ["STMB\u30B1\u30A4\u30D6 Making the 3-wide Column 3", "..OO....../##OO....../###...SS##/###..SS###/###....###"], ["STMB\u30B1\u30A4\u30D6 Making the 3-wide Column 5", "...OO...../...OO...../####...JJJ/#####.JJJJ/#####...J."], ["STSD Using J/L 2", "..LL....../...L....../JJ.L....../J..OO#####/J..OO#####"], ["STSD Using J/L 3", "..ZZ....../...ZZ...../JJ.#######/J..#######/J..#######"], ["STSD Using J/L 4", "..IIII..../...#######/JJ.#######/J..#######/J..#######"], ["STSD Boomerang 2", ".......ZZ./........ZZ/#####JJ.##/#####J..##/#####J..##/#####S#.##"], ["STSD Boomerang 3", ".......ZZ./........ZZ/#####JJ.##/#####J..##/#####J..##"], ["STSD Boomerang 5", "#####..ZZ./#####...ZZ/#####JJ.##/#####J..##/#####J..##/#####S#.##"], ["STSD Trinity 2", "I........./I..S....../I..SS#####/I...S#####/##.#######"], ["STSD Trinity 4", "JJZ......./JZZ....###/JZ...#####/###.######/###.######"], ["STSD STSD to Double TST 2", ".........#/.....L..##/..SLLL####/..SS######/...S######/##T#######/#TT#######/#.T#######"], ["STSD STSD Chaining 2", ".....#####/......####/##LLL.####/##LZ..####/##ZZ..####/##Z...####/###.JJJ###/###..SJ###/###..SS###/###...S###/###JJ.####/###J..####/###J..####"], ["STSD STSD Chaining 3", ".....#####/......####/###SS.####/##SS..####/##JJ..####/##J...####/##J.ZZ####/###..ZZ###/###..LL###/###...L###/###JJ.L###/###J..####/###J..####"], ["STSD STSD Chaining 4", ".SS..#####/SSJ...####/##JJJ.####/###Z..####/##ZZ..####/##Z...####/###.IIII##/###..SLL##/###..SSL##/###...SL##/###JJ.####/###J..####/###J..####"], ["STSD STSD Chaining 7", "##......../##......../##....OO../###.ZZOO.#/###..ZZ#.#/###..#####/###.######/###.######"], ["STSD King Crimson 2", ".Z......../ZZ......../Z........./I.########/I..#######/I.########/I..#######"], ["STSD Donation for the 1st TSD", "..########/...LLLLLLL/OO.OOOOOOO/O..OOOOOOO/L..LLLLLLL"], ["STSD Donation for the 1st TSD 2", "..#####.../...LLLL.../OOTOOOOOOO/OTTOOOOOOO/L.TLLLL..."], ["STSD Donation STSD", ".##..#####/LLL...LLLL/OOOOO.OOOO/OOOO..OOOO/LLLL..LLLL/.#########/.#########"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Building Shachiku Train 4", "IIII....../IIII....##/##I...LL##/####.SSL##/####SS.L##/#######.##/#######.##"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Compare With 2", "...Z....../..ZZ...###/##Z....###/####.SS###/####SS.###/######.###/######.###"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Compare With 4", "###...LL##/####.JJL##/#####J.L##/#####J#.##"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Empty Column", "##......##/###S....##/###S....##/###SOO.###/IIIIII.III/IIIIII.III"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Empty Column 2", "##....LL##/####...L##/####...L##/######.###/IIIIII.III/IIIIII.III"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Shachiku Train Chaining", "####....##/###TTTLL##/####TSSL##/####SS.L##/######.###/######.###"], ["Polymer T-Spins", "....O...../....O.####/III.O....#/.I..O...##/.I..O##..#/III.O##.##/....O...../....O...../....O..###/T..TO....#/TT.TO...##/T.TTO#..##/T..TO##.##/....O...../....O...../....O..###/SSS.O....#/S...O....#/SS..O##..#/S...O###.#"], ["Polymer T-Spins Iso-TSD 2", "#IIII...../SS......../#SS......./##..######/###.######"], ["Polymer T-Spins Godspin 2", ".....LLL../.....L..../######..../######..SS/######.SSJ/#######..J/#######.JJ"], ["Polymer T-Spins Godspin 3", "...I....../...I....../.Z.I....../ZZSIOO...J/ZTSSOOL..J/TTTSLLL.JJ"], ["Polymer T-Spins Yog-Sothoth 5", ".....SS.../....SSJ.../......J.../.....JJ###/#ZZ...####/##ZZ.#####/###..#####/####.#####"], ["Polymer T-Spins FinT Cannon 2", ".Z....ILLL/ZZ....ILOO/ZSST..IJOO/SSTTT.IJJJ"], ["\u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8 Using Anchor Set 2", "..Z......./..Z......./..Z......./..Z......./.#########/.#########/.J########/.J########/JJ.#######"], ["Practical Tetris Openers PCO", "LLL.....SS/LOO....SST/JOO...ZZTT/JJJ....ZZT"], ["\u3042\u3081\u307F\u3084\u7832 DT\u30D1\u30D5\u30A7\u304B\u3089\u306E\u3042\u3081\u307F\u3084\u7832", "....Z...../...ZZ...../...ZOO...I/STTTOOJJJI/SST#####JI/.S######.I/.L########/.L########/.LL#######"], ["\u3042\u3081\u307F\u3084\u7832 \u65B0DT\u30D1\u30D5\u30A7\u304B\u3089\u306E\u3042\u3081\u307F\u3084\u7832", ".........I/...ZZ.JJ.I/STTTZZJOOI/SST###JOOI/.S########/.L########/.L########/.LL#######"], ["\u3042\u3081\u307F\u3084\u7832 \u65B0DT\u30D1\u30D5\u30A7\u304B\u3089\u306E\u3042\u3081\u307F\u3084\u7832 2", ".........J/...ZZ.OO.J/STTTZZOOJJ/SST###IIII/.S########/.L########/.L########/.LL#######"], ["\u3042\u3081\u307F\u3084\u7832 \u65B0DT\u30D1\u30D5\u30A7\u304B\u3089\u306E\u3042\u3081\u307F\u3084\u7832 3", "......I.../......I.../...ZZ.IJ../STTTZZIJOO/SST###JJOO/.S########/.L########/.L########/.LL#######"], ["\u3042\u3081\u307F\u3084\u7832 \u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8\u3092\u7528\u3044\u305F\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8", ".........L/...ZZ..LLL/STTTZZIIII/SST#####OO/.S######OO/.J########/.J########/JJ.#######"], ["\u3042\u3081\u307F\u3084\u7832 \u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8\u3092\u7528\u3044\u305F\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 2", ".........I/.........I/...ZZ...LI/STTTZZLLLI/SST#####OO/.S######OO/.J########/.J########/JJ.#######"], ["\u3042\u3081\u307F\u3084\u7832 \u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8\u3092\u7528\u3044\u305F\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 3", ".........I/.........I/...ZZ...LI/STTTZZOOLI/SST###OOLL/.S########/.J########/.J########/JJ.#######"], ["\u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8 L\u30BD\u30D5\u30C8\u30C9\u30ED\u30C3\u30D7\u2192\u5E73\u7A4D\u307F", ".XXXXXXXXX/.LXXXXXXXX/.LXXXXXXXX/.LL#######"], ["\u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8 TSM\u2192\u5E73\u7A4D\u307F", ".TXXXXXXXX/TTTXXXXXXX"], ["\u30A2\u30F3\u30AB\u30FC\u30BB\u30C3\u30C8 TSM\u2192\u5E73\u7A4D\u307F 2", ".XXXXXXXXX/.XXXXXXXXX/.XXXXXXXXX/.T########"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "##.Z....../##ZZ....##/##ZTTTSS##/##OOTSS###/##OO...###/######.###/######.###/######.###/######.###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "#.Z......./#ZZ....J##/#ZTTTSSJ##/###TSSJJ##/###....###/###....###/###....###/#####..###/#####..###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "#J....ZZ.#/#JJJTTTZZ#/#IIIIT####/##....####/##....####/##....####/##....####/##....####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q5.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".Z......../ZZ......../ZTTTSSIIII/##TSSLL###/##....L###/##....L###/##....####/##....####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q6.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".Z......../ZZ......../ZTTTSSZ###/##TSSZZ###/##...Z.###/##...OO###/##...OO###/##...#####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u5E454\u30DE\u30B9\u306E\u5834\u5408", "........S./...J....SS/...JJJ...S/####LLL.##/####L...##/#####...##/#####...##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u5E454\u30DE\u30B9\u306E\u5834\u5408 2", "....OO..S./....O...SS/##IIIITTTS/####LLLT##/####L...##/######.###/######.###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u5E454\u30DE\u30B9\u306E\u5834\u5408 3", "....OO..S./....O...SS/XXXXLTTTXX/XXXX##TX#X/XXXX##.X##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "........##/.SS....L##/SSTTTLLL##/###TJJJ###/###...J###/###...####/###...####/###...####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "##......S./##......SS/##IIIITTTS/####LLLT##/####L...##/#####...##/#####...##/#####...##/#####...##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "......S.../##OO..SS##/##OOTTTS##/##LLLT####/##L...####/####.#####/####.#####/####.#####/####.#####/####.#####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "......S.../XXOO..SSXX/XXLTTTXXXX/XXXXTX#XXX/####.X####/####.#####/####.#####/####.#####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q4.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".J....ZZ../SJJJTTTZZ#/SSLLLT####/.SL...####/###...####/###...####/###...####/####..####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q5.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "J......ZZ./JJJZZTTTZZ/#LLLZZT###/#L.....###/#####..###/#####..###/#####..###/#####..###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 STSD\u7CFB", "......ZZ../.......ZZ./##IIIIT###/##LLLTT###/##L...T###/###...####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 STSD\u7CFB 2", "......XX../XXZZTTTXXX/XXXZZTXXXX/XXX...##XX"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 STSD\u7CFB 3", ".......ZZ./........ZZ/###IIIIT##/###JJJTT##/####.J.T##/####...###/####...###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 STSD\u7CFB 4", "...S...ZZ./###SSTTTZZ/####SJTT##/####...###/####...###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "#........./#.SS....../#SS.....##/###TIIII##/###TTJJJ##/###T...J##/####...###/####...###/####...###/####...###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "#........./#.SS....../#SSTTTSS##/###TTSSJ##/####...###/####...###/####...###/####...###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "###......./###.SS..../###SS...../#####TIIII/#####TTLLL/#####T.L.#/######...#/######...#/######...#"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "###......./###.SS...Z/###SSTTTZZ/#####TTLZ#/######...#/######...#/######...#"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u305D\u306E\u4ED6", "..ZZ....../...ZZL####/#.#LLL####/#.##..####/#.##..####/#.##..####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u305D\u306E\u4ED6 2", "........S./........SS/###LLL...S/###LJJJ.##/###...J.##/###...####/###...####"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u305D\u306E\u4ED6 3", "........S./........SS/###LLLTTTS/###LJJJT##/#####.J###/#####..###/#####..###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u305D\u306E\u4ED6 4", "...JJ...../...J.....L/###J.ZZLLL/####..ZZSS/####.##SS#/#######..#/#######..#/#######..#"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 3", "##..SS..../##JSSTTTSS/##JJJ#TSS#/##..##.###/##..##.###/##..##.###"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 3", ".SS.....##/SSTTTJJJ##/###TLLLJ##/###.L...##/#####...##/#####...##/#####...##/#####...##/#####...##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "....SS..OO/LLLSSTTTOO/LIIII#T###/....######/....######/....######"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q4.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "#OO......./#OO......L/##TTTZZLLL/###TSSZZ##/###SS...##/#####...##/#####...##/#####...##/#####...##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q5.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 3", "J....ZZ.../JJJTTTZZSS/####T##SS#/#######..#/#######..#/#######..#/#######..#/#######..#"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q6.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "##..ZZ..../##TTTZZLL#/###TIIIIL#/######..L#/######...#/#######.##/#######.##/#######.##"], ["\u5FDC\u7528\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q6.TSD\u30922\u56DE\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "XX..ZZ..../XXXXXX..LX/XXXXXXTTTX/##XX##XTXX/######X.##/#######.##"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u30C9\u30CD\u30A4\u30C8\u3092\u884C\u3046\u6642\u306E\u610F\u8B58", "LL..XX..../LXTTTXXXXX/LXXTXXXXXX/.#XX##XXXX/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 \u30C9\u30CD\u30A4\u30C8\u3092\u884C\u3046\u6642\u306E\u610F\u8B58 2", "....XX..../IXTTTXXXXX/IXXTXXXXXX/IXXX##XXXX/I#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 1\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62", "...XX...../S...XXXXXX/SS.XXXXXXX/.SX##XXXXX/.XX#######"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 1\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 2", "L..XX...../L...XXXXXX/LL.XXXXXXX/#.X##XXXXX/#.X#######"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "..L......./..L......./##LL....../###TTTOO##/####T#OO##/######.###/######.###"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".....OO.../.....OO.../######TTTZ/#######TZZ/########Z./#########."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "....Z...../...ZZ...../...ZS...../#TTTSS####/##T##S####/#####.####/#####.####"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q4.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".Z......../ZZ......../ZTTTJJJ###/##T###J###/######.###/######.###"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q5.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".ZJ.....##/ZZJ###TTT#/ZJJ####T##/.#########/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q6.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "..JJ....../OOJTTT####/OOJ#T#####/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62", "..Z......./.ZZ......./JZ...#####/JJJ.######/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 2", "..ZZ.J..../...ZZJ####/#.##JJ####/####.#####/####.#####"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 3", "..Z......./.ZZ......./#Z...SS###/###.SS####/###...####/####.#####"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 4", "..Z......./.ZZ......./SZ...#####/SS#.######/.S########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 5", "......##../JJSS...###/JSS##.####/J.########/#.########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62", ".I###..###/.I###..###/.I###..###/SI###...##/SS####.###/.S########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 2", "I.###..###/I.###..###/I.###..###/IZ###...##/ZZ####.###/Z.########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 3", "L.###..###/L.###..###/LL###...##/JJ####.###/J.########/J.########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 4", ".J###..###/.J###..###/JJ###...##/LL####.###/.L########/.L########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 5", "S.###..###/SS###...##/IS####.###/I.########/I.########/I.########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 6", ".Z###..###/ZZ###...##/ZI####.###/.I########/.I########/.I########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 7", "..###..###/OO###...##/OO####.###/I.########/I.########/I.########/I.########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 2\u5217\u5E45\u306E\u7A74\u3092\u57CB\u3081\u308B2\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 8", "..###..###/OO###...##/OO####.###/.I########/.I########/.I########/.I########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 T-spin FIN\u3092\u6253\u30642\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62", "...JJJ####/.....J####/.....#####/LLL..#####/L###.#####/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 T-spin FIN\u3092\u6253\u30642\u30DF\u30CE\u30C9\u30CD\u30A4\u30C8\u306E\u5F62 2", "..JJJ...../....J#####/....######/OO..######/OOT.######/.TTT######/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q1.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", ".....Z..../###.ZZ...#/###JZTTT##/###JJJT###/###.######/###.######"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q2.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "..L.SS..../##LSSTTT##/##LL##T###/###.######/###.######/###.######"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q3.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "..J......./..J......./#JJ......./##TTTSS###/###TSS####/###...####/###...####/###.######"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q4.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", ".......S../##.....SS./#####TTTSZ/######T#ZZ/########Z./#########./#########."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q5.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "##......../#TTTZZLL##/##T##ZZL##/######.L##/######.###/######.###"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q6.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002 2", "..SS....../JSSTTT####/JJJ#T#####/.#########/.#########"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q8.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "......ZZ../####TTTZZL/#####T#LLL/#########./#########./#########."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q9.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "######..S./#####TTTSS/######TOOS/#######OO./#########./#########."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q10.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", ".........I/......##.I/..######.I/TTT#####SI/#T######SS/########.S"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q11.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "........L./....####L./##TTT###LL/###T####JJ/########J./########J."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q12.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "#####..#.Z/####TTT#ZZ/#####T##ZI/########.I/########.I/########.I"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q14.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "......J.../..ZZ..J..#/TTTZZJJ###/#T###LL###/#####.L###/#####.L###/#####.####"], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q15.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "........I./#.......I./#..SS...I./##SSTTT#IZ/#####T##ZZ/########Z."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q16.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "...OO...../...OO...../####TTTJJJ/#####TLLLJ/#####.L.../#########./#########."], ["\u8131\u521D\u5FC3\u8005\u306E\u305F\u3081\u306E\u57FA\u672C\u7684\u306A\u30C9\u30CD\u30A4\u30C8 Q17.TSD\u3092\u6253\u3063\u3066\u304F\u3060\u3055\u3044\u3002", "........S./........SS/###SZZTTTS/###SSZZT##/###.S...##/#####.####/#####.####/#####.####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC \u5341\u5B57\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9", "....ZZ..../XX...ZZXXX/XXXX.XXXXX/XXX...XXXX/##XX.#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC \u7279\u5FB4", ".....XX.../XXX...XXXX/XXXX.XXXXX/XXX...#XXX/###X.#####/####I#####/####I#####/####I#####/####I#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC \u7279\u5FB4 2", ".....XX.../XXXTTTXXXX/XXXXTXXXXX/XXX..##XXX/###...####/####.#####"], ["\u30C0\u30D6\u30EB\u30C0\u30AC\u30FC \u7279\u5FB4 3", ".....XX.../XXX...XXXX/XXXX.XXXXX/XXX...#XXX/###X.#####/###..#####/###...####/####.#####"], ["DPC I\u7E70\u308A\u8D8A\u3057", ".....L..../...LLL..../STTTZJIIII/SSTZZJJJOO/.S.ZIIIIOO"], ["DPC I\u7E70\u308A\u8D8A\u3057 2", ".....OO..I/.....OO..I/SZZTTTJJJI/SSZZTLLLJI/.S...LIIII"], ["DPC I\u7E70\u308A\u8D8A\u3057 3", ".......S../.......SSI/JIIIITTTSI/JJJLZZTOOI/.LLL.ZZOOI"], ["DPC I-06\uFF1A%O>%J(100%)", ".........J/I.....S..J/IL..ZZSSJJ/ILTTTZZSOO/ILLTIIIIOO"], ["DPC I-07\uFF1A%J>%I(100%)", "I........./I........./I.....S.../ILLL..SSOO/JLZZTTTSOO/JJJZZTIIII"], ["DPC J-01\uFF1A%O>%J\u304B\u3064%Z>%S(100%)", ".........I/J......LLI/JJJSSTTTLI/OOSSZZTJLI/OO...ZZJJJ"], ["DPC J-02\uFF1A%O>%J\u304B\u3064%S>%Z(98.33%)", ".J.......I/.J.....LLI/JJSZZTTTLI/OOSSZZTJLI/OO.S...JJJ"], ["DPC J-04\uFF1A%I%J\u304C\u65E9\u3044\u6642(100%)", "........OO/........OO/........JJ/L..ZZ.S.JJ/LTTTZZSSJJ/LLTIIIISJJ"], ["DPC O\u7E70\u308A\u8D8A\u3057", ".......S../.......SSI/LLLJJTTTSI/LOOJZZTOOI/.OOJ.ZZOOI"], ["DPC O\u7E70\u308A\u8D8A\u3057 2", ".......J../.......JJJ/SIIIITTTLL/SSOOZZTOOL/.SOO.ZZOOL"], ["DPC O\u7E70\u308A\u8D8A\u3057 3", "....Z...../I..ZZ...../IOOZTTTJJJ/IOOSSTLOOJ/I.SSLLLOO."], ["DPC O\u7E70\u308A\u8D8A\u3057 4", ".Z......../ZZ.......I/ZTTTLLOOJI/OOTSSLOOJI/OOSS.L.JJI"], ["DPC O\u7E70\u308A\u8D8A\u3057 5", ".....S..../L....SS.../LZZTTTSJJJ/LLZZTOOOOJ/IIII.OOOO."], ["DPC O\u7E70\u308A\u8D8A\u3057 6", "......Z.../.....ZZ..J/LLLOOZTTTJ/LOOOOSSTJJ/.OO.SSIIII"], ["DPC O\u7E70\u308A\u8D8A\u3057 7", "..Z......./IZZ......./IZTTTLLOOJ/IOOTSSLOOJ/IOOSS.L.JJ"], ["DPC O-03 \u30C0\u30D6\u30EB\u30CF\u30FC\u30C8DPC\uFF1A%O>%S,%J>%Z(100%)", ".......S../.......SSI/LLLZZTTTSI/LOOJZZTOOI/.OOJJJ.OOI"], ["DPC O-03 \u30C0\u30D6\u30EB\u30CF\u30FC\u30C8DPC\uFF1A%O>%S,%J>%Z(100%) 2", ".......S../.......SSI/JJJOOTTTSI/ZZJOOLTOOI/.ZZLLL.OOI"], ["DPC S\u7E70\u308A\u8D8A\u3057", ".......S../.......SSI/SLLJJTTTSI/SSLJZZTOOI/.SLJ.ZZOOI"], ["DPC S\u7E70\u308A\u8D8A\u3057 2", ".......J../.......JJJ/SIIIITTTSS/SSOOZZTSSL/.SOO.ZZLLL"], ["DPC S\u7E70\u308A\u8D8A\u3057 3", "......Z.../.....ZZ..I/OOJJJZTTTI/OOSSJSSTLI/.SS.SSLLLI"], ["DPC S\u7E70\u308A\u8D8A\u3057 4", "......Z.../.....ZZ..J/SLLOOZTTTJ/SSLOOSSTJJ/.SL.SSIIII"], ["DPC S\u7E70\u308A\u8D8A\u3057 5", ".......S../.......SSI/SLLZZTTTSI/SSLJZZTOOI/.SLJJJ.OOI"], ["DPC S\u7E70\u308A\u8D8A\u3057 6", "...OO...../I..OO...../ITTTSSZZLL/IJTSSSSZZL/IJJJSS...L"], ["DPC S\u7E70\u308A\u8D8A\u3057 7", "LS......../LSS......./LLS......./JJTTTZIIII/JOOTZZSSSS/JOO.ZSSSS."], ["DPC S\u7E70\u308A\u8D8A\u3057 8", "LS......../LSS......./LLS......./JJTTTSSSSZ/JOOTSSSSZZ/JOO.IIIIZ."], ["DPC S\u7E70\u308A\u8D8A\u3057 9", "........L./...SS...L./OOSSTTTZLL/OOJJJTZZSS/IIIIJ.ZSS."], ["DPC S\u7E70\u308A\u8D8A\u3057 10", "I.Z......./IZZ......./IZTTTOOJJJ/ISSTLOOSSJ/SSLLL.SS.."], ["DPC S\u7E70\u308A\u8D8A\u3057 11", "....Z...../...ZZ....J/SLLZTTTSSJ/SSLOOTSSJJ/.SLOO.IIII"], ["DPC S\u7E70\u308A\u8D8A\u3057 12", ".....L..../...LLL..../STTTZJJJOO/SSTZZSSJOO/.S.ZSSIIII"], ["DPC S\u7E70\u308A\u8D8A\u3057 13", "....J...../....JJJ.../LLLOOSTTTZ/LSSOOSSTZZ/SSIIIIS.Z."], ["DPC S\u7E70\u308A\u8D8A\u3057 14", ".....OO.../....LOO.../.ZLLLSS..J/ZZSSSSTTTJ/ZSSIIIITJJ"], ["DPC S-05 \u30E9\u30A4\u30E0DPC\uFF1A%S>%O(100%)", ".........J/.........J/LLLIIII.JJ/LOO##STTTZ/#OO##SSTZZ/######S.Z#"], ["DPC T-01\uFF1A%O>%J(100%)", "......Z.../J....ZZ..I/JJJSSZTTTI/OOSSTTTTLI/OO...TLLLI"], ["DPC T-03\uFF1A%Z>%J>%O(98.9%)", "........OO/........OO/L..IIIIJJJ/LTTTSSTZZJ/LLTSSTTTZZ"], ["DPC", ".Z.......O/ZZ.......O/ZTTTLLJJJO/OOTSSLOOJO/OOSS.LOO.O"], ["DPC 2", "O....Z..../OI..ZZ..../OIOOZTTTJJ/OIOOSSTLOO/OI.SSLLLOO"], ["DPC 3", "..Z.....OO/.ZZ.....OO/OZTTTJJJOO/OSSTLOOJOO/SSLLLOO.OO"], ["DPC 4", ".OO.....S./.OO.....SS/JOOLLLTTTS/JOOLOOJTZZ/.OO.OOJJJZ"], ["DPC 5", ".....S..../.....SS..I/LLLTTTSOOI/LOOJTZZOOI/.OOJJJZZ.I/OOOOOOOOOO/.....S..../.....SS..I/SLLTTTSOOI/SSLJTZZOOI/.SLJJJZZ.I"], ["DPC 6", "..S....O#O/..SS..IO#O/TTTSOOIO#O/JTZZOOIO#O/JJJZZ.IO#O"], ["DPC 7", "....Z...../I..ZZ...../IOOZTTTJJZ/IOOSSTLJZZ/I.SSLLLJZ."], ["DPC 8", "OOLLTTTZJI/OOLLTTTZJI/OO#LSJZTJI/###LSSZJJI/#####S###I/##########/OOLLZZJJJI/OO#LSZZTJI/###LSSTTTI/#####S###I/##########/........../OOZZTTTSSI/OO#ZZTSSLI/###JJJLLLI/#####J###I"], ["DT\u7832 TSD\u5B8C\u6210\u5F62\u304B\u3089", "....JJ..../....JXXXXX/....JXXXXX/.....#XXXX/XXXX.#####/XXX..#####/XXX...####/####.#####/####.#####"], ["DT\u7832 DTDT(\u958B\u5E55DT\u7832\u304B\u3089\u306E\u6D3E\u751F)", ".....Z..../..LL.ZZ.../...LSSZ..I/JJ.L#SSOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["DT\u7832 DTDT(\u958B\u5E55DT\u7832\u304B\u3089\u306E\u6D3E\u751F) 2", ".......ZZ./........ZZ/.....SS.OO/I...SS..OO/ILJJJ#...Z/IL##J##.ZZ/ILL####.Z#/##T#######/#TT#######/##T#######"], ["DT\u7832 \u306E\u305D\u307F\u7832(Mr.T-Spin's STD\u304B\u3089\u306E\u6D3E\u751F)", "........L./........L./........LL/.OO......#/SOOZ#IJJT#/SSZZ#IJTT#/#SZ##IJ#T#/#####I#.##"], ["DT\u7832 \u306E\u305D\u307F\u7832(Mr.T-Spin's STD\u304B\u3089\u306E\u6D3E\u751F) 2", "........ZI/....SS.ZZI/...SS..Z#I/...JJ...#I/LLLJOO.T##/L##JOO.TT#/#######T##"], ["DT\u7832 \u306E\u305D\u307F\u7832(Mr.T-Spin's STD\u304B\u3089\u306E\u6D3E\u751F) 3", "...I..SZZ./...I..SSZZ/LLLI...S##/LOOI##.###/JOO##..###/JJJ##...##/######.###/######.###"], ["DTTKI \u7D44\u307F\u65B9", "JJ......../J........./J.ZZIIIIOO/L..ZZSSZOO/L.##SSZZ##/LL.###Z###/##T#######/#TT#######/##T#######"], ["DTTKI \u7D44\u307F\u65B9 2", "JJ......../J........./J.ZZIIIISS/L..ZZOOSSZ/L.###OO#ZZ/LL.#####Z#/##T#######/#TT#######/##T#######"], ["DTTKI \u7D44\u307F\u65B9 3", "...Z....../..ZZ....../..ZI....../...I....../##.I######/#..I######/##.#######"], ["DTTKI DTTKI\u30D1\u30D5\u30A7", "......XXXX/......XXXX/XX..XXXXXX/X...XX####/XTXXXX####/#TTX######/#TXX######/##.#######"], ["DTTKI DTTKI\u30D1\u30D5\u30A7 2", "JJZZLLIIII/JOOZZL####/JOOSSL####/##SS######"], ["DTTKI DTTKI\u30D1\u30D5\u30A7 3", "JJSSLLIIII/JSSOOL####/JZZOOL####/##ZZ######"], ["DTTKI DTTKI\u30D1\u30D5\u30A7 4", "XX..XXXXXX/X....XXXXX/X..XXXXXXX/#TTT######/##TX######"], ["DTTKI DTTKI\u30D1\u30D5\u30A7 5", "JJZZLLIIII/JOOZZL####/JOOSSL####/##SS######/#...######/##.#######"], ["\u9577\u65B9\u5F62\u306E\u6D88\u3057\u65B9 \u305F\u307E\u306B\u4F7F\u3046\u6280\u6CD5", "XTTT...XXX/XXTIIIIXXX/XXXX...XXX/####X..###"], ["\u9577\u65B9\u5F62\u306E\u6D88\u3057\u65B9 \u305F\u307E\u306B\u4F7F\u3046\u6280\u6CD5 2", "##ZZ...###/###ZZLL###/###...L###/####..L###"], ["\u9577\u65B9\u5F62\u306E\u6D88\u3057\u65B9 \u305F\u307E\u306B\u4F7F\u3046\u6280\u6CD5 3", "##J....###/##JJJLL###/####..L###/####..L###"], ["\u9577\u65B9\u5F62\u306E\u6D88\u3057\u65B9 \u305F\u307E\u306B\u4F7F\u3046\u6280\u6CD5 4", "....Z#####/L..ZZ#####/L..ZL#####/LLLLL#####"], ["\u9577\u65B9\u5F62\u306E\u6D88\u3057\u65B9 \u305F\u307E\u306B\u4F7F\u3046\u6280\u6CD5 5", "OO...#####/OO...#####/LLL..#####/LIIII#####"], ["\u7F70\u91D1\u7832 2\u5DE1\u76EE", "LLL....JJ./LZ.....JOO/ZZ.IIIIJOO/Z#....####/##...T####/####TT####/#####T####"], ["\u7F70\u91D1\u7832 2\u5DE1\u76EE 2", "LLL.....OO/LZ.....JOO/ZZ.IIIIJJJ/Z#....####/##...T####/####TT####/#####T####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE", "JJZ......./JZZ......I/JZL....OOI/LLL....OOI/###....##I/##.....###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 2", "JJZ......./JZZ....I../JZL....IOO/LLL....IOO/###....I##/##.....###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 3", "LOO....J.I/LOO..S.J.I/LLTTTSSJJI/###TZZS##I/##...ZZ###/##.#######/##..######/##.#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 4", "LOO....IJ./LOO..S.IJ./LLTTTSSIJJ/###TZZSI##/##...ZZ###/##.#######/##..######/##.#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 5", ".....ZZLLI/.SS..JZZLI/SS...JJJLI/###..OO##I/##...OO###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 6", ".....LJJJI/.SS..LZZJI/SS...LLZZI/###..OO##I/##...OO###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 7", "......S.../I...ZZSSOO/I..LLZZSOO/I...L#####/I##.L#####/##..J#####/###.J#####/##.JJ#####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 8", ".....IOOLL/.SS..IOOZL/SS...IJZZL/###..IJZ##/##...JJ###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE 9", ".....LLOOJ/.SS..ILOOJ/SS...ILZJJ/###..IZZ##/##...IZ###/##T#######/##TT######/##T#######"], ["\u7F70\u91D1\u7832 2\u5DE1\u76EE 3", "LLL....JJ./LZ.....JOO/ZZTIIIIJOO/Z#TTSS####/##TSS.####/####..####/#####.####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE", "JJZ......./JZZ......I/JZL....OOI/LLL....OOI/###SS..##I/##SSTTT###/#####T####/####..####/#####.####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE 2", "LLL......./LZJ......I/ZZJ....OOI/ZJJ....OOI/###SS..##I/##SSTTT###/#####T####/####..####/#####.####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE 3", "XXX......./XXX......X/XXX..LLXXX/###...LXXX/###XXTLXX#/###XTT####/###XXT####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE 4", "JJZ......./JZZ....I../JZL....IOO/LLL....IOO/###SS..I##/##SSTTT###/#####T####/####..####/#####.####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE 5", "LLL......./LZJ....I../ZZJ....IOO/ZJJ....IOO/###SS..I##/##SSTTT###/#####T####/####..####/#####.####"], ["\u7F70\u91D1\u7832 3\u5DE1\u76EE\u21924\u5DE1\u76EE 6", "XXX......./XXX....X../XXX..LLXXX/###...LXXX/###XXTL#XX/###XTT####/###XXT####"], ["\u80CC\u9762T\u30B9\u30D4\u30F3\u306E\u305F\u3081\u306E\u7A7A\u4E2D\u5C4B\u6839\u306E\u4ED8\u3051\u65B9 \u58C1\u304C1\u6BB5\u306E\u5834\u5408", "J..#######/JJJ#######/IIII######/...#######/.#########/..########/.#########"], ["\u80CC\u9762T\u30B9\u30D4\u30F3\u306E\u305F\u3081\u306E\u7A7A\u4E2D\u5C4B\u6839\u306E\u4ED8\u3051\u65B9 \u58C1\u304C2\u6BB5\u306E\u5834\u5408", "T..XXXXXXX/TTSSXXXXXX/TSSXXXXXXX/...#######/.#########/..########/.#########"], ["\u80CC\u9762T\u30B9\u30D4\u30F3\u306E\u305F\u3081\u306E\u7A7A\u4E2D\u5C4B\u6839\u306E\u4ED8\u3051\u65B9 \u58C1\u304C3\u6BB5\u306E\u5834\u5408", "JJSS######/JSS#######/J..#######/...#######/.#########/..########/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 2\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066", "..S....T../..SS..TT../...S...T../........../.###..####/.###..####/.###S.####/.###SS####/.####S####/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 2\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 2", "...Z..T.../..ZZ..TT../..Z...T.../........../.X##..##XX/.X##..##XX/.X##.T##XX/.###TT####/.###XT####/.###X#####"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 2\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 3", ".......I../..LL...I../...L...I../...L...I../........../.###..####/.###..####/.###..####/.####.####/.####.####/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 2\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 4", ".L......J./.L..OO..J./.LL.OO.JJ./........../.###..####/.###..####/.###LL####/.####L####/.####L####/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 2\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 5", ".......I../..JJ...I../..J....I../..J....I../........../.###..####/.###.I####/.###.I####/.####I####/.####I####/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 3\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066", ".......I../..JJ...I../..J....I../..J....I../........../.###..T###/.###.TT###/.###.#T###/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 3\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 2", ".......I../..LL...I../...L...I../...L...I../........../.###T..###/.###TT.###/.###T#.###/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 3\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 3", ".....Z..../....ZZ..../....Z...../......I.../.###..I###/.###..I###/.###.#I###/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 3\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 4", "....JJ..../....J...../....J...../......I.../.###..I###/.###.#I###/.###.#I###/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 3\u5217\u306E\u51F9\u307F\u306B\u3064\u3044\u3066 5", ".....LL.../......L.../......L.../....I...../.###I..###/.###I#.###/.###I#.###/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 \u7A74\u306B\u5411\u304B\u3063\u3066\u4F4E\u304F\u306A\u308B\u5730\u5F62\u3092\u4F5C\u308B\u30B3\u30C4", "......SST./.....SSTTT/....OO####/.###OO####/.#########/.#########/.#########"], ["\u30C6\u30C8\u30EA\u30B9\u306E\u57FA\u790E\u77E5\u8B58\u3068\u5E73\u7A4D\u307F\u306E\u30B3\u30C4 \u88DC\u8A18\uFF1A\u59A5\u5354\u6D88\u3057", ".....X..XX/.ZXX.XX.XX/ZZXXXXXXXX/ZXXXX#XX##/.###X##X##/.#########/.#########/.#########"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9", "T........./TTXX....../T..XX...../#X.XXXXXXX/#...XXXXXX/##.##XXXXX"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 2", ".TXX....../TTTXX...../XX.XXXXXXX/X...XXXXXX/##.##XXXXX"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 3", "..XX....../...XX...../XXTXXXXXXX/XTT.XXXXXX/XXT##XXXXX"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 4", "..XX....../...XX...../XX.XXXXXXX/XTTTXXXXXX/XXT##XXXXX"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 5", "..XX....../...XX...../XXTXXXXXXX/X.TTXXXXXX/XXT##XXXXX"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 TSD\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9", "..OO....../..OOZ...../...ZZ...../##.Z######/#...######/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 TSD\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9 2", "..OO....../..OO....../...LLL..../##.L######/#...######/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 TSD\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9 3", "..OO....../..OO....../...JJ...../##.J######/#..J######/##.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u5341\u5B57\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9", "..ZZ....../...ZZXXXXX/XX.XXXXXXX/X...XXXXXX/XX.#######"], ["\u30A4\u30F3\u30DA\u30EA\u30A2\u30EB\u30AF\u30ED\u30B9 \u5341\u5B57\u5F62\u304B\u3089\u306E\u7D44\u307F\u65B9 2", "...ZZ...../X...ZZXXXX/XX.XXXXXXX/X...#XXXXX/#X.#######"], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u57FA\u672C\u7CFB", ".....OO.../.....OO.../######TTTZ/#######TZZ/########Z./#########./#########."], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u57FA\u672C\u7CFB 2", ".....SS.../####SS...Z/#######.ZZ/########Z./#########."], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u57FA\u672C\u7CFB 3", ".....JJ.../#####J...Z/#####J#.ZZ/########Z./#########."], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u6253\u5F8C", ".....SS.../####SS...Z/#######.ZZ/#######.Z./#########./#########./#########."], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u6253\u5F8C 2", ".....SS.../XXXXSS...T/XXXXXXX.TT/XXXXX##XXT/#######XX./#######X#."], ["\u968E\u6BB5\u306E\u30C9\u30CD\u30A4\u30C8 \u3042\u3081\u307F\u3084\u7832", "...ZZ....I/STTTZZJJJI/SST#####JI/.S######.I/.L########/.L########/.LL#######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 %L-1", "L........./L...XXXXXX/LL.XXXXXXX/#X.XXXXXXX/#X.X######/##.#######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 %L-3", "...XXXXXXX/LLXXXXXXXX/XLXXXXXXXX/XLX#######/#.########"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 %Z-1", "ZZ...XXXXX/XZZ.XXXXXX/XXX.XXXXXX/##X.X#####/###.######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 QTK(QnaTakaiKabe)", "...XXXXXXX/S.XXXXXXXX/SSXXXXXXXX/XSX#######/.X########/.#########"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B7\u30E3\u30ED\u30A6\u30B0\u30EC\u30A4\u30F4(Shallow Grave)", "......XXXX/XXXX...XXX/XXXXLLLXXX/XXXXL.####/####X.####/#####.####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B7\u30E3\u30ED\u30A6\u30B0\u30EC\u30A4\u30F4(Shallow Grave) 2", "......XXXX/XXXX...XXX/XXXXL.XXXX/XXXXX.####/####X.####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B7\u30E3\u30ED\u30A6\u30B0\u30EC\u30A4\u30F4(Shallow Grave) 3", "..OO....../..OO....../...#######/LLL#######/L.########/..########/..########"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B7\u30E3\u30ED\u30A6\u30B0\u30EC\u30A4\u30F4(Shallow Grave) 4", "..OO....../..OO....../...XXXXXXX/L.##XXXXXX/..##XXXXXX/..########"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30C7\u30B8\u30E3\u30F4(Dejavu)", "XXX......./XX...XXXXX/XXXLLXXXXX/###.LXXXXX/###XL#####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30C7\u30B8\u30E3\u30F4(Dejavu) 2", "....XXXXXX/XX...XXXXX/XXXLLXXXXX/XXX.L#####/##XXL#####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u8CAB\u306E\u6280\u6CD5", "X..XXXXXXX/X...XXXXXX/XIIIIXXXXX/#X.#######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 WC\u92E4\u306E\u5203(WC Plowshare)", "..JJJXXXXX/....JXXXXX/XXTXXXXXXX/XTT#######/XXT#######/##.#######/##.#######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B0\u30EA\u30E0\u30B0\u30ED\u30C3\u30C8(Grim Grotto)", "XXXX....../XXX......./XXX.SSXXXX/###SSXXXXX/###..XXXXX/###.######"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B0\u30EA\u30E0\u30B0\u30ED\u30C3\u30C8(Grim Grotto) 2", "XXXX....../XXX......./XXX.SSXXXX/###..XXXXX/###.XXXXXX"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30C9\u30EC\u30A4\u30F3\u30D1\u30A4\u30D7(Drain Pipe)", "XX......../XXX..XXXXX/XXX...XXXX/##XXXZXXXX/###XZZ####/###XZ#####/####.#####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30B9\u30A4\u30C3\u30C1(switch)", "......SS../XXXXXSSXXX/XXXX...XXX/XXXXX.##XX/#####.####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u30A2\u30A4\u30B9\u30A2\u30C3\u30AF\u30B9(Ice Axe)", "XXXX....../XXXX....../XXXX.LXXXX/###LLLXXXX/####..XXXX/####.#####"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u3082\u3050\u3089\u306E\u5DE3", "XXX.ZZXXXX/XXX..ZZXXX/XXXXX.XXXX/###X...###/###X...###/######.###"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u3082\u3050\u3089\u306E\u5DE3 2", "XXX...XXXX/XXX....XXX/XXXXXZXXXX/###XZZ.###/###XZ..###/######.###"], ["\u524A\u308A\u306E\u6280\u6CD5\u307E\u3068\u3081 \u3082\u3050\u3089\u306E\u5DE3 3", "XXX...XXXX/XXX....XXX/XXXXZZ.XXX/###XZ..###/###XXX.###"], ["LST\u7A4D\u307F LST\u7A4D\u307F\u3068\u306F", "......#.../......##../...S..####/L..SS.####/LTTTS#####/LLT#######/##.#######"], ["LST\u7A4D\u307F LST\u7A4D\u307F\u3068\u306F 2", "........##/........##/......####/...S.#####/L..SS#####/LTTTS#####/LLT#######/##.#######/##.#######"], ["LST\u7A4D\u307F LST\u7A4D\u307F\u306E\u7A4D\u307F\u65B9", "...JJJ..../L..ZZJS.../LTTTZZSSOO/LLTIIIISOO"], ["LST\u7A4D\u307F LST\u7A4D\u307F\u306E\u7A4D\u307F\u65B9 2", ".........I/.........I/...ZZ..OOI/STTTZZJOOI/SST###JJJL/#S.####LLL"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB2\uFF1AJ\u30FBZ\u306E\u6D3B\u7528", "....Z...../...ZZ...../L..ZS...../LTTTSS####/LLT##S####/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB3\uFF1A\u305D\u306E\u4ED6\u306E\u7A4D\u307F\u65B9", "...OO#####/L..OO#####/LTTT######/LLT#######/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB4\uFF1A\u5DE6\u5074\u306E\u5E95\u4E0A\u3052", "...S.#####/L..SS#####/L...S#####/LL.OO#####/##.OO#####/##.#######/##.#######/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB4\uFF1A\u5DE6\u5074\u306E\u5E95\u4E0A\u3052 2", ".Z...#####/ZZ..J#####/Z...J#####/OO.JJ#####/OO.#######/##.#######/##.#######/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB4\uFF1A\u5DE6\u5074\u306E\u5E95\u4E0A\u3052 3", ".....XXXXX/...JJXXXXX/...JXXXXXX/...JX#####/XTTT######/XXT#######/XX.#######/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB4\uFF1A\u5DE6\u5074\u306E\u5E95\u4E0A\u3052 4", "S........./SS......../IS......../I...######/IJ.JJ#####/IJ.J######/JJ.J######/##.#######/##.#######"], ["LST\u7A4D\u307F \u30EC\u30D9\u30EB4\uFF1A\u5DE6\u5074\u306E\u5E95\u4E0A\u3052 5", "S........./SS......../LS......../L...######/LL.JJ#####/OO.J######/OO.J######/##.#######/##.#######"], ["\u306E\u305D\u307F\u7832 \u5F62\u3068\u6D88\u3057\u65B9", "........X./........X./.......TXX/.XX....TTX/XXXXXXXT#X"], ["\u306E\u305D\u307F\u7832 \u5F62\u3068\u6D88\u3057\u65B9 2", "...I..S.OO/...I..SSOO/LLLI...S##/LZJI##.###/ZZJ##..###/ZJJ##...##/######.###/######.###"], ["\u306E\u305D\u307F\u7832 \u5F62\u3068\u6D88\u3057\u65B9 3", ".......Z../.S....ZZ../.SS...ZLLL/IJS....L##/IJJJ##.###/IOO##..###/IOO##...##/######.###/######.###"], ["\u306E\u305D\u307F\u7832 3\u5DE1\u76EE\u306EO\u304C\u9045\u3044\u5834\u5408", ".....OO.../.....OO.../........ZI/.......ZZI/.......Z#I/...JJ...#I/LLLJ...T##/L##J...TT#"], ["\u306E\u305D\u307F\u7832 3\u5DE1\u76EE\u306EO\u304C\u9045\u3044\u5834\u5408 2", "........ZI/.......ZZI/.......Z#I/...JJ...#I/LLLJ.OOT##/L##J.OOTT#"], ["\u306E\u305D\u307F\u7832", "........ZI/.......ZZI/.......Z#I/...JJ...#I/LLLJOO..##/L##JOOTTT#/#######T##"], ["\u6B04\u5E72 \u57FA\u672C\u5F62\u3068\u7D44\u307F\u65B9\u30FB\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9", "....OO..../#L..OO..../#L...#####/#LL.######/##.#######/##.#######"], ["\u6B04\u5E72 TSD", "XX..XX..../XXTTTXXXXX/XXXTXXXXXX/##.X##XXXX/##.#######"], ["\u6B04\u5E72 TSS", "XX.TXX..../XX.TTXXXXX/XXXTXXXXXX/##.###XXXX/##.#######"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u57FA\u672C\u5F62\u3068\u7D44\u307F\u65B9\u30FB\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9", "######..../#####TTTLL/######TSSL/######SS.L/#########./#########."], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u57FA\u672C\u5F62\u3068\u7D44\u307F\u65B9\u30FB\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 2", ".......Z../......ZZ../XXXXXXZTTT/XXXXXXSSTL/XXXXXX##X./#########."], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u57FA\u672C\u5F62\u3068\u7D44\u307F\u65B9\u30FB\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 3", "........OO/.SS....JOO/SSTTTLLJJJ/###TSSL###/###SS.L###"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u57FA\u672C\u5F62\u3068\u7D44\u307F\u65B9\u30FB\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9 4", "I........./I...Z...../I..ZZ...OO/ISSZTTTJOO/###SSTL###"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u4E0B\u7A74\u304C2x2\u30DE\u30B9\u7A7A\u3044\u3066\u3044\u308B\u3068\u304D\u306E\u793E\u755C\u30C8\u30EC\u30A4\u30F3", ".Z......../ZZ......../ZTTTLL####/OOTSSL####/OOSS.L####/####..####/####.#####"], ["\u793E\u755C\u30C8\u30EC\u30A4\u30F3 \u958B\u5E55DT\u7832\u304B\u3089\u306E\u793E\u755C\u30C8\u30EC\u30A4\u30F3(DT\u793E\u755C)", "....S...../....SS..../JJ...S####/JZZ.######/J.ZZ######/..LL######/...L######"], ["stick spin \u57FA\u672C\u5F62", "I........./I........./I........./I.SS..JJ../#SS...JLOO/###TZZJLOO/###TTZZLL#/###T######/####.#####"], ["stick spin 3\u5DE1\u76EE\u21924\u5DE1\u76EE", "OO.......I/OOSS..L..I/#SS...L.JI/###TZZLLJI/###TTZZJJ#/###T######/####.#####"], ["stick spin 3\u5DE1\u76EE\u21924\u5DE1\u76EE 2", "......J..I/..SS..JJJI/#SS...LLLI/###TZZLOOI/###TTZZOO#/###T######/####.#####"], ["stick spin 3\u5DE1\u76EE\u21924\u5DE1\u76EE 3", "........LI/..SS..LLLI/#SS...OOJI/###TZZOOJI/###TTZZJJ#/###T######/####.#####"], ["stick spin 2\u5DE1\u76EE", "I........./IOO......./IOOZ...JJJ/I#ZZ....LJ/##ZTTTLLL#/####TSS###/####SS.###"], ["stick spin 3\u5DE1\u76EE", "#JJJILLLOO/###JILSSOO/####ISS###/####ITTT##/######T###"], ["stick spin 3\u5DE1\u76EE 2", "#IIIIJJZOO/###LLJZZOO/####LJZ###/####LTTT##/######T###"], ["stick spin 3\u5DE1\u76EE 3", "#IIIIJSSOO/###LLJJJOO/####LSS###/####LTTT##/######T###"], ["stick spin 3\u5DE1\u76EE 4", "#IIIITTTOO/###JJJTZOO/####LLL###/####LJZZ##/######Z###"], ["stick spin 3\u5DE1\u76EE 5", "#IIIISLLOO/###ZZSSLOO/####ZZS###/####JJJL##/######J###"], ["stick spin 3\u5DE1\u76EE 6", "#IIIISTTTL/###ZZSSLLL/####ZZS###/####JJJT##/######J###"], ["stick spin 3\u5DE1\u76EE 7", "#IIIIJJJOO/###ZZSSJOO/####ZZT###/####SSTT##/######T###"], ["stick spin 3\u5DE1\u76EE 8", "#JJJIIIIOO/###JLTTTOO/####LZZ###/####LLZZ##/######T###"], ["stick spin 3\u5DE1\u76EE 9", "#JJJSTTTOO/###JSSTZOO/####LLL###/####LSZZ##/######Z###"], ["stick spin 3\u5DE1\u76EE 10", "#JJJIIIIOO/###JLLLZOO/####TTT###/####LTZZ##/######Z###"], ["stick spin 3\u5DE1\u76EE 11", "#IIIITTTOO/###ZZJJJOO/####ZZL###/####LLLJ##/######T###"], ["stick spin 3\u5DE1\u76EE 12", "#IIIIJJJOO/###LLTTTOO/####LST###/####LSSJ##/######S###"], ["stick spin 3\u5DE1\u76EE 13", "#JJJITTTOO/###JILLLOO/####IZZ###/####ILZZ##/######T###"], ["stick spin 3\u5DE1\u76EE 14", "#IIIITTTOO/###LLJSSOO/####LSS###/####LJJJ##/######T###"], ["stick spin 3\u5DE1\u76EE 15", "#JJJLLLZOO/###JLTZZOO/####TTT###/####IIII##/######Z###"], ["stick spin 3\u5DE1\u76EE 16", "#IIIISSLOO/###ZZLLLOO/####ZZT###/####SSTT##/######T###"], ["stick spin 3\u5DE1\u76EE 17", "#IIIILLJOO/###TTTLJOO/####TSS###/####SSJJ##/######L###"], ["stick spin 3\u5DE1\u76EE 18", "#JJJTTTZOO/###JIIIIOO/####LLL###/####LTZZ##/######Z###"], ["stick spin 3\u5DE1\u76EE 19", "#JJJLLLZOO/###JSTTTOO/####SST###/####LSZZ##/######Z###"], ["stick spin \u30D1\u30D5\u30A7\u304C\u53D6\u308C\u306A\u3044\u5834\u5408", "...L....../#LLL...ZZ./###TTTSSZZ/####TSS###/####....##/######.###"], ["stick spin 2\u5DE1\u76EE 2", "IIII....../JJSS....../JSSZ....../J#ZZ....L./##ZTTTLLL#/####TOO###/####.OO###"], ["stick spin 2\u5DE1\u76EE 3", ".........I/JJSS.....I/JSSZ.....I/J#ZZ....LI/##ZTTTLLL#/####TOO###/####.OO###"], ["stick spin 3\u5DE1\u76EE 20", "####TTTJJJ/####ITLLSJ/####IOOLSS/####IOOL#S/####I#####"], ["stick spin 3\u5DE1\u76EE 21", "####JJIIII/####JTTTLL/####JZTSSL/####ZZSS#L/####Z#####"], ["stick spin 3\u5DE1\u76EE 22", "####JJTLLI/####JTTTLI/####JZOOLI/####ZZOO#I/####Z#####"], ["stick spin 3\u5DE1\u76EE 23", "####JJZOOI/####JZZOOI/####JZTTTI/####LLLT#I/####L#####"], ["stick spin 3\u5DE1\u76EE 24", "####TTTSSI/####JTSSZI/####JJJZZI/####LLLZ#I/####L#####"], ["stick spin 3\u5DE1\u76EE 25", "####OOIIII/####OOZZLL/####JJTZZL/####JTTT#L/####J#####"], ["stick spin 3\u5DE1\u76EE 26", "####JJJOOI/####ZZJOOI/####TZZSSI/####TTSS#I/####T#####"], ["stick spin 3\u5DE1\u76EE 27", "####OOIIII/####OOSSLL/####JJTTTL/####JSST#L/####J#####"], ["stick spin 3\u5DE1\u76EE 28", "####TTTLOO/####ILLLOO/####IZZJJJ/####ITZZ#J/####I#####"], ["stick spin 3\u5DE1\u76EE 29", "####LLLOOI/####JJJOOI/####LZJSSI/####ZZSS#I/####Z#####"], ["stick spin 3\u5DE1\u76EE 30", "####LLLJJJ/####LZOOSJ/####ZZOOSS/####IIII#S/####Z#####"], ["stick spin 3\u5DE1\u76EE 31", "####SLLOOI/####SSLOOI/####JJTTTI/####JSLT#I/####J#####"], ["stick spin 3\u5DE1\u76EE 32", "####IIIILL/####TTTZZL/####JJOOZZ/####JTOO#J/####J#####"], ["stick spin 3\u5DE1\u76EE 33", "####JJIIII/####JZZTLL/####OOTTTL/####OOZZ#L/####J#####"], ["STMB Cave \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9", "...Z....../..ZZ....../..Z...SS../####.SS###/####...###"], ["STMB Cave \u7279\u5FB4", "J.Z......./JZZ..LLLOO/JZTTTSSLOO/###TSS####/###...####/####.#####"], ["STSD \u57FA\u672C\u5F62\u3068\u30E9\u30A4\u30F3\u306E\u6D88\u3057\u65B9", "..XX....../...X....../XXTXXXXXXX/XTT#XXXXXX/X.T#XXXXXX"], ["STSD 3\u5217\u7A7A\u304D\u304B\u3089\u306E\u7D44\u307F\u65B9", "..IIII..../...#######/JJ.#######/J..#######/J..#######"], ["STSD \u6CE8\u610F\u70B9\u3068\u30EA\u30AB\u30D0\u30EA\u30FC", "..LL....../...L....../JJ.LXXXXXX/J.T#XXXXXX/XTT#XXXXXX/##T#######"], ["STSD \u6CE8\u610F\u70B9\u3068\u30EA\u30AB\u30D0\u30EA\u30FC 2", "..XX....../...X....../XXJXXXXXXX/X.J#XXXXXX/XJJ#XXXXXX/##.#######"], ["TPC %I-01 \u30AC\u30E0\u30B7\u30EDTPC", "IOO......./IOO......./IJJ......./IJ....SS../#JTZZSSLLL/##TTZZ#L##/##T#######/###.######"], ["TPC %I-01 \u30AC\u30E0\u30B7\u30EDTPC 2", "I........./I........./IJJ.....OO/IJ....SSOO/#JTZZSSLLL/##TTZZ#L##/##T#######/###.######"], ["TPC %J-02 \u30E1\u30FC\u30D7\u30EBTPC", "JJOO....../JSOO....../JSS.....LI/##STZZLLLI/###TTZZ##I/###T#####I/####.#####"], ["TPC %S-01 \u5929\u5730TPC", ".......LOO/.......LOO/JJ.....LL#/JS......##/JSSIIIIT##/##S#ZZTT##/#####ZZT##/####...###"], ["TPC %S-01 \u5929\u5730TPC 2", ".......LLL/.......LSS/OO.....SS#/OO......##/JJJIIIIT##/##J#ZZTT##/#####ZZT##/####...###"], ["TPC %S-02 \u5869\u713C\u304DTPC", ".......JJI/.......J#I/.......J#I/.ZS.....#I/ZZSSLLLT##/ZOOSL#TT##/#OO####T##/######.###"], ["TPC %S-02 \u5869\u713C\u304DTPC 2", ".......JJI/.......J#I/.......J#I/.ZZ.....#I/OOZZLLLT##/OOSSL#TT##/#SS####T##/######.###"], ["TPC %S-02 \u5869\u713C\u304DTPC 3", ".......JJI/.......J#I/.......J#I/.OO.....#I/SOOZLLLT##/SSZZL#TT##/#SZ####T##/######.###"], ["TPC %S-02 \u5869\u713C\u304DTPC 4", ".......JJI/.......J#I/.......J#I/.SS.....#I/SSOOLLLT##/ZZOOL#TT##/#ZZ####T##/######.###"], ["TPC %T-01 mL TPC(100%)", ".........I/..L.....JI/OOL.....JI/OOLL...JJI/###ZZTTT##/####ZZT###/####...SS#/#####.SS##"], ["TPC %T-01 mL TPC(100%) 2", ".........I/..L......I/OOL......I/OOLL.....I/###ZZ...##/####ZZS###/####..SS.#/#####..S##"], ["TPC %T-01 mL TPC(100%) 3", "OOJJJILLL#/OO#SJILZ##/###SSIZZ##/####SIZ###/####TTT###/#####T####"], ["TPC %T-01 mL TPC(100%) 4", "OOZZTTTSS#/OO#ZZTSS##/###LLIJJ##/####LIJ###/####LIJ###/#####I####"], ["TPC %T-01 mL TPC(100%) 5", "OOZZTTTJJ#/OO#ZZLIJ##/###LLLIJ##/####STI###/####SSI###/#####S####"], ["U\u7832 3\u5DE1\u76EE", "....OOI.LL/....OOI..L/....JJI.SL/....J#I.SS/ZZ##J##..S/.ZZ####..#/##T#######/#TT#######/##T#######"], ["U\u7832 4\u5DE1\u76EE", ".....Z..../....ZZSS../....ZSS.../ILLL###T##/ILOO###TT#/IJOO###T##/IJJJ###.##/#######..#/.######..#"], ["U\u7832 4\u5DE1\u76EE 2", "......Z.../...OOZZ.../...OOZ..../ISLL###T##/ISSL###TT#/IJSL###T##/IJJJ###.##/#######..#/.######..#"], ["U\u7832 4\u5DE1\u76EE 3", "......S.../......SS../.....OOS../.....OO.../ILLL###T##/ILZJ###TT#/IZZJ###T##/IZJJ###.##/#######..#/.######..#"], ["U\u7832 4\u5DE1\u76EE 4", "......OO../......OO../......SS../.....SS.../IJJZ###T##/IJZZ###TT#/IJZL###T##/ILLL###.##/#######..#/.######..#"]];

  // ../tetrio-hub/tools/butter/hd-mids.json
  var hd_mids_default = [["1-11th Compromise Cannon 2", "JJOO....../J#OO..LS../J##...LSSI/###TZZLLSI/###TTZZ##I/###T#####I/####.#####"], ["1-11th Compromise Cannon 3", ".OOJ....../.OOJ....../.#JJ..LS../.##...LSSI/###TZZLLSI/###TTZZ##I/###T#####I/####.#####"], ["1-11th Compromise Cannon 4", ".SLL....../.SSL....../.#SL..JJ../.##...JOOI/###TZZJOOI/###TTZZ##I/###T#####I/####.#####"], ["1-11th Compromise Cannon 5", "IOO......./IOOSS...../I#SS...J../I##....J../###TZZJJLL/###TTZZ##L/###T#####L/####.#####"], ["1-11th Compromise Cannon 7", "IOOJ....../IOOJ....../I#JJ....../I##....SS./###TZZSSLL/###TTZZ##L/###T#####L/####.#####"], ["1-11th Compromise Cannon 74", "OOS..Z..../OOSSZZ..../###SZ....I/#####..LLI/####...#LI/###TTT.#LI/####T#####"], ["3D Cannon 2", "...LLOOS../....LOOSSI/#JJ.L#ZZSI/#J..###ZZI/#JTTT####I/###T######/##..######"], ["3D Cannon 4", "...#####../....######/###T######/##TT######/##.T######"], ["5% Cannon v2 1", "ILL......./I#L......./I#L....SS./I#....SSOO/##TZZJJJOO/##TTZZ#J##/##T#######/###.######"], ["5% Cannon v2 2", "ILL......./I#L......./I#L..JJ.../I#...JS.OO/##TZZJSSOO/##TTZZ#S##/##T#######/###.######"], ["5% Cannon v2 3", ".LL......./.#L......I/.#L..OOS.I/.#...OOSSI/##TZZJJJSI/##TTZZ#J##/##T#######/###.######"], ["5% Cannon 1", "#LL......./##L......./##L....SS./#I....SSOO/#ITZZJJJOO/#ITTZZ#J##/#IT#######/###.######"], ["5% Cannon 2", "#LL......./##L......./##L..JJ.../#I...JS.OO/#ITZZJSSOO/#ITTZZ#S##/#IT#######/###.######"], ["5% Cannon 3", ".SS......./SS......../#LL......./##L......./##L......./#I......OO/#ITZZJJJOO/#ITTZZ#J##/#IT#######/###.######"], ["ADT Opener 2 1", "I........./IJJ......./IJTTT...S./IJLTOOZZSS/LLL.OO.ZZS"], ["ADT Opener 2 4", "OO......../OO.....LLI/#JJJZTTTLI/###JZZTSLI/#####ZSS#I/###.##S###"], ["ADT Opener 2 7", "JJ.......I/J....OOLLI/J...SOOZLI/##..SSZZLI/##TTTSZ###/###T######"], ["ADT Opener 2 12", "I........./I........./I....ZZJJJ/I...OOZZLJ/##..OOLLL#/#STTT#####/#SST######/##S.######"], ["ADT Opener 2 15", ".........I/ZZ...LL..I/#ZZ...LOOI/#JJ...LOOI/#JTTT#####/#JST######/##SS######/###S######"], ["ADT Opener 2 18", "I.......LL/I........L/IOO..ZZ.JL/IOO...ZZJ#/##TTT##JJ#/###TSS####/###SS.####"], ["ADT Opener 2 21", "I........./IJJT....../IJTT....S./IJLTOOZZSS/LLL.OO.ZZS"], ["ADT Opener 2 24", "OOJ......./OOJ....LLI/#JJ.STTTLI/####SSTZLI/####.SZZ#I/###.##Z###"], ["ADT Opener 2 27", "I........./I........./I.SS..JJLL/ISS...JOOL/###TZZJOOL/###TTZZ###/###T######/####.#####/###.######"], ["ADT Opener 3 1", "I........./IJJT....../IJTT...ZZ./IJLTSSOOZZ/LLLSS.OO.."], ["ADT Opener 3 6", ".ZS......./ZZSS....../ZOOS....../#OOTTTJJJI/####TLLLJI/####.L.##I/#####.##.I"], ["ADT Opener 3 9", "JJSSZ...../JSSZZ....I/J##Z.....I/####TLLOOI/####TTLOOI/####T#L###/#####.##.#"], ["ADT Opener 1", "I........./IJJ......./IJTTTZ..../IJLTZZSSOO/LLL.ZSS.OO"], ["ADT Opener 4", "I........./I........./IL......../IL...JJ.../#LLOOJTTTZ/###OOJSTZZ/######SSZ./###.###S##"], ["ADT Opener 10", "S........./SS......../#S...OO.../#TTTZOOLLI/##TZZJJJLI/##.Z.##JLI/#########I/###.######"], ["ADT Opener 13", "I........./I........./I.Z......./IZZ..JJ.../#Z...JS.../##TLLJSSOO/##TTL##SOO/##T#L#####/###.######"], ["ADT Opener 15", "#S......../#SS......./##S......./##TTT##JJJ/#########J/###T######"], ["ADT Opener 16", "S........./SS.....OO./#S...Z.OO./#...ZZ.JJI/##.TZLLLJI/##.TT##LJI/#########I/###T######"], ["ADT Opener 17", "#........./#.....L.../##..LLL.../##TTT##JJJ/#########J/###T######"], ["ADT Opener 19", "JJ......../J..I....../JOOI....../#OOISS..LL/###SSTTTZL/######TZZL/###I###Z##"], ["ADT Opener 26", "I........./I........./IJJ......./IJOO....../#JOOSST.LL/###SSTT.ZL/######TZZL/###.###Z##"], ["ADT Opener 27", "I........./I........./I.OO....../IJOO....../#JJJSST.LL/###SSTT.ZL/######TZZL/###.###Z##"], ["ADT Opener 30", "...I....../...I..SS../#.ZI.SS.../#ZZIJJJ.LL/#Z##OOJ..L/####OOTTTL/#######T##/#######.##/###.######"], ["ADT Opener 31", ".I....JJ../#IOO.ZJ.../#IOOZZJ.LL/#I##ZSS..L/####SSTTTL/#######T##/#######.##/###.######"], ["ADT Opener 32", ".I....SS../#IOO.SS.../#IOOJJZ.LL/#I##JZZ..L/####JZTTTL/#######T##/#######.##/###.######"], ["ADT Opener 33", "I........./IJJ......./IJTTTZIIII/IJLTZZSSOO/LLL.ZSS.OO"], ["ADT Opener 34", "S.JJ....../SSJ......./ISJ......./IJJ......./IJTTTZIIII/IJLTZZSSOO/LLL.ZSS.OO"], ["ADT Opener 36", "S.JJ....../SSJ......./#SJTZZLLOO/###TTZZLOO/###T###L##"], ["ADT Spin 1", ".....OO.../I....OO.../I.ZLLLTTT./IZZLJJJTSS/IZ....JSS."], ["ADT Spin 3", ".....S.L../JJ...SSL../J.....SLL./JTZZ.##OOI/#TTZZ##OOI/#T#######I/##....###I"], ["ADT Spin 4", ".....S..../JJ...SS..L/J.....SLLL/JTZZ.##OOI/#TTZZ##OOI/#T#######I/##....###I"], ["ADT Spin 5", ".....S..../JJ...SSI../J.....SIOO/JTZZ.##IOO/#TTZZ##ILL/#T#######L/##....###L"], ["Acidic MT 0", "T......ZOO/TT....ZZOO/TSSLLLZJJJ/SS.L.IIIIJ"], ["Acidic MT 1", "I........./I.....S.../IJJ...SSOO/IJ....ZSOO/#JTLLZZ###/##TTLZ####/##T#L#####"], ["Acidic MT 13", ".##......#/###......#/###T.#####/##TT.#####/###T######/#####.####"], ["Acidic MT 14", "....Z...../IJJZZ...../IJSZ....../IJSS.LL.../I##S..LOO#/###TTTLOO#/####T#####/####.#####/#####.####"], ["Acidic MT 15", "....#...../#####..LS./####...LSS/####T##LLS/####TT####/####T#####/#####.####"], ["Acidic MT 16", "..Z......./IZZSS...../IZSS....../IJJJ.LL.../I##J..LOO#/###TTTLOO#/####T#####/####.#####/#####.####"], ["Acidic MT 17", "..#......./#####..LS./####...LSS/####T##LLS/####TT####/####T#####/#####.####"], ["Acidic MT 18", ".##......#/###......#/###..#####/##TTT#####/###T######/#####.####"], ["Acidic MT 25", "####....#./####....##/######TTT#/#######T##/#####.####"], ["Acidic MT 28", "I.LOO...S./I.LOO...SS/IJLLZZTTTS/IJJJ#ZZT##/#####.####"], ["Acidic MT 31", "I........./IOO.Z...../IOOZZ...LL/IJJZTTTSSL/#J###TSS#L/#J###...##/#####.####"], ["Acidic MT 32", "....Z..OOI/LLLZZ..OOI/LJJZTTTSSI/#J###TSS#I/#J###...##/#####.####"], ["Acidic MT 33", ".......I../....Z..I../LLLZZ..IS./LJJZTTTISS/#J###TOO#S/#J###.OO##/#####.####"], ["Acidic MT 34", "...S....../JJ.SS...../JIOOS...LL/JIOOZZTTTL/#I###ZZT#L/#I###...##/#####.####"], ["Acidic MT 36", ".......JJJ/.......ZZJ/LLLISTTTZZ/L##ISSTOO#/###I.S.OO#/###I.#####/#####.####"], ["Acidic MT 40", "....JJJ.../......J.../.....T###./####TT####/#####T####"], ["Acidic MT 41", ".....JJJ../.......J../.....T###./####TT####/#####T####"], ["Acidic MT 42", ".....S..../.Z...SS.../ZZ....SJJJ/ZIIIIT###J/####TT####/#####T####"], ["Acidic MT 43", "...LLL..S./OOJL....SS/OOJJJT###S/####TT####/#####T####"], ["Acidic MT 44", "JJ....ZZLL/JOOSTTTZZL/JOOSST###L/####S.####/#####.####"], ["Acidic MT 45", ".........I/.OOL..ZZ.I/JOOLTTTZZI/JJJLLT###I/####..####/#####.####"], ["Acidic MT 46", "........L./........L./..SS...JLL/.SSZ..IJJJ/OOZZ..I###/OOZTTTI###/####T#I###/####.#####/#####.####"], ["Acidic MT 49", ".SS......./SSZ.....OO/#ZZ..I.JOO/#ZTTTI#JJJ/###TLI####/##LLLI####"], ["Acidic MT 51", ".SS......./SSZ....JJ./#ZZ..I.JOO/#ZTTTI#JOO/###TLI####/##LLLI####"], ["Acidic MT 53", ".........L/.##....LLL/###OOTTT##/###OO#T###"], ["Acidic MT 54", "I........./I.....ZZ../I..J...ZZ./I##JJJTLLL/###OOTTL##/###OO#T###"], ["Acidic MT 55", "I........./I.SS..ZZ../ISSJ...ZZL/I##JJJTLLL/###OO.TT##/###OO#T###"], ["Acidic MT 56", ".....JJJ../.....J..../.##LLST.../###LSSTT##/###LS#T###"], ["Acidic MT 57", "....JJJ.../....J...../.##LLST.../###LSSTT##/###LS#T###"], ["Acidic MT 58", ".##L..IIII/###L.TTT##/###LL#T###"], ["Acidic MT 59", "...OO...../.Z.OO...../ZZ.I....../Z##ITLLJJJ/###ITTL##J/###IT#L###"], ["Acidic MT 60", "JJSS.....I/JSS.....LI/J##TZZLLLI/###TTZZ##I/###T.#.###"], ["Acidic MT 61", ".IIII...../.ZOO....../ZZOO.JJJS./Z##L..TJSS/###L.TT##S/###LL#T###"], ["Acidic MT 62", ".....IIIIL/.......LLL/.##...TJJJ/###OOTT##J/###OO#T###"], ["Acidic MT 63", ".......SS./......SSJI/........JI/.##...TJJI/###OOTT##I/###OO#T###"], ["Acidic MT 64", ".....SZZ.I/.L...SSZZI/#L....SOOI/#LLJJT#OOI/###JTT####/##.J.T####"], ["Acidic MT 66", ".........I/.....LL..I/....OOLS.I/.Z..OOLSSI/ZZ...###S#/Z#JJT#####/##J.TT####/##J#T#####"], ["Acidic MT 68", ".........I/....OO...I/....OOLS.I/.Z..LLLSSI/ZZ...###S#/Z#JJT#####/##J.TT####/##J#T#####"], ["Acidic MT 73", ".J......../.J......../JJZ...S.../#ZZ..ISSOO/#ZTTTI#SOO/###TLI####/##LLLI####"], ["Acidic MT 76", "IS......../ISS...LLL./I#S...LJJ./I#ZZTTTJOO/###ZZT#JOO/###..#####"], ["Acidic MT 77", "JJ......../JOO...SLL./JOO...SSLI/##ZZTTTSLI/###ZZT###I/###...###I/###..#####"], ["Acidic MT 78", "JJ......../JOO...SLLI/JOO...SSLI/##ZZTTTSLI/###ZZT###I/###...####/###...####/###..#####"], ["Aitch Stacking 2", "......ZZ../##..SLLZZI/#...SSLOOI/#TJJJSLOOI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 8", "OO.......Z/OO......ZZ/##..S...ZI/#...SS..LI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 14", ".....SS.../##..SSLLLI/#...ZZLOOI/#TJJJZZOOI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 20", ".........I/.....Z...I/##..ZZLL.I/#...ZOOLSI/#TJJJOOLSS/#TT#J####S/#T########/##.#######"], ["Aitch Stacking 26", "OO......../OO......../##..SZZ..I/#...SSZZLI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 32", ".....LL.../.....ZLI../##..ZZLI../#...ZOOIS./#TJJJOOISS/#TT#J####S/#T########/##.#######"], ["Aitch Stacking 38", ".........Z/........ZZ/##..SLL.ZI/#...SSLOOI/#TJJJSLOOI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 44", ".........I/.......Z.I/##..OOZZ.I/#...OOZLSI/#TJJJLLLSS/#TT#J####S/#T########/##.#######"], ["Aitch Stacking 50", ".......Z../......ZZ../##..S.ZLLI/#...SSOOLI/#TJJJSOOLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 56", "OO......../OO......Z./##..S..ZZI/#...SS.ZLI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 61", ".........Z/........ZZ/##..S...ZI/#...SS..LI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 67", "##..SLL..I/#...SSLOOI/#TJJJSLOOI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 73", "##..SZZ..I/#...SSZZLI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 79", "##....SLLI/#...ZZSSLI/#TJJJZZSLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 85", ".Z......../ZZ......../Z........./##..S.OO.I/#...SSOOLI/#TJJJSLLLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 86", ".Z......../ZZ......../Z........./##..S..LLI/#...SSOOLI/#TJJJSOOLI/#TT#J####I/#T########/##.#######"], ["Aitch Stacking 87", "JJ......../J........./J#.ILOO.../##.ILOOZZ./#..ILLSSZZ/##.I#SS###/#TTT######/##T#######"], ["Aitch Stacking 88", "..ZZ....../...ZZJJ.../##TOOJSLLI/#TTOOJSSLI/##T####SLI/##.######I/#..#######/##.#######"], ["Ajanba TSD 1", "S........./SS..ZZ.LLL/JSTTTZZLOO/JJJTIIIIOO"], ["Ajanba TSD 3", "I........./I........./IJJZ...LLL/IJZZ...LOO/#JZSSTTTOO/##SS##T###"], ["Ajanba TSD 4", "I........./I........./ILOO...JJJ/ILOO...ZZJ/#LLSSTTTZZ/##SS##T###"], ["Ajanba TSD 6", "I........./I........./I........./IJJZ...LLL/#JZZ...LOO/#JZTTTSSOO/####TSS###/####...###"], ["Ajanba TSD 7", "I........./I........./I........./ILOO...JJJ/#LOO...ZZJ/#LLTTTSSZZ/####TSS###/####...###"], ["Ajanba TSD 8", "I........./I........./I........./IJJJ...SLL/#OOJ...SSL/#OOZZTTTSL/####ZZT###/####...###"], ["Ajanba TSD 9", "I........./I........./I........./ILLL...OOJ/#LSS...OOJ/#SSZZTTTJJ/####ZZT###/####...###"], ["Ajanba TSD 34", "ZZIIII..OO/#ZZSSTTTOO/##SS##T###"], ["Ajanba TSD 35", "IIIISS..OO/#ZZSSTTTOO/##ZZ##T###"], ["Ajanba TSD 38", ".........J/ZZIIII...J/#ZZSSTTTJJ/##SS##T###"], ["Ajanba TSD 39", ".........J/IIIISS...J/#ZZSSTTTJJ/##ZZ##T###"], ["Ajanba TSD 42", ".......LLL/ZZ.....LOO/#ZZSSTTTOO/##SS##T###"], ["Ajanba TSD 46", ".......OOJ/ZZ.....OOJ/#ZZSSTTTJJ/##SS##T###"], ["Ajanba TSD 85", "L........J/L........J/LL......JJ/ZZIIII..OO/#ZZSSTTTOO/##SS##T###"], ["Ajanba TSD 86", "L........J/L........J/LL......JJ/IIIISS..OO/#ZZSSTTTOO/##ZZ##T###"], ["Ajanba TSD 94", "OOJ......I/OOJ......I/SJJ......I/SS.....ZZI/#SLLLTTTZZ/##L.##T###"], ["Ajanba TSD 100", "IOO......./IOO......./IJJ......./IJ.....ZZ./#JLLLTTTZZ/##L.##T###"], ["Ajanba TSD 105", "IOO......./IOO.....S./IJJ.....SS/IJ.....ZZS/#JLLLTTTZZ/##L.##T###"], ["Ajanba TSD 106", "IOO......./IOO......./IJJ..ZZ.../IJ...SZZT./#JLLLSSTTT/##L.##S###"], ["Ajanba TSD 111", "I...OO..../I...OO..../I..LLZZ.../I...LSZZT./#JJJLSSTTT/##.J##S###"], ["Ajanba TSD 117", "JJJ......./OOJ......L/OOTTTSSLLL/#ZZTSSIIII/##ZZ##.###"], ["Ajanba TSD 125", "OOLL..IIII/OO.L...JJZ/###LSSTJZZ/###SSTTJZ#/######T###"], ["Ajanba TSD 127", "I.....ZZ../I.....SZZ./I..L..SSOO/ILLLTTTSOO/####JT####/##.#JJJ###"], ["Ajanba TSD 128", "I.....OO../I.....OOS./I..L..ZZSS/ILLLTTTZZS/####JT####/##.#JJJ###"], ["Albatross Special 1", "...ZZ....I/STTTZZJJJI/SSTOOLLLJI/.S.OOL...I"], ["Albatross Special 24", "IIII..J.../OO#TTTJJJL/OO##T##LLL/#########."], ["Albatross Special 25", ".....S..../.....SSZZ./OO#TTTSJZZ/OO##T##JJJ/#########."], ["Albatross Special 26", "....LL..../.....L..../IIIITLSSZJ/OO#TTSSZZJ/OO##T##ZJJ/#########."], ["Albatross Special 27", "......Z.../...S.ZZ.../OO#SSZ...T/OO##S##.TT/#########T"], ["Albatross Special 29", "IIII...Z../OO#TTTZZSS/OO##T#ZSS#/######.###"], ["Albatross Special 30", "........ZI/.......ZZI/...S...ZJI/OO#SSTTTJI/OO##S#TJJ#/######.###"], ["Albatross Special 31", "ISLL....../ISSL....../IJSL.....Z/IJ#TTTOOZZ/JJ##T#OOZ#/######.###"], ["Albatross Special 32", ".JJ......./LJ...Z..../LJ#.ZZT.../LL##Z#TT.#/######T###"], ["Albatross Special 36", "L........./L....Z..../LL..ZZ...I/JJ..ZSSOOI/J...SS#OOI/JT#######I/#TT#######/#T########/##.#######"], ["Albatross Special 38", "#....IIIIL/#....#JLLL/##..##JJJ#/##..######/#TTT######/##T#######"], ["Albatross Special 41", "......SLLI/......SSLI/JJ..OO#SLI/J...OO#ZZI/JT######ZZ/#TT#######/#T########/##.#######"], ["Albatross Special 43", "......IIII/......ZZLL/JJ..OOSZZL/J...OOSS#L/JT#####S##/#TT#######/#T########/##.#######"], ["Albatross Special 44", ".........#/..##.#...#/...###..L#/##T###LLL#/#TT#######/##T#######"], ["Albatross Special 45", "..S......./..SS.ZI.../TTTSZZIOO#/JT##Z#IOO#/JJJ###I.L#"], ["Albatross Special 46", ".........#/..##.#...#/...###J..#/##T###JJJ#/#TT#######/##T#######"], ["Albatross Special 47", ".........#/.T##.#.OO#/TTT###JOO#"], ["Albatross Special 51", ".........#/.........#/....LLL..#/#.##L#...#/######T###/######TT##/######T###"], ["Albatross Special 52", ".........#/..##.#...#/...###...#/##T###...#/#TT#######/##T#######"], ["Albatross Special 53", "........OO/I..SSZ..OO/ILSSZZ...#/IL##Z#JJT#/ILL###JTT#/######J.T#"], ["Albatross Special 89", "...SS...../..SSZ...../..IZZ....L/OOIZTTTLLL/OOI##TJJJ#/.#I###..J#"], ["Albatross Special 100", "I...ZZ..../ISTTTZZJJJ/ISSTOOLLLJ/I.S.OOL..."], ["Albatross Special 107", "....#.#.../....######/##TTT#####/###T######/#.#.######"], ["Albatross Special 111", ".....###.#/.....#####/...#######/.T########/.TT#######/#T########"], ["Albatross Special 125", ".....LL..I/SZZTTTLOOI/SSZZTJLOOI/.S...JJJ.I"], ["Albatross Special 126", "..ZZ....L./...ZZ...L./JJTIIIISLL/JTTOO##SS#/J#TOO###S#"], ["Albatross Special 127", "..S......./..SS....ZI/TTTSOOLZZI/JT##OOLZ#I/JJJ##.LL#I"], ["Antifate TSD 12", "####....../###TTT####/####T#####/#####..###"], ["Antifate TSD 14", ".........I/.......OOI/.ZJ....OOI/ZZJ....LSI/ZJJ....LSS/####...LLS/###TTT####/####T#####/#####..###"], ["Antifate TSD 19", "OO.....JJZ/OO.....JZZ/IIII...JZL/####...LLL/###TTT####/####T#####/#####..###"], ["Antifate TSD 24", "I........./IJJJ....../IOOJ...LS./IOO....LSS/####...LLS/###TTT####/####T#####/#####..###"], ["Antifate TSD 25", "I........./ILLL....../ILSS....OO/ISS....JOO/####...JJJ/###TTT####/####T#####/#####..###"], ["Antifate TSD 27", "LOOJ....../LOOJ....S./LLJJ..ZZSS/####...ZZS/###TTT####/####T#####/#####..###"], ["Antifate TSD 28", "JJLL....../JOOL....S./JOOL..ZZSS/####...ZZS/###TTT####/####T#####/#####..###"], ["Antifate TSD 30", "...JJJ..S./#####J..SS/#####...#S/#####T####/#####TT###/#####T.###"], ["Antifate TSD 31", "I........./IJJ......./IJOO...SLL/IJOO...SSL/####....SL/###TTT####/####T#####/#####..###"], ["Antifate TSD 33", "I........./I........./IJJ......./IJOO...SLL/#JOO...SSL/#####TTTSL/######T###/####...###/####....##/#####..###"], ["Antifate TSD 35", "I........./I........./I........./IJJZZ...../#JOOZZ.SLL/#JOO...SSL/#####TTTSL/######T###/####...###/####...###/####....##/#####..###"], ["Antifate TSD 38", "I.......OO/ILS.....OO/ILSS....ZJ/ILLS...ZZJ/####...ZJJ/###TTT####/####T#####/#####..###"], ["Antifate TSD 39", "I.......OO/IZZ.....OO/IJZZ....SS/IJJJ...SSL/####...LLL/###TTT####/####T#####/#####..###"], ["Antifate TSD 47", "LLL......./LZJ......I/ZZJ......I/ZJJ....OOI/####...OOI/###TTT####/####T#####/#####..###"], ["Antifate TSD 48", "JJZ......./JZZ......I/JZL......I/LLL....OOI/####...OOI/###TTT####/####T#####/#####..###"], ["Antifate TSD 56", "IIII....../JJLL....../JOOL....S./JOOL..ZZSS/####...ZZS/###TTT####/####T#####/#####..###"], ["Antifate TSD 57", "IIII....../LOOJ....../LOOJ....S./LLJJ..ZZSS/####...ZZS/###TTT####/####T#####/#####..###"], ["Appl Cannon 0", "......OO../I....TOO../IJJ..TTZZ./IJLLLTSSZZ/IJL..SS..."], ["Appl Cannon 1", ".Z..S...../ZZ..SS..../ZJ...S##OO/#JJJT###OO/###TT####L/###.T##LLL"], ["Appl Cannon 3", "..OO....../..OOT....I/.SSTT..LLI/SSZZTJJJLI/...ZZ..JLI"], ["Appl Cannon 4", "......OO../I....TOO../ILJ..TTZZ./ILJJJTSSZZ/ILL..SS..."], ["Appl Cannon 6", ".Z..S...../ZZ..SSIIII/ZJ...S##OO/#JJJT###OO/###TT####L/###.T##LLL"], ["Appl Cannon 7", "......I.../......I.../.Z..S.I.../ZZ..SSI.../ZJ...S##OO/#JJJT###OO/###TT####L/###.T##LLL"], ["Appl Cannon 8", "I........./I........./I........./IZ..S...../ZZ..SS..../ZJ...S##OO/#JJJT###OO/###TT####L/###.T##LLL"], ["Apple Tree 1", "...SS....I/..SSTTT..I/LLLOOTJJJI/L..OO...JI"], ["Apple Tree 7", "I...ZJ..LL/I..ZZJ...L/IOOZJJSSTL/IOO##SSTT#/#######.T#/#####...##"], ["Apple Tree 9", "I........./I...LL...J/I.ZOOL...J/IZZOOL..JJ/#ZSS##..##/#SS###TTT#/#######T##/#####...##"], ["Apple Tree 10", "I........./I...LL...J/I.SSZL...J/ISSZZL..JJ/#OOZ##..##/#OO###TTT#/#######T##/#####...##"], ["Apple Tree 12", "....I....J/..OOI....J/..OOIS..JJ/TTTZISSLLL/#TZZ##SL##/#.Z###...#/#######.##/#####...##"], ["Apple Tree 13", "....L....I/..LLL....I/..JJJOO..I/TTTZJOOSSI/#TZZ##SS##/#.Z###...#/#######.##/#####...##"], ["Ascii Cannon 1", "ZZ...LOO../#ZZ..LOO../#I...LL#S./#ITJJJ##SS/#ITT#J###S/#IT#######/###.######"], ["Azyara Spin 8", "OO..S...../OO..SS..../##...SLL../#....##LJ./#TZZ###LJI/#TTZZ##JJI/#T#######I/##.######I"], ["Azyara Spin 19", "OO......../OO......../#TTTS####I/##T#######"], ["Azyara Spin 28", "S........./SS......../.S......../#TTTJ####I/##T#######"], ["Azyara Spin 39", ".....SS.../....SS..../##..#ZZLLI/##..##ZZLI/#TTTJ####I/##T#######"], ["BT Cannon 24", "...Z...LLI/OOZZ....LI/OOZJJSSTLI/JJJJSSTTSI/LLLIIIITZZ"], ["BT Cannon 27", "LLL......./LZ......../ZZ.......I/ZSSOOJJ..I/SSSOOJ...I/JJSSIJTZZI/JOOSILTTZZ/JOOZILTLLI/OOZZILL.LI"], ["BT Cannon 28", "LLL......./LZ......../ZZ.......I/ZSSOOJJ..I/SSSOOJTTTI/OOZZILLTLI"], ["BT Cannon 37", "........OO/........OO/I......SSZ/I..LLJSSZZ/I...LJJJZI/ISSTLZOOJI/SSTTZZOOJI/LLLTZLSJJI/LZ.LLLSSOO"], ["BT Cannon 38", "........OO/........OO/I......SSZ/I..LLJSSZZ/ITTTLJJJZI/LZTLLLSSOO"], ["BT Cannon 45", "...Z...JJJ/OOZZ....SJ/OOZIIII.SS/###LLL..#S/###L#TTT##/######T###/#######.##"], ["BT Cannon 46", "...Z...LLI/OOZZ....LI/OOZJJSS.LI/###JSS..#I/###J#TTT##/######T###/#######.##"], ["BT Cannon 47", "S........./SSOOI..ZZ./JSOOIL..ZZ/JJJ#IL.###/####ILL.##/#######T##/######TT##/#######T##"], ["BT Cannon 48", "I........./ILOOS..ZZ./ILOOSS..ZZ/ILL#JS.###/####JJJ.##/#######T##/######TT##/#######T##"], ["BT Cannon 49", "..S......./JJSSI..ZZ./JOOSIL..ZZ/JOO#IL.###/####ILL.##/#######T##/######TT##/#######T##"], ["BT Cannon 50", "OO......../OO......../SZZ......I/SSZZLJJ..I/#SLLLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 51", "..ZZ....../SLLZZ....I/SSLOOJJ..I/#SLOOJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 52", "...OO...../...OO...../..SLL....I/ZZSSLJJ..I/#ZZSLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 53", "ZZ......../SZZLL....I/SSOOLJJ..I/#SOOLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 54", "OO......../OOSLL....I/ZZSSLJJ..I/#ZZSLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 55", "..ZZ....../LLLZZ....I/LSSOOJJ..I/SS#OOJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 56", "..LS....../LLLSS....I/OOZZSJJ..I/OO#ZZJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 57", ".Z..L...../ZZLLL....I/ZSSOOJJ..I/SS#OOJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 58", "........LL/.........L/##....SS.L/#####SS..#/#######..#/######TTT#/#######T##"], ["BT Cannon 59", "..SSZ...../JSSZZI..../JJJZLI..../##LLLI..../#####I...#/#######..#/######TTT#/#######T##"], ["BT Cannon 89", "..Z......./.ZZ......./.ZSLL....I/OOSSLJJ..I/OO#SLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 90", "....ZZ..../..SLLZZ..I/OOSSLJJ..I/OO#SLJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 91", "...SS...../..SSLLL..I/OOZZLJJ..I/OO#ZZJ...I/#####JT##I/######TT##/######T###/#######.##"], ["BT Cannon 92", "....JJ..../....JS..../....JSS..I/OOZZLLS..I/OO#ZZL...I/#####LT##I/######TT##/######T###/#######.##"], ["BT Cannon 93", "J....S..../JJJ..SS..I/OOZZLLS..I/OO#ZZL...I/#####LT##I/######TT##/######T###/#######.##"], ["BT Cannon 94", "..J..S..../..JJJSS..I/OOZZLLS..I/OO#ZZL...I/#####LT##I/######TT##/######T###/#######.##"], ["BT Cannon 101", "L........./L........T/LLS.J...TT/OOSSJJJZZT/OO.SIIIIZZ"], ["BT Cannon 105", "......S..Z/JJJ...SSZZ/##J..OOSZL/##...OOLLL/##.IIII###/##..######/##TTT#####/###T######/##.#######"], ["BT Cannon 107", "......S..Z/JJJ...SSZZ/##J..OOSZL/##...OOLLL/##TIIII###/##TT######/##T#######"], ["BT Cannon 109", ".......JJJ/I......ZSJ/IL....ZZSS/IL....ZOOS/ILL...#OO#/###...####/###T.#####/##TTT#####"], ["BT Cannon 117", ".....ZZ.../##STTTZZ##/##SST#####/##.S######/##.#######"], ["BT Cannon 122", "....Z...../IOOZZ..S../IOOZL..SS./IJLLL...SL/IJJJTTTLLL/#####T####/######.###"], ["BT Cannon 126", ".........#/.........#/........##/..LZZ....#/LLL#ZZ##T#/#######TT#/########T#/#######.##"], ["BT Cannon 133", ".........I/.......LLI/ZZ..SS..LI/JZZSS...LI/JJJ#OO.###/####OO..##/#######T##/######TT##/#######T##"], ["BT Cannon 139", "......LL../OO.....L.I/OOJJSS.LZI/##JSS..ZZI/##J#TTTZ#I/#####T####/######.###"], ["BT Cannon 141", "....Z....I/...ZZ....I/LOOZSS...I/LOOSS....I/LL###.##.#/J####..###/JJJ#TTT###/#####T####/#####..###"], ["BT Cannon 142", "LLL..I...Z/LOO..I..ZZ/JOO.#I..Z#/JJJ##I...#/######SS.#/#####SS..#/#####T##.#/#####TT###/#####T.###"], ["BT Cannon 143", "###..#...#/###..#..##/###.##..##/######...#/########T#/#######TT#/########T#/######.###"], ["BT Cannon 149", ".........I/.........I/.........I/......LL.I/OO.....L.Z/OOJJSS.LZZ/##JSS..#Z#/##J#TTT###/#####T####/######.###"], ["BT Cannon 157", ".......SLL/...ZI..SSL/OOZZITTTSL/OOZ#IJT###"], ["BT Cannon 159", ".........I/........JI/...SZZ..JI/L..SSZZJJI/LTTTSOO###/LLT##OO###"], ["BT Cannon 160", ".........I/.........I/.......OOI/.......OOI/...ZZLLJJ#/STTTZZLJ##/SST###LJ##/#S.#######"], ["BT Cannon 161", "......I..#/...JJJI..#/L..ZZJI###/LTTTZZI###/LLT#######/##.#######"], ["BT Cannon 168", "....SS..../JJZSS...../JZZOO.IIII/JZLOO..###/LLL##..###/#####TTT##/######T###"], ["BT Cannon 169", "....SS..../JJZSS...../JZZOOTIIII/JZLOOTT###/LLL##T.###"], ["Basic MT 0", "LL......../ILS......./ILSSJ...../IOOSJ.TZZ./IOOJJTTTZZ"], ["Basic MT 1", "I........./I........./IS.J....../ISSJJJ..../##SOO...../###OOTZZLL/#####TTZZL/#####T###L"], ["Basic MT 3", "IS......../ISS......./IJSLL...../IJOOL.TZZ./JJOOLTTTZZ"], ["Basic MT 4", "ZZ......../IZZ......./IJJLL...../IJOOL.SST./IJOOLSSTTT"], ["Basic MT 5", "ZZ......../IZZ......./ILOOJ...../ILOOJ.SST./ILLJJSSTTT"], ["Basic MT 6", "ZZ......../JZZ......./JJJOO...../LLLOO.SST./LIIIISSTTT"], ["Basic MT 7", "JJ......../JLL......./JZLOO...../ZZLOO.SST./ZIIIISSTTT"], ["Basic MT 10", "I........./I...OO..../I...OO..../I.S.JJ..../##SSJ...../###SJTZZLL/#####TTZZL/#####T###L"], ["Basic MT 12", "I........./I........./IS.J....../ISSJJJ..../##SOO...../###OO.ZZLL/#####..ZZL/#####.T##L/#####TTT##"], ["Beacon 3", "I........./I.......OO/ILLL...JOO/ILSS...JJJ/#SSTTTZ###/####TZZ###/#####Z.###/######.###"], ["Beacon 4", "I........./I.......SS/IJJJ...SSL/IOOJ...LLL/#OOTTTZ###/####TZZ###/#####Z.###/######.###"], ["Beacon 5", "I........./I........./I........./IJJZ.....L/#JZZ...LLL/#JZTTTSS##/####TSS###/####...###/######.###/######.###"], ["Beacon 7", "JJ......../JI......../JI.Z.....L/#IZZ...LLL/#IZTTTSS##/####TSS###/####...###/######.###/######.###"], ["Beacon 9", "I........./I........./I........./IJJZ....OO/#JZZ....OO/#JZTTTSS##/####TSS###/####...###/######.###/######.###"], ["Beacon 11", "I........./I........./I........./IJJJ...ZZ./#OOJ....ZZ/#OOTTTSS##/####TSS###/####...###/######.###/######.###"], ["Beacon 22", "IJJ......./IJS......./IJSS.....L/IOOS...LLL/#OOTTTZ###/####TZZ###/#####Z.###/######.###"], ["Beacon 28", ".........I/LOO.....JI/LOO.....JI/LLSS...JJI/#SSTTTZ###/####TZZ###/#####Z.###/######.###"], ["Beacon 37", "L........./L........I/LL......JI/OO......JI/OOSS...JJI/#SSTTTZ###/####TZZ###/#####Z.###/######.###"], ["Beacon 41", "I.......L./I...J...L./IOO.J...LL/IOOJJ....#/###STTTZ##/###SSTZZ##/####S.Z###/######.###/######.###"], ["Beacon 45", ".........J/LL.......J/#LIOO...JJ/#LIOO....#/##ISTTTZ##/##ISSTZZ##/####S.Z###/######.###/######.###"], ["Beacon 49", "LL..J...OO/#LI.J...OO/#LIJJ....#/##ISTTTZ##/##ISSTZZ##/####S.Z###/######.###/######.###"], ["Beta DDT 1", ".......I../.......I../JJ...LLIOO/J.....LIOO/J.....L###/##SS..####/#SSTTT####/####TZZ###/#####.ZZ##"], ["Beta DDT 3", ".......I../.......I../JJ...LLIOO/J.....LIOO/J.....L###/##SS..####/#SSTTT####/##ZZT#####/###ZZ.####"], ["Beta DDT 4", "......L.../......L.../JJ...SLL../J....SS#OO/JZZTTTS#OO/##ZZT#####/#.....####/#IIII.####/####..####/#####.####"], ["Beta DDT 5", "I........L/I......LLL/IS....#JJJ/ISS...#ZZJ/##S..###ZZ/#OO..#####/#OO...####/#####T####/####TT####/#####T####"], ["Beta DDT 6", "JJ...LL.OO/J.....L.OO/JIIII.L###/##SS..####/#SSTTT####/####TZZ###/#####.ZZ##"], ["Beta DDT 7", "JJ...LL.OO/J.....L.OO/JIIII.L###/##SS..####/#SSTTT####/##ZZT#####/###ZZ.####"], ["Beta DDT 8", ".........I/.........I/JJ...LLOOI/J.....LOOI/J.....L###/##SS..####/#SSTTT####/####TZZ###/#####.ZZ##"], ["Beta DDT 9", ".........I/.........I/JJ...LLOOI/J.....LOOI/J.....L###/##SS..####/#SSTTT####/##ZZT#####/###ZZ.####"], ["Beta DDT 10", ".......JJJ/.Z.....LLJ/ZZ....OOL#/ZTTTSSOOL#/##TSS#####/#.....####/#IIII.####/####..####/#####.####"], ["Beta DDT 11", "......Z###/.#...ZZ###/##...Z####/#.....####/#####T####/####TT####/#####T####"], ["Beta DDT 12", "JJ...OOS../J....OOSSI/JZZTTT##SI/##ZZT####I/#LLL.####I/#L....####/#####.####/####..####/#####.####"], ["Beta DDT 13", "I........./I........./IJ......../IJ..ZZ.LLL/JJ...ZZLOO/##SST###OO/#SSTT#####/####T#####/##....####/#####.####/####..####/#####.####"], ["Beta DDT 14", "#........./#........./##......../##..##.###/##...#####/##....####/#####T####/####TT####/#####T####"], ["Black Cross 3", ".......OO./.......OOZ/........ZZ/#######.Z#/######TTT#/#######T##/######...#/#######.##/#######.##"], ["Black Tea Cannon 2", "JJ.....S../JOO....SS./JOOZZTTTSL/IIIIZZTLLL"], ["Black Tea Cannon 20", "JJJ..ZZLLI/OOJTTTZZLI/OOSST###LI/#SS..####I"], ["Black Tea Cannon 24", "........OO/........OO/J......LLI/JJJSSTTTLI/##SSZZT#LI/###..ZZ##I"], ["Blue Dire Mondo 9", "LOOJ....../LOOJ.....I/LLJJ.....I/###ZZ....I/####ZZ...I/####STTT##/####SST###/#####S.###"], ["Blue Dire Mondo 29", "..I......./L.I......./L.IS....../LLISS....Z/####S...ZZ/####OO..Z#/####OO..J#/#####TTTJ#/######TJJ#/######.###"], ["Blue Dire Mondo 34", "..OO....../..OO.....I/LL#S.....I/#L#SS...JI/#L##S...JI/#####..JJ#/#####TTT##/######TZ##"], ["Blue Dire Mondo 51", "JJSS....../JSSL.....I/JLLL.....I/###ZZ....I/####ZZ...I/#####TTT##/######TOO#/######.OO#"], ["Blue Dire Mondo 53", "LOOJ....../LOOJ.....I/LLJJ.....I/###ZZ....I/####ZZ...I/#####TTT##/######TSS#/######SS.#"], ["Blue Dire Mondo 71", "I........./IJJ......./IJOO....LL/IJOO.....L/####.....L/####S...Z#/####SS.ZZ#/#####S.ZT#/######.TT#/########T#"], ["Blue Dire Mondo 74", "OOJ......./OOJ......./#JJ......./###....LLL/####...L##/####STTTZ#/####SSTZZ#/#####SIZ##/######I###/######I###/######I###"], ["Breakerspin 0", "I........./I........./I.Z......./IZZ.....LL/JZTTTSSOOL/JJJTSS.OOL"], ["Breakerspin 2", "I........./I........./I.Z......./IZZ......./JZTTTSSLLL/JJJTSS.L.."], ["Breakerspin 4", "OO.......Z/OO......ZZ/#JJ.....ZL/#JTTT..LLL/#J#TSSIIII/###SS...##/######.###"], ["Breakerspin 13", "OO......../OO......ZI/#JJ....ZZI/#JTTT..ZLI/#J#TSSLLLI/###SS...##/######.###"], ["Breakerspin 22", "OO.......Z/OO......ZZ/#JJ.....ZL/#JTTTSSLLL/#J#TSSIIII/###.....##/######.###"], ["Breakerspin 30", "OO......../OO......ZI/#JJ....ZZI/#JTTTSSZLI/#J#TSSLLLI/###.....##/######.###"], ["Breakerspin 38", "OO......../OO.......I/#JJ....SSI/#JTTTZSSLI/#J#TZZLLLI/###.Z...##/######.###"], ["C-Spin 13", "##......../#........./#T###IIIIL/#TT##ZZLLL/#T####ZZ##/##.###..##"], ["C-Spin 14", "##......../#........./#T###SIIII/#TT##SSLLL/#T####SL##/##.###..##"], ["C-Spin 15", "##......../#........./#T###SLLOO/#TT##SSLOO/#T####SL##/##.###..##"], ["C-Spin 16", "##......../#........./#T###OOJJJ/#TT##OOSSJ/#T####SS##/##.###..##"], ["C-Spin 17", "##......../#........./#T###JJJOO/#TT##ZZJOO/#T####ZZ##/##.###..##"], ["C-Spin 22", "I........./I........./I........./I....ZS.../##..ZZSS../#...ZOOS../#TJJJOO#LL/#TT#J####L/#T#######L/##.#######"], ["C-Spin 25", "L........./L........./LL..JJ..../##..JS..../#...JSSIOO/#TZZ##SIOO/#TTZZ##I##/#T#####I##/##.#######"], ["C-Spin 27", ".SS......./SS.......I/##..OO...I/#...OOLLLI/#TZZ##LJJI/#TTZZ##J##/#T#####J##/##.#######"], ["C-Spin 29", "I........./I..ZZ...../I...ZZ.JJJ/I##.OO.SSJ/##..OOSSL#/##..##LLL#/#TTT######/##T#######"], ["C-Spin 32", "....LLL.../##..LOOZZ./#...JOOSZZ/#T##JJJSSI/#TT#####SI/#T#######I/##.######I"], ["C-Spin 35", "##...JJJOO/#....SSJOO/#TZZSS##LL/#TTZZ####L/#T#######L/##.#######"], ["C-Spin 36", "OO......../OO...LL.../##...JLS../#....JLSSI/#TZZJJ##SI/#TTZZ####I/#T#######I/##.#######"], ["C-Spin 41", "....OO..../##..OOSLLI/#...ZZSSLI/#TJJJZZSLI/#TT#J####I/#T########/##.#######"], ["C-Spin 44", "........OO/........OO/JJ...IIIIZ/J....SLLZZ/JT###SSLZ#/#TT###SL##/#T########/##.#######"], ["C-Spin 45", "......IIII/JJ...OOLLL/J....OOLSS/JT###ZZSS#/#TT###ZZ##/#T########/##.#######"], ["C-Spin 49", ".........I/.....SS..I/JJ..SSZ..I/J...LZZOOI/JTLLLZ#OO#/#TT#######/#T########/##.#######"], ["C-Spin 50", "........LL/........ZL/JJ...OOZZL/J....OOZSS/JTIIII#SS#/#TT#######/#T########/##.#######"], ["C-Spin 51", "JJ...OOLLL/J....OOLSS/JTIIII#SS#/#TT#######/#T########/##.#######"], ["C-Spin 52", "JJ...LLLOO/J....LZZOO/JTIIII#ZZ#/#TT#######/#T########/##.#######"], ["C-Spin 60", ".Z......../ZZ......../ZTTTSS####/##TSS#####/#....#####/##.#######"], ["C-Spin 68", ".Z......../ZZ......../Z.....JJ.I/##....JS.I/#.....JSSI/#T###LLLSI/#TT##L##OO/#T######OO/##.#######"], ["C-Spin 69", "......OOLL/.#...JOOIL/##..SJJJIL/#TTTSS##I#/##TZZS##I#/#...ZZ####/##.#######"], ["C-Spin 70", "JJ....IIII/JTTTSS####/J#TSS#####/##..######/#...######/##.#######"], ["C-Spin 72", ".........J/.........J/##..SLLIJJ/#...SSLIOO/#T###SLIOO/#TT##ZZI##/#T####ZZ##/##.#######"], ["C-Spin 73", "S........./SS.....I../LS.....IJJ/L...ZOOIJ#/LL.ZZOOIJ#/##.Z######/#TTT######/##T#######"], ["C-Spin 74", "......ISLL/#....JISSL/##...JI#SL/##..JJI###/#TTT######/##T#######/##.#######"], ["C-Spin 76", ".Z......../ZZ......../Z........./##..LLLS../#...LOOSSI/#TJJJOO#SI/#TT#J####I/#T#######I/##.#######"], ["C-Spin 77", "JJ......../J........./J#.ILS..Z./##.ILSSZZ./#..ILLSZOO/##.I####OO/#TTT######/##T#######"], ["C-Spin 80", "##...JJLLL/#....JSLOO/#T###JSSOO/#TT##ZZS##/#T####ZZ##/##.#######"], ["C-Spin 86", "##..IIIISS/#.....ZSSL/#T###ZZLLL/#TT##ZOO##/#T####OO##/##.#######"], ["C-Spin 87", "##..IIIIOO/#.....SSOO/#T###SSLLL/#TT##ZZL##/#T####ZZ##/##.#######"], ["C-Spin 89", "##TJ######/#TTJJJ####/##T#######"], ["C-Spin 91", ".......ZZ./##..LLLSZZ/#...LOOSSI/#TJJJOO#SI/#TT#J####I/#T#######I/##.#######"], ["C-Spin 93", "LLLSSOOJJJ/LIIIIOO##J/##SS######/#TTT######/##T#######"], ["CHATEAUpener 0", "........S./I.......SS/ILJ...TTTS/ILJJJZZTOO/ILL...ZZOO"], ["CHATEAUpener 1", "........S./I.......SS/IJJ...TTTS/IJLLLZZTOO/IJL...ZZOO"], ["CHATEAUpener 3", "I........./I.....ZZLL/I.....SZZL/IJ....SS#L/#JJJTTTS##/###OOT####/###OO.####"], ["CHATEAUpener 5", "I........./I........./I.....S.../I.....SSOO/#JJJTTTSOO/#LLJZT####/#.LZZ.####/##LZ..####/#####.####"], ["CHATEAUpener 6", "I........./I........./I.....S.../I.....SSOO/#LLLTTTSOO/#LJJZT####/#.JZZ.####/##JZ..####/#####.####"], ["CHATEAUpener 8", ".........I/..J..L...I/..J..LZZ.I/#JJ..LLZZI/#OO...####/#OOSST####/##SSTT####/#####T####"], ["CHATEAUpener 9", ".Z.....I../ZZ....JI../Z.....JIOO/#L...JJIOO/#L....####/#LLSST####/##SSTT####/#####T####"], ["CHATEAUpener 12", "OO......../OO.....SLL/#.....ZSSL/#I...ZZJSL/#I...Z#JJJ/#I....####/#I###T####/####TT####/#####T####"], ["CHATEAUpener 13", "OO......../OO.....JJJ/#.....ZLSJ/#I...ZZLSS/#I...Z#LLS/#I....####/#I###T####/####TT####/#####T####"], ["CHATEAUpener 15", "S........./SS.....LLL/#S....ZLOO/#I...ZZJOO/#I...Z#JJJ/#I....####/#I###T####/####TT####/#####T####"], ["CHATEAUpener 16", "S........./SS.....JJJ/#S....ZOOJ/#I...ZZOOL/#I...Z#LLL/#I....####/#I###T####/####TT####/#####T####"], ["CHATEAUpener 17", "........OO/........OO/.......SSI/#.....SSJI/#....LLLJI/#.Z..L#JJI/#ZZ...####/#Z###T####/####TT####/#####T####"], ["CHATEAUpener 20", "##......../##.....###/#TTTSS####/##TSS#####/##.J.#####/##.JJJ####"], ["CHATEAUpener 21", "I........./I........./IOO......J/IOO......J/##....SSJJ/##.ZZSS###/#TTTZZ####/##TLL#####/##..L#####/##..L.####"], ["CHATEAUpener 23", "#........./#........./###......#/###......#/##....####/##T#######/##TT######/##T.#.####"], ["CT Scan Stacking 5", "..LLOO..../...LOO.SSI/JJ.L##SS#I/J..######I/JTTTZ####I/##TZZ#####/##.Z######"], ["CT Scan Stacking 11", "....S...../..ZZSSIJJ./...ZZSIJOO/..####IJOO/...###I###/##T#######/#TT#######/##T#######"], ["CT Scan Stacking 13", "....S...../..ZZSSI.OO/...ZZSIJOO/..####IJJJ/...###I###/##T#######/#TT#######/##T#######"], ["Camel 5", "I........./I........./IJJ...OOLL/IJ...SOOZL/#J#..SSZZL/###TTTSZ##/####T#####"], ["Can Opener 3", ".SST.LLL../SSTT.L..../OOJTZZIIII/OOJJJZZ..."], ["Can Opener 20", "...Z....../OOZZ....../OOZ......./JJSS....../JSSTTTIIII/J###T###LL/####.#...L/#######..L"], ["Can Opener 23", "...#....../####...ZZ./###.....ZZ/####LLLTJJ/####L#TTJ#/#######TJ#"], ["Can Opener 27", "...#J...../####J.T##./###JJTTT##"], ["Can Opener 28", "...#..L.../####T.L##./###TTTLL##"], ["Can Opener 34", ".ZZ......./.SZZ....../#SSJLLL.../##SJL...../##JJIT..../####ITT#OO/####IT##OO/####I#...#/#######..#"], ["Can Opener 39", "S........./SS......../IS.......J/IOO..ZZ..J/IOOTTTZZJJ/I###T###LL/####.#...L/#######..L"], ["Can Opener 45", "OOJ......./OOJ......./#JJZ.....L/##ZZ...LLL/##ZS....I#/###SS##TI#/####S#TTI#/#######TI#"], ["Can Opener 57", "JJLLS...../JOOLSS..../JOOLZS..../###ZZ...../###ZI...../####I....#/####I.T###/####ITTT##"], ["Can Opener 61", "L........./L........./LL..S...../IIIISS..../#####S...J/######...J/######..JJ/#####...OO/#####TZZOO/#####TTZZ#/#####T####"], ["Can Opener 65", "....LL..../.IIIIL..../#OOJSL..../#OOJSS..../##JJ#S...Z/######..ZZ/######..Z#/######...#/######T.##/#####TTT##"], ["Can Opener 69", ".LLS....../ILSSOO..../ILSJOO..../IJJJ##..../I#####..../######...Z/######..ZZ/######..Z#/######..##/######..##/######TTT#/#######T##"], ["Can Opener 74", "I.ZZ....../IOOZZ.SS../IOOLLSSTTT/I###L###TJ/####L#...J/#######.JJ"], ["Can Opener 77", ".........L/.......LLL/..ZZ...OOI/TTTZZSSOOI/#T##SSJJJI/#####.##JI/######...#/#######.##"], ["Can Opener 81", "####....../####....##/######..##/#####...##/#####.####/#####..###/#####..###/####TTT###/#####T####/######...#/#######.##"], ["Can Opener 82", "####....../####....##/######..##/#####...##/#####T####/#####TT###/#####T.###/######...#/#######.##"], ["Can Opener 84", "####....../####....##/######..##/######TTT#/#######T##"], ["Can Opener 87", ".....L..../.SST.L..../SSTT.LL.../OOJTZZIIII/OOJJJZZ..."], ["Can Opener 90", "IJJZ....../IJZZ....S./IJZLL#..SS/I###L#TTTS/####L##TOO/#######.OO"], ["Can Opener 93", ".........Z/........ZZ/..LOO..SZI/LLLOO..SSI/####J...SI/####JJJT#I/######TT##/#######T##"], ["Can Opener 97", "....SSZ.../LLLSSZZ.../LIIIIZ..../####OO.JJJ/####OO..#J/######..##/######TTT#/#######T##/#######.##"], ["Can Opener 98", "....SSZ.../LLLSSZZ.../LIIIIZ..../####OOTJJJ/####OOTT#J/######T.##/#######.##"], ["Captain Stacking 2", "...S....../L..SS...../LTTTSJJJOO/LLTIIIIJOO"], ["Captain Stacking 4", "OO....SSZJ/OOLLLSSZZJ/ZZL#TTTZJJ/#ZZ##TIIII"], ["Captain Stacking 5", "IIII....SS/JJJTTTZZLL/ZZJ#TOOZZL/#ZZ##OOSSL"], ["Captain Stacking 6", "IIIIZZ..../JJJTTTSSLL/ZZJ#TSSOOL/#ZZ##ZZOOL"], ["Captain Stacking 7", "....SSJJJI/LLLSSTTTZI/LOO#ZZTZZI/#OO##ZZZJI"], ["Captain Stacking 8", "OOJJ....../OOJTTTZSLL/ZZJ#TZZSSL/#ZZ##Z..SL"], ["Captain Stacking 9", "IIII....../JJJTTTZSLL/ZZJ#TZZSSL/#ZZ##Z..SL"], ["Captain Stacking 10", "IIII....../OOJTTTZSLL/OOJ#TZZSSL/#JJ##Z..SL"], ["Captain Stacking 11", "IIII....../JJJTTTZLLL/ZZJ#TZZLOO/#ZZ##Z..OO"], ["Captain Stacking 14", "IIII....../LLLTTTZJJJ/LOO#TZZSSJ/#OO##ZSS.."], ["Captain Stacking 17", "JJJZZ....I/STTTZZLLLI/SST###LOOI/#SJ####OOI"], ["Captain Stacking 18", "....SSJJJI/LLLSSTTTZI/LOO###TZZI/#OO####ZJI"], ["Captain Stacking 19", "OO..SSJJJI/OOLSSTTTZI/LLL###TZZI/#..####ZJI"], ["Captain Stacking 20", "OO..SSIIII/OOLSSTTTZJ/LLL###TZZJ/#..####ZJJ"], ["Captain Stacking 21", "ZZ..SSIIII/JZZSSTTTLL/JJJ###TOOL/#..####OOL"], ["Carl 27", "I........./I........./I......OO./I.....SOOZ/#.....SSZZ/#JJJ...SZ#/##LJ..####/##LTTT####/##LLT#####"], ["Cat's Heart 0", "......IIII/LS.....JJJ/LSSOO.TZZJ/LLSOOTTTZZ"], ["Cat's Heart 32", "......ZZLL/OO.....ZZL/OOJJJ.SSTL/IIIIJSSTTT"], ["Chargespin NEO 0", ".LLL....../.L.......I/.ZJT.....I/ZZJTTSSOOI/ZJJTSS.OOI"], ["Chargespin NEO 2", ".L......../.LZZ....../ILLZZ...OO/I###...SOO/I#JJJ..SS#/I###JTTTS#/######T###"], ["Chargespin NEO 5", "IS......J./ISSOO...J./I#SOO..JJL/I###...LLL/#####TTT##/####ZZT###"], ["Chargespin NEO 8", ".....S..../.....SS.../OOLJJJS..I/OOLZZJ...I/##LLZZT.#I/#####TT.#I/####SST###"], ["Chargespin NEO 9", "LLL....S../LOO....SS./JOO.....SZ/JJJIIII.ZZ/######..Z#/######TTT#/#######T##/#######.##"], ["Chargespin NEO 10", "LLL....S../LOO....SS./JOO.....SZ/JJJIIIITZZ/######TTZ#/#######T##"], ["Chargespin NEO 12", ".........Z/........ZZ/..LL....ZI/JJJLOO...I/##JLOOT.#I/#####TT.#I/####SST###"], ["Chargespin v2 0", "........S./..L.....SS/LLL...TTTS/JIIIIZZTOO/JJJ...ZZOO"], ["Chargespin v2 2", ".........I/.SSZ.....I/SSZZ...J.I/OOZ....J#I/OO#TLLJJ##/###TTL####/###T.L####"], ["Chargespin v2 3", ".........I/.ZOO.....I/ZZOO...J.I/ZSS....J#I/SS#TLLJJ##/###TTL####/###T.L####"], ["Chargespin v2 5", ".......S.I/...Z...SSI/..ZZ...JSI/OOZ....J#I/OO#TLLJJ##/###TTL####/###T.L####"], ["Chargespin v2 15", "J.....OOS./JJJL..OOSS/#LLLTTT##S/#####TZZ##"], ["Chargespin v2 17", "OOJ...ZZLL/OOJSTTTZZL/#JJSST###L/####S.####"], ["Chargespin v3 0", "........S./........SS/LJIIIITTTS/LJJJ.ZZTOO/LL....ZZOO"], ["Chargespin v3 1", "........S./........SS/JJIIIITTTS/JLLL.ZZTOO/JL....ZZOO"], ["Chargespin v3 4", "........S./........SS/JJIIIITTTS/J....ZZTOO/J.....ZZOO"], ["Chargespin v3 12", "........OO/I.......OO/I.......L#/IZZ...LLL#/I#ZZ...###/##SS..J###/#SSTTTJ###/####TJJ###"], ["Chargespin v3 19", "JJZ...OOI#/JZZ..SOOI#/JZ...SS#I#/###...S#I#/###T.#####/##TTT#####"], ["Chargespin v3 21", "......SS../.....SSL../.....LLL.I/JJZ...LL.I/JZZ..OOL.I/JZ...OOL.I/###...####/###..#####/##...#####/###TTT####/####T#####"], ["Chargespin v3 22", ".........I/.........I/......LL.I/.......L.I/JJZ....LSS/JZZ..OOSSL/JZ...OOLLL/###...####/###..#####/##...#####/###TTT####/####T#####"], ["Chargespin 3", ".........I/JJ.....OOI/J.....SOOI/JLLL..SS#I/#LZZTTTS##/###ZZT####/###...####"], ["Chargespin 5", ".........I/JJ.....OOI/J......OOI/JLLL....#I/#LZZ....##/###ZZ.TTT#/#######T##/###...####"], ["Chargespin 12", "I........./I........Z/IJ....OOZZ/IJJJ..OOZ#/##SS...###/#SS...####/####..####/####TTT###/#####T####/###...####"], ["Chargespin 19", ".........I/.........I/.........I/......LS.I/JJ...ZLSS#/JOO.ZZLLS#/JOO.Z#####/##TTT#####/###T######/###.######"], ["Chargespin 20", ".........I/.........I/.......S.I/.......SSI/JJ....ZZS#/JOO.LLLZZ#/JOO.L#####/##TTT#####/###T######/###.######"], ["Chargespin 21", "..Z......./IZZ..SLLJJ/IZ...SSLJ#/IOO...SLJ#/IOO..#####/##TTT#####/###T######/###.######"], ["Chthonic Spiral 1", ".ZZ......./.JZZ....../.J......../JJT.....SS/OOTT...SSL/OOTIIIILLL"], ["Chthonic Spiral 2", "..J......./..J......./IJJS....../I##SS...LL/I###S..OOL/I#.....OOL/###ZZTTT##/####ZZT###"], ["Chthonic Spiral 3", "...Z....../..ZZ....../.JZ......./.J#OO...LL/JJ#OO....L/####TTTSSL/#####TSS##/#####..###/##IIII.###"], ["Chthonic Spiral 4", "..I......./..ILLL..../..IL....../..I#....../JJ##SS..OO/J##SS...OO/J####TZZ##/#####TTZZ#/#####T.###/######.###"], ["Chthonic Spiral 5", "LLS......./ILSS....../IL#S.ZZ.../IJ####ZZ../IJ##OO..../JJ##OO..../######..##/#####TTT##/######T###/######.###"], ["Chthonic Spiral 7", "........SS/.......SSI/###LL....I/####L....I/####L##..I/########.J/######...J/######T.JJ/######TT##/######T###"], ["Chthonic Spiral 8", ".......J../.......JJJ/###LL....I/####L....I/####L##..I/########.I/######..OO/######T.OO/######TT##/######T###"], ["Claw Machine 1", "........S./........SS/I........S/ILLL##...#/ILOO#....#/IJOO#TZZ.#/#JJJ#TTZZ#/#####T####/#######.##"], ["Claw Machine 2", "........S./........SS/I........S/IJJJ##...#/IOOJ#....#/IOOL#TZZ.#/#LLL#TTZZ#/#####T####/#######.##"], ["Claw Machine 3", "........S./........SS/J........S/JJJI##...#/LLLI#....#/LOOI#TZZ.#/#OOI#TTZZ#/#####T####/#######.##"], ["Claw Machine 4", "....##...#/....#....#/.J..#TZZ.#/#JJJ#TTZZ#/#####T####/#######.##"], ["Claw Machine 5", "....##...#/....#....#/...L#TZZ.#/#LLL#TTZZ#/#####T####/#######.##"], ["Claw Machine 6", "...I##...#/...I#....#/.OOI#TZZ.#/#OOI#TTZZ#/#####T####/#######.##"], ["Claw Machine 7", "........S./...I....SS/...I.....S/.OOI##...#/JOOI#....#/JJJL#TZZ.#/#LLL#TTZZ#/#####T####/#######.##"], ["Claw Machine 8", "........S./.I......SS/.I.......S/.IOO##...#/JIOO#....#/JJJL#TZZ.#/#LLL#TTZZ#/#####T####/#######.##"], ["Claw Machine 9", "........S./........SS/..L......S/LLLI##...#/OOJI#....#/OOJI#TZZ.#/#JJI#TTZZ#/#####T####/#######.##"], ["Claw Machine 11", "I.......LL/I........L/I.ZJ....#L/IZZJOO..##/#ZJJOO...#/######SST#/#####SSTT#/########T#/#######.##"], ["Claw Machine 12", "I.......LL/I........L/I..ZZ...#L/IOOJZZ..##/#OOJJJ...#/######SST#/#####SSTT#/########T#/#######.##"], ["Claw Machine 13", "I.......LL/I........L/I...ZJ..#L/IOOZZJ..##/#OOZJJ...#/######SST#/#####SSTT#/########T#/#######.##"], ["Claw Machine 20", "ZZ.......J/SZZ......J/SSOO....JJ/#SOO....##/#LLL.....#/#L##IIII##/######..##/######TTT#/#######T##"], ["Claw Machine 21", "OO.......J/OOS......J/ZZSS....JJ/#ZZS....##/#LLL.....#/#L##IIII##/######..##/######TTT#/#######T##"], ["Claw Machine 40", "#.IIIISS../#####SS.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 41", "....OO..../#...OOSS../#####SS.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 42", "...J....../#..JJJSS../#####SS.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 43", ".....L..../#..LLLSS../#####SS.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 44", "...ZZ...../#...ZZSS../#####SS.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 45", ".....SSZ../#...SSZZ../#####.Z.../#####T####/#####TT###/#####T####/#######.##/#######..#/#######.##"], ["Claw Machine 49", ".......LLI/........LI/.Z......LI/ZZ......#I/ZJ..OO..##/#JJJOO...#/######SST#/#####SSTT#/########T#/#######.##"], ["Claw Machine 52", "........LL/.......OOL/.......OOL/.Z.....###/ZZI.....##/Z#IJJSS.##/##IJSS..##/##IJ##..##/######TTT#/#######T##"], ["Colinspin 1", ".........Z/........ZZ/...OO...ZI/L..OO....I/LTTTSSJJJI/LLTSS...JI"], ["Colinspin 3", ".........#/........##/...##L..##/#..##LTTT#/#####LLT##"], ["Colinspin 6", ".........#/........##/.OO##L..##/#OO##LTTT#/#####LLT##"], ["Colinspin 9", "IIIISS...#/OOJSS...##/OOJ##L..##/#JJ##LTTT#/#####LLT##"], ["Cope Opener 2", ".......#../.......##./........#./####.##.##/####....##/#####T..##/####TT####/#####T####"], ["Cope Opener 3", ".......#../....#..##./....L...#./####L##T##/####LLTT##/######.T##"], ["Cope Opener 4", ".......#../....#..##./#####TTT##/######T###"], ["Crowbar 8", "........JI/.ZLLL...JI/ZZLSTTTJJI/Z##SSTOO#I/####S.OO##/#####.####/#####.####/#####.####"], ["Crowbar 12", "..SSZ...OO/.SSZZ..JOO/LLLZTTTJ##/L####TJJ##/#####I####/#####I####/#####I####/#####I####"], ["Crowbar 21", ".........I/........ZI/.OOJJ..ZZI/.OOJL.TZ#I/###JL.TT##/####LLTSS#/#####.SS##"], ["Crowbar 25", "........OO/.LJJJ...OO/ILZZJSTTT#/ILLZZSST##/I####.S###/I####.####/#####.####/#####.####"], ["Crown TSD 1", "...S....../L..SSOO.ZJ/LTTTSOOZZJ/LLTIIIIZJJ"], ["Crown TSD 3", ".........I/...LLJJJ.I/STTTLOOJZI/SST#LOOZZI/#S.####Z##"], ["Crown TSD 5", ".........I/....ZS...I/...ZZSS..I/L..ZOOS..I/LTTTOOJJJ#/LLT#####J#/##.#######"], ["Crown TSD 7", "....J...Z./....JOOZZ./...JJOOZI#/STTT##LLI#/SST####LI#/#S.####LI#/##.#######"], ["Crown TSD 9", "....I.SS../..ZJISS.../#ZZJIOOTLL/#ZJJIOOTTL/#######T#L/#######.##/#######..#/#######.##"], ["Crown TSD 18", "L..IIIIJJJ/LTTTOOSZZJ/LLT#OOSSZZ/#..####S##"], ["Crown TSD 21", "...LLOO.../STTTLOOJJJ/SST#LIIIIJ/#S.####.##"], ["Crown TSD 22", "...LLZZ.../STTTLJZZOO/SST#LJJJOO/#S.####.##"], ["Crown TSD 25", ".........J/.........J/...ZZ..IJJ/STTTZZLIOO/SST#LLLIOO/#S.####I##"], ["Crown TSD 27", ".......I../...SZZ.IJJ/L..SSZZIJ#/LTTTSOOIJ#/LLT##OO###/##.#######"], ["Crown TSD 28", ".......I../...OOS.IJJ/L..OOSSIJ#/LTTTZZSIJ#/LLT##ZZ###/##.#######"], ["Crown TSD 30", "...IIIIOOJ/...ZZLLOOJ/STTTZZL#JJ/SST###L###/#S.#######/##.#######"], ["Crown TSD 31", "...JJJILLL/...ZZJILOO/STTTZZI#OO/SST###I###/#S.#######/##.#######"], ["Crown TSD 35", "....OO..../...JOO...I/...JJJ...I/..LLLSS..I/ZZL#SSTTTI/#ZZ####T##"], ["Crown TSD 41", "JJ......../JLL......I/JZL......I/ZZL..SS..I/ZOO#SSTTTI/#OO####T##"], ["Crown TSD 42", "ZZ......../JZZ......I/JJJ......I/LLL..SS..I/LOO#SSTTTI/#OO####T##"], ["Crown TSD 43", "OO......../OOL......I/LLL......I/JJJ..SS..I/ZZJ#SSTTTI/#ZZ####T##"], ["Crown TSD 44", "OO......../OOZ......I/LZZ......I/LZJ..SS..I/LLJ#SSTTTI/#JJ####T##"], ["Crown TSD 50", "...LLL..../...LOO...I/..ZZOO...I/...ZZSS..I/JJJ#SSTTTI/#.J####T##"], ["Crown TSD 56", "JJOO....../JSOO....LL/JSSTTT...L/ZZS#TIIIIL/#ZZ####.##"], ["Crown TSD 62", "......Z.../.....ZZ.../..I..ZJ.SS/OOITTTJSSL/OOI#TJJLLL/#.I####.##"], ["Crown TSD 66", "...OO...../...OOSS..J/.TTTSS...J/ZZT#IIIIJJ/#ZZ####.##"], ["Crown TSD 72", ".........I/...ZZ....I/STTTZZLOOI/SST#LLLOOI/#S.####.##"], ["Crown TSD 78", "JJSS....LL/JSSTTT...L/JOO#TIIIIL/#OO####.##"], ["Crown TSD 84", "...ZZ...LJ/STTTZZLLLJ/SST#IIIIJJ/#S.####.##"], ["Curse 0", "..JJT....I/.ZJTT....I/ZZJLTSSOOI/ZLLLSS.OOI"], ["Curse 1", "I........./I........./I..SS..LLL/IZSSTTTLJJ/ZZ###TOOJ#/Z####.OOJ#/######.###"], ["Curse 2", "I........./I........./I..SS..JJJ/IZSSTTTLLJ/ZZ###TOOL#/Z####.OOL#/######.###"], ["Curse 3", "I........./I........./I..SS..LOO/IZSSTTTLOO/ZZ###TJLL#/Z####.JJJ#/######.###"], ["Curse 4", "I........./I........./I..SS..JOO/IZSSTTTJOO/ZZ###TJJL#/Z####.LLL#/######.###"], ["Curse 6", "..LL....../..ZLJJ..OO/#ZZLJ...OO/#ZSSJTIIII/#SS##TT###/#####T####/######.###"], ["Curse 7", "....S...../....SS..../...LLS..OO/#JJZL...OO/#JZZLTIIII/#JZ##TT###/#####T####/######.###"], ["Curse 8", "....S...../....SS..../...ZJS..OO/#LZZJ...OO/#LZJJTIIII/#LL##TT###/#####T####/######.###"], ["Curse 9", "..S..Z..../..SSZZ..OO/#LJSZ...OO/#LJJJTIIII/#LL##TT###/#####T####/######.###"], ["Curse 10", "..S..Z..../..SSZZ..OO/#JJSZ...OO/#JLLLTIIII/#JL##TT###/#####T####/######.###"], ["Curse 11", ".........I/.........I/LLLSS....I/LZSSTTTOOI/ZZ###TJOO#/Z####.JJJ#/######.###"], ["Curse 12", ".........I/.........I/LLLSS....I/OOSSTTTZJI/OO###TZZJ#/L####.ZJJ#/######.###"], ["Curse 14", "OO......../OO..SS..JJ/LLLSS...J#/LIIIITZZJ#/#####TTZZ#/#####T####/######.###"], ["Curse 15", "LSIIII..JJ/LSSOO...J#/LLSOOTZZJ#/#####TTZZ#/#####T####/######.###"], ["Curse 16", "........LL/........IL/....SS..IL/OOJSS...I#/OOJJJTZZI#/#####TTZZ#/#####T####/######.###"], ["Curse 17", "...JJJ..I./...SSJ..I./OOSSL...I#/OOLLLTZZI#/#####TTZZ#/#####T####/######.###"], ["Curse 18", "....OO..I./.JLSOO..I./.JLSS...I#/JJLLSTZZI#/#####TTZZ#/#####T####/######.###"], ["Curse 19", "...J....I./LS.JJJ..I./LSSOO...I#/LLSOOTZZI#/#####TTZZ#/#####T####/######.###"], ["Curse 20", "....JJ..../....J...../....J...LL/...SS....L/OOSSIIIITL/OO###ZZTT#/.####.ZZT#/######.###"], ["Curse 22", ".....J..../.....J..../....JJ..../....##..OO/ILLL#...OO/ILSS#TZZ##/ISS##TTZZ#/I####T####/######.###"], ["Curse 23", "....SS..../...SS...L./....##..L./IJJJ#...LL/IOOJ#TZZ##/IOO##TTZZ#/I####T####/######.###"], ["Curse 24", "...LLL..../...L##..OO/IIII#...OO/JJSS#TZZ##/JSS##TTZZ#/J####T####/######.###"], ["Curse 25", ".S......../.SSJ##..OO/ILSJ#...OO/ILJJ#TZZ##/ILL##TTZZ#/I####T####/######.###"], ["Curse 26", "...ZZ.J.../STTTZZJJJL/SSTIIIILLL/.S###..OO#/.####..OO#/######.###"], ["Curse 28", ".........Z/....SS..ZZ/IOOSS...ZL/IOO##T#LLL/I####TT###/I####T.###/######.###"], ["Curse 29", "..I......Z/OOI.SS..ZZ/OOISS...ZL/JJI##T#LLL/J####TT###/J####T.###/######.###"], ["Curse 30", "...I....../.S.IJJ..../.SSIJ....Z/OOSIJTLLZZ/OO###TTLZ#/.####T.L.#/######.###"], ["Curse 32", "....SS..../..JSS....Z/OOJJJTLLZZ/OO###TTLZ#/.####T.L.#/######.###"], ["Curse 34", "....J....I/....J....I/.ZZJJ....I/OOZZTTTSSI/OO###TSSL#/.####.LLL#/######.###"], ["Curse 36", "....OO..../.LS.OO..JJ/ILSS#...J#/ILLS#TZZJ#/I####TTZZ#/I####T####/######.###"], ["Curse 37", "....OO..../..SSOO..JJ/ISSL#...J#/ILLL#TZZJ#/I####TTZZ#/I####T####/######.###"], ["Curse 38", ".........I/..JJZ....I/..JZZ....I/OOJZTTTLLI/OO###TSSL#/.####SS.L#/######.###"], ["Curse 40", ".........I/JJ.......I/J..SS....I/JZSSTTTLLI/ZZ###TOOL#/Z####.OOL#/######.###"], ["Curse 41", "........LL/........IL/OO..JJ..IL/OO..J...I#/##SSJTZZI#/#SS##TTZZ#/#####T####/######.###"], ["Curveball 0", "......S.../I....TSS../I....TTSOO/ILLLJTZZOO/IL..JJJZZ."], ["Curveball 2", "...S....../..SST....I/OOSTT....I/OOZZTJLLLI/.ZZJJJ..LI"], ["Curveball 4", ".....OO..I/JJJ..OOS.I/ZZJTTT#SSI/#ZZLT###SI/#LLL.#####/##..#####."], ["Curveball 5", ".....OO..I/LLL..OOS.I/LZZTTT#SSI/#JZZT###SI/#JJJ.#####/##..#####."], ["Curveball 6", ".....OO..I/J....OOS.I/JJJTTT#SSI/#LLLT###SI/#L...#####/##..#####."], ["Curveball 9", "I..OO...../I.SOO..JJJ/ISS#TTTJZZ/IS###TLZZ#/#####.LLL#/.#####..##"], ["Curveball 10", "I..OO...../I.SOO..LLL/ISS#TTTZZL/IS###TZZJ#/#####.JJJ#/.#####..##"], ["Curveball 11", "I..OO...../I.SOO....J/ISS#TTTJJJ/IS###TLLL#/#####...L#/.#####..##"], ["Curveball 14", "....JJJLLL/....ZZJLOO/.....ZZSOO/IIIIT##SS#/###TT###S#/####T#####/##..#####."], ["Curveball 16", "....Z...../...ZZ...../L..Z######/LTTT######/LLTSS#####/##SS#####."], ["Curveball 17", "....ZZJJJ./.....ZZSJ./IIIIT##SS#/###TT###S#/####T#####/##..#####."], ["Curveball 19", "Z........./ZZ......../LZ.......I/LTTT#####I/LLTSS####I/##SS#####I"], ["Curveball 20", "....LLL.../....LOO.../.....OOS../IIIIT##SS#/###TT###S#/####T#####/##..#####."], ["Curveball 22", "......J.../....Z.JI../...ZZJJI../L..Z###I../LTTT###IOO/LLTSS###OO/##SS#####."], ["Curveball 23", "....ZZLL../.....ZZLJJ/IIIIT##LJ#/###TT###J#/####T#####/##..#####."], ["Curveball 25", "LL......../ILJJ....../ILJ....ZZ./ISJT####ZZ/ISSTT#####/##ST#####."], ["Curveball 26", "..OO....../ISOO....../ISS....ZZ./ISST####ZZ/ISSTT#####/##ST#####."], ["Curveball 27", "LL......../IL......../IL..ZZ..OO/IJ...ZZSOO/IJJJT##SS#/###TT###S#/####T#####/##..#####."], ["Curveball 29", "..OO....../##OO....../##I....SS./##IT##SS##/##ITT#####/##IT#####."], ["DC-Spin 5", ".Z.....LLI/ZZ......LI/ZOOJJSSTLI/#OOJSSTT#I/###J###T##/######.###/#######.##"], ["DC-Spin 6", "OO.....LLI/OO......LI/ZZ.JJSSTLI/#ZZJSSTT#I/###J###T##/######.###/#######.##"], ["DC-Spin 7", "...OO..LLI/...OO...LI/ZZ.JJSSTLI/#ZZJSSTT#I/###J###T##/######.###/#######.##"], ["DC-Spin 13", "OO.....###/OO......##/##.####T##/######TT##/#######T##/######.###/#######.##"], ["DC-Spin 16", "OO......../OO......../OO.....###/OO......##/##.####T##/######TT##/#######T##/######.###/#######.##"], ["DC-Spin 17", "...OO...../...OO...../...OO..###/...OO...##/##.####T##/######TT##/#######T##/######.###/#######.##"], ["DC-Spin 18", "..I......./OOIOO..###/OOIOO...##/##I####T##/######TT##/#######T##/######.###/#######.##"], ["DC-Spin 21", ".........I/.........I/.Z.SSJJ..I/ZZSSLJ...I/Z#OOLJT###/##OOLLTT##/######T###/#######.##"], ["DC-Spin 22", ".........I/.........I/.Z.JJSS..I/ZZLJSS...I/Z#LJOOT###/##LLOOTT##/######T###/#######.##"], ["DC-Spin 23", "........S./.Z.IIII.SS/ZZLOOJ...S/Z#LOOJT###/##LLJJTT##/######T###/#######.##"], ["DC-Spin 24", "........S./.Z.IIII.SS/ZZJJLL...S/Z#JOOLT###/##JOOLTT##/######T###/#######.##"], ["DC-Spin 25", "....J...S./.ZI.JJJ.SS/ZZI.LL...S/Z#IOOLT###/##IOOLTT##/######T###/#######.##"], ["DC-Spin 26", "........S./.Z.LLJJ.SS/ZZOOLJ...S/Z#OOLJT###/##IIIITT##/######T###/#######.##"], ["DC-Spin 27", "........S./.ZOO.JJ.SS/ZZOOLJ...S/Z#LLLJT###/##IIIITT##/######T###/#######.##"], ["DC-Spin 28", ".Z.IIII.OO/ZZLLLJ..OO/Z#LSSJT###/##SSJJTT##/######T###/#######.##"], ["DC-Spin 29", ".Z.IIII.OO/ZZJJSS..OO/Z#JSSLT###/##JLLLTT##/######T###/#######.##"], ["DC-Spin 30", ".........I/.....OO..I/.Z...OO..I/ZZJJSS...I/Z#JSSLT###/##JLLLTT##/######T###/#######.##"], ["DC-Spin 31", ".........I/.....OO..I/.Z...OO..I/ZZLLLJ...I/Z#LSSJT###/##SSJJTT##/######T###/#######.##"], ["DC-Spin 32", "I........./I..ZLLL.OO/I.ZZLJ..OO/I#ZSSJT###/##SSJJTT##/######T###/#######.##"], ["DC-Spin 33", ".....S..../.....SS.../.ZLOOJS.../ZZLOOJ..../Z#LLJJT###/##IIIITT##/######T###/#######.##"], ["DC-Spin 37", "......SS../.....SS.../I....OO.../I....OO.../ILLJJZ..../I#LJZZT###/##LJZTT.##/######T###/#######.##"], ["DC-Spin 38", "..S......./..SSJ...../.ZISJJJ.../ZZILOO..../Z#ILOOT###/##ILLTT.##/######T###/#######.##"], ["DC-Spin 66", "..I.ZOO.../..IZZOO.../JJIZLL..../JSI##LT###/JSS##LTT##/##S###T###/#######.##"], ["DC-Spin 68", ".....S..../.....SS.../OOZZ.IS.../OOLZZI..../LLL##IT###/JJJ##ITT##/##J###T###/#######.##"], ["DC-Spin 71", "...OO...../...OO...../...JZZ..../I..JSZZ.../I.JJSS..../ILL##ST###/I.L##TT.##/##L###T###/#######.##"], ["DC-Spin 72", ".........I/.....OO..I/L..ZSOO..I/L.ZZSS...I/LLZ##ST###/JJJ##TT.##/##J###T###/#######.##"], ["DC-Spin 73", ".....S..../I....SS.../I.ZZLLS.../IOOZZL..../IOO##LT###/JJJ##TT.##/##J###T###/#######.##"], ["DC-Spin 81", "#........./#S.....ZZ./#SS.....ZZ/##S####TOO/######TTOO/#######T##"], ["DC-Spin 82", "#........./#S.....LL./#SS.....LJ/##S####TLJ/######TTJJ/#######T##"], ["DC-Spin 89", ".........I/.....JJ..I/#####J...I/#####JTZZI/######TTZZ/######T###/#######.##"], ["DSTSD Opener 1", "SZZ......./SSZZ....../#SOO....LL/##OO.....L/###JJ....L/###J.....#/###JTIIII#/####TT####/####T...##"], ["DSTSD Opener 2", "I........./IJJ......./IJOO....../IJOO....LL/###.....ZL/####...ZZL/####...Z##/####.....#/#####....#/####TTTSS#/#####TSS##"], ["DSTSD Opener 8", "OOS......./OOSS....../#ZZS....LL/##ZZ.....L/###JJ....L/###J.....#/###JTIIII#/####TT####/####T...##"], ["Deagle 4", ".........I/...Z.....I/OOZZ...LLI/OOZ.....LI/###S.JJTL#/###SSJTT##/####SJ#T##"], ["Deagle 5", "........S./I.......SS/IJJ......S/IJLLL..OO#/IJL#...OO#/####TZZ###/###TT.ZZ##/####T#####"], ["Deagle 7", "I........Z/I......LZZ/IOO..S.LZ#/IOO..SSLL#/##J...S###/##JJJT####/####TT####/#####T####"], ["Deagle 9", ".SS......./SS.....LLI/#OO..JJJLI/#OOTTTZJLI/####TZZ##I/####.Z####"], ["Deagle 11", ".........I/.OO.Z..S.I/.OOZZ..SSI/#JJZ...LSI/#J##TLLL##/#J##TT####/####T#####"], ["Deagle 12", ".........I/.OO.Z..S.I/.OOZZ..SSI/#JJZ...LSI/#J##TLLL##/#J##TT####/####T#####/#####.####"], ["Deagle 13", "I........./I.SS..JJLL/ISS...JOOL/I##TZZJOOL/##TT.ZZ###/###T.#####/####.#####"], ["Deagle 14", ".Z.......I/ZZ.....LLI/ZJJSS.OOLI/#JSS..OOLI/#J##..####/###TTT####/####T#####/####.#####/####.#####"], ["Deagle 15", ".Z.......I/ZZ.....LLI/ZJJSS.OOLI/#JSS..OOLI/#J##T.####/###TTT####/####.#####/####.#####/####.#####"], ["Deagle 16", "IOO......J/IOO......J/ILL..SZZJJ/I#L..SSZZ#/##L...S###/#####T####/####TT####/####.T####/####.#####/####.#####"], ["Deagle 19", "I........./IOO......./IOO......./IJJ......./#JZZ...SLL/#J#ZZ..SSL/#####...SL/####TTT###/#####T####"], ["Deagle 21", "I........./I........./I..OO...../IJJOO...../#JZZ...SLL/#J#ZZ..SSL/#####...SL/####TTT###/#####T####"], ["Deagle 26", "JJZ......./JZZ......I/JZTTTLLOOI/###TSSLOOI/###SS.L##I/#####.####/#####.####"], ["Deagle 27", "JJZ......./JZZ....I../JZTTTLLIOO/###TSSLIOO/###SS.LI.#/#####.####/#####.####/#####.####"], ["Debirun Cannon 10", ".........I/.......OOI/JJZ...SOOI/JZZ..TSS#I/JZ...TTS##/##LLLT####"], ["Debirun Cannon 13", ".........I/.........I/.......L.I/JJZ....L.I/JZZ..OOLL#/JZ...OO###/###TTT####/##SST#####"], ["Debirun Cannon 16", ".........L/.......LLL/JJZ...OOI#/JZZ..SOOI#/JZ...SS#I#/###...S#I#/###T.#####/##TTT#####"], ["Debirun Cannon 17", ".........I/.........I/.......LLI/JJZ...OOLI/JZZ...OOL#/JZTTTSS###/###TSS####/###..#####/##...#####/###...####/####.#####"], ["Debirun Cannon 20", ".........L/.......LLL/JJZ...OOI#/JZZ..SOOI#/JZ...SS#I#/###...S#I#/###..#####/##...#####/###TTT####/####T#####"], ["Dodo 1", "....J...../....J...../...JJ...../STTTIIIIOO/SSTLLLZZOO/.S.L...ZZ."], ["Dodo 4", ".........I/..LL.S.OOI/...L#SSOOI/JJTL#JSZSI/JTT##JZZSS/J#T#JJZ##S"], ["Dolphin 1", ".......OO./I.....TOO./I.....TTSS/IJJJZZTSSL/I..J.ZZLLL"], ["Dolphin 3", ".....SSOOI/....SSZOOI/LL...ZZ##I/#LJ.TZ###I/#LJ.TT####/#JJ#T#####"], ["Dolphin 5", "..ZZ...OOI/..SZZ..OOI/LLSS...##I/#LJST.###I/#LJTT.####/#JJ#T#####"], ["Dolphin 10", ".......LLL/I....ZZLOO/IJJ...ZZOO/IJTTTSS###/IJ#TSS####/####.#####/####.#####"], ["Dolphin 11", "...Z....../..ZZ....OO/JJZTTTSSOO/JLLLTSS###/JL#...####/####.#####/####.#####"], ["Dolphin 12", ".JJZ....../IJZZ....OO/IJZTTTSSOO/ILLLTSS###/IL#...####/####.#####/####.#####"], ["Dolphin 13", ".........I/OO..S....I/OO..SS...I/JJ...SZ##I/JLLLTZZ###/JL#TTZ####/####T#####/####.#####"], ["Dolphin 14", "OO......S./OO..IIIISS/JJ....Z##S/JLLLTZZ###/JL#TTZ####/####T#####/####.#####"], ["Dolphin 15", ".........J/IOO..ZZ..J/IOOTTTZZJJ/ILLLTSS###/IL#.SS####/####.#####/####.#####"], ["Dolphin 16", "........Z./.......ZZ./..OO...ZS./..OO....SS/..L.....JS/LLLTIIIIJ#/###TT##JJ#/###T######/####.#####/####.#####"], ["Dolphin 17", "........Z./.......ZZI/.......Z#I/.......##I/.J##...##I/.J##..OO##/JJ#TTTOO##/####T#####/####.#####"], ["Dolphin 18", "....ZZ..../.....ZZ.../......IOO./...SS.IOO./JJSS..I##./JLLL..I###/JL#TTT####/####T#####/####.#####"], ["Dolphin 21", "I........./I........./IJ..LL.ZOO/IJ...LZZOO/JJSS.LZ###/#SS..#####/###TTT####/####T#####/####.#####"], ["Dolphin 22", "#........./#........./##..##.###/##...#####/####T#####/###TT#####/####T#####"], ["Dolphin 27", "....ZZ.LLL/S....ZZLOO/SS..IIIIOO/JSTTT#####/JJJT######/##...#####/###.######/###.######"], ["Dolphin 28", "......Z..I/.....ZZ..I/S....ZLOOI/SS..LLLOOI/JSTTT#####/JJJT######/##...#####/###.######/###.######"], ["Dolphin 29", "I.....ZJ../I..LLZZJOO/I...LZJJOO/ISS.L#####/SS..######/##TTT#####/###T######/###.######"], ["Dolphin 30", "I.....ZJ../I..LLZZJOO/I...LZJJOO/ISSTL#####/SSTT######/###T######"], ["Dolphin 33", "....I...S./JJ..I...SS/J...I....S/J.ZZILLLOO/#..ZZL##OO/#..#######/#...######/###T######/##TT######/###T######"], ["Dolphin 36", ".SS......./SS......../I........./I.ZZ....../I..ZZ..JJJ/I.T.I..LSJ/##TTIOOLSS/#.T.IOOLLS/#.##I#####/#..#######/#..#######/#...######"], ["Dolphin 37", ".SS......./SS......../I........./I.ZZ....../I..ZZ..JJJ/I...I..LSJ/##..IOOLSS/#...IOOLLS/#.##I#####/#..#######/#.T#######/#TTT######"], ["Dolphin 39", ".......JJJ/I..#...LSJ/I..##..LSS/I...#..LLS/I##.#..###/##..#..###/#...#OO###/#.###OO###/#..#######/#...######/##T.######/#TTT######"], ["Dolphin 42", "........##/...#....##/...#######/#..#######/#..#######/#...######/###T######/##TT######/###T######/###.######"], ["Dolphin 43", "L.....OO.I/L.....OO.I/LLZZTTT##I/#JJZZT###I/#J....####/#J.#.#####"], ["Dolphin 44", ".......SS./OO....SSLL/OOZZTTT##L/#JJZZT###L/#J....####/#J.#.#####"], ["Dolphin 45", ".........I/.........I/.SS..IIIII/SS...JJ##I/##TLLJ####/##TTLJ####/##T#L#####"], ["Dolphin 46", "........LI/S.....LLLI/SSZZTTT##I/#SJZZT###I/#.J...####/#JJ#.#####"], ["Dolphin 47", "........##/#LLL..####/#L#TTT####/####T#####"], ["Dolphin 48", "....JJ..../....JOO.LL/....JOO##L/#STTTZ###L/#SSTZZ####/#.S#Z#####"], ["Donut Stacking 8", "OOLL....../OOJL....../JJJL....../JJJ....SS./J##TZZSS#I/###TTZZ##I/###T#####I/####.####I"], ["Donut Stacking 68", "........S./OO......SS/OOJJJ....S/####J..LLI/####...ZLI/####T.ZZLI/###TT.Z##I/####T#####"], ["Donut Stacking 69", ".........I/JJ.......I/JS.......I/JSSOO..L#I/##SOO..L##/#####.ZLL#/#####ZZ###/####TTT###/#####T####/#####Z####"], ["Donut Stacking 77", "..ZJ....../.ZZJ...S../.ZJJ...SS./##OO..LLSI/##OO...L#I/####T.#L#I/###TT.###I/####T#####"], ["Donut Stacking 78", "..LL....../..ZL....../IZZL....../IZ##..JJS./I###..J#SS/I###OOJ##S/####OO####/####TTT###/#####T####/#####.####"], ["Dot Cannon 1", "IS......../ISSJJ..LOO/I#SJ...LOO/I##JTZZLL#/####TTZZ##/####T#####/#####.####"], ["Dot Cannon 29", ".......IS./JJ..LOOISS/J...LOOI#S/JTZZLL#I##/#TTZZ#####/#T########/##.#######"], ["Double Iso Cannon 1", "OOS......./OOSS.....I/###S.....I/#........I/##......LI/#..JJJLLL#/#TTTZJ####/##TZZ#####/##.Z######"], ["Double Iso Cannon 2", "JJ......../JOO......./JOO......./###LL...SS/####L..SS#/####L...Z#/#IIII..ZZ#/##T....Z##/#TT#######/##T#######"], ["Double Iso Cannon 3", "I........./I........./IOO......./IOO......./###LL...SS/####L..SS#/####L...Z#/#JJJ...ZZ#/##TJ...Z##/#TT#######/##T#######"], ["Double Iso Cannon 4", "OO......../OOS......I/##SSJ....I/###SJ...ZI/###JJ..ZZI/#####..Z##/#####..###/#####TTT##/#####LT###/###LLL.###"], ["Double Iso Cannon 5", "LL......../#LS......I/#LSSJ....I/###SJ...ZI/###JJ..ZZI/#####..Z##/#####..###/#####TTT##/####OOT###/####OO.###"], ["Double Iso Cannon 15", "IIII....../###LL...SS/####L..SS#/####L...Z#/#JJJOO.ZZ#/##TJOO.Z##/#TT#######/##T#######"], ["Double Iso Cannon 19", "..SS....../.SSZ....../OOZZ....LL/OOZ......L/###IIII..L/####.....#/####.....#/#JJJ.....#/##TJ....##/#TT#######/##T#######"], ["Double Iso Cannon 20", "..OO....../.ZOO.....J/ZZ##.....J/Z###....JJ/####.L..##/###LLL...#/#######..#/####I....#/####IT...#/####ITTSS#/####ITSS##"], ["Double Iso Cannon 21", "..L......./..L......./.ZLL....OO/ZZ##...SOO/Z###I..SS#/####I...S#/####I...##/####I#..##/######TTT#/#######TJ#/#####...J#/######.JJ#"], ["Double Iso Cannon 22", "IJJ.....LL/IJ#S...OOL/IJ#SS..OOL/I###S...##/####...###/#####.Z###/#####ZZ.##/#####Z..##/######..##/#####TTT##/######T###"], ["Double Triple Cannon 2 7", "..##....../...#....../##.#######/#TTT######/##T#######/#..#######/##.#######"], ["Double Triple Cannon 2 9", "..##....../...#....../##T#######/#TT#######/##T#######"], ["Double Triple Cannon 2 10", "..##....../...#....../##T#######/#TT#######/##T#######/##.#######"], ["Double Triple Cannon 2 19", "...ZZLL..I/....ZZLOOI/.SS.##LOOI/SSTTT##JJI/###T###J##/##..###J##/###.######"], ["Double Triple Cannon 2 22", "I........./I..####..#/I...######/I##T######/##TT######/###T######"], ["Double Triple Cannon 2 23", "...ZZ...../I...ZZ..SS/I..####SS#/I...######/I##T######/##TT######/###T######"], ["Double Triple Cannon 2 28", "S........./SS......../#S...OO..I/###..OOLLI/##...JJJLI/##T##ZZJLI/##TT##ZZ##/##T#######/###.######"], ["Double Triple Cannon 2 36", ".........L/.....S.LLL/...ZZSSJJJ/I...ZZSOOJ/I..####OO#/I...######/I##T######/##TT######/###T######"], ["Double Triple Cannon 2 37", ".......J../.....S.JJJ/...ZZSSLOO/I...ZZSLOO/I..####LL#/I...######/I##T######/##TT######/###T######"], ["Double Triple Cannon 2 40", ".....OO.../.....OO.../I....SZZ../IJJ..SSZZ#/IJ...#S###/IJT#######/#LTT######/#LT#######/#LL.######"], ["Double Triple Cannon 2 49", ".....ZZ.../I....SZZOO/IJJ..SS#OO/IJ...#S###/IJT#######/#LTT######/#LT#######/#LL.######"], ["Double Triple Cannon 2 64", "..##....../...#######/##.#######/#TTT######/##T#######/#..#######/#..#######"], ["Double Triple Cannon 2 66", "..##....../...#######/##T#######/#TT#######/#.T#######"], ["Double Triple Cannon Opener 6", "...IIIIZOO/....JJZZOO/....J#ZLLL/..##J##LSS/...####SS#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 21", ".....SS.OO/I...SS..OO/ILJJJ#...Z/IL##J##.ZZ/ILL####.Z#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 22", "....I..SLL/.Z..I..SSL/ZZOOI...SL/ZJOOI##.##/#JJJ##..##/######TTT#/#######T##/#######.##"], ["Double Triple Cannon Opener 23", "S.J......./SSJJJ..ZZ./SSLLL...ZZ/SSLIIII.OO/ISOOJJ..OO/ILOOJ#TTTZ/IL##J##TZZ/ILL####.Z#"], ["Double Triple Cannon Opener 24", "..S.I...../JJSSI..ZZ./JOOSI...ZZ/JOOLISS.OO/ILLLSS..OO/ILJJJ#TTTZ/IL##J##TZZ/ILL####.Z#"], ["Double Triple Cannon Opener 25", "..LL....SS/...LZZ.SSI/JJ.L#ZZOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["Double Triple Cannon Opener 32", "....SJJJOO/....SSIJOO/...ZZSILLL/..##ZZIL##/...###I###/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 34", "....IIIIOO/.....SSZOO/..##SSZZ##/...###Z###/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 37", "......SLLI/......SSLI/##..OOJSLI/#...OOJJJI/#TZZ######/#TTZZ#####/#T########/##.#######"], ["Double Triple Cannon Opener 45", ".....S..../.....SS.../##..OOS.../#...OOIIII/#TZZ######/#TTZZ#####/#T########/##.#######/##.#######/#..#######/##.#######"], ["Double Triple Cannon Opener 47", "..LLS..Z../...LSSZZ.I/JJ.L#SZOOI/J..####OOI/JTTT#####I/##T#######/##.#######"], ["Double Triple Cannon Opener 49", "...LLI..../..OOLIJJSS/..OOLIJSSZ/..###IJ#ZZ/...#####Z#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 63", ".........J/...ZZ.OO.J/STTTZZOOJJ/SST###IIII/.S########/.L########/.L########/.LL#######"], ["Double Triple Cannon Opener 64", ".........I/...ZZ.JJ.I/STTTZZJOOI/SST###JOOI/.S########/.L########/.L########/.LL#######"], ["Double Triple Cannon Opener 67", "......I.../......I.../...ZZ.IJ../STTTZZIJOO/SST###JJOO/.S########/.L########/.L########/.LL#######"], ["Double Triple Cannon Opener 72", ".........I/.........I/...ZZ...LI/STTTZZOOLI/SST###OOLL/.S########/.J########/.J########/JJ.#######"], ["Double Triple Cannon Opener 78", "........L./...ZZ.OOL./STTTZZOOLL/SST###IIII/.S########/.J########/.J########/JJ.#######"], ["Double Triple Cannon Opener 80", ".........I/...ZZ..LLI/STTTZZOOLI/SST###OOLI/.S########/.J########/.J########/JJ.#######"], ["Double Triple Cannon Opener 82", "...###..../..########/..########/.T########/TTT#######"], ["Double Triple Cannon Opener 94", "...IIII.../..OOSLL.../..OOSSL..Z/..###SL#ZZ/...#####Z#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 101", "....IIIISS/.....OOSSZ/..###OO#ZZ/...#####Z#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 103", "......IIII/......LLLJ/##..OOLSSJ/#...OOSSJJ/#TZZ######/#TTZZ#####/#T########/##.#######"], ["Double Triple Cannon Opener 104", "......IIII/......JJSS/##..OOJSSL/#...OOJLLL/#TZZ######/#TTZZ#####/#T########/##.#######"], ["Double Triple Cannon Opener 110", ".......LL./........LI/..ZZ...SLI/...ZZOOSSI/..###OO#SI/...#####.#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 112", "......Z..I/.....ZZ..I/.....Z...I/JJJSLL.##I/OOJSSL..##/OO##SL.###/TTT#######/#T########/########.#"], ["Double Triple Cannon Opener 113", "......Z..I/.....ZZ..I/.....Z...I/LLLOOJ.##I/LSSOOJ..##/SS##JJ.###/TTT#######/#T########/########.#"], ["Double Triple Cannon Opener 121", "...IIIIZ../..OOJJZZ../..OOJSZLLL/..##JSSL##/...###S###/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 123", ".JJ#####OO/.J######OO/.J########/.T########/TTT#######"], ["Double Triple Cannon Opener 132", "..IIII..../...OOSLL.Z/JJ.OOSSLZZ/J..###SLZ#/JTTT######/##T#######/##.#######"], ["Double Triple Cannon Opener 134", "..####..../...#####.#/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Opener 136", "....LOO.../S.LLLOOZ../SSIIIIZZ../JS####ZTTT/JJJ#####T#"], ["Double Triple Cannon Setups 98", "..##....../...#######/##.#######/#..#######/#TTT######/##T#######/#..#######"], ["Double Triple Cannon Setups 110", "..LL..S.../...LZZSSOO/...L#ZZSOO/...##IIII#/#TTT######/##T#######/.#.#######"], ["Double Triple Cannon Setups 113", "..##..#.../...#######/##T#######/#TT#######/##T#######"], ["Double Triple Cannon Setups 121", ".....Z..../..LLZZ...I/...LZS...I/JJ.L#SSOOI/J..###SOOI/#TTT######/##T#######/J#.#######"], ["Double Triple Cannon Setups 124", "...LL...../....L...../OO.SL...../OO.SS....T/J.ZZS...TT/JJJZZIIIIT"], ["DoubleYou 0", ".......S../......TSSI/L.....TTSI/LJJJZZTOOI/LL.J.ZZOOI"], ["DoubleYou 2", "....SS.#../...SSZ####/#TTTZZ####/##T#Z#####"], ["DoubleYou 3", ".ZZ....#../.SZZ..####/#SSTTT####/##S#T#####"], ["DoubleYou 4", "S......#../SSJJ..####/#SJTTT####/##J#T#####"], ["DoubleYou 5", ".....JJ#../...LLJ####/#TTTLJ####/##T#L#####"], ["DoubleYou 6", "..Z..OO.../.ZZ..OO.../SZ...JJ#../SSTLLJ####/#STTLJ####/##T#L#####"], ["DoubleYou 7", "I........./I...L...../I...L...../I...LLZ.OO/S....ZZ#OO/SSJJTZ####/#SJ.TT####/##J#T#####"], ["DoubleYou 8", "......I.../...J..I.../L..JJJI.OO/LTTTSSI#OO/LLTSSZ####/#...ZZ####/##.#Z#####"], ["DoubleYou 9", "S........./SS......../LS..JOO.OO/LTTTJOO#OO/LLTJJZ####/#...ZZ####/##.#Z#####"], ["DoubleYou 10", "....LL..../.....L.Z../IIII.LZZOO/LLL..JZ#OO/LSTTTJ####/#SSTJJ####/##S#.#####"], ["DoubleYou 11", "..S......./..SSI...../...SI...../JJ.LI...OO/J..LI..#OO/J..LLZ####/#TTTZZ####/##T#Z#####"], ["DoubleYou 12", "..S......./..SS....../...S...Z../JJ.OOIZZ../J..OOIZ#../J..LLI####/#TTTLI####/##T#L#####"], ["DoubleYou 13", "OO......../OO......../I......S../I.ZZ...SS./I..ZZJJ#S./I..LLJ####/#TTTLJ####/##T#L#####"], ["DoubleYou 15", ".....LL.../JJ....L.OO/JIIIITL#OO/JSZZTT####/#SSZZT####/##S#.#####"], ["DoubleYou 30", "S........./SS..OO..../IS..OO..../I...JJJ.OO/ITZZLLJ#OO/ITTZZL####/#TJJJL####/##.#J#####"], ["DoubleYou 33", ".....LL.../JJ....LZZ./JIIIITL#ZZ/JOOSTT####/#OOSST####/##.#S#####"], ["DoubleYou 34", "....LLLZ../....LIZZOO/S....IZ#OO/SSJJTI####/#SJTTI####/##J#T#####"], ["DoubleYou 35", ".........I/..Z..OO..I/.ZZ..OO..I/SZ...JJ#.I/SSTLLJ####/#STTLJ####/##T#L#####"], ["DoubleYou 36", "..Z....OOJ/.ZZ..I.OOJ/SZ...I.#JJ/SSTLLI####/#STTLI####/##T#L#####"], ["DoubleYou 37", ".........J/.........J/..Z.....JJ/.ZZ..I..OO/SZ...I.#OO/SSTLLI####/#STTLI####/##T#L#####"], ["DoubleYou 38", ".....Z..../....ZZ.LLL/....ZI.LOO/S....I.#OO/SSJJTI####/#SJTTI####/##J#T#####"], ["DoubleYou 45", ".......S../......TSSI/...J..TTSI/LLLJZZTOOI/L.JJ.ZZOOI"], ["DoubleYou 47", "..OO...#../..OO.Z####/TTT#ZZ####/#T##Z#####"], ["DoubleYou 48", "...S....../..TSS....I/..TTS...JI/ZZTOOLLLJI/.ZZOOL.JJI"], ["DoubleYou 50", "..OOJJ..../..OOJ...../LLL#JTIIII/LZ###TTSS#/ZZ###TSS##/Z#####.###"], ["DoubleYou 61", "....OO..../....OO..../....JJ..../..Z.J...../LZZ#JTIIII/LZ###TTSS#/LL###TSS##/.#####.###"], ["DoubleYou 63", "..S......./..SS....../...S....../JJ.I##..../J..I##..../JZ.I##..OO/ZZ#I#TTTOO/Z#####T###"], ["DoubleYou 64", "...J....../...JJJ..../....##..../LLL.##..../LZ..##..OO/ZZ#.#TTTOO/Z#####T###"], ["Dragon Special 1", "...Z....../..ZZ.....I/OOZTTTJJJI/OOSSTLLLJI/.SS..L...I"], ["Dragon Special 3", "S........./SS......LL/ISZ......L/IZZ#OOJJTL/IZ##OOJTT#/I##..#J.T#"], ["Dragon Special 4", "I........./IS......LL/ISS......L/IZS#OOJJTL/ZZ##OOJTT#/Z##..#J.T#"], ["Dragon Special 10", "..S......./..SS....LL/I.ZS.....L/IZZ#OOJJTL/IZ##OOJTT#/I##..#J.T#"], ["Dragon Special 24", "JJJ......./ZZJ...SS../#ZZ.ISS.../##LLIOOT##/###LIOOTT#/###LI##T##"], ["Dragon Special 40", ".#######../#######.../#######T##/#######TT#/#######T##"], ["Dragon Special 48", "..I......./..I.....LL/..IZZ....L/OOI#ZZJJTL/OO##SSJTT#/.##SS#J.T#"], ["Dragon Special 51", "IJJ......./IJLL....OO/IJ#LS...OO/IZ#LSS..##/ZZ###STTT#/Z######T##"], ["Dragon Special 64", "...IIII.../..LLJJSS../..#LJSS.../.Z#LJOOT##/ZZ###OOTT#/Z######T##"], ["Dragon Special 78", "I........./I.LLJJSS../I.#LJSS.../IZ#LJOOT##/ZZ###OOTT#/Z######T##"], ["Dragon Special 85", "I....SS.../I...SSJJ../I.#OOLJ.../IZ#OOLJT##/ZZ###LLTT#/Z######T##"], ["Dragonbucket 0", ".........I/.......OOI/.......OOI/L..J....SI/L..J.TZZSS/LLJJTTTZZS"], ["Dragonbucket 1", "........S./........SS/.......OOS/...JJ..OO#/..IJ...###/LLIJTZZ###/#LI#TTZZ##/#LI#T#####"], ["Dragonbucket 2", ".........I/......ZZ.I/.......ZZI/......OO#I/......OO##/JJSSTTT###/JSS##TL###/J.##LLL###"], ["Dragonbucket 3", "......JJ../......JS../......JSS#/I..Z..##S#/ILZZTTT###/ILZOOT####/ILLOO.####/#.########"], ["Dragonbucket 5", "I........./I.....ZJ../I....ZZJJJ/I....Z##OO/S.....##OO/SSLLLT####/#SL#TT####/#####T####/#.########"], ["Dragonbucket 11", "IOO..LLL.J/IOO..L##.J/I.Z...##JJ/IZZSST####/#ZSSTT####/#####T####"], ["Dragonbucket 15", ".......J../.......J../......JJI./......OOI./......OOI#/......##I#/LLLSTTT###/LZZSST####/..ZZS.####/#.########"], ["Dragonbucket 21", "..I....OO./..I....OO./L.IJ....S./L.IJ.TZZSS/LLJJTTTZZS"], ["Dragonbucket 29", "........SS/OO.JJ..SS#/OOIJ...###/LLIJTZZ###/#LI#TTZZ##/#LI#T#####"], ["Dragonbucket 37", ".......OO./.SSJJ..OO#/SSIJ...###/LLIJTZZ###/#LI#TTZZ##/#LI#T#####"], ["Dragonbucket 45", "........#./........##/.......###/...##..###/...#...###/####T#####/####TT####/####T#####"], ["Dragonbucket 47", "........Z./.......ZZ./.S.....Z#./ISSOOTTT##/ILSOOJT###/IL.##J.###/ILL#JJ.###"], ["Dragonbucket 51", "........#./........##/.......###/...##..###/...#...###/##.#T#####/####TT####/####T#####"], ["Dragonbucket 62", "..JJJ..OO./..LLJ..OOI/S.#L...##I/SS#LTZZ##I/#S##TTZZ#I/#.##T#####"], ["Dragonbucket 63", "..LLL..OO./..LJJ..OOI/S.#J...##I/SS#JTZZ##I/#S##TTZZ#I/#.##T#####"], ["Dragonbucket 84", "........Z./.......ZZ./S.I....Z#./SSIOOTTT##/LSIOOJT###/L.I##J.###/LL##JJ.###"], ["Dragonbucket 85", "........Z./.......ZZ./..LLL..Z#./ISLOOTTT##/ISSOOJT###/I.S##J.###/I.##JJ.###"], ["Dragonbucket 86", "........Z./.LL....ZZ./..L....Z#./ISLOOTTT##/ISSOOJT###/I.S##J.###/I.##JJ.###"], ["Dragonbucket 103", "......##../......##../......####/#.....####/####TTT###/#####T####/#####.####"], ["Dragonbucket 106", ".........#/......##.#/LLLSTTT###/LZZSST####/..ZZS.####/#.########"], ["Dragonbucket 120", ".......I../.......I.J/......ZI.J/.....ZZIJJ/.....Z##OO/S.....##OO/SSLLLT####/#SL#TT####/#####T####/#.########"], ["Dragonbucket 121", ".......I../.......I../JJ....ZI../J....ZZI../J....Z##OO/S.....##OO/SSLLLT####/#SL#TT####/#####T####/#.########"], ["Dragonbucket 122", ".......I../.......IOO/......ZIOO/.....ZZI.J/.....Z##.J/S.....##JJ/SSLLLT####/#SL#TT####/#####T####/#.########"], ["Dragonbucket 136", "..J......./I.J..LLL../IJJ..L##OO/I.Z...##OO/IZZSST####/#ZSSTT####/#####T####"], ["Dragonbucket 146", ".......LL./......Z#LI/.....ZZ#LI/.....Z###I/J.....###I/JJJSST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 147", ".......JJJ/.......LLJ/......Z#LI/.....ZZ#LI/.....Z###I/......###I/...SST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 148", ".......LLL/.......LJJ/......Z#JI/.....ZZ#JI/.....Z###I/......###I/...SST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 149", "......OO../......OO../......Z#../.....ZZ#LL/I....Z###L/I.....###L/IJ.SST####/IJSSTT####/JJ###T####/#.########"], ["Dragonbucket 152", ".........I/.........I/.........I/.........I/......Z..#/.....ZZLL#/.....Z##L#/J.....##L#/JJJSST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 153", ".........I/.........I/........JI/........JI/......ZJJ#/.....ZZLL#/.....Z##L#/......##L#/...SST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 154", "......LLL./......LJJ./......ZJI#/.....ZZJI#/.....Z##I#/......##I#/...SST####/OOSSTT####/OO###T####/#.########"], ["Dragonbucket 155", ".......OO./......ZOO#/.....ZZLL#/I....Z##L#/I.....##L#/IJ.SST####/IJSSTT####/JJ###T####/#.########"], ["Dragonbucket 156", ".........I/.........I/.........I/.........I/.........#/.....SSLL#/OO..SS##L#/OOTTTZ##L#/JJJTZZ####/..J.Z.####/..###.####/#.########"], ["Dragonbucket 157", "......ZS.#/.....ZZSS#/IOO..Z##S#/IOO...##.#/IJLLLT####/IJL.TT####/JJ###T####/#.########"], ["Eagle SP 1", ".SS......I/SSTTTZZLLI/JJJTOOZZLI/..J.OO..LI"], ["Eagle SP 4", "........Z./.......ZZ./I...L..ZOO/IJJJLTTTOO/I##JLLTSS#/I.#.##SS##"], ["Eagle SP 6", ".......OO./.......OO./I...L..ZZ./IJJJLTTTZZ/I##JLLTSS#/I.#.##SS##"], ["Eagle SP 9", "OO......../OO.......I/JJ...S...I/J....SS.#I/JTLLZZS##I/#TTL#ZZ###/#T#L######"], ["Eagle SP 10", ".....S..ZI/JJ...SSZZI/J.....SZ#I/JTLL.OO##I/#TTL#OO###/#T#L######"], ["Eagle SP 11", ".......I../.....OOI../....SOOILL/....SSJI#L/ZZTTTSJ##L/#ZZT#JJ###/#.#.######"], ["Eagle SP 14", ".......OO./JJ...S.OOI/J....SS##I/JTLLZZS##I/#TTL#ZZ##I/#T#L######"], ["Eagle SP 15", ".....SZZ../JJ...SSZZI/J.....S##I/JTLL.OO##I/#TTL#OO##I/#T#L######"], ["Eagle SP 16", "........J./....LS..J./....LSSJJI/....LLS##I/ZZTTTOO##I/#ZZT#OO##I/#.#.######"], ["Eagle SP 17", "........J./.Z......J./ZZ.....JJI/ZSS....##I/SSTTTOO##I/#LLL#OO##I/#L#T######"], ["Eternal return 4", "JJ.......I/JS.......I/JSS......I/##S....OOI/###..ZZOO#/###L..ZZ##/###L.#####/###LL.####/#####T####/####TT####/#####T####"], ["Eternal return 5", "I........./I........./I........./IZZ.....SS/##ZZL..SS#/##LLL..OO#/###JJ..OO#/###J...###/###JT#####/####TT####/####T#####/#####.####"], ["Eternal return 6", "S........./SS......../#S......LL/#OO.J...ZL/#OO.J..ZZL/###JJ.IZ##/#####.I###/#####.I###/#####.I###/####TTT###/#####T####"], ["Eternal return 8", "JJ......../JOO......I/JOO.....ZI/###..LLZZI/###...LZ#I/###SS.L###/##SS..####/####TTT###/#####T####/#####.####"], ["Evil Cannon 0", "I........./I........./I.Z......./IZZ...LL../JZTTTSSLOO/JJJTSS.LOO"], ["Evil Cannon 2", "OO......../OO......../#JJ......I/#JTTTZZLLI/#J#TSSZZLI/###SS.##LI/######.###"], ["Evil Cannon 4", "I........./I........./I........./ILL.SS...J/##LSS....J/##LOOTZZJJ/###OOTTZZ#/#####T####/######.###"], ["Evil Cannon 6", "OOIS....../OOISS...../##ILS..J.Z/##ILTTTJZZ/###LLTJJZ#/#####.####/######.###"], ["Evil Cannon 8", "I........./IOO......./IOOL.Z..../ILLLZZ..S./####Z...SS/#####TJJJS/#####TT#J#/#####T####/######.###"], ["Evil Cannon 9", "I........./I.LL....../IOOL.Z..../IOOLZZ..S./####Z...SS/#####TJJJS/#####TT#J#/#####T####/######.###"], ["Evil Cannon 10", ".J......../.JI.....LL/JJI....OOL/##I.Z..OOL/##IZZ...SS/###ZTTTSS#/#####T####/######.###"], ["Evil Cannon 12", ".SS......./SSIIII...J/##LLL....J/##LOOTZZJJ/###OOTTZZ#/#####T####/######.###"], ["Evil Cannon 14", "I........./IOO......./IOO......./ILL....J../##L.Z..JJJ/##LZZ...SS/###ZTTTSS#/#####T####/######.###"], ["Evil Cannon 19", "........#./#.....####/###....###/######.###/#####..###/####TTT###/#####T####/######.###"], ["Evil Cannon 20", "........#./#.....####/###....###/######T###/#####TT###/######T###"], ["Exoq 6", "JJSS....../JSSL....../J##L....../###LL....I/####TTTOOI/#####TZOOI/#####Z..##"], ["Extra T-Spin Cannon 3", "OOJ......I/OOJ......I/#JJ....LLI/##SS....LI/#SSTTTZ#L#/####TZZ###/####.Z####/####...###"], ["Extra T-Spin Cannon 6", "I........./IL......S./IL......SS/ILL......S/###JJ..OO#/###J...OO#/###JTZZ###/####TTZZ##/####T#####/####...###"], ["Extra T-Spin Cannon 9", "LLL......I/LOO......I/#OO......I/##S.....#I/##SS..ZZ##/###STTTZZ#/#####TJ###/####..J###/####.JJ###"], ["Extra T-Spin Cannon 25", "###JJ....#/###J.....#/###JTZZ###/####TTZZ##/####T#####/####...###"], ["F-Spin 3", ".........I/...Z....LI/JJZZ..LLLI/JSZ.....#I/JSS#OOT###/##S#OOTT##/######T###/######.###"], ["F-Spin 8", ".........#/...#....##/####..####/###.....##/######T###/######TT##/######T###/######.###"], ["F-Spin 10", "..IJJ...../..IJ....SS/OOIJTZZSS#/OOI#TTZZ##/####TL####/###LLL..##/######.###"], ["F-Spin 21", "...ZJ....I/..ZZJ..LLI/..ZJJ...LI/OO###SSTLI/OO##SSTT##/######.T##/######.###"], ["F-Spin 31", ".......SSI/......SSZI/.......ZZI/OOJJ...Z#I/##J#LTTT##/######T###/######.###"], ["F-Spin 37", "........J./........J./.......JJI/.......OOI/LS.....OOI/LSSZZTTT#I/LLS#ZZT###/##.#....##/######.###/######.###"], ["F-Spin 39", ".......S../.......SSI/........SI/......OO#I/L.....OO#I/L......###/LL.ZJJ.###/##ZZJ..###/##Z#JTTT##/######T###/######.###"], ["F-Spin 40", ".........I/.........I/.......OOI/.......OOI/LS.....JJJ/LSSZZTTT#J/LLS#ZZT###/##.#....##/######.###/######.###"], ["F-Spin 42", ".........I/.........I/.........I/......LS.I/......LSS#/......LLS#/OO.....###/OO.ZJJ.###/##ZZJ..###/##Z#JTTT##/######T###/######.###"], ["F-Spin 43", "........OO/........OO/........JI/........JI/LS.....JJI/LSSZZTTT#I/LLS#ZZT###/##.#....##/######.###/######.###"], ["F-Spin 45", ".........I/.........I/.........I/.......SSI/......SS##/......LL##/OO.....L##/OO.ZJJ.L##/##ZZJ..###/##Z#JTTT##/######T###/######.###"], ["F-Spin 46", "........LL/.......JJL/.......JSL/..I....JSS/OOIZZTTT#S/OOI#ZZT###/##I#....##/######.###/######.###"], ["F-Spin 48", "........##/.......###/...S...###/..#SS..###/####STTT##/######T###/######.###"], ["F-Spin 49", ".......LS./.......LSS/.......LLS/..I....JJJ/OOIZZTTT#J/OOI#ZZT###/##I#....##/######.###/######.###"], ["FD Cannon 1", "..L......./LLL......./I........./IT...ZZ.../ITTSSJZZOO/ITSS.JJJOO"], ["FD Cannon 4", "I........./IJJ......./IJLL....../IJ#L....../###L..S.../#ZZTTTSSOO/##ZZT##SOO/####.#####"], ["FD Cannon 8", "OO......../OOS......./ZZSSJ...../#ZZSJ...../###JJ...../####....../####TIIIIL/####TT#LLL/####T#####"], ["FD Cannon 11", "..ZZ....../S..ZZ...../SSOOJ...../#SOOJ...../###JJ...../####....../####TIIIIL/####TT#LLL/####T#####"], ["FD Cannon 13", ".Z......../ZZ......../Z........./S........./SSOOJ...../#SOOJ...../###JJ...../####....../####TIIIIL/####TT#LLL/####T#####"], ["FD Cannon 15", "I........./I........./I........./I.S......./##SSOO..../###SOO..../#####JJ.../#####JTTTZ/#####JLTZZ/####LLL.Z."], ["FD Cannon 19", "#IOO....../#IOOS...../#IZZSS..../#I#ZZSJJ../######J.../######JTLL/#######TTL/#######T#L"], ["FD Spin 0", ".......J../.......JJJ/.........I/..S.L...TI/OOSSLZZTTI/OO.SLLZZTI"], ["FD Spin 5", "......LL../.......L../.......LOO/I......#OO/I.ZJJ..###/IZZJTTTSS#/IZ#J#TSS##/##.#######"], ["FD Spin 10", "......S.../......SS../.......S../JJ....##OO/J.....I#OO/JTZZLLI###/#TTZZLI###/#T###LI###/##.#######"], ["FD Spin 12", ".....OO.../.....OO..I/JJ....#LLI/JS....##LI/JSS.TTT#LI/##SZZT####/#...ZZ####/##.#######"], ["FD Spin 15", "......S.../......SSI./.......SI./JJ....##I./J.....L#I./JTZZLLL###/#TTZZOO###/#T###OO###/##.#######"], ["FD Spin 17", ".....OOL../.....OOL../JJ....#LL./JS....###I/JSS.TTT##I/##SZZT###I/#...ZZ###I/##.#######"], ["FD Spin 20", "......Z.../.J...ZZ.../.J...Z##OO/JJ....I#OO/LL.SSTI###/#LSSTTI###/#L###TI###/##.#######"], ["FD Spin 30", ".....OOSLL/I....OOSSL/IZZTTT#JSL/I#ZZT##JJJ/I#...#####/##....####/##.#######/##.#######"], ["FD Spin 38", ".....OO.../I....OOLS./IZZTTT#LSS/I#ZZT##LLS/I#.J.#####/##.JJJ####/##.#######/##.#######"], ["FD Spin 43", ".......OO./......ZOO./.....ZZLL./.....Z##L./......I#L./.JJSSTI###/#JSSTTI###/#J###TI###/##.#######"], ["FD Spin 45", "......Z..L/.....ZZLLL/.....Z##OO/......I#OO/.JJSSTI###/#JSSTTI###/#J###TI###/##.#######"], ["Fast DT 0", "........L./........L./.Z.SS..JLL/ZZSSTTTJOO/ZIIIITJJOO"], ["Fast DT 2", "..ZZ.....I/...ZZ....I/JJTOOLLL#I/JTTOOLSS#I/J#T##SS###"], ["Fast DT 4", "..S......./..SS.....I/...S.....I/JJTLLLOO#I/JTTLZZOO#I/J#T##ZZ###"], ["Fast DT 6", ".......JJJ/I......ZZJ/ILLLSTTTZZ/IL##SSTOO#/I..##S.OO#"], ["Fast DT 8", ".........I/.........I/OO....ZZ.I/OO.....ZZI/LLJJSST###/#LJSSTT###/#LJ###T###"], ["Fast DT 15", ".........I/.........I/.........I/.Z.....OOI/ZZ.....OO#/ZTTTLLJJJ#/##TSSL##J#/##SS.L.###"], ["Fast DT 16", ".........I/.........I/.........I/.........I/......SLL#/.Z....SSL#/ZZ.....SL#/Z#OOJJT###/##OOJTT###/####J#T###"], ["Fast DT 17", ".........I/.........I/.JL...ZZ.I/.JL....ZZI/JJLLSST###/#OOSSTT###/#OO###T###"], ["Fast DT 19", ".........I/.........I/.OO...ZZ.I/.OO....ZZI/LLJJSST###/#LJSSTT###/#LJ###T###"], ["Fast DT 22", ".........I/.........I/.........I/..L......I/LLL..OOS.#/JJTTTOOSS#/J##TZZ##S#/J##..ZZ###"], ["Fast DT 23", ".........I/.........I/..J......I/..J.Z....I/.JJZZ..S.#/LLLZTTTSS#/L##OOT##S#/.##OO..###"], ["Fast DT 24", "........S./........SS/..Z......S/IZZ..J.LL#/IZTTTJJJL#/I##TOO##L#/I##.OO.###"], ["Fast DT 26", ".........I/.........I/.SSZ.....I/SSZZ...L#I/OOZ....L##/OO#TJJJLL#/###TT#J###/###T##.###"], ["Fast DT 27", ".........I/.........I/.ZOO.....I/ZZOO...L#I/ZSS....L##/SS#TJJJLL#/###TT#J###/###T##.###"], ["Fast DT 30", ".LLL....../ILOO....../IJOO.....#/IJJJ..ZZ.#/I###...ZZ#/####SST###/###SSTT###/######T###"], ["Fast DT 31", ".OOI....../JOOI....../JJJI.....#/LLLI..ZZ.#/L###...ZZ#/####SST###/###SSTT###/######T###"], ["Fast DT 32", "JJ.I....../JOOI....../JOOI.....#/LLLI..ZZ.#/L###...ZZ#/####SST###/###SSTT###/######T###"], ["Fast DT 38", ".........I/.........I/..OO..ZZ.I/..OO...ZZI/LLJJSST###/#LJSSTT###/#LJ###T###"], ["Fiddlesworth 5", "IJJ.....Z./IJ....LZZ./IJSST.LZOO/ISSTTTLLOO"], ["Fiddlesworth 16", ".OO......./JOO..LL.ZI/JJJ...LZZI/###SSTLZ#I/##SSTT###I/#####T####"], ["Fiddlesworth 20", ".##......./###.T##.##/###TTT####"], ["Fiddlesworth 23", ".##T....../###TT##.##/###T..####/#####.####"], ["Fiddlesworth 24", ".##......./###.T##.##/###TTT####/#####.####"], ["Fiddlesworth 32", ".##T....../###TT##.##/###T..####/#####.####/####..####/#####.####/####.#####"], ["Fiddlesworth 33", ".##......./###.T##.##/###TTT####/#####.####/####..####/#####.####/####.#####"], ["Fiddlesworth 34", ".##......./###..##.##/###...####/#####T####/####TT####/#####T####/####.#####"], ["Fiddlesworth 90", ".........I/.........I/.......J.I/LLL.T..JSI/L##TTTJJSS/###.#####S"], ["Fiddlesworth 91", ".........I/.........I/.......J.I/LLLT...JSI/L##TT.JJSS/###T#####S"], ["Fiddlesworth 96", ".....S..../I....SS.../IJ...LS.../IJJJZL..T./I##ZZLLTTT/###Z#####."], ["Fiddlesworth 97", ".....S..../I....SS.../IJ...LS.../IJJJZL...T/I##ZZLL.TT/###Z#####T"], ["FinT Cannon 3", "LLL....JJ./LZ.....JOO/ZZ.IIIIJOO/Z#....####/##...T####/####TT####/#####T####"], ["FinT Cannon 7", "###....##./##.....###/##T#######/##TT######/##T#######"], ["FinT Cannon 10", "LOO.....JI/LOO..S..JI/LLTTTSSJJI/###TZZS##I/##...ZZ###/##.#######/##..######/##.#######"], ["FinT Cannon 13", ".......ZZ./OO..IIIIZZ/OOTTTSSJJJ/###TSSL##J/##..LLL###"], ["FinT Cannon 14", "I........Z/I..LL..ZZZ/I...LLZZZI/ISSTLLZOOI/SSTTJLLOOI/###TJOO##I/##.JJOO###"], ["FinT Cannon 15", "I........./I..LLOOOO./I...LOOOOI/ISSTLZJJJI/SSTTZZJJJI/###TZLJ##I/##.LLLJ###"], ["FinT Cannon 16", "I........./I..LL.S.../I...L.SSOO/ISSTLZJSOO/SSTTZZJJJJ/###TZJJ##J/##.IIII###"], ["FinT Cannon 19", ".....ZZLLI/.SS..JZZLI/SS...JJJLI/###..OO##I/##...OO###/##T#######/##TT######/##T#######"], ["FinT Cannon 20", ".....LJJJI/.SS..LZZJI/SS...LLZZI/###..OO##I/##...OO###/##T#######/##TT######/##T#######"], ["FinT Cannon 22", "LLL.....OO/LZ.....JOO/ZZ.IIIIJJJ/Z#....####/##...T####/####TT####/#####T####"], ["FinT Cannon 24", ".....LLOOJ/.SS..ILOOJ/SS...ILZJJ/###..IZZ##/##...IZ###/##T#######/##TT######/##T#######"], ["FinT Cannon 25", ".....IOOLL/.SS..IOOZL/SS...IJZZL/###..IJZ##/##...JJ###/##T#######/##TT######/##T#######"], ["FinT Cannon 27", "......S.../I...ZZSSOO/I..LLZZSOO/I...L#####/I##TL#####/##TTJ#####/###TJ#####/##.JJ#####"], ["FinT Cannon 36", "LLL....JJ./LZ.....JOO/ZZTIIIIJOO/Z#TTSS####/##TSS.####/####..####/#####.####"], ["FinT Cannon 39", "LLL......./LZJ......I/ZZJ....OOI/ZJJ....OOI/###SS..##I/##SSTTT###/#####T####/####..####/#####.####"], ["FinT Cannon 41", "###......./###......#/###..LL###/###...L###/#####TL###/####TT####/#####T####"], ["FinT Cannon 44", ".......Z../.JJ...ZZLL/.J....ZOOL/.J.IIIIOOL/.#....####/##...T####/####TT####/#####T####"], ["FinT Cannon 47", ".......#../I##...####/I#....####/I#T#######/I#TT######/##T#######"], ["FinT Cannon 51", "........ZI/.......ZZI/JJ.....ZLI/JTTTOOLLLI/J#TSOO####/##.SS.####/####S.####/#####.####"], ["First 0", "...OO....I/L..OO.J.ZI/LTTTSSJZZI/LLTSSJJZ.I"], ["First 2", ".........I/.SS......I/SSZZ.....I/LLLZZJJ..I/LOO##JTTT#/#OO##J#T##/########.#"], ["First 14", ".........Z/JJSSLL..ZZ/JSSOOL..Z#/J##OOL...#/####IIIIT#/#######TT#/########T#"], ["First 15", ".........Z/IIIIOO..ZZ/LLLSOO..Z#/L##SSJ...#/####SJJJT#/#######TT#/########T#"], ["First 17", "OOS......Z/OOSSJ...ZZ/LLLSJ...Z#/L##JJ....#/####IIIIT#/#######TT#/########T#"], ["First 22", ".........I/.........I/.ZJ....S.I/ZZJOO..SSI/ZJJOOTTTS#/######TL##/######.L##/######.LL#"], ["First 27", ".........I/.........I/...ZJ..S.I/OOZZJ..SSI/OOZJJTTTS#/######TL##/######.L##/######.LL#"], ["First 43", ".........I/.........I/..ZZ...S.I/OOJZZ..SSI/OOJJJTTTS#/######TL##/######.L##/######.LL#"], ["First 56", ".........I/OO.......I/OOZZ.....I/SLLZZJJ..I/SSL##JTTT#/#SL##J#T##/########.#"], ["First 64", ".........Z/OOJJSS..ZZ/OOJSSL..Z#/##JLLL...#/####IIIIT#/#######TT#/########T#"], ["First 65", ".........Z/OOLLLJ..ZZ/OOLSSJ..Z#/##SSJJ...#/####IIIIT#/#######TT#/########T#"], ["First 67", "LLL......Z/LSSOO...ZZ/SSJOO...Z#/##JJJ....#/####IIIIT#/#######TT#/########T#"], ["First 87", ".........I/...SS....I/OOSS.....I/OOLLLJJ..I/ZZL##JTTT#/#ZZ##J#T##/########.#"], ["First 98", "JJJ......Z/LSJOO...ZZ/LSSOO...Z#/LLS##....#/####IIIIT#/#######TT#/########T#"], ["First 99", "SLL......Z/SSLOO...ZZ/JSLOO...Z#/JJJ##....#/####IIIIT#/#######TT#/########T#"], ["First 106", "I........./IL......../IL..Z...OO/ILLZZ...OO/###ZTTTSS#/#####TSS##/#####.J.##/#####.JJJ#"], ["First 114", "I........./IL......../IL..Z...OO/ILLZZ...OO/###ZTTTSS#/#####TSS##/#####...##/#####....#"], ["First 123", ".........I/.........I/..ZZ.....I/LLLZZJJ..I/LOO##JTTT#/#OO##J#T##/########.#"], ["First 130", "IL.......Z/IL..OO..ZZ/ILLSOO..Z#/ISSSSJ...#/SS##SJJJT#/#######TT#/########T#"], ["First 132", ".........I/.........I/...OO....I/SLLOOJJ..I/SSL##JTTT#/#SL##J#T##/########.#"], ["First 146", ".........Z/I....Z..ZZ/ILOOZZ..Z#/ILOOZJ...#/ILL##JJJT#/#######TT#/########T#"], ["First 148", ".........I/.........I/OO.......I/OOLLLJJ..I/ZZL##JTTT#/#ZZ##J#T##/########.#"], ["First 155", ".........Z/JJ......ZZ/JSLLOO..Z#/JSSLOO...#/##SLIIIIT#/#######TT#/########T#"], ["First 157", ".SS......./SSZZ....../LLLZZJJ.../LOO##JTTT#/#OO##J#T##/########.#"], ["First 176", "...SS...../OOSS....../OOLLLJJ.../ZZL##JTTT#/#ZZ##J#T##/########.#"], ["Flamingo 6", ".Z......../ZZ.......I/ZTTTSSJJJI/OOTSSLLLJI/OO...L...I"], ["Flamingo 8", ".....OO.../.#L..OO.SS/##LTTTJSS#/##LLT#JJJ#"], ["Flamingo 9", "I........./I.....ZZ../IZZ....ZZL/I#ZZSSTLLL/##JSSTTOO#/##JJJ#TOO#"], ["Flamingo 10", "I........./IS.LLL..LL/ISSLOO...L/I#SZOOJJTL/##ZZSSJTT#/##ZSS#J.T#"], ["Flamingo 11", "I........./I.......LL/I..OO....L/I#SOOZJJTL/##SSZZJTT#/##.SZ#J.T#"], ["Flamingo 13", ".Z......../ZZ......L./ZTTTSSLLLJ/OOTSSIIIIJ/OO......JJ"], ["Flamingo 15", "......Z.../.....ZZIS./.#L..ZJISS/##LTTTJI#S/##LLTJJI##"], ["Flamingo 21", ".Z......../ZZ......S./ZTTTIIIISS/OOTLLLJJJS/OO.L....J."], ["Flamingo 23", ".......Z.I/.#JJ..ZZ.I/##JTTTZL#I/##J#TLLL#I"], ["Flamingo 24", ".Z..ZZ..../ZZ...ZZOOI/Z#JJTLSOOI/##JTTLSS#I/##J#TLLS#I"], ["Flamingo 25", "....OO..../.Z..OOJJJ./ZZ...SZZJI/Z#JJTSSZZI/##J.TTSL#I/##J#TLLL#I"], ["Flamingo 27", ".Z......../ZZ....L.../ZTTTLLLJJJ/OOTIIIISSJ/OO....SS.."], ["Flamingo 29", "I...OO..OO/IS..OO..OO/ISSLLJ...I/I#SZLJJJTI/##ZZLL#TTI/##ZLLL##TI"], ["Flamingo 30", "I........./I........./ILL..SS.../I#LJSSTTTZ/##LJOO#TZZ/##JJOO##Z."], ["Flamingo 33", ".Z......../ZZ......S./ZTTTIIIISS/OOTJJJLLLS/OO...JL..."], ["Flamingo 35", ".JJ......./.JS......./.JSS...OOI/.#LS...OOI/##LTTTZZ#I/##LLT##ZZI"], ["Flamingo 39", "I........./I........./IZZ..SS.../I#ZZSSTTTJ/##OOLLLT#J/##OOL##.JJ"], ["Flamingo 44", "..Z......./IZZ......./IZTTTSSJJJ/IOOTSSLLLJ/IOO...L..."], ["Flamingo 46", "...Z....../L.ZZ....../L.Z......./LL#TIIIIOO/###TTSSJOO/###TSS#JJJ"], ["Flamingo 47", "...Z....../.JZZ....../.JZ......./JJ#TIIIILL/###TTSSOOL/###TSS#OOL"], ["Flamingo 48", "......S.../......SS../......IS../OO....I.../OO#JJJITLL/###ZZJITTL/###.ZZ#T.L"], ["Flamingo 49", "...S....../...SS...../OO.IS.Z.../OO#ILZZ..J/###ILZTTTJ/###ILL#TJJ"], ["Flamingo 50", "...J....../.SSJJJ...I/SS#OOTTTZI/###OOLTZZI/###LLL#Z.I"], ["Flamingo 51", "...S....../...SS....Z/OO.IS...ZZ/OO#IL..TZJ/###IL..TTJ/###ILL#TJJ"], ["Flamingo 53", "...Z.S..../..ZZ.SS.../LLZ#OOS..J/#L##OOTTTJ/#L#IIIITJJ"], ["Flamingo 55", "..S..L..../..SSIL..../JJJSILL.../OOJ#I#TTTZ/OO##I##TZZ/#######.Z#"], ["Flamingo 56", ".....L..../.SSZIL..../SSZZILL..J/OOZ#I#TTTJ/OO##I##TJJ/#######..#"], ["Flamingo 57", ".....L..../.ZOOIL..../ZZOOILL..J/ZSS#I#TTTJ/SS##I##TJJ/#######..#"], ["Flamingo 58", "....SS..../...SSL..../...ZIL..../..ZZILL..J/OOZ#I#TTTJ/OO##I##TJJ/#######..#"], ["Flamingo 59", "I.....J.../IOO...J.../IOOLLJJ.../ISS#L#TTTZ/SS##L##TZZ/#######.Z#"], ["Flamingo 73", "..OO....../..OO....ZI/TTT#JJJZZI/#T##SSJZLI/#.#SS.LLLI"], ["Flamingo 76", "S...ZI..../SS.ZZIJJ../#S.Z#IJ.../#OO##IJ.LL/#OO####..L/######TTTL/#######T##/#######.##"], ["Flamingo 78", "IOO.JJ..S./IOO#JTTTSS/I###JLTZZS/I##LLL..ZZ"], ["Flamingo 80", "....Z...../...ZZ..LLI/OOSZJ...LI/OOSSJJJTLI/###S##TT#I/######.T##"], ["Flamingo 84", "L........./L........./LL...SS.JI/OO..SS..JI/OOTTTZZJJI/###T##ZZ#I/######..##"], ["Flamingo 86", ".ZZ.I..SLL/#JZZI..SSL/#JJJI...SL/##OOI##T##/##OO##TT##/######.T##"], ["Flamingo 88", ".....Z..../IOO.ZZ..../IOO#ZTTTJJ/I###SSTLJ./I##SSLLLJ."], ["Flamingo 91", "....Z...../.SSZZIJJ../SS#Z#IJ.../OO###IJ.LL/OO#####..L/######TTTL/#######T##/#######.##"], ["Flamingo 93", "...L....../.LLL....../IJJJ.Z..../IOOJZZ..../IOO#ZTTTSS/I#####TSS#/########.#"], ["Flamingo 94", "...I....../.OOI....../JOOI.Z..../JJJIZZ..../LLL#ZTTTSS/L#####TSS#/########.#"], ["Flamingo 115", "....Z...../...ZZ...L./..IZS...L./OOI#SS..LL/OOI##STTT#/##I##JJT##/#####J.###/#####J.###"], ["Flamingo 116", "....Z...../...ZZ...L./..IZS...L./OOI#SS.TLL/OOI##S.TT#/##I##JJT##/#####J.###/#####J.###"], ["Friendship 0", ".J......../.J....S..I/JJ....SS.I/OOZZTTTSLI/OO.ZZTLLLI"], ["Friendship 1", ".........L/I..Z.....L/I.ZZ....LL/IJZTTTSSOO/IJJJTSS.OO"], ["Friendship 2", "IOO......J/IOO...LLLJ/I#....LSJJ/I#TZZ.#SS#/##TTZZ##S#/##T#######"], ["Friendship 3", "IOO.....LL/IOO...JJJL/I#.....SJL/I#TZZ.#SS#/##TTZZ##S#/##T#######"], ["Friendship 4", "IOO.....LL/IOO...JJJL/I#ZZ...SJL/I#TZZ.#SS#/##TT..##S#/##T#######"], ["Furry Cannon 8", "I...Z...LL/IOOZZ....L/IOOZTTTSSL/I####TSS##/####...###/####J.####"], ["Furry Cannon 12", "..I.....LL/S.IJJ..OOL/SSIJTTTOOL/#SIJ#TZZ##/#####..ZZ#/####...###/#####.####"], ["Furry Cannon 16", "I...SS..LL/I..SS...ZL/IJJOO..ZZL/IJ#OO..Z##/#J###..###/#####..###/####TTT###/#####T####"], ["Furry Cannon 19", ".........I/.......OOI/..ZZ...OOI/TTTZZLLJJI/#TSS##LJ##/#SS##.LJ##/#####..###/#####..###/#####..###/#####..###"], ["Furry Cannon 20", ".........J/.........J/........JJ/..ZZ...IOO/TTTZZLLIOO/#TSS##LI##/#SS##.LI##/#####..###/#####..###/#####..###/#####..###"], ["Furry Spin 5", ".......S.I/#......SSI/#.LOO...SI/#.LOO...#I/#JLL....##/#JJJ##TTT#/######ZT##/#####ZZ.##/#####Z.###"], ["Furry Spin 6", ".........Z/LLLOO...ZZ/LIJOO..#Z#/#IJJJ..###/#I###...##/#I###SST##/####SSTT##/#######T##/######.###"], ["Gamushiro Stacking 2", "I.......OO/I.......OO/IJJ.....LL/IJ....SS#L/#JTZZSS##L/##TTZZ####/##T#######/###.######"], ["Gamushiro Stacking 5", "#.....LL##/#.....ZL##/###..ZZL##/##TTTZ####/###T######"], ["Gamushiro Stacking 41", ".........I/.........I/........LI/.....SLLLI/#..ZZSSJ##/#...ZZSJ##/###TOOJJ##/##TTOO####/###T######"], ["Gamushiro Stacking 42", "I........./I........./I........L/I....ZZLLL/#..JJJZZ##/#...SJOO##/###TSSOO##/##.TTS####/###T######"], ["Gamushiro Stacking 43", "ZZ.....SLL/JZZ....SSL/JJJ....ISL/#OO....I##/#OO....I##/###....I##/##TTT.####/###T######"], ["Gamushiro Stacking 44", "LS.....JJJ/LSS....ZZJ/LLS....IZZ/#OO....I##/#OO....I##/###....I##/##TTT.####/###T######"], ["Gamushiro Stacking 45", "ZZ.....LLL/SZZ....LOO/SSJ....IOO/#SJ....I##/#JJ....I##/###....I##/##TTT.####/###T######"], ["Gamushiro Stacking 47", "..##....../###.....ZI/###T###ZZI/###TT##Z#I/###T#####I/###.######/##...#####/###.######"], ["Gamushiro Stacking 48", "......I.../..SS..I.../.SS...I.OO/###.ZZIJOO/###..ZZJJJ/###..LLL##/##TTTL####/###T######"], ["Gamushiro Stacking 49", "......I.../..SS..I.../.SS...IJJ./###.ZZIJOO/###..ZZJOO/###..LLL##/##TTTL####/###T######"], ["Gamushiro Stacking 50", ".......L../.......L../.......LL./.......OOI/.JJ....OOI/.J....SS#I/#JTZZSS##I/##TTZZ####/##T#######/###.######"], ["Gamushiro Stacking 52", ".......JJJ/.......#SJ/.......#SS/I..ZZLL##S/I...ZZL###/I##TOOL###/I#TTOO####/###T######"], ["Gamushiro Stacking 54", ".......LLI/.......#LI/.S...OO#LI/.SS..OO##I/JJS...Z###/J##T.ZZ###/J#TT.Z####/###T######"], ["Gamushiro Stacking 56", "......LOOJ/......LOOJ/.....SLLJJ/I....SS###/IZZTTTS###/I#ZZT#####/I##..#####/###...####/####.#####/####.#####"], ["Gamushiro Stacking 57", "......JJLL/......JOOL/.....SJOOL/I....SS###/IZZTTTS###/I#ZZT#####/I##..#####/###...####/####.#####/####.#####"], ["Gamushiro Stacking 59", ".........I/......LS.I/......LSSI/......LLSI/.Z..OO####/ZZ..OO####/ZJ...#####/#JJJ.#####/###..#####/###TTT####/####T#####/####.#####"], ["Gamushiro Stacking 60", "......LOOJ/......LOOJ/.....SLLJJ/I....SS###/IZZ...S###/I#ZZ.#####/I##..#####/###TTT####/####T#####/####.#####"], ["Gamushiro Stacking 61", "......JJLL/......JOOL/.....SJOOL/I....SS###/IZZ...S###/I#ZZ.#####/I##..#####/###TTT####/####T#####/####.#####"], ["Gamushiro Stacking 63", ".........I/......LS.I/......LSSI/......LLSI/.Z..OO####/ZZ..OO####/ZJ...#####/#JJJ.#####/###TTT####/####T#####/###..#####/####.#####"], ["Gamushiro Stacking 72", "......JJJI/......OOJI/......OOLI/ZZ....LLLI/SZZ..#####/SS...#####/#ST#######/#TT.######/##T#######"], ["Gamushiro Stacking 85", ".......JJJ/ZZ.....SSJ/#ZZL..SS##/#LLL..OO##/###T..OO##/##TT..####/###T######"], ["Gamushiro Stacking 101", ".....LLL.I/.....LS##I/......SS#I/.......S#I/JJ....Z###/J##T.ZZ###/J#TT.Z####/###T######"], ["Glacier 0", "S.......OO/SS......OO/LST.....ZJ/LTT....ZZJ/LLTIIIIZJJ"], ["Glacier 1", ".......SLL/OO.....SSL/OO......SL/#IIII..J##/##ZZTTTJ##/###ZZTJJ##/###....###"], ["Glitter Brooch 2", ".....S..OO/L....SS.OO/LZZTTTSJJJ/LLZZTIIIIJ"], ["Glitter Brooch 15", "JJZ..LLIOO/JZZTTTLIOO/JZSST#LI##/#SS..##I##"], ["Glitter Brooch 16", "ZZL..JJJOO/LLLTTTSJOO/IIIIT#SS##/#ZZ..##S##"], ["Glitter Brooch 17", "L....JJJOO/LZZTTTSJOO/LLZZT#SS##/#IIII##S##"], ["Glitter Brooch 18", ".....LLIOO/SZZTTTLIOO/SSZZT#LI##/#S...##I##"], ["Glitter Brooch 19", "...IIII.../STTTJJJLLL/SSTOO#JL##/#S.OO##.##"], ["Glitter Brooch 33", ".........I/.......OOI/.....LLOOI/SZZTTTLJJI/SSZZT#LJ##/#S...##J##"], ["Glitter Brooch 41", ".........I/........JI/L..ZZ...JI/LTTTZZSJJI/LLTOO#SS##/#..OO##S##"], ["Glitter Brooch 49", ".......JJJ/.........J/.....LLIOO/SZZTTTLIOO/SSZZT#LI##/#S...##I##"], ["Glitter Brooch 57", "I........./I........J/ILLL.....J/ILSTTTOOJJ/ZZSST#OO##/#ZZS.##.##"], ["Glitter Brooch 67", ".........I/.........I/OO...LL..I/OOSTTTLJJI/ZZSST#LJ##/#ZZS.##J##"], ["Glitter Brooch 77", ".........I/.........I/.........I/.J...OOS.I/.JL..OOSS#/JJLTTTZZS#/##LLT##ZZ#/####.#####"], ["Glitter Brooch 82", ".........J/...ZZLLI.J/STTTZZLIJJ/SSTOO#LI##/#S.OO##I##"], ["Glitter Brooch 87", "......I.../...JJJI.OO/L..ZZJISOO/LTTTZZISS#/LLT#####S#/##.#######"], ["Glitter Brooch 88", "......I.../...OOJIZZ./L..OOJISZZ/LTTTJJISS#/LLT#####S#/##.#######"], ["Glitter Brooch 89", ".........I/.........I/...S..ZOOI/L..SSZZOOI/LTTTSZJJJ#/LLT#####J#/##.#######"], ["Glitter Brooch 90", ".........I/....ZZ...I/...OOZZ..I/L..OOSS..I/LTTTSSJJJ#/LLT#####J#/##.#######"], ["Glitter Brooch 92", ".....S..../L....SS.../LZZTTTSJJJ/LLZZTIIIIJ"], ["Glitter Brooch 95", ".....OO.../...ZZOO.LI/STTTZZLLLI/SST###JJJI/#S.####.JI"], ["Glitter Brooch 97", ".........I/...SZZ.OOI/L..SSZZOOI/LTTTS##JJI/LLT####J##/##.####J##"], ["Glitter Brooch 99", "L......I../L....OOI.Z/LL...OOIZZ/STTTJJJIZ#/SST###J###/#S.#######/##.#######"], ["Glitter Brooch 100", "...JJZ..../..IJZZ..../OOIJZTTTSS/OOI###TSSL/#.I####LLL"], ["Glitter Brooch 101", "...LLL..../..ILSS..../OOISSTTTZJ/OOI###TZZJ/#.I####ZJJ"], ["Glitter Brooch 108", "...L....../.LLLSS...I/OOJSSTTTZI/OOJ###TZZI/#JJ####Z.I"], ["Godspin 7", "........#./........##/.........#/####..##.#/#####....#/######T..#/######TT##/######T###/#######..#/#######.##"], ["Godspin 13", "........#./........##/.........#/####..##.#/#####....#/#######T.#/#######TT#/#######T##"], ["Godspin 19", "........#./........##/.........#/########T#/#######TT#/########T#"], ["Godspin 53", ".OO......./.OO.....S./ZZLL....SS/JZZL.....S/JJJL..##.#/#####....#/######T..#/######TT##/######T###/#######..#/#######.##"], ["Godspin 54", "IIII....../JJLL....S./J##L....SS/J##L....#S/####....##/####.....#/####..##.#/#####....#/#######T.#/#######TT#/#######T##"], ["Godspin 61", "JJ.....SLL/JOO....SSL/JOO.....SL/###..ZZ.I#/####....I#/#####T..I#/#####TT###/#####T####/######..##/######.###"], ["Godspin 67", ".S......../.SS....#LL/OOS....##L/OO......#L/IJJ..ZZ.##/IJ##....##/I####T..##/#####TT###/#####T####/######..##/######.###"], ["Godspin 71", ".....OOLLI/.....OOZLI/JJ....ZZLI/J..SS.Z##I/J#SS######/##....####/###T..####/###TT#####/###T######/####..####/####.#####"], ["Godspin 72", "......ZZ../.......ZZI/.....LLOOI/JJ....LOOI/J..SS.L##I/J#SS######/##....####/###T..####/###TT#####/###T######/####..####/####.#####"], ["Godspin 81", ".........I/.....LLL.I/.....LOO.I/JJ....OO.I/JS...#####/JSS..#####/##S...####/#ZZ##.####/##ZZ..####/####T.####/####TT####/####T#####"], ["Gravity TD 1", "......LS../JJ..LLLSSI/J...OO##SI/JTZZOO###I/#TTZZ####I/#T########/##.#######"], ["Gravity TD 5", "........OO/.......SOO/JJ..L..SSI/J...L.##SI/JTZZLL###I/#TTZZ####I/#T########/##.#######"], ["Gravity TD 7", ".....SS.../JJ..SSIIII/J...OO##LL/JTZZOO###L/#TTZZ####L/#T########/##.#######"], ["Gravity TD 8", "OO......../OO.....S../JJ..L..SSI/J...L.##SI/JTZZLL###I/#TTZZ####I/#T########/##.#######"], ["Gravity TD 9", ".......S../.......SS./JJ..IIIIS./J...OO##LL/JTZZOO###L/#TTZZ####L/#T########/##.#######"], ["Gravity TD 10", ".....OOS../JJ..LOOSSI/J...L.##SI/JTZZLL###I/#TTZZ####I/#T########/##.#######"], ["Greenwich Cannon 1", ".........#/.......###/#####TTT##/######T###/###..#####"], ["Greenwich Cannon 4", "ILOO.....Z/ILOO....ZZ/ILLTTTSSZ#/IJJJTSS###/###J.#####"], ["Greenwich Cannon 5", "......LL.Z/IIII..JLZZ/OOSTTTJLZ#/OOSSTJJ###/###S.#####"], ["Greenwich Cannon 6", "OO...J...Z/OOL..JJJZZ/LLLTTTSSZ#/IIIITSS###/###..#####"], ["Greenwich Cannon 7", "........S./IIII....SS/JJJ.....LS/OOJTZZLLL#/OOTT.ZZ###/###T.#####"], ["Greenwich Cannon 9", "OOJ......./OOJJJ..LLL/IIII...LSS/####.ZZSS#/####..ZZ##/###TTT####/####T#####/####.#####"], ["Greenwich Cannon 11", "I........./I..LL...../I...LJ...Z/ISSTLJOOZZ/SSTTJJOOZ#/###T######/###.######/##..######/###.######"], ["Greenwich Cannon 15", "I........./I......JJJ/I......OOJ/ISS....OO#/SS.....###/#####TTT##/######T###/###..#####"], ["Greenwich Cannon 19", "......LLOO/.......LOO/JJZ....LSS/JZZ....SS#/JZ.....###/#####TTT##/######T###/###..#####"], ["Greenwich Cannon 27", "OO......../OO.....LLL/ZZ.....LSS/JZZ....SS#/JJJ....###/#####TTT##/######T###/###..#####"], ["Greenwich Cannon 28", "OO......../OO.....JJZ/LS.....JZZ/LSS....JZ#/LLS....###/#####TTT##/######T###/###..#####"], ["H Cannon 1", ".........I/.......LLI/#......ZLI/#.....ZZLI/#.SS..ZOOJ/#SSTTT#OOJ/####T###JJ/#..#######/#..#######"], ["H Cannon 3", "S........#/SS....Z###/#S..LZZ###/#...LZ####/#T##LL####/#TT#######/#T.#######"], ["H Cannon 4", "#........#/##....####/##..######/#TTT######/##T#######"], ["H Cannon 7", ".........J/.......L.J/.......LJJ/#......LLI/#......OOI/#.SS...OOI/#SSZZTTT#I/####ZZT###/#..#######/#..#######"], ["H Cannon 8", ".........I/.........I/.........I/.........I/........LL/#......OOL/#......OOL/#.SS...JJJ/#SSZZTTT#J/####ZZT###/#..#######/#..#######"], ["Hachispin 1", "...S....../...SS....I/.TTTSLLL.I/ZZTOOLJJJI/.ZZOO...JI"], ["Hachispin 4", "..I.....LL/OOIZZ....L/OOI#ZZSSTL/JJI##SSTT#/J#######T#/J####...##"], ["Hachispin 9", "...S....../..TSS....I/..TTSLLL.I/ZZTOOLJJJI/.ZZOO...JI"], ["Hachispin 11", ".OO.....LL/.OOZZ....L/IJJ#ZZSSTL/IJ###SSTT#/IJ######T#/I####...##"], ["Hachispin 12", "..I......./.JI.....LL/.JIZZ....L/JJI#ZZSSTL/OO###SSTT#/OO######T#/.####...##"], ["Hachispin 37", "IZZ......./IJZZ....../IJJJ....../ISSOO...../SS#OOL..##/#####LTTT#/#####LLT##"], ["Hachispin 38", ".......Z../..SLLIZZ../OOSSLIZ.../OO#SLIJT##/#####IJTT#/#####JJT##"], ["Hachispin 39", "I........./I....ZZ.../IJ...SZZ../IJ.OOSS.../JJ#OOLST##/#####LTT.#/#####LLT##"], ["Hachispin 40", ".......SLL/IIII...SSL/OOZZ....SL/OO#ZZJJT##/#####J.TT#/#####J.T##"], ["Hachispin 41", "...LL...../IIIIL.JJ../OOZZL.J.../OO#ZZSJT##/#####SSTT#/#####.ST##"], ["Hachispin 42", "...I....../LLLIJJ..OO/LSSIJ...OO/SS#IJTZZ##/#####TTZZ#/#####T..##"], ["Hachispin 44", "I....JJT../I.ZOOJTT../IZZOOJLTSS/IZ..LLLSS."], ["Hachispin 47", "JJ.......I/J.....LOOI/JTZZLLLOOI/#TTZZ###SI/#T######SS/##..#####S"], ["Hachispin 62", "JJ......../J....SS.../JTZZSSIIII/#TTZZ###OO/#T######OO/##..#####."], ["Hachispin 75", "...S....../...SS....I/.TTTS.JJJI/ZZTOOLLLJI/.ZZOOL...I"], ["Hachispin 77", ".....J..../.....J...I/...SJJ...I/.OOSS....I/.OO#STZZ.I/LLL##TTZZ#/L####T####/.#####...#"], ["Hachispin 79", "...LL...OO/.JJZL#..OO/.JZZL#...#/IJZ###SST#/I####SSTT#/I#######T#/I#####...#"], ["Hachispin 80", "...ZJ...OO/.LZZJ#..OO/.LZJJ#...#/ILL###SST#/I####SSTT#/I#######T#/I#####...#"], ["Hachispin 82", ".........I/L........I/L..ZOO...I/LLZZOO...I/JJZ##TTT##/J#####TS##/J#####.SS#/######..S#"], ["Hachispin 89", "....L...../....L...../...SLL...J/...SS....J/IOO#STZZJJ/IOO##TTZZ#/I####T####/I#####...#"], ["Hachispin 91", "..SS....../ISSZ#...OO/ILZZ#...OO/ILZ###..J#/ILL##TTTJ#/######TJJ#"], ["Hachispin 92", "...SS.Z.../IJSS#ZZ.../IJJJ#Z..../IOO###TLL#/IOO##TT.L#/######T.L#"], ["Hajin Stacking 3", "OOJJJ...../OOZZJ...../LLLZZ...../LJJJ....../###JTIIII#/####TTSS##/####TSS###/#####...##"], ["Hajin Stacking 8", "LLLOO...../LZJOO...../ZZJJJ...../ZJJJ....../###JTIIII#/####TTSS##/####TSS###/#####...##"], ["Hajin Stacking 9", "JJZOO...../JZZOO...../JZLJJ...../LLLJ....../###JTIIII#/####TTSS##/####TSS###/#####...##"], ["Hajin Stacking 10", "IJJLL...../IJOOL...../IJOOL...../IJJJ....SS/###JTZZSS#/####TTZZ##/####T..###/#####...##"], ["Hajin Stacking 11", "ILOOJ...../ILOOJ...../ILLJJ...../IJJJ....SS/###JTZZSS#/####TTZZ##/####T..###/#####...##"], ["Hardtack Stacking 11", "I.......LL/IOOJ.....L/IOOJJJSSTL/I##ZZSSTT#/####ZZ##T#/####...###/#####.####"], ["Hardtack Stacking 12", "I.......S./IOOL..ZZSS/IOOLTTTZZS/I##LLTJJJ#/####..##J#/####...###/#####.####"], ["Hardtack Stacking 14", "I.Z...LLL./IZZ...LJJ./IZTTTSSJOO/I##TSS#JOO/####..###./####...###/#####.####"], ["Hardtack Stacking 15", "I.Z...JJJ./IZZ...LLJ./IZTTTSSLOO/I##TSS#LOO/####..###./####...###/#####.####"], ["Hardtack Stacking 16", "I.Z...OOL./IZZ...OOL./IZTTTSSJLL/I##TSS#JJJ/####..###./####...###/#####.####"], ["Hardtack Stacking 17", "I.Z...OOJ./IZZ...OOJ./IZTTTSSJJL/I##TSS#LLL/####..###./####...###/#####.####"], ["Hart 1", "JJSS....../JSSL....../JLLL....../#####....I/####TTTOOI/#####TZOOI/#####ZZ##I/#####Z..##"], ["Hart 10", "LLLJ....../LSSJ....../SSJJ....../#####....I/####TTTOOI/#####TZOOI/#####ZZ##I/#####Z..##"], ["Hart 30", "JJSS....../JSSL....../JLLL....../#####...../####TTTIOO/#####TZIOO/#####ZZI##/#####Z.I##"], ["Hart 38", "LLLJ....../LSSJ....../SSJJ....../#####...../####TTTIOO/#####TZIOO/#####ZZI##/#####Z.I##"], ["HeboMAI Spin 1", "....S...../....SSL..J/.Z...SL..J/ZZT.OOLLJJ/ZTTTOOIIII"], ["HeboMAI Spin 3", "....SZZ.OO/I...SSZZOO/I...#SLLJJ/I...###LJ#/I#TTT##LJ#/###T######"], ["HeboMAI Spin 4", ".........I/....SZZ..I/....SSZZLI/JJ..#SLLLI/J...###OO#/J#TTT##OO#/###T######"], ["HeboMAI Spin 5", "....SLL.OO/....SSLIOO/.Z..#SLIJJ/ZZ..###IJ#/Z#TTT##IJ#/###T######"], ["HeboMAI Spin 9", "....IIIISS/.....OOSSZ/JJ..#OOLZZ/J...###LZ#/J#TTT##LL#/###T######"], ["HeboMAI Spin 11", "OO..######/OO...#####/##T.######/#TTT######"], ["HeboMAI Spin 13", "IIII..ZZLL/OOJ...SZZL/OOJT##SS#L/#JJTT##S##/###T######/###.######/##...#####/###.######"], ["HeboMAI Spin 14", "...S....../...SS...../....S...../IJJ.ZZ...L/IJ..#ZZLLL/IJ..###OO#/I#TTT##OO#/###T######"], ["HeboMAI Spin 15", "...JJJI.../....SJI.../LLL.SSI.../LZ..#SI.../ZZ..###OO#/Z#TTT##OO#/###T######"], ["HeboMAI Spin 16", "....SSZJ../...SSZZJJJ/....#ZIIII/LLLT###OO#/L#.TT##OO#/###T######"], ["HeboMAI Spin 21", "....SZZ.../....SSZZ../JJ..#SIIII/J..T###OO#/J#.TT##OO#/###T######"], ["HeboMAI Spin 29", ".......JJJ/.......LSJ/I...ZZ.LSS/I...#ZZLLS/I...###OO#/I#TTT##OO#/###T######"], ["HeboMAI Spin 30", ".......SLL/.......SSL/I...ZZ.JSL/I...#ZZJJJ/I...###OO#/I#TTT##OO#/###T######"], ["HeboMAI Spin 38", "......JJJI/......LSJI/......LSSI/.Z..#.LLSI/ZZ..###OO#/Z#TTT##OO#/###T######"], ["HeboMAI Spin 39", "......LLLI/......LOOI/......SOOI/.Z..#.SSJI/ZZ..###SJ#/Z#TTT##JJ#/###T######"], ["HeboMAI Spin 48", "....S...../....SS..../.Z...SLOOJ/ZZT.LLLOOJ/ZTTTIIIIJJ"], ["HeboMAI Spin 50", "......S.../....ZZSSOO/JJ..#ZZSOO/J..T##IIII/J#.TT#####/###T######"], ["HeboMAI Spin 54", ".....Z..../....ZZ...I/....ZS...I/JJ..#SSOOI/J..T##SOOI/J#.TT#####/###T######"], ["HeboMAI Spin 56", ".....SS.../..ZZSSIJ../...ZZ#IJJJ/..####IOO#/...###IOO#/##T#######/#TT#######/##T#######"], ["Honey Cup 2", "IIII....../JJSS..OO../JSS...OOL#/J##TZZLLL#/###TTZZ###/###T######/####.#####"], ["Honey Cup 6", "IJJJ....../IOOJ..LS../IOO...LSS#/I##TZZLLS#/###TTZZ###/###T######/####.#####"], ["Honey Cup 7", "ILLL....../ILSS..JJ../ISS...JOO#/I##TZZJOO#/###TTZZ###/###T######/####.#####"], ["Honey Cup 9", "LL......../IL......../ILSS..JJ../ISS...JOO#/I##TZZJOO#/###TTZZ###/###T######/####.#####"], ["Honey Cup 10", ".........J/I........J/I.SS..OOJJ/ISS...OOL#/I##TZZLLL#/###TTZZ###/###T######/####.#####"], ["Honey Cup 11", ".......S../.......SS./IIII..JJS./LLL...JOO#/L##TZZJOO#/###TTZZ###/###T######/####.#####"], ["Honey Cup 12", "OO......../OO......I./JJSS..L.I./JSS...L.I#/J##TZZLLI#/###TTZZ###/###T######/####.#####"], ["Honey Cup 13", "........OO/I.......OO/I.SS..L.JJ/ISS...L.J#/I##TZZLLJ#/###TTZZ###/###T######/####.#####"], ["Honey Cup 14", "......I..L/JJSS..ILLL/JSS...IOO#/J##TZZIOO#/###TTZZ###/###T######/####.#####"], ["Honey Cup 15", "......OO../IIII..OOSS/LLL...JSS#/L##TZZJJJ#/###TTZZ###/###T######/####.#####"], ["Honey Cup 16", ".........I/.........I/.........I/JJSS..OO.I/JSS...OOL#/J##TZZLLL#/###TTZZ###/###T######/####.#####"], ["Honey Cup 17", ".........I/OO.......I/OO.......I/JJSS.....I/JSS.....L#/J##TZZLLL#/###TTZZ###/###T######/####.#####"], ["Honey Cup 21", "IIII....../####....../####..##../###TTT####/####T#####"], ["Hummingbird 1", ".........I/.........I/....OO.LLI/....OO..LI/ZZTTTSSJJJ/.ZZTSS..LJ"], ["Hummingbird 7", ".........I/.........I/....OO...I/....OO...I/ZZTTTSSJJJ/.ZZTSS...J"], ["Hummingbird 9", ".........I/.OO....LLI/.OO.....LI/ZZTTTSSJLI/.ZZTSS.JJJ"], ["Hummingbird 10", "J...Z...../JJJZZSS..#/IOOZSS...#/IOOL##T###/ILLL##TT##/I#####T.##"], ["Hummingbird 11", "..L.Z...../LLLZZSS..#/IJJZSS...#/IJOO##T###/IJOO##TT##/I#####T.##"], ["Hummingbird 12", ".....Z..../....ZZ..../.JJJZSS..#/IOOJSS...#/IOOL##T###/ILLL##TT##/I#####T.##"], ["Hummingbird 13", "S.....Z.../SSJJJZZ..#/ISLLJZ...#/IOOL##T###/IOOL##TT##/I#####T.##"], ["Hummingbird 14", "I...L...../IJLLLSS..#/IJJJSS...#/IZOO##T###/ZZOO##TT##/Z#####T.##"], ["Hummingbird 17", "I........./I..OO...../I.ZOO....L/IZZSS..LLL/#ZSS#...JJ/#######TJ#/######TTJ#/#######T##"], ["Hummingbird 18", "I........./IOO......./IOO.L...SS/IJLLL..SSZ/#JJJ#...ZZ/#######TZ#/######.TT#/#######T##"], ["Hummingbird 19", ".........Z/........ZZ/........ZI/OOJ......I/OOJLLLSS.I/#JJL#SS..I/#######..#/######TTT#/#######T##"], ["Hummingbird 20", "J........./JJJIOO..../SLLIOO..../SSLIZZ..../#SLI#ZZ.../#######..#/######TTT#/#######T##"], ["Hummingbird 22", "..I.Z...../OOIZZSS..#/OOIZSS...#/JJI###TLL#/J#####TTL#/J#####T.L#"], ["Hummingbird 23", "J...Z...../JJJZZSS..#/IOOZSS...#/IOO###TLL#/I#####TTL#/I#####T.L#"], ["Hummingbird 24", "..J......./..J.Z...../.JJZZSS..#/IOOZSS...#/IOO###TLL#/I#####TTL#/I#####T.L#"], ["Hummingbird 27", ".......OOJ/.......OOJ/..LL..ZZJJ/I..L...ZZ#/I##LSST###/I##SS.TT##/I#####T###"], ["Hummingbird 28", "...L....OO/.LLL..ZZOO/IJJJ...ZZ#/I##JSST###/I##SS.TT##/I#####T###"], ["Hummingbird 29", "........L./..OO....L./..OO..ZZLL/IJJJ...ZZ#/I##JSST###/I##SS.TT##/I#####T###"], ["Hummingbird 33", "OOJIIII###/OOJJJSS###/ZZ##SS####/#ZZ#TTT###/#####T####"], ["Hummingbird 34", "JIIIIOO###/JJJLLOO###/ZZ##LT####/#ZZ#LTT###/#####T####"], ["Hummingbird 55", "JJSSIOOLLL/JSS#IOOL##/J###IT####/####ITT###/#####T####"], ["Hummingbird 56", "ZZLL....SS/IZZLJOOSS#/I##LJOO###/I##JJTTT##/I#####T###"], ["Hummingbird 57", "ZZ....JJSS/IZZLOOJSS#/I##LOOJ###/I##LLTTT##/I#####T###"], ["Hummingbird 58", "ZZ..LLJJSS/IZZ..LJSS#/I##OOLJ###/I##OOTTT##/I#####T###"], ["Hummingbird 59", "ZZLL....SS/IZZLJ..SS#/I##LJ..###/I##JJTTT##/I#####T###"], ["Hummingbird 65", "ZZ......SS/IZZL...SS#/I##L...###/I##LLTTT##/I#####T###"], ["Hummingbird 71", "ZZ......SS/IZZ....SS#/I##OO..###/I##OOTTT##/I#####T###"], ["Hyper Fractal 4", ".......##./...J######/...J######/..JJ######/TTTJ######/LTJJ######/...J######/L.JJ######/...J######/L.JJ######"], ["Icebreaker 0", ".SS......Z/SSTTT...ZZ/OOJTIIIIZL/OOJJJ..LLL"], ["Icebreaker 2", ".........Z/........ZZ/IL......ZJ/IL.......J/ILLOO...JJ/I##OOSTTT#/#####SST##/#####.S###"], ["Icebreaker 4", "I.......OO/I.......OO/ILLL.....#/ILJJZ...##/##JZZ...##/##JZTTTSS#/#####TSS##/#####.####"], ["Icebreaker 5", "I.......OO/I.......OO/IJJJ.....#/ILLJZ...##/##LZZ...##/##LZTTTSS#/#####TSS##/#####.####"], ["Icebreaker 6", "I........./I........./IJJJ.....#/ILLJZ...##/##LZZ...##/##LZTTTSS#/#####TSS##/#####.####"], ["Icebreaker 7", "I........./I........./IJJJ.....#/ILLJZ.OO##/##LZZ.OO##/##LZTTTSS#/#####TSS##/#####.####"], ["Icebreaker 8", "I.....JJJ./IOOL....JZ/IOOL...TZZ/I##LLSTTZ#/#####SST##/#####.S###"], ["Icebreaker 10", ".Z.......I/ZZ.SS..OOI/ZJSSTTTOOI/#JJJLT###I/####L...##/####LL.###/#####.####"], ["Icebreaker 12", "...J....S./.ZIJJJ..SS/ZZIOO...LS/Z#IOO.LLL#/##I##..###/#####TTT##/######T###/#####.####"], ["Icebreaker 13", "I.......S./IOO.JJ..SS/IOOZJ...LS/I#ZZJ.LLL#/##Z##..###/#####TTT##/######T###/#####.####"], ["Icebreaker 14", "....OO..../I...OO..S./I...JJ..SS/I..ZJ...LS/I#ZZJ.LLL#/##Z##..###/#####TTT##/######T###/#####.####"], ["Icebreaker 15", "IIIISZZJJJ/LLL#SSZZ#J/L#####OO##/#####SOO##/#####T####/#####TT###/#####T####"], ["Icebreaker 16", "....J...../....J....I/..SJJ..OOI/ZZSSTTTOOI/#ZZSLT###I/####L...##/####LL.###/#####.####"], ["Icebreaker 18", "...IOO..S./...IOO..SS/JJZI#...LS/JZZI#.LLL#/JZ###..###/#####TTT##/######T###/#####.####"], ["Icebreaker 19", "I........./I..ZZ...S./I..JZZ..SS/I..J#...LS/OOJJ#.LLL#/OO###..###/#####TTT##/######T###/#####.####"], ["Icebreaker 20", "I..ZZ...S./I...ZZ..SS/IJOO#...LS/IJOO#.LLL#/JJ###..###/#####TTT##/######T###/#####.####"], ["Icebreaker 21", "....Z...../I..ZZ...../I..ZJ...../ISLLJJJ.../ISSL#...../OOSL#....#/OO###..###/#####TTT##/######T###/#####.####"], ["Icebreaker 22", "..SS....../ISSL....../ILLL....OO/IJJJ....OO/I##JZZTTT#/#####ZZT##/#####..###"], ["Icebreaker 23", "..SS....../JSSI....../JJJI....OO/LLLI....OO/L##IZZTTT#/#####ZZT##/#####..###"], ["Icebreaker 24", "..LL....../IJJL....../IJSL....OO/IJSS....OO/I##SZZTTT#/#####ZZT##/#####..###"], ["Icebreaker 26", "L........./LIIII...../LL##....OO/####TJJJOO/####TTZJ##/####TZZ.##/#####Z.###"], ["Icebreaker 27", "..J......./OOJJJ...../OO##....../####TZZ.../####TTZZ##/####TLLL##/#####L.###"], ["Icebreaker 28", "...OO...../...OO...../..##....../####TZZ.../####TTZZ##/####TLLL##/#####L.###"], ["Icebreaker 29", ".......J../.......JJJ/..##....OO/####LLLTOO/####LSTT##/####.SST##/#####.S###"], ["Icebreaker 30", ".........L/.......LLL/..##....OO/####.SSTOO/####SSTT##/####JJJT##/#####.J###"], ["Icebreaker 31", ".........I/.......LLI/..##....LI/####.SSTLI/####SSTT##/####JJJT##/#####.J###"], ["Icebreaker 32", ".........I/OO.....LLI/OO##....LI/####.SSTLI/####SSTT##/####JJJT##/#####.J###"], ["Illumination SD 3", ".........I/.ZL......I/ZZL...S..I/ZJLL..SS#I/#JJJTTTS##/###OOT####/###OO.####"], ["Illumination SD 4", ".........I/.ZJ......I/ZZJ...S..I/ZJJL..SS#I/#LLLTTTS##/###OOT####/###OO.####"], ["Illumination SD 6", ".......JJJ/.ZOO....IJ/ZZOO..LLI#/Z##STTTLI#/###SST#LI#/####S.####/#####.####"], ["Illumination SD 8", ".......LS./I..JJ..LSS/IOOJ...LLS/IOOJTZZ###/I###TTZZ##/####T.####/#####.####/#####.####"], ["Illumination SD 10", ".ZSLL.I.../ZZSSL.IJJJ/ZOOSL.I##J/#OO##.I###/####TTT###/#####T####/#####.####/#####.####"], ["Illumination SD 16", ".......IOO/.Z..L..IOO/ZZLLL..IJ#/Z##STTTIJ#/###SST#JJ#/####S.####/#####.####"], ["Illumination SD 22", "......OO../I.SS..OO.L/ISSJ...LLL/IZZJJJT###/I#ZZ#TT###/#####.T###/#####.####/#####.####"], ["Illumination SD 23", "......LLL./I.SS..LOO./ISSJ...OO./IZZJJJT###/I#ZZ#TT###/#####.T###/#####.####/#####.####"], ["Illumination SD 27", "........L./TTT.....L./ITZS...JLL/IZZSS..JJJ/IZOOS..###/I#OO#..###/#####..###/#####.####/#####.####"], ["Illumination SD 29", "......OO../J.....OOLL/JJJSTTTZ#L/###SSTZZ#L/####S.Z###/#####.I###/#####.I###/#####.I###/#####.I###/#####.####/#####.####"], ["Illumination SD 30", "........OO/.ZZ.....OO/.JZZ....LL/.JJJ....#L/###TTTSS#L/####TSS###/#####.I###/#####.I###/#####.I###/#####.I###/#####.####/#####.####"], ["Illumination SD 39", ".........I/...L.....I/...L.....I/.ZJLL....I/ZZJJJ....#/Z##STTTOO#/###SST#OO#/####S.####/#####.####"], ["Illumination SD 40", ".........I/...J.....I/...J.....I/.ZJJL....I/ZZLLL....#/Z##STTTOO#/###SST#OO#/####S.####/#####.####"], ["Illumination SD 42", "...S....JJ/I..SS...J#/IOO#S...J#/IOO#ZZTTT#/I####ZZTL#/#####.LLL#/#####.####/#####.####"], ["Illumination SD 44", "....J...LL/..I.J...ZL/S.IJJ..ZZL/SSI#TTTZ##/#SI##TOO##/#####.OO##/#####.####/#####.####/#####.####"], ["Imaginary Spin 0", "...OO...../..TOO....I/..TTSS...I/ZZTSSLJJJI/.ZZLLL..JI"], ["Imaginary Spin 3", "...OO...S./...OOL.TSS/IJJ##L.TTS/IJ###LLTZ#/IJ####.ZZ#/I#####.Z##"], ["Infinite TST 1", "....######/.Z..######/ZZ..######/Z...######/ITLL######/ITTL######/ITSL######/I.SS######/L..S######/L.ZZ######/LL.ZZ#####"], ["Infinite TST 3", "....######/.Z..######/ZZ..######/Z...######/ITSS######/LTTS######/LTZZ######/LL.ZZ#####"], ["Infinite TST 6", "..LL######/...L######/JJTL######/JTTI######/JZTI######/ZZ.I######/Z..I######/LL.ZZ#####"], ["Infinite TST 8", "..LL######/...L######/ZZTI######/ZTTI######/LLTZZ#####"], ["Inno Cannon 0", "S........./SS......../IS......../ITTT...L../IJTZZLLLOO/IJJJZZ..OO"], ["Inno Cannon 1", "OOJ......./OOJ......./#JJZ.....I/##ZZ...LLI/##ZTTTSSLI/####TSS#LI/######..##"], ["Inno Cannon 4", "S........./SS......../#SJJ.....L/##J....LLL/##JZZTTTOO/####ZZT#OO/######..##"], ["Inno Cannon 12", "JJ......../JOO......I/JOO.Z....I/###ZZ..S.I/###ZL..SSI/####LTTTS#/####LLT###/######..##"], ["Inno Cannon 13", ".........I/OO.Z.....I/OOZZ.....I/##ZJJ....I/###JTTTLL#/###J#TSSL#/#####SS#L#/#####..###/######..##"], ["Inno Cannon 78", ".........I/...Z.....I/..ZZ.....I/##ZJJ....I/###JTTTLL#/###J#TSSL#/#####SS#L#/#####..###/######..##"], ["Inno Cannon 87", "........OO/##.JJ...OO/###JTTTLL#/###J#TSSL#/#####SS#L#/#####ZZ###/######ZZ##"], ["Iwamispin 1", "ZZ...S..../JZZ..SS.../JJJTTTSLOO/IIIITLLLOO"], ["Iwamispin 6", ".Z....J.../ZZ....JJJI/ZTTTSSLLLI/##TSS#LOOI/###..##OOI"], ["Iwamispin 9", "IJJ......./IJ....S.../IJTZZ.SSOO/I#TTZZ#SOO/##TLLL####/###L.#####"], ["Iwamispin 13", ".....LLI../.Z....LI../ZZ.SSTLIOO/Z#SSTT#IOO/##JJJT####/###.J#####"], ["Iwamispin 17", "IJJ......./IJ....LL../IJZZTTTLOO/I#SZZT#LOO/##SS..####/###S.#####"], ["Iwamispin 21", ".....LLI../JJ....LI../JTTTSSLIOO/J#TSSZ#IOO/##..ZZ####/###.Z#####"], ["Iwamispin 25", "JJ.....S../J......SSI/JZZLLTTTSI/##ZZL#TOOI/###.L##OOI"], ["Iwamispin 37", "........S./........SS/.....IIIIS/.....LLOOJ/......LOOJ/##.TZZL#JJ/#..TTZZ###/###T######"], ["Iwamispin 41", "I........./I.Z......./IZZ..LL.../IZSTTTLJJJ/##SST#LOOJ/###S.##OO."], ["Iwamispin 47", "I........./I.Z......./IZZ..LL.../IZSTTTLOOJ/##SST#LOOJ/###S.##.JJ"], ["Iwamispin 51", "I........./I....L..../ISZZ.L..../ISSZZLL..J/##SOO#TTTJ/###OO##TJJ"], ["Iwamispin 54", "JJ.....I../J....LLIOO/JZZTTTLIOO/##ZZT#LISS/###..##SS."], ["Iwamispin 56", ".........I/OO..LLJJ.I/OO...LJZZI/##SSTLJ#ZZ/#SSTT#####/###.T####I"], ["Iwossoleo 1", "......SS../.....SSZL./I.....ZZL./IOOJJ.Z#LL/IOOJ..####/I##JTTTZ##/#####TZZ##/#####.Z###"], ["Iwossoleo 6", "........L./........L./......ZSLL/.....ZZSSI/OOJ..Z##SI/OOJ..####I/#JJ...###I/#####T####/####TT####/#####T####"], ["Iwossoleo 7", ".......OOI/......SOOI/......SS#I/JJZ....S#I/JZZ...####/JZTTT#####/###TL#####/###.L#####/###.LL####"], ["Iwossoleo 11", "........OO/I...J...OO/IL..JJJ###/ILTTTZ####/ILLTZZ####/###.ZSS###/###.SS####/###.######/###.######"], ["KSD 1", ".JJT....../.JTTT...../.J.ZZ...SS/OO..ZZ.SSL/OO.IIIILLL"], ["KSD 2", ".JJ......./.J......../.JTZZ...SS/OOTTZZ.SSL/OOTIIIILLL"], ["KSD 4", "I.......ZJ/I##SS..ZZJ/I#SS...ZJJ/I####TTT##/######T###"], ["KSD 5", "I.......OO/I##SS..JOO/I#SS...JJJ/I####TTT##/######T###"], ["KSD 7", "I....J..../I##SSJ..../I#SSJJT.../I####TT.##/######T###"], ["KSD 9", "S..Z....../SSZZ....../ISZJ....LL/I##J...OOL/I#JJ...OOL/I####TTT##/######T###"], ["KSD 13", ".LOO....../.LOO....../ILLJ....S./I##J....SS/I#JJZZTTTS/I####ZZT##/######.###"], ["KSD 16", "LLL......./LOO......./IOOJ....S./I##J....SS/I#JJZZTTTS/I####ZZT##/######.###"], ["KSD 19", "........LL/.OO......L/IOOJ....SL/I##J....SS/I#JJZZTTTS/I####ZZT##/######.###"], ["KSD 21", ".OO......./SOOZ.....I/SSZZ.....I/#SZ#..LL.I/####...L.I/####JJTL##/####JTT###/####J.T###"], ["KSD 37", "........S./I.......SS/IOOZZ....S/IOOJZZ..##/I##JJJTTT#/####LLLT##/####L...##/######.###"], ["KSD 38", "I........./I........J/I........J/IZS.....JJ/ZZSSOO..##/Z##SOOTTT#/####LLLT##/####L...##/######.###"], ["KSD 39", "I........./I........./I.......OO/IZS..J..OO/ZZSS.J..##/Z##SJJTTT#/####LLLT##/####L...##/######.###"], ["KSD 40", "..I......./..IS....OO/.ZISS...OO/ZZIJS...##/Z##JJJTTT#/####LLLT##/####L...##/######.###"], ["KSD 41", "OOS.....Z./OOSS...ZZI/###S...ZLI/###TTTLLLI/####TJJJ#I/####...J##/######.###"], ["KSD 42", ".........Z/OOS.....ZZ/OOSS....ZI/###S....LI/###TTTLLLI/####TJJJ#I/####...J##/######.###"], ["KSD 43", "........S./.....Z..SS/####ZZ..#S/####ZTTT##/######T###"], ["KSD 44", "........LL/.....Z...L/####ZZ..#L/####ZTTT##/######T###"], ["KSD 47", "......SS../.....SS.../#####LLTLL/#####ZLTTL/####ZZLT#L"], ["KSD 48", ".......Z../......ZZ../......Z.../#####LLTLL/#####ZLTTL/####ZZLT#L"], ["KSD 51", "......OO../......OO../######I.../######ITLL/#####ZITTL/####ZZIT#L"], ["KSD 52", ".....J..../.....JJJ../######I.../######ITLL/#####ZITTL/####ZZIT#L"], ["KSD 53", "......L.../......L.../......LL../######I.../######ITLL/#####ZITTL/####ZZIT#L"], ["KSD 56", ".......S.I/#####..SSI/#####...SI/####LLLTSI/####LZTTSS/####ZZ.T#S"], ["KSD 58", "..Z......./.ZZ..LL.../IZ....L.OO/I##SSTLJOO/I#SSTT#JJJ/I#.##T####/##..######/##.#######"], ["KSD 59", "..Z......./.ZZ..LL.../IZ....LJJ./I##SSTLJOO/I#SSTT#JOO/I#.##T####/##..######/##.#######"], ["KSD 61", "..#......./.##..##.../##....###./##T#######/##TT######/##T#######"], ["KSD 64", ".OO....JJZ/IOO....JZZ/I##....JZL/I#.....LLL/I#T#######/##TT######/##T#######"], ["KSD 65", ".OO....LLL/IOO....LZJ/I##....ZZJ/I#.....ZJJ/I#T#######/##TT######/##T#######"], ["KSD 69", "ZZ.....LLL/IZZ....LOO/I##SS..JOO/I#SS..TJJJ/I####.TT##/######T###"], ["KSD 70", "........Z./.....LLZZ./I.....LZOO/I##SS.LJOO/I#SS..TJJJ/I####.TT##/######T###"], ["KSD 71", "..J.....Z./..J....ZZ./IJJ....ZLL/I##SS..OOL/I#SS..TOOL/I####.TT##/######T###"], ["KSD 72", ".OO....ZL./IOO...ZZL./I##SS.ZJLL/I#SS..TJJJ/I####.TT##/######T###"], ["KSD 73", "..Z......./.ZZ....JJJ/IZ.....OOJ/I##SS..OOL/I#SS..TLLL/I####.TT##/######T###"], ["KSD 74", "..Z......./.ZZ.L...../IZLLL...../I##SS..JOO/I#SSTTTJOO/I####TJJ##/######.###"], ["Kanagawa Stacking 7", ".#......../##......../###......./####....../###.....##/###.######/###....###/###.T#####/###TT#####/####T#####/#####.####"], ["Kanagawa Stacking 9", ".#......../##......../###......./####....../###.....##/###T######/###TT..###/###T######/#####.####"], ["Kanagawa Stacking 12", "OO......S./OOJJ....SS/##J....ZZS/##J.IIIIZZ/###....###/###..T####/#####TT###/##LLLT####/##L..#####/####.#####/#####.####"], ["Kanagawa Stacking 14", "##......#./####....##/###....###/###.######/###....###/###.T#####/###TT#####/####T#####/#####.####"], ["Kanagawa Stacking 16", "##......#./####....##/###....###/###T######/###TT..###/###T######/#####.####"], ["Keyor PC 1", "........S./I.......SS/I...L.TTTS/IJLLLZZTOO/IJJJ..ZZOO"], ["Keyor PC 7", ".........I/......ZZ.I/OOJ...SZZI/OOJ...SS#I/#JJLTTTS##/#LLL#T####/####..####"], ["Keyor PC 17", ".......JJJ/.....ZZLLJ/OOSTTTZZL#/OOSSTI##L#/###S.I####/###..I####/####.I####"], ["Keyor PC 22", "......L.../....LLL###/.....#####/####T#####/###TT#####/####T#####"], ["Keyor PC 23", "........I./......SSI./.....SSZI./JJ..OOZZI./J...OOZ###/J....#####/####T#####/###TT#####/####T#####"], ["Keyor PC 24", "........I./......OOI./.....ZOOI./JJ..ZZSSI./J...ZSS###/J....#####/####T#####/###TT#####/####T#####"], ["Keyor PC 31", ".......LL./.......JL./...SS..JL./..SSOOJJ#I/..ZZOO###I/...ZZ####I/##T######I/#TT#######/#.T#######"], ["Keyor PC 33", ".......##./.......##./...##..##./..########/..########/TTT#######/#T########"], ["Koispin 1", "I.Z.....OO/IZZ....SOO/IZ###..SS#/I####TTTS#/######T###"], ["Koispin 4", ".......OOJ/I.....ZOOJ/ILLL.ZZSJJ/IL###Z.SS#/I####TTTS#/######T###"], ["Koispin 7", "I........./I......S../I.###..SS#/I####TTTS#/######T###"], ["Koispin 20", "JJJ......./ZZJ......./IZZ.....OO/ILLL...SOO/IL###..SS#/I####TTTS#/######T###"], ["Last 0", "S........./SS.......I/LS..J.Z..I/LTTTJZZOOI/LLTJJZ.OOI"], ["Last 2", "S......OO./SSI....OOZ/#SIJJ..LZZ/##IJTTTLZ#/##IJ#T#LL#/######.###"], ["Last 12", ".OO......I/SOOZ....LI/SSZZ..LLLI/#SZJ...##I/###JJJT###/#####TT###/######T###"], ["Last 13", ".SS......I/SSOO....LI/ZZOO..LLLI/#ZZJ...##I/###JJJT###/#####TT###/######T###"], ["Last 14", ".ZS......I/ZZSS....LI/ZOOS..LLLI/#OOJ...##I/###JJJT###/#####TT###/######T###"], ["Last 15", ".ZZ......I/OOZZ....LI/OOSS..LLLI/#SSJ...##I/###JJJT###/#####TT###/######T###"], ["Last 21", "I........./IJ.....SSZ/IJJJ..SSZZ/I##TTTOOZ#/####TLOO##/####.L####/####.LL###"], ["Last 22", "I........./IJ.....ZOO/IJJJ..ZZOO/I##TTTZSS#/####TLSS##/####.L####/####.LL###"], ["Last 26", "I........./IOO..S...Z/IOO..SSJZZ/I##TTTSJZ#/####TLJJ##/####.L####/####.LL###"], ["Last 31", ".........Z/S.......ZZ/SSI.....ZL/#SIJJ..LLL/##IJTTTOO#/##IJ#T#OO#/######.###"], ["Last 43", "I........./I.S......Z/I.SS....ZZ/IOOS..LLZ#/#OOJ...L##/###JJJTL##/#####TT###/######T###"], ["Last 45", "........S./.IOO....SS/#IOO..JJZS/#I#TTTJZZ#/#I##TLJZ##/####.L####/####.LL###"], ["Last 46", ".........J/.IOO...Z.J/#IOO..ZZJJ/#I#TTTZSS#/#I##TLSS##/####.L####/####.LL###"], ["Last 47", "...J....../.I.J...SSZ/#IJJ..SSZZ/#I#TTTOOZ#/#I##TLOO##/####.L####/####.LL###"], ["Last 48", "...J....../.I.J...ZOO/#IJJ..ZZOO/#I#TTTZSS#/#I##TLSS##/####.L####/####.LL###"], ["Last 49", "ZZ......../SZZ......./SSI......L/#SIJJ..LLL/##IJTTTOO#/##IJ#T#OO#/######.###"], ["Last 58", "J.......SS/JJJ....SSZ/#IIII..LZZ/##OOTTTLZ#/##OO#T#LL#/######.###"], ["Last 68", "I........./I........./ILOO..SZZ./ILOO..SSZZ/#LLJ...S##/###JJJT###/#####TT###/######T###"], ["Last 71", ".........I/.........I/.....SZZ.I/#OO..SSZZI/#OOTTTSJJJ/####TL###J/####.L####/####.LL###"], ["Last 73", "J........./JJJ....S.I/#OO..ZZSSI/#OOTTTZZSI/####TL###I/####.L####/####.LL###"], ["Last 75", ".I.....LLL/.I.Z..SLOO/.IZZ..SSOO/#IZJ...S##/###JJJT###/#####TT###/######T###"], ["Last 77", "S........./SS.....ZOO/ISJJ..ZZOO/I#JTTTZ###/I#J#TL####/I###.L####/####.LL###"], ["Last 78", "........LL/S........L/SSI....ZZL/#SIJJ...ZZ/##IJTTTOO#/##IJ#T#OO#/######.###"], ["Last 84", "S........./SSI....ZZ./#SIJJ...ZZ/##IJTTTOO#/##IJ#T#OO#/######.###"], ["Last 90", "...J.....I/S..J.....I/SSJJZ....I/#SLZZ....I/##LZTTTOO#/##LL#T#OO#/######.###"], ["Last 93", ".........I/S...LLL..I/SS..L....I/#SJJZT...I/##JZZTTOO#/##JZ#T#OO#/######.###"], ["Last 97", "#........./###......#/#####..###/####TTT###/#####T####/######.###"], ["Last 99", "S........./SSJ......Z/#SJJJ..LZZ/##OOTTTLZ#/##OO#T#LL#/######.###"], ["Last 103", ".........I/..OO....II/ZZOO..LLII/#ZZJ...LII/###JJJTLI#/#####TT###/######T###"], ["Last 104", ".........I/S..Z....II/SSZZ..LLII/#SZJ...LII/###JJJTLI#/#####TT###/######T###"], ["Last 105", "S........./SSI......L/#SIJJ..LLL/##IJTTTOO#/##IJ#T#OO#/######.###"], ["Last 112", "J........./JJJ......Z/#IIII..LZZ/##OOTTTLZ#/##OO#T#LL#/######.###"], ["Last 119", "ZZLLJJ..../#ZZLJTTTSS/###LJ#TSS#"], ["Last 120", "ZZIIIIT.../#ZZOOTT.SS/###OO#TSS#"], ["Last 121", "S........./SSI......Z/#SIJJ..LZZ/##IJTTTLZ#/##IJ#T#LL#/######.###"], ["Last 132", "IIII....OO/#ZZTTTSSOO/##ZZTSS###/####..####/####.#####/####.#####"], ["Last 133", "IIIIIIIIOO/#ZZTTTSSOO/##ZZTSS###/####JJ####/####J#####/####J#####"], ["Last 134", "IIIIILLLOO/#ZZTTTSSOO/##ZZTSS###/####IL####/####I#####/####I#####"], ["LaundrySpin 1", "........S./I.......SS/IJJLLLTTTS/IJ.L.ZZTOO/IJ....ZZOO"], ["LaundrySpin 4", ".........I/........ZI/OO....LZZI/OOSS..LZ#I/#SSTTTLL##/##J#T#####/##JJJ.####"], ["LaundrySpin 28", ".........I/.........I/......LLLI/......LOOI/.SS..ZZOO#/SSJ...ZZ##/##JJJT####/####TT####/#####T####"], ["LaundrySpin 31", ".......LLL/.......LSS/ZZ....JSS#/IZZ...JJJ#/IOO...####/IOO...####/I##.T#####/###TTT####"], ["LaundrySpin 32", ".......JJJ/.......SSJ/ZZ....SSL#/IZZ...LLL#/IOO...####/IOO...####/I##.T#####/###TTT####"], ["LaundrySpin 47", "...Z..I.../OOZZ..I.../OOZ...I###/JJJTLLI###/##JTTL####/###TSL####/###.SS####/###..S####/###.######"], ["LaundrySpin 58", ".......LLL/S......LJJ/SS....OOJ#/ISZ...OOJ#/IZZ...####/IZ....####/I##.T#####/###TTT####"], ["LaundrySpin 59", ".......JJJ/S......LLJ/SS....OOL#/ISZ...OOL#/IZZ...####/IZ....####/I##.T#####/###TTT####"], ["LaundrySpin 84", "........L./JJ....OOL./J....SOOLL/J....SS###/#ZZTTTS###/##ZZTI####/###..I####/###..I####/##...I####/###.######"], ["LaundrySpin 86", "L....S..ZI/L....SSZZI/LL..OOSZ#I/##..OO###I/#J...#####/#JJJ.#####/###..#####/###..#####/##TTT#####/###T######"], ["LaundrySpin 88", "JJ....ZSLL/JI...ZZSSL/JI...ZOOSL/#I...#OO##/#I...#####/##..######/##..######/##...#####/####T#####/###TT#####/###.T#####"], ["LaundrySpin 89", "JJ....ZZLL/JI...OOZZL/JI...OOSSL/#I...#SS##/#I...#####/##..######/##..######/##...#####/####T#####/###TT#####/###.T#####"], ["LaundrySpin 90", "JJ....OOLL/JI...SOOZL/JI...SSZZL/#I...#SZ##/#I...#####/##..######/##..######/##...#####/####T#####/###TT#####/###.T#####"], ["LaundrySpin 91", "JJ....SSLL/JI...SSOOL/JI...ZZOOL/#I...#ZZ##/#I...#####/##..######/##..######/##...#####/####T#####/###TT#####/###.T#####"], ["LaundrySpin 95", ".........I/.........I/.........I/LOO..S..ZI/LOO..SSZZ#/LLJ...SZ##/##JJJT####/####TT####/#####T####"], ["LaundrySpin 98", ".......IOO/.......IOO/LS.....IJ#/LSS....IJ#/LLS..ZZJJ#/###..#ZZ##/###.T#####/###TTT####"], ["LaundrySpin 108", ".......JJZ/I......JZZ/I......JZ#/IOO...LLL#/IOO...LSS#/###..#SS##/###.T#####/###TTT####"], ["LaundrySpin 119", "........LL/.........L/.........L/.........I/.........I/.........I/.......OOI/.SS..ZZOO#/SSJ...ZZ##/##JJJT####/####TT####/#####T####"], ["LaundrySpin 124", ".........I/.........I/.........I/.........I/........LL/.........L/.......OOL/.SS..ZZOO#/SSJ...ZZ##/##JJJT####/####TT####/#####T####"], ["LaundrySpin 130", "I........./I.....ZZLL/I......ZZL/I.SS..OO#L/#SSTTTOO##/##J#T#####/##JJJ.####"], ["LaundrySpin 133", ".J.......I/.J.....LLI/JJ....OOLI/#.....OOLI/#TZZ..####/#TTZZSS###/#T##SS####/#####.####"], ["LaundrySpin 137", "........OO/.......ZOO/JJ...LZZSS/J#...LZSS#/J#...LL###/##....####/#IIIIT####/####TT####/#####T####"], ["LaundrySpin 150", ".........I/.........I/.....J.LLI/.Z...JJJLI/ZZ....OOL#/ZTTTSSOO##/##TSS.####/####..####/#####.####"], ["LaundrySpin 154", ".......OOI/.......OOI/.......LLI/.Z.....JLI/ZZ.....JL#/ZTTTSSJJ##/##TSS.####/####..####/#####.####"], ["LaundrySpin 158", ".....LLL../.....LOOI./......OOI./.Z.....JI./ZZ.....JI#/ZTTTSSJJ##/##TSS.####/####..####/#####.####"], ["Levitation 2", "..Z......./.ZZT...OOI/.ZTT.SSOOI/LLLTSSJJJI/L.......JI"], ["Levitation 11", "......S.../OO...TSS.I/OOZZ.TTS.I/LLLZZTJJJI/L.......JI"], ["Levitation 27", "....######/....######/JJ..######/J...######/JL..######/#LTTT#####/#LLTIIII##"], ["Levitation 28", "..OO######/..OO######/...I######/JJTI######/JTTI######/JLTI######"], ["Lime Stacking 2", "........OO/......LLOO/JJ.....LII/J....SSLII/JTZZSS##II/#TTZZ###II/#T########/##.#######"], ["Lime Stacking 5", "OO......../OO....LL../JJ.....LII/J....SSLII/JTZZSS##II/#TTZZ###II/#T########/##.#######"], ["Lime Stacking 8", "LL.....I../IL.....I.J/IL.....I.J/I....SSIJJ/ITZZSS##OO/#TTZZ###OO/#T########/##.#######"], ["Loyal TD 3", "JJ..LLLS../J...L##SSI/JTZZ####SI/#TTZZ####I/#T#######I/##.#######"], ["Loyal TD 5", "JIIIIOOLLL/JJJSSOOLOO/##SS####OO/#TTT######/##T#######"], ["Loyal TD 9", "....LLL.../....LOO.../JJ...OOS../J....##SSI/JTZZ####SI/#TTZZ####I/#T#######I/##.#######"], ["MD-PC 2", "OO......../OOLLL...../##L......J/###IT....J/###ITTZZJJ/###ITSSZZ#/###ISS####/######.###"], ["MD-PC 11", "........ZI/...SST.ZZI/##SSTT.ZLI/#####TLLLI/###JJJ.OO#/#####J.OO#/######.###"], ["MD-PC 12", "........ZI/...SS..ZZI/##SSTTTZLI/#####TLLLI/###JJJ.OO#/#####J.OO#/######.###"], ["MD-PC 13", "OO......../OO.LLL..../##.L.....J/###IT....J/###ITTZZJJ/###ITSSZZ#/###ISS####/######.###"], ["MD-PC 20", ".......ZZ./...L...JZZ/..IL...JJJ/##ILLTTTOO/##I###TSOO/##I#...SS#/#####...S#/######.###"], ["MDF 6", "IIII####OO/##TTT###OO/###T######"], ["MDF 7", "JJJT####OO/##JTT###OO/###T######"], ["MDF 8", "S......OO./SS..ZZ.OOI/JSTTTZZLLI/JJJT####LI/##...###LI/###.######"], ["MDF 9", ".........I/S......L.I/SS..ZZ.L.I/JSTTTZZLLI/JJJT####OO/##...###OO/###.######"], ["MDF 10", ".......I../S......IL./SS..ZZ.IL./JSTTTZZILL/JJJT####OO/##...###OO/###.######"], ["MDF 11", ".....Z..../S...ZZ..../SS..ZOO..I/JSTTTOOLLI/JJJT####LI/##...###LI/###.######"], ["MDF 12", "....OO..../S...OO..../SS..ZZ...I/JSTTTZZLLI/JJJT####LI/##...###LI/###.######"], ["MDF 13", ".......OO./JJ..ZZ.OOI/JSTTTZZLLI/JSST####LI/##S..###LI/###.######"], ["MDF 15", "L........./LZZ......./LLZZ..I.S./OOJJ..I.SS/OOJ...I##S/##JT##I###/###TT#####/###T######"], ["MDF 16", ".......I../.......IL./JJ..ZZ.IL./JSTTTZZILL/JSST####OO/##S..###OO/###.######"], ["MDF 18", "......ZZ../JJOO..IZZ./JSOO..I#LL/JSS...I##L/##ST##I##L/###TT#####/###T######"], ["MDF 19", "......LL../.......LI./.......LI#/#......#I#/##..##.#I#/##TTT#####/###T######"], ["MDF 22", "...#..##../##.#...##./######T###/#####TT###/######T###"], ["MDF 23", "........I./......LLI./.......LI./.......LI./#......##./##..##.###/##TTT#####/###T######"], ["MDF 26", ".S......#./.SS#..###I/##S#...##I/######T##I/#####TT##I/######T###"], ["MDF 27", "........L./......LLLI/J......OOI/JJJ.SSTOOI/#ZZSSTT##I/##ZZ##T###/##...#####/###.######"], ["MDF 29", "S.......#./SS..ZZ####/#STTTZZ###/###T######/##...#####/###.######"], ["MDPC 2", "........S./I.......SS/IJJ.ZZTTTS/IJLLLZZTOO/IJL.....OO"], ["MDPC 20", ".ZS....LLI/ZZSS..JJLI/ZOOS..J#LI/#OO...J##I/###.######/###..#####/##TTT#####/###T######/###.######"], ["MDPC 34", "I.......LL/I.SSZ..OOL/ISSZZ..OOL/I##Z...###/####..####/####..####/###...####/###T######/###TT#####/###T######"], ["MDPC 37", "...I....../...I....../...I....../.SSI..LLOO/SSZJ...LOO/#ZZJJJ.L##/#Z###..###/#####..###/####TTT###/#####T####/#####.####/#####.####"], ["MDPC 40", "...I...S../...I...SS./...I....S./...I..LLOO/..ZJ...LOO/#ZZJJJ.L##/#Z###..###/#####..###/####TTT###/#####T####/#####.####/#####.####"], ["MDPC 42", "..J......./..JJJ...../I..#...SLL/IOO#...SSL/IOO#....SL/I###..####/####...###/######T###/#####TT###/#####.T###/#####.####/#####.####"], ["MDPC 45", ".......J../.......JJJ/I..#...SLL/IOO#...SSL/IOO#....SL/I###..####/####...###/######T###/#####TT###/#####.T###/#####.####/#####.####"], ["MDPC 53", ".OO....LLI/SOOZ..JJLI/SSZZ..J#LI/#SZ...J##I/###.######/###..#####/##TTT#####/###T######/###.######"], ["MDPC 54", "I.......LL/I.SSZ..OOL/ISSZZ..OOL/I##Z...###/####J.####/####J.####/###JJ.####/###T######/###TT#####/###T######"], ["MDPC 56", "..J......./..JJJ...../I..#...SLL/IOO#.ZZSSL/IOO#..ZZSL/I###..####/####...###/######T###/#####TT###/#####.T###/#####.####/#####.####"], ["MDPC 58", "........S./I......TSS/IJJ.ZZ.TTS/IJLLLZZTOO/IJL.....OO"], ["MDPC 60", ".......L../.OO....L.I/SOOZ..JLLI/SSZZ..JJJI/#SZ...###I/###.######/###..#####/##TTT#####/###T######/###.######"], ["MDPC 61", "IL....OO../IL...SOO.Z/ILL..SS#ZZ/I##...S#Z#/####.J####/####.J####/###.JJ####/###T######/###TT#####/###T######"], ["MKO Stacking 10", "OO..JIIIIZ/OO..JJJLZZ/#TTTSS#LZ#/##TSS##LL#/##...#####/###.######"], ["MKO Stacking 15", "OO....IIII/OO....LLJJ/#TTTSS#LJ#/##TSS##LJ#/##...#####/###.######"], ["MKO Stacking 20", ".S......../#SS...#..#/##S..##..#/##TTT#####/###T######"], ["MKO Stacking 22", "J........./JJJ......./LLL......./LSTTTZIIII/#SSTZZ#OO#/##S.Z##OO#"], ["MKO Stacking 23", "I........./IOO......./IOO......./ISTTTZLLJJ/#SSTZZ#LJ#/##S.Z##LJ#"], ["Magic TD 3", "....OO..../....OO..../JJ..ZZ.IS./J...LZZISS/JTLLL##I#S/#TT####I##/#T########/##.#######"], ["Magic TD 5", ".....Z..../....ZZ..../JJ..ZOOIS./J...LOOISS/JTLLL##I#S/#TT####I##/#T########/##.#######"], ["Magic TD 7", "OO......../OO......../JJ..ZZ.IS./J...LZZISS/JTLLL##I#S/#TT####I##/#T########/##.#######"], ["Magic TD 9", ".......OO./.......OO./JJ..ZZ.IS./J...LZZISS/JTLLL##I#S/#TT####I##/#T########/##.#######"], ["Mainspring Tower 10", "LLL......./L#OO....SS/##OOZ..SS#/###ZZ..###/###Z....##/###I....##/###IJJ..##/###IJ#..##/###IJ...##/#####T####/#####TT###/#####T####"], ["Mainspring Tower 12", "LS.......I/LSS......I/LLSOO...ZI/###OO..ZZI/####...Z##/#####..###/#####..###/####J...##/####JJJ.##/######..##/######T.##/#####TTT##"], ["Manhole Stacking 1", ".....LL..I/JJ..OOLS.I/J...OOLSSI/JTZZ####SI/#TTZZ#####/#T########/##.#######"], ["Manhole Stacking 2", "....OO...I/JJ..OOLS.I/J...LLLSSI/JTZZ####SI/#TTZZ#####/#T########/##.#######"], ["Manhole Stacking 3", "....I...../....ILS.../JJ..ILSS../J...ILLSOO/JTZZ####OO/#TTZZ#####/#T########/##.#######"], ["Manhole Stacking 4", "......I.../......I.../JJ..OOISLL/J...OOISSL/JTZZ####SL/#TTZZ#####/#T########/##.#######"], ["Manhole Stacking 7", ".Z...IOOL./ZZ...IOOL./ZSS..I#JLL/SS...I#JJJ/##T.######/#TT.######/##T#######"], ["Manhole Stacking 8", ".Z...IOOJ./ZZ...IOOJ./ZSS..I#JJL/SS...I#LLL/##T.######/#TT.######/##T#######"], ["Manhole Stacking 9", ".Z...ILLL./ZZ...ILJJ./ZSS..I#JOO/SS...I#JOO/##T.######/#TT.######/##T#######"], ["Manhole Stacking 10", ".Z...IJJJ./ZZ...ILLJ./ZSS..I#LOO/SS...I#LOO/##T.######/#TT.######/##T#######"], ["Mao-lstrom 5", "I........./I........./I........./I........L/#....ZZLLL/###...ZZOO/#....SS#OO/#T..SS####/#TT#######/#T########"], ["Mao-lstrom 7", ".L......../.L......../JLL......./JJJ......I/#........I/#....S...I/#..ZZSSOOI/#...ZZSOO#/#....#####/###TTT####/####T#####/##.#######"], ["Mao-lstrom 8", "JJ......../J#......S./J#LL....SS/###L....IS/###L....I#/#.....OOI#/#T...#OOI#/#TT#######/#TZZ######/#..ZZ#####/##.#######"], ["Mao-lstrom 15", ".SS......I/SS.....OOI/##LLL..OOI/##LZZ...#I/####ZZ..##/####....##/####....##/#JJJ..####/##TJ.#####/#TT#######/##T#######"], ["Mao-lstrom 20", "OO......../OO.......I/#....ZZLLI/###...ZZLI/#JJJ.SS#LI/#T.JSS####/#TT#######/#T########"], ["Mao-lstrom 21", "I........./I........./I...LLL.SS/I...LJJSSZ/##...JOOZZ/##...JOOZ#/#....#####/###TTT####/####T#####/##.#######"], ["Mao-lstrom 22", "LLL...JJ../L.....JI../#T..ZZJIOO/#TTSSZZIOO/#TSS###I##/#...######/##...#####/##...#####/#....#####/##.#######"], ["Mao-lstrom 23", "###...##OO/#.....##OO/##..######/#TTT######/##TLL#####/##..L#####/#...L#####/##.#######"], ["Mao-lstrom 24", "LLL......./L......I../#T..ZZ.IOO/#TTSSZZIOO/#TSS###I##/#...######/##..J#####/##..J#####/#..JJ#####/##.#######"], ["Mao-lstrom 25", "###..S..../#....SS#../##TI##S###/#TTI######/##TI######/##.I######/#..#######/##.#######"], ["Mao-lstrom 26", "###..#..../#....###../##T#######/#TT#######/##T#######"], ["Mao-lstrom 27", ".Z......../ZZ....JJ../Z.....JLLL/###..SJLOO/#....SS#OO/##TI##S###/#TTI######/##TI######/##.I######/#..#######/##.#######"], ["Mao-lstrom 29", "#........./##...ZZ.../##....ZZOO/#IIII.##OO/###...####/####..####/##SS..####/#SSTTT####/###LT#####/#LLL.#####"], ["Maospin 2", "OO......../OO.......I/#JJJ...LLI/###J....LI/#ZZTTTSSLI/##ZZTSS###/####..####"], ["Maospin 3", "I........./I........./I........./I........./JJJ....LOO/##JSS..LOO/##SS...LL#/####TZZ###/####TTZZ##/####T.####"], ["Maospin 5", "I........./IJJ......./IJ......../IJ.....LOO/##.SS..LOO/##SS...LL#/####TZZ###/####TTZZ##/####T.####"], ["Maospin 7", "ZZ......../#ZZ......./#JJ....SLL/#JOO...SSL/#JOO....SL/###IIII###/#####..###/####TTT###/#####T####"], ["Maospin 9", "S........./SS......../#SZZ....LL/###ZZ..OOL/##JJ...OOL/##JIIII###/##J##..###/####TTT###/#####T####"], ["Maospin 24", "...I....../ZZ.I....../#ZZI..LL../###I...LOO/##JJSS.LOO/##JSS..###/##J##..###/####TTT###/#####T####"], ["Maospin 26", "OO.SS...../OOSS.....I/JJJ#.ZZLLI/##J#..ZZLI/####..##LI/####...###/######T###/#####TT###/#####.T###"], ["Maospin 28", "......ZZ../.......ZZ./OOJJSS.I../OOJSS..I../##J##..I../####...I.#/####.#####/####..####/####..####/####TTT###/#####T####"], ["Maospin 29", "ZZ......LI/#ZZ...LLLI/###....OOI/##JJSS.OOI/##JSS..###/##J##..###/####TTT###/#####T####"], ["Maospin 31", "OO.SS...../OOSS.....L/JJJI.ZZLLL/##JI..ZZ##/###I..####/###I...###/######T###/#####TT###/#####.T###"], ["Maospin 34", "I........./I........./I........./IOO......./#OO...ZZ../###....ZZL/##JJSS.LLL/##JSS..###/##J##..###/####TTT###/#####T####"], ["Maospin 36", "..JJ....../..J......./#LJSS...../#LSS....../#LLI.ZZ.../###I..ZZOO/###I..##OO/###I...###/######T###/#####TT###/#####.T###"], ["Maospin 38", "......ZZ../.......ZZ./OO##SS.I../OO#SS..I../#####..I../####...I.L/####.##LLL/####..####/####..####/####TTT###/#####T####"], ["Maya Mackerel 2", "OO......../OOS......./##SS.....L/###S...LLL/#IIIITTTZ#/###JJJTZZ#/#####J.Z##"], ["Maya Mackerel 3", "I........./I........./ILLL....../ILOO.....J/##OO.....J/###TTTZZJJ/####TSSZZ#/####SS.###/######.###"], ["Maya Mackerel 4", "J........./JJJ......./#OOS....LL/#OOSS...IL/####SZ..IL/####ZZ..I#/####ZTTTI#/######T###/######.###"], ["Maya Mackerel 5", "OOL......./OOL......./#JLL....../#JJJI..ZZ./####I..SZZ/####I..SS#/####ITTTS#/######T###/######.###"], ["Maya Mackerel 6", "LLL......./LJJ......./#JOO....../#JOOI..ZZ./####I..SZZ/####I..SS#/####ITTTS#/######T###/######.###"], ["Maya Mackerel 7", "JJJ......./LLJ......./#LOO....../#LOOI..ZZ./####I..SZZ/####I..SS#/####ITTTS#/######T###/######.###"], ["Maya Mackerel 22", "OOL......./OOL....SS./##LL..SSI./###.....I./#JJJ...TI#/###JZZTTI#/#####ZZT##"], ["Maya Mackerel 24", "JJZ......./JZZ......./JZ.....LLI/###...OOLI/###...OOLI/##TTT####I/###TSS####/###SS.####/####..####"], ["Maya Mackerel 26", "JJZ......./JZZ......I/JZTTTSSLLI/###TSSOOLI/###...OOLI/##.....###/###...####/###...####/#####.####/####..####"], ["Maya Mackerel 33", "I........./I........./I........./IOO.Z..SLL/#OOZZ..SSL/###ZJ...SL/####JJJ.##/#####...##/######T.##/######TT##/######T###"], ["Maya Mackerel 34", ".Z......../ZZ......../Z......I../#JJ....I../#JS....IOO/#JSS...IOO/###S#.L###/#####.L###/#####.LL##/#######T##/#####.TT##/#######T##"], ["Maya Mackerel 35", ".#J....L../##J..LLL../#JJ....#OO/###...T#OO/###ZZTT###/####ZZT###/#####I####/#####I####/#####I####/#####I####"], ["Mechanical TSD Setups 8", "JJZ......I/JZZ......I/JZTTTSSLLI/###TSSOOLI/###...OOL#/##...#####/###.######/.#....####"], ["Mechanical TSD Setups 9", ".........I/JJZ......I/JZZ......I/JZTTTSSLLI/###TSSOOL#/###...OOL#/###...####/##...#####/###.######/.#....####"], ["Mechanical TSD Setups 10", ".........I/.........I/JJZ......I/JZZ......I/JZTTTSSLL#/###TSSOOL#/###...OOL#/###...####/###...####/##...#####/###.######/.#....####"], ["Mechanical TSD Setups 11", ".........#/.........#/###......#/###......#/###...####/###...####/###...####/##TTT#####/###T######/.#....####"], ["Mechanical TSD Setups 28", "...OOJ..../L..OOJ..S./LTTTJJZZSS/LLTIIIIZZS"], ["Mechanical TSD Setups 31", "...JJZ..../..IJZZ..../OOIJZTTTLL/OOI###TSSL/#.I###SS#L"], ["Mechanical TSD Setups 34", "...JJZ..../I..JZZ..../IOOJZTTTLL/IOO###TSSL/I.####SS.L/#.########"], ["Mechanical TSD Setups 53", ".......Z../S..###ZZ../SS####ZTTT/#S######T#/#.######.#/#.########"], ["Mechanical TSD Setups 56", ".....#..../....L###../##LLL##TTT/########TZ/#.######ZZ/#.######Z#/#.########"], ["Mechanical TSD Setups 58", "......J.../...ZZ.JJJI/STTTZZLOOI/SST###LOOI/#S.###LL#I"], ["Mechanical TSD Setups 60", "...JJJ..../L..ZZJS.../LTTTZZSSOO/LLTIIIISOO"], ["Mini Triple Double 22", "......OO../......OO../IS...Z#.../ISSJZZ#TLL/I#SJZ##TTL/I#JJ###T#L/###.####.#"], ["Mini Triple Double 24", ".....Z##../..S.ZZ##../##SSZ##TTT/###S####T#"], ["Mini Triple Double 29", "......I.../T.....I.../TT..Z.ILLL/TSSZZJILOO/SS.Z.JJJOO"], ["Mini Triple Double 31", ".....ZZ.../S.....ZZLL/SSIJJT#OOL/#SIJTT#OOL/##IJ#T####/##I#.#####"], ["Mini Triple Double 32", ".....OO.../.....OO.../S.....ZZ../SSIJJT#ZZL/#SIJTT#LLL/##IJ#T####/##I#.#####"], ["Mini Triple Double 33", "...Z....../..ZZ....../S.Z.....OO/SSITLL#JOO/#SITTL#JJJ/##IT#L####/##I#.#####"], ["Mini Triple Double 34", "...Z....../..ZZ....../S.Z....JJ./SSITLL#JOO/#SITTL#JOO/##IT#L####/##I#.#####"], ["Misfire 0", "I....ZZ.../I..TTTZZSS/IJJJTOOSSL/I..J.OOLLL"], ["Misfire 2", "JJ...S.I../J....SSI../JZZTTTSIOO/#LZZT##IOO/#L.#######/#LL#.#####"], ["Misfire 4", "##T..#.#../#TT..###../##T#######/####.#####"], ["Misfire 7", ".........I/..ZZ.S...I/...ZZSS.LI/##TOO#S#LI/#TTOO###LL/##T#######/####.#####"], ["Misfire 8", "..S......I/..SS.....I/...SJJJ.LI/##TOO#J#LI/#TTOO###LL/##T#######/####.#####"], ["Misfire 9", "...J....../...JI...../..JJIS..../...LISS.../##TLI#S#OO/#TTLL###OO/##T#######/####.#####"], ["Misfire 10", "..L......./..L......./..LL....../...SJJJ.../##TSS#J#OO/#.TTS###OO/##T#######/####.#####"], ["Misfire 12", "JJ...S.I../J....SSI../JZZTTTSIOO/#.ZZT##IOO/#..#######/#..#.#####"], ["Misfire 14", "##...#.#../#....###../#T########/#TT#######/#T.#.#####"], ["Misfire 16", "..S......./..SS....../...SJJJ.../##TLL#J#OO/#.TTL###OO/##T#L#####"], ["Misfire 18", "..ZZ.S...L/...ZZSSLLL/##TLL#S#OO/#.TTL###OO/##T#L#####"], ["Mochi's Anger 1", "..JJ.....I/OOJTTTSSZI/OOJLTSSZZI/.LLL...Z.I"], ["Mochi's Anger 5", "I........./IS......LL/ISS......L/IZS...JJTL/ZZ##OOJTT#/Z###OOJ#T#"], ["Mochi's Anger 8", "........LL/I.ZOO....L/IZZOO.SSTL/IZ##JSSTT#/I###JJJ#T#"], ["Mochi's Anger 11", "I........./IOO......./IOO......./IS....J.../#SS...JJJ./##SL..ZZ##/###LTTTZZ#/###LLT####"], ["Mochi's Anger 15", ".........I/.........I/.SLLJJ...I/#SSLJ....I/##SLJTZZ##/###OOTTZZ#/###OOT####"], ["Mochi's Anger 18", ".........I/.........I/.LLLJJ...I/SLOOJ....I/SSOOJTZZ##/#S###TTZZ#/#####T####"], ["Mochi's Anger 22", "#.......SS/###....SSL/###....LLL/##TTTZ#JJJ/###TZZ###J/####Z.####"], ["Mochi's Anger 29", "OOJ......./OOJ......./#JJ......./###...SLLI/###...SSLI/##TTTZ#SLI/###TZZ###I/####Z.####"], ["Mochi's Anger 30", "SLL......./SSL......./#SL......./###...OOJI/###...OOJI/##TTTZ#JJI/###TZZ###I/####Z.####"], ["Mochi's Anger 31", "SLL......./SSL.....J./#SL.....J./###....JJI/###....OOI/##TTTZ#OOI/###TZZ###I/####Z.####"], ["Mochi's Anger 32", "..J......./..J....LLL/#JJ....LSS/###....SSI/###....OOI/##TTTZ#OOI/###TZZ###I/####Z.####"], ["Mochi's Anger 33", "S.......OO/SS......OO/#S......JJ/###....LJI/###....LJI/##TTTZ#LLI/###TZZ###I/####Z.####"], ["Mochi's Anger 34", "SLL......./SSL.....OO/#SL.....OO/###.....JI/###.....JI/##TTTZ#JJI/###TZZ###I/####Z.####"], ["Mochi's Anger 35", "SLL......./SSL......I/#SL......I/###....OOI/###....OOI/##TTTZ#JJJ/###TZZ###J/####Z.####"], ["Mochi's Anger 36", "LLL......./LOO......I/#OO......I/###....JJI/###....JSI/##TTTZ#JSS/###TZZ###S/####Z.####"], ["Mochi's Anger 37", "I........J/I........J/I......SJJ/IZ..L..SS#/ZZLLLTTTS#/Z#####TOO#/#####..OO#"], ["Mochi's Anger 41", "I........J/I........J/I......SJJ/I.ZZ...SS#/LLLZZTTTS#/L#####TOO#/#####..OO#"], ["Mochi's Anger 46", "........LL/.........L/.ZIIIIJJTL/ZZ##OOJTT#/Z###OOJ#T#"], ["Mons 0", ".......S../.......SSI/JJ...TTTSI/JLLLZZTOOI/JL...ZZOOI"], ["Mons 1", ".......S../.......SSI/LJ...TTTSI/LJJJZZTOOI/LL...ZZOOI"], ["Mons 3", ".......J../I......J../IL...SJJOO/IL...SS#OO/ILLTTTS###/##ZZT#####/##.ZZ#####"], ["Mons 16", "I......J../I......J../IL...SJJ../IL...SS#OO/#LLTTTS#OO/##ZZT#####/##.ZZ#####/##.#######"], ["Mons 17", "I........./I......J../I......J../IL...SJJ../#L...SS#../#LLTTTS#OO/##ZZT###OO/##.ZZ#####/##.#######/##.#######"], ["Mons 22", ".........I/.....ZZLLI/.....SZZLI/J....SS#LI/JJJTTTS###/##OOT#####/##OO.#####"], ["Mons 42", "......I.../......IJJZ/....OOIJZZ/L...OOIJZ#/L....#####/LLSST#####/#SSTT#####/####T#####"], ["Mons 44", ".........I/.........I/....ZZ...I/....JZZOOI/L...JJJOO#/L....#####/LLSST#####/#SSTT#####/####T#####"], ["Mons 46", "......LJ../I.....LJJJ/I....SLLOO/I....SS#OO/IZZTTTS###/##ZZT#####/##...#####"], ["Mons 47", "......JJ../I.....JLLL/I....SJLOO/I....SS#OO/IZZTTTS###/##ZZT#####/##...#####"], ["Mons 48", "......OO../I.....OOLJ/I....SLLLJ/I....SS#JJ/IZZTTTS###/##ZZT#####/##...#####"], ["Mons 49", "......OO../I.....OOLL/I....SJJJL/I....SS#JL/IZZTTTS###/##ZZT#####/##...#####"], ["Mons 51", ".Z....OO../ZZ..S.OOL./ZI..SS##L./#I...S##LL/#IJJT#####/#IJTT#####/##J.T#####"], ["Moonstone Cannon 1", "......Z.../.....ZZ.../....JZTTT./IIIIJOOTSS/...JJOOSS."], ["Moonstone Cannon 8", "...JJJLLOO/ITTTZJ#LOO/ISTZZ##L##/I.S#######"], ["Moonstone Cannon 9", "..TJJJLLOO/I.TTZJ#LOO/ISTZZ##L##/I.S#######"], ["Mountainous Stacking 2", "OOJJ.....I/OOJ......I/##JTZZJJJI/###TTZZ#JI/###T######/####.#####"], ["Mountainous Stacking 11", "IIII...JJJ/JJJ....SSJ/##JTZZSSOO/###TTZZ#OO/###T######/####.#####"], ["Mountainous Stacking 21", "IIII....../JJOO....../JSOO....../JSS.....LL/##STZZJJJL/###TTZZ#JL/###T######/####.#####"], ["Mountainous Stacking 22", "IOOJ....../IOOJ....../ISJJ....../ISS.....LL/##STZZJJJL/###TTZZ#JL/###T######/####.#####"], ["Mountainous Stacking 32", "IIII....../OOJJ..LS../OOJ...LSSJ/##JTZZLLSJ/###TTZZ#JJ/###T######/####.#####"], ["Mountainous Stacking 33", "IIII....../OOJJ..JJ../OOJ...JSLL/##JTZZJSSL/###TTZZ#SL/###T######/####.#####"], ["Mountainous Stacking 38", "OO......../OO......../IIII..LS../JJJ...LSSJ/##JTZZLLSJ/###TTZZ#JJ/###T######/####.#####"], ["Mountainous Stacking 39", "OO......../OO......../IIII..JJ../JJJ...JSLL/##JTZZJSSL/###TTZZ#SL/###T######/####.#####"], ["Mountainous Stacking 44", "......LS../OOJJ..LSSI/OOJ...LLSI/##JTZZJJJI/###TTZZ#JI/###T######/####.#####"], ["Mountainous Stacking 47", "IIII....../ZZLL...SS./JZZL..SSOO/JJJL..##OO/####..####/###TTT####/####T#####"], ["Mountainous Stacking 48", "IIII....../LJJJ...SS./LZZJ..SSOO/LLZZ..##OO/####..####/###TTT####/####T#####"], ["Mountainous Stacking 83", "IZZ......./IJZZ....../IJJJ....../I##SS..LOO/##SS...LOO/####..#LL#/###TTT####/####T#####"], ["Mountainous Stacking 84", "IOO......./IOOL....../ILLL....../I##SS..JJZ/##SS...JZZ/####..#JZ#/###TTT####/####T#####"], ["Mountainous Stacking 86", "JJ......../JOO......./JOO......I/###...SLLI/####..SSLI/####TTTSLI/#####TZ###/####.ZZ###/####.Z####"], ["Mountainous Stacking 91", ".J......../.J......../JJL....SS./LLL...SSOO/####..ZZOO/####..#ZZ#/###TTT####/####T#####"], ["Mountainous Stacking 92", ".L......../.L......../JLL....SS./JJJ...SSOO/####..ZZOO/####..#ZZ#/###TTT####/####T#####"], ["Mountainous Stacking 96", ".......JJJ/I........J/I......LL#/I#S...OOL#/I#SS..OOL#/###STTT###/###ZZT####/####..####"], ["Mountainous Stacking 101", "OOJJ..LS../OOJ...LSSI/##JTZZLLSI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 106", "OO.......I/OO.......I/OOJJ.....I/OOJ....SSI/##JTZZSSLL/###TTZZ##L/###T#####L/####.#####"], ["Mountainous Stacking 111", "JJOO....../JSOO..OO../JSS...OOLI/##STZZLLLI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 112", "OOOO....../OOOO..LS../JJJ...LSSI/##JTZZLLSI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 116", "OO......../OO......../OOJJ..LS../OOJ...LSSI/##JTZZLLSI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 121", ".LLL....../.LOO....../.SOO..JJ../.SS...JOOI/##STZZJOOI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 126", ".L......../.L......../.LL......./.SS......./SS......../OOJJ....../OOJ....OOI/##JTZZ.OOI/###TTZZ##I/###T#####I/####.#####"], ["Mountainous Stacking 128", "...Z....../I#ZZ....../I#Z......./I##J....../I##J..LL../##JJ...LOO/####SSTLOO/###SSTT###/######T###/####.#####"], ["Mountainous Stacking 130", "..S......./..SS....../.OOS....../.OO#..I.../####..I.../###TTTIJJJ/####TLIZZJ/####.L##ZZ/####.LL###/####.#####"], ["Mountainous Stacking 131", "..S......./..SS....../.OOS....../.OO#....../####..ZZ.I/###TTTJZZI/####TLJJJI/####.L##.I/####.LL###/####.#####"], ["Mr. T-Spin's STD 1", "I........./I....L..../I....L..../I.S..LL..J/OOSSZZTTTJ/OO.S.ZZTJJ"], ["Mr. T-Spin's STD 4", ".J......../.J......../JJ......../#......ZS./#TLLI#ZZSS/#TTLI#ZOOS/#T#LI##OO#/##.#I#####"], ["Mr. T-Spin's STD 12", "OO......../OO......J./#.......J./#TLLI#SJJZ/#TTLI#SSZZ/#T#LI##SZ#/##.#I#####"], ["Mr. T-Spin's STD 21", "IS......../ISS.ZZ..../I#S..ZZ.../I#...LL.../##T.OOLJJJ/#TT.OOL##J/##T#######"], ["Mr. T-Spin's STD 23", "I........./I........./I........./ISSZ....../SSZZ.....J/##Z......J/###.##LLJJ/###..##LOO/##TTT##LOO/###T######/###.######"], ["Mr. T-Spin's STD 24", "I........./I........./I........./ISSZ....../SSZZ.....J/##Z......J/###T##LLJJ/###TT##LOO/###T######"], ["Mr. T-Spin's STD 35", "JJ...S..../J#...SSLLI/J#....SZLI/##..OOZZLI/#TTTOOZ##I/##T#######"], ["Mr. T-Spin's STD 38", "I........./I.......L./IOO..S..L./IOO..SSJLL/##...#SJJJ/##TZZ#####/##TTZZ####/##T.######"], ["Mr. T-Spin's STD 45", "........SS/J....OOSSL/JJJ..OOLLL/##...#IIII/##TZZ#####/##TTZZ####/##T.######"], ["Mr. T-Spin's STD 46", "........LI/J....SLLLI/JJJ..SSOOI/##...#SOOI/##TZZ#####/##TTZZ####/##T.######"], ["Mr. T-Spin's STD 50", "JJ.....S../J#.....SSI/J#..OOZZSI/##..OOLZZI/#TTTLLL##I/##T#######"], ["Mr. T-Spin's STD 53", "ZZ......../JZZ....SLL/JJJ..OOSSL/##...OO#SL/##TIIII###/##TT######/##T.######"], ["Mr. T-Spin's STD 60", "..Z......./.ZZ......./.Z......SS/.#....JSSI/.#....JJJI/##..OOLLLI/#TTTOOL##I/##T#######"], ["Mr. T-Spin's STD 61", "LOO......./LOO......./LL#......./I##..JJSS./I#...JSS##/I#TZZJ####/I#TTZZ####/##T.######"], ["Mr. T-Spin's STD 62", "OO......LL/OO#......L/I##..JJSSL/I#...JSS##/I#TZZJ####/I#TTZZ####/##T.######"], ["Mr. T-Spin's STD 63", ".......SS./..#..JSSOO/I##..JJJOO/I#...LLL##/I#TZZL####/I#TTZZ####/##T.######"], ["Mr. T-Spin's STD 78", "......I.../.L....I.../.L....I.../.LL..JI.S./ZZTTTJOOSS/.ZZTJJOO.S"], ["Mr. T-Spin's STD 84", ".......J../.......J../......JJ../...OO.#.../I#SOOZ#TLL/I#SSZZ#TTL/I##SZ##T#L/I#######.#"], ["Mr. T-Spin's STD 86", "IL......../IL......../ILL..J..S./ZZTTTJOOSS/IZZTJJOO.S"], ["Mr. T-Spin's STD 87", "....I.JJ../..OOI.J.../##OOISJTLL/##ZZISSTTL/###ZZ#ST#L/########.#"], ["Mr. T-Spin's STD 88", "......OO../.....SOO../.....SS.../##IIIISTLL/##ZZJJJTTL/###ZZ#JT#L/########.#"], ["Mr. T-Spin's STD 93", ".....ZZ.../.....JZZ../.....J#.../I#OOJJ#TLL/I#OOSS#TTL/I##SS##T#L/I#######.#"], ["Mr. T-Spin's STD 94", "......OO../....J.OO../....J.#.../I#SJJZ#TLL/I#SSZZ#TTL/I##SZ##T#L/I#######.#"], ["Ms. T-spin's STD 16", "........OO/..LL....OO/...LIIIISS/ZZTL###SS#/#TT####J##/#.T####J##"], ["Muffin TSS 1", "L........./L.......S./LL...TZZSS/OOJ..TTZZS/OOJJJTIIII"], ["Muffin TSS 3", "S........I/SS..LLJJJI/#ST..LOOJI/#TT.ZLOO#I/##TZZ#####/###Z.#####"], ["Muffin TSS 6", "......OOJI/LL....OOJI/#L...ZZJJI/#LSTTTZZ#I/##SST#####/###S.#####"], ["Nakamuraa's Voracity 9", ".........I/JJ.....OOI/JL....SOOI/JL....SS#I/#LL.TTTS##/###ZZT####/###.ZZ####"], ["Nakamuraa's Voracity 12", ".........I/.........I/.......LLI/.SS...OOLI/SS....OOL#/##JJTTT###/##JZZT####/##J.ZZ####/###.######/###.######"], ["Nakamuraa's Voracity 18", ".......LOO/.......LOO/I.Z...JLL#/IZZ...JJJ#/IZTTTSS###/I##TSS####/##....####/###.######/###.######/###.######"], ["Nakamuraa's Voracity 21", "........S./I.....ZZSS/I......ZZS/IJJ..OO###/IJTTTOO###/#J#TLL####/###..L####/##...L####/###.######/###.######/###.######"], ["Nakamuraa's Voracity 25", ".......##./......####/...#..####/#.##..####/###...####/###.######/###..#####/##TTT#####/###T######/###.######/###.######"], ["Nakamuraa's Voracity 35", ".SS..ZZJJJ/SS...LZZ#J/#OO..L####/#OO..LL###/###..#####/###..#####/##TTT#####/###T######/###.######/###.######"], ["Neo DDT System 1", ".SS......I/SS.......I/##.......I/##....LOOI/#...LLLOO#/##....####/##..TJJ###/#ZZTTJ####/##ZZTJ####"], ["Neo DDT System 2", "JJSS....OO/JSS.....OO/J##......#/##.......#/##.ZZIIII#/##..ZZ####/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 4", "J........./JJJ....OOI/#LLL...OOI/#L#.....#I/#####...#I/####....##/####TZZ.##/####TTZZ##/####TSS###/####SS.###"], ["Neo DDT System 5", ".........I/.........I/ZZLL...OOI/#ZZL...OOI/###LJ..###/####J..###/###JJ...##/#####SST##/####SSTT##/#######T##/######.###"], ["Neo DDT System 6", "I.......OO/IJJZ...SOO/IJZZ...SS#/IJZ.....S#/####...###/####LL.###/#####L.###/#####L.###/#####TTT##/######T###"], ["Neo DDT System 8", "ILLL....OO/ILZJ...SOO/IZZJ...SS#/IZJJ....S#/####...###/####...###/#####..###/#####..###/#####TTT##/######T###"], ["Neo DDT System 10", "OO......J./OO......JI/#LLL...JJI/#L#.....#I/#####...#I/####....##/####TZZ.##/####TTZZ##/####TSS###/####SS.###"], ["Neo DDT System 11", "..Z......I/.ZZ.....LI/.Z....LLLI/##OO....#I/##OOJ...##/####J..###/###JJ...##/#####SST##/####SSTT##/#######T##/######.###"], ["Neo DDT System 12", "........OO/ILLL....OO/IL#J...SS#/I##J..SS##/I#JJ..####/####...Z##/#####.ZZ##/#####.Z###/#####TTT##/######T###"], ["Neo DDT System 13", "LLLJ....OO/LSSJ....OO/SSJJ...Z##/####I.ZZ##/####I.Z###/####I.####/####I.####/####TTT###/#####T####/#####.####"], ["Neo DDT System 15", "IJJ.....OO/IJ......OO/IJ##..S.LL/I###..SS#L/####...S#L/###TTTZ###/####TZZ###/####.Z####"], ["Neo DDT System 17", ".SS....I../SS.....I../##.....I../##....LIOO/#...LLL#OO/##....####/##..TJJ###/#ZZTTJ####/##ZZTJ####"], ["Neo DDT System 18", "I........./I........./I........./I##...J#../##....J#OO/##.ZZJJ#OO/##..ZZ####/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 20", ".SS......./SS.....OO./##.....OO./##....L##./#...LLL##I/##....###I/##..TJJ##I/#ZZTTJ###I/##ZZTJ####"], ["Neo DDT System 21", ".......OO./.##...JOOI/##....J##I/##.ZZJJ##I/##..ZZ###I/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 23", ".SS......I/SS.......I/##.......I/##..J..OOI/#...JJJOO#/##....####/##..TL####/#ZZTTL####/##ZZTLL###"], ["Neo DDT System 24", "........S./.OO.....SS/.OO.....IS/.##.....I#/##.....ZI#/##.JJJZZI#/##..#JZ###/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 26", ".SS......./SS......../##.....OOI/##..J..OOI/#...JJJ##I/##....###I/##..TL####/#ZZTTL####/##ZZTLL###"], ["Neo DDT System 27", ".Z......../ZZ......../Z##...IOO./##....IOO./##.JJJI###/##..#JI###/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 29", ".SS....I../SS.....I../##.....I../##..J..IOO/#...JJJ#OO/##....####/##..TL####/#ZZTTL####/##ZZTLL###"], ["Neo DDT System 30", ".Z......../ZZ......../Z##...I#../##....I#OO/##.JJJI#OO/##..#JI###/#TTT######/##TLLL####/##.L######"], ["Neo DDT System 32", "..SS....../.SS......I/.##....OOI/.##..J.OOI/.#...JJJ#I/###....###/###..TL###/##ZZTTL###/###ZZTLL##"], ["Neo DDT System 33", "..Z.....S./.ZZ.....SS/.Z##...OOS/I##....OO#/I##.JJJ###/I##..#J###/I#TTT#####/###TLLL###/###.L#####"], ["Neo DDT System 34", "OO......../OOZ.....LL/IZZ....SSL/IZ#...SS#L/I##...JJ##/I###..J###/###...J###/###T######/###TT#####/###T######"], ["New Freezer 0", "..S......./..SS....TI/.OOS...TTI/JOOLLLZZTI/JJJL...ZZI"], ["New Freezer 1", ".........Z/........ZZ/IJJS....ZL/IJ#SS..LLL/IJ##STTT##/I###OOT###/####OO.###"], ["New Freezer 2", "I.......OO/IJJZ....OO/IJZZ...SS#/IJZTTTSS##/####TLLL##/#####L.###/######.###"], ["Number One 1", "....LL..../.....L..S./IIIITLZZSS/JJJTTOOZZS/..J.TOO..."], ["Number One 4", ".......ZS./....##ZZSS/OOTTT#ZJ#S/OO#T###JJJ"], ["Number One 5", "....##S..J/OOTTT#SS#J/OO#T###SJJ"], ["Number One 6", "....##.SS./OOTTT#SS#L/OO#T###LLL"], ["Number One 7", "....##..LL/OOTTT#ZZ#L/OO#T###ZZL"], ["Number One 8", "..SS....../.SS.....LI/JJJT##LLLI/OOJTT#ZZ#I/OO#T###ZZI"], ["Number One 9", "..Z......I/.ZZ..S.OOI/JZTTTSSOOI/JJJT##SSSI/OO...#SS#L/OO#.###LLL"], ["Number One 23", "OO......../OO......../I.....ZZ../ITLL##SZZJ/ITTL.#SS#J/IT#L###SJJ"], ["Number One 36", "OO......../OO......../I......ZS./ITLL##ZZSS/ITTL.#ZJ#S/IT#L###JJJ"], ["Number One 43", "OO......I./OO..ZZ..I./##...ZZLIJ/##SSTLLLIJ/#SS.TT##JJ/####T#####"], ["Number One 45", "L........./L........./LL..ZZ..JI/##...ZZ.JI/##SSTOOJJI/#SSTTOO##I/####T#####"], ["Number One 52", "..SS....../ISS....ZZ./IJJT##OOZZ/IJTT.#OO#L/IJ#T###LLL"], ["Number One 58", "..SS....../JSS.....LI/JJJT##LLLI/OOTT.#ZZ#I/OO#T###ZZI"], ["Number One 67", "......S.../L...ZZSSJI/L....ZZSJI/LL##TOOJJI/###TTOO##I/####T#####"], ["Number One 68", "......ZZ../L...JJJZZI/L....SJOOI/LL##TSSOOI/###.TTS##I/####T#####"], ["Number One 70", "......S.../L...ZZSSOO/L....ZZSOO/LL##TJIIII/###TTJJJ##/####T#####"], ["Number One 71", "..L......I/LLLSS...JI/OOSS....JI/OO##TZZJJI/###TT.ZZ##/####T#####"], ["Number One 74", "L........./L........I/LL.SS...JI/OOSS....JI/OO##TZZJJI/###TT.ZZ##/####T#####"], ["Number One 76", "OO......../OO......../LLI......Z/#LI..JJJZZ/#LI...SJZ#/##I##TSS##/####.TTS##/#####T####"], ["Nusespin 1", "........JI/........JI/LLL...SJJI/LOO...SS#I/#OO.TTTS##/###ZZT####/###.ZZ####"], ["Nusespin 4", ".........I/........JI/........JI/..L...SJJI/OOL...SS##/OOLLTTTS##/###ZZT####/###.ZZ####/###.######/###.######"], ["Nusespin 7", ".......LOO/.......LOO/I.....SLL#/IJJ...SS##/IJZZTTTS##/IJ#ZZT####/###...####/###.######/###.######/###.######"], ["OJI Honey Cup 1", ".........J/I........J/ILL.SS..JJ/I#LSS...OO/I#L##TZZOO/#####TTZZ#/#####T####/######.###"], ["OJI Honey Cup 6", "OO......../OOI......./JJI.SS..L./J#ISS...L./J#I##TZZLL/#####TTZZ#/#####T####/######.###"], ["Okey-Cannon 2", ".....LLOO#/I.....LOO#/IJJSS.L###/IJSS..####/IJ##TTTZ##/#####TZZ##/#####.Z###"], ["Okey-Cannon 4", ".....#####/#.....####/#####T####/####TT####/#####T####"], ["Okey-Cannon 53", "#......###/#......###/##.....###/###....###/###..#####/###...####/#####T####/####TT####/#####T####"], ["Okey-Cannon 79", ".....#..##/#....#####/###TTT####/####T#####/#.....####/#####.####/####..####/#####.####"], ["Okey-Cannon 84", ".....##..#/.....#####/###TTT####/####T#####/##....####/#####.####/####..####/#####.####"], ["Okey-Cannon 89", ".....#..../###..###../###TTT####/####T#####/###...####/#####.####/####..####/#####.####"], ["Okey-Cannon 92", ".........I/.......S.I/.....ZZSSI/OOJ...ZZSI/OOJ..#####/#JJ...####/#####T####/####TT####/#####T####"], ["Okey-Cannon 99", ".....LLOO#/I.....LOO#/IJJSS.L###/IJSS..####/IJZZTTT###/###ZZT####/#####.####"], ["Okey-Cannon 105", "LL.....OO#/IL.....OO#/ILZ....###/IZZ...####/IZTTTSS###/###TSS####/#####.####"], ["Okey-Cannon 110", ".....LLOOI/J.....LOOI/JJJSS.L##I/ZZSS..###I/#ZZ#TTT###/#####T####/#####.####"], ["Okey-Cannon 111", ".......##./......###./#..#TTT###/#####T####/#####.####"], ["Okey-Cannon 116", ".....ZZLLI/J.....ZZLI/JJJSS.##LI/OOSS..###I/OO##TTT###/#####T####/#####.####"], ["Okey-Cannon 117", "......##../......###./..##TTT###/#####T####/#####.####"], ["Okey-Cannon 123", ".....ZZLLI/J.....ZZLI/JJJSS.OOLI/##SS..OO#I/####TTT###/#####T####/#####.####"], ["Okey-Cannon 127", ".....ZZLL#/I.....ZZL#/IJJSS.OOL#/IJSS..OO##/IJ##TTT###/#####T####/#####.####"], ["Okey-Cannon 130", ".....LLOOI/J.....LOOI/JJJSS.L##I/##SS..###I/##ZZTTT###/###ZZT####/#####.####"], ["Okey-Cannon 131", "JJJ....##./##J...###./##TTTSS###/###TSS####/#####.####"], ["Okey-Cannon 134", ".....ZZLL#/S.....ZZL#/SSIJJ.OOL#/#SIJ..OO##/##IJTTT###/##I##T####/#####.####"], ["Okey-Cannon 135", ".....IIII#/S.....JJJ#/SSLLL.OOJ#/#SLZ..OO##/##ZZTTT###/##Z##T####/#####.####"], ["Okey-Cannon 155", "###......./####..####/####...###/###TTT####/####T#####/#####.####/#####.####"], ["Okey-Cannon 157", "###......./####..####/####TTT###/#####T####/#####.####"], ["Old Freezer 0", ".S......../.SS.....TI/JJS....TTI/JOOLLLZZTI/JOOL...ZZI"], ["Old Freezer 2", "........L./IS......L./ISS....JLL/I#S.Z..JJJ/I##ZZTTT##/###ZOOT###/####OO.###"], ["Old Freezer 3", "JJZ....OOI/JZZ...SOOI/JZ....SS#I/##.....S#I/###LLLT###/###L#TT###/######T###"], ["Old Freezer 4", ".........I/.........I/OO...SZZ.I/OO...SSZZI/###TTTS###/###JTL####/##.J.L####/##JJ.LL###"], ["Olive Stacking 1", "LLOO....../ILOO..S..Z/IL#...SSZZ/I##TJJJSZ#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 5", "OOLL....../OOZL....../IZZL....../IZ#.....SS/I##TJJJSS#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 7", "OO......../OO......../ILLL..S..Z/IL#...SSZZ/I##TJJJSZ#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 8", "..OO....../..OO....../ILLL..S..Z/IL#...SSZZ/I##TJJJSZ#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 9", ".......ZS./ILLL..ZZSS/IL#...ZOOS/I##TJJJOO#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 10", "..LL....../..ZL....../IZZL..OO../IZ#...OOSS/I##TJJJSS#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 12", ".......ZZ./ILLL..OOZZ/IL#...OOSS/I##TJJJSS#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 13", ".......OO./ILLL..SOOZ/IL#...SSZZ/I##TJJJSZ#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 14", ".......SS./ILLL..SSOO/IL#...ZZOO/I##TJJJZZ#/I##TT#J###/###T######/####.#####"], ["Olive Stacking 106", "ILLL....../ILZJ..OOS./IZZJ..OOSS/IZJJ...##S/####T.####/###TT.####/####T#####"], ["Olive Stacking 107", "..ZJ....../.ZZJ...LLI/.ZJJ..OOLI/####..OOLI/####S.###I/####SS####/####TTT###/#####T####/#####S####"], ["Olive Stacking 111", ".........I/JJSS...OOI/JSSL..ZOOI/JLLL.ZZ##I/####.Z####/###TTT####/####T#####"], ["Olive Stacking 115", "I........./IJJZ....../IJZZ....../IJZTTTLLOO/####TSSLOO/####SS#L.#"], ["Olive Stacking 116", ".......LLI/JJZ...OOLI/JZZ...OOLI/JZ...SS##I/####SS####/###TTT####/####T#####"], ["Olive Stacking 117", ".........I/.......LLI/JJZ...OOLI/JZZ...OOLI/JZTTTSS###/###TSS####/###...####/##...#####"], ["Olive Stacking 118", ".........I/.........I/.......LLI/JJZ...OOLI/JZZ...OOL#/JZTTTSS###/###TSS####/###...####/###...####/##...#####"], ["Omnispin 2", "......JJJI/S......#JI/SSOO..###I/#SOOTTTL#I/#####LLL##/#####ZZ###/#####TZZ##"], ["Omnispin 4", "I....LOOJ./I....LOOJ./I....LLJJ./IZZTTT####/#.ZZTSS###/####SS####"], ["Omnispin 5", "I....JJLL./I....JOOL./I....JOOL./IZZTTT####/#.ZZTSS###/####SS####"], ["Omnispin 11", "......LS../OO....LSS./OO..JJLLSI/#...J####I/#TZZJ####I/#TTZZ####I/#T########"], ["Omnispin 13", "I........./IJJ...OO../IJ....OOS./IJTZZ.##SS/##TTZZ###S/##TL######/#LLL######"], ["Omnispin 18", "OOJ......./OOJ..ZZLLI/#JJ...ZZLI/###SST##LI/##SSTT###I/#####T####"], ["Omnispin 27", "###......./###.T#####/###TTT####"], ["Omnispin 29", ".OO......./.OOT....../###TT...../###T######"], ["Omnispin 31", "JJ......../J........./JOO..ZZLLI/#OO...ZZLI/###SST##LI/##SSTT###I/#####T####"], ["Omnispin 33", "..Z......./.ZZ......I/.Z.....LLI/##SST.OOLI/#SSTT.OOLI/###JT#####/###JJJ####"], ["Omnispin 35", ".JJ......./IJZZ...LOO/IJ#ZZ..LOO/I##SS..LL#/I#SSTTT###/#####T####/#####.####"], ["Omnispin 44", "IJJ......./IJOO...SLL/IJOO...SSL/I##ZZTTTSL/####ZZT###/#####..###/#####..###/#####.####"], ["Omnispin 45", "ILS......./ILSS...OOJ/ILLS...OOJ/I##ZZTTTJJ/####ZZT###/#####..###/#####..###/#####.####"], ["Omnispin 46", "IZZ......./IJZZ...LLL/IJJJ...LOO/I##TTTSSOO/####TSS###/#####..###/#####..###/#####.####"], ["Omnispin 47", "IOO......./IOOL...JJJ/ILLL...ZZJ/I##TTTSSZZ/####TSS###/#####..###/#####..###/#####.####"], ["Omnispin 49", "I........./IJJ......./IJOO...SLL/IJOO...SSL/###ZZTTTSL/####ZZT###/####...###/#####..###/#####..###/#####.####"], ["Omnispin 50", "I........./I........./IJJ......./IJOO...SLL/#JOO...SSL/###ZZTTTSL/####ZZT###/####...###/####...###/#####..###/#####..###/#####.####"], ["Omnispin 57", ".Z......../ZZ.......I/Z......LLI/##SS..OOLI/#SSTTTOOLI/###JT#####/###JJJ####"], ["Omnispin 61", ".........I/S.......JI/SSOO....JI/#SOO...JJI/###....Z##/###TLLZZ##/###TTLZ###/###T.L####"], ["Omnispin 64", ".........I/.........I/L.......JI/L.......JI/LLSS...JJ#/#SS...OO##/####ZZOO##/####.ZZ###/###TTT.###/####T#####"], ["Omnispin 66", ".........I/.........I/.........I/.........I/S.....ZZ.#/SS.....ZZ#/#S.L..OO##/#LLL..OO##/####JJJ###/###TTT####/####T#####/######J###"], ["Outlogic SD 9", "JJZ......./JZZ......I/JZTTTLLOOI/###TSSLOOI/###SS.L##I"], ["Outlogic SD 21", "LLLJ.....I/LSSJ.....I/SSJJZ....I/###ZZT.OOI/###ZTT.OO#/#####T####"], ["Outlogic SD 22", "JJLL....../JOOLI....Z/JOOLI...ZZ/####I..SZ#/####I..SS#/#####TTTS#/######T###/######.###"], ["Outlogic SD 24", "LJ......../LJJJ.....Z/LLIIII..ZZ/####STTTZ#/####SSTOO#/#####S.OO#/######.###/######.###"], ["Outlogic SD 32", "IIII....../JJLL....../JOOL.....Z/JOOL....ZZ/####...SZ#/####...SS#/#####TTTS#/######T###/######.###"], ["Outlogic SD 37", ".......S../..ZZJJJSSI/...ZZLJ#SI/##TOOL###I/#TTOOLL##I/##T#######"], ["Outlogic SD 38", ".......S../..JJJOOSSI/...LJOO#SI/##TLZZ###I/#TTLLZZ##I/##T#######"], ["Outlogic SD 43", "JJZ......./JZZ....I../JZTTTLLIOO/###TSSLIOO/###SS.LI.#/#####.####"], ["Outlogic SD 44", "JJZ......./JZZ......I/JZTTTLLOOI/###TSSLOOI/###SS.L#.I/#####.##.#/#####.####"], ["Outlogic SD 45", "JJZ......./JZZ....I../JZTTTLLIOO/###TSSLIOO/###SS.LI.#/#####.##.#/#####.##.#/#####.####"], ["Outlogic SD 47", "LOOJ.....I/LOOJ.....I/LLJJZ....I/###ZZ..S.I/###ZTTTSS#/#####T##S#/#####.##.#/#####.####"], ["Outlogic SD 48", "I........./I..L....S./IOOL....SS/IOOLLZ...S/####ZZ...#/####Z....#/#####TJJJ#/#####TT#J#/#####T##.#/#####.####"], ["Outlogic SD 49", "I........./I........./I...Z...../I..ZZ...../#OOZL..JJJ/#OO#L...#J/####LL..##/######...#/######SST#/#####SSTT#/########T#/#####.####"], ["Outlogic SD 50", ".ZZ......./.SZZ....../#SSJOO..../#LSJOO..../#LJJ#...../#LL##.IIII/#####..###/#####...##/######.T##/######TTT#/#####.####"], ["PC-Spin (Okey Version) 2", "ILL......./I#L......./I#L..JJ.../I#...JOOS./##TZZJOOSS/##TTZZ###S/##T#######/###.######"], ["PC-Spin (Okey Version) 5", "###......./###......./###..##.../##TTT####./###T######"], ["PC-Spin (Okey Version) 17", "ILL......./I#L......./I#L.....OO/I#....SSOO/##TZZSSJJJ/##TTZZ###J/##T#######/###.######"], ["PC-Spin (Okey Version) 81", ".OO......./.OO......./##TTT####I/###T######"], ["PC-Spin (Okey Version) 87", ".OO......./.OO......./##TTTS####/###T######"], ["PC-Spin (Okey Version) 93", "ZZ......../.ZZ......./##TTT####I/###T######"], ["PC-Spin (Okey Version) 99", "ZZ......../.ZZ......./##TTTJ####/###T######"], ["PC-Spin 2", "ILLLSS...J/IL#SS....J/I####TZZJJ/I####TTZZ#/#####T####/######.###"], ["PC-Spin 4", ".........J/.........J/ILLLSS..JJ/IL#SS...OO/I####TZZOO/I####TTZZ#/#####T####/######.###"], ["PC-Spin 5", "..I......./..I......./OOI......./OOI.SS..L./JJ#SS...L./J####TZZLL/J####TTZZ#/#####T####/######.###"], ["PC-Spin 6", ".........J/LL.......J/IL..SS..JJ/IL#SS...OO/I####TZZOO/I####TTZZ#/#####T####/######.###"], ["PC-Spin 7", ".........I/OO.......I/OO..SS..LI/JJ#SS...LI/J####TZZLL/J####TTZZ#/#####T####/######.###"], ["PC-Spin 11", "......ZZ../.......ZZ./######TOO#/#####TTOO#/######T###"], ["PC-Spin 12", "........LL/OOOO..JJJL/OOOO...SJL/######TSS#/#####.TTS#/######T###"], ["PC-Spin 15", "OOJ......./OOJ......./SJJ.....L#/SS....LLL#/#STZZIIII#/##TTZZ####/##T#######/###.######"], ["PC-Spin 17", "LLL......./LOO......./SOO...J..#/SS....JJJ#/#STZZIIII#/##TTZZ####/##T#######/###.######"], ["PC-Spin 19", "I........./I.......SS/IJJ..L.SS#/IJ...L.OO#/#JTZZLLOO#/##TTZZ####/##T#######/###.######"], ["PC-Spin 21", ".......I../.OO....I../SOO..L.IJ#/SS...L.IJ#/#STZZLLJJ#/##TTZZ####/##T#######/###.######"], ["PC-Spin 22", "......I.../.OO...I.../SOO..LI.J#/SS...LI.J#/#STZZLLJJ#/##TTZZ####/##T#######/###.######"], ["PC-Spin 23", ".OO......./SOO..L..J#/SS...L..J#/#STZZLLJJ#/##TTZZ####/##T#######/###.######"], ["PT Stacking 2", "IOOLLL...Z/IOOLJJSSZZ/I###JSS.Z#/I###JT####/#####TT###/#####T####"], ["PT Stacking 3", ".LOO.....J/ILOO.....J/ILLTTTZZJJ/I###TSSZZ#/I###SS####/#####..###/#####.####"], ["PT Stacking 4", "..Z....J../IZZ.L..JJJ/IZLLLTTTSS/I###OOTSS#/I###OO####/#####..###/#####.####"], ["PT Stacking 16", "IIII....../####....../###....SS#/###TZZSS##/###TTZZ###/###T######"], ["PT Stacking 25", "LOOJ.....I/LOOJ.....I/LLJJ.....I/####.....I/###....SS#/###TZZSS##/###TTZZ###/###T######"], ["PT Stacking 27", "JJLL.....I/JOOL.....I/JOOL.....I/####.....I/###....SS#/###TZZSS##/###TTZZ###/###T######"], ["Pancake Stacking 1", "........LI/JJSS..LLLI/JSS...OO#I/J##TZZOO#I/###TTZZ###/###T######/####.#####"], ["Pancake Stacking 6", "........OO/I.......OO/I.SS...JLL/ISS....J#L/I##TZZJJ#L/###TTZZ###/###T######/####.#####"], ["Pancake Stacking 7", "OO......../OO.......I/JJSS..L..I/JSS...L.#I/J##TZZLL#I/###TTZZ###/###T######/####.#####"], ["Pancake Stacking 8", ".......J../I......J../I.SS..JJLL/ISS...OO#L/I##TZZOO#L/###TTZZ###/###T######/####.#####"], ["Pelican Opener 13", "......S.../OO#...SS../OO##TTTS##/#####T####"], ["Pelican Opener 14", "..S......./..SS....ZI/TTTSLLLZZI/JT##LOOZ#I/JJJ##OO.#I"], ["Pelican Opener 17", "I........L/I......LLL/IJZZ....OO/IJ#ZZSSTOO/JJ##SSTT##/#######T##"], ["Pelican Opener 18", ".J.......I/.J.....LLI/JJZZ....LI/OO#ZZSSTLI/OO##SSTT##/#######T##"], ["Pelican Opener 40", "........SS/.......SSZ/I.....OOZZ/I..LLJOOZ#/I...LJJJ##/I##TL#####/##TT######/###T######/##.#######"], ["Pelican Opener 41", "........OO/.......ZOO/I.....ZZSS/I..LLJZSS#/I...LJJJ##/I##TL#####/##TT######/###T######/##.#######"], ["Pelican Opener 42", "........OO/.......JOO/I.....ZJJJ/I..LLZZSS#/I...LZSS##/I##TL#####/##TT######/###T######/##.#######"], ["Pelican Opener 44", "......LOOJ/......LOOJ/......LLJJ/....IIII##/ZZTTTSS###/#ZZTSS####/#..#######/#...######/##.#######"], ["Pelican Opener 45", "......JJLL/......JOOL/......JOOL/....IIII##/ZZTTTSS###/#ZZTSS####/#..#######/#...######/##.#######"], ["Pelican Opener 57", ".....JJ..I/ZSSTTTJOOI/ZZSSTLJOOI/.Z...LLL.I"], ["Pelican Opener 59", "......I.../....LLI.../.....LIZZ./OOJJTLISZZ/OOJTT##SS#/.#J.T###S#"], ["Pelican Opener 61", "......#.../.Z..###JJJ/ZZTTT####J/Z##T######"], ["Pelican Opener 63", "..LL....../...LOO..S./JJTLOOZZSS/JTTLLL#ZZS/J#TL######"], ["Pelican Opener 64", ".T##.ZZJJJ/TTT###ZZ#J"], ["Pelican Opener 65", "..JJJ....Z/...IJSS.ZZ/JJTIOOSSZL/JTTIOO#LLL/J#TI######"], ["Pelican Opener 66", "......S.../.T###.SS.#/TTT####S##"], ["Pelican Opener 69", "JJ..##..../J...######/JTZZ######/LTTZZ#####/LT########/LL.#######"], ["Pelican Opener 70", "JJ......../JTTT######/LLT#######"], ["Pensilspin 1", "........S./I......TSS/IJJ....TTS/IJLLLZZTOO/IJL...ZZOO"], ["Pensilspin 4", ".......S.I/.......SSI/OOJ....ZSI/OOJ...ZZ#I/#JJL..Z###/###LTTT###/###LLT####"], ["Pensilspin 17", ".........I/.........I/.......LLI/JJZ.....LI/JZZ....#L#/JZTTTOO###/###TSOO###/###.SS####/####.S####"], ["Pensilspin 21", "I........./I........#/I.SS..L..#/ISS...L###/###TZZLL##/###TTZZ###/###T######/####.#####"], ["Pensilspin 32", "IJJ......./IJ.....OO#/IJSS..LOO#/ISS...L###/###TZZLL##/###TTZZ###/###T######/####.#####"], ["Pensilspin 40", ".........J/.........J/I.......JJ/I......OO#/I.SS..LOO#/ISS...L###/###TZZLL##/###TTZZ###/###T######/####.#####"], ["Pensilspin 43", "I.....OOJ./I.....OOJ#/I.SS..LJJ#/ISS...L###/###TZZLL##/###TTZZ###/###T######/####.#####"], ["Pensilspin 47", ".....SZZ../OO...SSZZ./OO....SJJJ/#IIII.###J/#LLL..####/#L##..####/###TTT####/####T#####"], ["Pensilspin 50", ".......JJJ/I........J/I......OO#/I.SS..LOO#/ISS...L###/###TZZLL##/###TTZZ###/###T######/####.#####"], ["Perfect Clear Setups 23", "OOLLL..JJJ/OOL....SSJ/####ZZSS##/####TZZ###/####TT####/####T..###"], ["Perfect Clear Setups 24", "...Z....../..ZZ....S./OOZ.....SS/OOIIIITTTS/####JJJT##/####.LJ###/####.L####/####.LL###"], ["Perfect Clear Setups 27", "I........./I.......LL/IOOS....ZL/IOOSS..ZZL/####S..Z##/####TTT###/####JT####/####JJJ###"], ["Perfect Clear Setups 82", "JJOO....../JSOO..L..I/JSS...LLLI/##STZZLLLI/###TTZZ#LI/###T######/####.#####"], ["Perfect Clear Setups 84", "IIIILLLJJJ/####LSSOOJ/####SS#OO#/###TTT####/####T#####"], ["Perfect Clear Setups 85", "IIIIJJJLLL/####OOJLSS/####OO#SS#/###TTT####/####T#####"], ["Perfect Clear Setups 86", "IIIILLLJJZ/####LSSJZZ/####SS#JZ#/###TTT####/####T#####"], ["Perfect Clear Setups 87", ".SS......./SS......../OOJJ..L..I/OOJ...LLLI/##JTZZLLLI/###TTZZ#LI/###T######/####.#####"], ["Perfect Clear Setups 98", "OOI......./OOI......./##IJJ...../##IJ....SS/###JTZZSS#/###LTTZZ##/###LT#####/###LL.####"], ["Perfect Clear Setups 99", "OOI......./OOI......./##I......Z/##I..SLLZZ/###..SSLZ#/###TTTSL##/###JT#####/###JJJ####"], ["Perfect DT 0", "...LL...../....L...../...ZLSS..J/OOZZSSTTTJ/OOZIIIITJJ"], ["Perfect DT 1", ".....JJ.../.....J..../L..ZZJS.../LTTTZZSSOO/LLTIIIISOO"], ["Perfect DT 2", "ZZ......../IZZ......./I........./IJT##OOLLL/IJTT#OOLSS/JJT####SS#"], ["Perfect DT 3", "ZZ......../LZZ......./L........./LLT##JIIII/OOTT#JJJSS/OOT####SS#"], ["Perfect DT 5", "..Z......./IZZ......./IZ......../IJT##OOLLL/IJTT#OOLSS/JJT####SS#"], ["Perfect DT 10", "....J...../....JI..../...JJI.ZS./L..##IZZSS/LTTT#IZOOS/LLT####OO#"], ["Perfect DT 11", ".........I/....Z....I/...ZZ..OOI/...Z#LLOOI/STTT##LJJJ/SST###L##J/#S.#######"], ["Perfect DT 12", ".......LL./...JIIIIL./...JJJZZL#/STTT#OOZZ#/SST##OO###/.S.#######/##.#######"], ["Perfect DT 13", "....ZJ..../...ZZJJJ.I/...ZOOLLLI/STTTOOL##I/SST######I/.S.#######/.#.#######/##.#######"], ["Perfect DT 22", "I........./I........./I.......S./I.......SS/##LLJJTTTS/###LJZZTOO/#..LJ.ZZOO"], ["Perfect DT 24", "S........./SS......JI/#S......JI/#......JJI/#TZZLLOO#I/#TTZZLOO##/#T.##L####"], ["Perfect DT 25", "S........./SS......OO/#S......OO/#......JJJ/#TZZIIII#J/#TTZZLLL##/#T.##L####"], ["Perfect DT 33", "L........I/L........I/LL....JJJI/#.....OOJI/##...ZOO##/##..ZZSS##/#TTTZSS###/##T#######"], ["Perfect DT 34", "L........I/L........I/LL....JJJI/#.....SSJI/##...SSZ##/##..OOZZ##/#TTTOOZ###/##T#######"], ["Perfect DT 35", "......JJJI/#.....ZZJI/#.....SZZI/#LOO..SS#I/#LOOTTTS##/#LL##T####"], ["Perfect DT 36", "......LLLI/#.....LOOI/#.....SOOI/#JJZ..SS#I/#JZZTTTS##/#JZ##T####"], ["Perfect DT 37", "......IIII/#.....ZZLL/#.....SZZL/#JJJ..SS#L/#OOJTTTS##/#OO##T####"], ["Perfect DT 49", "I.......OO/IS.....JOO/ISS....JJJ/ILS...####/#LTTTZ####/#LLTZZ####/####Z.####"], ["Perfect DT 50", "OOI..J.ZZ./OOI..JJJZZ/LLI...####/#LISST####/#LSSTT####/####.T####"], ["Perfect DT 51", "OO......../OO......../#LL......./#IL...SJJJ/#ILZ..SS#J/#IZZTTTS##/#IZ##T####"], ["Perfect DT 64", "OO......../OOL......I/##L...JJJI/##LL..ZZJI/###STTTZZI/###SST####/####S.####"], ["Perfect DT 65", "L........./L........./LLZZ.....I/##JZZ....I/##JJJ..OOI/###STTTOOI/###SST####/####S.####"], ["Perfect DT 66", "J........./JJJ...SS.I/##TTTSSOOI/###TLZZOOI/#.LLL.ZZ.I"], ["Perfect DT 68", ".......Z../......ZZ../#JJJOOZTTT/###JOO##T#/#.###.##.#"], ["Perfect DT 69", ".....LOO../.....LOO../#IIIILLTTT/###JJJ##T#/#.###J##.#"], ["Perfect DT 70", ".......Z../......ZZ../#IIIILZTTT/###LLL##T#/#.###.##.#"], ["Perfect DT 71", "..ZZ....../...ZZ.SS../#IIIISSTTT/###JJJ##T#/#.###J##.#"], ["Perfect DT 72", ".......Z../...LOOZZ../#LLLOOZTTT/###JJJ##T#/#.###J##.#"], ["Perfect DT 73", "....S..Z../....SSZZ../#IIIISZTTT/###JJJ##T#/#.###J##.#"], ["Perfect DT 74", ".......Z../...LJIZZ../#LLLJIZTTT/###JJI##T#/#.###I##.#"], ["Perfect DT 75", "..J....Z../..J..IZZ../#JJOOIZTTT/###OOI##T#/#.###I##.#"], ["Perfect DT 76", "....OO..../....OOSS../#IIIISSTTT/###JJJ##T#/#.###J##.#"], ["Perfect DT 84", "L......S../L......SSI/LL#JJTTTSI/###JZZTOOI/##.J.ZZOOI"], ["Perfect DT 86", "ZZ......../SZZ..I..../SS...IJJOO/#STLLIJ#OO/#TT.LIJ###/##T#L#####"], ["Perfect DT 92", "I........./I........L/I......LLL/I...SSJJOO/#..SSZJ#OO/#TTTZZJ###/##T#Z#####"], ["Perfect DT 101", "I........./I........./I........./I......LOO/#...JJJLOO/#...ZZJLL#/#STTTZZ###/#SST######/#.S#######"], ["Perfect DT 102", "I........./I........./I........./I......JJZ/#...LLLJZZ/#...LOOJZ#/#STTTOO###/#SST######/#.S#######"], ["Perfect DT 103", "I........./I........./I...ZZ..../I....ZZL../#...OOJL../#...OOJLL#/#STTTJJ###/#SST######/#.S#######"], ["Perfect DT 104", ".....JI.../.....JILOO/#...JJILOO/#...ZZILL#/#STTTZZ###/#SST######/#.S#######"], ["Perfect DT 105", "JJ......../J........./JTLLOOIJJZ/#TTLOOIJZZ/#TSLOOIJZ#/#.SSOOI###/#..S######/#..#######"], ["Perfect DT 106", "......Z.../.OO..ZZ.../#OO..ZJJSS/#I...LJSS#/#ITLLLJ###/#ITT######/#IT#######"], ["Perfect DT 107", ".........L/.......LLL/S.....IIII/SS....JJOO/#S...ZJ#OO/#TTTZZJ###/##T#Z#####"], ["Perfect DT 118", "...JJJISLL/...OOJISSL/#..OOZI#SL/#TTTZZI###/##T#Z#####"], ["Perfect DT 122", "..LL....../...LS..LLI/JJTLSSOOLI/JTTOOSOOLI/JZTOOIIIII/ZZ.#######/Z..#######/#..#######"], ["Perfect DT 123", ".J....Z.../.J...ZZ..I/JJ#OOZTTTI/###OOSSTLI/##..SSLLLI"], ["Perfect DT 131", "........SS/OO....ZSSL/OO...ZZLLL/J....ZIIII/JJJTTT####/####T#####/##.#######"], ["Perfect DT 134", ".....L..OO/I....L..OO/I....LLJJZ/I#STTT#JZZ/I#SST##JZ#/##.S######"], ["Perfect DT 140", ".........L/I....OOLLL/I....OOJJZ/I#STTT#JZZ/I#SST##JZ#/##.S######"], ["Perfect DT 143", "L....S..../L....SS..I/LL#TTTSOOI/###JTZZOOI/##.JJJZZ.I"], ["Perfect DT 145", "...ZZLLIOO/...SZZLIOO/#..SS#LIJJ/#TTTS##IJ#/##T#####J#"], ["Perfect DT 147", "...J.....I/.SSJJJ...I/SSLLLTTTZI/#SLOO#TZZI/#SSOO##Z.#/##S#####.#"], ["Periscope 1", "..JJ.....I/.ZJTTT...I/ZZJLTSSOOI/ZLLLSS.OOI"], ["Periscope 4", "...OO...S./I..OOZ..SS/ILLLZZ..JS/IL##ZTTTJ#/I#####TJJ#/######.###"], ["Periscope 11", "OO......../OO......../IJJSSZ..../IJSSZZ..../IJ##ZTTTL#/######T###"], ["Periscope 21", "IJJ......./IJ.....LLL/IJ.....LOO/IZ.....SOO/ZZ###..SS#/Z####TTTS#/######T###"], ["Periscope 39", ".......LLL/I.Z....LOO/IZZ....SOO/IZ###..SS#/I####TTTS#/######T###"], ["Periscope 47", ".........L/.......LLL/IJJ.....OO/IJ.....SOO/IJ###..SS#/I####TTTS#/######T###"], ["Periscope 56", "#........./##IIII..OO/#####...OO/#####T####/#####TT###/#####T.###/######.###"], ["Periscope 57", "#........./######..##/#####TTT##/######T###/######.###"], ["Periscope 62", "....Z...OO/...ZZ...OO/IJJZTTTLL#/IJ###TSSL#/IJ###SS.L#/I######.##/######.###"], ["Periscope 65", ".....#..../...###..#./#.###...##/#####T####/#####TT###/#####T####/######.###"], ["Periscope 67", "S....#..../SS.###..#./#S###TTT##/######T###"], ["Periscope 68", "S........./SS.....T../ISZLLLTTOO/IZZL...TOO/IZ###.JJJ#/I####...J#/######.###"], ["Periscope 69", "S........./SS......../ISZLLLT.OO/IZZL.TTTOO/IZ###.JJJ#/I####...J#/######.###"], ["Periscope 70", "S........./SS......../ISZLLL..OO/IZZLTTT.OO/IZ###TJJJ#/I####...J#/######.###"], ["Phoenix Cannon 0", "...LL...SS/...ZL..SSJ/OOZZL.TTTJ/OOZIIIITJJ"], ["Phoenix Cannon 1", ".........I/....Z....I/JJJZZ....I/OOJZTTTSSI/OOL##TSS##/LLL##..###/#####.####"], ["Phoenix Cannon 2", ".........I/....Z....I/LLLZZ....I/LOOZTTTSSI/JOO##TSS##/JJJ##..###/#####.####"], ["Phoenix Cannon 3", ".........I/....Z....I/JOOZZ....I/JJJZTTTSSI/LLL##TSS##/LOO##..###/#####.####"], ["Phoenix Cannon 4", ".........I/....Z....I/OOLZZ....I/LLLZTTTSSI/JJJ##TSS##/OOJ##..###/#####.####"], ["Phoenix Cannon 5", ".Z......S./ZZ......SS/ZLLJJ....S/OOLJIIII.#/OOLJ#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 6", "OO......S./OO......SS/LJJJ.....S/LZZJIIII.#/LLZZ#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 7", "OO......S./OO......SS/ZZLL.....S/JZZLIIII.#/JJJL#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 8", "........S./........SS/LOOJ.....S/LOOJIIII.#/LLJJ#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 9", "........S./........SS/JJLL.....S/JOOLIIII.#/JOOL#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 10", "........S./....OO..SS/LJJJOO...S/LZZJIIII.#/LLZZ#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 11", "........S./....OO..SS/ZZLLOO...S/JZZLIIII.#/JJJL#....#/#####T...#/#####TT###/#####T####"], ["Phoenix Cannon 17", "........S./........SS/JJLL.....S/JOOLIIIIT#/JOOL#ZZTT#/#####.ZZT#/#####..###/#####.####"], ["Phoenix Cannon 18", "LLLI....S./LOOI....SS/JOOI....#S/JJJI..ZZ##/####TTTZZ#/#####T####/#####..###/#####.####"], ["Phoenix Cannon 19", ".......LLI/OOJ.....LI/OOJJJSSTLI/####SSTT#I/####.ZZT##/####..ZZ##/####..####/#####..###/#####.####"], ["Phoenix Cannon 20", ".......JJJ/I......LSJ/I......LSS/IOO....LLS/IOO..ZZ###/###TTTZZ##/####T#####/####..####/####..####/#####..###/#####.####"], ["Phoenix Cannon 21", ".......###/#......###/#..JJ..###/###J...###/###JT#####/####TT####/####T.####/#####..###/#####.####"], ["Phoenix Cannon 22", ".......###/#......###/#..JJ..###/###JTTT###/#####T####/#####..###/#####.####"], ["Pi cannon 2", ".........Z/...JJ...ZZ/.SSJ....ZI/SS#J.LLOOI/####..LOOI/###TTTL##I/####T#####/####.#####"], ["Pi cannon 4", ".........Z/OO.SS..IZZ/OOSS..JIZ#/LLL##.JI##/L###.JJI##/####T#####/####TT####/####T#####"], ["Pi cannon 5", ".SS......./SSI....JJZ/OOI..LLJZZ/OOI...LJZ#/##I##TL###/####TT####/#####T####/####.#####"], ["Pi cannon 6", "......SS../..I..SSJJZ/OOI..LLJZZ/OOI...LJZ#/##I##TL###/####TT####/#####T####/####.#####"], ["Pi cannon 7", ".J......../.J......Z./JJI....ZZ./OOI..LLZSS/OOI...LSS#/##I##TL###/####TT####/#####T####/####.#####"], ["Pinwheel 1", "..S.....LL/..SS.....L/TTTS.....L/JTZZIIIIOO/JJJZZ...OO"], ["Pinwheel 7", "I........./IJJOO..LLL/IJ#OO..L##/IJ##STTTZ#/####SSTZZ#/#####S.Z##"], ["Pinwheel 36", "........OO/I.......OO/IJJ....LLL/IJ#....L##/IJ##STTTZ#/####SSTZZ#/#####S.Z##"], ["Pinwheel 51", "I...LL..../IJJOOL..../IJ#OOL..##/IJ##STTTZ#/####SSTZZ#/#####S.Z##"], ["Pinwheel 65", ".........I/.........I/........ZI/S......ZZI/SSLLL..Z##/#SLJJTTT##/###JOOT###/###JOO.###/######.###"], ["Pinwheel 70", "I........./ILLL...OO#/ILZJ...OO#/IZZJSTTT##/#ZJJSST###/#####S.###/######.###/######.###"], ["Pinwheel 78", ".........L/I......LLL/I......OO#/I.ZJ...OO#/IZZJSTTT##/#ZJJSST###/#####S.###/######.###/######.###"], ["Pinwheel 85", "..S.....LL/.TSS.....L/.TTS.....L/JTZZIIIIOO/JJJZZ...OO"], ["Pinwheel 92", ".........J/.........J/ILLL....JJ/IL#TTTOO##/I###TSOOZ#/I###.SSZZ#/#####.SZ##"], ["Pinwheel 95", "I.SS....../ISSJJ..L../IOOJ...L.#/IOOJTZZLL#/####TTZZ##/####T#####/#####.####"], ["Pinwheel 98", ".........I/.........I/...OO....I/..SOO..L.I/J.SS...L.#/JJJSTZZLL#/####TTZZ##/####T#####/#####.####"], ["Plate TD 1", ".........I/.........I/OOJJSS..LI/OOJSS...LI/##J##TZZLL/#####TTZZ#/#####T####/######.###"], ["Plate TD 2", "..LL....../..IL....../OOILSS...J/OOISS....J/##I##TZZJJ/#####TTZZ#/#####T####/######.###"], ["Plate TD 10", ".........#/.........#/######..##/#####TTT##/######T###"], ["Plate TD 11", "......OO../......OO.#/.......JJ#/######TJ##/#####TTJ##/######T###"], ["Plate TD 12", ".......Z../......ZZ../......ZI.#/.......I.#/######TI##/#####TTI##/######T###"], ["Plate TD 13", "......OO../......OOZ#/.......ZZ#/######TZ##/#####.TT##/######T###"], ["Plate TD 14", ".........I/.........I/.........I/..JJSS...I/OOJSSL..Z#/OOJLLL.ZZ#/######.Z##/#####TTT##/######T###"], ["Plate TD 15", ".........I/.........I/.........I/..LLLJ...I/OOLSSJ..Z#/OOSSJJ.ZZ#/######.Z##/#####TTT##/######T###"], ["Plate TD 24", "..##....../..##....JJ/######..J#/#####TTTJ#/######T###"], ["Plate TD 25", "........LL/..##....IL/..##....IL/######..I#/#####TTTI#/######T###"], ["Plate TD 26", "..##..ZZ../..##...ZZ./######TOO#/#####TTOO#/######T###"], ["Plate TD 27", "..##..LL../..##...LJ./######TLJ#/#####TTJJ#/######T###"], ["Plate TD 28", "......OO../..##..OO../..##...S../######TSS#/#####.TTS#/######T###"], ["Plate TD 29", ".....Z..../OO##ZZ..../OO##ZTTTSS/######TSS#/#####....#/######.###"], ["Plate TD 30", ".OOL....../IOOL....../IJJLLZ..../IJ##ZZ..../IJ##ZTTTSS/######TSS#/#####....#/######.###"], ["Plate TD 31", "..I......./.JIL....../.JIL....../JJILLZ..../OO##ZZ..../OO##ZTTTSS/######TSS#/#####....#/######.###"], ["Plate TD 32", "..#......./.###....../.###....../######...Z/######..ZZ/#####TTTZ#/######T###"], ["Plate TD 33", "JJ#..Z..../J###ZZ..S./J###ZTTTSS/######TLLS/######..L./#####...L#/######.###"], ["Polymer T-Spins 2", "####....../#........./##T......./#TT#######/##T#######"], ["Polymer T-Spins 3", "..####..../..#......./####T...../###TT#####/####T#####"], ["Polymer T-Spins 4", "....####../.......#../####T#####/###TT#####/####T#####"], ["Polymer T-Spins 6", "...S....../#ZZSS...../#LZZS...../#L......../#LLT....../##TT######/###T######"], ["Polymer T-Spins 7", "...S....../...SS...../#LLLS...../#L......../###T....../##TT######/###T######"], ["Polymer T-Spins 8", "..ZZ....../LLLZZ...../L#......../###T....../##TT######/###T######"], ["Polymer T-Spins 9", "..JJJ...../IIIIJ...../##......../###T....../##TT######/###T######"], ["Polymer T-Spins 11", "..SLL...../J.SSL...../JJJSL...../##......../###T....../##TT######/###T######"], ["Polymer T-Spins 12", "####....../#.....####/##T..#####/#TT#######/##T#######"], ["Polymer T-Spins 14", "...SS...../..SS....../####TIIII#/#JJJTT####/###JT#####"], ["Polymer T-Spins 15", ".......ZZ./#####TTTZZ/##IIIIT###/####..####"], ["Polymer T-Spins 16", "L.......S./L.......SS/LLIIIITTTS/#####JJT##/##...J.###/####.J####"], ["Polymer T-Spins 17", "L........./L.....IIII/LL##TTTZOO/#####TZZOO/##....Z###/####..####"], ["Polymer T-Spins 18", "I........./I........./I........L/I....ZZLLL/###TTTZZ##/####TSS###/#...SS####/###..#####"], ["Polymer T-Spins 19", "#S.......#/#SS......#/#LS....###/#LTTT#####/#LLT######/###..#####"], ["Polymer T-Spins 23", "#####..###/###....###/####T#####/###TT#####/####T#####"], ["Polymer T-Spins 26", "###......./#........./##T......./##TT######/##T#######"], ["Polymer T-Spins 28", "#LLL....../#L......../#OOT....../#OOTT#####/###T######"], ["Polymer T-Spins 29", "IIII....../#S......../#SST....../##STT#####/###T######"], ["Polymer T-Spins 30", "SZZ......./SSZZ....../#S......../###T....../###TT#####/###T######"], ["Polymer T-Spins 31", ".J......../.JJJ....../OO......../OO#T....../###TT#####/###T######"], ["Polymer T-Spins 33", "..LL....../.OOL....../.OOL....../##......../###T....../###TT#####/###T######"], ["Polymer T-Spins 34", "####....../##......##/###TIIII##/###TT#####/###T######"], ["Polymer T-Spins 35", "####..ZZ../##....LZZ#/###TLLL###/###TT#####/###T######"], ["Polymer T-Spins 36", "###......./#........./##T.##..##/##TT######/##T#######"], ["Polymer T-Spins 39", "L.....OO../L.....OO.#/LLZZTTTSS#/###ZZTSS##/#....#####/###.######"], ["Polymer T-Spins 40", "J.....ZZLL/JJJSTTTZZL/###SST###L/#...S#####/###.######"], ["Polymer T-Spins 41", "L........./L...JJJOO./LLTTTZJOO#/###TZZ####/#...Z#####/###.######"], ["Polymer T-Spins 42", "###......./#....#####/##T.######/##TT######/##T#######"], ["Polymer T-Spins 43", "...ZZ...../....ZZ..OO/###TIIIIOO/#..TT#####/###T######"], ["Polymer T-Spins 44", ".JJ......./.J.......L/SJT##ZZLLL/SSTT##ZZ##/#ST#######"], ["Polymer T-Spins 47", "###......./#........./#T......../#TT#######/#T########"], ["Polymer T-Spins 49", ".LLL....../.L......../OOT......./OOTT######/##T#######"], ["Polymer T-Spins 50", "IIII....../JJ......../J#T......./J#TT######/##T#######"], ["Polymer T-Spins 51", "SZZ......./SSZZ....../#S......../##T......./##TT######/##T#######"], ["Polymer T-Spins 52", "..S......./..SS....../LLLS....../L#......../##T......./##TT######/##T#######"], ["Polymer T-Spins 54", ".SLL....../.SSL....../##SL....../##......../##T......./##TT######/##T#######"], ["Polymer T-Spins 58", ".......S../J......SS./JJJZZTTTSL/####ZZTLLL/##....####/###..#####"], ["Polymer T-Spins 59", "I........./IL......../IL...ZZ.../ILLTTTZZ##/####TLLL##/##...L####/###..#####"], ["Polymer T-Spins 60", "J....LL.../JJJTTTLOO#/####TZLOO#/##..ZZ####/###.Z#####"], ["Polymer T-Spins 62", "..L....Z../OOL...ZZ../OOLL..ZJ##/IIIITTTJ##/#####TJJ##/###...SS##/####.SS###"], ["Polymer T-Spins 64", "...L....../I..L....../I..LLZ..../I...ZZ..../ISSTZOO###/SS.TTOO###/###TJ#####/#...J#####/##.JJ#####"], ["Polymer T-Spins 65", "...#....../#..#....../#..###..../#TTT##IIII/##T#######/#...######/##.#######"], ["Polymer T-Spins 67", ".....OO.../I....OO.../I.....L.../IS.JJ.L.../ISSJ..LL##/##SJTTTZ##/#####TZZ##/###...Z###/####..####"], ["Polymer T-Spins 70", "###..##.../###..##.##/###...####/#####T####/####TT####/#####T####"], ["Polymer T-Spins 74", "........##/........##/.........#/########T#/#######TT#/########T#"], ["Polymer T-Spins 104", "####....../#........./##T......./#TT#######/##T#######/###..#####/###.######"], ["Polymer T-Spins 108", "....####.#/......####/......####/####TTT###/#####T####/####..####/#####.####"], ["Polymer T-Spins 109", "....####.#/......####/.....T####/####TT####/#####T####"], ["Polymer T-Spins 111", ".Z...#####/ZZ....####/ZIIII.####/####TTT###/#####T####/####..####/#####.####"], ["Polymer T-Spins 112", "..L......./LLL..#####/OOJ...####/OOJJJ.####/####TTT###/#####T####/####..####/#####.####"], ["Polymer T-Spins 113", "....JJJ.../......J.../......OO##/####..OO##/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 114", "....###.../......#.../.....T####/####TT####/#####T####"], ["Polymer T-Spins 115", ".....SSZ../....SSZZ../......Z#../......####/####..####/###TTT####/####T#####/#####.####"], ["Polymer T-Spins 116", ".....###../....####../......##../.....T####/####TT####/#####T####"], ["Polymer T-Spins 117", ".Z...##.../ZZ....#.../ZIIII.####/####..####/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 118", "..L......./LLL..##.../OOJ...#.../OOJJJ.####/####..####/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 119", ".Z...##.../ZZ....#.../ZIIII.####/####..####/###TTT####/####T#####/#####.####"], ["Polymer T-Spins 120", "..L......./LLL..##.../OOJ...#.../OOJJJ.####/####..####/###TTT####/####T#####/#####.####"], ["Polymer T-Spins 122", ".....#####/.......###/......####/####TTT###/#####T####/####..####/#####.####"], ["Polymer T-Spins 123", ".....#####/.......###/.....T####/####TT####/#####T####"], ["Polymer T-Spins 124", ".....JJJ../.......J../......OO##/####..OO##/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 125", ".....###../.......#../.....T####/####TT####/#####T####"], ["Polymer T-Spins 126", "......SSZ./.....SSZZ./.......Z#./......####/####..####/###TTT####/####T#####/#####.####"], ["Polymer T-Spins 127", "......###./.....####./.......##./.....T####/####TT####/#####T####"], ["Polymer T-Spins 129", ".....#..../....##..../....####../.......#../......####/####TTT###/#####T####/#####..###/#####.####"], ["Polymer T-Spins 130", ".....#..../....##..../....####../.......#../.....T####/#####TT###/#####T####"], ["Polymer T-Spins 132", "....SS..../LLLSS...../LIIII.####/####TTT###/#####T####/#####..###/#####.####"], ["Polymer T-Spins 133", "....SS..../OOJSS...../OOJJJ.####/####TTT###/#####T####/#####..###/#####.####"], ["Polymer T-Spins 134", "....IIII../.......SS./......SS#./#####..###/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 135", "....####../.......##./.....T###./#####TT###/#####T####"], ["Polymer T-Spins 136", ".....Z..../....ZZSS../....ZSSJ../.......J../......JJ../#####..###/#####TTT##/######T###/#####.####"], ["Polymer T-Spins 137", ".....#..../....####../....####../.......###/.....T####/#####TT###/#####T####"], ["Polymer T-Spins 139", "....SS..../LLLSS...../LIIII.####/#####..###/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 140", "....SS..../OOJSS...../OOJJJ.####/#####..###/####TTT###/#####T####/#####.####"], ["Polymer T-Spins 142", "....SS..../LLLSS...../LIIII.####/#####..###/#####TTT##/######T###/#####.####"], ["Polymer T-Spins 143", "....SS..../OOJSS...../OOJJJ.####/#####..###/#####TTT##/######T###/#####.####"], ["Polymer T-Spins 145", "LLL....JJ./LZ.....JOO/ZZ.IIIIJOO/Z#.TTT####/##..T.####/####..####/#####.####"], ["Polymer T-Spins 150", ".....Z..../....ZZ..../....Z...S./..IJJ...SS/..IJ.....S/..IJL.####/OOI#L...##/OO##LL.T##/######TT##/#######T##"], ["Polymer T-Spins 151", "LL...#..S./ILOO##..SS/ILOO#...#S/IJ###TZZ##/IJ##TT.ZZ#/JJ###T####/#####...##/######.###"], ["Polymer T-Spins 152", "IJJJ....../IOOJ....../IOOS....LL/IZZSS....L/##ZZS#..#L/######..##/#####TTT##/######T###/#####...##/######.###"], ["Polymer T-Spins 155", "####....../####....#./####....##/####.....#/####..##.#/#####....#/######T..#/######TT##/######T###/#######..#/#######.##"], ["Polymer T-Spins 156", "####....../####....#./####....##/####.....#/####..##.#/#####....#/#######T.#/#######TT#/#######T##"], ["Polymer T-Spins 157", "####....../####....#./####....##/####.....#/########T#/#######TT#/########T#"], ["Polymer T-Spins 162", "#####....#/#####....#/####.....#/####.###.#/####.....#/####..T###/######TT##/######T###/####..####/#####.####"], ["Polymer T-Spins 163", "#####....#/#####....#/####.....#/####.###.#/####.....#/####.T####/####TT####/#####T####"], ["Polymer T-Spins 165", "#####....#/#####....#/####.....#/####T#####/####TT####/####T#####"], ["Potatospin 0", "S........./SS...ZZ.../LS....ZZ../LTTT.JJJOO/LLTIIIIJOO"], ["Potatospin 9", "..##....../###......./###.##...#/###..###.#/###..#####/###TTT####/####T#####"], ["Potatospin 11", "..##....../###......./###.##...#/###..###.#/###.T#####/###TTT####/####.#####"], ["Potatospin 15", "I........./I....LL.../I.....L.../I..SZZL.../#..SSZZOOJ/##..S##OOJ/##.TTT##JJ/####T#####"], ["Potatospin 21", "..##....../###......./###T######/###TT#####/###T.#####"], ["Potatospin 41", ".SSZ....../SSZZ....../OOZ.....LL/OO##...JIL/###....JIL/###T##JJI#/###TT###I#/###T.#####"], ["Potatospin 42", ".ZOO....../ZZOO....../ZSS.....LL/SS##...JIL/###....JIL/###T##JJI#/###TT###I#/###T.#####"], ["Potatospin 44", "IJJZ....../IJZZ....../IJZ.....LL/I###...OOL/####...OOL/###TTTSS##/####TSS###/###....###/####.#####"], ["Potatospin 45", "I........./IJJZ....../IJZZ....../IJZ.....LL/####...OOL/####...OOL/###TTTSS##/####TSS###/####...###/###....###/####.#####"], ["Pseudo-PC 3", "I.....S.../I.....SS../IOO....SLL/IOO...JJJL/##TTTZ##JL/###TZZ####/####Z.####/###.######"], ["Pseudo-PC 5", ".Z......../ZZ..JJJ..I/Z.....JS.I/#OO...#SSI/#OOL..##SI/###LTTT###/###LLT####/#####.####/###.######"], ["Pseudo-PC 13", "I........./I.....JJ../IOO...JSLL/IOO...JSSL/##TTTZ##SL/###TZZ####/####Z.####/###.######"], ["Pseudo-PC 19", ".......#../#.....##../##...###../##...###../##...#####/##....####/#####T####/####TT####/#####T####/###.######"], ["Pseudo-PC 23", "J........./JJJ...SZZ./LL....SSZZ/#L.IIIISOO/#L....##OO/##...T####/####TT####/#####T####/###.######"], ["Pseudo-PC 25", "......LLLI/ZZ....LOOI/#ZZ..JJOOI/###..J###I/##...J####/##T#######/##TTSS####/##TSS#####/###.######"], ["Pseudo-PC 37", "JJ......../J....OOLL./JI..SOOZL./#I..SSZZL#/#I...SZ###/#I##.#####/###..#####/##TTT#####/###T######/####.#####/###.######"], ["Pseudo-PC 41", "..L..JJ.../LLL..JS.../#I...JSSOO/#ITZZ##SOO/#ITTZZ####/#IT#######/###.######"], ["Pseudo-PC 45", "..L......./LLL..OO.SS/#I...OOSS#/#ITZZ##JJ#/#ITTZZ#J##/#IT####J##/###.######"], ["Pseudo-PC 46", ".SS......./SSL......./LLL..OO.../#I...OO..#/#ITZZ##JJ#/#ITTZZ#J##/#IT####J##/###.######"], ["Pseudo-PC 47", ".....S..../.....SS.../..L...S.../LLL..OO.../#I...OO..#/#ITZZ##JJ#/#ITTZZ#J##/#IT####J##/###.######"], ["Pseudo-PC 53", "L........./L.....ZZ../LL..JJJZZ./OO...IJ##./OOSSTI####/#SSTTI####/####TI####/###.######"], ["Pseudo-PC 65", "....OO..../....OOZZ../L...JJJZZ./L....IJ##./LLSSTI####/#SSTTI####/####TI####/###.######"], ["Pseudo-PC 71", ".......Z../......ZZ../......ZOO./L...JJJOO./L....IJ##./LLSSTI####/#SSTTI####/####TI####/###.######"], ["Pseudo-PC 78", ".Z......LL/ZZ......IL/ZS....OOIL/#SS...OOIJ/##S..###IJ/###.T###JJ/##..TT####/####T#####/###.######"], ["Pseudo-PC 84", "ZZ.....J../SZZ....JJJ/SS.....LLL/#S.IIIILOO/#.....##OO/##...T####/####TT####/#####T####/###.######"], ["Pseudo-PC 85", "IIII....../JJJ...LZZ./##J.LLL#ZZ/###..OO###/##...OO###/##T#######/#TT.SS####/##TSS#####/###.######"], ["Pseudo-PC 88", ".....Z..J./....ZZ..J./L...ZZZJJ./L....IZZOO/LLSSTI##OO/#SSTTI####/####TI####/###.######"], ["Pseudo-PC 89", "L........./L.....ZZ../LL..JJJZZ./OO...IJZZ./OOSSTI##ZZ/#SSTTI####/####TI####/###.######"], ["Pseudo-PC 95", "..OO....../S.OO....../SSJ......./#SJZZIIIIL/#JJ.ZZ#LLL/###..#####/###TTT####/####T#####/###.######"], ["Pseudo-PC 96", "LLL......./LOO......I/JOO....S.I/JJJ....SSI/##TTTZ##SI/###TZZ####/####Z.####/###.######"], ["Pseudo-PC 104", ".......S../I......SS./I.......S./I.....JJJ./I.Z...LLJ./#ZZ....LOO/#Z....#LOO/###.T#####/###.TT####/####T#####/###.######"], ["Pseudo-PC 105", "......SSOO/ZZ...SS#OO/#ZZ....##I/#JJ..LLL#I/#J...L###I/#J#...###I/###T...###/##TT..####/###T######/###.######/###.######"], ["Quick Tower 15", "...JJ...../...J....../OOSJTZZLLI/OOSSTTZZLI/###STS##LI/.###.SS##I/.###..S###/.###.#####"], ["Quick Tower 16", "...##...../I..#....../I###T#####/I###TT####/I###T#####"], ["Rabbit Stacking 2", "S........I/SS.......I/#S..JJ..LI/#OO.J...LI/#OO#JTZZLL/#####TTZZ#/#####T####/######.###"], ["Rabbit Stacking 5", "#LLIOOJJZ#/##LIOOJZZ#/##LI##JZ##/###I#TTT##/######T###"], ["Rabbit Stacking 14", ".........I/..OO.....I/#.OOJJ..LI/#.SSJ...LI/#SS#JTZZLL/#####TTZZ#/#####T####/######.###"], ["Rabbit Stacking 20", "S...LL..../SS..IL..../#S..IL...J/#OO.I....J/#OO#ITZZJJ/#####TTZZ#/#####T####/######.###"], ["Rabbit Stacking 26", "....LL..../..OOIL..../#.OOIL...J/#.SSI....J/#SS#ITZZJJ/#####TTZZ#/#####T####/######.###"], ["Rabbit Stacking 36", "##.....###/##.....###/####..####/####...###/######T###/#####.TT##/######T###"], ["Rabbit Stacking 43", "JJ......../JOO......Z/JOO.....ZZ/#IIIIL..Z#/##SLLL...#/##SS##T.##/###S#TT.##/######T###"], ["Rabbit Stacking 45", "IS......../ISS......Z/IJS.....ZZ/IJJJOO..Z#/LL##OO...#/#L####T.##/#L###TT.##/######T###"], ["Rabbit Stacking 52", ".........J/.........J/I..OO...JJ/ILSOOZ...#/ILSSZZT.##/ILLSZTT.##/######T###"], ["Rabbit Stacking 57", ".....Z...#/....ZZ..##/IIIIZTTT##/######T###"], ["Reliable TSD 1", ".........I/......Z..I/.....ZZ..I/JJJOOZTTTI/LLJOO#ST##/#L.###SS##/#L.####S##"], ["Reliable TSD 8", ".....Z..OO/I..LZZ..OO/ILLLZSTTT#/IJJJ#SST##/I..J##S.##"], ["Reliable TSD 12", ".........I/......Z..I/.....ZZ..I/LLLOOZTTTI/LJJOO#ST##/#J.###SS##/#J.####S##"], ["Reliable TSD 15", "........OO/JJSS....OO/JSSLZZTTT#/JLLL#ZZT##/IIII##..##"], ["Reliable TSD 21", "....I...../JJLLI..ZZ./JOOLI...ZZ/JOOLISST##/####SSTT##/######.T##"], ["Reliable TSD 23", "I........./IJJLL..ZZ./IJOOL...ZZ/IJOOLSST##/####SSTT##/######.T##"], ["Reliable TSD 33", ".........J/.........J/L..OO...JJ/LZZOOSTTT#/LLZZ#SST##/IIII##S.##"], ["Ridge Spin 0", "I........./IJJT....../IJTT...Z../IJLTSSZZOO/LLLSS.Z.OO"], ["Ridge Spin 1", "OOJ.Z...../OOJZZ....I/#JJZ...LLI/####STTTLI/####SST#LI/#####S#.##"], ["Ridge Spin 2", "I........./I........./IOO.Z...S./IOOZZ...SS/###Z#JTTTS/#####JLLL#/####JJL###/#######T##"], ["Ridge Spin 3", "OO......../OOZ.....JI/#ZZ.....JI/#ZTTTLSJJI/###T#LSS#I/#####LLS##"], ["Ridge Spin 10", ".SS......./SSZ.....JI/#ZZ.....JI/#ZTTTOOJJI/###T#OOL#I/#####LLL##"], ["Ridge Spin 18", "L........./L........./LLZ......I/#ZZ...SS.I/#ZTTTSSJJI/###T#OOJ#I/#####OOJ##"], ["Ridge Spin 27", ".........I/..L......I/LLL......I/#OOJJ...SI/#OOJTTTZSS/###J#TZZ#S/#####.Z.##"], ["Ridge Spin 38", "L........./LZZ......./LLZZ.....I/#OOJJ....I/#OOJTTTSSI/###J#TSS#I/#####...##"], ["Rubber Fang 1", "........LL/IJJZ...OOL/IJZZ...OOL/IJZ...####/ISS#....##/SS##...T##/######TT##/#######T##"], ["Rubber Fang 2", "........ZJ/ILOO...ZZJ/ILOO...ZJJ/ILL...####/ISS#....##/SS##...T##/######TT##/#######T##"], ["Rubber Fang 3", "I........./IJJZ..S.OO/IJZZ..SSOO/IJZ....S##/####...###/####...###/###TTT####/####TLLL##/####.L.###"], ["Rubber Fang 4", "ZZ.......I/SZZ....LLI/SSOO....LI/#SOO....LI/####..#.##/####..####/###....###/####JJT###/####JTT###/####J#T###"], ["Rubber Fang 5", "OO.......I/OOS....LLI/ZZSS....LI/#ZZS....LI/####..#.##/####..####/###....###/####JJT###/####JTT###/####J#T###"], ["Rubber Fang 6", "I........./I........./ISZZ....../ISSZZ...../##SOO....#/###OO..###/####....##/####TJJJ##/####TT#J##/####TL####/###LLL.###"], ["Rubber Fang 7", "..I......./LLI.Z...../#LIZZ...../#LIZOO..../####OO..../#####TTTSS/#####JTSS#/#####J.###/####JJ..##/######.###"], ["Rubber Fang 8", "..#......./###.#S..../#####SS.../######S.../######..../######T###/######TT##/######T###"], ["Rubber Fang 9", "........LL/IJJZ...OOL/IJZZ...OOL/IJZTTTSS##/####TSS###/####...###/###...####/####....##/####...###"], ["Rubber Fang 11", "........LL/IJJZ...OOL/IJZZ...OOL/IJZTTTSS##/####TSS###/####...###/####...###/###...####/####....##/####...###"], ["Rubber Fang 12", "........##/####...###/####...###/####...###/###TTT####/####TLLL##/####.L.###"], ["Ruby Stacking 2", "......OOLL/......OOLL/......LLLL/.SS....JJJ/SSIIIIT##J/###ZZTT###/####ZZT###/#####.####"], ["Ruby Stacking 3", "......JJOO/......JLOO/......JLLL/.SS....LLL/SSIIIIT##L/###ZZTT###/####ZZT###/#####.####"], ["Ruby Stacking 8", "......LSLL/......LSSL/......LLSL/OO.....JJJ/OOIIIIT##J/###ZZTT###/####ZZT###/#####.####"], ["Ruby Stacking 13", "......OOLL/......OOLL/......LLLL/.SS...IJJJ/SSTTTZI##J/###TZZI###/####Z.I###/#####.####"], ["Ruby Stacking 14", "......JJOO/......JLOO/......JLLL/.SS...ILLL/SSTTTZI##L/###TZZI###/####Z.I###/#####.####"], ["Ruby Stacking 19", "LOO......./LOO....JJJ/LLZZ...##J/###ZZ..###/####TTT###/#####T####"], ["SBSD 18", "SIIIIL..OO/SSJLLL..OO/#SJZZTTT##/#JJ#ZZT###/######...#/#######.##"], ["SBSD 24", "LLLJJJ..../LIIIIJ..../#OOZZTTT##/#OO#ZZT###/######...#/#######.##"], ["SBSD 30", "LLL......J/LSS......J/SSIIII..JJ/#OOZZTTT##/#OO#ZZT###/######...#/#######.##"], ["SBSD 31", "LLL......J/LSS......J/SSIIII..JJ/######TTT#/#######T##"], ["SBSD 39", "...S....../...SS...../..IJS...OO/LLIJJJ..OO/#LIZZTTT##/#LI#ZZT###/######...#/#######.##"], ["SBSD 40", "...S....../...SS...../..IJS...OO/LLIJJJ..OO/######TTT#/#######T##"], ["SBSD 54", "IIII....../LLJJ....../#LJTTTSS##/#LJ#TSS###/######...#/#######.##"], ["SBSD 60", "L........./LZZ......J/LLZZ.....J/IIII....JJ/#OOTTTSS##/#OO#TSS###/######...#/#######.##"], ["SBSD 61", "I........./IOO......J/IOOZ.....J/ILZZ....JJ/#LZTTTSS##/#LL#TSS###/######...#/#######.##"], ["SBSD 62", "I........./IOO......J/IOOZ.....J/ILZZ....JJ/######TTT#/#######T##"], ["SBSD 70", "L........./LZZ......./LLZZ....../IIII....../#OOTTTSS##/#OO#TSS###/######...#/#######.##"], ["SBSD 71", "I........./IOO......./IOOZ....../ILZZ....../#LZTTTSS##/#LL#TSS###/######...#/#######.##"], ["SBSD 72", "I........./IOO......./IOOZJ...../ILZZJJJ.../######TTT#/#######T##"], ["SBSD 97", "...Z..SS../.LZZ.SS.../#LZTTT#.##/#LL#T#####/#######..#/#######.##"], ["SBSD 98", "......SS../IIII.SS.../#OOTTT#.##/#OO#T#####/#######..#/#######.##"], ["SBSD 99", ".I....SS../.IJJ.SS.../#IJTTT#.##/#IJ#T#####/#######..#/#######.##"], ["SBSD 100", "......SS../LLJJ.SS.../#LJTTT#.##/#LJ#T#####/#######..#/#######.##"], ["SBSD 101", ".J....SS../.JJJ.SS.../#OOTTT#.##/#OO#T#####/#######..#/#######.##"], ["SBSD 102", "...L..SS../.LLL.SS.../#OOTTT#.##/#OO#T#####/#######..#/#######.##"], ["SBSD 103", "OO......../OO......../SIIIIL..../SSJLLL..../#SJZZTTT##/#JJ#ZZT###/######...#/#######.##"], ["SBSD 105", ".SS......Z/SSL.....ZZ/##L.OO..ZI/##LLOO...I/######JJTI/######JTTI/######J.T#/#######.##"], ["SBSD 106", "OO......../OOJJZ...../##JZZSS..I/##JZSS...I/######TLLI/######TTLI/######T.L#/#######.##"], ["SDPC Spin 3", ".........I/.J.....OOI/.J....SOOI/JJ.L..SS#I/#LLLTTTS##/###ZZT####/###.ZZ####"], ["SDPC Spin 5", "........S./..Z.....SS/IZZ....OOS/IZ.....OO#/I#TLLJJ###/I#TTLJ####/##T#LJ####/###.######"], ["SDPC Spin 6", "..Z......./IZZ..OO.SS/IZ...OOSS#/I#TLLJJ###/I#TTLJ####/##T#LJ####/###.######"], ["SDPC Spin 7", "........OO/..Z.....OO/IZZ.....SS/IZ.....SS#/I#TLLJJ###/I#TTLJ####/##T#LJ####/###.######"], ["SDPC Spin 8", ".......S.I/.......SSI/......LLSI/OOZZTTTL#I/OO#ZZTJL##/###...J###/##...JJ###/###.######"], ["SDPC Spin 9", "......S.../......SS.Z/I....LLSZZ/I.....L#Z#/IOOJJ.L###/IOOJ..####/###J..####/##TTT#####/###T######"], ["SDPC Spin 10", "......#.../......##.#/#OO..#####/#OO...####/#####T####/####TT####/####.T####"], ["SDPC Spin 11", ".........Z/I.SS..JJZZ/ISS...J#Z#/IOO.LLJ###/IOO..L####/###..L####/##TTT#####/###T######"], ["SDPC Spin 12", ".........#/#.##..####/###...####/###T######/###TT#####/###T.#####"], ["SDPC Spin 13", "..ZZ....../TTTZZSS..#/#T##SS####/###...####/###.######/###..#####/###..#####"], ["SDPC Spin 14", "I........./IJJ....LLL/IJ...ZSLOO/IJ#.ZZSSOO/###.Z##S##/##TTT#####/###T######"], ["SDPC Spin 16", "I.....Z.../IJJ..ZZLLL/IJ...ZSLOO/IJ#...SSOO/###..##S##/##TTT#####/###T######"], ["SDPC Spin 18", "JJZ....LLL/JZZ...SLOO/JZ#...SSOO/###..##S##/##TTT#####/###T######"], ["SDPC Spin 19", "LOO....JJJ/LOO...SZZJ/LL#...SSZZ/###..##S##/##TTT#####/###T######"], ["SDPC Spin 22", "I........./I........./I.Z...OOS./IZZ..JOOSS/#Z...JLLLS/###.JJL###/##TTT#####/###T######/###.######"], ["SDPC Spin 23", "I........./I........./I.Z...OOS./IZZ..JOOSS/#ZTTTJLLLS/###TJJL###/##...#####/###.######/###.######"], ["SDPC Spin 24", ".....Z..../S...ZZI.LL/SS..ZJIOOL/#S...JIOOL/###.JJI###/##TTT#####/###T######/###.######"], ["SDPC Spin 25", ".....Z..../S...ZZI.LL/SS..ZJIOOL/#STTTJIOOL/###TJJI###/##...#####/###.######/###.######"], ["SDPC Spin 26", ".....Z...I/S...ZZ.OOI/SS..ZJ.OOI/#S...JLLLI/###.JJL###/##TTT#####/###T######/###.######"], ["SDPC Spin 27", ".....Z...I/S...ZZ.OOI/SS..ZJ.OOI/#STTTJLLLI/###TJJL###/##...#####/###.######/###.######"], ["SDPC Spin 28", ".....Z..../S...ZZIOO./SS..ZJIOOL/#S...JILLL/###.JJI###/##TTT#####/###T######/###.######"], ["SDPC Spin 29", ".....Z..../S...ZZIOO./SS..ZJIOOL/#STTTJILLL/###TJJI###/##...#####/###.######/###.######"], ["SDPC Spin 30", "I......JJJ/I......SSJ/ILLL..SS##/IL#...OO##/###TZZOO##/##TT.ZZ###/###T######"], ["SDPC Spin 35", "I........./IJJ....LLL/IJ...ZSL##/IJ#.ZZSS##/###.ZOOS##/##TTTOO###/###T######"], ["SDPC Spin 36", "I........./IJJ....LLL/IJ...ZZL##/IJ#.OOZZ##/###.OOSS##/##TTTSS###/###T######"], ["SDT Cannon 0", "........OO/........OO/.........Z/.J..SST.ZZ/.J.SSTT.ZL/JJIIIITLLL"], ["SDT Cannon 2", "........Z./.......ZZ./.......ZOO/........OO/.L...JJ.##/IL...J..##/ILLSSJTTT#/I#SS###T##/I#.####.##"], ["SDT Cannon 4", ".......OO./.......OO./.......ZZ./........ZZ/.L...JJ.##/IL...J..##/ILLSSJTTT#/I#SS###T##/I#.####.##"], ["SDT Cannon 6", ".......LLL/.......LOO/........OO/.....JJ.##/IS..ZJ..##/ISSZZJTTT#/I#SZ###T##/I#.####.##"], ["SDT Cannon 8", ".......S../.......SS./........S./.OO..JJ.##/IOO.ZJ..##/ILLZZJTTT#/I#LZ###T##/I#L####.##"], ["SIO loop 2", "JJ......../JOO...SLLI/JOO...SSLI/##ZZTTTSLI/###ZZT###I"], ["SIO loop 4", "JJ.......I/JOO...SLLI/JOO...SSLI/##ZZTTTSLI/###ZZT####/###...####"], ["SIO loop 21", "JJ.......I/JOO...SLLI/JOO...SSLI/JJZZTTTSLI/JOOZZTSLLI/JOO...SSLI"], ["SIO loop 22", ".........I/JJ.......I/JOO...SLLI/JOO...SSLI/JJZZTTTSLI/JOOZZTSLLI/JOO...SSLI/JOO...SSLI"], ["SIO loop 25", ".JJ......./IJOO...SLL/IJOO...SSL/I##ZZTTTSL/I###ZZT###"], ["SIO loop 27", "IJJ......./IJOO...SLL/IJOO...SSL/I##ZZTTTSL/####ZZT###/####...###"], ["SIO loop 28", "I........./IJJ......./IJOO...SLL/IJOO...SSL/###ZZTTTSL/####ZZT###/####...###/####...###"], ["SIO loop 40", "I........./I........./IJJ......./IJOO...SLL/#JOO...SSL/###ZZTTTSL/####ZZT###/####...###/####...###/####...###"], ["ST Spin 1", "........S./L.....ZZSS/L.J.TTTZZS/LLJJJTIIII"], ["ST Spin 5", "......ZS.I/JJ...ZZSSI/J....ZOOSI/JTLL##OO#I/#TTL######/#T#L######"], ["ST Spin 6", "......SS.I/JJ...SSOOI/J....ZZOOI/JTLL##ZZ#I/#TTL######/#T#L######"], ["ST Spin 7", "......OO.I/JJ...SOOZI/J....SSZZI/JTLL##SZ#I/#TTL######/#T#L######"], ["ST Spin 8", "......ZZ.I/JJ...OOZZI/J....OOSSI/JTLL##SS#I/#TTL######/#T#L######"], ["ST Spin 11", "........OO/I.......OO/I..ZZ...LL/I...ZZ.SSL/IJJT##SS#L/#JTT######/#J#T######"], ["ST Spin 14", "I......L../I..ZZLLLS./I...ZZOOSS/IJJT##OO#S/#JTT######/#J#T######"], ["STMB Cave 24", ".J.Z...LLL/.JZZ...LOO/JJZTTTSSOO/####TSS###/#####...##/######.###/####...###/###...####/####.#####/####.#####"], ["STMB Cave 25", ".#.#...###/.###...###/#####TTT##/######T###/####...###/###...####/####.#####/####.#####"], ["STMB Cave 26", ".#.#...###/.###...###/####...###/###TTT####/####T#####/####.#####"], ["STMB Cave 27", ".......ZZ./#IIIITTTZZ/###LLLT###/###L...###/####...###/####...###"], ["STMB Cave 28", "...Z...J../..ZZ...JS./##ZTTTJJSS/####TIIIIS/####...###/####...###/####...###/####...###"], ["STMB Cave 30", ".......OO./.......OO#/#ZZZZTTT##/##ZZZZT###/##.....###/####...###/######.###/######.###"], ["STMB Cave 31", ".Z......../ZZ......../ZTTTSSSSSS/##TSSSSSS#/##.......#/##..##..##/##...#.###/###.######"], ["STMB Cave 32", "L.....S.../L.....SSOO/LLZZTTTSOO/LLLZZT####/L.....####/##..######/##..######/##..######"], ["STMB Cave 34", "....Z...../...ZZ...../###ZTTTSS#/#####TSS##/####....##/####.#####/####..####/####.#####"], ["STMB Cave 37", "##OO..JJJ#/##OO...SJ#/###....SS#/###ZZTTTS#/####ZZT###/####...###/####.#####"], ["STMB Cave 38", "####..####/####..J###/###TTTJ###/####TJJ###/####.#####"], ["STMB Cave 40", "......S.##/JJZ...SS##/JZZ....S##/JZTTTSS###/#OOTSS####/#OO...####/####..####/####..####/####.#####"], ["STMB Cave 41", "......#.##/###L..####/###LTTT###/###LLT####/####..####/####..####/####.#####"], ["STMB Cave 44", ".....OO.../JJ...OO.../JZZTTTSS##/J#ZZTSS###/##....####/#...######/##.#######/##...#####/###..#####/###..#####/####.#####"], ["STMB Cave 45", ".....##.../##...##.../##....####/#TTT######/##T#######/##...#####/###..#####/###..#####/####.#####"], ["STMB Cave 46", ".....##.../##L..##.../##LTTT####/##LLT#####/###..#####/###..#####/####.#####"], ["STMB Cave 47", "....S...../....SS####/ZZTTTS####/#ZZTOO####/#...OO####/#...######"], ["STMB Cave 48", "OO..S...../OO..SS####/ZZTTTS####/#ZZTJ#####/#...J#####/##.JJ#####"], ["STMB Cave 49", "##..#...../##..######/#TTT######/##T#######"], ["STMB Cave 50", "L........./L...ZZ..../LLTTTZZ###/LLLTOO####/L...OO####/#...######"], ["STMB Cave 51", "OO..ZZ..../OOTTTZZ###/LLLTJ#####/L...J#####/##.JJ#####"], ["STMB Cave 52", "##..##..../#TTT######/##T#######"], ["STMB Cave 53", "...Z....../##ZZ....##/##ZTTTSS##/##OOTSS###/##OO...###"], ["STMB Cave 54", "...Z....../##ZZ....##/##ZTTTSS##/###JTSS###/###JJJ.###"], ["STMB Cave 55", ".....Z..../...#ZZ..../####ZTTT##/######T###"], ["STMB Cave 56", "....Z...../...ZZ...../###ZTTTSS#/#####TSS##/#####...##/#####...##"], ["STMB Cave 57", "....Z...../...ZZ...../###ZTTTSS#/#####TSS##/#####..###/#####..###"], ["STMB Cave 59", ".......ZZ./#IIIITTTZZ/###LLLT###/###L#..###/#####..###/#####..###"], ["STMB Cave 60", ".JJZ....../.JZZ....OO/#JZTTTSSOO/####TSS###/#####..###"], ["STMB Cave 61", "OO......../OOSS...J../#SSTTTZJJJ/####TZZ###/#####Z.###"], ["STSD+ 1", "...#..##../####...###/######.###/#####..###/#####..T##/#####.TT##/#######T##"], ["SZ Cross 3", "....I..ZZ./S...I...ZZ/SSOOIJJTLL/#SOOIJ.TTL/#####J#T#L"], ["SZ Double Triple Setups 20", "..S..ZJJ../I.SSZZJ.../IOOSZ#J.../IOO####.../I#####TTT#/#######T##/#######.#."], ["SZ Double Triple Setups 23", "...OO...../...OO.I.../STTTZJISLL/SSTZZJISSL/.S.ZJJI.SL/##.#######"], ["SZ Double Triple Setups 26", ".OO......./.OO......I/LSTTTZJJZI/LSSTZZJZZI/LLS.Z.JZ.I/###.######"], ["SZ Double Triple Setups 29", "....ZZ..../....IZZ.../LOOJISTTTZ/LOOJISSTZZ/LLJJI.S.Z."], ["SZ Double Triple Setups 32", "......JJ../OO.SS.J.../OOSSZZJTLL/IIII#ZZTTL/#####.#T#L"], ["SZDDT Cannon 0", ".J......../.J......../JJ......../STTTIIIIOO/SSTLLLZZOO/.S.L...ZZ."], ["SZDDT Cannon 5", "......L.../JJ....L.../J#I...LL../J#ISTTTZOO/##ISSTZZOO/.#I#S.Z##."], ["SZDDT Cannon 7", ".....S..../JJ...SS.../J.....S.../JIIIIT#LLL/##ZZTT#LOO/###ZZT##OO/.####.###."], ["SZDDT Cannon 8", ".Z......../ZZ..OOJJJ./ZTTTOO#SJI/##TLLL#SSI/###L..##SI/.####.###I"], ["SZDDT Cannon 9", ".Z....S.../ZZ..OOSSJ./ZTTTOO#SJI/##TLLL#JJI/###L..##.I/.####.###I"], ["SZDDT Cannon 10", "I.SS....../ISS......./I#......../I#TZZJJJOO/##TTZZLJOO/.#T#LLL##."], ["SZDDT Cannon 12", "..Z...LL../.ZZ....L../#Z##SSTLOO/###SSTTJOO/##IIIITJJJ/.########."], ["SZDDT Cannon 13", "..Z...J.../.ZZ...JJJ./#Z##TTTLLI/###SSTOOLI/##SS..OOLI/.########I"], ["SZDDT Cannon 38", "JJ......L./J#I...LLL./J#ISTTTZOO/##ISSTZZOO/.#I#S.Z##."], ["SZDDT Cannon 40", "...L....../JJ.L....../J#ILL...../J#ISTTTZOO/##ISSTZZOO/.#I#S.Z##."], ["SZDDT Cannon 42", "...S....../JJ.SS...../J#ILS...../J#ILTTTZOO/##ILLTZZOO/.#I#..Z##."], ["SZDDT Cannon 44", ".LLL....../.LOO....../.#OO...S.I/.#JJ...SSI/##JZZTTTSI/.#J#ZZT##I"], ["SZDDT Cannon 46", "..SS....J./.SS.....J./.#.....JJI/.#TLL.ZOOI/##TTLZZOOI/.#T#LZ.##I"], ["SZDDT Cannon 48", "..##....#./I##SS...#./I#SSTTT###/I####T####/I#####.###"], ["Sailboat 0", "...LL....I/.TTTLOO..I/ZZTJLOOSSI/.ZZJJJSS.I"], ["Sailboat 2", "..I.Z...LL/OOIZZ....L/OOIZTTTSSL/JJI##TSS.#/J######..#/J#######.#"], ["Sailboat 4", "..#.#...##/#####....#/########T#/#######TT#/########T#"], ["Sailboat 11", "J...Z...LL/JJJZZ....L/IOOZTTTSSL/IOO##TSS.#/I######..#/I#######.#"], ["Sailboat 12", "..J......./..J.Z...LL/.JJZZ....L/IOOZTTTSSL/IOO##TSS.#/I######..#/I#######.#"], ["Sailboat 13", "...LLI..../...ZLIJJ../OOZZLIJTTT/OOZ##IJST#/.######SS#/.#######S#"], ["Sailboat 15", ".....Z..S./.LOOZZ..SS/ILOOZJ...S/ILL##JJJT#/I######TT#/I#######T#"], ["Sailboat 16", ".L......../.L...Z..S./.LL.ZZ..SS/IOO.ZJ...S/IOO##JJJT#/I######TT#/I#######T#"], ["Sailboat 20", "IIII....S./LOOJJ...SS/LOOJZZTTTS/LL#J#ZZT##/#####....#/########.#/#######..#/########.#"], ["Sailboat 21", "L.I......./L.I.....S./LLIJJ...SS/OOIJZZTTTS/OO#J#ZZT##/#####....#/########.#/#######..#/########.#"], ["Sailboat 22", "J........./JJJI....S./LOOI....SS/LOOIZZTTTS/LL#I#ZZT##/#####....#/########.#/#######..#/########.#"], ["Sailboat 23", "JJ......../JS.LLL..../JSSLZI..../OOSZZI..../OO#Z#I..##/#####I...#/########T#/#######TT#/########T#"], ["Sailboat 25", "........S./JJJ.ZI..SS/OOJZZI...S/OO#Z#I..##/#####I...#/########T#/#######TT#/########T#"], ["Sailboat 29", ".........I/ZZ.OO....I/LZZOO....I/LJJJTTTSSI/LL#J#TSS##/#####....#"], ["Sailboat 30", ".........I/.........I/LLLJJ..OOI/LSSJTTTOOI/SS#J#TZZ##/#####..ZZ#"], ["Sailboat 31", "...L.....I/...L.....I/..SLL...ZI/OOSSTTTZZI/OO#S#TJZ##/#####.JJJ#"], ["Sailboat 32", ".Z.I....../ZZ.I..LLOO/ZSSITTTLOO/SS#I#TJL##/#####.JJJ#"], ["Sailboat 34", ".ZZ......./LSZZ..IIII/LSSJ...OO#/LLSJJJ.OO#/#####..###/####TTT###/#####T####/#####..###"], ["Sailboat 36", "........OO/ILLL..J.OO/ILZ#..JJJ#/IZZ#TTTSS#/IZ###TSS##/####...###/#####.####/#####.####"], ["Sailboat 37", "..Z...S.../LZZ...SSII/LZZZTTTSII/LLSZZTLLII/OOSS...LII/OO#S#.JL##/#####.JJJ#"], ["Sailboat 38", "I.....S.L./IJJ...SSL./IJZZTTTSLL/IJSZZTLLOO/OOSS...LOO/OO#S#.JL##/#####.JJJ#"], ["Sailboat 39", "I.......S./IZZ...ZZSS/ISZZTTTZZS/ISSJJTLLOO/OOSJ...LOO/OO#J#.JL##/#####.JJJ#"], ["Sailboat 41", "#...##..../#...##...#/#...#....#/#####T####/#####TT###/#####T.#.#"], ["Sailboat 45", "OO..SSJJ../OOZSSLJ.../#ZZLLLJ.##/#Z#####..#/######TTT#/#######T##/#######..#"], ["Sailboat 49", "#ZZ......./#JZZI...OO/#JJJI..SOO/####I..SS#/####ITTTS#/######TL##/#####..L##/#####..LL#"], ["Sailboat 57", "#JJ......./#JOOI..ZZ./#JOOI..SZZ/####I..SS#/####ITTTS#/######TL##/#####..L##/#####..LL#"], ["Sauce Stacking 3", "IOO....LLL/IOO....LJJ/I#....SSJ#/I#TZZSS#J#/##TTZZ####/##T#######/####..####"], ["Sauce Stacking 4", "IOO....JJJ/IOO....LLJ/I#....SSL#/I#TZZSS#L#/##TTZZ####/##T#######/####..####"], ["Sauce Stacking 6", "LLL....OOI/LJJ....OOI/#J....SS#I/#JTZZSS##I/##TTZZ####/##T#######/####..####"], ["Sauce Stacking 7", "JJJ....OOI/LLJ....OOI/#L....SS#I/#LTZZSS##I/##TTZZ####/##T#######/####..####"], ["Sauce Stacking 9", ".........I/.ZJ......I/ZZJ....OOI/ZJJ..LLOOI/###...L###/###SSTL###/##SSTT####/####.T####"], ["Sauce Stacking 10", "IJJJ....../IOOJ..LS../IOO...LSS#/I##.ZZLLS#/###..ZZ###/###..#####/###TTT####/####T#####"], ["Sauce Stacking 11", "ILLL....../ILSS..JJ../ISS...JOO#/I##.ZZJOO#/###..ZZ###/###..#####/###TTT####/####T#####"], ["Sauce Stacking 12", "IIII....../JJSS..OO../JSS...OOL#/J##.ZZLLL#/###..ZZ###/###..#####/###TTT####/####T#####"], ["Sauce Stacking 13", "........OO/I.......OO/I.SS..L.JJ/ISS...L.J#/I##.ZZLLJ#/###..ZZ###/###..#####/###TTT####/####T#####"], ["Sauce Stacking 14", ".........I/JJ.......I/JOO...ZZ.I/JOO..LLZZI/###...L###/###SSTL###/##SSTT####/####.T####"], ["Sauce Stacking 16", ".........I/...Z...LLI/OOZZ....LI/OOZTTTSSLI/###JTSS###/###J...###/##JJ..####/####..####"], ["Sauce Stacking 17", ".LOO.....Z/.LOO....ZZ/JLLTTTSSZ#/JJJ#TSS###/####I...##/####I..###/####I.####/####I.####"], ["Sauce Stacking 18", ".JOO.....Z/.JOO....ZZ/JJLTTTSSZ#/LLL#TSS###/####I...##/####I..###/####I.####/####I.####"], ["Sauce Stacking 19", ".LLL.....Z/.LJJ....ZZ/OOJTTTSSZ#/OOJ#TSS###/####I...##/####I..###/####I.####/####I.####"], ["Sauce Stacking 20", ".JJJ.....Z/.LLJ....ZZ/OOLTTTSSZ#/OOL#TSS###/####I...##/####I..###/####I.####/####I.####"], ["Sauce Stacking 21", "........LL/IOOS....JL/IOOSS...JL/I###S..JJ#/I###TTTZ##/#####TZZ##/#####.Z###/#####.####/#####.####"], ["Sauce Stacking 22", "JJLL....../JOOL...SS./JOOL..SS##/####TTTZ##/#####TZZ##/#####IZ###/#####I####/#####I####/#####I####"], ["Sauce Stacking 23", "LOOJ....../LOOJ...SS./LLJJ..SS##/####TTTZ##/#####TZZ##/#####IZ###/#####I####/#####I####/#####I####"], ["Sauce Stacking 24", "..L.SS..../OOLSS...../OOLLZ.IIII/###ZZ..###/###ZTTT###/##JJJT####/####J.####"], ["Sauce Stacking 25", ".....L..../...LLL..../OO.SS...../OOSSZ.IIII/###ZZ..###/###ZTTT###/##JJJT####/####J.####"], ["Scaffold Stacking 7", ".......S../.......SS./...Z....S./OOZZLLLT#I/OOZ#L#TT#I/JJ#####T#I/JJ###...#I/JJ###...##/JJ###...##"], ["Scaffold Stacking 11", ".......S../.J.....SS./.J.Z....S./JJZZLLLT#I/OOZ#L#TT#I/OO#####T#I/.J###...#I/.J###...##/JJ###...##"], ["SeaL 0", ".......LL./........LI/JJ.....SLI/JOO.TZZSSI/JOOTTTZZSI"], ["SeaL 2", ".......LLI/.......ZLI/JJ....ZZLI/JOO...Z##I/JOO...SS##/##TTTSS###/###T######"], ["SeaL 3", ".......OOI/.......OOI/ZZ....LLLI/JZZ...L##I/JJJ...SS##/##TTTSS###/###T######"], ["SeaL 25", ".........I/........JI/........JI/.....LLJJI/OO....L###/OO.SSTL###/##SSTT####/###ZZT####/###.ZZ####"], ["SeaL 33", ".......LLL/.......LSS/I......SS#/IJJ...OO##/IJ....OO##/IJTZZ#####/##TTZZ####/##T#######/###.######"], ["SeaL 45", ".......LOO/.......LOO/I.....SLL#/IJJ...SS##/IJ.....S##/IJTZZ#####/##TTZZ####/##T#######/###.######"], ["SeaL 70", ".........I/.........I/.........I/..SS.....I/.SSZ.....#/OOZZ..JJJ#/OOZTTT##J#/####TLL###/####..L###/###...L###/####.#####"], ["SeaL 71", ".........I/.........I/.........I/..OO.....I/.ZOO.....#/ZZSS..JJJ#/ZSSTTT##J#/####TLL###/####..L###/###...L###/####.#####"], ["SeaL 73", ".........I/.......LLI/.......ZLI/JJ....ZZLI/JOO...Z###/JOO....###/##TTT.####/###TSS####/###SS.####"], ["SeaL 74", ".........I/.......OOI/.......OOI/ZZ....LLLI/JZZ...L###/JJJ....###/##TTT.####/###TSS####/###SS.####"], ["SeaL 76", ".........Z/......OOZZ/L.I..SOOZ#/L.I..SS###/LLI...S###/##IJJ.####/###J..####/###JTTT###/#####T####/#####.####"], ["SeaL 78", "........SS/.....I.SSZ/.....IOOZZ/LLL..IOOZ#/LJJ..I####/#J#..#####/#J#..#####/###...####/#####T####/####TT####/#####T####"], ["SeaL 79", "........OO/.....I.ZOO/.....IZZSS/JJJ..IZSS#/LLJ..I####/#L#..#####/#L#..#####/###...####/#####T####/####TT####/#####T####"], ["SeaL 81", ".........I/.........I/SLL....OOI/SSL....OOI/JSL....###/JJJ....###/##TTTZ####/###TZZ####/###.Z.####"], ["SeaL 82", ".........I/.........I/JJJ....OOI/LSJ....OOI/LSS....###/LLS....###/##TTTZ####/###TZZ####/###.Z.####"], ["SeaL 84", ".........Z/.......LZZ/OOS....LZ#/OOSS...LL#/###S...###/###IIII###/###JJ..###/###JTTT###/###J#T####"], ["SeaL 95", ".........Z/.......LZZ/OOS....LZ#/OOSS...LL#/###S...###/###....###/###JJ..###/###JTTT###/###J#T####"], ["Seagull Special 1", "I..JJ..OO./I..JL..OO./IZZJLTTTSS/I.ZZLLTSS."], ["Seagull Special 3", "..S.OO..../..SSOOI.../TTTSLLIJJJ/#TZ##LI##J/#ZZ##LI##./#Z#######."], ["Seagull Special 13", "....I...../..S.IL..../..SSIL..../TTTSILLJJJ/#TZ##OO##J/#ZZ##OO##./#Z#######."], ["Seagull Special 19", ".....Z..../I.LLZZ..S./IJJLZTTTSS/IJ#L##TOOS/IJ#####OO./#########./#########."], ["Seamless TST 1", "ZZ......../#ZZ......./##.......I/##TSSJJLLI/##SS#JOOLI/##TT#JOOLI/##T#######/#####..###"], ["Seamless TST 2", "ZZ......../#ZZ......./##.......I/##TSSLOOJI/##SS#LOOJI/##TT#LLJJI/##T#######/#####..###"], ["Seamless TST 4", "J........./JJJ....ZS./##TTTIZZSS/###TLIZOOS/##LLLI.OO#/#####I.###"], ["Seamless TST 8", "ZZ......../#ZZ......./##.......I/##TSSLOOJI/##TT#LLJJI/##T#######/#####..###"], ["Seamless TST 33", "J........./JJJ....ZZ./##TTTIOOZZ/###TLIOOSS/##LLLI.SS#/#####I.###"], ["Seamless TST 34", "J........./JJJ....OO./##TTTISOOZ/###TLISSZZ/##LLLI.SZ#/#####I.###"], ["Seamless TST 35", "J........./JJJ....SS./##TTTISSOO/###TLIZZOO/##LLLI.ZZ#/#####I.###"], ["Seamless TST 38", "I........./I.LLL....J/I#LS.....J/I##SS...JJ/####S..OO#/####...OO#/####TZZ###/####TTZZ##/####T#####/#####.####"], ["Seamless TST 39", "..I......./..I......./JJI.....L./J#IS....L./J##SS...LL/####S..OO#/####...OO#/####TZZ###/####TTZZ##/####T#####/#####.####"], ["Secspin 0", "...S....../...SS....I/.TTTSJJ..I/ZZTOOJLLLI/.ZZOOJL..I"], ["Secspin 1", "........LL/.........L/.....Z..SL/....ZZ..SS/IOO#ZJ...S/IOO##JJJT#/I######TT#/I######.T#"], ["Secspin 5", ".....Z..S./.OO.ZZ..SS/.OO#ZJ...S/LLL##JJJT#/L######TT#/.######.T#"], ["Secspin 9", "I........./I........./IL...JJ.../IL...J..../#LLOOJ..../#ZZOO#..#./##ZZ##..##/######TTT#/#######T##"], ["Secspin 10", "...SS...../..SSZ....I/#OOZZ....I/#OOZL##..I/##LLL#...I/######TJJJ/######TT#J/######T.##"], ["Setspin 0", "LL......../IL.Z....../ILZZ....../IJZTTTSSOO/IJJJTSS.OO"], ["Setspin 2", "..SZZ...../I#SSZZJJ../I##SOOJ.../I###OOJTLL/I######TTL/#######T#L/#######.##/#######..#/#######.##"], ["Setspin 9", "JJJ..ZZ.../I#JS..ZZ../I##SSOO.../I###SOOTLL/I######TTL/#######T#L/#######.##/#######..#/#######.##"], ["Setspin 19", "........LL/.........L/OOIIIISS.L/OO###SS..J/########.J/#######.JJ/#######T##/#######TT#/#######T##"], ["Setspin 20", "I........./I........./ILLL....../ILJJ...ZZ./##J.....ZZ/##J#.SSTOO/####SSTTOO/#######T##"], ["Setspin 22", ".JJSS...../#JSSL....I/#JLLL..OOI/####...OOI/####TZZ##I/###TT.ZZ##/####T#####"], ["Setspin 23", ".####...../#####....#/#####..###/####TTT###/#####T####"], ["Setspin 26", "I........./I........./IOO......./IOOZ...LL./##ZZ....LJ/##Z#.SSTLJ/####SSTTJJ/#######T##"], ["Setspin 28", ".JJLL..I../#JOOL..I../#JOOL..IS./###....ISS/####TZZ##S/####TTZZ##/####T#####"], ["Setspin 29", "OO......../OO......../LL.....I../#LJ....I../#LJJJ..IS./###....ISS/####TZZ##S/####TTZZ##/####T#####"], ["Setspin 30", ".JJLL...../#JOOL...../#JOOL...S./###.....SS/####TZZ##S/####TTZZ##/####T#####"], ["Setspin 33", "OOJ......./OOJ......./#JJL...S.I/#LLL...SSI/###ZZTTTSI/####ZZT##I/####....##/####.#####"], ["Setspin 35", "JJ......../JOO......I/JOOL.....I/###L...S.I/###LL..SSI/####...#S#/####TZZ###/####TTZZ##/####T#####"], ["Setspin 36", ".OO......./JOO......I/JJJL.....I/###L...S.I/###LL..SSI/####...#S#/####TZZ###/####TTZZ##/####T#####"], ["Setspin 37", "I........./I.......J./IOO.....J./IOOZ...JJ./##ZZ....L./##Z#.SSTL./####SSTTLL/#######T##"], ["Setspin 39", ".SS......./SS......L./#J....LLL./#JJJ..OO#./###TTTOO#I/####TZZ##I/####..ZZ#I/####.####I"], ["Setspin 43", "......OO../LLL..SOOZ./L##..SSZZI/##J...SZ#I/##JJJT###I/####TT###I/####.T####/####.#####"], ["Setspin 44", "OO...S..../OO.ZISS.../##ZZILS..J/##Z#ILTTTJ/####ILLTJJ/#######.##"], ["Sewer 1", "....ZZ..../.....ZZ.../JJSS.#..../JSS..#..../J#...#LOOI/##T###LOOI/##TT##LL#I/##T######I/.#...#####"], ["Sewer 2", "....JJJ.SS/....##JSSI/.....##LLI/####T#OOLI/###TT#OOLI/##ZZT#####/.#.ZZ#####"], ["Sewer 3", "......Z.../.....ZZ.../.....ZS.OO/..IIIISSOO/...L###S##/JJTL######/JTTLL#####/J#T#######"], ["Sewer 7", "....ZZ..../.....ZZ.../JJSS.#..../JSS..#..../J#...#IIII/##T###OOLL/##TT##OO#L/##T######L/.#...#####"], ["Sewer 9", "....JJ..../....JS..../....JSS.../....##S..I/.....##LLI/####T#OOLI/###TT#OOLI/##ZZT#####/.#.ZZ#####"], ["Sewer 10", "....OO...I/....OO...I/....##LL.I/.....##LSI/####T#JLSS/###TT#JJJS/##ZZT#####/.#.ZZ#####"], ["Sewer 11", "....JJJOO./....##JOOI/.....##SSI/####T#SSLI/###TT#LLLI/##ZZT#####/.#.ZZ#####"], ["Sewer 16", ".......LLI/........LI/........LI/..JJSS..#I/OOJSS...##/OOJ##TZZ##/#####TTZZ#/#####T####/.####...##"], ["Sewer 18", ".......SLL/.......SSL/........SL/..JJ...###/..J.....##/OOJIIIIT##/OO####TT##/#####ZZT##/.####.ZZ##"], ["Sewer 20", "........J./........J./.......JJL/.......LLL/.......###/..ZOO..###/IZZOOTTT##/IZ##SST###/I.#SS...##/I####.####"], ["Sewer 21", "........L./........L./.......JLL/.......JJJ/.......###/..ZOO..###/IZZOOTTT##/IZ##SST###/I.#SS...##/I####.####"], ["Shipwreck Galleon Stacking 1", ".......Z../I.....ZZ../I...OOZTTT/IJJJOOSSTL/I..J.SSLLL"], ["Shipwreck Galleon Stacking 5", ".......OO./JJ.....OOI/J......LLI/JTZZ...#LI/#TTZZ.##LI/#TSS######/#SS#.#####"], ["Shipwreck Galleon Stacking 14", ".......LLI/.......ZLI/OO....ZZLI/OO....Z##I/##SS..J###/#SSTTTJ###/####TJJ###/#####.####/####.#####"], ["Shipwreck Galleon Stacking 17", ".......S../I....ZZSS./IL....ZZS./IL...OO###/ILL..OO###/##J...####/##JJJT####/####TT####/#####T####/####.#####"], ["Shipwreck Galleon Stacking 20", "........S./I.....ZZSS/IL.....ZZS/IL...OO###/ILL..OO###/##J...####/##JJJT####/####TT####/#####T####/####.#####"], ["Shipwreck Galleon Stacking 28", "......I.../JJ....I..L/J.....ILLL/JTZZ..I#OO/#TTZZ.##OO/#TSS######/#SS#.#####"], ["Shipwreck Galleon Stacking 33", "JJ....Z.../JS...ZZLOO/JSS..Z#LOO/##S...#LL#/#IIIIT####/####TT####/#####T####/####.#####"], ["Shipwreck Galleon Stacking 36", ".Z...OO..I/ZZ...OOLLI/Z....JJJLI/##S...#JLI/##SS.#####/###S.#####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 37", ".Z...OO..I/ZZ...OOLJI/Z....LLLJI/##S...#JJI/##SS.#####/###S.#####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 38", ".Z...JJ..I/ZZ...JLLLI/Z....JLOOI/##S...#OOI/##SS.#####/###S.#####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 39", ".Z...LJ..I/ZZ...LJJJI/Z....LLOOI/##S...#OOI/##SS.#####/###S.#####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 45", ".......L../JJ....ZL../JS...ZZLL./JSS..Z#OO./##S...#OO#/#IIIIT####/####TT####/#####T####/####.#####"], ["Shipwreck Galleon Stacking 53", "JJ....ZZLL/JOO...IZZL/JOO...I##L/##SS..I###/#SS...I###/#T########/#TT#######/#T########/####.#####"], ["Shipwreck Galleon Stacking 55", "......IIII/......LJJJ/OO....LZZJ/OOS...LLZZ/##SS..####/###S..####/###...####/####..####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 56", "......IIII/......ZZLL/OO....JZZL/OOS...JJJL/##SS..####/###S..####/###...####/####..####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 59", "......LJJJ/......LZZJ/OO....LLZZ/OO....IIII/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 60", "......ZZLL/......JZZL/OO....JJJL/OO....IIII/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 61", "......IIII/......ZZLL/OO....JZZL/OO....JJJL/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 62", "......IIII/......LJJJ/OO....LZZJ/OO....LLZZ/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 63", "......ILLL/......ILZJ/OO....IZZJ/OO....IZJJ/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 64", "......IJJZ/......IJZZ/OO....IJZL/OO....ILLL/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 65", "......JJZI/......JZZI/OO....JZLI/OO....LLLI/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 66", "......LLLI/......LZJI/OO....ZZJI/OO....ZJJI/##....####/###S..####/###SS.####/####S.####/###TTT####/####T#####"], ["Shipwreck Galleon Stacking 70", ".....ZZLL./.....SZZLI/J....SS#LI/JJJ...S##I/##...OO##I/#....OO###/#T########/#TT#######/#T########/####.#####"], ["Shipwreck Galleon Stacking 72", ".....LOOJI/.....LOOJI/.....LLJJI/.....####I/ZZ...#####/#ZZ..#####/###TTT####/##SST#####/#SS..#####/####.#####"], ["Shipwreck Galleon Stacking 73", ".....JJLLI/.....JOOLI/.....JOOLI/.....####I/ZZ...#####/#ZZ..#####/###TTT####/##SST#####/#SS..#####/####.#####"], ["Shipwreck Galleon Stacking 93", ".....ZZLL./......ZZLI/J......#LI/JJJ....##I/##SS.OO##I/#SS..OO###/#T########/#TT#######/#T########/####.#####"], ["Shipwreck Galleon Stacking 98", "JJ.......I/J....OOLLI/JT.ZZOO#LI/#TT.ZZ##LI/#TSS######/#SS#.#####"], ["Shipwreck Galleon Stacking 101", ".......LLI/.Z....OOLI/ZZSS..OOLI/ZSS...JJJI/##T.....J#/#TT..#####/##T#######/###.######/####.#####"], ["Shipwreck Galleon Stacking 107", "........JI/.Z......JI/ZZSS...JJI/ZSS...LOOI/##T.LLLOO#/#TT..#####/##T#######/###.######/####.#####"], ["Shipwreck Galleon Stacking 115", ".......OO./JJ.....OOI/J.....ZLLI/JT...ZZ#LI/#TT..Z##LI/#TSS######/#SS#.#####"], ["Shipwreck Galleon Stacking 119", ".......I../.......IL./JJ.....IL./J.....ZILL/JT...ZZ#OO/#TT..Z##OO/#TSS######/#SS#.#####"], ["Single Triple Double 1", ".......J../.......J../......JJ../...ZS.#.../I#ZZSS#TLL/I#ZOOS#TTL/I##OO##T#L/I#######.#"], ["Single Triple Double 5", "..JJJ....L/...#J##LLL/##T#######/#TT#######/##T#######/#.########"], ["Single Triple Double 6", ".....Z..../I...ZZ..../IL..ZJ..S./ILTTTJOOSS/ILLTJJOO.S"], ["Single Triple Double 7", ".....ZZ.../......ZZ../S.J...I.../SSJJJ#ITLL/#SOO##ITTL/##OO##IT#L/########.#"], ["Single Triple Double 13", ".......#../.......#../.....Z##../###.ZZ#.../####Z##T##/#######TT#/#######T##/########.#"], ["Single Triple Double 14", ".......#../.......#../...S..##../###SS.#.../####S##T##/#######TT#/#######T##/########.#"], ["Single Triple Double 15", "JJLL...#../JOOL...#../JOOL..##../###...#.../####.##T##/#######TT#/#######T##/########.#"], ["Single Triple Double 16", "........LL/.OO......L/.OO..J..SL/ZZTTTJJJSS/.ZZTIIII.S"], ["Single Triple Double 17", ".....ZJJ../...LZZJ.../ILLLZSJT##/I##OOSSTT#/I##OO#ST##/I#######.#"], ["SingleYou 6", ".........I/.......OOI/LLL...SOOI/LJ....SS#I/#JJJTTTS##/###ZZT####/###.ZZ####"], ["SingleYou 20", "OO.......I/OO.......I/LLL...S..I/LJ....SS#I/#JJJTTTS##/###ZZT####/###.ZZ####"], ["SingleYou 22", "......IIII/......ZZLL/......SZZL/.J....SS#L/#JJJTTTS##/###OOT####/###OO.####"], ["SingleYou 45", ".........I/.........I/.......LLI/JJZ...OOLI/JZZ...OOL#/JZTTTSS###/###TSS####/##....####/###.######"], ["SingleYou 47", ".........I/.........I/.........I/.......LLI/JJZ...OOL#/JZZ...OOL#/JZTTTSS###/###TSS####/###...####/##....####/###.######"], ["SingleYou 49", ".........#/.........#/.........#/.........#/.......###/###...####/###..I####/###..I####/###..I####/##TTTI####/###T######"], ["SingleYou 52", "........OO/I.......OO/I.Z...JJJ#/IZZ...SSJ#/IZTTTSS###/###TLL####/###..L####/##...L####/###.######"], ["SingleYou 99", ".....S..../.....SS.../......S.LL/......I.JL/...Z..I.JL/OOZZ..IJJ#/OOZ...I###/###...####/##TTT.####/###T######"], ["SingleYou 102", ".....S..../.....SS.../......S..J/......IL.J/...Z..ILJJ/OOZZ..ILL#/OOZ...I###/###...####/##TTT.####/###T######"], ["SingleYou 111", "........L./........L./I......JLL/I.....SJJJ/IOO...SS##/IOO.TTTS##/###ZZT####/###.ZZ####/###.######/###.######"], ["SingleYou 112", "........J./........J./I......JJL/I.....SLLL/IOO...SS##/IOO.TTTS##/###ZZT####/###.ZZ####/###.######/###.######"], ["SingleYou 113", "........LL/OO...S..#L/OOZ..SS.#L/#ZZ..JS###/#ZTTTJ####/###TJJ####/###I######/###I######/###I######/###I######"], ["SingleYou 114", ".......OO./.......OO./JJ.....ZZ./JS......ZZ/JSSILLLT##/##SIL#TT##/###I.##T##/###I.#####"], ["SingleYou 115", "........Z./.......ZZ./JJ.....ZOO/JS......OO/JSSILLLT##/##SIL#TT##/###I.##T##/###I.#####"], ["SingleYou 116", "........S./I.......SS/ILJ...TTTS/ILJJJZZT##/ILL...ZZ##/###.OO####/###.OO####/###.######/###.######"], ["SingleYou 117", ".........I/.J.....OOI/.J....SOOI/JJ.L..SS#I/#LLLTTTS##/###ZZT####/###.ZZ####/###.######/###.######/###.######/###.######"], ["SingleYou 118", "I.Z......./IZZ..OO.SS/IZ...OOSS#/I#TLLJJ###/##TTLJ####/##T#LJ####/###.######/###.######/###.######/###.######"], ["SingleYou 119", "I........./IJJ....LLL/IJ...ZSLOO/IJ#.ZZSSOO/###.Z##S##/##TTT#####/###T######/###.######/###.######/###.######/###.######"], ["SingleYou 120", "JJZ....LLL/JZZ...SLOO/JZ#...SSOO/###..##S##/##TTT#####/###T######/###I######/###I######/###I######/###I######"], ["SingleYou 125", "I........./I........./IS......../ISS...JJLL/##S...JOOL/##...ZJOOL/###.ZZ####/##TTT#####/###T######/###.Z#####/###.######"], ["SingleYou 126", "I........./I........./IS......../ISS...LOOJ/##S...LOOJ/##...ZLLJJ/###.ZZ####/##TTT#####/###T######/###.Z#####/###.######"], ["SingleYou 127", "J........./JJJ......I/#OO...SLLI/#OO...SSLI/##ZZTTTSLI/###ZZT####/###...####/##...#####/###.######/###.######/###.######"], ["SingleYou 128", "J........./JJJ......I/#OO...SLLI/#OO..TSSLI/##...TTSLI/###ZZT####/###.ZZ####/##...#####/###.######/###.######/###.######"], ["SingleYou 129", "........SS/I......SSZ/I......LZZ/IOO..LLLZ#/IOO..JJ###/###T.J####/##TT.J####/###T######"], ["SingleYou 131", "........LL/.......OOL/S.....TOOL/SSJ...TT##/#SJIZZT###/#JJI.ZZ###/###I.#####/###I.#####/####.#####/####.#####"], ["SingleYou 138", "........OO/I......ZOO/IL....ZZSS/IL....ZSS#/ILL..JJ###/###T.J####/##TT.J####/###T######"], ["SingleYou 139", "........SS/I......SSZ/IL....OOZZ/IL....OOZ#/ILL..JJ###/###T.J####/##TT.J####/###T######"], ["Sirius Spin 3", "JJ......LL/JS.......L/JSS......L/OOS.....##/OOTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 5", "OO.......J/OO.......J/LLL.....JJ/LSS.....##/SSTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 7", "........LL/.........L/JJJ....SSL/OOJ...SS##/OOTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 9", ".......SLL/.......SSL/JJJ.....SL/OOJ.....##/OOTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 10", ".......OOJ/.......OOJ/LLL.....JJ/LSS.....##/SSTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 12", ".......JOO/LLL....JOO/LSS...JJ##/SSTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 13", ".......JJJ/LOO....SSJ/LOO...SS##/LLTTT#####/##IIII####/###ZZ#####/###TZZ####"], ["Sirius Spin 18", "......LL../.......LOO/JJ.....LOO/JTTTSSZ###/JITSSZZ###/#I..#Z####/#I..######/#I..######/##..######"], ["Sirius Spin 19", ".J....SS../.J...SSZZ./JJL...##ZZ/LLL..OO###/##TTTOO###/##IT######/##I.######/##I.######/##I.######"], ["Sirius Spin 20", ".L....SS../.L...SSZZ./JLL...##ZZ/JJJ..OO###/##TTTOO###/##IT######/##I.######/##I.######/##I.######"], ["Sirius Spin 22", "I....SLL../I.Z..SSLOO/IZZTTTSLOO/IZJJT#####/##J.######/##J.######/###.######/###.######/###.######"], ["Sirius Spin 23", ".Z...SLL../ZZ...SSL../ZJJ...SLOO/#JTTT###OO/#J#T.#####/###.######/###I######/###I######/###I######/###I######"], ["SkTD 5", ".......LL./OOJ.....L#/OOJIIIITL#/#JJSSZTT##/##SSZZ#T##/####Z#.###"], ["SkTD 11", ".......LLI/JJZ...OOLI/JZZ...OOLI/JZTTTSS##I/###TSS..##/######.###"], ["SkTD 14", ".........I/JJLL..ZZ.I/JOOL...ZZI/JOOLSST##I/###SS.TT##/######T###"], ["SkTD 15", ".........I/LOOJ..ZZ.I/LOOJ...ZZI/LLJJSST##I/###SS.TT##/######T###"], ["SkTD 17", "I.......LL/I..J.....L/IOOJJJSSTL/IOOZZSSTT#/####ZZ##T#/####...###/#####.####"], ["SkTD 19", ".........I/.......S.I/.......SSI/LLJJ....SI/#LJTTTZZ##/#LJ#TOOZZ#/####.OO###/#####.####"], ["SkTD 23", ".........I/.........I/.........I/.......S.I/.LLJJ..SS#/OOLJ...#S#/OOLJTZZ###/####TTZZ##/####T#####/#####.####"], ["SkTD 25", "....Z....I/...ZZSS..I/LLLZSS...I/LJJJOOT##I/###JOOTT##/######T###"], ["SkTD 28", "#........./##......../####....../#####..###/####...###/####T#####/####TT####/####T#####/#####.####/######.###"], ["SkTD 29", "#........./#........./#........./##......../####....../#####..###/####TTT###/#####T####/######.###"], ["SkTD 30", ".OO......I/LOO...JJJI/LZZ.....JI/LLZZSST##I/###SSTTT##/######.###"], ["SkTD 32", "..JOO...SS/..JOO..SSZ/.JJI...LZZ/.##I.LLLZ#/###I..####/###I.TTT##/######T###"], ["SkTD 33", "..###...##/..###..###/.###...###/.###T#####/####TT####/####T#####"], ["Skim Cannon 0", "....S.I.../...TSSI.../...TTSI.../OOJTZZILLL/OOJJJZZL.."], ["Skim Cannon 2", "...OO.Z.L./...OOZZIL./STTT#Z#ILL/SST####IJJ/.S.####IJ./########J."], ["Skim Cannon 4", "...OO.Z..J/...OOZZI.J/STTT#Z#IJJ/SST####ILL/.S.####I.L/########.L"], ["Skim Cannon 6", "..ZZLLS.OO/...ZZLSSOO/JJT##L#S#I/JTT######I/J#T######I/#########I"], ["Skim Cannon 8", "..ZZLLS.OO/...ZZLSSOO/JJT##L#SI#/JTT#####I#/J#T#####I#/########I#"], ["Skim Cannon 10", "..ZZLLS.OO/...ZZLSSOO/JJT##L#S#./JTT######./J#T######./#########."], ["Skim Cannon 11", "..ZZLLS.OO/...ZZLSSOO/JJT##L#S.#/JTT#####.#/J#T#####.#/########.#"], ["Skiris Stacking 20", "I.......OO/I.......OO/ISLLJJTTT#/ISSLJZZT##/#.SLJ.ZZ##"], ["Skiris Stacking 21", ".........Z/LOO.....ZZ/LOOSS..JZ#/LLSSTTTJ##/#IIIITJJ##"], ["Skiris Stacking 22", "L........./L........Z/LL......ZZ/OO.SS..JZ#/OOSSTTTJ##/#IIIITJJ##"], ["Slot TST 1", "I#LL....../I##L....../I##L....OO/I#JJ....OO/##J....SS#/##JTZZSS##/###TTZZ###/###T######"], ["Slot TST 56", "I........./I........./IOO......./IOOLL....J/####L....J/####L...JJ/####TTTZ##/####SSZZ##/###SSTZ###"], ["Slot TST 57", "#........./#........Z/###.....ZZ/#####L..Z#/#####LTTT#/#####LLT##"], ["Solitary Moon Stacking 3", ".....S..../.....SS.../JJ..ZZSOO./J...LZZOOI/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Solitary Moon Stacking 5", "....ZZ..../....SZZ.../JJ..SSOO../J...LSOO.I/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Solitary Moon Stacking 6", "......OO../JJ..ZZOOSS/J...LZZSSI/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Solitary Moon Stacking 7", "........OO/........OO/JJ..ZZ..SS/J...LZZSSI/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Solitary Moon Stacking 8", "OO......../OO......../JJ..ZZ..SS/J...LZZSSI/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Solitary Moon Stacking 9", "....S....Z/JJ..SSOOZZ/J...LSOOZI/JTLLL####I/#TT######I/#T#######I/##.#######"], ["Spachispin 0", ".Z......../ZZ.......I/ZTTT.LLL.I/OOTSSLJJJI/OOSS....JI"], ["Spachispin 2", ".Z......LL/ZZ.......L/Z#OOJJSSTL/##OOJSSTT#/####J###T#/####....##"], ["Spachispin 4", "I........./I........./I.....OO../IZ....OO../ZZJJ..I.../Z#JSLLIT##/##JSSLITT#/####SLIT##"], ["Spachispin 10", "I........./I.......LL/I........L/I#OOJJSSTL/##OOJSSTT#/####J###T#/####....##"], ["Spachispin 16", ".Z......LL/ZZ.......L/Z#IIIISSTL/##JJJSSTT#/####J###T#/####....##"], ["Spachispin 25", "IL...ZZ.../IL...SZZ../ILL..SS.../I###JJST##/####JOOTT#/####JOOT##"], ["Spachispin 46", "LLL......./LZOO..JJ../ZZOOI.J.../Z###ISJT##/####ISSTT#/####I.ST##"], ["Spachispin 49", "I........./IJJ......./IJOO....../IJOO..SS../###ZZSSTTT/####ZZ##TL/#####.#LLL/#####.####"], ["Spachispin 57", ".Z......LL/ZZOO.....L/Z#OO..SSTL/##JJJSSTT#/####J###T#/####....##"], ["Spachispin 60", "IJJ......./IJL.SS..OO/IJLSS...OO/I#LL#TZZ##/#####TTZZ#/#####T####/#####...##"], ["Spachispin 63", "JJZ......./JZZ....SS./JZLL..SSOO/###L...IOO/###L##TI##/#####TTI##/#####.TI##"], ["Spachispin 66", "###......./###....##./####..####/####TTT###/#####T####"], ["Spachispin 69", "..Z......./IZZ......./IZTTT.LLL./IOOTSSLJJJ/IOOSS....J"], ["Spachispin 72", "..I......./..I......./.JI.SS..../.JISS...../JJ#OOTZZLL/###OOTTZZL/#####T###L/#####....#"], ["Spachispin 75", "...ILS..../..#ILSS.../JJ#ILLS.../J##I##TTTZ/J####OOTZZ/#####OO.Z#"], ["Special Triple Triple 1", "##...#####/#....#####/#T########/#TT#######/#T########/####.#####"], ["Special Triple Triple 4", "....ZZ..../.....ZZ.../##SST#####/#SSTT#####/####T#####"], ["Special Triple Triple 7", "....IIII.L/.....JJLLL/##...J####/#....J####/#T########/#TT#######/#T########/####.#####"], ["Special Triple Triple 10", "###....###/##.....###/##T#######/##TT######/##T#######/#####.####"], ["Special Triple Triple 37", "....JJ..../....J...../I...J...LL/IOO##....L/IOO#####TL/ISS####TT#/SS######T#/#####.####"], ["Special Triple Triple 39", "....##..../...L#...../#LLL#T####/#####TT###/#####T####"], ["Special Triple Triple 41", "...JJZ..../I..JZZ..../I..JZ...LL/IS.##....L/ISS#####TL/OOS####TT#/OO######T#/#####.####"], ["Special Triple Triple 43", "I........./I........./IS..J...../ISS.J...LL/ZZSJJ....L/#ZZOO###TL/###OO##TT#/########T#/#####.####"], ["Special Triple Triple 44", "#S.IOO..LL/#SSIOO...L/##SI#....L/###I#TZZ##/#####TTZZ#/#####T####"], ["Special Triple Triple 46", "IIII....../JJJLL...../OOJZL.SS../OOZZLSS.../##Z####T##/#######TT#/#######T.#"], ["Special Triple Triple 47", "SIIII...LL/SSOOJ....L/#SOOJ###TL/###JJ##TT#/########T#/#####.####"], ["Special Triple Triple 48", "SIIII...LL/SSJJJ....L/#SZZJ###TL/###ZZ##TT#/########T#/#####.####"], ["Special Triple Triple 51", "....OO..../....OO..../....JJ..../....J...../..Z.J...LL/IZZ##....L/IZ####SSTL/I####SSTT#/I#######T#/#####.####"], ["Special Triple Triple 52", "J...##..../JJJI##..../LLLI##..OO/LSSI#...OO/SS#I#TZZ##/#####TTZZ#/#####T####"], ["Special Triple Triple 53", "...J....../...JJJ..../...OO...../..ZOO...LL/IZZ##....L/IZ####SSTL/I####SSTT#/I#######T#/#####.####"], ["Special Triple Triple 54", "J...OO...I/JJJ#OO...I/LLL###...I/LSS##....I/SS###TZZ##/#####TTZZ#/#####T####"], ["Special Triple Triple 55", "JJJ......./OOJ......./OOZ.....LL/IZZ##....L/IZ####SSTL/I####SSTT#/I#######T#/#####.####"], ["Special Triple Triple 63", ".......LL./.SS.....L./SSIJJ...L./OOIJ....##/OOIJTZZ###/##I#TTZZ##/####T#####/#######.##"], ["Special Triple Triple 65", "JJ......../JLL......./JZL......I/ZZLOO..##I/Z##OO...#I/#####SST#I/####SSTT##/#######T##"], ["Special Triple Triple 66", ".......SLL/.......SSL/..IJJ...SL/OOIJ....##/OOIJTZZ###/##I#TTZZ##/####T#####/#######.##"], ["Special Triple Triple 67", "LLL......./LSS......./SSIJJ...../OOIJ....##/OOIJTZZ###/##I#TTZZ##/####T#####/#######.##"], ["Speedboat 1", "...LL....I/.TTTLOOS.I/ZZTJLOOSSI/.ZZJJJ..SI"], ["Speedboat 4", "........LL/...J.....L/IOOJJJSSTL/IOO##SSTT#/I#######T#/I#####..##"], ["Speedboat 10", "....ZJ..LL/...ZZJ...L/IOOZJJSSTL/IOO##SSTT#/I#######T#/I#####..##"], ["Speedboat 14", "...Z....../..ZZ....LL/..ZJ.....L/IOOJJJSSTL/IOO##SSTT#/I#######T#/I#####..##"], ["Speedboat 22", "....I.JJ../...#I.J.../OO##ISJT##/OO##ISSTT#/######ST##"], ["Speedboat 23", "......OO../......OO../...L..I.../JLLL##IT##/JJJ###ITT#/######IT##"], ["Speedboat 24", "S....LLL../SSOO.LI.../JSOO##IT##/JJJ###ITT#/######IT##"], ["Speedboat 26", "......ZZ../.......ZZ./JJIIIITLLL/JOOZZTTL##/JOO#ZZTSS#/######SS##"], ["Speedboat 27", ".........I/.........I/.........I/J..LL..ZZI/JJJ#L...ZZ/OO##LSST##/OO##SSTTT#/######..##"], ["Speedboat 28", ".OO......./IOOLL..ZZ./IJJ#L...ZZ/IJ##LSST##/IJ##SSTTT#/######..##"], ["Speedboat 29", "..I......./.JI......./.JILL..ZZ./JJI#L...ZZ/OO##LSST##/OO##SSTTT#/######..##"], ["Speedboat 34", "..I......./.JI......./.JILL..ZZ./JJI#L...ZZ/OO##LSST##/OO##SS.TT#/######.T##"], ["Speedboat 36", "..Z......./IZZLOO..../IZ#LOO..S./I##LLTTTSS/I####JT##S/#####JJJ##/######.###/######.###"], ["Speedboat 37", "..Z......./IZZJJJ..../IZ#OOJ..S./I##OOLLLSS/I####L.##S/#####TTT##/######T###/######.###"], ["Speedboat 40", ".OO......./IOOLL..ZZ./IJJ#L...ZZ/IJ##LSST##/IJ##SS.TT#/######.T##"], ["Speedboat 42", ".ZLLL...JI/ZZLOO...JI/Z##OOS.JJI/#####SS##I/#####TTT##/######T###/######S###"], ["Speedboat 49", "..TLL....I/..TTLOOS.I/ZZTJLOOSSI/.ZZJJJ..SI"], ["Speedboat 50", "I.......LL/IOOJ.....L/IOOJJJSSTL/IZ###SSTT#/ZZ######T#/Z#####..##"], ["Splash Cannon 0", "....Z...OO/LLLZZT..OO/LSSZTTTJJJ/SSIIII...J"], ["Splash Cannon 2", ".........I/.........I/LLLJ...OOI/LSSJ...OOI/SSJJ#TTT##/######ZZ##/######TZZ#"], ["Splash Cannon 3", ".........I/.........I/JJSS...OOI/JSSL...OOI/JLLL#TTT##/######ZZ##/######TZZ#"], ["Splash Cannon 5", "I.......OO/ILJ....SOO/ILJJJ..SS#/ILLZZTTTS#/####ZZT###/####...###"], ["Splash Cannon 6", "I.......OO/IJJ....SOO/IJLLL..SS#/IJLZZTTTS#/####ZZT###/####...###"], ["Splash Cannon 8", ".........I/JJ.......I/J......OOI/J.SSZ..OOI/#SSZZ...##/###ZTTT###/#####TL###/####LLL###"], ["Splash Cannon 10", "I........./I........./IS......JJ/ISS...OOJ#/##S...OOJ#/#LLLTTT###/#L###ZZ###/#####TZZ##"], ["Splash Cannon 12", "I........./I........./I........./IJJ......./#JL...SZZ./#JL...SSZZ/##LLTTTS##/###OOT####/###OO.####"], ["Stable TST 5", "........OO/........OO/IJJJ...SS#/ILLJ..SS##/I#L...####/I#LTZZ####/###TTZZ###/###T######"], ["Stable TST 7", ".......S../.......SS./IJJJ..OOS#/ILLJ..OO##/I#L...####/I#LTZZ####/###TTZZ###/###T######"], ["Stable TST 8", "........OO/........OO/ILLL...SS#/ILJJ..SS##/I#J...####/I#JTZZ####/###TTZZ###/###T######"], ["Stable TST 31", ".........I/.........I/........LI/.ZJ...LLLI/ZZJ...OO##/ZJJ...OO##/####TTT###/####SS####/###SST####"], ["Stable TST 32", "........L./........L./........LL/I....S..Z#/IOO..SSZZ#/IOO...SZ##/I##JJT####/###JTT####/###J.T####"], ["Stable TST 33", ".......S../.......SS./ILLL..OOS#/ILJJ..OO##/I#J...####/I#JTZZ####/###TTZZ###/###T######"], ["Stable TST 35", "I......Z../IOO...ZZS./IOOL..Z#SS/ILLLTTT##S/####JT####/####J.####/###JJ.####"], ["Stable TST 36", "I......Z../I.LL..ZZS./IOOL..Z#SS/IOOLTTT##S/####JT####/####J.####/###JJ.####"], ["Stable TST 38", "ILLL...SS#/ILJJ..SS##/I#J...####/I#JTZZ####/###TTZZ###/###T######"], ["Stable TST 41", "..Z......./IZZ......./IZTTTLLJJZ/IOOTSSLJZZ/IOOSS.LJZ."], ["Stable TST 43", ".........I/.......LLI/........LI/JJ......LI/JOOS...Z##/JOOSS.ZZ##/####S.Z###/####T.####/###TTT####"], ["Stable TST 44", "........OO/........OO/......LLL#/......L###/JJJSTTTZ##/##JSSTZZ##/####SIZ###/#####I####/#####I####/#####I####"], ["Stickfin 1", "........S./I......TSS/ILJ....TTS/ILJJJZZTOO/ILL...ZZOO"], ["Stickfin 10", "JJJ......I/OOJ......I/OOLLL....I/ZZL.....#I/#ZZT...###/###TTSS###/###TSS####"], ["Stickfin 11", "LLL......I/LZJ......I/ZZJJJ....I/ZOO.....#I/#OOT...###/###TTSS###/###TSS####"], ["Stickfin 17", "........JI/OO......JI/OOLLL..JJI/ZZL.....#I/#ZZT...###/###TTSS###/###TSS####"], ["Stickfin 35", "..JJJ....I/..ZZJ....I/LLLZZ....I/LOO.....#I/#OOT...###/###TTSS###/###TSS####"], ["Stickfin 60", "........JI/..ZZ....JI/LLLZZ..JJI/LOO.....#I/#OOT...###/###TTSS###/###TSS####"], ["Stickfin 76", ".........I/L.ZZ...OOI/L.JZZ..OOI/LLJ.....#I/#JJT...###/###TTSS###/###TSS####"], ["Stickfin 87", "........S./I......TSS/IJJ....TTS/IJLLLZZT##/IJL...ZZ##/###.OO####/###.OO####/###.######/###.######"], ["Stickfin 88", "........S./I......TSS/ILJ....TTS/ILJJJZZT##/ILL...ZZ##/###.OO####/###.OO####/###.######/###.######"], ["Stickfin 90", "JJJ......./OOJ......./OOLLL...../ZZL.....#./#ZZT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 91", "LLL......./LZJ......./ZZJJJ...../ZOO.....#./#OOT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 97", "..JJJ...../..ZZJ...../LLLZZ...../LOO.....#./#OOT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 103", "........J./OO......J./OOLLL..JJ./ZZL.....#./#ZZT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 108", "........OO/........OO/..LLL..JJJ/ZZL.....#J/#ZZT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 121", "........J./..ZZ....J./LLLZZ..JJ./LOO.....#./#OOT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 125", ".......LL./..ZZ....L./OOJZZ...L./OOJ.....#./#JJT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 134", ".......LL./.ZJ.....L./ZZJJJ...L./ZOO.....#./#OOT...###/###TTSS###/###TSS####/###I######/###I######/###I######/###I######"], ["Stickfin 152", "........OO/........OO/..Z....JJJ/.ZZ...SS#J/#ZTTTSS###/###TLLL###/###.L.####/###I######/###I######/###I######/###I######"], ["Stickfin 161", ".OO.....S./IOO....TSS/IJJ....TTS/IJLLLZZT##/IJL...ZZ##/###...####/###...####/###.######/###.######"], ["Stickfin 165", "I........./I........J/IS.......J/ISS...LLJJ/OOS....L##/OO##...L##/#####.T###/###ZZ.TT##/####ZZT###"], ["Stickfin 167", "IIII....../#SLL.Z..JJ/#SSLZZ..J#/##SLZ...J#/###OO.####/###OO..###/####TTT###/#####T####/#####.####"], ["Stickfin 171", "JJLL.....I/JOOL.....I/JOOL.....I/ZZ......#I/#ZZT...###/###TTSS###/###TSS####"], ["Stickfin 172", "LOOJ.....I/LOOJ.....I/LLJJ.....I/ZZ......#I/#ZZT...###/###TTSS###/###TSS####"], ["Stickspin 6", ".........I/.......OOI/S......OOI/SSJJJTTT#I/#SLLJZT###/###LZZ.###/###LZ.####"], ["Stickspin 9", ".........I/.........I/.........I/..LL..ZZ.I/OOJL...ZZ#/OOJLSST###/#JJSSTT###/######T###/#####.####"], ["Stickspin 12", "I.......OO/I..J..ZZOO/IL.J...ZZ#/ILJJSST###/#LLSSTT###/######T###/#####.####"], ["Stickspin 15", "I..L....../ILLL..ZZ../IJJJ...ZZ#/IOOJSST###/#OOSSTT###/######T###/#####.####"], ["Stickspin 18", "IJ......../IJJJ..ZZ../ILOO...ZZ#/ILOOSST###/#LLSSTT###/######T###/#####.####"], ["Stickspin 21", "J..I....../JJJI..ZZ../LLLI...ZZ#/LOOISST###/#OOSSTT###/######T###/#####.####"], ["Stickspin 24", "........L./...I....L./...I..ZZLL/OOJI...ZZ#/OOJISST###/#JJSSTT###/######T###/#####.####"], ["Stickspin 29", "I..L....../ILLL..ZZ../IJJJ...ZZ#/IOOJSS.###/#OOSS..###/#####TTT##/######T###/######.###/#####.####"], ["Stickspin 32", "#..#....../####..##../####TTT###/#####T####"], ["Stickspin 33", "ILLL...OO#/ILZS...OO#/IZZSS.JJJ#/IZ##S.##J#/####TTT###/#####T####"], ["Stickspin 34", "IOO...JJJ#/IOO...ZSJ#/ILLL.ZZSS#/IL##.Z##S#/####TTT###/#####T####"], ["Stickspin 35", "OOL...JJJI/OOL...ZSJI/##LL.ZZSSI/####.Z##SI/####TTT###/#####T####"], ["Stickspin 36", "SLL...IIII/SSL...ZOOJ/#SL#.ZZOOJ/####.Z##JJ/####TTT###/#####T####"], ["Stickspin 37", "OOJ...IIII/OOJ...ZSLL/#JJ#.ZZSSL/####.Z##SL/####TTT###/#####T####"], ["Stickspin 38", "LLL...JJJI/LOO...ZSJI/#OO#.ZZSSI/####.Z##SI/####TTT###/#####T####"], ["Stickspin 39", "....S..LLL/....SS.LOO/.....SZJOO/IIII.ZZJJJ/###..Z####/###TTT####/####T#####/####.#####"], ["Stickspin 40", "....Z....L/...ZZ..LLL/OOSZ...JJJ/OOSS.IIIIJ/###S..####/###TTT####/####T#####/####.#####"], ["Stickspin 41", "I......J../I.....SJJJ/ILLL..SSOO/ILZZTTTSOO/###ZZT####/###...####/####.#####/####.#####"], ["Stickspin 42", "........OO/JJZ.....OO/JZZ..IIIIL/JZTTTSSLLL/###TSS####/###...####/####.#####/####.#####"], ["Stickspin 44", ".S.JJ...../.SSJ.....I/OOSJ.ZZLLI/OO##..ZZLI/####..##LI/####TTT###/#####T####"], ["Stickspin 45", ".OOJJ...../.OOJ.....I/.SSJ.ZZLLI/SS##..ZZLI/####..##LI/####TTT###/#####T####"], ["Stickspin 46", "J........./JJJZZ...I#/LOOSZZ..I#/LOOSS...I#/LL##ST##I#/####TT.###/#####T####"], ["Stickspin 47", ".Z......../ZZSS.L..I#/ZSSLLL..I#/OOJJJ...I#/OO##JT##I#/####TT.###/#####T####"], ["Stickspin 48", "....S...../.ZZ.SS..OO/LLZZIS..OO/#LJJI...##/#LJ#IT####/##J#ITT###/#####T####"], ["Stickspin 49", "I........./I........J/I..ZOO...J/I.ZZOO..JJ/#SZLL...##/#SS#LT####/##S#LTT###/#####T####"], ["Stickspin 70", "........OO/........OO/I.....JJJ#/I.....ZSJ#/ILLL.ZZSS#/IL##.Z##S#/####TTT###/#####T####"], ["Stickspin 71", "OO......../OO......../ILLL.....#/ILZS.....#/IZZSS.JJJ#/IZ##S.##J#/####TTT###/#####T####"], ["Stickspin 91", ".ZS......./ZZSSI...../ZOOSI...LL/#OO#I.JJJL/####I.##JL/####TTT###/#####T####"], ["Stickspin 92", ".ZZ......./OOZZI...../OOSSI...LL/#SS#I.JJJL/####I.##JL/####TTT###/#####T####"], ["Stickspin 93", ".OO......./SOOZI...../SSZZI...LL/#SZ#I.JJJL/####I.##JL/####TTT###/#####T####"], ["Stickspin 94", ".SS......./SSOOI...../ZZOOI...LL/#ZZ#I.JJJL/####I.##JL/####TTT###/#####T####"], ["Stitch 0", "JJ......../JTTTIIIIOO/JSSLLLZZOO/SSTL...ZZ."], ["Stitch 1", "JJ......../JTTT...ZZ./JSSOOLLLZZ/SSTOOLIIII"], ["Stitch 20", "LOO......./LOOZ.....I/LLZZ..JJJI/##ZTTTSSJI/####TSS##I"], ["Stitch 21", "LLL......./LSSZ.....I/SSZZ..JOOI/##ZTTTJOOI/####TJJ##I"], ["Stitch 74", "IS......../ISS......./IJS......./IJJJ...LOO/###TTTZLOO/####TZZLL#/####.Z####"], ["Stitch 75", "I........./I........./ILLL....../ILS......./##SS...OOJ/###S...OOJ/###ZZTTTJJ/####ZZT###/####.#####"], ["Stitch 76", ".ZZ......./#JZZ...SLL/#JJJ...SSL/####....SL/###TTTIIII/####TOO###/####.OO###/####.#####"], ["Stitch 77", "IJJ......./IJOO...SLL/IJOO...SSL/I##ZZTTTSL/####ZZT###/####...###/####....##/####.#####/####.#####"], ["Stitch 78", "I........./IL......../IL......OO/ILL..JJJOO/###TTTZJSS/####TZZSS#/####.Z####"], ["Stitch 79", ".......ZZ./...L...IZZ/#LLL..JIOO/##STTTJIOO/##SSTJJI##/###S.#####/####.#####"], ["Stitch 80", ".....S..../.....SS.../......S.LL/JJ...IIIIL/JOOTTTZ##L/JOO#TZZ###/####.Z####/####.#####/####.#####"], ["Stitch 82", "L........./L........./LL......../OO.Z.....I/OOZZ..JJJI/##ZTTTSSJI/####TSS##I"], ["Stitch 83", "I........./I........./I........./I........./#LLL....S./#LJJ....SS/##JTTTZOOS/##J#TZZOO#/####.Z####"], ["Stitch 84", ".........I/#........I/#JJZ.....I/#JZZ....SI/#JZTTTLLSS/####TOOL#S/####.OOL##/####.#####"], ["Stitch 85", "I........./I.Z......./IZZ......./IZSS...LL#/#SSTTTOOL#/####TJOOL#/####.JJJ##/####.#####/####.#####"], ["Stitch 86", "LLS...IIII/#LSS...OOJ/#L#S...OOJ/###ZZTTTJJ/####ZZT###/####.#####/####.#####/####.#####"], ["Stitch 87", ".I......../.I......OO/#I......OO/#IJJ...SSZ/##JTTTSSZZ/##J#TLLLZ#/####.L####"], ["Stitch 88", "IS......../ISS.....OO/I#SZ..LLOO/I#ZZ..JL##/##ZTTTJL##/####TJJ###/####.#####"], ["Stitch 89", ".....S...I/J....SS..I/JJJ...SOOI/##TTTZZOOI/###TLLZZ##/####.L####/####.L####/####.#####"], ["Stitch 90", "........OO/.....LLIOO/SZZTTTLIJJ/SSZZT#LIJ#/#S...##IJ#/###...####/####.#####/####.#####/####.#####"], ["Stitch 91", "JJJ......./OOJ....S.I/OOLLL..SSI/##LZZTTTSI/####ZZT##I"], ["Stitch 92", ".......S../.......SSI/OO......SI/OOZZ...LLI/###ZZTTTLI/###JJJT#L#/#####J.###"], ["Stitch 93", "OO.......I/OO.....LLI/JJ......LI/JS.....#LI/JSS....###/##SZZTTT##/####ZZT###/######.###"], ["Stitch 94", "LS......../LSS......Z/LLS.....ZZ/##I.....Z#/##I....###/##IJJTTT##/##IJOOT###/###JOO.###/######.###"], ["Stitch 95", ".SS......./SSOO...JJJ/##OO....ZJ/###I...ZZ#/###IL..Z##/###ILTTT##/###ILLT###/######.###/######.###"], ["Submarine 0", "....JJ...I/...ZJTTT.I/OOZZJLTSSI/OOZLLLSS.I"], ["Submarine 2", ".........I/....S....I/....SSOO.I/ZZTTTSOOLI/JZZT##LLL#/JJJ#####.#/########.#"], ["Submarine 3", ".........I/....S....I/....SSZZ.I/OOTTTSJZZI/OOLT##JJJ#/LLL#####.#/########.#"], ["Submarine 4", ".........I/....J....I/....JJJS.I/OOTTTZZSSI/OOLT##ZZS#/LLL#####.#/########.#"], ["Submarine 16", ".........I/......L..I/....LLLS.I/JJTTTZZSSI/JOOT##ZZS#/JOO#####.#/########.#"], ["Submarine 17", ".........I/......S..I/....ZZSS.I/JJTTTZZSLI/JOOT##LLL#/JOO#####.#/########.#"], ["Submarine 25", ".........I/..L......I/LLL..S...I/ZZTTTSSOOI/JZZT##SOO#/JJJ#####.#/########.#"], ["Submarine 38", "I........./I...S...../IL..SS...Z/ILTTTSOOZZ/JLLT##OOZ#/JJJ#####.#/########.#"], ["Submarine 39", "I........./I...S...../IJ..SS...Z/IJTTTSOOZZ/JJLT##OOZ#/LLL#####.#/########.#"], ["Submarine 40", "I........./I...S...../IZ..SS...L/ZZTTTSJLLL/ZOOT##JJJ#/IOO#####.#/########.#"], ["Submarine 49", "....LLL.../I...LOOJ.Z/ISTTTOOJZZ/ISST##JJZ#/I.S#####.#/########.#"], ["Submarine 51", "S........I/SS..ZZ...I/JSTTTZZOOI/JJJT###OOI/#LLL####.#/#L######.#/########.#"], ["Submarine 61", "...I.Z..../LLLIZZ..../LOOIZTTTSS/JOOI##TSS#/JJJ#####.#/########.#"], ["Submarine 62", "...I.Z..../JJJIZZ..../OOJIZTTTSS/OOLI##TSS#/LLL#####.#/########.#"], ["Submarine 63", "...L.Z..../ILLLZZ..../IJJJZTTTSS/IOOJ##TSS#/IOO#####.#/########.#"], ["Submarine 64", "...I.Z..../OOLIZZ..../LLLIZTTTSS/JJJI##TSS#/OOJ#####.#/########.#"], ["Submarine 66", "S..Z....../SSZZ.....I/JSZTTTLOOI/JJJ#T#LOOI/######LL.I/########.#/########.#"], ["Submarine 67", ".ZZ......./LSZZ.....I/LSSTTTJJJI/LLS#T#OOJI/######OO.I/########.#/########.#"], ["Submarine 68", ".......Z../...#.#ZZ../######ZTTT/########T#/########.#"], ["Submarine 69", "I...LL..../I.TTTLS.../IZZTJLSSOO/I.ZZJJJSOO"], ["Submarine 70", "...LL....I/.TTTLS...I/ZZTJLSSOOI/.ZZJJJSOOI"], ["Submarine 72", "..I.Z...../..IZZ..JJJ/OOIZTTTSSJ/OOI##TSSL#/.#####LLL#/.#########"], ["Submarine 73", "..I.Z...../..IZZ..LLL/OOIZTTTLSS/OOI##TJSS#/.#####JJJ#/.#########"], ["Super T-Spin Double 43", "####..####/###...####/###.######/###..#####/###..#####/###...####/#####T####/####TT####/####.T####"], ["Super T-Spin Double 44", "####..####/###...####/###.######/###..#####/###..#####/###TTT####/####T#####"], ["Super T-Spin Double 47", "###..#####/##...#####/##.#######/##..######/##..######/##...#####/####T#####/###.TT####/####T#####"], ["Super T-Spin Double 48", "###..#####/##...#####/##.#######/##..######/##..######/##TTT#####/###T######"], ["Super T-Spin Double 54", "####.....#/###......#/###T######/###TT#####/###T.#####/####.#####"], ["Super T-Spin Double 92", "..##....../TTT#######/#TJ#######"], ["Super T-Spin Double 97", "..##....../TTT#######/#TJ#######/##.#######"], ["Super T-Spin Double 103", "####....##/###.....##/###TIIII##/###TTJJJ##/###T...J##/###Z...###"], ["Sure FD 1", "....JJJ.../......J..I/.....TLS.I/OOZZTTLSSI/OO.ZZTLLSI"], ["Sure FD 9", "....ZOOI../...ZZOOI../L..Z###IJJ/LTTTSS#IJ#/LLTSS###J#/##.#######"], ["Sure FD 18", "....Z...../...ZZ...../...ZJ...../....JOO..I/...JJOOLLI/STTT####LI/SST#####LI/#S.#######/##.#######"], ["Suspension Bridge TSM 2", "....I...../....I....T/LOOJI...TT/LOOJISSZZT/LLJJSS..ZZ"], ["Suspension Bridge TSM 4", "IIII....../JJLLZZ..../JOOL#ZZ.../JOOL#STTT#/#####SST##/######S.##"], ["Suspension Bridge TSM 5", ".........I/.........I/JJLLZZ...I/JOOL#ZZ..I/JOOL#STTT#/#####SST##/######S.##"], ["Suspension Bridge TSM 10", "I........./IL.ZZ...../IL.SZZ..../ILLSSOO.../####SOO..J/######TTTJ/#######TJJ/#######.##"], ["Suspension Bridge TSM 12", "IIIIOOTJJJ/####OOTTZJ/######TZZL/#######LLL/#######Z##"], ["Suspension Bridge TSM 13", "IIIIOOJJLL/####OOJZZL/######JTZZ/#######TTL/#######T##"], ["Suspension Bridge TSM 17", "IIIIOOLJJT/####OOLJTT/######LLSS/#######SST/#######J##"], ["Suspension Bridge TSM 18", "IIIILLLJJT/####LZZJTT/######ZZSS/#######SST/#######J##"], ["Swanboat 3", ".........I/JJZ......I/JZZ..OO..I/JZTTTOO##I/##STLL####/##SS.L#.../###S.L#.../####.##.../#######..."], ["Swanboat 7", "........S./........SS/OO...Z...S/OOLLZZ...#/###LZ....#/###LI##..#/####I##.../####I##JJT/####I##JTT/#######J.T"], ["Swanboat 15", "...SS....Z/OOSS....ZZ/OOLL....Z#/###L.....#/###LI##..#/####I##.../####I##JJT/####I##JTT/#######J.T"], ["Swanboat 17", "I........./I........./IJS......./IJSS.....Z/JJLS....ZZ/LLL##...Z#/####....##/####OO..##/####OO...#/#######.T#/#######.TT/########T#"], ["Swanboat 19", "LL......../#LS......./#LSS....OO/###S.Z..OO/####ZZ...#/####ZJI.##/#####JI.##/####JJI.##/######I.##/######TTT#/#######T##/#######.##"], ["Swanboat 23", "........LL/.........L/........SL/...Z....SS/OOZZ.....S/OOZ......#/###......#/###.I##..#/####I##.../####I##JJT/####I##JTT/#######J.T"], ["Synergy DT 1", "IJJ......./IJ#.....OO/IJ#...S.OO/I##...SS##/##ZZTTTS##/###ZZTL###/##....L###/#####.LL##"], ["Synergy DT 3", "IOO......./IOO.....JJ/I##...S.J#/I##...SSJ#/##ZZTTTS##/###ZZTL###/##....L###/#####.LL##"], ["Synergy DT 4", "JJZ......./JZZ.....L./JZ.....IL./###..OOILL/###..OOI##/###...#I##/###SST####/##SSTT####/#####T####"], ["Synergy DT 5", "JJZ......./JZZ......./JZ.....OOI/###....OOI/###...SS#I/##TTTSS##I/###TL#####/###.L#####/###.LL####"], ["Synergy DT 6", "JJZ......./JZZ......I/JZ.......I/###.....LI/###..SLLLI/##TTTSS###/###TOOS###/###.OO####/###.######/###.######"], ["Synergy DT 7", ".ZJ......./ZZJ......./ZJJ....OOI/###....OOI/###...SS#I/##TTTSS##I/###TL#####/###.L#####/###.LL####"], ["TKI 3 Opening 6", ".........J/.........J/L..ZZ.S.JJ/LTTTZZSSOO/LLTIIIISOO"], ["TKI 3 Opening 12", "..LI.....Z/LLLI....ZZ/OOJIS...Z#/OOJISSTTT#/#JJ##S#T##"], ["TKI 3 Opening 18", "I..OO....J/I.ZOO....J/IZZLL...JJ/IZ##LSTTT#/####LSST##/#####.S.##"], ["TKI 3 Opening 21", ".........I/.........I/.SSOO....I/SSZOO..LLI/#ZZ##...L#/#Z###JJTL#/#####JTT##/#####J#T##"], ["TKI 3 Opening 27", "........SS/.......SSZ/........ZZ/LLLIIIITZ#/LOOJJJ.TT#/#OO##J#T##"], ["TKI 3 Opening 53", ".......J../L..ZZ.SJJJ/LTTTZZSSOO/LLTIIIISOO"], ["TKI 3 Opening 55", ".........I/.........I/JJJ...LLLI/OOJ...LZZI/OOSSTTT#ZZ/#SS##T####"], ["TKI 3 Opening 56", ".........I/.........I/JJZ...OOLI/JZZ...OOLI/JZSSTTT#LL/#SS##T####"], ["TKI 3 Opening 58", ".........I/.........I/.........I/JJZ...LLLI/JZZ...LOO#/JZTTTSSOO#/###TSS####/###...####"], ["TKI 3 Opening 59", ".........I/.........I/.........I/JJJ...SLLI/OOJ...SSL#/OOZZTTTSL#/###ZZT####/###...####"], ["TKI 3 Opening 66", "L..IIIIOOJ/LTTTSSZOOJ/LLTSSZZ#JJ/#..##Z####"], ["TKI 3 Opening 67", "OOLLL....J/OOLSSIIIIJ/ZZSSTTT#JJ/#ZZ##T####"], ["TKI 3 Opening 68", "L....OOJJJ/LIIIIOOZZJ/LLSSTTT#ZZ/#SS##T####"], ["TKI 3 Opening 69", "IIIIZJ..../SLLZZJJJOO/SSLZTTT#OO/#SL##T####"], ["TKI 3 Opening 74", ".......I../.......I../...ZZLLI../STTTZZLIOO/SST###LJOO/#S.####JJJ"], ["TKI 3 Opening 76", ".........I/S........I/SS...ZJ..I/LS..ZZJ#.I/LTTTZJJ#OO/LLT#####OO/##.#######"], ["TKI 3 Opening 78", "L.......I./L....JJJI./LL...OOJI#/#TTTZOOSI#/##TZZ##SS#/##.Z####S#/##.#######"], ["TKI 3 Opening 97", "......I.../...ZZ.IJJJ/STTTZZIOOJ/SST###IOOL/#S.####LLL"], ["TKI 3 Opening 99", ".J......../.J......../JJ......../I.....S.../ITZZLLSSOO/ITTZZL#SOO/IT.##L####/##.#######"], ["TKI 3 Opening 101", "IOO......./IOO......./I#......../I#.LLJJ.S./##..LJZZSS/#TTTLJ#ZZS/##T#######/##.#######"], ["TKI 3 Opening 102", "....I..Z../....I.ZZ../....ISZ.../OOJJISSTLL/OOJ###STTL/#.J####T.L"], ["TKI 3 Opening 110", "........SS/.......SSZ/........ZZ/LLLIIIITZJ/LOO###.TTJ/#OO####TJJ"], ["TKI 3 Opening 129", ".....J..../...ZZJJJ.I/STTTZZLLLI/SST###LOOI/#S.####OOI"], ["TKI 3 Opening 130", ".....L..../...LLLZZ.I/STTTJJJZZI/SST###JOOI/#S.####OOI"], ["TKI 3 Opening 132", ".........J/...ZZLLI.J/STTTZZLIJJ/SST###LIOO/#S.####IOO"], ["TKI 3 Opening 137", ".........I/.........I/...ZZ..OOI/STTTZZJOOI/SST###JJJL/#S.####LLL"], ["TKI 3 Opening 162", "L..ZZ.S.../LTTTZZSSOO/LLTIIIISOO"], ["TKI 3 Opening 168", "I........./I........./IJ..Z...../IJ#ZZ...SS/JJ#ZTTTSSL/#####T#LLL"], ["TKI 3 Opening 172", "I........./I..SS...../IJSSZ...../IJ#ZZ...LL/JJ#ZTTTOOL/#####T#OOL"], ["TKI 3 Opening 174", "..I......./LLI.SSZ.../#LISSZZ..J/#LI##ZTTTJ/#####OOTJJ/#####OO.##"], ["TKI 3 Opening 176", "JJJILLL.../OOJILSS.../OO#ISSTTTZ/###I###TZZ/#######.Z#/#######.##"], ["TKI 3 Opening 179", "...S....../L..SSOOZZ./LTTTSOOJZZ/LLTIIIIJJJ"], ["TKI 3 Opening 181", "L........./L........./LL...ZJ..I/STTTZZJOOI/SST#ZJJOOI/#S.######I"], ["TKI 3 Opening 183", "S........./SS....IIII/#S..JLLLOO/#TTTJLZZOO/##TJJ##ZZ#/##.#######"], ["TKI 3 Opening 184", "....Z...../...ZZ.IIII/#..ZJOOLLL/#TTTJOOLSS/##TJJ##SS#/##.#######"], ["TKI 3 Opening 185", "....Z...../...ZZ.IIII/#..ZJJJLOO/#TTTSSJLOO/##TSS##LL#/##.#######"], ["TKI 3 Opening 191", "...ZZ....I/STTTZZLOOI/SST#LLLOOI/#S.######I"], ["TKI 3 Opening 199", "L........./L........./LL.....ZJI/STTTOOZZJI/SST#OOZJJI/#S.######I"], ["TKI 3 Opening 201", "S........./SS...ZIJJ./#S..ZZIJOO/#TTTZLIJOO/##TLLLI###/##.#######"], ["TKI 3 Opening 202", "S........./SS...ILLL./#S..JILZOO/#TTTJIZZOO/##TJJIZ###/##.#######"], ["TKI 3 Opening 204", "OO...JJSSI/OO...JSSLI/#TTTZJLLLI/##TZZ####I/##.Z######/##.#######"], ["TKI 3 Opening 205", "OO...LLLJI/OO...LSSJI/#TTTZSSJJI/##TZZ####I/##.Z######/##.#######"], ["TZR Opener 0", ".....OO.../I....OO.../IJJ..STTTZ/IJLLLSSTZZ/IJL...S.Z."], ["TZR Opener 1", ".....OO.../I....OO.../ILJ..STTTZ/ILJJJSSTZZ/ILL...S.Z."], ["TZR Opener 4", "L...ZZ...I/L....ZZ..I/LLSST##OOI/#SSTT##OOI/###JT#####/###JJJ#.#."], ["TZR Opener 19", "JJ..S...../JL..SS...Z/JLTTTSOOZZ/#LLT##OOZ#/#IIII##..#/#######.#."], ["TZR Opener 24", "I........./I........./I...S...../I...SS...Z/LLTTTSOOZZ/#LJT##OOZ#/#LJJJ##..#/#######.#."], ["TZR Opener 33", "#JJJ....../#OOJIIII../#OOL#ZZTTT/#LLL##ZZT#/#######..#/#######.#."], ["TeaL 14", "OO.......I/OOZ......I/#ZZ.....LI/#Z...JLLLI/###..JJJ##/###...####/##TTTSS###/###TSS####"], ["TeaL 63", "I.......LL/IJJSS..OOL/IJSS...OOL/IJ#ZZ...##/####ZZ..##/#####..###/####T..###/####TT..##/####T#####/######.###"], ["TeaL 74", "JJ.......I/JOO..ZZLLI/JOO...ZZLI/##...SS#LI/##..SS####/###..#####/###..T####/##..TT####/#####T####/###.######"], ["Technical TSS 1", "ZZ......../SZZ......./SS......../LS......OO/LTTT...JOO/LLTIIIIJJJ"], ["Technical TSS 8", "OOL......./OOL......I/##LL....JI/###Z....JI/##ZZ...JJI/##ZTTTSS##/####TSS###"], ["Technical TSS 28", "I........./IJJ......./IJOO....../IJOO.....Z/###LLL..ZZ/###L....Z#/####T...##/####TTSS##/####TSS###"], ["Technical TSS 30", "OO......../OO......../ZZ.......I/#ZZ......I/###LL..S.I/####L..SSI/####LTTTS#/######TJ##/####...J##/#####.JJ##"], ["Technical TSS 36", "OOL......./OOL......I/##LL.....I/###Z..JJJI/##ZZ....JI/##ZTTTSS##/####TSS###"], ["Technical TSS 40", "........J./OO.SS...J./OOSSZ..JJL/###ZZ..LLL/###Z.....#/####TIIII#/####TT####/####T...##"], ["Technical TSS 44", "...LL....I/OO.ZL..JJI/OOZZL..J#I/##Z##..J#I/#####..###/#####..###/####TTTSS#/#####TSS##"], ["Tenespin 3", ".........I/JJ.....OOI/JL....SOOI/JL...TSS#I/#LL..TTS##/###ZZT####/###.ZZ####"], ["Tenespin 5", "L.SS....../LSS....OO./LLITJJJOO#/##ITTZJ###/##ITZZ####/##I.Z#####/###..#####/###.######"], ["Tenespin 6", "...L....../.LLL....../OO......SS/OOITJJJSS#/##ITTZJ###/##ITZZ####/##I.Z#####/###..#####/###.######"], ["Tenespin 7", "...L....../.LLL....../.SS....OO./SSITJJJOO#/##ITTZJ###/##ITZZ####/##I.Z#####/###..#####/###.######"], ["Tenespin 8", "I....OO.../I.Z..OO.../IZZ..LJ.../IZ...LJJJ#/##...LL###/##STTT####/##SST#####/###S.#####/###.######"], ["Tenespin 13", "I........./I.Z.....OO/IZZ..LJ.OO/IZ...LJJJ#/##...LL###/##STTT####/##SST#####/###S.#####/###.######"], ["Tenespin 14", "....S...../....SS..J./.....S..JI/#LLLT##JJI/#L#TT##OOI/###ZT##OOI/##ZZ.#####/##Z..#####/####.#####/###.######"], ["Tenespin 15", "....S..I../....SS.I../.....S.I../#LLLT##IOO/#L#TT##JOO/###ZT##JJJ/##ZZ.#####/##Z..#####/####.#####/###.######"], ["Tenespin 21", "....#...../....##..../.....###.#/####.#####/###..#####/###..#####/##TTT#####/###T######"], ["Tenespin 30", "......JJ../S.....JLLI/SS....JZLI/#S##OOZZLI/###.OOZ##I/###T######/###TT#####/###T######"], ["Tenespin 31", "......ZZ../S.....IZZL/SS....ILLL/#S##OOIJJJ/###.OOI##J/###T######/###TT#####/###T######"], ["Tenespin 32", "......ZZ../S.....JZZI/SS....JJJI/#S##OOLLLI/###.OOL##I/###T######/###TT#####/###T######"], ["Tidal Waves 1", "........S./I.......SS/I...L.TTTS/IJJJLZZTOO/I..JLLZZOO"], ["Tidal Waves 3", "......IIII/......ZZLL/......SZZL/......SS#L/#JJJTTTS##/#OOJ#T####/#OO#######"], ["Tidal Waves 4", "......JJJI/......ZZJI/......SZZI/......SS#I/#LOOTTTS##/#LOO#T####/#LL#######"], ["Tidal Waves 5", "......LLLI/......LOOI/......SOOI/......SS#I/#JJZTTTS##/#JZZ#T####/#JZ#######"], ["Tidal Waves 6", "......JJJI/......ZZJI/......SZZI/......SS#I/#OOLTTTS##/#LLL#T####/#OO#######"], ["Tidal Waves 8", ".......ZJI/......ZZJI/......ZJJI/....LLOO#I/#STTTLOO##/#SST#L####/#.S#######"], ["Tidal Waves 9", ".......ZOO/......ZZOO/......ZJJJ/....IIII#J/#STTTLLL##/#SST#L####/#.S#######"], ["Tidal Waves 33", "......OOJI/......OOJI/......SJJI/ZZ....SS#I/#ZZLTTTS##/#LLL#T####/#..#######"], ["Tidal Waves 34", "......JJJI/......ZZJI/......SZZI/LL....SS#I/#LOOTTTS##/#LOO#T####/#..#######"], ["Tidal Waves 35", "......LLLI/......LOOI/......SOOI/ZZ....SS#I/#JJJTTTS##/#ZZJ#T####/#..#######"], ["Tidal Waves 37", "......JJJI/......ZZJI/.......ZZI/....LLOO#I/#STTTLOO##/#SST#L####/#.S#######"], ["Tidal Waves 39", "......Z.S./LLL..ZZ.SS/LI...ZOO#S/#ITJJJOO##/#ITT#J####/#IT#######"], ["Tidal Waves 41", ".....OO.S./LLL..OO.SS/LI...ZZ.#S/#ITJJJZZ##/#ITT#J####/#IT#######"], ["Tidal Waves 43", "JJ....ZZLL/J.....SZZL/JI....SS#L/#IOOTTTS##/#IOO#T####/#I.#######"], ["Tidal Waves 53", "LLLZOO..../L#ZZOO..SS/##ZTTTJSS#/####T#JJJ#/#######..#"], ["Trapeze 0", "ZZ......../SZZ......./SS......../LS......../LTTT.JJJOO/LLTIIIIJOO"], ["Trapeze 1", "ZZ......../SZZ......./SS......../LST......./LTT..JJJOO/LLTIIIIJOO"], ["Trapeze 7", "S........./SS......../#SJJZ...../##JZZ...../##JZ.....I/####TLLOOI/####TTLOOI/####T#L##I/####.#####/####..####/####.#####"], ["Trapeze 11", ".Z..LL..../ZZ...L..../Z###TLIIII/###TT#####/####T#####/####.#####/###..#####/####.#####"], ["Trapeze 12", "I........./I...ZZ..../I....ZZLOO/I###TLLLOO/###TT#####/####T#####/####.#####/###..#####/####.#####"], ["Trapeze 13", "I.....L.../I...LLL.../I....OOJ../I###TOOJJJ/###TT#####/####T#####/####.#####/###..#####/####.#####"], ["Trapeze 14", "....J...../.Z..JJJLS./ZZ...OOLSS/Z###TOOLLS/###TT#####/####T#####/####.#####/###..#####/####.#####"], ["Trapeze 15", "JJ......../JS......../JSS......./##S......I/###Z...LLI/##ZZ..OOLI/##ZTTTOOLI/####T#####"], ["Trapeze 16", "I........./I........./IOO......./IOO......./##S.....LL/##SS....JL/###S....JL/###TTTZJJ#/####TZZ###/####.Z####"], ["Trapeze 17", ".JJ......./#JS......I/#JSS.....I/###S...OOI/###....OOI/###ZZTTT##/####ZZTL##/####.LLL##/####.#####"], ["Trapeze 18", "I........./IOO.....S./IOO.Z...SS/I##ZZ...JS/###Z....J#/####.LLJJ#/####..L###/###TTTL###/####T#####/####.#####"], ["Trapeze 19", "#........./###.....#./###.#...##/#####...##/####....##/####T#####/####TT####/####T#####"], ["Trapeze 20", "I........./I........./IS......../ISS......./##S......./###...JJLL/##TTTZJOOL/###TZZJOOL/###.Z#####"], ["Trapeze 21", "S........./SSJ......./#SJ...LL../#JJ....L.I/##.....L.I/###ZZ..OOI/###TZZ.OOI/###TT.####/###T######"], ["Trapeze 22", "#........./###......./###...##JJ/###....#J#/##IIIIT#J#/#####TT###/######T###/#####.####"], ["Trapeze 23", "S........./SSJ......./#SJ......./#JJ.....OO/##IIII..OO/###ZZ....L/###TZZ.LLL/###TT.####/###T######"], ["Trapeze 24", "#........./###......./###...IIII/###....L##/######TL##/#####TTLL#/######T###/#####.####"], ["Trapeze 26", "OOJJ....../OOJ......./##J......I/###Z...SSI/##ZZ..SSLI/##ZTTTLLLI/####T#####"], ["Trapeze 28", "OOJJ....../OOJ......./##J......I/###Z..LS.I/##ZZ..LSSI/##ZTTTLLSI/####T#####"], ["Trapeze 29", "OOJJ....../OOJ......./##J......I/###....SSI/##TTTZSSLI/###TZZLLLI/###.Z#####"], ["Trapeze 30", "JJ......../JS......../JSS......./##S......I/###....LLI/##TTTZOOLI/###TZZOOLI/###.Z#####"], ["Trinity 1", "##......../#........./#.###...../#..##...../#..##...../#TTT######/##T#######"], ["Trinity 3", "##......../#........./#T########/#TT#######/#T.#######"], ["Trinity 5", "##......../#TTT######/##T#######"], ["Trinity 6", "##......../#........./#.###...../#..##...../#.T##...../#TTT######/##.#######"], ["Trinity 8", "##......../#........./#T########/#TT#######/#T########/##.#######"], ["Trinity 14", "...OO...../...OO..###/####...###/####.JJJ##/####..SJ##/####..SS##/####TTTS##/#####T####"], ["Trinity 18", "I........./I........./I..LL...../I...L...../###.LS...J/##..#SS..J/##..##SZJJ/#TTT##ZZOO/##T###Z#OO/##.#######"], ["Trinity 19", "#........./#........./#..##S..../#...#SS.../###T##SOO#/##TT###OO#/##.T######/##.#######"], ["Trinity 26", "....I...../....I.Z.../....IZZ.../...LIZ..../JLLLSST.OO/JJJSSTTTOO"], ["Trinity 29", "........S./........SS/.........S/J...#LLL.I/JJJZ#L#..I/OOZZ###..I/OOZ###TTTI/#######TO#"], ["Trinity 31", "........#./........##/.J.......#/#JJJ####T#/#######TT#/#######.T#"], ["Trinity 34", "##..#...../#...######/#.########/#..#######/#.T#######/#TTT######/##.#######"], ["Trinity 37", "..##....../...#######/##.#######/#..#######/#.T#######/#TTT######/##.#######"], ["Triple Triple PC 2", ".......OOJ/I......OOJ/I.....ZZJJ/IS.....ZZ#/ISSLLLT###/##SL#TT###/######T###/###.######"], ["Triple Triple PC 4", ".........J/.........J/........JJ/I.......OO/I.....ZZOO/IS.....ZZ#/ISSLLLT###/##SL#TT###/######T###/###.######"], ["Triple Triple PC 6", ".....J..../I....JJJOO/I.....ZZOO/IS.....ZZ#/ISSLLLT###/##SL#TT###/######T###/###.######"], ["Triple Triple PC 21", ".........#/.........#/IIII....##/#S......##/#SSTZZ####/##STTZZ###/###T######"], ["Triple Triple PC 22", ".........#/.........#/IIII....##/#OO.....##/#OOTZZ####/##TT.ZZ###/###T######"], ["Triple Triple PC 23", ".........#/....S....#/.L..SSOO##/#LTTTSOO##/#LLTZZ####/##...ZZ###/###.######"], ["Triple Triple PC 24", "JJ.....OO#/JI...LSOO#/JI...LSS##/#I...LLS##/#I..ZZ####/##TTTZZ###/###T######"], ["Triple Triple PC 48", "........##/#.......##/#....Z####/#...ZZ####/#L..Z#####/#LTTT#####/#LLT######/##...#####/###.######"], ["Triple Triple PC 90", ".......OO#/I......OO#/I.....ZZ##/IS.....ZZ#/ISSLLLT###/##SL#TT###/#####JT###/###.#JJJ##"], ["Trustworthy DT 1", "....Z...../OO.ZZSS..J/OOLZSSTTTJ/LLLIIIITJJ"], ["Trustworthy DT 6", "..Z......./.ZZ......J/.Z.......J/OOTIIIILJJ/OOTT#LLLSS/##T####SS#"], ["Trustworthy DT 10", ".OO......./.OO......J/.Z.......J/ZZTIIIILJJ/ZTT.#LLLSS/##T####SS#"], ["Trustworthy DT 13", ".....S..../I....SS.../I...ZLS..J/IOOZZLTTTJ/IOOZ#LLTJJ/##.####..#"], ["Trustworthy DT 16", "........I./........I./........I./........I./.......ZZ./JJ#LSTTTZZ/J##LSSTOO#/J#.LLS.OO#"], ["Trustworthy DT 19", "........Z./.......ZZ./.......Z#./......LL#I/.......L#I/OOJJSSTL#I/OOJSSTT##I/##J###T###"], ["Trustworthy DT 21", ".......Z.I/......ZZ#I/..S...Z##I/OOSSTTT##I/OOLSJT####/LLL.JJJ###"], ["Trustworthy DT 22", ".......Z.I/..L...ZZ#I/..L...Z##I/OOLLTTT##I/OOSSJT####/.SS.JJJ###"], ["Trustworthy DT 23", "........Z./.......ZZI/.......Z#I/...SS..##I/LLSSTTT##I/.LOOJT####/.LOOJJJ###"], ["Trustworthy DT 25", ".........I/....Z....I/...ZZ....I/JJ#ZTTTLLI/J##SSTOOL#/J#SS..OOL#"], ["Trustworthy DT 28", "........S./........SS/....Z....S/LOOZZIJJT#/LOOZ#IJTT#/LL.##IJ.T#/####.I####"], ["Trustworthy DT 31", "........S./........SS/....Z....S/LLLZZIJJT#/LOOZ#IJTT#/.OO##IJ.T#/####.I####"], ["Trustworthy DT 33", "I.......#./I.......##/I...#.TTT#/I######T##/####.#####"], ["Trustworthy DT 41", ".......OO./.......OO./.......LL./.Z...JJJL./ZZ....SJL./ZIIII.SS##/####..#S##/###TTT####/####T#####/#####.####"], ["Trustworthy DT 45", "..Z......./.ZZ......./IZTTTLLLOO/I##TSLJJOO/I##.SSJ..#/I#...SJ..#/###.######"], ["Trustworthy DT 50", "......Z.../JJ..IZZ.../J...IZS.../JTLLI#SSOO/#TTLI##SOO/#T.L###..#/##.####..#"], ["Trustworthy DT 53", ".OO......./.OO..S..../.JJ..SS.../.J...LS.../.J.LLL#.../##..###I.Z/#TTT###IZZ/##T####IZ#/##.####I.#"], ["Trustworthy DT 57", ".OO...Z.../.OO..ZZ.../.##..ZS.../I##..#SS../I##..##S../I#...##LLL/I#T####LJJ/##TT####J#/##T#####J#"], ["Trustworthy DT 59", "J....S..../JJJ..SS.../OO...LS.../OO.LLL#.../##..###I.Z/#TTT###IZZ/##T####IZ#/##.####I.#"], ["Trustworthy DT 63", "I........./I.....Z.../I....ZZ.../IOO..ZS.../#OO..#SS../###..##S../##...##LLL/##T####LJJ/##TT####J#/##T#####J#"], ["Trustworthy DT 64", "........S./JJ.L..ZZSS/JOOLTTTZZS/JOOLLTIIII"], ["Trustworthy DT 65", "..Z......./.ZZ......I/.Z.......I/OOTLLJJSSI/OOTTLJSS#I/##T#LJ####"], ["Trustworthy DT 67", ".OO......./.OO......I/.Z.......I/ZZTLLJJSSI/ZTT.LJSS#I/##T#LJ####"], ["Tsar Cannon 1", "........OO/........OO/S..JJ..L##/SSIJ...L##/#SIJTZZLL#/##I#TTZZ##/##I#T#####/#####.####"], ["Tsar Cannon 2", "........##/........##/#..##..###/####TTT###/#####T####"], ["UT Cannon 2", ".L......../.L......../ILL......./IOO......./IOOSS...../I#SS....../####TZZJJJ/###TTTZZ#J/####...##./####....#./####.####."], ["UT Cannon 4", "ILOO....../ILOO....../ILLSS...../I#SS....../####TZZJJJ/###TTTZZ#J/####...##./####....#./####.####."], ["UT Cannon 6", "####....../####....../#####T..../####TTT.../####.#####/###...####/####...##./####....#./####.####."], ["UT Cannon 7", "####....../####....../#####...../####....../####T#####/###.TT####/####T..##./####....#./####.####."], ["UT Cannon 8", "####....../####....../#####...../####....../####.#####/###...####/####T..##./####TT..#./####T####."], ["UT Cannon 9", "####....../####....../#####...../####....../####.#####/###TTT####/####T..##./####....#./####.####."], ["UT Cannon 10", "####....../####....../#####...../####....../####T#####/###TTT####/####...##./####....#./####.####."], ["UT Cannon 11", "JJLOO...../J#LOO...../J#LL....../###......./###....S../#####..SS./####....SI/####TZZ##I/####TTZZ#I/####T####I"], ["UT Cannon 13", "..L......./..L......./JJLL....../J#OO....../J#OO....../###......./###....S../#####..SS./####....SI/####TZZ##I/####TTZZ#I/####T####I"], ["UT Cannon 15", "LOO......./LOO......./LLJJJ...../####J...../####...S../#####..SS./####....SI/####TZZ##I/####TTZZ#I/####T####I"], ["UT Cannon 17", "L........./L........./LL......../OO......../OOJJJ...../####J...../####...S../#####..SS./####....SI/####TZZ##I/####TTZZ#I/####T####I"], ["UT Cannon 19", "I........./IJJ......./IJOO....../IJOO....../#####...../#####...../####Z...../###ZZ...S./###ZTTT#SS/#####TL##S/####LLL.##"], ["UT Cannon 21", ".OO......./IOO......./IJJ......./IJ#......./IJ#......./####....../####....../####Z...../###ZZ...S./###ZTTT#SS/#####TL##S/####LLL.##"], ["UT Cannon 25", "I........./I.ZJ....../IZZJ....../IZJJ....../###OO...../###OO...../#####...../#####...S./####TTT#SS/#####TL##S/####LLL.##"], ["Upside Down Table 2", "IJJSS..LOO/IJSS...LOO/IJ##TZZLL#/I##TTTZZ##/####...###/####...###/####...###"], ["Upside Down Table 10", "......LL../.......L../..IIII.L../#####..###/####...###/####T#####/###TT.####/####T#.###/####.#####/####.#.###"], ["Upside Down Table 13", "..OO.....I/.ZOO....JI/ZZSS....JI/ZSS....JJI/#####..###/####...###/####TLL###/####TTL###/####T.L###"], ["Upside Down Table 14", "..SS.....I/.SSZ....JI/OOZZ....JI/OOZ....JJI/#####..###/####...###/####TLL###/####TTL###/####T.L###"], ["Upside Down Table 16", ".........I/.........I/..OO.....I/.ZOO..JJJI/ZZ##..LLJ#/Z###...L##/####SS.L##/###SS..###/#####..###/####TTT###/#####T####"], ["Upside Down Table 17", ".........I/.........I/..OO.....I/.ZOO..LLLI/ZZ##..LJJ#/Z###...J##/####SS.J##/###SS..###/#####..###/####TTT###/#####T####"], ["Upside Down Table 19", ".........I/.Z..J....I/ZZSSJ..OOI/ZSSJJ..OOI/#####..###/####...###/####TLL###/####TTL###/####T.L###"], ["Upside Down Table 21", "........LL/I.OO.....L/ISOOZ...JL/ISSZZ...J#/I#SZ#..JJ#/#####..###/#####..###/#####..###/####TTT###/#####T####"], ["Upside Down Table 22", "........LL/I.SS.....L/ISSOO...JL/IZZOO...J#/I#ZZ#..JJ#/#####..###/#####..###/#####..###/####TTT###/#####T####"], ["Upside Down Table 23", "........LL/I.ZS.....L/IZZSS...JL/IZOOS...J#/I#OO#..JJ#/#####..###/#####..###/#####..###/####TTT###/#####T####"], ["Upside Down Table 24", "........LL/I.ZZ.....L/IOOZZ...JL/IOOSS...J#/I#SS#..JJ#/#####..###/#####..###/#####..###/####TTT###/#####T####"], ["Veggie Cannon 4", ".SS.....OO/SS##..J.OO/###L....##/####ZZTTT#/#####ZZT##/###IIII.##"], ["Veggie Cannon 15", ".........Z/IJJ.....ZZ/IJS.....ZL/IJSS...LLL/I##S....##/####OO#T##/####OOTT##/#######T##"], ["Veggie Cannon 18", "I.......LL/I........L/IOO.....ZL/IOO....ZZ#/###S...Z##/###SSTTT##/####SJT###/####.JJJ##"], ["Veggie Cannon 25", ".........I/LLLOO....I/LZSOO....I/ZZSS.....I/Z##STJJJ##/####TT#J##/####T...##/#######.##"], ["Volcano DT 1", "OO......../OO......ZI/##.....ZZI/##S.L..Z#I/##SSLTTT#I/###SLLTJ##/######.J##/#####.JJ##"], ["Volcano DT 2", "I........./IJJ......./IJ......../IJ....S.OO/##.Z..SSOO/##ZZ...S##/##ZLLLT###/###L#TT###/######T###/#####.####"], ["Volcano DT 3", "I........./I........./IL......../IL......Z./#LL....ZZ./###...SZOO/##JJ..SSOO/##J...#S##/##J#.T####/####.TT###/#####T####"], ["Volcano DT 4", "OO......../OO......../#S......../#SS.....ZI/##S....ZZI/##LL...Z#I/###L.JJ##I/###L.J####/####.J####/###TTT####/####T#####/####.#####"], ["Volcano DT 7", "OO.......I/OO.......I/##....J..I/##S...JJJI/##SSTTTZ##/###SLTZZ##/####L.Z###/####LL####"], ["Volcano DT 9", "IOO......./IOO.....LL/I##J....ZL/I##J...ZZL/##JJ...Z##/###TTTSS##/####TSS###/####..####"], ["Volcano DT 11", "OO.......J/OO.......J/##......JJ/##S...IIII/##SSTTTZ##/###SLTZZ##/####L.Z###/####LL####"], ["Volcano DT 19", ".ZZ......I/##ZZ..LL.I/##OO...L#I/##OOSSTL#I/###SSTTJ##/######TJ##/#####.JJ##"], ["Volcano DT 20", ".##......#/####..##.#/####TTT###/#####T####"], ["Volcano DT 21", "S........./SSOO....LI/#SOO..LLLI/###.....ZI/##JJ...ZZI/##J...#Z##/##J#.T####/####.TT###/#####T####"], ["Volcano DT 22", "#........./####....##/####..####/###TTTSS##/####TSS###/###...####/####.#####/####.#####"], ["VriwGurs 1", "I.....JJLL/I.....JOOL/I.....JOOL/I.....####/#....ZZ###/###TTTZZ##/####TSS###/####SS####"], ["VriwGurs 6", "I.....LOOJ/I.....LOOJ/I.....LLJJ/I.....####/#....ZZ###/###TTTZZ##/####TSS###/####SS####"], ["VriwGurs 29", "......JJLL/......JOOL/......JOOL/.I....####/#IZZTTT###/#I#ZZTSS##/#I###SS###/#####.####"], ["VriwGurs 34", "......LOOJ/......LOOJ/......LLJJ/.I....####/#IZZTTT###/#I#ZZTSS##/#I###SS###/#####.####"], ["Waiting Moon Stacking 1", "LL......../#L......../#L..OO.ZZ./#...OO#SZZ/#TJJJ##SSI/#TT#J###SI/#T#######I/##.######I"], ["Waiting Moon Stacking 6", "LL......../#L....Z.../#L...ZZ.OO/#....Z#SOO/#TJJJ##SSI/#TT#J###SI/#T#######I/##.######I"], ["Waiting Moon Stacking 7", "LL......../#L...ZZ.../#L..OOZZ../#...OO#S../#TJJJ##SSI/#TT#J###SI/#T#######I/##.######I"], ["Waiting Moon Stacking 34", ".ZJ......./ZZJ......./ZJJ..OO.../##...OO..I/##TSS##LLI/#TT.####LI/##T#######"], ["Waiting Moon Stacking 35", ".##......./###......./###..##OO./##TTT##OO#/###T######"], ["WolfMoon Cannon 25", ".......JJ./..S....JOO/I.SS...JOO/I.ZSL.####/IZZ#L...##/IZ##LL.T##/######TT##/#######T##"], ["WolfMoon Cannon 26", "........OO/..S....JOO/I.SS...JJJ/I.ZSL.####/IZZ#L...##/IZ##LL.T##/######TT##/#######T##"], ["WolfMoon Cannon 28", "I........./I........./I......J../IZOO...JJJ/ZZOOL.####/ZSS#L...##/SS##LL.T##/######TT##/#######T##"], ["WolfMoon Cannon 29", "I........./I........./I......J../ISSZ...JJJ/SSZZL.####/OOZ#L...##/OO##LL.T##/######TT##/#######T##"], ["WolfMoon Cannon 32", "JJ...#..S./JIOO##..SS/JIOO#...#S/LI###TZZ##/LI##TT.ZZ#/LL###T####/#####...##/######.###"], ["WolfMoon Cannon 33", "IJ...#..S./IJJJ##..SS/ILLL#...#S/IL###TZZ##/OO##TT.ZZ#/OO###T####/#####...##/######.###"], ["WolfMoon Cannon 35", "IJJJ....../IZZJ....../ISZZ....LL/ISSOO....L/##SOO#..#L/######..##/#####TTT##/######T###/#####...##/######.###"], ["Wrench PC 0", "I....SS.../IJJ.SSTTT./IJLLLZZTOO/IJL...ZZOO"], ["Wrench PC 1", "I....SS.../ILJ.SSTTT./ILJJJZZTOO/ILL...ZZOO"], ["Wrench PC 6", ".......JJZ/.......JZZ/S.....LJZI/SS..LLLOOI/#STTT##OOI/###T#####I/###...####"], ["Wrench PC 26", "........OO/.....J..OO/S....JIIII/SS..JJZZLL/#STTT##ZZL/###T#####L/###...####"], ["XZ Cannon 14", "......####/##.....###/###.T#####/###TTT####"], ["XZ Cannon 16", "I........./I.......L./I.SS..OOL./ISS...OOLL/JJJTZZ####/##JTTZZ###/###T######"], ["XZ Cannon 17", ".........I/.......LLI/..SS..OOLI/JSS...OOLI/JJJTZZ####/##TT.ZZ###/###T######"], ["XZ Cannon 18", "I........./I.Z....OO./IZZ....OOL/IZTTTSSLLL/JJJTSS####/##J....###/###.######"], ["XZ Cannon 21", ".....OOJJJ/.....OOLSJ/.....LLLSS/.....IIIIS/....ZZ####/##TTTZZ###/###T######"], ["XZ Cannon 22", ".....LLLOO/.....LSSOO/.....SSJJJ/.....IIIIJ/....ZZ####/##TTTZZ###/###T######"], ["XZ Cannon 23", ".....SIIII/.....SSLLL/.....JSLOO/.....JJJOO/....ZZ####/##TTTZZ###/###T######"], ["XZ Cannon 24", ".....JIIII/.....JJJSS/.....OOSSL/.....OOLLL/....ZZ####/##TTTZZ###/###T######"], ["XZ Cannon 32", "##......##/####.....#/#####.T###/#####TTT##"], ["XZ Cannon 34", "I........./IL......../IL..SS..OO/ILLSS...OO/##JJJTZZ##/####JTTZZ#/#####T####"], ["XZ Cannon 35", "I........./I........./ILLLSS..OO/ILJSS...OO/##JJJTZZ##/####TT.ZZ#/#####T####"], ["XZ Cannon 36", "IOO......./IOO......./ISLL...J../ISSL...JJJ/##SL..ZZ##/####TTTZZ#/#####T####"], ["Yackspin 7", "..###...../....#...../##.T##..../##TT######/###T######/##..######/##.#######/##.#######"], ["Yackspin 8", "..###IZZ../....#IJZZ./OO.T#IJJJ./OOTT#I#LLL/###T###LSS/##..###SS./##.#######/##.#######"], ["Yackspin 9", "..J..I..../..JJJI..../..###I..../....#IZ.../OO.T#ZZ.../OOTT#Z#LLL/###T###LSS/##..###SS./##.#######/##.#######"], ["Yackspin 10", "..###..I.J/....#.ZI.J/OO.T#ZZIJJ/OOTT#Z#ISS/###T###SSL/##..###LLL/##.#######/##.#######"], ["Yackspin 11", "..###I.Z../....#IZZ../OO.T#IZSLL/OOTT#I#SSL/###T###JSL/##..###JJJ/##.#######/##.#######"], ["Yackspin 12", "..JJJ.SS../....J.LSS./##.T#ILLLZ/##TT#IOOZZ/###T#IOOZ#/##..#I####/##.#######/##.#######"], ["Yackspin 16", "..####..../....##..../##T#######/##TT######/##T#######/##.#######"], ["Yackspin 19", ".........#/.........#/....###.##/..########/.TTT######/##T#######"], ["Yamaha Stacking 18", "OOI......./OOI......./OOIJJ...../OOIJ....SS/###JTZZSS#/###LTTZZ##/###LT#####/###LL.####"], ["Yamaha Stacking 27", "OO......../OO......LL/OO.SS...JL/OOSS....JL/###ITZZJJ#/###ITTZZ##/###IT#####/###I..####"], ["Yamaha Stacking 37", "OOI......./OOI......./OOI......Z/OOI..SLLZZ/###..SSLZ#/###TTTSL##/###JT#####"], ["Yoshihiro SD Setups 0", ".....##.../######...T/#######.TT/#########T"], ["Yoshihiro SD Setups 50", "#######.../########T./#######TTT"], ["Yoshihiro SD Setups 71", ".....##.../######..T./#######TTT/#########."], ["Yoshihiro SD Setups 79", "######T.../######TT.L/######TLLL"], ["Yoshihiro SD Setups 95", "..LLIIIIOO/...L..S.OO/...LZZSS##/...##ZZS##/STTT######/SST#######/.S.#######"], ["Yoshihiro SD Setups 96", "..########/...#..#.##/JJT#######/JTT#######/J#T#######"], ["Yoshihiro SD Setups 101", "#######.../######...T/#######.TT/#########T"], ["Yoshihiro SD Setups 112", "....OO..../####OO..../#####TTT.L/######TLLL/#########."], ["Yoshihiro SD Setups 115", "...OO...../...OO...../####.....T/#####...TT/#########T"], ["Yoshihiro SD Setups 117", "#####S..../#####SS.../######S.../######...T/#######.TT/#########T"], ["Yoshihiro SD Setups 124", ".....OO.../.....OO..J/######TTTJ/#######TJJ/#########."], ["You's Mechanical TSD 0", "IT......../ITT...ZZLL/ITSSOOJZZL/ISS.OOJJJL"], ["You's Mechanical TSD 2", "JJ.......I/JOO...SLLI/JOO...SSLI/##ZZTTTSLI/###ZZT####/###.######"], ["You's Mechanical TSD 4", ".........I/JJ.......I/JOO...SLLI/JOO...SSLI/##ZZTTTSL#/###ZZT####/###...####/###.######"], ["You's Mechanical TSD 6", "IT......../ITT...LJJJ/ITSSOOLZZJ/ISS.OOLLZZ"], ["You's Mechanical TSD 21", ".........I/.........I/JJ.......I/JOO...SLLI/JOO...SSL#/##ZZTTTSL#/###ZZT####/###...####/###...####/###.######"], ["You's Mechanical TSD 22", ".........I/.........I/.........I/JJ.......I/JOO...SLL#/JOO...SSL#/##ZZTTTSL#/###ZZT####/###...####/###...####/###...####/###.######"], ["You's Mechanical TSD 24", "I........./I......LLL/IOO...SLJJ/IOO...SSJ#/##ZZTTTSJ#/###ZZT####/###...####/###...####/###.######"], ["You's Mechanical TSD 25", "I........./I......JJJ/IOO...SLLJ/IOO...SSL#/##ZZTTTSL#/###ZZT####/###...####/###...####/###.######"], ["Yuchan Cannon 1", ".......S../.......SS./JJ..LOO#S./J...LOO##I/JTZZLL###I/#TTZZ####I/#T#######I/##.#######"], ["Yuchan Cannon 2", ".......#../.......##./##..#####./#TTT######/##T#######"], ["ZOS Tower 1", "...S....../...SS...../....S...../....OO...I/....OO..JI/LLLZZTTTJI/L...ZZTJJI"], ["ZOS Tower 3", "...#LL..../I..##L.SSZ/I...#LSSZZ/IJJT##OOZ#/IJTT##OO##/#J.T######"], ["ZOS Tower 4", "...#LL..../I..##L.ZOO/I...#LZZOO/IJJT##ZSS#/IJTT##SS##/#J.T######"], ["ZOS Tower 5", "........S./........SS/...#LL...S/I..##L...Z/I...#L..ZZ/IJJT##OOZ#/IJTT##OO##/#J.T######"], ["ZOS Tower 12", ".......JJJ/...ZZ.IOOJ/S...ZZIOOL/SS.###ILLL/#S.###I###/#TTT######/##T#######"], ["ZOS Tower 13", ".......LLL/...ZZ.ILOO/S...ZZIJOO/SS.###IJJJ/#S.###I###/#TTT######/##T#######"], ["ZOS Tower 14", ".......OOI/...ZZ.JOOI/S...ZZJJJI/SS.###LLLI/#S.###L###/#TTT######/##T#######"], ["ZOS Tower 17", "..#LLOO.../..##LOOS.I/...#LZZSSI/JJ.###ZZSI/J..######I/JTTT######/##T#######/##.#######/#.########"], ["ZOS Tower 18", "..#####.../..######.#/...#######/##T#######/#TT#######/##T#######/#.########"], ["ZOS Tower 19", "..#####.../..######.#/TTT#######/#T########"], ["Zaptor Stacking 1", "S......OO./SS.....OO./LS......ZJ/LTTT...ZZJ/LLTIIIIZJJ"], ["Zaptor Stacking 4", ".......S../OOJ....SSI/OOJ.....SI/#JJ....##I/##LLL..##I/##LZZTTT##/####ZZT###"], ["Zaptor Stacking 7", "........I./L......ZI./L.S...ZZI./LLSS..Z#I./###STTT###/###OOTJJ##/###OO.J###/#####.J###"], ["Zaptor Stacking 11", ".......ZZ./JJJ...OOZZ/LLJ...OO#I/#LTTTSS##I/#L#TSS###I/####..###I/#####.####/#####.####"], ["Zaptor Stacking 19", ".......LLI/JJZ...OOLI/JZZ...OOLI/JZTTTSS##I/###TSS####/###...####/####..####/#####.####/#####.####"], ["Zaptor Stacking 20", ".......S../.......SS./LLL...OOS./LJJ...OO#I/#JZZTTT##I/#J#ZZT###I/####..###I/####..####/#####.####"], ["Zaptor Stacking 21", ".......S../.......SS./JJJ...OOS./LLJ...OO#I/#LZZTTT##I/#L#ZZT###I/####..###I/####..####/#####.####"], ["Zaptor Stacking 27", ".J......../.J.....OOI/JJSS...OOI/#SS....##I/##LLL..##I/##LZZTTT##/####ZZT###"], ["Zaptor Stacking 29", "I.....ZZLL/I.....JZZL/I#OO..JJJL/I#OO...###/####SST###/###SSTT###/#####.T###"], ["Zaptor Stacking 30", "I.....LJJJ/I.....LZZJ/I#OO..LLZZ/I#OO...###/####SST###/###SSTT###/#####.T###"], ["Zaptor Stacking 32", ".........I/.........I/........LI/.....S..LI/OO...SSJLL/OOZ...SJJJ/#ZZ...####/#Z....####/####..####/####TTT###/#####T####"], ["Zaptor Stacking 33", ".........I/.........I/........JI/.....S..JI/OO...SSJJL/OOZ...SLLL/#ZZ...####/#Z....####/####..####/####TTT###/#####T####"], ["Zaptor Stacking 35", "........OO/........OO/........Z#/.JI...LZZ#/.JI...LZ##/JJI..#LL##/##I..#####/###...####/###SST####/##SSTT####/####.T####"], ["Zaptor Stacking 37", "........##/........##/........##/.##...####/.##...####/###..#####/###..#####/###TTT####/####T#####"], ["\uFF1A-0 Stacking 61", ".........I/L........I/L.S.....JI/LLSS....JI/###S...JJ#/##OO....##/##OO.TZZ##/####.TTZZ#/#####T####"], ["\uFF1A-0 Stacking 75", "I........./I........./IS.....JJJ/ISS....OOJ/##S....OO#/##ZZ...L##/###ZZ..L##/####TTTLL#/#####T####"], ["\uFF1A-0 Stacking 80", "JJJ......I/LLJ......I/#L.....OOI/#LS....OOI/##SS...###/###S...###/###TTTZ###/####TZZ###/#####Z.###"]];

  // ../tetrio-hub/tools/butter/package-entry.js
  var import_quiz_core = __toESM(require_quiz_core());

  // ../tetrio-hub/tools/butter/opener-lib.json
  var opener_lib_default = [{ name: "11\u5206\u306E1\u5F15\u3044\u305F\u3089\u59A5\u5354\u3057\u304B\u3067\u304D\u306A\u3044\u7832", en: "1-11th Compromise Cannon / 2nd bag", ja: true, rows: [1007, 1015, 999, 1015, 967, 207, 15], empty: [0, 8, 24, 8, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "o", c: [[2, 5], [3, 5], [2, 6], [3, 6]] }, { t: "t", c: [[7, 0], [6, 1], [7, 1], [7, 2]] }, { t: "s", c: [[2, 3], [1, 4], [2, 4], [1, 5]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[5, 2], [6, 2], [4, 3], [5, 3]] }, { t: "j", c: [[0, 1], [0, 2], [0, 3], [1, 3]] }, { t: "j", c: [[0, 4], [0, 5], [0, 6], [1, 6]] }, { t: "l", c: [[8, 0], [9, 0], [8, 1], [8, 2]] }, { t: "l", c: [[6, 3], [7, 3], [6, 4], [6, 5]] }], then: ["tspin3", "tspin2"] }, { name: "3D Cannon", en: "3D Cannon / Second Bag", ja: false, rows: [1011, 1015, 995, 1011, 1015, 1008, 248], empty: [0, 8, 28, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 1], [0, 2], [0, 3], [0, 4]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[5, 5], [6, 5], [5, 6], [6, 6]] }, { t: "t", c: [[4, 3], [5, 3], [6, 3], [5, 4]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "s", c: [[8, 4], [7, 5], [8, 5], [7, 6]] }, { t: "z", c: [[4, 0], [4, 1], [5, 1], [5, 2]] }, { t: "z", c: [[7, 3], [8, 3], [6, 4], [7, 4]] }, { t: "j", c: [[5, 0], [6, 0], [6, 1], [6, 2]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[4, 4], [4, 5], [3, 6], [4, 6]] }], then: ["tspin2", "tspin2"] }, { name: "4-Wide Setups", en: "4-Wide Setups / Center 4 Wide", ja: false, rows: [1015, 1019, 1011, 1019, 963, 775, 769, 769], empty: [0, 4, 12, 4, 0, 0, 0, 0], book: [{ t: "i", c: [[7, 0], [7, 1], [7, 2], [7, 3]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[8, 6], [9, 6], [8, 7], [9, 7]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[5, 3], [6, 3], [6, 4], [7, 4]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[1, 3], [1, 4], [1, 5], [2, 5]] }, { t: "l", c: [[8, 2], [9, 2], [8, 3], [8, 4]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin3"] }, { name: "5% Cannon v2", en: "5% Cannon v2 / Bag 2", ja: false, rows: [1015, 1019, 1011, 1019, 963, 391, 7, 7], empty: [0, 4, 12, 4, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 3], [1, 4], [1, 5], [1, 6]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[6, 4], [7, 4], [7, 5], [8, 5]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[7, 2], [5, 3], [6, 3], [7, 3]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }, { t: "l", c: [[2, 5], [2, 6], [1, 7], [2, 7]] }], then: ["tspin3"] }, { name: "ADT Opener", en: "ADT Opener / Early I TSD route", ja: false, rows: [887, 1015, 995, 7, 7, 7, 13], empty: [0, 8, 28, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 1], [0, 2], [0, 3], [0, 4]] }, { t: "i", c: [[6, 2], [7, 2], [8, 2], [9, 2]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[5, 0], [6, 0], [6, 1], [7, 1]] }, { t: "s", c: [[1, 4], [0, 5], [1, 5], [0, 6]] }, { t: "z", c: [[4, 0], [4, 1], [5, 1], [5, 2]] }, { t: "j", c: [[1, 1], [1, 2], [1, 3], [2, 3]] }, { t: "j", c: [[2, 4], [2, 5], [2, 6], [3, 6]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }], then: ["tspin2"] }, { name: "Air TSD", en: "Air TSD", ja: false, rows: [267, 1019, 1009, 259, 2], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[4, 2], [5, 2], [6, 2], [7, 2]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "l", c: [[3, 0], [3, 1], [4, 1], [5, 1]] }], then: ["tspin2"] }, { name: "Aitch Stacking", en: "Aitch Stacking / Second and Third Bag", ja: false, rows: [1019, 1021, 1017, 1021, 1009, 1011, 192], empty: [0, 2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[6, 1], [7, 1], [6, 2], [7, 2]] }, { t: "o", c: [[7, 3], [8, 3], [7, 4], [8, 4]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[5, 3], [4, 4], [5, 4], [4, 5]] }, { t: "z", c: [[4, 0], [4, 1], [5, 1], [5, 2]] }, { t: "z", c: [[7, 5], [8, 5], [6, 6], [7, 6]] }, { t: "j", c: [[4, 2], [2, 3], [3, 3], [4, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[6, 3], [6, 4], [5, 5], [6, 5]] }], then: ["tspin3", "tspin2"] }, { name: "Ajanba TSD", en: "Ajanba TSD", ja: false, rows: [1015, 995, 947, 1], empty: [8, 28, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "l", c: [[7, 1], [7, 2], [8, 2], [9, 2]] }], then: ["tspin2"] }, { name: "Ajanba TSD \u305D\u306E2", en: "Ajanba TSD / Second Bag and later", ja: false, rows: [1015, 995, 959, 799, 903, 903], empty: [0, 0, 64, 224, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[2, 2], [3, 2], [3, 3], [4, 3]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "z", c: [[8, 3], [9, 3], [7, 4], [8, 4]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[9, 4], [7, 5], [8, 5], [9, 5]] }, { t: "l", c: [[7, 1], [7, 2], [8, 2], [9, 2]] }, { t: "l", c: [[0, 4], [0, 5], [1, 5], [2, 5]] }], then: ["tspin2", "tspin2"] }, { name: "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP", en: "Albatross Special / Introduction", ja: true, rows: [570, 1019, 1009, 536], empty: [0, 4, 14, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[3, 0], [4, 0], [3, 1], [4, 1]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[8, 1], [6, 2], [7, 2], [8, 2]] }, { t: "l", c: [[5, 0], [5, 1], [6, 1], [7, 1]] }], then: ["tspin2"] }, { name: "Albatross Special (Mirrored)", en: "Albatross Special / Mirrored Setup", ja: false, rows: [369, 895, 575, 97], empty: [0, 128, 448, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[5, 0], [6, 0], [5, 1], [6, 1]] }, { t: "s", c: [[4, 2], [5, 2], [5, 3], [6, 3]] }, { t: "z", c: [[8, 0], [8, 1], [9, 1], [9, 2]] }, { t: "j", c: [[4, 0], [2, 1], [3, 1], [4, 1]] }, { t: "l", c: [[1, 1], [1, 2], [2, 2], [3, 2]] }], then: ["tspin2"] }, { name: "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9TSD", en: "Albatross Special / Albatross TSD", ja: true, rows: [117, 1015, 995, 49], empty: [0, 8, 28, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "s", c: [[2, 0], [1, 1], [2, 1], [1, 2]] }, { t: "z", c: [[5, 2], [6, 2], [4, 3], [5, 3]] }, { t: "j", c: [[9, 1], [7, 2], [8, 2], [9, 2]] }, { t: "l", c: [[6, 0], [6, 1], [7, 1], [8, 1]] }], then: ["tspin2"] }, { name: "\u7121\u540D\u7832", en: "Albatross Special / Pelican Opener", ja: true, rows: [738, 1007, 967, 608], empty: [0, 16, 56, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[2, 1], [3, 1], [1, 2], [2, 2]] }, { t: "j", c: [[5, 0], [6, 0], [7, 0], [5, 1]] }, { t: "l", c: [[6, 1], [6, 2], [5, 3], [6, 3]] }], then: ["tspin2"] }, { name: "Antifate TSD", en: "Antifate TSD / Standard Setups", ja: false, rows: [927, 1007, 967, 15], empty: [0, 16, 56, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[5, 1], [6, 1], [6, 2], [7, 2]] }, { t: "z", c: [[1, 0], [1, 1], [2, 1], [2, 2]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "l", c: [[1, 2], [1, 3], [2, 3], [3, 3]] }], then: ["tspin2"] }, { name: "Antifate TSD \u305D\u306E2", en: "Antifate TSD / Continuations", ja: false, rows: [927, 1007, 967, 911, 903, 903, 902, 896, 512], empty: [0, 16, 56, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[7, 6], [8, 6], [7, 7], [8, 7]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[5, 1], [6, 1], [6, 2], [7, 2]] }, { t: "s", c: [[9, 3], [8, 4], [9, 4], [8, 5]] }, { t: "z", c: [[1, 0], [1, 1], [2, 1], [2, 2]] }, { t: "z", c: [[0, 4], [0, 5], [1, 5], [1, 6]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "j", c: [[1, 4], [2, 4], [2, 5], [2, 6]] }, { t: "l", c: [[1, 2], [1, 3], [2, 3], [3, 3]] }, { t: "l", c: [[7, 3], [8, 3], [7, 4], [7, 5]] }], then: ["tspin2"] }, { name: "Ascii Cannon", en: "Ascii Cannon / Bag 2", ja: false, rows: [1015, 1019, 1011, 1019, 483, 231, 227], empty: [0, 4, 12, 4, 0, 0, 0], book: [{ t: "i", c: [[1, 1], [1, 2], [1, 3], [1, 4]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[5, 0], [6, 0], [5, 1], [6, 1]] }, { t: "o", c: [[6, 5], [7, 5], [6, 6], [7, 6]] }, { t: "t", c: [[4, 0], [3, 1], [4, 1], [4, 2]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[9, 2], [8, 3], [9, 3], [8, 4]] }, { t: "z", c: [[6, 2], [6, 3], [7, 3], [7, 4]] }, { t: "z", c: [[1, 5], [2, 5], [0, 6], [1, 6]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[5, 2], [3, 3], [4, 3], [5, 3]] }, { t: "l", c: [[7, 0], [8, 0], [7, 1], [7, 2]] }, { t: "l", c: [[5, 4], [6, 4], [5, 5], [5, 6]] }], then: ["tspin3"] }, { name: "\u622F(\u3042\u3058\u3083\u3089)\u30B9\u30D4\u30F3", en: "Azyara Spin", ja: true, rows: [1019, 1021, 1017, 1021, 481, 227, 51, 19], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [6, 1], [6, 2], [6, 3]] }, { t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "s", c: [[5, 5], [4, 6], [5, 6], [4, 7]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[7, 2], [8, 2], [8, 3], [8, 4]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[7, 3], [7, 4], [6, 5], [7, 5]] }], then: ["tspin3"] }, { name: "BT\u7832", en: "BT Cannon / Basic Opening", ja: true, rows: [1007, 1015, 995, 231, 111, 32, 48], empty: [0, 8, 28, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "i", c: [[0, 4], [1, 4], [2, 4], [3, 4]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "t", c: [[0, 1], [1, 1], [2, 1], [1, 2]] }, { t: "s", c: [[7, 0], [6, 1], [7, 1], [6, 2]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[5, 2], [5, 3], [6, 3], [6, 4]] }, { t: "j", c: [[7, 2], [8, 2], [9, 2], [7, 3]] }, { t: "l", c: [[0, 2], [0, 3], [1, 3], [2, 3]] }, { t: "l", c: [[5, 4], [5, 5], [4, 6], [5, 6]] }], then: ["tspin2"] }, { name: "Special \u03B2", en: "BT Cannon / Special \u03B2 \u25CF-hiro", ja: false, rows: [1007, 1015, 995, 999, 1007, 736, 48], empty: [0, 0, 16, 24, 16, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[6, 1], [7, 1], [6, 2], [7, 2]] }, { t: "o", c: [[6, 4], [7, 4], [6, 5], [7, 5]] }, { t: "t", c: [[1, 0], [2, 0], [3, 0], [2, 1]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[0, 0], [0, 1], [1, 1], [1, 2]] }, { t: "j", c: [[4, 1], [5, 1], [5, 2], [5, 3]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "l", c: [[6, 3], [7, 3], [8, 3], [8, 4]] }, { t: "l", c: [[5, 4], [5, 5], [4, 6], [5, 6]] }], then: ["tspin2"] }, { name: "BT\u7832 \u305D\u306E2", en: "BT Cannon / BT Cannon C-Spin", ja: true, rows: [895, 959, 799, 831, 895, 783, 904], empty: [0, 0, 128, 192, 128, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "t", c: [[3, 1], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[2, 4], [2, 5], [3, 5], [3, 6]] }, { t: "j", c: [[2, 2], [0, 3], [1, 3], [2, 3]] }, { t: "j", c: [[3, 2], [3, 3], [3, 4], [4, 4]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }, { t: "l", c: [[8, 4], [8, 5], [7, 6], [8, 6]] }], then: ["tspin2"] }, { name: "BT\u7832 \u305D\u306E3", en: "BT Cannon / BT Shifted", ja: true, rows: [959, 991, 911, 927, 959, 643, 704, 512, 512, 512], empty: [0, 0, 64, 96, 64, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[9, 6], [9, 7], [9, 8], [9, 9]] }, { t: "o", c: [[0, 2], [1, 2], [0, 3], [1, 3]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "t", c: [[3, 0], [4, 0], [5, 0], [4, 1]] }, { t: "s", c: [[8, 1], [7, 2], [8, 2], [7, 3]] }, { t: "s", c: [[3, 3], [4, 3], [4, 4], [5, 4]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[8, 3], [8, 4], [9, 4], [9, 5]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[2, 2], [2, 3], [2, 4], [3, 4]] }, { t: "l", c: [[1, 1], [2, 1], [3, 1], [3, 2]] }, { t: "l", c: [[7, 4], [7, 5], [6, 6], [7, 6]] }], then: ["tspin2"] }, { name: "\u30D9\u30FC\u30AB\u30EA\u30FCTD", en: "Bakery TD / 3rd bag(8-lines PC)", ja: true, rows: [1019, 1021, 1017, 1021, 497, 115, 35, 35], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [6, 1], [6, 2], [6, 3]] }, { t: "i", c: [[5, 4], [5, 5], [5, 6], [5, 7]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[9, 2], [8, 3], [9, 3], [8, 4]] }, { t: "s", c: [[7, 3], [6, 4], [7, 4], [6, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[7, 0], [7, 1], [7, 2], [8, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 3], [5, 3], [4, 4], [4, 5]] }], then: ["tspin3"] }, { name: "Beacon", en: "Beacon / Main Stacking Method", ja: false, rows: [959, 959, 1007, 967, 911, 911, 769, 1], empty: [0, 0, 16, 56, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[0, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[1, 1], [2, 1], [2, 2], [3, 2]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[5, 1], [5, 2], [6, 2], [6, 3]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "j", c: [[7, 4], [8, 4], [9, 4], [7, 5]] }, { t: "l", c: [[7, 2], [7, 3], [8, 3], [9, 3]] }, { t: "l", c: [[1, 4], [1, 5], [2, 5], [3, 5]] }], then: ["tspin2"] }, { name: "Black Tea Cannon", en: "Black Tea Cannon", ja: false, rows: [959, 799, 391, 131], empty: [64, 224, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "s", c: [[8, 1], [7, 2], [8, 2], [7, 3]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "j", c: [[0, 1], [0, 2], [0, 3], [1, 3]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }], then: ["tspin2"] }, { name: "Blue Dire Mondo", en: "Blue Dire Mondo / Blue Dire Mondo", ja: false, rows: [959, 959, 799, 575, 543, 527, 527, 15], empty: [0, 64, 224, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[1, 5], [2, 5], [1, 6], [2, 6]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[5, 0], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[3, 2], [2, 3], [3, 3], [2, 4]] }, { t: "z", c: [[1, 0], [1, 1], [2, 1], [2, 2]] }, { t: "z", c: [[4, 3], [5, 3], [3, 4], [4, 4]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "j", c: [[0, 5], [0, 6], [0, 7], [1, 7]] }, { t: "l", c: [[1, 2], [1, 3], [0, 4], [1, 4]] }, { t: "l", c: [[3, 5], [3, 6], [2, 7], [3, 7]] }], then: ["tspin2"] }, { name: "Bobspin Triple Opener", en: "Bobspin Triple Opener / Square Variation", ja: false, rows: [1011, 1019, 895, 895, 575, 125, 1, 1, 1, 1], empty: [0, 0, 0, 128, 448, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[0, 6], [0, 7], [0, 8], [0, 9]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[4, 2], [5, 2], [4, 3], [5, 3]] }, { t: "t", c: [[0, 3], [0, 4], [1, 4], [0, 5]] }, { t: "s", c: [[0, 2], [1, 2], [1, 3], [2, 3]] }, { t: "s", c: [[4, 4], [5, 4], [5, 5], [6, 5]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[8, 2], [8, 3], [9, 3], [9, 4]] }, { t: "j", c: [[5, 1], [6, 1], [6, 2], [6, 3]] }, { t: "j", c: [[2, 2], [3, 2], [3, 3], [3, 4]] }, { t: "l", c: [[7, 1], [8, 1], [9, 1], [9, 2]] }, { t: "l", c: [[2, 4], [2, 5], [3, 5], [4, 5]] }], then: ["tspin2"] }, { name: "TKI\u7A4D\u307F\u30D1\u30D5\u30A7", en: "C-Spin Perfect Clear / TOJ Core (TKI Signature)", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 243, 96, 96], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "o", c: [[5, 3], [6, 3], [5, 4], [6, 4]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[8, 1], [7, 2], [8, 2], [7, 3]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[6, 1], [7, 1], [5, 2], [6, 2]] }, { t: "z", c: [[4, 4], [4, 5], [5, 5], [5, 6]] }, { t: "j", c: [[4, 2], [2, 3], [3, 3], [4, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[6, 5], [6, 6], [5, 7], [6, 7]] }], then: ["tspin3", "tspin2"] }, { name: "TKI\u7A4D\u307F\u30D1\u30D5\u30A7 \u305D\u306E2", en: "C-Spin Perfect Clear / TZJ Core", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 979, 768, 512], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[6, 1], [7, 1], [6, 2], [7, 2]] }, { t: "o", c: [[6, 4], [7, 4], [6, 5], [7, 5]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[5, 3], [4, 4], [5, 4], [4, 5]] }, { t: "z", c: [[4, 0], [4, 1], [5, 1], [5, 2]] }, { t: "z", c: [[8, 5], [8, 6], [9, 6], [9, 7]] }, { t: "j", c: [[4, 2], [2, 3], [3, 3], [4, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[6, 3], [7, 3], [8, 3], [8, 4]] }], then: ["tspin3", "tspin2"] }, { name: "TKI\u7A4D\u307F", en: "C-Spin / C-Spin Opener", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 1011, 512, 512], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[7, 2], [7, 3], [7, 4], [7, 5]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[3, 2], [2, 3], [3, 3], [4, 3]] }, { t: "s", c: [[5, 0], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[5, 3], [4, 4], [5, 4], [4, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[6, 1], [7, 1], [5, 2], [6, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "j", c: [[8, 5], [9, 5], [9, 6], [9, 7]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[6, 3], [6, 4], [5, 5], [6, 5]] }], then: ["tspin3", "tspin2"] }, { name: "CT\u30B9\u30AD\u30E3\u30F3\u7A4D\u307F", en: "CT Scan Stacking / 2nd bag", ja: true, rows: [1019, 1019, 1009, 1017, 1019, 952, 60], empty: [0, 4, 14, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 1], [8, 2], [8, 3], [8, 4]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[4, 5], [5, 5], [4, 6], [5, 6]] }, { t: "t", c: [[6, 2], [5, 3], [6, 3], [7, 3]] }, { t: "s", c: [[3, 3], [4, 3], [4, 4], [5, 4]] }, { t: "s", c: [[6, 4], [7, 4], [7, 5], [8, 5]] }, { t: "z", c: [[3, 0], [3, 1], [4, 1], [4, 2]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "j", c: [[4, 0], [5, 0], [5, 1], [5, 2]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[3, 4], [3, 5], [2, 6], [3, 6]] }], then: ["tspin2", "tspin3"] }, { name: "Catspin", en: "Catspin", ja: false, rows: [1007, 967, 207, 129], empty: [16, 56, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "t", c: [[0, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[1, 1], [2, 1], [2, 2], [3, 2]] }, { t: "z", c: [[6, 1], [6, 2], [7, 2], [7, 3]] }, { t: "l", c: [[5, 0], [6, 0], [7, 0], [7, 1]] }], then: ["tspin2"] }, { name: "Claw Machine", en: "Claw Machine / Second Bag", ja: false, rows: [895, 991, 927, 735, 543, 575, 513, 768, 256], empty: [0, 32, 96, 32, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[2, 3], [3, 3], [2, 4], [3, 4]] }, { t: "t", c: [[4, 0], [3, 1], [4, 1], [4, 2]] }, { t: "s", c: [[5, 0], [6, 0], [6, 1], [7, 1]] }, { t: "s", c: [[9, 6], [8, 7], [9, 7], [8, 8]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[1, 2], [2, 2], [3, 2], [1, 3]] }, { t: "j", c: [[4, 3], [4, 4], [4, 5], [5, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[1, 4], [1, 5], [2, 5], [3, 5]] }], then: ["tspin2"] }, { name: "Crown TSD", en: "Crown TSD / First Bag", ja: false, rows: [1019, 1009, 889, 8], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[5, 1], [6, 1], [5, 2], [6, 2]] }, { t: "s", c: [[4, 1], [3, 2], [4, 2], [3, 3]] }, { t: "z", c: [[7, 0], [7, 1], [8, 1], [8, 2]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "DC-Spin", en: "DC-Spin / Second Bag", ja: false, rows: [895, 959, 895, 831, 895, 771, 898], empty: [0, 0, 128, 192, 128, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[2, 0], [3, 0], [2, 1], [3, 1]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[4, 0], [5, 0], [6, 0], [5, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[0, 4], [0, 5], [1, 5], [1, 6]] }, { t: "j", c: [[1, 0], [1, 1], [1, 2], [2, 2]] }, { t: "j", c: [[3, 2], [3, 3], [3, 4], [4, 4]] }, { t: "l", c: [[4, 1], [4, 2], [5, 2], [6, 2]] }, { t: "l", c: [[8, 4], [8, 5], [7, 6], [8, 6]] }], then: ["tspin3"] }, { name: "DPC Setups Condensed", en: "DPC Setups Condensed / O piece", ja: false, rows: [1006, 959, 799, 896, 128], empty: [0, 64, 224, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "s", c: [[8, 2], [7, 3], [8, 3], [7, 4]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "j", c: [[3, 0], [3, 1], [3, 2], [4, 2]] }, { t: "l", c: [[0, 1], [0, 2], [1, 2], [2, 2]] }], then: ["tspin2"] }, { name: "DPC Setups Condensed \u305D\u306E2", en: "DPC Setups Condensed / I piece", ja: false, rows: [1018, 1019, 1009, 56, 32], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[6, 2], [7, 2], [8, 2], [9, 2]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[3, 0], [3, 1], [4, 1], [4, 2]] }, { t: "j", c: [[5, 1], [6, 1], [7, 1], [5, 2]] }, { t: "l", c: [[3, 3], [4, 3], [5, 3], [5, 4]] }], then: ["tspin2"] }, { name: "\u958B\u5E55DSTSD", en: "DSTSD Opener / Overview", ja: true, rows: [783, 975, 1007, 527, 543, 527, 783, 15, 7], empty: [16, 48, 16, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[5, 2], [6, 2], [7, 2], [8, 2]] }, { t: "o", c: [[2, 0], [3, 0], [2, 1], [3, 1]] }, { t: "o", c: [[2, 5], [3, 5], [2, 6], [3, 6]] }, { t: "t", c: [[0, 4], [0, 5], [1, 5], [0, 6]] }, { t: "s", c: [[0, 3], [1, 3], [1, 4], [2, 4]] }, { t: "s", c: [[1, 6], [0, 7], [1, 7], [0, 8]] }, { t: "z", c: [[1, 1], [1, 2], [2, 2], [2, 3]] }, { t: "z", c: [[2, 7], [3, 7], [1, 8], [2, 8]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[3, 2], [3, 3], [3, 4], [4, 4]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[9, 4], [9, 5], [8, 6], [9, 6]] }], then: ["tspin2"] }, { name: "Desert stacking", en: "Desert stacking / Second Bag", ja: false, rows: [991, 1007, 975, 1007, 911, 921, 768, 768], empty: [0, 16, 48, 16, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 1], [1, 2], [1, 3], [1, 4]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[2, 2], [3, 2], [2, 3], [3, 3]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[7, 1], [8, 1], [8, 2], [9, 2]] }, { t: "s", c: [[2, 4], [3, 4], [3, 5], [4, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[7, 4], [7, 5], [8, 5], [8, 6]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[7, 2], [5, 3], [6, 3], [7, 3]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[9, 5], [9, 6], [8, 7], [9, 7]] }], then: ["tspin3", "tspin2"] }, { name: "Dodo", en: "Dodo / Main setup", ja: false, rows: [394, 1019, 1009, 24, 16, 16], empty: [0, 4, 14, 0, 0, 0], book: [{ t: "i", c: [[4, 2], [5, 2], [6, 2], [7, 2]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "j", c: [[3, 3], [4, 3], [4, 4], [4, 5]] }, { t: "l", c: [[3, 0], [3, 1], [4, 1], [5, 1]] }], then: ["tspin2"] }, { name: "\u30C9\u30FC\u30CA\u30C4\u7A4D\u307F", en: "Donut Stacking / 3rd bag(PC)", ja: true, rows: [1007, 1015, 999, 1015, 391, 15, 15, 15], empty: [0, 8, 24, 8, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 0], [8, 1], [8, 2], [8, 3]] }, { t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[7, 0], [6, 1], [7, 1], [7, 2]] }, { t: "s", c: [[0, 2], [1, 2], [1, 3], [2, 3]] }, { t: "s", c: [[6, 3], [7, 3], [7, 4], [8, 4]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[5, 2], [6, 2], [4, 3], [5, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "j", c: [[1, 4], [2, 4], [2, 5], [2, 6]] }, { t: "l", c: [[2, 0], [3, 0], [2, 1], [2, 2]] }, { t: "l", c: [[3, 5], [3, 6], [2, 7], [3, 7]] }], then: ["tspin3"] }, { name: "Dot Cannon", en: "Dot Cannon / Second Bag", ja: false, rows: [991, 1007, 975, 1007, 911, 927, 3], empty: [0, 16, 48, 16, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "t", c: [[8, 0], [7, 1], [8, 1], [8, 2]] }, { t: "s", c: [[2, 2], [1, 3], [2, 3], [1, 4]] }, { t: "s", c: [[2, 4], [1, 5], [2, 5], [1, 6]] }, { t: "z", c: [[6, 0], [7, 0], [5, 1], [6, 1]] }, { t: "z", c: [[6, 2], [7, 2], [5, 3], [6, 3]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[3, 3], [3, 4], [3, 5], [4, 5]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[7, 3], [8, 3], [7, 4], [7, 5]] }], then: ["tspin3", "tspin2"] }, { name: "Dot Cannon \u305D\u306E2", en: "Dot Cannon / Displaced LOS", ja: false, rows: [1019, 1021, 1017, 1021, 1009, 1011, 384], empty: [0, 2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [6, 1], [6, 2], [6, 3]] }, { t: "i", c: [[7, 3], [7, 4], [7, 5], [7, 6]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[5, 4], [6, 4], [5, 5], [6, 5]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[9, 2], [8, 3], [9, 3], [8, 4]] }, { t: "s", c: [[9, 4], [8, 5], [9, 5], [8, 6]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[7, 0], [7, 1], [7, 2], [8, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 3], [5, 3], [4, 4], [4, 5]] }], then: ["tspin3", "tspin2"] }, { name: "Double Iso Cannon", en: "Double Iso Cannon", ja: false, rows: [1019, 1019, 1009, 1017, 771, 513, 527, 527, 7], empty: [0, 4, 14, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[0, 7], [1, 7], [0, 8], [1, 8]] }, { t: "t", c: [[9, 1], [8, 2], [9, 2], [9, 3]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[3, 6], [2, 7], [3, 7], [2, 8]] }, { t: "z", c: [[3, 0], [3, 1], [4, 1], [4, 2]] }, { t: "z", c: [[7, 1], [8, 1], [6, 2], [7, 2]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "j", c: [[5, 2], [3, 3], [4, 3], [5, 3]] }, { t: "l", c: [[6, 3], [7, 3], [8, 3], [8, 4]] }, { t: "l", c: [[0, 5], [0, 6], [1, 6], [2, 6]] }], then: ["tspin2", "tspin2"] }, { name: "DT\u78322\u53F7", en: "Double Triple Cannon 2 / Double Triple Cannon 2 Opener", ja: true, rows: [1015, 1011, 1015, 995, 1014, 880, 632, 512], empty: [8, 12, 8, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[7, 1], [7, 2], [7, 3], [7, 4]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[1, 1], [0, 2], [1, 2], [2, 2]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[0, 3], [1, 3], [1, 4], [2, 4]] }, { t: "z", c: [[5, 3], [6, 3], [4, 4], [5, 4]] }, { t: "z", c: [[4, 5], [5, 5], [3, 6], [4, 6]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[8, 5], [9, 5], [9, 6], [9, 7]] }, { t: "l", c: [[4, 1], [4, 2], [5, 2], [6, 2]] }, { t: "l", c: [[6, 4], [6, 5], [5, 6], [6, 6]] }], then: ["tspin3"] }, { name: "\u958B\u5E55DT\u7832", en: "Double Triple Cannon Opener / TZ Base Opener", ja: true, rows: [1019, 1019, 1009, 1017, 1019, 760, 60], empty: [0, 4, 14, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[2, 6], [3, 6], [4, 6], [5, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[3, 4], [4, 4], [3, 5], [4, 5]] }, { t: "t", c: [[4, 0], [5, 0], [6, 0], [5, 1]] }, { t: "s", c: [[7, 0], [6, 1], [7, 1], [6, 2]] }, { t: "s", c: [[6, 3], [5, 4], [6, 4], [5, 5]] }, { t: "z", c: [[3, 0], [3, 1], [4, 1], [4, 2]] }, { t: "z", c: [[8, 3], [8, 4], [9, 4], [9, 5]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "j", c: [[5, 2], [3, 3], [4, 3], [5, 3]] }, { t: "l", c: [[8, 0], [8, 1], [7, 2], [8, 2]] }, { t: "l", c: [[7, 3], [7, 4], [6, 5], [7, 5]] }], then: ["tspin2", "tspin3"] }, { name: "DT\u7832", en: "Double Triple Cannon Setups / Empty Field Setups", ja: true, rows: [1019, 1019, 1009, 1017, 1019, 920, 284, 16], empty: [0, 4, 14, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[5, 1], [5, 2], [5, 3], [5, 4]] }, { t: "i", c: [[4, 4], [4, 5], [4, 6], [4, 7]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "t", c: [[6, 0], [7, 0], [8, 0], [7, 1]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[9, 2], [8, 3], [9, 3], [8, 4]] }, { t: "s", c: [[9, 4], [8, 5], [9, 5], [8, 6]] }, { t: "z", c: [[6, 1], [6, 2], [7, 2], [7, 3]] }, { t: "z", c: [[6, 3], [6, 4], [7, 4], [7, 5]] }, { t: "j", c: [[3, 0], [4, 0], [5, 0], [3, 1]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "l", c: [[4, 1], [4, 2], [3, 3], [4, 3]] }, { t: "l", c: [[3, 4], [3, 5], [2, 6], [3, 6]] }], then: ["tspin2", "tspin3"] }, { name: "DT\u7832 \u305D\u306E2", en: "Double Triple Cannon Setups / Similar DT Attack", ja: true, rows: [1018, 1019, 1009, 1016, 1016, 1016, 76], empty: [0, 4, 14, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[5, 3], [6, 3], [7, 3], [8, 3]] }, { t: "o", c: [[3, 0], [4, 0], [3, 1], [4, 1]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "t", c: [[4, 2], [3, 3], [4, 3], [4, 4]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[7, 4], [6, 5], [7, 5], [6, 6]] }, { t: "z", c: [[6, 1], [7, 1], [5, 2], [6, 2]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[5, 0], [6, 0], [7, 0], [5, 1]] }, { t: "l", c: [[8, 0], [8, 1], [7, 2], [8, 2]] }, { t: "l", c: [[3, 4], [3, 5], [2, 6], [3, 6]] }], then: ["tspin2"] }, { name: "Dragon Special", en: "Dragon Special / First bag", ja: false, rows: [550, 1007, 967, 524, 8], empty: [0, 16, 56, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "z", c: [[2, 2], [2, 3], [3, 3], [3, 4]] }, { t: "j", c: [[8, 1], [6, 2], [7, 2], [8, 2]] }, { t: "l", c: [[5, 0], [5, 1], [6, 1], [7, 1]] }], then: ["tspin2"] }, { name: "\u30A4\u30FC\u30B0\u30EBSP", en: "Eagle SP / 1st bag", ja: true, rows: [820, 1015, 995, 518], empty: [0, 8, 28, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "s", c: [[0, 2], [1, 2], [1, 3], [2, 3]] }, { t: "z", c: [[6, 1], [7, 1], [5, 2], [6, 2]] }, { t: "j", c: [[2, 0], [0, 1], [1, 1], [2, 1]] }, { t: "l", c: [[8, 0], [8, 1], [7, 2], [8, 2]] }], then: ["tspin2"] }, { name: "Extra DPC Setups", en: "Extra DPC Setups / Description", ja: false, rows: [633, 1017, 1021, 1, 3, 3], empty: [2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "s", c: [[6, 0], [5, 1], [6, 1], [5, 2]] }, { t: "z", c: [[7, 1], [8, 1], [6, 2], [7, 2]] }, { t: "j", c: [[3, 0], [4, 0], [5, 0], [3, 1]] }, { t: "j", c: [[4, 1], [2, 2], [3, 2], [4, 2]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }], then: ["tspin2"] }, { name: "ET\u7832", en: "Extra T-Spin Cannon / Build Order", ja: true, rows: [911, 1007, 1007, 967, 783, 903, 519, 519], empty: [0, 0, 16, 56, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[0, 3], [0, 4], [1, 4], [0, 5]] }, { t: "s", c: [[8, 1], [7, 2], [8, 2], [7, 3]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[5, 1], [5, 2], [6, 2], [6, 3]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[1, 5], [2, 5], [2, 6], [2, 7]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[8, 3], [8, 4], [7, 5], [8, 5]] }], then: ["tspin2"] }, { name: "F-Spin 1", en: "F-Spin / Variant 1", ja: false, rows: [959, 959, 831, 959, 775, 975, 776, 512], empty: [0, 64, 192, 64, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [3, 1], [3, 2], [3, 3]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "o", c: [[4, 2], [5, 2], [4, 3], [5, 3]] }, { t: "t", c: [[7, 3], [8, 3], [9, 3], [8, 4]] }, { t: "s", c: [[7, 1], [8, 1], [8, 2], [9, 2]] }, { t: "s", c: [[2, 2], [1, 3], [2, 3], [1, 4]] }, { t: "z", c: [[1, 1], [2, 1], [0, 2], [1, 2]] }, { t: "z", c: [[2, 4], [2, 5], [3, 5], [3, 6]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[6, 5], [7, 5], [8, 5], [8, 6]] }], then: ["tspin3"] }, { name: "F-Spin \u305D\u306E2", en: "F-Spin / TSD into DT Cannon", ja: false, rows: [959, 959, 779, 959, 799, 899, 896, 896, 256, 256], empty: [0, 0, 0, 64, 224, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [3, 1], [3, 2], [3, 3]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "o", c: [[7, 5], [8, 5], [7, 6], [8, 6]] }, { t: "t", c: [[7, 3], [8, 3], [9, 3], [8, 4]] }, { t: "s", c: [[7, 1], [8, 1], [8, 2], [9, 2]] }, { t: "s", c: [[2, 3], [1, 4], [2, 4], [1, 5]] }, { t: "z", c: [[1, 1], [2, 1], [0, 2], [1, 2]] }, { t: "z", c: [[4, 3], [5, 3], [3, 4], [4, 4]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[7, 7], [8, 7], [8, 8], [8, 9]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[0, 3], [1, 3], [0, 4], [0, 5]] }], then: ["tspin2"] }, { name: "Fast DT", en: "Fast DT / First Bag", ja: false, rows: [991, 911, 922, 256, 256], empty: [32, 112, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[2, 1], [3, 1], [3, 2], [4, 2]] }, { t: "z", c: [[0, 0], [0, 1], [1, 1], [1, 2]] }, { t: "j", c: [[6, 0], [7, 0], [7, 1], [7, 2]] }, { t: "l", c: [[8, 2], [9, 2], [8, 3], [8, 4]] }], then: ["tspin2"] }, { name: "FinT Cannon", en: "FinT Cannon / Setup", ja: false, rows: [991, 975, 963, 963, 1019, 899, 775], empty: [32, 48, 32, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[3, 4], [4, 4], [5, 4], [6, 4]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "z", c: [[0, 1], [0, 2], [1, 2], [1, 3]] }, { t: "z", c: [[0, 3], [0, 4], [1, 4], [1, 5]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[7, 4], [8, 4], [9, 4], [7, 5]] }, { t: "l", c: [[9, 1], [9, 2], [8, 3], [9, 3]] }, { t: "l", c: [[0, 5], [0, 6], [1, 6], [2, 6]] }], then: ["tspin2"] }, { name: "FinT Cannon \u305D\u306E2", en: "FinT Cannon / C-Spin to Perfect Clear", ja: false, rows: [991, 975, 963, 963, 1019, 899, 391], empty: [32, 48, 32, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[3, 4], [4, 4], [5, 4], [6, 4]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "z", c: [[0, 1], [0, 2], [1, 2], [1, 3]] }, { t: "z", c: [[0, 3], [0, 4], [1, 4], [1, 5]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[7, 4], [7, 5], [7, 6], [8, 6]] }, { t: "l", c: [[9, 1], [9, 2], [8, 3], [9, 3]] }, { t: "l", c: [[0, 5], [0, 6], [1, 6], [2, 6]] }], then: ["tspin2"] }, { name: "FinT Cannon \u305D\u306E3", en: "FinT Cannon / Early S", ja: false, rows: [991, 975, 987, 1011, 1019, 899, 775], empty: [0, 0, 4, 12, 4, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[3, 4], [4, 4], [5, 4], [6, 4]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "s", c: [[3, 2], [4, 2], [4, 3], [5, 3]] }, { t: "z", c: [[0, 1], [0, 2], [1, 2], [1, 3]] }, { t: "z", c: [[0, 3], [0, 4], [1, 4], [1, 5]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[7, 4], [8, 4], [9, 4], [7, 5]] }, { t: "l", c: [[9, 1], [9, 2], [8, 3], [9, 3]] }, { t: "l", c: [[0, 5], [0, 6], [1, 6], [2, 6]] }], then: ["tspin2", "tspin3"] }, { name: "FinT Cannon \u305D\u306E4", en: "FinT Cannon / Other Setups", ja: false, rows: [991, 991, 987, 1019, 1009, 899, 896, 768], empty: [0, 0, 0, 4, 14, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[4, 3], [5, 3], [4, 4], [5, 4]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "s", c: [[4, 1], [3, 2], [4, 2], [3, 3]] }, { t: "z", c: [[0, 1], [0, 2], [1, 2], [1, 3]] }, { t: "z", c: [[7, 5], [7, 6], [8, 6], [8, 7]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[9, 1], [9, 2], [8, 3], [9, 3]] }, { t: "l", c: [[6, 4], [7, 4], [8, 4], [8, 5]] }], then: ["tspin2"] }, { name: "Flamingo", en: "Flamingo / Main Setups", ja: false, rows: [547, 1019, 1009, 515, 2], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[3, 1], [4, 1], [4, 2], [5, 2]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[8, 1], [6, 2], [7, 2], [8, 2]] }, { t: "l", c: [[5, 0], [5, 1], [6, 1], [7, 1]] }], then: ["tspin2"] }, { name: "Flamingo \u305D\u306E2", en: "Flamingo / Cornerstone", ja: false, rows: [771, 1019, 1009, 259, 2], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[5, 1], [6, 1], [7, 1], [8, 1]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[3, 1], [4, 1], [4, 2], [5, 2]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[6, 2], [7, 2], [8, 2], [8, 3]] }], then: ["tspin2"] }, { name: "Flamingo \u305D\u306E3", en: "Flamingo / Jagged Prop", ja: false, rows: [195, 1019, 1009, 67, 2], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[3, 1], [4, 1], [5, 1], [6, 1]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[6, 0], [7, 0], [7, 1], [8, 1]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[9, 1], [7, 2], [8, 2], [9, 2]] }, { t: "l", c: [[4, 2], [5, 2], [6, 2], [6, 3]] }], then: ["tspin2"] }, { name: "Flamingo \u305D\u306E4", en: "Flamingo / Space Flamingo", ja: false, rows: [99, 1019, 1009, 259, 2], empty: [0, 4, 14, 0, 0], book: [{ t: "i", c: [[4, 2], [5, 2], [6, 2], [7, 2]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[5, 0], [3, 1], [4, 1], [5, 1]] }, { t: "l", c: [[6, 0], [6, 1], [7, 1], [8, 1]] }], then: ["tspin2"] }, { name: "Flamingo \u305D\u306E5", en: "Flamingo / Flamingo DT", ja: false, rows: [71, 1015, 995, 7, 4], empty: [0, 8, 28, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "z", c: [[1, 2], [1, 3], [2, 3], [2, 4]] }, { t: "j", c: [[9, 1], [7, 2], [8, 2], [9, 2]] }, { t: "l", c: [[6, 0], [6, 1], [7, 1], [8, 1]] }], then: ["tspin2"] }, { name: "Furry Cannon", en: "Furry Cannon / Second Bag(JSS\u2192TSD)", ja: false, rows: [911, 975, 911, 991, 911, 543, 785], empty: [0, 0, 0, 32, 112, 0, 0], book: [{ t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "i", c: [[1, 3], [2, 3], [3, 3], [4, 3]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "o", c: [[1, 4], [2, 4], [1, 5], [2, 5]] }, { t: "t", c: [[9, 0], [8, 1], [9, 1], [9, 2]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "s", c: [[6, 3], [7, 3], [7, 4], [8, 4]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[3, 4], [3, 5], [4, 5], [4, 6]] }, { t: "j", c: [[2, 0], [3, 0], [3, 1], [3, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[9, 4], [9, 5], [8, 6], [9, 6]] }], then: ["tspin2"] }, { name: "\u30AC\u30E0\u30B7\u30ED\u7A4D\u307F", en: "Gamushiro Stacking / Third Bag and later (Other continuations)", ja: true, rows: [1015, 1019, 1011, 1019, 962, 902, 896, 384, 128, 128], empty: [0, 4, 12, 4, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[7, 0], [7, 1], [7, 2], [7, 3]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[7, 5], [8, 5], [7, 6], [8, 6]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[5, 3], [6, 3], [6, 4], [7, 4]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[1, 3], [1, 4], [1, 5], [2, 5]] }, { t: "l", c: [[8, 2], [9, 2], [8, 3], [8, 4]] }, { t: "l", c: [[7, 7], [8, 7], [7, 8], [7, 9]] }], then: ["tspin3"] }, { name: "Glitter Brooch", en: "Glitter Brooch / First Bag", ja: false, rows: [1007, 967, 865, 800], empty: [16, 56, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "o", c: [[8, 2], [9, 2], [8, 3], [9, 3]] }, { t: "s", c: [[6, 1], [5, 2], [6, 2], [5, 3]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "j", c: [[9, 0], [7, 1], [8, 1], [9, 1]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "\u30B4\u30C3\u30C9\u30B9\u30D4\u30F3", en: "Godspin / Center Godspin", ja: true, rows: [959, 831, 991, 927, 798, 780, 828, 768, 256, 384, 128], empty: [0, 0, 32, 96, 32, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "i", c: [[2, 3], [2, 4], [2, 5], [2, 6]] }, { t: "o", c: [[2, 1], [3, 1], [2, 2], [3, 2]] }, { t: "o", c: [[3, 3], [4, 3], [3, 4], [4, 4]] }, { t: "t", c: [[7, 0], [8, 0], [9, 0], [8, 1]] }, { t: "t", c: [[6, 2], [7, 2], [8, 2], [7, 3]] }, { t: "s", c: [[5, 0], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[8, 8], [7, 9], [8, 9], [7, 10]] }, { t: "z", c: [[0, 0], [0, 1], [1, 1], [1, 2]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[8, 4], [9, 4], [9, 5], [9, 6]] }, { t: "j", c: [[8, 5], [8, 6], [8, 7], [9, 7]] }, { t: "l", c: [[9, 1], [9, 2], [8, 3], [9, 3]] }, { t: "l", c: [[3, 5], [3, 6], [4, 6], [5, 6]] }], then: ["tspin2", "tspin2"] }, { name: "\u30B4\u30C3\u30C9\u30B9\u30D4\u30F3 \u305D\u306E2", en: "Godspin / New Godspin", ja: true, rows: [1007, 975, 1015, 999, 967, 963, 1010, 384], empty: [0, 0, 8, 24, 8, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[2, 0], [3, 0], [2, 1], [3, 1]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[5, 0], [6, 0], [7, 0], [6, 1]] }, { t: "t", c: [[4, 2], [5, 2], [6, 2], [5, 3]] }, { t: "s", c: [[7, 2], [6, 3], [7, 3], [6, 4]] }, { t: "s", c: [[9, 5], [8, 6], [9, 6], [8, 7]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[0, 4], [0, 5], [1, 5], [1, 6]] }, { t: "j", c: [[1, 0], [1, 1], [1, 2], [2, 2]] }, { t: "j", c: [[6, 5], [4, 6], [5, 6], [6, 6]] }, { t: "l", c: [[8, 2], [8, 3], [7, 4], [8, 4]] }, { t: "l", c: [[7, 5], [8, 5], [7, 6], [7, 7]] }], then: ["tspin2", "tspin2"] }, { name: "Greenwich Cannon", en: "Greenwich Cannon / First Bag", ja: false, rows: [999, 959, 799, 896, 512], empty: [0, 64, 224, 0, 0], book: [{ t: "i", c: [[1, 2], [2, 2], [3, 2], [4, 2]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "l", c: [[7, 3], [8, 3], [9, 3], [9, 4]] }], then: ["tspin2"] }, { name: "Greenwich Cannon \u305D\u306E2", en: "Greenwich Cannon / Second Bag and later", ja: false, rows: [999, 959, 799, 899, 903, 903, 896, 960], empty: [0, 64, 224, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 2], [2, 2], [3, 2], [4, 2]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[8, 6], [9, 6], [8, 7], [9, 7]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "s", c: [[7, 4], [8, 4], [8, 5], [9, 5]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[1, 3], [1, 4], [2, 4], [2, 5]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[7, 3], [8, 3], [9, 3], [9, 4]] }, { t: "l", c: [[7, 5], [7, 6], [6, 7], [7, 7]] }], then: ["tspin2"] }, { name: "H Cannon", en: "H Cannon / Setup", ja: false, rows: [1017, 1017, 1007, 967, 973, 961, 897, 896, 512], empty: [0, 0, 16, 56, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[7, 3], [8, 3], [7, 4], [8, 4]] }, { t: "t", c: [[5, 0], [6, 0], [7, 0], [6, 1]] }, { t: "s", c: [[7, 1], [6, 2], [7, 2], [6, 3]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[4, 0], [4, 1], [5, 1], [5, 2]] }, { t: "z", c: [[6, 4], [6, 5], [7, 5], [7, 6]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[8, 2], [9, 2], [9, 3], [9, 4]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[8, 5], [8, 6], [7, 7], [8, 7]] }], then: ["tspin2"] }, { name: "H Cannon \u305D\u306E2", en: "H Cannon / Variant", ja: false, rows: [1017, 1017, 959, 799, 909, 897, 897, 896, 640, 512], empty: [0, 0, 64, 224, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "o", c: [[7, 4], [8, 4], [7, 5], [8, 5]] }, { t: "t", c: [[7, 0], [8, 0], [9, 0], [8, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[8, 7], [9, 7], [9, 8], [9, 9]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[7, 6], [8, 6], [7, 7], [7, 8]] }], then: ["tspin2"] }, { name: "Hajin Stacking", en: "Hajin Stacking", ja: false, rows: [799, 1007, 975, 1007, 15, 31, 31, 31], empty: [0, 16, 48, 16, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "i", c: [[5, 3], [6, 3], [7, 3], [8, 3]] }, { t: "o", c: [[0, 2], [1, 2], [0, 3], [1, 3]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[9, 1], [8, 2], [9, 2], [9, 3]] }, { t: "s", c: [[3, 1], [2, 2], [3, 2], [2, 3]] }, { t: "s", c: [[5, 1], [6, 1], [6, 2], [7, 2]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[3, 5], [4, 5], [2, 6], [3, 6]] }, { t: "j", c: [[3, 3], [1, 4], [2, 4], [3, 4]] }, { t: "j", c: [[4, 6], [2, 7], [3, 7], [4, 7]] }, { t: "l", c: [[0, 0], [0, 1], [1, 1], [2, 1]] }, { t: "l", c: [[0, 4], [0, 5], [1, 5], [2, 5]] }], then: ["tspin3"] }, { name: "Hajin Stacking \u305D\u306E2", en: "Hajin Stacking / 2nd Bag Compromise TSD", ja: false, rows: [799, 911, 975, 1007, 783, 31, 31, 31], empty: [0, 16, 48, 16, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[0, 2], [1, 2], [0, 3], [1, 3]] }, { t: "o", c: [[2, 5], [3, 5], [2, 6], [3, 6]] }, { t: "t", c: [[9, 1], [8, 2], [9, 2], [9, 3]] }, { t: "s", c: [[3, 1], [2, 2], [3, 2], [2, 3]] }, { t: "s", c: [[7, 3], [8, 3], [8, 4], [9, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[6, 2], [7, 2], [5, 3], [6, 3]] }, { t: "j", c: [[3, 3], [1, 4], [2, 4], [3, 4]] }, { t: "j", c: [[1, 5], [1, 6], [1, 7], [2, 7]] }, { t: "l", c: [[0, 0], [0, 1], [1, 1], [2, 1]] }, { t: "l", c: [[4, 5], [4, 6], [3, 7], [4, 7]] }], then: ["tspin2"] }, { name: "Imperial Cross Setups", en: "Imperial Cross Setups / Opening", ja: false, rows: [1019, 1009, 1019, 3, 7, 6], empty: [0, 14, 4, 0, 0, 0], book: [{ t: "i", c: [[3, 2], [4, 2], [5, 2], [6, 2]] }, { t: "o", c: [[1, 4], [2, 4], [1, 5], [2, 5]] }, { t: "t", c: [[5, 0], [6, 0], [7, 0], [6, 1]] }, { t: "s", c: [[3, 0], [4, 0], [4, 1], [5, 1]] }, { t: "s", c: [[1, 2], [0, 3], [1, 3], [0, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "j", c: [[9, 1], [7, 2], [8, 2], [9, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "Intspin", en: "Intspin / First Bag", ja: false, rows: [991, 975, 451, 386, 224], empty: [32, 48, 32, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "o", c: [[6, 1], [7, 1], [6, 2], [7, 2]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "z", c: [[0, 1], [0, 2], [1, 2], [1, 3]] }, { t: "j", c: [[7, 3], [5, 4], [6, 4], [7, 4]] }, { t: "l", c: [[8, 1], [9, 1], [8, 2], [8, 3]] }], then: ["tspin2"] }, { name: "Iwamispin", en: "Iwamispin / First Bag", ja: false, rows: [1007, 967, 103, 35], empty: [16, 56, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[6, 1], [5, 2], [6, 2], [5, 3]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "j", c: [[0, 1], [1, 1], [2, 1], [0, 2]] }, { t: "l", c: [[5, 0], [6, 0], [7, 0], [7, 1]] }], then: ["tspin2"] }, { name: "Iwossoleo", en: "Iwossoleo / Second bag", ja: false, rows: [991, 991, 911, 975, 991, 449, 480, 192], empty: [0, 32, 112, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[3, 0], [4, 0], [3, 1], [4, 1]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[6, 3], [7, 3], [8, 3], [7, 4]] }, { t: "s", c: [[0, 1], [1, 1], [1, 2], [2, 2]] }, { t: "s", c: [[5, 6], [6, 6], [6, 7], [7, 7]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "z", c: [[6, 4], [6, 5], [7, 5], [7, 6]] }, { t: "j", c: [[7, 0], [8, 0], [8, 1], [8, 2]] }, { t: "j", c: [[3, 2], [3, 3], [3, 4], [4, 4]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }, { t: "l", c: [[8, 4], [9, 4], [8, 5], [8, 6]] }], then: ["tspin2", "tspin3"] }, { name: "KSD", en: "KSD / Similar Openers", ja: false, rows: [1019, 1011, 987, 975, 991, 835, 102, 4], empty: [0, 0, 32, 48, 32, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "t", c: [[6, 1], [6, 2], [7, 2], [6, 3]] }, { t: "s", c: [[7, 1], [8, 1], [8, 2], [9, 2]] }, { t: "s", c: [[2, 3], [3, 3], [3, 4], [4, 4]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "z", c: [[1, 5], [1, 6], [2, 6], [2, 7]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "j", c: [[7, 3], [8, 3], [9, 3], [7, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[6, 4], [6, 5], [5, 6], [6, 6]] }], then: ["tspin2", "tspin3"] }, { name: "\u958B\u5E55TSD", en: "King Crimson / Continuation from TKI 3", ja: true, rows: [1019, 1009, 121, 56], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[7, 0], [6, 1], [7, 1], [6, 2]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[5, 2], [3, 3], [4, 3], [5, 3]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "Lime Stacking", en: "Lime Stacking / Second Bag", ja: false, rows: [1019, 1021, 1017, 1021, 993, 899, 960, 768], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 2], [8, 3], [8, 4], [8, 5]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[8, 6], [9, 6], [8, 7], [9, 7]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [6, 1]] }, { t: "s", c: [[5, 2], [6, 2], [6, 3], [7, 3]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[6, 0], [7, 0], [7, 1], [7, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[7, 4], [7, 5], [6, 6], [7, 6]] }], then: ["tspin3"] }, { name: "Loyal TD", en: "Loyal TD / Second and Third Bags", ja: false, rows: [1019, 1021, 1017, 1021, 1009, 1011, 768], empty: [0, 2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 4], [4, 5], [5, 5], [6, 5]] }], then: ["tspin3", "tspin2"] }, { name: "STMB Cave", en: "MKO Stacking / STMB Cave", ja: true, rows: [1015, 995, 1019, 1009, 1011, 1011], empty: [0, 0, 4, 14, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[5, 5], [6, 5], [7, 5], [8, 5]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[3, 2], [4, 2], [4, 3], [5, 3]] }, { t: "z", c: [[5, 1], [5, 2], [6, 2], [6, 3]] }, { t: "z", c: [[8, 3], [8, 4], [9, 4], [9, 5]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[4, 4], [5, 4], [6, 4], [4, 5]] }, { t: "l", c: [[4, 0], [5, 0], [6, 0], [6, 1]] }, { t: "l", c: [[7, 2], [8, 2], [7, 3], [7, 4]] }], then: ["tspin2", "tspin2"] }, { name: "MKO\u7A4D\u307F \u305D\u306E2", en: "MKO Stacking / S on S continuation", ja: true, rows: [1015, 995, 615, 583, 2], empty: [8, 28, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[2, 2], [1, 3], [2, 3], [1, 4]] }, { t: "z", c: [[5, 1], [5, 2], [6, 2], [6, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "l", c: [[4, 0], [5, 0], [6, 0], [6, 1]] }], then: ["tspin2"] }, { name: "\u30DE\u30B8\u30C3\u30AFTD", en: "Magic TD / 2nd bag", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 435, 48, 48], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[7, 2], [7, 3], [7, 4], [7, 5]] }, { t: "o", c: [[5, 2], [6, 2], [5, 3], [6, 3]] }, { t: "o", c: [[4, 6], [5, 6], [4, 7], [5, 7]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[9, 3], [8, 4], [9, 4], [8, 5]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[4, 1], [5, 1], [6, 1], [4, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3", "tspin2"] }, { name: "\u30DE\u30B8\u30C3\u30AFTD \u305D\u306E2", en: "Magic TD / 3rd bag(PC)", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 435, 3, 3], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[7, 2], [7, 3], [7, 4], [7, 5]] }, { t: "o", c: [[5, 2], [6, 2], [5, 3], [6, 3]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[9, 3], [8, 4], [9, 4], [8, 5]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[4, 1], [5, 1], [6, 1], [4, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3", "tspin2"] }, { name: "\u30DE\u30F3\u30DB\u30FC\u30EB\u7A4D\u307F", en: "Manhole Stacking / 2nd Bag", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 755, 608], empty: [0, 2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[4, 3], [5, 3], [6, 3], [7, 3]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[4, 4], [5, 4], [4, 5], [5, 5]] }, { t: "t", c: [[5, 0], [6, 0], [7, 0], [6, 1]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[6, 4], [6, 5], [5, 6], [6, 6]] }], then: ["tspin3", "tspin2"] }, { name: "\u30DE\u30F3\u30DB\u30FC\u30EB\u7A4D\u307F \u305D\u306E2", en: "Manhole Stacking / Derivation", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 1011, 64, 64], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 3], [5, 3], [6, 3], [7, 3]] }, { t: "i", c: [[6, 4], [6, 5], [6, 6], [6, 7]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[4, 4], [5, 4], [4, 5], [5, 5]] }, { t: "t", c: [[5, 0], [6, 0], [7, 0], [6, 1]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin3", "tspin2"] }, { name: "Mao-lstrom", en: "Mao-lstrom / First Bag", ja: false, rows: [1021, 1017, 961, 129, 7, 1], empty: [2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "t", c: [[4, 0], [5, 0], [6, 0], [5, 1]] }, { t: "s", c: [[2, 0], [3, 0], [3, 1], [4, 1]] }, { t: "z", c: [[6, 1], [6, 2], [7, 2], [7, 3]] }, { t: "j", c: [[0, 4], [1, 4], [2, 4], [0, 5]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }], then: ["tspin2"] }, { name: "\u30E1\u30AB\u30CB\u30AB\u30EBTSD v1", en: "Mechanical TSD Setups / Mechanical TSD v1", ja: true, rows: [1021, 1019, 1009, 1016, 1008, 1016, 1016, 768, 512, 512], empty: [0, 4, 14, 0, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 6], [9, 7], [9, 8], [9, 9]] }, { t: "o", c: [[8, 2], [9, 2], [8, 3], [9, 3]] }, { t: "o", c: [[6, 5], [7, 5], [6, 6], [7, 6]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "t", c: [[6, 2], [5, 3], [6, 3], [6, 4]] }, { t: "s", c: [[2, 0], [3, 0], [3, 1], [4, 1]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "z", c: [[4, 4], [5, 4], [3, 5], [4, 5]] }, { t: "j", c: [[7, 1], [8, 1], [9, 1], [7, 2]] }, { t: "j", c: [[5, 5], [3, 6], [4, 6], [5, 6]] }, { t: "l", c: [[7, 3], [7, 4], [8, 4], [9, 4]] }, { t: "l", c: [[8, 5], [9, 5], [8, 6], [8, 7]] }], then: ["tspin2"] }, { name: "\u30E1\u30AB\u30CB\u30AB\u30EBTSD v2", en: "Mechanical TSD Setups / Mechanical TSD v2", ja: true, rows: [962, 1015, 995, 967, 1015, 995, 519, 519], empty: [0, 0, 0, 0, 8, 28, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[6, 0], [7, 0], [6, 1], [7, 1]] }, { t: "o", c: [[6, 3], [7, 3], [6, 4], [7, 4]] }, { t: "t", c: [[1, 0], [0, 1], [1, 1], [2, 1]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "s", c: [[4, 4], [5, 4], [5, 5], [6, 5]] }, { t: "z", c: [[1, 2], [1, 3], [2, 3], [2, 4]] }, { t: "z", c: [[1, 5], [1, 6], [2, 6], [2, 7]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "j", c: [[0, 5], [0, 6], [0, 7], [1, 7]] }, { t: "l", c: [[8, 0], [8, 1], [7, 2], [8, 2]] }, { t: "l", c: [[8, 3], [8, 4], [7, 5], [8, 5]] }], then: ["tspin2", "tspin2"] }, { name: "\u30E1\u30AB\u30CB\u30AB\u30EBTSD v3", en: "Mechanical TSD Setups / Mechanical TSD v3", ja: true, rows: [1019, 1009, 313, 56], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[3, 2], [4, 2], [3, 3], [4, 3]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "j", c: [[4, 1], [5, 1], [5, 2], [5, 3]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "\u3082\u3063\u3061\u306E\u6012\u308A", en: "Mochi's Anger / First Bag", ja: true, rows: [654, 1007, 967, 524], empty: [0, 16, 56, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "s", c: [[5, 1], [6, 1], [6, 2], [7, 2]] }, { t: "z", c: [[7, 0], [7, 1], [8, 1], [8, 2]] }, { t: "j", c: [[2, 1], [2, 2], [2, 3], [3, 3]] }, { t: "l", c: [[1, 0], [2, 0], [3, 0], [3, 1]] }], then: ["tspin2"] }, { name: "Neo DDT System", en: "Neo DDT System / J base setup", ja: false, rows: [1007, 999, 995, 963, 1009, 963, 131, 131, 134], empty: [16, 24, 16, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[7, 5], [7, 6], [7, 7], [7, 8]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "o", c: [[0, 5], [1, 5], [0, 6], [1, 6]] }, { t: "t", c: [[6, 3], [7, 3], [8, 3], [7, 4]] }, { t: "s", c: [[1, 2], [0, 3], [1, 3], [0, 4]] }, { t: "s", c: [[0, 7], [1, 7], [1, 8], [2, 8]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "j", c: [[5, 0], [5, 1], [5, 2], [6, 2]] }, { t: "j", c: [[7, 0], [8, 0], [8, 1], [8, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 4], [5, 4], [6, 4], [6, 5]] }], then: ["tspin2"] }, { name: "Neo DDT System 2", en: "Neo DDT System / TZ base setup 2", ja: false, rows: [1007, 999, 995, 963, 1009, 915, 515, 515, 518], empty: [16, 24, 16, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[7, 4], [8, 4], [7, 5], [8, 5]] }, { t: "o", c: [[0, 5], [1, 5], [0, 6], [1, 6]] }, { t: "t", c: [[7, 0], [8, 0], [9, 0], [8, 1]] }, { t: "s", c: [[1, 2], [0, 3], [1, 3], [0, 4]] }, { t: "s", c: [[0, 7], [1, 7], [1, 8], [2, 8]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "z", c: [[7, 1], [7, 2], [8, 2], [8, 3]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[4, 4], [5, 4], [6, 4], [4, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[5, 0], [6, 0], [5, 1], [5, 2]] }], then: ["tspin2"] }, { name: "Neo DDT System \u305D\u306E3", en: "Neo DDT System / TJ base setup", ja: false, rows: [1007, 999, 995, 963, 1009, 915, 899, 3, 6], empty: [16, 24, 16, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 1], [8, 2], [8, 3], [8, 4]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[0, 5], [1, 5], [0, 6], [1, 6]] }, { t: "o", c: [[7, 5], [8, 5], [7, 6], [8, 6]] }, { t: "t", c: [[7, 0], [6, 1], [7, 1], [7, 2]] }, { t: "s", c: [[1, 2], [0, 3], [1, 3], [0, 4]] }, { t: "s", c: [[0, 7], [1, 7], [1, 8], [2, 8]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "z", c: [[6, 2], [6, 3], [7, 3], [7, 4]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[4, 4], [5, 4], [6, 4], [4, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[5, 0], [6, 0], [5, 1], [5, 2]] }], then: ["tspin2"] }, { name: "\u30AC\u30E0\u30B7\u30ED\u7A4D\u307F \u305D\u306E2", en: "Gamushiro Stacking / Second Bag (stops at the 2nd bag; listed on Hard Drop's Nil-cross page)", ja: true, rows: [1015, 1019, 1011, 1019, 963, 775, 7, 7], empty: [0, 4, 12, 4, 0, 0, 0, 0], book: [{ t: "i", c: [[7, 0], [7, 1], [7, 2], [7, 3]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[1, 6], [2, 6], [1, 7], [2, 7]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[5, 3], [6, 3], [6, 4], [7, 4]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[1, 3], [1, 4], [1, 5], [2, 5]] }, { t: "l", c: [[8, 2], [9, 2], [8, 3], [8, 4]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin3"] }, { name: "Number One", en: "Number One / Basic Setup", ja: false, rows: [100, 999, 1007, 288, 48], empty: [16, 24, 16, 0, 0], book: [{ t: "i", c: [[0, 2], [1, 2], [2, 2], [3, 2]] }, { t: "o", c: [[5, 0], [6, 0], [5, 1], [6, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "z", c: [[7, 1], [8, 1], [6, 2], [7, 2]] }, { t: "j", c: [[2, 0], [0, 1], [1, 1], [2, 1]] }, { t: "l", c: [[5, 2], [5, 3], [4, 4], [5, 4]] }], then: ["tspin2"] }, { name: "\u4F2F\u7236\u871C\u7832", en: "OJI Honey Cup / Overview", ja: true, rows: [959, 991, 927, 991, 799, 823, 513, 512], empty: [0, 32, 96, 32, 0, 0, 0, 0], book: [{ t: "i", c: [[2, 0], [3, 0], [4, 0], [5, 0]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[9, 0], [8, 1], [9, 1], [9, 2]] }, { t: "s", c: [[2, 2], [3, 2], [3, 3], [4, 3]] }, { t: "s", c: [[3, 4], [4, 4], [4, 5], [5, 5]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[0, 2], [1, 2], [1, 3], [1, 4]] }, { t: "j", c: [[8, 5], [9, 5], [9, 6], [9, 7]] }, { t: "l", c: [[2, 1], [3, 1], [4, 1], [4, 2]] }, { t: "l", c: [[2, 3], [2, 4], [1, 5], [2, 5]] }], then: ["tspin3", "tspin2"] }, { name: "Okey-Cannon", en: "Okey-Cannon", ja: false, rows: [991, 991, 911, 975, 991, 961, 992], empty: [0, 32, 112, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[7, 5], [8, 5], [7, 6], [8, 6]] }, { t: "t", c: [[8, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[2, 3], [3, 3], [3, 4], [4, 4]] }, { t: "s", c: [[6, 3], [7, 3], [7, 4], [8, 4]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "z", c: [[3, 1], [4, 1], [2, 2], [3, 2]] }, { t: "j", c: [[2, 0], [3, 0], [4, 0], [2, 1]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[6, 4], [6, 5], [5, 6], [6, 6]] }], then: ["tspin2", "tspin3"] }, { name: "Okey-Cannon \u305D\u306E2", en: "Okey-Cannon / Other Placements - same Result", ja: false, rows: [991, 991, 911, 975, 991, 967, 998], empty: [0, 32, 112, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[6, 3], [7, 3], [6, 4], [7, 4]] }, { t: "o", c: [[1, 5], [2, 5], [1, 6], [2, 6]] }, { t: "t", c: [[9, 0], [8, 1], [9, 1], [9, 2]] }, { t: "s", c: [[4, 0], [3, 1], [4, 1], [3, 2]] }, { t: "s", c: [[2, 3], [3, 3], [3, 4], [4, 4]] }, { t: "z", c: [[7, 1], [7, 2], [8, 2], [8, 3]] }, { t: "z", c: [[6, 5], [7, 5], [5, 6], [6, 6]] }, { t: "j", c: [[6, 0], [7, 0], [8, 0], [6, 1]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "l", c: [[0, 1], [1, 1], [2, 1], [2, 2]] }, { t: "l", c: [[8, 4], [8, 5], [7, 6], [8, 6]] }], then: ["tspin2", "tspin3"] }, { name: "\u30AA\u30EA\u30FC\u30D6\u7A4D\u307F", en: "Olive Stacking / Overview", ja: true, rows: [1007, 1015, 999, 1015, 967, 591, 15], empty: [0, 8, 24, 8, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[2, 5], [3, 5], [2, 6], [3, 6]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[6, 1], [7, 1], [7, 2], [8, 2]] }, { t: "s", c: [[7, 3], [6, 4], [7, 4], [6, 5]] }, { t: "z", c: [[1, 2], [1, 3], [2, 3], [2, 4]] }, { t: "z", c: [[8, 3], [8, 4], [9, 4], [9, 5]] }, { t: "j", c: [[8, 1], [9, 1], [9, 2], [9, 3]] }, { t: "j", c: [[6, 2], [4, 3], [5, 3], [6, 3]] }, { t: "l", c: [[2, 0], [3, 0], [2, 1], [2, 2]] }, { t: "l", c: [[1, 4], [1, 5], [0, 6], [1, 6]] }], then: ["tspin3", "tspin2"] }, { name: "PC-Spin (Okey Version)", en: "PC-Spin (Okey Version)", ja: false, rows: [1015, 1019, 1011, 1019, 483, 103, 7, 7], empty: [0, 4, 12, 4, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 3], [1, 4], [1, 5], [1, 6]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[6, 3], [7, 3], [6, 4], [7, 4]] }, { t: "t", c: [[6, 0], [5, 1], [6, 1], [6, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[9, 2], [8, 3], [9, 3], [8, 4]] }, { t: "z", c: [[4, 0], [5, 0], [3, 1], [4, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[5, 3], [5, 4], [5, 5], [6, 5]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[2, 5], [2, 6], [1, 7], [2, 7]] }], then: ["tspin3"] }, { name: "PC-Spin", en: "PC-Spin / 6-line Perfect Clear opener", ja: false, rows: [959, 991, 927, 991, 799, 831, 512, 512], empty: [0, 32, 96, 32, 0, 0, 0, 0], book: [{ t: "i", c: [[2, 0], [3, 0], [4, 0], [5, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[7, 0], [6, 1], [7, 1], [8, 1]] }, { t: "s", c: [[2, 2], [3, 2], [3, 3], [4, 3]] }, { t: "s", c: [[3, 4], [4, 4], [4, 5], [5, 5]] }, { t: "z", c: [[1, 2], [1, 3], [2, 3], [2, 4]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[8, 5], [9, 5], [9, 6], [9, 7]] }, { t: "l", c: [[2, 1], [3, 1], [4, 1], [4, 2]] }, { t: "l", c: [[1, 4], [1, 5], [2, 5], [3, 5]] }], then: ["tspin3", "tspin2"] }, { name: "\u771FPT\u7A4D\u307F", en: "PT Stacking / True PT Stacking", ja: true, rows: [1015, 999, 1015, 903, 527, 527, 527, 527], empty: [8, 24, 8, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[1, 5], [2, 5], [1, 6], [2, 6]] }, { t: "t", c: [[9, 1], [8, 2], [9, 2], [9, 3]] }, { t: "s", c: [[6, 2], [7, 2], [7, 3], [8, 3]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "j", c: [[0, 2], [0, 3], [0, 4], [1, 4]] }, { t: "j", c: [[0, 5], [0, 6], [0, 7], [1, 7]] }, { t: "l", c: [[2, 0], [2, 1], [1, 2], [2, 2]] }, { t: "l", c: [[3, 5], [3, 6], [2, 7], [3, 7]] }], then: ["tspin3"] }, { name: "\u30DB\u30C3\u30C8\u30B1\u30FC\u30AD\u7A4D\u307F", en: "Pancake Stacking / Overview", ja: true, rows: [1007, 1015, 999, 1015, 967, 975, 768], empty: [0, 8, 24, 8, 0, 0, 0], book: [{ t: "i", c: [[8, 1], [8, 2], [8, 3], [8, 4]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[6, 3], [7, 3], [6, 4], [7, 4]] }, { t: "t", c: [[7, 0], [6, 1], [7, 1], [7, 2]] }, { t: "s", c: [[0, 2], [1, 2], [1, 3], [2, 3]] }, { t: "s", c: [[1, 4], [2, 4], [2, 5], [3, 5]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[5, 2], [6, 2], [4, 3], [5, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[2, 0], [3, 0], [2, 1], [2, 2]] }, { t: "l", c: [[6, 5], [7, 5], [8, 5], [8, 6]] }], then: ["tspin3", "tspin2"] }, { name: "Perfect Clear Setups", en: "Perfect Clear Setups / Perfect Clear Opener", ja: false, rows: [1007, 1007, 1007, 895, 575, 775, 268, 8], empty: [0, 0, 0, 128, 448, 0, 0, 0], book: [{ t: "i", c: [[0, 3], [1, 3], [2, 3], [3, 3]] }, { t: "i", c: [[2, 4], [3, 4], [4, 4], [5, 4]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "t", c: [[9, 0], [8, 1], [9, 1], [9, 2]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "s", c: [[9, 4], [8, 5], [9, 5], [8, 6]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[2, 5], [2, 6], [3, 6], [3, 7]] }, { t: "j", c: [[2, 0], [3, 0], [3, 1], [3, 2]] }, { t: "j", c: [[6, 2], [4, 3], [5, 3], [6, 3]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[5, 0], [6, 0], [5, 1], [5, 2]] }], then: ["tspin2"] }, { name: "Perfect Clear Setups \u305D\u306E2", en: "Perfect Clear Setups / Yamaha Stacking", ja: false, rows: [991, 1007, 975, 1007, 783, 31, 7, 7], empty: [0, 16, 48, 16, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[2, 4], [2, 5], [2, 6], [2, 7]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[8, 0], [7, 1], [8, 1], [8, 2]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[7, 3], [8, 3], [8, 4], [9, 4]] }, { t: "z", c: [[6, 0], [7, 0], [5, 1], [6, 1]] }, { t: "z", c: [[6, 2], [7, 2], [5, 3], [6, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[3, 3], [3, 4], [3, 5], [4, 5]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[2, 1], [2, 2], [1, 3], [2, 3]] }], then: ["tspin3"] }, { name: "\u30D1\u30FC\u30D5\u30A7\u30AF\u30C8DT", en: "Perfect DT / First Bag", ja: true, rows: [895, 575, 632, 16, 24], empty: [128, 448, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "z", c: [[2, 0], [2, 1], [3, 1], [3, 2]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[4, 2], [4, 3], [3, 4], [4, 4]] }], then: ["tspin2"] }, { name: "Pi cannon", en: "Pi cannon / Second bag", ja: false, rows: [1007, 1007, 967, 975, 1007, 782, 792, 512], empty: [0, 16, 56, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[5, 0], [6, 0], [5, 1], [6, 1]] }, { t: "o", c: [[7, 3], [8, 3], [7, 4], [8, 4]] }, { t: "t", c: [[1, 3], [2, 3], [3, 3], [2, 4]] }, { t: "s", c: [[9, 0], [8, 1], [9, 1], [8, 2]] }, { t: "s", c: [[0, 4], [1, 4], [1, 5], [2, 5]] }, { t: "z", c: [[2, 1], [3, 1], [1, 2], [2, 2]] }, { t: "z", c: [[8, 5], [8, 6], [9, 6], [9, 7]] }, { t: "j", c: [[1, 0], [2, 0], [3, 0], [1, 1]] }, { t: "j", c: [[3, 4], [3, 5], [3, 6], [4, 6]] }, { t: "l", c: [[7, 0], [8, 0], [7, 1], [7, 2]] }, { t: "l", c: [[6, 2], [6, 3], [5, 4], [6, 4]] }], then: ["tspin2", "tspin3"] }, { name: "Pseudo-PC", en: "Pseudo-PC / '''[https://harddrop.com/wiki/Polymer_T-Spins#Yogsothoth Yogsothoth] Path'''", ja: false, rows: [1015, 991, 1015, 995, 967, 903, 193, 65], empty: [0, 0, 8, 28, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[1, 4], [2, 4], [1, 5], [2, 5]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "s", c: [[7, 5], [6, 6], [7, 6], [6, 7]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[8, 3], [6, 4], [7, 4], [8, 4]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin2"] }, { name: "Pseudo-PC \u305D\u306E2", en: "Pseudo-PC / '''[[TST Tower]] Path '''", ja: false, rows: [1015, 991, 1015, 995, 967, 967, 193, 1], empty: [0, 0, 8, 28, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[1, 4], [2, 4], [1, 5], [2, 5]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[6, 4], [6, 5], [6, 6], [7, 6]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin2"] }, { name: "Pseudo-PC \u305D\u306E3", en: "Pseudo-PC / '''Pseudo-TD'''", ja: false, rows: [1015, 1007, 999, 1007, 483, 499, 193, 1], empty: [0, 16, 24, 16, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[5, 1], [5, 2], [5, 3], [5, 4]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[0, 3], [1, 3], [0, 4], [1, 4]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "s", c: [[1, 2], [2, 2], [2, 3], [3, 3]] }, { t: "z", c: [[8, 3], [9, 3], [7, 4], [8, 4]] }, { t: "z", c: [[7, 5], [8, 5], [6, 6], [7, 6]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[6, 4], [4, 5], [5, 5], [6, 5]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }, { t: "l", c: [[0, 5], [1, 5], [0, 6], [0, 7]] }], then: ["tspin3"] }, { name: "Pseudo-PC \u305D\u306E4", en: "Pseudo-PC / '''Extras'''", ja: false, rows: [1015, 1007, 1015, 995, 967, 743, 739, 512, 512], empty: [0, 0, 8, 28, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "t", c: [[5, 1], [4, 2], [5, 2], [5, 3]] }, { t: "s", c: [[1, 0], [2, 0], [2, 1], [3, 1]] }, { t: "s", c: [[6, 4], [5, 5], [6, 5], [5, 6]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "z", c: [[1, 5], [2, 5], [0, 6], [1, 6]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[0, 4], [1, 4], [2, 4], [0, 5]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }, { t: "l", c: [[7, 4], [7, 5], [6, 6], [7, 6]] }], then: ["tspin2", "tspin2"] }, { name: "\u30AF\u30A4\u30C3\u30AF\u30BF\u30EF\u30FC\u6539", en: "Quick Tower / Quick Tower 2", ja: true, rows: [1006, 974, 1006, 1007, 975, 1007, 8, 24], empty: [0, 0, 0, 16, 48, 16, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "t", c: [[1, 2], [0, 3], [1, 3], [2, 3]] }, { t: "s", c: [[6, 1], [5, 2], [6, 2], [5, 3]] }, { t: "s", c: [[3, 3], [2, 4], [3, 4], [2, 5]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "z", c: [[6, 4], [7, 4], [5, 5], [6, 5]] }, { t: "j", c: [[9, 0], [7, 1], [8, 1], [9, 1]] }, { t: "j", c: [[3, 5], [3, 6], [3, 7], [4, 7]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[8, 3], [8, 4], [7, 5], [8, 5]] }], then: ["tspin3"] }, { name: "Rabbit Stacking", en: "Rabbit Stacking / Setup Outline", ja: false, rows: [959, 991, 927, 991, 791, 819, 515, 513], empty: [0, 32, 96, 32, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[9, 0], [8, 1], [9, 1], [9, 2]] }, { t: "s", c: [[4, 1], [3, 2], [4, 2], [3, 3]] }, { t: "s", c: [[1, 5], [0, 6], [1, 6], [0, 7]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[3, 0], [4, 0], [5, 0], [3, 1]] }, { t: "j", c: [[4, 3], [4, 4], [4, 5], [5, 5]] }, { t: "l", c: [[2, 0], [2, 1], [1, 2], [2, 2]] }, { t: "l", c: [[8, 3], [9, 3], [8, 4], [8, 5]] }], then: ["tspin3"] }, { name: "Rainbow Parfait", en: "Rainbow Parfait / Second Bag", ja: false, rows: [991, 991, 991, 767, 127, 199, 67, 64], empty: [0, 0, 0, 256, 896, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [1, 0], [2, 0], [3, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[3, 2], [4, 2], [3, 3], [4, 3]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[6, 0], [6, 1], [7, 1], [6, 2]] }, { t: "s", c: [[0, 1], [1, 1], [1, 2], [2, 2]] }, { t: "s", c: [[7, 2], [6, 3], [7, 3], [6, 4]] }, { t: "z", c: [[8, 1], [8, 2], [9, 2], [9, 3]] }, { t: "z", c: [[1, 5], [2, 5], [0, 6], [1, 6]] }, { t: "j", c: [[4, 0], [2, 1], [3, 1], [4, 1]] }, { t: "j", c: [[5, 3], [3, 4], [4, 4], [5, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }, { t: "l", c: [[6, 5], [7, 5], [6, 6], [6, 7]] }], then: ["tspin2"] }, { name: "Rubber Fang", en: "Rubber Fang", ja: false, rows: [895, 831, 783, 783, 967, 911, 911, 768], empty: [128, 192, 128, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[7, 5], [8, 5], [7, 6], [8, 6]] }, { t: "t", c: [[4, 0], [5, 0], [6, 0], [5, 1]] }, { t: "s", c: [[2, 0], [3, 0], [3, 1], [4, 1]] }, { t: "s", c: [[0, 2], [1, 2], [1, 3], [2, 3]] }, { t: "z", c: [[2, 1], [2, 2], [3, 2], [3, 3]] }, { t: "z", c: [[2, 4], [2, 5], [3, 5], [3, 6]] }, { t: "j", c: [[8, 3], [6, 4], [7, 4], [8, 4]] }, { t: "j", c: [[1, 4], [1, 5], [1, 6], [2, 6]] }, { t: "l", c: [[8, 0], [9, 0], [8, 1], [8, 2]] }, { t: "l", c: [[9, 5], [9, 6], [8, 7], [9, 7]] }], then: ["tspin2"] }, { name: "Ruby Stacking", en: "Ruby Stacking / Second Bag and later", ja: false, rows: [991, 959, 927, 959, 902, 960, 960, 960], empty: [0, 64, 96, 64, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "i", c: [[2, 3], [3, 3], [4, 3], [5, 3]] }, { t: "o", c: [[7, 2], [8, 2], [7, 3], [8, 3]] }, { t: "o", c: [[6, 6], [7, 6], [6, 7], [7, 7]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[6, 0], [7, 0], [7, 1], [8, 1]] }, { t: "s", c: [[0, 3], [1, 3], [1, 4], [2, 4]] }, { t: "z", c: [[2, 1], [3, 1], [1, 2], [2, 2]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[9, 3], [7, 4], [8, 4], [9, 4]] }, { t: "l", c: [[6, 5], [7, 5], [8, 5], [8, 6]] }, { t: "l", c: [[9, 5], [9, 6], [8, 7], [9, 7]] }], then: ["tspin3"] }, { name: "SBSD", en: "SBSD / ZS variant", ja: false, rows: [895, 575, 959, 799, 831, 831], empty: [0, 0, 64, 224, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[1, 5], [2, 5], [3, 5], [4, 5]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "s", c: [[1, 3], [0, 4], [1, 4], [0, 5]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[1, 2], [2, 2], [2, 3], [2, 4]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[3, 4], [4, 4], [5, 4], [5, 5]] }], then: ["tspin2", "tspin2"] }, { name: "SBSD \u305D\u306E2", en: "SBSD / ZK variant", ja: false, rows: [895, 575, 1007, 967, 783, 527, 519, 1], empty: [0, 0, 16, 56, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[0, 4], [1, 4], [2, 4], [3, 4]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[1, 2], [2, 2], [1, 3], [2, 3]] }, { t: "s", c: [[5, 2], [6, 2], [6, 3], [7, 3]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[2, 5], [3, 5], [1, 6], [2, 6]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[8, 4], [9, 4], [9, 5], [9, 6]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[0, 5], [1, 5], [0, 6], [0, 7]] }], then: ["tspin2", "tspin2"] }, { name: "SBSD \u305D\u306E3", en: "SBSD / LJ variant", ja: false, rows: [895, 575, 959, 799, 30], empty: [128, 448, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[2, 2], [2, 3], [3, 3], [3, 4]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[4, 2], [5, 2], [4, 3], [4, 4]] }], then: ["tspin2"] }, { name: "SBSD \u305D\u306E4", en: "SBSD / Replacing TSD with STSD", ja: false, rows: [895, 575, 959, 799, 63, 63, 3, 3], empty: [0, 0, 64, 224, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[1, 5], [2, 5], [3, 5], [4, 5]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "s", c: [[1, 3], [0, 4], [1, 4], [0, 5]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[1, 2], [2, 2], [2, 3], [2, 4]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[3, 4], [4, 4], [5, 4], [5, 5]] }], then: ["tspin2"] }, { name: "SZ Double Triple Setups", en: "SZ Double Triple Setups / T piece Overhang", ja: false, rows: [383, 895, 575, 127, 127, 125, 228], empty: [0, 128, 448, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [3, 1], [3, 2], [3, 3]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "o", c: [[1, 3], [2, 3], [1, 4], [2, 4]] }, { t: "t", c: [[4, 3], [5, 3], [6, 3], [5, 4]] }, { t: "s", c: [[6, 0], [5, 1], [6, 1], [5, 2]] }, { t: "s", c: [[3, 4], [2, 5], [3, 5], [2, 6]] }, { t: "z", c: [[8, 0], [8, 1], [9, 1], [9, 2]] }, { t: "z", c: [[4, 4], [4, 5], [5, 5], [5, 6]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[6, 4], [6, 5], [6, 6], [7, 6]] }, { t: "l", c: [[4, 0], [5, 0], [4, 1], [4, 2]] }], then: ["tspin2"] }, { name: "SZ Double Triple Setups \u305D\u306E2", en: "SZ Double Triple Setups / Leaving a hole below S piece", ja: false, rows: [351, 895, 575, 112, 48], empty: [0, 128, 448, 0, 0], book: [{ t: "i", c: [[4, 0], [4, 1], [4, 2], [4, 3]] }, { t: "o", c: [[1, 1], [2, 1], [1, 2], [2, 2]] }, { t: "s", c: [[6, 0], [5, 1], [6, 1], [5, 2]] }, { t: "z", c: [[8, 0], [8, 1], [9, 1], [9, 2]] }, { t: "z", c: [[5, 3], [6, 3], [4, 4], [5, 4]] }, { t: "j", c: [[2, 0], [3, 0], [3, 1], [3, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "SZDDT Cannon", en: "SZDDT Cannon / Bag 1", ja: false, rows: [394, 1019, 1009, 3, 2, 2], empty: [0, 4, 14, 0, 0, 0], book: [{ t: "i", c: [[4, 2], [5, 2], [6, 2], [7, 2]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[7, 0], [8, 0], [6, 1], [7, 1]] }, { t: "j", c: [[0, 3], [1, 3], [1, 4], [1, 5]] }, { t: "l", c: [[3, 0], [3, 1], [4, 1], [5, 1]] }], then: ["tspin2"] }, { name: "\u30BD\u30FC\u30B9\u7A4D\u307F", en: "Sauce Stacking / 2nd Bag", ja: true, rows: [975, 1019, 1011, 1019, 963, 903, 903], empty: [0, 4, 12, 4, 0, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[1, 5], [2, 5], [1, 6], [2, 6]] }, { t: "t", c: [[7, 1], [6, 2], [7, 2], [7, 3]] }, { t: "s", c: [[2, 0], [3, 0], [3, 1], [4, 1]] }, { t: "s", c: [[5, 3], [6, 3], [6, 4], [7, 4]] }, { t: "z", c: [[6, 0], [7, 0], [5, 1], [6, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[0, 2], [1, 2], [1, 3], [1, 4]] }, { t: "j", c: [[8, 3], [8, 4], [8, 5], [9, 5]] }, { t: "l", c: [[8, 0], [9, 0], [8, 1], [8, 2]] }, { t: "l", c: [[7, 5], [7, 6], [8, 6], [9, 6]] }], then: ["tspin3"] }, { name: "Scaffold Stacking", en: "Scaffold Stacking / Second Bag", ja: false, rows: [799, 799, 799, 895, 831, 895, 264, 384, 128], empty: [0, 0, 0, 128, 192, 128, 0, 0, 0], book: [{ t: "i", c: [[8, 2], [8, 3], [8, 4], [8, 5]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "t", c: [[4, 3], [5, 3], [6, 3], [5, 4]] }, { t: "s", c: [[2, 1], [3, 1], [3, 2], [4, 2]] }, { t: "s", c: [[8, 6], [7, 7], [8, 7], [7, 8]] }, { t: "z", c: [[2, 2], [2, 3], [3, 3], [3, 4]] }, { t: "z", c: [[2, 4], [2, 5], [3, 5], [3, 6]] }, { t: "j", c: [[0, 2], [1, 2], [1, 3], [1, 4]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[2, 0], [3, 0], [4, 0], [4, 1]] }, { t: "l", c: [[4, 4], [4, 5], [5, 5], [6, 5]] }], then: ["tspin3"] }, { name: "TZT\u7832\u6539", en: "Sewer", ja: true, rows: [994, 1019, 1011, 1019, 995, 39, 47, 96, 48], empty: [0, 4, 12, 4, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[5, 3], [5, 4], [5, 5], [5, 6]] }, { t: "o", c: [[6, 0], [7, 0], [6, 1], [7, 1]] }, { t: "o", c: [[7, 3], [8, 3], [7, 4], [8, 4]] }, { t: "t", c: [[1, 2], [0, 3], [1, 3], [1, 4]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[1, 5], [2, 5], [2, 6], [3, 6]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "z", c: [[5, 7], [6, 7], [4, 8], [5, 8]] }, { t: "j", c: [[5, 0], [3, 1], [4, 1], [5, 1]] }, { t: "j", c: [[0, 4], [0, 5], [0, 6], [1, 6]] }, { t: "l", c: [[8, 0], [9, 0], [8, 1], [8, 2]] }, { t: "l", c: [[6, 2], [7, 2], [6, 3], [6, 4]] }], then: ["tspin3"] }, { name: "TZT\u7832\u6539 \u305D\u306E2", en: "Sewer / British Sewer", ja: true, rows: [798, 991, 927, 991, 799, 828, 768, 768, 896], empty: [0, 32, 96, 32, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[3, 2], [4, 2], [3, 3], [4, 3]] }, { t: "o", c: [[0, 3], [1, 3], [0, 4], [1, 4]] }, { t: "t", c: [[8, 3], [8, 4], [9, 4], [8, 5]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[3, 4], [4, 4], [4, 5], [5, 5]] }, { t: "z", c: [[2, 1], [3, 1], [1, 2], [2, 2]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[8, 0], [6, 1], [7, 1], [8, 1]] }, { t: "j", c: [[2, 3], [2, 4], [2, 5], [3, 5]] }, { t: "l", c: [[2, 0], [3, 0], [4, 0], [4, 1]] }, { t: "l", c: [[8, 6], [8, 7], [7, 8], [8, 8]] }], then: ["tspin3"] }, { name: "Slot TST", en: "Slot TST / 2nd Bag", ja: false, rows: [1015, 999, 1015, 903, 783, 783, 15, 15], empty: [8, 24, 8, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "o", c: [[8, 4], [9, 4], [8, 5], [9, 5]] }, { t: "t", c: [[9, 1], [8, 2], [9, 2], [9, 3]] }, { t: "s", c: [[6, 2], [7, 2], [7, 3], [8, 3]] }, { t: "s", c: [[2, 5], [1, 6], [2, 6], [1, 7]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "j", c: [[2, 2], [2, 3], [2, 4], [3, 4]] }, { t: "j", c: [[0, 3], [1, 3], [1, 4], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }, { t: "l", c: [[3, 5], [3, 6], [2, 7], [3, 7]] }], then: ["tspin3"] }, { name: "\u5B64\u6708\u7A4D\u307F", en: "Solitary Moon Stacking / 2nd bag", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 499, 96, 32], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[7, 4], [8, 4], [7, 5], [8, 5]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[6, 5], [5, 6], [6, 6], [5, 7]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[7, 1], [8, 1], [8, 2], [8, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3", "tspin2"] }, { name: "Special Triple Triple", en: "Special Triple Triple / Triple Triple Openers", ja: false, rows: [991, 767, 639, 767, 539, 793, 57, 56], empty: [0, 256, 384, 256, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [3, 1], [3, 2], [3, 3]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[6, 0], [7, 0], [6, 1], [7, 1]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "t", c: [[4, 0], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[2, 2], [1, 3], [2, 3], [1, 4]] }, { t: "s", c: [[5, 2], [6, 2], [6, 3], [7, 3]] }, { t: "z", c: [[4, 3], [5, 3], [3, 4], [4, 4]] }, { t: "z", c: [[4, 5], [4, 6], [5, 6], [5, 7]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[3, 5], [3, 6], [3, 7], [4, 7]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }, { t: "l", c: [[9, 3], [9, 4], [8, 5], [9, 5]] }], then: ["tspin3"] }, { name: "\u30B9\u30C6\u30FC\u30D6\u30EBTST", en: "Stable TST / 2nd bag", ja: true, rows: [1015, 999, 1015, 967, 975, 911, 768, 768], empty: [8, 24, 8, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[4, 0], [5, 0], [6, 0], [7, 0]] }, { t: "i", c: [[0, 2], [0, 3], [0, 4], [0, 5]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "o", c: [[8, 6], [9, 6], [8, 7], [9, 7]] }, { t: "t", c: [[9, 3], [8, 4], [9, 4], [9, 5]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[6, 4], [7, 4], [7, 5], [8, 5]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[2, 2], [2, 3], [2, 4], [3, 4]] }, { t: "l", c: [[1, 1], [2, 1], [1, 2], [1, 3]] }, { t: "l", c: [[1, 4], [1, 5], [2, 5], [3, 5]] }], then: ["tspin3"] }, { name: "Swanboat", en: "Swanboat", ja: false, rows: [127, 111, 111, 111, 1015, 995, 615, 519, 512], empty: [0, 0, 0, 0, 8, 28, 0, 0, 0], book: [{ t: "i", c: [[0, 1], [0, 2], [0, 3], [0, 4]] }, { t: "i", c: [[9, 5], [9, 6], [9, 7], [9, 8]] }, { t: "o", c: [[5, 0], [6, 0], [5, 1], [6, 1]] }, { t: "o", c: [[5, 5], [6, 5], [5, 6], [6, 6]] }, { t: "t", c: [[2, 0], [3, 0], [4, 0], [3, 1]] }, { t: "s", c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { t: "s", c: [[3, 2], [2, 3], [3, 3], [2, 4]] }, { t: "z", c: [[8, 4], [9, 4], [7, 5], [8, 5]] }, { t: "z", c: [[1, 5], [1, 6], [2, 6], [2, 7]] }, { t: "j", c: [[6, 2], [6, 3], [6, 4], [7, 4]] }, { t: "j", c: [[0, 5], [0, 6], [0, 7], [1, 7]] }, { t: "l", c: [[1, 2], [2, 2], [1, 3], [1, 4]] }, { t: "l", c: [[5, 2], [5, 3], [4, 4], [5, 4]] }], then: ["tspin2"] }, { name: "Synergy DT", en: "Synergy DT / First and second bag", ja: false, rows: [991, 963, 991, 911, 967, 839, 775, 7], empty: [0, 0, 32, 112, 0, 0, 0, 0], book: [{ t: "i", c: [[1, 0], [2, 0], [3, 0], [4, 0]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[8, 3], [9, 3], [8, 4], [9, 4]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[0, 0], [0, 1], [1, 1], [0, 2]] }, { t: "s", c: [[8, 0], [7, 1], [8, 1], [7, 2]] }, { t: "s", c: [[7, 3], [6, 4], [7, 4], [6, 5]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[1, 4], [2, 4], [2, 5], [2, 6]] }, { t: "j", c: [[1, 5], [1, 6], [1, 7], [2, 7]] }, { t: "l", c: [[6, 0], [7, 0], [6, 1], [6, 2]] }, { t: "l", c: [[9, 0], [9, 1], [8, 2], [9, 2]] }], then: ["tspin2"] }, { name: "T-Spin Snaking", en: "T-Spin Snaking / STSD Snake", ja: false, rows: [1011, 1011, 1015, 1009, 1017, 57, 61, 17, 19, 3], empty: [8, 12, 8, 0, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[0, 4], [0, 5], [0, 6], [0, 7]] }, { t: "o", c: [[4, 0], [5, 0], [4, 1], [5, 1]] }, { t: "o", c: [[0, 8], [1, 8], [0, 9], [1, 9]] }, { t: "t", c: [[7, 0], [8, 0], [9, 0], [8, 1]] }, { t: "t", c: [[5, 3], [5, 4], [6, 4], [5, 5]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "s", c: [[5, 2], [6, 2], [6, 3], [7, 3]] }, { t: "z", c: [[6, 0], [6, 1], [7, 1], [7, 2]] }, { t: "z", c: [[3, 5], [4, 5], [2, 6], [3, 6]] }, { t: "j", c: [[1, 0], [1, 1], [1, 2], [2, 2]] }, { t: "j", c: [[9, 3], [7, 4], [8, 4], [9, 4]] }, { t: "l", c: [[4, 2], [4, 3], [3, 4], [4, 4]] }, { t: "l", c: [[4, 6], [5, 6], [4, 7], [4, 8]] }], then: ["tspin2", "tspin2"] }, { name: "T-Spin Triple Setups", en: "T-Spin Triple Setups / Setups involving T-Spin Triples", ja: false, rows: [538, 1019, 1009, 24, 8, 8], empty: [0, 4, 14, 0, 0, 0], book: [{ t: "i", c: [[6, 2], [7, 2], [8, 2], [9, 2]] }, { t: "o", c: [[3, 0], [4, 0], [3, 1], [4, 1]] }, { t: "s", c: [[1, 0], [0, 1], [1, 1], [0, 2]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "j", c: [[9, 0], [7, 1], [8, 1], [9, 1]] }, { t: "l", c: [[3, 3], [4, 3], [3, 4], [3, 5]] }], then: ["tspin2"] }, { name: "T-Spin Triple Setups \u305D\u306E2", en: "T-Spin Triple Setups / Looping Setups", ja: false, rows: [1019, 1009, 889, 32], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "s", c: [[6, 1], [5, 2], [6, 2], [5, 3]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "\u958B\u5E55TSD \u305D\u306E2", en: "TKI 3 Opening / Regular TKI 3", ja: true, rows: [1019, 1009, 857, 512, 512], empty: [4, 14, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[7, 0], [6, 1], [7, 1], [6, 2]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[8, 2], [9, 2], [9, 3], [9, 4]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "\u958B\u5E55TSD \u305D\u306E3", en: "TKI 3 Opening / Early J setup", ja: true, rows: [1019, 1009, 505, 8], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[5, 1], [6, 1], [5, 2], [6, 2]] }, { t: "s", c: [[4, 1], [3, 2], [4, 2], [3, 3]] }, { t: "z", c: [[8, 1], [9, 1], [7, 2], [8, 2]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "\u958B\u5E55TSD\u30D1\u30D5\u30A7", en: "TKI 3 Perfect Clear / Fonzie variation", ja: true, rows: [1019, 1009, 985, 128], empty: [4, 14, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "s", c: [[7, 0], [6, 1], [7, 1], [6, 2]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[7, 2], [8, 2], [9, 2], [7, 3]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }], then: ["tspin2"] }, { name: "Trinity", en: "Trinity / Chopin Signature Trinity", ja: false, rows: [1019, 1019, 1009, 1011, 627, 567, 17, 25, 1, 1], empty: [0, 4, 14, 0, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "i", c: [[0, 6], [0, 7], [0, 8], [0, 9]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "t", c: [[3, 1], [4, 1], [5, 1], [4, 2]] }, { t: "s", c: [[5, 2], [4, 3], [5, 3], [4, 4]] }, { t: "s", c: [[6, 3], [5, 4], [6, 4], [5, 5]] }, { t: "z", c: [[6, 1], [6, 2], [7, 2], [7, 3]] }, { t: "z", c: [[0, 2], [0, 3], [1, 3], [1, 4]] }, { t: "j", c: [[7, 0], [8, 0], [9, 0], [7, 1]] }, { t: "j", c: [[8, 3], [9, 3], [9, 4], [9, 5]] }, { t: "l", c: [[0, 4], [0, 5], [1, 5], [2, 5]] }, { t: "l", c: [[4, 5], [4, 6], [3, 7], [4, 7]] }], then: ["tspin2", "tspin2"] }, { name: "Triple Triple PC", en: "Triple Triple PC / Build Order", ja: false, rows: [1015, 959, 927, 959, 899, 961, 897, 896], empty: [0, 64, 96, 64, 0, 0, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[7, 2], [8, 2], [7, 3], [8, 3]] }, { t: "o", c: [[7, 6], [8, 6], [7, 7], [8, 7]] }, { t: "t", c: [[4, 0], [3, 1], [4, 1], [4, 2]] }, { t: "s", c: [[2, 0], [1, 1], [2, 1], [1, 2]] }, { t: "s", c: [[2, 2], [1, 3], [2, 3], [1, 4]] }, { t: "z", c: [[8, 0], [9, 0], [7, 1], [8, 1]] }, { t: "z", c: [[7, 4], [8, 4], [6, 5], [7, 5]] }, { t: "j", c: [[5, 0], [6, 0], [7, 0], [5, 1]] }, { t: "j", c: [[8, 5], [9, 5], [9, 6], [9, 7]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[3, 2], [3, 3], [4, 3], [5, 3]] }], then: ["tspin3"] }, { name: "\u4FE1\u7528\u53EF\u80FDDT", en: "Trustworthy DT / First Bag", ja: true, rows: [895, 575, 635, 16], empty: [128, 448, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[0, 1], [1, 1], [0, 2], [1, 2]] }, { t: "s", c: [[4, 1], [5, 1], [5, 2], [6, 2]] }, { t: "z", c: [[3, 1], [3, 2], [4, 2], [4, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[0, 0], [1, 0], [2, 0], [2, 1]] }], then: ["tspin2"] }, { name: "91DT", en: "Trustworthy DT / 91DT", ja: true, rows: [991, 911, 971, 256], empty: [32, 112, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "s", c: [[9, 1], [8, 2], [9, 2], [8, 3]] }, { t: "z", c: [[7, 1], [8, 1], [6, 2], [7, 2]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }], then: ["tspin2"] }, { name: "UT Cannon", en: "UT Cannon / Bag 2", ja: false, rows: [495, 271, 399, 967, 1007, 15, 31, 7, 7, 2, 2], empty: [0, 0, 0, 56, 16, 0, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[5, 0], [6, 0], [7, 0], [8, 0]] }, { t: "i", c: [[0, 5], [0, 6], [0, 7], [0, 8]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[1, 6], [2, 6], [1, 7], [2, 7]] }, { t: "t", c: [[8, 1], [7, 2], [8, 2], [8, 3]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "s", c: [[2, 5], [3, 5], [3, 6], [4, 6]] }, { t: "z", c: [[0, 3], [0, 4], [1, 4], [1, 5]] }, { t: "z", c: [[6, 3], [7, 3], [5, 4], [6, 4]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[9, 3], [7, 4], [8, 4], [9, 4]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[1, 8], [2, 8], [1, 9], [1, 10]] }], then: ["tspin2"] }, { name: "Upside Down Table", en: "Upside Down Table / 2nd Bag // [[T-Spin Double]]", ja: false, rows: [911, 911, 911, 967, 1007, 911, 927], empty: [0, 0, 0, 56, 16, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "i", c: [[0, 3], [0, 4], [0, 5], [0, 6]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[8, 5], [9, 5], [8, 6], [9, 6]] }, { t: "t", c: [[7, 0], [8, 0], [9, 0], [8, 1]] }, { t: "s", c: [[1, 3], [2, 3], [2, 4], [3, 4]] }, { t: "s", c: [[2, 5], [3, 5], [3, 6], [4, 6]] }, { t: "z", c: [[7, 1], [7, 2], [8, 2], [8, 3]] }, { t: "z", c: [[6, 3], [7, 3], [5, 4], [6, 4]] }, { t: "j", c: [[0, 0], [0, 1], [0, 2], [1, 2]] }, { t: "j", c: [[1, 4], [1, 5], [1, 6], [2, 6]] }, { t: "l", c: [[3, 0], [3, 1], [2, 2], [3, 2]] }, { t: "l", c: [[7, 4], [8, 4], [7, 5], [7, 6]] }], then: ["tspin2"] }, { name: "Veggie Cannon", en: "Veggie Cannon / Alternative 2nd Bags", ja: false, rows: [895, 895, 575, 831, 575, 63, 7, 7], empty: [0, 128, 448, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "i", c: [[0, 1], [0, 2], [0, 3], [0, 4]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[0, 5], [1, 5], [0, 6], [1, 6]] }, { t: "t", c: [[9, 2], [8, 3], [9, 3], [9, 4]] }, { t: "s", c: [[1, 4], [2, 4], [2, 5], [3, 5]] }, { t: "s", c: [[3, 4], [4, 4], [4, 5], [5, 5]] }, { t: "z", c: [[5, 1], [6, 1], [4, 2], [5, 2]] }, { t: "z", c: [[2, 2], [3, 2], [1, 3], [2, 3]] }, { t: "j", c: [[0, 0], [1, 0], [1, 1], [1, 2]] }, { t: "j", c: [[2, 6], [0, 7], [1, 7], [2, 7]] }, { t: "l", c: [[2, 0], [2, 1], [3, 1], [4, 1]] }, { t: "l", c: [[3, 3], [4, 3], [5, 3], [5, 4]] }], then: ["tspin2"] }, { name: "Volcano DT", en: "Volcano DT / Second to sixth bag", ja: false, rows: [991, 959, 959, 799, 919, 899, 771, 3], empty: [0, 0, 64, 224, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 1], [8, 2], [8, 3], [8, 4]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[2, 0], [1, 1], [2, 1], [3, 1]] }, { t: "s", c: [[3, 0], [4, 0], [4, 1], [5, 1]] }, { t: "s", c: [[3, 2], [2, 3], [3, 3], [2, 4]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "z", c: [[7, 4], [7, 5], [8, 5], [8, 6]] }, { t: "j", c: [[6, 0], [7, 0], [7, 1], [7, 2]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 2], [5, 2], [4, 3], [4, 4]] }], then: ["tspin2"] }, { name: "Volcano DT \u305D\u306E2", en: "Volcano DT / Additional setups and continuations", ja: false, rows: [991, 959, 927, 959, 911, 719, 518], empty: [0, 64, 96, 64, 0, 0, 0], book: [{ t: "i", c: [[8, 1], [8, 2], [8, 3], [8, 4]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[2, 3], [3, 3], [2, 4], [3, 4]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "t", c: [[2, 0], [1, 1], [2, 1], [3, 1]] }, { t: "s", c: [[3, 0], [4, 0], [4, 1], [5, 1]] }, { t: "s", c: [[3, 2], [4, 2], [4, 3], [5, 3]] }, { t: "z", c: [[1, 2], [2, 2], [0, 3], [1, 3]] }, { t: "z", c: [[2, 5], [3, 5], [1, 6], [2, 6]] }, { t: "j", c: [[6, 0], [7, 0], [7, 1], [7, 2]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[7, 3], [7, 4], [6, 5], [7, 5]] }], then: ["tspin3", "tspin2"] }, { name: "WolfMoon Cannon", en: "WolfMoon Cannon / First Bag", ja: false, rows: [895, 831, 780, 776, 960], empty: [128, 192, 128, 0, 0], book: [{ t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "t", c: [[4, 0], [5, 0], [6, 0], [5, 1]] }, { t: "s", c: [[2, 0], [3, 0], [3, 1], [4, 1]] }, { t: "z", c: [[2, 1], [2, 2], [3, 2], [3, 3]] }, { t: "j", c: [[8, 3], [6, 4], [7, 4], [8, 4]] }, { t: "l", c: [[8, 0], [9, 0], [8, 1], [8, 2]] }], then: ["tspin2"] }, { name: "Yuchan Cannon", en: "Yuchan Cannon / Introduction", ja: false, rows: [1019, 1021, 1017, 1021, 1009, 499, 384, 128], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[7, 1], [8, 1], [7, 2], [8, 2]] }, { t: "o", c: [[5, 4], [6, 4], [5, 5], [6, 5]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [5, 2]] }, { t: "s", c: [[8, 3], [7, 4], [8, 4], [7, 5]] }, { t: "s", c: [[8, 5], [7, 6], [8, 6], [7, 7]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[6, 1], [6, 2], [6, 3], [7, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[4, 3], [5, 3], [4, 4], [4, 5]] }], then: ["tspin3", "tspin2"] }, { name: "TKI\u7A4D\u307F \u305D\u306E2", en: "C-Spin", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 563, 515, 6], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[4, 4], [5, 4], [4, 5], [5, 5]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [4, 1]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[0, 6], [1, 6], [1, 7], [2, 7]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "z", c: [[5, 2], [6, 2], [4, 3], [5, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "j", c: [[8, 3], [6, 4], [7, 4], [8, 4]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[7, 1], [7, 2], [6, 3], [7, 3]] }], then: ["tspin3", "tspin2"] }, { name: "Claw Machine \u5225", en: "Claw Machine", ja: false, rows: [895, 991, 927, 735, 543, 571, 513, 769, 256], empty: [0, 32, 96, 32, 0, 0, 0, 0, 0], book: [{ t: "i", c: [[3, 2], [3, 3], [3, 4], [3, 5]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[0, 3], [1, 3], [0, 4], [1, 4]] }, { t: "t", c: [[4, 0], [3, 1], [4, 1], [4, 2]] }, { t: "s", c: [[5, 0], [6, 0], [6, 1], [7, 1]] }, { t: "s", c: [[9, 6], [8, 7], [9, 7], [8, 8]] }, { t: "z", c: [[2, 0], [3, 0], [1, 1], [2, 1]] }, { t: "z", c: [[7, 2], [8, 2], [6, 3], [7, 3]] }, { t: "j", c: [[1, 2], [2, 2], [2, 3], [2, 4]] }, { t: "j", c: [[4, 3], [4, 4], [4, 5], [5, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[0, 5], [1, 5], [0, 6], [0, 7]] }], then: ["tspin2"] }, { name: "KSD \u5225", en: "KSD", ja: false, rows: [1019, 1011, 986, 66, 6], empty: [4, 12, 4, 0, 0], book: [{ t: "i", c: [[3, 0], [4, 0], [5, 0], [6, 0]] }, { t: "o", c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { t: "t", c: [[6, 1], [6, 2], [7, 2], [6, 3]] }, { t: "s", c: [[7, 1], [8, 1], [8, 2], [9, 2]] }, { t: "z", c: [[4, 1], [5, 1], [3, 2], [4, 2]] }, { t: "j", c: [[1, 2], [1, 3], [1, 4], [2, 4]] }, { t: "l", c: [[7, 0], [8, 0], [9, 0], [9, 1]] }], then: ["tspin2"] }, { name: "Lime Stacking \u5225", en: "Lime Stacking", ja: false, rows: [1019, 1021, 1017, 1021, 993, 899, 195, 3], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[8, 2], [8, 3], [8, 4], [8, 5]] }, { t: "i", c: [[9, 2], [9, 3], [9, 4], [9, 5]] }, { t: "o", c: [[8, 0], [9, 0], [8, 1], [9, 1]] }, { t: "o", c: [[0, 6], [1, 6], [0, 7], [1, 7]] }, { t: "t", c: [[5, 0], [4, 1], [5, 1], [6, 1]] }, { t: "s", c: [[5, 2], [6, 2], [6, 3], [7, 3]] }, { t: "s", c: [[4, 3], [5, 3], [5, 4], [6, 4]] }, { t: "z", c: [[3, 0], [4, 0], [2, 1], [3, 1]] }, { t: "z", c: [[3, 2], [4, 2], [2, 3], [3, 3]] }, { t: "j", c: [[6, 0], [7, 0], [7, 1], [7, 2]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[7, 4], [7, 5], [6, 6], [7, 6]] }], then: ["tspin3"] }, { name: "MKO\u7A4D\u307F", en: "MKO Stacking", ja: true, rows: [1015, 995, 1019, 1009, 963, 963], empty: [0, 0, 4, 14, 0, 0], book: [{ t: "i", c: [[9, 0], [9, 1], [9, 2], [9, 3]] }, { t: "i", c: [[6, 5], [7, 5], [8, 5], [9, 5]] }, { t: "o", c: [[7, 0], [8, 0], [7, 1], [8, 1]] }, { t: "o", c: [[0, 4], [1, 4], [0, 5], [1, 5]] }, { t: "s", c: [[1, 1], [0, 2], [1, 2], [0, 3]] }, { t: "s", c: [[3, 2], [4, 2], [4, 3], [5, 3]] }, { t: "z", c: [[5, 1], [5, 2], [6, 2], [6, 3]] }, { t: "j", c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { t: "j", c: [[8, 2], [8, 3], [8, 4], [9, 4]] }, { t: "l", c: [[4, 0], [5, 0], [6, 0], [6, 1]] }, { t: "l", c: [[7, 2], [7, 3], [6, 4], [7, 4]] }], then: ["tspin2"] }, { name: "SBSD \u5225", en: "SBSD", ja: false, rows: [895, 575, 959, 799, 63, 63], empty: [0, 0, 64, 224, 0, 0], book: [{ t: "i", c: [[0, 0], [0, 1], [0, 2], [0, 3]] }, { t: "i", c: [[0, 5], [1, 5], [2, 5], [3, 5]] }, { t: "o", c: [[1, 0], [2, 0], [1, 1], [2, 1]] }, { t: "o", c: [[4, 4], [5, 4], [4, 5], [5, 5]] }, { t: "s", c: [[7, 2], [8, 2], [8, 3], [9, 3]] }, { t: "z", c: [[5, 0], [6, 0], [4, 1], [5, 1]] }, { t: "z", c: [[4, 2], [5, 2], [3, 3], [4, 3]] }, { t: "j", c: [[8, 0], [9, 0], [9, 1], [9, 2]] }, { t: "j", c: [[2, 2], [2, 3], [2, 4], [3, 4]] }, { t: "l", c: [[3, 0], [4, 0], [3, 1], [3, 2]] }, { t: "l", c: [[1, 2], [1, 3], [0, 4], [1, 4]] }], then: ["tspin2"] }, { name: "\u6717\u6708\u7A4D\u307F", en: "Rogetsu Stacking", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 819], empty: [0, 2, 6, 2, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 1], [9, 2], [9, 3], [9, 4]] }, { t: "o", c: [[6, 2], [7, 2], [6, 3], [7, 3]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[7, 4], [8, 4], [8, 5], [9, 5]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[7, 1], [8, 1], [8, 2], [8, 3]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3", "tspin2"] }, { name: "\u6717\u6708\u7A4D\u307F \u305D\u306E2", en: "Rogetsu Stacking 2", ja: true, rows: [1019, 1021, 1017, 1021, 1009, 563, 512], empty: [0, 2, 6, 2, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 3], [9, 4], [9, 5], [9, 6]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "o", c: [[7, 3], [8, 3], [7, 4], [8, 4]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[7, 1], [6, 2], [7, 2], [6, 3]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3", "tspin2"] }, { name: "\u6717\u6708\u7A4D\u307F \u305D\u306E3", en: "Rogetsu Stacking 3", ja: true, rows: [1019, 1021, 1017, 1021, 753, 563, 512, 512], empty: [0, 2, 6, 2, 0, 0, 0, 0], book: [{ t: "i", c: [[6, 0], [7, 0], [8, 0], [9, 0]] }, { t: "i", c: [[9, 4], [9, 5], [9, 6], [9, 7]] }, { t: "o", c: [[8, 1], [9, 1], [8, 2], [9, 2]] }, { t: "t", c: [[3, 0], [2, 1], [3, 1], [3, 2]] }, { t: "s", c: [[4, 0], [5, 0], [5, 1], [6, 1]] }, { t: "s", c: [[7, 1], [6, 2], [7, 2], [6, 3]] }, { t: "z", c: [[4, 1], [4, 2], [5, 2], [5, 3]] }, { t: "z", c: [[5, 4], [6, 4], [4, 5], [5, 5]] }, { t: "j", c: [[0, 3], [0, 4], [0, 5], [1, 5]] }, { t: "j", c: [[7, 3], [8, 3], [9, 3], [7, 4]] }, { t: "l", c: [[0, 0], [1, 0], [0, 1], [0, 2]] }, { t: "l", c: [[2, 3], [3, 3], [4, 3], [4, 4]] }], then: ["tspin3"] }];

  // ../tetrio-hub/tools/butter/pc-solver.js
  var W = 10;
  var H = 40;
  var full = (1 << W) - 1;
  function clearRows(rows) {
    const out = rows.filter((m) => m !== full);
    while (out.length < H) out.push(0);
    return out;
  }
  function topOf(rows) {
    for (let y = H - 1; y >= 0; y--) if (rows[y]) return y + 1;
    return 0;
  }
  function cellCount(rows) {
    let n = 0;
    for (const m of rows) {
      let v = m;
      while (v) {
        n += v & 1;
        v >>= 1;
      }
    }
    return n;
  }
  function regionsOk(rows, h) {
    const seen = new Uint8Array(W * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
      if (rows[y] >> x & 1 || seen[y * W + x]) continue;
      let n = 0;
      const st = [y * W + x];
      seen[y * W + x] = 1;
      while (st.length) {
        const k = st.pop(), cx = k % W, cy = k / W | 0;
        n++;
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (nx < 0 || nx >= W || ny < 0 || ny >= h) continue;
          const kk = ny * W + nx;
          if (seen[kk] || rows[ny] >> nx & 1) continue;
          seen[kk] = 1;
          st.push(kk);
        }
      }
      if (n % 4) return false;
    }
    return true;
  }
  function solvePC(SP2, shapes2, boardRows, seq, hold, opts = {}) {
    const maxH = opts.maxH || 6, budget = opts.budget || 3e4, maxPieces = opts.maxPieces || 11;
    let rows = boardRows.slice(0, H);
    while (rows.length < H) rows.push(0);
    const top = topOf(rows), cells = cellCount(rows);
    const targets = [];
    for (let h = Math.max(1, top); h <= maxH; h++) if ((W * h - cells) % 4 === 0 && (W * h - cells) / 4 <= Math.min(maxPieces, seq.length + (hold ? 1 : 0))) targets.push(h);
    if (!targets.length) return null;
    let nodes = 0;
    const dead = /* @__PURE__ */ new Set();
    const placeAll = (rws, type, h) => {
      const tf = new Array(H);
      for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];
      const out = [];
      for (const p of SP2.placements(tf, type, 4, 19, 8)) {
        const cs = shapes2[type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]);
        if (cs.some(([, y]) => y >= h)) continue;
        out.push(cs);
      }
      return out;
    };
    const dfs = (rws, h, i, hd, path) => {
      if (++nodes > budget) return null;
      if (h === 0) return path;
      const k = rws.slice(0, h).join(",") + "|" + h + "|" + i + "|" + hd;
      if (dead.has(k)) return null;
      const opts2 = [];
      if (i < seq.length) opts2.push([seq[i], false, i + 1, hd]);
      if (hd && i < seq.length && hd !== seq[i]) opts2.push([hd, true, i + 1, seq[i]]);
      if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) opts2.push([seq[i + 1], true, i + 2, seq[i]]);
      for (const [t, usedHold, ni, nh] of opts2) {
        for (const cs of placeAll(rws, t, h)) {
          const nr = rws.slice();
          for (const [x, y] of cs) nr[y] |= 1 << x;
          let lines = 0;
          for (let y = 0; y < h; y++) if (nr[y] === full) lines++;
          const cr = lines ? clearRows(nr) : nr, nh2 = h - lines;
          if (!regionsOk(cr, nh2)) continue;
          const r = dfs(cr, nh2, ni, nh, path.concat([{ t, hold: usedHold, cells: cs }]));
          if (r) return r;
          if (nodes > budget) return null;
        }
      }
      dead.add(k);
      return null;
    };
    for (const target of targets) {
      if (nodes > budget) break;
      if (!regionsOk(rows, target)) continue;
      dead.clear();
      const r = dfs(rows, target, 0, hold || null, []);
      if (r) return r;
    }
    return null;
  }
  function plan40PC(SP2, shapes2, seq, hold, opts = {}) {
    const count = opts.count || 10, budget = opts.budget || 4e5, tail = opts.tail ?? 8;
    let nodes = 0;
    const pcache = /* @__PURE__ */ new Map();
    const placeAll = (rws, type, h) => {
      const key = type + "|" + rws.slice(0, h).join(",") + "|" + h;
      let out = pcache.get(key);
      if (out) return out;
      const tf = new Array(H);
      for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];
      out = [];
      for (const p of SP2.placements(tf, type, 4, 19, tail)) {
        const cs = shapes2[type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]);
        if (cs.some(([, y]) => y >= h)) continue;
        out.push(cs);
      }
      out.sort((a, b) => a.reduce((m, [, y]) => m + y, 0) - b.reduce((m, [, y]) => m + y, 0));
      if (pcache.size < 2e5) pcache.set(key, out);
      return out;
    };
    function* endsOf(i0, h0, cap2) {
      const seen = /* @__PURE__ */ new Set(), memo = /* @__PURE__ */ new Set();
      let local = 0;
      function* dfs(rws, h, i, hd, path) {
        if (++nodes > budget || ++local > cap2) return;
        if (h === 0) {
          const k2 = i + "|" + (hd || "");
          if (!seen.has(k2)) {
            seen.add(k2);
            yield { i, hold: hd, path };
          }
          return;
        }
        const k = rws.slice(0, h).join(",") + "|" + h + "|" + i + "|" + hd;
        if (memo.has(k)) return;
        memo.add(k);
        const opts2 = [];
        if (i < seq.length) opts2.push([seq[i], false, i + 1, hd]);
        if (hd && i < seq.length && hd !== seq[i]) opts2.push([hd, true, i + 1, seq[i]]);
        if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) opts2.push([seq[i + 1], true, i + 2, seq[i]]);
        for (const [t, usedHold, ni, nh] of opts2) {
          for (const cs of placeAll(rws, t, h)) {
            const nr = rws.slice();
            for (const [x, y] of cs) nr[y] |= 1 << x;
            let lines = 0;
            for (let y = 0; y < h; y++) if (nr[y] === full) lines++;
            const cr = lines ? clearRows(nr) : nr, nh2 = h - lines;
            if (!regionsOk(cr, nh2)) continue;
            yield* dfs(cr, nh2, ni, nh, path.concat([{ t, hold: usedHold, cells: cs }]));
            if (nodes > budget || local > cap2) return;
          }
        }
      }
      yield* dfs(new Array(H).fill(0), 4, i0, h0 || null, []);
    }
    const dead = /* @__PURE__ */ new Set();
    let best = [];
    const cap = opts.cap || 6e4;
    const chain = (k, i, hd, acc) => {
      if (acc.length > best.length) best = acc;
      if (k === count) return acc;
      const key = k + "|" + i + "|" + hd;
      if (dead.has(key)) return null;
      for (const e of endsOf(i, hd, cap)) {
        const r = chain(k + 1, e.i, e.hold, acc.concat([e]));
        if (r) return r;
        if (nodes > budget) return null;
      }
      dead.add(key);
      return null;
    };
    const full10 = chain(0, 0, hold || null, []);
    return { pcs: full10 || best, complete: !!full10, nodes };
  }

  // ../tetrio-hub/tools/butter/butter-wasm-bytes.js
  var BUTTER_WASM = "AGFzbQEAAAABgAESYAN/f38Bf2ACf38Bf2ACf38AYAF/AX9gA39/fwBgAX8AYAV/f39/fwBgAABgBn9/f39/fwBgBH9/f38Bf2AFf39/f38Bf2AEf39/fwBgB39/f39/f38AYAt/f39/f39/f39/fwBgBn9/f398fwF8YAN/f38BfGAAAX9gAXwBfANycQEDAgQFBAUFBQUCBgcCBAgJCgQECwcCBAgMCwQICggFBQUFBQUFBQUFBQkGBgwNAgQODwILAQYFAAMQEBAAAAcFCwQFBwAABAMFBQECAgIBBQkBCQcHCwcCAgIFBQUBAgIECwUCAAEAAQICAgICABERBAUBcAESEgUDAQAVBgkBfwFBgIDAAAsHgAITBm1lbW9yeQIAB2JpZ19wdHIAOQZpb19wdHIAOgdvdXRfcHRyADsKcGFyYW1zX3B0cgA8EHBsYWNlbWVudHNfYmVuY2gAPQ1wbGFjZW1lbnRzX2lvAD4Jc2V0X2NlbGxzAD8Kc2V0X2Nvcm5lcgBACXNldF9raWNrcwBBCXNldF9ydWxlcwBCEnNldF90ZW1wbGF0ZV9uYW1lcwBDDXNldF90ZW1wbGF0ZXMARAt0cGxfdGFyZ2V0cwBFCnRyZWVfYmVnaW4ARg10cmVlX2NoaWxkcmVuAEgOdHJlZV9kcm9wX2tlcHQASQl0cmVlX2tlZXAASgh0cmVlX3J1bgBLCRcBAEEBCxFST2NlZmdoaWprXV5fYFhZZArixwZxxQ4GBn8BfgZ/AX4BfwF+AkACQAJAAkAgACgCDCICIAFqIgEgAkkNAAJAAkAgASAAKAIEIgMgA0EBaiIEQQN2IgVBB2wgA0EISRsiBkEBdk0NAAJAAkACQAJAIAEgBkEBaiIHIAEgB0sbIgFBD0kNACABQf////8BSw0CQQFBICABQQN0QQduQX9qZ2t0IQEMAQtBBCABQQhxQQhqIAFBBEkbIQELIAGtQhh+IghCIIinDQUgCKciByABQQhqIglqIgUgB0kNBSAFQfj///8HSw0FIAUQgYCAgAAiCg0BQQggBRCCgICAAAALQZSgwIAAQTlBsKDAgAAQg4CAgAAACyAKIAdqIQUCQCAJRQ0AIAVB/wEgCfwLAAsgAUF/aiIKIAFBA3ZBB2wgAUEJSRshBiAAKAIAIQsCQCACRQ0AIAspAwBCf4VCgIGChIiQoMCAf4MhCCALIQdBACEBIAIhDANAAkAgCEIAUg0AA0AgAUEIaiEBIAdBCGoiBykDAEKAgYKEiJCgwIB/gyIIQoCBgoSIkKDAgH9RDQALIAhCgIGChIiQoMCAf4UhCAsCQCAFIAogC0EAIAh6p0EDdiABaiINa0EYbGoiCUFoaikDAEKVlYi58rawvtEAfkIFiSAJQXBqKQMAhUKVlYi58rawvtEAfqciDnEiCWopAABCgIGChIiQoMCAf4MiD0IAUg0AQQghEANAIAkgEGohCSAQQQhqIRAgBSAJIApxIglqKQAAQoCBgoSIkKDAgH+DIg9QDQALCyAIQn98IRECQCAFIA96p0EDdiAJaiAKcSIJaiwAAEEASA0AIAUpAwBCgIGChIiQoMCAf4N6p0EDdiEJCyARIAiDIQggBSAJaiAOQRl2Ig46AAAgBSAJQXhqIApxakEIaiAOOgAAIAUgCUFobGpBaGoiCSALIA1BaGxqQWhqIg0pABA3AxAgCSANKQAINwMIIAkgDSkAADcDACAMQX9qIgwNAAsLIAAgCjYCBCAAIAU2AgAgACAGIAJrNgIIIANFDQEgAyAEQRhsIgdqQQlqIgFFDQEgCyAHayIDQXxqKAIAIgdBeHEiBUEEQQggB0EDcSIHGyABakkNBAJAIAdFDQAgBSABQSdqSw0GCyADEISAgIAAQX8PCwJAIARFDQAgACgCACEHQQAhAQJAAkAgBSAEQQdxQQBHaiIFQQFGDQAgBUEBcSEKIAVB/v///wNxIQlBACEBA0AgByABaiIFIAUpAwAiCEJ/hUIHiEKBgoSIkKDAgAGDIAhC//79+/fv37//AIR8NwMAIAVBCGoiBSAFKQMAIghCf4VCB4hCgYKEiJCgwIABgyAIQv/+/fv379+//wCEfDcDACABQRBqIQEgCUF+aiIJDQALIApFDQELIAcgAWoiASABKQMAIghCf4VCB4hCgYKEiJCgwIABgyAIQv/+/fv379+//wCEfDcDAAsCQAJAIARBCEkNACAHIARqIAcpAAA3AAAMAQsgBEUNACAHQQhqIAcgBPwKAAALQQAhBQNAIAUiAUEBaiEFAkAgByABaiIKLQAAQYABRw0AIAcgBUFobGohBCAHQQAgAWtBGGxqIglBcGohDCAJQWhqIQ4CQANAIAMgDikDAEKVlYi58rawvtEAfkIFiSAMKQMAhUKVlYi58rawvtEAfqciC3EiCSENAkAgByAJaikAAEKAgYKEiJCgwIB/gyIIQgBSDQBBCCEQIAkhDQNAIA0gEGohDSAQQQhqIRAgByANIANxIg1qKQAAQoCBgoSIkKDAgH+DIghQDQALCwJAIAcgCHqnQQN2IA1qIANxIg1qLAAAQQBIDQAgBykDAEKAgYKEiJCgwIB/g3qnQQN2IQ0LAkAgDSAJayABIAlrcyADcUEISQ0AIAcgDWoiCS0AACEQIAkgC0EZdiILOgAAIAcgDUF4aiADcWpBCGogCzoAACAHIA1BaGxqIglBaGohDSAQQf8BRg0CIAQoAAAhCyAEIA0oAAA2AAAgDSALNgAAIAQoAAQhDSAEIAlBbGoiCygAADYABCALIA02AAAgBCgACCENIAQgCUFwaiILKAAANgAIIAsgDTYAACAEKAAMIQ0gBCAJQXRqIgsoAAA2AAwgCyANNgAAIAQoABAhDSAEIAlBeGoiCygAADYAECALIA02AAAgCUF8aiIJKAAAIQ0gCSAEKAAUNgAAIAQgDTYAFAwBCwsgCiALQRl2Igk6AAAgByABQXhqIANxakEIaiAJOgAADAELIApB/wE6AAAgByABQXhqIANxakEIakH/AToAACANIAQpABA3ABAgDSAEKQAINwAIIA0gBCkAADcAAAsgASADRw0ACwsgACAGIAJrNgIIC0F/DwtBlKDAgABBOUGwoMCAABCDgICAAAALQZSgwIAAQTlBsKDAgAAQg4CAgAAAC0GwocCAAEEuQeChwIAAEIWAgIAAAAtB8KHAgABBLkGgosCAABCFgICAAAAL1CgCCH8BfgJAAkACQAJAIABB9QFJDQBBACEBIABBUEEAKALA78CAAGtBd3FBfWoiAkFAIAJBQEkbTw0DIABBC2oiAUF4cSECQQAoApjvwIAAIgNFDQJBHyEEIABB9f//B08NASACQSYgAUEIdmciAGt2QQFxIABBAXRrQT5qIQQMAQsCQAJAAkACQAJAAkBBACgClO/AgAAiBUEQIABBC2pB+ANxIABBC0kbIgJBA3YiAXYiAEEDcUUNACAAQX9zQQFxIAFqIgZBA3QiAEGM7cCAAGoiAiAAQZTtwIAAaigCACIBKAIIIgdGDQEgByACNgIMIAIgBzYCCAwCCyACQQAoApzvwIAATQ0GAkAgAA0AQQAoApjvwIAAIgBFDQcgAGhBAnRB/OvAgABqKAIAIgcoAgRBeHEgAmshASAHIQUCQANAAkAgBygCECIADQAgBygCFCIARQ0CCyAAKAIEQXhxIAJrIgcgASAHIAFJIgcbIQEgACAFIAcbIQUgACEHDAALCyAFKAIYIQQCQAJAAkAgBSgCDCIAIAVHDQAgBUEUQRAgBSgCFCIAG2ooAgAiBw0BQQAhAAwCCyAFKAIIIgcgADYCDCAAIAc2AggMAQsgBUEUaiAFQRBqIAAbIQYDQCAGIQggByIAQRRqIABBEGogACgCFCIHGyEGIABBFEEQIAcbaigCACIHDQALIAhBADYCAAsgBEUNBQJAAkAgBSAFKAIcQQJ0QfzrwIAAaiIHKAIARg0AAkAgBCgCECAFRg0AIAQgADYCFCAADQIMCAsgBCAANgIQIAANAQwHCyAHIAA2AgAgAEUNBQsgACAENgIYAkAgBSgCECIHRQ0AIAAgBzYCECAHIAA2AhgLIAUoAhQiB0UNBSAAIAc2AhQgByAANgIYDAULAkACQCAAIAF0QQIgAXQiAEEAIABrcnFoIghBA3QiAUGM7cCAAGoiByABQZTtwIAAaigCACIAKAIIIgZGDQAgBiAHNgIMIAcgBjYCCAwBC0EAIAVBfiAId3E2ApTvwIAACyAAIAJBA3I2AgQgACABaiABIAJrIgc2AgAgACACaiIFIAdBAXI2AgRBACgCnO/AgAAiAkUNAkEAKAKk78CAACEBAkACQEEAKAKU78CAACIGQQEgAkEDdnQiCHENAEEAIAYgCHI2ApTvwIAAIAJBeHFBjO3AgABqIgIhBgwBCyACQXhxIgJBjO3AgABqIQYgAkGU7cCAAGooAgAhAgsgBiABNgIIIAIgATYCDCABIAY2AgwgASACNgIIDAILQQAgBUF+IAZ3cTYClO/AgAALIAEgAEEDcjYCBCABIABqIgAgACgCBEEBcjYCBCABQQhqDwtBACAFNgKk78CAAEEAIAc2ApzvwIAAIABBCGoPC0EAQQAoApjvwIAAQX4gBSgCHHdxNgKY78CAAAsCQAJAAkAgAUEQSQ0AIAUgAkEDcjYCBCAFIAJqIgcgAUEBcjYCBCAHIAFqIAE2AgBBACgCnO/AgAAiBkUNAUEAKAKk78CAACEAAkACQEEAKAKU78CAACIIQQEgBkEDdnQiBHENAEEAIAggBHI2ApTvwIAAIAZBeHFBjO3AgABqIgYhCAwBCyAGQXhxIgZBjO3AgABqIQggBkGU7cCAAGooAgAhBgsgCCAANgIIIAYgADYCDCAAIAg2AgwgACAGNgIIDAELIAUgASACaiIAQQNyNgIEIAUgAGoiACAAKAIEQQFyNgIEDAELQQAgBzYCpO/AgABBACABNgKc78CAAAsgBUEIaiIBRQ0BDAILQQAgAmshAQJAAkACQAJAIARBAnRB/OvAgABqKAIAIgUNAEEAIQdBACEADAELQQAhByACQQBBGSAEQQF2ayAEQR9GG3QhBkEAIQADQAJAIAUiBSgCBEF4cSIIIAJJDQAgCCACayIIIAFPDQAgBSEHIAghASAIDQBBACEBIAUhACAFIQcMAwsgBSgCFCIIIAAgCCAFIAZBHXZBBHFqKAIQIgVHGyAAIAgbIQAgBkEBdCEGIAUNAAsLAkAgACAHcg0AQQAhB0ECIAR0IgBBACAAa3IgA3EiAEUNAyAAaEECdEH868CAAGooAgAhAAsgAEUNAQsDQCAAKAIEQXhxIgYgAmsiBSABIAUgAUkbIQggBiACSSEGIAcgACAFIAFPGyEEAkAgACgCECIFDQAgACgCFCEFCyABIAggBhshASAHIAQgBhshByAFIQAgBQ0ACwsgB0UNAAJAQQAoApzvwIAAIgAgAkkNACABIAAgAmtPDQELIAcoAhghBAJAAkACQCAHKAIMIgAgB0cNACAHQRRBECAHKAIUIgAbaigCACIFDQFBACEADAILIAcoAggiBSAANgIMIAAgBTYCCAwBCyAHQRRqIAdBEGogABshBgNAIAYhCCAFIgBBFGogAEEQaiAAKAIUIgUbIQYgAEEUQRAgBRtqKAIAIgUNAAsgCEEANgIACwJAIARFDQACQAJAAkAgByAHKAIcQQJ0QfzrwIAAaiIFKAIARg0AAkAgBCgCECAHRg0AIAQgADYCFCAADQIMBAsgBCAANgIQIAANAQwDCyAFIAA2AgAgAEUNAQsgACAENgIYAkAgBygCECIFRQ0AIAAgBTYCECAFIAA2AhgLIAcoAhQiBUUNASAAIAU2AhQgBSAANgIYDAELQQBBACgCmO/AgABBfiAHKAIcd3E2ApjvwIAACwJAAkAgAUEQSQ0AIAcgAkEDcjYCBCAHIAJqIgAgAUEBcjYCBCAAIAFqIAE2AgACQCABQYACSQ0AIAAgARDsgICAAAwCCwJAAkBBACgClO/AgAAiBUEBIAFBA3Z0IgZxDQBBACAFIAZyNgKU78CAACABQfgBcUGM7cCAAGoiASEFDAELIAFB+AFxIgFBjO3AgABqIQUgAUGU7cCAAGooAgAhAQsgBSAANgIIIAEgADYCDCAAIAU2AgwgACABNgIIDAELIAcgASACaiIAQQNyNgIEIAcgAGoiACAAKAIEQQFyNgIECyAHQQhqIgENAQsCQAJAAkBBACgCnO/AgAAiACACTw0AAkBBACgCoO/AgAAiACACSw0AQQAhASACQQAoAsDvwIAAIgBqQS9qQQAgAGtxIgBFDQJBAC0A2O/TgAAhB0EAQQE6ANjv04AAQfDv04AAIQVBgIDUgABB8O/TgABNDQIgAEGAgNSAAEHw79OAAGtLDQIgB0H/AXENAkGAgNSAAEHw79OAAGshCAwDC0EAIAAgAmsiATYCoO/AgABBAEEAKAKo78CAACIAIAJqIgc2AqjvwIAAIAcgAUEBcjYCBCAAIAJBA3I2AgQgAEEIaiEBDAMLQQAoAqTvwIAAIQECQAJAIAAgAmsiB0EPSw0AQQBBADYCpO/AgABBAEEANgKc78CAACABIABBA3I2AgQgASAAaiIAIAAoAgRBAXI2AgQMAQtBACAHNgKc78CAAEEAIAEgAmoiBTYCpO/AgAAgBSAHQQFyNgIEIAEgAGogBzYCACABIAJBA3I2AgQLIAFBCGoPCyAAQRB2IABB//8DcUEAR2oiB0AAIgBBf0YNAUEAIQEgAEEQdCIFRQ0BIAdBEHQiAEFwaiAAIAVBACAAa0YbIQgLQQBBACgCrO/AgAAgCGoiADYCrO/AgABBAEEAKAKw78CAACIBIAAgASAASxs2ArDvwIAAAkACQAJAAkACQAJAAkACQAJAAkBBACgCqO/AgAAiAUUNAEH87MCAACEAA0AgBSAAKAIAIgcgACgCBCIGakYNAiAAKAIIIgANAAwDCwtBACgCuO/AgAAiAEUNBSAFIABJDQUMBwsgASAFTw0AIAcgAUsNACAAKAIMRQ0BC0EAQQAoArjvwIAAIgAgBSAAIAVJGzYCuO/AgAAgBSAIaiEHQfzswIAAIQACQAJAAkACQANAIAAoAgAiBiAHRg0BIAAoAggiAA0ADAILCyAAKAIMRQ0BC0H87MCAACEAA0ACQCAAKAIAIgcgAUsNACABIAcgACgCBGoiB0kNAwsgACgCCCEADAALCyAAIAU2AgAgACAAKAIEIAhqNgIEIAVBD2pBeHFBeGoiBSACQQNyNgIEIAZBD2pBeHFBeGoiByAFIAJqIgBrIQEgB0EAKAKo78CAAEYNAiAHQQAoAqTvwIAARg0DAkAgBygCBCICQQNxQQFHDQAgByACQXhxIgIQzICAgAAgAiABaiEBIAcgAmoiBygCBCECCyAHIAJBfnE2AgQgACABQQFyNgIEIAAgAWogATYCAAJAIAFBgAJJDQAgACABEOyAgIAADAYLAkACQEEAKAKU78CAACICQQEgAUEDdnQiB3ENAEEAIAIgB3I2ApTvwIAAIAFB+AFxQYztwIAAaiIBIQIMAQsgAUH4AXEiAUGM7cCAAGohAiABQZTtwIAAaigCACEBCyACIAA2AgggASAANgIMIAAgAjYCDCAAIAE2AggMBQtBACAFQQ9qQXhxIgBBeGoiBjYCqO/AgABBACAFIABrIAhBWGoiAGpBCGoiBDYCoO/AgAAgBiAEQQFyNgIEIAUgAGpBKDYCBEEAQYCAgAE2ArTvwIAAIAEgB0FgakF4cUF4aiIAIAAgAUEQakkbIgZBGzYCBEEAKQL87MCAACEJIAZBEGpBACkChO3AgAA3AgAgBkEIaiIAIAk3AgBBACAINgKA7cCAAEEAIAU2AvzswIAAQQAgADYChO3AgABBAEEANgKI7cCAACAGQRxqIQADQCAAQQc2AgAgAEEEaiIAIAdJDQALIAYgAUYNBiAGIAYoAgRBfnE2AgQgASAGIAFrIgBBAXI2AgQgBiAANgIAAkAgAEGAAkkNACABIAAQ7ICAgAAMBwsCQAJAQQAoApTvwIAAIgdBASAAQQN2dCIFcQ0AQQAgByAFcjYClO/AgAAgAEH4AXFBjO3AgABqIgAhBwwBCyAAQfgBcSIAQYztwIAAaiEHIABBlO3AgABqKAIAIQALIAcgATYCCCAAIAE2AgwgASAHNgIMIAEgADYCCAwGCyAAIAYgCGo2AgRBAEEAKAKo78CAACIAQQ9qQXhxIgFBeGoiBzYCqO/AgABBACAAIAFrQQAoAqDvwIAAIAhqIgFqQQhqIgU2AqDvwIAAIAcgBUEBcjYCBCAAIAFqQSg2AgRBAEGAgIABNgK078CAAAwFC0EAIAA2AqjvwIAAQQBBACgCoO/AgAAgAWoiATYCoO/AgAAgACABQQFyNgIEDAILQQAgADYCpO/AgABBAEEAKAKc78CAACABaiIBNgKc78CAACAAIAFBAXI2AgQgACABaiABNgIADAELQQAgBTYCuO/AgAAMAQsgBUEIag8LQQAgCDYCgO3AgABBACAFNgL87MCAAEEAQYztwIAANgKY7cCAAEEAQZTtwIAANgKg7cCAAEEAQYztwIAANgKU7cCAAEEAQZztwIAANgKo7cCAAEEAQZTtwIAANgKc7cCAAEEAQaTtwIAANgKw7cCAAEEAQZztwIAANgKk7cCAAEEAQaztwIAANgK47cCAAEEAQaTtwIAANgKs7cCAAEEAQbTtwIAANgLA7cCAAEEAQaztwIAANgK07cCAAEEAQbztwIAANgLI7cCAAEEAQbTtwIAANgK87cCAAEEAQcTtwIAANgLQ7cCAAEEAQbztwIAANgLE7cCAAEEAQQAoAsTvwIAAIgBBfyAAGzYCvO/AgABBAEEANgKI7cCAAEEAQcztwIAANgLY7cCAAEEAQcTtwIAANgLM7cCAAEEAQcztwIAANgLU7cCAAEEAQdTtwIAANgLg7cCAAEEAQdTtwIAANgLc7cCAAEEAQdztwIAANgLo7cCAAEEAQdztwIAANgLk7cCAAEEAQeTtwIAANgLw7cCAAEEAQeTtwIAANgLs7cCAAEEAQeztwIAANgL47cCAAEEAQeztwIAANgL07cCAAEEAQfTtwIAANgKA7sCAAEEAQfTtwIAANgL87cCAAEEAQfztwIAANgKI7sCAAEEAQYTuwIAANgKQ7sCAAEEAQfztwIAANgKE7sCAAEEAQYTuwIAANgKM7sCAAEEAQYzuwIAANgKY7sCAAEEAQZTuwIAANgKg7sCAAEEAQYzuwIAANgKU7sCAAEEAQZTuwIAANgKc7sCAAEEAQZzuwIAANgKo7sCAAEEAQZzuwIAANgKk7sCAAEEAQaTuwIAANgKw7sCAAEEAQaTuwIAANgKs7sCAAEEAQazuwIAANgK47sCAAEEAQazuwIAANgK07sCAAEEAQbTuwIAANgLA7sCAAEEAQbTuwIAANgK87sCAAEEAQbzuwIAANgLI7sCAAEEAQbzuwIAANgLE7sCAAEEAQcTuwIAANgLQ7sCAAEEAQcTuwIAANgLM7sCAAEEAQczuwIAANgLY7sCAAEEAQczuwIAANgLU7sCAAEEAQdTuwIAANgLg7sCAAEEAQdzuwIAANgLo7sCAAEEAQdTuwIAANgLc7sCAAEEAQeTuwIAANgLw7sCAAEEAQdzuwIAANgLk7sCAAEEAQezuwIAANgL47sCAAEEAQeTuwIAANgLs7sCAAEEAQfTuwIAANgKA78CAAEEAQezuwIAANgL07sCAAEEAQfzuwIAANgKI78CAAEEAQfTuwIAANgL87sCAAEEAQYTvwIAANgKQ78CAAEEAQfzuwIAANgKE78CAAEEAIAVBD2pBeHEiAEF4aiIBNgKo78CAAEEAQYTvwIAANgKM78CAAEEAIAUgAGsgCEFYaiIAakEIaiIHNgKg78CAACABIAdBAXI2AgQgBSAAakEoNgIEQQBBgICAATYCtO/AgAALQQAhAUEAKAKg78CAACIAIAJNDQBBACAAIAJrIgE2AqDvwIAAQQBBACgCqO/AgAAiACACaiIHNgKo78CAACAHIAFBAXI2AgQgACACQQNyNgIEIABBCGoPCyABCw0AIAEgABDOgICAAAALRwEBfyOAgICAAEEgayIDJICAgIAAIAMgATYCECADIAA2AgwgA0EBOwEcIAMgAjYCGCADIANBDGo2AhQgA0EUahDQgICAAAAL1wkBBX8gAEF4aiIBIABBfGooAgAiAkF4cSIAaiEDAkACQAJAIAJBAXENACACQQJxRQ0BIAEoAgAiAiAAaiEAAkAgASACayIBQQAoAqTvwIAARw0AIAMoAgRBA3FBA0cNAUEAIAA2ApzvwIAAIAMgAygCBEF+cTYCBCABIABBAXI2AgQgAyAANgIADwsgASACEMyAgIAACwJAAkACQAJAAkACQAJAAkACQCADKAIEIgJBAnENACADQQAoAqjvwIAARg0CIANBACgCpO/AgABGDQUgAyACQXhxIgIQzICAgAAgASACIABqIgBBAXI2AgQgASAAaiAANgIAIAFBACgCpO/AgABHDQFBACAANgKc78CAAA8LIAMgAkF+cTYCBCABIABBAXI2AgQgASAAaiAANgIACyAAQYACSQ0CQR8hAyAAQYCAgAhJDQEMBgtBACABNgKo78CAAEEAQQAoAqDvwIAAIABqIgA2AqDvwIAAIAEgAEEBcjYCBAJAIAFBACgCpO/AgABHDQBBAEEANgKc78CAAEEAQQA2AqTvwIAACyAAQQAoArTvwIAAIgRNDQZBUEEAKALA78CAACIBa0F3cUEDRg0GQQAoAqjvwIAAIgBFDQZBACECQQAoAqDvwIAAIgVBKUkNBCABRQ0DQfzswIAAIQEDQAJAIAEoAgAiAyAASw0AIAAgAyABKAIEakkNBgsgASgCCCEBDAALCyAAQSYgAEEIdmciA2t2QQFxIANBAXRyQT5zIQMMBAsCQAJAQQAoApTvwIAAIgNBASAAQQN2dCICcQ0AQQAgAyACcjYClO/AgAAgAEH4AXFBjO3AgABqIgAhAwwBCyAAQfgBcSIAQYztwIAAaiEDIABBlO3AgABqKAIAIQALIAMgATYCCCAAIAE2AgwgASADNgIMIAEgADYCCA8LQQAgATYCpO/AgABBAEEAKAKc78CAACAAaiIANgKc78CAACABIABBAXI2AgQgASAAaiAANgIADwsQ1YCAgAAACwJAQQAoAoTtwIAAIgFFDQBBACECA0AgAkEBaiECIAEoAggiAQ0ACwtBACACQQAoAsTvwIAAIgEgAiABSxtBfyABGzYCvO/AgAAgBSAETQ0BQQBBfzYCtO/AgAAPCyABQgA3AhAgASADNgIcIANBAnRB/OvAgABqIQICQAJAQQAoApjvwIAAQQEgA3QiBHENACACIAE2AgAgASACNgIYIAEgATYCDCABIAE2AghBAEEAKAKY78CAACAEcjYCmO/AgAAMAQsCQAJAAkAgAigCACIEKAIEQXhxIABHDQAgBCEDDAELIABBAEEZIANBAXZrIANBH0YbdCECA0AgBCACQR12QQRxaiIFKAIQIgNFDQIgAkEBdCECIAMhBCADKAIEQXhxIABHDQALCyADKAIIIgAgATYCDCADIAE2AgggAUEANgIYIAEgAzYCDCABIAA2AggMAQsgBUEQaiABNgIAIAEgBDYCGCABIAE2AgwgASABNgIIC0EAIQFBAEEAKAK878CAAEF/aiIANgK878CAACAARQ0BCw8LAkBBACgChO3AgAAiAEUNAEEAIQEDQCABQQFqIQEgACgCCCIADQALC0EAIAFBACgCxO/AgAAiACABIABLG0F/IAAbNgK878CAAAsVACAAIAFBAXRBAXIgAhCDgICAAAAL0QUBB38gACgCBCEBAkAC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CSAPQaCGwIAAEJKAgIAAAAsgCCASQZCGwIAAEJKAgIAAAAsgDyASQaCGwIAAEJKAgIAAAAtBoIfAgABBE0HwhcCAABCDgICAAAsACyARIAlBkIbAgAAQkoCAgAAACyAJIBJBkIbAgAAQkoCAgAAACyAJQQJJDQAgBigCACEBIAlBAXYhGQJAAkAgCUEPSw0AIAIgGUECdCILaiEMIAggC2ohCwJAIAlBB00NACAIIAIgASgCABCTgICAACALIAwgASgCABCTgICAAEEEIRoMAgsgAiAIKAIANgIAIAwgCygCADYCAEEBIRoMAQsgCCACIAlBAnRqIgsgASgCABCTgICAACAIQRBqIAtBEGogASgCABCTgICAAEEIIRogC0EIIAIgARCUgICAACAIIBlBAnQiDGoiDyALQSBqIhAgASgCABCTgICAACAPQRBqIAtBMGogASgCABCTgICAACAQQQggAiAMaiABEJSAgIAACwJAAkACQAJAIBogGU8NACAaQQJ0IRsgASgCACILKAIIIQ8gCygCBCERIBohEgNAIAIgEkECdCILaiIMIAggC2ooAgAiHDYCACAMQXxqKAIAIgsgD08NAiAcIA9PDQMCQCARIAtBqAJsaisDsAEgESAcQagCbGorA7ABIhNjRQ0AIBshDAJAA0AgAiAMaiIQIAs2AgACQCAMQQRHDQAgAiELDAILIBBBeGooAgAiCyAPTw0HIAxBfGohDCARIAtBqAJsaisDsAEgE2MNAAsgAiAMaiELCyALIBw2AgALIBtBBGohGyASQQFqIhIgGUcNAAsLAkAgGiAJIBlrIgBPDQAgAiAZQQJ0IgtqIRIgCCALaiEZIBpBAnQhGyABKAIAIgsoAgghDyALKAIEIREDQCASIBpBAnQiC2oiDCAZIAtqKAIAIhw2AgAgDEF8aigCACILIA9PDQIgHCAPTw0DAkAgESALQagCbGorA7ABIBEgHEGoAmxqKwOwASITY0UNACAbIQwCQANAIBIgDGoiECALNgIAAkAgDEEERw0AIBIhCwwCCyAQQXhqKAIAIgsgD08NByAMQXxqIQwgESALQagCbGorA7ABIBNjDQALIBIgDGohCwsgCyAcNgIACyAbQQRqIRsgGkEBaiIaIABHDQALCyACIAkgCCABEJSAgIAADAMLIAsgD0GQhsCAABCSgICAAAAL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C0EEQYDYARCNgICAAAALQQRBgNgBEI2AgIAAAAtBBEGAKBCNgICAAAALgAEBA38jgICAgABBEGsiASSAgICAACABQQRqIAAoAgAiAiAAKAIEIAJBAXQiAkEEIAJBBEsbIgJBCEHQABCcgICAAAJAIAEoAgRBAUcNACABKAIIIAEoAgwQjYCAgAAACyABKAIIIQMgACACNgIAIAAgAzYCBCABQRBqJICAgIAAC4ABAQN/I4CAgIAAQRBrIgEkgICAgAAgAUEEaiAAKAIAIgIgACgCBCACQQF0IgJBBCACQQRLGyICQQhBqAIQnICAgAACQCABKAIEQQFHDQAgASgCCCABKAIMEI2AgIAAAAsgASgCCCEDIAAgAjYCACAAIAM2AgQgAUEQaiSAgICAAAt/AQN/I4CAgIAAQRBrIgEkgICAgAAgAUEEaiAAKAIAIgIgACgCBCACQQF0IgJBBCACQQRLGyICQQRBGBCcgICAAAJAIAEoAgRBAUcNACABKAIIIAEoAgwQjYCAgAAACyABKAIIIQMgACACNgIAIAAgAzYCBCABQRBqJICAgIAAC38BA38jgICAgABBEGsiASSAgICAACABQQRqIAAoAgAiAiAAKAIEIAJBAXQiAkEEIAJBBEsbIgJBBEEgEJyAgIAAAkAgASgCBEEBRw0AIAEoAgggASgCDBCNgICAAAALIAEoAgghAyAAIAI2AgAgACADNgIEIAFBEGokgICAgAALfwEDfyOAgICAAEEQayIBJICAgIAAIAFBBGogACgCACICIAAoAgQgAkEBdCICQQQgAkEESxsiAkEEQRQQnICAgAACQCABKAIEQQFHDQAgASgCCCABKAIMEI2AgIAAAAsgASgCCCEDIAAgAjYCACAAIAM2AgQgAUEQaiSAgICAAAt/AQN/I4CAgIAAQRBrIgEkgICAgAAgAUEEaiAAKAIAIgIgACgCBCACQQF0IgJBBCACQQRLGyICQQRBCBCcgICAAAJAIAEoAgRBAUcNACABKAIIIAEoAgwQjYCAgAAACyABKAIIIQMgACACNgIAIAAgAzYCBCABQRBqJICAgIAAC38BA38jgICAgABBEGsiASSAgICAACABQQRqIAAoAgAiAiAAKAIEIAJBAXQiAkEEIAJBBEsbIgJBCEEYEJyAgIAAAkAgASgCBEEBRw0AIAEoAgggASgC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C0HwA2pBAEGgAfwLAEEoIBprIQVBfiAQd0H/B3EhEQJAAkACQCAaQShGDQAgGkEoIBpBKEkbQVhqIRAgC0GwAmogGkECdGohEiALQfADaiECIBohBwNAIBBFDQMgAiASKAIANgIAIBJBBGohEiAQQQFqIRAgAkEEaiECIAdBAWoiB0EoRw0ACwJAIBpBB3EiAkUNACAaQVhqIRIgC0HwA2ogGkECdGtBoAFqIRADQCAQIBE2AgAgEkF/aiESIBBBBGohECACQX9qIgINAAtBACASayEFCyAaQQhJDQELIAVBWGohEiALQfADaiAFQQJ0aiEQA0AgECARNgIAIBBBHGogETYCACAQQRhqIBE2AgAgEEEUaiARNgIAIBBBEGogETYCACAQQQxqIBE2AgAgEEEIaiARNgIAIBBBBGogETYCACAQQSBqIRAgEkEIaiISDQALCyAWQQFqIRYgC0GwAmogC0HwA2pBoAH8CgAAIBUgGmohFSAPIBq4oSEPDAELIAdBKEGojcCAABCSgICAAAALQQAhAkEAIREMAwtBACEaIAZBBEcNAQtBASEaIBJBAWohEgsCQAJAIAsoArACIAsoArQCciALKAK4AnIgCygCvAJyIAsoAsACciALKALEAnIgCygCyAJyIAsoAswCciALKALQAnIgCygC1AJyIAsoAtgCciALKALcAnIgCygC4AJyIAsoAuQCciALKALoAnIgCygC7AJyIAsoAvACciALKAL0AnIgCygC+AJyIAsoAvwCciALKAKAA3IgCygChANyIAsoAogDciALKAKMA3IgCygCkANyIAsoApQDciALKAKYA3IgCygCnANyIAsoAqADciALKAKkA3IgCygCqANyIAsoAqwDciALKAKwA3IgCygCtANyIAsoArgDciALKAK8A3IgCygCwANyIAsoAsQDciALKALIA3IgCygCzANyIhtFDQAgEiEUDAELIBdBACsD6KbAgACgIRdBACsD8KbAgAAgEreg/AIhFAsCQAJAAkACQAJAAkACQEEAKwP4psCAACIYRAAAAAAAAAAAZCAYRAAAAAAAAAAAY3JBAUYNACAOIBdBACsD4KTAgACioCEOAkAgEUEBSg0AIAZBA0sNACATRQ0CCyARQQFKDQQgAw0EIBNBAUcNBEEAKwO4p8CAACEYDAULIAwoAvABIRICQAJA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CgAAIABBATYCACAAIARBAyAEQQNIGzYCBAwBCyAEQShB+IzAgAAQkoCAgAAACyADQeACaiSAgICAAAuKHgUBfwJ8AX8EfBR/I4CAgIAAQfACayIGJICAgIAAIAYgAEGgAfwKAABEAAAAAAAAAAAhB0QAAAAAAAAAACEIAkAgAUEASiIJRQ0AQQArA4ikwIAAQQArA5CkwIAAIAG4IgogCkEAKwOYpMCAACIIIAggCGIbIgggCiAIYxuioEQAAAAAAAAAAKAhCEEAKwOgpMCAACILRAAAAAAAAAAAZCALRAAAAAAAAAAAY3JBAUcNAEEAKwOopMCAACILRAAAAAAAAAAAZCALRAAAAAAAAAAAY3JBAUcNAEEAKwOwpMCAACIMIApjRQ0ARAAAAAAAAAAAIQ1BACsDwKTAgABBACsDuKTAgAAiC0QAAAAAZc3NQSALRAAAAAAAAAAAZCALRAAAAAAAAAAAY3IbIgsgCiAKIApiGyIKIAogCyALIAtiGyILIAogC2MbIAyhoCEKAkBBACsDyKTAgAAiC0QAAAAAAAAAAGQgC0QAAAAAAAAAAGNyQQFHDQAgBkGgAWogABCvgICAACAGKAKgASIBIAYoAqQBIg4gASAOShsiASAGKAKoASIOIAEgDkobIgEgBigCrAEiDiABIA5KGyIBIAYoArABIg4gASAOShsiASAGKAK0ASIOIAEgDkobIgEgBigCuAEiDiABIA5KGyIBIAYoArwBIg4gASAOShsiASAGKALAASIOIAEgDkobIgEgBigCxAEiDiABIA5KGyIBQQAgAUEAShu4IQ0LIApBACsD0KTAgABmDQACQEEAKwPIpMCAACILRAAAAAAAAAAAZCALRAAAAAAAAAAAY3JBAUcNACAEIA2gQQArA9ikwIAAZg0BCyAIIApBACsDqKTAgABBACsD4KTAgACioqAhCAsgBkGgAWogABCvgICAACAEIAYoAqABIgAgBigCpAEiASAAIAFKGyIAIAYoAqgBIgEgACABShsiACAGKAKsASIBIAAgAUobIgAgBigCsAEiASAAIAFKGyIAIAYoArQBIgEgACABShsiACAGKAK4ASIBIAAgAUobIgAgBigCvAEiASAAIAFKGyIAIAYoAsABIgEgACABShsiACAGKALEASIBIAAgAUobIgBBACAAQQBKG7igIQoCQCAJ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QQAhEwNAQScgEiICayEAAkACQCACQShGDQAgAkEBaiESIAYgAEECdGooAgAhD0EAIQkDQCARIAlBAnRqIQBBACEBAkACQAJAA0AgDiABaiEQIA8gCSABaiIDdkEBcQ0CIAIgAEF4aigCAE4NAiADQQFqIRsCQAJAIANBAU0NAAJAIABBdGooAgAgAk4NACAAQXBqKAIAIAJMDQQLIANBCE8NAQsgAEF8aigCACACTg0AIAAoAgAgAkwNAgsgAEEEaiEAIAkgAUEBaiIBakEKRw0ACyAOIAlrQQpqIQ4MBQsgE0EBaiETIBAhDiAbIQkMAQsgCSABaiIDQQFqIQkgECEOCyADQQlPDQIMAAsLIABBKEH4jcCAABCSgICAAAALIBwgEkcNAAsgE7chCiAOtyEECyAHIAsgGSAZQR91IgBzIABrt6IgCCAUIBRBH3UiAHMgAGu3oqCgIQcgBkG4AWohD0EAIRBBACEAQQAhAQNAAkAgBkGgAWogEEECdGooAgAiA0F9aiIJQQBIDQBBKiADayICQSdLDQMgACAAQQJqIAYgAkECdGooAgBBASAQdCIOcSICGyEAIAEgAUEEaiACGyEBIAlFDQBBKyADayICQSdLDQMgACAAQQNqIAYgAkECdGooAgAgDnEiAhshACABIAFBCWogAhshASADQXxqQQFIDQBBLCADayICQSdLDQMgACAAQQRqIAYgAkECdGooAgAgDnEiAhshACABIAFBEGogAhshASADQXtqQQFIDQBBLSADayICQSdLDQMgACAAQQVqIAYgAkECdGooAgAgDnEiAhshACABIAFBGWogAhshASADQXpqIgJBAUgNACAPIANBAnRrIQMDQCAAIABBBmogAygCACAOcSIJGyEAIAEgAUEkaiAJGyEBIANBBGohAyACQX9qIgJBAEoNAAsLIBBBAWoiEEEKRw0ACyAHQQArA9CmwIAAIAG3okEAKwPIpsCAACAAt6JBACsDuKbAgAAgCqJBACsDqKbAgAAgBKJBACsDsKbAgAAgBKIgBKKgoEEAKwPApsCAACAKoiAKoqCgoKAhB0QAAAAAAAAAACEEQQArA9imwIAAIgpEAAAAAAAAAABkIApEAAAAAAAAAABjckEBRw0EIAUgHUF/aiIQTg0DQQAhDwJAA0BBJyAFayIAQSdLDQECQEEmIAVrIgFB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IAZBoAH8CgAAAkAgAigCCCITIAIoAgBHDQAgAhChgICAAAsgAigCBCATQagCbGoiASADQTBqQaAB/AoAACABIAc5A7ABIAEgCDkDqAEgASAMOQOgASABIBk6AKICIAEgFjoAoQIgASAJOgCgAiABIBQ3A5gCIAFBfzYClAIgASASNwKMAiABQX82AogCIAEgFzYChAIgASAENgKAAiABIAo2AvwBIAEgCzYC+AEgASANNgL0ASABIA42AvABIAEgDzYC7AEgASAQNgLoASABIAMpAxg3A7gBIAEgAykDIDcDwAEgASADKQMoNwPIASABIAMpAwA3A9ABIAEgAykDCDcD2AEgASADKQMQNwPgASACIBNBAWo2AggCQCARQX9GDQAgEkIeiKciBEF8cSIBQf3///8HTw0FIARBAnYhF0EEIRlBACEEQQAhGAJAIBKnIhYgAWogFkYNACAXIRggARCBgICAACIZRQ0HCwJAIAFFDQBBACAXayEGIBkhASAWIQQDQCABIAAgBCgCACACELiAgIAANgIAIAFBBGohASAEQQRqIQQgBkEBaiIGDQALIBchBAsgEyACKAIIIgFPDQsCQCACKAIEIBNBqAJsaiIBKAKIAiIGQQFIDQAgAUGMAmooAgAiG0F8aigCACIXQXhxIhpBBEEIIBdBA3EiFxsgBkECdCIGakkNCAJAIBdFDQAgGiAGQSdqSw0KCyAbEISAgIAACyABIAQ2ApACIAEgGTYCjAIgASAYNgKIAiARRQ0AIBZBfGooAgAiAUF4cSIEQQRBCCABQQNxIgEbIBFBAnQiBmpJDQkCQCABRQ0AIAQgBkEnaksNCwsgFhCEgICAAAsCQAJAIAVBf0YNAEEEIRsgFEIgiCISpyIGQQR0IgFB/f///wdPDQZBACEaQQAhEQJAIBSnIhggAWogGEYNACAGIREgARCBgICAACIbRQ0OCwJAIBJQIgoNAEEAIRoDQCAYIBpBBHQiCWoiASgCDCIXQYCAgIACTw0IIAEoAgAhCwJAAkAgFw0AQQAhBEEEIRYMAQsgASgCCCEZIBdBAnQiARCBgICAACIWRQ0RQQAhASAXIQQDQCAWIAFqIAAgGSABaigCACACELiAgIAANgIAIAFBBGohASAEQX9qIgQNAAsgFyEECyAbIAlqIgEgFzYCDCABIBY2AgggASAENgIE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8P9vIQADQCAAQejv04AAaiAEIABqQZCAEGoiAigCADYCACAAQRRqIgFFDQQgAEHs79OAAGogAkEEaigCADYCACAAQfDv04AAaiACQQhqKAIANgIAIABB9O/TgABqIAJBDGooAgA2AgAgAEH479OAAGogAkEQai0AADYCACABIQAgAkEUaiAGRw0ACwsgA0GAAmokgICAgAAgBQ8LQeiWwIAAELeAgIAAAAtBACAAQcAAQYiXwIAAEJqAgIAAAAtBgIAEQYCABEH4lsCAABCSgICAAAALoQoCFX8BfiOAgICAAEEgayIAJICAgIAAIABBCGohASAAQRBqIQJBACEDQQAhBANAIAQiBUEBaiEEIAVBsAFsQZzhwIAAaiEGIAVBB3RBnNnAgABqIQdBACEIAkACQANAIAghCQJAIANBgIAESQ0AIAMhCgwCCwJAAkACQCADQf//A0YNACAHIAlBBXRqIgUgA0ECdCILKALc78OAACIMNgIEIAUgCygC2O/DgAAiCzYCAEGAgAQhCiADQf3/A0sNBCADQQJqIg1B//8DRg0AIAUgDUECdCINKALc78OAACIINgIMIAUgDSgC2O/DgAAiDTYCCCADQfv/A0sNBCADQQRqIg5B//8DRg0AIAUgDkECdCIOKALc78OAACIPNgIUIAUgDigC2O/DgAAiDjYCECADQfn/A0sNBCADQQZqIgpB//8DRg0AIAUgCkECdCIKKALc78OAACIQNgIcIAUgCigC2O/DgAAiCjYCGCABQgA3AhAgAUIANwIIIAFCADcCACAAQQEgC0EDanQiBTYCBCALIA0gCyANShshESALIA0gCyANSBshEkEBIA1BA2p0IQsgACAMNgIAIAwgCEcNASAAIAsgBXIiBTYCBEEBIQ1BACELQQAhEyABIRQMAgtBgIAEQYCABEGol8CAABCSgICAAAALIAAgCzYCDCAAIAg2AghBAiENIAghEyACIRQLIBEgDiARIA5KGyERIBIgDiASIA5IGyESQQEgDkEDanQhDgJAAkACQAJAIAwgD0cNACAAIA4gBXIiBTYCBCAMIAhGDQMgEyAMRg0BDAMLIAwgCEYNASATIA9HDQELIAAgDiALcjYCDAwBCyAUIA42AgQgFCAPNgIAIA1BAWohDQsgESAKIBEgCkobIQsgEiAKIBIgCkgbIQ5BASAKQQNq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cUEBdiEICyAAQf///wBxIQcgASgCBCEGIAEoAgAhBQNAIANB//8DcSAIQf//A3FPDQJBASEAIANBAWohAyAFIAcgBigCEBGBgICAAICAgIAARQ0ADAULCyABIAEpAggiDadBgICA/3lxQbCAgIACcjYCCEEBIQAgASgCACIFIAEoAgQiBiAEIAkQ04CAgAANA0EAIQMgCCAHa0H//wNxIQcDQCADQf//A3EgB08NAkEBIQAgA0EBaiEDIAVBMCAGKAIQEYGAgIAAgICAgABFDQAMBAsLQQEhACAFIAYgBCAJENOAgIAADQIgBSAKIAsgBigCDBGAgICAAICAgIAADQIgDCAIa0H//wNxIQhBACEDA0ACQCADQf//A3EgCEkNAEEAIQAMBAtBASEAIANBAWohAyAFIAcgBigCEBGBgICAAICAgIAARQ0ADAMLC0EBIQAgBSAKIAsgBigCDBGAgICAAICAgIAADQEgASANNwIIQQAhAAwBC0EBIQAgASgCACIDIAEoAgQiBSAEIAkQ04CAgAANACADIAogCyAFKAIMEYCAgIAAgICAgAAhAAsgAkEQaiSAgICAACAAC0YAAkAgAkF/Rg0AIAAgAiABKAIQEYGAgIAAgICAgABFDQBBAQ8LAkAgAw0AQQAPCyAAIANBACABKAIMEYCAgIAAgICAgAALUgEBfyOAgICAAEEQayIAJICAgIAAIABBHDYCBCAAQcCiwIAANgIAIABBgoCAgACtQiCGIACthDcDCEHlgcCAACAAQQhqQdyiwIAAEIOAgIAAAAsXAEGfn8CAAEEzQbCiwIAAEIOAgIAAAAvJAQECfyOAgICAAEEQayIEJICAgIAAQQBBACgC6O/TgAAiBUEBajYC6O/TgAACQCAFQQBIDQACQAJAQQAtAODv04AADQBBAEEBOgDg79OAAEEAQQAoAtzv04AAQQFqNgLc79OAAEEAKALk79OAACIFQX9MDQIgBUEBaiIBIAVODQEQ1ICAgAAACyAEQQhqIAAgASgCGBGCgICAAICAgIAADAELQQAgAUF/ajYC5O/TgABBAEEAOgDg79OAACACRQ0AENeAgIAAAAsACwMAAAsJACAAQQA2AgALHgAgAEEAKQKYocCAADcCCCAAQQApApChwIAANwIACw4AQQBBAToA7O/TgAAACwsAIAAQ3ICAgAAAC4wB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P6JE3gPLlmRGxz+gokRZkyKUJEnSP6CiRJNVVVVVVeU/oKKgoKKgIAahoKALCgAgABDvgICAAAsL228CAEGAgMAAC4gk//////////8AABAAAAAAAAAAAAAAAAAAFnNsaWNlIGluZGV4IHN0YXJ0cyBhdCDADSBidXQgZW5kcyBhdCDAACBpbmRleCBvdXQgb2YgYm91bmRzOiB0aGUgbGVuIGlzIMASIGJ1dCB0aGUgaW5kZXggaXMgwAAScmFuZ2Ugc3RhcnQgaW5kZXggwCIgb3V0IG9mIHJhbmdlIGZvciBzbGljZSBvZiBsZW5ndGggwAAQcmFuZ2UgZW5kIGluZGV4IMAiIG91dCBvZiByYW5nZSBmb3Igc2xpY2Ugb2YgbGVuZ3RoIMAAL2NhcmdvL3JlZ2lzdHJ5LzI1Y2RkNTdmYWU5ZjA0NjIvaGFzaGJyb3duLTAuMTcuMS9zcmMvcmF3LnJzAC9ydXN0Yy8yMGRkZDAxNzE2YTg3YzBmY2YwNmFlNDc1MmQ4NWE0YWJjMTViY2RmL2xpYnJhcnkvY29yZS9zcmMvc2xpY2Uvc29ydC9zaGFyZWQvc21hbGxzb3J0LnJzAC9ydXN0Yy8yMGRkZDAxNzE2YTg3YzBmY2YwNmFlNDc1MmQ4NWE0YWJjMTViY2RmL2xpYnJhcnkvY29yZS9zcmMvc2xpY2Uvc29ydC9zdGFibGUvcXVpY2tzb3J0LnJzAC9ydXN0Yy8yMGRkZDAxNzE2YTg3YzBmY2YwNmFlNDc1MmQ4NWE0YWJjMTViY2RmL2xpYnJhcnkvc3RkL3NyYy9zeXMvc3luYy9yd2xvY2svbm9fdGhyZWFkcy5ycwBzcmMvdHJlZS5ycwBzcmMvcGxhY2UucnMAL3J1c3RjLzIwZGRkMDE3MTZhODdjMGZjZjA2YWU0NzUyZDg1YTRhYmMxNWJjZGYvbGlicmFyeS9hbGxvYy9zcmMvcmF3X3ZlYy9tb2QucnMAL2NhcmdvL3JlZ2lzdHJ5LzI1Y2RkNTdmYWU5ZjA0NjIvZGxtYWxsb2MtMC4yLjE0L3NyYy9kbG1hbGxvYy5ycwAAAACEARAAXwAAAE0AAAAfAAAAhAEQAF8AAABHAAAAFwAAAEICEAALAAAAfgIAACsAAABCAhAACwAAAH4CAABEAAAAQgIQAAsAAACHAwAANwAAAEICEAALAAAAdgEAAHMAAABCAhAACwAAAHYBAABYAAAAQgIQAAsAAACLAQAAKAAAAEICEAALAAAAiwEAAJAAAABOAhAADAAAANAAAAARAAAATgIQAAwAAADTAAAAGgAAAG1pZCA+IGxlbgAAAEICEAALAAAAaAIAABwAAABCAhAACwAAAG4CAAAiAAAAQgIQAAsAAABxAgAAHwAAAEICEAALAAAA4gEAAB8AAABCAhAACwAAAOUBAAAxAAAAQgIQAAsAAAA1AAAANQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8D8AAAAAAADwPwAAAAAAAABAAAAAAAAAAEAAAAAAAAAIQAAAAAAAAAhAAAAAAAAAEEAAAAAAAAAQQAAAAAAAABBAAAAAAAAAFEBCAhAACwAAAP0BAAApAAAAdHN6bGppbwBCAhAACwAAAEYCAABmAAAAQgIQAAsAAACTAgAAHAAAAEICEAALAAAAlgIAAEsAAABCAhAACwAAAJkCAABMAAAAQgIQAAsAAACCAgAAHAAAAEICEAALAAAAjgIAABMAAABCAhAACwAAAI8CAAATAAAAQgIQAAsAAACHAgAAFwAAAEICEAALAAAAqgIAACYAAABCAhAACwAAALYCAABEAAAAQgIQAAsAAAC2AgAATAAAAEICEAALAAAArgIAABwAAABCAhAACwAAAK8CAAAlAAAAQgIQAAsAAACvAgAAQwAAAEICEAALAAAArwIAAEsAAABCAhAACwAAALECAABAAAAAQgIQAAsAAACxAgAASAAAAEICEAALAAAAsQIAAE4AAABCAhAACwAAALkCAAAaAAAAQgIQAAsAAAC8AgAAGwAAAEICEAALAAAAywIAABwAAABCAhAACwAAAL8CAABCAAAAQgIQAAsAAADGAgAAdAAAAEICEAALAAAAxAIAAB8AAABCAhAACwAAAMgCAAAyAAAAAAAAAAAAAAD/////AAAAAAEAAAAAAAAAAAAAAP////8AAAAAAAAAAAAAAAABAAAAAAAAAP////8BAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAA//////////8AAAAAQgIQAAsAAADDAAAANwAAAEICEAALAAAASQAAADkAAABCAhAACwAAAMIBAABwAAAAQgIQAAsAAAAbAQAAIgAAAEICEAALAAAAQQEAAB0AAABCAhAACwAAAGgBAAAVAAAAQgIQAAsAAABoAQAAOQAAAEICEAALAAAAYAEAAB0AAABCAhAACwAAAFYBAAARAAAAQgIQAAsAAABIAQAAIQAAAEICEAALAAAAkQEAABEAAABCAhAACwAAAJUBAAAWAAAAQgIQAAsAAACaAQAAHQAAAEICEAALAAAAoAEAADQAAABCAhAACwAAAKABAACdAAAAQgIQAAsAAAB5AQAAKQAAAEICEAALAAAA9wAAABsAAABCAhAACwAAAPgAAABDAAAAQgIQAAsAAAABAQAALwAAAEICEAALAAAAAQEAACUAAABCAhAACwAAAAABAABpAAAAQgIQAAsAAAB1AAAAIwAAAEICEAALAAAAeAAAABcAAABCAhAACwAAAN0CAAAfAAAAQgIQAAsAAADiAgAAFwAAAEICEAALAAAA6AIAABIAAABCAhAACwAAAOoCAAAfAAAAQgIQAAsAAADrAgAAHwAAAEICEAALAAAA7AIAACMAAABCAhAACwAAAOwCAAB4AAAAQgIQAAsAAADtAgAAIwAAAEICEAALAAAA7QIAAHkAAABCAhAACwAAAO4CAAARAAAAQgIQAAsAAADuAgAAfQAAAEICEAALAAAAfwAAABMAAABCAhAACwAAAIIAAAAbAAAAQgIQAAsAAADSAgAAFAAAAEICEAALAAAA1QIAAGQAAABCAhAACwAAANYCAACXAAAAQgIQAAsAAABnAAAAdwAAAEICEAALAAAAswEAACkAAABCAhAACwAAALYBAAAzAAAATgIQAAwAAAC6AAAAEwAAAE4CEAAMAAAA6wAAAAkAAABOAhAADAAAAOsAAAAfAAAATgIQAAwAAADrAAAANQAAAE4CEAAMAAAA7AAAADUAAABOAhAADAAAAAgBAAAWAAAATgIQAAwAAAAXAQAAKwAAAE4CEAAMAAAAFwEAADQAAABOAhAADAAAABcBAAA9AAAATgIQAAwAAAAfAQAAJQAAAE4CEAAMAAAAJwEAAC8AAABOAhAADAAAACwBAAAtAAAATgIQAAwAAAAkAQAAJQAAAE4CEAAMAAAAMgEAABUAAABOAhAADAAAADQBAAAXAAAATgIQAAwAAAAKAQAAGwAAAE4CEAAMAAAACgEAACQAAABOAhAADAAAAAsBAAAWAAAATgIQAAwAAAAMAQAAGQAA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AAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAAAPh/AAAAAAAA+H8AAAAAAAD4fwAAAAAEAAAAAAAAAP////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAAAAEAAP////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQD/DwAAALFJBG5hbWUAERBidXR0ZXJfY29yZS53YXNtAe9IcQDMAV9SSU52TXM2X050Q3MxTzlUOTRQdlNnUV85aGFzaGJyb3duM3Jhd0lOdEI2XzhSYXdUYWJsZVRUeHlFZEVFMTRyZXNlcnZlX3JlaGFzaE5DSU52TnRCOF8zbWFwMTFtYWtlX2hhc2hlckJRX2RJTnROdENzem1aenJrQTZEQ180Y29yZTRoYXNoMThCdWlsZEhhc2hlckRlZmF1bHROdE50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWUyRnhFRTBFQjJ5XwFlX1JOdk1zMF9OdENzZXdtRks5a25NaE1fOGRsbWFsbG9jOGRsbWFsbG9jSU50QjVfOERsbWFsbG9jTnROdEI3XzNzeXM2U3lzdGVtRTZtYWxsb2NDc2RiYnJVRVNiaHVqXzNzdGQCNF9STnZOdENzakdQTFdxdmpZa0dfNWFsbG9jNWFsbG9jMThoYW5kbGVfYWxsb2NfZXJyb3IDLF9STnZOdENzem1aenJrQTZEQ180Y29yZTlwYW5pY2tpbmc5cGFuaWNfZm10BGNfUk52TXMwX050Q3Nld21GSzlrbk1oTV84ZGxtYWxsb2M4ZGxtYWxsb2NJTnRCNV84RGxtYWxsb2NOdE50QjdfM3N5czZTeXN0ZW1FNGZyZWVDc2RiYnJVRVNiaHVqXzNzdGQFKF9STnZOdENzem1aenJrQTZEQ180Y29yZTlwYW5pY2tpbmc1cGFuaWMGdl9SSU52TnRDc3ptWnpya0E2RENfNGNvcmUzcHRyOWRyb3BfZ2x1ZUlOdE50Q3NqR1BMV3F2allrR181YWxsb2MzdmVjM1ZlY050TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTNUcGxFRUIxYl8Hd19SSU52TnRDc3ptWnpya0E2RENfNGNvcmUzcHRyOWRyb3BfZ2x1ZUlOdE50Q3NqR1BMV3F2allrR181YWxsb2MzdmVjM1ZlY050TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTROb2RlRUVCMWJfCFRfUklOdk50Q3N6bVp6cmtBNkRDXzRjb3JlM3B0cjlkcm9wX2dsdWVOdE50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWU0VHJlZUVCRV8JVF9SSU52TnRDc3ptWnpya0E2RENfNGNvcmUzcHRyOWRyb3BfZ2x1ZU50TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU1cGxhY2UzR2VuRUJFXwrHAV9SSU52TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c3RhYmxlMTRkcmlmdHNvcnRfbWFpblRqbGxsZEVOQ0lOdk1OdENzakdQTFdxdmpZa0dfNWFsbG9jNXNsaWNlU0JZXzdzb3J0X2J5TkNOdk50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWUxMXRwbF90YXJnZXRzczBfMEUwSU50TnRCMWRfM3ZlYzNWZWNCWV9FRUIxVl8LrwFfUklOdk50TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c3RhYmxlNWRyaWZ0NHNvcnRUamxsbGRFTkNJTnZNTnRDc2pHUExXcXZqWWtHXzVhbGxvYzVzbGljZVNCVl83c29ydF9ieU5DTnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlMTF0cGxfdGFyZ2V0c3MwXzBFMEVCMVNfDDVfUk52TnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjMTdjYXBhY2l0eV9vdmVyZmxvdw0wX1JOdk50Q3NqR1BMV3F2allrR181YWxsb2M3cmF3X3ZlYzEyaGFuZGxlX2Vycm9yDsUBX1JJTnZOdE50TnRDc3ptWnpya0E2RENfNGNvcmU1c2xpY2U0c29ydDZzdGFibGUxNGRyaWZ0c29ydF9tYWlubU5DSU52TU50Q3NqR1BMV3F2allrR181YWxsb2M1c2xpY2VTbTdzb3J0X2J5TkNOdk1zX050Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWVOdEIxT180VHJlZTlzb3J0X2xpc3QwRTBJTnROdEIxN18zdmVjM1ZlY21FRUIxUV8PrwFfUklOdk50TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c3RhYmxlNWRyaWZ0NHNvcnRtTkNJTnZNTnRDc2pHUExXcXZqWWtHXzVhbGxvYzVzbGljZVNtN3NvcnRfYnlOQ052TXNfTnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZU50QjFMXzRUcmVlOXNvcnRfbGlzdDBFMEVCMU5fELgBX1JJTnZOdE50TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTRzb3J0NnNoYXJlZDVwaXZvdDExbWVkaWFuM19yZWNUamxsbGRFTkNJTnZNTnRDc2pHUExXcXZqWWtHXzVhbGxvYzVzbGljZVNCMTNfN3NvcnRfYnlOQ052TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTExdHBsX3RhcmdldHNzMF8wRTBFQjIxXxG3AV9SSU52TnROdE50TnRDc3ptWnpya0E2RENfNGNvcmU1c2xpY2U0c29ydDZzaGFyZWQ1cGl2b3QxMW1lZGlhbjNfcmVjbU5DSU52TU50Q3NqR1BMV3F2allrR181YWxsb2M1c2xpY2VTbTdzb3J0X2J5TkNOdk1zX050Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWVOdEIxVF80VHJlZTlzb3J0X2xpc3QwRTBFQjFWXxI2X1JOdk50Q3N6bVp6cmtBNkRDXzRjb3JlOXBhbmlja2luZzE4cGFuaWNfYm91bmRzX2NoZWNrE7wBX1JJTnZOdE50TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTRzb3J0NnNoYXJlZDlzbWFsbHNvcnQxMnNvcnQ0X3N0YWJsZW1OQ0lOdk1OdENzakdQTFdxdmpZa0dfNWFsbG9jNXNsaWNlU203c29ydF9ieU5DTnZNc19OdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlTnRCMVlfNFRyZWU5c29ydF9saXN0MEUwRUIyMF8UwwFfUklOdk50TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c2hhcmVkOXNtYWxsc29ydDE5YmlkaXJlY3Rpb25hbF9tZXJnZW1OQ0lOdk1OdENzakdQTFdxdmpZa0dfNWFsbG9jNXNsaWNlU203c29ydF9ieU5DTnZNc19OdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlTnRCMjVfNFRyZWU5c29ydF9saXN0MEUwRUIyN18VUl9STnZOdE50TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTRzb3J0NnNoYXJlZDlzbWFsbHNvcnQyMnBhbmljX29uX29yZF92aW9sYXRpb24WygFfUklOdk50TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c2hhcmVkOXNtYWxsc29ydDI1aW5zZXJ0aW9uX3NvcnRfc2hpZnRfbGVmdFRqbGxsZEVOQ0lOdk1OdENzakdQTFdxdmpZa0dfNWFsbG9jNXNsaWNlU0IxbF83c29ydF9ieU5DTnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlMTF0cGxfdGFyZ2V0c3MwXzBFMEVCMmpfF8kBX1JJTnZOdE50TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTRzb3J0NnNoYXJlZDlzbWFsbHNvcnQyNWluc2VydGlvbl9zb3J0X3NoaWZ0X2xlZnRtTkNJTnZNTnRDc2pHUExXcXZqWWtHXzVhbGxvYzVzbGljZVNtN3NvcnRfYnlOQ052TXNfTnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZU50QjJiXzRUcmVlOXNvcnRfbGlzdDBFMEVCMmRfGLkBX1JJTnZOdE50TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTRzb3J0NnN0YWJsZTlxdWlja3NvcnQ5cXVpY2tzb3J0VGpsbGxkRU5DSU52TU50Q3NqR1BMV3F2allrR181YWxsb2M1c2xpY2VTQjE0Xzdzb3J0X2J5TkNOdk50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWUxMXRwbF90YXJnZXRzczBfMEUwRUIyMl8ZuAFfUklOdk50TnROdE50Q3N6bVp6cmtBNkRDXzRjb3JlNXNsaWNlNHNvcnQ2c3RhYmxlOXF1aWNrc29ydDlxdWlja3NvcnRtTkNJTnZNTnRDc2pHUExXcXZqWWtHXzVhbGxvYzVzbGljZVNtN3NvcnRfYnlOQ052TXNfTnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZU50QjFVXzRUcmVlOXNvcnRfbGlzdDBFMEVCMVdfGjhfUk52TnROdENzem1aenJrQTZEQ180Y29yZTVzbGljZTVpbmRleDE2c2xpY2VfaW5kZXhfZmFpbBuNAV9SSU52TnZNczVfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjhfMTFSYXdWZWNJbm5lcnBFN3Jlc2VydmUyMWRvX3Jlc2VydmVfYW5kX2hhbmRsZU50TnRCYV81YWxsb2M2R2xvYmFsRUNzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZRxgX1JOdk1zOF9OdENzakdQTFdxdmpZa0dfNWFsbG9jN3Jhd192ZWNOdEI1XzExUmF3VmVjSW5uZXIxMWZpbmlzaF9ncm93Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlHT9fUk5DTnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlMTVzcGluX3Nsb3RfYm9udXNzXzBCNV8eOV9STkNOdk50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNXBsYWNlMTBwbGFjZW1lbnRzMEI1Xx81X1JOdk1OdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTVwbGFjZU50QjJfM0dlbjNuZXcgaF9STnZNczdfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjVfNlJhd1ZlY050TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTNUcGxFOGdyb3dfb25lQlFfIWlfUk52TXM3X050Q3NqR1BMV3F2allrR181YWxsb2M3cmF3X3ZlY0lOdEI1XzZSYXdWZWNOdE50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWU0Tm9kZUU4Z3Jvd19vbmVCUV8iaV9STnZNczdfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjVfNlJhd1ZlY050TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTRPcGVuRThncm93X29uZUJRXyNrX1JOdk1zN19OdENzakdQTFdxdmpZa0dfNWFsbG9jN3Jhd192ZWNJTnRCNV82UmF3VmVjTnROdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlNlRwbERlZkU4Z3Jvd19vbmVCUV8ka19STnZNczdfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjVfNlJhd1ZlY050TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU1cGxhY2U1UGxhY2VFOGdyb3dfb25lQlFfJVxfUk52TXM3X050Q3NqR1BMV3F2allrR181YWxsb2M3cmF3X3ZlY0lOdEI1XzZSYXdWZWNUamxFRThncm93X29uZUNzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZSZfX1JOdk1zN19OdENzakdQTFdxdmpZa0dfNWFsbG9jN3Jhd192ZWNJTnRCNV82UmF3VmVjVGpsbGxkRUU4Z3Jvd19vbmVDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmUnbV9STnZNczdfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjVfNlJhd1ZlY1RsSU50TnRCN18zdmVjM1ZlY21FRUU4Z3Jvd19vbmVDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmUoXV9STnZNczdfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjVfNlJhd1ZlY1RsbGJFRThncm93X29uZUNzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZSlZX1JOdk1zN19OdENzakdQTFdxdmpZa0dfNWFsbG9jN3Jhd192ZWNJTnRCNV82UmF3VmVjbEU4Z3Jvd19vbmVDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmUqLF9STnZDczZkV2xKekxJSjJaXzdfX19ydXN0YzE0X19fcnVzdF9yZWFsbG9jK0BfUk52TXNfTnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZU50QjRfNFRyZWUxMWV4cGFuZF93aXRoLDNfUk52TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU1cGxhY2UxMHBsYWNlbWVudHMtK19STnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlNGxvY2suOV9STnZNc19OdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlTnRCNF80VHJlZTVjaGlsZC8yX1JOdk50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWUxMGhlaWdodHNfb2YwMl9STnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlMTBmaW5kX3RzbG90MTNfUk52TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTExYm9hcmRfdmFsdWUyOV9STnZNc19OdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlTnRCNF80VHJlZTVzY29yZTM6X1JOdk1zX050Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWVOdEI0XzRUcmVlNmV4cGFuZDQtX1JOdk50Q3M2YjF0VzVocmlVWl8xMWJ1dHRlcl9jb3JlNHRyZWU2ZGV0ZWN0NS1fUk52TnRDczZiMXRXNWhyaVVaXzExYnV0dGVyX2NvcmU0dHJlZTZmaXRzX3Q2K19STnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlNHdhbGs3Ll9STnZOdENzem1aenJrQTZEQ180Y29yZTZvcHRpb24xM3Vud3JhcF9mYWlsZWQ4L19STnZOdENzNmIxdFc1aHJpVVpfMTFidXR0ZXJfY29yZTR0cmVlOGNvcHlfc3ViOQdiaWdfcHRyOgZpb19wdHI7B291dF9wdHI8CnBhcmFtc19wdHI9EHBsYWNlbWVudHNfYmVuY2g+DXBsYWNlbWVudHNfaW8/CXNldF9jZWxsc0AKc2V0X2Nvcm5lckEJc2V0X2tpY2tzQglzZXRfcnVsZXNDEnNldF90ZW1wbGF0ZV9uYW1lc0QNc2V0X3RlbXBsYXRlc0ULdHBsX3RhcmdldHNGCnRyZWVfYmVnaW5HLF9STnZDczZkV2xKekxJSjJaXzdfX19ydXN0YzE0X19fcnVzdF9kZWFsbG9jSA10cmVlX2NoaWxkcmVuSQ50cmVlX2Ryb3Bfa2VwdEoJdHJlZV9rZWVwSwh0cmVlX3J1bkxsX1JOdk1zMF9OdENzZXdtRks5a25NaE1fOGRsbWFsbG9jOGRsbWFsbG9jSU50QjVfOERsbWFsbG9jTnROdEI3XzNzeXM2U3lzdGVtRTEydW5saW5rX2NodW5rQ3NkYmJyVUVTYmh1al8zc3RkTW1fUk52TXMwX050Q3Nld21GSzlrbk1oTV84ZGxtYWxsb2M4ZGxtYWxsb2NJTnRCNV84RGxtYWxsb2NOdE50QjdfM3N5czZTeXN0ZW1FMTNkaXNwb3NlX2NodW5rQ3NkYmJyVUVTYmh1al8zc3RkTjhfUk52Q3M2ZFdsSnpMSUoyWl83X19fcnVzdGMyNl9fX3J1c3RfYWxsb2NfZXJyb3JfaGFuZGxlck83X1JOdlhzMWlfTnRDc3ptWnpya0E2RENfNGNvcmUzZm10UmVOdEI2XzdEaXNwbGF5M2ZtdEI4X1AuX1JOdkNzNmRXbEp6TElKMlpfN19fX3J1c3RjMTdydXN0X2JlZ2luX3Vud2luZFEiX1JOdk50Q3N6bVp6cmtBNkRDXzRjb3JlM2ZtdDV3cml0ZVI+X1JOdlhzaV9OdE50TnRDc3ptWnpya0E2RENfNGNvcmUzZm10M251bTNpbXBqTnRCOV83RGlzcGxheTNmbXRTTV9STnZOdk1zYV9OdENzem1aenJrQTZEQ180Y29yZTNmbXROdEI3XzlGb3JtYXR0ZXIxMnBhZF9pbnRlZ3JhbDEyd3JpdGVfcHJlZml4VC5fUk52TnRDc3ptWnpya0E2RENfNGNvcmU2b3B0aW9uMTNleHBlY3RfZmFpbGVkVUpfUk52TnROdENzem1aenJrQTZEQ180Y29yZTlwYW5pY2tpbmcxMXBhbmljX2NvbnN0MjNwYW5pY19jb25zdF9kaXZfYnlfemVyb1YzX1JOdk50Q3NkYmJyVUVTYmh1al8zc3RkOXBhbmlja2luZzE1cGFuaWNfd2l0aF9ob29rVydfUk52Q3M2ZFdsSnpMSUoyWl83X19fcnVzdGMxMHJ1c3RfcGFuaWNYel9STnZZSU50TnZOdENzZGJiclVFU2JodWpfM3N0ZDlwYW5pY2tpbmcxMWJlZ2luX3BhbmljN1BheWxvYWRSZUVOdE50Q3NqR1BMV3F2allrR181YWxsb2M5cGFuaWNraW5nMTJQYW5pY1BheWxvYWQ2YXNfc3RyQjlfWUJfUk52WE50Q3N6bVp6cmtBNkRDXzRjb3JlM2FueVJlTnRCMl8zQW55N3R5cGVfaWRDc2RiYnJVRVNiaHVqXzNzdGRaZF9SSU52TnROdENzZGJiclVFU2JodWpfM3N0ZDNzeXM5YmFja3RyYWNlMjZfX19ydXN0X2VuZF9zaG9ydF9iYWNrdHJhY2VOQ052TnRCNl81YWxsb2M4cnVzdF9vb20wekVCNl9bbl9SSU52TnROdENzZGJiclVFU2JodWpfM3N0ZDNzeXM5YmFja3RyYWNlMjZfX19ydXN0X2VuZF9zaG9ydF9iYWNrdHJhY2VOQ052TnRCNl85cGFuaWNraW5nMTNwYW5pY19oYW5kbGVyMHpFQjZfXDdfUk5DTnZOdENzZGJiclVFU2JodWpfM3N0ZDlwYW5pY2tpbmcxM3BhbmljX2hhbmRsZXIwQjVfXXFfUklOdk50Q3N6bVp6cmtBNkRDXzRjb3JlM3B0cjlkcm9wX2dsdWVOdE52TnRDc2RiYnJVRVNiaHVqXzNzdGQ5cGFuaWNraW5nMTNwYW5pY19oYW5kbGVyMTlGb3JtYXRTdHJpbmdQYXlsb2FkRUJHX153X1JOdlhzMF9Odk50Q3NkYmJyVUVTYmh1al8zc3RkOXBhbmlja2luZzEzcGFuaWNfaGFuZGxlck50QjVfMTlGb3JtYXRTdHJpbmdQYXlsb2FkTnROdENzem1aenJrQTZEQ180Y29yZTNmbXQ3RGlzcGxheTNmbXRfiQFfUk52WHNfTnZOdENzZGJiclVFU2JodWpfM3N0ZDlwYW5pY2tpbmcxM3BhbmljX2hhbmRsZXJOdEI0XzE5Rm9ybWF0U3RyaW5nUGF5bG9hZE50TnRDc2pHUExXcXZqWWtHXzVhbGxvYzlwYW5pY2tpbmcxMlBhbmljUGF5bG9hZDh0YWtlX2JveGCEAV9STnZYc19Odk50Q3NkYmJyVUVTYmh1al8zc3RkOXBhbmlja2luZzEzcGFuaWNfaGFuZGxlck50QjRfMTlGb3JtYXRTdHJpbmdQYXlsb2FkTnROdENzakdQTFdxdmpZa0dfNWFsbG9jOXBhbmlja2luZzEyUGFuaWNQYXlsb2FkM2dldGGEAV9SSU52TnZNczVfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzdyYXdfdmVjSU50QjhfMTFSYXdWZWNJbm5lcnBFN3Jlc2VydmUyMWRvX3Jlc2VydmVfYW5kX2hhbmRsZU50TnRCYV81YWxsb2M2R2xvYmFsRUNzZGJiclVFU2JodWpfM3N0ZGJXX1JOdk1zOF9OdENzakdQTFdxdmpZa0dfNWFsbG9jN3Jhd192ZWNOdEI1XzExUmF3VmVjSW5uZXIxMWZpbmlzaF9ncm93Q3NkYmJyVUVTYmh1al8zc3RkY2BfUklOdk50Q3N6bVp6cmtBNkRDXzRjb3JlM3B0cjlkcm9wX2dsdWVOdE50Q3NqR1BMV3F2allrR181YWxsb2M2c3RyaW5nNlN0cmluZ0VDc2RiYnJVRVNiaHVqXzNzdGRkZl9STnZYTnRDc3ptWnpya0E2RENfNGNvcmUzYW55TnROdENzakdQTFdxdmpZa0dfNWFsbG9jNnN0cmluZzZTdHJpbmdOdEIyXzNBbnk3dHlwZV9pZENzZGJiclVFU2JodWpfM3N0ZGVfX1JOdlhzWl9OdENzakdQTFdxdmpZa0dfNWFsbG9jNnN0cmluZ050QjVfNlN0cmluZ050TnRDc3ptWnpya0E2RENfNGNvcmUzZm10NVdyaXRlOXdyaXRlX3N0ci4zMTFmYV9STnZYc1pfTnRDc2pHUExXcXZqWWtHXzVhbGxvYzZzdHJpbmdOdEI1XzZTdHJpbmdOdE50Q3N6bVp6cmtBNkRDXzRjb3JlM2ZtdDVXcml0ZTEwd3JpdGVfY2hhci4zMTJnZ19STnZZTnROdENzakdQTFdxdmpZa0dfNWFsbG9jNnN0cmluZzZTdHJpbmdOdE50Q3N6bVp6cmtBNkRDXzRjb3JlM2ZtdDVXcml0ZTl3cml0ZV9mbXRDc2RiYnJVRVNiaHVqXzNzdGRodF9STnZYczJfTnZOdENzZGJiclVFU2JodWpfM3N0ZDlwYW5pY2tpbmcxM3BhbmljX2hhbmRsZXJOdEI1XzE2U3RhdGljU3RyUGF5bG9hZE50TnRDc3ptWnpya0E2RENfNGNvcmUzZm10N0Rpc3BsYXkzZm10aYcBX1JOdlhzMV9Odk50Q3NkYmJyVUVTYmh1al8zc3RkOXBhbmlja2luZzEzcGFuaWNfaGFuZGxlck50QjVfMTZTdGF0aWNTdHJQYXlsb2FkTnROdENzakdQTFdxdmpZa0dfNWFsbG9jOXBhbmlja2luZzEyUGFuaWNQYXlsb2FkOHRha2VfYm94aoIBX1JOdlhzMV9Odk50Q3NkYmJyVUVTYmh1al8zc3RkOXBhbmlja2luZzEzcGFuaWNfaGFuZGxlck50QjVfMTZTdGF0aWNTdHJQYXlsb2FkTnROdENzakdQTFdxdmpZa0dfNWFsbG9jOXBhbmlja2luZzEyUGFuaWNQYXlsb2FkM2dldGuFAV9STnZYczFfTnZOdENzZGJiclVFU2JodWpfM3N0ZDlwYW5pY2tpbmcxM3BhbmljX2hhbmRsZXJOdEI1XzE2U3RhdGljU3RyUGF5bG9hZE50TnRDc2pHUExXcXZqWWtHXzVhbGxvYzlwYW5pY2tpbmcxMlBhbmljUGF5bG9hZDZhc19zdHJscl9STnZNczBfTnRDc2V3bUZLOWtuTWhNXzhkbG1hbGxvYzhkbG1hbGxvY0lOdEI1XzhEbG1hbGxvY050TnRCN18zc3lzNlN5c3RlbUUxOGluc2VydF9sYXJnZV9jaHVua0NzZGJiclVFU2JodWpfM3N0ZG0nX1JOdk50Q3NkYmJyVUVTYmh1al8zc3RkNWFsbG9jOHJ1c3Rfb29tbgZtZW1jbXBvRl9STnZOdE50TnRDc2dtZ0xZSGxWTGNiXzE3Y29tcGlsZXJfYnVpbHRpbnM0bWF0aDlsaWJtX21hdGg1bG9nMXA1bG9nMXBwBWxvZzFwBxIBAA9fX3N0YWNrX3BvaW50ZXIJEQIABy5yb2RhdGEBBS5kYXRhAE4JcHJvZHVjZXJzAghsYW5ndWFnZQEEUnVzdAAMcHJvY2Vzc2VkLWJ5AQVydXN0Yx4xLjEwMC4xICgyMGRkZDAxNzEgMjAyNi0xMS0yNSkAlAEPdGFyZ2V0X2ZlYXR1cmVzCCsLYnVsay1tZW1vcnkrD2J1bGstbWVtb3J5LW9wdCsWY2FsbC1pbmRpcmVjdC1vdmVybG9uZysKbXVsdGl2YWx1ZSsPbXV0YWJsZS1nbG9iYWxzKxNub250cmFwcGluZy1mcHRvaW50Kw9yZWZlcmVuY2UtdHlwZXMrCHNpZ24tZXh0";

  // ../tetrio-hub/tools/butter/standard-data.json
  var standard_data_default = { kind: "va-tree-player", v: 1, games: 0, pieces: 1961, skipped: 3, agree: { default: 0.574, fitted: 0.61 }, misdrop: { rate: 0, count: 0, byPiece: {}, dir: { left: 0, right: 0, rot: 0 } }, beta: 4e-3, openers: [{ rows: [1019, 1017, 57, 56], empty: [0, 0, 0, 0, 0, 0, 0], n: 2, seen: 2, then: ["tspin3", "tspin2"], then2: {}, mirror: false }], mids: { "stick spin 3\u5DE1\u76EE 4": 57, "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 2": 54, "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 3": 52, "stick spin 3\u5DE1\u76EE 9": 47, "stick spin 3\u5DE1\u76EE 20": 45, "TPC %T-01 mL TPC(100%) 4": 34, "stick spin 3\u5DE1\u76EE 18": 29, "stick spin 3\u5DE1\u76EE 11": 25, "stick spin 3\u5DE1\u76EE 24": 24, "TPC %T-01 mL TPC(100%) 5": 20, "TD Perfect Clear 3": 15, "stick spin 3\u5DE1\u76EE 6": 14, "MKO\u7A4D\u307F 8-height PC 2": 12, "stick spin 3\u5DE1\u76EE 23": 8, "stick spin 3\u5DE1\u76EE 7": 8, "stick spin 3\u5DE1\u76EE 28": 6, "stick spin 3\u5DE1\u76EE 33": 5, "stick spin 3\u5DE1\u76EE 8": 5, "stick spin 3\u5DE1\u76EE 13": 5, "\u958B\u5E55TSD 6-height PC 9": 5, "stick spin 3\u5DE1\u76EE 26": 5, "stick spin 3\u5DE1\u76EE 12": 5, "stick spin 3\u5DE1\u76EE 16": 4, "stick spin 3\u5DE1\u76EE 17": 3, "stick spin 3\u5DE1\u76EE 22": 3, "\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Shachiku Train Chaining": 3, "LST\u7A4D\u307F \u30EC\u30D9\u30EB3\uFF1A\u305D\u306E\u4ED6\u306E\u7A4D\u307F\u65B9": 2, "stick spin 3\u5DE1\u76EE 27": 2, "stick spin 3\u5DE1\u76EE 32": 2, "stick spin 3\u5DE1\u76EE 15": 2 }, b2b: { chains: 11, peaks: [30, 60, 71, 71, 71, 74, 74, 97, 97, 117, 168], per300: 0.74 }, mix: 1, options: { tslot: [178.9, 241.4, 314.9, 218.5], wellColumn: [-208.6, -22.8, 20.3, -66.6, 0.5, 17.6, -58.7, 2.7, -204.1, -360.9], clear: [0, -742.2, -802.4, -627.3, -58.5], tspin: [0, 568, 1135.4, 1120.9], backToBack: 85, b2bStep: 20, bump: -26.8, bumpSq: -7.3, rowTrans: -7.8, height: -39.5, topHalf: -126.7, topQuarter: -415.8, cavity: -180.6, cavitySq: -2.9, overhang: -36.3, overhangSq: -3, covered: -16.8, coveredSq: -0.9, wellDepth: 46.4, b2bClear: 261.3, comboW: 180, allSpin: 353.5, spinKeep: 185.3, wastedT: -174.8, tMiniSolo: -183.2, renQuad: 160, digW: 45, b2bRoom: 3, digOnlySpecial: true, b2bCap: 1e9, tStack: -100, wastedI: -200, tMiniAny: -300, tMini2: true, renT: 150, renTPlain: -100, renHoldT: -200, coverGarb: -300, surgeKeep: 1, b2bBreak: 600, breakSafe: 15, breakRen: 4, renSwitch: 60, ban: [], kindBias: { tspin1: -16, tspin3: 18, tmini: -31, allSpin: 23, quad: 64, digQuad: -100, renQuad: -42 }, tank: false, digSpecial: 40, tplW: 30, tplDone: 300, tplOnly: ["stick spin 3\u5DE1\u76EE 4", "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 2", "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9SP Bag 4+ 3", "stick spin 3\u5DE1\u76EE 9", "stick spin 3\u5DE1\u76EE 20", "TPC %T-01 mL TPC(100%) 4", "stick spin 3\u5DE1\u76EE 18", "stick spin 3\u5DE1\u76EE 11", "stick spin 3\u5DE1\u76EE 24", "TPC %T-01 mL TPC(100%) 5", "TD Perfect Clear 3", "stick spin 3\u5DE1\u76EE 6", "MKO\u7A4D\u307F 8-height PC 2", "stick spin 3\u5DE1\u76EE 23", "stick spin 3\u5DE1\u76EE 7", "stick spin 3\u5DE1\u76EE 28", "stick spin 3\u5DE1\u76EE 33", "stick spin 3\u5DE1\u76EE 8", "stick spin 3\u5DE1\u76EE 13", "\u958B\u5E55TSD 6-height PC 9", "stick spin 3\u5DE1\u76EE 26", "stick spin 3\u5DE1\u76EE 12", "stick spin 3\u5DE1\u76EE 16", "stick spin 3\u5DE1\u76EE 17", "stick spin 3\u5DE1\u76EE 22", "\u793E\u755C\u30C8\u30EC\u30A4\u30F3 Shachiku Train Chaining", "LST\u7A4D\u307F \u30EC\u30D9\u30EB3\uFF1A\u305D\u306E\u4ED6\u306E\u7A4D\u307F\u65B9", "stick spin 3\u5DE1\u76EE 27", "stick spin 3\u5DE1\u76EE 32", "stick spin 3\u5DE1\u76EE 15"] }, tank: { take: 0, cancel: 0, share: 0 }, kinds: { tspin1: { possible: 199, butter: 13, player: 22 }, tspin2: { possible: 195, butter: 193, player: 186 }, tspin3: { possible: 5, butter: 5, player: 5 }, tmini: { possible: 216, butter: 7, player: 5 }, allSpin: { possible: 246, butter: 166, player: 124 }, quad: { possible: 70, butter: 68, player: 44 }, digQuad: { possible: 0, butter: 0, player: 0 }, renQuad: { possible: 0, butter: 0, player: 0 } }, templateFrom: "aotaku", standard: true };

  // ../tetrio-hub/tools/butter/package-entry.js
  async function loadWasm() {
    if (globalThis.__butterWasm || globalThis.__noButterWasm || typeof WebAssembly !== "object" || !BUTTER_WASM) return;
    try {
      const bin = atob(BUTTER_WASM), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const { instance } = await WebAssembly.instantiate(bytes, {});
      globalThis.__butterWasm = instance.exports;
    } catch (e) {
      globalThis.__butterWasmError = String(e && e.message || e);
    }
  }
  var BAN = /ゴッドスピン|godspin|overfuture|オーバーフューチャー|11分の1|compromise cannon|5% cannon|claw machine|number one|upside down table|swanboat/i;
  var kindOf = (o) => {
    const txt = (o.name || "") + " " + (o.en || "");
    if (BAN.test(txt)) return null;
    if (/PC|パフェ|perfect clear/i.test(txt)) return "pc";
    return (o.then || []).some((k) => k === "tspin2" || k === "tspin3") ? "t" : null;
  };
  var MIDS = mids_default.concat(hd_mids_default);
  var shapes = {};
  for (const t of Object.keys(shapes_default)) shapes[t] = shapes_default[t].map((r) => r.map(([x, y]) => [x, y]));
  var c = [[0, 0, 0, 3], [2, 0, 0, 1], [2, 2, 1, 2], [0, 2, 2, 3]];
  var TABLES = { shapes, kicks: kicks_srsplus_default.kicks, ikicks: kicks_srsplus_default.i_kicks || kicks_srsplus_default.kicks, corner: [c, c, c, c] };
  var W2 = 10;
  var EMBED = typeof __VA_TREE_EMBED__ !== "undefined" ? __VA_TREE_EMBED__ : null;
  var dataOf = (files) => {
    if (EMBED && EMBED.data) return EMBED.data;
    for (const name of Object.keys(files || {})) if (/\.json$/i.test(name)) {
      try {
        const d = JSON.parse(new TextDecoder().decode(files[name]));
        if (d && d.kind === "va-tree-player" && d.options) return d;
      } catch {
      }
    }
    return EMBED ? null : standard_data_default;
  };
  var V2 = { b2bRoom: 3, digOnlySpecial: true, b2bBreak: 600, breakSafe: 15, breakRen: 4, renSwitch: 60, tankMin: 3, tankNeed: true, cancelSpin: 60, digSpecial: 40, surgeKeep: 1, b2bCap: 1e9, spinLink: 200, tssNoDig: -60, tMiniAny: -300, spinSlot: [0, 120, 180, 220], tStack: -100, wastedI: -200, tMini2: true, renT: 150, renTPlain: -100, renHoldT: -200, coverGarb: -300 };
  var V3 = { ...V2, tplW: 30, tplDone: 300, tplMin: 0.7 };
  var BLITZ_PC = {
    pcLoop: true,
    tspin: [0, -200, -200, -200],
    tslot: [0, 0, 0, 0],
    allSpin: -200,
    spinSlot: null,
    tplW: 0,
    tplDone: 0,
    b2bClear: 0,
    b2bBreak: 0,
    comboW: 0,
    renQuad: 0,
    height: -120,
    topHalf: -400,
    cavity: -600,
    overhang: -200,
    covered: -60,
    wellDepth: 0,
    maxWell: 0,
    wellColumn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    clear: [0, -60, -40, -20, 0],
    clear1: 0,
    clear2: 0,
    clear3: 0,
    wastedT: 0,
    tMiniSolo: 0
  };
  var BLITZ_WS = { ...V3, midRe: "LST", noPC: true, allSpin: -200, clear: [0, -700, -600, -500, 450], clear1: -300, clear2: -250, clear3: -200, tspin: [0, 200, 520, 700], b2bBreak: 2e3, comboW: 0, renQuad: 0, tMiniSolo: -400 };
  var VARIANTS = EMBED ? [[EMBED.id, EMBED.label, {}, true]] : [["va-tree", "Butter v1", {}, false], ["va-tree-v2", "Butter v2", V2, false], ["va-tree-v3", "Butter v3", V3, true], ["va-tree-40l", "Butter 40L", {}, false], ["va-tree-40l-pc", "Butter 40L 10PC", { pc40: true }, false], ["va-tree-blitz-pc", "Butter vBlitz PC", BLITZ_PC, true], ["va-tree-blitz-ws", "Butter vBlitz wabisabi", BLITZ_WS, true]];
  if (import_ai_tree_planner.default.setTemplates) import_ai_tree_planner.default.setTemplates(MIDS.filter((m) => !BAN.test(m[0])));
  var SPRINT = {
    maxTail: 0,
    wellColumn: [-400, -400, -400, -400, -400, -400, 400, -400, -400, -400],
    clear: [0, -800, -700, -600, 900],
    height: -40,
    wellDepth: 180,
    topHalf: 0,
    cavity: -1e3,
    cavitySq: -50,
    overhang: -400,
    covered: -100,
    tspin: [0, -300, -300, -300],
    tslot: [0, 0, 0, 0],
    allSpin: 0,
    spinSlot: null,
    tplW: 0,
    tplDone: 0,
    openers: null,
    openLive: false,
    b2bClear: 0,
    backToBack: 0,
    b2bStep: 0,
    comboW: 0,
    renQuad: 0,
    spinLink: 0,
    renT: 0,
    cancelSpin: 0,
    digSpecial: 0,
    tStack: 0,
    wastedT: 0,
    wastedI: 0,
    tMiniAny: 0
  };
  var SPRINT_END = { clear: [0, 900, 950, 1e3, 1e3], wellColumn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wellDepth: 0 };
  var MIDBOOKS = (() => {
    const out = [];
    for (const [name, s] of MIDS) {
      if (BAN.test(name)) continue;
      const r0 = String(s).split("/");
      if (r0.some((r) => r.length !== 10)) continue;
      for (const rr of [r0, r0.map((r) => r.split("").reverse().join(""))]) {
        const mir = rr !== r0, h = rr.length, ch = (x, y) => y >= 0 && y < h && x >= 0 && x < 10 ? rr[h - 1 - y][x] : "#";
        const PMIR = { L: "J", J: "L", S: "Z", Z: "S" }, kind = (c2) => mir ? PMIR[c2] || c2 : c2;
        const slot = [], base = [], seen = /* @__PURE__ */ new Set(), groups = [];
        let bad = false;
        for (let y = 0; y < h && !bad; y++) for (let x = 0; x < 10; x++) {
          const c2 = ch(x, y);
          if (c2 === "T") slot.push([x, y]);
          else if (c2 === "#" || c2 === "X") base.push([x, y]);
          else if ("IJLOSZ".includes(c2) && !seen.has(x + "," + y)) {
            const g = [], st = [[x, y]];
            seen.add(x + "," + y);
            while (st.length) {
              const [a, b] = st.pop();
              g.push([a, b]);
              for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const k = a + dx + "," + (b + dy);
                if (!seen.has(k) && ch(a + dx, b + dy) === c2) {
                  seen.add(k);
                  st.push([a + dx, b + dy]);
                }
              }
            }
            if (g.length !== 4) {
              bad = true;
              break;
            }
            groups.push({ t: kind(c2).toLowerCase(), c: g });
          }
        }
        if (bad || !slot.length) continue;
        const free = /* @__PURE__ */ new Set();
        for (const [x, y] of slot) free.add(x + "," + y);
        for (const [x, y] of slot) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (ch(x + dx, y + dy) === ".") free.add(x + dx + "," + (y + dy));
        let lines = 0;
        for (const y of new Set(slot.map((c2) => c2[1]))) {
          let full2 = true;
          for (let x = 0; x < 10; x++) if (ch(x, y) === ".") full2 = false;
          if (full2) lines++;
        }
        if (lines / Math.max(1, Math.round(slot.length / 4)) < 2) continue;
        out.push({ name: name + (mir ? " (\u53CD\u8EE2)" : ""), h, groups, base, slot, free: [...free].map((k) => k.split(",").map(Number)), lines });
      }
    }
    return out;
  })();
  for (const [ID, LABEL, EXTRA, TPLS] of VARIANTS) LocalExternalAI.register({
    id: ID,
    label: LABEL,
    async create(files) {
      await loadWasm();
      const LEVEL = { easy: 200, normal: 400, hard: 1e3, max: 1500 }, itersOf = (input) => +(globalThis.__ITERS || !EMBED && LEVEL[input.butter] || 1500), itersHuman = 200;
      const data = dataOf(files), opts = { ...data ? data.options : {}, ...EXTRA, ...globalThis.__BUTTER_OVR || {} };
      if (opts.kindBias && opts.kindBias.digQuad < 0) opts.kindBias = { ...opts.kindBias, digQuad: 0 };
      if (!TPLS) {
        delete opts.tplW;
        delete opts.tplDone;
        delete opts.tplOnly;
      } else if (!EMBED) delete opts.tplOnly;
      const rev = (m) => {
        let r = 0;
        for (let x = 0; x < W2; x++) if (m >> x & 1) r |= 1 << W2 - 1 - x;
        return r;
      };
      const PM = { l: "j", j: "l", s: "z", z: "s" }, revBook = (b) => b && b.map((q) => ({ t: PM[q.t] || q.t, c: q.c.map(([x, k]) => [W2 - 1 - x, k]) }));
      const openers = TPLS && data && data.openers ? data.openers.flatMap((o) => o.mirror ? [o, { ...o, rows: o.rows.map(rev), empty: (o.empty || []).map(rev), book: revBook(o.book) }] : [o]) : null;
      const like = data ? { openers, pickBeta: data.beta || 0, misdrop: 0 } : {};
      let midKeep = null, midKeepOy = 0, live = false, lastCells = -1, ready = null, follow = null, keepTpl = null, v3open = null, fireLeft = 0, v3moves = null, pcChase = false, pcMoves = null, pc40Moves = null, pcFrom = null, badOpen = /* @__PURE__ */ new Set();
      const bottomHoles = (o) => {
        const R = o.rows, E = o.empty || [];
        let h = 0;
        for (let x = 0; x < 10; x++) {
          if (R[0] >> x & 1 || (E[0] || 0) >> x & 1) continue;
          for (let k = 1; k < R.length; k++) if (R[k] >> x & 1) {
            h++;
            break;
          }
        }
        return h;
      };
      const V3LIB = TPLS && !EMBED ? opener_lib_default.filter((o) => bottomHoles(o) < 4 && kindOf(o)).flatMap((o) => [{ ...o, mirror: false }, { ...o, name: o.name + " (\u53CD\u8EE2)", mirror: false, rows: o.rows.map(rev), empty: (o.empty || []).map(rev), book: revBook(o.book) }]) : null;
      const pickOpener = (input) => {
        const seq = [input.current, ...input.queue || []].filter(Boolean), tried = /* @__PURE__ */ new Set(), all = V3LIB.filter((o) => (!opts.pcLoop || kindOf(o) === "pc") && (!opts.midRe || new RegExp(opts.midRe).test(o.name))).sort(() => Math.random() - 0.5);
        const tdLike = (o) => /TD|DT/.test(o.name) && (o.then || []).includes("tspin3");
        const td = input.opponent && Math.random() < (Number(globalThis.__TDFIRST) || 0.6) ? all.filter(tdLike) : [];
        const short = input.opponent ? all.filter((o) => (o.book || []).length <= 9 || tdLike(o)) : [], order = td.concat(short, all);
        for (const strict of [true, false]) {
          tried.clear();
          for (const o of order) {
            if (tried.has(o.name) || badOpen.has(o.name)) continue;
            tried.add(o.name);
            try {
              if (import_quiz_core.default.canBuild(o, seq, input.hold, strict)) return { rows: o.rows, empty: o.empty, book: o.book, then: o.then, then2: {}, n: 1, name: o.name, pc: kindOf(o) === "pc" };
            } catch {
            }
          }
        }
        return null;
      };
      const openersNow = () => V3LIB ? v3open ? [v3open] : null : like.openers;
      return {
        begin(input) {
          if ((ID === "va-tree-40l" || ID === "va-tree-40l-pc") && input && input.mode !== "40l") input = { ...input, mode: "40l" };
          if (/^va-tree-blitz-/.test(ID) && input && input.mode !== "blitz") input = { ...input, mode: "blitz" };
          import_ai_spin_planner.default.setTables(TABLES);
          const H2 = Math.max(40, (input.board || []).length);
          const BW = Math.max(2, Math.min(30, Number(input.width) || 10));
          const board = [];
          for (let y = 0; y < H2; y++) {
            const row = input.board[H2 - 1 - y] || [];
            board.push(Array.from({ length: BW }, (_, x) => row[x] ? "x" : null));
          }
          let solid = 0;
          while (solid < H2 - 1 && board[H2 - 1].every(Boolean)) {
            board.pop();
            board.unshift(Array(BW).fill(null));
            solid++;
          }
          let g = 0;
          for (let y = H2 - 1; y >= 0; y--) {
            const n = board[y].filter(Boolean).length;
            if (n === BW - 1) g++;
            else break;
          }
          const inc = (input.incoming || []).reduce((a, n) => a + (Number(n) || 0), 0);
          {
            const cells = board.reduce((a, r) => a + r.filter(Boolean).length, 0), rowsB = board.map((r) => r.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0)).reverse();
            if (!cells) {
              if (V3LIB && lastCells !== 0 && input.mode !== "40l") {
                v3open = pickOpener(input);
                v3moves = null;
                fireLeft = 0;
              }
              live = true;
              follow = null;
              ready = null;
            } else if (lastCells < 0 || cells - lastCells > 4) {
              live = false;
              follow = null;
            } else if (cells < lastCells) {
              const lines = Math.max(1, Math.round((lastCells + 4 - cells) / 10));
              follow = !follow && live && ready && ready.then2 && Object.keys(ready.then2).length ? { bias: ready.then2 } : null;
              live = false;
            }
            if (live && openersNow()) ready = openersNow().find((o) => o.rows.every((m, k) => (m & ~(rowsB[k] || 0)) === 0) && (o.empty || []).every((m, k) => (m & (rowsB[k] || 0)) === 0)) || ready;
            lastCells = cells;
          }
          const fol = follow ? { followBias: follow.bias } : {};
          const fol0 = live && ready && ready.then && ready.then.length ? { followKind: ready.then[0], protect: ready.empty || null } : {};
          const R0 = input.rules || {}, OP = input.opponent || null;
          const oppThreat = !OP ? 0 : Math.max(R0.charging && (OP.b2b | 0) > (R0.chargeAt ?? 4) ? (OP.b2b | 0) - (R0.chargeAt ?? 4) + (R0.chargeBase ?? 3) : 0, (OP.combo | 0) >= 2 ? OP.combo | 0 : 0);
          let tplDanger = false;
          if ((V3LIB || TPLS) && inc + oppThreat > 0) {
            let top = 0;
            for (let y = 0; y < H2; y++) if (board[y].some(Boolean)) {
              top = H2 - y;
              break;
            }
            if (top + inc >= (Number(globalThis.__V3TH) || 6) || top + inc + oppThreat >= (Number(globalThis.__V3TH2) || 10)) {
              midKeep = null;
              tplDanger = true;
              if (v3open) {
                if (globalThis.__V3DBG) console.log("v3 opener dropped for garbage", v3open.name, top, inc);
                v3open = null;
                v3moves = null;
              }
            }
          }
          let fixed = null;
          if (input.holdFire) {
            const bb = board.map((r) => r.map(Boolean)).reverse(), BWd = (board[0] || []).length || 10;
            let top = 0;
            for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
            if (top + inc < (Number(input.holdFireMax) || 14)) {
              try {
                import_ai_spin_planner.default.setTables(TABLES);
                import_ai_spin_planner.default.useRules({ allow180: true, slam: Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5) });
              } catch {
              }
              const rowsT = board.map((r) => r.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0)), HH = rowsT.length;
              let best = null, bs = -1e9;
              const cur = String(input.current || "").toLowerCase(), hp = input.hold ? String(input.hold).toLowerCase() : (input.queue || [])[0] ? String(input.queue[0]).toLowerCase() : null;
              const opts2 = [[cur, false]];
              if (hp && hp !== cur) opts2.push([hp, true]);
              for (const [t, uh] of opts2) {
                if (!t) continue;
                for (const p of import_ai_spin_planner.default.placements(rowsT, t, 4, 19, 8)) {
                  const cs = TABLES.shapes[t][p.r].map(([cx, cy]) => [p.x + cx, HH - 1 - (p.y + cy)]);
                  const nb = bb.map((r) => r.slice());
                  let bad = false;
                  for (const [x, y] of cs) {
                    if (!nb[y] || nb[y][x]) {
                      bad = true;
                      break;
                    }
                    nb[y][x] = true;
                  }
                  if (bad) continue;
                  if (cs.some(([, y]) => nb[y].filter(Boolean).length >= BWd)) continue;
                  let holes = 0, bump = 0, mx = 0, sum = 0;
                  const hs = [];
                  for (let x = 0; x < BWd; x++) {
                    let h = 0;
                    for (let y = nb.length - 1; y >= 0; y--) if (nb[y][x]) {
                      h = y + 1;
                      break;
                    }
                    hs.push(h);
                    mx = Math.max(mx, h);
                    sum += h;
                    for (let y = 0; y < h; y++) if (!nb[y][x]) holes++;
                  }
                  for (let x = 0; x < BWd - 1; x++) bump += Math.abs(hs[x] - hs[x + 1]);
                  const sc = -holes * 60 - mx * 12 - sum * 2 - bump * 5;
                  if (sc > bs) {
                    bs = sc;
                    best = { t, uh, cs };
                  }
                }
              }
              if (best) fixed = { piece: best.t, usedHold: best.uh, cells: best.cs.map(([x, y]) => [x, y + solid]), tpl: "\u88CFDUO: \u9001\u3089\u305A\u8010\u3048\u308B" };
            }
          }
          if (!fixed && !input.human && !input.holdFire && input.mode !== "40l" && input.mode !== "blitz") {
            const bb = board.map((r) => r.map(Boolean)).reverse(), BWd = (board[0] || []).length || 10;
            let top = 0;
            for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
            const limit = Number(input.visibleHeight) || 20;
            if (top + inc + oppThreat >= limit - (Number(globalThis.__DIEMARGIN) || 6)) {
              try {
                import_ai_spin_planner.default.setTables(TABLES);
                import_ai_spin_planner.default.useRules({ allow180: true, slam: Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5) });
              } catch {
              }
              const rowsT = board.map((r) => r.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0)), HH = rowsT.length;
              let best = null;
              const cur = String(input.current || "").toLowerCase(), hp = input.hold ? String(input.hold).toLowerCase() : (input.queue || [])[0] ? String(input.queue[0]).toLowerCase() : null;
              for (const [t, uh] of [[cur, false], [hp, true]]) {
                if (t !== "t" || uh && cur === "t") continue;
                for (const p of import_ai_spin_planner.default.placements(rowsT, t, 4, 19, 8)) {
                  if (p.spin !== 2) continue;
                  const cs = TABLES.shapes[t][p.r].map(([cx, cy]) => [p.x + cx, HH - 1 - (p.y + cy)]);
                  const nb = bb.map((r) => r.slice());
                  let bad = false;
                  for (const [x, y] of cs) {
                    if (!nb[y] || nb[y][x]) {
                      bad = true;
                      break;
                    }
                    nb[y][x] = true;
                  }
                  if (bad) continue;
                  const lines = nb.filter((r) => r.filter(Boolean).length >= BWd).length;
                  if (!lines) continue;
                  const left = nb.filter((r) => r.filter(Boolean).length < BWd);
                  let h = 0;
                  for (let y = 0; y < left.length; y++) if (left[y].some(Boolean)) h = y + 1;
                  const sc = lines * 100 - h;
                  if (!best || sc > best.sc) best = { t, uh, cs, sc, lines };
                }
              }
              if (best) fixed = { piece: best.t, usedHold: best.uh, cells: best.cs.map(([x, y]) => [x, y + solid]), spin: 2, tpl: "\u5371\u967A: T-spin " + best.lines + " \u3067\u76F8\u6BBA" };
            }
          }
          const SLAM = Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5);
          try {
            import_ai_spin_planner.default.useRules({ allow180: true, slam: SLAM });
          } catch {
          }
          if (opts.pc40 && input.mode === "40l" && !fixed) {
            const bb = board.map((r) => r.map(Boolean)).reverse();
            const seq = [input.current, ...(input.seedQueue && input.seedQueue.length ? input.seedQueue : input.queue) || []].filter(Boolean).map((t) => String(t).toLowerCase());
            const rowsOf = (b) => b.map((r) => r.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0));
            const keyOf = (rows, cur, hd, nx) => {
              let t = rows.length;
              while (t > 0 && !rows[t - 1]) t--;
              return rows.slice(0, t).join(",") + "|" + cur + "|" + (hd || "") + "|" + nx.join("");
            };
            const hd0 = input.hold ? String(input.hold).toLowerCase() : null, rows0 = rowsOf(bb), here = keyOf(rows0, seq[0], hd0, seq.slice(1, 4));
            const learn = (moves) => {
              const map = /* @__PURE__ */ new Map();
              let rows = rows0.slice(), i = 0, hd = hd0;
              for (const m of moves) {
                map.set(keyOf(rows, seq[i], hd, seq.slice(i + 1, i + 4)), m);
                if (m.hold) {
                  if (hd) {
                    hd = seq[i];
                    i += 1;
                  } else {
                    hd = seq[i];
                    i += 2;
                  }
                } else i += 1;
                const nr = rows.slice();
                while (nr.length < 44) nr.push(0);
                for (const [x, y] of m.cells) nr[y] |= 1 << x;
                rows = nr.filter((r) => r !== (1 << BW) - 1);
              }
              return map;
            };
            const free = (m) => m.cells.every(([x, y]) => !bb[y] || !bb[y][x]), empty = !rows0.some(Boolean);
            let mv = pc40Moves && pc40Moves.get(here);
            if (mv && !free(mv)) mv = null;
            if (!mv) {
              try {
                import_ai_spin_planner.default.setTables(TABLES);
                if (empty) {
                  const r = plan40PC(import_ai_spin_planner.default, TABLES.shapes, seq, hd0, { count: Math.max(1, Math.min(10, Math.ceil((Number(input.linesLeft) || 40) / 4))), tail: Number(globalThis.__PC40TAIL ?? 1), budget: 3e6, cap: 6e4 });
                  if (r && r.pcs.length) pc40Moves = learn(r.pcs.flatMap((e) => e.path));
                } else {
                  const r = solvePC(import_ai_spin_planner.default, TABLES.shapes, rows0, seq.slice(0, 14), hd0, { maxH: 6, budget: 6e4 });
                  if (r && r.length) pc40Moves = learn(r);
                }
                mv = pc40Moves && pc40Moves.get(here);
                if (mv && !free(mv)) mv = null;
              } catch (e) {
                pc40Moves = null;
              }
            }
            if (mv) fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), tpl: "40L 10PC" };
          }
          {
            const pcHigh = !!opts.pcLoop || !opts.noPC && Number(input.rules && input.rules.pcAttack) >= 10;
            let top = 0;
            for (let y = 0; y < H2; y++) if (board[y].some(Boolean)) {
              top = H2 - y;
              break;
            }
            if (top > 8) pcChase = false;
            if (V3LIB && !input.human && !tplDanger && input.mode !== "40l" && !opts.noPC && (pcHigh || pcChase) && fireLeft === 0 && top <= 6) {
              const known = [input.current, ...input.queue || []].filter(Boolean).map((t) => String(t).toLowerCase()), bb = board.map((r) => r.map(Boolean)).reverse();
              const free = (m) => m.cells.every(([x, y]) => !bb[y] || !bb[y][x]);
              let mv = null;
              if (pcMoves && pcMoves.length) {
                const m0 = pcMoves[0], inHand = m0.hold ? String(input.hold || (input.queue || [])[0] || "").toLowerCase() : String(input.current).toLowerCase();
                if (inHand === m0.t && free(m0)) mv = pcMoves.shift();
                else pcMoves = null;
              }
              if (!mv) {
                try {
                  const rows = bb.map((r2) => r2.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0));
                  import_ai_spin_planner.default.setTables(TABLES);
                  const r = solvePC(import_ai_spin_planner.default, TABLES.shapes, rows, known, input.hold ? String(input.hold).toLowerCase() : null, { maxH: 6, budget: Number(globalThis.__PCBUDGET) || 3e4 });
                  if (r && r.length) {
                    pcMoves = r;
                    mv = pcMoves.shift();
                    pcFrom = pcHigh ? "PC\u30EB\u30FC\u30D7" : "PC\u7DE0\u3081";
                  }
                } catch {
                }
              }
              if (mv) {
                fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), tpl: pcFrom };
                if (!pcMoves.length) {
                  pcMoves = null;
                  pcChase = false;
                }
                v3open = null;
                v3moves = null;
              }
            } else pcMoves = null;
          }
          if (!fixed && input.mode !== "40l" && (V3LIB || TPLS && opts.tplOnly && opts.tplOnly.length) && !input.human && !tplDanger && !v3open && fireLeft === 0 && !pcChase && !opts.pcLoop && MIDBOOKS.length && !globalThis.__noMidTpl) {
            const bb = board.map((r) => r.map(Boolean)).reverse(), at = (x, y) => y < 0 ? true : !!(bb[y] && bb[y][x]);
            let top = 0;
            for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
            if (top > 0 && top <= 12) {
              const known = [input.current, ...input.queue || []].filter(Boolean), cand = [];
              const onlyMid = opts.tplOnly ? new Set(opts.tplOnly) : null;
              const midRe = opts.midRe ? new RegExp(opts.midRe) : null;
              for (const t of MIDBOOKS) if ((!onlyMid || onlyMid.has(t.name.replace(/ \(反転\)$/, ""))) && (!midRe || midRe.test(t.name))) for (let oy = 0; oy <= top && oy + t.h <= 14; oy++) {
                if (badOpen.has("\u9014\u4E2D: " + t.name)) break;
                if (t.free.some(([x, y]) => at(x, oy + y)) || t.base.some(([x, y]) => !at(x, oy + y))) continue;
                let have = t.base.length, n = t.base.length, ok = true;
                const miss = [];
                for (const g2 of t.groups) {
                  const k = g2.c.filter(([x, y]) => at(x, oy + y)).length;
                  if (k === 4) have += 4;
                  else if (k === 0) miss.push(g2);
                  else {
                    ok = false;
                    break;
                  }
                  n += 4;
                }
                if (!ok || !miss.length || miss.length > Math.min(known.length - 1, Number(globalThis.__MIDMISS) || 3) || have < n * (Number(globalThis.__MIDHAVE) || 0.7)) continue;
                cand.push({ t, oy, miss, score: t.lines * 10 + have / n - miss.length * 0.01 });
              }
              cand.sort((a, b) => b.score - a.score);
              const treeMode = globalThis.__MIDMODE !== "fixed";
              if (treeMode && midKeep) {
                const t = MIDBOOKS.find((q) => q.name === midKeep);
                if (t && !t.free.some(([x, y]) => at(x, midKeepOy + y)) && !t.base.some(([x, y]) => !at(x, midKeepOy + y))) cand.length = 0;
                else midKeep = null;
              }
              for (const c2 of cand.slice(0, 12)) {
                const H22 = c2.oy + c2.t.h, empty = Array(H22).fill(0);
                for (const [x, y] of c2.t.slot) empty[c2.oy + y] |= 1 << x;
                const tpl = { rows: Array(Math.min(18, Math.max(H22 + 2, top + 4))).fill(0), empty, book: c2.miss.map((g2) => ({ t: g2.t, c: g2.c.map(([x, y]) => [x, y + c2.oy]) })), then: ["x"], name: "\u9014\u4E2D: " + c2.t.name, mid: true };
                let r = null;
                try {
                  r = import_quiz_core.default.movesFrom(tpl, bb, known, input.hold);
                } catch {
                }
                if (r && r.built && r.moves.some((m) => m.spin) && treeMode) {
                  midKeep = c2.t.name;
                  midKeepOy = c2.oy;
                  if (globalThis.__MIDDBG) globalThis.__MIDDBG({ name: c2.t.name, oy: c2.oy, miss: c2.miss.map((g2) => ({ t: g2.t, c: g2.c.map(([x, y]) => [x, y + c2.oy]) })), slot: c2.t.slot.map(([x, y]) => [x, y + c2.oy]), plan: r.moves });
                  break;
                }
                if (r && r.built && r.moves.some((m) => m.spin)) {
                  v3open = tpl;
                  v3moves = r.moves;
                  if (globalThis.__V3DBG) console.log("v3 mid template", tpl.name, c2.oy);
                  break;
                }
              }
            }
          }
          if (!fixed && V3LIB && !input.human && (v3open || fireLeft > 0)) {
            const known = [input.current, ...input.queue || []].filter(Boolean), bb = board.map((r) => r.map(Boolean)).reverse();
            let mv = null;
            if (v3open && v3moves && v3moves.length) {
              const m0 = v3moves[0], inHand = m0.hold ? String(input.hold || (input.queue || [])[0] || "").toLowerCase() : String(input.current).toLowerCase();
              if (inHand === m0.t && m0.cells.every(([x, y]) => !bb[y] || !bb[y][x])) mv = v3moves.shift();
              else v3moves = null;
            }
            if (!mv && v3open) {
              try {
                const r = import_quiz_core.default.movesFrom(v3open, bb, known, input.hold);
                if (r && r.moves.length) {
                  v3moves = r.moves;
                  mv = v3moves.shift();
                }
              } catch {
              }
            }
            if (!mv && !v3open) {
              try {
                mv = import_quiz_core.default.fireMove(bb, known, input.hold);
              } catch {
              }
            }
            if (mv) {
              let ok = false;
              try {
                import_ai_spin_planner.default.setTables(TABLES);
                const tf = board.map((r) => r.reduce((m, c2, x) => c2 ? m | 1 << x : m, 0)), want = mv.cells.map(([x, y]) => x + "," + (H2 - 1 - y)).sort().join(" ");
                ok = import_ai_spin_planner.default.placements(tf, mv.t, 4, 19, 8).some((q) => TABLES.shapes[mv.t][q.r].map(([cx, cy]) => q.x + cx + "," + (q.y + cy)).sort().join(" ") === want);
              } catch {
                ok = true;
              }
              if (!ok) {
                if (globalThis.__V3DBG) console.log("v3 move not reachable", v3open && v3open.name);
                if (v3open) badOpen.add(v3open.name);
                v3open = null;
                v3moves = null;
                mv = null;
                fireLeft = 0;
              }
            }
            if (mv && v3open && !mv.spin && mv.cells.some(([, y]) => y >= v3open.rows.length)) {
              if (globalThis.__V3DBG) console.log("v3 opener above its rows", v3open.name);
              v3open = null;
              v3moves = null;
              mv = null;
            }
            if (mv) {
              const name = v3open ? v3open.name : null;
              fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), spin: mv.spin ? 2 : 0, tpl: name && name.startsWith("\u9014\u4E2D: ") ? name : "\u958B\u5E55: " + (name || "\u6483\u3061\u5207\u308A") };
              if (mv.spin) {
                if (v3open) {
                  fireLeft = Math.max(0, (v3open.then || []).length - 1);
                  if (v3open.pc) pcChase = true;
                  v3open = null;
                } else fireLeft = Math.max(0, fireLeft - 1);
              }
            } else {
              if (globalThis.__V3DBG) console.log("v3 opener stops", v3open && v3open.name, import_quiz_core.default.WHY.w, known.join(""), input.hold);
              v3open = null;
              fireLeft = 0;
            }
          }
          const job = fixed ? null : import_ai_tree_planner.default.create(
            null,
            { board, falling: input.current, hold: input.hold || null, queue: (input.queue || []).slice(0, 13), holdAllowed: true, b2b: Math.max(0, input.b2b | 0), combo: Math.max(0, input.combo | 0) },
            { ...opts, ...like, ...fol0, ...fol, ...fol0.followKind || fol.followBias ? { maxTail: 5 } : {}, ...keepTpl ? { tplKeep: keepTpl } : {}, openers: openersNow(), openLive: live && !!openersNow(), ...midKeep && !tplDanger ? (() => {
              const K = Number(globalThis.__MIDK) || 2, nm = midKeep.replace(/ \(反転\)$/, "");
              return { tplOnly: [nm], tplKeep: nm, tplMin: 0, tplW: (opts.tplW || 30) * K, tplDone: (opts.tplDone || 300) * K };
            })() : {}, ...tplDanger ? { tplW: 0, tplDone: 0, tplKeep: null } : {}, ...input.human ? { maxTail: 2, pickBeta: 0 } : {}, ...input.rules || {}, ...opts.pcLoop ? { pcAttack: Math.max(10, Number(input.rules && input.rules.pcAttack) || 0) } : {}, ...opts.noPC ? { pcAttack: 0, pcB2B: 0 } : {}, ...input.opponent ? { oppRoom: Math.max(0, 20 - (Number(input.opponent.height) || 0) - (Number(input.opponent.incoming) || 0)) } : {}, ...input.mode === "40l" ? { ...SPRINT, ...input.linesLeft > 0 && (input.linesLeft <= 4 || (() => {
              let t = 0;
              for (let y = 0; y < H2; y++) if (board[y] && board[y].some(Boolean)) {
                t = H2 - y;
                break;
              }
              return t >= input.linesLeft;
            })()) ? SPRINT_END : {}, ...globalThis.__SPRINT_OVR || {} } : {}, slam: SLAM, holeSlot: !!globalThis.__holeSlot, holeK: Number(globalThis.__HOLEK) || 1, ms: 1e9, maxIters: input.human ? itersHuman : SLAM ? Math.min(itersOf(input), Number(globalThis.__SLAMITERS) || 400) : itersOf(input), incoming: inc, gRows: g, seed: (Date.now() & 65535) + 1 }
          );
          const conv = (p) => {
            if (!p) return null;
            const cells = TABLES.shapes[p.type][p.r].map(([cx, cy]) => [p.x + cx, H2 - 1 - (p.y + cy) + solid]);
            return { piece: p.type, usedHold: !!p.hold, cells, spin: p.spin | 0 };
          };
          let spent = 0;
          return {
            get done() {
              return !job || job.done;
            },
            get spent() {
              return spent;
            },
            step(ms = 4) {
              if (!job) return true;
              const t0 = performance.now();
              const d = job.step(ms);
              spent += performance.now() - t0;
              return d;
            },
            stop() {
              if (job) job.stop();
            },
            result() {
              if (fixed) return fixed;
              const r = job ? conv(job.result()) : null;
              if (r && job.tpl) r.tpl = job.tpl;
              if (r && midKeep && !fixed) r.tpl = "\u9014\u4E2D: " + midKeep;
              if (r && live && v3open) r.tpl = "\u958B\u5E55: " + v3open.name;
              keepTpl = job ? job.tpl || null : null;
              return r;
            }
            // tpl: the template v3 aims at (shown in vAR)
          };
        }
      };
    }
  });
})();
