import { useSyncExternalStore } from 'react';
import type { Group } from 'three';
import {
  GOODS, GOOD_IDS, TOWNS, TOWN_BY_ID, MARKET_EVENTS, RANKS, DAY_SECONDS, CART_CAP, BRANCH_STORE, BRANCH_TIME,
  ROADS, PERISH_HOURS, SPOIL_PRICE,
  type GoodId, type TownId,
} from './data';

export interface Contract { id: number; from: TownId; to: TownId; good: GoodId; qty: number; delivered: number; reward: number; deadline: number; accepted: boolean; exclusive?: boolean }
export interface MarketItem { stock: number; dyn: number; hist: number[] }
export interface ActiveEvent { id: string; title: string; text: string; town: TownId; goods: { g: GoodId; m: number }[]; until: number; danger: number }
export interface DialogChoice { label: string; fn: () => void; disabled?: boolean; hint?: string }
export interface DialogState { speaker: string; text: string; choices: DialogChoice[]; icon?: string }
export type PanelId = null | 'trade' | 'hq' | 'inn' | 'board' | 'map' | 'ledger' | 'pause' | 'branch' | 'help' | 'win' | 'gfx' | 'missions' | 'slots';
export interface Branch { level: number; stock: number; product: GoodId; timer: number }
export interface Toast { id: number; text: string; kind: 'info' | 'good' | 'bad' | 'warn' }
/** صندوق واحد: السلعة وتكلفتها ومجسّمها. مصفوفة واحدة بدل مصفوفتي سلع/مجسّمات متوازيتين */
export interface Load { good: GoodId; cost: number; mesh?: Group | null; fresh?: number; spoil?: boolean }
/** قافلة التاجر المنافس: تشتري وتبيع بنفس دوال السوق، فتحرّك السعر ضد اللاعب */
export interface RivalCargo { g: GoodId; qty: number }
export interface Rival { name: string; at: TownId; to: TownId | null; arriveAt: number; cargo: RivalCargo[]; gold: number; log: string[] }
/** طريق مقفل مؤقتاً بسبب حادث — يُغلق فعلياً بحواجز على الأرض */
export interface RoadClosure { a: TownId; b: TownId; until: number; reason: string }
/** الحارس الدائم: يُستأجر مرة ويترقّى مع المواجهات */
export interface Guard { hired: boolean; lvl: number; xp: number }
export interface Ping { id: string; label: string; icon: string; x: number; z: number; r: number }
/** الدَّين: فائدة يومية ومهلة، والعربة رهن — تُحجز عند التخلّف */
export interface Debt { due: number; rate: number; lastDay: number; missed: number; principal: number }
/** مسار تجارة محفوظ: يشتري من مدينة ويبيع في أخرى كلما مرّ وقت كافٍ */
export interface TradeRoute { id: number; good: GoodId; from: TownId; to: TownId; qty: number; running: boolean; nextAt: number; runs: number; profit: number }
export interface GuideState { on: boolean; i: number; done: boolean; skipped: boolean }
export const GUARD_XP = [0, 2, 5, 9, 14];
export const GUARD_COST = 320;

export const HOURS_PER_SEC = 24 / DAY_SECONDS;

function freshCore() {
  return {
    gold: 320, rep: 5, hours: 8, loan: 0, won: false,
    up: { cart: 0, horse: 0, str: 0, bargain: 0, license: false, lantern: false },
    branches: {} as Partial<Record<TownId, Branch>>,
    market: {} as Record<string, Record<string, MarketItem>>,
    events: [] as ActiveEvent[],
    nextEventAt: 14,
    boards: {} as Record<string, Contract[]>,
    active: [] as Contract[],
    nextContractId: 1,
    seen: {} as Record<string, Record<string, { p: number; day: number }>>,
    stats: { profit: 0, earned: 0, trips: 0, sold: 0, bought: 0, contracts: 0, dist: 0, bestTrade: 0, bestGood: '', roads: {} as Record<string, number>, goodProfit: {} as Record<string, number> },
    recent: {} as Partial<Record<TownId, { g: string; qty: number; price: number; dir: 'buy' | 'sell'; day: number }[]>>,
    mission: { i: 0, done: [] as number[], claimed: [] as number[] },
    buffs: { sell: 0, sellUntil: 0, speedUntil: 0, guardTrips: 0 },
    lastBoardDay: 0,
    townRep: {} as Partial<Record<TownId, number>>,
    rival: null as Rival | null,
    nextRivalAt: 4,
    closures: [] as RoadClosure[],
    nextClosureAt: 30,
    guard: { hired: false, lvl: 0, xp: 0 } as Guard,
    /** دليل البداية: يمشي اللاعب في أول اللعبة ثم يقف وحده */
    guide: { on: true, i: 0, done: false, skipped: false },
    /** مؤشرات على أهداف في العالم (سهم + مسافة)، تُمسح عند الوصول */
    pings: [] as Ping[],
    /** القرض: فائدة يومية ومهلة وسجل تخلّف */
    debt: { due: 0, rate: 0.05, lastDay: 0, missed: 0, principal: 0 } as Debt,
    /** العربة محجوزة لأن القرض تأخّر */
    repossessed: false,
    /** مسارات التجارة المحفوظة */
    routes: [] as TradeRoute[],
    nextRouteId: 1,
    /** عقود خطفها التاجر المنافس */
    rivalWins: 0,
  };
}
export type Core = ReturnType<typeof freshCore>;

