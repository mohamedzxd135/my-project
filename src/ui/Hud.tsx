import { useEffect, useRef, useState } from 'react';
import { useGame, S, clockText, day, rankInfo, netWorth, emit, hasSave, townRepOf } from '../game/state';
import { GOODS, TOWNS, TOWN_BY_ID, CART_CAP, STR_CARRY, WIN_WORTH, WORLD } from '../game/data';
import { ROAD_PATHS } from '../game/world';
import { Input } from '../game/input';
import { terrainMap } from './mapdata';
import { fmt } from './atoms';
import { Ico, plain } from './emoji';
import { setMuted } from '../game/audio';
import { useViewport, type Viewport } from './layout';
import { currentMission } from '../game/missions';
import { hudStyle, hudItem, setHudItem, resetHud, HUD_NAMES, type HudId } from './hudLayout';
import type { Game } from '../game/engine';
import { GuideCard, PingLayer } from './Guide';

const eng = () => S.engine as Game;
const WEATHER_ICON: Record<string, string> = { clear: '☀️', cloudy: '⛅', rain: '🌧️', fog: '🌫️', snow: '❄️' };
const WEATHER_NAME: Record<string, string> = { clear: 'صافٍ', cloudy: 'غائم', rain: 'ماطر', fog: 'ضباب', snow: 'ثلج' };

// ============================================================ الشاشات الأولى
export function Loading() {
  const s = useGame();
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6" style={{ background: 'radial-gradient(ellipse at 50% 30%, #2a1c0e, #07090d)' }}>
      <div className="text-7xl"><Ico e="🏰" t="تاجر الممالك" mode="text" /></div>
      <h1 className="title-glow text-5xl font-black text-[#f2c75c] sm:text-6xl">تاجر الممالك</h1>
      <div className="h-3 w-72 overflow-hidden rounded-full border-2 border-[#b8893a] bg-black/50 sm:w-96"><div className="h-full rounded-full bg-gradient-to-l from-[#f2c75c] to-[#c47a1a] transition-all" style={{ width: `${Math.round(s.loadProgress * 100)}%` }} /></div>
      <p className="text-sm font-bold text-[#e8d4a0]">{(s as any).loadMsg || 'جاري تحميل العالم…'}</p>
    </div>
  );
}

export function MainMenu({ onHelp }: { onHelp: () => void }) {
  useGame();
  const v = useViewport();
  const save = hasSave();
  const [muted, setM] = useState(false);
  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3" style={{ background: 'linear-gradient(180deg, rgba(5,8,14,.55) 0%, rgba(5,8,14,.1) 40%, rgba(5,8,14,.75) 100%)', padding: v.gap * 2 }}>
      <div className="text-center">
        <h1 className="title-glow font-black text-[#f2c75c]" style={{ fontSize: v.tiny ? 28 : v.compact ? 34 : 56, lineHeight: 1.1 }}>تاجر الممالك</h1>
        {!v.tiny && <p className="mt-1 font-bold text-[#f6e8c3] drop-shadow" style={{ fontSize: v.compact ? 11 : 16 }}>اشترِ • احمل • سافر • بِع • ابنِ إمبراطوريتك التجارية</p>}
      </div>
      <div className="hud-card pop flex flex-col" style={{ width: 'min(92%, 360px)', gap: v.compact ? 6 : 10, padding: v.compact ? 10 : 16 }}>
        {save && <button className="btn btn-green" style={{ padding: v.compact ? '7px 12px' : '10px 16px', fontSize: v.compact ? 13 : 16 }} onClick={() => eng().startContinue()}>▶ متابعة اللعبة</button>}
        <button className="btn" style={{ padding: v.compact ? '7px 12px' : '10px 16px', fontSize: v.compact ? 13 : 16 }} onClick={() => { if (save && !confirm('سيُحذف التقدّم المحفوظ. هل تريد البدء من جديد؟')) return; eng().startNew(); }}><Ico e="🆕" t="" /> لعبة جديدة</button>
        <button className="btn btn-dark" style={{ padding: v.compact ? '6px 12px' : '8px 16px', fontSize: v.compact ? 12 : 14 }} onClick={onHelp}><Ico e="📖" t="" /> طريقة اللعب والتحكم</button>
        <button className="btn btn-dark" style={{ padding: v.compact ? '6px 12px' : '8px 16px', fontSize: v.compact ? 12 : 14 }} onClick={() => { const m = !muted; setM(m); S.muted = m; setMuted(m); }}>{muted ? plain('🔇 الصوت مغلق') : plain('🔊 الصوت يعمل')}</button>
        {!v.tiny && <p className="text-center font-bold text-[#d8c090]" style={{ fontSize: 11 }}>يدعم لوحة المفاتيح والفأرة والشاشات اللمسية</p>}
      </div>
    </div>
  );
}

