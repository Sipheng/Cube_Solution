// Places a cube in a picture: returns the visible sticker outlines, far to near.
(function (root) {
  const rot = (v, yaw, pitch, roll) => {
    let [x, y, z] = v, c = Math.cos(yaw), s = Math.sin(yaw); [x, z] = [x * c + z * s, -x * s + z * c];
    c = Math.cos(pitch); s = Math.sin(pitch); [y, z] = [y * c - z * s, y * s + z * c];
    c = Math.cos(roll); s = Math.sin(roll); [x, y] = [x * c - y * s, x * s + y * c]; return [x, y, z];
  };
  // size = pixels per sticker when facing the camera
  root.cubeQuads = (o) => {
    const n = o.n || 3, G = Cube.size(n), area = n * n, mid = (area - 1) / 2, D = 14 * n / 3, put = (v) => { const q = rot(v, o.yaw, o.pitch, o.roll), k = o.size * D / (D - q[2]); return [o.x + q[0] * k, o.y - q[1] * k]; };
    const body = [], stickers = [], h = o.half || 0.44;
    Cube.NORMALS.forEach((nn, f) => {
      const q = rot(nn, o.yaw, o.pitch, o.roll), cz = rot(nn.map((x) => x * n / 2), o.yaw, o.pitch, o.roll);
      if (-cz[0] * q[0] - cz[1] * q[1] + (D - cz[2]) * q[2] <= 0.4) return; // facing away
      const at = (i, a, b) => { const c = G.stickers[f * area + i].pos, r = G.stickers[f * area + mid + 1].pos, dn = G.stickers[f * area + mid + n].pos, m = G.stickers[f * area + mid].pos;
        return put([0, 1, 2].map((k) => c[k] + nn[k] * 0.5 + (r[k] - m[k]) * a + (dn[k] - m[k]) * b)); };
      const e = n / 2; body.push([at(mid, -e, -e), at(mid, e, -e), at(mid, e, e), at(mid, -e, e)]);
      for (let i = 0; i < area; i++) stickers.push({ i: f * area + i, q: [at(i, -h, -h), at(i, h, -h), at(i, h, h), at(i, -h, h)] });
    });
    return { body, stickers };
  };
})(typeof self !== 'undefined' ? self : globalThis);
