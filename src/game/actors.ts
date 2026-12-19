import * as THREE from 'three';
import type { Game, Action, DynObs } from './engine';
import { TOWNS, TOWN_BY_ID, GOODS, GOOD_IDS, GENERIC_LINES, VILLAGER_NAMES, ROAD_LINES, HORSE_SPD, type GoodId, type TownId } from './data';
import { S, toast, emit, pushNews, buyPrice, sellPrice, dangerLevel, day, guardXp, fastForward, addTownRep, townRepOf, townRepName } from './state';
import { H, nearestRoad, roadAhead, roadDist, biomeW, townDist } from './world';
import { makeHuman, animHuman, makeAnimal, animAnimal, makeCart, type Human, type Animal, type HumanOpts, type HumanMode } from './models';
import { B, mulberry32, angDiff, clamp } from './build';
import { sfx } from './audio';

export interface Npc {
  name: string; kind: string; group: THREE.Object3D; human?: Human; animal?: Animal; x: number; z: number; yaw: number; hx: number; hz: number; roam: number;
  tx: number; tz: number; wait: number; speed: number; town?: TownId; talk?: () => void; facePlayer: number; mode: HumanMode; run: number; fixed: boolean;
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** نصيحة حقيقية: أفضل فرق سعر بين مدينتين الآن */
export function tipLine() {
  const rows: { g: GoodId; a: TownId; b: TownId; margin: number; pa: number; pb: number }[] = [];
  for (const g of GOOD_IDS) for (const a of TOWNS) for (const b of TOWNS) { if (a.id === b.id) continue; const pa = buyPrice(a.id, g), pb = sellPrice(b.id, g); rows.push({ g, a: a.id, b: b.id, margin: pb - pa, pa, pb }); }
  rows.sort((x, y) => y.margin - x.margin); const r = pick(rows.slice(0, 6));
  return { text: `سمعتُ أن ${GOODS[r.g].name} ${GOODS[r.g].icon} يُباع في ${TOWN_BY_ID[r.a].name} بنحو ${r.pa} ذهب، ويُشترى في ${TOWN_BY_ID[r.b].name} بنحو ${r.pb}!`, r };
}

function addNpc(g: Game, n: Npc) { g.scene.add(n.group); g.npcs.push(n); return n; }
function baseNpc(kind: string, name: string, group: THREE.Object3D, x: number, z: number, yaw: number, roam: number, town?: TownId): Npc {
  return { name, kind, group, x, z, yaw, hx: x, hz: z, roam, tx: x, tz: z, wait: Math.random() * 3, speed: 0, town, facePlayer: 0, mode: 'idle', run: 0, fixed: roam === 0 };
}
const COATS = [0x8a4a3a, 0x4a6a8a, 0x6a7a3a, 0x7a5a8a, 0x9a7a3a, 0x3a6a5a, 0x8a3a4a, 0x5a5a6a];
const SKINS = [0xf0c8b0, 0xe0ac86, 0xc58b62, 0xa8704a, 0xe8b894];

export function spawnTownNpcs(g: Game) {
  const rnd = mulberry32(99);
  for (const t of TOWNS) {
    const rt = g.towns[t.id];
    for (const sp of rt.npcs) {
      const y = H(sp.x, sp.z);
      let n: Npc | null = null;
      if (sp.kind === 'dog') {
        const a = makeAnimal('dog', pick([0x8a6a40, 0xc8a870, 0x4a3a30, 0xb0b0a8]));
        a.group.position.set(sp.x, y, sp.z); n = baseNpc('dog', 'كلب', a.group, sp.x, sp.z, 0, sp.roam, t.id); n.animal = a; n.speed = 0;
        n.talk = () => { sfx.click(); toast('🐕 هو هو! الكلب يهز ذيله فرحاً.', 'info'); };
      } else {
        const o: HumanOpts = { skin: pick(SKINS), coat: pick(COATS), hat: pick(['none', 'cap', 'scarf', 'none']), hair: pick([0x3a2616, 0x6a4a28, 0x1a1210, 0xc8a050, 0x8a8a8a]), beard: rnd() < 0.3 ? 0x4a3a28 : null, belt: 0x3a2616 };
        let name = pick(VILLAGER_NAMES);
        let talk: (() => void) | undefined;
        if (sp.kind === 'merchant') { Object.assign(o, { skin: t.merchant.skin, coat: t.merchant.coat, hat: t.merchant.hat, apron: true, beard: t.merchant.hat === 'wizard' ? 0xd8d8d8 : 0x4a3020 }); name = t.merchant.name; talk = () => g.openTrade(t.id); }
        else if (sp.kind === 'innkeeper' || sp.kind === 'clerk') { Object.assign(o, { skin: t.innkeeper.skin, coat: t.innkeeper.coat, hat: t.innkeeper.hat, apron: sp.kind === 'innkeeper', female: /السيدة|برونهيلدا|جوليانا|ليراندا|ياسمينة/.test(t.innkeeper.name) && sp.kind === 'innkeeper', beard: null }); name = sp.kind === 'clerk' ? 'كاتب النقابة' : t.innkeeper.name; talk = () => g.openPanel(sp.kind === 'clerk' ? 'hq' : 'inn', t.id); if (sp.kind === 'clerk') { o.coat = 0x2a3a6a; o.hat = 'cap'; o.hatColor = 0x2a3a6a; } }
        else if (sp.kind === 'crier') { Object.assign(o, { coat: 0x8a1a2a, hat: 'feathered', hatColor: 0x2a2a6a, weapon: null }); name = 'المنادي'; talk = () => crierTalk(g, t.id); }
        else if (sp.kind === 'guard') { Object.assign(o, { coat: 0x3a4a6a, armor: true, hat: 'helmet', weapon: 'spear', cloak: 0x3a4a6a, beard: 0x5a3a20 }); name = pick(['الحارس إدوارد', 'الحارس رولاند', 'الحارس كاسبر']); talk = () => guardTalk(g, name, t.id); }
        else if (sp.kind === 'child') { o.child = true; o.hat = 'cap'; name = pick(['تيم الصغير', 'ليلى الصغيرة', 'سامي']); talk = () => g.say(name, pick(['هل رأيتَ التنين؟ أبي قال إنه كبير مثل التلة!', 'أحب الخيول! هل يمكنني لمس حصانك؟ ...لا أنت مشغول، أعرف.', 'إذا جلبتَ لي حلوى من واحة الرمال سأريك سراً!']), [{ label: 'ههه، ربما!', fn: () => {} }], '🧒'); }
        else if (sp.kind === 'farmer') { Object.assign(o, { coat: 0x6a7a3a, hat: 'cap', hatColor: 0xc8a050, beard: 0x6a5a3a }); name = 'المزارع كارم'; talk = () => g.say(name, 'القمح هذا العام ممتاز! لكن أهل الشمال يدفعون أكثر في الشتاء. جرّب بيعه في بوابة الصقيع.', [{ label: 'شكراً على النصيحة', fn: () => {} }], '🌾'); }
        else { talk = () => villagerTalk(g, name, t.id); }
        const h = makeHuman(o); h.group.position.set(sp.x, y, sp.z); h.group.rotation.y = sp.yaw;
        n = baseNpc(sp.kind, name, h.group, sp.x, sp.z, sp.yaw, sp.roam, t.id); n.human = h; n.talk = talk; n.speed = 0;
        if (sp.kind === 'crier') n.mode = 'talk';
      }
      n.group.position.set(sp.x, y, sp.z); n.group.rotation.y = sp.yaw; addNpc(g, n);
    }
  }
}

function crierTalk(g: Game, town: TownId) {
  const evs = S.events.slice(0, 3);
  const text = evs.length ? '«أخبااار! أخبااار!» ' + evs.map((e) => `${e.title}: ${e.text}`).join(' — ') : '«أخبار اليوم: الأسواق هادئة، لا أحداث تُذكر. لكن اسأل في النزل عن الإشاعات!»';
  g.say('المنادي', text, [{ label: 'شكراً، سأستفيد من الأخبار', fn: () => {} }, { label: 'ما نصيحتك للتاجر؟', fn: () => g.say('المنادي', tipLine().text, [{ label: 'ممتاز!', fn: () => {} }], '📣') }], '📣'); void town;
}
function guardTalk(g: Game, name: string, town: TownId) {
  const lines = [`الطرق خارج ${TOWN_BY_ID[town].name} تحتاج حذراً، خصوصاً ليلاً.`, 'رخصة التجارة من النقابة تعفيك من ضريبة دوريات الملك.', 'لا تقترب من الذئاب بدون حارس يرافقك!', 'إن رأيتَ لصوصاً لا تقاتل، العربة أغلى من الكبرياء.'];
  g.say(name, pick(lines), [{ label: 'سلامتك', fn: () => {} }], '🛡️');
}
function villagerTalk(g: Game, name: string, town: TownId) {
  const rep = townRepOf(town);
  // سمعة المدينة تُسمع في الكلام، لا في الأرقام فقط
  if (rep >= 55) { g.say(name, `أهل ${TOWN_BY_ID[town].name} يذكرونك بالخير يا تاجر! سمعتك هنا ${townRepName(rep)} — سيفتحون لك أسعارهم.`, [{ label: 'شكراً، هذا من طيبكم', fn: () => {} }], '🗣️'); return; }
  if (rep <= 6) { g.say(name, `اسمع... أهل ${TOWN_BY_ID[town].name} لم ينسوا بعد ما جرى. سمعتك هنا ${townRepName(rep)}، والأسعار ستكون أقسى عليك.`, [{ label: 'سأصلح ذلك', fn: () => {} }], '🗣️'); return; }
  const r = Math.random();
  if (r < 0.45) { const tip = tipLine(); g.say(name, tip.text, [{ label: 'شكراً على الخبر!', fn: () => { S.rep = Math.min(100, S.rep + 0.2); } }], '🗣️'); }
  else if (r < 0.65) { const ev = S.events.find((e) => e.town !== town) || S.events[0]; g.say(name, ev ? `هل سمعتَ؟ ${ev.text}` : pick(GENERIC_LINES), [{ label: 'أنصتُّ جيداً', fn: () => {} }], '🗣️'); }
  else g.say(name, pick(GENERIC_LINES), [{ label: 'صحيح!', fn: () => {} }, { label: 'وداعاً', fn: () => {} }], '🗣️');
}

export function updateNpcs(g: Game, dt: number) {
  const cam = g.camera.position; const vis: Partial<Record<TownId, boolean>> = {};
  for (const t of TOWNS) vis[t.id] = Math.hypot(t.x - cam.x, t.z - cam.z) < 175;
  for (const n of g.npcs) {
    if (n.town) { const v = !!vis[n.town]; if (n.group.visible !== v) n.group.visible = v; if (!v) continue; }
    const pdx = g.pl.x - n.x, pdz = g.pl.z - n.z, pd = Math.hypot(pdx, pdz);
    if (n.facePlayer > 0) { n.facePlayer -= dt; n.yaw += angDiff(n.yaw, Math.atan2(pdx, pdz)) * Math.min(1, dt * 6); n.speed = 0; n.mode = n.kind === 'dog' ? n.mode : 'talk'; }
    else if (n.run > 0) { /* يُحرَّك من الحدث */ }
    else if (n.roam > 0) {
      if (n.wait > 0) { n.wait -= dt; n.speed = 0; n.mode = 'idle'; }
      else {
        const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
        if (d < 0.6) { n.wait = 2 + Math.random() * 6; const a = Math.random() * 6.28, r = Math.random() * n.roam; n.tx = n.hx + Math.cos(a) * r; n.tz = n.hz + Math.sin(a) * r; if (H(n.tx, n.tz) < 1 || (n.town && g.col.resolve({ x: n.tx, z: n.tz }, 0.6))) { n.tx = n.hx; n.tz = n.hz; } }
        else { const sp = n.kind === 'dog' ? 2.4 : n.kind === 'child' ? 1.8 : 1.15; n.speed += (sp - n.speed) * Math.min(1, dt * 4); n.yaw += angDiff(n.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 5); n.x += Math.sin(n.yaw) * n.speed * dt; n.z += Math.cos(n.yaw) * n.speed * dt; n.mode = 'walk'; const p = { x: n.x, z: n.z }; if (g.col.resolve(p, 0.4)) { n.x = p.x; n.z = p.z; n.wait = 0.6; n.tx = n.hx; n.tz = n.hz; } }
      }
    } else { n.speed = 0; if (n.kind === 'crier') n.mode = 'talk'; else if (n.kind === 'merchant' && pd < 9) { n.mode = 'talk'; n.yaw += angDiff(n.yaw, Math.atan2(pdx, pdz)) * Math.min(1, dt * 2); } else n.mode = 'idle'; }
    n.group.position.set(n.x, H(n.x, n.z), n.z); n.group.rotation.y = n.yaw;
    if (n.human) animHuman(n.human, n.mode, g.t + n.hx, n.speed, dt); else if (n.animal) animAnimal(n.animal, n.speed, dt, g.t);
  }
}

// ============================================================ مدير أحداث الطريق
interface RoadEvent { name: string; npcs: Npc[]; objs: THREE.Object3D[]; obs: DynObs[]; x: number; z: number; update: (dt: number) => boolean; dispose?: () => void; actions?: (px: number, pz: number) => Action[]; age: number }

export class EventDirector {
  active: RoadEvent[] = []; trav = 0; next = 180; holding = false; dragonT = 0;
  constructor(public g: Game) { this.next = 160 + Math.random() * 120; }
  reset() { for (const e of [...this.active]) this.end(e); this.trav = 0; this.next = 200 + Math.random() * 120; this.dragonT = 300 + Math.random() * 400; }
  end(e: RoadEvent) {
    e.dispose?.(); for (const n of e.npcs) { this.g.scene.remove(n.group); const i = this.g.npcs.indexOf(n); if (i >= 0) this.g.npcs.splice(i, 1); }
    for (const o of e.objs) this.g.scene.remove(o); for (const ob of e.obs) { const i = this.g.dyn.indexOf(ob); if (i >= 0) this.g.dyn.splice(i, 1); }
    const i = this.active.indexOf(e); if (i >= 0) this.active.splice(i, 1);
  }
  actions(px: number, pz: number) { const out: Action[] = []; for (const e of this.active) if (e.actions) out.push(...e.actions(px, pz)); return out; }
  me() { const g = this.g; return g.pl.mode === 'drive' ? { x: g.v.hx, z: g.v.hz, yaw: g.v.hyaw } : { x: g.pl.x, z: g.pl.z, yaw: g.pl.yaw }; }
  update(dt: number) {
    const g = this.g; const me = this.me(); this.holding = false;
    for (const e of [...this.active]) { e.age += dt; if (e.update(dt)) this.end(e); }
    if (this.holding && g.pl.mode === 'drive') g.v.brake = true;
    if (S.screen !== 'play' || S.dialog || S.panel) return;
    const td = townDist(me.x, me.z).d;
    if (g.pl.mode === 'drive' && Math.abs(g.v.hspd) > 2 && td > 95 && this.active.filter((e) => !['dragon', 'deer'].includes(e.name)).length === 0) {
      this.trav += Math.abs(g.v.hspd) * dt;
      if (this.trav > this.next) { this.trav = 0; this.next = (170 + Math.random() * 230) / (1 + dangerLevel() * 0.18); this.spawn(); }
    }
    this.dragonT -= dt; if (this.dragonT <= 0 && S.screen === 'play') { this.dragonT = 420 + Math.random() * 500; if (this.active.every((e) => e.name !== 'dragon') && Math.random() < 0.8) this.active.push(this.dragon()); }
  }
  // ---- أدوات
  human(opts: HumanOpts, x: number, z: number, yaw: number, name: string, kind: string) {
    const h = makeHuman(opts); h.group.position.set(x, H(x, z), z); h.group.rotation.y = yaw;
    const n = baseNpc(kind, name, h.group, x, z, yaw, 0); n.human = h; this.g.scene.add(h.group); this.g.npcs.push(n); return n;
  }
  road() {
    const me = this.me(); const hit = nearestRoad(me.x, me.z);
    if (hit && hit.d < 25) {
      const sign = hit.dx * Math.sin(me.yaw) + hit.dz * Math.cos(me.yaw) >= 0 ? 1 : -1; const P = roadAhead(hit, sign, 78);
      const dir = { x: hit.dx * sign, z: hit.dz * sign };
      return { on: true as const, P, dir };
    }
    return { on: false as const, P: { x: me.x + Math.sin(me.yaw) * 70, z: me.z + Math.cos(me.yaw) * 70 }, dir: { x: Math.sin(me.yaw), z: Math.cos(me.yaw) } };
  }
  spawn() {
    const g = this.g; const r = this.road(); const bw = biomeW(r.P.x, r.P.z); const night = g.sky.night > 0.5;
    if (H(r.P.x, r.P.z) < 0.8 || townDist(r.P.x, r.P.z).d < 80) return;
    const opts: [string, number][] = [];
    if (r.on) { opts.push(['bandits', 3 + dangerLevel() * 1.2], ['traveler', 2], ['tree', 1.6], ['caravan', 1.7], ['patrol', 1.5], ['wizard', 1.1], ['farmer', 1.5]); if (!night) opts.push(['bard', 1.2], ['shrine', 1.0]); }
    if (S.weather === 'rain' || S.weather === 'snow' || S.weather === 'fog' || night) opts.push(['panic', 1.2]);
    if (night || bw.forest > 0.4) opts.push(['wisp', night ? 2.5 : 1]);
    if (night || bw.forest > 0.4 || bw.snow > 0.4) opts.push(['wolves', night ? 3 : 1.4]);
    if (!night) opts.push(['deer', 1.6]);
    let sum = 0; for (const o of opts) sum += o[1]; let k = Math.random() * sum; let kind = opts[0][0];
    for (const o of opts) { k -= o[1]; if (k <= 0) { kind = o[0]; break; } }
    const mk: Record<string, (r: ReturnType<EventDirector['road']>) => RoadEvent> = {
      bandits: (rr) => this.bandits(rr), traveler: (rr) => this.traveler(rr), tree: (rr) => this.tree(rr), caravan: (rr) => this.caravan(rr), patrol: (rr) => this.patrol(rr),
      wizard: (rr) => this.wizard(rr), shrine: (rr) => this.shrine(rr), farmer: (rr) => this.farmer(rr), panic: (rr) => this.panic(rr),
      bard: (rr) => this.bard(rr), wisp: (rr) => this.wisp(rr), wolves: (rr) => this.wolves(rr), deer: (rr) => this.deer(rr),
    };
    this.active.push(mk[kind](r));
  }
  /** أمام اللاعب عند اقتراب المسافة: يفتح الحوار */
  near(e: { x: number; z: number }, d: number) { const me = this.me(); return Math.hypot(me.x - e.x, me.z - e.z) < d; }
  side(r: ReturnType<EventDirector['road']>, off: number) { return { x: r.P.x + -r.dir.z * off, z: r.P.z + r.dir.x * off }; }