// ============================================================ الواجهة أثناء اللعب
function MiniMap({ size }: { size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0; const base = terrainMap();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = ref.current; if (!c) return; const x = c.getContext('2d')!; const W = c.width;
      const k = base.width / (WORLD.half * 2); const R = 190; // نصف قطر العرض بالأمتار
      x.clearRect(0, 0, W, W); x.save(); x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 2, 0, 7); x.clip();
      const px = S.player.x, pz = S.player.z; const sc = W / (R * 2);
      x.translate(W / 2, W / 2); x.rotate(Math.PI + S.player.yaw * 0 ); x.scale(-1, 1); // شمال أعلى
      x.translate(-W / 2, -W / 2); x.setTransform(1, 0, 0, 1, 0, 0);
      x.drawImage(base, (px + WORLD.half) * k - R * k, (pz + WORLD.half) * k - R * k, R * 2 * k, R * 2 * k, 0, 0, W, W);
      const P = (wx: number, wz: number) => [(wx - px) * sc + W / 2, (wz - pz) * sc + W / 2];
      x.font = '700 12px Cairo, sans-serif'; x.textAlign = 'center';
      for (const t of TOWNS) { const [mx, my] = P(t.x, t.z); if (mx < -20 || mx > W + 20 || my < -20 || my > W + 20) continue; x.fillStyle = '#3a1a08'; x.beginPath(); x.arc(mx, my, 7, 0, 7); x.fill(); x.fillStyle = '#f2c75c'; x.beginPath(); x.arc(mx, my, 4.5, 0, 7); x.fill(); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 3; x.strokeText(t.name, mx, my - 11); x.fillText(t.name, mx, my - 11); }
      for (const c2 of S.active) { const t = TOWN_BY_ID[c2.to]; const [mx, my] = P(t.x, t.z); x.fillStyle = '#ff4a3a'; x.beginPath(); x.moveTo(mx, my - 22); x.lineTo(mx - 5, my - 30); x.lineTo(mx + 5, my - 30); x.fill(); }
      const [cx, cy] = P(S.player.cx, S.player.cz); if (!S.driving) { x.fillStyle = '#c47a1a'; x.fillRect(cx - 4, cy - 4, 8, 8); }
      x.translate(W / 2, W / 2); x.rotate(-S.player.yaw + Math.PI); x.fillStyle = '#ff3a2a'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -9); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.fill(); x.stroke();
      x.restore();
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={190} height={190} className="rounded-full border-2 border-[#b8893a] shadow-xl" style={{ background: '#1a2a3a', width: size, height: size }} />;
}


// ============================================================ صندوق واجهة قابل للتحرير
function HudBlock({ id, edit, onPick, children }: { id: HudId; edit: boolean; onPick: (id: HudId) => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  return (
    <div ref={ref} className="hud-block" style={{ ...hudStyle(id), touchAction: edit ? 'none' : undefined }}
      onPointerDown={edit ? (e) => {
        e.stopPropagation(); onPick(id);
        const r = ref.current!.getBoundingClientRect();
        drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* */ }
      } : undefined}
      onPointerMove={edit ? (e) => {
        if (!drag.current) return;
        const el = ref.current!; const it = hudItem(id);
        const w = el.offsetWidth * it.s, h = el.offsetHeight * it.s;
        const x = (e.clientX - drag.current.dx) / Math.max(1, window.innerWidth - w);
        const y = (e.clientY - drag.current.dy) / Math.max(1, window.innerHeight - h);
        setHudItem(id, { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) });
      } : undefined}
      onPointerUp={edit ? () => { drag.current = null; } : undefined}
      onPointerCancel={edit ? () => { drag.current = null; } : undefined}>
      {edit && <div style={{ position: 'absolute', inset: -5, border: '2px dashed #f2c75c', borderRadius: 14, pointerEvents: 'none' }} />}
      {children}
    </div>
  );
}

