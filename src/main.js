import gsap from 'gsap';
import Lenis from 'lenis';
import circuits from './circuits.js';
import { createStage } from './stage.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, seg = (p, a, b) => clamp((p - a) / (b - a));
const RM = matchMedia('(prefers-reduced-motion:reduce)').matches, FINE = matchMedia('(hover:hover) and (pointer:fine)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;
history.scrollRestoration = 'manual';

/* ---------- content built from data ---------- */
$('.big').innerHTML = $('.big').textContent.split(/\s+/).filter(Boolean).map(w => /^\*.*\*$/.test(w) ? `<span class="r">${w.slice(1, -1)}</span>` : `<span>${w}</span>`).join(' ');
const ROWS = [['jp-1962', 'Suzuka', 'Japan', '09-11 Apr', 'aerial'], ['mc-1929', 'Monaco', 'Monte Carlo', '04-06 Jun', 'hero'], ['gb-1948', 'Silverstone', 'Great Britain', '02-04 Jul', 'dawn'], ['be-1925', 'Spa', 'Belgium', '23-25 Jul', 'rain'], ['it-1922', 'Monza', 'Italy', '03-05 Sep', 'brake'], ['sg-2008', 'Marina Bay', 'Singapore', '08-10 Oct', 'helmet'], ['br-1940', 'Interlagos', 'Brazil', '05-07 Nov', 'pit'], ['us-2023', 'Las Vegas', 'Nevada', '18-20 Nov', 'night']];
$('.rows').innerHTML = ROWS.map(([id, n, c, d, im]) => `<li><a href="#season" data-id="${id}" data-im="${im}"><span>${d}</span><b>${n}</b><span>${c}</span><span>${(circuits[id].len / 1000).toFixed(3)} km</span></a></li>`).join('');
const flag = '<svg viewBox="0 0 26 22"><path d="M7 0h6l-1 5.5H6zM19 0h6l-1 5.5h-6zM12 5.5h6L17 11h-6zM5 11h6l-1 5.5H4zM17 11h6l-1 5.5h-6zM10 16.5h6L15 22H9z"/></svg>';
$('.marquee div').innerHTML = `<span>LIGHTS OUT</span>${flag}`.repeat(8);
const pathOf = p => 'M' + p.map(([a, b]) => `${(a * 100).toFixed(2)} ${(b * 100).toFixed(2)}`).join('L') + 'Z';
{ // footer map: every circuit drawn over the others, Monaco in red
  const all = Object.values(circuits); $('.f-map').innerHTML = all.map((c, i) => `<path d="${pathOf(c.p)}" transform="rotate(${i * 47} 50 50) translate(${(i % 4) * 16 - 24} ${(i % 3) * 13 - 13}) scale(${1 + i % 3 * .25})"/>`).join('') + `<path class="hot" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" d="${pathOf(circuits['mc-1929'].p)}"/>`;
}
$$('.menu li').forEach((l, i) => l.style.setProperty('--i', i));

/* ---------- smooth scroll ---------- */
const lenis = new Lenis({ autoRaf: false, lerp: RM ? 1 : .085, wheelMultiplier: 1, smoothWheel: !RM, anchors: false });
window.__lenis = lenis;
let stage = null, vh = innerHeight, vw = innerWidth, M = {};
function measure() {
  vh = innerHeight; vw = innerWidth;
  $$('.fit').forEach(e => { e.style.fontSize = '100px'; const pad = parseFloat(getComputedStyle(e.parentElement).paddingLeft) * 2 || 0; e.style.fontSize = 100 * (vw - pad) / e.offsetWidth * .985 + 'px'; });
  { const w = $('.f-word'); w.style.fontSize = '100px'; const t = $$('span', w).reduce((a, b) => a + b.offsetWidth, 0), f = 100 * vw * .955 / t; w.style.fontSize = f + 'px'; w.style.height = f * .7 + (vw < 900 ? 42 : 46) + 'px'; }
  for (const e of $$('main>section[id],footer')) { const r = e.getBoundingClientRect(); M[e.id] = { top: r.top + scrollY, h: r.height, light: e.matches('.light,.white') }; }
  const t = $('.track'); M.trackW = t.scrollWidth - vw; stage?.layout();
}
const P = id => clamp((lenis.scroll - M[id].top) / Math.max(1, M[id].h - vh));         // pinned progress
const Q = id => clamp((lenis.scroll + vh - M[id].top) / (M[id].h + vh));                // passing progress
const go = (hash, o = {}) => { const e = hash === '#hero' ? 0 : $(hash); if (e == null) return; let y = e === 0 ? 0 : e.getBoundingClientRect().top + scrollY; if (['#car', '#aero', '#pit', '#lap', '#people'].includes(hash)) y += vh * .3; if (hash === '#manifesto') y += vh * .3; lenis.scrollTo(y, { duration: RM ? 0 : 1.6, easing: t => 1 - (1 - t) ** 4, ...o }); };
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); if (a.closest('.rows')) return pick(a); if (a.dataset.again != null) return again(); menu(false); go(a.getAttribute('href')); });

