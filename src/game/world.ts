import * as THREE from 'three';
import { TOWNS, ROADS, WORLD, TOWN_BY_ID, type TownId, type TownDef } from './data';
import { TEX } from './textures';
import { B, blob, mats, mulberry32, ss, clamp, angDiff } from './build';

// ============================================================ ضوضاء
function ihash(x: number, z: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function vnoise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = ihash(ix, iz), b = ihash(ix + 1, iz), c = ihash(ix, iz + 1), d = ihash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, oct = 4) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, z * f) * 2 - 1); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const ridge = (x: number, z: number) => 1 - Math.abs(fbm(x, z, 4));

// ============================================================ الطرق
export interface RoadPath { a: TownId; b: TownId; pts: { x: number; z: number }[]; bbox: number[]; len: number }
export const LAKES = [{ x: 80, z: -70, r: 42 }, { x: -200, z: -10, r: 32 }, { x: 150, z: 5, r: 28 }];
export const ROAD_PATHS: RoadPath[] = [];
(function buildRoads() {
  ROADS.forEach(([a, b], k) => {
    const A = TOWN_BY_ID[a], Bt = TOWN_BY_ID[b];
    const dx = Bt.x - A.x, dz = Bt.z - A.z, dist = Math.hypot(dx, dz);
    const px = -dz / dist, pz = dx / dist;
    const off = (ihash(k * 13, 77) - 0.5) * 90;
    const cx = (A.x + Bt.x) / 2 + px * off, cz = (A.z + Bt.z) / 2 + pz * off;
    const N = Math.ceil(dist / 7);
    const pts: { x: number; z: number }[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      let x = u * u * A.x + 2 * u * t * cx + t * t * Bt.x, z = u * u * A.z + 2 * u * t * cz + t * t * Bt.z;
      const w = Math.sin(Math.PI * t) * 9 * fbm(t * 9 + k * 31, k * 7.1, 3);
      x += px * w; z += pz * w;
      for (const l of LAKES) { const d = Math.hypot(x - l.x, z - l.z); if (d < l.r + 14) { x = l.x + ((x - l.x) / d) * (l.r + 14); z = l.z + ((z - l.z) / d) * (l.r + 14); } }
      pts.push({ x, z });
    }
    let len = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < pts.length; i++) {
      if (i) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      x0 = Math.min(x0, pts[i].x); x1 = Math.max(x1, pts[i].x); z0 = Math.min(z0, pts[i].z); z1 = Math.max(z1, pts[i].z);
    }
    ROAD_PATHS.push({ a, b, pts, len, bbox: [x0 - 40, z0 - 40, x1 + 40, z1 + 40] });
  });
})();

export function roadDist(x: number, z: number) {
  let best = 1e9;
  for (const r of ROAD_PATHS) {
    const bb = r.bbox;
    if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue;
    const p = r.pts;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1].x, az = p[i - 1].z, bx = p[i].x - ax, bz = p[i].z - az;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      const d = Math.hypot(x - ax - bx * t, z - az - bz * t);
      if (d < best) best = d;
    }
  }
  return best;
}
export interface RoadHit { d: number; road: number; i: number; px: number; pz: number; dx: number; dz: number }
export function nearestRoad(x: number, z: number): RoadHit | null {
  let best: RoadHit | null = null;
  ROAD_PATHS.forEach((r, ri) => {
    const p = r.pts;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1].x, az = p[i - 1].z, bx = p[i].x - ax, bz = p[i].z - az;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      const qx = ax + bx * t, qz = az + bz * t, d = Math.hypot(x - qx, z - qz);
      if (!best || d < best.d) { const l = Math.hypot(bx, bz); best = { d, road: ri, i, px: qx, pz: qz, dx: bx / l, dz: bz / l }; }
    }
  });
  return best;
}
/** نقطة على الطريق تبعد `ahead` متراً من الموضع الحالي باتجاه معيّن */
export function roadAhead(hit: RoadHit, dirSign: number, ahead: number) {
  const p = ROAD_PATHS[hit.road].pts;
  let i = hit.i, px = hit.px, pz = hit.pz, left = ahead;
  for (let guard = 0; guard < 200; guard++) {
    const ni = dirSign > 0 ? i : i - 1;
    if (ni < 0 || ni >= p.length) break;
    const tx = p[ni].x, tz = p[ni].z, seg = Math.hypot(tx - px, tz - pz);
    if (seg >= left) { const t = left / (seg || 1); return { x: px + (tx - px) * t, z: pz + (tz - pz) * t }; }
    left -= seg; px = tx; pz = tz; i += dirSign > 0 ? 1 : -1;
    if (i < 1) i = 1; if (i >= p.length) i = p.length - 1;
    if ((dirSign > 0 && ni >= p.length - 1) || (dirSign < 0 && ni <= 0)) break;
  }
  return { x: px, z: pz };
}

