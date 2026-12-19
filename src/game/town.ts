import * as THREE from 'three';
import { B, blob, mats, shadowAll, mulberry32 } from './build';
import { TOWNS, type TownDef, type TownStyle, type TownId } from './data';
import { LAYOUT, TOWN_H, H, Colliders, ROAD_PATHS, type Slot, type TownLayout } from './world';
import { makeItem } from './models';

// ---------- لافتات (نص عربي على Canvas)
export function signTexture(text: string, icon: string, bg = '#5a3a20', fg = '#f6e7c1') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, bg); g.addColorStop(1, '#2a1a0c');
  x.fillStyle = g; x.fillRect(0, 0, 512, 160);
  x.strokeStyle = 'rgba(240,200,120,.85)'; x.lineWidth = 8; x.strokeRect(8, 8, 496, 144);
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2;
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(8, i * 26); x.lineTo(504, i * 26); x.stroke(); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = '700 56px Cairo, Tahoma, "Segoe UI", sans-serif';
  x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 6;
  x.fillText(text, 290, 84);
  x.font = '64px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  x.fillText(icon, 62, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function archGeo(r: number, depth: number) { const g = new THREE.CylinderGeometry(r, r, depth, 14, 1, false, 0, Math.PI); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); return g; }
function signMesh(text: string, icon: string, w = 2.2, bg?: string, fg?: string) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.3125, 0.08), [
    new THREE.MeshStandardMaterial({ color: 0x3a2616 }), new THREE.MeshStandardMaterial({ color: 0x3a2616 }), new THREE.MeshStandardMaterial({ color: 0x3a2616 }),
    new THREE.MeshStandardMaterial({ color: 0x3a2616 }), new THREE.MeshStandardMaterial({ map: signTexture(text, icon, bg, fg), roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: signTexture(text, icon, bg, fg), roughness: 0.8 }),
  ]);
  m.castShadow = true; return m;
}

// ---------- مكوّنات مشتركة
const HW = (_x: number, _z: number, s: Slot, lx: number, lz: number) => ({ x: s.x + lx * Math.cos(s.ry) + lz * Math.sin(s.ry), z: s.z - lx * Math.sin(s.ry) + lz * Math.cos(s.ry) });

function gableTri(wallD: number, rise: number, w: number) {
  const s = new THREE.Shape(); s.moveTo(-wallD / 2, 0); s.lineTo(wallD / 2, 0); s.lineTo(0, rise); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); return g;
}

function windowAt(b: B, x: number, y: number, z: number, ry: number, st: TownStyle, shutters = true) {
  b.push(x, y, z, ry);
  b.box('wood', 1.0, 1.2, 0.12, 0, 0, 0, st.timber);
  b.box('cloth', 0.8, 1.0, 0.05, 0, 0.1, 0.05, 0x25323e);
  b.box('glow', 0.78, 0.98, 0.03, 0, 0.1, 0.07, 0x2a3a48);
  b.box('wood', 0.05, 1.0, 0.07, 0, 0.1, 0.09, st.timber); b.box('wood', 0.8, 0.05, 0.07, 0, 0.6, 0.09, st.timber);
  b.box('stone', 1.2, 0.09, 0.3, 0, -0.1, 0.1, 0x9a9a96);
  if (shutters) { b.box('wood', 0.4, 1.15, 0.05, -0.68, 0.02, 0.08, st.accent, 0.35); b.box('wood', 0.4, 1.15, 0.05, 0.68, 0.02, 0.08, st.accent, -0.35); }
  b.box('wood', 1.0, 0.16, 0.2, 0, -0.26, 0.2, 0x5a3a20);
  for (let i = 0; i < 4; i++) b.sph('leaf', 0.1, -0.35 + i * 0.23, -0.07, 0.2, [0x3f8a3a, 0x4a9a42][i % 2], 1, 0.8, 1, 6);
  for (let i = 0; i < 3; i++) b.sph('plain', 0.045, -0.3 + i * 0.3, -0.0, 0.24, [0xff5a6a, 0xffd84a, 0xffffff][i], 1, 1, 1, 5);
  b.pop();
}
function doorAt(b: B, x: number, z: number, ry: number, st: TownStyle, w = 1.3, h = 2.3, double = false) {
  b.push(x, 0, z, ry);
  b.box('stone', w + 1.2, 0.18, 1.2, 0, 0, 0.6, 0x8a8a86); b.box('stone', w + 0.8, 0.16, 0.8, 0, 0.18, 0.4, 0x9a9a96);
  b.box('wood', 0.2, h + 0.3, 0.22, -(w / 2 + 0.1), 0.8, 0, st.timber); b.box('wood', 0.2, h + 0.3, 0.22, w / 2 + 0.1, 0.8, 0, st.timber);
  b.box('wood', w + 0.5, 0.22, 0.22, 0, 0.8 + h, 0, st.timber);
  b.geo('wood', archGeo(w / 2, 0.12), 0x4a2e18, 0, 0.8 + h, 0.02);
  b.box('wood', w, h, 0.1, 0, 0.8, 0.0, 0x5a3a20);
  if (double) b.box('wood', 0.03, h, 0.12, 0, 0.8, 0.02, 0x2a1a0c);
  b.box('metal', w, 0.1, 0.13, 0, 1.2, 0.0, 0x3a3c44); b.box('metal', w, 0.1, 0.13, 0, 2.3, 0.0, 0x3a3c44);
  b.geo('metal', new THREE.TorusGeometry(0.08, 0.018, 5, 10), 0x2a2c34, w * 0.3, 1.8, 0.08);
  b.pop();
}
function lanternPost(b: B, x: number, z: number, lamps: THREE.Vector3[], base: THREE.Vector3) {
  b.cyl('wood', 0.07, 0.1, 3.3, x, 0, z, 0x4a3018, 7); b.box('wood', 0.5, 0.06, 0.06, x + 0.22, 3.0, z, 0x4a3018);
  b.cyl('metal', 0.01, 0.01, 0.2, x + 0.46, 2.82, z, 0x2a2c34, 4);
  b.box('metal', 0.2, 0.03, 0.2, x + 0.46, 2.82, z, 0x2a2c34); b.box('glow', 0.14, 0.22, 0.14, x + 0.46, 2.6, z, 0xffd080); b.cone('metal', 0.16, 0.14, x + 0.46, 2.82, z, 0x2a2c34, 4, 0, Math.PI / 4);
  lamps.push(new THREE.Vector3(base.x + x + 0.46, base.y + 2.7, base.z + z));
}
function barrel(b: B, x: number, z: number, y = 0, c = 0x7a5630) {
  b.cyl('wood', 0.3, 0.34, 0.95, x, y, z, c, 10); b.cyl('metal', 0.345, 0.345, 0.05, x, y + 0.15, z, 0x3a3c44, 10); b.cyl('metal', 0.345, 0.345, 0.05, x, y + 0.75, z, 0x3a3c44, 10);
}
function crateBox(b: B, x: number, z: number, y = 0, s = 0.8, ry = 0) { b.box('wood', s, s, s, x, y, z, 0x9a7444, ry); b.box('wood', s + 0.04, 0.06, s + 0.04, x, y + s * 0.3, z, 0x5a3a20, ry); b.box('wood', s + 0.04, 0.06, s + 0.04, x, y + s * 0.8, z, 0x5a3a20, ry); }
function hay(b: B, x: number, z: number, s = 1) { b.cyl('thatch', 0.7 * s, 0.8 * s, 1.0 * s, x, 0, z, 0xd9b45a, 10); b.cone('thatch', 0.75 * s, 0.6 * s, x, 1.0 * s, z, 0xd9b45a, 10); }
function bench(b: B, x: number, z: number, ry = 0, len = 1.8) { b.push(x, 0, z, ry); b.box('wood', len, 0.08, 0.4, 0, 0.45, 0, 0x7a5630); b.box('wood', 0.08, 0.45, 0.35, -len / 2 + 0.2, 0, 0, 0x4a3018); b.box('wood', 0.08, 0.45, 0.35, len / 2 - 0.2, 0, 0, 0x4a3018); b.pop(); }
function table(b: B, x: number, z: number, ry = 0) { b.push(x, 0, z, ry); b.box('wood', 1.6, 0.08, 0.9, 0, 0.8, 0, 0x8a6038); b.box('wood', 0.1, 0.8, 0.1, -0.7, 0, -0.35, 0x4a3018); b.box('wood', 0.1, 0.8, 0.1, 0.7, 0, 0.35, 0x4a3018); b.box('wood', 0.1, 0.8, 0.1, -0.7, 0, 0.35, 0x4a3018); b.box('wood', 0.1, 0.8, 0.1, 0.7, 0, -0.35, 0x4a3018); b.cyl('metal', 0.06, 0.05, 0.12, 0.3, 0.88, 0.1, 0xc0c0c8, 8); b.cyl('metal', 0.06, 0.05, 0.12, -0.3, 0.88, -0.1, 0xc0c0c8, 8); b.pop(); bench(b, x, z + 0.9 * Math.cos(ry), ry); bench(b, x, z - 0.9 * Math.cos(ry), ry); }

