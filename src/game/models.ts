import * as THREE from 'three';
import { B, blob, shadowAll } from './build';
import type { GoodId } from './data';
import { GOODS } from './data';

/*
  ========  منهج التصميم (٤ مراحل) لكل مجسّم  ========
  ١- التفكير في الشكل: مثلاً التاجر = رجل قوي البنية بقبعة بريش ومعطف سفر وحقيبة ومحفظة نقود.
  ٢- النقد: النسب الواقعية تبدو جامدة، والمجسمات الدقيقة جداً ثقيلة ← نحتاج هيكلاً مفصلياً بسيطاً + تفاصيل مدمجة.
  ٣- الفرز: نختار مفاصل (ورك/كتف/كوع/ركبة/رقبة) + قطع ملبس + إكسسوارات تعطي هوية الشخصية.
  ٤- الصنع: نبني كل جزء بقطع هندسية مدمجة بألوان رؤوس + خامات Poly Haven للخشب والحجر والقماش.
*/

// ============================================================ البشر
export interface HumanOpts {
  skin: number; coat: number; pants?: number; hat?: string; hatColor?: number; beard?: number | null; hair?: number;
  female?: boolean; cloak?: number | null; scale?: number; armor?: boolean; mask?: boolean; apron?: boolean; boots?: number;
  weapon?: 'spear' | 'sword' | 'club' | 'lute' | null; satchel?: boolean; belt?: number; child?: boolean;
}
export interface Human {
  group: THREE.Group; hips: THREE.Group; torso: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group;
  foreL: THREE.Group; foreR: THREE.Group; legL: THREE.Group; legR: THREE.Group; shinL: THREE.Group; shinR: THREE.Group;
  hold: THREE.Group; cloak?: THREE.Group; ph: number;
}
const grp = (b: B, p?: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = b.build(); g.position.set(x, y, z); p?.add(g); return g; };
const empty = (p: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };

export function makeHuman(o: HumanOpts): Human {
  const root = new THREE.Group();
  const pants = o.pants ?? 0x4a3a2c, boots = o.boots ?? 0x2e2118, belt = o.belt ?? 0x3a2616;
  const hips = empty(root, 0, 0.92, 0);
  { const b = new B(); b.cyl('cloth', 0.19, 0.19, 0.2, 0, -0.08, 0, pants, 10); grp(b, hips); }
  // الأرجل
  const mkLeg = (sx: number) => {
    const leg = empty(hips, sx * 0.1, 0, 0);
    const b = new B(); b.cyl('cloth', 0.088, 0.072, 0.46, 0, -0.46, 0, pants, 8); b.sph('cloth', 0.08, 0, -0.01, 0, pants, 1, 1, 1, 8); grp(b, leg);
    const shin = empty(leg, 0, -0.46, 0);
    const c = new B();
    c.cyl('cloth', 0.07, 0.058, 0.3, 0, -0.34, 0, pants, 8);
    c.cyl('cloth', 0.075, 0.085, 0.24, 0, -0.46, 0, boots, 8);
    c.box('cloth', 0.13, 0.1, 0.3, 0, -0.46, 0.06, boots); c.box('cloth', 0.135, 0.03, 0.31, 0, -0.46, 0.065, 0x1a120c);
    grp(c, shin); return { leg, shin };
  };
  const L = mkLeg(-1), R = mkLeg(1);
  const torso = empty(hips, 0, 0.08, 0);
  {
    const b = new B();
    b.geo('cloth', new THREE.CylinderGeometry(0.2, 0.16, 0.56, 12), o.coat, 0, 0.3, 0, 0, 0, 0, 1.05, 1, 0.68);
    b.geo('cloth', new THREE.CylinderGeometry(0.165, o.female ? 0.4 : 0.26, o.female ? 0.74 : 0.34, 12), o.coat, 0, o.female ? -0.3 : -0.08, 0, 0, 0, 0, 1, 1, 0.9);
    b.cyl('cloth', 0.176, 0.176, 0.07, 0, 0.0, 0, belt, 12); b.box('gold', 0.07, 0.06, 0.03, 0, 0.0, 0.16, 0xd8b04a);
    b.sph('cloth', 0.07, -0.19, -0.08, 0.1, 0x6a4a2a, 1, 1.2, 0.8, 8);
    b.box('cloth', 0.34, 0.07, 0.03, 0, 0.47, 0.12, o.armor ? 0x7a808c : 0xffffff, 0, 0.0, 0);
    if (o.apron) b.box('cloth', 0.28, 0.5, 0.03, 0, -0.18, 0.15, 0xf2ece0);
    if (o.armor) { b.geo('metal', new THREE.CylinderGeometry(0.205, 0.17, 0.42, 12), 0x9aa2b0, 0, 0.34, 0, 0, 0, 0, 1.06, 1, 0.74); b.box('metal', 0.04, 0.38, 0.03, 0, 0.14, 0.2, 0xcfd6e0); }
    if (o.satchel) { b.box('cloth', 0.26, 0.22, 0.12, 0.2, -0.16, -0.12, 0x7a5430); b.box('cloth', 0.05, 0.62, 0.02, 0.0, 0.0, 0.0, 0x3a2616, 0, 0, 0.7); b.box('gold', 0.05, 0.04, 0.02, 0.2, -0.04, -0.06, 0xd8b04a); }
    b.cyl('cloth', 0.065, 0.075, 0.1, 0, 0.56, 0, o.skin, 8);
    grp(b, torso);
  }
  const mkArm = (sx: number) => {
    const arm = empty(torso, sx * 0.26, 0.52, 0);
    const b = new B();
    b.sph('cloth', 0.085, 0, 0, 0, o.armor ? 0x9aa2b0 : o.coat, 1, 1, 1, 8);
    b.cyl('cloth', 0.068, 0.058, 0.3, 0, -0.3, 0, o.coat, 8); grp(b, arm);
    const fore = empty(arm, 0, -0.3, 0);
    const c = new B();
    c.cyl('cloth', 0.058, 0.05, 0.26, 0, -0.26, 0, o.coat, 8); c.cyl('cloth', 0.054, 0.054, 0.05, 0, -0.27, 0, belt, 8);
    c.sph('cloth', 0.052, 0, -0.3, 0.01, o.skin, 1, 1.1, 0.9, 8);
    grp(c, fore); return { arm, fore };
  };
  const AL = mkArm(-1), AR = mkArm(1);
  const head = empty(torso, 0, 0.66, 0);
  {
    const b = new B(); b.jitter = 0.02;
    b.sph('cloth', 0.118, 0, 0.08, 0, o.skin, 0.92, 1.1, 1, 14);
    b.cone('cloth', 0.025, 0.06, 0, 0.065, 0.118, o.skin, 6, Math.PI / 2);
    b.sph('cloth', 0.016, -0.045, 0.1, 0.105, 0x15110e, 1, 1, 0.6, 6); b.sph('cloth', 0.016, 0.045, 0.1, 0.105, 0x15110e, 1, 1, 0.6, 6);
    b.box('cloth', 0.05, 0.012, 0.015, -0.045, 0.125, 0.108, 0x3a2a1a, 0, 0, 0.12); b.box('cloth', 0.05, 0.012, 0.015, 0.045, 0.125, 0.108, 0x3a2a1a, 0, 0, -0.12);
    b.sph('cloth', 0.03, -0.108, 0.08, 0, o.skin, 0.5, 1, 1, 6); b.sph('cloth', 0.03, 0.108, 0.08, 0, o.skin, 0.5, 1, 1, 6);
    b.box('cloth', 0.05, 0.012, 0.012, 0, 0.03, 0.105, 0xa0605a);
    const hair = o.hair ?? 0x3a2a1c;
    if (o.beard) { b.sph('cloth', 0.09, 0, 0.0, 0.05, o.beard, 1, 1.1, 0.8, 10); b.sph('cloth', 0.04, -0.03, 0.04, 0.105, o.beard, 1.6, 0.6, 0.7, 6); b.sph('cloth', 0.04, 0.03, 0.04, 0.105, o.beard, 1.6, 0.6, 0.7, 6); }
    if (o.female) { b.sph('cloth', 0.125, 0, 0.1, -0.02, hair, 1, 1.05, 1.05, 10); b.box('cloth', 0.24, 0.4, 0.1, 0, -0.3, -0.1, hair); }
    else if (o.hat !== 'helmet' && o.hat !== 'hood') b.sph('cloth', 0.122, 0, 0.11, -0.02, hair, 0.95, 0.95, 1, 10);
    const hc = o.hatColor ?? o.coat;
    switch (o.hat) {
      case 'feathered': b.cyl('cloth', 0.26, 0.26, 0.018, 0, 0.17, 0, hc, 16); b.cyl('cloth', 0.12, 0.15, 0.13, 0, 0.17, 0, hc, 14); b.cyl('cloth', 0.153, 0.153, 0.03, 0, 0.175, 0, 0x2a1a10, 14); b.cone('cloth', 0.02, 0.28, 0.1, 0.22, -0.05, 0xc03a30, 5, 0.3, 0, -1.1); b.box('gold', 0.03, 0.03, 0.01, 0.0, 0.18, 0.15, 0xd8b04a); break;
      case 'cap': b.sph('cloth', 0.13, 0, 0.17, 0, hc, 1, 0.55, 1, 10); b.box('cloth', 0.16, 0.012, 0.09, 0, 0.16, 0.13, hc); break;
      case 'hood': b.sph('cloth', 0.15, 0, 0.1, -0.01, hc, 1, 1.05, 1.05, 10); b.cone('cloth', 0.12, 0.3, 0, -0.05, -0.12, hc, 8, -2.0); break;
      case 'helmet': b.sph('metal', 0.14, 0, 0.12, 0, 0x9aa2b0, 1, 1.0, 1.05, 12); b.box('metal', 0.03, 0.12, 0.02, 0, 0.04, 0.14, 0x8a929e); b.box('metal', 0.02, 0.07, 0.24, 0, 0.25, 0, 0xb03a30); b.cyl('metal', 0.15, 0.15, 0.03, 0, 0.1, 0, 0x7a828e, 14); break;
      case 'turban': for (let i = 0; i < 3; i++) b.sph('cloth', 0.13 - i * 0.01, 0, 0.15 + i * 0.045, 0, i % 2 ? hc : 0xf2ece0, 1.05, 0.55, 1.05, 10); b.sph('gold', 0.025, 0, 0.19, 0.13, 0x20a0c0, 1, 1, 1, 6); break;
      case 'scarf': b.sph('cloth', 0.13, 0, 0.12, -0.01, hc, 1, 1.0, 1.05, 10); b.box('cloth', 0.22, 0.3, 0.05, 0, -0.18, -0.12, hc); break;
      case 'wizard': b.cyl('cloth', 0.24, 0.24, 0.015, 0, 0.17, 0, hc, 16); b.cone('cloth', 0.15, 0.46, 0, 0.17, 0, hc, 12, -0.15); b.box('gold', 0.2, 0.025, 0.2, 0, 0.19, 0, 0xd8b04a); b.sph('gold', 0.03, 0, 0.2, 0.15, 0xf0e060, 1, 1, 1, 6); break;
      case 'captain': b.cyl('cloth', 0.24, 0.24, 0.025, 0, 0.17, 0, 0x1a1a24, 3, 0, 0.5); b.cyl('cloth', 0.12, 0.13, 0.1, 0, 0.17, 0, 0x1a1a24, 10); b.box('gold', 0.3, 0.012, 0.012, 0, 0.19, 0.24, 0xd8b04a); break;
      case 'fur': b.cyl('cloth', 0.15, 0.17, 0.17, 0, 0.14, 0, 0x8a7a6a, 10); b.sph('cloth', 0.15, 0, 0.3, 0, 0x9a8a7a, 1, 0.45, 1, 8); break;
      default: break;
    }
    if (o.mask) b.box('cloth', 0.2, 0.09, 0.06, 0, 0.0, 0.08, 0x1a1a1a);
    grp(b, head);
  }
  const hold = empty(root, 0, 1.0, 0.4);
  let cloak: THREE.Group | undefined;
  if (o.cloak != null) {
    cloak = empty(torso, 0, 0.54, -0.14);
    const b = new B();
    b.box('cloth', 0.5, 0.95, 0.035, 0, -0.9, -0.0, o.cloak, 0, 0.06); b.cyl('cloth', 0.22, 0.25, 0.1, 0, -0.04, 0.12, o.cloak, 12);
    b.box('gold', 0.04, 0.04, 0.02, 0, -0.01, 0.32, 0xd8b04a);
    grp(b, cloak);
  }
  if (o.weapon === 'spear') { const b = new B(); b.cyl('wood', 0.018, 0.018, 2.0, 0, -0.35, 0, 0x6a4a2a, 6); b.cone('metal', 0.04, 0.2, 0, 1.65, 0, 0xcfd6e0, 6); grp(b, AR.fore, 0, -0.28, 0.02); }
  if (o.weapon === 'sword') { const b = new B(); b.box('metal', 0.04, 0.8, 0.015, 0, 0.0, 0, 0xcfd6e0, 0, 0, 0); b.box('gold', 0.2, 0.03, 0.03, 0, -0.04, 0, 0xd8b04a); grp(b, torso, -0.26, -0.5, -0.05).rotation.z = 0.12; }
  if (o.weapon === 'club') { const b = new B(); b.cyl('wood', 0.07, 0.025, 0.7, 0, -0.1, 0, 0x5a3a20, 7); grp(b, AR.fore, 0, -0.28, 0.04); }
  if (o.weapon === 'lute') { const b = new B(); b.sph('wood', 0.18, 0, 0, 0, 0xb87a3a, 1, 1.15, 0.5, 10); b.cyl('wood', 0.025, 0.025, 0.5, 0, 0.1, 0, 0x4a3018, 5); b.box('wood', 0.07, 0.12, 0.03, 0, 0.58, 0, 0x4a3018); b.cyl('wood', 0.05, 0.05, 0.02, 0, -0.03, 0.09, 0x1a120c, 8, Math.PI / 2); const g = grp(b, torso, 0.1, 0.22, 0.22); g.rotation.set(0.5, 0, 0.9); }
  root.scale.setScalar((o.scale ?? 1) * (o.child ? 0.68 : 1));
  shadowAll(root);
  return { group: root, hips, torso, head, armL: AL.arm, armR: AR.arm, foreL: AL.fore, foreR: AR.fore, legL: L.leg, legR: R.leg, shinL: L.shin, shinR: R.shin, hold, cloak, ph: 0 };
}

