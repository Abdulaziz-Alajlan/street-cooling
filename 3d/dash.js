/* Dashboards: numbers, line charts, field map, cooling load */
(function () {
'use strict';
const { D, M, UNITS, tempRGB, rhRGB, css, sample, clamp, $, $$ } = window.CS;
const fill = (k, v) => $$(`[data-m="${k}"]`).forEach(e => { e.textContent = v; });
const QT = M.q_sens + M.q_lat;
fill('trange', `${M.t20_min.toFixed(1)}–${M.t20_max.toFixed(1)}`); fill('qt', QT.toFixed(0)); fill('qs', M.q_sens.toFixed(0)); fill('ql', M.q_lat.toFixed(0)); fill('cond', M.cond.toFixed(0)); fill('units', UNITS.join(', '));

/* ---------- line chart with legend toggles and a hover read-out ---------- */
function lineChart(host, o) {
  const ctl = $('.ctl', host), plot = $('.plot', host), tip = document.createElement('div'); tip.className = 'tip'; const off = new Set(); let geom = null;
  o.order.forEach(k => { const s = o.series[k], b = document.createElement('button'); b.className = 'lg' + (s.d ? ' dash' : ''); b.style.setProperty('--c', s.c); b.setAttribute('aria-pressed', 'true'); b.innerHTML = `<i></i>${s.n}`; b.onclick = () => { off.has(k) ? off.delete(k) : off.add(k); b.setAttribute('aria-pressed', String(!off.has(k))); draw(); }; ctl.appendChild(b); });
  function draw() {
    const W = plot.clientWidth; if (!W) return; const H = Math.round(clamp(W * 0.42, 240, 390)), m = { l: 50, r: 16, t: 14, b: 44 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    const X = x => m.l + (x - o.x0) / (o.x1 - o.x0) * pw, Y = y => m.t + (1 - (y - o.y0) / (o.y1 - o.y0)) * ph; geom = { m, pw, ph, X, Y, W };
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}">`;
    if (o.band) s += `<rect x="${m.l}" y="${Y(o.band[1])}" width="${pw}" height="${Y(o.band[0]) - Y(o.band[1])}" class="band"/>`;
    o.yt.forEach(t => { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${m.l - 8}" y="${Y(t) + 4}" class="ax" text-anchor="end">${t}</text>`; });
    for (let t = o.x0; t <= o.x1; t += 10) if (W > 560 || t % 20 === 0) s += `<text x="${X(t)}" y="${m.t + ph + 18}" class="ax" text-anchor="middle">${t}</text>`;
    s += `<text x="${m.l + pw / 2}" y="${H - 5}" class="axl" text-anchor="middle">Distance from the street entrance (m)</text><text class="axl" text-anchor="middle" transform="translate(13 ${m.t + ph / 2}) rotate(-90)">${o.yl}</text>`;
    if (o.vline != null) s += `<line x1="${X(o.vline)}" x2="${X(o.vline)}" y1="${m.t}" y2="${m.t + ph}" class="vl"/><text x="${X(o.vline) + 6}" y="${m.t + 12}" class="ax">${o.vline} m</text>`;
    if (o.pips) o.pips.forEach(u => { s += `<path d="M${X(u) - 4} ${m.t + ph}l4 -8l4 8z" class="pip"/>`; });
    o.order.forEach(k => { if (off.has(k)) return; const d = o.series[k]; let p = ''; d.y.forEach((v, i) => { p += (i ? 'L' : 'M') + X(o.xs[i]).toFixed(1) + ' ' + Y(clamp(v, o.y0, o.y1)).toFixed(1); }); s += `<path d="${p}" fill="none" stroke="${d.c}" stroke-width="${d.w}"${d.d ? ` stroke-dasharray="${d.d}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`; });
    s += `<g class="hov" style="display:none"><line y1="${m.t}" y2="${m.t + ph}" class="cross"/>${o.order.map(k => `<circle r="4.5" fill="${o.series[k].c}" stroke="#06111c" stroke-width="2" data-k="${k}"/>`).join('')}</g><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="transparent" class="hit"/></svg>`;
    plot.innerHTML = s; plot.appendChild(tip); const hit = $('.hit', plot), hov = $('.hov', plot);
    const move = e => { const r = plot.getBoundingClientRect(), sx = (e.clientX - r.left), i = clamp(Math.round((sx - m.l) / pw * (o.xs.length - 1)), 0, o.xs.length - 1), x = X(o.xs[i]); hov.style.display = ''; $('line', hov).setAttribute('x1', x); $('line', hov).setAttribute('x2', x);
      let h = `<b>${o.xs[i]} m from the entrance</b>`; $$('circle', hov).forEach(c => { const k = c.dataset.k, on = !off.has(k); c.style.display = on ? '' : 'none'; if (on) { const v = o.series[k].y[i]; c.setAttribute('cx', x); c.setAttribute('cy', Y(clamp(v, o.y0, o.y1))); h += `<div><i style="background:${o.series[k].c}"></i><span>${o.series[k].n}</span><em>${v.toFixed(1)} ${o.unit}</em></div>`; } });
      tip.innerHTML = h; tip.style.display = 'block'; const tw = tip.offsetWidth; tip.style.left = clamp(x + 14 + tw > W ? x - tw - 14 : x + 14, 0, W - tw) + 'px'; tip.style.top = m.t + 6 + 'px'; };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', () => { hov.style.display = 'none'; tip.style.display = 'none'; });
  }
  draw(); return draw;
}
const redraw = [];
redraw.push(lineChart($('#figProfile'), { label: 'Air temperature at 1.5 m height along the street for four model runs', xs: D.px, x0: 0, x1: 110, y0: 10, y1: 40, yt: [10, 15, 20, 25, 30, 35, 40], yl: 'Air temperature (°C)', unit: '°C', band: [26, 27], vline: 20, pips: UNITS, order: ['noac', 'nomix', 'seven', 'final'],
  series: { final: { n: '14 × 20 kW units (design)', c: '#1fa9c4', w: 3.4, y: D.prof.final }, seven: { n: '7 towers, same total power', c: '#c48a26', w: 2, y: D.prof.seven }, nomix: { n: '14 units, no turbulent mixing', c: '#8f70e6', w: 2, y: D.prof.nomix }, noac: { n: 'Shade only', c: '#9aa7b2', w: 2, d: '6 5', y: D.prof.noac } } }));
redraw.push(lineChart($('#figRH'), { label: 'Water content of the air along the street', xs: D.px, x0: 0, x1: 110, y0: 8, y1: 26, yt: [10, 15, 20, 25], yl: 'Water in the air (g/kg)', unit: 'g/kg', pips: UNITS, order: ['shade', 'head', 'zone'],
  series: { zone: { n: 'Design, mean of the lowest 2 m', c: '#1fa9c4', w: 3.4, y: D.wzone.final }, head: { n: 'Design, at head height (1.5 m)', c: '#c48a26', w: 2, y: D.w15.final }, shade: { n: 'Shade only, mean of the lowest 2 m', c: '#9aa7b2', w: 2, d: '6 5', y: D.wzone.noac } } }));

/* ---------- field map (side view) ---------- */
(function () {
  const host = $('#figField'), plot = $('.plot', host), cv = document.createElement('canvas'), tip = document.createElement('div'), small = document.createElement('canvas'); tip.className = 'tip'; plot.append(cv, tip);
  const st = { q: 'T', k: 'final' }; let geom = null;
  function draw() { const W = plot.clientWidth; if (!W) return; const H = Math.round(clamp(W * 0.3, 210, 340)), dpr = Math.min(2, devicePixelRatio || 1), m = { l: 44, r: 70, t: 10, b: 44 }, pw = W - m.l - m.r, ph = H - m.t - m.b, g = cv.getContext('2d');
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px'; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); geom = { m, pw, ph, W, H };
    const F = D[st.q][st.k], nx = D.x.length, nz = D.z.length, col = st.q === 'T' ? tempRGB : rhRGB; small.width = nx; small.height = nz; const sg = small.getContext('2d'), im = sg.createImageData(nx, nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const c = col(F[nz - 1 - j][i]); im.data.set([c[0], c[1], c[2], 255], (j * nx + i) * 4); } sg.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, m.l, m.t, pw, ph);
    const X = x => m.l + x / 110 * pw, Y = z => m.t + (1 - z / 5) * ph;
    g.setLineDash([7, 5]); g.strokeStyle = st.q === 'T' ? 'rgba(255,255,255,.9)' : 'rgba(6,17,28,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(m.l, Y(2)); g.lineTo(m.l + pw, Y(2)); g.stroke(); g.setLineDash([]);
    if (st.k === 'final') { g.fillStyle = '#f4f6fa'; g.strokeStyle = '#06111c'; g.lineWidth = 1; UNITS.forEach(u => { g.fillRect(X(u) - 2, Y(2), 4, Y(0) - Y(2)); g.strokeRect(X(u) - 2, Y(2), 4, Y(0) - Y(2)); }); }
    g.strokeStyle = '#2c516f'; g.lineWidth = 1; g.strokeRect(m.l + 0.5, m.t + 0.5, pw, ph);
    g.font = '500 12.5px "Chakra Petch",sans-serif'; g.fillStyle = '#8aa3b6'; g.textAlign = 'center'; g.textBaseline = 'top'; for (let t = 0; t <= 110; t += 10) if (W > 560 || t % 20 === 0) g.fillText(t, X(t), m.t + ph + 7);
    g.textAlign = 'right'; g.textBaseline = 'middle'; for (let z = 0; z <= 5; z++) g.fillText(z, m.l - 8, Y(z));
    g.fillStyle = '#a9bccb'; g.font = '500 13px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Distance from the street entrance (m)', m.l + pw / 2, H - 6); g.save(); g.translate(13, m.t + ph / 2); g.rotate(-Math.PI / 2); g.fillText('Height (m)', 0, 0); g.restore();
    const lo = st.q === 'T' ? 22 : 40, hi = st.q === 'T' ? 38 : 75, bx = W - m.r + 16; for (let y = 0; y < ph; y++) { g.fillStyle = css(col(hi - (hi - lo) * y / ph)); g.fillRect(bx, m.t + y, 14, 1.5); } g.strokeRect(bx + 0.5, m.t + 0.5, 14, ph);
    g.fillStyle = '#8aa3b6'; g.font = '500 12.5px "Chakra Petch",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; (st.q === 'T' ? [22, 26, 30, 34, 38] : [40, 50, 60, 70]).forEach(v => g.fillText(v, bx + 19, m.t + (hi - v) / (hi - lo) * ph)); g.textBaseline = 'top'; g.textAlign = 'center'; g.fillText(st.q === 'T' ? '°C' : '%', bx + 7, m.t + ph + 7);
    if (W > 560) { g.font = '600 13px "Chakra Petch",sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; const lab = (t, x, z) => { const w = g.measureText(t).width + 14; g.fillStyle = 'rgba(6,17,28,.72)'; g.fillRect(X(x), Y(z) - 11, w, 22); g.fillStyle = '#e9f2f8'; g.fillText(t, X(x) + 7, Y(z)); }; lab('People zone, below 2 m', 44, 1.0); lab(st.k === 'final' ? 'Uncooled air passes above' : 'Shade only: the whole street warms', 44, 3.9); } }
  const move = e => { const r = cv.getBoundingClientRect(), { m, pw, ph, W } = geom, sx = e.clientX - r.left, sy = e.clientY - r.top; if (sx < m.l || sx > m.l + pw || sy < m.t || sy > m.t + ph) { tip.style.display = 'none'; return; } const x = (sx - m.l) / pw * 110, z = (1 - (sy - m.t) / ph) * 5, t = sample(D.T[st.k], x, z), h = sample(D.RH[st.k], x, z);
    tip.innerHTML = `<b>${x.toFixed(0)} m along, ${z.toFixed(1)} m high</b><div><i style="background:${css(tempRGB(t))}"></i><span>Air temperature</span><em>${t.toFixed(1)} °C</em></div><div><i style="background:${css(rhRGB(h))}"></i><span>Relative humidity</span><em>${h.toFixed(0)} %</em></div>`; tip.style.display = 'block'; const tw = tip.offsetWidth; tip.style.left = clamp(sx + 14 + tw > W ? sx - tw - 14 : sx + 14, 0, W - tw) + 'px'; tip.style.top = clamp(sy - 30, 0, 1e4) + 'px'; };
  cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', move); cv.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  const sync = () => { $$('[data-q]', host).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === st.q))); $$('[data-k]', host).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === st.k))); draw(); };
  $$('[data-q]', host).forEach(b => b.onclick = () => { st.q = b.dataset.q; sync(); }); $$('[data-k]', host).forEach(b => b.onclick = () => { st.k = b.dataset.k; sync(); });
  addEventListener('twin:scenario', e => { if (e.detail === 'cool') st.k = 'final'; else if (e.detail === 'shade') st.k = 'noac'; else return; sync(); });
  draw(); redraw.push(draw);
})();

/* ---------- cooling load ---------- */
{ const rows = [['Moisture removal', M.q_lat, 1], ['Incoming hot air', M.q_air], ['Ground', M.q_ground], ['Canopy', M.q_roof], ['People', M.q_people]];
  $('#bars').innerHTML = rows.map(r => `<div class="r${r[2] ? ' m' : ''}"><span>${r[0]}</span><div class="t"><i style="width:${(r[1] / M.q_lat * 100).toFixed(1)}%"></i></div><b>${r[1].toFixed(0)} kW</b></div>`).join('');
  const sp = $('#split'); sp.setAttribute('aria-label', `Latent ${M.q_lat.toFixed(0)} kW, sensible ${M.q_sens.toFixed(0)} kW`); sp.innerHTML = `<div class="l" style="flex:${M.q_lat}">Latent ${M.q_lat.toFixed(0)} kW · ${(M.q_lat / QT * 100).toFixed(0)} %</div><div class="s" style="flex:${M.q_sens}">Sensible ${M.q_sens.toFixed(0)} kW</div>`; }

let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => redraw.forEach(f => f()), 120); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => redraw.forEach(f => f()));
/* highlight the section in view */
const links = $$('.bar nav a'); new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.setAttribute('aria-current', String(a.getAttribute('href') === '#' + e.target.id))); }), { rootMargin: '-45% 0px -50% 0px' }).observe($('#street')), $$('main section').forEach(s => new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.setAttribute('aria-current', String(a.getAttribute('href') === '#' + e.target.id))); }), { rootMargin: '-45% 0px -50% 0px' }).observe(s));
})();
