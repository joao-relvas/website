document.documentElement.classList.add('js');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the original shader, unchanged ---------- */
const s = Shader(document.getElementById('c'), `
uniform float u_zoom, u_warp, u_ht, u_inv, u_seed, u_drift, u_calm, u_dim, u_col, u_scrim;
vec3 plasma(float h){
  vec3 c = mix(vec3(.05,.015,.12), vec3(.42,.1,.62), smoothstep(0.,.3,h));
  c = mix(c, vec3(.82,.19,.42), smoothstep(.3,.55,h));
  c = mix(c, vec3(1.,.6,.19), smoothstep(.55,.8,h));
  return mix(c, vec3(1.,.95,.62), smoothstep(.8,1.,h));
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  vec2 p = (gl_FragCoord.xy - .5 * u_res) / u_res.y * u_zoom;
  vec2 m = (u_mouse - .5) * vec2(asp, 1.) * u_zoom;
  float t = u_time * .1;

  vec2 q = p + u_warp * vec2(snoise(vec3(p * 1.1, t)), snoise(vec3(p * 1.1 + 7.3, t)));
  vec2 dm = p - m;
  q -= dm * (.55 + u_vel) * exp(-dot(dm, dm) * 3.5);           // light is pulled toward the cursor
  q.y += u_drift;                                              // scrolling drags the field upward

  float n  = fbm(vec3(q * .85, t * 1.2 + u_seed));
  float sw = snoise(vec3(q.x * .9 - q.y * .7 + t, q.y * .5, t * .7 + u_seed));
  float v  = smoothstep(-.05, .55, n + .18);
  v = max(v, smoothstep(.25, .95, sw) * .95);
  v = clamp(v + u_click * .25 * exp(-dot(dm, dm) * 2.), 0., 1.);

  // reading mode: light + grain live in the corners, the middle (where the text is) stays clean
  vec2 d2 = abs(uv - .5);
  float cmNew = pow(smoothstep(.04, .4, d2.x) * smoothstep(.03, .38, d2.y), .7);
  float cmOld = pow(smoothstep(.1, .5, d2.x) * smoothstep(.08, .5, d2.y), .7);
  float cm = mix(cmNew, cmOld, u_ht);                            // research (halftone) keeps its original clean centre
  v *= mix(1., cm, u_calm) * u_dim;                              // u_dim < 1: weaker light behind full-width text
  float quiet = u_calm * (1. - cm);

  float grain = hash12(gl_FragCoord.xy + fract(u_time * 13.) * 517.);
  vec2 cell = fract(gl_FragCoord.xy / 2.6) - .5;
  float screen = 1. - smoothstep(.15, .5, length(cell));
  float g = v * mix(1., .72 + .38 * screen, .55) + (grain - .5) * (.28 + .25 * v) * (1. - .8 * quiet);
  g = mix(g, smoothstep(.2, .8, g), .65);                      // push away from mid-grey so the type stays readable

  float hs = 7. * (u_res.y / 900.) + 3.;                       // halftone press
  float dist = length(fract(rot(.38) * gl_FragCoord.xy / hs) - .5);
  float ht = smoothstep(dist - .08, dist + .02, sqrt(v) * .72) * .95 * smoothstep(.02, .12, v) + (grain - .5) * .1 * (1. - quiet);   // no stray dots where the light is off
  g = mix(g, ht, u_ht);

  float dust = step(.9982, hash12(floor(gl_FragCoord.xy / 1.6) + floor(u_time * 10.)));
  g += dust * .7 * (1. - v) * (1. - u_inv) * (1. - .9 * quiet);
  // reading scrim: quiet the field behind the text column (left side on wide screens, everywhere on phones);
  // applied before the inversion, so in the white world it brightens instead
  float wide = clamp((asp - .85) / .4, 0., 1.);
  float scol = mix(1., 1. - smoothstep(.5, 1., uv.x), wide);
  g *= 1. - u_scrim * scol;
  g = mix(g, 1. - g, u_inv * (1. - u_col));                                   // white world (scene 3)
  vec3 col = mix(vec3(g) * vec3(.92, .97, .94), plasma(clamp(g, 0., 1.)), u_col);
  col *= 1. - .5 * dot(uv - .5, uv - .5);
  gl_FragColor = vec4(col, 1.);
}`, { uniforms: { u_zoom: 1, u_warp: .28, u_ht: 0, u_inv: 0, u_seed: 0, u_drift: 0, u_calm: .35, u_dim: 1, u_col: 0, u_scrim: .6 }, dpr: 1, ease: .06 });

