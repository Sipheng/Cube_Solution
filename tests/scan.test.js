load('js/cube.js'); load('js/vision.js');
const ok = (c, m) => { if (!c) throw new Error('FAIL ' + m); };
let amb = 0;
for (let i = 0; i < 25; i++) {
  const c = Cube.scramble(30); let q = [];
  for (let f = 0; f < 6; f++) q = q.concat(Cube.rotateFace(c.slice(f * 9, f * 9 + 9), Math.floor(Math.random() * 4)));
  const r = Cube.straighten(q);
  ok(r.states.length >= 1, 'straighten');
  if (!r.states.some((x) => x.join() === c.join()) || r.states.length > 1) amb++;
}
print('random face rotations: ambiguous', amb, 'of 25');

// Simulated scans: tinted light, uneven brightness per face, noise, sideways faces.
const TRUE = [[205, 208, 210], [170, 30, 40], [30, 145, 75], [205, 200, 45], [230, 105, 35], [25, 75, 165]];
const rnd = (a) => (Math.random() * 2 - 1) * a;
function trial(noise, sideways) {
  const c = Cube.scramble(30), tint = [1 + rnd(0.1), 1, 1 + rnd(0.15)], caps = [];
  for (let f = 0; f < 6; f++) {
    const gain = 0.85 + Math.random() * 0.3;
    let n = c.slice(f * 9, f * 9 + 9); if (sideways) n = Cube.rotateFace(n, Math.floor(Math.random() * 4));
    caps.push(n.map((k) => { const g = gain * (1 + rnd(0.08)); return Vision.lab(TRUE[k].map((v, i) => Math.max(0, Math.min(255, v * g * tint[i] + rnd(noise))))); }));
  }
  const r = Vision.resolve(caps);
  return r.ok && r.state.join() === c.join();
}
for (const [noise, side, need] of [[6, false, 1], [6, true, 0.95], [16, false, 0.95]]) {
  let good = 0; const n = 40; for (let i = 0; i < n; i++) if (trial(noise, side)) good++;
  print('noise', noise, 'sideways', side, 'correct', good + '/' + n); ok(good / n >= need, 'scan accuracy');
}
// The same for a 5x5.
{ const g = Cube.size(5); let good = 0; const n = 10, t0 = Date.now();
  for (let q = 0; q < n; q++) { const c = g.scramble(60), caps = []; for (let f = 0; f < 6; f++) { const gain = 0.85 + Math.random() * 0.3, t = g.turns[Math.floor(Math.random() * 4)]; caps.push(t.map((i) => Vision.lab(TRUE[c[f * 25 + i]].map((v) => Math.min(255, v * gain * (1 + rnd(0.05)) + rnd(6)))))); }
    const r = Vision.resolve(caps); if (r.ok && r.state.join() === c.join()) good++; }
  print('5x5 correct', good + '/' + n, ((Date.now() - t0) / n | 0) + 'ms each'); ok(good >= 9, '5x5 scan'); }
// Synthetic pictures: a cube face is recognised, a blank wall is not.
function pic(paint) { const d = new Uint8ClampedArray(90 * 90 * 4); for (let y = 0; y < 90; y++) for (let x = 0; x < 90; x++) d.set([...paint(x, y), 255], (y * 90 + x) * 4); return Vision.readGrid(d, 90); }
const gap = (x, y) => x % 30 < 2 || x % 30 > 27 || y % 30 < 2 || y % 30 > 27;
ok(pic((x, y) => (gap(x, y) ? [20, 20, 20] : TRUE[0])).looksLikeCube, 'plain white face');
ok(pic((x, y) => TRUE[(Math.floor(x / 30) + Math.floor(y / 30) * 2) % 6]).looksLikeCube, 'stickerless face');
ok(!pic(() => TRUE[0]).looksLikeCube, 'blank wall');
print('all ok');
