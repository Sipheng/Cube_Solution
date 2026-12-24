// 5x5 solver by reduction: gather the centres, join the edges, then finish the
// cube as a 3x3. Loaded by the solver worker when a 5x5 is scanned.
(function (root) {
  'use strict';
  const NOISE = 1.5, LIMIT = 90;
  const Cube = root.Cube, G = Cube.size(5);
  const faceOf = (m) => Math.floor((m % 18) / 3), wide = (m) => m >= 18, quarterTurn = (m) => m % 3 !== 1;
  // Moves on the same axis commute, so only try them in one order.
  const wasted = (m, last) => {
    if (last < 0) return false;
    const a = faceOf(m), b = faceOf(last);
    if (a % 3 !== b % 3) return false;
    const rank = (x) => (wide(x) ? 2 : 0) + (faceOf(x) > 2 ? 1 : 0);
    return rank(m) <= rank(last);
  };

  // ---------- centres ----------
  // Two sets of 24 centre stickers. Bit order puts U and D last so that later
  // stages, where those are done, only need small numbers.
  const ORDER = [1, 4, 2, 5, 0, 3];
  const SETS = [[6, 8, 16, 18], [7, 11, 13, 17]].map((spots) => [].concat(...ORDER.map((f) => spots.map((s) => f * 25 + s))));
  // For each set and move: where the bits of each byte go.
  const SHIFT = SETS.map((set) => G.moves.map((p) => {
    const to = new Array(24); set.forEach((st, bit) => { to[set.indexOf(p[st])] = bit; });
    const t = new Int32Array(768);
    for (let b = 0; b < 3; b++) for (let v = 0; v < 256; v++) { let o = 0; for (let k = 0; k < 8; k++) if ((v >> k) & 1) o |= 1 << to[b * 8 + k]; t[b * 256 + v] = o; }
    return t;
  }));
  const go = (t, v) => t[v & 255] | t[256 + ((v >> 8) & 255)] | t[512 + (v >> 16)];
  const all = [...Array(36).keys()];
  const STAGES = [
    { moves: all, colours: [0, 3], goal: 0xff0000 },                                              // white and yellow to top and bottom
    { moves: all.filter((m) => !wide(m) || !quarterTurn(m) || faceOf(m) % 3 === 0), colours: [1, 4], goal: 0x0000ff }, // red and orange to the sides
    { moves: all.filter((m) => !wide(m) || !quarterTurn(m)), colours: [0, 1, 2], goal: 0x0f0f0f }, // every centre home
  ];
  function table(stage, set) {
    const d = new Uint8Array(stage === 1 ? 65536 : 1 << 24).fill(255), S = STAGES[stage];
    let wave = [S.goal]; d[S.goal] = 0;
    for (let k = 1; wave.length; k++) {
      const next = [];
      for (const v of wave) for (const m of S.moves) { const w = go(SHIFT[set][m], v); if (d[w] === 255) { d[w] = k; next.push(w); } }
      wave = next;
    }
    return d;
  }
  let T = null;
  const warm = () => { T = T || [0, 1].map((s) => [table(s, 0), table(s, 1)]); near = near || TRIPLES.map(triple); };

  function centres(state, stage, wantOdd, last) {
    const S = STAGES[stage], [A, B] = T[stage], path = [];
    const mask = (set) => set.reduce((v, st, bit) => v | (S.colours.includes(state[st]) ? 1 << bit : 0), 0);
    const a0 = mask(SETS[0]), b0 = mask(SETS[1]);
    const ta = S.moves.map((m) => SHIFT[0][m]), tb = S.moves.map((m) => SHIFT[1][m]);
    // The turn count is about the sum of both distances less a few shared turns.
    let slack = 2, left0 = 0;
    function search(a, b, left, prev, odd) {
      if (A[a] === 0 && B[b] === 0 && (wantOdd === null || odd === wantOdd)) return true;
      if (left === 0) return false;
      for (let i = 0; i < S.moves.length; i++) {
        const m = S.moves[i]; if (wasted(m, prev)) continue;
        const na = go(ta[i], a), p = A[na]; if (p >= left) continue;
        const nb = go(tb[i], b), q = B[nb]; if (q >= left || p + q > left + slack) continue;
        if (--left0 < 0) return false;
        path.push(m);
        if (search(na, nb, left - 1, m, odd !== (wide(m) && quarterTurn(m)))) return true;
        path.pop();
      }
      return false;
    }
    // A few cubes are hard for one setting, so give each a limited try. After
    // that, start from one extra random turn, which makes it a different puzzle.
    for (let go1 = 0; go1 < 40; go1++) {
      slack = [2, 0, 1][go1 % 3]; left0 = 2500000; path.length = 0;
      let a = a0, b = b0, odd = false, prev = last;
      if (go1 >= 2) {
        const i = Math.floor(Math.random() * S.moves.length), m = S.moves[i]; if (wasted(m, last)) continue;
        a = go(ta[i], a); b = go(tb[i], b); odd = wide(m) && quarterTurn(m); prev = m; path.push(m);
      }
      for (let depth = Math.max(A[a], B[b]); depth < 24 && left0 > 0; depth++) if (search(a, b, depth, prev, odd)) return { path };
    }
    return null;
  }

  // Last centre stage. Six small counters (one per set and pair of opposite
  // sides, 70 values each); tables hold exact distances for three at a time.
  const LAST = STAGES[2].moves, FOUR = []; for (let v = 0; v < 256; v++) { let n = 0; for (let k = 0; k < 8; k++) n += (v >> k) & 1; if (n === 4) FOUR.push(v); }
  const STEP = [0, 1].flatMap((set) => [0, 1, 2].map((b) => LAST.map((m) => Uint8Array.from(FOUR, (v) => FOUR.indexOf((go(SHIFT[set][m], v << (8 * b)) >> (8 * b)) & 255)))));
  const HOME4 = FOUR.indexOf(0x0f);
  const TRIPLES = [[0, 1, 2], [3, 4, 5], [0, 3, 1], [2, 4, 5], [0, 3, 2], [1, 4, 5], [1, 4, 0], [2, 3, 5]];
  function triple([i, j, k]) {
    const d = new Uint8Array(343000).fill(99), g = (HOME4 * 70 + HOME4) * 70 + HOME4, P = STEP[i], Q = STEP[j], R = STEP[k];
    let wave = [g]; d[g] = 0;
    for (let n = 1; wave.length; n++) {
      const next = [];
      for (const s of wave) { const z = s % 70, y = Math.floor(s / 70) % 70, x = Math.floor(s / 4900); for (let m = 0; m < LAST.length; m++) { const w = (P[m][x] * 70 + Q[m][y]) * 70 + R[m][z]; if (d[w] === 99) { d[w] = n; next.push(w); } } }
      wave = next;
    }
    return d;
  }
  let near = null;
  function lastCentres(state, last) {
    const c0 = [0, 1].flatMap((set) => [0, 1, 2].map((b) => { let v = 0; for (let k = 0; k < 8; k++) if (state[SETS[set][b * 8 + k]] < 3) v |= 1 << k; return FOUR.indexOf(v); }));
    for (const width of [1500, 6000, 25000]) {
      let wave = [{ c: c0, m: last, prev: null }]; const seen = new Set();
      for (let depth = 0; depth < 30 && wave.length; depth++) {
        const end = wave.find((s) => s.c.every((x) => x === HOME4));
        if (end) { const path = []; for (let s = end; s.prev; s = s.prev) path.unshift(s.m); return { path }; }
        const bins = [];
        for (const s of wave) for (let i = 0; i < LAST.length; i++) {
          if (wasted(LAST[i], s.m)) continue;
          const c = [0, 1, 2, 3, 4, 5].map((q) => STEP[q][i][s.c[q]]), id = c.reduce((t, x) => t * 70 + x, 0);
          if (seen.has(id)) continue; seen.add(id);
          let rank = 0; TRIPLES.forEach(([x, y, z], q) => { rank += near[q][(c[x] * 70 + c[y]) * 70 + c[z]]; });
          (bins[rank] = bins[rank] || []).push({ c, m: LAST[i], prev: s });
        }
        wave = [];
        for (const bin of bins) if (bin) for (const s of bin) { if (wave.length >= width) break; wave.push(s); }
      }
    }
    return null;
  }

  // ---------- edges ----------
  const WING = G.wings, wingAt = {}; WING.forEach((w, i) => { wingAt[w[0]] = i * 2; wingAt[w[1]] = i * 2 + 1; });
  const wingId = {}; WING.forEach((w, i) => { wingId[G.solved[w[0]] * 6 + G.solved[w[1]]] = i; });
  // Middle edges: 12 places, piece * 2 + flipped.
  const MID = []; G.stickers.forEach((s, i) => { if (s.pos.filter((x) => Math.abs(x) === 2).length === 2 && s.pos.includes(0)) { const j = G.stickers.findIndex((t, k) => k > i && t.pos.join() === s.pos.join()); if (j > 0) MID.push([i, j]); } });
  const midId = {}; MID.forEach((e, i) => { const a = G.solved[e[0]], b = G.solved[e[1]]; midId[a * 6 + b] = i * 2; midId[b * 6 + a] = i * 2 + 1; });
  // 0-23 wings, 24-35 middle edges
  function edgesOf(st) {
    const e = new Uint8Array(36);
    WING.forEach(([a, b], i) => { e[i] = wingId[st[a] * 6 + st[b]]; });
    MID.forEach(([a, b], i) => { e[24 + i] = midId[st[a] * 6 + st[b]]; });
    return e;
  }
  const edgeMoves = G.moves.map((p) => {
    const from = new Uint8Array(36), flip = new Uint8Array(36);
    WING.forEach(([a], i) => { from[i] = wingAt[p[a]] >> 1; });
    MID.forEach(([a], i) => { MID.forEach((e, k) => { if (e[0] === p[a]) from[24 + i] = 24 + k; if (e[1] === p[a]) { from[24 + i] = 24 + k; flip[24 + i] = 1; } }); });
    return { from, flip };
  });
  const turnEdges = (e, m) => { const o = new Uint8Array(36), { from, flip } = edgeMoves[m]; for (let i = 0; i < 36; i++) o[i] = e[from[i]] ^ flip[i]; return o; };
  // For a wing place and what its middle edge holds: the wing that belongs there.
  const HOME = WING.map(([a, b]) => {
    const near = (i) => MID.findIndex((e) => e.some((x) => Math.floor(x / 25) === Math.floor(i / 25)) && e.some((x) => Math.floor(x / 25) === Math.floor(b / 25)));
    const slot = near(a), straight = Math.floor(MID[slot][0] / 25) === Math.floor(a / 25);
    const want = new Uint8Array(24);
    for (let v = 0; v < 24; v++) {
      const [p, q] = MID[v >> 1], c = (v & 1 ? [q, p] : [p, q]).map((x) => G.solved[x]);
      want[v] = wingId[straight ? c[0] * 6 + c[1] : c[1] * 6 + c[0]];
    }
    return { slot: 24 + slot, want };
  });
  function joined(e) { let n = 0; for (let i = 0; i < 24; i++) if (HOME[i].want[e[HOME[i].slot]] === e[i]) n++; return n; }
  const pairs = (e) => { let n = 0; for (let i = 0; i < 24; i++) if (HOME[i].want[e[HOME[i].slot]] === e[i]) for (let j = i + 1; j < 24; j++) if (HOME[j].slot === HOME[i].slot && HOME[j].want[e[HOME[j].slot]] === e[j]) n++; return n; };

  // Steps that leave the centres intact once the slices are back in line:
  // turn the two-layer slices freely, and move side faces only as "out, turn, back".
  const join = (list) => {
    const from = new Uint8Array(36), flip = new Uint8Array(36); for (let i = 0; i < 36; i++) from[i] = i;
    let f = from, x = flip;
    for (const m of list) { const nf = new Uint8Array(36), nx = new Uint8Array(36), q = edgeMoves[m]; for (let i = 0; i < 36; i++) { nf[i] = f[q.from[i]]; nx[i] = x[q.from[i]] ^ q.flip[i]; } f = nf; x = nx; }
    return { from: f, flip: x };
  };
  const inv = (m) => m - (m % 3) + 2 - (m % 3);
  const STEPS = [0, 1, 2].map((axis) => {
    const ends = [axis, axis + 3], sides = [0, 1, 2, 3, 4, 5].filter((f) => f % 3 !== axis), out = [];
    for (const f of ends) for (let t = 0; t < 3; t++) { out.push({ seq: [f * 3 + t], a: 0, b: 0 }); out.push({ seq: [18 + f * 3 + t], a: f === axis ? t + 1 : 0, b: f === axis ? 0 : t + 1 }); }
    for (const s of sides) for (let t = 0; t < 3; t++) {
      out.push({ seq: [s * 3 + t], a: 0, b: 0, still: true });
      for (const f of ends) for (let q = 0; q < 3; q++) out.push({ seq: [s * 3 + t, f * 3 + q, inv(s * 3 + t)], a: 0, b: 0 });
    }
    // Flips an edge in place; needed to join the last two.
    for (const s of sides) for (const r of sides) if (s % 3 !== r % 3) for (const t of [0, 2]) for (const q of [0, 2])
      for (const f of ends) for (let z = 0; z < 3; z++) out.push({ seq: [s * 3 + t, r * 3 + q, f * 3 + z, s * 3 + 2 - t, r * 3 + 2 - q], a: 0, b: 0, late: true });
    return out.map((o) => ({ ...o, ...join(o.seq), cost: o.seq.length }));
  });
  // How to put offset slices back in line, for judging progress.
  const BACK = [0, 1, 2].map((axis) => [...Array(16).keys()].map((k) => { const a = k >> 2, b = k & 3; return join([...(a ? [18 + axis * 3 + 3 - a] : []), ...(b ? [18 + (axis + 3) * 3 + 3 - b] : [])]); }));
  const through = (e, q) => { const o = new Uint8Array(36); for (let i = 0; i < 36; i++) o[i] = e[q.from[i]] ^ q.flip[i]; return o; };
  function edges(start, width) {
    // Beam search, one bucket per number of turns. axis -1: slices are in line.
    const buckets = [[{ e: start, axis: -1, a: 0, b: 0, n: joined(start), prev: null, seq: null }]];
    const seen = new Set();
    let best = null;
    for (let cost = 0; cost < LIMIT; cost++) {
      let list = buckets[cost]; if (!list) continue;
      buckets[cost] = null;
      list.sort((x, y) => y.score - x.score);
      // Keep some with layers offset and some in line; the last edges often need
      // several offset steps before anything looks better.
      let kept = 0; const share = [0, 0];
      for (const s of list) {
        if (kept >= width) break;
        const kind = s.a || s.b ? 1 : 0;
        if (share[kind] >= width / 2) continue;
        const id = String.fromCharCode(...s.e) + s.a + s.b + s.axis;
        if (seen.has(id)) continue; seen.add(id); kept++; share[kind]++;
        if (s.n === 24 && s.a === 0 && s.b === 0) { best = s; break; }
        for (let axis = 0; axis < 3; axis++) {
          if (s.axis >= 0 && s.axis !== axis) continue;
          for (const st of STEPS[axis]) {
            const line = s.a === 0 && s.b === 0;
            if (st.still && !line) continue;
            if (st.late && s.n < 16) continue;
            if (line && st.cost === 3) continue; // nothing new: same as single turns
            const e = new Uint8Array(36); for (let i = 0; i < 36; i++) e[i] = s.e[st.from[i]] ^ st.flip[i];
            const a = (s.a + st.a) & 3, b = (s.b + st.b) & 3, line2 = !a && !b, r = line2 ? e : through(e, BACK[axis][a * 4 + b]), n = joined(r);
            const at = cost + st.cost, off = (a ? 1 : 0) + (b ? 1 : 0);
            (buckets[at] = buckets[at] || []).push({ e, a, b, axis: a || b ? axis : -1, n, prev: s, seq: st.seq, score: n + pairs(r) * 0.5 - off * 0.4 + Math.random() * (n >= 18 ? NOISE : 0.3) });
          }
        }
      }
      if (best) break;
    }
    if (!best) return null;
    const path = []; for (let s = best; s.prev; s = s.prev) path.unshift(...s.seq);
    return path;
  }

  // Merge neighbouring turns of the same layers.
  function tidy(moves) {
    const out = [];
    for (const m of moves) {
      let k = out.length - 1;
      while (k >= 0 && faceOf(out[k]) % 3 === faceOf(m) % 3 && Math.floor(out[k] / 3) !== Math.floor(m / 3)) k--;
      if (k >= 0 && Math.floor(out[k] / 3) === Math.floor(m / 3)) {
        const t = (out[k] % 3 + m % 3 + 2) % 4;
        if (t === 0) out.splice(k, 1); else out[k] = m - (m % 3) + t - 1;
      } else out.push(m);
    }
    return out;
  }

  function solve(state, budget) {
    if (!G.valid(state)) return null;
    if (G.isSolved(state)) return [];
    warm();
    let s = state, moves = [];
    const play = (list) => { list.forEach((m) => { s = G.move(s, m); }); moves = moves.concat(list); };
    // Edges can only be joined if they are an even shuffle; each quarter turn of
    // two layers flips that, so it is put right while the centres are gathered.
    const odd = () => { const e = edgesOf(s); let q = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < i; j++) if (e[j] > e[i]) q ^= 1; return q === 1; };
    const lastOf = () => (moves.length ? moves[moves.length - 1] : -1);
    const info = [];
    for (let stage = 0; stage < 3; stage++) {
      const r = stage === 2 ? lastCentres(s, lastOf()) : centres(s, stage, stage === 1 ? odd() : null, lastOf());
      if (!r) return null;
      play(r.path); info.push(r.path.length);
    }
    const e = edges(edgesOf(s), 180) || edges(edgesOf(s), 400) || edges(edgesOf(s), 900);
    if (!e) return null;
    play(e); info.push(e.length);
    const last = root.Solver.solve(G.core.map((i) => s[i]), Math.min(budget || 800, 800));
    if (!last) return null;
    play(last); info.push(last.length);
    root.Solver5.info = info;
    moves = tidy(moves);
    return G.isSolved(moves.reduce(G.move, state)) ? moves : null;
  }
  root.Solver5 = { solve, warm };
})(typeof self !== 'undefined' ? self : globalThis);