/* one look per section (matches data-kf in the HTML) */
const KF = [
  { u_zoom: 1.0, u_warp: .28, u_ht: 0, u_inv: 0, u_calm: .35, u_dim: 1  , u_scrim: .7 },  // 0 intro       — light in the corners, text stays clean
  { u_zoom: 1.7, u_warp: .6,  u_ht: 0, u_inv: 0, u_calm: 1,   u_dim: .6 , u_scrim: .35 },  // 1 experience  — calm reading
  { u_zoom: 1.5, u_warp: .5,  u_ht: 0, u_inv: 0, u_calm: .9,  u_dim: .8 , u_scrim: .35 },  // 2 projects    — busier
  { u_zoom: 1.3, u_warp: .4,  u_ht: 0, u_inv: 0, u_calm: 1,   u_dim: .6 , u_scrim: .35 },  // 3 education
  { u_zoom: 2.2, u_warp: .7,  u_ht: 1, u_inv: 0, u_calm: 1,   u_dim: .45, u_scrim: .25 },  // 4 research    — halftone print
  { u_zoom: .8,  u_warp: .35, u_ht: 0, u_inv: 1, u_calm: 1,   u_dim: 1  , u_scrim: .4 },  // 5 culture     — white world
  { u_zoom: 1.1, u_warp: .2,  u_ht: 0, u_inv: 0, u_calm: 1,   u_dim: .9 , u_scrim: .4 },  // 6 contact     — calm
];

/* ---------- sections, side nav, label, progress ---------- */
const secs = [...document.querySelectorAll('main > section')];
const nav = document.getElementById('nav'), label = document.getElementById('label'), bar = document.getElementById('bar');
nav.innerHTML = secs.map((sc) => `<a href="#${sc.id}"><span>${sc.dataset.name}</span><i></i></a>`).join('');
const dots = [...nav.children];
const brand = document.getElementById('brand');
let colour = false, cur = -1;

function update() {
  const mid = innerHeight * .5;
  let k = 0; secs.forEach((sc, i) => { if (sc.getBoundingClientRect().top <= mid) k = i; });
  if (k !== cur) {
    cur = k;
    for (const [u, v] of Object.entries(KF[+secs[k].dataset.kf])) s.to(u, v);
    brand.classList.toggle('off', k === 0); brand.tabIndex = k === 0 ? -1 : 0;   // the hero already shows the name
    label.textContent = `${String(k + 1).padStart(2, '0')} / ${secs[k].dataset.name}`;
    dots.forEach((d, i) => { d.classList.toggle('on', i === k); i === k ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'); });
  }
  const max = document.documentElement.scrollHeight - innerHeight, p = max > 0 ? scrollY / max : 0;
  s.to('u_seed', p * 14);          // the field keeps evolving as you scroll
  s.to('u_drift', p * 3.5);
  bar.style.transform = `scaleX(${p})`;
}
addEventListener('scroll', update, { passive: true }); addEventListener('resize', update); update();

/* ---------- add colour: the plasma theme from the original ---------- */
const cbtn = document.getElementById('colour');
cbtn.addEventListener('click', () => {
  colour = !colour; document.body.classList.toggle('tinted', colour); s.to('u_col', colour ? 1 : 0);
  cbtn.textContent = colour ? '− Remove colour' : '+ Add colour'; cbtn.setAttribute('aria-pressed', colour);
});

/* ---------- reveal on scroll ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
document.querySelectorAll('.rv').forEach((el) => {
  if (!el.style.getPropertyValue('--d')) {
    const sibs = [...el.parentElement.children].filter((c) => c.classList.contains('rv'));
    el.style.setProperty('--d', `${Math.min(sibs.indexOf(el), 5) * 90}ms`);
  }
  io.observe(el);
});

/* ---------- name condenses out of film grain (from the original) ---------- */
(function grainIn() {
  const el = document.querySelector('.name'), f = document.getElementById('gi1');
  const thr = [...f.querySelectorAll('feFuncA')].pop(), turb = f.querySelector('feTurbulence');
  if (reduceMotion) { el.style.filter = 'none'; return; }
  const t0 = performance.now(), DUR = 2.6;
  const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  (function step(now) {
    const t = (now - t0) / 1000, p = Math.min(1, Math.max(0, (t - .15) / DUR));
    const e = (sm(p * 3) + sm(p * 3 - 1) + sm(p * 3 - 2)) / 3;     // three waves of grain rolling across
    thr.setAttribute('intercept', (-38 * (1 - e)).toFixed(2));
    turb.setAttribute('seed', String(1 + Math.floor(t * 24) % 97));
    if (p < 1) requestAnimationFrame(step); else el.style.filter = 'none';
  })(t0);
})();

/* ---------- clock ---------- */
const clock = document.getElementById('clock');
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const tick = () => { clock.textContent = 'Lisbon ' + fmt.format(new Date()); };
tick(); setInterval(tick, 1000);
document.getElementById('year').textContent = new Date().getFullYear();

/* ---------- email: copy to clipboard instead of opening a mail app ---------- */
document.querySelectorAll('[data-copy]').forEach((el) => {
  const label = el.querySelector('[data-copy-label]') || el.querySelector('.mask > span') || el, original = label.textContent;
  let timer;
  el.addEventListener('click', async (e) => {
    e.preventDefault();
    const text = el.dataset.copy;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = Object.assign(document.createElement('textarea'), { value: text });
      t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    label.textContent = 'Copied ✓';
    clearTimeout(timer); timer = setTimeout(() => { label.textContent = original; }, 1800);
  });
});