export type HumanMode = 'idle' | 'walk' | 'carry' | 'sit' | 'talk' | 'play' | 'point';
export function animHuman(h: Human, mode: HumanMode, t: number, speed: number, dt: number, carryN = 0) {
  const k = Math.min(1, dt * 12);
  const set = (o: THREE.Object3D, x: number, y = 0, z = 0) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.y += (y - o.rotation.y) * k; o.rotation.z += (z - o.rotation.z) * k; };
  const moving = speed > 0.15 && mode !== 'sit';
  if (moving) h.ph += dt * (3.2 + speed * 1.55);
  const ph = h.ph, amp = Math.min(0.9, 0.25 + speed * 0.1);
  let hy = 0.92;
  if (mode === 'sit') {
    set(h.legL, -1.5, 0.05, 0); set(h.legR, -1.5, -0.05, 0); set(h.shinL, 1.45); set(h.shinR, 1.45);
    set(h.armL, -0.75, 0, 0.08); set(h.armR, -0.75, 0, -0.08); set(h.foreL, -0.7); set(h.foreR, -0.7);
    set(h.torso, 0.05 + Math.sin(t * 2) * 0.01); set(h.head, 0, Math.sin(t * 0.7) * 0.2);
    hy = 0.92;
  } else {
    const lp = moving ? Math.sin(ph) : 0;
    set(h.legL, -lp * amp); set(h.legR, lp * amp);
    set(h.shinL, moving ? Math.max(0, Math.cos(ph)) * amp * 1.3 + 0.03 : 0); set(h.shinR, moving ? Math.max(0, -Math.cos(ph)) * amp * 1.3 + 0.03 : 0);
    if (mode === 'carry') {
      const up = -0.95 - Math.min(carryN, 3) * 0.1;
      set(h.armL, up, 0, 0.25); set(h.armR, up, 0, -0.25); set(h.foreL, -0.75, 0, 0.1); set(h.foreR, -0.75, 0, -0.1);
      set(h.torso, -0.1 - carryN * 0.03);
    } else if (mode === 'talk') {
      set(h.armL, 0.05, 0, 0.1); set(h.armR, -0.9 + Math.sin(t * 5) * 0.35, 0, -0.2); set(h.foreR, -0.8 + Math.sin(t * 7) * 0.3);
      set(h.foreL, -0.1); set(h.torso, Math.sin(t * 2) * 0.03); set(h.head, Math.sin(t * 3) * 0.06, Math.sin(t * 1.7) * 0.15);
    } else if (mode === 'point') {
      set(h.armR, -1.5, 0, -0.2); set(h.foreR, -0.1); set(h.armL, 0.05, 0, 0.1); set(h.foreL, -0.1);
    } else if (mode === 'play') {
      set(h.armL, -1.0, 0, 0.3); set(h.armR, -0.7 + Math.sin(t * 6) * 0.15, 0, -0.5); set(h.foreL, -1.2); set(h.foreR, -1.2); set(h.head, 0.1, Math.sin(t * 1.5) * 0.2);
    } else {
      const sw = moving ? Math.sin(ph) * amp * 0.9 : 0;
      set(h.armL, sw + (moving ? 0 : Math.sin(t * 1.4) * 0.02), 0, 0.07); set(h.armR, -sw, 0, -0.07); set(h.foreL, moving ? -0.3 - Math.max(0, -sw) * 0.4 : -0.12); set(h.foreR, moving ? -0.3 - Math.max(0, sw) * 0.4 : -0.12);
      set(h.torso, moving ? 0.07 : Math.sin(t * 1.4) * 0.012, moving ? Math.sin(ph) * 0.1 : 0); set(h.head, 0, moving ? -Math.sin(ph) * 0.06 : Math.sin(t * 0.5) * 0.12);
    }
    if (mode === 'carry') set(h.head, 0, moving ? -Math.sin(ph) * 0.04 : 0);
    hy = 0.92 - (moving ? Math.abs(Math.cos(ph)) * 0.03 * (amp / 0.5) : 0);
  }
  h.hips.position.y = hy;
  if (h.cloak) h.cloak.rotation.x = 0.1 + (moving ? 0.25 + Math.sin(t * 8) * 0.06 : Math.sin(t * 1.5) * 0.03) * Math.min(1, speed / 3);
}

