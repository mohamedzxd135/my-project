import { useEffect, useRef, useState, type ReactNode } from 'react';
import { S, emit } from '../game/state';
import { useViewport } from './layout';
import { Ico, plain } from './emoji';

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export function Modal({ title, icon, onClose, children, wide, footer }: { title: string; icon?: string; onClose?: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const v = useViewport();
  const pad = v.compact ? '6px 10px' : '8px 16px';
  const bodyRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const check = () => { const el = bodyRef.current; if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4); };
  useEffect(() => {
    check();
    const el = bodyRef.current; if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener('resize', check);
    return () => { ro?.disconnect(); window.removeEventListener('resize', check); };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center" style={{ background: 'radial-gradient(ellipse at center, rgba(10,6,2,.35), rgba(10,6,2,.78))', padding: `max(${v.gap}px, env(safe-area-inset-top))` }} onMouseDown={(e) => e.stopPropagation()}>
      <div className={`parch pop panel flex w-full flex-col ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#8a5a2a]/50" style={{ padding: pad }}>
          <h2 className="flex min-w-0 items-center gap-1.5 font-black" style={{ fontSize: v.compact ? 14 : 20, lineHeight: 1.25 }}>
            <span style={{ fontSize: v.compact ? 16 : 26 }}><Ico e={icon || ''} t={title} /></span>
            <span className="line-clamp-2">{title}</span></h2>
          <div className="flex shrink-0 items-center gap-1.5 font-black" style={{ fontSize: v.compact ? 11 : 14 }}>
            <span className="chip" style={{ background: '#3a2410', color: '#f2c75c', fontSize: v.compact ? 11 : 14, padding: v.compact ? '1px 8px' : '3px 12px' }}><Ico e="💰" t="ذهب" /> {fmt(S.gold)}</span>
            {S.screen === 'play' && S.panel && S.panel !== 'help' && (
              <button className="btn btn-dark" title="شرح كل الأنظمة" style={{ padding: v.compact ? '0 7px' : '2px 9px' }}
                onClick={() => { S.panelBack = S.panel; S.panel = 'help'; emit(); }}>؟</button>
            )}
            {onClose && <button className="btn btn-red" style={{ padding: v.compact ? '0 8px' : '2px 10px' }} onClick={onClose}>✕</button>}
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} onScroll={check} className="panel-body scroll" style={{ padding: v.compact ? '6px 8px' : '10px 16px', touchAction: 'pan-y' }}>{children}</div>
          {more && <div className="panel-fade" aria-hidden />}
        </div>
        {footer && <div className="border-t-2 border-[#8a5a2a]/40 font-bold opacity-80" style={{ padding: v.compact ? '3px 8px' : '6px 14px', fontSize: v.compact ? 10 : 13 }}>{typeof footer === 'string' ? plain(footer) : footer}</div>}
      </div>
    </div>
  );
}
export function Spark({ data, color = '#7a3a1a', w = 60, h = 20 }: { data: number[]; color?: string; w?: number; h?: number }) {
  if (!data.length) return <span />;
  // خط مستوٍ عند البداية (قبل تحرّك الأسعار) يُرسم في المنتصف بدل أن يختفي أو يقفز
  const arr = data.length === 1 ? [data[0], data[0]] : data;
  const mn = Math.min(...arr), mx = Math.max(...arr), flat = mx - mn < 0.5;
  const y = (v: number) => (flat ? h / 2 : h - 2 - ((v - mn) / Math.max(1, mx - mn)) * (h - 4));
  const pts = arr.map((v, i) => `${(i / (arr.length - 1)) * w},${y(v)}`).join(' ');
  return <svg width={w} height={h}><polyline fill="none" stroke={color} strokeWidth="2" points={pts} strokeLinejoin="round" /><circle cx={w} cy={y(arr[arr.length - 1])} r="2.6" fill={color} /></svg>;
}
export function closePanel() { S.panel = null; emit(); }