  // ---- اللصوص
  bandits(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const npcs: Npc[] = []; const obs: DynObs[] = [];
    const face = Math.atan2(-r.dir.x, -r.dir.z);
    const lookY = (x: number, z: number) => { const me = this.me(); return Math.atan2(me.x - x, me.z - z); };
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 2.4, p = this.side(r, off);
      const n = this.human({ skin: pick(SKINS), coat: pick([0x3a3028, 0x4a3a2a, 0x2a2a30]), hat: i === 0 ? 'feathered' : 'hood', hatColor: 0x2a1a1a, mask: i !== 0, weapon: i % 2 ? 'club' : 'sword', beard: i === 0 ? 0x2a1a10 : null, cloak: i === 0 ? 0x4a1a1a : null }, p.x, p.z, face, i === 0 ? 'زعيم اللصوص' : 'لص', 'bandit');
      n.mode = 'idle'; npcs.push(n); const ob = { x: p.x, z: p.z, r: 0.8 }; obs.push(ob); g.dyn.push(ob);
    }
    let state: 'wait' | 'talk' | 'leave' | 'chase' = 'wait'; let leaveT = 0; let chaseT = 0;
    const ev: RoadEvent = {
      name: 'bandits', npcs, objs: [], obs, x: r.P.x, z: r.P.z, age: 0,
      update: (dt) => {
        if (ev.age > 420) return true;
        const me = this.me(); const d = Math.hypot(me.x - ev.x, me.z - ev.z);
        for (const n of npcs) { if (state === 'wait' || state === 'talk') { n.yaw = lookY(n.x, n.z); n.mode = 'idle'; n.speed = 0; } }
        if (state === 'wait' && d < 30 && !(S.screen !== 'play') && g.pl.mode === 'drive') { toast('🏴‍☠️ رجال مسلحون يسدّون الطريق أمامك!', 'warn'); sfx.horn(); state = 'talk'; }
        if (state === 'talk') { if (d < 16 && !S.dialog) { this.holding = true; if (Math.abs(g.v.hspd) < 3.5) { state = 'leave'; leaveT = -1; this.banditDialog(npcs, obs, (s) => { state = s as any; leaveT = 0; chaseT = 0; }); } else this.holding = true; } if (d < 16) this.holding = true; if (d > 60 && ev.age > 20) return true; }
        if (state === 'leave') { if (leaveT < 0) { this.holding = true; return false; } leaveT += dt; for (const n of npcs) { n.run = 1; n.mode = 'walk'; n.speed = 3.0; n.yaw += angDiff(n.yaw, Math.atan2(n.x - ev.x, n.z - ev.z) + (n.x > ev.x ? 0.3 : -0.3)) * 3 * dt; n.x += Math.sin(n.yaw) * n.speed * dt; n.z += Math.cos(n.yaw) * n.speed * dt; } return leaveT > 9; }
        if (state === 'chase') { chaseT += dt; let caught = false; for (const n of npcs) { n.run = 1; n.mode = 'walk'; n.speed = 8.5; const a = Math.atan2(me.x - n.x, me.z - n.z); n.yaw += angDiff(n.yaw, a) * 6 * dt; n.x += Math.sin(n.yaw) * n.speed * dt; n.z += Math.cos(n.yaw) * n.speed * dt; if (chaseT > 1.6 && Math.hypot(me.x - n.x, me.z - n.z) < 3.2) caught = true; }
          if (caught) { g.fallCrate(2); const loss = Math.round(S.gold * 0.1); S.gold -= loss; toast(`🗡️ لحق بك اللصوص! سرقوا صناديق و${loss} ذهب.`, 'bad'); sfx.bump(); state = 'leave'; leaveT = 0; }
          else if (chaseT > 9) { toast('نجوتَ من اللصوص! 🐎', 'good'); state = 'leave'; leaveT = 0; } }
        return false;
      },
    };
    return ev;
  }
  banditDialog(npcs: Npc[], obs: DynObs[], setState: (s: string) => void) {
    const g = this.g; const toll = clamp(Math.round(S.gold * 0.08 * (1 - S.guard.lvl * 0.06)), 25, 350);
    const clear = () => { for (const ob of obs) { const i = g.dyn.indexOf(ob); if (i >= 0) g.dyn.splice(i, 1); } };
    const steal = () => { g.fallCrate(1); };
    const choices = [
      { label: `ادفع الرسوم (${toll} ذهب)`, fn: () => { if (S.gold >= toll) { S.gold -= toll; toast(`دفعتَ ${toll} ذهب للصوص.`, 'warn'); sfx.coin(); clear(); setState('leave'); } else { toast('لا تملك ما يكفي! أخذوا صندوقاً بدلاً من الذهب.', 'bad'); steal(); clear(); setState('leave'); } } },
      { label: 'فاوضهم 🗣️', hint: `فرصة النجاح ~${Math.round((0.35 + S.up.bargain * 0.12 + S.rep * 0.003) * 100)}%`, fn: () => { const p = 0.35 + S.up.bargain * 0.12 + S.rep * 0.003; if (Math.random() < p) { const c = Math.round(toll * 0.4); S.gold = Math.max(0, S.gold - c); S.rep = Math.min(100, S.rep + 1); toast(`أقنعتَهم! دفعتَ ${c} فقط.`, 'good'); sfx.sell(); } else { const c = Math.min(S.gold, Math.round(toll * 1.8)); S.gold -= c; toast(`غضبوا من مساومتك فدفعتَ ${c} ذهب!`, 'bad'); sfx.error(); } clear(); setState('leave'); } },
      { label: 'انطلق مسرعاً بالعربة! 🐎', hint: 'مخاطرة', fn: () => { const p = 0.3 + S.up.horse * 0.12 + (S.horseStamina > 0.4 ? 0.1 : 0); clear(); if (Math.random() < p) { toast('اندفعتَ بينهم والتفّوا حولك!', 'good'); g.v.hspd = Math.max(g.v.hspd, 11); setState('chase'); } else { toast('اعترضوا حصانك! ⚠️', 'bad'); sfx.bump(); g.v.hspd = 0; g.fallCrate(1); const c = Math.round(S.gold * 0.08); S.gold -= c; setState('leave'); } } },
    ];
    if (S.guard.hired) {
      const win = Math.min(0.95, 0.5 + S.guard.lvl * 0.12);
      choices.unshift({ label: `دع الحارس يتصرّف (مستوى ${S.guard.lvl + 1})`, hint: `نجاح ~${Math.round(win * 100)}%`, fn: () => {
        if (Math.random() < win) { guardXp(1); S.rep = Math.min(100, S.rep + 2); toast('حارسك تقدّم بسيفه فهرب اللصوص!', 'good'); sfx.fanfare(); }
        else { guardXp(0.5); const c = Math.min(S.gold, Math.round(toll * 0.5)); S.gold -= c; toast(`أُصيب حارسك، ودفعتَ ${c} ذهباً لتمرّ.`, 'warn'); sfx.error(); }
        clear(); setState('leave');
      } });
    }
    g.say('زعيم اللصوص', pick(ROAD_LINES.banditsIntro), choices, '🏴‍☠️'); void npcs;
  }

