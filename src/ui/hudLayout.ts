import { useEffect, useState } from 'react';

// ============================================================
//  تخطيط الواجهة: كل صندوق له موضع (0..1) وحجم وشفافية
//  الموضع نسبة من *الفراغ* حول الصندوق، فيبقى داخل الشاشة مهما تغيّر مقاسها
// ============================================================
export type HudId = 'gold' | 'mission' | 'mini' | 'actions' | 'prompt' | 'carry' | 'joy';
export interface HudItem { x: number; y: number; s: number; o: number }
export type HudLayout = Partial<Record<HudId, HudItem>>;

const KEY = 'tajer.hud.v2';

export const HUD_NAMES: Record<HudId, string> = {
  gold: 'بطاقة الذهب', mission: 'المهمة', mini: 'الخريطة والأزرار', actions: 'أزرار الحركة', prompt: 'زر التفاعل', carry: 'الحمولة', joy: 'عصا التحكم',
};
/** مواضع البداية: 0 = أقصى اليسار/الأعلى، 1 = أقصى اليمين/الأسفل */
export const HUD_DEFAULTS: Record<HudId, HudItem> = {
  gold: { x: 0, y: 0, s: 1, o: 1 },
  mission: { x: 0, y: 0.24, s: 1, o: 1 },
  mini: { x: 1, y: 0, s: 1, o: 1 },
  actions: { x: 1, y: 0.6, s: 1, o: 1 },
  prompt: { x: 0.5, y: 0.72, s: 1, o: 1 },
  carry: { x: 1, y: 1, s: 1, o: 1 },
  joy: { x: 0, y: 1, s: 1, o: 1 },
};

function read(): HudLayout {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* */ }
  return {};
}
let cur: HudLayout = read();
const subs = new Set<() => void>();
function persist() { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* */ } }

export function useHudLayout(): HudLayout {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return cur;
}
export function hudItem(id: HudId): HudItem { return { ...HUD_DEFAULTS[id], ...(cur[id] || {}) }; }
export function setHudItem(id: HudId, patch: Partial<HudItem>) {
  cur = { ...cur, [id]: { ...hudItem(id), ...patch } };
  persist(); subs.forEach((f) => f());
}
export function resetHud() { cur = {}; persist(); subs.forEach((f) => f()); }
export function isCustomHud() { return Object.keys(cur).length > 0; }

/** ستايل مطلق يحافظ على الصندوق داخل الشاشة:
 *  left = x من العرض، ثم إزاحة -x من عرض الصندوق نفسه ⇒ عند x=1 يلتصق بالحافة اليمنى تماماً،
 *  وعند x=0 باليسرى، وفي المنتصف يتوسّط. مع هامش أمان 4 بكسل وحدّ أعلى للمقاس. */
export const SAFE = 4;
export function hudStyle(id: HudId): React.CSSProperties {
  const it = hudItem(id);
  const x = Math.max(0, Math.min(1, it.x)), y = Math.max(0, Math.min(1, it.y));
  const s = Math.max(0.6, Math.min(1.8, it.s));
  return {
    position: 'fixed',
    left: `calc(${x} * (var(--vw, 100vw) - ${SAFE * 2}px) + ${SAFE}px)`,
    top: `calc(${y} * (var(--vh, 100vh) - ${SAFE * 2}px) + ${SAFE}px)`,
    transform: `scale(${s}) translate(calc(${-x} * 100%), calc(${-y} * 100%))`,
    transformOrigin: 'top left',
    opacity: Math.max(0.15, Math.min(1, it.o)),
    width: 'max-content',
    maxWidth: `calc(var(--vw, 100vw) - ${SAFE * 2}px)`,
    maxHeight: `calc(var(--vh, 100vh) - ${SAFE * 2}px)`,
    zIndex: 20,
  };
}
