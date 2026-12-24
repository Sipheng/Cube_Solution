// Works out what the cube looks like now after turns nobody asked for.
(function (root) {
  'use strict';
  const { Cube, Pose } = root;
  const undo = (m) => m - (m % 3) + 2 - (m % 3);

  // Join neighbouring turns of the same layers: R then R is R2, R then R' is nothing.
  function tidy(moves) {
    const out = [], axis = (m) => Math.floor((m % 18) / 3) % 3, part = (m) => Math.floor(m / 3);
    for (const m of moves) {
      let k = out.length - 1;
      while (k >= 0 && axis(out[k]) === axis(m) && part(out[k]) !== part(m)) k--;
      if (k >= 0 && part(out[k]) === part(m)) {
        const t = (out[k] % 3 + m % 3 + 2) % 4;
        if (t === 0) out.splice(k, 1); else out[k] = m - (m % 3) + t - 1;
      } else out.push(m);
    }
    return out;
  }

  // Every different cube one more turn away from the given ones.
  function further(list, g, known) {
    const out = [];
    for (const c of list) g.moves.forEach((_, m) => {
      const state = g.move(c.state, m), id = state.join('');
      if (!known.has(id)) { known.add(id); out.push({ state, seq: c.seq.concat(m), id }); }
    });
    return out;
  }

  function Belief(n, state) {
    this.g = Cube.size(n); this.slip = n === 3 ? 0 : 1;
    this.known = new Set([state.join('')]); this.rings = [[{ state, seq: [], id: state.join('') }]];
    this.deep = n === 3 ? 3 : 2; // how many unseen turns it can untangle
    this.list = null; this.next = null; this.times = 0; this.lost = 0;
  }
  Belief.prototype.fitting = function (list, sides) {
    let best = [], low = Infinity;
    for (const c of list) {
      let miss = 0;
      for (const s of sides) { const m = Pose.fits(s, c.state, s.face).miss; if (m > this.slip) { miss = 99; break; } miss += m; }
      if (miss < low) { low = miss; best = []; }
      if (miss < 99 && miss === low) best.push(c);
    }
    // Near the end, different cubes can have the same six sides and differ only in how
    // the sides line up with each other, which needs two of them in one picture.
    if (best.length > 1 && best.length < 25 && sides.length > 1 && sides[1].corners) {
      const off = best.map((c) => Pose.clash(sides[0], sides[1], c.state)), min = Math.min(...off);
      if (min < 0.5) best = best.filter((_, i) => off[i] < min + 0.6);
    }
    return best;
  };
  // Feed it what the camera sees now. Returns the possible cubes, fewest turns first.
  Belief.prototype.see = function (sides) {
    let list = this.list ? this.fitting(this.list, sides) : [];
    // Turned again since: look one turn on from what was still possible.
    if (!list.length && this.list && this.list.length < 25) list = this.fitting(further(this.list, this.g, new Set()), sides);
    for (let d = 1; !list.length && d <= this.deep; d++) {
      if (!this.rings[d]) this.rings[d] = further(this.rings[d - 1], this.g, this.known);
      list = this.fitting(this.rings[d], sides);
    }
    // Only believe it once a few pictures in a row agree.
    const id = list.length + '|' + (list[0] ? list[0].id : '');
    this.times = id === this.next ? this.times + 1 : 1; this.next = id;
    if (!list.length) { this.lost++; return null; }
    this.lost = 0;
    if (this.times >= 3) this.list = list;
    return this.times >= 5 ? list : null;
  };
  root.Belief = Belief; Belief.tidy = tidy; Belief.undo = undo;
  // The turns still to do, starting from where those extra turns left the cube.
  Belief.patch = (seq, rest) => tidy(seq.slice().reverse().map(undo).concat(rest));
})(typeof self !== 'undefined' ? self : globalThis);