  // ---- المسافر
  traveler(r: ReturnType<EventDirector['road']>): RoadEvent {
    const p = this.side(r, 6.5);
    const n = this.human({ skin: 0xd8b090, coat: 0x6a5a48, hat: 'hood', hatColor: 0x5a4a3a, beard: 0xe8e8e8, hair: 0xd8d8d8, cloak: 0x4a3a2a, weapon: 'spear' }, p.x, p.z, Math.atan2(-r.dir.x, -r.dir.z) + 0.8, 'الشيخ التائه', 'traveler');
    let done = false, talked = false;
    const ev: RoadEvent = { name: 'traveler', npcs: [n], objs: [], obs: [], x: p.x, z: p.z, age: 0, update: (dt) => {
      const me = this.me(); n.yaw += angDiff(n.yaw, Math.atan2(me.x - n.x, me.z - n.z)) * 0.05; n.mode = 'talk';
      if (!talked && this.near(ev, 14) && !S.dialog) { talked = true; this.holding = true; this.travelerDialog(n, () => { done = true; }); }
      if (talked && !done) this.holding = true;
      if (done) { n.run = 1; n.mode = 'walk'; n.speed = 1.6; n.x += Math.sin(n.yaw) * 1.6 * dt; n.z += Math.cos(n.yaw) * 1.6 * dt; }
      return (done && ev.age > 5 && !this.near(ev, 30)) || ev.age > 240;
    } };
    return ev;
  }
  // ---- ذعر الحصان: قرار حقيقي — تهدّئه وتخسر وقتاً، أو تدفعه وتخاطر
  panic(r: ReturnType<EventDirector['road']>): RoadEvent {
    const p = this.side(r, 5);
    let done = false, talked = false;
    const ev: RoadEvent = { name: 'panic', npcs: [], objs: [], obs: [], x: p.x, z: p.z, age: 0, update: () => {
      if (!talked && this.near(ev, 12) && !S.dialog) { talked = true; this.holding = true; this.panicDialog(() => { done = true; }); }
      if (talked && !done) this.holding = true;
      return done || ev.age > 120;
    } };
    return ev;
  }
  panicDialog(fin: () => void) {
    const g = this.g;
    const why = S.weather === 'snow' ? 'الثلج' : S.weather === 'rain' ? 'المطر' : S.weather === 'fog' ? 'الضباب' : 'الظلام';
    g.say('حصانك', `يفزع حصانك من ${why} ويرفض التقدّم! عيناه تدوران ورأسه مرفوع.`, [
      { label: 'اهدّئه بيدك (نصف ساعة)', hint: 'آمن — تخسر وقتاً فقط', fn: () => { fastForward(S.hours + 0.5); S.horseStamina = Math.min(1, S.horseStamina + 0.35); toast('هدأ الحصان وواصلتما بهدوء', 'good'); fin(); } },
      { label: 'ادفعه للأمام بالقوة', hint: '60%: سرعة إضافية — 40%: عجلة مكسورة', fn: () => {
        if (Math.random() < 0.6) { S.buffs.speedUntil = S.hours + 6; toast('أخذ الحصان جرأة وانطلق أسرع!', 'good'); }
        else { S.wheelBroken = true; S.repair = 0; toast('انكسرت عجلة العربة! انزل وأصلحها', 'bad'); }
        fin(); } },
      { label: 'انزل وامشِ بجانبه', hint: 'وقت أطول، بلا مخاطرة', fn: () => { fastForward(S.hours + 1); toast('مشيت بجانب الحصان حتى هدأ', 'info'); fin(); } },
    ], '🐴');
  }

