import { S, emit } from './state';
import { GOODS, TOWN_BY_ID } from './data';

// ============================================================
//  دليل البداية + نظام المؤشرات (ping)
//  الدليل يمشي اللاعب خطوة بخطوة في أول اللعبة ثم يقف وحده.
//  المؤشرات تعمل بعده: أي هدف ترسله اللعبة إليه يظهر عليه سهم ومسافة حيّة.
// ============================================================

export interface Ping { id: string; label: string; icon: string; x: number; z: number; r: number }

export interface GuideStep {
  key: string;
  title: string;
  hint: string;
  /** شريط الشيفرونات على الأرض (أول الافتتاحية فقط) */
  strip: boolean;
  /** نصف قطر الوصول: يُعدّ اللاعب واصلاً داخله */
  radius: number;
  target: (g: any) => { x: number; z: number } | null;
  done: (g: any) => boolean;
}

const near = (g: any, p: { x: number; z: number } | null | undefined, r: number) => !!p && Math.hypot(g.pl.x - p.x, g.pl.z - p.z) <= r;

export const GUIDE: GuideStep[] = [
  {
    key: 'market', title: 'اذهب إلى السوق', hint: 'الكشك ذو المظلة الحمراء في ساحة الوادي الأخضر — التاجر واقف خلفه',
    strip: true, radius: 8,
    target: (g) => g.towns.greenhollow.counter,
    done: (g) => near(g, g.towns.greenhollow.counter, 9) || S.stats.bought >= 1 || (S.panel === 'trade' && S.panelTown === 'greenhollow'),
  },
  {
    key: 'buy', title: 'اشترِ صندوقين من القمح', hint: 'قف عند التاجر واضغط E، ثم «اشترِ» في تبويب الشراء',
    strip: true, radius: 8,
    target: (g) => g.towns.greenhollow.counter,
    done: () => S.stats.bought >= 2,
  },
  {
    key: 'load', title: 'حمّل الصناديق في العربة', hint: 'قف عند العربة واضغط E لوضع الصندوق — هكذا تسافر أسرع',
    strip: false, radius: 5,
    target: (g) => ({ x: g.v.cart.group.position.x, z: g.v.cart.group.position.z }),
    done: () => S.cart.length >= 1,
  },
  {
    key: 'travel', title: 'سافر إلى حصن الحديد', hint: 'اركب العربة (E) واتبع المؤشر — حصن الحديد يشتري القمح بغلاء',
    strip: false, radius: 30,
    target: (g) => g.towns.ironhold.well,
    done: (g) => near(g, g.towns.ironhold.well, 34),
  },
  {
    key: 'sell', title: 'بِع القمح في حصن الحديد', hint: 'افتح سوق المدينة ثم تبويب «بِع»',
    strip: false, radius: 9,
    target: (g) => g.towns.ironhold.counter,
    done: () => S.stats.sold >= 1,
  },
  {
    key: 'contract', title: 'اقبل أول عقد', hint: 'لوحة الإعلانات الخشبية في الساحة — العقد يدفع أكثر من السوق',
    strip: false, radius: 7,
    target: (g) => g.towns.ironhold.board,
    done: () => S.active.length >= 1 || S.stats.contracts >= 1,
  },
];

export function guideStep(): GuideStep | null {
  if (!S.guide || !S.guide.on) return null;
  return GUIDE[S.guide.i] ?? null;
}

export function guideTarget(g: any): { x: number; z: number } | null {
  const st = guideStep();
  return st ? st.target(g) : null;
}

/** تقدّم الدليل: يتخطّى أي خطوة شرطها تحقّق أصلاً (لأن اللاعب سبقنا)، ويقف وحده في النهاية */
export function tickGuide(g: any) {
  if (!S.guide || !S.guide.on) return;
  for (let guard = 0; guard < GUIDE.length + 2; guard++) {
    const st = GUIDE[S.guide.i];
    if (!st) { S.guide.on = false; emit(); return; }
    if (!st.done(g)) {
      // اللاعب سبق الدليل (اشترى قبل أن يزور السوق، أو سافر مباشرة): نتقدّم لأبعد خطوة تحقّق شرطها
      let jump = -1;
      for (let j = S.guide.i + 1; j < GUIDE.length; j++) if (GUIDE[j].done(g)) jump = j;
      if (jump < 0) return;
      S.guide.i = jump + 1;
    } else S.guide.i++;
    if (S.guide.i >= GUIDE.length) { S.guide.on = false; S.guide.done = true; emit(); return; }
    emit();
  }
}

export function skipGuide() {
  S.guide.on = false; S.guide.skipped = true; emit();
}

// ------------------------------------------------------------ المؤشرات
let lastKey = '';

export function refreshPings(g: any) {
  const out: Ping[] = [];
  const st = guideStep();
  if (st) {
    const t = st.target(g);
    if (t) out.push({ id: 'guide', label: st.title, icon: '🧭', x: t.x, z: t.z, r: st.radius });
  }
  for (const c of S.active) {
    const rt = g.towns?.[c.to];
    if (!rt) continue;
    const left = c.qty - c.delivered;
    out.push({ id: `c${c.id}`, label: `${left} ${GOODS[c.good].name} → ${TOWN_BY_ID[c.to].name}`, icon: '📜', x: rt.counter.x, z: rt.counter.z, r: 14 });
  }
  // ما وصلتَه يسقط وحده
  const keep = out.filter((p) => Math.hypot(g.pl.x - p.x, g.pl.z - p.z) > p.r * 0.85);
  const key = keep.map((p) => `${p.id}:${Math.round(p.x)}:${Math.round(p.z)}:${p.label}`).join('|');
  if (key !== lastKey) { lastKey = key; S.pings = keep; emit(); }
}

/** يمسح ذاكرة المقارنة (بعد تحميل خانة حفظ أو لعبة جديدة) */
export function resetPingCache() { lastKey = ''; }