// ============================================================ بناء البيوت
function shell(b: B, st: TownStyle, w: number, d: number, floors: number) {
  const wm = st.wall === 'stone' ? 'stone' : st.wall === 'wood' ? 'wood' : 'plaster';
  const h1 = 3.0, h2 = 2.7;
  b.box('stone', w + 0.4, 0.8, d + 0.4, 0, 0, 0, 0x8a8a86);
  b.box(wm, w, h1, d, 0, 0.8, 0, st.wallColor);
  const timberFace = (fw: number, y0: number, hh: number, z: number, ry: number) => {
    b.push(0, 0, 0, ry);
    b.box('wood', fw + 0.16, 0.2, 0.14, 0, y0, z, st.timber); b.box('wood', fw + 0.16, 0.2, 0.14, 0, y0 + hh - 0.2, z, st.timber);
    const n = Math.max(2, Math.round(fw / 2.2)); const bay = fw / n;
    for (let i = 0; i <= n; i++) b.box('wood', 0.2, hh, 0.14, -fw / 2 + i * bay, y0, z, st.timber);
    if (st.wall !== 'stone') for (let i = 0; i < n; i++) { const cx = -fw / 2 + (i + 0.5) * bay; const dg = Math.hypot(bay, hh - 0.4); b.box('wood', 0.12, dg, 0.1, cx, y0 + 0.2 + (hh - 0.4 - dg) / 2 + 0.0, z + 0.01, st.timber, 0, 0, (i % 2 ? 1 : -1) * Math.atan(bay / (hh - 0.4)) * 0.9); }
    b.pop();
  };
  if (st.wall !== 'wood') { timberFace(w, 0.8, h1, d / 2 + 0.02, 0); timberFace(w, 0.8, h1, d / 2 + 0.02, Math.PI); timberFace(d, 0.8, h1, w / 2 + 0.02, Math.PI / 2); timberFace(d, 0.8, h1, w / 2 + 0.02, -Math.PI / 2); }
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('wood', 0.28, h1, 0.28, sx * w / 2, 0.8, sz * d / 2, st.timber);
  let top = 0.8 + h1, ww = w, dd = d;
  if (floors === 2) {
    b.box('wood', w + 0.9, 0.3, d + 0.9, 0, top, 0, st.timber);
    ww = w + 0.7; dd = d + 0.7;
    b.box(wm, ww, h2, dd, 0, top + 0.3, 0, st.wallColor);
    const t2 = top + 0.3;
    timberFace(ww, t2, h2, dd / 2 + 0.02, 0); timberFace(ww, t2, h2, dd / 2 + 0.02, Math.PI); timberFace(dd, t2, h2, ww / 2 + 0.02, Math.PI / 2); timberFace(dd, t2, h2, ww / 2 + 0.02, -Math.PI / 2);
    for (let i = 0; i < Math.floor(w / 1.4); i++) b.box('wood', 0.16, 0.22, 0.5, -w / 2 + 0.8 + i * 1.4, top - 0.05, d / 2 + 0.2, st.timber);
    top = t2 + h2;
  }
  // سقف
  if (st.flat) {
    b.box(wm, ww + 0.4, 0.3, dd + 0.4, 0, top, 0, st.wallColor);
    b.box(wm, ww + 0.4, 0.5, 0.25, 0, top + 0.3, dd / 2 + 0.1, st.wallColor); b.box(wm, ww + 0.4, 0.5, 0.25, 0, top + 0.3, -dd / 2 - 0.1, st.wallColor);
    b.box(wm, 0.25, 0.5, dd, ww / 2 + 0.1, top + 0.3, 0, st.wallColor); b.box(wm, 0.25, 0.5, dd, -ww / 2 - 0.1, top + 0.3, 0, st.wallColor);
    b.geo('plaster', new THREE.SphereGeometry(Math.min(ww, dd) * 0.28, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), st.accent, ww * 0.18, top + 0.3, 0);
    b.cyl('gold', 0.04, 0.04, 0.9, ww * 0.18, top + 0.3 + Math.min(ww, dd) * 0.28, 0, 0xd8b04a, 6);
    b.sph('gold', 0.12, ww * 0.18, top + 1.3 + Math.min(ww, dd) * 0.28, 0, 0xd8b04a, 1, 1, 1, 8);
    return { top, ww, dd, chimney: new THREE.Vector3(-ww / 2 + 1.2, top + 1.0, -dd / 4), wm, rise: 0 };
  }
  const hd = dd / 2 + 0.75, rise = hd * 0.74, slab = Math.hypot(hd, rise) + 0.15, ang = Math.atan2(rise, hd);
  const rw = ww + 1.3;
  for (const s of [-1, 1]) b.box(st.roofMat, rw, 0.24, slab, 0, top + rise / 2 - 0.1, s * hd / 2, st.roofColor, 0, s * ang);
  for (const s of [-1, 1]) b.box(st.roofMat === 'thatch' ? 'thatch' : 'roof', rw + 0.05, 0.06, 0.25, 0, top + rise / 2 - 0.1 - 0.0, s * (hd * 0.98), st.roofColor, 0, s * ang);
  b.geo(wm, gableTri(dd, rise, ww), st.wallColor, 0, top, 0);
  b.box('wood', rw + 0.1, 0.18, 0.28, 0, top + rise - 0.02, 0, st.timber);
  for (const sx of [-1, 1]) b.box('wood', 0.16, 0.16, hd * 2 + 0.3, sx * (ww / 2 + 0.2), top + 0.02, 0, st.timber);
  const chim = new THREE.Vector3(ww / 2 - 1.6, top + rise * 0.55 + 1.9, -dd / 5);
  b.box('stone', 1.0, rise * 0.8 + 2.2, 1.0, chim.x, top - 0.3, chim.z, 0x8a8886); b.box('stone', 1.3, 0.22, 1.3, chim.x, chim.y - 0.2, chim.z, 0x6a6866);
  return { top, ww, dd, chimney: chim, wm, rise };
}