  // ---- الساحر العجوز (من جدول البناء الآخر)
  wizard(r: ReturnType<EventDirector['road']>): RoadEvent {
    const p = this.side(r, 6);
    const n = this.human({ skin: 0xd8c8a8, coat: 0x3a2a5a, hat: 'hood', hatColor: 0x2a1a4a, beard: 0xe8e8f0, hair: 0xe8e8f0, cloak: 0x2a1a4a, weapon: null }, p.x, p.z, Math.atan2(-r.dir.x, -r.dir.z), 'الساحر العجوز', 'wizard');
    let done = false, talked = false;
    const ev: RoadEvent = { name: 'wizard', npcs: [n], objs: [], obs: [], x: p.x, z: p.z, age: 0, update: () => {
      n.yaw += angDiff(n.yaw, Math.atan2(this.me().x - n.x, this.me().z - n.z)) * 0.05; n.mode = 'talk';
      if (!talked && this.near(ev, 14) && !S.dialog) { talked = true; this.holding = true; this.wizardDialog(() => { done = true; }); }
      if (talked && !done) this.holding = true;
      return done || ev.age > 200;
    } };
    return ev;
  }
  wizardDialog(fin: () => void) {
    const g = this.g; const herbs = S.carry.filter((c) => c.good === 'herb').length;
    g.say('الساحر العجوز', 'آه... أرى في عينيك طمع التجّار. أمنحك نبوءة صادقة، أو بركة على حصانك. الثمن صغير.', [
      { label: 'ادفع 30 ذهباً للنبوءة', hint: 'حظ البيع +12% ليوم', disabled: S.gold < 30, fn: () => {
        S.gold -= 30; S.buffs.sell = Math.max(S.buffs.sell, 0.12); S.buffs.sellUntil = S.hours + 24; S.rep = Math.min(100, S.rep + 1);
        toast('بركة الساحر: أسعار بيعك أفضل ليوم كامل', 'good'); fin(); } },
      { label: `أعطه عشبتين (${herbs}/2)`, hint: 'سرعة +12%', disabled: herbs < 2, fn: () => {
        let left = 2; for (let i = S.carry.length - 1; i >= 0 && left > 0; i--) if (S.carry[i].good === 'herb') { S.carry.splice(i, 1); left--; }
        S.buffs.speedUntil = S.hours + 24; toast('حصانك أصبح أخفّ خطوةً ليوم', 'good'); fin(); } },
      { label: 'اسأله عن الأسواق', fn: () => { const tip = tipLine(); g.say('الساحر العجوز', `همس وهو ينظر في كرته: «${tip.text}»`, [{ label: 'شكراً', fn: fin }], '🔮'); } },
      { label: 'ارفض بأدب', fn: () => { toast('ضحك الساحر: «التجار لا يؤمنون إلا بالذهب».', 'info'); fin(); } },
    ], '🔮');
  }