/* ---------- menu ---------- */
const burger = $('.burger');
function menu(on) { document.body.classList.toggle('menu-open', on); burger.setAttribute('aria-expanded', on); burger.setAttribute('aria-label', on ? 'Close the menu' : 'Open the menu'); $('#menu').inert = !on; on ? lenis.stop() : lenis.start(); }
burger.onclick = () => menu(!document.body.classList.contains('menu-open'));
addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });

/* ---------- cursor ---------- */
const cur = $('.cur'), mouse = { x: vw / 2, y: vh / 2, cx: vw / 2, cy: vh / 2 };
if (FINE) {
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; if (stage) { stage.pointer.x = e.clientX / vw * 2 - 1; stage.pointer.y = e.clientY / vh * 2 - 1; } });
  document.addEventListener('pointerover', e => { const t = e.target, l = t.closest('#car .stick') ? 'Drag' : ''; cur.classList.toggle('big', !!l && !t.closest('a,button')); $('span', cur).textContent = l; cur.classList.toggle('sm', !!t.closest('a,button')); });
}

/* ---------- car: drag to turn ---------- */
{ const el = $('#car .stick'); let id = null, lx = 0, v = 0;
  el.addEventListener('pointerdown', e => { id = e.pointerId; lx = e.clientX; v = 0; stage?.down(true); });
  addEventListener('pointermove', e => { if (e.pointerId !== id) return; const d = (e.clientX - lx) * .006; lx = e.clientX; v = d * 40; stage?.dragBy(d); });
  const up = e => { if (e.pointerId === id) { id = null; stage?.down(false); stage?.fling(v); } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); }

/* ---------- aero switch ---------- */
const modeBtn = $('.mode'); let modeUser = null;
modeBtn.onclick = () => { modeUser = modeBtn.getAttribute('aria-pressed') !== 'true'; stage?.setManual(modeUser ? 1 : 0); snd.click(); };

/* ---------- season ---------- */
const peek = $('.peek'), sP = $$('.s-map path'), sC = $('.s-map circle'); let sel = null, pk = { x: 0, y: 0 };
function pick(a) { const id = a.dataset.id; if (sel === id) return; sel = id; const d = pathOf(circuits[id].p); sP.forEach(p => p.setAttribute('d', d)); const L = sP[1].getTotalLength(); sP[1].style.strokeDasharray = L; const o = { t: RM ? 1 : 0 }; gsap.killTweensOf(pick); pick.tw?.kill(); const draw = () => { sP[1].style.strokeDashoffset = L * (1 - o.t); const q = sP[1].getPointAtLength(L * o.t); sC.setAttribute('cx', q.x); sC.setAttribute('cy', q.y); }; draw(); pick.tw = gsap.to(o, { t: 1, duration: 1.5, ease: 'power2.inOut', onUpdate: draw }); $('img', peek).src = `assets/img/${a.dataset.im}-s.webp`; }
$$('.rows a').forEach(a => { a.addEventListener('pointerenter', () => { pick(a); peek.classList.add('on'); }); a.addEventListener('pointerleave', () => peek.classList.remove('on')); a.addEventListener('focus', () => pick(a)); });
pick($('.rows a'));