// ============================================================ الارتفاعات
function baseH(x: number, z: number) {
  let h = 9 + fbm(x * 0.0032 + 11.3, z * 0.0032 + 7.7, 3) * 8;
  const iron = Math.max(0, 1 - Math.hypot(x - 345, z + 300) / 240);
  h += ss(0, 1, iron) * (10 + 38 * ridge(x * 0.007 + 3, z * 0.007 + 9));
  const frost = Math.max(0, 1 - Math.hypot(x - 60, z + 420) / 200);
  h += ss(0, 1, frost) * (8 + 14 * ridge(x * 0.008, z * 0.008 + 4));
  const des = Math.max(0, 1 - Math.hypot(x - 300, z - 120) / 230);
  h += ss(0, 1, des) * (-3 + Math.sin(x * 0.03 + fbm(x * 0.01, z * 0.01, 2) * 6) * 2.2 + Math.sin(z * 0.021 + x * 0.012) * 1.5);
  for (const l of LAKES) { const d = Math.hypot(x - l.x, z - l.z); h -= 15 * (1 - ss(l.r * 0.55, l.r * 1.05, d)); }
  const e = Math.max(Math.abs(x), Math.abs(z)) / WORLD.half;
  h += (-14 - h) * ss(0.8, 0.98, e);
  return h;
}
export const TOWN_H: Record<string, number> = {};
for (const t of TOWNS) TOWN_H[t.id] = clamp(baseH(t.x, t.z), 5, 34);

export function H(x: number, z: number) {
  const b = baseH(x, z);
  const rd = roadDist(x, z);
  const m = 1 - ss(5, 24, rd);
  const det = (fbm(x * 0.045, z * 0.045, 3) * 2.0 + fbm(x * 0.15, z * 0.15, 2) * 0.45) * (1 - 0.93 * m);
  let h = b + det;
  for (const t of TOWNS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 115) { const k = 1 - ss(58, 115, d); h += (TOWN_H[t.id] - h) * k; }
  }
  return h;
}
export function townDist(x: number, z: number) {
  let best = 1e9, which: TownDef = TOWNS[0];
  for (const t of TOWNS) { const d = Math.hypot(x - t.x, z - t.z); if (d < best) { best = d; which = t; } }
  return { d: best, town: which };
}
export function biomeW(x: number, z: number) {
  const d = (id: TownId) => Math.hypot(x - TOWN_BY_ID[id].x, z - TOWN_BY_ID[id].z);
  return {
    desert: 1 - ss(130, 250, d('dunereach')),
    snow: 1 - ss(100, 220, d('frostgate')),
    forest: 1 - ss(90, 230, d('elderwood')),
    mountain: 1 - ss(80, 250, Math.hypot(x - 320, z + 250)),
  };
}

// ============================================================ تصميم المدن (أماكن البيوت)
export interface Slot { x: number; z: number; ry: number; ang: number }
export interface TownLayout { t: TownDef; y: number; roadAngles: number[]; market: Slot; second: Slot; plot: Slot; landmark: Slot; shore?: { x: number; z: number }; plazaR: number }
export const LAYOUT: Record<string, TownLayout> = {};
for (const t of TOWNS) {
  const roadAngles: number[] = [];
  for (const r of ROAD_PATHS) {
    if (r.a !== t.id && r.b !== t.id) continue;
    const pts = r.a === t.id ? r.pts : [...r.pts].reverse();
    const p = pts.find((q) => Math.hypot(q.x - t.x, q.z - t.z) > 30) || pts[4];
    roadAngles.push(Math.atan2(p.z - t.z, p.x - t.x));
  }
  const chosen: number[] = [];
  const pick = (radius: number, wRoad: number, wChosen: number): Slot => {
    let best = 0, bs = -1;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      let s = 9;
      for (const ra of roadAngles) s = Math.min(s, Math.abs(angDiff(a, ra)) * wRoad);
      for (const c of chosen) s = Math.min(s, Math.abs(angDiff(a, c)) * wChosen);
      // ابتعد عن البحر
      const px = t.x + Math.cos(a) * radius, pz = t.z + Math.sin(a) * radius;
      if (H(px, pz) < 1.5) s = -1;
      if (s > bs) { bs = s; best = a; }
    }
    chosen.push(best);
    const x = t.x + Math.cos(best) * radius, z = t.z + Math.sin(best) * radius;
    return { x, z, ang: best, ry: Math.atan2(t.x - x, t.z - z) };
  };
  const market = pick(27, 1.4, 0.9), second = pick(27, 1.4, 0.9), plot = pick(40, 1.2, 0.8), landmark = pick(54, 1.0, 0.7);
  const L: TownLayout = { t, y: TOWN_H[t.id], roadAngles, market, second, plot, landmark, plazaR: 16 };
  if (t.biome === 'coast') {
    let x = t.x; while (H(x, t.z) > 0.3 && x > -430) x -= 2;
    L.shore = { x, z: t.z };
    L.landmark = { x: x + 14, z: t.z - 26, ang: 0, ry: Math.PI / 2 };
  }
  LAYOUT[t.id] = L;
}

