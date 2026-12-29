// VOLTA V26: a 2026-spec grand prix car built entirely in code.
// Units are metres. +x is forward, +y is up, +z is the car's right-hand side.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RED = '#ce171e';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- geometry helpers ---------- */

// Catmull-Rom through station values so every loft stays smooth
function sampler(stations, key, dflt) {
  const xs = stations.map(s => s.x), vs = stations.map(s => s[key] ?? dflt);
  return x => {
    const dir = xs[1] > xs[0] ? 1 : -1;
    let i = 0;
    while (i < xs.length - 2 && dir * x > dir * xs[i + 1]) i++;
    const x0 = xs[i], x1 = xs[i + 1], t = clamp((x - x0) / (x1 - x0));
    const m = j => {
      if (j <= 0) return (vs[1] - vs[0]) / (xs[1] - xs[0]);
      if (j >= xs.length - 1) return (vs[j] - vs[j - 1]) / (xs[j] - xs[j - 1]);
      const a = (vs[j] - vs[j - 1]) / (xs[j] - xs[j - 1]), b = (vs[j + 1] - vs[j]) / (xs[j + 1] - xs[j]);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b); // monotone, no overshoot
    };
    const h = x1 - x0, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * h * m(i + 1);
  };
}

const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// Body loft: superellipse sections, optional rounded opening on top (cockpit)
function loft(stations, { n = 80, m = 56, open = null, capA = true, capB = true, side = 1 } = {}) {
  const g = {};
  for (const [k, d] of Object.entries({ y0: 0, y1: 0, w: 0, zc: 0, ym: .5, nt: 2.4, nb: 2.4 })) g[k] = sampler(stations, k, d);
  const xa = stations[0].x, xb = stations.at(-1).x;
  const xsList = [];
  for (let i = 0; i <= n; i++) xsList.push(lerp(xa, xb, i / n));
  if (open) for (let i = 0; i <= 30; i++) xsList.push(open.xc - open.l * Math.cos(Math.PI * i / 30));
  xsList.sort((a, b) => xb > xa ? a - b : b - a);
  const xs = xsList.filter((x, i) => !i || Math.abs(x - xsList[i - 1]) > 1e-4);
  const K = open ? 14 : 0, pos = [], idx = [], rings = [];
  const pt = (x, a) => {
    const c = Math.cos(a), s = Math.sin(a), y0 = g.y0(x), y1 = g.y1(x), yc = lerp(y0, y1, g.ym(x));
    const e = s >= 0 ? g.nt(x) : g.nb(x);
    const y = s >= 0 ? yc + (y1 - yc) * Math.pow(s, 2 / e) : yc - (yc - y0) * Math.pow(-s, 2 / e);
    return [x, y, side * (g.zc(x) + g.w(x) * spow(c, 2 / e))];
  };
  xs.forEach(x => {
    const ring = [];
    let h = 0;
    if (open) { const q = clamp(1 - Math.pow(Math.abs((x - open.xc) / open.l), 2.6)); h = Math.max(open.a * Math.pow(q, 1 / 2.6), 1e-4); }
    for (let j = 0; j < m; j++) {
      let a;
      if (open) a = j <= K ? Math.PI / 2 - h + 2 * h * j / K : Math.PI / 2 + h + (2 * Math.PI - 2 * h) * (j - K) / (m - K);
      else a = Math.PI / 2 + 2 * Math.PI * j / m;
      ring.push(pt(x, a));
    }
    rings.push(ring);
    ring.forEach(p => pos.push(...p));
  });
  const flip = (xb > xa ? 1 : -1) * side < 0;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < m; j++) {
    if (open && j < K && Math.abs((xs[i] + xs[i + 1]) / 2 - open.xc) < open.l) continue;
    const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m;
    flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  const cap = (i, f) => {
    const r = rings[i], cx = r.reduce((s, p) => [s[0] + p[0] / m, s[1] + p[1] / m, s[2] + p[2] / m], [0, 0, 0]);
    const o = pos.length / 3; pos.push(...cx); r.forEach(p => pos.push(...p));
    for (let j = 0; j < m; j++) f ? idx.push(o, o + 1 + j, o + 1 + (j + 1) % m) : idx.push(o, o + 1 + (j + 1) % m, o + 1 + j);
  };
  if (capA) cap(0, !flip); if (capB) cap(xs.length - 1, flip);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  geo.userData = { rings, xs, K, open };
  return geo;
}

// Air intake: the loft's first ring pushed inwards, dark inside, with a thin lip
function intake(geo, depth, inset, dir) {
  const r = geo.userData.rings[0], m = r.length, pos = [], idx = [];
  const c = r.reduce((s, p) => [s[0] + p[0] / m, s[1] + p[1] / m, s[2] + p[2] / m], [0, 0, 0]);
  const L = [[0, 1], [-.012 * dir, 1 - inset * .55], [.02 * dir, 1 - inset], [depth * dir, .8 - inset]];
  L.forEach(([dx, s]) => r.forEach(p => pos.push(p[0] + dx * -1, lerp(c[1], p[1], s), lerp(c[2], p[2], s))));
  for (let i = 0; i < L.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, b, a + m, b, b + m, a + m);
  }
  const o = pos.length / 3; pos.push(c[0] - depth * dir, c[1], c[2]);
  for (let j = 0; j < m; j++) idx.push(o, (L.length - 1) * m + j, (L.length - 1) * m + (j + 1) % m);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Wing element: cambered aerofoil swept along z
