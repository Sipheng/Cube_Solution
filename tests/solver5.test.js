load('js/cube.js'); load('js/solver.js'); load('js/solver5.js');
const G = Cube.size(5); if (G.wings.length !== 24 || G.holds.length !== 24 || !G.valid(G.solved)) throw new Error('FAIL model');
let t = Date.now(); Solver.warm(); Solver5.warm(); print('tables', Date.now() - t, 'ms');
const N = 8; let sum = 0, worst = 0, max = 0;
for (let i = 0; i < N; i++) {
  const c = G.scramble(60); t = Date.now(); const r = Solver5.solve(c, 300), ms = Date.now() - t;
  print(i, r && r.length, 'turns', ms, 'ms', Solver5.info); if (!r) throw new Error('FAIL');
  sum += r.length; worst = Math.max(worst, ms); max = Math.max(max, r.length);
}
print('5x5 solved', N, 'average', (sum / N).toFixed(1), 'longest', max, 'slowest', worst, 'ms'); print('all ok');
