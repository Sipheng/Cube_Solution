load('js/cube.js'); load('js/pose.js');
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
for (const [name, one, prev, need] of [['two or three sides', false, false, 0.97], ['one side, tracked', true, true, 0.95], ['one side, first look', true, false, 0.75]]) {
  let ok = 0; const N = 300;
  for (let i = 0; i < N; i++) {
    const state = Cube.scramble(25), base = mul(rx(Math.floor(Math.random() * 4) * Math.PI / 2), ry(Math.floor(Math.random() * 4) * Math.PI / 2));
    const R = mul(rz(rnd(0.5)), mul(rx(rnd(0.6)), mul(ry(rnd(0.6)), base)));
    let sides = [0, 1, 2, 3, 4, 5].map((f) => seen(state, R, f, 0.35)).filter(Boolean).sort((a, b) => b.z - a.z); if (one) sides = sides.slice(0, 1);
    const p = Pose.estimate(sides, prev ? { R: mul(rx(rnd(0.12)), mul(ry(rnd(0.12)), R)) } : null);
    if (Pose.angle(p.R, R) < 0.3) ok++;
  }
  print(`${name}: within 17 degrees ${ok}/${N}`); if (ok / N < need) throw new Error('FAIL ' + name);
}
// Start from the wrong tilt and keep watching: it must notice and correct itself.
{ let ok = 0, frames = 0; const N = 200;
  for (let i = 0; i < N; i++) {
    const state = Cube.scramble(25), tilt = 0.4 + Math.random() * 0.2, way = Math.random() * 6.28, R = (t) => mul(rx(tilt * Math.cos(way) + 0.05 * Math.sin(t)), ry(tilt * Math.sin(way)));
    const s0 = seen(state, R(0), 2, 0.35); if (!s0) { ok++; continue; }
    let old = Pose.estimate([s0], null); if (Pose.angle(old.R, R(0)) < 0.3) old = old.twin; old = { R: old.R, doubt: 0 };
    let t = 0; for (; t < 30; t++) { const s = seen(state, R(t), 2, 0.35); old = Pose.track([s], old); if (Pose.angle(old.R, R(t)) < 0.3) break; }
    if (t < 30) { ok++; frames += t; }
  }
  print(`wrong start corrected ${ok}/${N}, after ${(frames / ok).toFixed(1)} frames`); if (ok / N < 0.97) throw new Error('FAIL correct'); }
// behind(): the right side from the front is the left side from the back
const S = Pose.square([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
if (Pose.place(S, 1) !== 1 || Pose.place(Pose.behind(S), 1) !== 4 || Pose.place(Pose.behind(S), 2) !== 5 || Pose.place(Pose.behind(S), 0) !== 0) throw new Error('FAIL behind');
print('all ok');
