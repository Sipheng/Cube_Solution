load('js/cube.js'); load('js/vision.js'); load('js/tracker.js'); load('tests/render.js');
const TRUE = [[205, 208, 210], [170, 30, 40], [30, 145, 75], [205, 200, 45], [230, 105, 35], [25, 75, 165]];
const W = 480, H = 300, R = Math.random, rnd = (a) => (R() * 2 - 1) * a;
function fill(px, q, col) {
  const ys = q.map((p) => p[1]);
  for (let y = Math.max(0, Math.ceil(Math.min(...ys))); y <= Math.min(H - 1, Math.max(...ys)); y++) {
    const xs = []; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; if ((p[1] <= y) !== (r[1] <= y)) xs.push(p[0] + (y - p[1]) / (r[1] - p[1]) * (r[0] - p[0])); });
    xs.sort((a, b) => a - b);
    for (let x = Math.max(0, Math.ceil(xs[0])); x <= Math.min(W - 1, xs[1]); x++) for (let c = 0; c < 3; c++) px[(y * W + x) * 3 + c] = col[c];
  }
}
function scene(o) {
  const px = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.set([120 + x * 0.1, 110 + y * 0.1, 100], (y * W + x) * 3);
  for (let i = 0; i < 25; i++) { const x = R() * W, y = R() * H, a = 8 + R() * 60, b = 8 + R() * 60; fill(px, [[x, y], [x + a, y + rnd(9)], [x + a, y + b], [x, y + b]], [R() * 255, R() * 255, R() * 255]); }
  if (o.keys) for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) fill(px, [[40 + i * 30, 60 + j * 30], [65 + i * 30, 60 + j * 30], [65 + i * 30, 85 + j * 30], [40 + i * 30, 85 + j * 30]], [215, 215, 215]);
  if (o.cube) { const g = cubeQuads(o); g.body.forEach((q) => fill(px, q, o.body)); g.stickers.forEach((s) => fill(px, s.q, TRUE[o.cube[s.i]].map((v) => v * o.light))); }
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (let c = 0; c < 3; c++) { // soft focus + grain
    const i = (y * W + x) * 3 + c; d[(y * W + x) * 4 + c] = (px[i] * 2 + px[i - 3] + px[i + 3] + px[i - W * 3] + px[i + W * 3]) / 6 + rnd(o.noise);
  }
  return d;
}
function run(name, n, make, need) {
  const o0 = need > 0; // plain grids need many more agreeing frames in the app
  let sides = 0, ok = 0, wrong = 0, ms = 0, worst = 0;
  for (let t = 0; t < n; t++) {
    const o = make(), d = scene(o), t0 = Date.now(), r = Tracker.find(d, W, H), e = Date.now() - t0; ms += e; worst = Math.max(worst, e);
    let hit = false;
    for (const s of r) if (s.known.every((k, i) => k || i === (s.n * s.n - 1) / 2)) { // what the app accepts
      sides++;
      const seen = s.labs.map((l) => Vision.classify(l, Vision.PRIORS).color);
      if (o.cube && [0, 1, 2, 3, 4, 5].some((f) => [0, 1, 2, 3].some((k) => Cube.size(o.n || 3).turns[k].map((q) => o.cube[f * s.n * s.n + q]).join() === seen.join() && s.n === (o.n || 3)))) hit = true; else { wrong++; if (o.cube) print('  misread', s.count, seen.join(''), 'light', o.light.toFixed(2), 'yaw', o.yaw.toFixed(2), 'pitch', o.pitch.toFixed(2), 'size', o.size | 0, 'n', s.n); }
    }
    if (hit) ok++;
  }
  print(`${name}: found ${ok}/${n}, wrong sides ${wrong}, avg ${(ms / n).toFixed(1)}ms worst ${worst}ms`);
  if (ok / n < need || wrong / n > (o0 ? 0.03 : 0.12)) throw new Error('FAIL ' + name);
}
const cube = (tilt, x) => () => { const size = 14 + R() * 26; return { cube: Cube.scramble(25), size, x: 120 + R() * 240, y: 110 + R() * 80, yaw: rnd(tilt), pitch: rnd(tilt), roll: rnd(0.6), body: [22, 22, 24], light: 0.8 + R() * 0.3, noise: 6, ...x }; };
const part = typeof arguments !== 'undefined' && arguments[0];
if (!part || part === 'a') { run('facing', 40, cube(0.3), 0.9); run('tilted', 80, cube(0.7), 0.65); run('stickerless', 40, cube(0.4, { half: 0.47, body: [70, 70, 72] }), 0.8); }
if (!part || part === 'b') { run('grainy', 40, cube(0.4, { noise: 14 }), 0.75); run('no cube', 40, () => ({ noise: 6 }), 0); run('keyboard', 40, () => ({ noise: 6, keys: true }), 0); }
const five = (tilt, x) => () => ({ ...cube(tilt, x)(), n: 5, cube: Cube.size(5).scramble(60), size: 10 + R() * 11 });
if (!part || part === 'c') { run('5x5 facing', 30, five(0.3), 0.85); run('5x5 tilted', 100, five(0.6), 0.5); run('5x5 stickerless', 25, five(0.3, { half: 0.46, body: [70, 70, 72] }), 0.7); }
print('all ok');
