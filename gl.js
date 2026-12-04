/* Tiny fullscreen-shader runner shared by every model.
   Shader(canvas, fragSource, opts) -> state
   state.uniforms  : live uniform values (number | [x,y] | [x,y,z])
   state.to(name,v): smoothly ease a uniform towards v                         */
(function () {
  const COMMON = `
precision highp float;
uniform vec2  u_res;
uniform float u_time;
uniform vec2  u_mouse;   // 0..1, eased
uniform float u_vel;     // pointer speed, eased
uniform float u_click;   // decays 1 -> 0 after a click

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// Ashima / Stefan Gustavson 3D simplex noise
vec3 mod289(vec3 x){return x - floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x - floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - .85373472095314*r;}
float snoise(vec3 v){
  const vec2 C = vec2(1./6., 1./3.);
  const vec4 D = vec4(0., .5, 1., 2.);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1. - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0., i1.z, i2.z, 1.)) + i.y + vec4(0., i1.y, i2.y, 1.)) + i.x + vec4(0., i1.x, i2.x, 1.));
  float n_ = .142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49. * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7. * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1. - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2. + 1.;
  vec4 s1 = floor(b1)*2. + 1.;
  vec4 sh = -step(h, vec4(0.));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.);
  m = m * m;
  return 42. * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * snoise(p); p *= 2.02; a *= .5; } return s; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

  window.Shader = function (canvas, frag, opts) {
    opts = opts || {};
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) { document.documentElement.classList.add('no-gl'); return { uniforms: {}, to() {} }; }

    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); document.documentElement.classList.add('no-gl'); }
      return s;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, COMMON + frag));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); document.documentElement.classList.add('no-gl'); }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); document.documentElement.classList.add('no-gl'); });
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const cache = {};
    const U = (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(prog, n)));

    // optional textures: { name: HTMLCanvasElement }
    const textures = [];
    Object.entries(opts.textures || {}).forEach(([name, src], i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.uniform1i(U(name), i);
      textures.push(t);
    });

    const state = {
      uniforms: {},
      targets: {},
      mouse: [0.5, 0.5],
      smooth: [0.5, 0.5],
      vel: 0,
      click: 0,
      gl,
      to(name, v) { this.targets[name] = v; if (!(name in this.uniforms)) this.uniforms[name] = v; },
    };
    Object.assign(state.uniforms, opts.uniforms || {});

    addEventListener('pointermove', (e) => { state.mouse = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; });
    addEventListener('pointerdown', () => { state.click = 1; });

    const dprCap = opts.dpr || 1.5;
    function resize() {
      const d = Math.min(devicePixelRatio || 1, dprCap) * (opts.scale || 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * d));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * d));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    addEventListener('resize', resize);
    resize();

    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    let last = t0, time = 0;
    function frame(now) {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); last = now;   // rAF time can precede t0 on the first frame
      time += dt * (reduce ? 0.15 : 1) * (state.uniforms.__speed || 1);
      const k = 1 - Math.pow(1 - (opts.ease || 0.06), dt * 60);
      const dx = state.mouse[0] - state.smooth[0], dy = state.mouse[1] - state.smooth[1];
      state.smooth[0] += dx * k; state.smooth[1] += dy * k;
      state.vel += (Math.min(Math.hypot(dx, dy) * 12, 1) - state.vel) * k;
      state.click *= Math.pow(0.92, dt * 60);

      for (const n in state.targets) {
        const tv = state.targets[n], cv = state.uniforms[n];
        state.uniforms[n] = Array.isArray(tv) ? tv.map((x, i) => cv[i] + (x - cv[i]) * k) : cv + (tv - cv) * k;
      }

      gl.uniform2f(U('u_res'), canvas.width, canvas.height);
      gl.uniform1f(U('u_time'), time);
      gl.uniform2f(U('u_mouse'), state.smooth[0], state.smooth[1]);
      gl.uniform1f(U('u_vel'), state.vel);
      gl.uniform1f(U('u_click'), state.click);
      for (const n in state.uniforms) {
        if (n.startsWith('__')) continue;
        const v = state.uniforms[n];
        if (v instanceof Float32Array) gl.uniform2fv(U(n), v);   // vec2 array, e.g. cursor trail
        else if (typeof v === 'number') gl.uniform1f(U(n), v);
        else if (v.length === 2) gl.uniform2f(U(n), v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(U(n), v[0], v[1], v[2]);
      }
      if (opts.onFrame) opts.onFrame(state, dt, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return state;
  };
})();