function wing(sections, { t = .09, camber = .09, seg = 48 } = {}) {
  const P = 15, prof = [];
  const yt = u => 5 * t * (.2969 * Math.sqrt(u) - .126 * u - .3516 * u * u + .2843 * u ** 3 - .1036 * u ** 4);
  const yc = u => -camber * 4 * u * (1 - u);
  for (let i = 0; i <= P; i++) { const u = (1 - Math.cos(Math.PI * (1 - i / P))) / 2; prof.push([u, yc(u) + yt(u)]); }
  for (let i = 1; i < P; i++) { const u = (1 - Math.cos(Math.PI * i / P)) / 2; prof.push([u, yc(u) - yt(u)]); }
  const st = sections.map(s => ({ ...s, x: s.z }));
  const f = {}; for (const [k, d] of Object.entries({ lx: 0, y: 0, c: .2, a: 0 })) f[k] = sampler(st, k, d);
  const z0 = sections[0].z, z1 = sections.at(-1).z, M = prof.length, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const z = lerp(z0, z1, i / seg), c = f.c(z), a = f.a(z), ca = Math.cos(a), sa = Math.sin(a);
    prof.forEach(([u, v]) => { const px = u * c, py = v * c; pos.push(f.lx(z) - (px * ca - py * sa), f.y(z) + px * sa + py * ca, z); });
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + (j + 1) % M; idx.push(a, b, a + M, b, b + M, a + M);
  }
  for (const i of [0, seg]) for (let j = 1; j < M - 1; j++) { const o = i * M; i ? idx.push(o, o + j, o + j + 1) : idx.push(o, o + j + 1, o + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Flat plate from an x/y outline, stood up at depth z
function plate(pts, z, th = .012, round = .02) {
  const s = new THREE.Shape();
  const n = pts.length;
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = p[2] ?? round;
    const va = new THREE.Vector2(a[0] - p[0], a[1] - p[1]), vb = new THREE.Vector2(b[0] - p[0], b[1] - p[1]);
    va.setLength(Math.min(r, va.length() / 2)); vb.setLength(Math.min(r, vb.length() / 2));
    i ? s.lineTo(p[0] + va.x, p[1] + va.y) : s.moveTo(p[0] + va.x, p[1] + va.y);
    s.quadraticCurveTo(p[0], p[1], p[0] + vb.x, p[1] + vb.y);
  });
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, z - th / 2);
  return g;
}

function tube(points, r, { seg = 60, sx = 1, closed = false, rad = 12 } = {}) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'catmullrom', .5), seg, r, rad, closed);
  return g;
}

// Suspension arm: streamlined strut between two points
function arm(a, b, chord = .05, th = .014) {
  const d = b.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(1, 1, len, 14, 1);
  g.scale(chord / 2, 1, th / 2);
  const y = d.clone().normalize(), x = V(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(.5)));
  return g;
}
const both = fn => [fn(1), fn(-1)];
const strip = g => { const q = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); q.morphAttributes = {}; return q; };
const merge = list => mergeGeometries(list.flat(3).map(strip));

/* ---------- livery ---------- */
const SX0 = -2.75, SX1 = 2.95, SY = 1.1;

function drawLivery(circuits, font) {
  const W = 3072, H = Math.round(W * SY / (SX1 - SX0)), px = W / (SX1 - SX0);
  const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(26);
  const art = (g, w, h, count, size) => {
    g.lineJoin = g.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const c = circuits[i % circuits.length], s = size * (.7 + rng() * .8), x = (i + .5) / count * w + (rng() - .5) * 90, y = rng() * h;
      g.save(); g.translate(x, y); g.rotate(rng() * 6.28); g.beginPath();
      c.forEach(([a, b], k) => k ? g.lineTo((a - .5) * s, (b - .5) * s) : g.moveTo((a - .5) * s, (b - .5) * s));
      g.closePath(); g.strokeStyle = `rgba(255,226,222,${.34 + rng() * .4})`; g.lineWidth = 2 + rng() * 3; g.stroke(); g.restore();
    }
  };
  const make = mirror => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const X = x => (x - SX0) * px, Y = y => H - y * px;
    g.fillStyle = RED; g.fillRect(0, 0, W, H);
    art(g, W, H, 34, 250);
    // white slashes over the engine cover, leaning like the headline type
    const slash = (x, w, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x + w), Y(0)); g.lineTo(X(x + w + .62), Y(1.1)); g.lineTo(X(x + .62), Y(1.1)); g.fill(); };
    slash(-1.98, .34, '#fff'); slash(-1.57, .07, '#fff'); slash(-2.75, .7, '#141314');
    slash(1.02, .05, '#fff'); slash(1.12, .16, '#fff');
    // carbon keel
    g.fillStyle = '#111011'; g.beginPath(); g.moveTo(X(-2.75), Y(0)); g.lineTo(X(-2.75), Y(.2)); g.lineTo(X(-1.3), Y(.2)); g.quadraticCurveTo(X(-.6), Y(.26), X(.1), Y(.27)); g.lineTo(X(.7), Y(.3)); g.lineTo(X(2.2), Y(.235)); g.lineTo(X(2.95), Y(.2)); g.lineTo(X(2.95), Y(0)); g.fill();
    const txt = (t, x, y, h, col, sq = 1) => {
      g.save(); g.translate(X(x), Y(y)); g.scale(mirror ? -1 : 1, 1); g.scale(sq, 1); g.font = `${h * px / .75}px "${font}"`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.fillText(t, 0, 0); g.restore();
    };
    txt('VOLTA', -.34, .385, .155, '#fff', .82);
    txt('26', -.78, .72, .13, '#fff', .86);
    
    return tex(c);
  };
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const top = (() => {
    const HT = 1024, c = document.createElement('canvas'); c.width = 2560; c.height = HT; const g = c.getContext('2d');
    const kx = 2560 / (SX1 - SX0), kz = HT / 2, X = x => (x - SX0) * kx, Z = z => (z + 1) * kz;
    g.fillStyle = RED; g.fillRect(0, 0, c.width, HT); art(g, c.width, HT, 56, 210);
    // nose arrow
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(X(2.7), Z(-.018)); g.lineTo(X(1.86), Z(-.05)); g.lineTo(X(1.86), Z(.05)); g.lineTo(X(2.7), Z(.018)); g.fill();
    g.save(); g.translate(X(1.52), Z(0)); g.rotate(Math.PI / 2); g.scale(kz / kx, 1); g.font = `${.105 * kx / .75}px "${font}"`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('26', 0, .05 * kx); g.restore();
    g.fillStyle = '#141314'; g.fillRect(0, 0, X(-2.02), HT); g.fillStyle = '#fff'; g.fillRect(X(-1.62), 0, .3 * kx, HT); g.fillRect(X(-1.24), 0, .06 * kx, HT);
    return tex(c);
  })();
  return { l: make(true), r: make(false), top };
}