function HudEditorBar({ sel, onSel, onDone }: { sel: HudId | null; onSel: (i: HudId) => void; onDone: () => void }) {
  const it = sel ? hudItem(sel) : null;
  const ids: HudId[] = ['gold', 'mission', 'mini', 'actions', 'prompt', 'carry', 'joy'];
  return (
    <div className="hud-card" dir="rtl" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 60, margin: '0 auto', maxWidth: 720, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="flex flex-wrap gap-1">
        {ids.map((i) => <button key={i} className={`btn !px-2 !py-0.5 text-[11px] ${sel === i ? 'btn-green' : 'btn-dark'}`} onClick={() => onSel(i)}>{HUD_NAMES[i]}</button>)}
      </div>
      {it && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="text-[#f2c75c]">الحجم</span>
          <button className="btn btn-dark !px-2 !py-0.5" onClick={() => setHudItem(sel!, { s: Math.max(0.6, +(it.s - 0.1).toFixed(2)) })}>−</button>
          <span>{Math.round(it.s * 100)}%</span>
          <button className="btn btn-dark !px-2 !py-0.5" onClick={() => setHudItem(sel!, { s: Math.min(1.8, +(it.s + 0.1).toFixed(2)) })}>+</button>
          <span className="text-[#f2c75c]">الشفافية</span>
          <button className="btn btn-dark !px-2 !py-0.5" onClick={() => setHudItem(sel!, { o: Math.max(0.2, +(it.o - 0.1).toFixed(2)) })}>−</button>
          <span>{Math.round(it.o * 100)}%</span>
          <button className="btn btn-dark !px-2 !py-0.5" onClick={() => setHudItem(sel!, { o: Math.min(1, +(it.o + 0.1).toFixed(2)) })}>+</button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span className="opacity-70">اسحب أي صندوق لمكانه. المواضع تُحفظ على جهازك وتبقى داخل الشاشة مهما تغيّر مقاسها.</span>
        <button className="btn btn-dark !px-2 !py-0.5" onClick={() => resetHud()}>الوضع الافتراضي</button>
        <button className="btn btn-green !px-3 !py-0.5" onClick={onDone}>تم</button>
      </div>
    </div>
  );
}

export function HUD() {
  const s = useGame(); const r = rankInfo(); const nw = netWorth(); const cap = CART_CAP[s.up.cart];
  const e = eng(); const maxCarry = STR_CARRY[s.up.str];
  const kmh = Math.round(s.speed * 3.6);
  const pct = Math.min(100, Math.round((nw / WIN_WORTH) * 100));
  const v = useViewport();
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<HudId | null>(null);
  useEffect(() => { const on = () => { setEdit((x) => !x); setSel('gold'); }; window.addEventListener('hud-edit', on); return () => window.removeEventListener('hud-edit', on); }, []);
  const fs = v.compact ? 10.5 : 12.5;
  const soon = [...s.carry, ...s.cart].filter((it) => it.fresh !== undefined && !it.spoil && it.fresh < 5);
  const worst = soon.length ? soon.reduce((a, b) => ((a.fresh ?? 99) <= (b.fresh ?? 99) ? a : b)) : null;
  const slot = Math.max(20, Math.round(v.btn * 0.62));
  return (
    <div className="hud-layer" style={{ ['--gap' as any]: `${v.gap}px` }}>
      <HudBlock id="gold" edit={edit} onPick={setSel}>
        <div className="hud-card" dir="rtl" style={{ padding: v.compact ? '4px 8px' : '7px 11px', width: Math.round(Math.min(v.w * (v.portrait ? 0.58 : 0.36), 260)) }}>
          <div className="flex items-center gap-2 font-black text-[#f2c75c]" style={{ fontSize: v.compact ? 16 : 21 }}>
            <Ico e="💰" t="ذهب" /> {fmt(s.gold)}
            {s.loan > 0 && <span className="chip bg-red-900 text-[#ffc8c0]">دَين {fmt(s.loan)}</span>}
          </div>
          <div className="font-bold text-[#e8d4a0]" style={{ fontSize: fs }}><Ico e="🎖️" t="الرتبة" /> {r.title} · {fmt(nw)}</div>
          {!v.compact && <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-black/50" title="الهدف: أمير التجار"><div className="h-full bg-gradient-to-l from-[#f2c75c] to-[#c47a1a]" style={{ width: `${pct}%` }} /></div>}
          <div className="flex flex-wrap items-center gap-x-2 font-bold text-[#cfe0f0]" style={{ fontSize: fs }}>
            <span><Ico e="🗓️" t="يوم" /> اليوم {day()}</span>
            <span><Ico e="🕒" t="الساعة" /> {clockText()}</span>
            <span title={WEATHER_NAME[s.weather]}><Ico e={WEATHER_ICON[s.weather]} t={WEATHER_NAME[s.weather]} mode="text" /></span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 font-bold" style={{ fontSize: fs }}>
            <span className="text-[#9ee0a0]"><Ico e="📍" t="المكان" /> {s.locationName}</span>
            <span className="text-[#e8d4a0]"><Ico e="⭐" t="سمعة" /> سمعتك العامة {Math.round(s.rep)}</span>
            {s.nearTown && <span className="text-[#f2c75c]">· هنا {Math.round(townRepOf(s.nearTown))}</span>}
          </div>
        </div>
        {s.active.length > 0 && !v.tiny && (
          <div className="hud-card flex flex-col" dir="rtl" style={{ padding: '4px 8px', gap: 3, maxWidth: 230, fontSize: 10.5 }}>
            <div className="font-black text-[#f2c75c]"><Ico e="📜" t="عقود" /> العقود الجارية ({s.active.length})</div>
            {s.active.slice(0, 3).map((c) => { const left = Math.max(0, c.deadline - s.hours); return (
              <div key={c.id} className="rounded bg-black/30 px-1.5 py-0.5 font-bold"><Ico e={GOODS[c.good].icon} t={GOODS[c.good].name} /> {c.delivered}/{c.qty} {GOODS[c.good].name} ← {TOWN_BY_ID[c.to].name}<span className="opacity-70"> · {c.reward} ذهب · {Math.round(left / 24 * 10) / 10} يوم</span></div>); })}
          </div>
        )}
      </HudBlock>
      {currentMission() && !v.tiny && (
        <HudBlock id="mission" edit={edit} onPick={setSel}>
          <GuideCard width={Math.round(Math.min(v.w * (v.portrait ? 0.58 : 0.36), 260))} />
          <div className="hud-card" dir="rtl" style={{ padding: v.compact ? '3px 8px' : '5px 10px', width: Math.round(Math.min(v.w * (v.portrait ? 0.58 : 0.36), 260)) }}>
            <div className="font-black text-[#f2c75c]" style={{ fontSize: fs }}><Ico e="📜" t="مهمة" /> {currentMission()!.title}</div>
            <div className="font-bold text-[#f6e8c3]" style={{ fontSize: fs - 1 }}>{currentMission()!.desc}</div>
          </div>
        </HudBlock>
      )}
      <HudBlock id="mini" edit={edit} onPick={setSel}>
        <MiniMap size={v.mini} />
        <div className="flex" style={{ gap: Math.max(4, v.gap - 2) }}>
          <button className="hud-card flex items-center justify-center" style={{ width: v.btn, height: v.btn, fontSize: Math.round(v.btn * 0.5), overflow: 'hidden' }} title="الخريطة (M)" onClick={() => e.openPanel('map')}><Ico e="🗺️" t="خريطة" mode="short" /></button>
          <button className="hud-card flex items-center justify-center" style={{ width: v.btn, height: v.btn, fontSize: Math.round(v.btn * 0.5), overflow: 'hidden' }} title="دفتر الأسعار (J)" onClick={() => e.openPanel('ledger')}><Ico e="📒" t="دفتر" mode="short" /></button>
          <button className="hud-card flex items-center justify-center" style={{ width: v.btn, height: v.btn, fontSize: Math.round(v.btn * 0.5), overflow: 'hidden' }} title="مساعدة (H)" onClick={() => e.openPanel('help')}><Ico e="❓" t="مساعدة" mode="short" /></button>
          <button className="hud-card flex items-center justify-center" style={{ width: v.btn, height: v.btn, fontSize: Math.round(v.btn * 0.5), overflow: 'hidden' }} title="قائمة (Esc)" onClick={() => e.openPanel('pause')}><Ico e="⏸️" t="قائمة" mode="short" /></button>
        </div>
      </HudBlock>
        {(s.prompt.e || s.prompt.f) && !s.panel && !s.dialog && (
          <HudBlock id="prompt" edit={edit} onPick={setSel}>
          <div className="flex flex-col items-stretch" style={{ gap: 4, width: Math.round(Math.min(v.w * (v.portrait ? 0.58 : 0.42), 320)) }}>
            {s.prompt.e && <button onClick={() => Input.press('KeyE')} className="hud-card pulse flex items-center gap-2 px-2 py-1 font-black text-white" style={{ fontSize: v.compact ? 11 : 14 }}><kbd className="shrink-0 rounded bg-[#f2c75c] px-1.5 text-[#2a1604]">E</kbd><span className="min-w-0 truncate">{s.prompt.e}</span></button>}
            {s.prompt.f && <button onClick={() => Input.press('KeyF')} className="hud-card flex items-center gap-2 px-2 py-0.5 font-bold text-[#e8d4a0]" style={{ fontSize: v.compact ? 10.5 : 13 }}><kbd className="shrink-0 rounded bg-[#d8c090] px-1.5 text-[#2a1604]">F</kbd><span className="min-w-0 truncate">{s.prompt.f}</span></button>}
          </div>
          </HudBlock>
        )}
        {s.touch && !s.panel && !s.dialog && <HudBlock id="actions" edit={edit} onPick={setSel}><ActionButtons v={v} /></HudBlock>}
        <HudBlock id="carry" edit={edit} onPick={setSel}>
        <div className="hud-card" dir="rtl" style={{ padding: v.compact ? '4px 8px' : '6px 10px', width: Math.round(Math.min(v.w * (v.portrait ? 0.58 : 0.42), 320)) }}>
          <div className="flex items-center gap-1.5 font-black text-[#f2c75c]" style={{ fontSize: fs }}>
            <Ico e="🤲" t="في يديك" /> في يديك ({s.carry.length}/{maxCarry})
            <div className="flex" style={{ gap: 2 }}>{Array.from({ length: maxCarry }).map((_, i) => { const it = s.carry[i]; return <span key={i} className="flex items-center justify-center rounded border border-[#b8893a]/60 bg-black/40" style={{ width: slot, height: slot, fontSize: Math.round(slot * 0.6) }}>{it ? <Ico e={GOODS[it.good].icon} t={GOODS[it.good].name} mode="short" /> : ''}</span>; })}</div>
          </div>
          <div className="flex items-center gap-1.5 font-black text-[#f2c75c]" style={{ fontSize: fs }}>
            <Ico e="🛒" t="العربة" />
            {s.repossessed
              ? <span className="rounded bg-red-900/85 px-1 font-black text-white">محجوزة — سدّد {fmt(s.loan)}</span>
              : <>{`العربة (${s.cart.length}/${cap})`}{s.loan > 0 && <span className="text-[#ffd0a0]" style={{ fontSize: fs - 0.5 }}>· دَين {fmt(s.loan)}</span>}
                <div className="h-1.5 overflow-hidden rounded-full bg-black/50" style={{ width: Math.round(v.btn * 1.6) }}><div className="h-full bg-[#c47a1a]" style={{ width: `${(s.cart.length / cap) * 100}%` }} /></div></>}
          </div>
          {!v.tiny && <div className="flex flex-wrap gap-0.5" style={{ fontSize: fs }}>{s.cart.map((it, i) => <span key={i} title={GOODS[it.good].name}><Ico e={GOODS[it.good].icon} t={GOODS[it.good].name} mode="short" /></span>)}</div>}
          {worst && <div className="font-black text-[#ffd9a0]" style={{ fontSize: fs }}>تفسد قريباً: {GOODS[worst.good].name} {Math.ceil(worst.fresh ?? 0)} ساعة</div>}
          {s.guard.hired && <div className="font-bold text-[#cfe0f0]" style={{ fontSize: fs }}>حارس دائم — مستوى {s.guard.lvl + 1}</div>}
          <div className="flex items-center gap-1.5 font-bold text-[#cfe0f0]" style={{ fontSize: fs }}>
            <Ico e="⚡" t="نشاط" /><div className="h-1.5 overflow-hidden rounded-full bg-black/50" style={{ width: Math.round(v.btn * 1.1) }}><div className="h-full bg-[#7ac45a]" style={{ width: `${s.stamina * 100}%` }} /></div>
            <Ico e="🐴" t="حصان" /><div className="h-1.5 overflow-hidden rounded-full bg-black/50" style={{ width: Math.round(v.btn * 1.1) }}><div className="h-full bg-[#e8a03a]" style={{ width: `${s.horseStamina * 100}%` }} /></div>
          </div>
          {s.driving && <div className="font-black text-white" style={{ fontSize: fs }}><Ico e="🐎" t="سرعة" /> {kmh} كم/س <span className="text-[#e8d4a0]">· وزن {Math.round(s.load)}كغ</span></div>}
          {s.wheelBroken && <div className="rounded bg-red-900/80 px-1.5 py-0.5 font-black text-white" style={{ fontSize: fs }}>العجلة مكسورة! انزل واضغط E للإصلاح</div>}

        </div>
        </HudBlock>
      {s.touch && !s.panel && !s.dialog && <HudBlock id="joy" edit={edit} onPick={setSel}><TouchControls v={v} /></HudBlock>}

      {edit && <HudEditorBar sel={sel} onSel={setSel} onDone={() => setEdit(false)} />}
      {/* الرسائل: طبقة عائمة فوق العالم، بعيدة عن كل الأركان */}
      <div className="hud-toasts" dir="rtl">
        {s.toasts.map((t) => (
          <div key={t.id} className="toast rounded-lg border-2 px-3 py-1 text-center font-black shadow-xl" style={{ maxWidth: '100%', fontSize: v.compact ? 11 : 14, background: t.kind === 'good' ? 'rgba(30,70,24,.92)' : t.kind === 'bad' ? 'rgba(100,24,16,.93)' : t.kind === 'warn' ? 'rgba(110,70,12,.93)' : 'rgba(30,24,16,.9)', borderColor: t.kind === 'good' ? '#7ac45a' : t.kind === 'bad' ? '#e86a5a' : t.kind === 'warn' ? '#f2c75c' : '#b8893a' }}>{plain(t.text)}</div>
        ))}
      </div>
      <PingLayer />
      <div className="pointer-events-none fixed inset-0 z-[35] bg-black transition-opacity duration-1000" style={{ opacity: s.fade }} />
    </div>
  );
}

// ============================================================ الحوار
export function DialogBox() {
  const s = useGame(); const d = s.dialog; const v = useViewport(); if (!d) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center" style={{ padding: v.gap }} dir="rtl">
      <div className="parch pop dlg-panel flex w-full max-w-3xl flex-col" style={{ padding: v.compact ? '6px 10px' : '12px 18px' }}>
        <div className="flex min-h-0 items-start gap-2">
          <div className="flex shrink-0 items-center justify-center rounded-full border-2 border-[#6a4521] bg-[#3a2410]" style={{ width: v.compact ? 34 : 60, height: v.compact ? 34 : 60, fontSize: v.compact ? 17 : 32 }}><Ico e={d.icon || '🗣️'} t={d.speaker} mode="short" /></div>
          <div className="dlg-text min-w-0 flex-1"><div className="font-black text-[#7a2a0c]" style={{ fontSize: v.compact ? 13 : 19 }}>{plain(d.speaker)}</div><p className="font-bold" style={{ fontSize: v.compact ? 12 : 16, lineHeight: 1.5, marginTop: 2 }}>{plain(d.text)}</p></div>
        </div>
        <div className="dlg-choices flex flex-col gap-1.5 sm:flex-row sm:flex-wrap" style={{ marginTop: v.compact ? 6 : 10, paddingBottom: v.compact ? 9 : 11, flexShrink: 0 }}>
          {d.choices.map((c, i) => <button key={i} disabled={c.disabled} className="btn flex-1 text-sm sm:text-base" onClick={c.fn}>{c.label}{c.hint && <span className="mr-2 block text-[11px] font-bold opacity-70 sm:inline">({c.hint})</span>}</button>)}
        </div>
      </div>
    </div>
  );
}

// ============================================================ التحكم باللمس
export function ActionButtons({ v }: { v: Viewport }) {
  const s = useGame();
  const [run, setRun] = useState(false);
  const st = { width: v.btn, height: v.btn, fontSize: Math.round(v.btn * 0.5) };
  return (
    <div className="flex items-center" style={{ gap: Math.max(4, v.gap - 2) }} dir="ltr">
      <button className={`flex items-center justify-center rounded-full border-2 ${run ? 'border-[#7ac45a] bg-[#7ac45a]/60' : 'border-[#b8893a] bg-black/40'}`} style={st}
        title={s.driving ? 'جمّاد العربة' : 'جري'} onPointerDown={() => { const x = !run; setRun(x); Input.run = x; }}>
        {s.driving ? <Ico e="🐎" t="جمّاد" mode="text" /> : <Ico e="🏃" t="جري" mode="text" />}
      </button>
      <button className="flex items-center justify-center rounded-full border-2 border-[#b8893a] bg-black/40" style={st} title="أنزل / ضع الصندوق" onPointerDown={() => Input.press('KeyQ')}><Ico e="⬇️" t="أنزل" mode="short" /></button>
      <button className="flex items-center justify-center rounded-full border-2 border-[#b8893a] bg-black/40 font-black" style={st} title="فرامل"
        onPointerDown={() => Input.keys.add('Space')} onPointerUp={() => Input.keys.delete('Space')} onPointerLeave={() => Input.keys.delete('Space')}><Ico e="🛑" t="فرامل" mode="short" /></button>
    </div>
  );
}

export function TouchControls({ v }: { v: Viewport }) {
  const base = useRef<HTMLDivElement>(null); const knob = useRef<HTMLDivElement>(null); const id = useRef(-1);
  const move = (cx: number, cy: number) => {
    const b = base.current!.getBoundingClientRect(); const ox = b.left + b.width / 2, oy = b.top + b.height / 2; let dx = cx - ox, dy = cy - oy; const R = b.width / 2; const l = Math.hypot(dx, dy); if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    Input.joy.x = dx / R; Input.joy.y = -dy / R; if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = () => { id.current = -1; Input.joy.x = 0; Input.joy.y = 0; if (knob.current) knob.current.style.transform = 'translate(0,0)'; };
  const ks = Math.round(v.joy * 0.44);
  return (
    <div ref={base} className="joy rounded-full border-2 border-[#b8893a]/70 bg-black/30" style={{ width: v.joy, height: v.joy, position: 'relative', touchAction: 'none' }}
      onPointerDown={(e) => { id.current = e.pointerId; move(e.clientX, e.clientY); Input.touch = true; try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* بعض المتصفحات ترفض الالتقاط */ } }}
      onPointerMove={(e) => { if (e.pointerId === id.current) { e.preventDefault(); move(e.clientX, e.clientY); } }} onPointerUp={end} onPointerCancel={end}
      onTouchStart={(e) => { const t = e.changedTouches[0]; if (id.current < 0 && t) { id.current = t.identifier; Input.touch = true; move(t.clientX, t.clientY); } }}
      onTouchMove={(e) => { const t = Array.from(e.changedTouches).find((x) => x.identifier === id.current); if (t) move(t.clientX, t.clientY); }}
      onTouchEnd={end} onTouchCancel={end} onContextMenu={(e) => e.preventDefault()}>
      <div ref={knob} className="pointer-events-none absolute rounded-full border-2 border-[#f2c75c] bg-[#f2c75c]/50" style={{ width: ks, height: ks, left: (v.joy - ks) / 2, top: (v.joy - ks) / 2 }} />
    </div>
  );
}

export function useTouchDetect() {
  useEffect(() => {
    const on = () => { S.touch = true; Input.touch = true; emit(); window.removeEventListener('touchstart', on); };
    window.addEventListener('touchstart', on, { passive: true });
    const pd = (e: PointerEvent) => { if (e.pointerType === 'touch' && !S.touch) { S.touch = true; Input.touch = true; emit(); } };
    window.addEventListener('pointerdown', pd, { passive: true });
    // أجهزة اللمس: مؤشر خشن، أو لمس مدعوم، أو وكيل جوال — أي واحد يكفي
    if (navigator.maxTouchPoints > 0 || 'ontouchstart' in window || window.matchMedia?.('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent)) { S.touch = true; Input.touch = true; }
    return () => { window.removeEventListener('touchstart', on); window.removeEventListener('pointerdown', pd); };
  }, []);
}
void ROAD_PATHS;
