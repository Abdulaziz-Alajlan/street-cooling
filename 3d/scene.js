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
  walk: { x: 7.5, z: -0.5, yaw: 0.05, pitch: 0.04 }, orbit: { x: 55, az: -2.15, el: 0.5, dist: 92, ty: 2.5 } };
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
const EM = { win: [], led: [], unit: [], bulb: [] };

/* ---------- sky and light ---------- */
const domeGeo = new THREE.SphereGeometry(1200, 32, 18); domeGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(domeGeo.attributes.position.count * 3), 3));
const dome = new THREE.Mesh(domeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })); scene.add(dome);
function paintSky(top, mid, hor) { const p = domeGeo.attributes.position, c = domeGeo.attributes.color, A = new THREE.Color(hor), B = new THREE.Color(mid), C = new THREE.Color(top), o = new THREE.Color(); for (let i = 0; i < p.count; i++) { const h = clamp(p.getY(i) / 1200, 0, 1); if (h < 0.22) o.copy(A).lerp(B, h / 0.22); else o.copy(B).lerp(C, Math.pow((h - 0.22) / 0.78, 0.7)); c.setXYZ(i, o.r, o.g, o.b); } c.needsUpdate = true; }
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0xc9b79a, 0.5); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true; scene.add(sun, sun.target);
sun.shadow.mapSize.set(TOUCH ? 2048 : 4096, TOUCH ? 2048 : 4096); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 440 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
const fillL = new THREE.DirectionalLight(0xfff3e0, 0.6); fillL.position.set(40, 200, 30); scene.add(fillL);
const lamps = [8, 32, 56, 80, 104].map(x => { const l = new THREE.PointLight(0xffc98a, 0, 34, 1.6); l.position.set(x, 4.1, 0); scene.add(l); return l; });
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