/* ---------- reaction test ---------- */
{ const rig = $('.rig'), L = $$('.rig i'), rt = $('.rt'), n = $('.rt b'), msg = $('#rigmsg'); let st = 'idle', t0 = 0, T = [];
  const clear = () => { T.forEach(clearTimeout); T = []; }; const off = () => L.forEach(i => i.classList.remove('on')); let best = +store.get('volta-react') || 0;
  rig.addEventListener('pointerdown', press); rig.addEventListener('keydown', e => { if (e.repeat) return; if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(); } });
  function press() {
    if (st === 'arm') { clear(); off(); st = 'idle'; rt.classList.remove('good'); n.textContent = 'JUMP'; msg.textContent = 'Jump start. That is a penalty. Press to try again.'; return; }
    if (st === 'go') { const t = (performance.now() - t0) / 1000; st = 'idle'; n.textContent = t.toFixed(3); rt.classList.add('good'); const rec = !best || t < best; if (rec) { best = t; store.set('volta-react', t); } msg.textContent = `${t < .2 ? 'Quicker than most of the grid.' : t < .3 ? 'A clean getaway.' : t < .45 ? 'You lost a place into turn one.' : 'The field has gone.'} ${rec ? 'Your best so far.' : `Your best is ${best.toFixed(3)}.`} Press to go again.`; stage?.launch(); snd.rev(); return; }
    clear(); off(); st = 'arm'; rt.classList.remove('good'); n.textContent = '0.000'; msg.textContent = 'Wait for it.'; L.forEach((l, i) => T.push(setTimeout(() => { l.classList.add('on'); snd.beep(); }, 700 * (i + 1)))); T.push(setTimeout(() => { off(); st = 'go'; t0 = performance.now(); }, 3500 + 700 + Math.random() * 2200));
  } }

/* ---------- sound: a small synthesised engine, off until asked for ---------- */
const snd = (() => { let c, g, o1, o2, f, on = false; const btn = $('.snd');
  const init = () => { c = new (window.AudioContext || window.webkitAudioContext)(); g = c.createGain(); g.gain.value = 0; f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; o1 = c.createOscillator(); o1.type = 'sawtooth'; o2 = c.createOscillator(); o2.type = 'square'; const m = c.createGain(); m.gain.value = .35; o1.connect(f); o2.connect(m).connect(f); f.connect(g).connect(c.destination); o1.start(); o2.start(); };
  btn.onclick = () => { if (!c) init(); on = !on; c.resume(); btn.setAttribute('aria-pressed', on); $('.lb', btn).textContent = on ? 'Sound off' : 'Sound on'; g.gain.linearRampToValueAtTime(on ? .03 : 0, c.currentTime + .4); };
  const blip = (fr, d, v = .05) => { if (!on) return; const o = c.createOscillator(), q = c.createGain(); o.frequency.value = fr; q.gain.setValueAtTime(v, c.currentTime); q.gain.exponentialRampToValueAtTime(.0001, c.currentTime + d); o.connect(q).connect(c.destination); o.start(); o.stop(c.currentTime + d); };
  let boost = 0; return { set(k, gear) { if (!on) return; k = Math.max(k, boost); boost *= .97; const r = 55 + (k * 8 % 1) * 70 + k * 120; o1.frequency.setTargetAtTime(r, c.currentTime, .05); o2.frequency.setTargetAtTime(r * .502, c.currentTime, .05); f.frequency.setTargetAtTime(380 + k * 2600, c.currentTime, .06); g.gain.setTargetAtTime(.012 + k * .035, c.currentTime, .08); }, beep: () => blip(440, .18), click: () => blip(180, .12, .08), rev() { boost = 1; } }; })();

