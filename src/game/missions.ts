import { S, netWorth, emit, toast } from './state';

// ============================================================
//  مهام قصصية قصيرة: ست خطوات تفتح ميزات اللعبة تدريجياً
// ============================================================
export interface Mission { id: number; title: string; desc: string; reward: number; unlock?: 'contracts' | 'branches' | 'rival'; check: () => boolean }

const branchCount = () => Object.keys(S.branches).length;
const townsSeen = () => Object.keys(S.seen).length;
const profitSum = () => Object.values(S.stats.goodProfit || {}).reduce((a, b) => a + (b || 0), 0);

export const MISSIONS: Mission[] = [
  { id: 0, title: 'أول خطوة', desc: 'اشترِ 3 صناديق من أي سوق (الزر «اشترِ» في لوحة السوق).', reward: 40, check: () => S.stats.bought >= 3 },
  { id: 1, title: 'بِع بربح', desc: 'بِع صندوقاً بسعر أعلى من تكلفته في مدينة تطلبه.', reward: 60, unlock: 'contracts', check: () => profitSum() > 0 },
  { id: 2, title: 'أول عقد', desc: 'اقبل عقداً من لوحة الإعلانات وسلّمه في مدينته.', reward: 120, unlock: 'branches', check: () => S.stats.contracts >= 1 },
  { id: 3, title: 'جذور في الأرض', desc: 'افتح فرعاً لشركتك في أي مدينة (من مقر النقابة أو من أرض الفرع).', reward: 200, check: () => branchCount() >= 1 },
  { id: 4, title: 'تاجر معروف', desc: 'اجعل ثروتك الصافية 900 ذهب.', reward: 300, check: () => netWorth() >= 900 },
  { id: 5, title: 'الممالك الست', desc: 'زُر المدن الست كلها — افتح سوق كل واحدة.', reward: 500, unlock: 'rival', check: () => townsSeen() >= 6 },
];

export function missionIndex() { return Math.max(0, Math.min(MISSIONS.length - 1, S.mission?.i ?? 0)); }
export function currentMission(): Mission | null { return (S.mission?.i ?? 0) >= MISSIONS.length ? null : MISSIONS[missionIndex()]; }
export function isDone(i: number) { return (S.mission?.done || []).includes(i); }

/** الميزة مفتوحة؟ (الترتيب: عقود ثم فروع ثم منافس) */
export function unlocked(kind: 'contracts' | 'branches' | 'rival'): boolean {
  const done = S.mission?.done || [];
  if (kind === 'contracts') return done.includes(1) || done.length > 1;
  if (kind === 'branches') return done.includes(2) || done.length > 2;
  return done.includes(5) || (S.mission?.i ?? 0) >= 6;
}

let acc = 0;
export function tickMissions(dt: number) {
  acc += dt; if (acc < 1) return; acc = 0;
  const m = currentMission(); if (!m) return;
  if (!m.check()) return;
  S.mission.done.push(m.id);
  S.mission.i = m.id + 1;
  S.gold += m.reward;
  toast(`مهمة مكتملة: ${m.title} — مكافأة ${m.reward} ذهب`, 'good');
  if (m.unlock === 'contracts') toast('فتحت لوحة العقود: اقبل عقوداً وسلّمها للتجار', 'info');
  if (m.unlock === 'branches') toast('فتحت فروع الشركة: اشترِ أرضاً في أي مدينة', 'info');
  if (m.unlock === 'rival') toast('ظهرت القافلة المنافسة على الخريطة والدفتر', 'info');
  emit();
}
