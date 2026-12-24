(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
  const CSS = ['#f5f5f2', '#c71721', '#088f45', '#fad114', '#f56b0d', '#0d4fb8'];
  const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;
  // Order that needs the least handling, and how the cube sits for each side.
  const ORDER = [F, R, B, L, U, D];
  const LOOKS = { [F]: [0, 0], [R]: [-90, 0], [B]: [-180, 0], [L]: [-270, 0], [U]: [-360, 90], [D]: [-360, -90] };

  const view = new CubeView($('cube3d'));
  const video = $('video'), overlay = $('overlay'), feed = $('feed');
  const grab = document.createElement('canvas'); grab.width = grab.height = 150;
  const pen = grab.getContext('2d', { willReadFrequently: true });

  const app = {
    n: 3, other: 0, base: 0, belief: null, blocks: [], one: null, picked: null, pose: null, hold: null, holdAt: 0,
    mode: 'start', camera: false, mirror: false, facing: null, voice: false,
    captures: {}, retake: null, lastFace: null, scanState: null,
    refs: Vision.PRIORS, state: null, unsure: [], brush: 0,
    path: [], moves: [], step: -1, playAll: false, animStart: 0,
    square: false, readings: [], trail: [], good: 0, odd: 0, flashUntil: 0, message: '',
  };

  const cube = () => Cube.size(app.n);
  const label = () => `${app.n}×${app.n}`;

  // ---------- solver worker ----------
  const worker = new Worker('js/solver.js?v=12');
  let jobId = 0, jobDone = null;
  worker.postMessage({ warm: true });
  worker.onmessage = (e) => { if (e.data.id === jobId && jobDone) jobDone(e.data.moves); };
  worker.onerror = () => { if (app.mode === 'thinking') { setMode('review'); say('The solver stopped unexpectedly', 'Reload the page and try again.'); } };
  function solve(stickers, budget) {
    jobId++;
    return new Promise((done) => { jobDone = done; worker.postMessage({ id: jobId, n: app.n, stickers, budget: budget || 1200 }); });
  }

  // Turns that put the last of these blocks in place without disturbing the others.
  function solveBlocks(stickers, blocks, budget) {
    jobId++;
    return new Promise((done) => { jobDone = done; worker.postMessage({ id: jobId, n: app.n, stickers, blocks, budget }); });
  }

  // ---------- words ----------
  function say(big, small) {
    if ($('big').textContent !== big) $('big').textContent = big;
    if ($('small').textContent !== (small || '')) $('small').textContent = small || '';
  }
  function speak(text) {
    if (!app.voice || !window.speechSynthesis) return;
    speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }
  function tag(text, kind) { const t = $('camTag'); t.textContent = text; t.className = 'tag ' + (kind || ''); }
  function actions(list) {
    $('actions').replaceChildren(...list.map(([label, fn, kind, off]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.onclick = fn; b.disabled = !!off;
      if (kind) b.className = kind;
      return b;
    }));
  }
  // Turns are worded from where you are: [one layer, two layers together].
  const PARTS = {
    U: ['the top layer', 'the top two layers'], D: ['the bottom layer', 'the bottom two layers'],
    R: ['the right side', 'the two layers on the right'], L: ['the left side', 'the two layers on the left'],
    F: ['the front', 'the front two layers'], B: ['the back layer', 'the back two layers'],
  };
  const WEBCAM = { F: ['the side facing you', 'the two layers nearest you'], B: ['the side facing the camera', 'the two layers nearest the camera'] };
  const WAYS = { U: ['to the left', 'to the right'], D: ['to the right', 'to the left'], R: ['up', 'down'], L: ['down', 'up'], F: ['clockwise', 'anticlockwise'], B: ['to the left', 'to the right'] };
  const splitMove = (m) => ({ wide: m >= 18, face: Math.floor((m % 18) / 3), half: m % 3 === 1, sign: m % 3 === 2 ? -1 : 1 });
  function wording(m) {
    const { wide, face, half, sign } = splitMove(m);
    const spot = Cube.FACES[app.hold ? Pose.place(app.hold, face) : face];
    const part = ((app.camera && app.mirror && WEBCAM[spot]) || PARTS[spot])[wide ? 1 : 0];
    const verb = spot === 'B' && !half ? 'Roll' : 'Turn';
    // Facing a webcam, the camera sees the far side go the other way, so say whose side.
    if (app.camera && app.mirror && !half && 'UDRL'.includes(spot)) return `Turn ${app.n > 3 && !wide ? 'just ' : ''}${part} so your side goes ${WAYS[spot][sign > 0 ? 0 : 1].replace('to the ', '')}`;
    return `${verb} ${app.n > 3 && !wide ? 'just ' : ''}${part} ${half ? 'halfway round' : WAYS[spot][sign > 0 ? 0 : 1]}`;
  }

  // ---------- modes ----------
  function setMode(mode) {
    app.mode = mode; document.body.dataset.mode = mode === 'pick' ? 'solve' : mode; document.body.dataset.cam = app.camera ? 'on' : 'off';
    app.readings = []; app.good = 0; app.odd = 0; app.trail = []; app.animStart = performance.now();
    view.turn = null; view.arrow = null; view.pose = null; view.drag = { yaw: 0, pitch: 0 };
    view.mirror = mode === 'scan' && app.mirror;
    $('netWrap').hidden = mode !== 'review';
    $('cover').hidden = app.camera || mode === 'review' || mode === 'thinking' || mode === 'solve' || mode === 'pick' || mode === 'done';
    if (mode !== 'solve' && mode !== 'pick' && mode !== 'done') { app.blocks = []; app.one = null; }
    view.focus = null; view.onpick = mode === 'pick' ? choose : null; $('one').hidden = true;
    $('flip').hidden = !app.camera || mode === 'review' || (app.cameras || []).length < 2;
    $('dots').replaceChildren();
    if (mode === 'solve') keepAwake();
  }
  async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ } }

  function toStart() {
    stopCamera();
    Object.assign(app, { n: 3, pose: null, hold: null, captures: {}, retake: null, lastFace: null, refs: Vision.PRIORS, state: null, unsure: [], moves: [], path: [], step: -1, playAll: false });
    setMode('start');
    view.state = Cube.scramble(25);
    $('cubeTag').textContent = '3D guide'; tag('Camera');
    say('Show your cube to the camera', 'It finds the cube and reads all six sides as you turn it.');
    actions([]);
  }

  // ---------- camera ----------
  let camTicket = 0;
  async function startCamera(facing, deviceId) {
    const ticket = ++camTicket;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $('camNote').textContent = 'This browser cannot open a camera here. Open the page over https, or enter the colours by hand.';
      return false;
    }
    $('camNote').textContent = 'Allow the camera when your browser asks.';
    stopTracks();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: facing }), width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch (e) {
      if (ticket !== camTicket) return false;
      app.camera = false;
      $('camNote').textContent = e.name === 'NotAllowedError'
        ? 'The camera is blocked. Allow it in your browser’s site settings, then press Start camera.'
        : e.name === 'NotFoundError' ? 'No camera found. You can enter the colours by hand.'
          : 'The camera did not start. Close other apps that use it, then try again.';
      return false;
    }
    if (ticket !== camTicket) { stream.getTracks().forEach((t) => t.stop()); return false; }
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* autoplay attribute covers this */ }
    const got = stream.getVideoTracks()[0].getSettings().facingMode;
    app.facing = got || facing;
    app.mirror = got ? got !== 'environment' : !/Android|iPhone|iPad/i.test(navigator.userAgent) || facing === 'user';
    app.camera = true;
    stream.getVideoTracks()[0].onended = () => { if (video.srcObject === stream) { app.camera = false; tag('Camera stopped', 'warn'); } };
    feed.classList.toggle('mirror', app.mirror);
    app.deviceId = stream.getVideoTracks()[0].getSettings().deviceId;
    try { app.cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch (e) { app.cameras = []; }
    if (ticket !== camTicket) return false;
    return true;
  }
  function stopTracks() { if (video.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; } }
  function stopCamera() { camTicket++; stopTracks(); app.camera = false; }

  function squareOnScreen() {
    const w = feed.clientWidth, h = feed.clientHeight, s = Math.min(w, h) * 0.62;
    return { w, h, s, x: (w - s) / 2, y: (h - s) / 2 };
  }
  const eyeCanvas = document.createElement('canvas'), eyePen = eyeCanvas.getContext('2d', { willReadFrequently: true });
  // Every cube side in view: nine colours, where they are on screen, and which
  // stickers are clearly visible.
  function look() {
    if (!app.camera || video.readyState < 2 || !video.videoWidth) return null;
    const q = squareOnScreen(), vw = video.videoWidth, vh = video.videoHeight, k = Math.max(q.w / vw, q.h / vh);
    let sides;
    if (app.square) {
      const size = q.s / k, n = app.n;
      pen.drawImage(video, (vw - size) / 2, (vh - size) / 2, size, size, 0, 0, 150, 150);
      const g = Vision.readGrid(pen.getImageData(0, 0, 150, 150).data, 150, n), c = q.s / n;
      sides = !g.looksLikeCube ? [] : [{
        n, labs: g.cells.map((x) => x.lab), known: new Array(n * n).fill(true), count: n * n,
        points: g.cells.map((_, i) => [q.x + (i % n + 0.5) * c, q.y + (Math.floor(i / n) + 0.5) * c]),
        corners: [[q.x, q.y], [q.x + q.s, q.y], [q.x + q.s, q.y + q.s], [q.x, q.y + q.s]],
      }];
    } else {
      const z = 480 / Math.max(vw, vh), w = Math.round(vw * z), h = Math.round(vh * z);
      if (eyeCanvas.width !== w || eyeCanvas.height !== h) { eyeCanvas.width = w; eyeCanvas.height = h; }
      eyePen.drawImage(video, 0, 0, w, h); // the whole picture, even parts cropped on screen
      sides = Tracker.find(eyePen.getImageData(0, 0, w, h).data, w, h);
      sides.forEach((s) => { ['points', 'corners'].forEach((n) => { s[n] = s[n].map((p) => [p[0] / z * k + (q.w - vw * k) / 2, p[1] / z * k + (q.h - vh * k) / 2]); }); });
    }
    sides.forEach((s) => { s.colors = s.labs.map((c) => Vision.classify(c, app.refs).color); });
    return sides;
  }
  function drawOverlay(sides, good) {
    const q = squareOnScreen(), r = Math.min(2, window.devicePixelRatio || 1), c = overlay.getContext('2d');
    if (overlay.width !== Math.round(q.w * r) || overlay.height !== Math.round(q.h * r)) { overlay.width = Math.round(q.w * r); overlay.height = Math.round(q.h * r); }
    c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, q.w, q.h);
    if (!app.camera || app.mode === 'review' || app.mode === 'done') return;
    if (app.square) {
      c.fillStyle = 'rgba(14,16,20,.45)'; c.beginPath(); c.rect(0, 0, q.w, q.h); c.rect(q.x, q.y, q.s, q.s); c.fill('evenodd');
      c.lineWidth = 2; c.strokeStyle = '#fff'; c.strokeRect(q.x, q.y, q.s, q.s);
    }
    // Keep the last outline briefly so it does not flicker between frames.
    const now = performance.now();
    if (sides && sides.length) app.trail = [now, sides];
    const show = app.trail.length && now - app.trail[0] < 250 ? app.trail[1] : [];
    for (const s of show) {
      c.lineJoin = 'round'; c.lineWidth = Math.max(2, Math.min(4, q.w / 90)); c.strokeStyle = good ? '#3ddc84' : '#fff';
      c.beginPath(); s.corners.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.stroke();
      const cell = Math.hypot(s.points[1][0] - s.points[0][0], s.points[1][1] - s.points[0][1]), mid = (s.n * s.n - 1) / 2;
      s.points.forEach((p, i) => {
        if (!s.known[i] && i !== mid) return;
        c.beginPath(); c.arc(p[0], p[1], Math.max(2.5, cell * 0.15), 0, 7); c.fillStyle = CSS[s.colors[i]]; c.fill();
        c.lineWidth = Math.min(2, cell * 0.08); c.strokeStyle = '#14161a'; c.stroke();
      });
    }
    if (app.mode === 'solve' && app.step >= 0 && app.pose && now - app.pose.seen < 400 && !good) drawTurn(c);
  }

  // ---------- scanning ----------
  function beginScan(note) {
    app.captures = {}; app.retake = null; app.lastFace = null; app.refs = Vision.PRIORS; app.unsure = []; app.square = false; app.n = 3; app.other = 0;
    setMode('scan'); scanPrompt(true);
    if (typeof note === 'string') { $('small').textContent = note; speak(note); }
  }
  const nextFace = () => (app.retake !== null ? app.retake : ORDER.find((f) => !app.captures[f]));
  function scanPrompt(aloud) {
    const f = nextFace(), n = Object.keys(app.captures).length;
    const g = cube(), s = g.solved.map(() => -1);
    for (let i = 0; i < 6; i++) { s[g.centre(i)] = i; if (app.captures[i]) app.captures[i].colors.forEach((c, k) => { s[i * g.area + k] = c; }); }
    view.state = s; app.animStart = performance.now();
    const line = n ? `Now turn to the ${NAMES[f]} side` : 'Turn your cube in front of the camera';
    say(line, n ? `${label()} cube. ${n} of 6 sides read. Any order works, and it can be tilted.` : 'It works out if it is 3×3 or 5×5. Show all six sides, fingers off the stickers.');
    $('cubeTag').textContent = app.mirror ? 'One way to turn it, mirrored like the camera' : 'One way to turn it';
    if (aloud) speak(line);
    $('dots').replaceChildren(...ORDER.map((k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.style.background = CSS[k]; b.textContent = app.captures[k] ? '✓' : '';
      b.className = (app.captures[k] ? 'done ' : '') + (k === f ? 'now ' : '') + ([1, 2, 5].includes(k) ? 'light' : '');
      b.setAttribute('aria-label', app.captures[k] ? `Scan the ${NAMES[k]} side again` : `Scan the ${NAMES[k]} side`);
      b.onclick = () => { app.retake = k; delete app.captures[k]; app.readings = []; scanPrompt(true); };
      return b;
    }));
    actions([[app.square ? 'Find it for me' : 'Not finding it? Use a square', () => { app.square = !app.square; app.readings = []; app.trail = []; scanPrompt(false); }],
      ...(app.square && !n ? [[`Size: ${label()}`, () => { app.n = 8 - app.n; scanPrompt(false); }]] : [])]);
  }
  // Line two readings of a side up, trying all four rotations.
  function align(labs, base) {
    let best = null;
    for (const t of cube().turns) {
      const d = t.map((from, i) => Vision.dist(labs[from], base[i])), same = d.filter((x) => x < 17).length, sum = d.reduce((a, x) => a + x, 0);
      if (!best || same > best.same || (same === best.same && sum < best.sum)) best = { same, sum, labs: t.map((from) => labs[from]) };
    }
    return best;
  }
  // Which side is this? It is one we have if the pattern or the middle matches.
  function sideOf(labs) {
    const have = Object.keys(app.captures).map(Number), mid = cube().mid, c = labs[mid];
    for (const f of have) if (align(labs, app.captures[f].lab).same >= (app.n === 3 ? 8 : 21)) return { face: f, same: true };
    for (const f of have) if (Vision.dist(c, app.captures[f].lab[mid]) < 10) return { face: f, differs: true };
    let best = null, d = Infinity;
    for (let f = 0; f < 6; f++) {
      const x = Vision.dist(c, app.captures[f] ? app.captures[f].lab[mid] : Vision.PRIORS[f]);
      if (x < d) { d = x; best = f; }
    }
    return { face: best, differs: !!app.captures[best] };
  }
  function capture(f, labs) {
    app.captures[f] = { lab: labs, colors: labs.map((c) => Vision.classify(c, app.refs).color) };
    app.captures[f].colors[cube().mid] = f;
    app.retake = null; app.lastFace = f; app.flashUntil = performance.now() + 500; app.message = Object.keys(app.captures).length === 1 ? `${label()} cube. Got ${NAMES[f]}` : `Got ${NAMES[f]}`; app.readings = [];
    if (navigator.vibrate) navigator.vibrate(40);
    if (app.n === 5) worker.postMessage({ warm: true, n: 5 });
    if (Object.keys(app.captures).length < 6) { scanPrompt(true); return; }
    const res = Vision.resolve([0, 1, 2, 3, 4, 5].map((k) => app.captures[k].lab));
    app.refs = res.refs; app.state = res.state; app.unsure = res.unsure;
    if (res.certain) { trySolve(); return; } // only one real cube fits, so no need to ask
    review(res.ambiguous ? 'Two readings are possible. Check each side against your cube.'
      : res.ok ? (res.fixed ? 'A pair of stickers was hard to read, so check them all.' : 'Check that it matches. To fix a sticker, pick a colour, then tap the sticker.')
        : 'Some stickers were misread. Pick a colour, then tap each wrong sticker, or scan again.');
  }
  function scanTick(sides, now) {
    const flash = now < app.flashUntil;
    drawOverlay(sides, flash);
    if (!sides) { tag('Waiting for the camera'); return; }
    app.readings = app.readings.filter((r) => now - r.at < 2500);
    let text = app.square ? 'Fill the square with one side of the cube' : 'Looking for the cube';
    const none = !Object.keys(app.captures).length;
    for (const s of sides) {
      if (s.n !== app.n && !app.square) {
        if (none) { app.n = s.n; app.readings = []; }
        // Started as the wrong size: part of a 5x5 can pass for a 3x3, not the reverse.
        else if (s.n === 5 && s.count > 22 && ++app.other > 4) { beginScan(); app.n = 5; return; } else continue;
      }
      // A logo can hide the middle sticker's shape; any other gap may be a finger.
      if (!s.known.every((k, i) => k || i === cube().mid)) { text = 'Cube found. A sticker is covered'; continue; }
      const id = sideOf(s.labs);
      if (id.same) { text = `Already have ${NAMES[id.face]}. Turn to another side`; continue; }
      text = `${label()} cube. Reading ${NAMES[id.face]}`;
      const agree = [s.labs];
      app.readings.forEach((r) => { if (r.at !== now) { const m = align(r.labs, s.labs); if (m.same >= (app.n === 3 ? 9 : 24)) agree.push(m.labs); } });
      app.readings.push({ at: now, labs: s.labs });
      // One plain colour could be a wall or keyboard, and a changed side needs more proof.
      const need = new Set(s.colors).size === 1 ? 14 : id.differs ? 7 : 3;
      if (agree.length >= need) {
        capture(id.face, s.labs.map((_, i) => [0, 1, 2].map((x) => agree.reduce((t, a) => t + a[i][x], 0) / agree.length)));
        if (app.mode !== 'scan') return;
        app.readings = []; break;
      }
    }
    if (flash) tag(app.message, 'good'); else tag(text);
  }

  // ---------- check colours ----------
  function review(note) {
    setMode('review'); view.state = app.state;
    $('cubeTag').textContent = 'Your cube'; tag('Check the colours');
    drawNet(); say(note.startsWith('Some') ? 'Fix the colours' : 'Does this match your cube?', note);
    reviewActions();
  }
  function reviewActions() {
    const list = [['Solve it', trySolve, 'primary']];
    if (app.blank) list.unshift([`Make it ${8 - app.n}×${8 - app.n}`, () => { app.n = 8 - app.n; byHand(); }]);
    if (app.camera) list.unshift(['Scan again', beginScan]);
    actions(list);
  }
  function drawNet() {
    const net = $('net'), g = cube(); net.replaceChildren(); net.style.setProperty('--n', app.n);
    [[U, 1, 2], [L, 2, 1], [F, 2, 2], [R, 2, 3], [B, 2, 4], [D, 3, 2]].forEach(([f, row, col]) => {
      const box = document.createElement('div');
      box.className = 'face'; box.style.gridArea = `${row} / ${col}`;
      for (let i = 0; i < g.area; i++) {
        const b = document.createElement('button'), k = f * g.area + i;
        b.type = 'button';
        const paint = () => {
          const c = app.state[k];
          b.style.background = c < 0 ? '#5d636e' : CSS[c];
          b.setAttribute('aria-label', `${NAMES[f]} side, sticker ${i + 1}: ${c < 0 ? 'empty' : NAMES[c]}`);
        };
        paint();
        if (app.unsure.includes(k)) b.classList.add('unsure');
        if (i === g.mid) b.disabled = true, b.style.opacity = 1;
        b.onclick = () => { app.state = app.state.slice(); app.state[k] = app.brush; view.state = app.state; b.classList.remove('unsure'); paint(); };
        box.append(b);
      }
      net.append(box);
    });
    $('palette').replaceChildren(...NAMES.map((n, c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.style.background = CSS[c]; b.setAttribute('aria-label', n); b.setAttribute('aria-pressed', c === app.brush);
      b.onclick = () => { app.brush = c; [...$('palette').children].forEach((x, i) => x.setAttribute('aria-pressed', i === c)); };
      return b;
    }));
  }
  async function trySolve() {
    const count = NAMES.map((_, c) => app.state.filter((x) => x === c).length);
    const off = count.map((n, c) => [n, NAMES[c]]).filter(([n]) => n !== cube().area);
    if (off.length) {
      say(`Each colour needs ${cube().area} stickers`, 'Right now: ' + off.map(([n, name]) => `${n} ${name}`).join(', ') + '.');
      return;
    }
    const r = cube().straighten(app.state);
    if (!r.states.length) { say('This cube cannot exist as shown', 'At least one sticker is wrong. If they all match, a piece has been twisted or put back the wrong way.'); return; }
    if (r.states.length > 1) { say('Check which way up each side is', 'More than one cube fits these colours. White goes at the top, green at the front, red on the right.'); return; }
    app.state = r.states[0];
    setMode('thinking'); view.state = app.state; tag('Camera');
    app.blank = false;
    say('Working out the turns', app.n === 5 ? 'A 5×5 takes around 100 turns, so this can take several seconds.' : ''); actions([]);
    const moves = await solve(app.state);
    if (app.mode !== 'thinking') return;
    if (!moves) { review('Some stickers were misread. Pick a colour, then tap each wrong sticker.'); return; }
    plan(moves);
  }

  // ---------- solving ----------
  function plan(moves) {
    const g = cube(); app.blocks = []; app.one = null;
    let hand = [0, 1, 2, 3, 4, 5], start = app.state;
    if (!app.camera) {
      // Without a camera, pick the way to hold it that keeps turns off the back.
      const faces = moves.map((m) => splitMove(m).face);
      let low = Infinity;
      g.holds.forEach((h, i) => {
        const to = []; for (let f = 0; f < 6; f++) to[Math.floor(h[g.centre(f)] / g.area)] = f;
        const cost = i / 100 + faces.reduce((t, f) => t + (to[f] === B ? 1 : to[f] === D ? 0.3 : 0), 0);
        if (cost < low) { low = cost; hand = to; start = Cube.apply(app.state, h); }
      });
    }
    app.scanned = app.state;
    app.moves = moves.map((m) => (m >= 18 ? 18 : 0) + hand[splitMove(m).face] * 3 + (m % 3));
    app.path = [start];
    app.moves.forEach((m) => app.path.push(g.move(app.path[app.path.length - 1], m)));
    if (!g.isSolved(app.path[app.path.length - 1])) throw new Error('solution check failed');
    if (!moves.length) { finish(); return; }
    app.base = 0; app.pose = null; app.hold = app.camera ? Pose.square([[1, 0, 0], [0, 1, 0], [0, 0, 1]]) : null; app.shown = null;
    setMode('solve'); go(app.camera ? 0 : -1);
  }
  const LIVE = 'Live, as you see it. Drag to adjust';
  const at = () => app.path[Math.max(0, app.step)];
  const checkColours = ['Check colours', () => { app.state = app.scanned; review('Compare it with your cube. To fix a sticker, pick a colour, then tap the sticker.'); }];
  function go(step) {
    app.step = step; app.good = 0; app.odd = 0; app.belief = null; app.animStart = performance.now();
    view.turn = null; view.arrow = null; if (!app.camera) view.drag = { yaw: 0, pitch: 0 };
    if (step >= app.moves.length) { finish(); return; }
    view.state = at(); view.focus = app.one ? where(app.one, step) : null; $('one').hidden = false; $('one').textContent = app.one ? 'Pick another block' : 'Solve one block';
    const n = app.moves.length, g = cube();
    $('cubeTag').textContent = app.camera ? LIVE : 'As you hold it in your hands';
    if (n > 30) { const bar = document.createElement('i'); bar.className = 'long'; bar.style.setProperty('--done', `${Math.max(0, step) / n * 100}%`); $('dots').replaceChildren(bar); }
    else $('dots').replaceChildren(...app.moves.map((_, i) => { const d = document.createElement('i'); d.className = i < step ? 'on' : i === step ? 'now' : ''; return d; }));
    if (step < 0) {
      const s = app.path[0], line = `Hold it with ${NAMES[s[g.mid]]} on top and ${NAMES[s[g.centre(F)]]} facing you`;
      say(line, `Go by the middle stickers. ${n} ${n === 1 ? 'turn' : 'turns'} to go.`); speak(line);
      actions([checkColours, ['Ready', () => go(0), 'primary']]);
      return;
    }
    tellTurn(); speak(wording(app.moves[step])); solveActions();
  }
  // Carry on from the cube as it is now, after turns that were not in the plan.
  function planFrom(state, moves, seq) {
    const g = cube();
    // The chosen blocks have moved on as well.
    app.blocks.forEach((b) => { b.at = (seq || []).reduce((a, m) => Block.follow(g, a, m), where(b, app.step)); });
    app.base += Math.max(0, app.step); app.moves = moves; app.path = [state];
    moves.forEach((m) => app.path.push(g.move(app.path[app.path.length - 1], m)));
    if (!reached()) { beginScan('Show me all six sides again and I will carry on from there.'); return false; }
    go(0); return true;
  }
  function replan(now) {
    // At once: take the extra turns into account and rejoin the old plan.
    const moves = Belief.patch(now.seq, app.moves.slice(app.step));
    app.message = 'Saw that. Here is the way from there'; app.flashUntil = performance.now() + 1800;
    if (!planFrom(now.state, moves, now.seq) || !moves.length) return;
    if (app.one && !app.whole) {
      const from = app.path[0];
      solveBlocks(from, app.blocks.map((b) => b.at), 600).then((fresh) => { if (app.mode === 'solve' && app.path[0] === from && app.step === 0 && fresh && fresh.length < moves.length) planFrom(from, fresh); });
      return;
    }
    if (app.n !== 3 || app.one) return;
    // A 3x3 is quick to solve afresh, so use that if it is clearly shorter.
    const from = app.path[0];
    solve(now.state, 250).then((fresh) => { if (app.mode === 'solve' && app.path[0] === from && app.step === 0 && fresh && fresh.length < moves.length - 1) planFrom(from, fresh); });
  }
  function tellTurn() {
    const m = app.moves[app.step], c = NAMES[at()[cube().centre(splitMove(m).face)]];
    say(wording(m), `Turn ${app.base + app.step + 1} of ${app.base + app.moves.length}${app.one ? ` for the ${app.one.name}` : ''}. ${app.one ? 'Turn' : 'It is'} the side with the ${c} middle.`);
  }

  // ---------- one block at a time ----------
  // app.blocks: blocks to have in place at the end, as they are at path[0]. The last is app.one.
  const where = (b, step) => app.moves.slice(0, Math.max(0, step)).reduce((a, m) => Block.follow(cube(), a, m), b.at);
  const inPlace = (b, state) => Block.home(cube(), state, b.at, b.colors);
  function reached() {
    const end = app.path[app.path.length - 1];
    return app.one ? app.blocks.every((b) => Block.home(cube(), end, where(b, app.moves.length), b.colors)) : cube().isSolved(end);
  }
  function blockName(colors) {
    const c = colors.map((x) => NAMES[x]);
    return c.length === 1 ? `${c[0]} centre block` : c.length === 2 ? `${c[0]} and ${c[1]} edge` : `${c[0]}, ${c[1]} and ${c[2]} corner`;
  }
  // Leave the turns where they are and let a block be tapped.
  function pickBlock() {
    const state = at(), done = app.mode === 'done';
    // Blocks finished earlier still count; one given up halfway does not.
    const kept = app.blocks.filter((b) => b !== app.one || done).map((b) => ({ ...b, at: where(b, app.step) }));
    const back = done ? null : { moves: app.moves, path: app.path, step: app.step, base: app.base, blocks: app.blocks, one: app.one, whole: app.whole };
    app.playAll = false; setMode('pick'); app.picked = { state, kept, back };
    view.state = state; view.pose = app.camera ? app.shown : null;
    $('dots').replaceChildren(); drawOverlay(null); tag('Paused while you choose');
    $('cubeTag').textContent = 'Drag to see the other sides';
    askBlock();
  }
  function askBlock(note) {
    const { kept } = app.picked;
    say(note || 'Tap the block you want to solve', kept.length ? `The ${kept.length === 1 ? 'block' : kept.length + ' blocks'} you already solved will stay in place.` : 'Tap it on the 3D cube. It goes to the side with the middle of its own colour.');
    pickActions();
  }
  function pickActions(ready) {
    const { back } = app.picked;
    actions([
      back ? ['Cancel', () => { const b = back; setMode('solve'); Object.assign(app, b); go(b.step); }] : ['Whole cube', solveRest],
      ...(ready ? [['Show me how', ready, 'primary']] : []),
    ]);
  }
  async function choose(sticker) {
    const g = cube(), { state, kept } = app.picked, now = Block.blockAt(g, sticker), colors = now.map((p) => state[p]), name = blockName(colors);
    const mark = app.picked.mark = {};
    if (now.length === 1 && sticker % g.area === g.mid) { view.focus = null; askBlock('A middle never moves. Tap another block'); return; }
    view.focus = now;
    if (inPlace({ at: now, colors }, state)) { askBlock(`The ${name} is already in place`); return; }
    const one = { at: now, colors, name };
    say(`The ${name}`, 'Working out the turns.'); pickActions();
    let blocks = kept.concat([one]), whole = false, note = '';
    let moves = await solveBlocks(state, blocks.map((b) => b.at), 2000);
    if (app.mode !== 'pick' || app.picked.mark !== mark) return;
    if (!moves && g.n === 3) {
      // So few are left that finishing the cube is the quicker way.
      moves = await solveHeld(state); whole = true; note = ' This also finishes the whole cube.';
    } else if (!moves) {
      blocks = [one]; moves = await solveBlocks(state, [now], 2000); note = ' This will move blocks you solved before.';
    }
    if (app.mode !== 'pick' || app.picked.mark !== mark) return;
    if (!moves) { askBlock('No way found for that block. Tap another'); return; }
    say(`The ${name}`, `${moves.length} ${moves.length === 1 ? 'turn' : 'turns'} to put it in place.${note}`);
    pickActions(() => {
      setMode('solve'); Object.assign(app, { moves, path: [state], base: 0, blocks, one, whole });
      moves.forEach((m) => app.path.push(g.move(app.path[app.path.length - 1], m)));
      if (!reached()) throw new Error('block check failed');
      go(0);
    });
  }
  // Solve a cube held any way round: turn it upright, solve, and put the turns back.
  function upright(state) {
    const g = cube(), h = g.holds.find((p) => [0, 1, 2, 3, 4, 5].every((f) => state[p[g.centre(f)]] === f));
    return { state: Cube.apply(state, h), side: [0, 1, 2, 3, 4, 5].map((f) => Math.floor(h[g.centre(f)] / g.area)) };
  }
  async function solveHeld(state) {
    const up = upright(state), moves = await solve(up.state);
    return moves && moves.map((m) => (m >= 18 ? 18 : 0) + up.side[splitMove(m).face] * 3 + (m % 3));
  }
  // From solved blocks on to the rest of the cube.
  function solveRest() { app.state = upright(app.mode === 'pick' ? app.picked.state : at()).state; trySolve(); }

  function solveActions() {
    actions([
      ...(app.camera && app.step === 0 ? (app.base || app.one ? [] : [checkColours]) : app.one && app.step === 0 ? [] : [['Back', () => { app.playAll = false; go(app.step - 1); }]]),
      [app.playAll ? 'Pause' : 'Play all', () => { app.playAll = !app.playAll; app.animStart = performance.now(); solveActions(); }],
      ['Done', () => go(app.step + 1), 'primary'],
    ]);
  }
  function finish() {
    const g = cube(), end = app.path[app.path.length - 1];
    if (app.one && !g.isSolved(end)) {
      const one = app.one, n = app.base + app.moves.length;
      app.step = app.moves.length; app.playAll = false; setMode('done'); view.state = end; view.focus = where(one, app.step); view.pose = app.camera ? app.shown : null;
      drawOverlay(null); tag('Camera'); $('cubeTag').textContent = 'Drag to look around';
      const line = `The ${one.name} is in place`;
      say(line, `${n} ${n === 1 ? 'turn' : 'turns'}. Pick another and this one stays put.`); speak(line);
      actions([['Whole cube', solveRest], ['Next block', pickBlock, 'primary']]);
      return;
    }
    app.one = null; app.blocks = [];
    setMode('done'); view.state = app.path.length ? app.path[app.path.length - 1] : cube().solved;
    drawOverlay(null); tag('Camera'); $('cubeTag').textContent = 'Solved';
    say('Solved', app.base + app.moves.length ? `${app.base + app.moves.length} ${app.base + app.moves.length === 1 ? 'turn' : 'turns'}.` : 'This cube was already solved.'); speak('Solved');
    actions([['Solve another', () => (app.camera ? beginScan() : toStart()), 'primary']]);
  }

  // ---------- following the real cube ----------
  const usual = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // Your view: the camera's own view, or from the far side when it is a webcam.
  const yours = (R) => (app.mirror ? Pose.behind(R) : R);
  function follow(seen, now) {
    const old = app.pose && now - app.pose.seen < 1500 ? app.pose : null;
    const p = Pose.track(seen, old);
    if (!p) return;
    const fresh = old && now - old.seen < 300 && !p.jump, k = fresh ? 0.55 : 1, mix = (a, b) => a + (b - a) * k;
    app.pose = { R: fresh ? Pose.blend(old.R, p.R, k) : p.R, s: fresh ? mix(old.s, p.s) : p.s, centre: fresh ? p.centre.map((x, i) => mix(old.centre[i], x)) : p.centre, seen: now, doubt: p.doubt };
    // Reword the turn once the cube has clearly been turned round, not on a wobble.
    const hold = Pose.square(yours(app.pose.R), app.hold);
    if (hold === app.hold) app.holdAt = now;
    else if (now - app.holdAt > 220) { app.hold = hold; app.holdAt = now; if (app.step >= 0) tellTurn(); }
  }
  // The turn arrow, drawn onto the cube in the camera picture.
  function drawTurn(c) {
    const { R, s, centre } = app.pose, { face, wide, half, sign } = splitMove(app.moves[app.step]), n = Cube.NORMALS[face], z = s * app.n / 3;
    const eye = [0, 1, 2].map((i) => R[2][i] + 0.6 * R[1][i]), d = Pose.dot(eye, n), a = Pose.unit(eye.map((x, i) => x - d * n[i])), b = Pose.cross(n, a);
    const span = (half ? 165 : 95) * Math.PI / 180, out = wide ? 1.05 : 1.35;
    const put = (t, r) => { const q = Pose.times(R, [0, 1, 2].map((i) => n[i] * out + r * (a[i] * Math.cos(t) + b[i] * Math.sin(t)))); return [centre[0] + q[0] * z, centre[1] - q[1] * z]; };
    const from = sign * span / 2, tip = -from, neck = tip + sign * 0.42, path = [];
    for (let i = 0; i <= 24; i++) path.push(put(from + (neck - from) * i / 24, 1.95));
    const [x, y] = put(tip, 1.95), e = path[24], l = Math.hypot(x - e[0], y - e[1]) || 1, w = z * 0.42, nx = -(y - e[1]) / l * w, ny = (x - e[0]) / l * w;
    const line = () => { c.beginPath(); path.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
    const head = () => { c.beginPath(); c.moveTo(x, y); c.lineTo(e[0] + nx, e[1] + ny); c.lineTo(e[0] - nx, e[1] - ny); c.closePath(); };
    c.lineCap = 'butt'; c.lineJoin = 'round';
    c.strokeStyle = '#fff'; c.lineWidth = z * (wide ? 0.5 : 0.32) + 5; line(); head(); c.lineWidth = 5; c.stroke();
    c.strokeStyle = c.fillStyle = '#d61f97'; c.lineWidth = z * (wide ? 0.5 : 0.32); line(); head(); c.fill();
  }

  function solveTick(sides, clock) {
    if (!sides) { drawOverlay(null); if (app.camera) tag('Waiting for the camera'); else tag('Camera off. Press Done after each turn'); return; }
    const g = cube(), before = at(), after = app.path[Math.max(0, app.step) + (app.step < 0 ? 0 : 1)], m = app.moves[Math.max(0, app.step)];
    const slip = app.n === 3 ? 0 : 1; // one misread sticker is forgiven on a 5x5
    let done = 0, waiting = 0, text = 'Looking for the cube', kind = '';
    const seen = [], odd = [], clear = [];
    for (const s of sides) {
      if (s.n !== app.n) continue;
      const face = [0, 1, 2, 3, 4, 5].find((f) => before[g.centre(f)] === s.colors[g.mid]);
      const now = Pose.fits(s, after, face), old = Pose.fits(s, before, face);
      const near = now.miss < old.miss ? now : old;
      if (near.miss <= slip + 1) seen.push(Object.assign(s, { face, turns: near.turns }));
      // With stickers covered, one differing colour is not enough proof.
      const proof = app.n === 3 && s.count === 9 ? 1 : 2;
      if (now.miss <= slip && old.miss >= now.miss + proof) done++;
      else if (old.miss <= slip && now.miss >= old.miss + proof) waiting++;
      if (near.miss > slip && s.count >= g.area - 1) odd.push(s);
      s.face = face; if (s.count >= g.area - 1) clear.push(s);
    }
    if (seen.length) follow(seen, clock);
    const good = app.step >= 0 && done > 0 && !waiting;
    app.good = good ? app.good + 1 : 0;
    app.odd = odd.length && !good ? app.odd + 1 : odd.length ? app.odd : Math.max(0, app.odd - 1);
    const told = clock < app.flashUntil;
    if (good) text = 'Turn seen';
    else if (waiting && !odd.length) text = 'Following you. Waiting for the turn';
    else if (seen.length && !odd.length) text = 'Make the turn, then tilt the cube to show it, or press Done';
    else if (sides.length) text = 'Following your cube';
    // Something else was turned. Work out what, then plan on from there.
    if (!good && !app.playAll && app.step >= 0 && (app.belief || app.odd > 6)) {
      const back = !odd.length && clear.length && waiting; // put back as it was
      if (back) { app.calm = (app.calm || 0) + 1; if (app.calm > 4 && !(app.belief && app.belief.list && app.belief.fitting(app.belief.list, clear).length)) { app.belief = null; app.odd = 0; } }
      else app.calm = 0;
      if (!back && clear.length) {
        app.belief = app.belief || new Belief(app.n, before);
        const could = app.belief.see(clear);
        if (could && could.length === 1) { replan(could[0]); return; }
        kind = 'warn'; text = could ? 'That was a different turn. Tilt the cube to show me two sides at once' : 'That was a different turn. Working it out';
        if (app.belief.lost > 45) { beginScan('I lost track of the cube. Show me all six sides again and I will carry on from there.'); return; }
      }
    }
    if (told && !good) { text = app.message; kind = 'good'; }
    drawOverlay(sides, good); tag(text, good ? 'good' : kind);
    if (app.good >= 3 && !app.playAll) go(app.step + 1);
  }

  // ---------- animation ----------
  const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const EYES = { U: [30, 32], D: [30, -28], R: [38, 24], L: [-38, 24], F: [24, 24], B: [42, 40] };
  let eye = [30, 26];
  function animate(now, dt) {
    const t = (now - app.animStart) / 1000;
    let want = [30, 26];
    if (app.mode === 'start') { view.orient = { yaw: calm.matches ? 0 : (now / 60) % 360, pitch: 0 }; }
    else if (app.mode === 'scan') {
      want = [18, 18];
      const to = LOOKS[nextFace()], from = app.lastFace === null ? to : LOOKS[app.lastFace];
      let dy = (((to[0] - from[0]) % 360) + 540) % 360 - 180;
      if (dy === -180) dy = 180;
      const p = t % 5, dp = to[1] - from[1];
      // Tilts happen with green in front, so spin first when tipping forward.
      const a = dy && dp ? ease((p - 0.6) / 0.9) : ease((p - 0.6) / 1.1), b = dy && dp ? ease((p - 1.6) / 0.9) : a;
      const spinFirst = from[1] === 0;
      view.orient = { yaw: from[0] + dy * (spinFirst ? a : b), pitch: from[1] + dp * (spinFirst ? b : a) };
    } else view.orient = { yaw: app.mode === 'done' && !app.one && !calm.matches ? t * 40 : 0, pitch: 0 };

    if (app.camera && (app.mode === 'pick' || (app.mode === 'done' && app.one))) want = [0, app.mirror ? 14 : 6];
    if (app.mode === 'solve' && app.step >= 0) {
      const { face: f, wide, half, sign } = splitMove(app.moves[app.step]);
      const long = half ? 1.5 : 0.9, loop = 0.7 + long + 1.1;
      want = app.camera ? [0, app.mirror ? 14 : 6] : EYES[Cube.FACES[f]];
      if (app.playAll && t > 0.4 + long + 0.25) { go(app.step + 1); return; }
      const p = app.playAll ? t + 0.3 : t % loop;
      view.turn = { face: f, wide, angle: sign * (half ? 180 : 90) * ease((p - 0.7) / long) };
      view.arrow = { face: f, wide, sign, half };
    }
    if (app.mode === 'solve' && app.camera) {
      const target = app.pose ? yours(app.pose.R) : usual;
      app.shown = app.shown ? Pose.blend(app.shown, target, 1 - Math.exp(-dt / 110)) : target;
      view.pose = app.shown;
    }
    if (app.mode === 'solve' && app.one && app.step >= 0) {
      const t = view.sees() ? (app.camera ? LIVE : 'As you hold it in your hands') : 'Your block is round the back. Drag to see it';
      if ($('cubeTag').textContent !== t) $('cubeTag').textContent = t;
    }
    const k = calm.matches ? 1 : 1 - Math.exp(-dt / 160);
    eye = eye.map((v, i) => v + (want[i] - v) * k);
    view.eye = { yaw: eye[0], pitch: eye[1] };
  }
  let lastFrame = 0, lastLook = 0;
  function frame(now) {
    animate(now, now - lastFrame); lastFrame = now; view.draw();
    if (now - lastLook > 60) {
      lastLook = now;
      if (app.mode === 'scan' || app.mode === 'solve') {
        const g = look();
        if (app.mode === 'scan') scanTick(g, now); else solveTick(g, now);
      } else drawOverlay(null);
    }
    requestAnimationFrame(frame);
  }

  // ---------- buttons ----------
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 1100;
  $('startCam').onclick = async () => { $('startCam').disabled = true; const ok = await startCamera(phone ? 'environment' : 'user'); $('startCam').disabled = false; if (ok) beginScan(); };
  $('flip').onclick = async () => {
    $('flip').disabled = true;
    const was = app.mode, all = app.cameras.map((d) => d.deviceId);
    // Phones: front or back lens. Computers: the next webcam in the list.
    const ok = phone ? await startCamera(app.mirror ? 'environment' : 'user')
      : await startCamera('user', all[(all.indexOf(app.deviceId) + 1) % all.length]);
    $('flip').disabled = false;
    if (!ok) { toStart(); return; }
    if (was === 'scan') beginScan(); // colours look different through another lens
  };
  function byHand() {
    const g = cube(); app.state = g.solved.map(() => -1); for (let f = 0; f < 6; f++) app.state[g.centre(f)] = f;
    app.blank = true;
    app.unsure = [];
    review('Pick a colour, then tap the stickers. The green side is in the middle, white above it.');
    say('Copy your cube', $('small').textContent);
  }
  $('one').onclick = pickBlock;
  $('manual').onclick = byHand;
  $('demo').onclick = async () => { app.state = Cube.scramble(25); setMode('thinking'); view.state = app.state; say('Working out the turns', ''); const m = await solve(app.state); if (m && app.mode === 'thinking') plan(m); };
  $('restart').onclick = toStart;
  $('voice').onclick = () => {
    app.voice = !app.voice; $('voice').textContent = app.voice ? 'Voice on' : 'Voice off'; $('voice').setAttribute('aria-pressed', app.voice);
    if (app.voice) speak($('big').textContent); else if (window.speechSynthesis) speechSynthesis.cancel();
  };
  document.addEventListener('keydown', (e) => {
    if (app.mode !== 'solve' || e.repeat) return;
    if (e.key === 'ArrowRight' || (e.key === ' ' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); go(app.step + 1); }
    if (e.key === 'ArrowLeft' && app.step >= (app.camera || app.one ? 1 : 0)) go(app.step - 1);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && app.mode === 'solve') keepAwake(); });

  if (!view.ok) $('cubeTag').textContent = 'This browser cannot draw 3D. Turn on hardware acceleration to see the guide.';
  toStart();
  requestAnimationFrame(frame);
})();