// ============================================================ تصادمات
export class Colliders {
  cell = 12; map = new Map<number, number[]>(); c: number[] = [];
  boxes: { x: number; z: number; hw: number; hd: number; co: number; si: number }[] = [];
  key(ix: number, iz: number) { return ix * 6007 + iz; }
  addCircle(x: number, z: number, r: number) {
    const idx = this.c.length / 3; this.c.push(x, z, r);
    for (let ix = Math.floor((x - r) / this.cell); ix <= Math.floor((x + r) / this.cell); ix++)
      for (let iz = Math.floor((z - r) / this.cell); iz <= Math.floor((z + r) / this.cell); iz++) {
        const k = this.key(ix, iz); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(idx);
      }
  }
  addBox(x: number, z: number, hw: number, hd: number, ry: number) { this.boxes.push({ x, z, hw, hd, co: Math.cos(ry), si: Math.sin(ry) }); }
  /** يدفع الدائرة خارج العوائق. يعيد true إذا حدث تصادم */
  resolve(p: { x: number; z: number }, r: number, extra?: { x: number; z: number; r: number }[]) {
    let hit = false;
    const ix = Math.floor(p.x / this.cell), iz = Math.floor(p.z / this.cell);
    for (let a = ix - 1; a <= ix + 1; a++) for (let b = iz - 1; b <= iz + 1; b++) {
      const l = this.map.get(this.key(a, b)); if (!l) continue;
      for (const i of l) {
        const cx = this.c[i * 3], cz = this.c[i * 3 + 1], cr = this.c[i * 3 + 2] + r;
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 < cr * cr) { const d = Math.sqrt(d2) || 0.001; p.x = cx + (dx / d) * cr; p.z = cz + (dz / d) * cr; hit = true; }
      }
    }
    for (const bx of this.boxes) {
      const dx = p.x - bx.x, dz = p.z - bx.z;
      if (Math.abs(dx) > bx.hw + r + 8 && Math.abs(dz) > bx.hw + r + 8) { if (Math.abs(dx) + Math.abs(dz) > 40) continue; }
      const lx = dx * bx.co - dz * bx.si, lz = dx * bx.si + dz * bx.co;
      const qx = clamp(lx, -bx.hw, bx.hw), qz = clamp(lz, -bx.hd, bx.hd);
      const ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (d2 < r * r) {
        let nx: number, nz: number, push: number;
        if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; push = r - d; }
        else { const px = bx.hw - Math.abs(lx), pz = bx.hd - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + r; } }
        const wx = nx * bx.co + nz * bx.si, wz = -nx * bx.si + nz * bx.co;
        p.x += wx * push; p.z += wz * push; hit = true;
      }
    }
    if (extra) for (const e of extra) {
      const dx = p.x - e.x, dz = p.z - e.z, cr = e.r + r, d2 = dx * dx + dz * dz;
      if (d2 < cr * cr) { const d = Math.sqrt(d2) || 0.001; p.x = e.x + (dx / d) * cr; p.z = e.z + (dz / d) * cr; hit = true; }
    }
    return hit;
  }
}