// ============================================================ الحيوانات
export type AnimalKind = 'horse' | 'wolf' | 'dog' | 'deer';
export interface Animal { group: THREE.Group; body: THREE.Group; legs: THREE.Group[]; shins: THREE.Group[]; head: THREE.Group; tail: THREE.Group; legH: number; baseY: number; kind: AnimalKind; ph: number }
export function makeAnimal(kind: AnimalKind, coat = 0x7a4a2a, harness = false, o: { blaze?: boolean; gold?: boolean } = {}): Animal {
  const P = {
    horse: { L: 1.9, r: 0.4, legH: 0.98, neckL: 0.78, headL: 0.6, headT: 0.14, th: 0.075 },
    wolf: { L: 1.0, r: 0.2, legH: 0.5, neckL: 0.28, headL: 0.34, headT: 0.095, th: 0.045 },
    dog: { L: 0.75, r: 0.16, legH: 0.34, neckL: 0.2, headL: 0.26, headT: 0.08, th: 0.04 },
    deer: { L: 1.2, r: 0.23, legH: 0.85, neckL: 0.6, headL: 0.36, headT: 0.085, th: 0.04 },
  }[kind];
  const root = new THREE.Group();
  const body = empty(root, 0, P.legH + P.r * 0.7, 0);
  const belly = new THREE.Color(coat).lerp(new THREE.Color(0xffffff), kind === 'deer' ? 0.6 : kind === 'wolf' ? 0.25 : 0.0).getHex();
  const dark = new THREE.Color(coat).multiplyScalar(0.55).getHex();
  const b = new B(); b.jitter = 0.03;
  b.sph('plain', P.r * 1.05, 0, 0, P.L * 0.24, coat, 0.95, 1.05, 1.2, 14);
  b.sph('plain', P.r * 0.98, 0, -P.r * 0.05, 0, coat, 0.92, 0.98, P.L * 0.3 / P.r, 14);
  b.sph('plain', P.r * 1.0, 0, 0, -P.L * 0.27, coat, 0.95, 1.0, 1.15, 14);
  b.sph('plain', P.r * 0.8, 0, -P.r * 0.35, P.L * 0.0, belly, 0.9, 0.6, P.L * 0.28 / P.r, 10);
  const nTh = 0.85, nTop = { y: P.r * 0.45 + Math.cos(nTh) * P.neckL, z: P.L * 0.36 + Math.sin(nTh) * P.neckL };
  b.cyl('plain', P.r * 0.46, P.r * 0.68, P.neckL * 1.04, 0, P.r * 0.4, P.L * 0.35, coat, 10, nTh);
  grp(b, body);
  const head = empty(body, 0, nTop.y, nTop.z);
  {
    const h = new B(); h.jitter = 0.03;
    h.sph('plain', P.headT * 1.15, 0, 0, 0, coat, 1, 1.05, 1.3, 12);
    h.geo('plain', new THREE.CylinderGeometry(P.headT * 0.62, P.headT * 0.82, P.headL * 0.7, 10), kind === 'horse' ? dark : belly, 0, -P.headT * 0.15, P.headL * 0.4, Math.PI / 2 + 0.12, 0, 0);
    h.sph('plain', P.headT * 0.6, 0, -P.headT * 0.25, P.headL * 0.75, kind === 'horse' ? 0x3a2a2a : 0x1a1414, 1, 0.8, 0.9, 8);
    h.sph('plain', P.headT * 0.2, -P.headT * 0.95, P.headT * 0.2, P.headT * 0.7, 0x0a0806, 0.6, 1, 1, 6); h.sph('plain', P.headT * 0.2, P.headT * 0.95, P.headT * 0.2, P.headT * 0.7, 0x0a0806, 0.6, 1, 1, 6);
    const ear = kind === 'horse' ? 0.2 : 0.14;
    h.cone('plain', P.headT * 0.32, ear, -P.headT * 0.55, P.headT * 0.7, -P.headT * 0.35, coat, 5, -0.1, 0, 0.2); h.cone('plain', P.headT * 0.32, ear, P.headT * 0.55, P.headT * 0.7, -P.headT * 0.35, coat, 5, -0.1, 0, -0.2);
    if (kind === 'deer') { for (const s of [-1, 1]) { h.cyl('plain', 0.012, 0.018, 0.3, s * 0.06, P.headT * 0.9, -0.1, 0xd8c8a8, 5, -0.2, 0, -s * 0.5); h.cyl('plain', 0.01, 0.014, 0.16, s * 0.15, P.headT * 0.9 + 0.2, -0.12, 0xd8c8a8, 5, -0.3, 0, -s * 0.2); h.cyl('plain', 0.01, 0.014, 0.14, s * 0.1, P.headT * 0.9 + 0.12, 0.0, 0xd8c8a8, 5, 0.3, 0, -s * 0.9); } }
    if (kind === 'wolf') { h.box('plain', 0.03, 0.02, 0.02, -0.02, -P.headT * 0.6, P.headL * 0.7, 0xf0f0f0); }
    if (o.blaze) h.box('cloth', P.headT * 0.34, P.headT * 1.5, 0.012, 0, -P.headT * 0.1, P.headL * 0.62, 0xf2eee6);
    if (harness) { h.cyl('cloth', P.headT * 1.2, P.headT * 1.2, 0.03, 0, 0.0, P.headL * 0.1, 0x3a2616, 10, Math.PI / 2); h.cyl('cloth', P.headT * 0.9, P.headT * 0.9, 0.03, 0, -P.headT * 0.2, P.headL * 0.58, 0x3a2616, 10, Math.PI / 2); h.box('gold', 0.04, 0.04, 0.01, P.headT * 1.2, 0, P.headL * 0.1, 0xd8b04a); h.box('cloth', 0.08, 0.1, 0.01, P.headT * 1.25, 0.0, P.headL * 0.03, 0x1a1210); h.box('cloth', 0.08, 0.1, 0.01, -P.headT * 1.25, 0.0, P.headL * 0.03, 0x1a1210); }
    grp(h, head); head.rotation.x = 0.35;
  }
  // الرقبة: عُرف/لبدة
  if (kind === 'horse') {
    const mane = new B();
    for (let i = 0; i < 9; i++) { const t = i / 8; mane.geo('plain', new THREE.BoxGeometry(0.07, 0.17, 0.12), dark, 0, P.r * 0.45 + 0.08 + Math.cos(nTh) * P.neckL * t + 0.18, P.L * 0.36 + Math.sin(nTh) * P.neckL * t - 0.1, -0.2, 0, 0); }
    mane.geo('plain', new THREE.BoxGeometry(0.06, 0.2, 0.1), dark, 0, nTop.y + 0.12, nTop.z + 0.1, 0.3);
    grp(mane, body);
  }
  const tail = empty(body, 0, P.r * 0.35, -P.L * 0.4);
  {
    const t = new B(); t.jitter = 0.05;
    if (kind === 'horse') { for (let i = 0; i < 4; i++) t.cone('plain', 0.07, 0.95, (i - 1.5) * 0.04, -0.85, -0.02 * i, dark, 5, 0, 0, (i - 1.5) * 0.05); t.sph('plain', 0.07, 0, 0, 0, coat, 1, 1, 1.2, 6); }
    else if (kind === 'wolf') t.geo('plain', blob(0.12, 1, 0.1, 3), coat, 0, -0.1, -0.2, 0, 0, 0, 1, 1, 2.4);
    else if (kind === 'dog') t.cone('plain', 0.04, 0.3, 0, 0.0, -0.1, coat, 5, -1.0);
    else t.cone('plain', 0.05, 0.14, 0, -0.1, -0.02, belly, 5, 0.3);
    grp(t, tail); tail.rotation.x = kind === 'dog' ? 0 : 0.25;
  }
  if (harness && kind === 'horse') {
    const leather = o.gold ? 0x3a2210 : 0x4a2e16;
    const brass = o.gold ? 0xffd34a : 0xc9a24a;
    const h = new B(); h.jitter = 0;
    // طوق الصدر وحمالته النحاسية
    h.geo('cloth', new THREE.TorusGeometry(P.r * 0.78, 0.055, 6, 14), 0x6a4624, 0, P.r * 0.15, P.L * 0.37, 0.25, 0, 0);
    for (const sx of [-1, 1]) {
      h.geo('metal', new THREE.TorusGeometry(P.r * 0.5, 0.02, 5, 12, Math.PI), brass, sx * P.r * 0.42, P.r * 0.28, P.L * 0.4, 0, Math.PI / 2, 0);
      h.sph('gold', 0.038, sx * P.r * 0.46, P.r * 0.52, P.L * 0.34, brass, 1, 1, 1, 6);
    }
    // حزام الصدر وحزام البطن
    h.box('cloth', P.r * 2.0, 0.07, 0.07, 0, -P.r * 0.05, P.L * 0.42, leather);
    h.box('cloth', P.r * 2.05, 0.07, 0.06, 0, -P.r * 0.15, -P.L * 0.02, leather);
    h.geo('gold', new THREE.SphereGeometry(0.05, 8, 6), brass, 0, P.r * 0.95, P.L * 0.4, 0, 0, 0);
    // سيور الجر على الجانبين + كفل تحت الذيل
    h.box('cloth', 0.06, 0.06, P.L * 0.55, P.r * 0.88, -P.r * 0.2, -P.L * 0.05, leather); h.box('cloth', 0.06, 0.06, P.L * 0.55, -P.r * 0.88, -P.r * 0.2, -P.L * 0.05, leather);
    h.box('cloth', P.r * 1.5, 0.05, 0.05, 0, P.r * 0.42, -P.L * 0.44, leather);
    // البطانية والسرج والقربوسان
    h.box('cloth', P.r * 1.65, 0.02, P.r * 1.7, 0, P.r * 0.9, -P.L * 0.03, 0x5a1a1a);
    h.box('cloth', P.r * 1.2, 0.13, P.r * 1.2, 0, P.r * 1.0, -P.L * 0.03, 0x3a1a10);
    h.box('gold', P.r * 0.5, 0.03, P.r * 0.5, 0, P.r * 1.07, -P.L * 0.03, 0xc09a30);
    h.box('cloth', 0.09, 0.12, 0.12, 0, P.r * 1.12, P.L * 0.16, leather);
    h.box('cloth', 0.12, 0.1, 0.1, 0, P.r * 1.12, -P.L * 0.22, leather);
    // الركاب
    for (const sx of [-1, 1]) {
      h.box('cloth', 0.035, P.r * 0.85, 0.035, sx * P.r * 0.72, P.r * 0.5, -P.L * 0.02, leather);
      h.geo('metal', new THREE.TorusGeometry(0.07, 0.018, 5, 10), brass, sx * P.r * 0.72, P.r * 0.08, -P.L * 0.02, 0, Math.PI / 2, 0);
    }
    grp(h, body);
  }
  const legs: THREE.Group[] = [], shins: THREE.Group[] = [];
  const len = P.legH + P.r * 0.6;
  const pos: [number, number][] = [[-1, 0.27], [1, 0.27], [-1, -0.28], [1, -0.28]];
  for (const [sx, sz] of pos) {
    const leg = empty(body, sx * P.r * 0.55, -P.r * 0.1, P.L * sz);
    const u = new B(); u.jitter = 0.03; u.cyl('plain', P.th * 1.5, P.th * 0.95, len * 0.5, 0, -len * 0.5, 0, coat, 8); u.sph('plain', P.th * 1.5, 0, -0.02, 0, coat, 1, 1.2, 1.1, 8); grp(u, leg);
    const shin = empty(leg, 0, -len * 0.5, 0);
    const l = new B(); l.jitter = 0.03; l.cyl('plain', P.th * 0.95, P.th * 0.7, len * 0.46, 0, -len * 0.46, 0, kind === 'horse' && sz > 0 ? belly : coat, 8); l.cyl('plain', P.th * 0.9, P.th * 1.05, len * 0.06, 0, -len * 0.52, 0, kind === 'horse' ? 0x2a2018 : dark, 8);
    l.box('plain', P.th * 2.2, len * 0.045, P.th * 2.4, 0, -len * 0.5, P.th * 0.2, 0x1a1410);
    grp(l, shin); legs.push(leg); shins.push(shin);
  }
  shadowAll(root);
  return { group: root, body, legs, shins, head, tail, legH: P.legH, baseY: P.legH + P.r * 0.7, kind, ph: Math.random() * 6 };
}
export function animAnimal(a: Animal, speed: number, dt: number, t: number) {
  const gal = a.kind === 'horse' ? Math.min(1, speed / 14) : Math.min(1, speed / 9);
  const moving = speed > 0.2;
  if (moving) a.ph += dt * (a.kind === 'horse' ? 2.4 + speed * 0.6 : 3 + speed * 0.7);
  const amp = moving ? Math.min(0.95, 0.28 + speed * (a.kind === 'horse' ? 0.05 : 0.07)) : 0;
  const off = [0, Math.PI, Math.PI, 0];
  const k = Math.min(1, dt * 10);
  a.legs.forEach((l, i) => {
    const p = a.ph + off[i] + (gal > 0.6 ? (i % 2) * 0.5 : 0);
    const tx = moving ? -Math.sin(p) * amp : 0;
    l.rotation.x += (tx - l.rotation.x) * k;
    const sx = moving ? Math.max(0, Math.cos(p)) * amp * 1.35 : 0;
    a.shins[i].rotation.x += (sx - a.shins[i].rotation.x) * k;
  });
  a.body.position.y = a.baseY + (moving ? Math.abs(Math.sin(a.ph)) * 0.04 * (0.5 + gal) : Math.sin(t * 1.5) * 0.004);
  a.body.rotation.x = moving ? -Math.sin(a.ph * 2) * 0.02 - gal * 0.04 : 0;
  a.head.rotation.x = 0.35 + (moving ? Math.sin(a.ph * 2) * 0.06 : Math.sin(t * 0.8) * 0.05 + (Math.sin(t * 0.21) > 0.9 ? 0.4 : 0));
  a.tail.rotation.y = Math.sin(t * (moving ? 6 : 1.6)) * (moving ? 0.35 : 0.18);
}