  // ---- مزار إله التجارة
  shrine(r: ReturnType<EventDirector['road']>): RoadEvent {
    const p = this.side(r, 8);
    const b = new B(); b.jitter = 0.04;
    b.box('stone', 1.6, 0.3, 1.6, 0, 0, 0, 0x9a9a94);
    b.box('stone', 1.1, 0.9, 1.1, 0, 0.3, 0, 0xa8a8a0);
    b.box('stone', 1.3, 0.12, 1.3, 0, 1.2, 0, 0xb0b0a8);
    b.cyl('stone', 0.09, 0.12, 1.5, 0.42, 1.3, 0.35, 0xb8b8b0, 8);
    b.cyl('stone', 0.09, 0.12, 1.2, -0.4, 1.3, -0.32, 0xb8b8b0, 8);
    b.geo('gold', new THREE.SphereGeometry(0.16, 10, 8), 0xd8b04a, 0, 1.5, 0, 0, 0, 0);
    const grp = b.build(); grp.position.set(p.x, H(p.x, p.z), p.z);
    const obs: DynObs[] = [{ x: p.x, z: p.z, r: 1.1 }];
    let done = false, talked = false;
    const ev: RoadEvent = { name: 'shrine', npcs: [], objs: [grp], obs, x: p.x, z: p.z, age: 0, update: () => {
      if (!talked && this.near(ev, 9) && !S.dialog) { talked = true; this.holding = true; this.shrineDialog(() => { done = true; }); }
      if (talked && !done) this.holding = true;
      return done || ev.age > 160;
    }, dispose: () => { for (const o of obs) { const i = this.g.dyn.indexOf(o); if (i >= 0) this.g.dyn.splice(i, 1); } } };
    this.g.dyn.push(...obs);
    return ev;
  }
  shrineDialog(fin: () => void) {
    const g = this.g;
    g.say('حاج متعبّد', 'هذا مزار قديم لإله التجارة. من تبرّع بقطعة ذهبية فُتحت له أبواب الرزق، ومن صلّى استعاد نشاطه.', [
      { label: 'تبرّع بـ20 ذهباً', disabled: S.gold < 20, fn: () => { S.gold -= 20; S.rep = Math.min(100, S.rep + 2); S.buffs.sell = Math.max(S.buffs.sell, 0.1); S.buffs.sellUntil = S.hours + 24; toast('دفء غريب... بركة على تجارتك ليوم', 'good'); fin(); } },
      { label: 'صلِّ بصمت (نصف ساعة)', fn: () => { fastForward(S.hours + 0.5); S.stamina = 1; S.horseStamina = 1; toast('استعدت نشاطك ونشاط حصانك', 'good'); fin(); } },
      { label: 'تابع طريقك', fn: fin },
    ], '🛕');
  }

