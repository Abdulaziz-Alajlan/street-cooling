/* 3D street: scene, scenarios, thermal layers, air tracers, camera and HUD */
(function () {
'use strict';
const D = window.DATA, M = window.MODEL, UNITS = M.units;
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const TOUCH = matchMedia('(pointer:coarse)').matches, STILL = !!window.__STILL;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- shared data helpers (also used by the dashboards) ---------- */
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function scale(lo, hi, cols) { const c = cols.map(hex), n = c.length - 1; return v => { let t = clamp((v - lo) / (hi - lo), 0, 1) * n; const i = Math.min(n - 1, Math.floor(t)); t -= i; const a = c[i], b = c[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }; }
const tempRGB = scale(22, 38, ['#0b2a8f', '#2f6bff', '#a9c3ff', '#ededed', '#ffb199', '#ff4a1c', '#9e1208']);
const rhRGB = scale(40, 75, ['#f5f8ff', '#c9d9ff', '#7fa4ff', '#2f6bff']);
const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
function sample(F, x, y) { const xs = D.x, zs = D.z; let fx = clamp((x - xs[0]) / (xs[xs.length - 1] - xs[0]), 0, 1) * (xs.length - 1), fy = clamp((y - zs[0]) / (zs[zs.length - 1] - zs[0]), 0, 1) * (zs.length - 1); const i = Math.min(xs.length - 2, fx | 0), j = Math.min(zs.length - 2, fy | 0); fx -= i; fy -= j; return lerp(lerp(F[j][i], F[j][i + 1], fx), lerp(F[j + 1][i], F[j + 1][i + 1], fx), fy); }
const prof = (arr, x) => { const t = clamp(x, 0, 110), i = Math.min(109, t | 0); return lerp(arr[i], arr[i + 1], t - i); };
function heatIndex(tc, rh) { /* US National Weather Service heat index */ const T = tc * 9 / 5 + 32; let hi = 0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094); if ((hi + T) / 2 >= 80) { hi = -42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh - 6.83783e-3 * T * T - 5.481717e-2 * rh * rh + 1.22874e-3 * T * T * rh + 8.5282e-4 * T * rh * rh - 1.99e-6 * T * T * rh * rh; if (rh < 13 && T >= 80 && T <= 112) hi -= (13 - rh) / 4 * Math.sqrt((17 - Math.abs(T - 95)) / 17); else if (rh > 85 && T >= 80 && T <= 87) hi += (rh - 85) / 10 * (87 - T) / 5; } else hi = (hi + T) / 2; return (hi - 32) * 5 / 9; }
const KEY = { cool: 'final', shade: 'noac' };
window.CS = { D, M, UNITS, tempRGB, rhRGB, css, sample, prof, heatIndex, clamp, lerp, $, $$ };

function main() {
/* ---------- state ---------- */
const S = { scenario: 'cool', time: 'day', view: 'walk', layers: { flow: true, floor: false, slice: false, labels: true }, tour: false,
  walk: { x: 18.6, z: 1.9, yaw: -0.07, pitch: 0.06 }, orbit: { x: 55, az: -2.15, el: 0.5, dist: 92, ty: 2.5 } };
const stage = $('#street'), canvas = $('#gl');
let renderer;
if (!window.THREE) { $('.loading').innerHTML = '<b>3D view did not load</b><span>The 3D library could not be reached. Check the connection and reload. The analysis below still works.</span>'; return; }
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('.loading').innerHTML = '<b>3D view unavailable</b><span>This browser could not start WebGL. The analysis below still works.</span>'; return; }
THREE.ColorManagement.legacyMode = false;
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1600);
scene.fog = new THREE.Fog(0xcfe3f2, 90, 620);

const MATS = [];
function mat(o) { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o)); MATS.push(m); return m; }
function shade(h, a) { const c = hex(h).map(v => clamp(Math.round(a < 0 ? v * (1 + a) : v + (255 - v) * a), 0, 255)); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); }
function ctex(w, h, draw, rx, ry) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = ANISO; if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); } return t; }
function mesh(geo, material, x, y, z, parent, cast, recv) { const m = new THREE.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); m.castShadow = cast !== false; m.receiveShadow = recv !== false; (parent || scene).add(m); return m; }
function merge(list) { let n = 0; const gs = list.map(g => g.index ? g.toNonIndexed() : g); gs.forEach(g => n += g.attributes.position.count); const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0; gs.forEach(g => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; }); const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return out; }
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function inst(geo, material, items, parent, cast) { const im = new THREE.InstancedMesh(geo, material, items.length); items.forEach((it, i) => { _e.set(it.rx || 0, it.ry || 0, it.rz || 0); _q.setFromEuler(_e); _s.set(it.sx || it.s || 1, it.sy || it.s || 1, it.sz || it.s || 1); _m4.compose(_v.set(it.x, it.y, it.z), _q, _s); im.setMatrixAt(i, _m4); if (it.c) im.setColorAt(i, new THREE.Color(it.c)); }); im.castShadow = cast !== false; im.receiveShadow = true; (parent || scene).add(im); return im; }

const G = { base: new THREE.Group(), now: new THREE.Group(), design: new THREE.Group(), cool: new THREE.Group(), left: new THREE.Group() };
Object.values(G).forEach(g => { if (g !== G.left) scene.add(g); }); G.base.add(G.left);
const EM = { win: [], led: [], unit: [], bulb: [], sign: [] };

/* ---------- sky and light ---------- */
const skyC = document.createElement('canvas'); skyC.width = 1024; skyC.height = 512; const skyT = new THREE.CanvasTexture(skyC); skyT.encoding = THREE.sRGBEncoding;
const dome = new THREE.Mesh(new THREE.SphereGeometry(1300, 40, 20), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })); scene.add(dome);
function paintSky(top, mid, hor, cr, ca) { const g = skyC.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 258); gr.addColorStop(0, top); gr.addColorStop(0.7, mid); gr.addColorStop(1, hor); g.fillStyle = gr; g.fillRect(0, 0, 1024, 258); g.fillStyle = hor; g.fillRect(0, 256, 1024, 256); const R = rng(5);
  for (let i = 0; i < 40; i++) { const x = 40 + R() * 944, y = 96 + R() * 132, sz = 26 + R() * 60; for (let k = 0; k < 7; k++) { const px = x + (R() - 0.5) * sz * 2.6, py = y + (R() - 0.5) * sz * 0.3, r = sz * (0.4 + R() * 0.6); g.save(); g.translate(px, py); g.scale(1, 0.32); const rg = g.createRadialGradient(0, 0, 0, 0, 0, r); rg.addColorStop(0, `rgba(${cr},${ca * (0.45 + R() * 0.55)})`); rg.addColorStop(1, `rgba(${cr},0)`); g.fillStyle = rg; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore(); } } skyT.needsUpdate = true; }
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0xc9b79a, 0.5); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true; scene.add(sun, sun.target);
sun.shadow.mapSize.set(TOUCH ? 2048 : 4096, TOUCH ? 2048 : 4096); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 440 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
const fillL = new THREE.DirectionalLight(0xfff3e0, 0.6); fillL.position.set(40, 200, 30); scene.add(fillL); const transL = new THREE.DirectionalLight(0xfff2dc, 0); transL.position.set(55, 300, 0); transL.target.position.set(55, 0, 0); scene.add(transL, transL.target);
const lamps = [8, 32, 56, 80, 104].map(x => { const l = new THREE.PointLight(0xffc98a, 0, 34, 1.6); l.position.set(x, 3.9, -1); scene.add(l); return l; });
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