/* ---------- lap timer ---------- */
const hud = $('.hud'), H = { clk: $('.clk'), best: $('.best'), v: $('.v'), g: $('.g'), q: $('.q i'), bar: $('.line i'), s: $$('.s em') };
let lap = { t: 0, run: false, done: false, sec: [0, 0, 0], at: 0 }, bestLap = +store.get('volta-lap') || 0, charge = 1, spd = 0, hidden = false;
const showBest = () => { H.best.textContent = bestLap ? `Best ${fmt(bestLap)}` : 'No best yet'; }; showBest();
$('.x').onclick = () => { hidden = true; hud.classList.remove('on'); };
function again() { lap = { t: 0, run: false, done: false, sec: [0, 0, 0], at: 0 }; H.s.forEach((e, i) => { e.classList.remove('on'); $('b', e).textContent = '-'; }); hud.classList.remove('fin'); $('.ttl').textContent = 'Your lap'; go('#hero', { duration: RM ? 0 : 2.4 }); }

/* ---------- per frame ---------- */
const E = { h1: $$('.hero h1 .ln>span'), hero: $('.hero h1'), foot: $('.h-foot'), hm: $('.h-media'), words: $$('.big span'), cl: $$('.c-list li'), tk: $$('.ticks i'), lead: $('.lead'), lp: $('.lead path'), lc: $$('.lead circle'), head: $('.c-head'), wc: $('.w-c'), ws: $('.w-s'), ang: $('.ang'), spA: $('.spdA'), md: $('.md'), rm: $('.r-media'), rh: $('.race h2'), st: $$('.stats b'), pc: $('.p-clock'), pb: $('.p-clock b'), ps: $$('.p-steps li'), pg: $('.p-go'), track: $('.track'), bar: $('.people .bar i'), lh: $('.l-head'), tun: $$('.tunnel>*'), ln: $('.l-n'), lt: $('.l-t'), sg: $$('.seg i'), mq: $('.marquee div'), top: $('.top'), fw: $$('.f-word span'), hot: $('.f-map .hot'), grid: $$('.grid i'), hint: $('.hint') };
const STEPS = [.265, .41, .555, .70, .845], ANCH = [[3.3, .2, .55], [.72, 1.5, .1], [-.8, .54, .12], [-.2, .31, .1], [-3.38, 1.27, .25]];
const PIT = [.08, .27, .46, .66, .8, .9], LT = ['Into turn one', 'Through the fast stuff', 'Down to the line'];
let counted = false, mqx = 0, inv = null, lastT = 0, lastY = 0, ready = false, vs = 0;
const vids = $$('video').map(v => ({ v, id: v.closest('section').id }));