// ============================================================ التضاريس
function makeMaskTexture() {
  const S = 2048, k = S / (WORLD.half * 2);
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  x.lineCap = 'round'; x.lineJoin = 'round';
  const X = (v: number) => (v + WORLD.half) * k;
  x.globalCompositeOperation = 'lighter';
  for (const r of ROAD_PATHS) {
    for (const [w, a] of [[15, 0.28], [11.5, 0.5], [8.6, 1]] as const) {
      x.strokeStyle = `rgba(255,0,0,${a})`; x.lineWidth = w * k;
      x.beginPath(); r.pts.forEach((p, i) => (i ? x.lineTo(X(p.x), X(p.z)) : x.moveTo(X(p.x), X(p.z)))); x.stroke();
    }
  }
  for (const t of TOWNS) {
    const g = x.createRadialGradient(X(t.x), X(t.z), 0, X(t.x), X(t.z), 36 * k);
    g.addColorStop(0, 'rgba(255,0,0,0.9)'); g.addColorStop(0.7, 'rgba(255,0,0,0.55)'); g.addColorStop(1, 'rgba(255,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.arc(X(t.x), X(t.z), 36 * k, 0, 7); x.fill();
    const g2 = x.createRadialGradient(X(t.x), X(t.z), 0, X(t.x), X(t.z), 17 * k);
    g2.addColorStop(0, 'rgba(0,255,0,1)'); g2.addColorStop(0.88, 'rgba(0,255,0,1)'); g2.addColorStop(1, 'rgba(0,255,0,0)');
    x.fillStyle = g2; x.beginPath(); x.arc(X(t.x), X(t.z), 17 * k, 0, 7); x.fill();
  }
  // مساحات مرصوفة أمام البيوت
  for (const t of TOWNS) {
    const L = LAYOUT[t.id];
    for (const s of [L.market, L.second]) {
      const g = x.createRadialGradient(X(s.x), X(s.z), 0, X(s.x), X(s.z), 9 * k);
      g.addColorStop(0, 'rgba(0,255,0,0.9)'); g.addColorStop(0.7, 'rgba(0,255,0,0.7)'); g.addColorStop(1, 'rgba(0,255,0,0)');
      x.fillStyle = g; x.beginPath(); x.arc(X(s.x), X(s.z), 9 * k, 0, 7); x.fill();
    }
    x.strokeStyle = 'rgba(0,255,0,0.85)'; x.lineWidth = 3.2 * k;
    for (const s of [L.market, L.second]) { x.beginPath(); x.moveTo(X(t.x), X(t.z)); x.lineTo(X(s.x), X(s.z)); x.stroke(); }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function buildTerrain() {
  const SEG = 384, size = WORLD.half * 2, n = SEG + 1;
  const pos = new Float32Array(n * n * 3), splat = new Float32Array(n * n * 4), gt = new Float32Array(n * n * 3);
  const idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -WORLD.half + (i / SEG) * size, z = -WORLD.half + (j / SEG) * size, k = j * n + i;
    pos[k * 3] = x; pos[k * 3 + 1] = H(x, z); pos[k * 3 + 2] = z;
    const b = biomeW(x, z);
    splat[k * 4] = b.desert; splat[k * 4 + 1] = b.snow; splat[k * 4 + 2] = b.forest;
    const nz = fbm(x * 0.02, z * 0.02, 3) * 0.5 + 0.5;
    const meadow = [1.05 + (nz - 0.5) * 0.35, 1.6 + (nz - 0.5) * 0.5, 0.62];
    const forest = [0.55, 1.0 + (nz - 0.5) * 0.3, 0.46];
    const dry = [1.35, 1.3, 0.62];
    const f = ss(0, 1, b.forest), dd = ss(0.1, 0.9, b.desert);
    for (let c = 0; c < 3; c++) gt[k * 3 + c] = (meadow[c] * (1 - f) + forest[c] * f) * (1 - dd * 0.6) + dry[c] * dd * 0.6;
  }
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  g.setAttribute('gtint', new THREE.BufferAttribute(gt, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const mask = makeMaskTexture();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tGrass = { value: TEX.grass }; sh.uniforms.tDirt = { value: TEX.dirt }; sh.uniforms.tSand = { value: TEX.sand };
    sh.uniforms.tSnow = { value: TEX.snow }; sh.uniforms.tRock = { value: TEX.rock }; sh.uniforms.tCobble = { value: TEX.cobble }; sh.uniforms.tMask = { value: mask };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat; attribute vec3 gtint; varying vec4 vSplat; varying vec3 vGt; varying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vGt = gtint; vWPos = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass, tDirt, tSand, tSnow, tRock, tCobble, tMask;
varying vec4 vSplat; varying vec3 vGt; varying vec3 vWPos; varying vec3 vWN;
vec3 trip(sampler2D t, vec2 p){ return texture2D(t,p).rgb*0.62 + texture2D(t,p*0.19+vec2(.31,.17)).rgb*0.52; }`)
      .replace('#include <map_fragment>', `
vec2 wp = vWPos.xz;
vec4 mk = texture2D(tMask, (wp + 440.0)/880.0);
vec3 cg = trip(tGrass, wp*0.11) * vGt;
vec3 cs = trip(tSand, wp*0.07) * 1.05;
vec3 cn = trip(tSnow, wp*0.09) * 1.55;
vec3 cr = trip(tRock, wp*0.06) * 1.1;
vec3 cd = trip(tDirt, wp*0.15) * 0.9;
vec3 cc = texture2D(tCobble, wp*0.24).rgb * 1.2;
float sandA = max(vSplat.x, smoothstep(3.0,1.5,vWPos.y));
vec3 col = mix(cg, cs, sandA);
float snowA = max(vSplat.y, smoothstep(42.,54., vWPos.y));
col = mix(col, cn, snowA);
float slope = 1.0 - normalize(vWN).y;
float rockA = max(smoothstep(0.2,0.36,slope), smoothstep(26.,36.,vWPos.y)*(1.0-snowA));
col = mix(col, cr, rockA * (1.0 - snowA*0.6));
col = mix(col, cd, clamp(mk.r*1.05,0.,1.));
col = mix(col, cc, mk.g);
diffuseColor.rgb = col;`);
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true; mesh.castShadow = false;
  return mesh;
}

export function buildWater() {
  const t = TEX.water;
  t.repeat.set(260, 260);
  const m = new THREE.MeshStandardMaterial({ color: 0x2f7f96, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.8, normalMap: t, normalScale: new THREE.Vector2(0.55, 0.55), depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3400), m);
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = WORLD.water - 0.05; mesh.receiveShadow = false;
  return mesh;
}

// ============================================================ السماء
const SKY_KEYS: [number, number, number][] = [
  [0, 0x050a1e, 0x0e1a38], [5, 0x0b1535, 0x3a3558], [6.3, 0x4a6a9a, 0xf0956a], [8, 0x4a90d8, 0xbcd8f0], [12, 0x2f7fd8, 0xa8d4f8],
  [16.5, 0x3a85d0, 0xc4d8e8], [18.3, 0x4a5a92, 0xf08a50], [19.5, 0x1a2250, 0x6a4a6a], [21, 0x070d24, 0x121e40], [24, 0x050a1e, 0x0e1a38],
];
export class Sky {
  mesh: THREE.Mesh; u: Record<string, { value: any }>; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; fog: THREE.Fog;
  /** أبعد مسافة نرسمها. الضباب ينتهي عندها تماماً فلا يظهر حدّ العالم مقطوعاً */
  viewDist = 320;
  clouds = new THREE.Group(); cloudData: { s: THREE.Sprite; a: number; r: number; sp: number }[] = [];
  night = 0; elev = 1; sunDir = new THREE.Vector3(); top = new THREE.Color(); hor = new THREE.Color();
  constructor(public scene: THREE.Scene) {
    this.u = {
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) }, topCol: { value: new THREE.Color() }, horCol: { value: new THREE.Color() },
      sunCol: { value: new THREE.Color(1, 0.9, 0.7) }, night: { value: 0 }, overcast: { value: 0 },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 sunDir, moonDir, topCol, horCol, sunCol; uniform float night, overcast; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir); float h = clamp(d.y,0.,1.);
  vec3 col = mix(horCol, topCol, pow(h,0.5));
  col = mix(col, horCol*0.55, clamp(-d.y*4.,0.,1.));
  float sd = max(dot(d,sunDir),0.);
  float clear = 1.0 - overcast;
  col += sunCol*(pow(sd,1200.)*9.0*clear + pow(sd,50.)*0.42*clear + pow(sd,5.)*0.14*(1.-night));
  float md = max(dot(d,moonDir),0.);
  col += vec3(0.9,0.93,1.0)*smoothstep(0.9992,0.9996,md)*night*1.3*clear + vec3(.25,.35,.6)*pow(md,80.)*0.25*night;
  vec3 sp = d*260.; vec3 id = floor(sp);
  float r = fract(sin(dot(id,vec3(12.9898,78.233,37.719)))*43758.5453);
  float dd = length(fract(sp)-0.5);
  col += vec3(1.0,0.95,0.9)*step(0.9935,r)*smoothstep(0.38,0.0,dd)*smoothstep(0.02,0.35,d.y)*night*clear*(0.5+0.8*r);
  float lum = dot(col, vec3(0.3,0.5,0.2));
  col = mix(col, vec3(lum)*0.82 + vec3(0.02,0.025,0.03), overcast*0.75);
  gl_FragColor = vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    // ضباب خطّي: يبدأ قريباً وينتهي عند حدّ النظر بالضبط، فلا يبان القطع
    this.fog = new THREE.Fog(0xaaccee, 150, this.viewDist);
    scene.fog = this.fog;
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x9ec4ff, 0x4a5a3a, 0.6);
    scene.add(this.hemi);
    // سحب
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx = cv.getContext('2d')!;
    for (let i = 0; i < 14; i++) {
      const x = 30 + Math.random() * 68, y = 50 + Math.random() * 28, r = 18 + Math.random() * 22;
      const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
    }
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 34; i++) {
      const sm = new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, opacity: 0.8 });
      const s = new THREE.Sprite(sm); const w = 220 + Math.random() * 280; s.scale.set(w, w * 0.45, 1);
      this.cloudData.push({ s, a: Math.random() * 6.28, r: 200 + Math.random() * 900, sp: 0.00004 + Math.random() * 0.00006 });
      s.position.y = 180 + Math.random() * 90; this.clouds.add(s);
    }
    scene.add(this.clouds);
  }
  update(hours: number, overcast: number, fogAmt: number, cam: THREE.Vector3, focus: THREE.Vector3, dt: number) {
    const h = hours % 24;
    const a = ((h - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a), 0.32).normalize();
    this.elev = this.sunDir.y;
    this.night = ss(0.1, -0.14, this.elev);
    let k = 0; while (k < SKY_KEYS.length - 2 && h > SKY_KEYS[k + 1][0]) k++;
    const k0 = SKY_KEYS[k], k1 = SKY_KEYS[k + 1], t = (h - k0[0]) / (k1[0] - k0[0]);
    this.top.set(k0[1]).lerp(new THREE.Color(k1[1]), t); this.hor.set(k0[2]).lerp(new THREE.Color(k1[2]), t);
    const grey = new THREE.Color(0x707a86).multiplyScalar(1 - this.night * 0.8);
    const top = this.top.clone().lerp(grey, overcast * 0.7), hor = this.hor.clone().lerp(grey, overcast * 0.75);
    this.u.topCol.value.copy(top); this.u.horCol.value.copy(hor);
    this.u.sunDir.value.copy(this.sunDir); this.u.moonDir.value.copy(this.sunDir).negate();
    const warm = 1 - ss(0.05, 0.35, this.elev);
    const sunCol = new THREE.Color(1, 0.96, 0.88).lerp(new THREE.Color(1, 0.5, 0.2), warm);
    this.u.sunCol.value.copy(sunCol); this.u.night.value = this.night; this.u.overcast.value = overcast;
    this.mesh.position.copy(cam);
    // الإضاءة
    const day = ss(-0.04, 0.25, this.elev);
    const moonUp = this.night;
    const dir = this.elev > -0.06 ? this.sunDir : this.sunDir.clone().negate();
    this.sun.position.copy(focus).addScaledVector(dir, 160); this.sun.target.position.copy(focus);
    this.sun.color.copy(this.elev > -0.06 ? sunCol : new THREE.Color(0x7a96d8));
    this.sun.intensity = this.elev > -0.06 ? 3.0 * day * (1 - overcast * 0.7) + 0.0 : 0.55 * moonUp * (1 - overcast * 0.5);
    if (this.elev > -0.06 && this.elev < 0.1) this.sun.intensity += 0.0;
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.35); this.hemi.groundColor.set(0x4a5a3a).multiplyScalar(0.3 + 0.7 * day);
    this.hemi.intensity = 0.2 + 0.55 * day + 0.15 * moonUp;
    this.scene.environmentIntensity = 0.1 + 0.5 * day * (1 - overcast * 0.5);
    // ضباب
    this.fog.color.copy(hor);
    const den = 0.0013 + overcast * 0.0012 + fogAmt * 0.0075 + this.night * 0.0004;
    const far = Math.min(this.viewDist, 1.73 / den);
    this.fog.far = far; this.fog.near = far * (0.62 - 0.3 * Math.min(1, fogAmt));
    // سحب
    const cloudTint = new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.12, 0.14, 0.22), this.night).lerp(new THREE.Color(1, 0.7, 0.5), warm * 0.5 * (1 - this.night));
    for (const c of this.cloudData) {
      c.a += c.sp * dt * 1000;
      c.s.position.x = cam.x + Math.cos(c.a) * c.r; c.s.position.z = cam.z + Math.sin(c.a) * c.r;
      const m = c.s.material as THREE.SpriteMaterial; m.color.copy(cloudTint).lerp(new THREE.Color(0.5, 0.52, 0.56), overcast * 0.7);
      m.opacity = 0.45 + overcast * 0.5;
    }
  }
}

// ============================================================ النباتات والصخور
export interface VegChunk { hi: THREE.InstancedMesh; lo: THREE.InstancedMesh | null; x: number; z: number; r: number; max: number }
/** قطع النباتات مقسّمة مكانياً، والمحرّك يخفي البعيد منها ويبدّل التفصيل حسب المسافة */
export const VEG_CHUNKS: VegChunk[] = [];
const CHUNK = 100;

export function buildVegetation(col: Colliders) {
  VEG_CHUNKS.length = 0;
  const group = new THREE.Group();
  const M = mats();
  const rnd = mulberry32(4242);
  const greens = [0x3f7a2f, 0x4c8a35, 0x356b2a, 0x5a9a3a];

  const oak = (low = false) => {
    const b = new B(); b.jitter = 0.05;
    b.cyl('plain', 0.22, 0.42, 3.2, 0, 0, 0, 0x5b4129, low ? 4 : 7);
    if (low) { b.geo('leaf', blob(2.6, 0, 0.3, 3), greens[0], 0, 4.2, 0); return b.merged(); }
    b.cyl('plain', 0.1, 0.18, 1.6, 0.5, 2.4, 0, 0x5b4129, 5, 0, 0, -0.9);
    b.cyl('plain', 0.1, 0.18, 1.4, -0.45, 2.6, 0.1, 0x5b4129, 5, 0, 0, 0.8);
    const s: [number, number, number, number][] = [[0, 4.4, 0, 2.3], [1.4, 3.8, 0.6, 1.7], [-1.3, 4.0, -0.7, 1.8], [0.2, 5.6, 0.3, 1.5], [-0.4, 3.7, 1.4, 1.5]];
    s.forEach(([x, y, z, r], i) => b.geo('leaf', blob(r, 1, 0.28, i + 3), greens[i % 4], x, y, z));
    return b.merged();
  };
  const pine = (snow: boolean, low = false) => {
    const b = new B(); b.jitter = 0.05;
    b.cyl('plain', 0.18, 0.34, 2.4, 0, 0, 0, 0x4a3524, low ? 4 : 6);
    const lv: [number, number, number][] = low ? [[2.4, 4.2, 1.9], [1.5, 3.2, 4.6]] : [[2.3, 2.8, 1.5], [1.85, 2.5, 3.1], [1.4, 2.2, 4.6], [0.9, 2.0, 6.0]];
    lv.forEach(([r, h, y], i) => {
      b.cone('leaf', r, h, 0, y, 0, i % 2 ? 0x2b5a35 : 0x244d2e, low ? 5 : 8);
      if (snow && !low) b.cone('leaf', r * 0.86, h * 0.55, 0, y + h * 0.5, 0, 0xf4f8ff, 8);
    });
    return b.merged();
  };
  const palm = (low = false) => {
    const b = new B(); b.jitter = 0.05;
    b.cyl('plain', 0.2, 0.32, 6, 0, 0, 0, 0x9a7a4a, low ? 4 : 7, 0, 0, 0.12);
    if (low) { b.box('leaf', 1.2, 0.08, 4, 0, 5.6, 1.6, 0x3d8a3a, 0, 0.45); b.box('leaf', 1.2, 0.08, 4, 0, 5.6, -1.6, 0x4a9a3a, 0, -0.45); return b.merged(); }
    for (let i = 0; i < 6; i++) b.cyl('plain', 0.34 - i * 0.02, 0.34 - i * 0.02, 0.08, -0.115 * i, i, 0, 0x6a4f30, 7, 0, 0, 0.12);
    b.push(-0.71, 5.95, 0);
    for (let i = 0; i < 9; i++) { b.push(0, 0, 0, (i / 9) * Math.PI * 2, 0); b.box('leaf', 0.8, 0.06, 3.6, 0, 0, 1.8, i % 2 ? 0x3d8a3a : 0x4a9a3a, 0, 0.5 + (i % 3) * 0.12); b.pop(); }
    b.sph('plain', 0.16, 0, -0.2, 0.2, 0x6a4a2a, 1, 1, 1, 6); b.sph('plain', 0.16, 0.2, -0.2, -0.1, 0x6a4a2a, 1, 1, 1, 6);
    b.pop();
    return b.merged();
  };
  const cactus = (low = false) => {
    const b = new B(); b.jitter = 0.05;
    if (low) { b.cyl('plain', 0.34, 0.36, 3.2, 0, 0, 0, 0x3f8a4a, 4); b.cyl('plain', 0.2, 0.2, 1.1, 0.95, 1.3, 0, 0x3f8a4a, 4); return b.merged(); }
    b.cyl('plain', 0.34, 0.36, 3.2, 0, 0, 0, 0x3f8a4a, 8); b.sph('plain', 0.34, 0, 3.2, 0, 0x3f8a4a, 1, 1, 1, 8);
    b.cyl('plain', 0.2, 0.2, 0.9, 0.55, 1.3, 0, 0x3f8a4a, 7, 0, 0, Math.PI / 2); b.cyl('plain', 0.2, 0.2, 1.1, 0.95, 1.3, 0, 0x3f8a4a, 7); b.sph('plain', 0.2, 0.95, 2.4, 0, 0x3f8a4a, 1, 1, 1, 7);
    b.cyl('plain', 0.18, 0.18, 0.7, -0.5, 1.9, 0, 0x3f8a4a, 7, 0, 0, Math.PI / 2); b.cyl('plain', 0.18, 0.18, 0.8, -0.82, 1.9, 0, 0x3f8a4a, 7);
    return b.merged();
  };
  const dead = (low = false) => {
    const b = new B(); b.jitter = 0.05;
    b.cyl('plain', 0.1, 0.32, 4, 0, 0, 0, 0x6a5a48, low ? 4 : 6);
    if (low) return b.merged();
    b.cyl('plain', 0.05, 0.12, 1.8, 0.4, 2.6, 0, 0x6a5a48, 5, 0, 0, -0.9); b.cyl('plain', 0.05, 0.12, 1.5, -0.4, 3, 0, 0x6a5a48, 5, 0, 0, 1.0);
    b.cyl('plain', 0.04, 0.09, 1.1, 0.1, 3.6, 0.3, 0x6a5a48, 5, 0.8, 0, 0.1);
    return b.merged();
  };
  const bush = (low = false) => {
    const b = new B(); b.jitter = 0.08;
    if (low) { b.geo('leaf', blob(1.1, 0, 0.3, 5), 0x3a7a32, 0, 0.55, 0, 0, 0, 0, 1, 0.8, 1); return b.merged(); }
    b.geo('leaf', blob(0.8, 1, 0.3, 5), 0x3a7a32, 0, 0.55, 0, 0, 0, 0, 1, 0.8, 1); b.geo('leaf', blob(0.6, 1, 0.3, 8), 0x4a8a3a, 0.6, 0.4, 0.2); b.geo('leaf', blob(0.55, 1, 0.3, 9), 0x2f6a2c, -0.5, 0.4, -0.3);
    return b.merged();
  };
  const rock = (seed: number, low = false) => {
    const b = new B(); b.jitter = 0.1;
    b.geo('plain', blob(1, low ? 0 : 1, 0.5, seed, 0.75), 0x8a8a86, 0, 0.5, 0);
    if (low) return b.merged();
    b.geo('plain', blob(0.55, 1, 0.5, seed + 4, 0.8), 0x7a7a78, 0.9, 0.2, 0.3);
    return b.merged();
  };
  const tuft = (low = false) => {
    const b = new B(); b.jitter = 0.12;
    const n = low ? 2 : 6;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; b.cone('plain', low ? 0.1 : 0.07, 0.55 + (i % 3) * 0.12, Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, 0x5a9a3a, low ? 3 : 3, Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); }
    return b.merged();
  };
  const flower = (low = false) => {
    const b = new B(); b.jitter = 0;
    if (low) { b.sph('plain', 0.14, 0, 0.3, 0, 0xffffff, 1, 0.6, 1, 3); return b.merged(); }
    b.cyl('plain', 0.015, 0.015, 0.35, 0, 0, 0, 0x4a8a3a, 3); b.sph('plain', 0.09, 0, 0.38, 0, 0xffffff, 1, 0.6, 1, 6);
    return b.merged();
  };

  const place = (geoHi: THREE.BufferGeometry, geoLo: THREE.BufferGeometry | null, items: { x: number; y: number; z: number; r: number; s: number; tint?: THREE.Color }[], mat: THREE.Material, shadow = true, maxDist = 0) => {
    if (!items.length) return;
    // تقسيم إلى خلايا مكانية: كل خلية تُرسم وتُقصّ وحدها
    const cells = new Map<string, typeof items>();
    for (const it of items) {
      const k = `${Math.floor(it.x / CHUNK)},${Math.floor(it.z / CHUNK)}`;
      const arr = cells.get(k); if (arr) arr.push(it); else cells.set(k, [it]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const arr of cells.values()) {
      let cx = 0, cz = 0; for (const it of arr) { cx += it.x; cz += it.z; } cx /= arr.length; cz /= arr.length;
      let rad = 0; for (const it of arr) rad = Math.max(rad, Math.hypot(it.x - cx, it.z - cz)); rad += 6;
      const mk = (geo: THREE.BufferGeometry, cast: boolean) => {
        const im = new THREE.InstancedMesh(geo, mat, arr.length);
        arr.forEach((it, i) => {
          q.setFromAxisAngle(up, it.r); s.set(it.s, it.s * (0.9 + Math.random() * 0.25), it.s); p.set(it.x, it.y, it.z);
          m.compose(p, q, s); im.setMatrixAt(i, m);
          im.setColorAt(i, it.tint || new THREE.Color(1, 1, 1));
        });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = true; im.computeBoundingSphere();
        group.add(im); return im;
      };
      const hi = mk(geoHi, shadow);
      const lo = geoLo ? mk(geoLo, false) : null;
      VEG_CHUNKS.push({ hi, lo, x: cx, z: cz, r: rad, max: maxDist });
    }
  };
  type Item = { x: number; y: number; z: number; r: number; s: number; tint?: THREE.Color };
  const L: Record<string, Item[]> = { oak: [], pine: [], spine: [], palm: [], cactus: [], dead: [], bush: [], rock1: [], rock2: [], rock3: [] };
  const taken = new Set<number>();
  const cellKey = (x: number, z: number, c: number) => Math.floor(x / c) * 5003 + Math.floor(z / c);
  const tintV = (v = 0.18) => new THREE.Color(1 - rnd() * v, 1 - rnd() * v * 0.6, 1 - rnd() * v);
  const farFromTowns = (x: number, z: number, r: number) => townDist(x, z).d > r;
  const lakeClear = (x: number, z: number, m: number) => LAKES.every((l) => Math.hypot(x - l.x, z - l.z) > l.r + m);

  for (let i = 0; i < 26000; i++) {
    const x = (rnd() * 2 - 1) * 395, z = (rnd() * 2 - 1) * 395;
    if (Math.max(Math.abs(x), Math.abs(z)) > 392) continue;
    if (!farFromTowns(x, z, 64)) continue;
    const rd = roadDist(x, z);
    if (rd < 9) continue;
    const h = H(x, z);
    if (h < 1.6 || h > 46) continue;
    const bw = biomeW(x, z);
    const key = cellKey(x, z, 6);
    if (taken.has(key)) continue;
    const it: Item = { x, y: h - 0.1, z, r: rnd() * 6.28, s: 0.8 + rnd() * 0.6, tint: tintV() };
    let p = 0.05 + Math.max(0, fbm(x * 0.012 + 5, z * 0.012, 3)) * 0.55;
    let kind = 'oak';
    if (bw.forest > 0.3) { p = 0.95 * bw.forest; kind = rnd() < 0.62 ? 'oak' : 'pine'; it.s *= 1.15; }
    else if (bw.snow > 0.3) { p = 0.5 * bw.snow; kind = 'spine'; }
    else if (bw.desert > 0.35) {
      const oasis = Math.hypot(x - 300, z - 120) < 120;
      p = oasis ? 0.14 : 0.05; const r2 = rnd(); kind = r2 < 0.4 ? 'palm' : r2 < 0.75 ? 'cactus' : 'dead';
    } else if (bw.mountain > 0.3) { p = 0.4 * bw.mountain; kind = h > 30 ? 'dead' : 'pine'; }
    else if (h < 3.4) { p = 0.15; kind = rnd() < 0.5 ? 'palm' : 'bush'; if (h < 2.6) { kind = 'bush'; } }
    if (rnd() > p) continue;
    if (rd < 14 && rnd() < 0.7) continue;
    taken.add(key);
    if (rnd() < 0.18 && kind !== 'cactus' && kind !== 'palm') { L.bush.push({ ...it, x: x + 2.2, z: z + 1.2, s: 0.8 + rnd() * 0.6 }); }
    L[kind].push(it);
    col.addCircle(x, z, kind === 'oak' ? 0.55 : kind === 'cactus' ? 0.45 : 0.4);
  }
  // صخور
  for (let i = 0; i < 2600; i++) {
    const x = (rnd() * 2 - 1) * 395, z = (rnd() * 2 - 1) * 395;
    if (!farFromTowns(x, z, 60)) continue;
    const h = H(x, z); if (h < 1 || h > 60) continue;
    const bw = biomeW(x, z);
    const dens = 0.08 + bw.mountain * 0.5 + bw.desert * 0.1 + (h > 24 ? 0.4 : 0);
    if (rnd() > dens) continue;
    if (roadDist(x, z) < 8) continue;
    if (!lakeClear(x, z, -3) && h < 0.5) continue;
    const big = rnd() < 0.2 + bw.mountain * 0.4;
    const s = big ? 1.8 + rnd() * 2.4 : 0.5 + rnd() * 0.9;
    const k = ('rock' + (1 + Math.floor(rnd() * 3))) as string;
    const tint = bw.desert > 0.4 ? new THREE.Color(1.2, 1.0, 0.75) : bw.snow > 0.4 ? new THREE.Color(1.1, 1.1, 1.2) : tintV(0.25);
    L[k].push({ x, y: h - 0.2, z, r: rnd() * 6.28, s, tint });
    if (s > 1.2) col.addCircle(x, z, s * 0.85);
  }
  place(oak(false), oak(true), L.oak, M.plain); place(pine(false, false), pine(false, true), L.pine, M.plain); place(pine(true, false), pine(true, true), L.spine, M.plain);
  place(palm(false), palm(true), L.palm, M.plain); place(cactus(false), cactus(true), L.cactus, M.plain); place(dead(false), dead(true), L.dead, M.plain); place(bush(false), bush(true), L.bush, M.plain);
  place(rock(1, false), rock(1, true), L.rock1, M.plain); place(rock(7, false), rock(7, true), L.rock2, M.plain); place(rock(13, false), rock(13, true), L.rock3, M.plain);
  // عشب وزهور
  const tufts: Item[] = [], flowers: Item[] = [];
  for (let i = 0; i < 52000 && tufts.length < 16000; i++) {
    const x = (rnd() * 2 - 1) * 385, z = (rnd() * 2 - 1) * 385;
    const bw = biomeW(x, z);
    if (bw.desert > 0.5 || bw.snow > 0.5) continue;
    const td = townDist(x, z).d; if (td < 22) continue;
    const h = H(x, z); if (h < 2.5 || h > 26) continue;
    const rd = roadDist(x, z); if (rd < 5.2) continue;
    if (rnd() > 0.25 + Math.max(0, fbm(x * 0.03, z * 0.03, 2)) * 0.8 + (rd < 12 ? 0.25 : 0)) continue;
    tufts.push({ x, y: h - 0.05, z, r: rnd() * 6.28, s: 0.7 + rnd() * 0.9, tint: new THREE.Color(0.85 + rnd() * 0.5, 0.9 + rnd() * 0.3, 0.7 + rnd() * 0.3) });
    if (rnd() < 0.09) {
      const pal = [0xffffff, 0xffd84a, 0xff6a8a, 0xb07aff, 0xff9a4a][Math.floor(rnd() * 5)];
      flowers.push({ x: x + 0.3, y: h - 0.05, z, r: 0, s: 0.8 + rnd() * 0.5, tint: new THREE.Color(pal) });
    }
  }
  place(tuft(false), tuft(true), tufts, M.plain, false, 150); place(flower(false), flower(true), flowers, M.plain, false, 90);
  return group;
}

export function waterAt(x: number, z: number) { return H(x, z) < -0.35; }
export { TOWN_BY_ID };
