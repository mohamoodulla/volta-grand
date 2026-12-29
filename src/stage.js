// One fixed WebGL layer. The same car drives through every section of the page.
import * as THREE from 'three';
import { buildCar, studioEnv } from './car.js';

const PI = Math.PI, LEN = 5.4;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t), seg = (p, a, b) => clamp((p - a) / (b - a)), out3 = t => 1 - (1 - t) ** 3, in3 = t => t ** 3;
const BASE = { x: 0, y: 0, k: 1, yaw: 0, tilt: 0, roll: 0, ex: 0, aero: 0, sh: 0, ax: 0, ay: .45, az: 0, on: 1, flow: 0, road: 0, pit: 0, smoke: 1 };
const KEYS = Object.keys(BASE);

export function createStage(canvas, circuits) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene(); scene.environment = studioEnv(renderer);
  const DIST = 14, cam = new THREE.PerspectiveCamera(26, 1, 1, 60); cam.position.z = DIST;
  const key = new THREE.DirectionalLight('#fff', 1.9); key.position.set(-3, 7, 6); scene.add(key);
  const back = new THREE.DirectionalLight('#ffd6d0', 1.2); back.position.set(4, 4, -6); scene.add(back);
  const api = buildCar({ circuits }), rig = new THREE.Group(), pivot = new THREE.Group(); rig.rotation.order = 'XYZ'; rig.add(pivot); pivot.add(api.car); scene.add(rig);

  /* soft contact shadow */
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; { const g = sc.getContext('2d'); g.filter = 'blur(13px)'; g.fillStyle = '#000'; const X = x => (x + 3.4) / 6.8 * 512, Z = z => (z + 1.7) / 3.4 * 256; const r = (a, b, c, d) => g.fillRect(X(a), Z(c), X(b) - X(a), Z(d) - Z(c)); r(-2.1, 1, -.72, .72); r(.8, 2.6, -.2, .2); r(2.25, 2.85, -.9, .9); r(-2.5, -1.9, -.52, .52); for (const s of [-1, 1]) { r(1.36, 2.05, s * .8 - .15, s * .8 + .15); r(-2.05, -1.35, s * .76 - .19, s * .76 + .19); } }
  const shMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.4), shMat); shadow.rotation.x = -PI / 2; shadow.position.y = .004; shadow.renderOrder = -1; api.car.add(shadow);

  /* pit stop kit: second set of wheels, four guns, two jacks */
  const kit = new THREE.Group(); api.car.add(kit); kit.visible = false;
  const fresh = api.wheels.map(w => { const g = w.steer.clone(true); g.userData = w.steer.userData; kit.add(g); return g; });
  const gunM = new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: .4, metalness: .7 }), guns = api.wheels.map(w => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .3, 18).rotateX(PI / 2), gunM), h = new THREE.Mesh(new THREE.BoxGeometry(.06, .06, .24), api.mats.red); b.position.z = .2; h.position.set(.12, 0, .3); h.rotation.y = 1.2; g.add(b, h); kit.add(g); return g; });
  const jacks = [1, -1].map(s => { const g = new THREE.Group(); const a = new THREE.Mesh(new THREE.BoxGeometry(1.1, .05, .1), gunM), b = new THREE.Mesh(new THREE.BoxGeometry(.05, .05, .7), api.mats.red); b.position.x = s * .5; a.position.y = b.position.y = .12; g.add(a, b); kit.add(g); return g; });

  /* airflow: ribbons that hug the car, bent upwards or left flat by the wing */
  const body = (x, z) => { const a = Math.abs(z); let y = .12; if (a < .16 && x > 1.1) y = lerp(.62, .28, seg(x, 1.1, 2.7)); if (a < .34) { if (x <= 1.1 && x > -.2) y = lerp(.98, .62, smooth(seg(x, .3, 1.1))); else if (x <= -.2) y = lerp(1.0, .48, smooth(seg(-x, .7, 2.1))); } else if (a < .72 && x < .5) y = lerp(.65, .26, smooth(seg(-x, .2, 1.7))); return y; };
  const flowU = { uT: { value: 0 }, uA: { value: 0 }, uO: { value: 0 } }, flow = new THREE.Group();
  { const P = [], A = [], S = [], N = 90, IDX = []; let o = 0; const rows = [-.8, -.62, -.42, -.24, -.08, .08, .24, .42, .62, .8];
    rows.forEach((z, ri) => [0, .1, .24, .42].forEach((lift, li) => { const hs = []; for (let i = 0; i <= N; i++) hs.push(Math.max(body(lerp(4.4, -5.2, i / N), z), .16 + li * .14) + .05 + lift); for (let r = 0; r < 5; r++) for (let i = 2; i < N - 1; i++) hs[i] = (hs[i - 1] + hs[i] * 2 + hs[i + 1]) / 4;
      for (let i = 0; i <= N; i++) { const x = lerp(4.4, -5.2, i / N), y = hs[i], w = seg(-x, 1.9, 5.2), near = clamp(1 - Math.abs(y - .85) / .8) * (Math.abs(z) < .6 ? 1 : .35), up = y + smooth(w) * 1.7 * near + Math.sin(w * 14 + ri) * .06 * w; for (const s of [-1, 1]) { P.push(x, y + s * .0045, z); A.push(up + s * .0045); S.push(i / N, (ri * 7 + li * 3) % 11 / 11); } if (i < N) { const a = o + i * 2; IDX.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } o += (N + 1) * 2; }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aY', new THREE.Float32BufferAttribute(A, 1)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(IDX);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: flowU, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float aY;attribute vec2 aS;varying vec2 v;uniform float uA;void main(){v=aS;vec3 p=position;p.y=mix(aY,p.y,uA);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}', fragmentShader: 'varying vec2 v;uniform float uT,uO,uA;void main(){float d=fract(v.x*1.3+v.y-uT);float a=smoothstep(.0,.75,d)*smoothstep(1.,.96,d);a*=smoothstep(0.,.08,v.x)*smoothstep(1.,.8,v.x);vec3 c=mix(vec3(.81,.09,.12),vec3(.1),step(.5,fract(v.y*5.)));gl_FragColor=vec4(c,(a*.85+.09)*uO*smoothstep(0.,.08,v.x)*smoothstep(1.,.8,v.x));}' })); m.frustumCulled = false; flow.add(m); api.car.add(flow); }

  /* road: drawn in screen space so it meets the vanishing point of the photo tunnel */
  const roadU = { uD: { value: 0 }, uO: { value: 0 }, uC: { value: 0 }, uAs: { value: 1 } };
  const road = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: roadU, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 v;uniform float uD,uO,uC,uAs;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
    void main(){float y=.12-v.y;if(y<=.002){discard;}float z=.55/y;float x=(v.x*uAs)*z*1.0-uC*z*z*.02;float a=abs(x);float w=1.45;float px=fwidth(x)*1.2;
    vec3 c=vec3(.075)+h(floor(vec2(x*60.,(z+uD)*14.)))*.02;c-=.03*smoothstep(.34,.1,abs(a-.42))*(.7+.3*h(vec2(floor((z+uD)*.7),1.)));
    float lane=smoothstep(w+px,w,a);float al=lane*.93;
    float line=smoothstep(w-.09-px,w-.09,a)*lane;c=mix(c,vec3(.86),line);
    float k=smoothstep(w-px,w,a)*smoothstep(w+.26+px,w+.26,a);float st=step(.5,fract((z+uD)*.42));c=mix(c,mix(vec3(.8,.09,.12),vec3(.93),st),k);al=max(al,k);
    float g=step(.985,fract((z+uD)*.055))*lane;c=mix(c,vec3(.86),g*step(a,w));
    al*=smoothstep(.0,.16,y)*uO;gl_FragColor=vec4(c,al);}` })); road.frustumCulled = false; road.renderOrder = -5; scene.add(road);

  /* tyre smoke */
  const NP = 220, sp = Array.from({ length: NP }, () => ({ l: 0, m: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, s: 1 })); let si = 0, acc = 0;
  const pg = new THREE.BufferGeometry(), pP = new THREE.BufferAttribute(new Float32Array(NP * 3), 3), pA = new THREE.BufferAttribute(new Float32Array(NP * 2), 2); pg.setAttribute('position', pP); pg.setAttribute('aA', pA);
  const smU = { uH: { value: 800 }, uC: { value: new THREE.Color('#fff') } };
  const smoke = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: smU, transparent: true, depthWrite: false, vertexShader: 'attribute vec2 aA;varying float a;varying float r;uniform float uH;void main(){a=aA.y;r=position.x*7.;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=aA.x*uH/-p.z;}', fragmentShader: 'varying float a;varying float r;uniform vec3 uC;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){vec2 u=gl_PointCoord-.5;float d=length(u);float k=smoothstep(.5,.06,d+(n(u*7.+r)-.5)*.3);gl_FragColor=vec4(uC,k*a);}' })); smoke.frustumCulled = false; scene.add(smoke);

  let W = 1, H = 1, VW = 1, VH = 1, frames = [], cur = { ...BASE, on: 0 }, dist = 0, last = 0, manual = null, drag = 0, dragV = 0, launch = 0, pitP = 0;
  const pointer = { x: 0, y: 0 };
  let cap = 2;
  function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, W < 900 ? Math.min(cap, 1.75) : cap)); renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); VH = 2 * DIST * Math.tan(cam.fov * PI / 360); VW = VH * cam.aspect; smU.uH.value = H * renderer.getPixelRatio() / (2 * Math.tan(cam.fov * PI / 360)); roadU.uAs.value = Math.max(W / H, 1.0); }

  // The whole choreography, as poses along the scroll. Offsets are in viewport heights.
  function layout() {
    resize();
    const top = id => { const e = document.getElementById(id); return e.getBoundingClientRect().top + scrollY; }, len = id => document.getElementById(id).offsetHeight - H;
    const port = W < 900, L = (f, pf) => (port ? pf ?? f * 1.55 : f) * VW / LEN; // f: car length as share of the viewport width
    const F = []; const at = (s, o) => F.push({ ...BASE, s, ...o });
    const m = top('manifesto'), mH = document.getElementById('manifesto').offsetHeight;
    const drive = { k: L(.42), tilt: .2, sh: .5 };
    at(0, { ...drive, x: 1.9, y: -.35, yaw: -2.75, on: 0 }); at(H * .22, { ...drive, x: 1.75, y: -.3, yaw: -2.75 });
    at(H * .62, { ...drive, x: 0, y: -.24, yaw: -2.3, tilt: .26, roll: .02 });
    at(m + H * .3, { ...drive, k: L(.34), x: port ? 0 : .42, y: -.62, yaw: -2.75, tilt: .2 });
    at(m + H * .75, { ...drive, k: L(.34), x: port ? 0 : .5, y: -.62, yaw: -3.7, tilt: .24 });
    at(m + mH - H * 1.0, { ...drive, k: L(.36), x: port ? 0 : .2, y: -.55, yaw: -4.1, tilt: .24 });
    const c = top('car'), cl = len('car'), Y = -2.35 - PI * 2 + PI * 2;
    const C = (p, o) => at(c + cl * p, { yaw: Y, tilt: .3, x: port ? 0 : .02, y: port ? .12 : -.02, k: L(.6, .95), smoke: 0, sh: .4, ...o });
    C(-.05, { yaw: -3.0 }); C(.05, {}); C(.17, { ex: 1, k: L(.44, .62), tilt: .42, sh: 0 });
    const f = (p, o) => { C(p - .045, o); C(p + .045, { ...o, yaw: o.yaw + .1 }); };
    const px = port ? 0 : -.06, py = port ? .2 : .06;
    f(.265, { ex: 1, sh: 0, k: L(.82, 1.5), yaw: -2.05, tilt: .3, ax: 3.35, ay: .12, x: px, y: py });
    f(.41, { ex: 1, sh: 0, k: L(.82, 1.6), yaw: -2.45, tilt: .3, ax: .1, ay: 1.1, x: port ? 0 : -.2, y: port ? .24 : .22 });
    f(.555, { ex: 1, sh: 0, k: L(.92, 1.9), yaw: -3.75, tilt: .56, ax: -.85, ay: .5, x: port ? 0 : -.2, y: port ? .24 : .2 });
    f(.70, { ex: 1, sh: 0, k: L(1.12, 2.1), yaw: -3.3, tilt: .7, ax: -.3, ay: .4, x: port ? 0 : -.22, y: port ? .24 : .2 });
    f(.845, { ex: 1, sh: 0, k: L(1.0, 1.8), yaw: -4.05, tilt: .3, ax: -3.25, ay: 1.05, x: px, y: py });
    C(.97, { yaw: -PI * 2 + 1.0 - .6, tilt: .2 }); C(1, { yaw: -PI * 2 + .36, tilt: .16 });
    const a = top('aero'), al = len('aero'), side = { yaw: -PI * 2 + .42, tilt: .15, k: L(.66, .95), y: port ? .02 : -.2, x: 0, sh: .8, smoke: 0 };
    at(a - H * .1, { ...side, yaw: -PI * 2 + .3 }); at(a + al * .04, { ...side, flow: 1 }); at(a + al * .48, { ...side, flow: 1 }); at(a + al * .6, { ...side, flow: 1, aero: 1 }); at(a + al * .96, { ...side, flow: 1, aero: 1 });
    at(a + al + H * .38, { ...side, x: 2.4, aero: 1, y: .1, smoke: 1 }); at(a + al + H * .4, { ...side, x: 2.4, on: 0 });
    const b = top('pit'), bl = len('pit'), over = { yaw: -PI * 1.5, tilt: PI / 2 - .001, k: port ? L(0, 1.0) : .78 * VH / LEN, x: port ? 0 : .02, y: -.03, sh: 0, smoke: 1 }, B = (p, o) => at(b + bl * p, { ...over, ...o });
    B(-.2, { y: -2.4, on: 0 }); B(-.08, { y: -2.4 }); B(.1, { pit: 0 }); B(.86, { pit: 1 }); B(.99, { y: 2.6, pit: 1 }); B(1.0, { y: 2.6, pit: 1, on: 0 });
    const l = top('lap'), ll = len('lap'), ch = { yaw: -PI * 1.5, tilt: .2, k: (port ? .5 : .2) * VW / 1.9, x: 0, y: port ? -.42 : -.5, sh: 1, road: 1, smoke: .35 };
    at(l - H * .7, { ...ch, y: -2.2, road: 0, on: 0 }); at(l - H * .6, { ...ch, y: -2.2, road: 0 }); at(l + ll * .03, ch);
    for (let i = 0; i < 8; i++) { const s = i % 2 ? -1 : 1; at(l + ll * (.09 + i * .105), { ...ch, x: s * (port ? .12 : .16), yaw: ch.yaw - s * .1, roll: s * .02 }); }
    at(l + ll * .93, { ...ch, aero: 1 }); at(l + ll * 1.0, { ...ch, k: ch.k * .16, y: .06, aero: 1, sh: 0 }); at(l + ll + 2, { ...ch, k: ch.k * .16, y: .06, on: 0, road: 1 }); at(l + ll + H * .4, { ...ch, on: 0, road: 0 });
    const n = top('finale'), fin = { yaw: -PI + .32, tilt: 1.15, k: L(.46, .8), sh: 1, smoke: 1 };
    at(n - H * .75, { ...fin, x: 1.9, y: .3, on: 0 }); at(n - H * .7, { ...fin, x: 1.9, y: .3 }); at(n - H * .1, { ...fin, x: .45, y: .05, yaw: -PI + .2 }); at(n + H * .75, { ...fin, x: -2, y: -.6, yaw: -PI + .5 }); at(n + H * .77, { ...fin, x: -2, on: 0 });
    frames = F.sort((p, q) => p.s - q.s);
  }
  const target = { ...BASE };
  function pose(s) {
    let i = 0; while (i < frames.length - 2 && s > frames[i + 1].s) i++;
    const A = frames[i], B = frames[i + 1], t = clamp((s - A.s) / Math.max(1, B.s - A.s)), e = lerp(t, smooth(t), .55);
    for (const k of KEYS) target[k] = lerp(A[k], B[k], e);
    target.on = A.on && B.on ? 1 : (A.on ? t < 1 : t >= 1) ? 1 : 0; return target;
  }

  function pitStop(p) {
    kit.visible = p > .001 && p < .999; const lift = smooth(seg(p, .02, .1)) - smooth(seg(p, .84, .9)); api.car.position.y += lift * .07;
    const offA = in3(seg(p, .3, .46)), out = out3(seg(p, .3, .5)), inn = smooth(seg(p, .46, .66));
    api.wheels.forEach((w, i) => { const u = w.steer.userData, gone = p > .9 ? 0 : 1; w.steer.position.copy(u.home).add(new THREE.Vector3(-out * .52 * (w.front ? 1 : -1) * 1, 0, u.s * out * .95).multiplyScalar(gone)); fresh[i].position.copy(u.home).add(new THREE.Vector3((1 - inn) * .3 * (w.front ? 1 : -1), 0, u.s * (1 - inn) * .95)); fresh[i].visible = p > .001 && p <= .9;
      const g = guns[i], on = seg(p, .08, .16) - seg(p, .27, .33) + seg(p, .64, .7) - seg(p, .8, .86), buzz = (p > .16 && p < .27) || (p > .7 && p < .8) ? Math.sin(performance.now() * .09 + i) * .03 : 0; g.position.set(u.home.x, .355, u.home.z + u.s * (.12 + (1 - on) * 1.0 + buzz)); g.rotation.y = u.s > 0 ? 0 : PI; });
    jacks.forEach((j, i) => { const s = i ? -1 : 1, t = smooth(seg(p, .0, .06)) - smooth(seg(p, .86, .92)); j.position.x = s * (3.0 + (1 - t) * 1.4); });
  }

  const v = new THREE.Vector3(), tmpC = new THREE.Color();
  function update(dt, s, vel, theme, snap) {
    const T = pose(s), wasOff = cur.on < .5; const a = snap || wasOff ? 1 : 1 - Math.exp(-dt * 10);
    for (const k of KEYS) cur[k] = lerp(cur[k], T[k], k === 'on' ? 1 : a);
    if (manual != null && T.flow > .5) cur.aero = lerp(cur.aero, manual, snap ? 1 : 1 - Math.exp(-dt * 7) + a * 0), api._a = cur.aero; else if (T.flow <= .5) manual = null;
    dragV *= Math.exp(-dt * 4); drag += dragV * dt; if (!api._down) drag *= Math.exp(-dt * .9); if (cur.ex < .02 && cur.on && !api._down) drag *= Math.exp(-dt * 5);
    let lx = 0; if (launch > 0) { launch = Math.max(0, launch - dt / 1.5); lx = 1; }
    const vis = cur.on > .5 || lx; rig.visible = !!vis;
    const P = lx ? { ...BASE, x: lerp(3, -3, 1 - launch), y: -.5, k: (W < 900 ? .9 : .5) * VW / LEN, yaw: -PI + .1, tilt: .12, sh: .5, aero: 1, smoke: 1 } : cur;
    const sp01 = clamp(Math.abs(vel) / 3000);
    rig.position.set(P.x * VW / 2, P.y * VH / 2 + Math.sin(performance.now() * .05) * .004 * sp01, 0); rig.scale.setScalar(P.k); rig.rotation.set(P.tilt + pointer.y * .035, P.yaw + drag + pointer.x * .06, P.roll);
    pivot.position.set(-P.ax, -P.ay, -P.az); api.car.position.set(0, 0, 0); api.explode(P.ex); api.setAero(P.aero); if (P.pit > 0 || T.pit > 0) pitStop(P.pit); else kit.visible = false;
    pitP = P.pit; shMat.opacity = P.sh * (theme === 'light' ? .5 : .75); shadow.position.x = P.tilt > 1 ? .22 : 0; shadow.position.z = P.tilt > 1 ? .5 : 0; shadow.scale.setScalar(P.tilt > 1 ? 1.06 : 1.1);
    // wheels turn with the page, and a little on their own while the car is moving
    const mv = P.pit > .001 && P.pit < .97 ? 0 : P.ex > .3 ? 0 : (vel * .006 + (P.road > .3 ? 26 : 0) + (P.flow > .5 ? 14 : 0) + lx * 60) * dt; api.spin(mv); dist += Math.abs(vel) * dt * .012 + (P.road > .3 ? dt * 5 : 0);
    api.steer(P.road > .3 ? Math.sin(P.x * 7) * -.12 : 0); api.brakes(clamp((P.ex > .3 ? .25 : 0) + (P.pit > 0 && P.pit < .9 ? .7 : 0) + sp01 * .4)); 
    api.lamp.material.emissiveIntensity = P.road > .3 && sp01 < .1 ? (performance.now() % 260 < 130 ? 1 : .15) : .9;
    flow.visible = P.flow > .02; flowU.uO.value = P.flow; flowU.uA.value = P.aero; flowU.uT.value += dt * lerp(.34, .75, P.aero);
    roadU.uO.value = P.road; roadU.uD.value = dist; roadU.uC.value = lerp(roadU.uC.value, P.x * -9, 1 - Math.exp(-dt * 3)); road.visible = P.road > .01;
    scene.updateMatrixWorld();
    // smoke leaves the rear tyres and stays with the page
    const shift = vel * dt / H * VH; tmpC.set(theme === 'light' ? '#8f8b8c' : '#dedcdd'); smU.uC.value.lerp(tmpC, .1);
    if (vis && P.smoke > .01 && (Math.abs(vel) > 260 || lx)) acc += dt * (28 + 70 * sp01 + lx * 60) * P.smoke;
    while (acc > 1) { acc--; const w = api.wheels[2 + (si % 2)], q = sp[si++ % NP]; w.steer.getWorldPosition(v); q.x = v.x + (Math.random() - .5) * .1; q.y = v.y - .22 * P.k; q.z = v.z - .1; q.m = q.l = .9 + Math.random() * .8; const dx = -Math.cos(P.yaw) * (P.tilt > 1 ? 1 : .8); q.vx = dx * (.7 + Math.random()); q.vy = P.tilt > 1 ? Math.random() * .3 - .15 : .15 + Math.random() * .4; q.s = P.k * (.3 + Math.random() * .3); }
    if (acc < 0 || !vis) acc = 0;
    sp.forEach((q, i) => { if (q.l > 0) { q.l -= dt; q.x += q.vx * dt; q.y += q.vy * dt + shift; q.vx *= .985; const t = 1 - q.l / q.m; pP.setXYZ(i, q.x, q.y, q.z); pA.setXY(i, q.s * (1 + t * 4.2), Math.sin(Math.min(1, t * 5) * PI / 2) * (1 - t) ** 1.5 * (theme === 'light' ? .16 : .17)); } else pA.setXY(i, 0, 0); }); pP.needsUpdate = pA.needsUpdate = true;
    const busy = vis || road.visible || sp.some(q => q.l > 0); if (busy || last) renderer.render(scene, cam); last = busy;
  }
  function project(x, y, z) { v.set(x, y, z); api.car.localToWorld(v).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }
  // full retina by default; steps down once if the machine can't keep up
  return { slow() { if (cap > 1.25) { cap = 1.25; resize(); } }, api, renderer, layout, update, project, pointer, cur, get pit() { return pitP; }, setManual(m) { manual = m; }, launch() { launch = 1; }, dragBy(d) { drag += d; }, fling(vv) { dragV = vv; }, down(b) { api._down = b; }, frames: () => frames };
}