function liveryMaterial(maps, tub = false) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: .38, metalness: .05, clearcoat: 1, clearcoatRoughness: .06, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tL: { value: maps.l }, tR: { value: maps.r }, tT: { value: maps.top } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;varying vec3 vCarN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar=position;vCarN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;varying vec3 vCarN;uniform sampler2D tL,tR,tT;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 cn=normalize(vCarN);float u=(vCar.x-(${SX0.toFixed(2)}))/${(SX1 - SX0).toFixed(2)};
      vec4 sideC=vCar.z>0.?texture2D(tR,vec2(u,vCar.y/${SY.toFixed(2)})):texture2D(tL,vec2(u,vCar.y/${SY.toFixed(2)}));
      vec4 topC=texture2D(tT,vec2(u,1.-(vCar.z+1.)*.5));
      float k=smoothstep(.76,.8,cn.y);
      vec3 liv=mix(sideC.rgb,topC.rgb,k);
      liv=mix(liv,vec3(.006),smoothstep(-.45,-.55,cn.y));
      liv=mix(liv,vec3(.012),smoothstep(-.03,-.14,sign(vCar.z)*cn.z)*step(.06,abs(vCar.z)));
      if(!gl_FrontFacing)liv=vec3(.004);
      ${tub ? 'if(vCar.x<.36)liv=mix(vec3(.012),liv,smoothstep(.565,.57,vCar.y));' : ''}
      diffuseColor.rgb*=liv;`);
  };
  m.customProgramCacheKey = () => tub ? 'livery-tub' : 'livery';
  return m;
}

function carbonTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const k = (x + y) % 4 < 2, gr = k ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
    gr.addColorStop(0, '#5a5a5a'); gr.addColorStop(.5, k ? '#c8c8c8' : '#8a8a8a'); gr.addColorStop(1, '#5a5a5a'); g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function carbonMaterial(tint = '#1b1b1d') {
  const t = carbonTexture(), m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: .42, metalness: .3, clearcoat: .7, clearcoatRoughness: .18, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.tC = { value: t };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;varying vec3 vCarN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar=position;vCarN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;varying vec3 vCarN;uniform sampler2D tC;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 an=abs(normalize(vCarN));vec2 cu=an.y>an.z&&an.y>an.x?vCar.xz:(an.z>an.x?vCar.xy:vCar.zy);
      float wv=texture2D(tC,cu*18.).r;diffuseColor.rgb*=.55+wv*1.1;`);
  };
  return m;
}

