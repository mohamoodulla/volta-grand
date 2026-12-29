/* A wall of LEDs that is the start gantry, the clock and the scoreboard at once.
   Five slanted panels fill with red, go dark together, and then count your time. */
export function createWall(canvas, still) {
  const g = canvas.getContext('2d'), t = document.createElement('canvas'), tx = t.getContext('2d', { willReadFrequently: true }), off = document.createElement('canvas');
  let W = 0, H = 0, D = 1, cell = 12, C = 0, R = 0, b, white, sprites, mask, maskKey = '';
  const st = { mode: 'idle', at: 0, lit: [0, 0, 0, 0, 0], time: 0, mx: -99, my: -99, hot: 0 };

  const sprite = (inner, outer) => { const c = document.createElement('canvas'), n = c.width = c.height = Math.ceil(cell * D * 2), x = c.getContext('2d'), h = n / 2; const gl = x.createRadialGradient(h, h, 0, h, h, h); gl.addColorStop(0, outer + '55'); gl.addColorStop(1, outer + '00'); x.fillStyle = gl; x.fillRect(0, 0, n, n); x.fillStyle = inner; x.beginPath(); x.arc(h, h, cell * D * .37, 0, 7); x.fill(); return c; };
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width) return;
    W = r.width; H = r.height; D = Math.min(devicePixelRatio, 2); cell = W < 900 ? Math.max(5.5, W / 62) : Math.max(9, W / 138); C = Math.ceil(W / cell); R = Math.floor(H / cell);
    canvas.width = off.width = W * D; canvas.height = off.height = H * D; t.width = C; t.height = R; b = new Float32Array(C * R); white = new Float32Array(C * R); mask = null; maskKey = '';
    sprites = [sprite('#f0212a', '#ff2a30'), sprite('#ffffff', '#ffd9d5')];
    const x = off.getContext('2d'); x.scale(D, D); x.fillStyle = '#211f20'; for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { x.beginPath(); x.arc((i + .5) * cell, oy() + (j + .5) * cell, cell * .3, 0, 7); x.fill(); }
  }
  const oy = () => (H - R * cell) / 2;
  function text(s) {
    if (s === maskKey) return mask; maskKey = s; if (!s) return mask = null;
    tx.clearRect(0, 0, C, R); tx.fillStyle = '#fff'; tx.font = '100px "Volta Display"'; const shape = s.replace(/\d/g, '0'), m = tx.measureText(shape), k = Math.min(C * (W < 900 ? .9 : .8) / m.width, R * .62 / m.actualBoundingBoxAscent);
    tx.font = `${100 * k}px "Volta Display"`; const cap = m.actualBoundingBoxAscent * k; let x = (C - m.width * k) / 2; const y = R / 2 + cap / 2;
    // digits sit in fixed slots so the clock does not jitter
    for (const ch of s) { const slot = tx.measureText(/\d/.test(ch) ? '0' : ch).width; tx.fillText(ch, x + (slot - tx.measureText(ch).width) / 2, y); x += slot; }
    const d = tx.getImageData(0, 0, C, R).data; mask = new Float32Array(C * R); for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] / 255; return mask;
  }
  function frame(now, dt) {
    if (!b) return; const { mode } = st, el = (now - st.at) / 1000;
    const label = mode === 'idle' ? 'PRESS' : mode === 'jump' ? 'JUMP' : mode === 'go' ? Math.min(9.999, el).toFixed(3) : mode === 'done' ? st.time.toFixed(3) : '', m = text(label);
    st.hot += ((st.mx > -50 ? 1 : 0) - st.hot) * Math.min(1, dt * 6);
    const up = still ? 1 : 1 - Math.exp(-dt * 26), dn = mode === 'go' || still ? 1 : 1 - Math.exp(-dt * 9), pw = C / 5, mid = R / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(off, 0, 0); g.setTransform(D, 0, 0, D, 0, 0);
    if (mode === 'arm') st.lit.forEach((s, k) => { if (!s) return; const a = Math.min(1, (now - s) / 260), x = (k + .5) * pw * cell, r = pw * cell, q = g.createRadialGradient(x, H / 2, 0, x, H / 2, r); q.addColorStop(0, `rgba(206,23,30,${.34 * a})`); q.addColorStop(1, 'rgba(206,23,30,0)'); g.fillStyle = q; g.fillRect(x - r, 0, r * 2, H); });
    for (let j = 0, n = 0; j < R; j++) for (let i = 0; i < C; i++, n++) {
      const u = i + (j - mid) * .23, k = Math.min(4, Math.max(0, Math.floor(u / pw))), inP = u - k * pw, gap = (k > 0 && inP < 1.2) || (k < 4 && inP > pw - 1.2), v = m ? m[n] : 0; let r = 0;
      if (mode === 'arm') { const s = st.lit[k]; if (s && !gap) { const q = (now - s) / 1000, d = Math.abs(j - mid) / mid; if (still || d < q * 5) r = 1 - d * .45 + Math.max(0, .5 - q) * .6; } }
      else if (mode === 'idle') r = gap || still ? 0 : .1 + .16 * Math.max(0, Math.sin(u * .09 - now * .0016)) ** 3;
      else if (mode === 'jump') r = (Math.floor(el * 5) % 2 || el > 1.2) ? .08 : .3;
      else if (mode === 'done' && !still) { const q = el * C * 1.5 - u; r = q > 0 && q < 26 ? (1 - q / 26) * .9 : 0; }
      if (st.hot > .02 && mode !== 'go' && mode !== 'arm') { const dx = i - st.mx, dy = j - st.my, q = dx * dx + dy * dy; if (q < 260) r += (1 - q / 260) * .55 * st.hot; }
      const red = mode === 'jump', tgt = Math.min(1, Math.max(r * (red ? 1 : 1 - v), v)); b[n] += (tgt - b[n]) * (tgt > b[n] ? up : dn); white[n] = red ? 0 : v > .25 ? 1 : 0;
      const a = b[n]; if (a > .04) { g.globalAlpha = a; g.drawImage(sprites[white[n]], (i - .5) * cell, oy() + (j - .5) * cell, cell * 2, cell * 2); }
    }
    g.globalAlpha = 1;
  }
  const set = (mode, time = 0) => { st.mode = mode; st.at = performance.now(); st.time = time; if (mode !== 'arm') st.lit.fill(0); if (mode === 'go' && b) b.fill(0); };
  return { resize, frame, set, light(k) { st.lit[k] = performance.now(); }, point(x, y) { st.mx = x / cell; st.my = (y - oy()) / cell; }, leave() { st.mx = -99; } };
}