/* ---------- ground ---------- */
const R0 = rng(7);
const paver = ctex(256, 256, (g, w) => { g.fillStyle = '#cdbfa8'; g.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) { const v = Math.round((R0() - 0.5) * 30); g.fillStyle = `rgb(${205 + v},${191 + v},${168 + v})`; g.fillRect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14); } }, 69, 5);
const cobble = ctex(256, 256, (g, w) => { g.fillStyle = '#6f7275'; g.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) { const v = Math.round((R0() - 0.5) * 34); g.fillStyle = `rgb(${138 + v},${140 + v},${143 + v})`; g.fillRect(c * 16 + 1, r * 16 + 1, 14, 14); } }, 69, 1.6);
const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
mesh(flat(1400, 1400), mat({ color: '#756f62', roughness: 1 }), 55, -0.06, 0, G.base, false);
mesh(flat(138, 10), mat({ map: paver, color: '#d9d3c9', roughness: 0.92 }), 55, 0, 0, G.base, false);
mesh(flat(138, 3.2), mat({ map: cobble, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 55, 0.004, 0, G.base, false);
[[-27, 26], [137, 26]].forEach(([x, w]) => mesh(flat(w, 420), mat({ color: '#4a4c50', roughness: 0.95 }), x, -0.03, 0, G.base, false));

/* ---------- buildings ---------- */
function facade(wm, hm, style, col, seed, signs) {
  const P = 28, W = Math.round(wm * P), H = Math.round(hm * P), R = rng(seed), c = document.createElement('canvas'), e = document.createElement('canvas');
  c.width = e.width = W; c.height = e.height = H; const g = c.getContext('2d'), ge = e.getContext('2d'); ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const Y = m => H - m * P, GF = 3.7;
  g.fillStyle = col; g.fillRect(0, 0, W, H);
  if (style === 'stone') { for (let y = 0, r = 0; y < H; y += 9, r++) for (let x = -(r % 2) * 11; x < W; x += 22) { const v = (R() - 0.5) * 0.22; g.fillStyle = v > 0 ? `rgba(255,240,215,${v})` : `rgba(60,35,10,${-v})`; g.fillRect(x, y, 21, 8); } g.fillStyle = 'rgba(60,40,20,.22)'; for (let y = 0; y < H; y += 9) g.fillRect(0, y, W, 1); }
  else if (style === 'timber') { for (let x = 0; x < W; x += 5) { g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${0.03 + R() * 0.1})` : `rgba(255,220,170,${0.03 + R() * 0.08})`; g.fillRect(x, 0, 4, H); g.fillStyle = 'rgba(40,20,10,.28)'; g.fillRect(x + 4, 0, 1, H); } }
  else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.10)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  if (style === 'glass') {
    const top = Y(hm - 0.5), bot = Y(GF), gr = g.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, '#a9cfe4'); gr.addColorStop(0.5, '#6a9dbd'); gr.addColorStop(1, '#44748f'); g.fillStyle = gr; g.fillRect(0, top, W, bot - top);
    g.save(); g.beginPath(); g.rect(0, top, W, bot - top); g.clip(); g.globalAlpha = 0.15; g.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { const x0 = R() * W * 1.2; g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + 50 + R() * 70, top); g.lineTo(x0 - 80, bot); g.lineTo(x0 - 150 - R() * 50, bot); g.fill(); } g.restore();
    g.fillStyle = 'rgba(15,35,50,.32)'; for (let m = GF; m < hm - 1; m += 3.2) g.fillRect(0, Y(m + 0.6), W, 0.6 * P);
    g.fillStyle = 'rgba(20,40,55,.85)'; for (let x = 0; x <= W; x += 1.5 * P) g.fillRect(x - 1, top, 2, bot - top); for (let m = GF; m < hm; m += 3.2) g.fillRect(0, Y(m) - 2, W, 3);
    for (let m = GF + 0.6; m < hm - 1.4; m += 3.2) for (let x = 0; x < W; x += 1.5 * P) if (R() < 0.42) { ge.globalAlpha = 0.45 + R() * 0.55; ge.fillStyle = R() < 0.6 ? '#ffd9a0' : '#cfe6ff'; ge.fillRect(x + 2, Y(m + 2.5), 1.5 * P - 4, 2.5 * P - 5); } ge.globalAlpha = 1;
  } else {
    const ww = 1.5, wh = 1.7, gap = style === 'timber' ? 3.4 : 2.9, n = Math.max(1, Math.floor((wm - 1.2) / gap)), x0 = (wm - (n - 1) * gap - ww) / 2;
    for (let m = GF + 1.0; m + wh < hm - 0.4; m += 3.3) for (let i = 0; i < n; i++) { const x = (x0 + i * gap) * P, y = Y(m + wh); g.fillStyle = '#22313c'; g.fillRect(x, y, ww * P, wh * P); const gr = g.createLinearGradient(x, y, x + ww * P, y + wh * P); gr.addColorStop(0, 'rgba(150,190,215,.6)'); gr.addColorStop(1, 'rgba(40,70,95,.2)'); g.fillStyle = gr; g.fillRect(x + 2, y + 2, ww * P - 4, wh * P - 4); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + ww * P / 2 - 1, y, 2, wh * P); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x - 2, y + wh * P, ww * P + 4, 3); if (R() < 0.55) { ge.globalAlpha = 0.6 + R() * 0.4; ge.fillStyle = '#ffcf8a'; ge.fillRect(x + 2, y + 2, ww * P - 4, wh * P - 4); ge.globalAlpha = 1; } }
  }
  g.fillStyle = style === 'glass' ? '#2b3a44' : shade(col, -0.16); g.fillRect(0, Y(GF), W, GF * P);
  g.fillStyle = style === 'timber' ? '#35261d' : '#1c2730'; g.fillRect(0, Y(GF), W, 0.72 * P);
  const nb = Math.max(1, Math.round(wm / 5.6)), bw = wm / nb; g.textAlign = ge.textAlign = 'center'; g.textBaseline = ge.textBaseline = 'middle'; g.font = ge.font = `600 ${Math.round(0.42 * P)}px "Chakra Petch",sans-serif`;
  for (let b = 0; b < nb; b++) { const x = b * bw * P + 0.35 * P, w = bw * P - 0.7 * P, y = Y(2.95), h = 2.6 * P, np = Math.max(2, Math.round(w / (1.3 * P)));
    g.fillStyle = '#16222b'; g.fillRect(x, y, w, h); const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, 'rgba(125,165,190,.55)'); gr.addColorStop(1, 'rgba(30,50,65,.25)'); g.fillStyle = gr; g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.fillStyle = 'rgba(10,16,20,.5)'; g.fillRect(x + (w / np) * Math.floor(np / 2) + 2, y + 3, w / np - 4, h - 3);
    g.fillStyle = 'rgba(230,235,240,.6)'; for (let k = 1; k < np; k++) g.fillRect(x + k * w / np - 1, y, 2, h);
    ge.globalAlpha = 0.9; ge.fillStyle = '#ffc57a'; ge.fillRect(x + 2, y + 2, w - 4, h - 4); ge.globalAlpha = 1;
    const sg = signs && signs[b % signs.length]; if (sg) { g.fillStyle = '#ede6d8'; g.fillText(sg, x + w / 2, Y(GF) + 0.38 * P); ge.fillStyle = '#ffe9c4'; ge.fillText(sg, x + w / 2, Y(GF) + 0.38 * P); } }
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, Y(0.3), W, 0.3 * P); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, W, 0.25 * P);
  const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(e); map.encoding = em.encoding = THREE.sRGBEncoding; map.anisotropy = em.anisotropy = ANISO; return { map, em };
}
const roofs = [];
function building(side, x0, w, h, style, col, signs, seed) {
  const dep = 15, f = facade(w, h, style, col, seed, signs), front = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: style === 'glass' ? 0.3 : 0.88, metalness: style === 'glass' ? 0.25 : 0 });
  EM.win.push(front); const wall = mat({ color: shade(style === 'glass' ? '#7fa3b8' : col, -0.1) }), roof = mat({ color: '#a39e94' }), ms = [wall, wall, roof, wall, wall, wall]; ms[side < 0 ? 4 : 5] = front;
  mesh(new THREE.BoxGeometry(w, h, dep), ms, x0 + w / 2, h / 2, side * (5 + dep / 2), side < 0 ? G.left : G.base);
  roofs.push({ side, x0, w, h, dep });
}
const SG = ['GRILL', 'BAKERY', 'GALLERY', 'TEA HOUSE', 'BOOKS', 'KITCHEN', 'ROASTERY', 'STUDIO', 'BISTRO', 'DELI', 'PATISSERIE', 'NOODLES'];
[[-14, 20, 9, 'render', '#4d4a47'], [6, 18, 11, 'render', '#a9a6a0'], [24, 22, 16, 'glass', '#9fb6c4'], [46, 16, 12, 'glass', '#93b3bd'], [62, 16, 8, 'stone', '#d9c6a2'], [78, 18, 7, 'timber', '#8a5a3c'], [96, 28, 6.5, 'render', '#d8c98f']]
  .forEach((b, i) => building(-1, b[0], b[1], b[2], b[3], b[4], [SG[i], SG[(i + 5) % 12], SG[(i + 8) % 12]], 11 + i));
[[-14, 24, 10, 'stone', '#b88a55'], [10, 20, 15, 'glass', '#9fb6c4'], [30, 14, 9, 'render', '#e6e1d8'], [44, 16, 8, 'timber', '#7a4a30'], [60, 16, 10, 'render', '#b86b4b'], [76, 18, 9, 'stone', '#e0d3b8'], [94, 30, 7, 'render', '#c27a62']]
  .forEach((b, i) => building(1, b[0], b[1], b[2], b[3], b[4], [SG[(i + 3) % 12], SG[(i + 9) % 12], SG[(i + 6) % 12]], 31 + i));
/* context: blocks behind the street and a distant skyline */
const R1 = rng(3), ctxRoof = mat({ color: '#9d978c' }), ctxF = ['#cfc6b4', '#bdb8ae', '#d6c2a4', '#c4b9a9'].map((c, i) => { const f = facade(22, 9, i % 2 ? 'stone' : 'render', c, 50 + i), m = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0 }); EM.win.push(m); return m; });
for (let i = 0; i < 30; i++) { const sx = i % 2 ? -1 : 1, w = 16 + R1() * 22, h = 5 + R1() * 9, d = 14 + R1() * 16, f = ctxF[i % 4]; mesh(new THREE.BoxGeometry(w, h, d), [f, f, ctxRoof, ctxRoof, f, f], -34 + R1() * 190, h / 2, sx * (30 + R1() * 80 + d / 2), sx < 0 ? G.left : G.base); }
[[-70, -60, 46, 22], [-95, 40, 60, 20], [175, -50, 64, 24], [205, 30, 52, 22], [160, 95, 40, 18], [-40, 120, 44, 20], [230, -120, 70, 26]].forEach((t, i) => { const f = facade(t[3], t[2], 'render', ['#d7b592', '#c9c4bb', '#dcc7a6', '#b9c2c9'][i % 4], 70 + i); const m = mat({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0 }); EM.win.push(m); mesh(new THREE.BoxGeometry(t[3], t[2], t[3]), m, t[0], t[2] / 2, t[1], t[1] < 0 ? G.left : G.base); });

/* feature pieces seen in the site photos: perforated red screen, weathered-steel block */
const holes = ctex(512, 96, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(44 + i * 85, 44, 30, 0, 7); g.fill(); } });
holes.encoding = THREE.LinearEncoding;
mesh(new THREE.PlaneGeometry(18, 3.2), mat({ color: '#8b2338', alphaMap: holes, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }), 35, 1.6, -4.55, G.left);
mesh(new THREE.BoxGeometry(0.5, 3.2, 2.2), mat({ map: ctex(128, 256, (g, w, h) => { g.fillStyle = '#6b4a3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R0() < 0.5 ? 30 : 160},${R0() * 60 + 40},30,.08)`; g.fillRect(R0() * w, R0() * h, 3, 3); } g.fillStyle = '#efe7da'; g.font = '700 60px "Chakra Petch",sans-serif'; g.textAlign = 'center'; '338'.split('').forEach((c, i) => g.fillText(c, w / 2, 80 + i * 64)); }), roughness: 0.8 }), 7.5, 1.6, -4.1, G.left);

