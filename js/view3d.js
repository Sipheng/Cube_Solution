// Small WebGL cube renderer: 26 pieces, one turning layer, one direction arrow.
(function (root) {
  'use strict';
  const Cube = root.Cube;
  const PAINT = [[0.96, 0.96, 0.95], [0.78, 0.09, 0.13], [0.03, 0.56, 0.27], [0.98, 0.82, 0.08], [0.96, 0.42, 0.05], [0.05, 0.31, 0.72]];
  const BLANK = [0.52, 0.54, 0.57], BODY = [0.07, 0.075, 0.085];

  const VS = `attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute float side;
uniform mat4 proj; uniform mat4 mv; uniform vec3 paint[6];
varying vec3 vn; varying vec3 vp; varying vec2 vuv; varying vec3 vc;
void main(){ vec4 q=mv*vec4(p,1.); vp=q.xyz; vn=normalize(mat3(mv)*n); vuv=uv; vc=paint[int(side+.5)]; gl_Position=proj*q; }`;
  const FS = `precision highp float;
varying vec3 vn; varying vec3 vp; varying vec2 vuv; varying vec3 vc; uniform float flatShade; uniform vec3 body;
void main(){
  vec3 n=normalize(vn); vec3 v=normalize(-vp);
  if(flatShade>.5){ float k=.86+.14*abs(dot(n,v)); gl_FragColor=vec4(vc*k,1.); return; }
  vec2 a=abs(vuv); vec2 d=a-vec2(.62); float r=length(max(d,0.))+min(max(d.x,d.y),0.)-.22;
  float m=vc.r<0.?0.:1.-smoothstep(-.025,.025,r);
  vec3 base=mix(body,max(vc,0.),m);
  vec3 l=normalize(vec3(.25,.55,.9)); float dif=max(dot(n,l),0.);
  float sp=pow(max(dot(n,normalize(l+v)),0.),40.)*.08;
  gl_FragColor=vec4(base*(.72+.36*dif)+sp,1.);
}`;

  // column-major 4x4 matrices
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const shift = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  function spin(a, t) {
    const [x, y, z] = a, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
    return new Float32Array([x * x * k + c, x * y * k + z * s, x * z * k - y * s, 0, x * y * k - z * s, y * y * k + c, y * z * k + x * s, 0, x * z * k + y * s, y * z * k - x * s, z * z * k + c, 0, 0, 0, 0, 1]);
  }
  const rad = Math.PI / 180;

  function CubeView(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
    this.ok = !!gl;
    this.state = new Array(54).fill(-1);
    this.turn = null;              // { face, angle } in degrees, clockwise positive
    this.arrow = null;             // { face, sign, half }
    this.orient = { yaw: 0, pitch: 0 };
    this.eye = { yaw: 30, pitch: 26 };
    this.drag = { yaw: 0, pitch: 0 };
    this.mirror = false;
    this.focus = null;             // stickers of the block to pick out
    this.onpick = null;            // called with the sticker that was tapped
    this.canvas = canvas;
    if (!gl) return;
    this.gl = gl;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr); gl.useProgram(pr);
    this.u = {}; ['proj', 'mv', 'paint', 'flatShade', 'body'].forEach((k) => { this.u[k] = gl.getUniformLocation(pr, k); });
    this.at = ['p', 'n', 'uv', 'side'].map((k) => gl.getAttribLocation(pr, k));
    this.at.forEach((a) => gl.enableVertexAttribArray(a));
    gl.enable(gl.DEPTH_TEST);
    const v = [], h = 0.485;
    Cube.NORMALS.forEach((n, f) => {
      const a = n[1] ? [1, 0, 0] : [0, 1, 0];
      const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
        v.push(...[0, 1, 2].map((i) => h * (n[i] + s * a[i] + t * b[i])), ...n, s, t, f);
    });
    this.box = this.buffer(v);
    this.setSize(3);
    let last = null, down = null;
    canvas.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; down = last; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!last) return;
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) return; // still a tap
      down = null;
      this.drag.yaw -= (e.clientX - last[0]) * 0.5 * (this.mirror ? -1 : 1);
      this.drag.pitch = Math.max(-90, Math.min(90, this.drag.pitch + (e.clientY - last[1]) * 0.5));
      last = [e.clientX, e.clientY];
    });
    const end = () => { last = null; };
    canvas.addEventListener('pointerup', (e) => {
      if (down && this.onpick) { const r = canvas.getBoundingClientRect(), s = this.hit((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); if (s >= 0) this.onpick(s); }
      down = null; end();
    }); canvas.addEventListener('pointercancel', end);
  }
  CubeView.prototype.setSize = function (n) {
    if (this.n === n) return;
    this.n = n; const g = Cube.size(n), L = g.L, at = {};
    g.stickers.forEach((s, i) => {
      const k = s.pos.join(); at[k] = at[k] || { pos: s.pos, st: [-1, -1, -1, -1, -1, -1] };
      at[k].st[Math.floor(i / g.area)] = i;
    });
    this.pieces = Object.values(at); this.L = L;
  };
  CubeView.prototype.buffer = function (v) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    return { b, n: v.length / 9 };
  };
  CubeView.prototype.bind = function (o) {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, o.b);
    [[3, 0], [3, 12], [2, 24], [1, 32]].forEach(([n, off], i) => gl.vertexAttribPointer(this.at[i], n, gl.FLOAT, false, 36, off));
  };
  // Is any sticker of the chosen block on a side facing the viewer?
  CubeView.prototype.sees = function () {
    const m = this.base; if (!m || !this.focus) return true;
    const st = Cube.size(this.n).stickers;
    return this.focus.some((i) => { const n = st[i].n; return m[2] * n[0] + m[6] * n[1] + m[10] * n[2] > 0.2; });
  };
  // The sticker drawn at a point of the canvas (-1 to 1 both ways), or -1.
  CubeView.prototype.hit = function (x, y) {
    if (!this.base) return -1;
    const m = mul(this.base, new Float32Array([3 / this.n, 0, 0, 0, 0, 3 / this.n, 0, 0, 0, 0, 3 / this.n, 0, 0, 0, 0, 1])), P = this.proj;
    let best = -1, near = -Infinity;
    Cube.size(this.n).stickers.forEach((s, i) => {
      const a = s.n[1] ? [1, 0, 0] : [0, 1, 0], b = [s.n[1] * a[2] - s.n[2] * a[1], s.n[2] * a[0] - s.n[0] * a[2], s.n[0] * a[1] - s.n[1] * a[0]];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
        const p = [0, 1, 2].map((k) => s.pos[k] + 0.5 * (s.n[k] + u * a[k] + v * b[k])), e = [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
        return [P[0] * e[0] / -e[2], P[5] * e[1] / -e[2], e[2]];
      });
      const side = q.map((p, k) => { const o = q[(k + 1) % 4]; return (o[0] - p[0]) * (y - p[1]) - (o[1] - p[1]) * (x - p[0]); });
      const z = (q[0][2] + q[2][2]) / 2;
      if ((side.every((v) => v > 0) || side.every((v) => v < 0)) && z > near) { near = z; best = i; }
    });
    return best;
  };
  // A bevelled ribbon that curls around the turning layer, on the viewer's side.
  CubeView.prototype.arrowMesh = function (ar, eyeDir) {
    const n = Cube.NORMALS[ar.face];
    const d = n[0] * eyeDir[0] + n[1] * eyeDir[1] + n[2] * eyeDir[2];
    let a = eyeDir.map((x, i) => x - d * n[i]);
    const len = Math.hypot(...a); a = a.map((x) => x / len);
    const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    const span = (ar.half ? 165 : 95) * rad, dir = -ar.sign, head = 24 * rad;
    const at = (t, w) => { // w: -1..1 across the ribbon
      const k = ar.wide ? 0.32 : 0.17, r = 2.3 - w * 0.17, o = (ar.wide ? 1.15 : 1.4) + w * k, c = Math.cos(t), s = Math.sin(t);
      return [0, 1, 2].map((i) => n[i] * o + r * (a[i] * c + b[i] * s));
    };
    const v = [], quad = (p, q, r) => {
      for (const x of [p, q, r]) v.push(...x, ...n.map((k, i) => k + a[i]), 0, 0, 0);
    };
    const S = 24, t0 = -dir * span / 2;
    for (let i = 0; i < S; i++) {
      const x = t0 + dir * (span - head) * i / S, y = t0 + dir * (span - head) * (i + 1) / S;
      quad(at(x, -1), at(x, 1), at(y, 1)); quad(at(x, -1), at(y, 1), at(y, -1));
    }
    for (let i = 0; i < 6; i++) {
      const x = t0 + dir * (span - head + head * i / 6), y = t0 + dir * (span - head + head * (i + 1) / 6);
      const wx = 2.3 * (1 - i / 6), wy = 2.3 * (1 - (i + 1) / 6);
      quad(at(x, -wx), at(x, wx), at(y, wy)); quad(at(x, -wx), at(y, wy), at(y, -wy));
    }
    return v;
  };
  CubeView.prototype.draw = function () {
    if (!this.ok) return;
    this.setSize(Math.sqrt(this.state.length / 6));
    const gl = this.gl, cv = this.canvas, ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * ratio), h = Math.round(cv.clientHeight * ratio);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const dist = 11, half = 2.95 / dist, sx = half * Math.max(1, w / h), sy = half * Math.max(1, h / w), near = 2, far = 30;
    const proj = new Float32Array([(this.mirror ? -1 : 1) / sx, 0, 0, 0, 0, 1 / sy, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    gl.uniformMatrix4fv(this.u.proj, false, proj);
    const X = [1, 0, 0], Y = [0, 1, 0];
    const eye = mul(spin(X, (this.eye.pitch + this.drag.pitch) * rad), spin(Y, -(this.eye.yaw + this.drag.yaw) * rad));
    const R = this.pose; // live position, rows of a 3x3 matrix
    const whole = mul(eye, R ? new Float32Array([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, 0, 0, 0, 1])
      : mul(spin(X, this.orient.pitch * rad), spin(Y, this.orient.yaw * rad)));
    const z = 3 / this.n, small = new Float32Array([z, 0, 0, 0, 0, z, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
    const base = mul(shift(0, 0, -dist), whole);
    this.proj = proj; this.base = base;
    this.bind(this.box); gl.uniform1f(this.u.flatShade, 0);
    const paint = new Float32Array(18), turn = this.turn;
    const tn = turn && Cube.NORMALS[turn.face], tm = turn && mul(base, spin(tn, -turn.angle * rad));
    for (const pc of this.pieces) {
      // The chosen block keeps its full colours on a pink body; the rest are toned down.
      const chosen = this.focus && pc.st.includes(this.focus[0]), dull = this.focus && !chosen;
      pc.st.forEach((s, f) => { const c = s < 0 ? [-1, -1, -1] : this.state[s] < 0 ? BLANK : PAINT[this.state[s]]; paint.set(dull && s >= 0 ? c.map((x) => x * 0.42 + 0.27) : c, f * 3); });
      gl.uniform3fv(this.u.body, chosen ? [0.86, 0.12, 0.62] : dull ? [0.24, 0.25, 0.27] : BODY);
      gl.uniform3fv(this.u.paint, paint);
      const on = turn && pc.pos[0] * tn[0] + pc.pos[1] * tn[1] + pc.pos[2] * tn[2] > this.L - (turn.wide ? 2 : 1);
      gl.uniformMatrix4fv(this.u.mv, false, mul(on ? tm : base, mul(small, shift(...pc.pos))));
      gl.drawArrays(gl.TRIANGLES, 0, this.box.n);
    }
    if (this.arrow) {
      const mesh = this.buffer(this.arrowMesh(this.arrow, [0, 4, 8].map((i) => whole[i + 2] + 0.6 * whole[i + 1])));
      this.bind(mesh); gl.uniform1f(this.u.flatShade, 1);
      paint.set([0.86, 0.12, 0.62], 0); gl.uniform3fv(this.u.paint, paint);
      gl.uniformMatrix4fv(this.u.mv, false, base);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n); gl.deleteBuffer(mesh.b);
    }
  };
  root.CubeView = CubeView;
})(self);