export interface HouseRT { group: THREE.Group; w: number; d: number; chimney: THREE.Vector3; lamps: THREE.Vector3[] }
function buildHouse(st: TownStyle, kind: 'market' | 'inn' | 'hq', t: TownDef): HouseRT {
  const b = new B(); const lamps: THREE.Vector3[] = [];
  const w = kind === 'market' ? 10 : 12, d = kind === 'market' ? 8 : 9;
  const sh = shell(b, st, w, d, 2);
  doorAt(b, kind === 'market' ? -3.2 : 0, d / 2, 0, st, 1.4, 2.3, kind === 'hq');
  // نوافذ
  const fz = d / 2 + 0.06;
  const xs1 = kind === 'market' ? [1.0, 3.5] : [-3.8, -1.8, 1.8, 3.8];
  for (const x of xs1) windowAt(b, x, 1.9, fz, 0, st);
  const fz2 = sh.dd / 2 + 0.06;
  for (const x of [-3.4, -1.1, 1.1, 3.4]) windowAt(b, x, 4.85, fz2, 0, st);
  for (const x of [-2, 2]) windowAt(b, x, 4.85, -fz2, Math.PI, st);
  for (const z of [-1.8, 1.8]) { windowAt(b, w / 2 + 0.06, 1.9, z, Math.PI / 2, st); windowAt(b, -w / 2 - 0.06, 1.9, z, -Math.PI / 2, st); windowAt(b, sh.ww / 2 + 0.06, 4.85, z, Math.PI / 2, st, false); windowAt(b, -sh.ww / 2 - 0.06, 4.85, z, -Math.PI / 2, st, false); }
  const base = new THREE.Vector3();
  const grpH = new THREE.Group();
  if (kind === 'market') {
    // الكشك والمنضدة
    const cz = d / 2 + 3.3;
    b.box('wood', 6.4, 1.0, 1.0, 0, 0, cz, 0x7a5630); b.box('wood', 6.6, 0.1, 1.2, 0, 1.0, cz, 0xa27844); b.box('wood', 6.4, 0.7, 0.06, 0, 0.1, cz + 0.52, 0x5a3a20);
    for (const sx of [-1, 1]) { b.box('wood', 0.16, 3.2, 0.16, sx * 3.3, 0, cz + 0.55, 0x4a3018); b.box('wood', 0.16, 3.0, 0.16, sx * 3.3, 0, cz - 1.7, 0x4a3018); }
    const stripes = [0xc03a30, 0xf2e6cc];
    for (let i = 0; i < 8; i++) b.box('cloth', 0.84, 0.05, 3.9, -3.3 + i * 0.94 + 0.4, 3.02 - 0.0, cz - 0.6, stripes[i % 2], 0, 0.12);
    for (let i = 0; i < 8; i++) b.box('cloth', 0.84, 0.28, 0.04, -3.3 + i * 0.94 + 0.4, 2.55, cz + 1.3, stripes[i % 2]);
    b.box('wood', 6.8, 0.1, 0.1, 0, 2.95, cz + 1.3, 0x4a3018);
    // عرض البضائع
    b.box('wood', 6.0, 0.08, 0.5, 0, 1.9, cz - 0.9, 0x7a5630); b.box('wood', 0.08, 0.95, 0.5, -2.8, 1.0, cz - 0.9, 0x5a3a20); b.box('wood', 0.08, 0.95, 0.5, 2.8, 1.0, cz - 0.9, 0x5a3a20);
    b.box('cloth', 0.9, 0.5, 0.05, 2.0, 1.35, cz - 0.7, 0xf0e4c8); b.cyl('metal', 0.18, 0.2, 0.05, -1.8, 1.0, cz + 0.2, 0xd8b04a, 12);
    b.box('metal', 0.5, 0.18, 0.3, 2.2, 1.1, cz + 0.1, 0x5a5a62); b.box('gold', 0.5, 0.04, 0.3, 2.2, 1.28, cz + 0.1, 0xd8b04a);
    // الميزان
    b.cyl('metal', 0.03, 0.04, 0.5, 1.0, 1.1, cz + 0.1, 0x6a6a72, 6); b.box('metal', 0.8, 0.03, 0.03, 1.0, 1.58, cz + 0.1, 0x6a6a72); b.cyl('metal', 0.14, 0.14, 0.02, 0.62, 1.25, cz + 0.1, 0xd8b04a, 10); b.cyl('metal', 0.14, 0.14, 0.02, 1.38, 1.25, cz + 0.1, 0xd8b04a, 10);
    // أكوام جانبية
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) crateBox(b, -5.2 + i * 0.85, cz - 1.0 + j * 0.9, 0, 0.8);
    crateBox(b, -5.0, cz - 0.55, 0.8, 0.75, 0.3); barrel(b, 5.2, cz - 1.0); barrel(b, 5.2, cz + 0.0, 0, 0x6a4a28); barrel(b, 5.7, cz - 0.5, 0, 0x8a6038);
    hay(b, 5.6, cz - 2.4, 0.9);
    lanternPost(b, -3.6, cz + 1.3, lamps, base); lanternPost(b, 3.6, cz + 1.3, lamps, base);
    lamps.push(new THREE.Vector3(0, 2.5, cz - 0.5));
    grpH.add(b.build());
    const sg = signMesh('دار التجارة', '⚖️', 2.4); sg.position.set(-1.9, 5.2, d / 2 + 1.75 + 0.1); grpH.add(sg);
    // الأشياء المعروضة (من السلع المنتَجة)
    const showcase = new THREE.Group(); grpH.add(showcase);
    t.produces.forEach((g, i) => { const it = makeItem(g); it.position.set(-1.9 + i * 1.9, 1.1, cz + 0.0); it.scale.setScalar(0.85); showcase.add(it); const it2 = makeItem(g); it2.position.set(-1.9 + i * 1.9, 1.98, cz - 0.9); it2.scale.setScalar(0.6); showcase.add(it2); });
  } else if (kind === 'inn') {
    // اسطبل جانبي
    b.box('wood', 4.5, 0.2, 4.5, w / 2 + 2.6, 0, 1.0, 0x6a4a28); b.box('wood', 0.2, 2.8, 0.2, w / 2 + 4.7, 0, 3.1, 0x4a3018); b.box('wood', 0.2, 2.8, 0.2, w / 2 + 4.7, 0, -1.1, 0x4a3018);
    b.box(st.roofMat, 4.8, 0.2, 5.2, w / 2 + 2.8, 3.0, 1.0, st.roofColor, 0, 0, -0.12);
    b.box('wood', 2.2, 0.5, 0.7, w / 2 + 3.0, 0, -0.4, 0x6a4a28); b.box('cloth', 2.0, 0.05, 0.5, w / 2 + 3.0, 0.5, -0.4, 0x3a6a8a);
    hay(b, w / 2 + 4.0, 2.4, 1.1); hay(b, w / 2 + 2.2, 2.6, 0.8);
    // كراسي وطاولات
    table(b, -3.5, d / 2 + 3.2, 0.0); table(b, 3.2, d / 2 + 3.6, 0.2); barrel(b, -w / 2 - 0.8, d / 2 - 0.5); barrel(b, -w / 2 - 0.8, d / 2 + 0.5, 0, 0x6a4a28); barrel(b, -w / 2 - 0.9, d / 2 - 1.5, 0, 0x8a6038);
    lanternPost(b, -1.8, d / 2 + 1.3, lamps, base); lanternPost(b, 2.5, d / 2 + 1.3, lamps, base);
    // لافتة معلقة
    b.cyl('wood', 0.06, 0.06, 2.2, -w / 2 + 0.4, 3.0, d / 2 + 0.7, 0x3a2616, 6); b.box('wood', 2.0, 0.08, 0.08, -w / 2 + 1.4, 5.1, d / 2 + 0.8, 0x3a2616);
    b.box('metal', 0.04, 0.5, 0.04, -w / 2 + 0.9, 4.6, d / 2 + 0.8, 0x2a2c34); b.box('metal', 0.04, 0.5, 0.04, -w / 2 + 2.2, 4.6, d / 2 + 0.8, 0x2a2c34);
    grpH.add(b.build());
    const sg = signMesh('النُّزل', '🍺', 1.8, '#6a2a1a'); sg.position.set(-w / 2 + 1.55, 4.15, d / 2 + 0.8); grpH.add(sg);
  } else {
    // مقر النقابة: برج ولافتات
    const tx = -w / 2 - 1.5;
    b.cyl('stone', 2.0, 2.2, 8.5, tx, 0, -0.5, 0x9a9a96, 14); b.cyl('stone', 2.4, 2.4, 0.4, tx, 8.5, -0.5, 0x7a7a78, 14);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.28; b.box('stone', 0.7, 0.6, 0.5, tx + Math.cos(a) * 2.2, 8.9, -0.5 + Math.sin(a) * 2.2, 0x8a8a86, -a); }
    b.cone('roof', 2.7, 3.4, tx, 8.9, -0.5, st.accent, 14);
    b.cyl('wood', 0.04, 0.04, 1.6, tx, 12.3, -0.5, 0x4a3018, 5); b.box('cloth', 0.02, 0.5, 0.9, tx, 13.1, -0.1, 0xb02a2a); b.box('gold', 0.02, 0.2, 0.3, tx, 13.25, -0.1, 0xe8c050);
    for (let k = 0; k < 4; k++) b.box('wood', 0.5, 0.9, 0.12, tx + Math.cos(k * 1.6) * 2.05, 4 + (k % 2) * 2.0, -0.5 + Math.sin(k * 1.6) * 2.05, 0x1a120c, -k * 1.6 + Math.PI / 2);
    b.box('wood', 2.2, 3.4, 0.2, tx, 0.0, 1.55, 0x5a3a20); b.geo('wood', archGeo(1.1, 0.2), 0x4a2e18, tx, 3.4, 1.6);
    // راية طويلة
    for (const sx of [-1, 1]) { b.cyl('wood', 0.05, 0.05, 4.8, sx * 3.4, 0, d / 2 + 2.0, 0x3a2616, 6); b.box('cloth', 0.9, 2.6, 0.03, sx * 3.4, 1.9, d / 2 + 2.04, sx < 0 ? 0xb02a2a : 0x2a4a8a); b.sph('gold', 0.07, sx * 3.4, 4.9, d / 2 + 2.0, 0xd8b04a, 1, 1, 1, 6); b.box('gold', 0.34, 0.34, 0.02, sx * 3.4, 2.6, d / 2 + 2.08, 0xe8c050, 0, 0, Math.PI / 4); }
    for (const x of [-2.5, 2.5]) { b.cyl('stone', 0.4, 0.45, 2.0, x, 0.0, d / 2 + 0.8, 0x9a9a96, 10); b.sph('stone', 0.42, x, 2.1, d / 2 + 0.8, 0x9a9a96, 1, 1, 1, 8); }
    lanternPost(b, -2.0, d / 2 + 3.0, lamps, base); lanternPost(b, 2.0, d / 2 + 3.0, lamps, base);
    grpH.add(b.build());
    const sg = signMesh('نقابة التجار', '🏛️', 2.8, '#2a3a6a'); sg.position.set(0, 4.3, d / 2 + 0.85); grpH.add(sg);
  }
  const g = grpH; shadowAll(g);
  return { group: g, w, d, chimney: sh.chimney, lamps };
}