export const S = {
  ...freshCore(),
  version: 0,
  screen: 'loading' as 'loading' | 'menu' | 'play',
  loadProgress: 0,
  panel: null as PanelId,
  panelBack: null as PanelId,
  panelTown: 'greenhollow' as TownId,
  dialog: null as DialogState | null,
  toasts: [] as Toast[],
  news: [] as string[],
  prompt: { e: '', f: '', q: '' },
  carry: [] as Load[],
  cart: [] as Load[],
  load: 0,
  driving: false,
  speed: 0,
  stamina: 1,
  horseStamina: 1,
  weather: 'clear' as 'clear' | 'cloudy' | 'rain' | 'fog' | 'snow',
  nearTown: null as TownId | null,
  wheelBroken: false,
  repair: 0,
  hasSave: false,
  muted: false,
  touch: false,
  player: { x: 0, z: 0, yaw: 0, cx: 0, cz: 0 },
  locationName: '',
  fade: 0,
  engine: null as any,
};

type L = () => void;
const listeners = new Set<L>();
export function emit() { S.version++; listeners.forEach((l) => l()); }
export function subscribe(l: L) { listeners.add(l); return () => { listeners.delete(l); }; }
export function useGame() { useSyncExternalStore(subscribe, () => S.version); return S; }

// ------------------------------------------------------------
export const day = () => Math.floor(S.hours / 24) + 1;
export const clock = () => S.hours % 24;
export function clockText() {
  const h = clock(); const hh = Math.floor(h); const mm = Math.floor((h - hh) * 60);
  const ap = hh >= 12 ? 'م' : 'ص'; const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${ap}`;
}
let toastId = 1;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = toastId++;
  S.toasts = [...S.toasts.slice(-4), { id, text, kind }];
  emit();
  setTimeout(() => { S.toasts = S.toasts.filter((t) => t.id !== id); emit(); }, 4600);
}
export function pushNews(text: string) { S.news = [text, ...S.news].slice(0, 12); }

// ------------------------------------------------------------ اقتصاد
export function initMarket() {
  S.market = {};
  for (const t of TOWNS) {
    S.market[t.id] = {};
    for (const g of GOOD_IDS) {
      const prod = t.produces.includes(g), want = t.wants.includes(g);
      S.market[t.id][g] = { stock: prod ? 9 + Math.floor(Math.random() * 8) : want ? Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 5), dyn: 0.9 + Math.random() * 0.2, hist: [] };
    }
  }
  // نبدأ بتاريخ أسعار ممتلئ (خط مستوٍ) حتى لا يظهر رسم الاتجاه فارغاً في أول فتح للسوق
  for (const t of TOWNS) for (const g of GOOD_IDS) { const p = priceOf(t.id, g); S.market[t.id][g].hist = Array.from({ length: 18 }, () => p); }
}
export function evMul(town: TownId, g: GoodId) {
  let m = 1;
  for (const e of S.events) if (e.town === town) for (const x of e.goods) if (x.g === g) m *= x.m;
  return m;
}
export function typeMul(town: TownId, g: GoodId) {
  const t = TOWN_BY_ID[town];
  return t.produces.includes(g) ? 0.7 : t.wants.includes(g) ? 1.35 : 1;
}
export function priceOf(town: TownId, g: GoodId) {
  const m = S.market[town]?.[g];
  if (!m) return GOODS[g].base;
  const stockF = 1.15 - 0.25 * Math.min(1, m.stock / 20);
  return Math.max(2, Math.round(GOODS[g].base * typeMul(town, g) * m.dyn * evMul(town, g) * stockF));
}
/** الطقس يحرّك الطلب: المطر يرفع القمح، الثلج يرفع الحطب والفراء ويقطع الجبل، الضباب يرفع الأعشاب */
export const WEATHER_PULL: Record<string, Partial<Record<GoodId, number>>> = {
  rain: { wheat: 0.1, wood: 0.05 },
  snow: { wood: 0.14, fur: 0.16, wheat: 0.08 },
  fog: { herb: 0.12, fish: 0.06 },
  clear: { wheat: -0.02 },
};
export function weatherPull(g: GoodId) { return (WEATHER_PULL[S.weather] || {})[g] || 0; }

export function buyPrice(town: TownId, g: GoodId) {
  const discount = Math.min(0.16, S.rep * 0.0003 + townRepOf(town) * 0.0013);
  return Math.max(2, Math.round(priceOf(town, g) * (1 - discount)));
}
export function sellPrice(town: TownId, g: GoodId) {
  const bonus = S.hours < S.buffs.sellUntil ? S.buffs.sell : 0;
  const loyalty = Math.min(0.14, S.rep * 0.0003 + townRepOf(town) * 0.0011);
  return Math.max(1, Math.round(priceOf(town, g) * 0.86 * (1 + bonus) * (1 + loyalty) * (1 + weatherPull(g))));
}
export function noteSeen(town: TownId) {
  S.seen[town] = S.seen[town] || {};
  for (const g of GOOD_IDS) S.seen[town][g] = { p: buyPrice(town, g), day: day() };
}
/** يسجّل صفقة في سجل المدينة (آخر 5) ويحدّث الإحصاءات العميقة */
export function logTrade(town: TownId, g: GoodId, qty: number, price: number, dir: 'buy' | 'sell', profit = 0) {
  const list = (S.recent[town] ||= []);
  list.unshift({ g, qty, price, dir, day: day() });
  if (list.length > 5) list.length = 5;
  if (dir === 'sell') {
    S.stats.goodProfit[g] = (S.stats.goodProfit[g] || 0) + profit;
    if (profit > S.stats.bestTrade) { S.stats.bestTrade = profit; S.stats.bestGood = g; }
  }
}
/** عدد الكيلومترات المقطوعة على كل طريق (لخريطة الحرارة) */
export function logRoad(a: TownId, b: TownId, km: number) {
  const k = [a, b].sort().join('|');
  S.stats.roads[k] = (S.stats.roads[k] || 0) + km;
}

export function marketBuy(town: TownId, g: GoodId) {
  const m = S.market[town][g]; m.stock = Math.max(0, m.stock - 1); m.dyn = Math.min(1.6, m.dyn * 1.025);
}
export function marketSell(town: TownId, g: GoodId) {
  const m = S.market[town][g]; m.stock = Math.min(40, m.stock + 1); m.dyn = Math.max(0.55, m.dyn * 0.965);
}

let econAcc = 0, histAcc = 0, prodAcc = 0;
export function tickEconomy(dt: number) {
  S.hours += dt * HOURS_PER_SEC;
  econAcc += dt; histAcc += dt; prodAcc += dt;
  if (econAcc >= 4) {
    const d = econAcc; econAcc = 0;
    for (const t of TOWNS) for (const g of GOOD_IDS) {
      const m = S.market[t.id][g];
      m.dyn += (1 - m.dyn) * 0.04 + (Math.random() - 0.5) * 0.045;
      m.dyn = Math.min(1.5, Math.max(0.65, m.dyn));
      const prod = t.produces.includes(g), want = t.wants.includes(g);
      const target = prod ? 14 : want ? 3 : 6;
      const ev = evMul(t.id, g);
      const regen = prod ? 14 : want ? 70 : 40;
      if (m.stock < target && Math.random() < d / regen * (ev > 1.3 ? 0.4 : 1)) m.stock++;
      else if (m.stock > target && Math.random() < d / 40) m.stock--;
    }
  }
  if (histAcc >= 30) {
    histAcc = 0;
    for (const t of TOWNS) for (const g of GOOD_IDS) { const h = S.market[t.id][g].hist; h.push(priceOf(t.id, g)); if (h.length > 18) h.shift(); }
  }
  const before = S.events.length;
  S.events = S.events.filter((e) => { if (e.until < S.hours) { pushNews(`انتهى: ${e.title} في ${TOWN_BY_ID[e.town].name}.`); return false; } return true; });
  if (S.events.length !== before) emit();
  if (S.hours >= S.nextEventAt) spawnMarketEvent();
  if (day() !== S.lastBoardDay) refreshBoards();
  const exp = S.active.filter((c) => c.deadline < S.hours);
  if (exp.length) {
    S.active = S.active.filter((c) => c.deadline >= S.hours);
    for (const c of exp) {
      S.rep = Math.max(0, S.rep - 4); addTownRep(c.to, -6); addTownRep(c.from, -2);
      toast(`انتهت مهلة عقد ${GOODS[c.good].name} إلى ${TOWN_BY_ID[c.to].name}. سمعتك هناك تضررت.`, 'bad');
    }
  }
  if (prodAcc >= 1) {
    const d = prodAcc; prodAcc = 0;
    tickPerish(d * HOURS_PER_SEC);
    tickRival();
    tickClosures();
    tickDebt();
    tickRoutes();
    for (const id of Object.keys(S.branches) as TownId[]) {
      const b = S.branches[id]!;
      if (b.stock >= BRANCH_STORE[b.level]) { b.timer = 0; continue; }
      b.timer += d;
      if (b.timer >= BRANCH_TIME[b.level]) { b.timer = 0; b.stock++; S.engine?.onBranchProduced?.(id); }
    }
  }
}

// ------------------------------------------------------------ الدَّين والفائدة
/** فائدة يومية على الدَّين، ومهلة سداد، وإن تأخّرت تُحجز العربة والحصان */
export function tickDebt() {
  if (!S.debt) S.debt = { due: 0, rate: 0.05, lastDay: day(), missed: 0, principal: 0 };
  const d0 = day();
  if (d0 !== S.debt.lastDay) {
    S.debt.lastDay = d0;
    if (S.loan > 0) {
      const before = Math.round(S.loan);
      // سقف للفائدة: لا تتجاوز 1.6× أصل القرض، حتى لا يتحوّل القرض إلى فخ لا خلاص منه
      const cap = Math.max(Math.round(S.debt.principal * 1.6), Math.round(S.loan));
      S.loan = Math.min(cap, Math.round(S.loan * (1 + S.debt.rate)));
      if (S.loan > before) pushNews(`البنك: فائدة يومية على دَينك — صار ${S.loan} ذهباً (كان ${before}).`);
    }
  }
  if (S.loan > 0 && S.hours > S.debt.due && !S.repossessed) {
    S.repossessed = true; S.debt.missed++;
    for (const t of TOWNS) addTownRep(t.id, -6);
    pushNews('البنك حجز عربتك وحصانك: تأخّرت عن سداد القرض. سدّد لتعود.');
    toast('حُجزت عربتك وحصانك! سدّد القرض من البنك لاستعادتهما.', 'bad');
    emit();
  }
}
export function loanDueDays() { return S.loan > 0 ? Math.max(0, (S.debt.due - S.hours) / 24) : 0; }

// ------------------------------------------------------------ مسارات التجارة
export function routeHours(a: TownId, b: TownId) {
  const A = TOWN_BY_ID[a], B = TOWN_BY_ID[b];
  return Math.max(2.5, Math.round((Math.hypot(A.x - B.x, A.z - B.z) / 100) * 10) / 10 + 2);
}
export function routeEstimate(r: { good: GoodId; from: TownId; to: TownId; qty: number }) {
  const buy = buyPrice(r.from, r.good), sell = sellPrice(r.to, r.good);
  const gross = (sell - buy) * r.qty;
  // المتوقع بعد خطر الطريق (18% فقدان 40% من الحمولة) وعمولة الوكيل 8%
  const risk = roadClosed(r.from, r.to) ? 0.45 : 0.18;
  const fee = sell * r.qty * 0.92 * 0.08;
  const expected = Math.round((gross - risk * 0.4 * sell * r.qty) - fee);
  return { buy, sell, margin: gross, expected, hours: routeHours(r.from, r.to) };
}
/** ينفّذ دورة كاملة للمسار: شراء من مدينة، سفر، بيع في الأخرى — بالأسعار الحقيقية والطرق الحقيقية */
export function runRouteOnce(r: TradeRoute) {
  const g = r.good;
  let spent = 0, earned = 0, sold = 0;
  for (let i = 0; i < r.qty; i++) {
    const p = buyPrice(r.from, g);
    if (S.gold < p) break;
    const m = S.market[r.from][g]; if (m.stock <= 0) break;
    S.gold -= p; spent += p; marketBuy(r.from, g);
  }
  const bought = Math.round(spent / Math.max(1, buyPrice(r.from, g)));
  if (!bought) { r.running = false; pushNews(`مسار ${GOODS[g].name}: توقّف — لا ذهب أو لا مخزون في ${TOWN_BY_ID[r.from].name}.`); return null; }
  // الخطر والعمولة: المسار راحة لا ربح خارق — أقل من التجارة بيدك في الساعة
  const risk = roadClosed(r.from, r.to) ? 0.45 : 0.18;
  const lost = Math.random() < risk ? Math.ceil(bought * 0.4) : 0;
  for (let i = 0; i < bought - lost; i++) { const p = sellPrice(r.to, g); earned += p; sold++; marketSell(r.to, g); }
  // عمولة الوكيل الذي يدير الرحلة نيابة عنك
  const fee = Math.round(earned * 0.08);
  earned -= fee;
  S.gold += earned;
  const profit = earned - spent;
  r.runs++; r.profit += profit;
  S.stats.sold += sold; S.stats.bought += bought; S.stats.profit += earned; S.stats.earned += profit;
  S.stats.goodProfit[g] = (S.stats.goodProfit[g] || 0) + profit;
  S.stats.dist += Math.hypot(TOWN_BY_ID[r.from].x - TOWN_BY_ID[r.to].x, TOWN_BY_ID[r.from].z - TOWN_BY_ID[r.to].z);
  S.stats.trips++;
  addTownRep(r.to, 0.5); addTownRep(r.from, 0.2);
  pushNews(`مسار ${GOODS[g].name} ${TOWN_BY_ID[r.from].name} ← ${TOWN_BY_ID[r.to].name}: ${sold} صندوقاً، ربح ${profit >= 0 ? '+' : ''}${profit}${lost ? ` (ضاع ${lost} على الطريق)` : ''} — بعد عمولة الوكيل ${fee}.`);
  return { bought, sold, spent, earned, profit, lost };
}
/** كل مسار يعمل يحتاج وقت سفر كاملاً بين كل دورة وأخرى */
export function tickRoutes() {
  if (!S.routes || !S.routes.length) return;
  for (const r of S.routes) {
    if (!r.running) continue;
    if (S.repossessed) { r.running = false; pushNews('توقّف مسار: العربة محجوزة.'); continue; }
    if (S.hours < r.nextAt) continue;
    r.nextAt = S.hours + routeHours(r.from, r.to);
    runRouteOnce(r);
    emit();
  }
}

export function spawnMarketEvent() {
  const def = MARKET_EVENTS[Math.floor(Math.random() * MARKET_EVENTS.length)];
  const pool = def.towns === 'any' ? TOWNS.map((t) => t.id) : def.towns;
  const town = pool[Math.floor(Math.random() * pool.length)];
  if (S.events.some((e) => e.town === town && e.id === def.id)) { S.nextEventAt = S.hours + 3; return; }
  const ev: ActiveEvent = { id: def.id, title: def.title, text: def.text.replace('{t}', TOWN_BY_ID[town].name), town, goods: def.goods, until: S.hours + 30 + Math.random() * 40, danger: def.danger || 0 };
  S.events.push(ev);
  for (const x of def.goods) {
    const m = S.market[town][x.g];
    if (x.m > 1) m.stock = Math.min(m.stock, 2); else m.stock += 8;
  }
  S.nextEventAt = S.hours + 16 + Math.random() * 20;
  pushNews(`${def.title} — ${ev.text}`);
  toast(`📜 ${def.title}: ${TOWN_BY_ID[town].name}`, 'warn');
}

export function dangerLevel() { return S.events.reduce((a, e) => a + e.danger, 0); }

export function refreshBoards() {
  S.lastBoardDay = day();
  for (const t of TOWNS) {
    const keep = (S.boards[t.id] || []).filter((c) => c.deadline > S.hours + 12).slice(0, 2);
    while (keep.length < 3) {
      const others = TOWNS.filter((x) => x.id !== t.id);
      const to = others[Math.floor(Math.random() * others.length)];
      const pool = Math.random() < 0.6 ? t.produces : GOOD_IDS;
      const good = pool[Math.floor(Math.random() * pool.length)];
      const cap = CART_CAP[S.up.cart];
      const qty = 2 + Math.floor(Math.random() * Math.min(5, Math.max(2, cap / 2)));
      const exclusive = townRepOf(t.id) >= 40 && Math.random() < 0.5;
      const base = qty * GOODS[good].base * (1.2 + Math.random() * 0.45);
      const reward = Math.round((base * (exclusive ? 1.9 : 1)) / 5) * 5;
      keep.push({ id: S.nextContractId++, from: t.id, to: to.id, good, qty, delivered: 0, reward, deadline: S.hours + 24 * (2 + Math.floor(Math.random() * 3)), accepted: false, exclusive });
    }
    S.boards[t.id] = keep;
  }
}

export function netWorth() {
  let w = S.gold - S.loan;
  for (const l of S.cart) w += GOODS[l.good].base * 0.7;
  for (const l of S.carry) w += GOODS[l.good].base * 0.7;
  for (const id of Object.keys(S.branches) as TownId[]) { const b = S.branches[id]!; w += 700 + b.level * 900; }
  w += (S.up.cart + S.up.horse + S.up.str + S.up.bargain) * 150;
  return Math.round(w);
}
export function rankInfo() {
  const w = netWorth(); let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (w >= RANKS[k].at) i = k;
  return { idx: i, title: RANKS[i].title, next: RANKS[i + 1] };
}

// ------------------------------------------------------------ حفظ / تحميل
// المفتاح مشتق من رقم نسخة الحفظ: أي تغيير في شكل الحالة يرفع SAVE_VERSION، والقديم يُقرأ عبر migrateSave
export const SAVE_VERSION = 4;
const SAVE_PREFIX = 'tajer_medieval_save';
const saveKey = (v: number) => `${SAVE_PREFIX}_v${v}`;

/** حقول وقت التشغيل فقط: لا تُحفظ ولا تُقرأ من الحفظ */
const TRANSIENT = new Set<string>([
  'version', 'screen', 'loadProgress', 'panel', 'panelTown', 'dialog', 'toasts', 'prompt',
  'load', 'driving', 'speed', 'nearTown', 'repair', 'hasSave', 'player', 'locationName', 'fade', 'engine', 'pings', 'panelBack',
]);

/** شكل الحفظ مشتق من الحالة نفسها: أي حقل جديد في S يُحفظ تلقائياً إلا إذا كان في TRANSIENT */
export function saveShape() {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(S)) {
    if (TRANSIENT.has(k)) continue;
    out[k] = (S as any)[k];
  }
  out.carry = S.carry.map((l) => ({ good: l.good, cost: l.cost }));
  out.cart = S.cart.map((l) => ({ good: l.good, cost: l.cost }));
  return out;
}

function toLoads(raw: unknown): Load[] {
  if (!Array.isArray(raw)) return [];
  const out: Load[] = [];
  for (const it of raw) {
    const good = typeof it === 'string' ? it : (it as any)?.good;
    if (!good || !(good in GOODS)) continue;
    const cost = typeof (it as any)?.cost === 'number' ? (it as any).cost : GOODS[good as GoodId].base;
    const fresh = typeof (it as any)?.fresh === 'number' ? (it as any).fresh : PERISH_HOURS[good as GoodId];
    const spoil = !!(it as any)?.spoil;
    out.push({ good: good as GoodId, cost, fresh, spoil });
  }
  return out;
}

function allSaveKeys(): string[] {
  const keys: string[] = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(SAVE_PREFIX)) keys.push(k); } } catch { /* */ }
  return keys;
}
const versionOf = (key: string) => { const m = /_v(\d+)$/.exec(key); return m ? Number(m[1]) : 0; };

/** أحدث حفظ مقروء: نسخة اليوم أولاً، وإلا أحدث نسخة أقدم حتى نُرحّلها */
export function findSaveKey(): string | null {
  const keys = allSaveKeys();
  if (!keys.length) return null;
  const cur = saveKey(SAVE_VERSION);
  if (keys.includes(cur)) return cur;
  const older = keys.filter((k) => versionOf(k) < SAVE_VERSION).sort((a, b) => versionOf(b) - versionOf(a));
  return older[0] || null;
}

/** ترحيل حفظ قديم إلى شكل الحالة الحالي — تُضاف خطوة هنا عند كل رفع لـ SAVE_VERSION */
function migrateSave(data: any): { state: Record<string, any>; extra: any } {
  if (data && typeof data === 'object' && data.state) return { state: data.state, extra: data.extra || {} };
  // v2 وما قبله: { core, extra, carry: string[], cart: string[], news }
  const state: Record<string, any> = { ...(data?.core || {}) };
  state.carry = data?.carry || [];
  state.cart = data?.cart || [];
  state.news = data?.news || [];
  state.stats = { ...(state.stats || {}), earned: 0 };
  if (!state.guard) state.guard = { hired: (state.buffs?.guardTrips ?? 0) > 0, lvl: (state.buffs?.guardTrips ?? 0) > 0 ? 1 : 0, xp: 0 };
  return { state, extra: data?.extra || {} };
}

export function newGame() {
  Object.assign(S, freshCore());
  S.carry = []; S.cart = []; S.panel = null; S.dialog = null; S.news = []; S.wheelBroken = false;
  initTownRep(); initMarket(); initRival(); S.closures = []; S.nextClosureAt = S.hours + 30; refreshBoards();
  pushNews('مرحباً أيها التاجر! ابدأ رحلتك من الوادي الأخضر: اشترِ من المنتِج وبِع للمحتاج.');
  noteSeen('greenhollow');
}
export function hasSave() { return !!findSaveKey(); }
export function saveGame(extra: any) {
  try {
    const payload = { version: SAVE_VERSION, savedAt: new Date().toISOString(), state: saveShape(), extra };
    localStorage.setItem(saveKey(SAVE_VERSION), JSON.stringify(payload));
    return true;
  } catch { return false; }
}
export function exportSave(): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: new Date().toISOString(), state: saveShape() });
}
export function importSave(text: string): boolean {
  try { return applySave(JSON.parse(text)) !== null; } catch { return false; }
}
export function loadGame(): any | null {
  try {
    const key = findSaveKey(); if (!key) return null;
    const raw = localStorage.getItem(key); if (!raw) return null;
    return applySave(JSON.parse(raw));
  } catch { return null; }
}
export function applySave(data: any): any | null {
  try {
    const { state, extra } = migrateSave(data);
    const base = freshCore();
    Object.assign(S, base);
    for (const k of Object.keys(state)) {
      const v = state[k];
      if (v === undefined || v === null || TRANSIENT.has(k)) continue;
      if (k === 'up') S.up = { ...base.up, ...v };
      else if (k === 'buffs') S.buffs = { ...base.buffs, ...v };
      else if (k === 'stats') S.stats = { ...base.stats, ...v };
      else (S as any)[k] = v;
    }
    // خانة حفظ قديمة قبل وجود الدليل: صاحبها لاعب خبير، فلا نعيد عليه الافتتاحية
    if (!state.guide) S.guide = { on: false, i: 99, done: true, skipped: false };
    S.carry = toLoads(state.carry); S.cart = toLoads(state.cart);
    S.news = Array.isArray(state.news) ? state.news.filter((n: unknown) => typeof n === 'string') : [];
    S.panel = null; S.dialog = null; S.toasts = []; S.prompt = { e: '', f: '', q: '' };
    if (!S.market || !S.market.greenhollow) initMarket();
    if (!S.townRep || !Object.keys(S.townRep).length) initTownRep();
    if (!Array.isArray(S.closures)) S.closures = [];
    if (!S.guard) S.guard = { hired: false, lvl: 0, xp: 0 };
    if (!S.boards || !Object.keys(S.boards).length) refreshBoards();
    if (!S.recent || typeof S.recent !== 'object') S.recent = {};
    if (!S.mission || typeof S.mission !== 'object') S.mission = { i: 0, done: [], claimed: [] };
    if (!Array.isArray(S.mission.done)) S.mission.done = [];
    if (!Array.isArray(S.mission.claimed)) S.mission.claimed = [];
    if (typeof S.stats.roads !== 'object' || !S.stats.roads) S.stats.roads = {};
    if (typeof S.stats.goodProfit !== 'object' || !S.stats.goodProfit) S.stats.goodProfit = {};
    return extra || {};
  } catch { return null; }
}
// ------------------------------------------------------------ العالم الحي
// سمعة كل مدينة على حدة: خصومات، أسعار بيع أفضل، وعقود حصرية
export function initTownRep() { S.townRep = {}; for (const t of TOWNS) S.townRep[t.id] = 10; }
export const townRepOf = (t: TownId) => S.townRep[t] ?? 10;
export function addTownRep(t: TownId, n: number) { S.townRep[t] = Math.max(0, Math.min(100, townRepOf(t) + n)); }
export function townRepName(v: number) {
  return v >= 80 ? 'موثوق' : v >= 55 ? 'معروف' : v >= 30 ? 'مألوف' : v >= 15 ? 'غريب' : 'مشبوه';
}

// ---------------- الفساد
export function makeLoad(good: GoodId, cost: number): Load {
  const hours = PERISH_HOURS[good];
  return hours ? { good, cost, fresh: hours } : { good, cost };
}
export function freshnessText(it: Load) {
  if (it.fresh === undefined) return '';
  if (it.spoil) return 'فاسد';
  return `${Math.max(0, Math.ceil(it.fresh))} س`;
}
export function tickPerish(dHours: number) {
  const spoiled: Partial<Record<GoodId, number>> = {};
  let any = false;
  for (const list of [S.carry, S.cart]) for (const it of list) {
    if (it.fresh === undefined || it.spoil) continue;
    it.fresh -= dHours; any = true;
    if (it.fresh <= 0) { it.fresh = 0; it.spoil = true; spoiled[it.good] = (spoiled[it.good] || 0) + 1; }
  }
  const names = Object.keys(spoiled) as GoodId[];
  if (names.length) {
    toast(`فسدت بضاعة: ${names.map((g) => `${GOODS[g].name} ×${spoiled[g]}`).join('، ')} — لن تُباع إلا بثمن بخس.`, 'bad');
    emit();
  } else if (any && Math.random() < 0.02) emit(); // تحديث خفيف لأشرطة الطزاجة
}
export const spoilPriceOf = (price: number) => Math.max(1, Math.round(price * SPOIL_PRICE));

// ---------------- المنافس
export const HOUR_SECONDS = DAY_SECONDS / 24;
const RIVAL_SPEED = 12.5; // م/ث — أبطأ من حصان اللاعب المطوّر، وأسرع من العربة الأساسية
export function initRival() {
  S.rival = { name: 'قافلة ابن راشد', at: 'dunereach', to: null, arriveAt: S.hours + 3, cargo: [], gold: 900, log: ['بدأت رحلتها من واحة الرمال'] };
}
export function rivalTravelHours(a: TownId, b: TownId) {
  const A = TOWN_BY_ID[a], B = TOWN_BY_ID[b];
  return Math.max(1.1, Math.hypot(A.x - B.x, A.z - B.z) / RIVAL_SPEED / HOUR_SECONDS);
}
export function rivalProgress(r: Rival) {
  if (!r.to) return 1;
  const total = rivalTravelHours(r.at, r.to);
  return Math.max(0, Math.min(1, 1 - (r.arriveAt - S.hours) / total));
}
function rivalArrive() {
  const r = S.rival!; const town = r.to ?? r.at; r.at = town; r.to = null;
  // تبيع ما معها بنفس دوال السوق، فتنزل الأسعار فعلياً
  let sold = 0, earned = 0;
  for (const c of r.cargo) {
    for (let i = 0; i < c.qty; i++) { const p = Math.max(1, Math.round(priceOf(town, c.g) * 0.86)); marketSell(town, c.g); r.gold += p; earned += p; sold++; }
  }
  if (sold) {
    r.log.unshift(`باعت ${sold} صندوقاً في ${TOWN_BY_ID[town].name} بـ ${earned} ذهب`);
    pushNews(`${r.name}: باعت ${sold} صندوقاً في ${TOWN_BY_ID[town].name} — السعر هناك تحرّك.`);
  }
  r.cargo = [];
  // تشتري ما له أعلى هامش متوقع في مدينة أخرى — لا مجرد الأرخص — فتضغط سعره صعوداً
  const scored = GOOD_IDS.map((g) => {
    const buy = priceOf(town, g);
    let bestSell = 0;
    for (const t of TOWNS) if (t.id !== town) bestSell = Math.max(bestSell, Math.round(priceOf(t.id, g) * 0.86));
    return { g, buy, margin: bestSell - buy };
  }).filter((x) => x.margin > 2).sort((a, b) => b.margin - a.margin).slice(0, 2);
  let budget = Math.min(r.gold, 380);
  for (const c of scored) {
    const stock = S.market[town][c.g].stock;
    const qty = Math.max(0, Math.min(4, stock, Math.floor(budget / Math.max(1, c.buy))));
    for (let i = 0; i < qty; i++) { marketBuy(town, c.g); r.gold -= c.buy; budget -= c.buy; }
    if (qty) { r.cargo.push({ g: c.g, qty }); r.log.unshift(`اشترت ${qty} ${GOODS[c.g].name} من ${TOWN_BY_ID[town].name} (هامش ${c.margin})`); }
  }
  // تختار الوجهة بأعلى ربح في الساعة، لا بأعلى سعر فقط
  let best: { to: TownId; score: number } | null = null;
  for (const t of TOWNS) {
    if (t.id === town) continue;
    let margin = 0;
    for (const c of r.cargo) margin += Math.max(0, Math.round(priceOf(t.id, c.g) * 0.86) - priceOf(town, c.g)) * c.qty;
    const hours = rivalTravelHours(town, t.id);
    const score = (margin + 20) / hours;
    if (!best || score > best.score) best = { to: t.id, score };
  }
  r.to = best ? best.to : null;
  // تنافس على العقود: قد تخطف عقداً من لوحة المدينة التي وصلتها
  rivalGrabContract(town);
  r.arriveAt = S.hours + (r.to ? rivalTravelHours(town, r.to) : 4);
  r.log = r.log.slice(0, 6);
  emit();
}
/** التاجر المنافس يخطف عقداً من لوحة المدينة التي وصلها — نفس العقود التي تراها أنت */
export function rivalGrabContract(town: TownId) {
  const board = S.boards[town]; if (!board || !board.length) return null;
  if (Math.random() > 0.55) return null;
  board.sort((a, b) => b.reward - a.reward);
  const c = board.shift()!;
  S.rivalWins++;
  S.rival!.log.unshift(`خطفت عقد ${GOODS[c.good].name} إلى ${TOWN_BY_ID[c.to].name} من لوحة ${TOWN_BY_ID[town].name}`);
  pushNews(`${S.rival!.name} خطفت عقد ${GOODS[c.good].name} (${c.reward} ذهب) من لوحة ${TOWN_BY_ID[town].name} — بادر قبلها.`);
  return c;
  // تنافس على العقود: تأخذ عقداً من لوحة المدينة التي وصلتها
}

export function tickRival() {
  if (!S.rival) initRival();
  const r = S.rival!;
  if (S.hours < r.arriveAt) return;
  rivalArrive();
}

// ---------------- إغلاق الطرق
export function roadClosed(a: TownId, b: TownId) {
  return S.closures.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a)) || null;
}
const CLOSURE_REASONS = ['انجراف التربة بعد المطر', 'سقوط أشجار على الطريق', 'قطّاع طرق يفرضون إتاوة', 'جسر خشبي انهار', 'قافلة غرقت في الوحل'];
/** الثلج يقطع طريق الجبل فوراً — الطقس يقود الإغلاق */
function snowClosure() {
  if (S.weather !== 'snow') return;
  const road = ROADS.find(([a, b]) => (a === 'ironhold' || b === 'ironhold') && !roadClosed(a, b));
  if (!road) return;
  S.closures.push({ a: road[0], b: road[1], until: S.hours + 18, reason: 'ثلج كثيف على الممر الجبلي' });
  pushNews(`الثلج أغلق طريق ${TOWN_BY_ID[road[0]].name} — ${TOWN_BY_ID[road[1]].name}.`);
  toast('الثلج أغلق الممر الجبلي — خذ الطريق الأطول', 'warn');
  emit();
}
export function tickClosures() {
  snowClosure();
  const before = S.closures.length;
  S.closures = S.closures.filter((c) => c.until > S.hours);
  if (S.closures.length !== before) emit();
  if (S.hours < S.nextClosureAt) return;
  S.nextClosureAt = S.hours + 34 + Math.random() * 26;
  if (S.closures.length >= 2) return;
  const opts = ROADS.filter(([a, b]) => !roadClosed(a, b));
  if (!opts.length) return;
  const road = opts[Math.floor(Math.random() * opts.length)];
  const reason = CLOSURE_REASONS[Math.floor(Math.random() * CLOSURE_REASONS.length)];
  S.closures.push({ a: road[0], b: road[1], until: S.hours + 26 + Math.random() * 18, reason });
  pushNews(`أُغلق طريق ${TOWN_BY_ID[road[0]].name} — ${TOWN_BY_ID[road[1]].name}: ${reason}.`);
  toast(`طريق ${TOWN_BY_ID[road[0]].name} — ${TOWN_BY_ID[road[1]].name} مقفل: ${reason}`, 'warn');
  emit();
}
export function closureText(c: RoadClosure) {
  const left = Math.max(0, c.until - S.hours);
  return `${TOWN_BY_ID[c.a].name} — ${TOWN_BY_ID[c.b].name} · ${c.reason} · ${Math.ceil(left / 24 * 10) / 10} يوم`;
}

// ---------------- الحارس الدائم
export function guardXp(n: number) {
  if (!S.guard.hired) return;
  S.guard.xp += n;
  while (S.guard.lvl < 4 && S.guard.xp >= GUARD_XP[S.guard.lvl + 1]) { S.guard.lvl++; toast(`حارسك ترقّى إلى المستوى ${S.guard.lvl + 1}!`, 'good'); }
  emit();
}

export function fastForward(toHour: number) {
  let guard = 0;
  while (S.hours < toHour && guard++ < 400) tickEconomy(Math.min(4, (toHour - S.hours) / HOURS_PER_SEC + 0.01));
}
export function resetSave() { for (const k of allSaveKeys()) { try { localStorage.removeItem(k); } catch { /* */ } } }