/* ---------- street shape (site measurements: about 10.7 m wide at the west end, 6.3 m at the east end) ---------- */
const ZN = -5.35, Wd = x => x <= 15 ? 10.7 : x >= 94 ? 6.3 : 10.7 - (x - 15) * 4.4 / 79, zS = x => ZN + Wd(x), zC = x => ZN + Wd(x) / 2;
const R0 = rng(7), R1 = rng(3);
const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
function ribbon(x0, x1, zA, zB, y, rep) { const P = [], U = [], I = [], n = Math.round(x1 - x0); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, u = rep ? x / rep : (x - x0) / (x1 - x0); P.push(x, y, zA(x), x, y, zB(x)); U.push(u, rep ? zA(x) / rep : 0, u, rep ? zB(x) / rep : 1); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; }
const noise = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${R0() < 0.5 ? 0 : 255},${R0() < 0.5 ? 0 : 255},${R0() < 0.5 ? 0 : 235},${R0() * a})`; g.fillRect(R0() * w, R0() * h, 1 + R0() * 3, 1 + R0() * 3); } };

/* ---------- ground ---------- */
const paver = ctex(512, 512, (g, w) => { g.fillStyle = '#9d9482'; g.fillRect(0, 0, w, w); g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4); for (let r = -40; r < 40; r++) for (let c = -40; c < 40; c++) { const v = Math.round((R0() - 0.5) * 26), hz = (r + c) % 2 === 0; g.fillStyle = `rgb(${203 + v},${190 + v},${168 + v})`; if (hz) g.fillRect(c * 22.6 + 1, r * 22.6 + 1, 43.2, 20.6); else g.fillRect(c * 22.6 + 1, r * 22.6 + 1, 20.6, 43.2); } g.restore(); noise(g, w, w, 5000, 0.07); }, 1, 1);
paver.repeat.set(156 / 3.2, 44 / 3.2);
const cobble = ctex(256, 256, (g, w) => { g.fillStyle = '#5f6266'; g.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) { const v = Math.round((R0() - 0.5) * 34); g.fillStyle = `rgb(${132 + v},${134 + v},${138 + v})`; g.beginPath(); g.roundRect(c * 16 + 1.5, r * 16 + 1.5, 13, 13, 2.5); g.fill(); } noise(g, w, w, 1500, 0.08); }, 1, 1);
mesh(flat(1800, 1800), mat({ color: '#77705f', roughness: 1 }), 55, -0.08, 0, G.base, false);
mesh(flat(156, 44), mat({ map: paver, bumpMap: paver, bumpScale: 0.012, color: '#d6d0c6', roughness: 0.93 }), 48, 0, 0, G.base, false);
mesh(ribbon(-16, 124, x => zC(x) - 1.5, x => zC(x) + 1.5, 0.004, 2), mat({ map: cobble, bumpMap: cobble, bumpScale: 0.02, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0, 0, 0, G.base, false);
/* roads around the block: [centre x, centre z, length, width, rotation] */
const ROADS = [[45, -46, 420, 8, 0], [45, 43, 420, 8, 0], [127, 0, 420, 9, -1.107], [-135, 0, 200, 10, 0], [-19, -60, 127, 10, 1.234], [26.5, -27.2, 37.5, 5, Math.PI / 2], [63.5, -27.2, 37.5, 6.4, Math.PI / 2], [11.5, 25.4, 35, 5, Math.PI / 2], [46, 25, 35, 3.6, Math.PI / 2]];
const asphalt = mat({ color: '#3d3f43', roughness: 0.96 }), kerb = mat({ color: '#a9a69e', roughness: 0.9 }), lineM = new THREE.MeshBasicMaterial({ color: 0xd8d8d0 });
ROADS.forEach((r, i) => { const a = mesh(flat(r[2], r[3]), asphalt, r[0], i < 5 ? -0.03 + i * 0.001 : 0.006, r[1], G.base, false); a.rotation.y = r[4]; if (i < 5) { const k = mesh(flat(r[2], r[3] + 3), kerb, r[0], -0.05, r[1], G.base, false); k.rotation.y = r[4]; for (let d = -r[2] / 2 + 4; d < r[2] / 2; d += 9) { const l = mesh(flat(3, 0.14), lineM, r[0] + Math.cos(r[4]) * d, -0.02 + i * 0.001, r[1] - Math.sin(r[4]) * d, G.base, false, false); l.rotation.y = r[4]; } } });
const nearRoadOne = (r, x, z, m) => { const dx = x - r[0], dz = z - r[1], c = Math.cos(r[4]), s = Math.sin(r[4]); return Math.abs(dx * c - dz * s) < r[2] / 2 + m && Math.abs(dx * s + dz * c) < r[3] / 2 + m; };
const nearRoad = (x, z, m) => ROADS.some(r => { const dx = x - r[0], dz = z - r[1], c = Math.cos(r[4]), s = Math.sin(r[4]), along = dx * c - dz * s, across = dx * s + dz * c; return Math.abs(along) < r[2] / 2 + m && Math.abs(across) < r[3] / 2 + m; });

/* ---------- buildings ---------- */
function facade(wm, hm, style, col, seed, P) {
  P = P || 34; const W = Math.round(wm * P), H = Math.round(hm * P), R = rng(seed), c = document.createElement('canvas'), e = document.createElement('canvas');
  c.width = e.width = W; c.height = e.height = H; const g = c.getContext('2d'), ge = e.getContext('2d'); ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const Y = m => H - m * P, GF = 3.7;
  g.fillStyle = col; g.fillRect(0, 0, W, H);
  if (style === 'stone') { for (let y = 0, r = 0; y < H; y += 10, r++) for (let x = -(r % 2) * 13; x < W; x += 26) { const v = (R() - 0.5) * 0.24; g.fillStyle = v > 0 ? `rgba(255,240,215,${v})` : `rgba(60,35,10,${-v})`; g.fillRect(x, y, 25, 9); } g.fillStyle = 'rgba(60,40,20,.25)'; for (let y = 0; y < H; y += 10) g.fillRect(0, y, W, 1); }
  else if (style === 'timber') { for (let x = 0; x < W; x += 6) { g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${0.03 + R() * 0.12})` : `rgba(255,220,170,${0.03 + R() * 0.08})`; g.fillRect(x, 0, 5, H); g.fillStyle = 'rgba(40,20,10,.3)'; g.fillRect(x + 5, 0, 1, H); } }
  else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); for (let k = 0; k < 14; k++) { const x = R() * W; const s = g.createLinearGradient(0, 0, 0, H * (0.2 + R() * 0.5)); s.addColorStop(0, 'rgba(60,50,40,.10)'); s.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = s; g.fillRect(x, 0, 6 + R() * 26, H); } }
  if (style === 'glass') {
    const top = Y(hm - 0.5), bot = Y(GF), gr = g.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, '#b4d2e2'); gr.addColorStop(0.5, '#7aa6c0'); gr.addColorStop(1, '#4c7b95'); g.fillStyle = gr; g.fillRect(0, top, W, bot - top);
    for (let m = GF; m < hm - 1; m += 3.2) for (let x = 0; x < W; x += 1.5 * P) { g.fillStyle = `rgba(${R() < 0.5 ? 255 : 10},${R() < 0.5 ? 255 : 30},${R() < 0.5 ? 255 : 50},${R() * 0.1})`; g.fillRect(x, Y(m + 3.2), 1.5 * P, 3.2 * P); }
    g.fillStyle = 'rgba(15,35,50,.34)'; for (let m = GF; m < hm - 1; m += 3.2) g.fillRect(0, Y(m + 0.6), W, 0.6 * P);
    g.fillStyle = 'rgba(20,40,55,.9)'; for (let x = 0; x <= W; x += 1.5 * P) g.fillRect(x - 1.5, top, 3, bot - top); for (let m = GF; m < hm; m += 3.2) g.fillRect(0, Y(m) - 2, W, 4);
    for (let m = GF + 0.6; m < hm - 1.4; m += 3.2) for (let x = 0; x < W; x += 1.5 * P) if (R() < 0.42) { ge.globalAlpha = 0.45 + R() * 0.55; ge.fillStyle = R() < 0.6 ? '#ffd9a0' : '#cfe6ff'; ge.fillRect(x + 2, Y(m + 2.5), 1.5 * P - 4, 2.5 * P - 5); } ge.globalAlpha = 1;
  } else {
    const ww = 1.5, wh = 1.75, gap = style === 'timber' ? 3.4 : 2.9, n = Math.max(1, Math.floor((wm - 1.2) / gap)), x0 = (wm - (n - 1) * gap - ww) / 2;
    for (let m = GF + 1.0; m + wh < hm - 0.4; m += 3.3) for (let i = 0; i < n; i++) { const x = (x0 + i * gap) * P, y = Y(m + wh); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x - 3, y - 3, ww * P + 6, wh * P + 8); g.fillStyle = '#1d2a34'; g.fillRect(x, y, ww * P, wh * P); const gr = g.createLinearGradient(x, y, x + ww * P, y + wh * P); gr.addColorStop(0, 'rgba(160,198,222,.65)'); gr.addColorStop(1, 'rgba(40,70,95,.22)'); g.fillStyle = gr; g.fillRect(x + 2, y + 2, ww * P - 4, wh * P - 4); g.fillStyle = 'rgba(245,245,245,.6)'; g.fillRect(x + ww * P / 2 - 1, y, 2, wh * P); g.fillRect(x, y + wh * P * 0.36, ww * P, 2); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - 3, y + wh * P, ww * P + 6, 4); if (R() < 0.55) { ge.globalAlpha = 0.6 + R() * 0.4; ge.fillStyle = '#ffcf8a'; ge.fillRect(x + 2, y + 2, ww * P - 4, wh * P - 4); ge.globalAlpha = 1; } }
  }
  g.fillStyle = style === 'glass' ? '#27353f' : shade(col, -0.2); g.fillRect(0, Y(GF), W, GF * P);
  g.fillStyle = style === 'timber' ? '#2f2119' : '#18222a'; g.fillRect(0, Y(GF), W, 0.75 * P);
  const nb = Math.max(1, Math.round(wm / 5.6)), bw = wm / nb;
  for (let b = 0; b < nb; b++) { const x = b * bw * P + 0.35 * P, w = bw * P - 0.7 * P, y = Y(2.95), h = 2.65 * P, np = Math.max(2, Math.round(w / (1.3 * P)));
    const ig = g.createLinearGradient(0, y, 0, y + h); ig.addColorStop(0, '#54463a'); ig.addColorStop(0.5, '#2f2720'); ig.addColorStop(1, '#191613'); g.fillStyle = ig; g.fillRect(x, y, w, h);
    for (let k = 0; k < 6; k++) { const sw = w * (0.07 + R() * 0.13), sh = h * (0.18 + R() * 0.3); g.fillStyle = `rgba(${150 + R() * 70 | 0},${112 + R() * 50 | 0},${74 + R() * 40 | 0},${0.22 + R() * 0.3})`; g.fillRect(x + R() * (w - sw), y + h * 0.86 - sh - R() * h * 0.2, sw, sh); }
    for (let lx = x + 0.45 * P; lx < x + w - 0.3 * P; lx += 0.85 * P) { const ly = y + 0.32 * P, rg = g.createRadialGradient(lx, ly, 0, lx, ly, 0.42 * P); rg.addColorStop(0, 'rgba(255,228,176,.95)'); rg.addColorStop(1, 'rgba(255,228,176,0)'); g.fillStyle = rg; g.fillRect(lx - 0.45 * P, y, 0.9 * P, 0.85 * P); const re = ge.createRadialGradient(lx, ly, 0, lx, ly, 0.42 * P); re.addColorStop(0, 'rgba(255,224,170,1)'); re.addColorStop(1, 'rgba(255,224,170,0)'); ge.fillStyle = re; ge.fillRect(lx - 0.45 * P, y, 0.9 * P, 0.85 * P); }
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, 'rgba(150,190,215,.40)'); gr.addColorStop(0.5, 'rgba(70,100,120,.20)'); gr.addColorStop(1, 'rgba(30,50,65,.26)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.moveTo(x + w * 0.15, y); g.lineTo(x + w * 0.4, y); g.lineTo(x + w * 0.2, y + h); g.lineTo(x, y + h); g.fill();
    g.fillStyle = 'rgba(8,13,17,.35)'; g.fillRect(x + (w / np) * Math.floor(np / 2) + 2, y + 3, w / np - 4, h - 3);
    g.fillStyle = 'rgba(28,34,40,.95)'; for (let k = 0; k <= np; k++) g.fillRect(x + k * w / np - 1.5, y, 3, h); g.fillRect(x, y, w, 3); g.fillRect(x, y + h - 0.12 * P, w, 0.12 * P);
    ge.globalAlpha = 0.5; ge.fillStyle = '#ffc57a'; ge.fillRect(x + 2, y + 2, w - 4, h - 4); ge.globalAlpha = 1; }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, Y(0.32), W, 0.32 * P); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 0, W, 0.3 * P);
  const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(e); map.encoding = em.encoding = THREE.sRGBEncoding; map.anisotropy = em.anisotropy = ANISO; return { map, em };
}
const roofs = [], aoT = ctex(8, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
aoT.encoding = THREE.LinearEncoding; const aoM = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: aoT, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
const roofM = mat({ color: '#9f9a90' }), roofT = ctex(256, 256, (g, w) => { g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, w, w); for (let i = 0; i < 9; i++) { g.fillStyle = R0() < 0.5 ? `rgba(40,38,32,${0.02 + R0() * 0.035})` : `rgba(255,250,240,${0.03 + R0() * 0.05})`; g.fillRect(R0() * w, R0() * w, 20 + R0() * 90, 14 + R0() * 60); } g.strokeStyle = 'rgba(0,0,0,.07)'; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, i * 51 + 8); g.lineTo(w, i * 51 + 8); g.stroke(); } noise(g, w, w, 3200, 0.08); }, 2, 2), roofMs = ['#8a857a', '#b0aa9c', '#716d66', '#bdb6a6', '#9a8f7e'].map(c => mat({ color: c, map: roofT, roughness: 0.95 }));
const sideT = ctex(512, 512, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); for (let k = 0; k < 12; k++) { const x = R0() * w, s = g.createLinearGradient(0, 0, 0, 320); s.addColorStop(0, 'rgba(60,50,40,.13)'); s.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = s; g.fillRect(x, 0, 10 + R0() * 30, 320); } for (let rr = 0; rr < 3; rr++) for (let c = 0; c < 4; c++) if ((rr * 4 + c) % 5 !== 2) { const x = 40 + c * 124, y = 46 + rr * 165; g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x - 4, y - 4, 60, 94); g.fillStyle = '#3d4d59'; g.fillRect(x, y, 52, 82); g.fillStyle = 'rgba(190,215,235,.35)'; g.fillRect(x, y, 52, 30); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x - 4, y + 82, 60, 5); } noise(g, w, w, 900, 0.035); });
const fasD = mat({ color: '#18222a', roughness: 0.7 }), fasT = mat({ color: '#2f2119' }), canoM = mat({ color: '#2c3740', roughness: 0.5, metalness: 0.6 }), PILS = [[], []];
function building(side, x0, x1, h, style, col, seed, dep, zf) {
  const w = x1 - x0, f = facade(w, h, style, col, seed, 54), glass = style === 'glass', front = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: glass ? 0.16 : 0.88, metalness: glass ? 0.85 : 0 }); if (glass) front.userData.k = 3;
  EM.win.push(front); const wc = shade(glass ? '#8fb0c2' : col, -0.12), wall = mat({ map: sideT, color: wc }), ms = glass ? [front, front, roofMs[seed % 5], wall, front, front] : [wall, wall, roofMs[seed % 5], wall, wall, wall]; ms[side < 0 ? 4 : 5] = front; const fz = side < 0 ? (zf === undefined ? ZN : zf) : zf, grp = side < 0 ? G.left : G.base;
  mesh(new THREE.BoxGeometry(w, h, dep), ms, x0 + w / 2, h / 2, fz + side * dep / 2, grp);
  const ao = mesh(new THREE.PlaneGeometry(w, 1.5).rotateX(-Math.PI / 2), aoM, x0 + w / 2, 0.012, fz - side * 0.75, grp, false, false); if (side < 0) ao.rotation.y = Math.PI; ao.renderOrder = 1;
  mesh(new THREE.BoxGeometry(w - 0.02, 0.75, 0.12), style === 'timber' ? fasT : fasD, x0 + w / 2, 3.325, fz - side * 0.06, grp);
  const nb = Math.max(1, Math.round(w / 5.6)), bw = w / nb, pc = shade(glass ? '#5a6a76' : col, -0.16); for (let b = 0; b <= nb; b++) PILS[side < 0 ? 0 : 1].push({ x: clamp(x0 + b * bw, x0 + 0.26, x1 - 0.26), y: 1.475, z: fz - side * 0.08, c: pc });
  if (style !== 'render') mesh(new THREE.BoxGeometry(w, 0.07, 1.0), canoM, x0 + w / 2, 3.78, fz - side * 0.5, grp);
  roofs.push({ x0, x1, h, z0: Math.min(fz, fz + side * dep), z1: Math.max(fz, fz + side * dep), grp, col: wc });
}
const NB = [[-9, 24, 9, 'render', '#d9cfbb', 14], [29, 45, 7, 'stone', '#d9c6a2', 13], [45, 60, 9, 'render', '#4a4744', 16], [67, 79, 11, 'render', '#a7a39c', 15], [79, 92, 16, 'glass', '#9fb6c4', 18], [92, 110.5, 16, 'glass', '#9fb6c4', 13.6, ZN - 4.4]];
NB.forEach((b, i) => building(-1, b[0], b[1], b[2], b[3], b[4], 11 + i, b[5], b[6]));
const SB = [[-26, 8, 8, 'render', '#d5cdbd', 15], [15, 27, 7, 'render', '#dcc3b0', 15], [27, 44, 8, 'render', '#e6e1d8', 15], [48, 64, 10, 'stone', '#b88a55', 16], [64, 80, 15, 'glass', '#9fb6c4', 17], [89, 99, 8, 'timber', '#7a4a30', 15], [99, 116, 7, 'render', '#c27a62', 15]].map(b => b.concat([+zS((b[0] + b[1]) / 2).toFixed(2)]));
SB.forEach((b, i) => building(1, b[0], b[1], b[2], b[3], b[4], 31 + i, b[5], b[6]));
inst(new THREE.BoxGeometry(0.52, 2.95, 0.16), mat({ color: '#ffffff' }), PILS[0], G.left); inst(new THREE.BoxGeometry(0.52, 2.95, 0.16), mat({ color: '#ffffff' }), PILS[1], G.base);
const southFront = x => { const b = SB.find(q => x >= q[0] && x <= q[1]); return b ? b[6] : zS(x) + 3; };
/* low yellow wall with a pergola near the east corner, as on site */