  // ---- مزارع بعجلة مكسورة
  farmer(r: ReturnType<EventDirector['road']>): RoadEvent {
    const p = this.side(r, 6.5);
    const n = this.human({ skin: 0xd8a878, coat: 0x7a6a4a, hat: 'straw', hatColor: 0xc8a860, beard: 0x6a4a2a, hair: 0x5a3a20 }, p.x, p.z, Math.atan2(-r.dir.x, -r.dir.z) + 0.4, 'مزارع مسكين', 'farmer');
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 14), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 }));
    wheel.position.set(p.x + 1.4, H(p.x + 1.4, p.z) + 0.1, p.z - 0.6); wheel.rotation.x = Math.PI / 2.2; wheel.castShadow = true;
    let done = false, talked = false;
    const ev: RoadEvent = { name: 'farmer', npcs: [n], objs: [wheel], obs: [], x: p.x, z: p.z, age: 0, update: () => {
      n.yaw += angDiff(n.yaw, Math.atan2(this.me().x - n.x, this.me().z - n.z)) * 0.05; n.mode = 'talk';
      if (!talked && this.near(ev, 13) && !S.dialog) { talked = true; this.holding = true; this.farmerDialog(() => { done = true; }); }
      if (talked && !done) this.holding = true;
      return done || ev.age > 200;
    } };
    return ev;
  }
  farmerDialog(fin: () => void) {
    const g = this.g; const tools = S.carry.filter((c) => c.good === 'iron').length;
    g.say('مزارع مسكين', 'يا سيدي! انكسرت عجلة عربتي والمحصول سيفسد في الشمس. هل تساعدني؟', [
      { label: `أعطه حديداً (${tools}/1)`, hint: '+120 ذهب وسمعة', disabled: tools < 1, fn: () => {
        const i = S.carry.findIndex((c) => c.good === 'iron'); if (i >= 0) S.carry.splice(i, 1);
        S.gold += 120; S.rep = Math.min(100, S.rep + 4); addTownRep(this.g.lastTown || 'greenhollow', 3);
        toast('أصلح العجلة وشكرك بمكافأة سخية', 'good'); fin(); } },
      { label: 'ساعده بيدك (ساعة)', fn: () => { fastForward(S.hours + 1); S.gold += 25; S.rep = Math.min(100, S.rep + 2); toast('عملتما معاً حتى صلحت العجلة', 'good'); fin(); } },
      { label: 'اعتذر وتابع', fn: () => { toast('تابعت طريقك والضمير يؤنبك قليلاً', 'info'); fin(); } },
    ], '🧑‍🌾');
  }

  travelerDialog(n: Npc, fin: () => void) {
    const g = this.g;
    g.say('الشيخ التائه', pick(ROAD_LINES.travelerIntro), [
      { label: 'ساعده (10 ذهب) 🪙', fn: () => { if (S.gold < 10) { toast('لا تملك ذهباً!', 'bad'); fin(); return; } S.gold -= 10; S.rep = Math.min(100, S.rep + 2); const tip = tipLine(); const gift = Math.random() < 0.2; g.say('الشيخ التائه', `بارك الله فيك يا بُني. لقد عملتُ تاجراً زمناً... ${tip.text}${gift ? ' وخذ هذه هدية صغيرة!' : ''}`, [{ label: 'شكراً يا عم', fn: () => { if (gift) g.spawnCrate(pick(['herb', 'salt', 'gem'] as GoodId[]), g.pl.x + 2, g.pl.z + 1); fin(); } }], '👴'); } },
      { label: 'أرشده إلى الطريق', fn: () => { S.rep = Math.min(100, S.rep + 1); toast('أرشدتَ الشيخ، سمعتك تتحسن.', 'good'); fin(); } },
      { label: 'تجاهله وامضِ', fn: () => fin() },
    ], '👴'); void n;
  }

  // ---- شجرة ساقطة
  tree(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const P = r.P; const b = new B(); b.jitter = 0.06;
    b.cyl('plain', 0.55, 0.7, 9.5, 0, 0.5, 0, 0x5a4026, 9, 0, 0, Math.PI / 2); b.cyl('plain', 0.3, 0.3, 0.2, 4.8, 0.5, 0, 0xc8a070, 9, 0, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) { const x = -3.5 + i * 1.3; b.cyl('plain', 0.07, 0.14, 1.8, x, 0.9, 0.6 * (i % 2 ? 1 : -1), 0x5a4026, 5, 0.9 * (i % 2 ? 1 : -1), 0, 0); }
    for (let i = 0; i < 8; i++) b.sph('leaf', 0.7, -4.2 + i * 0.4, 1.0, (i % 3 - 1) * 0.7, [0x3f7a2f, 0x4c8a35][i % 2], 1, 0.8, 1, 7);
    const m = b.build(); m.position.set(P.x, H(P.x, P.z), P.z); m.rotation.y = Math.atan2(-r.dir.x, -r.dir.z); g.scene.add(m);
    const obs: DynObs[] = []; const px = -r.dir.z, pz = r.dir.x;
    for (let i = -4; i <= 4; i++) { const ob = { x: P.x + px * i * 1.1, z: P.z + pz * i * 1.1, r: 0.9 }; obs.push(ob); g.dyn.push(ob); }
    const wp = this.side(r, 8.5);
    const cutter = this.human({ skin: 0xc8946a, coat: 0x7a4a2a, hat: 'cap', hatColor: 0x6a5a3a, beard: 0x4a3020, weapon: 'club', apron: true }, wp.x, wp.z, Math.atan2(P.x - wp.x, P.z - wp.z), 'الحطّاب بلال', 'cutter');
    let talked = false, cleared = false, fin = false;
    const ev: RoadEvent = { name: 'tree', npcs: [cutter], objs: [m], obs, x: P.x, z: P.z, age: 0, update: (dt) => {
      const me = this.me(); cutter.mode = 'talk';
      if (!talked && this.near(ev, 17) && !S.dialog) { talked = true; this.holding = true; this.treeDialog(cutter, m, obs, (c) => { cleared = c; fin = true; }); }
      if (talked && !fin) this.holding = true;
      if (cleared) { m.position.y -= dt * 0.8; m.rotation.z += dt * 0.0; }
      void me; return (fin && !this.near(ev, 40) && ev.age > 10) || ev.age > 400;
    } };
    return ev;
  }
  treeDialog(cutter: Npc, m: THREE.Object3D, obs: DynObs[], fin: (cleared: boolean) => void) {
    const g = this.g; const wp = Math.round(GOODS.wood.base * 0.6);
    const clearIt = () => { for (const ob of obs) { const i = g.dyn.indexOf(ob); if (i >= 0) g.dyn.splice(i, 1); } toast('أزاح الحطّاب الشجرة عن الطريق.', 'good'); sfx.load(); void m; };
    g.say('الحطّاب بلال', 'شجرة سقطت بفعل العاصفة وسدّت الطريق! أستطيع إزاحتها مقابل أجر بسيط... أو اشترِ مني خشباً من جذعها بنصف السعر.', [
      { label: 'ادفع 15 ذهب لإزاحتها', fn: () => { if (S.gold >= 15) { S.gold -= 15; clearIt(); fin(true); } else { toast('ذهبك لا يكفي!', 'bad'); fin(false); } } },
      { label: `اشترِ حزمة خشب (${wp} ذهب)`, fn: () => { if (S.gold >= wp) { S.gold -= wp; g.spawnCrate('wood', cutter.x + 1.5, cutter.z + 1, H(cutter.x, cutter.z) + 1.5); toast('اشتريتَ خشباً بسعر ممتاز!', 'good'); sfx.buy(); } else toast('ذهبك لا يكفي!', 'bad'); fin(false); } },
      { label: 'سأتجاوزها بنفسي', fn: () => fin(false) },
    ], '🪓');
  }

  // ---- قافلة تجار
  caravan(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const p = this.side(r, 9); const yaw = Math.atan2(r.dir.x, r.dir.z);
    const cart = makeCart(); cart.group.position.set(p.x, H(p.x, p.z), p.z); cart.group.rotation.y = yaw; g.scene.add(cart.group);
    const horse = makeAnimal('horse', pick([0x2c2622, 0xd8d4cc, 0x9a5a30]), true); const hp = { x: p.x + Math.sin(yaw) * 3.5, z: p.z + Math.cos(yaw) * 3.5 };
    horse.group.position.set(hp.x, H(hp.x, hp.z), hp.z); horse.group.rotation.y = yaw; g.scene.add(horse.group);
    const gd = pick(GOOD_IDS); const ob = { x: p.x, z: p.z, r: 1.7 }; g.dyn.push(ob);
    const mp = { x: p.x + Math.cos(yaw) * -2.6, z: p.z - Math.sin(yaw) * -2.6 };
    const merch = this.human({ skin: 0xc58b62, coat: 0x2a6a6a, hat: 'turban', hatColor: 0xe8c050, beard: 0x2a1a10, apron: false, cloak: 0x8a2a2a }, mp.x, mp.z, yaw - Math.PI / 2, 'تاجر القافلة', 'caravan');
    let talked = false, fin = false;
    const ev: RoadEvent = { name: 'caravan', npcs: [merch], objs: [cart.group, horse.group], obs: [ob], x: p.x, z: p.z, age: 0, update: (dt) => {
      merch.mode = 'talk'; animAnimal(horse, 0, dt, g.t);
      if (!talked && this.near(ev, 16) && !S.dialog) { talked = true; this.holding = true; this.caravanDialog(merch, gd, () => { fin = true; }); }
      if (talked && !fin) this.holding = true;
      return (fin && !this.near(ev, 45)) || ev.age > 400;
    } };
    return ev;
  }
  caravanDialog(m: Npc, gd: GoodId, fin: () => void) {
    const g = this.g; const price = Math.round(GOODS[gd].base * 0.68);
    g.say('تاجر القافلة', `سلامٌ عليك! أحمل ${GOODS[gd].name} ${GOODS[gd].icon} من بلاد بعيدة، وأبيعه بسعر خاص لك: ${price} ذهب للصندوق. صفقة نادرة!`, [
      { label: `اشترِ صندوقاً (${price})`, fn: () => { if (S.gold >= price) { S.gold -= price; g.spawnCrate(gd, m.x + 1.6, m.z + 1.0, H(m.x, m.z) + 1.5); sfx.buy(); toast('اشتريتَ من القافلة! احمل الصندوق إلى عربتك.', 'good'); } else toast('ذهبك لا يكفي', 'bad'); fin(); } },
      { label: 'اسأله عن أحوال الأسواق', fn: () => g.say('تاجر القافلة', tipLine().text, [{ label: 'شكراً', fn: () => fin() }], '🐪') },
      { label: 'وداعاً', fn: () => fin() },
    ], '🐪');
  }

  // ---- مغنٍّ جوّال
  bard(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const p = this.side(r, 6);
    const n = this.human({ skin: 0xe0ac86, coat: 0x2a6a8a, hat: 'feathered', hatColor: 0x8a2a4a, beard: 0x5a3a20, weapon: 'lute', cloak: 0xb08a2a }, p.x, p.z, Math.atan2(-r.dir.x, -r.dir.z) + 0.5, 'المغنّي الجوّال', 'bard');
    n.mode = 'play'; let talked = false, fin = false, playT = 0;
    const ev: RoadEvent = { name: 'bard', npcs: [n], objs: [], obs: [], x: p.x, z: p.z, age: 0, update: (dt) => {
      n.mode = 'play'; playT -= dt; if (playT <= 0 && this.near(ev, 60)) { playT = 0.5 + Math.random() * 0.6; sfx.lute([293.7, 329.6, 392, 440, 523][Math.floor(Math.random() * 5)]); }
      if (!talked && this.near(ev, 12) && !S.dialog) { talked = true; this.holding = true; g.say('المغنّي الجوّال', '«يا تاجرَ الدروب، قِف واسمعْ لحنَ الحظّ! بقطعٍ من الذهب يصفو لك السوق...»', [
        { label: 'اترك 5 ذهب 🪙', fn: () => { if (S.gold >= 5) { S.gold -= 5; S.buffs.sell = 0.07; S.buffs.sellUntil = S.hours + 60; toast('🎶 لحن الحظ: أسعار بيعك +7% لمدة ~3 أيام!', 'good'); sfx.magic(); } else toast('لا تملك ذهباً', 'bad'); fin = true; } },
        { label: 'استمع قليلاً (مجاناً)', fn: () => { S.rep = Math.min(100, S.rep + 0.5); toast('استمتعتَ باللحن.', 'info'); fin = true; } },
        { label: 'امضِ في طريقك', fn: () => { fin = true; } }], '🎻'); }
      if (talked && !fin) this.holding = true;
      return (fin && !this.near(ev, 50)) || ev.age > 400;
    } };
    return ev;
  }

  // ---- دورية ملكية
  patrol(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const npcs: Npc[] = []; const obs: DynObs[] = [];
    for (let i = 0; i < 3; i++) { const p = this.side(r, (i - 1) * 2.6 + (i === 1 ? 1.5 : 0)); const n = this.human({ skin: pick(SKINS), coat: 0x2a3a8a, armor: true, hat: 'helmet', weapon: 'spear', cloak: i === 1 ? 0xc8a030 : 0x2a3a8a, beard: i === 1 ? 0x5a3a20 : null }, p.x, p.z, Math.atan2(-r.dir.x, -r.dir.z), i === 1 ? 'قائد الدورية' : 'جندي', 'patrol'); npcs.push(n); const ob = { x: p.x, z: p.z, r: 0.8 }; obs.push(ob); g.dyn.push(ob); }
    let talked = false, fin = false;
    const ev: RoadEvent = { name: 'patrol', npcs, objs: [], obs, x: r.P.x, z: r.P.z, age: 0, update: () => {
      for (const n of npcs) { const me = this.me(); n.yaw += angDiff(n.yaw, Math.atan2(me.x - n.x, me.z - n.z)) * 0.04; }
      if (!talked && this.near(ev, 15) && !S.dialog) { talked = true; this.holding = true; this.patrolDialog(obs, () => { fin = true; }); }
      if (talked && !fin) this.holding = true;
      return (fin && !this.near(ev, 40)) || ev.age > 400;
    } };
    return ev;
  }
  patrolDialog(obs: DynObs[], fin: () => void) {
    const g = this.g; let val = 0; for (const c of S.cart) val += GOODS[c.good].base; const hasW = S.cart.some((c) => c.good === 'weapons');
    const tax = clamp(Math.round(30 + val * 0.04) * (hasW ? 2 : 1), 20, 500);
    const free = () => { for (const ob of obs) { const i = g.dyn.indexOf(ob); if (i >= 0) g.dyn.splice(i, 1); } fin(); };
    const ch = [] as { label: string; fn: () => void; hint?: string; disabled?: boolean }[];
    if (S.up.license) ch.push({ label: '📜 أبرز رخصة التجارة الملكية', hint: 'معفى من الضريبة', fn: () => { S.rep = Math.min(100, S.rep + 0.5); toast('الدورية تحيّيك وتفتح الطريق.', 'good'); free(); } });
    ch.push({ label: `ادفع ضريبة الطريق (${tax})`, fn: () => { if (S.gold >= tax) { S.gold -= tax; sfx.coin(); toast(`دفعتَ ${tax} ضريبة طريق.`, 'warn'); } else { const g2 = S.cart.length ? S.cart.pop()! : null; if (g2) { g2.mesh?.parent?.remove(g2.mesh); toast('صادروا صندوقاً بدل الضريبة!', 'bad'); sfx.error(); } } free(); } });
    ch.push({ label: 'ارشُ القائد سراً 💰', hint: 'مخاطرة بالسمعة', fn: () => { const c = Math.round(tax * 0.5); if (S.gold >= c && Math.random() < 0.65) { S.gold -= c; S.rep = Math.max(0, S.rep - 2); toast('نجحت الرشوة... لكن سمعتك تلطخت قليلاً.', 'warn'); } else { const c2 = Math.min(S.gold, tax * 2); S.gold -= c2; S.rep = Math.max(0, S.rep - 5); toast(`افتُضحت! غرامة ${c2} وسمعة أسوأ.`, 'bad'); sfx.error(); } free(); } });
    g.say('قائد الدورية', hasW && !S.up.license ? '«قف! عربتك تحمل أسلحة بلا رخصة ملكية! الضريبة مضاعفة.»' : '«توقّف يا تاجر! هذه دورية الملك: التفتيش وضريبة الطريق.»', ch, '⚔️');
  }

  // ---- روح الغابة
  wisp(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const p = this.side(r, 10); const grp = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), new THREE.MeshBasicMaterial({ color: 0xaaffee })); grp.add(core);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), new THREE.MeshBasicMaterial({ color: 0x60ffd0, transparent: true, opacity: 0.25, depthWrite: false })); grp.add(halo);
    const light = new THREE.PointLight(0x70ffd8, 30, 26, 1.6); grp.add(light); g.scene.add(grp);
    let talked = false, fin = false;
    const ev: RoadEvent = { name: 'wisp', npcs: [], objs: [grp], obs: [], x: p.x, z: p.z, age: 0, update: () => {
      grp.position.set(p.x + Math.sin(ev.age * 0.7) * 1.2, H(p.x, p.z) + 2.0 + Math.sin(ev.age * 1.6) * 0.4, p.z + Math.cos(ev.age * 0.5) * 1.2); halo.scale.setScalar(1 + Math.sin(ev.age * 4) * 0.12);
      if (!talked && this.near(ev, 13) && !S.dialog) { talked = true; this.holding = true; sfx.magic(); g.say('روح الغابة', '«أيها العابر... أعطني قطعة من ذهبك، وسأمنحك نعمةً — أو لعنة. الغابة لا تَعِد بشيء.»', [
        { label: 'قدّم 20 ذهب ✨', hint: 'مغامرة', fn: () => { if (S.gold < 20) { toast('لا تملك ذهباً كافياً', 'bad'); fin = true; return; } S.gold -= 20; const r2 = Math.random(); sfx.magic();
          if (r2 < 0.38) { g.spawnCrate('gem', g.pl.x + 2, g.pl.z + 1.5, H(g.pl.x, g.pl.z) + 2); toast('✨ منحتك الروح صندوق جواهر!', 'good'); }
          else if (r2 < 0.7) { S.buffs.speedUntil = S.hours + 12; S.horseStamina = 1; toast('🍃 نعمة الريح: حصانك أسرع لفترة!', 'good'); }
          else if (r2 < 0.85) { S.rep = Math.min(100, S.rep + 4); toast('🌟 بارَكَتْ الروح سمعتك.', 'good'); }
          else { const l = Math.round(S.gold * 0.1); S.gold -= l; toast(`🌑 لعنة! ضاع منك ${l} ذهب.`, 'bad'); sfx.error(); } fin = true; } },
        { label: 'اتبع الضوء قليلاً', fn: () => { toast('الضوء يتلاشى بين الأشجار... لا شيء هنا.', 'info'); fin = true; } },
        { label: 'تجاهلها', fn: () => { fin = true; } }], '🧚'); }
      if (talked && !fin) this.holding = true;
      return (fin && ev.age > 4) || ev.age > 300;
    }, dispose: () => { grp.remove(light); } };
    return ev;
  }

  // ---- الذئاب
  wolves(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const ws: { a: Animal; x: number; z: number; yaw: number }[] = [];
    const base = this.side(r, 22 * (Math.random() < 0.5 ? 1 : -1));
    for (let i = 0; i < 3; i++) { const a = makeAnimal('wolf', pick([0x6a6a70, 0x4a4a50, 0x8a8478])); const x = base.x + i * 2.2, z = base.z + (i % 2) * 2; a.group.position.set(x, H(x, z), z); g.scene.add(a.group); ws.push({ a, x, z, yaw: 0 }); }
    let state: 'idle' | 'hunt' | 'leave' = 'idle'; let t = 0; let howled = false; let bitten = false;
    const ev: RoadEvent = { name: 'wolves', npcs: [], objs: ws.map((w) => w.a.group), obs: [], x: base.x, z: base.z, age: 0, update: (dt) => {
      const me = this.me(); const dn = Math.hypot(me.x - ev.x, me.z - ev.z);
      if (state === 'idle') { if (!howled && dn < 90) { howled = true; sfx.howl(); toast('🐺 عواء ذئاب قريب! اركض بحصانك!', 'warn'); } for (const w of ws) animAnimal(w.a, 0, dt, g.t); if (dn < 42) { state = 'hunt'; t = 0; } }
      else if (state === 'hunt') {
        t += dt; let hit = false;
        for (const w of ws) { const a = Math.atan2(me.x - w.x, me.z - w.z); w.yaw += angDiff(w.yaw, a) * Math.min(1, dt * 6); const sp = 11.5; w.x += Math.sin(w.yaw) * sp * dt; w.z += Math.cos(w.yaw) * sp * dt; w.a.group.position.set(w.x, H(w.x, w.z), w.z); w.a.group.rotation.y = w.yaw; animAnimal(w.a, sp, dt, g.t); if (Math.hypot(me.x - w.x, me.z - w.z) < 2.6) hit = true; }
        if (hit && !bitten) { bitten = true;
          if (S.guard.hired) { guardXp(0.5); toast('حارسك صدّ الذئاب!', 'good'); sfx.fanfare(); } else { g.v.slow = 6; g.v.hspd *= 0.4; sfx.bump(); g.fallCrate(Math.random() < 0.5 ? 1 : 0); const c = Math.min(S.gold, 15 + Math.round(S.gold * 0.03)); S.gold -= c; toast(`🐺 عضّت الذئاب حصانك! علاج بـ ${c} ذهب وتباطأ حصانك.`, 'bad'); }
          state = 'leave'; t = 0; }
        else if (t > 14) { state = 'leave'; t = 0; toast('ابتعدت الذئاب عنك. نجوتَ!', 'good'); }
      } else { t += dt; for (const w of ws) { const a = Math.atan2(w.x - me.x, w.z - me.z); w.yaw += angDiff(w.yaw, a) * dt * 4; w.x += Math.sin(w.yaw) * 9 * dt; w.z += Math.cos(w.yaw) * 9 * dt; w.a.group.position.set(w.x, H(w.x, w.z), w.z); w.a.group.rotation.y = w.yaw; animAnimal(w.a, 9, dt, g.t); } return t > 10; }
      return ev.age > 300 && dn > 100;
    } };
    return ev;
  }

  // ---- ظباء
  deer(r: ReturnType<EventDirector['road']>): RoadEvent {
    const g = this.g; const ds: { a: Animal; x: number; z: number }[] = [];
    const px = -r.dir.z, pz = r.dir.x;
    for (let i = 0; i < 3; i++) { const a = makeAnimal('deer', pick([0xa8783a, 0x9a6a30])); const x = r.P.x + px * 14 + r.dir.x * i * 3, z = r.P.z + pz * 14 + r.dir.z * i * 3; a.group.position.set(x, H(x, z), z); g.scene.add(a.group); ds.push({ a, x, z }); }
    let go = false;
    const ev: RoadEvent = { name: 'deer', npcs: [], objs: ds.map((d) => d.a.group), obs: [], x: r.P.x, z: r.P.z, age: 0, update: (dt) => {
      const me = this.me(); if (!go && this.near(ev, 34)) { go = true; toast('🦌 ظباء تعبر الطريق!', 'info'); }
      for (const d of ds) { if (go) { const yaw = Math.atan2(-px, -pz); d.x += Math.sin(yaw) * 7 * dt; d.z += Math.cos(yaw) * 7 * dt; d.a.group.position.set(d.x, H(d.x, d.z), d.z); d.a.group.rotation.y = yaw; animAnimal(d.a, 7, dt, g.t); } else { animAnimal(d.a, 0, dt, g.t); d.a.group.rotation.y = Math.atan2(-px, -pz); } }
      void me; return (go && ev.age > 14) || ev.age > 200;
    } };
    return ev;
  }

  // ---- تنين
  dragon(): RoadEvent {
    const g = this.g; const me = this.me(); const grp = new THREE.Group();
    const b = new B(); b.jitter = 0.04; const red = 0x7a1f1a, belly = 0xd8a860;
    b.sph('plain', 1.5, 0, 0, 0, red, 1, 0.8, 2.0, 14); b.sph('plain', 1.2, 0, -0.4, 0.4, belly, 0.8, 0.5, 1.6, 10);
    b.cyl('plain', 0.45, 0.8, 3.0, 0, 0.0, 2.6, red, 8, 0.9); b.sph('plain', 0.7, 0, 2.4, 4.6, red, 0.9, 0.8, 1.4, 10); b.cone('plain', 0.3, 0.8, 0.0, 2.3, 5.6, 0x4a1010, 6, Math.PI / 2 - 0.2);
    b.cone('plain', 0.12, 0.8, -0.35, 3.1, 4.2, 0xe8d8b0, 5, -0.3, 0, 0.3); b.cone('plain', 0.12, 0.8, 0.35, 3.1, 4.2, 0xe8d8b0, 5, -0.3, 0, -0.3);
    b.sph('glow', 0.12, -0.3, 2.7, 5.0, 0xff8a20, 1, 1, 1, 6); b.sph('glow', 0.12, 0.3, 2.7, 5.0, 0xff8a20, 1, 1, 1, 6);
    for (let i = 0; i < 6; i++) b.cone('plain', 0.8 - i * 0.12, 2.2, 0, 0, -2.4 - i * 1.7, red, 8, -Math.PI / 2 - 0.1 + i * 0.03); b.cone('plain', 0.25, 0.9, 0, 0.2, -12.8, 0x4a1010, 4, -Math.PI / 2);
    for (let i = 0; i < 9; i++) b.cone('plain', 0.18, 0.5, 0, 1.1 - i * 0.04, 2.5 - i * 0.7, 0x4a1010, 4, 0.1);
    grp.add(b.build());
    const wingGeo = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(2, 1.2); s.lineTo(6, 2.4); s.lineTo(10.5, 0.8); s.lineTo(8.5, -0.2); s.lineTo(6.5, -1.4); s.lineTo(4.5, -0.8); s.lineTo(3.2, -2.4); s.lineTo(1.6, -1.8); s.lineTo(0, -1.6); const gg = new THREE.ShapeGeometry(s); gg.rotateX(-Math.PI / 2); return gg; })();
    const wings: THREE.Group[] = [];
    for (const sx of [-1, 1]) { const w = new THREE.Group(); w.position.set(sx * 0.8, 0.9, 0.2); const wb = new B(); wb.jitter = 0; wb.geo('cloth', wingGeo, 0x5a1a1a, 0, 0, 0, 0, 0, 0, sx, 1, 1); wb.cyl('plain', 0.12, 0.18, 10, sx * 5, 0.04, -0.3, 0x3a0e0e, 5, 0, 0, Math.PI / 2); const wm = wb.build(); w.add(wm); grp.add(w); wings.push(w); }
    grp.scale.setScalar(2.2);
    const ang = Math.random() * 6.28; const start = new THREE.Vector3(me.x + Math.cos(ang) * 520, 0, me.z + Math.sin(ang) * 520);
    const end = new THREE.Vector3(me.x - Math.cos(ang) * 520 + (Math.random() - 0.5) * 300, 0, me.z - Math.sin(ang) * 520 + (Math.random() - 0.5) * 300);
    const vel = end.clone().sub(start).setY(0).normalize().multiplyScalar(42); grp.position.set(start.x, 150, start.z); grp.rotation.y = Math.atan2(vel.x, vel.z); g.scene.add(grp);
    let roared = false;
    const ev: RoadEvent = { name: 'dragon', npcs: [], objs: [grp], obs: [], x: start.x, z: start.z, age: 0, update: (dt) => {
      grp.position.x += vel.x * dt; grp.position.z += vel.z * dt; grp.position.y = 140 + Math.sin(ev.age * 0.6) * 16; grp.rotation.z = Math.sin(ev.age * 0.6) * 0.15;
      wings[0].rotation.z = Math.sin(ev.age * 2.4) * 0.5; wings[1].rotation.z = -Math.sin(ev.age * 2.4) * 0.5;
      const me2 = this.me(); const d = Math.hypot(me2.x - grp.position.x, me2.z - grp.position.z);
      if (!roared && d < 320) { roared = true; sfx.roar(); g.shake = 0.6; toast('🐉 تنين يحلّق فوق الممالك!', 'warn'); pushNews('شوهد تنين عملاق يعبر السماء... الطرق قد تكون أخطر.'); }
      return ev.age > 26;
    } };
    return ev;
  }
  roadDist(x: number, z: number) { return roadDist(x, z); }
}
void day; void HORSE_SPD; void emit;