/* ---------- street furniture ---------- */
const concrete = mat({ color: '#d9d6cf', roughness: 0.9 }), white = mat({ color: '#f1efea', roughness: 0.8 }), timber = mat({ color: '#9a6b43', roughness: 0.7 });
const cubes = []; for (let x = -11; x < 122; x += 3) { if (R1() < 0.45) cubes.push({ x: x + R1(), y: 0.275, z: -4.05 }); if (R1() < 0.45) cubes.push({ x: x + R1() * 1.5, y: 0.275, z: 4.05 }); }
inst(new THREE.BoxGeometry(0.55, 0.55, 0.55), concrete, cubes, G.base);
const PLANTERS = [20, 33, 45, 57, 69, 81, 93, 105].map((x, i) => ({ x, z: (i % 2 ? 1 : -1) * 3.55 }));
inst(new THREE.BoxGeometry(2, 0.85, 1.7), white, PLANTERS.map(p => ({ x: p.x, y: 0.425, z: p.z })), G.base);
inst(new THREE.BoxGeometry(1.7, 0.08, 0.45), timber, PLANTERS.map(p => ({ x: p.x, y: 0.5, z: p.z - Math.sign(p.z) * 1.08 })), G.base);
inst(new THREE.BoxGeometry(0.12, 0.46, 0.4), concrete, PLANTERS.flatMap(p => [-0.7, 0.7].map(d => ({ x: p.x + d, y: 0.23, z: p.z - Math.sign(p.z) * 1.08 }))), G.base);
const pots = []; for (let x = -8; x < 118; x += 4.5) { if (R1() < 0.6) pots.push({ x: x + R1() * 2, z: -4.55, s: 0.8 + R1() * 0.5 }); if (R1() < 0.6) pots.push({ x: x + R1() * 2, z: 4.55, s: 0.8 + R1() * 0.5 }); }
const leafA = mat({ color: '#4f8a3c', roughness: 0.9, flatShading: true }), leafB = mat({ color: '#2f6f4a', roughness: 0.9, flatShading: true }), trunkM = mat({ color: '#7a5a3c', roughness: 0.95 });
inst(new THREE.CylinderGeometry(0.2, 0.15, 0.4, 10), mat({ color: '#c8643c', roughness: 0.8 }), pots.map(p => ({ x: p.x, y: 0.2, z: p.z, s: p.s })), G.base);
inst(new THREE.IcosahedronGeometry(0.34, 1), leafB, pots.map(p => ({ x: p.x, y: 0.4 * p.s + 0.26, z: p.z, s: p.s, sy: p.s * 1.25 })), G.base);
/* palms (existing street) and low trees (design) share the planters */
function palmGeo() { const fr = []; for (let k = 0; k < 13; k++) { const g = new THREE.PlaneGeometry(0.8, 3.3, 2, 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 1.65) / 3.3, wx = p.getX(i) * (1 - t * 0.75); p.setXYZ(i, wx, Math.sin(t * 1.7) * 1.35 - t * t * (1.5 + (k % 3) * 0.3) - Math.abs(wx) * 0.5, t * 3.1); } g.computeVertexNormals(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(k / 13 * Math.PI * 2 + (k % 2) * 0.2)); fr.push(g); } return merge(fr); }
const palmF = palmGeo(), palmM = mat({ color: '#5f8f3a', roughness: 0.85, side: THREE.DoubleSide });
PLANTERS.forEach((p, i) => { const H = 6 + (i % 3) * 0.7; mesh(new THREE.CylinderGeometry(0.15, 0.24, H, 8), trunkM, p.x, H / 2 + 0.6, p.z, G.now); const f = mesh(palmF, palmM, p.x, H + 0.6, p.z, G.now); f.rotation.y = i; });
[[-13, 4.3], [122.5, -4.3]].forEach(([x, z], i) => { mesh(new THREE.CylinderGeometry(0.16, 0.26, 6.5, 8), trunkM, x, 3.25, z, G.base); mesh(palmF, palmM, x, 6.5, z, G.base).rotation.y = i + 1; });
const blob = merge([[0, 0, 0, 0.95], [0.55, -0.25, 0.3, 0.7], [-0.5, -0.2, -0.35, 0.72], [0.1, 0.45, -0.1, 0.62]].map(b => new THREE.IcosahedronGeometry(b[3], 1).translate(b[0], b[1], b[2])));
PLANTERS.forEach((p, i) => { mesh(new THREE.CylinderGeometry(0.07, 0.11, 1.6, 6), trunkM, p.x, 1.6, p.z, G.design); const t = mesh(blob, i % 2 ? leafA : leafB, p.x, 2.75, p.z, G.design); t.rotation.y = i * 1.3; t.scale.setScalar(0.92); });
/* string lights over the existing street */
const bulbs = [], wires = [], sag = t => 5.6 - Math.sin(t * Math.PI) * 0.55;
for (let x = 2, n = 0; x < 106; x += 3.5, n++) { const za = n % 2 ? 4.9 : -4.9, zb = -za; for (let k = 0; k < 10; k++) { const t = k / 10, t2 = (k + 1) / 10; wires.push(lerp(x, x + 3.5, t), sag(t), lerp(za, zb, t), lerp(x, x + 3.5, t2), sag(t2), lerp(za, zb, t2)); if (k) bulbs.push({ x: lerp(x, x + 3.5, t), y: sag(t) - 0.12, z: lerp(za, zb, t) }); } }
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); G.now.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2a2a }))); }
const bulbM = mat({ color: '#fff4d6', emissive: '#ffd58a', emissiveIntensity: 0.25, roughness: 0.4 }); EM.bulb.push(bulbM);
inst(new THREE.SphereGeometry(0.075, 8, 6), bulbM, bulbs, G.now, false);

