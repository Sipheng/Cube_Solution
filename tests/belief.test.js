load('js/cube.js'); load('js/pose.js'); load('js/belief.js');
const pick = (n) => Math.floor(Math.random() * n);
const look = (g, st, f) => { const t = g.turns[pick(4)]; return { n: g.n, face: f, known: new Array(g.area).fill(true), colors: t.map((i) => st[f * g.area + i]) }; };
for (const [n, extra, N] of [[3, 1, 60], [3, 2, 60], [5, 1, 25], [5, 2, 8]]) {
  const g = Cube.size(n); let ok = 0, looks = 0, worst = 0;
  for (let i = 0; i < N; i++) {
    const start = g.scramble(40), seq = Array.from({ length: extra }, () => pick(g.moves.length)), real = seq.reduce(g.move, start);
    if (real.join() === start.join()) { ok++; continue; }
    const b = new Belief(n, start); let got = null, k = 0;
    for (; k < 12 && !got; k++) { const f = pick(6), sides = [look(g, real, f), look(g, real, (f + 1) % 6)]; for (let r = 0; r < 5; r++) { const t = Date.now(), l = sides.every((s) => Pose.fits(s, start, s.face).miss === 0) ? null : b.see(sides); worst = Math.max(worst, Date.now() - t); if (l && l.length === 1) got = l[0]; } }
    // The way on from there must undo exactly the extra turns.
    if (got && got.state.join() === real.join() && Belief.patch(got.seq, []).reduce(g.move, real).join() === start.join()) { ok++; looks += k; }
  }
  print(`${n}x${n}, ${extra} unexpected: worked out ${ok}/${N}, about ${(looks / ok).toFixed(1)} looks, slowest ${worst}ms`);
  if (ok / N < 0.85) throw new Error('FAIL');
}

// Nearly solved cubes, where different turns can leave the same six sides: only how the
// sides line up tells them apart. Uses cubes drawn at an angle, as the camera sees them.
const rnd = (a) => (Math.random() * 2 - 1) * a, rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]], ry = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]], rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
const mul = (A, B) => A.map((r) => [0, 1, 2].map((c) => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]));
// What the tracker would report for one side of a cube held at R.
function seen(state, R, f, noise) {
  const n = Pose.times(R, Cube.NORMALS[f]); if (n[2] < 0.35) return null;
  const s = 30, D = 14, put = (i) => { const q = Pose.times(R, Cube.STICKERS[f * 9 + i].pos.map((x, a) => x + Cube.NORMALS[f][a] * 0.5)), k = s * D / (D - q[2]); return [240 + q[0] * k + rnd(noise), 150 - q[1] * k + rnd(noise)]; };
  const pts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(put); let best = null;
  for (let k = 0; k < 4; k++) { const o = Cube.rotateFace([0, 1, 2, 3, 4, 5, 6, 7, 8], k), x = pts[o[5]][0] - pts[o[3]][0]; if (!best || x > best.x) best = { x, o }; }
  const points = best.o.map((i) => pts[i]), sum = (w) => [0, 1].map((a) => points.reduce((t, p, i) => t + p[a] * w(i % 3 - 1, Math.floor(i / 3) - 1), 0));
  const c = sum(() => 1 / 9), u = sum((i) => i / 6), v = sum((i, j) => j / 6);
  const side = { n: 3, points, known: new Array(9).fill(true), colors: best.o.map((i) => state[f * 9 + i]), corners: [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]].map(([i, j]) => [0, 1].map((a) => c[a] + i * u[a] + j * v[a])), z: n[2], face: f };
  side.turns = Pose.fits(side, state, f).turns; return side;
}
{ const g = Cube.size(3), N = 400; let ok = 0, wrong = 0;
  const solved = Array.from({ length: 54 }, (_, i) => Math.floor(i / 9));
  for (let i = 0; i < N; i++) {
    const start = Array.from({ length: 1 + pick(3) }, () => pick(18)).reduce(g.move, solved), real = g.move(start, pick(18)), b = new Belief(3, start); let got = null;
    for (let h = 0; h < 8 && !got; h++) {
      const base = mul(rx(pick(4) * Math.PI / 2), mul(ry(pick(4) * Math.PI / 2), rz(pick(4) * Math.PI / 2)));
      for (let t = 0; t < 25 && !got; t++) {
        const R = mul(rx(0.15 + 0.3 * Math.sin(t / 7)), mul(ry(0.4 * Math.sin(t / 5 + h)), base));
        const sides = [0, 1, 2, 3, 4, 5].map((f) => seen(real, R, f, 0.35)).filter(Boolean).sort((x, y) => y.z - x.z);
        const l = b.see(sides); if (l && l.length === 1) got = l[0];
      }
    }
    if (got) { if (got.state.join() === real.join()) ok++; else wrong++; }
  }
  print(`nearly solved: worked out ${ok}/${N}, wrongly ${wrong}`); if (ok / N < 0.98 || wrong > N / 100) throw new Error('FAIL nearly solved'); }
print('all ok');
