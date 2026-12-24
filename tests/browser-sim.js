// Load tests/render.js, then paste this into the page console to test without a cube: replaces the camera with a
// drawn cube and follows only the instructions shown on the page.
window.sim = (function () {
  const RGB = [[205, 208, 210], [170, 30, 40], [30, 145, 75], [205, 200, 45], [230, 105, 35], [25, 75, 165]];
  const NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
  const c = cv.getContext('2d'), out = { log: [], facing: null, n: 3 };
  // The cube drifts, sways and tilts the whole time, like one held in a hand.
  // out.hold is one of the 24 ways to hold it, as the camera sees it.
  out.state = null; out.sway = 1; out.hold = 0;
  const g = () => Cube.size(out.n), seenBy = (h) => Cube.apply(out.state, g().holds[h]);
  const facing = (f) => { const c = g().holds.map((h, i) => i).filter((i) => seenBy(i)[g().centre(2)] === f); return c[Math.floor(Math.random() * 4)]; };
  const poly = (q, col) => { c.fillStyle = col; c.beginPath(); q.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.fill(); };
  setInterval(() => {
    c.fillStyle = '#8a7f74'; c.fillRect(0, 0, 1280, 720);
    for (let i = 0; i < 14; i++) { c.fillStyle = `hsl(${i * 47},35%,${35 + i * 3}%)`; c.fillRect((i * 211) % 1200, (i * 137) % 640, 60 + i * 9, 40 + i * 7); }
    if (!out.state) return;
    const t = performance.now() / 1000, w = out.sway, st = seenBy(out.hold);
    const q = cubeQuads({ n: out.n, x: 640 + w * 90 * Math.sin(t * 1.3), y: 360 + w * 50 * Math.cos(t * 1.7), size: (95 + 12 * Math.sin(t)) * 3 / out.n, yaw: w * 0.4 * Math.sin(t * 1.9), pitch: w * (0.15 + 0.3 * Math.sin(t * 1.4)), roll: w * 0.12 * Math.sin(t * 2.1) });
    q.body.forEach((p) => poly(p, '#15161a'));
    q.stickers.forEach((s) => { const k = 0.9 + Math.random() * 0.05; poly(s.q, `rgb(${RGB[st[s.i]].map((v) => v * k)})`); });
  }, 40);
  navigator.mediaDevices.getUserMedia = async (q) => { out.facing = q.video.facingMode; return cv.captureStream(20); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const v = f(); if (v) return v; await wait(40); } return null; };
  const text = (id) => document.getElementById(id).textContent;
  const press = (label) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === label); if (!b) throw new Error('no button ' + label); b.click(); };
  // What each instruction means, written out separately from the app.
  const WORDS = [[/top (layer|two)/, 'U', 'left'], [/bottom (layer|two)/, 'D', 'right'], [/right side|on the right/, 'R', 'up'], [/left side|on the left/, 'L', 'down'],
    [/facing the camera|nearest the camera|back (layer|two)/, 'B', 'left'], [/facing you|nearest you|the front/, 'F', 'clockwise']];
  function obey(line, webcam) {
    const [, spot, cw] = WORDS.find(([re]) => re.test(line)), half = /halfway/.test(line);
    // Your right is the camera's left when you face each other.
    const cam = webcam ? { U: 'U', D: 'D', R: 'L', L: 'R', F: 'B', B: 'F' }[spot] : spot;
    const m = (/two/.test(line) ? 18 : 0) + 'URFDLB'.indexOf(cam) * 3 + (half ? 1 : line.endsWith(' ' + cw) ? 0 : 2);
    const st = g().move(seenBy(out.hold), m), back = []; g().holds[out.hold].forEach((from, to) => { back[from] = st[to]; });
    out.state = back;
  }
  // Does the wording name the place where that coloured side really is?
  out.right = (webcam) => {
    const f = NAMES.indexOf((text('small').match(/the (\w+) middle/) || [])[1]), st = seenBy(out.hold), at = [0, 1, 2, 3, 4, 5].find((x) => st[g().centre(x)] === f);
    const spot = (WORDS.find(([re]) => re.test(text('big'))) || [])[1];
    return spot === (webcam ? ['U', 'L', 'B', 'D', 'R', 'F'] : ['U', 'R', 'F', 'D', 'L', 'B'])[at];
  };
  // How long the wording takes to catch up after a sudden change of grip.
  out.lag = async (webcam, times) => {
    const lags = []; let slips = 0;
    for (let i = 0; i < times; i++) {
      out.hold = Math.floor(Math.random() * 24); const t = Date.now();
      const ok = await until(() => out.right(webcam), 3000); lags.push(ok ? Date.now() - t : 9999);
      for (let k = 0; k < 8; k++) { await wait(60); if (!out.right(webcam)) slips++; }
    }
    return { lags: lags.sort((a, b) => a - b), slips };
  };
  out.obey = obey;
  out.scan = async () => {
    out.n = out.n || 3; out.cube = g().scramble(60);
    press('Start camera'); out.state = out.cube; const t0 = Date.now();
    for (const f of [0, 3, 1, 4, 2, 5]) {
      out.hold = facing(f);
      const got = () => /^Working|^Turn (just )?the|^Roll/.test(text('big')) || [...document.querySelectorAll('#dots button.done')].some((b) => b.getAttribute('aria-label').includes(` ${NAMES[f]} `));
      if (!await until(got, 9000)) throw new Error(`stuck on ${NAMES[f]}: ${text('camTag')}`);
    }
    out.log.push(`all six in ${Date.now() - t0}ms: ${text('small')}`);
  };
  // Follows only the words, changing how the cube is held every few turns.
  // slip: how often (0-1) to make a random wrong turn instead.
  out.solve = async (webcam, limit, slip) => {
    const step = () => (text('small').match(/^Turn (\d+) of (\d+)/) || []);
    if (!await until(() => step()[1], 20000)) throw new Error('no plan: ' + text('big') + ' / ' + text('small'));
    out.log.push(`plan ${step()[2]} turns`); let n = 0, tilts = 0, wrong = 0; const took = []; const late = [];
    const all = () => out.state.every((c, i) => c === out.state[Math.floor(i / g().area) * g().area + g().mid]);
    while (text('big') !== 'Solved' && n < (limit || 999)) {
      const num = step()[1];
      if (n % 3 === 0) { out.hold = Math.floor(Math.random() * 24); await wait(150); }
      if (!await until(() => /Waiting for the turn|Make the turn/.test(text('camTag')), 6000)) throw new Error(`lost before turn ${num}: ${text('camTag')}`);
      await wait(n % 3 === 0 ? 900 : 120);
      if (slip && Math.random() < slip) {
        const m = Math.floor(Math.random() * g().moves.length), st = g().move(seenBy(out.hold), m), back = [], was = text('small').match(/of (\d+)/)[0] + text('big') + num, t = Date.now();
        g().holds[out.hold].forEach((from, to) => { back[from] = st[to]; }); out.state = back; wrong++; n++;
        const caught = () => /Saw that|Turn seen/.test(text('camTag')) || text('big') === 'Solved';
        for (let k = 0; !await until(caught, 2200); k++) { if (k > 6) throw new Error(`wrong turn not worked out: ${text('camTag')}`); out.hold = Math.floor(Math.random() * 24); }
        took.push(Date.now() - t); await wait(500); continue;
      }
      if (!out.right(webcam)) { // wording not caught up after a second: count it
        const t = Date.now(); late.push(await until(() => out.right(webcam), 5000) ? Date.now() - t : 9999);
        if (late[late.length - 1] === 9999) throw new Error(`wording stayed wrong at turn ${num}: ${text('big')} (${text('camTag')}) hold=${out.hold}`);
      }
      const right = out.right(webcam), held = out.hold, tagNow = text('camTag'), was = out.state;
      obey(text('big'), webcam); n++; const said = text('big');
      const done = () => text('big') === 'Solved' || step()[1] !== num;
      for (let k = 0; !await until(done, k ? 1500 : 1300); k++) { if (k > 6) { out.bad = { was, held, said, state: out.state }; throw new Error(`turn ${num} "${said}" right=${right} hold=${held} (${tagNow}): ${text('camTag')}`); } tilts++; out.hold = Math.floor(Math.random() * 24); }
    }
    // Past the limit: keep obeying the words, but press Done instead of waiting.
    if (n < 999 && text('big') !== 'Solved') { out.sway = 0.2; await wait(900); while (text('big') !== 'Solved' && n < 400) { obey(text('big'), webcam); n++; press('Done'); if (n % 10 === 0) await wait(60); } }
    out.log.push(`did ${n} turns, solved ${all()}, showed another side ${tilts} times, ${wrong} wrong turns worked out in ${took.join() || '-'}ms, wording late ${late.length ? late.join() + 'ms' : 'never'}`);
  };
  out.run = (webcam, limit, slip) => out.scan().then(() => out.solve(webcam, limit, slip)).catch((e) => out.log.push('FAIL ' + e.message));
  return out;
})();