// ============================================================ المعالم
function landmark(id: string, st: TownStyle, rt: { spinners: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; sp: number }[]; smoke: THREE.Vector3[]; lamps: THREE.Vector3[]; magic: THREE.Vector3[] }): { g: THREE.Group; boxes: [number, number, number, number][]; circles: [number, number, number][] } {
  const g = new THREE.Group(); const boxes: [number, number, number, number][] = []; const circles: [number, number, number][] = [];
  const b = new B();
  const rnd = mulberry32(id.length * 77);
  if (id === 'windmill') {
    b.cyl('stone', 3.0, 3.6, 3.0, 0, 0, 0, 0x9a9a96, 14); b.cyl('plaster', 2.4, 3.0, 6.0, 0, 3.0, 0, 0xf0e6d0, 14); b.cyl('wood', 3.1, 3.1, 0.3, 0, 8.8, 0, 0x4a3018, 14);
    b.cone('thatch', 3.5, 3.4, 0, 9.0, 0, 0xc8a040, 14);
    b.box('wood', 1.3, 2.3, 0.2, 0, 0, 3.4, 0x5a3a20); b.box('stone', 2.4, 0.3, 1.2, 0, 0, 3.7, 0x9a9a96);
    for (const a of [0.4, 2.2, 4.0]) b.box('wood', 0.9, 1.1, 0.1, Math.sin(a) * 2.7, 5.0, Math.cos(a) * 2.7, 0x3a2616, a);
    b.box('wood', 1.2, 0.2, 2.4, 0, 8.4, 3.0, 0x4a3018, 0, -0.35);
    const hub = new THREE.Group(); hub.position.set(0, 9.0, 3.6);
    const sb = new B();
    sb.cyl('wood', 0.35, 0.35, 1.0, 0, -0.5, 0, 0x3a2616, 8, Math.PI / 2);
    for (let k = 0; k < 4; k++) { sb.push(0, 0, 0, 0, 0, (k * Math.PI) / 2); sb.box('wood', 0.28, 11.0, 0.14, 0, 0.0, 0.0, 0x5a3a20); for (let r = 0; r < 5; r++) sb.box('cloth', 1.8, 0.1, 0.05, 1.1, 1.5 + r * 1.9, 0.12, 0xf0e8d4); sb.box('wood', 0.1, 9.5, 0.1, 2.0, 1.2, 0.06, 0x7a5630); sb.pop(); }
    hub.add(sb.build()); g.add(hub); rt.spinners.push({ o: hub, axis: 'z', sp: 0.5 });
    hub.children[0].position.set(0, 0, 0);
    g.add(b.build()); circles.push([0, 0, 3.4]);
    // حقل قمح
    const f = new B(); f.jitter = 0.1;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 18; c++) f.cone('leaf', 0.13, 0.9 + rnd() * 0.2, 7 + c * 0.45 + rnd() * 0.2, 0, -4 + r * 1.2 + rnd() * 0.3, 0xe0c050, 4);
    for (const z of [-5, 4]) for (let i = 0; i < 10; i++) f.box('wood', 0.1, 0.9, 0.1, 6.5 + i * 0.95, 0, z, 0x6a4a28);
    f.box('wood', 9.5, 0.08, 0.06, 11, 0.6, -5, 0x6a4a28); f.box('wood', 9.5, 0.08, 0.06, 11, 0.6, 4, 0x6a4a28);
    g.add(f.build(false)); hay(b, 0, 0); 
    const h2 = new B(); hay(h2, -6, 3, 1); hay(h2, -7.5, 4.5, 0.8); g.add(h2.build());
  } else if (id === 'forge') {
    b.box('stone', 8.5, 0.5, 7, 0, 0, 0, 0x6a6a68);
    b.box('stone', 8, 4.6, 0.8, 0, 0.5, -3.1, 0x8a8a88); b.box('stone', 0.8, 4.6, 6, -3.6, 0.5, 0, 0x8a8a88); b.box('stone', 0.8, 4.6, 6, 3.6, 0.5, 0, 0x8a8a88);
    b.box('roof', 9.4, 0.25, 4.2, 0, 5.2, 1.7, st.roofColor, 0, 0.18); b.box('roof', 9.4, 0.25, 4.2, 0, 5.2, -1.7, st.roofColor, 0, -0.18);
    b.box('wood', 0.3, 4.6, 0.3, -3.8, 0.5, 3.2, 0x3a2616); b.box('wood', 0.3, 4.6, 0.3, 3.8, 0.5, 3.2, 0x3a2616);
    b.box('stone', 2.4, 1.6, 1.6, -1.8, 0.5, -2.0, 0x6a6866); b.box('glow', 1.6, 0.35, 1.0, -1.8, 1.55, -2.0, 0xff6a20); b.box('stone', 1.0, 6.2, 1.0, -1.8, 2.1, -2.8, 0x6a6866);
    rt.smoke.push(new THREE.Vector3(-1.8, 9.0, -2.8));
    b.box('metal', 0.6, 0.5, 1.4, 1.8, 0.5, 0.2, 0x4a4c54); b.box('metal', 0.9, 0.18, 0.5, 1.8, 1.0, 0.2, 0x5a5c64); b.cyl('wood', 0.25, 0.3, 0.7, 1.8, 0.5, 1.6, 0x5a3a20, 9);
    b.box('wood', 2.6, 1.4, 0.2, 2.6, 0.5, -2.5, 0x5a3a20); for (let i = 0; i < 4; i++) { b.box('metal', 0.07, 1.1, 0.04, 1.7 + i * 0.6, 0.7, -2.38, 0xcfd6e0, 0, 0, 0.1); b.box('gold', 0.2, 0.05, 0.05, 1.7 + i * 0.6, 1.5, -2.38, 0xd8b04a); }
    b.cyl('stone', 0.5, 0.6, 0.6, 3.0, 0.5, 1.3, 0x4a4a50, 8);
    lanternPost(b, -2.8, 4.2, rt.lamps, new THREE.Vector3(0, 0, 0));
    g.add(b.build()); boxes.push([0, 0, 4.3, 3.8]);
    // مدخل المنجم
    const m = new B();
    m.box('stone', 8, 6, 3, 14, 0, -5, 0x6a6a68); m.box('cloth', 3.2, 3.6, 0.5, 14, 0, -3.5, 0x0a0806);
    m.box('wood', 0.5, 3.8, 0.5, 12.2, 0, -3.3, 0x4a3018); m.box('wood', 0.5, 3.8, 0.5, 15.8, 0, -3.3, 0x4a3018); m.box('wood', 4.4, 0.5, 0.5, 14, 3.7, -3.3, 0x4a3018);
    for (let i = 0; i < 5; i++) m.box('wood', 1.8, 0.1, 0.25, 14, 0, -2.6 + i * 0.9, 0x3a2616); m.box('metal', 0.08, 0.1, 6, 13.4, 0.1, 0.5, 0x6a6a72); m.box('metal', 0.08, 0.1, 6, 14.6, 0.1, 0.5, 0x6a6a72);
    m.box('wood', 1.4, 0.7, 1.0, 14, 0.4, 1.6, 0x4a3018); m.sph('plain', 0.6, 14, 1.2, 1.6, 0x4a4a52, 1.2, 0.5, 0.9, 7); m.sph('gold', 0.14, 14.2, 1.45, 1.5, 0x7fe0ff, 1, 1, 1, 6);
    lanternPost(m, 11.2, -1.5, rt.lamps, new THREE.Vector3(0, 0, 0));
    g.add(m.build()); boxes.push([14, -5, 4, 1.5]);
    // كومة فحم وحديد
    const c = new B(); for (let i = 0; i < 8; i++) c.geo('plain', blob(0.5, 1, 0.5, i + 1), 0x2a2a2e, -6 + (i % 4) * 0.7, 0.3, 2 + Math.floor(i / 4) * 0.8);
    g.add(c.build());
  } else if (id === 'lighthouse') {
    b.cyl('stone', 3.2, 3.8, 1.5, 0, 0, 0, 0x8a8a86, 16);
    for (let i = 0; i < 6; i++) b.cyl('plaster', 2.4 - i * 0.15, 2.6 - i * 0.15, 2.4, 0, 1.5 + i * 2.4, 0, i % 2 ? 0xc03a30 : 0xf4f0e6, 16);
    b.cyl('metal', 2.9, 2.9, 0.3, 0, 15.9, 0, 0x3a3c44, 16); b.cyl('metal', 2.9, 2.9, 0.12, 0, 17.0, 0, 0x3a3c44, 16);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; b.cyl('metal', 0.05, 0.05, 1.1, Math.cos(a) * 2.8, 16.2, Math.sin(a) * 2.8, 0x3a3c44, 4); }
    b.cyl('glow', 1.0, 1.0, 1.0, 0, 16.2, 0, 0xffe090, 12); b.cone('roof', 2.0, 1.8, 0, 17.1, 0, 0x2a4a6a, 12); b.sph('gold', 0.2, 0, 19.0, 0, 0xd8b04a, 1, 1, 1, 8);
    b.box('wood', 1.4, 2.2, 0.2, 0, 1.5, 2.55, 0x5a3a20);
    g.add(b.build()); circles.push([0, 0, 3.6]);
    rt.lamps.push(new THREE.Vector3(0, 16.5, 0));
    const beam = new THREE.Mesh(new THREE.ConeGeometry(6, 70, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    beam.geometry.translate(0, -35, 0); beam.geometry.rotateX(Math.PI / 2);
    const pivot = new THREE.Group(); pivot.position.set(0, 16.2, 0); pivot.add(beam); g.add(pivot); pivot.userData.beam = true; rt.spinners.push({ o: pivot, axis: 'y', sp: 0.7 });
  } else if (id === 'treehouse') {
    b.cyl('plain', 2.1, 3.2, 10, 0, 0, 0, 0x5a4026, 12);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; b.cone('plain', 0.9, 4.5, Math.cos(a) * 3.0, 0, Math.sin(a) * 3.0, 0x5a4026, 6, Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); }
    const gr = [0x2f6a3a, 0x3f8a42, 0x2a5a34, 0x4a9a48, 0x356f3a];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; b.geo('leaf', blob(5 + (i % 3), 1, 0.3, i + 1), gr[i % 5], Math.cos(a) * 6, 12 + (i % 3) * 2, Math.sin(a) * 6); }
    b.geo('leaf', blob(7, 1, 0.3, 14), gr[3], 0, 16, 0);
    b.cyl('wood', 5.0, 5.0, 0.4, 0, 6.4, 0, 0x7a5630, 14); b.cyl('wood', 3.2, 3.2, 3.0, 2.2, 6.8, 0, 0x8a6a40, 10); b.cone('thatch', 3.8, 2.5, 2.2, 9.8, 0, 0x5a8a3a, 10);
    b.box('wood', 1.0, 1.4, 0.1, 5.1, 6.8, 0, 0x3a2616, Math.PI / 2); b.box('glow', 0.8, 0.8, 0.1, 2.2, 8.0, -3.1, 0x2a3a48);
    for (let i = 0; i < 12; i++) b.box('wood', 1.4, 0.12, 0.35, 3.9, 0.5 + i * 0.5, -2.8 + i * 0.0 - 1.5 + 0, 0x6a4a28, 0.3 - i * 0.02);
    for (let i = 0; i < 14; i++) b.cyl('wood', 0.04, 0.04, 6, -4.9 + 0.0, 0, 0, 0x6a4a28, 4);
    b.cyl('wood', 0.04, 0.04, 6.4, 5.0, 0.2, 1.2, 0x6a4a28, 4); b.cyl('wood', 0.04, 0.04, 6.4, 5.0, 0.2, -1.2, 0x6a4a28, 4);
    for (let i = 0; i < 12; i++) b.box('wood', 0.1, 0.1, 2.5, 5.0, 0.4 + i * 0.5, 0, 0x6a4a28);
    for (let i = 0; i < 14; i++) { const a = rnd() * 6.28, r = 5 + rnd() * 7; const mx = Math.cos(a) * r, mz = Math.sin(a) * r; b.cyl('plaster', 0.07, 0.09, 0.45, mx, 0, mz, 0xf0e8d0, 6); b.sph('magic', 0.28, mx, 0.5, mz, 0x60ffd0, 1, 0.5, 1, 8); rt.magic.push(new THREE.Vector3(mx, 0.6, mz)); }
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; b.sph('glow', 0.14, Math.cos(a) * 4.8, 6.0, Math.sin(a) * 4.8, 0xffd080, 1, 1, 1, 6); b.cyl('wood', 0.01, 0.01, 0.5, Math.cos(a) * 4.8, 6.1, Math.sin(a) * 4.8, 0x3a2616, 3); }
    rt.lamps.push(new THREE.Vector3(0, 8, 0));
    g.add(b.build()); circles.push([0, 0, 3.3]);
  } else if (id === 'oasis') {
    // بركة الواحة
    const pond = new THREE.Mesh(new THREE.CircleGeometry(9, 28), new THREE.MeshStandardMaterial({ color: 0x1f9fb0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.88 }));
    pond.rotation.x = -Math.PI / 2; pond.position.y = 0.08; g.add(pond);
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.28; b.geo('plain', blob(0.45 + rnd() * 0.3, 1, 0.5, i + 3, 0.7), 0xb8a888, Math.cos(a) * 9.3, 0.2, Math.sin(a) * 9.3); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + 0.2; const r = 10 + rnd() * 2; const px = Math.cos(a) * r, pz = Math.sin(a) * r;
      b.cyl('plain', 0.2, 0.3, 6, px, 0, pz, 0x9a7a4a, 7, 0, 0, 0.12); b.push(px - 0.7, 5.95, pz);
      for (let k = 0; k < 8; k++) { b.push(0, 0, 0, (k / 8) * 6.28); b.box('leaf', 0.8, 0.06, 3.4, 0, 0, 1.7, 0x3d8a3a, 0, 0.5); b.pop(); } b.pop(); circles.push([px, pz, 0.5]); }
    // خيام
    for (let i = 0; i < 3; i++) { const a = 1.2 + i * 0.9, r = 20; const tx = Math.cos(a) * r, tz = Math.sin(a) * r; b.cone('cloth', 3.2, 3.2, tx, 0, tz, [0xb03a3a, 0xe8c050, 0x2a8a8a][i], 6, 0, a); b.cone('cloth', 1.1, 1.4, tx + Math.cos(a) * 2.6, 0, tz + Math.sin(a) * 2.6, 0x1a1210, 4, 0, a); b.cyl('wood', 0.05, 0.05, 1.0, tx, 3.2, tz, 0x4a3018, 4); circles.push([tx, tz, 2.7]); }
    // برج الواحة
    b.box('plaster', 5, 3, 5, -16, 0, -8, st.wallColor); b.box('plaster', 3.6, 5, 3.6, -16, 3, -8, st.wallColor); b.cyl('plaster', 1.6, 1.8, 2.5, -16, 8, -8, st.wallColor, 12);
    b.geo('plaster', new THREE.SphereGeometry(1.9, 16, 10, 0, 6.28, 0, Math.PI / 2), st.accent, -16, 10.5, -8); b.cyl('gold', 0.05, 0.05, 1.5, -16, 12.4, -8, 0xd8b04a, 5); b.sph('gold', 0.2, -16, 13.9, -8, 0xd8b04a, 1, 1, 1, 8);
    b.box('wood', 1.2, 2.2, 0.15, -16, 0, -5.45, 0x4a2e18); b.box('glow', 0.6, 0.9, 0.1, -16, 6, -6.15, 0x2a3a48);
    boxes.push([-16, -8, 2.7, 2.7]);
    for (let i = 0; i < 5; i++) { const cx = 2 + i * 1.6, cz = 13 + (i % 2); crateBox(b, cx, cz, 0, 0.9, i); }
    for (let i = 0; i < 4; i++) { b.cyl('plain', 0.4, 0.45, 0.9, -4 + i * 1.3, 0, 14, [0xc03a3a, 0xe0a030, 0x4a8a3a, 0x8a3a8a][i], 10); b.cyl('plain', 0.3, 0.1, 0.12, -4 + i * 1.3, 0.9, 14, 0xe8742a, 10); }
    g.add(b.build());
  } else if (id === 'watchtower') {
    b.box('stone', 6.5, 14, 6.5, 0, 0, 0, st.wallColor); b.box('stone', 7.6, 0.8, 7.6, 0, 14, 0, 0xa0a8b4);
    for (let i = 0; i < 12; i++) { const a = i % 3; const side = Math.floor(i / 3); const x = (a - 1) * 2.6, z = 3.6; b.push(0, 0, 0, (side * Math.PI) / 2); b.box('stone', 1.4, 1.1, 0.6, x, 14.8, z, 0xa0a8b4); b.pop(); }
    for (const s of [-1, 1]) for (const k of [0, 1]) b.box('cloth', 0.7, 1.2, 0.12, k ? s * 3.3 : 0, 9, k ? 0 : s * 3.3, 0x15121c, k ? Math.PI / 2 : 0);
    b.box('wood', 2.0, 3.0, 0.2, 0, 0, 3.3, 0x3a2e48); b.geo('wood', archGeo(1.0, 0.2), 0x2e2440, 0, 3, 3.3);
    b.cone('plaster', 5.2, 4.6, 0, 14.8, 0, 0xf4f8ff, 4, 0, Math.PI / 4); b.cyl('wood', 0.06, 0.06, 2.2, 0, 19.2, 0, 0x4a3018, 5); b.box('cloth', 0.02, 0.8, 1.4, 0, 20.4, 0.7, 0x2a6ac0);
    for (const x of [-3.6, 3.6]) { b.cyl('metal', 0.5, 0.35, 0.5, x, 14.8, 3.6, 0x3a3c44, 8); b.sph('glow', 0.3, x, 15.4, 3.6, 0xff8a30, 1, 1, 1, 6); rt.lamps.push(new THREE.Vector3(x, 15.8, 3.6)); }
    for (let i = 0; i < 7; i++) { const a = -0.4 + i * 0.35; b.box('wood', 0.3, 2.6, 0.3, 8 + i * 1.5, 0, 6 - i * 0.0, 0x4a3a30); b.cone('wood', 0.2, 0.8, 8 + i * 1.5, 2.6, 6, 0x4a3a30, 4); void a; }
    b.box('stone', 2.0, 0.8, 1.2, -8, 0, 5, 0x9aa2ae); b.box('stone', 1.4, 0.5, 1.0, -8.4, 0.8, 5, 0xe8f0ff);
    for (let i = 0; i < 4; i++) { b.cone('leaf', 1.6, 4.2, -9 + i * 2.2, 0, -7 + (i % 2) * 2, 0x2b5a35, 8); b.cone('leaf', 1.2, 2.4, -9 + i * 2.2, 2.2, -7 + (i % 2) * 2, 0xf4f8ff, 8); }
    g.add(b.build()); boxes.push([0, 0, 3.7, 3.7]);
  }
  shadowAll(g);
  return { g, boxes, circles };
}

