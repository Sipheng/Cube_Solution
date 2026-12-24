load('js/cube.js'); load('js/block.js');
// Solve blocks one after another, as someone choosing them at random would.
const part = typeof arguments !== 'undefined' && arguments[0];
for (const [n, rounds, want] of [[3, 12, 8], [5, 8, 4]]) {
  if (part && part !== String(n)) continue;
  const g = Cube.size(n), stats = []; let slow = 0;
  for (let r = 0; r < rounds; r++) {
    // Any way of holding it must work, not only white on top.
    let state = Cube.apply(g.scramble(60), g.holds[r % 24]), kept = [];
    for (let k = 0; k < want; k++) {
      let at, tries = 0;
      do { at = Block.blockAt(g, Math.floor(Math.random() * 6 * g.area)); } while (++tries < 500 && ((at.length === 1 && at[0] % g.area === g.mid) || Block.home(g, state, at, at.map((p) => state[p]))));
      const colors = at.map((p) => state[p]), t = Date.now(), moves = Block.find(n, state, kept.concat([at]), 2000), ms = Date.now() - t;
      const s = (stats[k] = stats[k] || { ok: 0, no: 0, turns: 0, most: 0, ms: 0 }); s.ms = Math.max(s.ms, ms);
      if (!moves) { s.no++; break; }
      const keptColors = kept.map((a) => a.map((p) => state[p])), go = (a) => moves.reduce((x, m) => Block.follow(g, x, m), a);
      state = moves.reduce(g.move, state); const old = kept.map(go), now = go(at);
      if (now.some((p, i) => state[p] !== colors[i]) || !Block.home(g, state, now, colors)) throw new Error('FAIL block not home');
      old.forEach((a, i) => { if (!Block.home(g, state, a, keptColors[i])) throw new Error('FAIL moved a solved block'); });
      kept = old.concat([now]); s.ok++; s.turns += moves.length; s.most = Math.max(s.most, moves.length);
      if (k === 0 && moves.length > 4) throw new Error('FAIL too long for one block');
    }
  }
  stats.forEach((s, k) => print(`${n}x${n} block ${k + 1}: found ${s.ok}, not in time ${s.no}, average ${(s.turns / s.ok).toFixed(1)} turns, most ${s.most}, slowest ${s.ms}ms`));
  if (stats[0].no || stats[1].no || (n === 3 && stats[3].no)) throw new Error('FAIL gave up too early');
}
print('all ok');
