// Turns camera pixels into sticker colours.
(function (root) {
  'use strict';
  const Cube = root.Cube;
  // Typical webcam readings, in face order: white red green yellow orange blue
  const TYPICAL = [[200, 205, 212], [175, 35, 42], [35, 150, 80], [212, 208, 55], [235, 112, 38], [28, 80, 170]];

  function lab(rgb) {
    const [r, g, b] = rgb.map((v) => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; });
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // Brightness changes a lot as the cube tilts, so it counts for less than hue.
  const dist = (p, q) => Math.hypot(0.35 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]);
  const PRIORS = TYPICAL.map(lab);

  function classify(sample, refs) {
    let best = 0, d1 = Infinity, d2 = Infinity;
    refs.forEach((r, i) => {
      const d = dist(sample, r);
      if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
    });
    return { color: best, dist: d1, margin: d2 - d1 };
  }

  const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  // data: RGBA pixels of a size x size picture of the 3x3 square.
  function readGrid(data, size, n) {
    n = n || 3;
    const cell = size / n, area = n * n, cells = [];
    let spread = 0;
    const light = (x, y) => {
      const i = (Math.round(y) * size + Math.round(x)) * 4;
      return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
    };
    for (let k = 0; k < area; k++) {
      const x0 = (k % n) * cell, y0 = Math.floor(k / n) * cell;
      const ch = [[], [], []];
      for (let y = Math.ceil(y0 + cell * 0.28); y < y0 + cell * 0.72; y++)
        for (let x = Math.ceil(x0 + cell * 0.28); x < x0 + cell * 0.72; x++) {
          const i = (y * size + x) * 4;
          for (let c = 0; c < 3; c++) ch[c].push(data[i + c]);
        }
      const rgb = ch.map(median);
      const dev = ch.map((a, c) => a.reduce((s, v) => s + Math.abs(v - rgb[c]), 0) / a.length);
      spread = Math.max(spread, Math.max(...dev));
      cells.push({ rgb, lab: lab(rgb) });
    }
    // Is there a gap (dark line or colour change) between neighbouring cells?
    let seams = 0;
    for (let k = 0; k < area; k++) {
      const cx = (k % n + 0.5) * cell, cy = (Math.floor(k / n) + 0.5) * cell;
      for (const [dx, dy, next] of [[1, 0, k % n < n - 1 ? k + 1 : -1], [0, 1, k < area - n ? k + n : -1]]) {
        if (next < 0) continue;
        let low = 255;
        for (let o = -0.14; o <= 0.14; o += 0.02) low = Math.min(low, light(cx + dx * cell * (0.5 + o), cy + dy * cell * (0.5 + o)));
        const side = Math.min(light(cx, cy), light(cx + dx * cell, cy + dy * cell));
        if (side - low > 9 || dist(cells[k].lab, cells[next].lab) > 28) seams++;
      }
    }
    return { cells, spread, looksLikeCube: spread < 20 && seams >= 1.5 * n * (n - 1) };
  }

  // Least-cost matching for a square cost matrix (Hungarian method).
  function assign(cost) {
    const n = cost.length, u = new Float64Array(n + 1), v = new Float64Array(n + 1);
    const p = new Int32Array(n + 1), way = new Int32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0;
      const min = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
      do {
        used[j0] = 1;
        const i0 = p[j0]; let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (c < min[j]) { min[j] = c; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const out = new Array(n);
    for (let j = 1; j <= n; j++) out[p[j] - 1] = j - 1;
    return out;
  }

  // captures: 6 sides of lab samples, index = provisional side number.
  // Uses the fact that each kind of sticker (corner, edge...) comes in equal
  // numbers of every colour.
  function resolve(captures) {
    const area = captures[0].length, g = Cube.size(Math.sqrt(area)), mid = g.mid;
    const centres = captures.map((c) => c[mid]);
    const who = assign(centres.map((c) => PRIORS.map((p) => dist(c, p))));
    const faces = [];
    who.forEach((face, i) => { faces[face] = captures[i]; });
    let refs = faces.map((f) => f[mid]);
    const kinds = {}, spots = [];
    g.kind.forEach((k, i) => { if (i % area !== mid) { (kinds[k] = kinds[k] || []).push(i); spots.push(i); } });
    const sample = (i) => faces[Math.floor(i / area)][i % area];
    let state;
    for (let round = 0; round < 4; round++) {
      state = new Array(6 * area); for (let f = 0; f < 6; f++) state[g.centre(f)] = f;
      Object.values(kinds).forEach((list) => {
        const each = list.length / 6;
        const a = assign(list.map((i) => { const d = refs.map((r) => dist(sample(i), r)); return list.map((_, j) => d[Math.floor(j / each)]); }));
        list.forEach((i, k) => { state[i] = Math.floor(a[k] / each); });
      });
      refs = refs.map((_, c) => {
        const mine = []; state.forEach((v, i) => { if (v === c) mine.push(sample(i)); });
        return [0, 1, 2].map((x) => mine.reduce((s, m) => s + m[x], 0) / mine.length);
      });
    }
    const out = { n: g.n, refs, state, fixed: false, ok: false, unsure: [] };
    for (const i of spots) if (classify(sample(i), refs).margin < 8) out.unsure.push(i);
    let r = g.straighten(state);
    if (!r.states.length) {
      // Swap the least certain pairs of stickers until the cube is possible.
      const swaps = [];
      Object.values(kinds).forEach((list) => {
        for (const i of list) for (const j of list) if (i < j && state[i] !== state[j]) {
          const extra = dist(sample(i), refs[state[j]]) + dist(sample(j), refs[state[i]])
            - dist(sample(i), refs[state[i]]) - dist(sample(j), refs[state[j]]);
          if (extra < 45) swaps.push([extra, i, j]);
        }
      });
      swaps.sort((x, y) => x[0] - y[0]);
      for (const [, i, j] of swaps.slice(0, 60)) {
        const s = state.slice(); [s[i], s[j]] = [s[j], s[i]];
        const t = g.straighten(s);
        if (t.states.length) { r = t; out.fixed = true; break; }
      }
    }
    if (r.states.length) { out.state = r.states[0]; out.ok = r.states.length === 1; }
    if (r.turned) out.unsure = []; // positions moved when the sides were turned upright
    out.ambiguous = r.states.length > 1;
    out.certain = out.ok && r.possible === 1 && !out.fixed;
    return out;
  }

  root.Vision = { PRIORS, lab, dist, classify, readGrid, resolve };
})(typeof self !== 'undefined' ? self : globalThis);