// ============================================================ تجميع المدينة
export interface NpcSpawn { kind: 'merchant' | 'innkeeper' | 'clerk' | 'villager' | 'guard' | 'crier' | 'child' | 'farmer' | 'dog'; x: number; z: number; yaw: number; roam: number }
export interface TownRT {
  def: TownDef; L: TownLayout; group: THREE.Group; y: number;
  merchant: { x: number; z: number; yaw: number }; counter: { x: number; z: number }; drop: { x: number; z: number };
  inn: { x: number; z: number }; innkeeper: { x: number; z: number; yaw: number }; secondKind: 'inn' | 'hq';
  board: { x: number; z: number }; well: { x: number; z: number }; plot: { x: number; z: number; ry: number };
  stakes: THREE.Group; warehouse: THREE.Group; yard: { x: number; z: number }[]; branchSign: { x: number; z: number };
  lamps: THREE.Vector3[]; smoke: THREE.Vector3[]; magic: THREE.Vector3[]; spinners: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; sp: number }[]; npcs: NpcSpawn[];
}

export function buildTowns(scene: THREE.Scene, col: Colliders): Record<TownId, TownRT> {
  const out = {} as Record<TownId, TownRT>;
  for (const t of TOWNS) {
    const L = LAYOUT[t.id], y = TOWN_H[t.id], st = t.style;
    const group = new THREE.Group(); group.position.set(t.x, y, t.z); scene.add(group);
    const rt: TownRT = {
      def: t, L, group, y, merchant: { x: 0, z: 0, yaw: 0 }, counter: { x: 0, z: 0 }, drop: { x: 0, z: 0 }, inn: { x: 0, z: 0 }, innkeeper: { x: 0, z: 0, yaw: 0 },
      secondKind: t.hasHQ ? 'hq' : 'inn', board: { x: 0, z: 0 }, well: { x: t.x, z: t.z }, plot: { x: L.plot.x, z: L.plot.z, ry: L.plot.ry }, stakes: new THREE.Group(), warehouse: new THREE.Group(),
      yard: [], branchSign: { x: 0, z: 0 }, lamps: [], smoke: [], magic: [], spinners: [], npcs: [],
    };
    const rel = (s: Slot) => ({ x: s.x - t.x, z: s.z - t.z });
    // ---- السوق
    const mk = buildHouse(st, 'market', t);
    { const r = rel(L.market); mk.group.position.set(r.x, 0, r.z); mk.group.rotation.y = L.market.ry; group.add(mk.group);
      col.addBox(L.market.x, L.market.z, mk.w / 2 + 0.6, mk.d / 2 + 0.6, L.market.ry);
      const cz = mk.d / 2 + 3.3; const c = HW(0, 0, L.market, 0, cz); col.addBox(c.x, c.z, 3.4, 0.7, L.market.ry);
      const m = HW(0, 0, L.market, 0.2, mk.d / 2 + 1.9); rt.merchant = { x: m.x, z: m.z, yaw: L.market.ry };
      const cu = HW(0, 0, L.market, 0, mk.d / 2 + 5.4); rt.counter = cu; rt.drop = HW(0, 0, L.market, 3.4, mk.d / 2 + 6.6);
      for (const l of mk.lamps) { const p = HW(0, 0, L.market, l.x, l.z); rt.lamps.push(new THREE.Vector3(p.x, y + l.y, p.z)); }
      const ch = HW(0, 0, L.market, mk.chimney.x, mk.chimney.z); rt.smoke.push(new THREE.Vector3(ch.x, y + mk.chimney.y, ch.z));
      // حواجز الكتل الجانبية
      const s1 = HW(0, 0, L.market, -5.0, cz - 0.4); col.addBox(s1.x, s1.z, 1.4, 1.1, L.market.ry);
      const s2 = HW(0, 0, L.market, 5.4, cz - 0.6); col.addBox(s2.x, s2.z, 0.8, 1.0, L.market.ry);
    }
    // ---- البيت الثاني
    const sk = buildHouse(st, rt.secondKind, t);
    { const r = rel(L.second); sk.group.position.set(r.x, 0, r.z); sk.group.rotation.y = L.second.ry; group.add(sk.group);
      col.addBox(L.second.x, L.second.z, sk.w / 2 + 0.6, sk.d / 2 + 0.6, L.second.ry);
      if (rt.secondKind === 'hq') { const tw = HW(0, 0, L.second, -sk.w / 2 - 1.5, -0.5); col.addCircle(tw.x, tw.z, 2.5); }
      else { const e = HW(0, 0, L.second, sk.w / 2 + 3.0, 0.8); col.addBox(e.x, e.z, 0.6, 0.6, L.second.ry); }
      const d = HW(0, 0, L.second, 0, sk.d / 2 + 2.6); rt.inn = d;
      const ik = HW(0, 0, L.second, rt.secondKind === 'hq' ? 2.0 : 2.4, sk.d / 2 + 1.6); rt.innkeeper = { x: ik.x, z: ik.z, yaw: L.second.ry };
      for (const l of sk.lamps) { const p = HW(0, 0, L.second, l.x, l.z); rt.lamps.push(new THREE.Vector3(p.x, y + l.y, p.z)); }
      const ch = HW(0, 0, L.second, sk.chimney.x, sk.chimney.z); rt.smoke.push(new THREE.Vector3(ch.x, y + sk.chimney.y, ch.z));
    }
    // ---- الساحة: البئر ولوحة الإعلانات والمصابيح
    const plaza = new B();
    plaza.cyl('stone', 1.35, 1.5, 0.95, 0, 0, 0, 0x8a8a86, 14); plaza.cyl('cloth', 1.0, 1.0, 0.05, 0, 0.8, 0, 0x14323a, 14);
    for (const s of [-1, 1]) plaza.box('wood', 0.16, 2.6, 0.16, s * 1.2, 0.8, 0, 0x4a3018);
    plaza.box('wood', 2.8, 0.14, 0.14, 0, 3.2, 0, 0x3a2616); plaza.cyl('wood', 0.07, 0.07, 1.8, 0, 2.2, 0, 0x6a4a28, 6, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) plaza.box(st.roofMat, 1.7, 0.1, 1.9, s * 0.62, 3.5, 0, st.roofColor, 0, 0, -s * 0.6);
    plaza.cyl('wood', 0.2, 0.17, 0.3, 0.0, 1.9, 0.0, 0x6a4a28, 8); plaza.cyl('metal', 0.005, 0.005, 0.8, 0, 2.2, 0, 0x2a2c34, 3);
    const wellG = plaza.build(); group.add(wellG); col.addCircle(t.x, t.z, 1.7);
    const bd = new B();
    bd.box('wood', 0.2, 2.6, 0.2, -1.2, 0, 0, 0x4a3018); bd.box('wood', 0.2, 2.6, 0.2, 1.2, 0, 0, 0x4a3018); bd.box('wood', 2.7, 1.5, 0.12, 0, 0.9, 0.0, 0x7a5630);
    bd.box('roof', 3.1, 0.14, 1.3, 0, 2.55, 0.15, st.roofColor, 0, -0.22);
    const papers = [0xf6ecd2, 0xe8d6a0, 0xf0e4c0, 0xdcc890, 0xf6ecd2];
    papers.forEach((c, i) => bd.box('cloth', 0.5, 0.65, 0.02, -1.0 + i * 0.5, 1.15 + (i % 2) * 0.2, 0.08, c, 0, 0, (i - 2) * 0.05));
    const bw = bd.build(); const bwp = { x: t.x - Math.sin(L.market.ry + 0.9) * 0, z: t.z };
    let ang = 0, bs = -1;
    for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283; let sc = 9; for (const o of [...L.roadAngles, L.market.ang, L.second.ang]) sc = Math.min(sc, Math.abs(Math.atan2(Math.sin(a - o), Math.cos(a - o)))); if (sc > bs) { bs = sc; ang = a; } }
    const bxx = Math.cos(ang) * 9, bzz = Math.sin(ang) * 9;
    bw.position.set(bxx, 0, bzz); bw.rotation.y = Math.atan2(-bxx, -bzz); group.add(bw); rt.board = { x: t.x + bxx + Math.sin(bw.rotation.y) * 1.8, z: t.z + bzz + Math.cos(bw.rotation.y) * 1.8 }; void bwp;
    col.addBox(t.x + bxx, t.z + bzz, 1.5, 0.4, bw.rotation.y);
    const lampB = new B();
    for (let i = 0; i < 4; i++) { const a0 = (i / 4) * 6.28 + 0.8; const a = a0 + (L.roadAngles.some((ra) => Math.abs(Math.atan2(Math.sin(a0 - ra), Math.cos(a0 - ra))) < 0.3) ? 0.5 : 0); const lx = Math.cos(a) * 12.5, lz = Math.sin(a) * 12.5; lanternPost(lampB, lx, lz, rt.lamps, new THREE.Vector3(t.x, y, t.z)); col.addCircle(t.x + lx, t.z + lz, 0.3); }
    // بعض الزينة: قناديل، براميل، ورود
    const rnd = mulberry32(t.id.length * 31 + t.x);
    for (let i = 0; i < 6; i++) { const a = rnd() * 6.28, r = 15 + rnd() * 5; if (rt.L.roadAngles.some((ra) => Math.abs(Math.atan2(Math.sin(a - ra), Math.cos(a - ra))) < 0.35)) continue; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (i % 3 === 0) { barrel(lampB, x, z); col.addCircle(t.x + x, t.z + z, 0.4); } else if (i % 3 === 1) { crateBox(lampB, x, z, 0, 0.8, rnd() * 3); col.addCircle(t.x + x, t.z + z, 0.6); } else { hay(lampB, x, z, 0.8); col.addCircle(t.x + x, t.z + z, 0.8); } }
    group.add(lampB.build());
    // لافتات المداخل
    for (const ra of L.roadAngles) {
      const sx = Math.cos(ra) * 66, sz = Math.sin(ra) * 66 + 0;
      const px = sx + Math.cos(ra + Math.PI / 2) * 6.5, pz = sz + Math.sin(ra + Math.PI / 2) * 6.5;
      const sb = new B(); sb.cyl('wood', 0.1, 0.12, 3.2, 0, 0, 0, 0x4a3018, 7); sb.box('wood', 0.08, 0.08, 1.6, 0, 3.0, 0.8, 0x4a3018);
      const sg = new THREE.Group(); sg.add(sb.build()); const m = signMesh(t.name, '🏰', 2.2); m.position.set(0, 2.3, 0.15); sg.add(m);
      sg.position.set(px, 0, pz); sg.rotation.y = Math.atan2(-(px), -(pz)) + Math.PI; group.add(sg);
      const wy = H(t.x + px, t.z + pz) - y; sg.position.y = wy; col.addCircle(t.x + px, t.z + pz, 0.3);
    }
    // ---- المعلم
    const lm = { spinners: rt.spinners, smoke: [] as THREE.Vector3[], lamps: [] as THREE.Vector3[], magic: [] as THREE.Vector3[] };
    const lmk = landmark(t.landmark, st, lm);
    {
      const r = rel(L.landmark); lmk.g.position.set(r.x, 0, r.z); lmk.g.rotation.y = L.landmark.ry; group.add(lmk.g);
      if (t.biome === 'coast') lmk.g.position.y = H(L.landmark.x, L.landmark.z) - y;
      for (const [bx, bz, hw, hd] of lmk.boxes) { const p = HW(0, 0, L.landmark, bx, bz); col.addBox(p.x, p.z, hw, hd, L.landmark.ry); }
      for (const [cx, cz, cr] of lmk.circles) { const p = HW(0, 0, L.landmark, cx, cz); col.addCircle(p.x, p.z, cr); }
      const gy = lmk.g.position.y;
      const cv = (v: THREE.Vector3) => { const p = HW(0, 0, L.landmark, v.x, v.z); return new THREE.Vector3(p.x, y + gy + v.y, p.z); };
      lm.lamps.forEach((v) => rt.lamps.push(cv(v))); lm.smoke.forEach((v) => rt.smoke.push(cv(v))); lm.magic.forEach((v) => rt.magic.push(cv(v)));
      if (t.biome === 'coast' && L.shore) {
        const pb = new B(); const sx = L.shore.x - t.x + 8;
        for (let i = 0; i < 34; i++) { pb.box('wood', 0.62, 0.14, 3.6, sx - i * 0.6, 1.0 - y, L.shore.z - t.z, i % 2 ? 0x7a5a38 : 0x6a4a2c); }
        for (let i = 0; i < 12; i++) for (const s of [-1.7, 1.7]) { pb.cyl('wood', 0.14, 0.16, 3.4, sx - i * 1.8, -1.5 - y, L.shore.z - t.z + s, 0x4a3018, 6); }
        for (let i = 0; i < 3; i++) { barrel(pb, sx - 6 - i * 4, L.shore.z - t.z + 1.2, 1.14 - y, 0x7a5630); crateBox(pb, sx - 7 - i * 4, L.shore.z - t.z - 1.0, 1.14 - y, 0.8, i); }
        for (let k = 0; k < 2; k++) {
          const bx = sx - 12 - k * 8, bz = L.shore.z - t.z + (k ? -5.5 : 5.5);
          pb.geo('wood', new THREE.SphereGeometry(1, 14, 8, 0, 6.283, 0, Math.PI / 2), k ? 0x3a6a8a : 0x8a3a30, bx, -0.1 - y + 0.55, bz, Math.PI, 0, 0, 2.6, 0.9, 0.95);
          pb.box('wood', 4.4, 0.1, 1.4, bx, 0.38 - y, bz, 0xa27844); pb.cyl('wood', 0.07, 0.09, 4.2, bx - 0.3, 0.4 - y, bz, 0x4a3018, 6);
          pb.box('cloth', 0.04, 2.8, 1.9, bx - 0.3, 1.2 - y, bz + 0.1, 0xf0e6d0); pb.box('cloth', 0.04, 0.5, 1.9, bx - 0.3, 3.3 - y, bz + 0.1, 0xc03a30);
        }
        const pier = pb.build(); group.add(pier); shadowAll(pier);
        col.addBox(L.shore.x - 8, L.shore.z, 0.0001, 0.0001, 0);
      }
    }
    // ---- أرض الفرع
    {
      const r = rel(L.plot); const pg = new THREE.Group(); pg.position.set(r.x, H(L.plot.x, L.plot.z) - y, r.z); pg.rotation.y = L.plot.ry; group.add(pg);
      const sb = new B();
      for (const sx of [-5, 5]) for (const sz of [-4, 4]) { sb.cyl('wood', 0.1, 0.13, 1.4, sx, 0, sz, 0x6a4a28, 6); }
      for (const s of [-4, 4]) { sb.box('cloth', 10, 0.04, 0.04, 0, 0.9, s, 0xc8b690); }
      for (const s of [-5, 5]) { sb.box('cloth', 0.04, 0.04, 8, s, 0.9, 0, 0xc8b690); }
      sb.box('wood', 0.12, 2.0, 0.12, 0, 0, 4.2, 0x4a3018);
      const stk = sb.build(); rt.stakes = stk; pg.add(stk);
      const sg = signMesh('أرض للبيع', '📜', 1.6, '#4a3a20'); sg.position.set(0, 1.8, 4.3); stk.add(sg);
      // مستودع
      const wb = new B(); wb.jitter = 0.05;
      const wst: TownStyle = { ...st, wall: 'wood', wallColor: st.wall === 'wood' ? st.wallColor : 0xb08a5a };
      const w = 9, d = 7;
      wb.box('stone', w + 0.4, 0.6, d + 0.4, 0, 0, 0, 0x7a7a78); wb.box('wood', w, 3.4, d, 0, 0.6, 0, wst.wallColor);
      for (let i = 0; i <= 6; i++) { wb.box('wood', 0.2, 3.4, 0.14, -w / 2 + i * w / 6, 0.6, d / 2 + 0.02, st.timber); wb.box('wood', 0.2, 3.4, 0.14, -w / 2 + i * w / 6, 0.6, -d / 2 - 0.02, st.timber); }
      wb.box('wood', w + 0.2, 0.2, 0.15, 0, 3.8, d / 2 + 0.02, st.timber);
      const hd = d / 2 + 0.7, rise = hd * 0.7, slab = Math.hypot(hd, rise) + 0.15, ang2 = Math.atan2(rise, hd), top = 4.0;
      for (const s of [-1, 1]) wb.box(st.roofMat, w + 1.2, 0.24, slab, 0, top + rise / 2 - 0.1, s * hd / 2, st.roofColor, 0, s * ang2);
      wb.geo('wood', gableTri(d, rise, w), wst.wallColor, 0, top, 0); wb.box('wood', w + 1.3, 0.18, 0.28, 0, top + rise - 0.02, 0, st.timber);
      wb.box('wood', 3.2, 2.8, 0.14, 0, 0.6, d / 2 + 0.05, 0x5a3a20); wb.box('metal', 3.3, 0.1, 0.16, 0, 1.2, d / 2 + 0.06, 0x3a3c44); wb.box('metal', 3.3, 0.1, 0.16, 0, 2.8, d / 2 + 0.06, 0x3a3c44); wb.box('wood', 0.06, 2.8, 0.18, 0, 0.6, d / 2 + 0.07, 0x2a1a0c);
      wb.box('wood', 0.2, 2.2, 0.2, -w / 2 - 0.6, 0, d / 2 + 2.0, 0x4a3018); wb.box('wood', 1.6, 0.14, 0.14, -w / 2 + 0.2, 3.0, d / 2 + 2.0, 0x4a3018);
      wb.box('cloth', 0.02, 0.6, 1.1, w / 2 - 0.2, 6.4, d / 2 - 0.1, 0xb02a2a); wb.cyl('wood', 0.04, 0.04, 2.2, w / 2 - 0.2, 4.6, d / 2 - 0.1, 0x3a2616, 5);
      const wh = wb.build(); wh.visible = false; rt.warehouse = wh; pg.add(wh);
      const wsg = signMesh('فرع الشركة', '🏪', 2.0, '#2a3a6a'); wsg.position.set(0, 4.6, d / 2 + 0.2); wh.add(wsg);
      for (let r2 = 0; r2 < 3; r2++) for (let c = 0; c < 8; c++) { const lx = -4.2 + c * 1.2, lz = d / 2 + 2.2 + r2 * 1.15; const p = HW(0, 0, L.plot, lx, lz); rt.yard.push({ x: p.x, z: p.z }); }
      const pc = HW(0, 0, L.plot, 0, d / 2 + 2.4); rt.branchSign = pc;
      shadowAll(pg);
      const bb = HW(0, 0, L.plot, 0, 0); col.addBox(bb.x, bb.z, w / 2 + 0.5, d / 2 + 0.5, L.plot.ry);
    }
    // ---- شخصيات المدينة
    const mp = rt.merchant, ik = rt.innkeeper;
    rt.npcs.push({ kind: 'merchant', x: mp.x, z: mp.z, yaw: mp.yaw, roam: 0 });
    rt.npcs.push({ kind: rt.secondKind === 'hq' ? 'clerk' : 'innkeeper', x: ik.x, z: ik.z, yaw: ik.yaw, roam: 0 });
    rt.npcs.push({ kind: 'crier', x: t.x + Math.cos(L.market.ang + 2.2) * 6, z: t.z + Math.sin(L.market.ang + 2.2) * 6, yaw: 0, roam: 0 });
    for (let i = 0; i < 3; i++) rt.npcs.push({ kind: i === 2 ? 'child' : 'villager', x: t.x + (rnd() - 0.5) * 20, z: t.z + (rnd() - 0.5) * 20, yaw: rnd() * 6, roam: 13 });
    if (t.id === 'greenhollow') rt.npcs.push({ kind: 'farmer', x: t.x + 20, z: t.z - 38, yaw: 1, roam: 8 });
    rt.npcs.push({ kind: 'dog', x: t.x + 4, z: t.z + 4, yaw: 0, roam: 16 });
    const ge = L.roadAngles[0] ?? 0;
    for (const s of [-1, 1]) rt.npcs.push({ kind: 'guard', x: t.x + Math.cos(ge) * 62 + Math.cos(ge + Math.PI / 2) * s * 7, z: t.z + Math.sin(ge) * 62 + Math.sin(ge + Math.PI / 2) * s * 7, yaw: ge + Math.PI + s * 0.4, roam: 0 });
    shadowAll(group);
    out[t.id] = rt;
  }
  void ROAD_PATHS; void mats;
  return out;
}
