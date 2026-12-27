// Draws the slideshow's prints, all on one canvas. As separate page elements they were too big for the browser to keep in
// memory at once, and bits of photo dropped out while the room moved. Here a photo is only shown once it is fully loaded.
import { clamp } from './util.js';
const V = `#version 300 es
in vec4 p;in vec2 l;out vec2 q;void main(){gl_Position=p;q=l;}`, F = `#version 300 es
precision highp float;in vec2 q;uniform sampler2D a,b;uniform vec2 h;uniform float m,dim,o;out vec4 f;
float box(vec2 p,vec2 s){vec2 d=abs(p)-s;return length(max(d,0.))+min(max(d.x,d.y),0.);}
void main(){float d=box(q,h),e=clamp(.5-d/max(fwidth(d),1e-4),0.,1.);vec2 u=clamp(q/h*.5+.5,0.,1.);
  vec3 c=texture(a,u).rgb;if(m>0.)c=mix(c,texture(b,u).rgb,m);
  float s=1.-smoothstep(-70.,100.,box(q-vec2(0,34),h));
  f=vec4(c*(1.-dim)*e,e+(1.-e)*s*s*.75)*o;}`;
const EDGE = 130, P = 1300;

export function room(canvas, ready) {
  let gl, u, buf, tex = new Map(), wait = [];
  function init() {
    gl = canvas.getContext('webgl2', { antialias: false }); if (!gl) return; const pr = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, V], [gl.FRAGMENT_SHADER, F]]) { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); gl.attachShader(pr, o); }
    gl.bindAttribLocation(pr, 0, 'p'); gl.bindAttribLocation(pr, 1, 'l'); gl.linkProgram(pr); gl.useProgram(pr); u = Object.fromEntries(['a', 'b', 'h', 'm', 'dim', 'o'].map(k => [k, gl.getUniformLocation(pr, k)]));
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.uniform1i(u.a, 0); gl.uniform1i(u.b, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  init(); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); tex.clear(); wait = []; }); canvas.addEventListener('webglcontextrestored', init);
  function want(src, big) { // asks for a photo once; it is decoded off to the side and joins the room when it is whole
    let t = tex.get(src); if (t) return t; t = { src, big, on: 0, id: null }; tex.set(src, t);
    fetch(src).then(r => r.blob()).then(b => createImageBitmap(b)).then(bmp => { if (tex.get(src) !== t) return bmp.close(); t.bmp = bmp; ready?.(src, bmp); wait.push(t); }, () => { }); return t; }
  function load(still) { // one a frame, and the big ones only while nothing is moving
    const n = wait.findIndex(t => !t.big || still); if (n < 0) return; const [t] = wait.splice(n, 1); if (tex.get(t.src) !== t) return t.bmp.close();
    t.id = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.id); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, t.bmp); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); t.bmp.close(); t.bmp = null; }
  return {
    get ok() { return !!gl; }, want,
    keep(srcs) { for (const [s, t] of tex) if (!srcs.has(s)) { if (t.id) gl.deleteTexture(t.id); t.bmp?.close(); tex.delete(s); } wait = wait.filter(t => tex.has(t.src)); },
    // cards: { w, h, x, y, z, rx, ry, k, dim, o, sm, lg }. cam: { x, y, z, rx, ry }. Leaves each card's four corners on screen in `quad`.
    draw(cards, cam, dt, still) {
      if (!gl || gl.isContextLost()) return; const W = innerWidth, H = innerHeight, d = Math.min(devicePixelRatio || 1, 2), cw = Math.round(W * d), ch = Math.round(H * d); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      load(still); gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const R = Math.PI / 180, wy = [Math.cos(cam.ry * R), Math.sin(cam.ry * R)], wx = [Math.cos(cam.rx * R), Math.sin(cam.rx * R)];
      for (const c of [...cards].sort((a, b) => a.z - b.z)) {
        const cy = Math.cos(c.ry * R), sy = Math.sin(c.ry * R), cx = Math.cos(c.rx * R), sx = Math.sin(c.rx * R), hw = c.w / 2, hh = c.h / 2, e = EDGE / Math.max(c.k, .01);
        const put = (lx, ly) => { let x = lx * c.k, y = ly * c.k * cx, z = ly * c.k * sx; [x, z] = [x * cy + z * sy + c.x, -x * sy + z * cy + c.z]; y += c.y; [y, z] = [y * wx[0] - z * wx[1], y * wx[1] + z * wx[0]]; [x, z] = [x * wy[0] + z * wy[1], -x * wy[1] + z * wy[0]]; return [x + cam.x, y + cam.y, Math.max(.05, 1 - (z + cam.z) / P)]; };
        c.quad = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(p => { const [x, y, w] = put(...p); return [W / 2 + x / w, H / 2 + y / w]; });
        const a = want(c.sm), b = tex.get(c.lg); for (const t of [a, b]) if (t?.id) t.on = Math.min(1, t.on + dt * 3.4); const base = a?.id ? a : b?.id ? b : null; if (!base) continue;
        const o = clamp(c.o) * Math.max(a?.on || 0, b?.on || 0); if (o < .004) continue; const v = [];
        for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lx = i * (hw + e), ly = j * (hh + e), [x, y, w] = put(lx, ly); v.push(2 * x / W, -2 * y / H, 0, w, lx, ly); }
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, base.id); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b?.id || base.id);
        gl.uniform2f(u.h, hw, hh); gl.uniform1f(u.m, b?.id && b !== base ? b.on : 0); gl.uniform1f(u.dim, c.dim); gl.uniform1f(u.o, o); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } } };
}
export const inside = (q, x, y) => q && q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