/* ---------- design: canopy tunnel ---------- */
const canopyM = mat({ color: '#f3efe6', roughness: 0.95, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, transparent: true });
const archY = z => 5.7 - 1.4 * (z / 4.9) * (z / 4.9), BAY = 5, SOLID = 3.5;
{ const pos = [], idx = [], NZ = 16; let v = 0;
  for (let b = 0; b < 22; b++) { const xa = b * BAY + 0.08, xb = b * BAY + SOLID; for (let k = 0; k <= NZ; k++) { const z = -4.9 + 9.8 * k / NZ, y = archY(z) + 0.05; pos.push(xa, y, z, xb, y, z); } for (let k = 0; k < NZ; k++) { const a = v + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } v += (NZ + 1) * 2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  mesh(g, canopyM, 0, 0, 0, G.design); }
const steel = mat({ color: '#2f3d49', roughness: 0.5, metalness: 0.6 });
{ const pts = []; for (let k = 0; k <= 14; k++) { const z = -4.9 + 9.8 * k / 14; pts.push(new THREE.Vector3(0, archY(z), z)); }
  const ribG = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.075, 6), ribs = [], posts = [];
  for (let x = 0; x <= 110; x += BAY) { ribs.push({ x, y: 0, z: 0 }); posts.push({ x, y: 2.15, z: -4.9 }, { x, y: 2.15, z: 4.9 }); }
  inst(ribG, steel, ribs, G.design); inst(new THREE.BoxGeometry(0.14, 4.3, 0.14), steel, posts, G.design);
  [[0, 5.62], [-2.6, archY(2.6) - 0.08], [2.6, archY(2.6) - 0.08]].forEach(([z, y]) => mesh(new THREE.BoxGeometry(110, 0.08, 0.08), steel, 55, y, z, G.design));
  const ledM = mat({ color: '#fff6e0', emissive: '#ffe2b0', emissiveIntensity: 0.15 }); EM.led.push(ledM);
  [[-2.6, archY(2.6) - 0.15], [2.6, archY(2.6) - 0.15]].forEach(([z, y]) => mesh(new THREE.BoxGeometry(110, 0.03, 0.05), ledM, 55, y, z, G.design, false, false)); }
/* leaf canopies from the civil concept, at both ends */
function leafGeo(L, Wd) { const nu = 14, nv = 6, pos = [], idx = []; for (let i = 0; i <= nu; i++) { const u = i / nu, hw = Wd * Math.pow(Math.sin(Math.PI * clamp(u * 0.96 + 0.02, 0, 1)), 0.75); for (let j = 0; j <= nv; j++) { const v = j / nv * 2 - 1; pos.push((u - 0.5) * L, 0.45 * Math.pow(Math.abs(v), 1.6) * hw + 0.5 * L * (u - 0.45) * (u - 0.45), v * hw); } } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; }
const leafG = leafGeo(7.5, 2.3), leafM = mat({ color: '#4e9c8e', roughness: 0.7, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
const LEAVES = [[-10.5, -3.7, 0.35], [-7, 3.9, -0.3], [117, 3.8, 2.8], [120.5, -3.7, 3.5]];
LEAVES.forEach(([x, z, ry]) => { mesh(new THREE.CylinderGeometry(0.12, 0.18, 3.6, 8), trunkM, x, 1.8, z, G.design); const l = mesh(leafG, leafM, x, 4.1, z, G.design); l.rotation.set(0.06, ry, 0.08); [-1.6, 0, 1.6].forEach(d => { const s = mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.7, 5), trunkM, x + Math.cos(ry) * d * 0.5, 3.75, z - Math.sin(ry) * d * 0.5, G.design); s.rotation.set(0, ry, -d * 0.42); }); });
/* wind screens: patterned, staggered so people pass and the breeze is slowed */
const lattice = ctex(256, 256, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.strokeStyle = '#fff'; g.lineWidth = 9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const cx = i * 64, cy = j * 64; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? 20 : 34; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.stroke(); g.strokeRect(cx + 20, cy + 20, 24, 24); } }, 4, 2.2);
lattice.encoding = THREE.LinearEncoding;
const screenM = mat({ color: '#a57b45', alphaMap: lattice, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 });
const SCREENS = [[-3.6, -5, 1.2], [-0.9, -1.2, 5], [110.9, -5, 1.2], [113.6, -1.2, 5]];
SCREENS.forEach(([x, z0, z1]) => { const w = z1 - z0, p = mesh(new THREE.PlaneGeometry(w, 3.4), screenM, x, 1.75, (z0 + z1) / 2, G.design); p.rotation.y = Math.PI / 2; mesh(new THREE.BoxGeometry(0.1, 0.1, w), steel, x, 3.5, (z0 + z1) / 2, G.design); [z0 + 0.05, z1 - 0.05].forEach(z => mesh(new THREE.BoxGeometry(0.1, 3.5, 0.1), steel, x, 1.75, z, G.design)); });
/* roof PV */
const pvM = mat({ color: '#162a4d', roughness: 0.25, metalness: 0.6 }), pvG = new THREE.BoxGeometry(1.7, 0.05, 1.05), pvOf = sd => { const pv = []; roofs.filter(r => r.side === sd && r.h >= 9 && r.x0 > -5 && r.x0 < 100).forEach(r => { for (let x = r.x0 + 2.2; x < r.x0 + r.w - 1.8; x += 1.85) for (let d = 3; d < r.dep - 2.5; d += 2.5) pv.push({ x, y: r.h + 0.32, z: r.side * (5 + d), rx: -0.2 * r.side }); }); return pv; };
inst(pvG, pvM, pvOf(1), G.design, false); const pvLeft = inst(pvG, pvM, pvOf(-1), G.design, false);

