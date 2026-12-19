import { useEffect, useState } from 'react';

/**
 * مقياس واحد لكل الواجهة: يُقرأ من أصغر بُعد للشاشة، فتصغر الأزرار والهوامش
 * على الشاشات القصيرة وتكبر على الكبيرة، وتبقى بنفس النِسب في كل الأجهزة.
 */
export interface Viewport {
  w: number; h: number;
  gap: number; btn: number; mini: number; joy: number;
  compact: boolean; tiny: boolean; wide: boolean; portrait: boolean;
}

function measure(): Viewport {
  const w = Math.max(240, Math.round(window.innerWidth || 240));
  const h = Math.max(240, Math.round(window.innerHeight || 240));
  const m = Math.min(w, h);
  return {
    w, h,
    gap: Math.round(Math.min(12, Math.max(5, m * 0.018))),
    btn: Math.round(Math.min(52, Math.max(38, m * 0.085))),
    mini: Math.round(Math.min(116, Math.max(66, m * 0.18))),
    joy: Math.round(Math.min(124, Math.max(72, m * 0.19))),
    compact: h < 640 || w / h > 2.05,
    tiny: h < 500,
    wide: w > h * 1.35,
    portrait: h >= w,
  };
}

export function useViewport(): Viewport {
  const [v, setV] = useState<Viewport>(measure);
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setV(measure())); };
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    const vv = (window as any).visualViewport;
    if (vv) vv.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
      if (vv) vv.removeEventListener('resize', on);
    };
  }, []);
  return v;
}