/* ---------- wheels ---------- */
function sidewallTexture(font) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.translate(S / 2, S / 2);
  const R = S / 2;
  g.strokeStyle = RED; g.lineWidth = 15;
  for (const a of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, R * .9, a - .78, a + .78); g.stroke(); }
  g.fillStyle = '#fff';
  const arc = (t, a0, r, h, step, col) => { g.fillStyle = col; g.font = `${h}px "${font}"`; g.textAlign = 'center'; const w = [...t].map(k => g.measureText(k).width + step), tot = w.reduce((a, b) => a + b, 0); let a = a0 - tot / 2 / r; [...t].forEach((k, i) => { a += w[i] / 2 / r; g.save(); g.rotate(a); g.translate(0, -r); g.fillText(k, 0, 0); g.restore(); a += w[i] / 2 / r; }); };
  for (const a of [0, Math.PI]) arc('VOLTA', a, R * .815, 62, 6, '#fff');
  for (const a of [Math.PI / 2, -Math.PI / 2]) arc('SOFT 18', a, R * .825, 40, 5, RED);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function buildWheel(hw, mats, wall) {
  const R = .355, g = new THREE.Group(), spin = new THREE.Group(); g.add(spin);
  const prof = [[.236, -.8], [.25, -.94], [.268, -1], [.318, -1], [.338, -.95], [.35, -.86], [R, -.7], [R, 0], [R, .7], [.35, .86], [.338, .95], [.318, 1], [.268, 1], [.25, .94], [.236, .8], [.232, .5], [.232, -.5], [.236, -.8]];
  const tyre = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z * hw)), 72); tyre.rotateX(Math.PI / 2);
  spin.add(new THREE.Mesh(tyre, mats.rubber));
  for (const s of [1, -1]) {
    const ring = new THREE.RingGeometry(.262, .334, 72, 1); const uv = ring.attributes.uv, p = ring.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / .7 + .5, p.getY(i) / .7 + .5);
    if (s < 0) ring.rotateY(Math.PI);
    const mk = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ map: wall, transparent: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 })); mk.position.z = s * (hw + .0015); spin.add(mk);
  }
  // rim: barrel, ten split spokes, polished lip and centre nut, on the outer (+z) face
  const lip = new THREE.LatheGeometry([[.232, .5], [.238, .82], [.228, .84], [.218, .78], [.214, .35], [.21, -.75], [.232, -.78]].map(([r, z]) => new THREE.Vector2(r, z * hw)), 64); lip.rotateX(Math.PI / 2);
  spin.add(new THREE.Mesh(lip, mats.rim));
  const spokes = [];
  for (let i = 0; i < 10; i++) for (const o of [-.075, .075]) {
    const a0 = i / 10 * Math.PI * 2, a = V(Math.cos(a0) * .045, Math.sin(a0) * .045, hw * .52), b = V(Math.cos(a0 + o) * .222, Math.sin(a0 + o) * .222, hw * .74);
    const d = b.clone().sub(a), L = d.length(), bx = new RoundedBoxGeometry(L, .017, .022, 2, .006), x = d.normalize(), z = V(0, 0, 1).addScaledVector(x, -x.z).normalize();
    bx.applyMatrix4(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(a.add(b).multiplyScalar(.5))); spokes.push(bx);
  }
  spin.add(new THREE.Mesh(merge(spokes), mats.rim));
  const nut = new THREE.CylinderGeometry(.028, .04, .06, 6); nut.rotateX(Math.PI / 2); nut.translate(0, 0, hw * .6);
  spin.add(new THREE.Mesh(nut, mats.red));
  const band = new THREE.RingGeometry(.2, .2085, 64); band.translate(0, 0, hw * .8);
  spin.add(new THREE.Mesh(band, mats.red));
  // brake disc and drum stay still
  const disc = new THREE.CylinderGeometry(.165, .165, .032, 48); disc.rotateX(Math.PI / 2); disc.translate(0, 0, hw * .3);
  const brake = new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: '#1a1512', roughness: .7, emissive: '#ff4a0c', emissiveIntensity: 0 })); g.add(brake);
  const drum = new THREE.CylinderGeometry(.205, .19, hw * 1.1, 40, 1, true); drum.rotateX(Math.PI / 2); drum.translate(0, 0, -hw * .55);
  g.add(new THREE.Mesh(drum, mats.carbonPlain));
  const back = new THREE.CylinderGeometry(.19, .19, .01, 40); back.rotateX(Math.PI / 2); back.translate(0, 0, -hw * 1.02); g.add(new THREE.Mesh(back, mats.carbonPlain));
  return { g, spin, brake };
}