/* ---------- cooling: pillars, floor grilles, wall outlets ---------- */
const PIL = UNITS.map((x, i) => ({ x, z: (i % 2 ? 1 : -1) * 2.25 }));
const unitGlow = mat({ color: '#0f2a33', emissive: '#3fd2e8', emissiveIntensity: 0.9, roughness: 0.4 }); EM.unit.push(unitGlow);
inst(new THREE.CylinderGeometry(0.44, 0.5, 0.24, 24), concrete, PIL.map(p => ({ x: p.x, y: 0.12, z: p.z })), G.cool);
inst(new THREE.CylinderGeometry(0.2, 0.2, 1.76, 24), mat({ color: '#eef1f3', roughness: 0.35, metalness: 0.55 }), PIL.map(p => ({ x: p.x, y: 1.12, z: p.z })), G.cool);
const slot = ctex(128, 32, (g, w, h) => { g.fillStyle = '#0b1a22'; g.fillRect(0, 0, w, h); g.fillStyle = '#3fd2e8'; for (let i = 0; i < 16; i++) g.fillRect(i * 8 + 2, 6, 3, 20); }, 3, 1);
const bandM = mat({ map: slot, emissiveMap: slot, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5, metalness: 0.3 }); EM.unit.push(bandM);
inst(new THREE.CylinderGeometry(0.215, 0.215, 0.2, 24, 1, true), bandM, PIL.flatMap(p => [0.45, 0.95, 1.45].map(y => ({ x: p.x, y, z: p.z }))), G.cool, false);
inst(new THREE.CylinderGeometry(0.27, 0.22, 0.09, 24), steel, PIL.map(p => ({ x: p.x, y: 2.03, z: p.z })), G.cool);
inst(new THREE.TorusGeometry(0.245, 0.022, 8, 32).rotateX(Math.PI / 2), unitGlow, PIL.map(p => ({ x: p.x, y: 1.97, z: p.z })), G.cool, false);
const grille = ctex(128, 32, (g, w, h) => { g.fillStyle = '#20282e'; g.fillRect(0, 0, w, h); g.fillStyle = '#0a0e11'; for (let i = 0; i < 20; i++) g.fillRect(i * 6.4 + 1, 4, 3.4, 24); g.strokeStyle = '#5d6a73'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); });
const GR = []; for (let x = 21; x < 108; x += 6) GR.push({ x, y: 0.012, z: 0 }); PIL.forEach(p => GR.push({ x: p.x, y: 0.012, z: -p.z }));
inst(new THREE.PlaneGeometry(2.4, 0.34).rotateX(-Math.PI / 2), mat({ map: grille, roughness: 0.6, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), GR, G.cool, false);
const WO = []; for (let x = 4; x < 108; x += 9) WO.push({ x, y: 0.5, z: -4.96, left: 1 }, { x: x + 4.5, y: 0.5, z: 4.96 });
const woG = new THREE.BoxGeometry(3, 0.14, 0.06); inst(woG, bandM, WO.filter(w => !w.left), G.cool, false);
const woLeft = inst(woG, bandM, WO.filter(w => w.left), G.cool, false);

/* ---------- people (abstract figures) ---------- */
const PEOPLE = []; { const R = rng(21), cols = ['#e9e4da', '#2f3b47', '#b9512f', '#d8b35a', '#5b7f95', '#8c6a4f', '#f2f2f2', '#3e5c4b', '#1f2428', '#c9a27a']; let guard = 0;
  while (PEOPLE.length < 46 && guard++ < 4000) { const x = 1.5 + R() * 107, z = (R() < 0.5 ? -1 : 1) * (1.45 + R() * 1.9); if (PIL.some(p => Math.hypot(p.x - x, p.z - z) < 1) || PEOPLE.some(p => Math.hypot(p.x - x, p.z - z) < 0.9) || PLANTERS.some(p => Math.abs(p.x - x) < 1.4 && Math.abs(p.z - z) < 1.5)) continue; PEOPLE.push({ x, z, h: 0.9 + R() * 0.16, c: cols[(R() * cols.length) | 0] }); } }
const bodies = inst(new THREE.CapsuleGeometry(0.15, 0.98, 4, 10), mat({ roughness: 0.9 }), PEOPLE.map(p => ({ x: p.x, y: 0.66 * p.h, z: p.z, s: p.h, c: p.c })), scene);
const heads = inst(new THREE.SphereGeometry(0.105, 12, 10), mat({ color: '#c9a383', roughness: 0.8 }), PEOPLE.map(p => ({ x: p.x, y: 1.52 * p.h, z: p.z, s: p.h })), scene);

/* ---------- thermal layers ---------- */
const floorC = document.createElement('canvas'); floorC.width = 111; floorC.height = 1; const sliceC = document.createElement('canvas'); sliceC.width = D.x.length; sliceC.height = D.z.length;
const floorT = new THREE.CanvasTexture(floorC), sliceT = new THREE.CanvasTexture(sliceC); [floorT, sliceT].forEach(t => { t.encoding = THREE.sRGBEncoding; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; });
const floorL = mesh(flat(110, 10), new THREE.MeshBasicMaterial({ map: floorT, transparent: true, opacity: 0.66, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 55, 0.02, 0, scene, false, false);
const sliceL = mesh(new THREE.PlaneGeometry(110, 5), new THREE.MeshBasicMaterial({ map: sliceT, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), 55, 2.5, 0, scene, false, false);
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
const inGap = x => x > 0 && x < 110 && (x % BAY) > SOLID + 0.1;
function spawnTracer(i, anywhere) { const top = S.scenario === 'now' ? 6.5 : 5.1; pPos[i * 3] = anywhere ? -12 + RP() * 134 : -12 + RP() * 8; pPos[i * 3 + 1] = 0.25 + RP() * (top - 0.25); pPos[i * 3 + 2] = (RP() * 2 - 1) * 4.6; pVel[i * 3] = 1.5 + RP() * 1.2; pVel[i * 3 + 1] = 0; pVel[i * 3 + 2] = (RP() - 0.5) * 0.12; pLife[i] = 9 + RP() * 9; pAge[i] = anywhere ? RP() * pLife[i] : 0; pS[i] = 0.085 + RP() * 0.05; }
function spawnJet(i) { const u = ((i - NT) / 46) | 0, p = PIL[u], a = RP() * Math.PI * 2, sp = 1.3 + RP() * 0.9; pPos[i * 3] = p.x + Math.cos(a) * 0.24; pPos[i * 3 + 1] = [0.45, 0.95, 1.45][(RP() * 3) | 0] + (RP() - 0.5) * 0.12; pPos[i * 3 + 2] = p.z + Math.sin(a) * 0.24; pVel[i * 3] = Math.cos(a) * sp; pVel[i * 3 + 1] = -0.04; pVel[i * 3 + 2] = Math.sin(a) * sp; pLife[i] = 2.2 + RP() * 2.4; pAge[i] = 0; pS[i] = 0.07 + RP() * 0.05; pCol[i * 3] = 0.62; pCol[i * 3 + 1] = 0.93; pCol[i * 3 + 2] = 1; }
for (let i = 0; i < NP; i++) { if (i < NT) spawnTracer(i, true); else { spawnJet(i); pAge[i] = RP() * pLife[i]; } }
function stepAir(dt, t) { const k = KEY[S.scenario], F = k && D.T[k], cano = S.scenario !== 'now', jets = S.scenario === 'cool';
  for (let i = 0; i < NP; i++) { const j = i * 3; pAge[i] += dt;
    if (i < NT) { let x = pPos[j], y = pPos[j + 1]; if (pAge[i] > pLife[i] || x > 123 || y > 9) { spawnTracer(i, RP() < 0.8); x = pPos[j]; y = pPos[j + 1]; }
      if (cano && y > 4.2 && inGap(x)) pVel[j + 1] = Math.min(1.4, pVel[j + 1] + dt * 1.6); else if (y <= 5.2 || !cano) pVel[j + 1] *= 0.9;
      if (cano && !inGap(x) && x > 0 && x < 110 && y > 5.0 && y < 5.9) { pPos[j + 1] = 5.0; pVel[j + 1] = 0; }
      pPos[j] += pVel[j] * dt; pPos[j + 1] += (pVel[j + 1] + Math.sin(t * 0.9 + i) * 0.05) * dt; pPos[j + 2] = clamp(pPos[j + 2] + (pVel[j + 2] + Math.sin(t * 0.6 + i * 1.7) * 0.08) * dt, -4.8, 4.8);
      const c = tempRGB(F && pPos[j] >= 0 && pPos[j] <= 110 && pPos[j + 1] <= 5 ? sample(F, pPos[j], pPos[j + 1]) : (k === 'noac' && pPos[j] > 110 ? 38 : 35)); pCol[j] = c[0] / 255; pCol[j + 1] = c[1] / 255; pCol[j + 2] = c[2] / 255;
      const lf = pAge[i] / pLife[i]; pA[i] = S.layers.flow ? Math.min(1, lf * 8, (1 - lf) * 5) * 0.85 : 0;
    } else { if (pAge[i] > pLife[i]) spawnJet(i); const dr = Math.exp(-dt * 1.1); pVel[j] = pVel[j] * dr + 1.6 * (1 - dr); pVel[j + 2] *= dr; pPos[j] += pVel[j] * dt; pPos[j + 1] = Math.max(0.12, pPos[j + 1] + pVel[j + 1] * dt); pPos[j + 2] += pVel[j + 2] * dt; const lf = pAge[i] / pLife[i]; pA[i] = jets && S.layers.flow ? Math.min(1, lf * 10, (1 - lf) * 2.2) * 0.9 : 0; }
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.aCol.needsUpdate = pGeo.attributes.aA.needsUpdate = true; }

/* ---------- hotspots ---------- */
const HOT = [
  { id: 'pillar', at: [PIL[6].x, 2.3, PIL[6].z], dyn: c => { const p = PIL.find(q => q.x > c + 3) || PIL[PIL.length - 1]; return [p.x, 2.3, p.z]; }, show: ['cool'], t: 'Cooling pillar', b: `One of ${UNITS.length} units. Each one supplies 1.5 m³/s of cooled, dried air through outlets at three heights, all below 2 m. Sensible cooling is 20 kW per unit, a temperature drop of about 11 K.` },
  { id: 'canopy', at: [41.5, 5.9, 0], dyn: c => [clamp(Math.ceil((c + 10) / 5) * 5, 5, 105) + 1.75, 5.9, 0], show: ['cool', 'shade'], t: 'Canopy tunnel', b: 'Arched shade at about 5 m, carried on steel ribs every 5 m. It is 70 % solid to block the sun and 30 % open, the same split used in the model.' },
  { id: 'gap', at: [59.2, 5.75, 2.2], dyn: c => [clamp(Math.ceil((c + 6) / 5) * 5, 0, 105) + 4.25, 5.75, 2.2], show: ['cool', 'shade'], t: 'Open strip', b: 'Each bay leaves a 1.5 m opening. Hot air rises and leaves here, so it is not trapped under the shade.' },
  { id: 'grille', at: [33, 0.25, 0], dyn: c => [clamp(21 + 6 * Math.ceil((c - 15) / 6), 21, 105), 0.25, 0], show: ['cool'], t: 'Floor grille', b: 'Part of the concept: cool air is also supplied at floor level between the pillars to keep the cool layer continuous.' },
  { id: 'wall', at: [53.5, 0.75, 4.9], dyn: c => [clamp(8.5 + 9 * Math.ceil((c - 3.5) / 9), 8.5, 107.5), 0.75, 4.9], show: ['cool'], t: 'Wall outlet', b: 'Low-level linear outlets on the building fronts. They supply cool air where people sit and walk next to the shops.' },
  { id: 'screen', at: [-0.9, 3.0, 2.2], show: ['cool', 'shade'], t: 'Wind screen (planned)', b: 'Patterned screens at both ends, staggered so people walk through while the hot breeze is slowed. The model assumes air entering at 0.5 m/s.' },
  { id: 'pv', at: [20, 15.8, 12], show: ['cool', 'shade'], t: 'Roof PV (planned)', b: 'Panels on the building roofs, to offset part of the electricity the cooling needs.' },
  { id: 'leaf', at: [-8.6, 4.7, 0], show: ['cool', 'shade'], t: 'Leaf canopy', b: 'Shade structures from the civil team concept. They mark the two entrances to the cooled street.' }];
const labelBox = $('#labels'), infoBox = $('.info');
HOT.forEach(h => { h.v = new THREE.Vector3(...h.at); h.el = document.createElement('button'); h.el.className = 'tag'; h.el.innerHTML = `<i></i><span>${h.t}</span>`; h.el.onclick = () => { $('h3', infoBox).textContent = h.t; $('p', infoBox).textContent = h.b; infoBox.hidden = false; }; labelBox.appendChild(h.el); });
$('.info button').onclick = () => { infoBox.hidden = true; };

/* ---------- scenario, time, view ---------- */
function setPressed(sel, attr, val) { $$(sel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === val))); }
let shadowDirty = true, hudDirty = true;
function setScenario(s) { S.scenario = s; G.now.visible = s === 'now'; G.design.visible = s !== 'now'; G.cool.visible = s === 'cool'; const n = s === 'cool' ? PEOPLE.length : s === 'shade' ? 14 : 5; bodies.count = heads.count = n; paintThermal(); for (let i = 0; i < NT; i++) spawnTracer(i, true); setPressed('[data-scen]', 'scen', s); applyLayers(); shadowDirty = hudDirty = true; drawRuler(); window.dispatchEvent(new CustomEvent('twin:scenario', { detail: s })); }
function setTime(t) { S.time = t; const eve = t === 'eve';
  if (eve) { paintSky('#0c1736', '#3a3f6e', '#f08a4b'); scene.fog.color.set('#a8736a'); scene.fog.near = 70; scene.fog.far = 520; sun.color.set('#ff9c5e'); sun.intensity = 0.55; sun.position.set(55 + 190, 62, -70); hemi.color.set('#6577b5'); hemi.groundColor.set('#3a3040'); hemi.intensity = 0.5; fillL.intensity = 0.12; renderer.toneMappingExposure = 1.15; }
  else { paintSky('#3f86d8', '#9cc6ea', '#d3e6f3'); scene.fog.color.set('#cfe3f2'); scene.fog.near = 90; scene.fog.far = 620; sun.color.set('#fff1dc'); sun.intensity = 2.3; sun.position.set(55 + 95, 150, -42); hemi.color.set('#e3ecf8'); hemi.groundColor.set('#dccbae'); hemi.intensity = 0.95; fillL.intensity = 0.6; renderer.toneMappingExposure = 0.95; }
  sun.target.position.set(55, 0, 0); sun.target.updateMatrixWorld();
  EM.win.forEach(m => m.emissiveIntensity = eve ? 1.25 : 0); EM.led.forEach(m => m.emissiveIntensity = eve ? 2.6 : 0.15); EM.bulb.forEach(m => m.emissiveIntensity = eve ? 3 : 0.25); unitGlow.emissiveIntensity = eve ? 2.4 : 0.9; bandM.emissiveIntensity = eve ? 1.5 : 0.55;
  lamps.forEach(l => { l.intensity = eve ? 1.5 : 0; l.visible = eve; }); pMat.blending = eve ? THREE.AdditiveBlending : THREE.NormalBlending;
  const es = new THREE.Scene(); es.add(dome.clone()); if (envRT) envRT.dispose(); envRT = pmrem.fromScene(es, 0.03, 1, 2400); scene.environment = envRT.texture; MATS.forEach(m => m.envMapIntensity = eve ? 0.5 : 0.32);
  setPressed('[data-time]', 'time', t); shadowDirty = true; }
function applyLayers() { const has = !!KEY[S.scenario]; floorL.visible = has && S.layers.floor; sliceL.visible = has && S.layers.slice; $('.legend').hidden = !(floorL.visible || sliceL.visible || S.layers.flow); $$('[data-layer]').forEach(b => { b.setAttribute('aria-pressed', String(S.layers[b.dataset.layer])); if (b.dataset.layer === 'floor' || b.dataset.layer === 'slice') b.disabled = !has; }); labelBox.style.display = S.layers.labels ? '' : 'none'; }
function setView(v) { S.view = v; S.tour = false; setPressed('[data-view]', 'view', v); const cut = v === 'cut'; G.left.visible = !cut; woLeft.visible = pvLeft.visible = !cut;
  canopyM.opacity = v === 'walk' ? 1 : 0.3; const wide = stage.clientWidth > stage.clientHeight;
  if (v === 'air') Object.assign(S.orbit, { az: -2.93, el: 0.6, dist: wide ? 112 : 150, x: 46, ty: 2.5 }); if (cut) { Object.assign(S.orbit, { az: -Math.PI / 2, el: 0.07, dist: wide ? 40 : 30, x: clamp(S.walk.x, 16, 94), ty: 4.2 }); S.layers.slice = true; applyLayers(); }
  camera.fov = v === 'walk' ? 62 : 40; camera.updateProjectionMatrix(); stage.dataset.view = v; $('.fwd').hidden = v !== 'walk' || !TOUCH; $('.zoom').hidden = v === 'walk'; shadowDirty = hudDirty = true; drawRuler(); }
const curX = () => S.view === 'walk' ? S.walk.x : S.orbit.x;
function setX(x) { if (S.view === 'walk') { S.walk.x = clamp(x, -12, 122); const w = S.walk; if (w.x > -4.4 && w.x < -3) w.z = Math.max(w.z, 1.9); if (w.x > -1.7 && w.x < 0) w.z = Math.min(w.z, -1.9); if (w.x > 110 && w.x < 111.6) w.z = Math.max(w.z, 1.9); if (w.x > 112.8 && w.x < 114.4) w.z = Math.min(w.z, -1.9); } else S.orbit.x = clamp(x, 0, 110); hudDirty = true; }

/* ---------- HUD: sensor card and ruler ---------- */
const E = { x: $('#sx'), zone: $('#szone'), t: $('#st'), rh: $('#srh'), hi: $('#shi'), d: $('#sd'), note: $('#snote'), chip: $('#schip') };
function reading(x) { const k = KEY[S.scenario]; if (!k || x < 0 || x > 110) return { t: 35, rh: 65, model: false }; return { t: prof(D.prof[k], x), rh: prof(D.rh15[k], x), model: true }; }
function updateHUD() { const x = curX(), r = reading(x), inside = x >= 0 && x <= 110; E.x.textContent = inside ? x.toFixed(0) + ' m' : x < 0 ? 'Outside' : 'Beyond';
  E.zone.textContent = !inside ? (x < 0 ? 'before the entrance' : 'past the exit') : S.scenario === 'cool' ? (x < 10 ? 'entrance, air still hot' : x < 24 ? 'cool-down zone' : 'comfort zone') : 'from the entrance';
  E.t.textContent = r.t.toFixed(1); E.rh.textContent = r.rh.toFixed(0); E.hi.textContent = heatIndex(r.t, r.rh).toFixed(0); const d = r.t - 35; E.d.textContent = (d > 0.05 ? '+' : d < -0.05 ? '−' : '') + Math.abs(d).toFixed(1); E.chip.style.background = css(tempRGB(r.t));
  E.note.textContent = S.scenario === 'now' ? 'Design evening air. The open street has no model run.' : !inside ? 'Incoming design air, outside the modelled street.' : S.scenario === 'shade' ? 'Model result, canopy only.' : 'Model result, canopy and 14 units.'; }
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
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, TOUCH ? 1.5 : 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); sizeRuler(); }
const _p = new THREE.Vector3(); let prevX = 1e9;
function moveWalk(dt) { const w = S.walk; let f = 0, s = 0; if (keys.w || keys.arrowup || fwdHeld) f += 1; if (keys.s || keys.arrowdown) f -= 1; if (keys.d || keys.arrowright) s += 1; if (keys.a || keys.arrowleft) s -= 1;
  if (S.tour) { w.x += 3.4 * dt; const x = w.x; const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; w.z = x < -3.6 ? lerp(0.5, 3.0, sm((x + 11) / 6.6)) : x < -0.9 ? lerp(3.0, -2.9, sm((x + 3.6) / 2.7)) : x < 7 ? lerp(-2.9, -0.2 + 0.7 * Math.sin(7 / 9), sm((x + 0.9) / 7.9)) : -0.2 + 0.7 * Math.sin(x / 9); w.yaw = lerp(w.yaw, x < -3.6 ? 0.25 : x < -0.9 ? -0.9 : x < 7 ? 0.35 : 0.3 * Math.sin(x / 13), 0.05); w.pitch = lerp(w.pitch, 0.04 + 0.08 * Math.sin(x / 21), 0.04); if (w.x > 109.5) { S.tour = false; setView('air'); } hudDirty = true; return; }
  if (!f && !s) return; const sp = (keys.shift ? 9 : 4.2) * dt, cx = Math.cos(w.yaw), cz = Math.sin(w.yaw); let nx = w.x + (cx * f - cz * s) * sp, nz = w.z + (cz * f + cx * s) * sp;
  nz = clamp(nz, -3.5, 3.5); nx = clamp(nx, -12, 122);
  if (S.scenario !== 'now') SCREENS.forEach(([sx, z0, z1]) => { if ((w.x - sx) * (nx - sx) <= 0 && nz > z0 - 0.3 && nz < z1 + 0.3) nx = w.x; });
  if (S.scenario === 'cool') PIL.forEach(p => { const dx = nx - p.x, dz = nz - p.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 0) { nx = p.x + dx / d * 0.75; nz = p.z + dz / d * 0.75; } });
  w.x = nx; w.z = nz; hudDirty = true; }
