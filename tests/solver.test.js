// macOS: /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc tests/solver.test.js
load('js/cube.js'); load('js/solver.js');
const ok = (c, m) => { if (!c) throw new Error('FAIL ' + m); };
let s = Cube.SOLVED;
for (let i = 0; i < 6; i++) s = Cube.parse("R U R' U'").reduce(Cube.move, s);
ok(Cube.isSolved(s), 'sexy move x6'); ok(Cube.HOLDS.length === 24, 'holds');
// U: front goes left; R: front goes up; F: up goes right
ok(Cube.move(Cube.SOLVED, 0)[36] === 2, 'U'); ok(Cube.move(Cube.SOLVED, 3)[2] === 2, 'R'); ok(Cube.move(Cube.SOLVED, 6)[9] === 0, 'F');
// superflip has a known 20-turn optimum
const sf = Cube.parse("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2").reduce(Cube.move, Cube.SOLVED);
ok(sf[1] === 5 && sf[0] === 0 && sf[7] === 2, 'superflip pattern');
let t0 = Date.now(); Solver.warm(); print('tables ms', Date.now() - t0);
let max = 0, sum = 0, slow = 0; const N = 60;
for (let i = 0; i < N; i++) {
  const c = i ? Cube.scramble(i < 8 ? i : 30) : sf;
  const t = Date.now(), r = Solver.solve(c, 300); slow = Math.max(slow, Date.now() - t);
  ok(r && Cube.isSolved(r.reduce(Cube.move, c)), 'solve ' + i);
  max = Math.max(max, r.length); sum += r.length;
}
print('solved', N, 'max', max, 'avg', sum / N, 'slowest ms', slow);
print('all ok');