function frame(now, dt, snap) {
  const y = lenis.scroll; const raw = dt > 0 ? (y - lastY) / dt : 0; lastY = y; vs = snap ? 0 : lerp(vs, raw, 1 - Math.exp(-dt * 12)); const av = Math.abs(vs);
  // hero
  const hp = clamp(y / vh); if (hp < 1) { E.hero.style.transform = `translate3d(${-hp * 6}vw,${hp * 12}vh,0)`; E.hero.style.opacity = E.foot.style.opacity = 1 - seg(hp, .3, .85); E.hm.style.transform = `translate3d(0,${hp * 14}vh,0) scale(${1 + hp * .06})`; }
  // manifesto
  const mp = clamp((y - M.manifesto.top + vh * .42) / (M.manifesto.h * .52)); if (Math.abs(y - M.manifesto.top) < M.manifesto.h + vh) E.words.forEach((w, i) => { w.style.opacity = lerp(.12, 1, seg(mp * (E.words.length + 6), i, i + 6)); });
  // car
  const near = id => y > M[id].top - vh && y < M[id].top + M[id].h; let li = -1;
  if (near('car')) { const p = P('car'); STEPS.forEach((s, i) => { if (Math.abs(p - s) < .066) li = i; }); E.cl.forEach((l, i) => l.classList.toggle('on', i === li)); E.tk.forEach((l, i) => l.classList.toggle('on', i === li)); E.head.style.opacity = 1 - seg(p, .16, .2); E.head.style.transform = `translate3d(${-seg(p, .14, .21) * 30}vw,0,0)`; }
  E.lead.classList.toggle('on', li >= 0);
  // aero
  if (near('aero') && stage) { const p = P('aero'), a = stage.cur.aero, on = a > .5; E.wc.style.clipPath = `inset(-10% 0 -10% ${a * 112 - 6}%)`; E.ws.style.clipPath = `inset(-10% ${(1 - a) * 112 - 6}% -10% 0)`; E.wc.style.transform = `translateX(${a * 9}vw)`; E.ws.style.transform = `translateX(${(a - 1) * 9}vw)`; E.ang.textContent = Math.round(lerp(53, 4, a)); E.spA.textContent = Math.round(lerp(184, 342, a)); E.md.textContent = on ? 'Straight' : 'Corner'; modeBtn.setAttribute('aria-pressed', on); if (modeUser != null && Math.abs(vs) > 500) { modeUser = null; stage.setManual(null); } }
  // race
  if (near('race')) { const p = Q('race'); E.rm.style.transform = `translate3d(0,${(p - .5) * 22}vh,0) scale(1.16)`; E.rh.style.transform = `translate3d(0,${(.5 - p) * 30}vh,0)`; if (!counted && p > .42) { counted = true; E.st.forEach((b, i) => { const o = { n: 0 }, to = +b.dataset.to; gsap.to(o, { n: to, duration: RM ? 0 : 1.8, delay: i * .08, ease: 'power3.out', onUpdate: () => { b.textContent = Math.round(o.n) + (b.dataset.suf || ''); } }); }); } }
  // pit
  if (near('pit') && stage) { const p = stage.pit, t = P('pit') < .1 ? 0 : clamp(p / .9) * 2.04; E.pb.textContent = t.toFixed(2); E.pc.classList.toggle('done', p >= .9); let k = PIT.findIndex(v => p < v); if (k < 0) k = 5; if (P('pit') < .08) k = -1; E.ps.forEach((l, i) => { l.classList.toggle('on', i === k); l.classList.toggle('was', i < k); }); const g = P('pit'); E.pg.style.opacity = seg(g, .85, .87) * (1 - seg(g, .95, 1)); E.pg.style.transform = `scale(${1 + seg(g, .85, 1) * .25})`; }
  // people
  if (near('people')) { const p = seg(P('people'), .03, .97); E.track.style.transform = `translate3d(${-p * M.trackW}px,0,0) skewX(${clamp(-vs * .0011, -4, 4)}deg)`; E.bar.style.transform = `scaleX(${p})`; }
  // lap: photos fly past on both sides, sector titles come straight through
  if (near('lap')) { const p = P('lap'), n = E.tun.length, z0 = -5200; E.lh.style.opacity = 1 - seg(p, .05, .1); E.tun.forEach((e, i) => { const s = .02 + i * .098, t = seg(p, s, s + .2), gate = e.classList.contains('gate'), z = lerp(z0, gate ? 860 : 820, Math.pow(t, .8)), x = gate ? 0 : +e.dataset.x * (vw < 900 ? .3 : .34) * vw; const o = t <= 0 || t >= 1 ? 0 : seg(t, 0, .22) * (1 - seg(t, gate ? .82 : .95, 1)); e.style.opacity = o; e.style.visibility = o ? 'visible' : 'hidden'; e.style.transform = `translate3d(${x}px,${gate ? -vh * .1 : -vh * .03}px,${z}px)${gate ? '' : ' scale(.5)'}`; e.style.zIndex = Math.round(z + 6000); }); const sc = p < .36 ? 0 : p < .66 ? 1 : 2; E.ln.textContent = `${sc + 1} / 3`; if (E.lt.textContent !== LT[sc]) E.lt.textContent = LT[sc]; [[0, .36], [.36, .66], [.66, 1]].forEach(([a, b], i) => E.sg[i].style.setProperty('--p', seg(p, a, b) * 100 + '%')); }
  // marquee + footer
  mqx = (mqx + dt * (90 + av * .5)); const mw = E.mq.scrollWidth / 8; E.mq.style.transform = `translate3d(${-(mqx % mw)}px,0,0) skewX(${clamp(-vs * .002, -8, 8)}deg)`;
  if (near('contact')) { const p = clamp((y + vh - M.contact.top) / M.contact.h); E.hot.style.strokeDashoffset = 1 - seg(p, .15, .85); E.fw.forEach((s, i) => { s.style.transform = `translateY(${(1 - seg(p, .72 + i * .04, .84 + i * .04)) * 100}%)`; }); }
  E.grid.forEach((g, i) => { g.style.transform = `translateY(${((y * (.12 + i * .05)) % (vh * 1.6)) - vh * .4}px)`; });
  // theme under the header
  let light = false, mid = false; for (const k in M) { const m = M[k]; if (m.top == null) continue; if (y + 60 >= m.top && y + 60 < m.top + m.h) light = m.light; if (y + vh * .55 >= m.top && y + vh * .55 < m.top + m.h) mid = m.light; } if (light !== inv) { inv = light; E.top.classList.toggle('inv', light); }
  // cursor + preview image
  mouse.cx = lerp(mouse.cx, mouse.x, 1 - Math.exp(-dt * 16)); mouse.cy = lerp(mouse.cy, mouse.y, 1 - Math.exp(-dt * 16)); cur.style.transform = `translate3d(${mouse.cx}px,${mouse.cy}px,0)`; pk.x = lerp(pk.x, mouse.x, 1 - Math.exp(-dt * 7)); pk.y = lerp(pk.y, mouse.y, 1 - Math.exp(-dt * 7)); peek.style.transform = `translate3d(${pk.x + 30}px,${pk.y - 130}px,0) rotate(${clamp((mouse.x - pk.x) * .03, -7, 7)}deg)`;
  // stage
  if (stage) { stage.update(Math.min(dt, .05), y, vs, mid ? 'light' : 'dark', snap); if (li >= 0) { const [ax, ay] = stage.project(...ANCH[li]), r = E.cl[li].getBoundingClientRect(), bx = vw < 900 ? vw / 2 : r.left - 14, by = vw < 900 ? r.top - 10 : r.top + 18; E.lp.setAttribute('d', vw < 900 ? `M${ax} ${ay}L${bx} ${by}` : `M${ax} ${ay}L${ax + Math.max(20, (by - ay) * .6)} ${by}L${bx} ${by}`); E.lc.forEach(c => { c.setAttribute('cx', ax); c.setAttribute('cy', ay); }); } }
  // lap timer
  const end = M.finale.top - vh * .3, lp = clamp(y / end); if (ready && !lap.run && !lap.done && y > 30) lap.run = true; if (lap.run) { lap.t += Math.min(dt, .1); [.3, .64, 1].forEach((s, i) => { if (!lap.sec[i] && lp >= s) { lap.sec[i] = lap.t - lap.at; lap.at = lap.t; H.s[i].classList.add('on'); $('b', H.s[i]).textContent = lap.sec[i].toFixed(3); } }); if (lp >= 1) { lap.run = false; lap.done = true; hud.classList.add('fin'); const rec = !bestLap || lap.t < bestLap; if (rec) { bestLap = lap.t; store.set('volta-lap', lap.t); } showBest(); $('.ttl').textContent = rec ? 'Fastest lap' : 'Lap complete'; } H.clk.textContent = fmt(lap.t); }
  const pins = stage?.cur.flow > .5 ? lerp(184, 342, stage.cur.aero) : 0; const tv = Math.max(342 * (1 - Math.exp(-av / 1900)), pins); spd = lerp(spd, tv, 1 - Math.exp(-dt * 5)); charge = clamp(charge + dt * (spd > 120 ? -.1 * spd / 342 : .16)); H.v.textContent = Math.round(spd); H.g.textContent = spd < 4 ? 'N' : Math.min(8, 1 + Math.floor(spd / 41)); H.q.style.transform = `scaleX(${charge})`; H.bar.style.transform = `scaleX(${lp})`; if (!hidden) hud.classList.toggle('on', ready && y > vh * .5 && y < M.contact.top + M.contact.h - vh * 1.25); snd.set(spd / 342);
  // videos only load and play when they are on screen
  vids.forEach(o => { const m = M[o.id], vis = y + vh > m.top && y < m.top + m.h; if (vis && ready && !RM && o.v.dataset.src) { o.v.src = o.v.dataset.src; delete o.v.dataset.src; o.v.addEventListener('playing', () => o.v.classList.add('on'), { once: true }); } if (o.v.src && vis !== !o.v.paused) vis && !RM ? o.v.play().catch(() => {}) : o.v.pause(); });
}
window.__step = (y, dt = 1 / 60, n = 1) => { lenis.scrollTo(y, { immediate: true, force: true }); for (let i = 0; i < n; i++) { lenis.raf(performance.now()); frame(performance.now(), dt, i === 0); } };

