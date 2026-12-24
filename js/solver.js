// Two-phase solver (Kociemba's method). Runs as a web worker.
if (typeof importScripts === 'function') importScripts('cube.js' + (self.location.search || ''));
(function (root) {
  'use strict';
  const Cube = root.Cube;
  const PHASE2 = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U* D* R2 F2 L2 B2
  let T = null;

  const pieceMoves = Cube.MOVES.map((_, m) => Cube.toPieces(Cube.move(Cube.SOLVED, m)));

  function rank(p) {
    let r = 0;
    for (let i = 0; i < p.length; i++) {
      let less = 0;
      for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) less++;
      r = r * (p.length - i) + less;
    }
    return r;
  }
  function unrank(r, n) {
    const d = [], left = [];
    for (let i = 1; i <= n; i++) { d.unshift(r % i); r = Math.floor(r / i); left.push(i - 1); }
    return d.map((k) => left.splice(k, 1)[0]);
  }
  const permute = (p, m) => m.map((from) => p[from]);

  function twistOf(co) { let r = 0; for (let i = 0; i < 7; i++) r = r * 3 + co[i]; return r; }
  function flipOf(eo) { let r = 0; for (let i = 0; i < 11; i++) r = r * 2 + eo[i]; return r; }

  function build() {
    const t = {};
    t.twist = new Uint16Array(2187 * 18);
    for (let c = 0; c < 2187; c++) {
      const co = []; let r = c, s = 0;
      for (let i = 0; i < 7; i++) { co.unshift(r % 3); s += r % 3; r = Math.floor(r / 3); }
      co.push((3 - (s % 3)) % 3);
      for (let m = 0; m < 18; m++) {
        const p = pieceMoves[m];
        t.twist[c * 18 + m] = twistOf(p.cp.map((from, i) => (co[from] + p.co[i]) % 3));
      }
    }
    t.flip = new Uint16Array(2048 * 18);
    for (let c = 0; c < 2048; c++) {
      const eo = []; let r = c, s = 0;
      for (let i = 0; i < 11; i++) { eo.unshift(r & 1); s ^= r & 1; r >>= 1; }
      eo.push(s);
      for (let m = 0; m < 18; m++) {
        const p = pieceMoves[m];
        t.flip[c * 18 + m] = flipOf(p.ep.map((from, i) => eo[from] ^ p.eo[i]));
      }
    }
    // Which 4 of the 12 places hold middle-layer edges, as a bit mask.
    t.sliceId = new Int16Array(4096).fill(-1);
    const masks = [];
    const home = 0xf00;
    masks.push(home); t.sliceId[home] = 0;
    for (let k = 0; k < 4096; k++) {
      let n = 0; for (let b = 0; b < 12; b++) n += (k >> b) & 1;
      if (n === 4 && k !== home) { t.sliceId[k] = masks.length; masks.push(k); }
    }
    t.slice = new Uint16Array(495 * 18);
    masks.forEach((mask, c) => {
      for (let m = 0; m < 18; m++) {
        let out = 0;
        pieceMoves[m].ep.forEach((from, i) => { if ((mask >> from) & 1) out |= 1 << i; });
        t.slice[c * 18 + m] = t.sliceId[out];
      }
    });
    t.corner = new Uint16Array(40320 * 10);
    t.edge = new Uint16Array(40320 * 10);
    for (let c = 0; c < 40320; c++) {
      const p = unrank(c, 8);
      for (let k = 0; k < 10; k++) {
        const pm = pieceMoves[PHASE2[k]];
        t.corner[c * 10 + k] = rank(permute(p, pm.cp));
        t.edge[c * 10 + k] = rank(permute(p, pm.ep.slice(0, 8)));
      }
    }
    t.mid = new Uint8Array(24 * 10);
    for (let c = 0; c < 24; c++) for (let k = 0; k < 10; k++)
      t.mid[c * 10 + k] = rank(permute(unrank(c, 4), pieceMoves[PHASE2[k]].ep.slice(8).map((x) => x - 8)));

    // Distance tables: fewest turns to bring a pair of coordinates home.
    const prune = (a, na, b, nb, moves) => {
      const d = new Int8Array(na * nb).fill(-1);
      let wave = [0]; d[0] = 0;
      for (let depth = 1; wave.length; depth++) {
        const next = [];
        for (const s of wave) {
          const x = Math.floor(s / nb), y = s % nb;
          for (let m = 0; m < moves; m++) {
            const q = a[x * moves + m] * nb + b[y * moves + m];
            if (d[q] < 0) { d[q] = depth; next.push(q); }
          }
        }
        wave = next;
      }
      return d;
    };
    t.pTwist = prune(t.twist, 2187, t.slice, 495, 18);
    t.pFlip = prune(t.flip, 2048, t.slice, 495, 18);
    t.pCorner = prune(t.corner, 40320, t.mid, 24, 10);
    t.pEdge = prune(t.edge, 40320, t.mid, 24, 10);
    return t;
  }

  // Same face twice, or opposite faces in the "wrong" order, is wasted work.
  const wasted = (f, last) => f === last || (last >= 0 && f % 3 === last % 3 && f < last);

  function solve(stickers, budget) {
    const start = Cube.toPieces(stickers);
    if (!start) return null;
    if (Cube.isSolved(stickers)) return [];
    if (!T) T = build();
    const t = T, stop = Date.now() + (budget || 1500);
    let best = null, limit = 30, halted = false, count = 0;
    const path = [];

    function phase2(c, e, s, left, last) {
      if (c === 0 && e === 0 && s === 0) return left === 0;
      if (Math.max(t.pCorner[c * 24 + s], t.pEdge[e * 24 + s]) > left) return false;
      for (let k = 0; k < 10; k++) {
        const m = PHASE2[k], f = Math.floor(m / 3);
        if (wasted(f, last)) continue;
        path.push(m);
        if (phase2(t.corner[c * 10 + k], t.edge[e * 10 + k], t.mid[s * 10 + k], left - 1, f)) return true;
        path.pop();
      }
      return false;
    }
    function tryPhase2(last) {
      let p = start;
      for (const m of path) {
        const q = pieceMoves[m];
        p = { cp: permute(p.cp, q.cp), ep: permute(p.ep, q.ep) };
      }
      const c = rank(p.cp), e = rank(p.ep.slice(0, 8)), s = rank(p.ep.slice(8).map((x) => x - 8));
      const used = path.length;
      const max = Math.min(limit - used, best ? 10 : 18);
      for (let n = Math.max(t.pCorner[c * 24 + s], t.pEdge[e * 24 + s]); n <= max; n++) {
        if (phase2(c, e, s, n, last)) {
          best = path.slice(); limit = best.length - 1;
          path.length = used;
          return;
        }
      }
    }
    function phase1(tw, fl, sl, left, last) {
      if (halted) return;
      if ((++count & 1023) === 0 && best && Date.now() > stop) { halted = true; return; }
      if (left === 0) { if (tw === 0 && fl === 0 && sl === 0) tryPhase2(last); return; }
      for (let m = 0; m < 18; m++) {
        const f = Math.floor(m / 3);
        if (wasted(f, last)) continue;
        const a = t.twist[tw * 18 + m], b = t.flip[fl * 18 + m], c = t.slice[sl * 18 + m];
        if (Math.max(t.pTwist[a * 495 + c], t.pFlip[b * 495 + c]) > left - 1) continue;
        path.push(m);
        phase1(a, b, c, left - 1, f);
        path.pop();
        if (halted) return;
      }
    }
    const tw = twistOf(start.co), fl = flipOf(start.eo);
    let mask = 0; start.ep.forEach((e, i) => { if (e >= 8) mask |= 1 << i; });
    const sl = t.sliceId[mask];
    for (let n = 0; n <= limit && !halted; n++) phase1(tw, fl, sl, n, -1);
    return best;
  }

  root.Solver = { solve, warm: () => { T = T || build(); } };
  if (typeof importScripts === 'function') {
    root.onmessage = (e) => {
      if (e.data.blocks) {
        if (!root.Block) importScripts('block.js' + (self.location.search || ''));
        root.postMessage({ id: e.data.id, moves: root.Block.find(e.data.n, e.data.stickers, e.data.blocks, e.data.budget) }); return;
      }
      const five = e.data.n === 5;
      if (five && !root.Solver5) importScripts('solver5.js' + (self.location.search || ''));
      if (e.data.warm) { root.Solver.warm(); if (five) root.Solver5.warm(); return; }
      root.postMessage({ id: e.data.id, moves: (five ? root.Solver5.solve : solve)(e.data.stickers, e.data.budget) });
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