/* surrounding city: dense low blocks with roof plant, a few towers */
const ctxF = [['#d8cfbc', 'render'], ['#c9c4ba', 'render'], ['#dcc9a8', 'stone'], ['#e2ddd2', 'render'], ['#bfb6a6', 'render'], ['#d2b99a', 'stone']].map((c, i) => { const f = facade(20, 9.4, c[1], c[0], 50 + i), m = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0 }); EM.win.push(m); return m; });
const CTXC = ['#cdc4b1', '#bfbab0', '#d1bf9f', '#d7d2c7', '#b5ac9c', '#c7af91'];
const towF = ['#aab7bd', '#c3c6c4'].map((c, i) => { const f = facade(22, 40, 'glass', c, 80 + i), m = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3, metalness: 0.5 }); EM.win.push(m); return m; });
const blockBox = (x0, x1, z0, z1, h, grp) => { const fi = (R1() * 6) | 0; let f = ctxF[fi]; if (h > 20) f = towF[fi % 2]; const rm = roofMs[(R1() * 5) | 0]; mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), [f, f, rm, rm, f, f], (x0 + x1) / 2, h / 2, (z0 + z1) / 2, grp); roofs.push({ x0, x1, h, z0, z1, grp, ctx: 1, col: CTXC[fi] }); };
const inBlock = (x, z) => (x > -34 && x < 126 && z > -44 && z < 41) || (x > -66 && x <= -34 && z > -8 && z < 41);
for (let gx = -190; gx < 300; gx += 21) for (let gz = -230; gz < 230; gz += 19) { const x = gx + R1() * 6, z = gz + R1() * 5, w = 12 + R1() * 8, d = 11 + R1() * 7; if (inBlock(x, z) || inBlock(x - w / 2, z) || inBlock(x + w / 2, z) || nearRoad(x, z, Math.max(w, d) / 2 + 0.5)) continue; const far = Math.hypot(x - 55, z) > 215, h = far && R1() < 0.07 ? 22 + R1() * 30 : 4 + R1() * 8; blockBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h, z < -6 ? G.left : G.base); }
[[-12, 6, -40.4, -19.6, 8], [6, 24, -40.4, -19.6, 10], [29, 45, -40.4, -18.6, 9], [45, 60, -40.4, -21.6, 7], [67, 79, -40.4, -20.6, 8], [79, 97, -40.4, -23.6, 12]].forEach(b => blockBox(b[0], b[1], b[2], b[3], b[4], G.left));
[[-60, -44, 5.6, 37.6, 9], [-43.4, -27, 5.6, 37.6, 7], [-26, 8, 20.6, 37.6, 10], [15, 30, 20.6, 37.6, 8], [30, 44, 19.6, 37.6, 9], [48, 64, 19.4, 37.6, 7], [64, 80, 19.6, 37.6, 11], [80, 89, 13.4, 37.6, 6], [89, 104, 16.3, 37.6, 9], [104, 118, 16.3, 37.6, 8]].forEach(b => blockBox(b[0], b[1], b[2], b[3], b[4], G.base));
{ const pa = [[], []]; roofs.forEach(r => { const k = r.grp === G.left ? 0 : 1, w = r.x1 - r.x0, d = r.z1 - r.z0, c = r.col || '#cfc9bd', y = r.h + 0.4, xm = (r.x0 + r.x1) / 2, zm = (r.z0 + r.z1) / 2; pa[k].push({ x: xm, y, z: r.z0 + 0.12, sx: w, sy: 0.8, sz: 0.24, c }, { x: xm, y, z: r.z1 - 0.12, sx: w, sy: 0.8, sz: 0.24, c }, { x: r.x0 + 0.12, y, z: zm, sx: 0.24, sy: 0.8, sz: d, c }, { x: r.x1 - 0.12, y, z: zm, sx: 0.24, sy: 0.8, sz: d, c }); }); const pg = new THREE.BoxGeometry(1, 1, 1), pm = mat({ color: '#ffffff', roughness: 0.9 }); inst(pg, pm, pa[0], G.left); inst(pg, pm, pa[1], G.base); }
{ const acs = { L: [], B: [] }, tanks = { L: [], B: [] }, heads = { L: [], B: [] }; roofs.forEach(r => { const k = r.grp === G.left ? 'L' : 'B', w = r.x1 - r.x0, d = r.z1 - r.z0, n = r.ctx ? 2 + (R1() * 3 | 0) : 3 + (R1() * 5 | 0); for (let i = 0; i < n; i++) acs[k].push({ x: r.x0 + 1.5 + R1() * (w - 3), y: r.h + 0.75, z: r.z0 + 1.5 + R1() * (d - 3), ry: R1() < 0.5 ? 0 : Math.PI / 2, s: 0.8 + R1() * 0.5 }); if (R1() < 0.6) tanks[k].push({ x: r.x0 + 2 + R1() * (w - 4), y: r.h + 1.0, z: r.z0 + 2 + R1() * (d - 4) }); if (R1() < 0.7) heads[k].push({ x: r.x0 + 2.5 + R1() * (w - 5), y: r.h + 1.6, z: r.z0 + 2.5 + R1() * (d - 5), sx: 0.8 + R1() * 0.6 }); });
  const acM = mat({ color: '#c8c8c4', roughness: 0.6, metalness: 0.3 }), tkM = mat({ color: '#eceae4', roughness: 0.5 }), hdM = mat({ color: '#b9b2a4' });
  ['L', 'B'].forEach(k => { const p = k === 'L' ? G.left : G.base; inst(new THREE.BoxGeometry(1.3, 0.9, 0.9), acM, acs[k], p); inst(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 12), tkM, tanks[k], p); inst(new THREE.BoxGeometry(3.2, 2.9, 2.8), hdM, heads[k], p); }); }
/* parked cars on the roads around the block */
{ const body = new THREE.BoxGeometry(4.3, 0.7, 1.8).translate(0, 0.62, 0), cab = new THREE.BoxGeometry(2.3, 0.55, 1.6).translate(-0.2, 1.22, 0), cars = [], cols = ['#e8e8e6', '#c9ccd1', '#2b2d31', '#7c8087', '#9b1c1c', '#f1f1ef', '#3a4a66', '#d8d2c2'];
  [[2, 1], [0, -1], [1, 1], [3, -1], [4, 1], [0, 1]].forEach(([ri, sd]) => { const r = ROADS[ri]; for (let d = -60; d < 60; d += 6.2) if (R1() < 0.55) { const x = r[0] + Math.cos(r[4]) * d + Math.sin(r[4]) * sd * (r[3] / 2 - 1.2), z = r[1] - Math.sin(r[4]) * d + Math.cos(r[4]) * sd * (r[3] / 2 - 1.2); cars.push({ x, y: 0, z, ry: r[4], c: cols[(R1() * cols.length) | 0] }); } });
  inst(body, mat({ roughness: 0.35, metalness: 0.5 }), cars, G.base); inst(cab, mat({ color: '#1b2229', roughness: 0.15, metalness: 0.7 }), cars, G.base); }

