// Works out how the cube is being held from the sides the camera can see.
// Matrices are three rows; they take cube directions (white up, green front,
// red right) to camera directions (x right, y up, z towards the camera).
(function (root) {
  'use strict';
  const Cube = root.Cube;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const times = (R, v) => R.map((r) => dot(r, v));
  const angle = (A, B) => Math.acos(Math.max(-1, Math.min(1, (dot(A[0], B[0]) + dot(A[1], B[1]) + dot(A[2], B[2]) - 1) / 2)));

  // Which ways round could this side be, if the cube looks like `state`?
  function fits(side, state, face) {
    const g = Cube.size(side.n), all = g.turns.map((t, k) => ({ k, miss: t.filter((from, i) => side.known[i] && state[face * g.area + from] !== side.colors[i]).length }));
    const best = Math.min(...all.map((a) => a.miss));
    return { miss: best, turns: all.filter((a) => a.miss === best).map((a) => a.k) };
  }

  function options(side, face, k) {
    const n0 = side.n, g = Cube.size(n0), m0 = g.L, p = side.points, u = [0, 1].map((a) => (side.corners[1][a] - side.corners[0][a]) / n0), v = [0, 1].map((a) => (side.corners[3][a] - side.corners[0][a]) / n0);
    const A = u[0] * u[0] + u[1] * u[1], B = v[0] * v[0] + v[1] * v[1], C = u[0] * v[0] + u[1] * v[1];
    const s2 = (A + B + Math.sqrt((A - B) * (A - B) + 4 * C * C)) / 2, s = Math.sqrt(s2);
    const du = Math.sqrt(Math.max(0, s2 - A)), dv = Math.sqrt(Math.max(0, s2 - B)) * (C > 0 ? -1 : 1);
    const at = (i) => g.stickers[face * g.area + g.turns[k][i]].pos, mid = at(g.mid), n = Cube.NORMALS[face];
    const right = at(g.mid + 1).map((x, i) => x - mid[i]), down = at(g.mid + n0).map((x, i) => x - mid[i]);
    const c = [0, 1].map((a) => (side.corners[0][a] + side.corners[2][a]) / 2);
    const pair = [1, -1].map((sign) => {
      const U = [u[0] / s, -u[1] / s, sign * du / s], V = [v[0] / s, -v[1] / s, sign * dv / s], N = cross(V, U);
      const R = [0, 1, 2].map((r) => [0, 1, 2].map((x) => U[r] * right[x] + V[r] * down[x] + N[r] * n[x]));
      // The nearer half of a tilted side looks slightly bigger.
      let top = 0, low = 1e-9, mean = [0, 0]; const pull = [];
      for (let i = 0; i < g.area; i++) {
        const a = i % n0 - m0, b = Math.floor(i / n0) - m0, z = a * U[2] + b * V[2];
        pull.push([(a * u[0] + b * v[0]) * z, (a * u[1] + b * v[1]) * z]); mean = mean.map((m, q) => m + pull[i][q] / g.area);
      }
      for (let i = 0; i < g.area; i++) if (side.known[i]) for (let q = 0; q < 2; q++) {
        const flat = c[q] + (i % n0 - m0) * u[q] + (Math.floor(i / n0) - m0) * v[q], w = pull[i][q] - mean[q];
        top += (p[i][q] - flat) * w; low += w * w;
      }
      const off = times(R, n.map((x) => x * n0 / 2 * s));
      return { R, s, centre: [c[0] - off[0], c[1] + off[1]], face, near: Math.max(-1, Math.min(1, top / low * 4 * n0)) * Math.min(1, (du + Math.abs(dv)) / s) };
    });
    pair[0].twin = pair[1]; pair[1].twin = pair[0];
    return pair;
  }

  // How far off side g is from where it should be in the picture, if the cube is held
  // as in o (0 to 1).
  function astray(o, g) {
    const d = times(o.R, Cube.NORMALS[g.face].map((x) => x * g.n / 2 * o.s)), c = [0, 1].map((a) => (g.corners[0][a] + g.corners[2][a]) / 2);
    return Math.min(1, Math.hypot(o.centre[0] + d[0] - c[0], o.centre[1] - d[1] - c[1]) / (o.s * g.n * 0.67));
  }
  // Two sides seen at once must fit together on one cube, both in angle and in place.
  // How far they are from doing so if the cube looks like `state`; 0 is perfect.
  function clash(a, b, state) {
    let low = Math.PI;
    for (const k of fits(a, state, a.face).turns) for (const p of options(a, a.face, k)) {
      const off = 2 * astray(p, b);
      for (const j of fits(b, state, b.face).turns) for (const q of options(b, b.face, j)) low = Math.min(low, off + angle(p.R, q.R));
    }
    return low;
  }

  // sides: from the tracker, each with .face and .turns filled in. prev: last pose.
  function estimate(sides, prev) {
    let best = null, low = Infinity;
    const main = sides[0];
    if (!main) return null;
    for (const k of main.turns) for (const o of options(main, main.face, k)) {
      let cost = -0.5 * o.near + (prev ? Math.min(1.5, angle(prev.R, o.R)) : 0.3 * angle([[1, 0, 0], [0, 1, 0], [0, 0, 1]], o.R));
      for (const g of sides.slice(1)) {
        cost += 6 * astray(o, g) + (dot(o.R[2], Cube.NORMALS[g.face]) < 0 ? 3 : 0);
      }
      if (cost < low) { low = cost; best = o; }
    }
    return best;
  }

  // One side alone can look the same tilted towards you or away. Perspective tells
  // them apart, but weakly, so add it up over frames and switch if it disagrees.
  function track(sides, old) {
    const p = estimate(sides, old);
    if (!p) return null;
    p.doubt = sides.length > 1 ? 0 : ((old && old.doubt) || 0) * 0.85 + p.twin.near - p.near;
    if (p.doubt > 0.45 && angle(p.R, p.twin.R) > 0.35) return Object.assign(p.twin, { doubt: 0, jump: true });
    return p;
  }

  // Move part of the way from one pose to another.
  function blend(A, B, t) {
    if (angle(A, B) > 2.4) return B;
    const M = A.map((r, i) => r.map((x, j) => x + (B[i][j] - x) * t));
    const x = unit(M[0]), y = unit(M[1].map((q, i) => q - dot(M[1], x) * x[i]));
    return [x, y, cross(x, y)];
  }

  // The 24 straight-on ways to hold a cube.
  const SQUARE = [];
  Cube.NORMALS.forEach((x) => Cube.NORMALS.forEach((y) => { if (dot(x, y) === 0) SQUARE.push([x, y, cross(x, y)]); }));
  const alike = (A, B) => dot(A[0], B[0]) + dot(A[1], B[1]) + dot(A[2], B[2]);
  // Nearest straight hold. Sticks with the last one unless clearly past halfway.
  function square(R, last) {
    let best = SQUARE[0];
    for (const S of SQUARE) if (alike(R, S) > alike(R, best)) best = S;
    return last && alike(R, best) < alike(R, last) + 0.12 ? last : best;
  }
  // Where a cube side is in that hold: U R F D L B number.
  const place = (S, face) => { const n = times(S, Cube.NORMALS[face]); return Cube.NORMALS.findIndex((m) => dot(m, n) > 0.5); };
  // Seen from the other side of the cube.
  const behind = (R) => [R[0].map((x) => -x), R[1], R[2].map((x) => -x)];

  root.Pose = { fits, clash, estimate, track, blend, square, place, behind, angle, times, cross, unit, dot };
})(typeof self !== 'undefined' ? self : globalThis);