function placeCamera() { if (S.view === 'walk') { const w = S.walk, cp = Math.cos(w.pitch); camera.position.set(w.x, 1.65, w.z); camera.lookAt(w.x + Math.cos(w.yaw) * cp, 1.65 + Math.sin(w.pitch), w.z + Math.sin(w.yaw) * cp); } else { const o = S.orbit, ce = Math.cos(o.el); camera.position.set(o.x + o.dist * ce * Math.cos(o.az), o.ty + o.dist * Math.sin(o.el), o.dist * ce * Math.sin(o.az)); camera.lookAt(o.x, o.ty, 0); } }
function placeLabels() { if (!S.layers.labels) return; const w = stage.clientWidth, h = stage.clientHeight, walk = S.view === 'walk', cx = walk ? S.walk.x : S.orbit.x - (S.view === 'cut' ? 9 : 14); HOT.forEach(o => { let vis = o.show.includes(S.scenario); if (o.dyn) o.v.set(...o.dyn(cx)); if (vis) { _p.copy(o.v).project(camera); const d = camera.position.distanceTo(o.v); vis = _p.z < 1 && Math.abs(_p.x) < 0.96 && _p.y > -0.72 && _p.y < 0.8 && (!walk || d < 34) && !(S.view === 'cut' && o.v.z < -3); if (vis) o.el.style.transform = `translate(${((_p.x + 1) / 2 * w).toFixed(1)}px,${((1 - _p.y) / 2 * h).toFixed(1)}px)`; } o.el.style.display = vis ? '' : 'none'; }); }
function frame(dt, t) { moveWalk(dt); placeCamera(); stepAir(dt, t); pMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; } renderer.render(scene, camera); placeLabels();
  const x = curX(); if (hudDirty || Math.abs(x - prevX) > 0.04) { updateHUD(); drawRuler(); prevX = x; hudDirty = false; } if (!S.tour) $('#tour').setAttribute('aria-pressed', 'false'); }