/* ---------- signs with the real names seen in the site photos ---------- */
function sign(text, x, y, side, zf, o) { o = o || {}; const hgt = o.h || 0.62, len = o.len || Math.max(2.2, text.length * 0.36 * (hgt / 0.62) + 0.8), cv = (lit) => ctex(Math.round(len * 150), Math.round(hgt * 150), (g, w, h) => { g.fillStyle = lit ? '#000' : (o.bg || '#141a1f'); g.fillRect(0, 0, w, h); g.fillStyle = lit ? '#fff1d6' : (o.fg || '#f1ece2'); g.font = `${o.wt || 600} ${Math.round(h * 0.56)}px ${o.font || '"Chakra Petch",sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (o.sp) g.letterSpacing = o.sp; g.fillText(text, w / 2, h * 0.54); });
  const m = mat({ map: cv(false), emissiveMap: cv(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 }); EM.sign.push(m); const b = mesh(new THREE.BoxGeometry(len, hgt, 0.12), m, x, y, zf - side * 0.09, side < 0 ? G.left : G.base); if (side > 0) b.rotation.y = Math.PI; return b; }
sign('THE MEAT CO', 52.5, 3.33, -1, ZN, { wt: 700 }); sign('ATTIC', 85.5, 3.33, -1, ZN, { sp: '10px', bg: '#3b2f29' }); sign('SECCO', 72, 3.33, 1, SB[4][6], { font: 'Georgia,serif', sp: '6px' }); sign('SEOUL', 94, 3.33, 1, SB[5][6], { bg: '#f1ece2', fg: '#7a1d1d' }); sign('MIRAI', 106, 3.33, 1, SB[6][6], { sp: '8px', bg: '#2a2422' });
/* weathered-steel sign blocks and the perforated red screens seen on site */
const rust = (g, w, h) => { g.fillStyle = '#6b4a3a'; g.fillRect(0, 0, w, h); noise(g, w, h, 1400, 0.12); }, cortenP = mat({ map: ctex(128, 128, rust), roughness: 0.85 });
const corten = t => { const m = mat({ map: ctex(256, 384, (g, w, h) => { rust(g, w, h); g.fillStyle = '#efe7da'; g.font = '700 78px "Chakra Petch",sans-serif'; g.textAlign = 'center'; t.forEach((l, i) => g.fillText(l, w / 2, 122 + i * 98)); }), roughness: 0.85 }); return [m, m, cortenP, cortenP, cortenP, cortenP]; };
mesh(new THREE.BoxGeometry(0.4, 3.0, 2.0), corten(['The', 'Meat', 'Co']), 45.05, 1.5, ZN + 1.25, G.left); mesh(new THREE.BoxGeometry(0.36, 2.4, 1.5), corten(['A', 'T T', 'I C']), 78.7, 1.2, ZN + 1.0, G.left);
const holes = ctex(128, 128, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.fillStyle = '#000'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(16 + i * 32, 16 + j * 32, 5 + ((i * 3 + j * 5) % 4) * 2.4, 0, 7); g.fill(); } }, 24, 6); holes.encoding = THREE.LinearEncoding;
mesh(new THREE.PlaneGeometry(12.4, 3.1), mat({ color: '#8b2338', alphaMap: holes, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }), 85.6, 1.55, ZN + 0.75, G.left);

/* ---------- shared materials, outdoor dining, palms ---------- */
const concrete = mat({ color: '#d9d6cf', roughness: 0.9 }), white = mat({ color: '#efede8', roughness: 0.75 }), steel = mat({ color: '#2c3740', roughness: 0.45, metalness: 0.7 }), bronze = mat({ color: '#8a6a3f', roughness: 0.42, metalness: 0.75 }), trunkM = mat({ color: '#7a5a3c', roughness: 0.95 });
const slats = ctex(256, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = Math.round((R0() - 0.5) * 30); g.fillStyle = `rgb(${168 + v},${118 + v},${72 + v})`; g.fillRect(0, i * 8, w, 7); g.fillStyle = '#3b2a1c'; g.fillRect(0, i * 8 + 7, w, 1); } noise(g, w, h, 600, 0.1); }, 2, 2), timber = mat({ map: slats, roughness: 0.7 });
const tableG = merge([new THREE.CylinderGeometry(0.4, 0.4, 0.04, 20).translate(0, 0.74, 0), new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8).translate(0, 0.36, 0), new THREE.CylinderGeometry(0.22, 0.24, 0.03, 16).translate(0, 0.015, 0)]);
const chairG = merge([new THREE.BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.45, 0), new THREE.BoxGeometry(0.42, 0.42, 0.04).translate(0, 0.68, 0.2), new THREE.BoxGeometry(0.04, 0.45, 0.04).translate(0.18, 0.225, 0.18), new THREE.BoxGeometry(0.04, 0.45, 0.04).translate(-0.18, 0.225, 0.18), new THREE.BoxGeometry(0.04, 0.45, 0.04).translate(0.18, 0.225, -0.18), new THREE.BoxGeometry(0.04, 0.45, 0.04).translate(-0.18, 0.225, -0.18)]);
const PALMS = [[19.9, 1], [32.6, -1], [43.2, -1], [57, 1], [69, -1], [81.2, 2], [97, 0], [103, 0], [-9, 1], [-11, -1], [116, -1]].map(([x, s], i) => ({ x, z: s === 0 ? ZN - 1.5 : s === 2 ? zS(x) + 1.7 : s > 0 ? zS(x) - 1.15 : ZN + 1.15, h: 7.2 + (i % 3) * 0.6 }));
const tables = [], chairs = [], dine = (x, z, n, y) => { if (PALMS.some(p => Math.hypot(p.x - x, p.z - z) < 1.9)) return; tables.push({ x, y: y || 0, z }); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.4; chairs.push({ x: x + Math.sin(a) * 0.72, y: y || 0, z: z + Math.cos(a) * 0.72, ry: a }); } };
/* The Meat Co terrace (raised deck with a slatted fence), and tables in front of the other restaurants */
mesh(new THREE.BoxGeometry(14, 0.22, 2.5), timber, 52.6, 0.11, ZN + 1.25, G.left); { const f = []; for (let x = 45.7; x <= 59.5; x += 0.2) if (x < 52 || x > 53.4) f.push({ x, y: 0.72, z: ZN + 2.46 }); for (let z = ZN + 0.1; z < ZN + 2.5; z += 0.2) f.push({ x: 45.65, y: 0.72, z }, { x: 59.55, y: 0.72, z }); inst(new THREE.BoxGeometry(0.07, 1.0, 0.07), mat({ color: '#3a2c24', roughness: 0.8 }), f, G.left); mesh(new THREE.BoxGeometry(14, 0.07, 0.1), steel, 52.6, 1.24, ZN + 2.46, G.left); }
for (let x = 46.9; x < 59.2; x += 2.6) dine(x, ZN + 1.15, 3, 0.22);
for (let x = 65.6; x < 79.5; x += 2.7) dine(x, SB[4][6] - 1.1, 2);
for (let x = 49.6; x < 63.5; x += 3) dine(x, SB[3][6] - 1.2, 3);
for (let x = 16.6; x < 43; x += 3.2) if (x < 25.6 || x > 28.4) dine(x, SB[x < 27 ? 1 : 2][6] - 1.3, x % 2 > 1 ? 4 : 3);
for (let x = 5; x < 23; x += 2.9) dine(x, ZN + 1.25, 3);
for (let x = 90.3; x < 98.5; x += 2.6) dine(x, SB[5][6] - 0.85, 2);
[[82.0, 3.6], [85.0, 5.4], [87.2, 3.2], [84.4, 1.5]].forEach(p => dine(p[0], zS(84.5) + p[1], 3));
for (let x = 94; x < 105; x += 2.8) dine(x, ZN - 2.4, 4);
/* the walled terrace with its pergola at the east end, and the heart sculpture on the corner */
{ const wood = mat({ color: '#6f5238', roughness: 0.8 }); mesh(new THREE.BoxGeometry(14, 2.0, 0.3), mat({ color: '#d9d07a', roughness: 0.9 }), 99, 1.0, ZN - 0.15, G.left); mesh(new THREE.BoxGeometry(14.2, 0.08, 0.42), concrete, 99, 2.04, ZN - 0.15, G.left);
  [ZN - 0.35, ZN - 4.2].forEach(z => mesh(new THREE.BoxGeometry(14, 0.16, 0.12), wood, 99, 3.02, z, G.left)); const sl = [], po = []; for (let x = 92.2; x < 106; x += 0.42) sl.push({ x, y: 3.14, z: ZN - 2.28 }); [92.2, 96.8, 101.4, 105.8].forEach(x => po.push({ x, y: 1.5, z: ZN - 0.35 }, { x, y: 1.5, z: ZN - 4.2 })); inst(new THREE.BoxGeometry(0.07, 0.1, 4.3), wood, sl, G.left); inst(new THREE.BoxGeometry(0.12, 3.0, 0.12), wood, po, G.left);
  const hs = new THREE.Shape(); hs.moveTo(0, -0.9); hs.bezierCurveTo(-1.6, 0.15, -1.0, 1.15, 0, 0.42); hs.bezierCurveTo(1.0, 1.15, 1.6, 0.15, 0, -0.9); const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.26, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 18 }).translate(0, 0, -0.13);
  const ht = mesh(hg, mat({ color: '#c8202a', roughness: 0.32, metalness: 0.25 }), 108.6, 1.75, ZN - 1.6, G.left); ht.rotation.y = -1.0; mesh(new THREE.BoxGeometry(1.5, 0.7, 0.8), concrete, 108.6, 0.35, ZN - 1.6, G.left).rotation.y = -1.0; }
inst(tableG, mat({ color: '#e9e4da', roughness: 0.5 }), tables, G.base); inst(chairG, mat({ color: '#4a4e54', roughness: 0.55, metalness: 0.35 }), chairs, G.base);
{ const aw = ctex(64, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f1ede4' : '#2f3a44'; g.fillRect(i * 8, 0, 8, h); } }, 6, 1); const a = mesh(new THREE.BoxGeometry(15.4, 0.06, 1.6), mat({ map: aw, roughness: 0.8 }), 72, 3.0, SB[4][6] - 0.75, G.base); a.rotation.x = -0.22; const a2 = mesh(new THREE.BoxGeometry(19.5, 0.06, 2.3), mat({ color: '#2f3a44', roughness: 0.85 }), 13.5, 2.98, ZN + 1.1, G.left); a2.rotation.x = 0.2; }
const frondT = ctex(128, 512, (g, w, h) => { g.clearRect(0, 0, w, h); for (let y = 14; y < h - 6; y += 5) { const t = y / h, len = 58 * Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 0.6 + 4, c = `rgb(${40 + R0() * 30 | 0},${86 + R0() * 38 | 0},${34 + R0() * 18 | 0})`; g.strokeStyle = c; g.lineWidth = 3.2; [-1, 1].forEach(s => { g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w / 2 + s * len, y - 20 - R0() * 6); g.stroke(); }); } g.strokeStyle = '#6f7d3a'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); });
function palmGeo() { const fr = []; for (let k = 0; k < 20; k++) { const tier = k % 2, g = new THREE.PlaneGeometry(1.5, 3.9, 2, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 1.95) / 3.9, wx = p.getX(i); p.setXYZ(i, wx, Math.sin(t * (tier ? 2.0 : 1.5)) * (tier ? 1.0 : 1.7) - t * t * (tier ? 2.6 : 1.3) + Math.abs(wx) * 0.35, t * 3.5); } g.computeVertexNormals(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(k / 20 * Math.PI * 2 + tier * 0.16)); fr.push(g); } return merge(fr); }
const palmF = palmGeo(), palmM = mat({ map: frondT, color: '#c2cbb6', alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, shadowSide: THREE.DoubleSide }), barkT = ctex(128, 128, (g, w, h) => { g.fillStyle = '#5d452f'; g.fillRect(0, 0, w, h); for (let rr = -1; rr < 9; rr++) for (let c = -1; c < 5; c++) { const x = c * 32 + (rr % 2 ? 16 : 0), y = rr * 16; const v = R0() * 26 | 0; g.fillStyle = `rgb(${104 + v},${82 + v},${60 + v})`; g.beginPath(); g.moveTo(x, y + 16); g.quadraticCurveTo(x + 16, y - 7, x + 32, y + 16); g.quadraticCurveTo(x + 16, y + 24, x, y + 16); g.fill(); g.strokeStyle = 'rgba(38,24,12,.6)'; g.lineWidth = 1.6; g.stroke(); } }, 2, 12), barkM = mat({ map: barkT, bumpMap: barkT, bumpScale: 0.04, roughness: 0.95 });
PALMS.forEach((p, i) => { mesh(new THREE.CylinderGeometry(0.16, 0.25, p.h, 10), barkM, p.x, p.h / 2 + 0.6, p.z, G.base); mesh(new THREE.SphereGeometry(0.38, 10, 8), barkM, p.x, p.h + 0.55, p.z, G.base); mesh(palmF, palmM, p.x, p.h + 0.7, p.z, G.base).rotation.y = i * 1.1; });
inst(new THREE.BoxGeometry(1.3, 0.5, 1.3), concrete, PALMS.filter(p => p.z > ZN && p.z < zS(p.x)).map(p => ({ x: p.x, y: 0.25, z: p.z })), G.base);
const leafT = ctex(128, 128, (g, w) => { g.fillStyle = '#2c5527'; g.fillRect(0, 0, w, w); for (let i = 0; i < 1100; i++) { g.fillStyle = `rgb(${36 + R0() * 40 | 0},${80 + R0() * 52 | 0},${28 + R0() * 26 | 0})`; g.beginPath(); g.ellipse(R0() * w, R0() * w, 2 + R0() * 4, 1 + R0() * 2.2, R0() * 3.14, 0, 7); g.fill(); } }, 3, 3);
function bushGeo(seed, n, sp) { const R = rng(seed), parts = []; n = n || 10; sp = sp || 1; for (let i = 0; i < n; i++) { const g = new THREE.IcosahedronGeometry(0.13 + R() * 0.1, 1), p = g.attributes.position, n = g.attributes.normal; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), f = 1 + 0.12 * Math.sin(x * 31 + i) * Math.sin(y * 29 + z * 37), l = Math.hypot(x, y, z); n.setXYZ(k, x / l, y / l, z / l); p.setXYZ(k, x * f, y * f, z * f); } g.translate((R() - 0.5) * 0.36 * sp, (R() - 0.35) * 0.22 * sp, (R() - 0.5) * 0.36 * sp); parts.push(g); } return merge(parts); }
const leafB = mat({ map: leafT, color: '#b9c4ae', roughness: 0.92 }), shrubG = bushGeo(4), treeG = bushGeo(8, 44, 3.3);
{ const tr = [], cr = []; [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1], [3, 1], [3, -1], [4, 1]].forEach(([ri, sd]) => { const rd = ROADS[ri]; for (let d = -rd[2] / 2 + 8; d < rd[2] / 2 - 8; d += 10 + R1() * 6) { const o = sd * (rd[3] / 2 + 1.0), x = rd[0] + Math.cos(rd[4]) * d + Math.sin(rd[4]) * o, z = rd[1] - Math.sin(rd[4]) * d + Math.cos(rd[4]) * o; if (Math.hypot(x - 50, z) > 190 || ROADS.some((q, qi) => qi !== ri && nearRoadOne(q, x, z, 2.5))) continue; const k = 0.8 + R1() * 0.5; tr.push({ x, y: 1.4 * k, z, sy: k }); cr.push({ x, y: 3.8 * k, z, s: 2.4 * k, ry: R1() * 6 }); } }); inst(new THREE.CylinderGeometry(0.1, 0.16, 2.8, 7), barkM, tr, G.base); inst(treeG, leafB, cr, G.base); }
[[82.6, 4.6, 1], [86.4, 6.6, 1.15], [88.1, 2.4, 0.9], [80.9, 7.2, 1.05]].forEach(([x, dz, k]) => { const z = zS(84.5) + dz; mesh(new THREE.CylinderGeometry(0.09, 0.15, 3.3 * k, 8), barkM, x, 1.65 * k, z, G.base); mesh(treeG, leafB, x, 4.3 * k, z, G.base).scale.set(2.7 * k, 2.5 * k, 2.7 * k); });
{ const pots = []; for (let x = -8; x < 112; x += 5.2) { if (R1() < 0.55) pots.push({ x: x + R1() * 2, z: ZN + 0.45, s: 0.8 + R1() * 0.5 }); if (R1() < 0.55) { const zf = southFront(x); if (zf < 9) pots.push({ x: x + R1() * 2, z: zf - 0.45, s: 0.8 + R1() * 0.5 }); } }
  inst(new THREE.CylinderGeometry(0.2, 0.15, 0.4, 10), mat({ color: '#c8643c', roughness: 0.8 }), pots.map(p => ({ x: p.x, y: 0.2, z: p.z, s: p.s })), G.base); inst(shrubG, leafB, pots.map(p => ({ x: p.x, y: 0.4 * p.s + 0.28, z: p.z, s: p.s * 1.1, sy: p.s * 1.4 })), G.base); }

/* ---------- existing street only: cube seats and string lights ---------- */
{ const cubes = []; for (let x = -11; x < 112; x += 3) { if (R1() < 0.45) cubes.push({ x: x + R1(), y: 0.275, z: ZN + 2.9 }); if (R1() < 0.45) cubes.push({ x: x + R1() * 1.5, y: 0.275, z: zS(x) - 2.9 }); } inst(new THREE.BoxGeometry(0.55, 0.55, 0.55), concrete, cubes, G.now);
  const bulbs = [], wires = [], sag = t => 5.8 - Math.sin(t * Math.PI) * 0.5; for (let x = 2, n = 0; x < 106; x += 3.5, n++) { const za = n % 2 ? zS(x) : ZN, zb = n % 2 ? ZN : zS(x + 3.5); for (let k = 0; k < 10; k++) { const t = k / 10, t2 = (k + 1) / 10; wires.push(lerp(x, x + 3.5, t), sag(t), lerp(za, zb, t), lerp(x, x + 3.5, t2), sag(t2), lerp(za, zb, t2)); if (k) bulbs.push({ x: lerp(x, x + 3.5, t), y: sag(t) - 0.12, z: lerp(za, zb, t) }); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); G.now.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2a2a })));
  const bulbM = mat({ color: '#fff4d6', emissive: '#ffd58a', emissiveIntensity: 0.25, roughness: 0.4 }); EM.bulb.push(bulbM); inst(new THREE.SphereGeometry(0.07, 8, 6), bulbM, bulbs, G.now, false); }

/* ---------- cooling palms: one element for shade, PV, cooling and seating ---------- */
const PIL = UNITS.map(x => ({ x, z: zC(x) }));
const GROUPS = [[1.5, 4, 6.5], [11, 13.5, 16], [25, 27.5], [39], [51], [63], [75], [87], [99]];
const ISL = GROUPS.map(u => { const c = (u[0] + u[u.length - 1]) / 2, half = (u[u.length - 1] - u[0]) / 2 + 1.55; return { c, x0: c - half, x1: c + half, z: zC(c), w: Wd(c) > 8 ? 1.9 : 1.6, units: u }; });
ISL.push({ c: 107.75, x0: 106.6, x1: 108.9, z: zC(107.75), w: 1.6, units: [] });
const CELLS = (() => { const b = [-0.75]; for (let i = 0; i < 8; i++) b.push((ISL[i].c + ISL[i + 1].c) / 2); b.push(105, 110.5); return ISL.map((s, i) => { const cx = (b[i] + b[i + 1]) / 2; return { cx, a: (b[i + 1] - b[i]) / 2 - 0.12, b: Wd(cx) / 2 - 0.35, cz: zC(cx), mx: s.c, mz: s.z }; }); })();
const APEX = 5.75, SAG = 1.25, canH = r => APEX - SAG * r * r, rho = (c, x, z) => Math.hypot((x - c.cx) / c.a, (z - c.cz) / c.b), covered = (x, z) => CELLS.some(c => rho(c, x, z) < 1);
const weave = ctex(512, 1024, (g, w, h) => { g.fillStyle = '#c9b587'; g.fillRect(0, 0, w, h); const rows = 64, cols = 32, rh = h / rows, cw = w / cols, straw = ['#dccb9d', '#d2bf8d', '#e4d5aa', '#c8b480', '#d9c694'], pink = '#b23a8e', teal = '#2f8d86', plum = '#6d3f8f';
  for (let r = 0; r < rows; r++) { const ro = 1 - (r + 0.5) / rows, y = r * rh; for (let c = 0; c < cols; c++) { let col = straw[(R0() * straw.length) | 0]; const k = (c + r) % 4; if (ro < 0.3) { if (R0() < 0.62) col = [pink, teal, '#f1e9d2', teal, pink][(R0() * 5) | 0]; } else if (ro > 0.52 && ro < 0.66) { if ((k === 0 || k === 1) && R0() < 0.85) col = k ? teal : pink; } else if (ro > 0.945) col = [pink, plum, teal, pink][(c + r) % 4]; g.fillStyle = col; const sk = (r % 2 ? 1 : -1) * cw * 0.5; g.beginPath(); g.moveTo(c * cw + sk, y); g.lineTo((c + 1) * cw + sk, y); g.lineTo((c + 1) * cw - sk, y + rh); g.lineTo(c * cw - sk, y + rh); g.fill(); g.strokeStyle = 'rgba(70,50,20,.38)'; g.lineWidth = 1; g.stroke(); } g.fillStyle = 'rgba(60,40,15,.22)'; g.fillRect(0, y + rh - 1.2, w, 1.2); } }, 10, 1);
const hasir = (glow) => ctex(2048, 1024, (g, w, h) => { const Y = ro => (1 - ro) * h, pink = '#b23a8e', teal = '#2f8d86', plum = '#6d3f8f', tan = 'rgba(150,118,66,';
  g.fillStyle = '#f3e8cc'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, 0.03); g.lineCap = 'round';
  for (let k = 0; k < 64; k++) { const y = k * 16; g.strokeStyle = tan + '.50)'; g.lineWidth = 2; g.beginPath(); for (let x = -16; x < w + 16; x += 13) { g.moveTo(x, y + 2); g.lineTo(x + (k % 2 ? 9 : -9), y + 14); } g.stroke(); g.strokeStyle = tan + '.38)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  const zig = (ro0, ro1, col, lw, step, ph) => { const y0 = Y(ro1), y1 = Y(ro0); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let x = -step; x <= w + step; x += step) { g.moveTo(x + ph, y1); g.lineTo(x + ph + step / 2, y0); g.lineTo(x + ph + step, y1); } g.stroke(); };
  const ring = (ro, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(0, Y(ro)); g.lineTo(w, Y(ro)); g.stroke(); };
  ring(0.995, plum, 10); zig(0.935, 0.985, pink, 5, 30, 0); zig(0.935, 0.985, teal, 5, 30, 15); ring(0.93, plum, 4);
  [[0.7, 0.9], [0.34, 0.5]].forEach(([r0, r1]) => { const n = Math.round((r1 - r0) / 0.05); for (let k = 0; k < n; k++) { const a = r0 + (r1 - r0) * k / n, b = r0 + (r1 - r0) * (k + 1) / n; zig(a, b, tan + '.62)', 2.2, 36, 0); zig(a, b, tan + '.62)', 2.2, 36, 18); } ring(r0, tan + '.8)', 2.4); ring(r1, tan + '.8)', 2.4); });
  ring(0.665, tan + '.7)', 2); zig(0.6, 0.655, pink, 4.2, 34, 0); zig(0.545, 0.6, teal, 4.2, 34, 17); ring(0.535, tan + '.7)', 2);
  ring(0.3, tan + '.7)', 2); zig(0.235, 0.29, teal, 4, 42.667, 0); zig(0.17, 0.225, pink, 4, 42.667, 21.33); zig(0.105, 0.16, teal, 3.6, 85.33, 0); ring(0.095, plum, 3);
  g.strokeStyle = tan + '.38)'; g.lineWidth = 2; for (let s = 0; s <= 12; s++) { g.beginPath(); g.moveTo(s * w / 12, 0); g.lineTo(s * w / 12, h); g.stroke(); }
  if (glow) { g.fillStyle = 'rgba(8,10,14,.66)'; for (let s = 0; s < 12; s += 2) g.fillRect((s + 0.09) / 12 * w, Y(0.9), 0.82 / 12 * w, Y(0.33) - Y(0.9)); g.fillStyle = 'rgba(8,10,14,.25)'; g.fillRect(0, Y(1), w, Y(0.93) - Y(1)); } });
const printT = hasir(false), glowT = hasir(true);
const canopyM = mat({ map: printT, roughness: 0.82, emissive: 0xfff0d4, emissiveMap: glowT, emissiveIntensity: 0.85, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, transparent: true });
const pvT = ctex(128, 128, (g, w) => { g.fillStyle = '#10244a'; g.fillRect(0, 0, w, w); g.strokeStyle = '#5f7fb5'; g.lineWidth = 1.5; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, w); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } g.strokeStyle = '#c9d3e0'; g.lineWidth = 4; g.strokeRect(0, 0, w, w); }, 1, 1), pvM = mat({ map: pvT, roughness: 0.18, metalness: 0.6 }); pvM.userData.k = 2.5;
function domeGeo(c) { const NR = 12, NS = 72, P = [], U = [], I = []; for (let k = 0; k <= NR; k++) for (let s = 0; s <= NS; s++) { const r = k / NR, t = s / NS * Math.PI * 2; P.push(c.cx + c.a * r * Math.cos(t), canH(r), c.cz + c.b * r * Math.sin(t)); U.push(s / NS, r); } for (let k = 0; k < NR; k++) for (let s = 0; s < NS; s++) { const a = k * (NS + 1) + s, b = a + NS + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; }
function pvGeo(c) { const NB = 12, P = [], U = [], I = []; let v = 0; for (let s = 0; s < NB; s += 2) { const t0 = (s + 0.09) / NB * Math.PI * 2, t1 = (s + 0.91) / NB * Math.PI * 2; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) { const r = 0.33 + 0.57 * i / 4, t = t0 + (t1 - t0) * j / 3; P.push(c.cx + c.a * r * Math.cos(t), canH(r) + 0.07, c.cz + c.b * r * Math.sin(t)); U.push(j, i * 1.5); } for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const a = v + i * 4 + j, b = a + 4; I.push(a, a + 1, b, a + 1, b + 1, b); } v += 20; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; }
const tube = (pts, r, closed) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), !!closed), closed ? 72 : Math.max(2, pts.length * 2), r, 6, !!closed);
const ledM = mat({ color: '#c4ad82', emissive: '#ffe2b0', emissiveIntensity: 0.15 }); EM.led.push(ledM);
CELLS.forEach((c, ci) => { mesh(domeGeo(c), canopyM, 0, 0, 0, G.design); mesh(pvGeo(c), pvM, 0, 0, 0, G.design, false);
  const parts = [], on = (r, t, dy) => [c.cx + c.a * r * Math.cos(t), canH(r) + dy, c.cz + c.b * r * Math.sin(t)], mTop = canH(rho(c, c.mx, c.mz)) - 0.05;
  for (let s = 0; s < 12; s++) { const t = (s + 0.5) / 12 * Math.PI * 2; parts.push(tube([0.06, 0.3, 0.55, 0.8, 1].map(r => on(r, t, -0.07)), 0.045)); parts.push(tube([[c.mx, 3.55, c.mz], on(0.46, t, -0.1)], 0.03)); }
  const rim = []; for (let s = 0; s < 36; s++) rim.push(on(1, s / 36 * Math.PI * 2, -0.02)); parts.push(tube(rim, 0.06, true));
  parts.push(new THREE.CylinderGeometry(0.085, 0.14, mTop - 0.9, 14).translate(c.mx, 0.9 + (mTop - 0.9) / 2, c.mz), new THREE.CylinderGeometry(0.2, 0.2, 0.16, 14).translate(c.mx, 3.55, c.mz), new THREE.CylinderGeometry(0.3, 0.12, 0.3, 14).translate(c.mx, mTop - 0.1, c.mz));
  mesh(merge(parts), bronze, 0, 0, 0, G.design);
  const ring = []; for (let s = 0; s < 36; s++) ring.push(on(0.5, s / 36 * Math.PI * 2, -0.16)); mesh(tube(ring, 0.022, true), ledM, 0, 0, 0, G.design, false, false); });
/* the seat islands: a continuous bench around a planted spine, with the cooling lanterns standing in it */
function stadium(len, w) { const s = new THREE.Shape(), r = w / 2, h = len / 2 - r; s.moveTo(-h, -r); s.lineTo(h, -r); s.absarc(h, 0, r, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-h, r); s.absarc(-h, 0, r, Math.PI / 2, Math.PI * 1.5, false); return s; }
const slab = (len, w, y0, y1) => new THREE.ExtrudeGeometry(stadium(len, w), { depth: y1 - y0, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
const terrazzo = mat({ map: ctex(128, 128, (g, w) => { g.fillStyle = '#e9e6df'; g.fillRect(0, 0, w, w); for (let i = 0; i < 500; i++) { g.fillStyle = ['#b9b3a6', '#d9c7a5', '#8f8a80', '#f6f4ee', '#b88f6a'][(R0() * 5) | 0]; g.beginPath(); g.arc(R0() * w, R0() * w, 0.6 + R0() * 1.6, 0, 7); g.fill(); } }, 3, 3), roughness: 0.55 });
const glowM = mat({ color: '#0d2a33', emissive: '#3fd2e8', emissiveIntensity: 1.2, roughness: 0.4 }), soil = mat({ color: '#3b3128', roughness: 1 }), shrubs = [];
ISL.forEach(s => { const L = s.x1 - s.x0; [[slab(L - 0.3, s.w - 0.3, 0, 0.12), steel, G.design], [slab(L, s.w, 0.12, 0.43), terrazzo, G.design], [slab(L + 0.08, s.w + 0.08, 0.43, 0.48), timber, G.design], [slab(L - 1.3, 0.56, 0.48, 0.92), terrazzo, G.design], [slab(L - 1.5, 0.36, 0.92, 0.94), soil, G.design], [slab(L - 0.2, s.w - 0.2, 0.03, 0.09), glowM, G.cool]].forEach(([g, m, grp]) => mesh(g, m, s.c, 0, s.z, grp));
  for (let x = s.x0 + 1.0; x < s.x1 - 0.9; x += 0.42) if (!s.units.some(u => Math.abs(u - x) < 0.5) && Math.abs(x - s.c) > 0.35) shrubs.push({ x, y: 1.08, z: s.z + (R1() - 0.5) * 0.08, s: 0.75 + R1() * 0.5 }); });
inst(shrubG, leafB, shrubs, G.design);
/* cooling lanterns: a perforated bronze skin around a core with three lit outlets, all below 2 m */
const lat = ctex(128, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16 + h * 0.5, h); g.moveTo(i * 16, 0); g.lineTo(i * 16 - h * 0.5, h); g.stroke(); } g.fillStyle = '#fff'; [0, 0.3, 0.55, 0.8].forEach(f => g.fillRect(0, h * f, w, h * 0.05)); g.fillRect(0, h - 10, w, 10); }, 6, 1); lat.encoding = THREE.LinearEncoding;
const coreT = ctex(16, 256, (g, w, h) => { g.fillStyle = '#071a22'; g.fillRect(0, 0, w, h); [0.83, 0.52, 0.2].forEach(f => { const gr = g.createLinearGradient(0, h * (f - 0.1), 0, h * (f + 0.1)); gr.addColorStop(0, 'rgba(63,210,232,0)'); gr.addColorStop(0.5, 'rgba(160,240,255,1)'); gr.addColorStop(1, 'rgba(63,210,232,0)'); g.fillStyle = gr; g.fillRect(0, h * (f - 0.1), w, h * 0.2); }); });
const bandM = mat({ map: coreT, emissiveMap: coreT, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5 }), unitGlow = glowM; EM.unit.push(bandM, glowM);
const lathe = new THREE.LatheGeometry([[0.3, 0.9], [0.33, 1.02], [0.27, 1.5], [0.25, 1.78], [0.33, 2.1], [0.36, 2.16]].map(p => new THREE.Vector2(p[0], p[1])), 28);
inst(lathe, mat({ color: '#9a7646', alphaMap: lat, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.8 }), PIL.map(p => ({ x: p.x, y: 0, z: p.z })), G.cool);
inst(new THREE.CylinderGeometry(0.21, 0.24, 1.24, 20, 1, true), bandM, PIL.map(p => ({ x: p.x, y: 1.54, z: p.z })), G.cool, false);
inst(new THREE.CylinderGeometry(0.39, 0.36, 0.06, 28), bronze, PIL.map(p => ({ x: p.x, y: 2.19, z: p.z })), G.cool);
inst(new THREE.TorusGeometry(0.34, 0.02, 8, 36).rotateX(Math.PI / 2), glowM, PIL.map(p => ({ x: p.x, y: 2.13, z: p.z })), G.cool, false);
/* floor grilles between the islands and low outlets along the shop fronts */
const grille = ctex(128, 32, (g, w, h) => { g.fillStyle = '#5a646b'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2328'; for (let i = 0; i < 20; i++) g.fillRect(i * 6.4 + 1.4, 5, 2.6, 22); g.strokeStyle = '#8b979f'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); });
{ const GR = []; for (let i = 0; i < ISL.length - 1; i++) { const x = (ISL[i].x1 + ISL[i + 1].x0) / 2; if (ISL[i + 1].x0 - ISL[i].x1 > 3) GR.push({ x, y: 0.012, z: zC(x) }); } inst(new THREE.PlaneGeometry(2.4, 0.34).rotateX(-Math.PI / 2), mat({ map: grille, roughness: 0.6, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), GR, G.cool, false); }
const slotT = ctex(128, 32, (g, w, h) => { g.fillStyle = '#0b1a22'; g.fillRect(0, 0, w, h); g.fillStyle = '#3fd2e8'; for (let i = 0; i < 16; i++) g.fillRect(i * 8 + 2, 6, 3, 20); }, 3, 1), woM = mat({ map: slotT, emissiveMap: slotT, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5 }); EM.unit.push(woM);
const woG = new THREE.BoxGeometry(3, 0.13, 0.06), woLeft = inst(woG, woM, [2, 15, 33, 41, 70, 76].map(x => ({ x, y: 0.42, z: ZN + 0.04 })), G.cool, false); inst(woG, woM, SB.flatMap(b => [b[0] + 3, b[1] - 3].map(x => ({ x, y: 0.42, z: b[6] - 0.04 }))).filter(o => o.x > 0 && o.x < 110), G.cool, false);

/* ---------- wind screens at both ends and across the side roads ---------- */
const lattice = ctex(256, 256, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.strokeStyle = '#fff'; g.lineWidth = 9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const cx = i * 64, cy = j * 64; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? 20 : 34; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.stroke(); g.strokeRect(cx + 20, cy + 20, 24, 24); } }, 4, 2.2); lattice.encoding = THREE.LinearEncoding;
const screenM = mat({ color: '#a57b45', alphaMap: lattice, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 });
function screen(xa, za, xb, zb, grp) { const len = Math.hypot(xb - xa, zb - za), ry = Math.atan2(-(zb - za), xb - xa), cx = (xa + xb) / 2, cz = (za + zb) / 2; const p = mesh(new THREE.PlaneGeometry(len, 3.4), screenM, cx, 1.75, cz, grp); p.rotation.y = ry; const t = mesh(new THREE.BoxGeometry(len, 0.1, 0.1), steel, cx, 3.5, cz, grp); t.rotation.y = ry; [[xa, za], [xb, zb]].forEach(q => mesh(new THREE.BoxGeometry(0.1, 3.5, 0.1), steel, q[0], 1.75, q[1], grp)); }
const SCREENS = [[-3.4, ZN, -1.7], [-3.4, 1.7, 5.35], [-1.2, -2.7, 2.7], [110.6, zC(110) - 1.55, zC(110) + 1.55], [112.6, ZN, zC(110) - 1.0], [112.6, zC(110) + 1.0, zS(110)]];
SCREENS.forEach(s => screen(s[0], s[1], s[0], s[2], G.design));
[[24, -0.5, 27.3], [25.7, -2.6, 29], [60, -0.5, 64.6], [62.4, -2.6, 67]].forEach(s => screen(s[0], ZN + s[1], s[2], ZN + s[1], G.design));
[[8, 0.6, 12.4], [10.6, 2.7, 15], [44, 0.6, 46.7], [45.3, 2.7, 48]].forEach(s => screen(s[0], zS(s[0]) + s[1], s[2], zS(s[0]) + s[1], G.design));
{ const b = sign('URBREEZ', -3.4, 3.95, 1, 0.09, { h: 0.7, len: 4.4, wt: 700, sp: '12px', bg: '#0f2233', fg: '#e9f2f8' }); b.rotation.y = -Math.PI / 2; b.position.set(-3.46, 3.95, 0); G.base.remove(b); G.design.add(b); mesh(new THREE.BoxGeometry(0.12, 0.12, 10.7), steel, -3.4, 3.52, 0, G.design); }

/* ---------- people: cut-out figures with soft contact shadows ---------- */
const FIG = 8, FW = 200, FH = 500, figT = ctex(FIG * FW, FH, (G0) => {
  const P = (g, c, d) => { g.fillStyle = c; g.fill(new Path2D(d)); }, E = (g, c, x, y, rx, ry) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); }, L = (g, c, w, d) => { g.strokeStyle = c; g.lineWidth = w; g.stroke(new Path2D(d)); };
  const fig = (i, fn) => { const c = document.createElement('canvas'); c.width = FW; c.height = FH; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; fn(g); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(36, 0, 164, 0); sh.addColorStop(0, 'rgba(255,255,255,.16)'); sh.addColorStop(0.42, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = sh; g.fillRect(0, 0, FW, FH); const sv = g.createLinearGradient(0, 0, 0, FH); sv.addColorStop(0.25, 'rgba(0,0,0,0)'); sv.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = sv; g.fillRect(0, 0, FW, FH); G0.drawImage(c, i * FW, 0); };
  const BODY = 'M100 80C80 82 52 86 44 100C38 112 38 130 38 150L34 262C34 274 52 274 53 262L57 172L60 468Q100 480 140 468L143 172L147 262C148 274 166 274 166 262L162 150C162 130 162 112 156 100C148 86 120 82 100 80Z';
  const TOP = 'M100 80C80 82 52 86 44 100C38 112 38 130 38 150L36 200C36 208 53 208 54 201L58 162L60 258L140 258L142 162L146 201C147 208 164 208 164 200L162 150C162 130 162 112 156 100C148 86 120 82 100 80Z';
  const TOPL = 'M100 80C80 82 52 86 44 100C38 112 38 130 38 150L34 262C34 272 51 272 52 262L58 166L60 258L140 258L142 166L148 262C149 272 166 272 166 262L162 150C162 130 162 112 156 100C148 86 120 82 100 80Z';
  const LEGS = 'M61 246L62 476L95 476L100 296L105 476L138 476L139 246Z';
  const TORSO = 'M100 172C82 174 56 178 48 192C42 204 42 220 42 236L40 316C40 328 58 328 60 316L62 256L62 334L138 334L138 256L140 316C142 328 160 328 160 316L158 236C158 220 158 204 152 192C144 178 118 174 100 172Z', LAP = 'M52 324C52 304 148 304 148 324L142 368L58 368Z';
  const head = (g, skin, dy) => { g.fillStyle = skin; g.fillRect(91, 62 + dy, 18, 24); E(g, skin, 100, 42 + dy, 20, 26); };
  const ghutra = (g, c, dy, check) => { const d = `M77 ${46 + dy}C74 ${10 + dy} 126 ${10 + dy} 123 ${46 + dy}L134 ${100 + dy}Q118 ${92 + dy} 117 ${72 + dy}L117 ${40 + dy}Q100 ${26 + dy} 83 ${40 + dy}L83 ${72 + dy}Q82 ${92 + dy} 66 ${100 + dy}Z`; P(g, c, d); if (check) { g.save(); g.clip(new Path2D(d)); g.strokeStyle = check; g.lineWidth = 2.2; for (let k = -40; k < 240; k += 9) { g.beginPath(); g.moveTo(k, dy); g.lineTo(k + 110, dy + 110); g.moveTo(k + 110, dy); g.lineTo(k, dy + 110); g.stroke(); } g.restore(); } P(g, '#17171a', `M79 ${27 + dy}Q100 ${13 + dy} 121 ${27 + dy}L121 ${33 + dy}Q100 ${19 + dy} 79 ${33 + dy}Z`); };
  const hands = (g, skin, y, dx) => { E(g, skin, 43 + (dx || 0), y, 8, 10); E(g, skin, 157 - (dx || 0), y, 8, 10); };
  const shoes = (g, c) => { E(g, c, 80, 484, 17, 7); E(g, c, 120, 484, 17, 7); };
  const thobe = (g, c, gc, check, skin) => { shoes(g, '#4a3628'); head(g, skin, 0); hands(g, skin, 270); P(g, c, BODY); L(g, 'rgba(0,0,0,.13)', 2, 'M57 132L54 258M143 132L146 258M100 96L100 168'); L(g, 'rgba(0,0,0,.07)', 3, 'M84 300L80 466M118 300L121 466'); ghutra(g, gc, 0, check); };
  const abaya = (g, skin) => { shoes(g, '#1a1a1c'); hands(g, skin, 276); P(g, '#1c1c21', 'M100 84C78 86 54 90 46 104C40 116 40 134 40 154L34 268C34 280 52 280 54 268L58 178L46 474Q100 490 154 474L142 178L146 268C148 280 166 280 166 268L160 154C160 134 160 116 154 104C146 90 122 86 100 84Z'); P(g, '#151519', 'M73 48C70 8 130 8 127 48C129 72 136 90 146 102L54 102C64 90 71 72 73 48Z'); E(g, skin, 100, 50, 15, 20); L(g, 'rgba(205,175,115,.5)', 2, 'M100 104L100 470'); L(g, 'rgba(255,255,255,.06)', 4, 'M70 200L62 468M130 200L138 468'); };
  const west = (g, top, bot, hair, skin, long) => { shoes(g, '#26221f'); P(g, bot, LEGS); head(g, skin, 0); if (long) { hands(g, skin, 270); P(g, top, TOPL); } else { P(g, skin, 'M37 200L35 262C35 274 52 274 52 262L54 200ZM146 200L148 262C148 274 165 274 165 262L163 200Z'); P(g, top, TOP); } L(g, 'rgba(0,0,0,.14)', 2, 'M58 130L56 200M142 130L144 200'); P(g, hair, 'M79 42C76 8 124 8 121 42C116 26 84 26 79 42Z'); };
  const lady = (g, top, skirt, hair, skin) => { E(g, '#3a2a22', 84, 484, 13, 6); E(g, '#3a2a22', 116, 484, 13, 6); g.fillStyle = skin; g.fillRect(77, 430, 14, 52); g.fillRect(109, 430, 14, 52); P(g, skirt, 'M62 244C56 330 54 396 58 440Q100 450 142 440C146 396 144 330 138 244Z'); head(g, skin, 2); hands(g, skin, 268, 2); P(g, top, 'M100 84C82 86 60 90 52 104C46 116 46 132 46 152L38 260C38 270 53 270 54 260L62 170L62 256L138 256L138 170L146 260C147 270 162 270 162 260L154 152C154 132 154 116 148 104C140 90 118 86 100 84Z'); P(g, hair, 'M76 52C70 6 130 6 124 52L128 104Q116 100 115 74L115 42Q100 30 85 42L85 74Q84 100 72 104Z'); };
  const seatT = (g, skin) => { shoes(g, '#4a3628'); P(g, '#e9e5da', 'M60 350L63 474Q100 484 137 474L140 350Z'); head(g, skin, 92); P(g, '#f1eee6', TORSO); P(g, '#f4f1ea', LAP); E(g, skin, 64, 332, 9, 8); E(g, skin, 136, 332, 9, 8); ghutra(g, '#f6f4ee', 92); };
  const seatW = (g, top, bot, hair, skin) => { shoes(g, '#26221f'); P(g, bot, 'M62 350L64 478L94 478L97 350ZM103 350L106 478L136 478L138 350Z'); head(g, skin, 92); P(g, top, TORSO); P(g, bot, LAP); E(g, skin, 64, 332, 9, 8); E(g, skin, 136, 332, 9, 8); P(g, hair, 'M79 134C76 100 124 100 121 134C116 118 84 118 79 134Z'); };
  fig(0, g => thobe(g, '#f1eee6', '#f6f4ee', null, '#b98a66'));
  fig(1, g => abaya(g, '#d2a985'));
  fig(2, g => west(g, '#4c7396', '#2b2f36', '#1d1814', '#c69c7b'));
  fig(3, g => lady(g, '#b9553f', '#e3dccb', '#2a1a12', '#d8b296'));
  fig(4, g => thobe(g, '#ebe7dc', '#f4f1ea', '#c5383a', '#a9795a'));
  fig(5, g => { g.translate(100, 492); g.scale(0.64, 0.64); g.translate(-100, -492); west(g, '#e3b23c', '#3b4a5c', '#1d1814', '#c69c7b', true); });
  fig(6, g => seatT(g, '#c69c7b'));
  fig(7, g => seatW(g, '#33414f', '#5b6672', '#2a211c', '#c69c7b'));
});
figT.wrapS = figT.wrapT = THREE.ClampToEdgeWrapping;
const figM = Array.from({ length: FIG }, (_, i) => { const t = figT.clone(); t.needsUpdate = true; t.repeat.set(1 / FIG, 1); t.offset.set(i / FIG, 0); return new THREE.SpriteMaterial({ map: t, alphaTest: 0.15, alphaToCoverage: true, fog: true }); });
const PEOPLE = [], figs = [], blobs = []; { const R = rng(21); let guard = 0;
  while (PEOPLE.length < 54 && guard++ < 8000) { const x = -8 + R() * 122, w = Wd(x), z = ZN + 1.5 + R() * (w - 3.0); if (ISL.some(s => x > s.x0 - 0.7 && x < s.x1 + 0.7 && Math.abs(z - s.z) < s.w / 2 + 0.55) || PEOPLE.some(p => Math.hypot(p.x - x, p.z - z) < 1.0) || tables.some(t => Math.hypot(t.x - x, t.z - z) < 1.6) || PALMS.some(p => Math.hypot(p.x - x, p.z - z) < 1.4) || (x > 45 && x < 60.2 && z < ZN + 3.2) || (x > 78.5 && x < 92.5 && z < ZN + 1.4) || z > southFront(x) - 1.3) continue; PEOPLE.push({ x, z, f: [0, 1, 2, 3, 4, 2, 1, 0, 5, 3][(R() * 10) | 0], h: 0.95 + R() * 0.1 }); }
  ISL.slice(0, 9).forEach((s) => { [-1, 1].forEach(sd => { for (let x = s.x0 + 1.1; x < s.x1 - 0.9; x += 1.5) if (R() < 0.5) PEOPLE.push({ x: x + R() * 0.4, z: s.z + sd * (s.w / 2 - 0.2), f: R() < 0.5 ? 6 : 7, h: 1, seat: 1 }); }); });
  PEOPLE.forEach(p => { const sp = new THREE.Sprite(figM[p.f]); sp.center.set(0.5, 0.016); const hgt = 1.78 * p.h; sp.scale.set(hgt * 0.4, hgt, 1); sp.position.set(p.x, p.seat ? 0.02 : 0, p.z); scene.add(sp); figs.push(sp); if (!p.seat) blobs.push({ x: p.x, y: 0.014, z: p.z }); }); }
const blobT = ctex(64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }); blobT.encoding = THREE.LinearEncoding;
const blobMesh = inst(new THREE.PlaneGeometry(0.95, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blobT, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), blobs, scene, false);
const nWalk = PEOPLE.filter(p => !p.seat).length;

/* ---------- thermal layers ---------- */
const floorC = document.createElement('canvas'); floorC.width = 111; floorC.height = 1; const sliceC = document.createElement('canvas'); sliceC.width = D.x.length; sliceC.height = D.z.length;
const floorT = new THREE.CanvasTexture(floorC), sliceT = new THREE.CanvasTexture(sliceC); [floorT, sliceT].forEach(t => { t.encoding = THREE.sRGBEncoding; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; });
const floorL = mesh(ribbon(0, 110, () => ZN, x => zS(x), 0.02), new THREE.MeshBasicMaterial({ map: floorT, transparent: true, opacity: 0.66, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 0, 0, 0, scene, false, false);
const sliceG = (() => { const P = [], U = [], I = []; for (let i = 0; i <= 110; i++) { P.push(i, 0, zC(i), i, 5, zC(i)); U.push(i / 110, 0, i / 110, 1); if (i < 110) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; })();
const sliceL = mesh(sliceG, new THREE.MeshBasicMaterial({ map: sliceT, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), 0, 0, 0, scene, false, false);
floorL.renderOrder = 2; sliceL.renderOrder = 3;
function paintThermal() { const k = KEY[S.scenario]; if (!k) return; let g = floorC.getContext('2d'); const im = g.createImageData(111, 1); for (let i = 0; i < 111; i++) { const c = tempRGB(D.prof[k][i]); im.data.set([c[0], c[1], c[2], 255], i * 4); } g.putImageData(im, 0, 0); floorT.needsUpdate = true;
  g = sliceC.getContext('2d'); const nx = D.x.length, nz = D.z.length, im2 = g.createImageData(nx, nz), F = D.T[k]; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const c = tempRGB(F[nz - 1 - j][i]); im2.data.set([c[0], c[1], c[2], 255], (j * nx + i) * 4); } g.putImageData(im2, 0, 0); sliceT.needsUpdate = true; }

/* ---------- air tracers (coloured by the model's air temperature) and pillar jets ---------- */
const NT = 760, NJ = 14 * 46, NP = NT + NJ, pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pA = new Float32Array(NP), pS = new Float32Array(NP), pLife = new Float32Array(NP), pAge = new Float32Array(NP), pVel = new Float32Array(NP * 3), RP = rng(99);
const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3)); pGeo.setAttribute('aA', new THREE.BufferAttribute(pA, 1)); pGeo.setAttribute('aS', new THREE.BufferAttribute(pS, 1));
const pMat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 500 } }, transparent: true, depthWrite: false,
  vertexShader: 'attribute vec3 aCol;attribute float aA;attribute float aS;uniform float uScale;varying vec3 vC;varying float vA;void main(){vC=aCol;vA=aA;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(aS*uScale/-mv.z,1.5,15.);gl_Position=projectionMatrix*mv;}',
  fragmentShader: 'varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.12,d)*vA;if(a<.02)discard;gl_FragColor=vec4(vC,a);}' });
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
function spawnTracer(i, anywhere) { const top = S.scenario === 'now' ? 6.5 : 5.1; pPos[i * 3] = anywhere ? -12 + RP() * 134 : -12 + RP() * 8; pPos[i * 3 + 1] = 0.25 + RP() * (top - 0.25); pPos[i * 3 + 2] = ZN + 0.4 + RP() * (Wd(pPos[i * 3]) - 0.8); pVel[i * 3] = 1.5 + RP() * 1.2; pVel[i * 3 + 1] = 0; pVel[i * 3 + 2] = (RP() - 0.5) * 0.12; pLife[i] = 9 + RP() * 9; pAge[i] = anywhere ? RP() * pLife[i] : 0; pS[i] = 0.085 + RP() * 0.05; }
function spawnJet(i) { const u = ((i - NT) / 46) | 0, p = PIL[u], a = RP() * Math.PI * 2, low = RP() < 0.28, sp = low ? 0.7 + RP() * 0.5 : 1.3 + RP() * 0.9, r0 = low ? 0.95 : 0.3; pPos[i * 3] = p.x + Math.cos(a) * r0; pPos[i * 3 + 1] = low ? 0.07 : [1.13, 1.52, 1.91][(RP() * 3) | 0] + (RP() - 0.5) * 0.1; pPos[i * 3 + 2] = p.z + Math.sin(a) * r0; pVel[i * 3] = Math.cos(a) * sp; pVel[i * 3 + 1] = -0.04; pVel[i * 3 + 2] = Math.sin(a) * sp; pLife[i] = 2.2 + RP() * 2.4; pAge[i] = 0; pS[i] = 0.07 + RP() * 0.05; pCol[i * 3] = 0.62; pCol[i * 3 + 1] = 0.93; pCol[i * 3 + 2] = 1; }
for (let i = 0; i < NP; i++) { if (i < NT) spawnTracer(i, true); else { spawnJet(i); pAge[i] = RP() * pLife[i]; } }
function stepAir(dt, t) { const k = KEY[S.scenario], F = k && D.T[k], cano = S.scenario !== 'now', jets = S.scenario === 'cool';
  for (let i = 0; i < NP; i++) { const j = i * 3; pAge[i] += dt;
    if (i < NT) { let x = pPos[j], y = pPos[j + 1]; if (pAge[i] > pLife[i] || x > 123 || y > 9) { spawnTracer(i, RP() < 0.8); x = pPos[j]; y = pPos[j + 1]; }
      const cov = cano && covered(x, pPos[j + 2]); if (cano && y > 3.9 && !cov && x > -1 && x < 111) pVel[j + 1] = Math.min(1.4, pVel[j + 1] + dt * 1.6); else if (y <= 5.2 || !cano) pVel[j + 1] *= 0.9;
      if (cov && y > 4.3 && y < 5.9) { pPos[j + 1] = 4.3; pVel[j + 1] = 0; }
      pPos[j] += pVel[j] * dt; pPos[j + 1] += (pVel[j + 1] + Math.sin(t * 0.9 + i) * 0.05) * dt; pPos[j + 2] = clamp(pPos[j + 2] + (pVel[j + 2] + Math.sin(t * 0.6 + i * 1.7) * 0.08) * dt, ZN + 0.3, zS(pPos[j]) - 0.3);
      const c = tempRGB(F && pPos[j] >= 0 && pPos[j] <= 110 && pPos[j + 1] <= 5 ? sample(F, pPos[j], pPos[j + 1]) : (k === 'noac' && pPos[j] > 110 ? 38 : 35)); pCol[j] = c[0] / 255; pCol[j + 1] = c[1] / 255; pCol[j + 2] = c[2] / 255;
      const lf = pAge[i] / pLife[i]; pA[i] = S.layers.flow ? Math.min(1, lf * 8, (1 - lf) * 5) * 0.85 : 0;
    } else { if (pAge[i] > pLife[i]) spawnJet(i); const dr = Math.exp(-dt * 1.1); pVel[j] = pVel[j] * dr + 1.6 * (1 - dr); pVel[j + 2] *= dr; pPos[j] += pVel[j] * dt; pPos[j + 1] = Math.max(0.12, pPos[j + 1] + pVel[j + 1] * dt); pPos[j + 2] += pVel[j + 2] * dt; const lf = pAge[i] / pLife[i]; pA[i] = jets && S.layers.flow ? Math.min(1, lf * 10, (1 - lf) * 2.2) * 0.9 : 0; }
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.aCol.needsUpdate = pGeo.attributes.aA.needsUpdate = true; }

/* ---------- hotspots ---------- */
const nextCell = (c, d) => CELLS.find(q => q.cx > c + d) || CELLS[CELLS.length - 1];
const HOT = [
  { id: 'pillar', at: [0, 0, 0], dyn: c => { const p = PIL.find(q => q.x > c + 3) || PIL[PIL.length - 1]; return [p.x, 2.35, p.z]; }, show: ['cool'], t: 'Cooling lantern', b: `One of ${UNITS.length} outlets fed by the chilled-water plant. Each supplies 1.5 m³/s of cooled, dried air through three lit bands and the slot under the seat, all below 2 m.` },
  { id: 'seat', at: [0, 0, 0], dyn: c => { const k = ISL.find(q => q.c > c + 5) || ISL[8]; return [k.x0 + 0.8, 0.62, k.z + k.w / 2]; }, show: ['cool', 'shade'], t: 'Seat island', b: 'Seating and cooling share one footprint. A continuous bench wraps a planted spine, the cooling lanterns stand in the spine and the mast of the canopy rises from it.' },
  { id: 'canopy', at: [0, 0, 0], dyn: c => { const k = nextCell(c, 7); return [k.cx, canH(0.5) - 0.12, k.cz + k.b * 0.5]; }, show: ['cool', 'shade'], t: 'Al-hasir canopy', b: 'Umbrella canopies of light, translucent fabric printed with al-hasir lines, one over each seat island. Together they form the tunnel. Daylight comes through, direct sun does not. About 30 % of the street stays open to the sky, as in the model.' },
  { id: 'gap', at: [0, 0, 0], dyn: c => { const k = nextCell(c, 12); return [k.cx - k.a, 4.7, k.cz + k.b * 0.82]; }, show: ['cool', 'shade'], t: 'Open sky gap', b: 'Hot air rises and leaves through the gaps between the canopies. The existing palms grow up through the same gaps.' },
  { id: 'pv', at: [0, 0, 0], dyn: c => { const k = nextCell(c, 7); return [k.cx, canH(0.6) + 0.3, k.cz - k.b * 0.6]; }, show: ['cool', 'shade'], t: 'PV on the canopy', b: 'Solar panels sit on every second petal of each canopy. The petals between them stay clear so daylight reaches the street. More panels go on the roofs along the street.' },
  { id: 'screen', at: [-1.2, 3.0, 0], show: ['cool', 'shade'], t: 'Wind screen', b: 'Patterned screens at both ends, staggered so people walk through while the hot breeze is slowed. The model assumes air entering at 0.5 m/s.' },
  { id: 'side', at: [26.5, 2.9, ZN - 0.5], show: ['cool', 'shade'], t: 'Side road screen', b: 'Each of the four side roads gets the same staggered screens. The side roads are not in the heat model yet; the plant is sized with a margin for them.' }];
const labelBox = $('#labels'), infoBox = $('.info');
HOT.forEach(h => { h.v = new THREE.Vector3(...h.at); h.el = document.createElement('button'); h.el.className = 'tag'; h.el.innerHTML = `<i></i><span>${h.t}</span>`; h.el.onclick = () => { $('h3', infoBox).textContent = h.t; $('p', infoBox).textContent = h.b; infoBox.hidden = false; }; labelBox.appendChild(h.el); });
$('.info button').onclick = () => { infoBox.hidden = true; };

/* ---------- scenario, time, view ---------- */
function setPressed(sel, attr, val) { $$(sel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === val))); }
let shadowDirty = true, hudDirty = true;
function setScenario(s) { S.scenario = s; G.now.visible = s === 'now'; G.design.visible = s !== 'now'; G.cool.visible = s === 'cool'; const n = s === 'cool' ? nWalk : s === 'shade' ? 18 : 7; let seen = 0; figs.forEach((f, i) => { const p = PEOPLE[i]; f.userData.on = f.visible = p.seat ? (s === 'cool' || (s === 'shade' && i % 3 === 0)) : seen++ < n; }); blobMesh.count = Math.min(n, nWalk); transL.intensity = s === 'now' || S.time === 'eve' ? 0 : 0.8; paintThermal(); for (let i = 0; i < NT; i++) spawnTracer(i, true); setPressed('[data-scen]', 'scen', s); applyLayers(); shadowDirty = hudDirty = true; drawRuler(); window.dispatchEvent(new CustomEvent('twin:scenario', { detail: s })); }
function setTime(t) { S.time = t; const eve = t === 'eve';
  if (eve) { paintSky('#0c1736', '#3a3f6e', '#f08a4b', '255,170,130', 0.4); scene.fog.color.set('#a8736a'); scene.fog.near = 70; scene.fog.far = 520; sun.color.set('#ff9c5e'); sun.intensity = 0.55; sun.position.set(55 + 190, 62, -70); hemi.color.set('#6577b5'); hemi.groundColor.set('#3a3040'); hemi.intensity = 0.5; fillL.intensity = 0.12; renderer.toneMappingExposure = 1.15; transL.intensity = 0; }
  else { paintSky('#2f79d2', '#8fbfe8', '#d6e7f2', '255,255,255', 0.55); scene.fog.color.set('#cfe3f2'); scene.fog.near = 70; scene.fog.far = 760; sun.color.set('#ffe9c8'); sun.intensity = 2.5; sun.position.set(55 - 124, 144, 62); hemi.color.set('#e3ecf8'); hemi.groundColor.set('#dccbae'); hemi.intensity = 1.15; fillL.intensity = 0.3; renderer.toneMappingExposure = 0.78; transL.intensity = S.scenario === 'now' ? 0 : 0.8; }
  sun.target.position.set(55, 0, 0); sun.target.updateMatrixWorld();
  EM.win.forEach(m => m.emissiveIntensity = eve ? 1.25 : 0.22); EM.sign.forEach(m => m.emissiveIntensity = eve ? 1.3 : 0); EM.led.forEach(m => m.emissiveIntensity = eve ? 2.6 : 0.15); EM.bulb.forEach(m => m.emissiveIntensity = eve ? 3 : 0.25); glowM.emissiveIntensity = eve ? 2.6 : 1.2; canopyM.emissiveIntensity = eve ? 0.3 : 0.72; canopyM.emissiveMap = eve ? printT : glowT; bandM.emissiveIntensity = eve ? 2.2 : 0.9; woM.emissiveIntensity = eve ? 1.4 : 0.5; figM.forEach(m => m.color.setScalar(eve ? 0.5 : 1));
  lamps.forEach(l => { l.intensity = eve ? 1.5 : 0; l.visible = eve; }); pMat.blending = eve ? THREE.AdditiveBlending : THREE.NormalBlending;
  const es = new THREE.Scene(); es.add(dome.clone()); if (envRT) envRT.dispose(); envRT = pmrem.fromScene(es, 0.03, 1, 2400); scene.environment = envRT.texture; MATS.forEach(m => m.envMapIntensity = (eve ? 0.5 : 0.32) * (m.userData.k || 1));
  setPressed('[data-time]', 'time', t); shadowDirty = true; }
function applyLayers() { const has = !!KEY[S.scenario]; floorL.visible = has && S.layers.floor; sliceL.visible = has && S.layers.slice; $('.legend').hidden = !(floorL.visible || sliceL.visible || S.layers.flow); $$('[data-layer]').forEach(b => { b.setAttribute('aria-pressed', String(S.layers[b.dataset.layer])); if (b.dataset.layer === 'floor' || b.dataset.layer === 'slice') b.disabled = !has; }); labelBox.style.display = S.layers.labels ? '' : 'none'; }
function setView(v) { S.view = v; S.tour = false; setPressed('[data-view]', 'view', v); const cut = v === 'cut'; G.left.visible = !cut; woLeft.visible = !cut;
  canopyM.opacity = cut ? 0.3 : 1; const wide = stage.clientWidth > stage.clientHeight;
  if (v === 'air') Object.assign(S.orbit, { az: -2.2, el: 0.78, dist: wide ? 128 : 160, x: 52, ty: 2.5 }); if (cut) { Object.assign(S.orbit, { az: -Math.PI / 2, el: 0.07, dist: wide ? 40 : 30, x: clamp(S.walk.x, 16, 94), ty: 4.2 }); S.layers.slice = true; applyLayers(); }
  camera.fov = v === 'walk' ? 62 : 40; camera.updateProjectionMatrix(); stage.dataset.view = v; $('.fwd').hidden = v !== 'walk' || !TOUCH; $('.zoom').hidden = v === 'walk'; shadowDirty = hudDirty = true; drawRuler(); }
const curX = () => S.view === 'walk' ? S.walk.x : S.orbit.x;
function setX(x) { if (S.view === 'walk') { S.walk.x = clamp(x, -12, 122); const w = S.walk; w.z = clamp(w.z, ZN + 0.6, Math.min(zS(w.x), southFront(w.x)) - 0.6); ISL.forEach(k => { if (w.x > k.x0 - 0.4 && w.x < k.x1 + 0.4 && Math.abs(w.z - k.z) < k.w / 2 + 0.4) w.z = k.z + k.w / 2 + 0.9; }); } else S.orbit.x = clamp(x, 0, 110); hudDirty = true; }

/* ---------- HUD: sensor card and ruler ---------- */
const E = { x: $('#sx'), zone: $('#szone'), t: $('#st'), rh: $('#srh'), hi: $('#shi'), d: $('#sd'), note: $('#snote'), chip: $('#schip') };
function reading(x) { const k = KEY[S.scenario]; if (!k || x < 0 || x > 110) return { t: 35, rh: 65, model: false }; return { t: prof(D.prof[k], x), rh: prof(D.rh15[k], x), model: true }; }
function updateHUD() { const x = curX(), r = reading(x), inside = x >= 0 && x <= 110; E.x.textContent = inside ? x.toFixed(0) + ' m' : x < 0 ? 'Outside' : 'Beyond';
  E.zone.textContent = !inside ? (x < 0 ? 'before the entrance' : 'past the exit') : S.scenario === 'cool' ? (x < 10 ? 'entrance, air still hot' : x < 24 ? 'cool-down zone' : 'comfort zone') : 'from the entrance';
  E.t.textContent = r.t.toFixed(1); E.rh.textContent = r.rh.toFixed(0); E.hi.textContent = heatIndex(r.t, r.rh).toFixed(0); const d = r.t - 35; E.d.textContent = (d > 0.05 ? '+' : d < -0.05 ? '−' : '') + Math.abs(d).toFixed(1); E.chip.style.background = css(tempRGB(r.t));
  E.note.textContent = S.scenario === 'now' ? 'Design afternoon air. The open street has no model run.' : !inside ? 'Incoming design air, outside the modelled street.' : S.scenario === 'shade' ? 'Model result, canopy only.' : 'Model result, canopy and 14 units.'; }
const rc = $('#ruler'), rg = rc.getContext('2d'); let rW = 0, rH = 58;
const X0 = -12, X1 = 122, rx = x => 14 + (x - X0) / (X1 - X0) * (rW - 28);
function drawRuler() { if (!rW) return; const g = rg, dpr = Math.min(2, devicePixelRatio || 1); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, rW, rH); const k = KEY[S.scenario], a = rx(0), b = rx(110);
  g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(rx(X0), 22, rx(X1) - rx(X0), 12);
  if (k) for (let px = Math.floor(a); px <= b; px++) { g.fillStyle = css(tempRGB(prof(D.prof[k], (px - a) / (b - a) * 110))); g.fillRect(px, 22, 1.2, 12); } else { g.fillStyle = css(tempRGB(35)); g.globalAlpha = 0.55; g.fillRect(a, 22, b - a, 12); g.globalAlpha = 1; }
  g.font = '500 11px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = '#8aa3b6'; for (let m = 0; m <= 110; m += 10) { g.fillRect(rx(m) - 0.5, 36, 1, m % 50 ? 4 : 7); if (rW > 620 || m % 20 === 0) g.fillText(m, rx(m), 44); }
  if (S.scenario === 'cool') { g.fillStyle = '#3fd2e8'; UNITS.forEach(u => { const x = rx(u); g.beginPath(); g.moveTo(x - 3.5, 12); g.lineTo(x + 3.5, 12); g.lineTo(x, 19); g.fill(); }); }
  const x = rx(clamp(curX(), X0, X1)); g.fillStyle = '#fff'; g.fillRect(x - 1, 8, 2, 30); g.beginPath(); g.arc(x, 28, 6.5, 0, 7); g.fill(); g.fillStyle = '#06111c'; g.beginPath(); g.arc(x, 28, 3, 0, 7); g.fill(); }
function sizeRuler() { const w = rc.clientWidth, dpr = Math.min(2, devicePixelRatio || 1); if (!w) return; rW = w; rc.width = w * dpr; rc.height = rH * dpr; drawRuler(); }
{ let drag = false; const at = e => { const r = rc.getBoundingClientRect(); setX(X0 + (e.clientX - r.left - 14) / (r.width - 28) * (X1 - X0)); S.tour = false; };
  rc.addEventListener('pointerdown', e => { drag = true; rc.setPointerCapture(e.pointerId); at(e); }); rc.addEventListener('pointermove', e => { if (drag) at(e); }); ['pointerup', 'pointercancel'].forEach(n => rc.addEventListener(n, () => { drag = false; })); }

/* ---------- input ---------- */
const keys = {}; let lastInput = 0;
addEventListener('keydown', e => { if (e.target.closest && e.target.closest('input,textarea')) return; const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { const r = stage.getBoundingClientRect(); if (r.bottom < 120 || r.top > innerHeight - 120) return; keys[k] = true; S.tour = false; if (k.startsWith('arrow')) e.preventDefault(); } });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
{ const pts = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); S.tour = false; $('.hint').hidden = true; });
  canvas.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch && S.view !== 'walk') S.orbit.dist = clamp(S.orbit.dist * pinch / d, 16, 190); pinch = d; return; }
    if (S.view === 'walk') { S.walk.yaw -= dx * 0.0042; S.walk.pitch = clamp(S.walk.pitch + dy * 0.0036, -0.9, 0.9); } else { S.orbit.az += dx * 0.005; S.orbit.el = clamp(S.orbit.el + dy * 0.004, 0.06, 1.45); } });
  ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, e => { pts.delete(e.pointerId); pinch = 0; }));
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); if (S.view === 'walk') setX(S.walk.x - e.deltaY * 0.03); else S.orbit.dist = clamp(S.orbit.dist * (1 + e.deltaY * 0.0025), 16, 170); }, { passive: false }); }
let fwdHeld = false; { const f = $('.fwd'); f.addEventListener('pointerdown', e => { fwdHeld = true; f.setPointerCapture(e.pointerId); S.tour = false; }); ['pointerup', 'pointercancel'].forEach(n => f.addEventListener(n, () => { fwdHeld = false; })); }
$$('[data-scen]').forEach(b => b.onclick = () => setScenario(b.dataset.scen)); $$('[data-time]').forEach(b => b.onclick = () => setTime(b.dataset.time)); $$('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
$$('[data-layer]').forEach(b => b.onclick = () => { S.layers[b.dataset.layer] = !S.layers[b.dataset.layer]; applyLayers(); });
$$('[data-zoom]').forEach(b => b.onclick = () => { S.orbit.dist = clamp(S.orbit.dist * (b.dataset.zoom === 'in' ? 0.8 : 1.25), 16, 170); });
$('#tour').onclick = () => { if (S.scenario === 'now') setScenario('cool'); setView('walk'); S.tour = true; S.walk.x = -11; S.walk.yaw = 0.1; $('.hint').hidden = true; $('#tour').setAttribute('aria-pressed', 'true'); };
$('.hint button').onclick = () => { $('.hint').hidden = true; };
$('#toolsToggle').onclick = () => { const t = $('.tools'); t.classList.toggle('open'); $('#toolsToggle').setAttribute('aria-expanded', String(t.classList.contains('open'))); };

/* ---------- frame ---------- */
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, TOUCH ? 1.5 : 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); sizePost(); sizeRuler(); }
const _p = new THREE.Vector3(); let prevX = 1e9;
function moveWalk(dt) { const w = S.walk; let f = 0, s = 0; if (keys.w || keys.arrowup || fwdHeld) f += 1; if (keys.s || keys.arrowdown) f -= 1; if (keys.d || keys.arrowright) s += 1; if (keys.a || keys.arrowleft) s -= 1;
  if (S.tour) { w.x += 3.4 * dt; const x = w.x; const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, lane = zC(x) + 0.2 * Wd(x); w.z = x < -3.4 ? 0 : x < -1.2 ? lerp(0, 3.7, sm((x + 3.4) / 2)) : lerp(3.7, lane, sm((x + 1.2) / 6)); w.yaw = lerp(w.yaw, x < -3.4 ? 0 : x < 0 ? 0.5 : -0.14 + 0.2 * Math.sin(x / 13), 0.05); w.pitch = lerp(w.pitch, 0.04 + 0.08 * Math.sin(x / 21), 0.04); if (w.x > 109.5) { S.tour = false; setView('air'); } hudDirty = true; return; }
  if (!f && !s) return; const sp = (keys.shift ? 9 : 4.2) * dt, cx = Math.cos(w.yaw), cz = Math.sin(w.yaw); let nx = w.x + (cx * f - cz * s) * sp, nz = w.z + (cz * f + cx * s) * sp;
  nx = clamp(nx, -14, 122); nz = clamp(nz, ZN + 0.6, Math.min(zS(nx), southFront(nx)) - 0.6);
  if (S.scenario !== 'now') SCREENS.forEach(([sx, z0, z1]) => { if ((w.x - sx) * (nx - sx) <= 0 && nz > z0 - 0.3 && nz < z1 + 0.3) nx = w.x; });
  if (S.scenario !== 'now') ISL.forEach(k => { if (nx > k.x0 - 0.35 && nx < k.x1 + 0.35 && Math.abs(nz - k.z) < k.w / 2 + 0.35) { if (w.x <= k.x0 - 0.35 || w.x >= k.x1 + 0.35) nx = w.x; else nz = k.z + (w.z >= k.z ? 1 : -1) * (k.w / 2 + 0.35); } }); PALMS.forEach(q => { const dx = nx - q.x, dz = nz - q.z, d = Math.hypot(dx, dz); if (d < 1.0 && d > 0) { nx = q.x + dx / d; nz = q.z + dz / d; } }); if (nx > 45.2 && nx < 60 && nz < ZN + 2.9) nz = ZN + 2.9;
  w.x = nx; w.z = nz; hudDirty = true; }
function placeCamera() { if (S.free) { const f = S.free; camera.position.set(f.p[0], f.p[1], f.p[2]); camera.lookAt(f.l[0], f.l[1], f.l[2]); if (camera.fov !== f.fov) { camera.fov = f.fov; camera.updateProjectionMatrix(); } return; } if (S.view === 'walk') { const w = S.walk, cp = Math.cos(w.pitch); camera.position.set(w.x, 1.65, w.z); camera.lookAt(w.x + Math.cos(w.yaw) * cp, 1.65 + Math.sin(w.pitch), w.z + Math.sin(w.yaw) * cp); } else { const o = S.orbit, ce = Math.cos(o.el); camera.position.set(o.x + o.dist * ce * Math.cos(o.az), o.ty + o.dist * Math.sin(o.el), o.dist * ce * Math.sin(o.az)); camera.lookAt(o.x, o.ty, 0); } }
function placeLabels() { if (!S.layers.labels) return; const w = stage.clientWidth, h = stage.clientHeight, walk = S.view === 'walk', cx = walk ? S.walk.x : S.orbit.x - (S.view === 'cut' ? 9 : 14); HOT.forEach(o => { let vis = o.show.includes(S.scenario); if (o.dyn) o.v.set(...o.dyn(cx)); if (vis) { _p.copy(o.v).project(camera); const d = camera.position.distanceTo(o.v); vis = _p.z < 1 && Math.abs(_p.x) < 0.96 && _p.y > -0.72 && _p.y < 0.8 && (!walk || d < 34) && !(S.view === 'cut' && o.v.z < -3); if (vis) o.el.style.transform = `translate(${((_p.x + 1) / 2 * w).toFixed(1)}px,${((1 - _p.y) / 2 * h).toFixed(1)}px)`; } o.el.style.display = vis ? '' : 'none'; }); }

/* ---------- post: ambient occlusion and tone mapping in one extra pass (desktop GPUs) ---------- */
let POST = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float') && !TOUCH, rtS = null, rtA = null;
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const ssaoM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, extensions: { derivatives: true }, uniforms: { tD: { value: null }, uPx: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uProj: { value: 1 }, uK: { value: 1.0 } }, vertexShader: VS, fragmentShader: `
  uniform sampler2D tD; uniform vec2 uPx, uTan; uniform float uProj, uK; varying vec2 vUv;
  float lin(vec2 uv){ float z = texture2D(tD, uv).x * 2.0 - 1.0; return 640.0 / (1600.2 - z * 1599.8); }
  vec3 pos(vec2 uv){ float d = lin(uv); return vec3((uv * 2.0 - 1.0) * uTan * d, -d); }
  void main(){ vec3 P = pos(vUv); float d = -P.z; if (d > 500.0) { gl_FragColor = vec4(1.0); return; }
    vec3 N = normalize(cross(dFdx(P), dFdy(P))); float rw = 0.7 + 0.02 * d, r2 = rw * rw, rpx = clamp(rw * uProj / d, 3.0, 60.0);
    vec2 f = mod(floor(gl_FragCoord.xy), 4.0); float ang = fract((f.x + f.y * 4.0) * 0.618034) * 6.2832, s = 0.0;
    for (int i = 0; i < 14; i++) { float t = (float(i) + 0.5) / 14.0, a = ang + float(i) * 2.39996; vec3 v = pos(vUv + vec2(cos(a), sin(a)) * t * rpx * uPx) - P; float vv = dot(v, v), vn = dot(v, N) - 0.02 - 0.003 * d, q = max(r2 - vv, 0.0); s += q * q * q * max(vn / (0.012 + vv), 0.0); }
    gl_FragColor = vec4(vec3(max(0.0, 1.0 - uK * 5.0 * s / (r2 * r2 * r2 * 14.0))), 1.0); }` });
const outM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tC: { value: null }, tA: { value: null }, uPx: { value: new THREE.Vector2() }, uExp: { value: 1 }, uAO: { value: 0.9 } }, vertexShader: VS, fragmentShader: `
  uniform sampler2D tC, tA; uniform vec2 uPx; uniform float uExp, uAO; varying vec2 vUv;
  vec3 fit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
  void main(){ float ao = 0.0; for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) ao += texture2D(tA, vUv + (vec2(float(x), float(y)) - 1.5) * uPx).r; ao = mix(1.0, ao / 16.0, uAO);
    vec3 c = texture2D(tC, vUv).rgb * ao * uExp / 0.6;
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = fit(c); c = clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)), 1.0); }` });
const quadG = new THREE.PlaneGeometry(2, 2), ssaoS = new THREE.Scene(), outS = new THREE.Scene(); [[ssaoS, ssaoM], [outS, outM]].forEach(([sc, m]) => { const q = new THREE.Mesh(quadG, m); q.frustumCulled = false; sc.add(q); });
function sizePost() { if (!POST) return; const cw = renderer.domElement.width, ch = renderer.domElement.height; try { if (!rtS) { rtS = new THREE.WebGLRenderTarget(cw, ch, { type: THREE.HalfFloatType, samples: 4 }); rtS.depthTexture = new THREE.DepthTexture(cw, ch); rtA = new THREE.WebGLRenderTarget(cw, ch); outM.uniforms.tC.value = rtS.texture; outM.uniforms.tA.value = rtA.texture; ssaoM.uniforms.tD.value = rtS.depthTexture; } rtS.setSize(cw, ch); rtA.setSize(cw, ch); ssaoM.uniforms.uPx.value.set(1 / cw, 1 / ch); outM.uniforms.uPx.value.set(1 / cw, 1 / ch); } catch (e) { POST = false; } }
function draw() { if (!POST || !rtS) { renderer.render(scene, camera); return; } const tn = Math.tan(camera.fov * Math.PI / 360); ssaoM.uniforms.uTan.value.set(tn * camera.aspect, tn); ssaoM.uniforms.uProj.value = renderer.domElement.height / (2 * tn); outM.uniforms.uExp.value = renderer.toneMappingExposure;
  renderer.setRenderTarget(rtS); renderer.render(scene, camera); renderer.setRenderTarget(rtA); renderer.render(ssaoS, quadCam); renderer.setRenderTarget(null); renderer.render(outS, quadCam); }
function frame(dt, t) { moveWalk(dt); placeCamera(); for (const f of figs) f.visible = !!f.userData.on && camera.position.distanceToSquared(f.position) > 14; stepAir(dt, t); pMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; } draw(); placeLabels();
  const x = curX(); if (hudDirty || Math.abs(x - prevX) > 0.04) { updateHUD(); drawRuler(); prevX = x; hudDirty = false; } if (!S.tour) $('#tour').setAttribute('aria-pressed', 'false'); }
let onScreen = true, last = 0, T = 0; new IntersectionObserver(es => { onScreen = es[0].isIntersecting; }, { threshold: 0.02 }).observe(stage);
let slow = 0, qLevel = 0; function adapt(raw) { if (STILL || !POST && qLevel) return; slow = raw > 0.042 ? slow + 1 : Math.max(0, slow - 2); if (slow > 45 && qLevel < 2) { qLevel++; slow = 0; if (qLevel === 1) renderer.setPixelRatio(1); else POST = false; resize(); } }
function loop(now) { requestAnimationFrame(loop); if (!onScreen || document.hidden) { last = now; return; } const raw = (now - last) / 1000 || 0.016, dt = Math.min(0.1, raw); last = now; T += dt; adapt(raw); frame(dt, T); }

function start() { setTime('day'); setScenario('cool'); setView('walk'); resize(); addEventListener('resize', resize); new ResizeObserver(resize).observe(stage);
  for (let i = 0; i < 240; i++) stepAir(0.05, i * 0.05); frame(0.016, 0); $('.loading').hidden = true; if (TOUCH) $('.hint span').textContent = 'Drag to look around. Hold the arrow to walk, or drag the ruler to jump along the street.';
  window.TWIN = { camera, scene, S, setScenario, setTime, setView, setX, applyLayers, render: (n) => { for (let i = 0; i < (n || 1); i++) { T += 0.05; frame(0.05, T); } }, ready: true };
  if (!STILL) requestAnimationFrame(loop); }
start();
}
(document.fonts && document.fonts.load ? Promise.race([Promise.all([document.fonts.load('600 16px "Chakra Petch"'), document.fonts.load('700 16px "Chakra Petch"'), document.fonts.load('500 16px "Chakra Petch"')]), new Promise(r => setTimeout(r, 1800))]) : Promise.resolve()).then(main, main);
})();