// ============================================================ السلع (الصناديق)
export function makeItem(id: GoodId): THREE.Group {
  const g = GOODS[id]; const b = new B(); b.jitter = 0.05;
  const wood = 0xa27844, wood2 = 0x7a5630;
  const crateBase = (c = wood) => {
    b.box('wood', 0.5, 0.07, 0.5, 0, 0, 0, c);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('wood', 0.06, 0.4, 0.06, sx * 0.22, 0.04, sz * 0.22, wood2);
    for (let i = 0; i < 3; i++) { const y = 0.08 + i * 0.12; b.box('wood', 0.5, 0.1, 0.03, 0, y, 0.235, c); b.box('wood', 0.5, 0.1, 0.03, 0, y, -0.235, c); b.box('wood', 0.03, 0.1, 0.5, 0.235, y, 0, c); b.box('wood', 0.03, 0.1, 0.5, -0.235, y, 0, c); }
  };
  const sack = () => {
    b.sph('cloth', 0.25, 0, 0.23, 0, g.c1, 1, 1.0, 0.85, 14);
    b.sph('cloth', 0.2, 0, 0.12, 0, g.c1, 1.15, 0.7, 0.95, 12);
    b.cone('cloth', 0.1, 0.18, 0, 0.42, 0, g.c1, 8);
    b.cyl('cloth', 0.065, 0.065, 0.035, 0, 0.4, 0, 0x6a4a2a, 8);
    b.box('cloth', 0.17, 0.2, 0.012, 0, 0.14, 0.21, g.c2, 0, 0.1);
    b.sph('cloth', 0.035, 0, 0.18, 0.225, g.c1, 1, 1, 0.3, 6);
    if (id === 'wheat') for (let i = 0; i < 7; i++) b.cone('cloth', 0.012, 0.13, Math.cos(i) * 0.05, 0.5, Math.sin(i) * 0.05, 0xe8c860, 4, Math.cos(i) * 0.4, 0, Math.sin(i) * 0.4);
    if (id === 'spice') b.cyl('cloth', 0.05, 0.05, 0.03, 0, 0.58, 0, 0xe8742a, 8);
  };
  const barrel = () => {
    const pts = [[0.13, 0], [0.19, 0.06], [0.225, 0.2], [0.24, 0.27], [0.225, 0.34], [0.19, 0.48], [0.13, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
    b.geo('wood', new THREE.LatheGeometry(pts, 14), id === 'wine' ? 0x7a4a2a : 0x9a7a52);
    for (const y of [0.1, 0.4]) b.cyl('metal', 0.215 + (y === 0.1 ? 0 : 0), 0.215, 0.035, 0, y, 0, 0x4a4a50, 14);
    b.cyl('wood', 0.14, 0.14, 0.03, 0, 0.5, 0, 0x8a6a42, 12);
    b.cyl('cloth', 0.03, 0.03, 0.08, 0, 0.26, 0.245, 0x3a2616, 6, Math.PI / 2);
    if (id === 'wine') { b.box('cloth', 0.16, 0.13, 0.012, 0, 0.2, 0.236, 0xf0e4c8, 0, 0.0); b.sph('cloth', 0.035, 0, 0.2, 0.245, 0x8a1a2a, 1, 1, 0.3, 6); b.cyl('cloth', 0.13, 0.13, 0.02, 0, 0.51, 0, 0x8a1a2a, 10); }
    else { b.cone('cloth', 0.07, 0.2, 0.08, 0.6, 0.0, 0x7aa0c0, 4, 0.3, 0, -0.3); b.cone('cloth', 0.05, 0.14, -0.06, 0.56, 0.06, 0xa0c0d8, 4, -0.3, 0, 0.4); b.sph('cloth', 0.05, 0.06, 0.55, 0.0, 0xa8c8e0, 1.8, 0.7, 0.7, 6); b.box('cloth', 0.14, 0.1, 0.012, 0, 0.2, 0.236, 0xd8e4ec); }
  };
  const bundle = () => {
    if (id === 'wood') {
      for (let k = 0; k < 6; k++) { const row = k < 3 ? 0 : 1, c = k % 3 - (row ? 0.5 : 1); const x = c * 0.17 + (row ? 0 : 0), y = 0.09 + row * 0.15; b.cyl('wood', 0.085, 0.085, 0.5, x, y - 0.0, 0, k % 2 ? 0x7a5230 : 0x8a6038, 8, 0, 0, 0); b.cyl('wood', 0.065, 0.065, 0.512, x, y, 0, 0xd8b078, 8, 0, 0, 0); }
      b.cyl('cloth', 0.28, 0.28, 0.03, 0, 0.07, 0.0, 0x8a6a40, 10, 0, 0, 0);
    } else if (id === 'fur') {
      b.sph('cloth', 0.24, 0, 0.2, 0, g.c1, 1.1, 0.8, 0.95, 12); b.sph('cloth', 0.2, 0.05, 0.38, 0, g.c2, 1, 0.6, 0.8, 10); b.sph('cloth', 0.16, -0.12, 0.3, 0.1, 0x6a4a2a, 1, 0.8, 1, 10);
      b.box('cloth', 0.5, 0.04, 0.04, 0, 0.22, 0.0, 0x3a2616); b.box('cloth', 0.04, 0.5, 0.04, 0.05, 0.0, 0, 0x3a2616);
    } else {
      b.box('wood', 0.52, 0.05, 0.4, 0, 0, 0, wood);
      [[-0.15, 0.17], [0.15, 0.17], [-0.15, 0.42], [0.15, 0.42], [0, 0.3]].forEach(([x, y], i) => { b.cyl('cloth', 0.115, 0.115, 0.4, x, y - 0.1, 0, [g.c1, g.c2, 0xe0b04a, g.c1, g.c2][i], 12, 0, 0, Math.PI / 2); });
      b.cyl('cloth', 0.12, 0.12, 0.02, -0.15, 0.065, 0, 0xffffff, 12, 0, 0, Math.PI / 2);
      b.cyl('gold', 0.015, 0.015, 0.52, 0, 0.34, 0.0, 0xd8b04a, 6, 0, 0, Math.PI / 2);
    }
  };
  const ingot = () => {
    b.box('wood', 0.52, 0.05, 0.4, 0, 0, 0, wood2);
    const ing = (x: number, y: number, z: number, c: number) => { b.box('metal', 0.34, 0.1, 0.16, x, y, z, c); b.box('metal', 0.3, 0.02, 0.12, x, y + 0.1, z, 0xc8ced8); };
    ing(-0.0, 0.05, -0.11, 0x7a808c); ing(0, 0.05, 0.11, 0x6a707c); ing(0, 0.17, -0.11, 0x7a808c); ing(0, 0.17, 0.11, 0x8a909c); ing(0, 0.29, 0, 0x7a808c);
  };
  const crate = () => {
    crateBase();
    if (id === 'weapons') { b.box('cloth', 0.44, 0.03, 0.44, 0, 0.3, 0, 0x3a3a44); for (let i = 0; i < 4; i++) { const x = -0.15 + i * 0.1; b.cyl('metal', 0.012, 0.012, 0.35, x, 0.3, -0.05 + (i % 2) * 0.1, 0xcfd6e0, 5); b.box('gold', 0.09, 0.02, 0.02, x, 0.5, -0.05 + (i % 2) * 0.1, 0xd8b04a); b.cyl('cloth', 0.015, 0.015, 0.09, x, 0.52, -0.05 + (i % 2) * 0.1, 0x4a2a1a, 5); } b.sph('metal', 0.1, 0.0, 0.42, 0.12, 0x7a808c, 1, 0.5, 1, 8); }
    else if (id === 'gem') { b.box('cloth', 0.44, 0.03, 0.44, 0, 0.3, 0, 0x2a1a3a); for (let i = 0; i < 7; i++) b.geo('gold', new THREE.OctahedronGeometry(0.05 + (i % 3) * 0.015, 0), [0x2a6fd0, 0xd03a5a, 0x3ad08a, 0x7fe0ff, 0xe0c030][i % 5], Math.cos(i * 1.2) * 0.14, 0.38, Math.sin(i * 1.2) * 0.14, 0.4, i);
      b.box('cloth', 0.46, 0.04, 0.46, 0, 0.43, 0, wood2, 0, 0, 0); b.geo('gold', new THREE.OctahedronGeometry(0.09, 0), 0x7fe0ff, 0, 0.5, 0); }
    else { b.box('cloth', 0.44, 0.03, 0.44, 0, 0.3, 0, 0x2a3a22); for (let i = 0; i < 6; i++) b.cone('cloth', 0.05, 0.28, Math.cos(i * 1.1) * 0.12, 0.3, Math.sin(i * 1.1) * 0.12, i % 2 ? 0x3f9a4a : 0x6ac26a, 5, Math.cos(i) * 0.3, 0, Math.sin(i) * 0.3);
      b.cyl('cloth', 0.05, 0.05, 0.14, 0.14, 0.3, 0.1, 0xb050f0, 8); b.cyl('cloth', 0.02, 0.02, 0.05, 0.14, 0.44, 0.1, 0x6a4a2a, 6); }
  };
  ({ sack, barrel, crate, bundle, ingot } as Record<string, () => void>)[g.kind]();
  const grpo = b.build();
  grpo.userData.good = id;
  return grpo;
}

// ============================================================ العربة
export interface Cart {
  group: THREE.Group; wheels: THREE.Group[]; slots: THREE.Vector3[]; seat: THREE.Vector3; lanternMat: THREE.Object3D; flag: THREE.Object3D;
  rails: THREE.Group[]; hoops: THREE.Group; hitchZ: number; passenger: THREE.Vector3; lanternPos: THREE.Vector3;
}
export function makeCart(): Cart {
  const root = new THREE.Group();
  const wood = 0x8a6038, dark = 0x4a3018, iron = 0x3a3c44;
  const b = new B(); b.jitter = 0.05;
  b.box('wood', 1.9, 0.1, 3.1, 0, 0.72, -0.05, wood);
  for (const sx of [-1, 1]) {
    b.box('wood', 0.12, 0.14, 3.4, sx * 0.7, 0.55, 0, dark); b.box('wood', 0.07, 0.3, 3.1, sx * 0.97, 0.82, -0.05, wood); b.box('wood', 0.07, 0.3, 3.1, sx * 0.97, 1.14, -0.05, wood2c());
    for (const z of [-1.5, -0.5, 0.5, 1.45]) b.box('wood', 0.1, 0.8, 0.1, sx * 0.97, 0.78, z, dark);
    b.box('wood', 0.06, 0.06, 2.2, sx * 1.0, 0.76, 0, iron);
  }
  function wood2c() { return 0x9a7040; }
  for (let i = 0; i < 4; i++) b.box('wood', 1.84, 0.05, 0.2, 0, 0.64, -1.4 + i * 0.9, dark);
  b.box('wood', 1.9, 0.5, 0.07, 0, 0.82, -1.58, wood); b.box('wood', 0.12, 0.65, 0.12, 0, 0.82, -1.58, dark);
  // المقعد
  b.box('wood', 1.7, 0.09, 0.5, 0, 1.08, 1.2, 0x9a7040); b.box('wood', 1.7, 0.4, 0.07, 0, 1.15, 0.97, wood); b.box('cloth', 1.5, 0.07, 0.42, 0, 1.17, 1.2, 0x7a2a2a);
  for (const sx of [-1, 1]) b.box('wood', 0.1, 0.4, 0.1, sx * 0.8, 0.8, 1.2, dark);
  b.box('wood', 1.9, 0.3, 0.1, 0, 0.8, 1.52, wood);
  // الأعمدة (الشافتين)
  for (const sx of [-1, 1]) { b.box('wood', 0.09, 0.09, 2.3, sx * 0.55, 0.78, 2.5, wood, 0, 0.02); b.box('metal', 0.1, 0.1, 0.14, sx * 0.55, 0.77, 1.5, iron); }
  b.cyl('wood', 0.04, 0.04, 1.3, 0, 0.88, 3.45, dark, 6, 0, 0, Math.PI / 2);
  b.box('metal', 0.06, 0.06, 0.12, 0, 0.85, 3.45, iron);
  // محاور
  for (const z of [-1.05, 1.05]) b.cyl('metal', 0.05, 0.05, 2.35, 0, 0.55, z, iron, 8, 0, 0, Math.PI / 2);
  // أدوات وزينة
  b.box('wood', 0.5, 0.2, 0.3, -0.5, 0.2 + 0.64, 1.4 + 0.0, 0x5a3a20, 0, 0, 0); // صندوق الأدوات تحت المقعد
  b.geo('wood', new THREE.TorusGeometry(0.45, 0.04, 6, 16), dark, 1.02, 0.95, -1.0, 0, Math.PI / 2, 0);
  b.cyl('cloth', 0.12, 0.12, 0.4, 0.55, 1.06, 1.2, 0xd8c8a0, 10, 0, 0, Math.PI / 2);
  const bodyG = b.build(); root.add(bodyG);
  // قاعدة الأطراف المتغيّرة (قضبان أعلى حسب المستوى)
  const rails: THREE.Group[] = [];
  for (let lv = 0; lv < 2; lv++) {
    const r = new B(); r.jitter = 0.05;
    for (const sx of [-1, 1]) { r.box('wood', 0.07, 0.3, 3.1, sx * 0.97, 1.44 + lv * 0.32, -0.05, wood); }
    r.box('wood', 1.9, 0.3, 0.07, 0, 1.12 + lv * 0.32, -1.58, wood);
    for (const sx of [-1, 1]) for (const z of [-1.5, 0.0, 1.45]) r.box('wood', 0.1, 0.35, 0.1, sx * 0.97, 1.4 + lv * 0.32, z, dark);
    const g = r.build(); g.visible = false; root.add(g); rails.push(g);
  }
  const hoops = new THREE.Group();
  { const h = new B(); h.jitter = 0.04;
    for (const z of [-1.2, -0.2, 0.8]) h.geo('wood', new THREE.TorusGeometry(0.97, 0.035, 5, 16, Math.PI), 0xc8b690, 0, 1.45, z, 0, 0, 0);
    h.box('wood', 0.05, 0.05, 2.3, 0, 2.43, -0.2, 0xc8b690);
    h.box('cloth', 0.02, 0.5, 2.3, -0.97, 1.5, -0.2, 0xd8c8a0); h.box('cloth', 0.02, 0.5, 2.3, 0.97, 1.5, -0.2, 0xd8c8a0);
    hoops.add(h.build()); hoops.visible = false; root.add(hoops); }
  // العجلات
  const wheels: THREE.Group[] = [];
  for (const [x, z] of [[-1.17, -1.05], [1.17, -1.05], [-1.17, 1.05], [1.17, 1.05]]) {
    const w = new THREE.Group(); w.position.set(x, 0.55, z);
    const wb = new B(); wb.jitter = 0.04;
    wb.geo('wood', new THREE.TorusGeometry(0.5, 0.055, 6, 22), wood, 0, 0, 0, 0, Math.PI / 2, 0);
    wb.geo('metal', new THREE.TorusGeometry(0.555, 0.022, 5, 24), iron, 0, 0, 0, 0, Math.PI / 2, 0, 1, 1, 2.4);
    wb.cyl('wood', 0.1, 0.1, 0.2, 0, -0.1, 0, dark, 10, 0, 0, Math.PI / 2); wb.cyl('metal', 0.06, 0.06, 0.26, 0, -0.13, 0, iron, 8, 0, 0, Math.PI / 2);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; wb.box('wood', 0.05, 0.46, 0.05, 0, -0.23, 0, wood, 0, a, 0); }
    // الأقطار: نرسم المتكلمات كصناديق مدوّرة حول محور X
    const wheel = wb.build(); w.add(wheel);
    // استبدال المتكلمات بتدوير حول X
    wheel.children.forEach((c) => c); w.userData.r = 0.55;
    root.add(w); wheels.push(w);
  }
  // الشعلة (فانوس)
  const lb = new B(); lb.jitter = 0;
  lb.cyl('metal', 0.015, 0.015, 0.25, -0.97, 1.5, -1.55, iron, 5);
  lb.box('metal', 0.12, 0.02, 0.12, -0.97, 1.74, -1.55, iron); lb.box('glow', 0.09, 0.14, 0.09, -0.97, 1.6, -1.55, 0xffd080); lb.box('metal', 0.13, 0.02, 0.13, -0.97, 1.58, -1.55, iron);
  const lantern = lb.build(); root.add(lantern);
  // علم الشركة
  const flagG = new THREE.Group(); flagG.position.set(0.97, 1.4, -1.5);
  { const f = new B(); f.jitter = 0; f.cyl('wood', 0.028, 0.034, 1.9, 0, 0, 0, dark, 6); f.sph('gold', 0.045, 0, 1.92, 0, 0xd8b04a, 1, 1, 1, 6);
    f.box('metal', 0.07, 0.05, 0.07, 0, 0.02, 0, iron);
    const fl = new B(); fl.box('cloth', 0.02, 0.62, 0.95, 0, 0, 0, 0x9a1f2a);
    fl.box('cloth', 0.022, 0.08, 0.95, 0, 0.27, 0, 0xe8c050);
    fl.box('cloth', 0.022, 0.06, 0.95, 0, -0.27, 0, 0xe8c050);
    fl.geo('gold', new THREE.CylinderGeometry(0.15, 0.15, 0.012, 12), 0xe8c050, 0.014, 0.02, 0, 0, 0, Math.PI / 2);
    fl.geo('cloth', new THREE.CylinderGeometry(0.1, 0.1, 0.016, 12), 0x9a1f2a, 0.016, 0.02, 0, 0, 0, Math.PI / 2);
    fl.box('gold', 0.02, 0.2, 0.05, 0.016, 0.02, 0, 0xe8c050);
    root.add(f.build().translateX(0.97).translateY(1.4).translateZ(-1.5)); const fg = fl.build(); fg.position.set(0, 1.0, 0.36); flagG.add(fg); root.add(flagG); }
  // مواضع الصناديق: 3 أعمدة × 4 صفوف × طبقتين (الأقرب للخلف أولاً)
  const slots: THREE.Vector3[] = [];
  for (let layer = 0; layer < 2; layer++) for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++)
    slots.push(new THREE.Vector3((col - 1) * 0.58, 0.83 + layer * 0.52, -1.18 + row * 0.6));
  shadowAll(root);
  return { group: root, wheels, slots, seat: new THREE.Vector3(0, 0.3, 1.2), lanternMat: lantern, flag: flagG, rails, hoops, hitchZ: 3.6, passenger: new THREE.Vector3(0.45, 0.3, 1.2), lanternPos: new THREE.Vector3(-0.97, 1.6, -1.55) };
}