let onScreen = true, last = 0, T = 0; new IntersectionObserver(es => { onScreen = es[0].isIntersecting; }, { threshold: 0.02 }).observe(stage);
function loop(now) { requestAnimationFrame(loop); if (!onScreen || document.hidden) { last = now; return; } const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; T += dt; frame(dt, T); }

function start() { setTime('day'); setScenario('cool'); setView('walk'); resize(); addEventListener('resize', resize); new ResizeObserver(resize).observe(stage);
  for (let i = 0; i < 240; i++) stepAir(0.05, i * 0.05); frame(0.016, 0); $('.loading').hidden = true; if (TOUCH) $('.hint span').textContent = 'Drag to look around. Hold the arrow to walk, or drag the ruler to jump along the street.';
  window.TWIN = { S, setScenario, setTime, setView, setX, applyLayers, render: (n) => { for (let i = 0; i < (n || 1); i++) { T += 0.05; frame(0.05, T); } }, ready: true };
  if (!STILL) requestAnimationFrame(loop); }
start();
}
(document.fonts && document.fonts.load ? Promise.race([Promise.all([document.fonts.load('600 16px "Chakra Petch"'), document.fonts.load('700 16px "Chakra Petch"'), document.fonts.load('500 16px "Chakra Petch"')]), new Promise(r => setTimeout(r, 1800))]) : Promise.resolve()).then(main, main);
})();
