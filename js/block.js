// Finds the fewest turns that put chosen blocks in their places, whatever happens to
// the rest of the cube. A block is the list of sticker places it covers now.
(function (root) {
  'use strict';
  const Cube = root.Cube;

  const follow = (g, at, m) => at.map((p) => g.moves[m].indexOf(p));
  // The block a sticker belongs to.
  const blockAt = (g, sticker) => { const k = g.stickers[sticker].pos.join(), out = []; g.stickers.forEach((s, i) => { if (s.pos.join() === k) out.push(i); }); return out; };
  // In place: every sticker is on the side with the middle of its own colour.
  const home = (g, state, at, colors) => at.every((p, i) => state[g.centre(Math.floor(p / g.area))] === colors[i]);

  // Every place a block can get to, and where each turn sends it.
  function places(g, state, at) {
    const colors = at.map((p) => state[p]), list = [at], look = { [at.join()]: 0 }, go = g.moves.map(() => []);
    for (let i = 0; i < list.length; i++) g.moves.forEach((_, m) => {
      const to = follow(g, list[i], m), k = to.join();
      if (look[k] === undefined) { look[k] = list.length; list.push(to); }
      go[m][i] = look[k];
    });
    return { size: list.length, go, good: list.map((t) => home(g, state, t, colors)) };
  }
  // Turns needed for a few blocks together, from every arrangement of them.
  function table(group, count) {
    const total = group.reduce((t, b) => t * b.size, 1), far = new Uint8Array(total).fill(255);
    let edge = [];
    for (let s = 0; s < total; s++) { let x = s, ok = true; for (const b of group) { if (!b.good[x % b.size]) { ok = false; break; } x = Math.floor(x / b.size); } if (ok) { far[s] = 0; edge.push(s); } }
    for (let d = 1; edge.length; d++) {
      const next = [];
      for (const s of edge) for (let m = 0; m < count; m++) {
        let x = s, to = 0, k = 1;
        for (const b of group) { to += b.go[m][x % b.size] * k; x = Math.floor(x / b.size); k *= b.size; }
        if (far[to] === 255) { far[to] = d; next.push(to); }
      }
      edge = next;
    }
    return far;
  }

  // Returns the turns, or null if none were found in time.
  function find(n, state, blocks, ms) {
    const g = Cube.size(n), count = g.moves.length, end = Date.now() + ms, most = n === 3 ? 4 : 3;
    const all = blocks.map((at) => places(g, state, at)), groups = [];
    // The newest block goes in every spare seat, as it is the one out of place.
    for (let i = 0; i < all.length; i += most) groups.push(all.slice(i, i + most));
    const last = all[all.length - 1];
    groups.forEach((q) => { if (q.length < most && !q.includes(last)) q.push(last); });
    const far = groups.map((q) => table(q, count)), seat = groups.map((q) => q.map((b) => all.indexOf(b)));
    const cost = (pos) => {
      let top = 0;
      for (let i = 0; i < groups.length; i++) {
        let s = 0, k = 1;
        for (const j of seat[i]) { s += pos[j] * k; k *= all[j].size; }
        if (far[i][s] > top) top = far[i][s];
      }
      return top;
    };
    const path = []; let steps = 0, late = false;
    function dig(pos, left, prev) {
      if (cost(pos) > left) return false;
      if (!left) return true;
      if (!(++steps & 1023) && Date.now() > end) late = true;
      for (let m = 0; m < count && !late; m++) {
        const part = Math.floor(m / 3);
        // Turns about the same line can be done in any order: only try one order.
        if (prev >= 0 && part % 3 === prev % 3 && part <= prev) continue;
        path.push(m);
        if (dig(pos.map((p, j) => all[j].go[m][p]), left - 1, part)) return true;
        path.pop();
      }
      return false;
    }
    const start = all.map(() => 0);
    for (let d = cost(start); d < 30 && !late; d++) if (dig(start, d, -1)) return path;
    return null;
  }
  root.Block = { find, follow, blockAt, home };
})(typeof self !== 'undefined' ? self : globalThis);
