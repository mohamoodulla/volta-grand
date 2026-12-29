import gsap from 'gsap';

/* The wordmark is a window: ink covers the screen, the letters are cut out of it and
   the first photo shows through. Loading opens the letters from left to right, then
   the camera flies through the stem of the T. */
export function createLoader(root, still) {
  const [red, ink] = root.querySelectorAll('canvas'), a = red.getContext('2d'), b = ink.getContext('2d'), num = root.querySelector('b');
  const S = { p: 0, z: 0 }, WORD = 'VOLTA', TAN = Math.tan(13 * Math.PI / 180);
  let W, H, D, fs, x0, base, cap, w, px, py, stem, ready = false;

  function size() {
    W = innerWidth; H = innerHeight; D = Math.min(devicePixelRatio, 2);
    for (const c of [red, ink]) { c.width = W * D; c.height = H * D; }
    b.font = '100px "Volta Display"';
    fs = 100 * W * (W < 900 ? .9 : .84) / b.measureText(WORD).width; b.font = `${fs}px "Volta Display"`;
    const m = b.measureText(WORD); w = m.width; cap = m.actualBoundingBoxAscent; x0 = (W - w) / 2; base = H / 2 + cap / 2;
    // find the middle of the T stem by looking at one row of pixels, half way up the letters
    const probe = document.createElement('canvas'); probe.width = Math.ceil(W); probe.height = 1;
    const c = probe.getContext('2d'); c.font = b.font; c.fillText(WORD, x0, cap / 2);
    const row = c.getImageData(0, 0, probe.width, 1).data, from = Math.round(x0 + b.measureText('VOL').width); let s = from;
    while (s < probe.width - 1 && row[s * 4 + 3] < 128) s++; let e = s; while (e < probe.width - 1 && row[e * 4 + 3] >= 128) e++;
    px = (s + e) / 2; py = H / 2; stem = Math.max(4, e - s);
  }
  const cam = (c, z, pan = z) => { // zoom around the stem while it drifts to the middle of the screen
    const k = Math.min(1, Math.max(0, z)), s = Math.exp(k * Math.log((W + H * .5) / stem * 1.5)), t = Math.min(1, Math.max(0, pan) * 1.6), m = t * t * (3 - 2 * t);
    c.setTransform(D * s, 0, 0, D * s, D * (px + (W / 2 - px) * m - px * s), D * (H / 2 - py * s));
  };
  const word = (c, z, pan) => { c.font = `${fs}px "Volta Display"`; cam(c, z, pan); c.fillText(WORD, x0, base); c.setTransform(D, 0, 0, D, 0, 0); };
  const slab = (c, l, r) => { const t = base - cap - 60, q = base + 60, o = (q - t) * TAN / 2; c.beginPath(); c.moveTo(l + o, t); c.lineTo(r + o, t); c.lineTo(r - o, q); c.lineTo(l - o, q); c.closePath(); };

  function draw() {
    if (!ready) return;
    const edge = x0 - 40 + (w + 80) * S.p;
    b.setTransform(D, 0, 0, D, 0, 0); b.globalCompositeOperation = 'source-over'; b.fillStyle = '#121112'; b.clearRect(0, 0, W, H); b.fillRect(0, 0, W, H);
    b.save(); if (S.p < 1) { slab(b, -W, edge); b.clip(); } b.globalCompositeOperation = 'destination-out'; word(b, S.z); b.restore();
    if (S.p < 1) {
      b.save(); slab(b, edge, W * 2); b.clip(); b.fillStyle = '#232122'; word(b, 0); b.restore();
      b.save(); const o = cap * TAN / 2, e = 26; b.strokeStyle = '#ea1f27'; b.lineWidth = 2; b.beginPath(); b.moveTo(edge + o + e * TAN, base - cap - e); b.lineTo(edge - o - e * TAN, base + e); b.stroke(); b.restore();
    }
    // a red layer trails the ink through the letter
    red.style.visibility = S.z > 0 ? 'visible' : 'hidden';
    if (S.z > 0) { a.setTransform(D, 0, 0, D, 0, 0); a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, W, H); a.fillStyle = '#ce171e'; a.fillRect(0, 0, W, H); a.globalCompositeOperation = 'destination-out'; word(a, S.z - .11, S.z); }
    num.textContent = Math.round(S.p * 100);
  }
  const onSize = () => { size(); draw(); };
  return {
    start() { size(); ready = true; addEventListener('resize', onSize); gsap.ticker.add(draw); draw(); },
    to(p, d = .55) { return new Promise(r => still ? r() : gsap.to(S, { p, duration: d, ease: 'power2.inOut', onComplete: r })); },
    fly() { return gsap.timeline().to(root.querySelector('.ld-row'), { opacity: 0, y: 24, duration: .35, ease: 'power2.in' }, 0).to(S, { z: 1.13, duration: 1.75, ease: 'power2.inOut' }, .1); },
    remove() { gsap.ticker.remove(draw); removeEventListener('resize', onSize); root.remove(); }
  };
}