/* ---------- start procedure ---------- */
(async () => {
  lenis.stop(); const lamps = $$('.loader .gantry i'), pct = $('.ld-pct b'); let lit = 0; const wait = ms => new Promise(r => setTimeout(r, ms)); const light = async () => { lamps[lit++]?.classList.add('on'); pct.textContent = lit; await wait(RM ? 0 : 240); };
  await light(); await Promise.race([Promise.all([document.fonts.load('40px "Volta Display"'), document.fonts.load('16px Roboto')]), wait(4000)]); await light();
  try { stage = createStage($('#stage'), Object.values(circuits).map(c => c.p)); window.__stage = stage; } catch (e) { console.warn('WebGL is not available, showing the page without the car.', e); }
  await light(); measure(); await light(); const im = $('.h-media img'); await Promise.race([im.decode().catch(() => {}), wait(5000)]); frame(0, 1 / 60, true); await light(); await wait(RM ? 0 : 500 + Math.random() * 500);
  const done = () => { document.body.classList.remove('loading'); lenis.start(); ready = true; if (location.hash.length > 1 && $(location.hash)) go(location.hash, { immediate: true }); };
  if (RM || window.__skip) { $('.loader').remove(); $('.wipe').remove(); gsap.set('.ln>span', { y: 0, yPercent: 0 }); E.h1.forEach(s => s.style.transform = 'none'); done(); }
  else { lamps.forEach(l => l.classList.remove('on')); gsap.set('.ld-pct', { opacity: 0 });
    gsap.timeline().to('.ld-word span', { y: 0, startAt: { y: '110%' }, duration: .55, ease: 'power4.out' }).to('.gantry', { opacity: .0, duration: .2 }, 0).to('.ld-word span', { x: '-130vw', skewX: 12, duration: .6, ease: 'power3.in' }, .95).to('.wipe i', { scaleY: 1, duration: .55, stagger: .045, ease: 'power4.inOut' }, .98).add(() => { $('.loader').remove(); gsap.set('.lights .gantry', { opacity: 1 }); done(); gsap.set('.wipe i', { transformOrigin: 'top' }); }).to('.wipe i', { scaleY: 0, duration: .6, stagger: .045, ease: 'power4.inOut' }).fromTo(E.h1, { y: '112%' }, { y: '0%', duration: 1.1, stagger: .08, ease: 'power4.out' }, '-=.55').from('.h-foot>*', { y: 40, opacity: 0, duration: .9, stagger: .12, ease: 'power3.out' }, '-=.8').from('.top>*', { y: -90, duration: .9, stagger: .06, ease: 'power3.out' }, '<').add(() => $('.wipe')?.remove()); }
  if (!window.__manual) { let slow = 0; gsap.ticker.add((t, d) => { lenis.raf(t * 1000); frame(t * 1000, d / 1000); if (ready && d < 250) { slow = d > 26 ? slow + 1 : Math.max(0, slow - 2); if (slow > 60) { slow = -1e9; stage?.slow(); } } }); }
  gsap.ticker.lagSmoothing(0);
})();
let rz; addEventListener('resize', () => { if (innerWidth === vw && Math.abs(innerHeight - vh) < 120) return; clearTimeout(rz); rz = setTimeout(measure, 120); }); addEventListener('load', () => setTimeout(() => M.hero && measure(), 50));
// headings below the fold rise into place
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); gsap.fromTo(e.target, { clipPath: 'inset(0 0 100% 0)', y: 60 }, { clipPath: 'inset(-10% -10% -20% -10%)', y: 0, duration: RM ? 0 : 1.1, ease: 'power4.out', clearProps: 'clipPath,transform' }); } }), { threshold: .2 });
$$('.p-side h2,.pp-head h2,.s-head h2,.f-mail>div,.f-foot>div').forEach(e => io.observe(e));