/* ---------- the car ---------- */
export function buildCar({ circuits, font = 'Volta Display' }) {
  const car = new THREE.Group(); car.name = 'V26';
  const maps = drawLivery(circuits, font);
  const mats = {
    paint: liveryMaterial(maps), paintTub: liveryMaterial(maps, true), carbon: carbonMaterial(), carbonPlain: new THREE.MeshStandardMaterial({ color: '#141416', roughness: .5, metalness: .3, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: '#17171a', roughness: .86 }), rim: new THREE.MeshStandardMaterial({ color: '#26262a', roughness: .34, metalness: .85, side: THREE.DoubleSide }),
    red: new THREE.MeshPhysicalMaterial({ color: RED, roughness: .35, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }), white: new THREE.MeshPhysicalMaterial({ color: '#f4f2f0', roughness: .35, clearcoat: 1 }),
    dark: new THREE.MeshStandardMaterial({ color: '#070707', roughness: .9, side: THREE.DoubleSide }), metal: new THREE.MeshStandardMaterial({ color: '#9b9a9c', roughness: .3, metalness: 1 }),
    hot: new THREE.MeshStandardMaterial({ color: '#8a6a4c', roughness: .35, metalness: 1 }), glass: new THREE.MeshPhysicalMaterial({ color: '#0b0c10', roughness: .08, metalness: .6, clearcoat: 1 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff1408', emissiveIntensity: .95 }), cable: new THREE.MeshStandardMaterial({ color: '#ff5a1f', roughness: .5 }), alu: new THREE.MeshStandardMaterial({ color: '#55565a', roughness: .42, metalness: .9 })
  };
  const parts = {};
  const part = (name, dir) => { const g = new THREE.Group(); g.name = name; g.userData.dir = dir; car.add(g); parts[name] = g; return g; };
  const add = (p, geo, mat) => { const m = new THREE.Mesh(Array.isArray(geo) ? merge(geo) : geo, mat); p.add(m); return m; };

  /* chassis: one loft from nose tip to fuel cell */
  const chassis = part('chassis', V(0, 0, 0));
  const OPEN = { xc: .33, l: .46, a: 1.02 };
  add(chassis, loft([
    { x: 1.74, y0: .195, y1: .492, w: .158, ym: .5, nt: 3, nb: 3 }, { x: 1.3, y0: .17, y1: .578, w: .198, ym: .52, nt: 3, nb: 3 },
    { x: .92, y0: .13, y1: .632, w: .25, ym: .56, nt: 3.2, nb: 3 }, { x: .5, y0: .1, y1: .668, w: .305, ym: .6, nt: 3.4, nb: 3 }, { x: 0, y0: .08, y1: .69, w: .335, ym: .6, nt: 3.4, nb: 3 }, { x: -.42, y0: .08, y1: .7, w: .315, ym: .6, nt: 3, nb: 3 }
  ], { n: 90, m: 72, open: OPEN }), mats.paintTub);
  // cockpit interior, rim padding, wheel, driver
  const tub = loft([{ x: .8, y0: .3, y1: .6, w: .2 }, { x: .33, y0: .2, y1: .625, w: .27 }, { x: -.16, y0: .25, y1: .64, w: .26 }], { open: { ...OPEN, a: 1.2 }, m: 48, n: 30 }); add(chassis, tub, mats.dark);
  const rim = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; const cx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), .77), cz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), .77); const x = .33 + cx * .455; const wz = lerp(.262, .225, clamp((x + .13) / .92)); rim.push(V(x, lerp(.682, .642, clamp((x + .13) / .92)) - .012 * Math.abs(cz), cz * wz)); }
  add(chassis, tube(rim, .02, { closed: true, seg: 120 }), mats.carbonPlain);
  const driver = part('driver', V(0, 0, 0));
  const hel = new THREE.SphereGeometry(.135, 40, 30); hel.scale(1.12, 1.02, .94); hel.translate(.04, .735, 0); add(driver, hel, mats.white);
  const vis = new THREE.SphereGeometry(.137, 40, 12, Math.PI * .62, Math.PI * .76, 1.22, .5); vis.scale(1.12, 1.02, .94); vis.translate(.042, .735, 0); add(driver, vis, mats.glass);
  const stripe = new THREE.TorusGeometry(.137, .012, 8, 50, Math.PI); stripe.scale(1.12, 1.02, 1); stripe.translate(.04, .737, 0); add(driver, stripe, mats.red);
  const sh = new THREE.SphereGeometry(.2, 24, 16); sh.scale(.8, .55, 1.15); sh.translate(.0, .55, 0); add(driver, sh, mats.red);
  const hr = loft([{ x: .02, y0: .6, y1: .74, w: .24 }, { x: -.2, y0: .56, y1: .8, w: .27 }, { x: -.34, y0: .56, y1: .82, w: .24 }], { n: 20, m: 40 }); add(chassis, hr, mats.carbonPlain);
  const sw = new RoundedBoxGeometry(.03, .13, .27, 4, .014); sw.rotateZ(.35); sw.translate(.5, .605, 0); add(driver, sw, mats.carbonPlain);
  const sd = new RoundedBoxGeometry(.006, .045, .1, 2, .002); sd.rotateZ(.35); sd.translate(.484, .617, 0); add(driver, sd, new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff2d20', emissiveIntensity: 1.2 }));

  /* nose + front wing */
  const nose = part('frontWing', V(1.05, 0, 0));
  add(nose, loft([{ x: 2.66, y0: .205, y1: .262, w: .042, nt: 2.2, nb: 2.2 }, { x: 2.6, y0: .185, y1: .288, w: .082 }, { x: 2.42, y0: .175, y1: .335, w: .112, nt: 2.6 }, { x: 2.1, y0: .182, y1: .41, w: .134, nt: 2.8, nb: 3 }, { x: 1.745, y0: .195, y1: .491, w: .158, nt: 3, nb: 3 }], { n: 50, m: 56, capB: true }), mats.paint);
  const fwY = z => .088 + .055 * Math.exp(-Math.pow(z / .2, 2)) * 0 + .03 * Math.pow(Math.abs(z) / .9, 3);
  const span = [-.9, -.62, -.34, -.12, 0, .12, .34, .62, .9];
  add(nose, wing(span.map(z => ({ z, lx: 2.84 - .2 * Math.pow(Math.abs(z) / .9, 1.7), y: fwY(z), c: .33, a: .05 })), { t: .07, camber: .07, seg: 90 }), mats.carbon);
  const flapsF = [];
  for (const s of [1, -1]) {
    const zs = [.13, .3, .55, .78, .895].map(z => z * s); if (s < 0) zs.reverse();
    const lx = z => 2.555 - .19 * Math.pow(Math.abs(z) / .9, 1.7), piv = new THREE.Group(); piv.position.set(2.5, .16, 0);
    const mk = (dx, dy, c, a, mat) => { const g = wing(zs.map(z => ({ z, lx: lx(z) + dx, y: fwY(z) + dy, c: c * (1 - .18 * Math.pow(Math.abs(z) / .9, 4)), a: a * (.75 + .25 * Math.sin(Math.abs(z) / .9 * Math.PI)) })), { t: .055, camber: .1, seg: 50 }); return g; };
    const g = mk(0, .052, .3, .42); g.translate(-2.5, -.16, 0); const m = new THREE.Mesh(g, mats.red); piv.add(m);
    const e = tube(zs.map(z => V(lx(z) - .285 * Math.cos(.42), fwY(z) + .052 + .3 * Math.sin(.42) * (.75 + .25 * Math.sin(Math.abs(z) / .9 * Math.PI)), z)), .0035, { seg: 40, rad: 6 }); e.translate(-2.5, -.16, 0); piv.add(new THREE.Mesh(e, mats.white));
    nose.add(piv); flapsF.push(piv);
  }
  add(nose, both(s => plate([[2.62, .062], [2.68, .1], [2.5, .235, .06], [2.2, .27, .05], [2.12, .24], [2.1, .062]], s * .905, .012)), mats.red);
  add(nose, both(s => { const g = plate([[2.6, 0], [2.6, .09], [2.12, .09], [2.05, 0]], 0, .008); g.rotateX(s * Math.PI / 2); g.translate(0, .066, s * .905); return g; }), mats.carbon);
  add(nose, both(s => plate([[2.76, .1], [2.62, .23], [2.4, .23], [2.5, .1]], s * .07, .012)), mats.carbon);

  /* engine cover */
  const cover = part('cover', V(-.1, .85, 0));
  const ec = loft([{ x: -.2, y0: .69, y1: .965, w: .125, ym: .5, nt: 2.5, nb: 2.2 }, { x: -.42, y0: .56, y1: .972, w: .19, ym: .42, nt: 2.3 }, { x: -.8, y0: .4, y1: .925, w: .25, ym: .34, nt: 1.9 }, { x: -1.2, y0: .33, y1: .8, w: .225, ym: .3, nt: 1.75 }, { x: -1.6, y0: .27, y1: .62, w: .155, ym: .35, nt: 1.8 }, { x: -2.0, y0: .24, y1: .445, w: .092, ym: .45, nt: 2 }, { x: -2.24, y0: .27, y1: .37, w: .05, nt: 2.2, nb: 2.2 }], { n: 90, m: 56, capA: false }); add(cover, ec, mats.paint);
  add(cover, intake(ec, .3, .14, 1), mats.dark);
  add(cover, plate([[-.72, .9], [-1.15, .93, .1], [-1.95, .68, .08], [-2.02, .45], [-1.5, .55], [-1.0, .8]], 0, .008), mats.paint);
  const cam = new RoundedBoxGeometry(.13, .035, .2, 3, .015); cam.translate(-.36, 1.0, 0); add(cover, cam, mats.red); const cs = new THREE.CylinderGeometry(.012, .018, .05, 10); cs.translate(-.36, .98, 0); add(cover, cs, mats.dark);

  /* sidepods */
  const podSt = [{ x: .43, y0: .375, y1: .6, w: .175, zc: .5, ym: .62, nt: 4, nb: 3 }, { x: .3, y0: .33, y1: .618, w: .2, zc: .505, ym: .66, nt: 3.6, nb: 2.2 }, { x: 0, y0: .23, y1: .622, w: .225, zc: .5, ym: .7, nt: 3.2, nb: 1.7 }, { x: -.45, y0: .13, y1: .585, w: .24, zc: .475, ym: .7, nt: 2.8, nb: 1.55 }, { x: -.95, y0: .1, y1: .47, w: .235, zc: .4, ym: .6, nt: 2.4, nb: 1.7 }, { x: -1.4, y0: .1, y1: .33, w: .175, zc: .29, ym: .5, nt: 2.2, nb: 2 }, { x: -1.85, y0: .115, y1: .225, w: .09, zc: .18, nt: 2.2, nb: 2.2 }];
  for (const [nm, s] of [['podR', 1], ['podL', -1]]) {
    const p = part(nm, V(0, .1, s * .85)); const g = loft(podSt, { n: 80, m: 52, side: s, capA: false }); add(p, g, mats.paint); add(p, intake(g, .32, .11, 1), mats.dark);
    const vane = tube([V(.5, .62, s * .34), V(.52, .635, s * .52), V(.5, .6, s * .71), V(.47, .42, s * .74)], .011, { seg: 30, rad: 8 }); vane.scale(1, 1, 1); add(p, vane, mats.carbonPlain);
    const lou = []; for (let i = 0; i < 7; i++) { const b = new RoundedBoxGeometry(.012, .006, .15, 1, .002); b.rotateZ(.5); b.rotateY(s * -.25); b.translate(-.42 - i * .07, .592 - Math.pow(i, 1.75) * .0036, s * .46 - s * i * .012); lou.push(b); } add(p, lou, mats.dark);
    const stalk = arm(V(.7, .635, s * .27), V(.68, .68, s * .56), .03, .01); add(p, stalk, mats.carbonPlain);
    const mir = new RoundedBoxGeometry(.075, .062, .165, 4, .024); mir.translate(.68, .69, s * .6); add(p, mir, mats.red); const mg = new RoundedBoxGeometry(.004, .046, .14, 2, .002); mg.translate(.641, .69, s * .6); add(p, mg, mats.glass);
  }

  /* floor, bargeboards, diffuser */
  const floor = part('floor', V(0, -.42, 0));
  const fl = new THREE.Shape(); const hp = [[1.12, .06], [1.0, .2], [.78, .5], [.62, .7], [.4, .755], [-.9, .755], [-1.12, .7], [-1.26, .56], [-1.36, .5], [-1.7, .49]];
  fl.moveTo(1.14, 0); fl.splineThru(hp.slice(0, 5).map(p => new THREE.Vector2(...p))); hp.slice(5).forEach(p => fl.lineTo(...p)); hp.slice().reverse().forEach(([x, z]) => fl.lineTo(x, -z)); fl.closePath();
  const fg = new THREE.ExtrudeGeometry(fl, { depth: .014, bevelEnabled: true, bevelSize: .006, bevelThickness: .005, bevelSegments: 2, curveSegments: 24 }); fg.rotateX(Math.PI / 2); fg.translate(0, .078, 0); add(floor, fg, mats.carbon);
  add(floor, both(s => tube([V(.62, .085, s * .72), V(.3, .095, s * .768), V(-.4, .09, s * .77), V(-.95, .088, s * .765)], .009, { rad: 8 })), mats.red);
  add(floor, both(s => [0, 1, 2].map(i => { const g = plate([[.92 - i * .1, .08], [.86 - i * .1, .3 - i * .02, .06], [.62 - i * .1, .33 - i * .03, .05], [.5 - i * .08, .08]], 0, .008); g.rotateY(-s * .16); g.translate(0, 0, s * (.42 + i * .1)); return g; })), mats.carbon);
  const df = new THREE.BufferGeometry(), dp = [], di = []; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 16; j++) { const t = i / 20, z = lerp(-.5, .5, j / 16); dp.push(-1.55 - t * .78, .07 + .27 * Math.pow(t, 1.7) * (1 - .12 * Math.pow(Math.abs(z) / .5, 4)), z); } for (let i = 0; i < 20; i++) for (let j = 0; j < 16; j++) { const a = i * 17 + j; di.push(a, a + 1, a + 17, a + 1, a + 18, a + 17); } df.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); df.setIndex(di); df.computeVertexNormals(); add(floor, df, mats.carbon);
  add(floor, [-.5, -.3, -.12, .12, .3, .5].map(z => plate([[-1.62, .045], [-1.62, .075], [-2.0, .16, .1], [-2.33, .34], [-2.35, .09], [-2.2, .05]], z, .007)), mats.carbon);
  const plank = new RoundedBoxGeometry(3.0, .012, .3, 2, .004); plank.translate(-.35, .058, 0); add(floor, plank, new THREE.MeshStandardMaterial({ color: '#4a3b2c', roughness: .8 }));

  /* rear wing */
  const rw = part('rearWing', V(-1.0, .35, 0));
  const zR = [-.505, -.25, 0, .25, .505]; const flapsR = [];
  add(rw, wing(zR.map(z => ({ z, lx: -2.06, y: .755 + .018 * Math.cos(z * 3), c: .24, a: .12 })), { t: .1, camber: .1 }), mats.carbon);
  [[-2.255, .8, .165, .62], [-2.375, .895, .15, .92]].forEach(([x, y, c, a], i) => { const p = new THREE.Group(); p.position.set(x, y, 0); p.add(new THREE.Mesh(wing(zR.map(z => ({ z, lx: 0, y: 0, c, a: 0 })), { t: .08, camber: .1 }), mats.red)); if (i) p.add(new THREE.Mesh(tube([V(-c, 0, -.5), V(-c, 0, .5)], .004, { seg: 2, rad: 6 }), mats.white)); p.userData.a = a; rw.add(p); flapsR.push(p); });
  add(rw, both(s => plate([[-1.98, .7, .05], [-2.0, .96, .07], [-2.5, 1.0, .06], [-2.5, .72, .1], [-2.36, .5, .07], [-2.2, .5, .06], [-2.12, .66, .1]], s * .512, .012, .04)), mats.red);
  add(rw, both(s => plate([[-1.98, .86], [-1.99, .885], [-2.51, .925], [-2.515, .9]], s * .5215, .004, .004)), mats.white);
  add(rw, both(s => tube([V(-1.95, .36, s * .05), V(-1.97, .62, s * .055), V(-2.03, .8, s * .06), V(-2.16, .815, s * .06), V(-2.17, .775, s * .06)], .013, { seg: 40 })), mats.carbonPlain);

  /* halo */
  const halo = part('halo', V(0, .62, 0));
  const hp3 = s => [V(-.24, .735, s * .285), V(-.05, .82, s * .3), V(.3, .885, s * .272), V(.6, .888, s * .17), V(.745, .876, s * .05)];
  add(halo, tube([...hp3(1), ...hp3(-1).reverse()], .027, { seg: 120, rad: 16 }), mats.carbon);
  add(halo, tube([V(.76, .872, 0), V(.85, .82, 0), V(.98, .72, 0), V(1.06, .615, 0)], .02, { seg: 30, rad: 14 }), mats.carbon);
  add(halo, tube([V(.52, .918, .2), V(.72, .905, .07), V(.72, .905, -.07), V(.52, .918, -.2)], .008, { seg: 40, rad: 8 }), mats.red);

  /* power unit: hidden until the car comes apart */
  const pu = part('power', V(0, 0, 0));
  const blk = [new RoundedBoxGeometry(.5, .2, .22, 3, .03)]; blk[0].translate(-.78, .25, 0);
  for (const s of [1, -1]) { const b = new RoundedBoxGeometry(.46, .11, .13, 3, .025); b.rotateX(s * .7); b.translate(-.78, .385, s * .13); blk.push(b); } add(pu, blk, mats.alu);
  add(pu, both(s => { const b = new RoundedBoxGeometry(.42, .03, .1, 3, .012); b.rotateX(s * .7); b.translate(-.78, .435, s * .18); return b; }), mats.red);
  add(pu, both(s => [0, 1, 2].map(i => tube([V(-.62 - i * .15, .36, s * .2), V(-.66 - i * .15, .35, s * .25), V(-.86 - i * .1, .4, s * .22), V(-1.05, .46, s * .15), V(-1.14, .5, s * .06)], .02, { seg: 40, rad: 10 }))), mats.hot);
  const tb = new THREE.TorusGeometry(.075, .036, 14, 30); tb.rotateY(Math.PI / 2); tb.translate(-1.16, .5, 0); const tc = new THREE.CylinderGeometry(.045, .07, .09, 24); tc.rotateZ(Math.PI / 2); tc.translate(-1.16, .5, 0); add(pu, [tb, tc], mats.metal);
  add(pu, tube([V(-1.2, .5, 0), V(-1.6, .47, 0), V(-2.0, .41, 0), V(-2.28, .395, 0)], .042, { seg: 30, rad: 16 }), mats.hot);
  const pl = new RoundedBoxGeometry(.42, .1, .2, 4, .04); pl.translate(-.76, .53, 0); add(pu, pl, mats.carbon);
  const gb = loft([{ x: -1.1, y0: .13, y1: .4, w: .14 }, { x: -1.6, y0: .15, y1: .36, w: .1 }, { x: -2.1, y0: .2, y1: .34, w: .06 }], { n: 20, m: 32 }); add(pu, gb, mats.carbonPlain);
  const batt = part('battery', V(0, 0, 0)); const bt = new RoundedBoxGeometry(.4, .17, .42, 3, .03); bt.translate(-.2, .2, 0); add(batt, bt, mats.alu);
  add(batt, [-.12, 0, .12].map(z => { const g = new RoundedBoxGeometry(.36, .02, .085, 2, .008); g.translate(-.2, .295, z); return g; }), mats.red);
  const mg = new THREE.CylinderGeometry(.065, .065, .2, 28); mg.rotateZ(Math.PI / 2); mg.translate(-.6, .15, .17); add(batt, mg, mats.metal);
  add(batt, [0, .035].map(o => tube([V(-.32, .27 - o, .14), V(-.42, .3 - o, .2), V(-.5, .22 - o, .2), V(-.55, .17, .17)], .011, { seg: 30, rad: 8 })), mats.cable);

  /* suspension */
  const sus = part('suspension', V(0, 0, 0)); const S = [];
  for (const s of [1, -1]) {
    const h = V(1.7, 0, s * .66), up = V(1.68, .5, s * .67), lo = V(1.72, .2, s * .67);
    S.push(arm(V(1.98, .4, s * .12), up), arm(V(1.44, .5, s * .17), up), arm(V(1.98, .24, s * .12), lo), arm(V(1.4, .21, s * .17), lo), arm(V(1.62, .47, s * .15), V(1.7, .24, s * .64), .032, .016), arm(V(1.86, .33, s * .14), V(1.86, .34, s * .66), .03, .014));
    const ru = V(-1.68, .49, s * .62), rl = V(-1.7, .19, s * .62);
    S.push(arm(V(-1.38, .36, s * .15), ru), arm(V(-1.95, .33, s * .08), ru), arm(V(-1.3, .17, s * .2), rl, .06), arm(V(-1.98, .21, s * .08), rl), arm(V(-1.5, .2, s * .12), V(-1.68, .45, s * .6), .03, .016), arm(V(-1.7, .27, s * .08), V(-1.7, .345, s * .72), .05, .05));
  }
  add(sus, S, mats.carbonPlain);
  const lamp = new RoundedBoxGeometry(.03, .1, .05, 3, .01); lamp.translate(-2.36, .3, 0); const lampMesh = add(sus, lamp, mats.lamp); const lb = new RoundedBoxGeometry(.22, .11, .07, 3, .02); lb.translate(-2.25, .3, 0); add(sus, lb, mats.carbonPlain);
  add(sus, both(s => { const g = new RoundedBoxGeometry(.012, .1, .02, 2, .004); g.translate(-2.515, .82, s * .512); return g; }), mats.lamp);

  /* wheels */
  const wall = sidewallTexture(font), wheels = [];
  [['FR', 1.7, .81, .14, 1], ['FL', 1.7, -.81, .14, -1], ['RR', -1.7, .765, .185, 1], ['RL', -1.7, -.765, .185, -1]].forEach(([n, x, z, hw, s]) => {
    const w = buildWheel(hw, mats, wall), steer = new THREE.Group(); if (s < 0) w.g.rotation.y = Math.PI; steer.add(w.g); steer.position.set(x, .355, z); steer.name = n; car.add(steer);
    steer.userData = { home: steer.position.clone(), dir: V(x > 0 ? .35 : -.35, 0, s * .75), s }; wheels.push({ steer, ...w, s, front: x > 0 });
  });

  const state = { aero: 0 };
  const api = {
    car, parts, wheels, mats, lamp: lampMesh, state,
    setAero(t) { state.aero = t; flapsR.forEach(p => { p.rotation.z = -lerp(p.userData.a, .07, t); }); flapsF.forEach(p => { p.rotation.z = lerp(0, .3, t); }); },
    explode(t, k = 1) {
      for (const p of Object.values(parts)) p.position.copy(p.userData.dir).multiplyScalar(t * k);
      wheels.forEach(w => w.steer.position.copy(w.steer.userData.home).addScaledVector(w.steer.userData.dir, t * k));
      parts.driver.visible = true;
    },
    spin(d) { wheels.forEach(w => { w.spin.rotation.z -= d * w.s; }); },
    steer(a) { wheels.forEach(w => { if (w.front) w.steer.rotation.y = a; }); },
    brakes(v) { wheels.forEach(w => { w.brake.material.emissiveIntensity = v * .95; }); }
  };
  api.setAero(0);
  return api;
}

/* studio light: long softboxes in a black room, baked to an environment map */
export function studioEnv(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#0b0b0c');
  const box = (w, h, x, y, z, i, c = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box(14, 1.6, 0, 7, 2.2, 9); box(14, .7, 0, 7, -2.6, 7); box(9, 1.2, 0, 2.4, 8, 5); box(9, 1.2, 0, 2.4, -8, 4); box(1.2, 5, 9, 2.5, 3, 6); box(1.2, 5, -9, 2.5, -3, 5, '#ffd9d2'); box(20, 20, 0, -6, 0, .12);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
