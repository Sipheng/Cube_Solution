// Finds cube sides anywhere in a picture, at any tilt.
// 1. Flat patches of colour with a four-sided shape are possible stickers.
// 2. A regular 3x3 or 5x5 pattern of them is a cube side.
(function (root) {
  'use strict';
  const { lab } = root.Vision;

  function patches(data, w, h, limit, out) {
    const n = w * h, mark = new Uint8Array(n), stack = new Int32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!x || !y || x === w - 1 || y === h - 1) { mark[p] = 1; continue; }
      const i = p * 4, r = w * 4;
      for (let c = 0; c < 3; c++) {
        const g = Math.abs(data[i + 4 + c] - data[i - 4 + c]) + Math.abs(data[i + r + c] - data[i - r + c]);
        if (g > limit) { mark[p] = 1; break; }
      }
    }
    const small = 24, big = Math.pow(Math.min(w, h) / 3.2, 2);
    for (let s = 0; s < n; s++) {
      if (mark[s]) continue;
      let top = 0, a = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
      stack[top++] = s; mark[s] = 1;
      while (top) {
        const p = stack[--top], x = p % w, y = (p - x) / w;
        a++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y;
        if (!mark[p + 1]) { mark[p + 1] = 1; stack[top++] = p + 1; }
        if (!mark[p - 1]) { mark[p - 1] = 1; stack[top++] = p - 1; }
        if (!mark[p + w]) { mark[p + w] = 1; stack[top++] = p + w; }
        if (!mark[p - w]) { mark[p - w] = 1; stack[top++] = p - w; }
      }
      if (a < small || a > big) continue;
      const x = sx / a, y = sy / a, vx = xx / a - x * x, vy = yy / a - y * y, vxy = xy / a - x * y;
      const det = vx * vy - vxy * vxy, tr = vx + vy;
      if (det <= 0) continue;
      // For any parallelogram, area = 12 * sqrt(det of its spread).
      const shape = a / (12 * Math.sqrt(det));
      if (shape < 0.72 || shape > 1.2) continue;
      if (tr * tr / det > 30) continue; // long thin strips
      const twin = out.find((b) => Math.hypot(b.x - x, b.y - y) < Math.sqrt(a) * 0.3);
      if (twin) { if (a > twin.a) Object.assign(twin, { x, y, a }); } else out.push({ x, y, a });
    }
  }

  // Best-fit straight grid through matched stickers: [column, row, patch].
  function fit(rows) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], X = [0, 0, 0], Y = [0, 0, 0];
    for (const [i, j, b] of rows) {
      const v = [1, i, j];
      for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[r][c] += v[r] * v[c]; X[r] += v[r] * b.x; Y[r] += v[r] * b.y; }
    }
    const det3 = (q) => q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
    const d = det3(A); if (Math.abs(d) < 1e-6) return null;
    const solve = (rhs) => [0, 1, 2].map((c) => det3(A.map((r, i) => r.map((v, k) => (k === c ? rhs[i] : v)))) / d);
    const x = solve(X), y = solve(Y);
    let err = 0;
    for (const [i, j, b] of rows) err += Math.hypot(x[0] + i * x[1] + j * x[2] - b.x, y[0] + i * y[1] + j * y[2] - b.y);
    return { c: [x[0], y[0]], u: [x[1], y[1]], v: [x[2], y[2]], err: err / rows.length };
  }

  const ENOUGH = { 3: 7, 5: 21 }, CLEAR = { 3: 8, 5: 23 };
  function grids(blobs) {
    const found = [], whole = new Set();
    blobs.forEach((c) => {
      if (whole.has(c)) return;
      const side = Math.sqrt(c.a);
      const pool = blobs.filter((b) => b.a > c.a * 0.4 && b.a < c.a * 2.5 && Math.abs(b.x - c.x) < side * 9 && Math.abs(b.y - c.y) < side * 9);
      if (pool.length < 7 || pool.length > 110) return;
      const near = pool.filter((b) => b !== c).map((b) => ({ x: b.x - c.x, y: b.y - c.y }))
        .map((d) => ({ ...d, l: Math.hypot(d.x, d.y) })).filter((d) => d.l < side * 3.2).sort((p, q) => p.l - q.l).slice(0, 8);
      const nearest = (x, y, reach) => { let best = null, d = reach; for (const b of pool) { const e = Math.abs(b.x - x) < d ? Math.hypot(b.x - x, b.y - y) : d; if (e < d) { d = e; best = b; } } return best; };
      for (const u of near) for (const v of near) {
        const cross = u.x * v.y - u.y * v.x;
        // One of the four equal ways to name rows and columns is enough.
        if (cross <= 0 || cross < u.l * v.l * 0.45 || u.x <= 0 || u.x < Math.abs(u.y)) continue;
        const cover = c.a / cross;
        if (cover < 0.3 || cover > 1.05) continue;
        const reach = Math.min(u.l, v.l);
        // Match the close neighbours, straighten the grid with them, then go wider.
        const close = [];
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const b = nearest(c.x + i * u.x + j * v.x, c.y + i * u.y + j * v.y, reach * 0.3); if (b) close.push([i, j, b]); }
        if (close.length < 4) continue;
        const g = fit(close); if (!g) continue;
        const map = {}; let total = 0;
        for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
          const b = nearest(g.c[0] + i * g.u[0] + j * g.v[0], g.c[1] + i * g.u[1] + j * g.v[1], reach * 0.36);
          if (b) { map[i * 100 + j] = b; total++; }
        }
        for (const n of [5, 3]) {
          if (total < ENOUGH[n]) continue;
          let full = false;
          for (let oj = 1 - n; oj <= 0; oj++) for (let oi = 1 - n; oi <= 0; oi++) {
            const hits = [], rows = [], mid = (n - 1) / 2;
            for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const b = map[(oi + i) * 100 + oj + j] || null; hits.push(b); if (b) rows.push([i - mid, j - mid, b]); }
            if (rows.length < ENOUGH[n]) continue;
            const mean = rows.reduce((t, r) => t + r[2].a, 0) / rows.length;
            if (rows.some((r) => r[2].a > mean * 1.8 || r[2].a < mean * 0.5)) continue;
            const f = fit(rows); if (!f) continue;
            const len = Math.min(Math.hypot(...f.u), Math.hypot(...f.v));
            if (f.err > len * 0.13) continue;
            found.push({ ...f, n, hits, count: rows.length, len, score: rows.length / (n * n) - f.err / len });
            if (n === 5 && rows.length >= 23) full = true;
          }
          if (full) { found[found.length - 1].hits.forEach((b) => b && whole.add(b)); break; }
        }
      }
    });
    found.sort((a, b) => b.n - a.n || b.score - a.score);
    const keep = [], used = new Set();
    for (const g of found) {
      if (g.hits.some((b) => b && used.has(b))) continue;
      g.hits.forEach((b) => b && used.add(b));
      // If the pattern fits just as well shifted along, it runs on past one side
      // (tiles, or two sides seen edge-on). Skip it and wait for a clearer view.
      const vague = found.some((k) => k.n === g.n && k.count >= CLEAR[g.n] && k.err < g.err + g.len * 0.03
        && Math.hypot(k.c[0] - g.c[0], k.c[1] - g.c[1]) > g.len * 0.6 && k.hits.filter((b) => b && g.hits.includes(b)).length >= 3);
      if (!vague) { keep.push(g); if (keep.length === 3) break; }
    }
    return keep;
  }

  function sample(data, w, h, x, y, r) {
    const ch = [[], [], []];
    for (let b = Math.max(0, Math.round(y - r)); b <= Math.min(h - 1, y + r); b++)
      for (let a = Math.max(0, Math.round(x - r)); a <= Math.min(w - 1, x + r); a++)
        for (let c = 0; c < 3; c++) ch[c].push(data[(b * w + a) * 4 + c]);
    return ch.map((v) => (v.length ? v.sort((p, q) => p - q)[v.length >> 1] : 0));
  }

  // Returns up to three sides: size n, n x n colours read left to right and top to
  // bottom as they appear, positions, and which stickers were clearly visible.
  function find(data, w, h) {
    const blobs = [];
    patches(data, w, h, 16, blobs); patches(data, w, h, 36, blobs);
    return grids(blobs).map((g) => {
      const { n, u, v, hits } = g, mid = (n - 1) / 2; // rows already run left to right
      const points = hits.map((b, k) => (b ? [b.x, b.y] : [0, 1].map((a) => g.c[a] + (k % n - mid) * u[a] + (Math.floor(k / n) - mid) * v[a])));
      const r = 0.2 * Math.min(Math.hypot(...u), Math.hypot(...v)), e = n / 2;
      const labs = points.map((p) => lab(sample(data, w, h, p[0], p[1], r)));
      const corners = [[-e, -e], [e, -e], [e, e], [-e, e]].map(([i, j]) => [0, 1].map((a) => g.c[a] + i * u[a] + j * v[a]));
      return { n, labs, points, corners, known: hits.map(Boolean), count: g.count, size: Math.abs(u[0] * v[1] - u[1] * v[0]) * n * n };
    }).sort((a, b) => b.size - a.size);
  }
  root.Tracker = { find };
})(typeof self !== 'undefined' ? self : globalThis);
