// Cube model. Stickers are numbered 0-53 in face order U R F D L B, each face
// read left-to-right, top-to-bottom as you look straight at it.
// Everything below is derived from sticker positions in space.
(function (root) {
  'use strict';
  const FACES = 'URFDLB';
  const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const PLACE = [
    (r, c) => [c - 1, 1, r - 1], (r, c) => [1, 1 - r, 1 - c], (r, c) => [c - 1, 1 - r, 1],
    (r, c) => [c - 1, -1, 1 - r], (r, c) => [-1, 1 - r, c - 1], (r, c) => [1 - c, 1 - r, -1],
  ];
  const STICKERS = [];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 9; i++)
    STICKERS.push({ pos: PLACE[f](Math.floor(i / 3), i % 3), n: NORMALS[f] });
  const key = (p, n) => p.join() + '|' + n.join();
  const LOOKUP = {};
  STICKERS.forEach((s, i) => { LOOKUP[key(s.pos, s.n)] = i; });

  // Quarter turn, clockwise as seen from outside along unit axis a.
  function quarter(v, a) {
    const d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
    const x = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
    return [0, 1, 2].map((i) => a[i] * d - x[i] + 0);
  }
  // perm[to] = from
  function turnPerm(a, whole) {
    const perm = new Array(54);
    STICKERS.forEach((s, i) => {
      const on = whole || s.pos[0] * a[0] + s.pos[1] * a[1] + s.pos[2] * a[2] === 1;
      perm[on ? LOOKUP[key(quarter(s.pos, a), quarter(s.n, a))] : i] = i;
    });
    return perm;
  }
  const apply = (state, perm) => perm.map((from) => state[from]);

  // Moves 0-17: face * 3 + (0 clockwise, 1 half, 2 counter-clockwise)
  const MOVES = [];
  for (let f = 0; f < 6; f++) {
    const q = turnPerm(NORMALS[f]);
    const h = apply(q, q);
    MOVES.push(q, h, apply(h, q));
  }
  const moveName = (m) => FACES[Math.floor(m / 3)] + ['', '2', "'"][m % 3];
  const move = (state, m) => apply(state, MOVES[m]);
  const parse = (text) => text.trim().split(/\s+/).filter(Boolean)
    .map((t) => FACES.indexOf(t[0]) * 3 + (t[1] === '2' ? 1 : t[1] === "'" ? 2 : 0));

  // The 24 ways to hold a cube, as sticker permutations.
  const HOLDS = [];
  (function () {
    const gens = [turnPerm(NORMALS[0], true), turnPerm(NORMALS[1], true)];
    const seen = new Set();
    const queue = [STICKERS.map((_, i) => i)];
    while (queue.length) {
      const p = queue.shift();
      if (seen.has(p.join())) continue;
      seen.add(p.join());
      HOLDS.push(p);
      gens.forEach((g) => queue.push(apply(p, g)));
    }
  })();
  const SOLVED = STICKERS.map((_, i) => Math.floor(i / 9));

  // Face numbers a quarter turn (clockwise, k times) of the picture of one face
  function rotateFace(nine, k) {
    let a = nine.slice();
    for (let i = 0; i < ((k % 4) + 4) % 4; i++) a = [6, 3, 0, 7, 4, 1, 8, 5, 2].map((j) => a[j]);
    return a;
  }

  const id = (s) => FACES.indexOf(s[0]) * 9 + Number(s[1]) - 1;
  const CORNERS = ['U9 R1 F3', 'U7 F1 L3', 'U1 L1 B3', 'U3 B1 R3', 'D3 F9 R7', 'D1 L9 F7', 'D7 B9 L7', 'D9 R9 B7']
    .map((s) => s.split(' ').map(id));
  const EDGES = ['U6 R2', 'U8 F2', 'U4 L2', 'U2 B2', 'D6 R8', 'D2 F8', 'D4 L8', 'D8 B8', 'F6 R4', 'F4 L6', 'B6 L4', 'B4 R6']
    .map((s) => s.split(' ').map(id));
  const CORNER_ID = {};
  CORNERS.forEach((c, i) => {
    const f = c.map((x) => Math.floor(x / 9));
    for (let o = 0; o < 3; o++) CORNER_ID[f[(3 - o) % 3] * 36 + f[(4 - o) % 3] * 6 + f[(5 - o) % 3]] = i * 3 + o;
  });
  const EDGE_ID = {};
  EDGES.forEach((e, i) => {
    const f = e.map((x) => Math.floor(x / 9));
    EDGE_ID[f[0] * 6 + f[1]] = i * 2;
    EDGE_ID[f[1] * 6 + f[0]] = i * 2 + 1;
  });

  function parity(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) if (p[j] > p[i]) s ^= 1;
    return s;
  }
  // Stickers (centres in standard places) -> pieces. Returns null if impossible.
  function toPieces(f) {
    const cp = [], co = [], ep = [], eo = [];
    let used = 0, twist = 0, flip = 0;
    for (const c of CORNERS) {
      const v = CORNER_ID[f[c[0]] * 36 + f[c[1]] * 6 + f[c[2]]];
      if (v === undefined) return null;
      const p = Math.floor(v / 3);
      if (used & (1 << p)) return null;
      used |= 1 << p; cp.push(p); co.push(v % 3); twist += v % 3;
    }
    used = 0;
    for (const e of EDGES) {
      const v = EDGE_ID[f[e[0]] * 6 + f[e[1]]];
      if (v === undefined) return null;
      const p = v >> 1;
      if (used & (1 << p)) return null;
      used |= 1 << p; ep.push(p); eo.push(v & 1); flip += v & 1;
    }
    if (twist % 3 || flip % 2 || parity(cp) !== parity(ep)) return null;
    return { cp, co, ep, eo };
  }

  // A photo of a face may be sideways or upside down. Try every combination and
  // keep the possible cubes that need the fewest faces turned.
  function straighten(state) {
    const spun = [];
    for (let f = 0; f < 6; f++) {
      spun.push([0, 1, 2, 3].map((k) => rotateFace(state.slice(f * 9, f * 9 + 9), k)));
    }
    let best = 7, found = new Map(), possible = 0;
    for (let n = 0; n < 4096; n++) {
      let cost = 0;
      for (let f = 0; f < 6; f++) if ((n >> (2 * f)) & 3) cost++;
      let s = [];
      for (let f = 0; f < 6; f++) s = s.concat(spun[f][(n >> (2 * f)) & 3]);
      if (!toPieces(s)) continue;
      possible++;
      if (cost > best) continue;
      if (cost < best) { best = cost; found = new Map(); }
      found.set(s.join(''), s);
    }
    return { states: [...found.values()], turned: best, possible };
  }

  function scramble(n) {
    let s = SOLVED.slice(), last = -1;
    for (let i = 0; i < n; i++) {
      let m;
      do { m = Math.floor(Math.random() * 18); } while (Math.floor(m / 3) % 3 === last % 3);
      last = Math.floor(m / 3);
      s = move(s, m);
    }
    return s;
  }
  const isSolved = (s) => s.every((c, i) => c === s[Math.floor(i / 9) * 9 + 4]);

  // ---------- the same model for other sizes ----------
  // Moves 0-17 turn the outer layer; 18-35 turn the outer two together.
  const sizes = {};
  function size(n) {
    if (sizes[n]) return sizes[n];
    const L = (n - 1) / 2, area = n * n, stickers = [], look = {};
    for (let f = 0; f < 6; f++) for (let i = 0; i < area; i++) {
      const r = Math.floor(i / n), c = i % n, at = PLACE[f](1, 1), dr = PLACE[f](2, 1), dc = PLACE[f](1, 2);
      stickers.push({ pos: at.map((x, k) => x * L + (dr[k] - x) * (r - L) + (dc[k] - x) * (c - L) + 0), n: NORMALS[f] });
    }
    stickers.forEach((s, i) => { look[key(s.pos, s.n)] = i; });
    const perm = (a, depth) => {
      const p = new Array(6 * area);
      stickers.forEach((s, i) => {
        const on = s.pos[0] * a[0] + s.pos[1] * a[1] + s.pos[2] * a[2] > L - depth;
        p[on ? look[key(quarter(s.pos, a), quarter(s.n, a))] : i] = i;
      });
      return p;
    };
    const moves = [];
    for (let depth = 1; depth <= (n > 3 ? 2 : 1); depth++) for (let f = 0; f < 6; f++) {
      const q = perm(NORMALS[f], depth), h = apply(q, q);
      moves.push(q, h, apply(h, q));
    }
    const ids = stickers.map((_, i) => i), holds = [], seen = new Set(), queue = [ids];
    const spinY = perm(NORMALS[0], n), spinX = perm(NORMALS[1], n);
    while (queue.length) {
      const p = queue.shift();
      if (seen.has(p.join())) continue;
      seen.add(p.join()); holds.push(p); queue.push(apply(p, spinY), apply(p, spinX));
    }
    const turns = [[...Array(area).keys()]];
    for (let k = 1; k < 4; k++) turns.push([...Array(area).keys()].map((i) => turns[k - 1][(n - 1 - i % n) * n + Math.floor(i / n)]));
    // Stickers that can swap places share a kind: corner, edge, centre...
    const kind = stickers.map((s) => s.pos.map(Math.abs).sort().join() + (s.pos.filter((x) => Math.abs(x) === L).length));
    // Corners, middle edges and fixed centres behave as a 3x3.
    const core = [];
    for (let f = 0; f < 6; f++) for (const r of [0, L, n - 1]) for (const c of [0, L, n - 1]) core.push(f * area + r * n + c);
    // Pairs of stickers on the outer edge pieces, always listed the same way round.
    const wings = [];
    if (n === 5) {
      const mate = (i) => stickers.findIndex((s, j) => j !== i && s.pos.join() === stickers[i].pos.join());
      const start = [1, mate(1)], got = new Set(), todo = [start];
      while (todo.length) {
        const w = todo.shift(); if (got.has(w[0])) continue;
        got.add(w[0]); wings.push(w);
        moves.forEach((p) => todo.push([p.indexOf(w[0]), p.indexOf(w[1])]));
      }
    }
    const mid = (area - 1) / 2;
    function valid(st) {
      if (st.some((x) => x < 0) || !toPieces(core.map((i) => st[i]))) return false;
      if (n === 3) return true;
      const used = new Set();
      for (const [a, b] of wings) {
        if (st[a] === st[b] || st[a] % 3 === st[b] % 3) return false;
        used.add(st[a] * 6 + st[b]);
      }
      return used.size === 24;
    }
    const g = {
      n, area, L, mid, stickers, moves, holds, turns, kind, core, wings, valid,
      solved: ids.map((i) => Math.floor(i / area)),
      move: (st, m) => apply(st, moves[m]),
      centre: (f) => f * area + mid,
      isSolved: (st) => st.every((c, i) => c === st[Math.floor(i / area) * area + mid]),
      scramble: (k) => { let st = g.solved; for (let i = 0; i < k; i++) st = apply(st, moves[Math.floor(Math.random() * moves.length)]); return st; },
      straighten: (st) => {
        const spun = [];
        for (let f = 0; f < 6; f++) spun.push(turns.map((t) => t.map((i) => st[f * area + i])));
        let best = 7, found = new Map(), possible = 0;
        for (let q = 0; q < 4096; q++) {
          const pick = [0, 1, 2, 3, 4, 5].map((f) => (q >> (2 * f)) & 3);
          if (!toPieces(core.map((i) => spun[Math.floor(i / area)][pick[Math.floor(i / area)]][i % area]))) continue;
          const s = [].concat(...pick.map((k, f) => spun[f][k]));
          if (!valid(s)) continue;
          possible++;
          const cost = pick.filter(Boolean).length;
          if (cost > best) continue;
          if (cost < best) { best = cost; found = new Map(); }
          found.set(s.join(''), s);
        }
        return { states: [...found.values()], turned: best, possible };
      },
    };
    return (sizes[n] = g);
  }

  root.Cube = { FACES, NORMALS, STICKERS, MOVES, HOLDS, SOLVED, apply, move, moveName, parse, rotateFace, toPieces, straighten, scramble, isSolved, size };
})(typeof self !== 'undefined' ? self : globalThis);
