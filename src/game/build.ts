import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEX } from './textures';

export type MatKey = 'plain' | 'cloth' | 'leaf' | 'stone' | 'plaster' | 'wood' | 'roof' | 'thatch' | 'metal' | 'cobble' | 'glow' | 'gold' | 'magic';
const UVS: Record<MatKey, number> = { plain: 1, cloth: 1, leaf: 1, stone: 0.26, plaster: 0.24, wood: 0.5, roof: 0.38, thatch: 0.33, metal: 0.6, cobble: 0.3, glow: 1, gold: 1, magic: 1 };

let MATS: Record<MatKey, THREE.MeshStandardMaterial> | null = null;
export function mats() {
  if (MATS) return MATS;
  const mk = (map: string | null, o: THREE.MeshStandardMaterialParameters = {}, bright = 1) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...o });
    if (map) m.map = TEX[map];
    m.color.setScalar(bright);
    return m;
  };
  MATS = {
    plain: mk(null), cloth: mk(null, { side: THREE.DoubleSide, roughness: 0.95 }), leaf: mk(null, { flatShading: true, roughness: 0.95 }),
    stone: mk('stone', {}, 1.25), plaster: mk('plaster', {}, 1.9), wood: mk('wood', { roughness: 0.8 }, 1.8), roof: mk('roof', {}, 1.5), thatch: mk('thatch', {}, 1.5),
    metal: mk('metal', { metalness: 0.7, roughness: 0.45 }, 1.3), cobble: mk('cobble', {}, 1.35),
    glow: mk(null, { emissive: new THREE.Color(0xffb050), emissiveIntensity: 0, roughness: 0.4 }), gold: mk(null, { metalness: 1, roughness: 0.28 }), magic: mk(null, { emissive: new THREE.Color(0x60ffd0), emissiveIntensity: 0.3, roughness: 0.4 }),
  };
  return MATS;
}

export function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const _e = new THREE.Euler(); const _q = new THREE.Quaternion(); const _v = new THREE.Vector3(); const _s = new THREE.Vector3();
const _c = new THREE.Color();

export function blob(r: number, detail = 1, jit = 0.25, seed = 1, sy = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const rnd = mulberry32(seed * 977);
  const p = g.attributes.position;
  const map = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let f = map.get(k);
    if (f === undefined) { f = 1 + (rnd() - 0.5) * jit; map.set(k, f); }
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * sy, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

export class B {
  parts: Partial<Record<MatKey, THREE.BufferGeometry[]>> = {};
  base = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  jitter = 0.07;
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.base.clone());
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
    this.base.multiply(new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(s, s, s)));
    return this;
  }
  pop() { this.base = this.stack.pop()!; return this; }
  geo(mat: MatKey, geo: THREE.BufferGeometry, color: number | string, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
    const m = this.base.clone().multiply(new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, s = UVS[mat];
    const col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    _c.set(color as any);
    const j = 1 + (Math.random() - 0.5) * 2 * this.jitter;
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r * j; col[i * 3 + 1] = _c.g * j; col[i * 3 + 2] = _c.b * j;
      const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      if (ay >= ax && ay >= az) { uv[i * 2] = px * s; uv[i * 2 + 1] = pz * s; }
      else if (ax >= az) { uv[i * 2] = pz * s; uv[i * 2 + 1] = py * s; }
      else { uv[i * 2] = px * s; uv[i * 2 + 1] = py * s; }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', pos); out.setAttribute('normal', nor);
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (this.parts[mat] ||= []).push(out);
    return this;
  }
  /** المربع: (x,y,z) = مركز القاعدة السفلية */
  box(mat: MatKey, w: number, h: number, d: number, x: number, y: number, z: number, color: number | string = 0xffffff, ry = 0, rx = 0, rz = 0) {
    return this.geo(mat, new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, rx, ry, rz);
  }
  cyl(mat: MatKey, rt: number, rb: number, h: number, x: number, y: number, z: number, color: number | string = 0xffffff, seg = 12, rx = 0, ry = 0, rz = 0) {
    return this.geo(mat, new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y + h / 2, z, rx, ry, rz);
  }
  cone(mat: MatKey, r: number, h: number, x: number, y: number, z: number, color: number | string = 0xffffff, seg = 10, rx = 0, ry = 0, rz = 0) {
    return this.geo(mat, new THREE.ConeGeometry(r, h, seg), color, x, y + h / 2, z, rx, ry, rz);
  }
  /** الكرة: (x,y,z) = المركز */
  sph(mat: MatKey, r: number, x: number, y: number, z: number, color: number | string = 0xffffff, sx = 1, sy = 1, sz = 1, seg = 12, rx = 0, ry = 0, rz = 0) {
    return this.geo(mat, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), color, x, y, z, rx, ry, rz, sx, sy, sz);
  }
  build(shadow = true) {
    const M = mats(); const g = new THREE.Group();
    for (const k of Object.keys(this.parts) as MatKey[]) {
      const merged = mergeGeometries(this.parts[k]!, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, M[k]);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.userData.mat = k;
      g.add(mesh);
    }
    return g;
  }
  /** دمج كل شيء في هندسة واحدة بألوان رؤوس (للنباتات والـ instancing) */
  merged() {
    const all: THREE.BufferGeometry[] = [];
    for (const k of Object.keys(this.parts) as MatKey[]) all.push(...this.parts[k]!);
    return mergeGeometries(all, false)!;
  }
}

export function shadowAll(o: THREE.Object3D, cast = true, receive = true) {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
}
export const lerp = (a: number, b: number, t: number) => a + (a === b ? 0 : (b - a) * t);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function angDiff(a: number, b: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
