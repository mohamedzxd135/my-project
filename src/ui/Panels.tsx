import { useEffect, useRef, useState } from 'react';
import {
  useGame, S, emit, buyPrice, sellPrice, day, rankInfo, netWorth, clockText, saveGame, resetSave,
  townRepOf, townRepName, freshnessText, spoilPriceOf, roadClosed, rivalProgress, closureText, HOUR_SECONDS, GUARD_COST, GUARD_XP,
  routeEstimate, routeHours, loanDueDays,
} from '../game/state';
import {
  GOODS, GOOD_IDS, TOWNS, TOWN_BY_ID, CART_CAP, CART_COST, HORSE_COST, HORSE_SPD, HORSE_GALLOP, HORSE_STAM, HORSE_NAMES, STR_COST, STR_CARRY, BARGAIN_COST, BARGAIN_P, LICENSE_COST, LANTERN_COST, PERISH_HOURS,
  BRANCH_STORE, BRANCH_TIME, BRANCH_UP_COST, branchCost, WORLD, WIN_WORTH, RECIPES, hasMill, type TownId, type GoodId,
} from '../game/data';
import { Modal, Spark, fmt } from './atoms';
import { settings, saveSettings, resetSettings, qualityPreset, QUALITY_NAMES, SHADOW_NAMES, type Settings } from '../game/settings';
import { MISSIONS, isDone, missionIndex } from '../game/missions';
import { listSlots, activeSlot, saveToSlot, loadFromSlot, deleteSlot, renameSlot, downloadSlotFile, importSlotFile } from '../game/slots';
import { Ico, plain } from './emoji';
import { terrainMap } from './mapdata';
import { ROAD_PATHS } from '../game/world';
import { setMuted } from '../game/audio';
import type { Game } from '../game/engine';
import { sfx } from '../game/audio';

const eng = () => S.engine as Game;
const close = () => eng().closePanel();

// ============================================================ التاجر
function TradePanel() {
  const s = useGame(); const town = s.panelTown; const def = TOWN_BY_ID[town]; const g = eng();
  const [tab, setTab] = useState<'buy' | 'sell' | 'contracts' | 'mill'>('buy');
  const maxCarry = STR_CARRY[s.up.str];
  const evs = s.events.filter((e) => e.town === town);
  const contracts = s.active.filter((c) => c.to === town);
  // تجميع ما في اليد: العدد والتكلفة الفعلية، ومعهما الطزاجة لكل دفعة
  const groups = new Map<string, { good: string; spoil: boolean; n: number; cost: number; fresh?: number }>();
  for (const it of s.carry) {
    const key = `${it.good}|${it.spoil ? 's' : 'f'}`;
    const gr = groups.get(key) || { good: it.good, spoil: !!it.spoil, n: 0, cost: 0, fresh: it.fresh };
    gr.n++; gr.cost += it.cost;
    if (it.fresh !== undefined) gr.fresh = Math.min(gr.fresh ?? it.fresh, it.fresh);
    groups.set(key, gr);
  }
  const bonus = s.hours < s.buffs.sellUntil ? s.buffs.sell : 0;
  return (
    <Modal title={`سوق ${def.name} — ${def.merchant.name}`} icon="⚖️" onClose={close} wide footer="💡 كل صندوق تشتريه يظهر بين يديك (أو أمام الكشك إن كانت يداك ممتلئتين). احمله إلى العربة بنفسك، وللبيع عُد إلى التاجر وأنت تحمل الصناديق.">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-bold sm:text-sm">
        <span className="chip bg-[#5a2a0c] text-[#f6e8c3]"><Ico e="🏭" t="ينتج" /> ينتج: {def.produces.map((x) => GOODS[x].name).join('، ')}</span>
        <span className="chip bg-[#7a1f1a] text-[#f6e8c3]"><Ico e="🔥" t="يطلب" /> يطلب: {def.wants.map((x) => GOODS[x].name).join('، ')}</span>
        {bonus > 0 && <span className="chip bg-[#2a6a2a] text-white">لحن الحظ +{Math.round(bonus * 100)}%</span>}
        <span className="chip bg-[#3a2410] text-[#f2c75c]" title="سمعة مدينتك هنا تخفض سعر الشراء وترفع سعر البيع وتفتح عقوداً حصرية">
          سمعة {def.name}: {Math.round(townRepOf(town))} · {townRepName(townRepOf(town))}
          <span className="opacity-80"> · خصم شراء {Math.round(Math.min(0.16, s.rep * 0.0003 + townRepOf(town) * 0.0013) * 100)}% · زيادة بيع {Math.round(Math.min(0.14, s.rep * 0.0003 + townRepOf(town) * 0.0011) * 100)}%</span>
        </span>
      </div>
      {!!(s.recent[town] || []).length && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className="chip bg-[#3a2410] text-[#f2c75c]">آخر صفقات السوق</span>
          {(s.recent[town] || []).map((t, i) => (
            <span key={i} className="chip" style={{ background: t.dir === 'sell' ? '#2a5a2a' : '#5a3a1a', color: '#f6e8c3' }}>
              {t.dir === 'sell' ? 'بيع' : 'شراء'} {GOODS[t.g as keyof typeof GOODS]?.name} ×{t.qty} بـ{t.price}
            </span>
          ))}
        </div>
      )}
      {evs.map((e) => <div key={e.id} className="mb-2 rounded-lg border-2 border-[#c47a1a] bg-[#f2c75c]/30 px-3 py-1.5 text-xs font-bold sm:text-sm"><Ico e="📜" t="حدث" /> <b>{e.title}</b> — {e.text}</div>)}
      <div className="mb-3 flex gap-1 border-b-2 border-[#6a4521]/50">
        <button className={`tab ${tab === 'buy' ? 'on' : ''}`} onClick={() => setTab('buy')}>شراء</button>
        <button className={`tab ${tab === 'sell' ? 'on' : ''}`} onClick={() => setTab('sell')}>بيع ({s.carry.length})</button>
        <button className={`tab ${tab === 'contracts' ? 'on' : ''}`} onClick={() => setTab('contracts')}>عقود ({contracts.length})</button>
        <button className={`tab ${tab === 'mill' ? 'on' : ''}`} onClick={() => setTab('mill')}>المعمل</button>
      </div>
      {tab === 'mill' && (
        <div className="flex flex-col gap-2 text-sm font-bold">
          <p className="rounded-lg bg-[#3a2410]/10 px-2 py-1 text-xs">المعمل يحوّل ما تحمله في يدك إلى سلعة أغلى: القمح يُطحن دقيقاً، والدقيق يُخبز. الطاحونة في المدن التي تنتج القمح ({TOWNS.filter(hasMill).map((t) => t.name).join('، ')})، والفرن في كل مدينة. كل تحويل يكلّف ذهباً ونصف ساعة من وقتك.</p>
          {RECIPES.map((rec) => {
            const have = s.carry.filter((it) => it.good === rec.from && !it.spoil).length;
            const can = Math.floor(have / rec.fromN);
            const noMill = rec.where === 'mill' && !hasMill(def);
            const out = sellPrice(town, rec.to);
            const cost = buyPrice(town, rec.from) * rec.fromN + rec.gold;
            const margin = out * rec.toN - cost;
            return (
              <div key={rec.id} className="row grid-cols-[1fr_auto_auto] gap-2">
                <span><b className="text-base">{rec.name}</b> <span className="chip bg-[#5a2a0c] text-white">{rec.fromN} {GOODS[rec.from].name} ← {rec.toN} {GOODS[rec.to].name}</span><br />
                  <span className="text-xs opacity-85">أجرة {rec.gold} ذهب · نصف ساعة · معك {have} · سعر بيع {GOODS[rec.to].name} هنا {out} · صافي الدورة <b className={margin >= 0 ? 'text-[#1f6a1f]' : 'text-[#a02a1a]'}>{margin >= 0 ? '+' : ''}{margin}</b>{noMill ? ' · لا طاحونة هنا' : ''}</span></span>
                <button className="btn" disabled={noMill || can < 1 || s.gold < rec.gold} onClick={() => g.processGoods(rec.id, 1)}>حوّل</button>
                <button className="btn btn-dark" disabled={noMill || can < 2 || s.gold < rec.gold * can} onClick={() => g.processGoods(rec.id, can)}>حوّل الكل ({can})</button>
              </div>
            );
          })}
        </div>
      )}
      {tab === 'buy' && (
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-[1.6fr_.8fr_.8fr_.6fr_.9fr_auto] gap-2 px-2 text-[11px] font-black opacity-70 sm:text-xs"><span>السلعة</span><span>يبيعك بـ</span><span>يشتري بـ</span><span>المخزون</span><span>الاتجاه</span><span /></div>
          {GOOD_IDS.map((id) => {
            const gd = GOODS[id]; const p = buyPrice(town, id), sp = sellPrice(town, id); const m = s.market[town][id]; const ratio = p / gd.base;
            const prod = def.produces.includes(id), want = def.wants.includes(id);
            return (
              <div key={id} className="row grid-cols-[1.6fr_.8fr_.8fr_.6fr_.9fr_auto] text-xs font-bold sm:text-sm">
                <span className="flex items-center gap-1.5"><span className="text-xl sm:text-2xl"><Ico e={gd.icon} t={gd.name} /></span><span>{gd.name}{prod && <span className="chip mr-1 bg-[#3f8a2a] text-white">منتَج</span>}{want && <span className="chip mr-1 bg-[#a02a1a] text-white">مطلوب</span>}{PERISH_HOURS[id] && <span className="chip mr-1 bg-[#7a5a30] text-white">يفسد بعد {PERISH_HOURS[id]} س</span>}</span></span>
                <span style={{ color: ratio < 0.85 ? '#1f7a1a' : ratio > 1.15 ? '#b01a0a' : undefined }}>{fmt(p)} {ratio < 0.85 ? '↓' : ratio > 1.15 ? '↑' : ''}</span>
                <span style={{ color: sp > gd.base * 1.05 ? '#1f7a1a' : undefined }}>{fmt(sp)}</span>
                <span>{m.stock}</span>
                <Spark data={m.hist} color={m.hist[m.hist.length - 1] >= m.hist[0] ? '#b01a0a' : '#1f7a1a'} />
                <button className="btn btn-green !px-3 !py-1 text-xs sm:text-sm" disabled={m.stock <= 0 || s.gold < p} onClick={() => g.buyGood(id)}>اشترِ</button>
              </div>
            );
          })}
        </div>
      )}
      {tab === 'sell' && (
        <div className="flex flex-col gap-3">
          {!s.carry.length ? (
            <div className="rounded-xl bg-white/40 p-6 text-center font-bold">
              <div>يداك فارغتان.{s.cart.length ? ` في عربتك ${s.cart.length} صندوق — يمكنك بيعها من هنا مباشرة إن كانت العربة قريبة من الكشك.` : ' اذهب إلى عربتك وخذ صناديق منها (E).'}</div>
              {!!s.cart.length && (
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  <button className="btn btn-green" onClick={() => g.sellFromCart(true)}>بِع كل ما في العربة ({s.cart.length})</button>
                  <button className="btn" onClick={() => g.sellFromCart(false)}>بِع صندوقاً من العربة</button>
                </div>
              )}
              <span className="mt-2 block text-sm opacity-70">تحمل الآن {maxCarry} صناديق في المرة. قوة الذراعين في مقر النقابة تزيدها.</span>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-[1.2fr_.7fr_.6fr_.7fr_.6fr] gap-2 px-2 text-[11px] font-black opacity-70 sm:text-xs"><span>السلعة</span><span>تكلّفتك</span><span>يشتريه بـ</span><span>الربح</span><span>الطزاجة</span></div>
                {[...groups.entries()].map(([key, gr]) => {
                  const gd = GOODS[gr.good as keyof typeof GOODS]; const raw = sellPrice(town, gd.id); const sp = gr.spoil ? spoilPriceOf(raw) : raw;
                  const want = def.wants.includes(gd.id);
                  const avg = Math.round(gr.cost / gr.n); const gain = sp - avg;
                  return (
                    <div key={key} className="row grid-cols-[1.2fr_.7fr_.6fr_.7fr_.6fr] text-sm font-bold">
                      <span className="flex flex-wrap items-center gap-2 text-base"><Ico e={gd.icon} t={gd.name} /> {gd.name} ×{gr.n}
                        {want && <span className="chip bg-[#a02a1a] text-white">مطلوب هنا</span>}
                        {gr.spoil && <span className="chip bg-[#5a2a2a] text-[#ffb0a0]">فاسد — ثمن بخس</span>}</span>
                      <span>{avg === 0 ? 'مجاناً' : fmt(avg)}</span>
                      <span><b className={gr.spoil ? 'text-[#a02a1a]' : 'text-[#1f6a1a]'}>{fmt(sp)}</b></span>
                      <span style={{ color: gain >= 0 ? '#1f6a1a' : '#a02a1a' }}>{gain >= 0 ? '+' : '−'}{fmt(Math.abs(gain))} <span className="text-[10px] opacity-70">({gain >= 0 ? '+' : '−'}{fmt(Math.abs(gain * gr.n))} للكل)</span></span>
                      <span className={gr.spoil ? 'text-[#a02a1a]' : 'opacity-80'}>{freshnessText({ good: gd.id, cost: 0, fresh: gr.fresh, spoil: gr.spoil })}</span>
                    </div>);
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-green" onClick={() => g.sellCarried(false, false)}>بِع الصندوق الأعلى</button>
                <button className="btn" onClick={() => g.sellCarried(true, false)}>بِع كل ما بيدك</button>
                <button className="btn btn-dark" onClick={() => g.sellCarried(false, true)}>ساوم على صندوق <span className="text-[11px] opacity-80">(نجاح ~{Math.round((BARGAIN_P[s.up.bargain] + s.rep * 0.002) * 100)}%: +14% / فشل: −7%)</span></button>
              </div>
            </>
          )}
        </div>
      )}
      {tab === 'contracts' && (
        <div className="flex flex-col gap-2">
          {!contracts.length && <div className="rounded-xl bg-white/40 p-6 text-center font-bold">لا توجد عقود موجّهة إلى {def.name}. اقبل العقود من لوحة الإعلانات في الساحة</div>}
          {contracts.map((c) => (
            <div key={c.id} className="row grid-cols-[1fr_auto] text-sm font-bold">
              <span className="text-base"><Ico e={GOODS[c.good].icon} t={GOODS[c.good].name} /> {GOODS[c.good].name}: سلّم {c.qty - c.delivered} صندوق (تم {c.delivered}/{c.qty}) — مكافأة <b className="text-[#1f6a1a]">{fmt(c.reward)} ذهب</b> — المهلة {Math.max(0, Math.round(((c.deadline - s.hours) / 24) * 10) / 10)} يوم</span>
              <button className="btn btn-green" onClick={() => g.deliverContract(c.id)} disabled={!s.carry.some((it) => it.good === c.good && !it.spoil)}>سلِّم ما بيدك</button>
            </div>))}
        </div>
      )}
    </Modal>
  );
}

// ============================================================ مقر النقابة
function HQPanel() {
  const s = useGame(); const g = eng(); const r = rankInfo(); const [tab, setTab] = useState<'up' | 'br' | 'bank' | 'stats' | 'rt'>('up');
  const [rg, setRg] = useState<GoodId>('wheat'); const [rf, setRf] = useState<TownId>('greenhollow'); const [rt2, setRt2] = useState<TownId>('ironhold'); const [rq, setRq] = useState(2);
  const U = ({ icon, title, desc, lvl, max, cost, onBuy }: { icon: string; title: string; desc: string; lvl: number; max: number; cost: number | null; onBuy: () => void }) => (
    <div className="row grid-cols-[auto_1fr_auto] text-sm font-bold"><span className="text-3xl"><Ico e={icon} t={title} /></span>
      <span><b className="text-base">{title}</b> <span className="chip bg-[#5a2a0c] text-white">{lvl}/{max}</span><br /><span className="text-xs opacity-80">{desc}</span></span>
      {cost === null ? <span className="chip bg-[#3f8a2a] px-3 py-1 text-white">مكتمل</span> : <button className="btn" disabled={s.gold < cost} onClick={onBuy}>ترقية · {fmt(cost)} ذهب</button>}</div>
  );
  const owned = Object.keys(s.branches).length;
  return (
    <Modal title="مقر نقابة التجار — شركتك" icon="🏛️" onClose={close} wide footer={`الهدف: ثروة ${fmt(WIN_WORTH)} ذهب وفروع في المدن الست لتصبح «أمير التجار»`}>
      <div className="mb-3 flex flex-wrap gap-2 text-sm font-black"><span className="chip bg-[#3a2410] px-3 py-1 text-[#f2c75c]"><Ico e="🎖️" t="رتبة" /> {r.title}</span><span className="chip bg-[#3a2410] px-3 py-1 text-[#f2c75c]">الثروة {fmt(netWorth())}</span><span className="chip bg-[#3a2410] px-3 py-1 text-[#f2c75c]">السمعة {Math.round(s.rep)}</span>{r.next && <span className="chip bg-[#5a2a0c] px-3 py-1 text-[#f6e8c3]">التالي: {r.next.title} عند {fmt(r.next.at)}</span>}</div>
      <div className="mb-3 flex gap-1 border-b-2 border-[#6a4521]/50">{([['up', 'الترقيات'], ['br', 'الفروع'], ['rt', 'مسارات التجارة'], ['bank', 'البنك'], ['stats', 'الإحصاءات']] as const).map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'up' && (
        <div className="flex flex-col gap-2">
          <U icon="🛒" title="العربة" desc={`سعة ${CART_CAP[s.up.cart]} صندوق ← ${CART_CAP[Math.min(3, s.up.cart + 1)]}. وتظهر أسوار وأغطية أجمل`} lvl={s.up.cart} max={3} cost={s.up.cart >= 3 ? null : CART_COST[s.up.cart + 1]} onBuy={() => g.buyUpgrade('cart')} />
          <U icon="🐴" title="الخيل" desc={`${HORSE_NAMES[s.up.horse]} — سير ×${HORSE_SPD[s.up.horse]} · جري ×${HORSE_GALLOP[s.up.horse]} · تحمّل ×${HORSE_STAM[s.up.horse]}${s.up.horse < 4 ? ` ← ${HORSE_NAMES[s.up.horse + 1]} — سير ×${HORSE_SPD[s.up.horse + 1]} · جري ×${HORSE_GALLOP[s.up.horse + 1]} · تحمّل ×${HORSE_STAM[s.up.horse + 1]}` : ''}. من الدرجة الثالثة: حصانان معاً!`} lvl={s.up.horse} max={4} cost={s.up.horse >= 4 ? null : HORSE_COST[s.up.horse + 1]} onBuy={() => g.buyUpgrade('horse')} />
          <U icon="💪" title="قوة الذراعين" desc={`تحمل ${STR_CARRY[s.up.str]} صندوق بيديك ← ${STR_CARRY[Math.min(2, s.up.str + 1)]}`} lvl={s.up.str} max={2} cost={s.up.str >= 2 ? null : STR_COST[s.up.str + 1]} onBuy={() => g.buyUpgrade('str')} />
          <U icon="🗣️" title="مهارة المساومة" desc={`نجاح المساومة ${Math.round(BARGAIN_P[s.up.bargain] * 100)}% ← ${Math.round(BARGAIN_P[Math.min(2, s.up.bargain + 1)] * 100)}% (وتفيد مع اللصوص أيضاً)`} lvl={s.up.bargain} max={2} cost={s.up.bargain >= 2 ? null : BARGAIN_COST[s.up.bargain + 1]} onBuy={() => g.buyUpgrade('bargain')} />
          <U icon="📜" title="رخصة التجارة الملكية" desc="إعفاء كامل من ضريبة دوريات الملك على الطرق" lvl={s.up.license ? 1 : 0} max={1} cost={s.up.license ? null : LICENSE_COST} onBuy={() => g.buyUpgrade('license')} />
          <U icon="🏮" title="فانوس العربة" desc="مصباح يضيء الطريق ليلاً أمام العربة" lvl={s.up.lantern ? 1 : 0} max={1} cost={s.up.lantern ? null : LANTERN_COST} onBuy={() => g.buyUpgrade('lantern')} />
        </div>
      )}
      {tab === 'br' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold opacity-80">كل فرع يُنتج صناديق من سلع المدينة تلقائياً وتتجمع في ساحته. عليك أن تذهب وتحملها بنفسك! تكلفة الفرع التالي: <b>{fmt(branchCost(owned))} ذهب</b>. اذهب إلى «أرض فرع الشركة» (لافتة الأوتاد) في أي مدينة واضغط E.</p>
          {TOWNS.map((t) => { const b = s.branches[t.id]; return (
            <div key={t.id} className="row grid-cols-[1fr_auto] text-sm font-bold"><span><b className="text-base">{t.name}</b> {b ? <>— مستوى {b.level + 1} · إنتاج {GOODS[b.product].name} · مخزون {b.stock}/{BRANCH_STORE[b.level]} · كل {BRANCH_TIME[b.level]}ث</> : <span className="opacity-60">— لا يوجد فرع</span>}</span>{b ? <span className="chip bg-[#3f8a2a] text-white">مملوك</span> : <span className="chip bg-[#7a5a30] text-white">غير مملوك</span>}</div>); })}
        </div>
      )}
      {tab === 'rt' && (
        <div className="flex flex-col gap-2 text-sm font-bold">
          <p className="rounded-lg bg-[#3a2410]/10 px-2 py-1 text-xs">المسار المحفوظ يشتري سلعة من مدينة ويبيعها في أخرى <b>كلما مرّ وقت كافٍ</b>، بالأسعار الحقيقية ومخزون السوق الحقيقي، وقد يخسر صندوقاً على الطريق. هو ربح بلا مجهود لكنه يستهلك الوقت الذي تحتاجه للعقود، ويحتاج عربة غير محجوزة.</p>
          <div className="row !grid-cols-1 gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs opacity-70">السلعة</span>
              <select className="rounded-md border-2 border-[#8a5a2a]/50 bg-white/70 px-1 py-0.5 font-bold" value={rg} onChange={(e) => setRg(e.target.value as GoodId)}>{GOOD_IDS.map((x) => <option key={x} value={x}>{GOODS[x].name}</option>)}</select>
              <span className="text-xs opacity-70">من</span>
              <select className="rounded-md border-2 border-[#8a5a2a]/50 bg-white/70 px-1 py-0.5 font-bold" value={rf} onChange={(e) => setRf(e.target.value as TownId)}>{TOWNS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              <span className="text-xs opacity-70">إلى</span>
              <select className="rounded-md border-2 border-[#8a5a2a]/50 bg-white/70 px-1 py-0.5 font-bold" value={rt2} onChange={(e) => setRt2(e.target.value as TownId)}>{TOWNS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              <span className="text-xs opacity-70">صناديق</span>
              <input type="number" min={1} max={CART_CAP[s.up.cart]} value={rq} onChange={(e) => setRq(Math.max(1, Math.min(CART_CAP[s.up.cart], Number(e.target.value) || 1)))} className="w-14 rounded-md border-2 border-[#8a5a2a]/50 bg-white/70 px-1 py-0.5 font-bold" />
              <button className="btn btn-green" onClick={() => g.createRoute(rg, rf, rt2, rq)}>احفظ المسار</button>
            </div>
            {(() => { const e = routeEstimate({ good: rg, from: rf, to: rt2, qty: rq }); return <div className="text-xs">شراء {e.buy} · بيع {e.sell} · ربح خام {e.margin >= 0 ? '+' : ''}{e.margin} · <b>صافي متوقع {e.expected >= 0 ? '+' : ''}{e.expected}</b> بعد خطر الطريق وعمولة الوكيل 8% · زمن الدورة {Math.round(e.hours)} ساعة</div>; })()}
          </div>
          {!s.routes.length && <p className="text-xs opacity-70">لا مسارات بعد. اصنع واحداً من الأعلى.</p>}
          {s.routes.map((r) => { const e = routeEstimate(r); return (
            <div key={r.id} className="row grid-cols-[1fr_auto_auto] gap-2">
              <span><b className="text-base">{GOODS[r.good].name}</b> {TOWN_BY_ID[r.from].name} ← {TOWN_BY_ID[r.to].name} · {r.qty} صندوق<br />
                <span className="text-xs">دورات {r.runs} · ربح تراكمي <b className={r.profit >= 0 ? 'text-[#1f6a1f]' : 'text-[#a02a1a]'}>{r.profit >= 0 ? '+' : ''}{r.profit}</b> · التقدير الآن {e.margin >= 0 ? '+' : ''}{e.margin} · كل {Math.round(routeHours(r.from, r.to))} ساعة{r.running ? ` · الدورة القادمة بعد ${Math.max(0, Math.round(r.nextAt - s.hours))} ساعة` : ''}</span></span>
              <button className={`btn ${r.running ? 'btn-dark' : 'btn-green'}`} onClick={() => g.toggleRoute(r.id)}>{r.running ? 'أوقف' : 'شغّل'}</button>
              <button className="btn btn-red" onClick={() => g.removeRoute(r.id)}>احذف</button>
            </div>
          ); })}
        </div>
      )}
      {tab === 'bank' && (
        <div className="flex flex-col gap-3 text-sm font-bold">
          <p>بنك النقابة يقرضك لتوسّع تجارتك، <b>والعربة رهن</b>. دَينك الحالي: <b className="text-[#a02a1a]">{fmt(s.loan)}</b> من 1500.</p>
          {s.loan > 0 && (
            <div className="row !grid-cols-1 gap-1 text-xs">
              <div>الفائدة: <b>{Math.round(s.debt.rate * 100)}% يومياً</b> (تُضاف كل يوم جديد على أصل الدَّين)</div>
              <div>المهلة: <b>{Math.round(loanDueDays() * 10) / 10} يوم</b> {s.hours > s.debt.due ? '— انتهت!' : `(تنتهي في اليوم ${Math.ceil(s.debt.due / 24)})`}</div>
              <div>إن تأخّرت: <b>تُحجز عربتك وحصانك</b> وتخسر سمعة في كل مدينة حتى السداد.</div>
              {s.debt.missed > 0 && <div className="text-[#a02a1a]">تخلّفت عن السداد {s.debt.missed} مرة.</div>}
            </div>
          )}
          {s.repossessed && <div className="rounded-lg border-2 border-[#a02a1a] bg-[#a02a1a]/15 px-2 py-1 text-[#7a1f1a]">عربتك وحصانك محجوزان الآن. سدّد الدَّين كاملاً لاستعادتهما.</div>}
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => g.loan(300)}>اقترض 300</button>
            <button className="btn" onClick={() => g.loan(1000)}>اقترض 1000</button>
            <button className="btn btn-green" disabled={!s.loan} onClick={() => g.repay()}>سدّد ما تستطيع</button>
            <button className="btn btn-dark" disabled={!s.loan || s.gold < s.loan} onClick={() => g.repay()}>سدّد الكل ({fmt(s.loan)})</button>
          </div>
        </div>
      )}
      {tab === 'stats' && (
        <div className="grid grid-cols-2 gap-2 text-sm font-black sm:grid-cols-3">
          {[['أفضل صفقة', s.stats.bestTrade || 0], ['أكثر سلعة ربحاً', s.stats.bestGood ? GOODS[s.stats.bestGood as keyof typeof GOODS].name : '—'],
            ['صناديق مشتراة', s.stats.bought], ['صناديق مبيعة', s.stats.sold], ['إجمالي المبيعات', s.stats.profit], ['صافي الربح', s.stats.earned], ['عقود منجزة', s.stats.contracts], ['زيارات المدن', s.stats.trips], ['مسافة (كم)', Math.round(s.stats.dist / 100) / 10]].map(([l, v]) => <div key={String(l)} className="row !grid-cols-1 text-center"><div className="text-xs opacity-70">{l}</div><div className="text-xl">{typeof v === 'number' ? fmt(v) : v}</div></div>)}
        </div>
      )}
      <div className="mt-3 text-xs font-bold opacity-70">عقود النقابة تجدها في لوحة الإعلانات (الساحة) · الفروع تُشترى من أراضي المدن · الترقيات تغيّر مظهر عربتك أيضاً.</div>
    </Modal>
  );
}

// ============================================================ النزل
function InnPanel() {
  const s = useGame(); const g = eng(); const town = s.panelTown; const def = TOWN_BY_ID[town];
  const [talk, setTalk] = useState('');
  const rumors = () => { import('../game/actors').then((m) => setTalk(m.tipLine().text)); };
  return (
    <Modal title={`${def.name} — النُّزل`} icon="🍺" onClose={close} footer="ليلة النزل تُسرّع الزمن للصباح، وتحفظ لعبتك تلقائياً، وتجعل الأسواق تتحرك.">
      <p className="mb-3 text-sm font-bold">«أهلاً بك يا تاجر! {def.innkeeper.name} تخدمك. تفضّل بالجلوس، فالأخبار هنا أرخص من الطعام!»</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <button className="btn !py-3" onClick={() => g.rest()}>بِت ليلة (12 ذهب) · حفظ + الصباح</button>
        <button className="btn !py-3" onClick={() => g.hireGuard()} disabled={s.guard.hired}>
          {s.guard.hired ? `حارسك الدائم — المستوى ${s.guard.lvl + 1} (خبرة ${Math.floor(s.guard.xp)}/${GUARD_XP[Math.min(4, s.guard.lvl + 1)]})` : `استأجر حارساً دائماً (${GUARD_COST} ذهب)`}
        </button>
        <button className="btn !py-3" onClick={() => g.feedHorse()}>علف وماء للحصان (10 ذهب) · سرعة +12%</button>
        <button className="btn btn-dark !py-3" onClick={rumors}>اسمع إشاعات التجار</button>
        <button className="btn btn-dark !py-3" onClick={() => { const ok = g.save(); sfx.click(); import('../game/state').then((m) => m.toast(ok ? '💾 تم حفظ اللعبة' : 'تعذّر الحفظ', ok ? 'good' : 'bad')); }}>احفظ اللعبة</button>
        <button className="btn btn-dark !py-3" onClick={() => g.openPanel('board', town)}>لوحة العقود</button>
      </div>
      {talk && <div className="mt-3 rounded-xl border-2 border-[#8a5a2a] bg-white/50 p-3 text-sm font-bold">رجل بجوارك يهمس: «{talk}»</div>}
      <div className="mt-4"><h3 className="mb-1 text-base font-black"><Ico e="📰" t="أخبار" /> آخر الأخبار</h3><div className="flex flex-col gap-1">{s.news.slice(0, 6).map((n, i) => <div key={i} className="row !grid-cols-1 text-xs font-bold sm:text-sm">{plain(n)}</div>)}{!s.news.length && <div className="text-sm opacity-60">لا أخبار الآن.</div>}</div></div>
    </Modal>
  );
}

// ============================================================ لوحة العقود
function BoardPanel() {
  const s = useGame(); const g = eng(); const town = s.panelTown; const list = s.boards[town] || [];
  return (
    <Modal title={`لوحة العقود — ${TOWN_BY_ID[town].name}`} icon="📜" onClose={close} footer="اقبل العقد ثم احمل الصناديق المطلوبة بنفسك إلى المدينة المقصودة وسلّمها للتاجر هناك (من لوحة السوق → عقود).">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
          <span className="chip bg-[#3a2410] text-[#f2c75c]">سمعة {TOWN_BY_ID[town].name}: {Math.round(townRepOf(town))} · {townRepName(townRepOf(town))}{townRepOf(town) >= 40 ? ' — تفتح عقوداً حصرية' : ''}</span>
          {s.rival && <span className="chip bg-[#7a1f1a] text-[#ffd9a0]"><Ico e="🐎" t="منافس" /> {s.rival.name} تنافسك على هذه العقود — خطفت {s.rivalWins} حتى الآن</span>}
        </div>
        {!list.length && <div className="rounded-xl bg-white/40 p-6 text-center font-bold">لا توجد عقود متاحة الآن. عُد غداً!</div>}
        {list.map((c) => (
          <div key={c.id} className="row grid-cols-[1fr_auto] text-sm font-bold">
            <span className="text-base"><Ico e={GOODS[c.good].icon} t={GOODS[c.good].name} /> أحضر <b>{c.qty}</b> × {GOODS[c.good].name} إلى <b>{TOWN_BY_ID[c.to].name}</b>{c.exclusive && <span className="chip mr-2 bg-[#7a1f1a] text-[#ffd9a0]">عقد حصري</span>}<br /><span className="text-xs opacity-80">المكافأة {fmt(c.reward)} · المهلة {Math.round(((c.deadline - s.hours) / 24) * 10) / 10} يوم</span></span>
            <button className="btn btn-green" onClick={() => g.acceptContract(c.id)}>اقبل</button>
          </div>))}
      </div>
      {!!s.active.length && <div className="mt-4"><h3 className="mb-1 font-black">عقودك الجارية ({s.active.length}/4)</h3>{s.active.map((c) => <div key={c.id} className="row !grid-cols-1 mb-1 text-sm font-bold"><Ico e={GOODS[c.good].icon} t={GOODS[c.good].name} /> {c.delivered}/{c.qty} {GOODS[c.good].name} → {TOWN_BY_ID[c.to].name} · {fmt(c.reward)} ذهب</div>)}</div>}
    </Modal>
  );
}

// ============================================================ إدارة الفرع
function BranchPanel() {
  const s = useGame(); const g = eng(); const town = s.panelTown; const b = s.branches[town]; const def = TOWN_BY_ID[town];
  if (!b) return null;
  return (
    <Modal title={`فرع الشركة — ${def.name}`} icon="🏪" onClose={close} footer="الصناديق المنتَجة تتكدّس في ساحة المستودع. خذها بيدك (F عند الاقتراب) وانقلها بالعربة إلى حيث الطلب مرتفع.">
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm font-black"><div className="row !grid-cols-1"><div className="text-xs opacity-70">المستوى</div>{b.level + 1}/3</div><div className="row !grid-cols-1"><div className="text-xs opacity-70">المخزون</div>{b.stock}/{BRANCH_STORE[b.level]}</div><div className="row !grid-cols-1"><div className="text-xs opacity-70">زمن الصندوق</div>{BRANCH_TIME[b.level]} ث</div></div>
      <h3 className="mb-1 font-black">ماذا ينتج الفرع؟</h3>
      <div className="mb-3 flex flex-wrap gap-2">{def.produces.map((id) => <button key={id} className={`btn ${b.product === id ? 'btn-green' : 'btn-dark'}`} onClick={() => g.setBranchProduct(town, id)}>{GOODS[id].icon} {GOODS[id].name}</button>)}</div>
      {b.level < 2 ? <button className="btn" disabled={s.gold < BRANCH_UP_COST[b.level + 1]} onClick={() => g.upgradeBranch(town)}>ترقية الفرع · {fmt(BRANCH_UP_COST[b.level + 1])} ذهب (إنتاج أسرع ومخزن أكبر)</button> : <span className="chip bg-[#3f8a2a] px-3 py-1 text-white">أعلى مستوى</span>}
    </Modal>
  );
}

// ============================================================ الخريطة
function MapPanel() {
  const s = useGame(); const ref = useRef<HTMLCanvasElement>(null); const [sel, setSel] = useState<TownId | null>(null);
  useEffect(() => {
    let raf = 0; const base = terrainMap();
    const draw = () => {
      raf = requestAnimationFrame(draw); const c = ref.current; if (!c) return; const x = c.getContext('2d')!; const W = c.width; const k = W / (WORLD.half * 2);
      x.drawImage(base, 0, 0, W, W); const P = (v: number) => (v + WORLD.half) * k;
      x.textAlign = 'center'; x.font = '800 15px Cairo, sans-serif';
      // خريطة حرارة: كل طريق يتلوّن ويسمك حسب المسافة المقطوعة عليه
      x.lineCap = 'round';
      for (const rp of ROAD_PATHS) {
        const k = [rp.a, rp.b].sort().join('|'); const km = (S.stats.roads || {})[k] || 0;
        x.strokeStyle = km > 0 ? '#c47a1a' : '#8a7a5a'; x.lineWidth = Math.min(7, 1.2 + km * 0.55); x.globalAlpha = km > 0 ? 0.95 : 0.4;
        x.beginPath(); rp.pts.forEach((pt, i) => { const px = P(pt.x), py = P(pt.z); if (i) x.lineTo(px, py); else x.moveTo(px, py); }); x.stroke();
      }
      x.globalAlpha = 1;
      for (const t of TOWNS) { const mx = P(t.x), my = P(t.z); x.fillStyle = '#3a1a08'; x.beginPath(); x.arc(mx, my, 9, 0, 7); x.fill(); x.fillStyle = S.branches[t.id] ? '#7ae05a' : '#f2c75c'; x.beginPath(); x.arc(mx, my, 6, 0, 7); x.fill(); x.lineWidth = 4; x.strokeStyle = '#000'; x.strokeText(t.name, mx, my - 15); x.fillStyle = '#fff'; x.fillText(t.name, mx, my - 15); if (sel === t.id) { x.strokeStyle = '#ff5a3a'; x.lineWidth = 3; x.beginPath(); x.arc(mx, my, 15, 0, 7); x.stroke(); } }
      for (const c2 of S.active) { const t = TOWN_BY_ID[c2.to]; x.fillStyle = '#ff3a2a'; x.beginPath(); x.arc(P(t.x), P(t.z) - 28, 7, 0, 7); x.fill(); }
      // الطرق المقفلة: خط أحمر متقطع بين المدينتين
      x.setLineDash([7, 6]); x.lineWidth = 3; x.strokeStyle = '#e03a2a';
      for (const c of S.closures) { const A = TOWN_BY_ID[c.a], B = TOWN_BY_ID[c.b]; x.beginPath(); x.moveTo(P(A.x), P(A.z)); x.lineTo(P(B.x), P(B.z)); x.stroke(); }
      x.setLineDash([]);
      // القافلة المنافسة
      if (S.rival) {
        const rt = S.rival.to ? TOWN_BY_ID[S.rival.to] : TOWN_BY_ID[S.rival.at];
        const mx = P(rt.x), my = P(rt.z);
        x.fillStyle = '#b04ad0'; x.strokeStyle = '#fff'; x.lineWidth = 2;
        x.beginPath(); x.rect(mx - 7, my + 12, 14, 10); x.fill(); x.stroke();
        x.fillStyle = '#fff'; x.font = '700 11px Cairo, sans-serif'; x.fillText('منافس', mx, my + 36);
      }
      x.save(); x.translate(P(S.player.cx), P(S.player.cz)); x.fillStyle = '#c47a1a'; x.fillRect(-5, -5, 10, 10); x.restore();
      x.save(); x.translate(P(S.player.x), P(S.player.z)); x.rotate(-S.player.yaw + Math.PI); x.fillStyle = '#ff3a2a'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -12); x.lineTo(9, 10); x.lineTo(0, 5); x.lineTo(-9, 10); x.closePath(); x.fill(); x.stroke(); x.restore();
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, [sel]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); const wx = ((e.clientX - r.left) / r.width) * WORLD.half * 2 - WORLD.half, wz = ((e.clientY - r.top) / r.height) * WORLD.half * 2 - WORLD.half;
    let best: TownId | null = null, bd = 60; for (const t of TOWNS) { const d = Math.hypot(t.x - wx, t.z - wz); if (d < bd) { bd = d; best = t.id; } } setSel(best);
  };
  const st = sel ? TOWN_BY_ID[sel] : null;
  return (
    <Modal title="خريطة الممالك" icon="🗺️" onClose={close} wide footer="العربة مربع برتقالي · أنت سهم أحمر · المدن الخضراء فيها فرع لشركتك. اضغط مدينة لعرض تفاصيلها.">
      <div className="flex flex-col gap-2 md:flex-row">
        <canvas ref={ref} width={560} height={560} onClick={click} className="map-canvas shrink-0 self-start rounded-xl border-2 border-[#6a4521]" />
        <div className="flex-1 text-sm font-bold">
          {st ? (<div className="row !grid-cols-1 gap-2"><h3 className="text-xl font-black">{st.name} <span className="text-xs opacity-60">{st.en}</span></h3><p>{st.desc}</p>
            <div><Ico e="🏭" t="ينتج" /> ينتج: {st.produces.map((x) => GOODS[x].name).join('، ')}</div><div><Ico e="🔥" t="يطلب" /> يطلب: {st.wants.map((x) => GOODS[x].name).join('، ')}</div>
            <div className="text-xs opacity-70">المسافة التقريبية: {Math.round(Math.hypot(st.x - s.player.x, st.z - s.player.z))} م</div></div>)
            : <div className="opacity-70">اضغط على مدينة لرؤية تفاصيلها.<br />الطرق الترابية تصل المدن الست. احذر الليل والغابات!</div>}
          <div className="mt-3 flex flex-col gap-1"><h3 className="font-black">طرق مقفلة</h3>{s.closures.length ? s.closures.map((c, i) => <div key={i} className="row !grid-cols-1 text-xs text-[#a02a1a]">{closureText(c)}</div>) : <div className="text-xs opacity-60">لا شيء.</div>}</div>
          <div className="mt-3 flex flex-col gap-1"><h3 className="font-black">أحداث السوق الجارية</h3>{s.events.map((e, i) => <div key={i} className="row !grid-cols-1 text-xs"><Ico e="📜" t="حدث" /> <b>{e.title}</b> ({TOWN_BY_ID[e.town].name})</div>)}{!s.events.length && <div className="text-xs opacity-60">لا شيء.</div>}</div>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================ دفتر التاجر
function LedgerPanel() {
  const s = useGame();
  // الربح لكل ساعة: المسافة ÷ سرعة الحصان الحالية، مع الحمل والتحميل
  const speed = 10.5 * HORSE_SPD[s.up.horse] * (s.hours < s.buffs.speedUntil ? 1.12 : 1);
  const cap = CART_CAP[s.up.cart];
  const crates = Math.min(cap, 6);
  const rows: { g: string; gid: keyof typeof GOODS; a: string; b: string; pa: number; pb: number; m: number; km: number; hours: number; perHour: number; closed: boolean }[] = [];
  for (const id of GOOD_IDS) for (const a of TOWNS) for (const b of TOWNS) {
    if (a.id === b.id) continue;
    const A = s.seen[a.id]?.[id], Bn = s.seen[b.id]?.[id];
    if (!A || !Bn) continue;
    const sellB = Math.round(Bn.p * 0.86);
    const margin = sellB - A.p;
    if (margin <= 0) continue;
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    const hours = dist / (speed * 0.85) / HOUR_SECONDS + 0.8; // ساعات اللعبة + تحميل وبيع
    rows.push({ g: GOODS[id].name, gid: id, a: a.name, b: b.name, pa: A.p, pb: sellB, m: margin, km: Math.round(dist), hours: Math.round(hours * 10) / 10, perHour: Math.round((margin * crates) / hours), closed: !!roadClosed(a.id, b.id) });
  }
  rows.sort((x, y) => y.perHour - x.perHour);
  const open = rows.filter((r) => !r.closed).slice(0, 8);
  const rival = s.rival;
  return (
    <Modal title="دفتر التاجر — الأسعار والطرق" icon="📒" onClose={close} wide footer="الأسعار تتغير باستمرار! الأرقام هنا آخر ما رأيته في كل سوق (تتحدّث كلما فتحتَ سوق المدينة).">


      <h3 className="mb-1 mt-4 font-black">أفضل الصفقات — ربح لكل ساعة</h3>
      <p className="mb-2 text-xs font-bold opacity-70">محسوبة على سرعة حصانك الآن (×{HORSE_SPD[s.up.horse]}) و{Math.min(cap, 6)} صناديق للرحلة، والمسافة والتحميل داخلين في الحساب.</p>
      <div className="flex flex-col gap-1">
        {open.map((r, i) => (
          <div key={i} className="row grid-cols-[1.1fr_1fr_auto] text-xs sm:text-sm">
            <span><Ico e={GOODS[r.gid].icon} t={r.g} /> {r.g}: من <b>{r.a}</b> بـ{fmt(r.pa)} إلى <b>{r.b}</b> بـ{fmt(r.pb)}</span>
            <span className="opacity-80">{fmt(r.km)} م · {r.hours} ساعة · ربح الصندوق <b className="text-[#1f6a1a]">+{fmt(r.m)}</b></span>
            <span className="chip bg-[#3f8a2a] px-2 py-1 text-white">{fmt(r.perHour)} / ساعة</span>
          </div>))}
        {!open.length && <div className="text-sm opacity-60">زُر أسواقاً أكثر لتتضح الصورة.</div>}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 font-black">القافلة المنافسة</h3>
          {rival ? (
            <div className="row !grid-cols-1 text-xs sm:text-sm">
              <div><b>{rival.name}</b> — {rival.to ? <>في الطريق إلى <b>{TOWN_BY_ID[rival.to].name}</b> ({Math.round(rivalProgress(rival) * 100)}%)</> : <>واقفة في سوق <b>{TOWN_BY_ID[rival.at].name}</b></>}</div>
              <div className="opacity-80">حمولتها: {rival.cargo.length ? rival.cargo.map((c) => `${GOODS[c.g].name} ×${c.qty}`).join('، ') : 'فارغة'}</div>
              <div className="mt-1 flex flex-col gap-0.5 opacity-70">{rival.log.slice(0, 3).map((l, i) => <div key={i}>· {l}</div>)}</div>
            </div>) : <div className="text-sm opacity-60">لا منافس بعد.</div>}
        </div>
        <div>
          <h3 className="mb-1 font-black">طرق مقفلة وسمعة المدن</h3>
          {s.closures.length ? s.closures.map((c, i) => <div key={i} className="row !grid-cols-1 mb-1 text-xs text-[#a02a1a]">مقفل: {closureText(c)}</div>) : <div className="text-xs opacity-60">كل الطرق مفتوحة.</div>}
          <div className="mt-2 flex flex-wrap gap-1">{TOWNS.map((t) => <span key={t.id} className="chip bg-[#3a2410] text-[#f2c75c]">{t.name} {Math.round(townRepOf(t.id))}</span>)}</div>
        </div>
      </div>

      <div className="scroll overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-center text-xs font-bold sm:text-sm">
        <thead><tr><th className="p-1 text-right">السلعة</th>{TOWNS.map((t) => <th key={t.id} className="p-1">{t.name}</th>)}</tr></thead>
        <tbody>{GOOD_IDS.map((id) => (<tr key={id} className="border-t border-[#8a5a2a]/30"><td className="p-1 text-right"><Ico e={GOODS[id].icon} t={GOODS[id].name} /> {GOODS[id].name}{PERISH_HOURS[id] ? <span className="chip mr-1 bg-[#7a5a30] text-white">يفسد {PERISH_HOURS[id]} س</span> : null}</td>
          {TOWNS.map((t) => { const v = s.seen[t.id]?.[id]; const ratio = v ? v.p / GOODS[id].base : 1; return <td key={t.id} className="p-1" style={{ background: v ? (ratio < 0.85 ? 'rgba(80,180,60,.35)' : ratio > 1.2 ? 'rgba(220,80,50,.35)' : undefined) : undefined }}>{v ? <>{fmt(v.p)}<div className="text-[9px] opacity-60">يوم {v.day}</div></> : '—'}</td>; })}</tr>))}</tbody></table></div>
    </Modal>
  );
}


// ============================================================ إعدادات الجرافيك
function GfxPanel() {
  const g = eng(); const st = settings();
  const set = (p: Partial<Settings>) => { saveSettings(p); g.applySettings(); emit(); };
  const setQ = (q: number) => set({ quality: q, ...qualityPreset(q) });
  const Row = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
    <div className="row !grid-cols-1 gap-1 text-sm font-bold">
      <div className="flex flex-wrap items-baseline gap-2"><b className="text-base">{title}</b>{hint && <span className="text-[11px] font-bold opacity-70">{hint}</span>}</div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
  const Seg = ({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) => (
    <button className={`btn ${on ? 'btn-green' : 'btn-dark'} !px-2.5 !py-0.5 text-xs`} onClick={onClick} disabled={disabled}>{label}</button>
  );
  return (
    <Modal title="إعدادات الجرافيك" icon="⚙️" onClose={close} footer="الإعدادات تُحفظ في جهازك وتبقى بعد إغلاق اللعبة. الجودة التلقائية تنزل درجة واحدة على الأكثر كل 20 ثانية، وبحد أقصى 6 مرات في الجلسة — أقفلها لو تحب تظبط كل شيء بيدك.">
      <div className="flex flex-col gap-2">
        <Row title="الجودة التلقائية" hint="تنزل عند البطء وترجع عند السرعة — بخطوات محدودة">
          <Seg on={st.auto} label={st.auto ? 'مفعّلة' : 'مقفلة'} onClick={() => set({ auto: !st.auto })} />
          {st.auto && <span className="chip bg-[#3a2410] text-[#f2c75c]">الدرجة الحالية: {['كاملة', '−15%', '−28%', '−40%'][(g as any).autoLevel ?? 0]}</span>}
          <button className="btn btn-dark !px-2.5 !py-0.5 text-xs" onClick={() => { (g as any).autoLevel = 0; (g as any).autoChanges = 0; g.applySettings(); emit(); }}>أعِد للجودة الكاملة</button>
        </Row>
        <Row title="الجودة العامة" hint="تضبط الدقة والظل ومدى الرؤية مرة واحدة">
          {QUALITY_NAMES.map((n, i) => <Seg key={n} on={st.quality === i} label={n} onClick={() => setQ(i)} />)}
        </Row>
        <Row title="دقّة الرسم" hint={`${Math.round(st.renderScale * 100)}% من دقّة الشاشة`}>
          {[0.5, 0.6, 0.75, 0.85, 1, 1.25].map((v) => <Seg key={v} on={Math.abs(st.renderScale - v) < 0.01} label={`${Math.round(v * 100)}%`} onClick={() => set({ renderScale: v })} />)}
        </Row>
        <Row title="الظلال" hint="إقفالها يوفّر أكثر شيء على الأجهزة الضعيفة">
          {SHADOW_NAMES.map((n, i) => <Seg key={n} on={st.shadows === i} label={n} onClick={() => set({ shadows: i })} />)}
        </Row>
        <Row title="مدى الرؤية (LOD)" hint={`${st.lod} متر — الأبعد منه يختفي داخل الضباب`}>
          {[150, 200, 250, 300, 360, 420].map((v) => <Seg key={v} on={st.lod === v} label={`${v}م`} onClick={() => set({ lod: v })} />)}
        </Row>
        <Row title="رفع الدقة الذكي" hint="يرسم المشهد على دقة أقل ثم يرفعها بمرشّح واعٍ بالحواف + شحذ — يستحق فقط مع دقّة رسم أقل من 100%">
          <Seg on={st.fsr} label={st.fsr ? 'مفعّل' : 'مقفل'} onClick={() => set({ fsr: !st.fsr })} disabled={st.renderScale >= 1} />
          {st.renderScale >= 1 && <span className="text-[11px] opacity-70">اخفض دقّة الرسم أولاً</span>}
        </Row>
        <div className="flex flex-wrap gap-2 pt-1">
          <button className="btn btn-dark text-xs" onClick={() => { resetSettings(); g.applySettings(); emit(); }}>إعدادات المصنع</button>
          <span className="chip bg-[#3a2410] text-[#f2c75c]">الدقة الفعلية: {Math.round(((g as any).pr / Math.min(window.devicePixelRatio || 1, 2)) * 100)}% من الشاشة</span>
        </div>
      </div>
    </Modal>
  );
}


// ============================================================ المهام
function MissionsPanel() {
  const cur = missionIndex();
  return (
    <Modal title="مهام التاجر" icon="📜" onClose={close} footer="كل مهمة تفتح شيئاً: العقود، ثم الفروع، ثم القافلة المنافسة. المكافأة ذهب يُضاف فوراً.">
      <div className="flex flex-col gap-2">
        {MISSIONS.map((m, i) => {
          const done = isDone(i), active = i === cur && !done;
          return (
            <div key={m.id} className="row !grid-cols-[auto_1fr_auto] text-sm font-bold" style={{ background: active ? 'rgba(255,235,170,.85)' : undefined, opacity: done ? 0.65 : 1 }}>
              <span className="text-xl">{done ? '✅' : active ? '▶' : '•'}</span>
              <span><b className="text-base">{i + 1}. {m.title}</b><br /><span className="text-xs opacity-80">{m.desc}</span>
                {m.unlock && <span className="chip mr-2 bg-[#3a2410] text-[#f2c75c]">يفتح: {m.unlock === 'contracts' ? 'العقود' : m.unlock === 'branches' ? 'الفروع' : 'القافلة المنافسة'}</span>}</span>
              <span className="chip bg-[#3f8a2a] px-2 py-1 text-white">{m.reward} ذهب</span>
            </div>);
        })}
      </div>
    </Modal>
  );
}

// ============================================================ خانات الحفظ
function SlotsPanel({ onMenu }: { onMenu: () => void }) {
  const slots = listSlots(); const act = activeSlot();
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [impTarget, setImpTarget] = useState(1);
  return (
    <Modal title="خانات الحفظ" icon="💾" onClose={close} footer="كل خانة لعبة مستقلة. التصدير ينتج ملفاً صغيراً يمكن نقله لجهاز آخر ثم استيراده هنا.">
      <div className="flex flex-col gap-2">
        {slots.map((sl) => (
          <div key={sl.i} className="row !grid-cols-1 gap-2 text-sm font-bold" style={{ background: sl.i === act ? 'rgba(255,235,170,.85)' : undefined }}>
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-base">خانة {sl.i}{sl.i === act ? ' — النشطة' : ''}</b>
              <span className="chip bg-[#3a2410] text-[#f2c75c]">{sl.name || 'فارغة'}</span>
              {!sl.empty && <span className="text-xs opacity-75">{sl.gold} ذهب · اليوم {sl.day}</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button className="btn btn-green !px-2.5 !py-1 text-xs" onClick={() => { saveToSlot(sl.i); import('../game/state').then((m) => m.toast('حُفظت اللعبة في خانة ' + sl.i, 'good')); }}>احفظ هنا</button>
              <button className="btn !px-2.5 !py-1 text-xs" disabled={sl.empty} onClick={() => { if (loadFromSlot(sl.i)) { import('../game/state').then((m) => m.toast('حُمّلت خانة ' + sl.i, 'good')); close(); } }}>حمّل</button>
              <button className="btn btn-dark !px-2.5 !py-1 text-xs" disabled={sl.empty} onClick={() => { const n = prompt('اسم الخانة:', sl.name || `خانة ${sl.i}`); if (n) renameSlot(sl.i, n); }}>تسمية</button>
              <button className="btn btn-dark !px-2.5 !py-1 text-xs" disabled={sl.empty} onClick={() => downloadSlotFile(sl.i)}>تصدير</button>
              <button className="btn btn-dark !px-2.5 !py-1 text-xs" onClick={() => { setImpTarget(sl.i); fileRef.current?.click(); }}>استيراد</button>
              <button className="btn btn-red !px-2.5 !py-1 text-xs" disabled={sl.empty} onClick={() => { if (confirm('حذف خانة ' + sl.i + '؟')) deleteSlot(sl.i); }}>حذف</button>
            </div>
          </div>
        ))}
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          const txt = await f.text();
          const ok = importSlotFile(txt, impTarget);
          import('../game/state').then((m) => m.toast(ok ? 'استُوردت الخانة ' + impTarget : 'ملف غير صالح', ok ? 'good' : 'bad'));
          e.currentTarget.value = '';
        }} />
        <div className="flex flex-wrap gap-2 pt-1">
          <input className="hud-card min-w-[140px] flex-1 px-2 py-1 text-sm font-bold text-white" placeholder="اسم للخانة النشطة" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn text-xs" disabled={!name.trim()} onClick={() => { renameSlot(act, name.trim()); setName(''); }}>سمِّ الخانة</button>
          <button className="btn btn-dark text-xs" onClick={onMenu}>القائمة</button>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================ الإيقاف والمساعدة
function PausePanel({ onMenu }: { onMenu: () => void }) {
  const s = useGame(); const g = eng();
  return (
    <Modal title="قائمة الإيقاف" icon="⏸️" onClose={close}>
      <div className="mx-auto flex max-w-sm flex-col gap-2">
        <button className="btn btn-green !py-3" onClick={close}>▶ متابعة</button>
        <button className="btn !py-3" onClick={() => { g.save(); import('../game/state').then((m) => m.toast('💾 تم الحفظ', 'good')); }}>حفظ اللعبة</button>
        <button className="btn btn-dark !py-3" onClick={() => g.openPanel('missions')}>المهام</button>
        <button className="btn btn-dark !py-3" onClick={() => g.openPanel('slots')}>خانات الحفظ</button>
        <button className="btn btn-dark !py-3" onClick={() => { close(); setTimeout(() => window.dispatchEvent(new Event('hud-edit')), 120); }}>تحرير الواجهة</button>
        <button className="btn btn-dark !py-3" onClick={() => g.openPanel('gfx')}>إعدادات الجرافيك</button>
        <button className="btn btn-dark !py-3" onClick={() => g.openPanel('help')}>التحكم والمساعدة</button>
        <button className="btn btn-dark !py-3" onClick={() => { S.muted = !S.muted; setMuted(S.muted); emit(); }}>{s.muted ? 'الصوت مغلق' : 'الصوت يعمل'}</button>
        <button className="btn btn-red !py-3" onClick={() => { g.returnToMenu(); onMenu(); }}>القائمة الرئيسية</button>
        <button className="btn btn-red !py-2 !text-xs" onClick={() => { if (confirm('حذف الحفظ نهائياً؟')) { resetSave(); import('../game/state').then((m) => m.toast('حُذف الحفظ', 'warn')); } }}>حذف الحفظ</button>
      </div>
    </Modal>
  );
}
export function HelpContent() {
  const keys: [string, string][] = [['W A S D / الأسهم', 'المشي والقيادة'], ['الفأرة (انقر على اللعبة)', 'تدوير الكاميرا'], ['Shift', 'الركض / جري الحصان السريع'], ['E', 'الإجراء الرئيسي (التقاط، تحدّث، ركوب، وضع في العربة، دخول المبنى)'], ['F', 'الإجراء الثانوي (أخذ صندوق من العربة، إصلاح العجلة)'], ['Q', 'ضع/ارمِ الصندوق الذي بيدك'], ['Space', 'فرامل العربة'], ['M', 'الخريطة'], ['J', 'دفتر الأسعار'], ['H', 'هذه الصفحة'], ['Esc', 'قائمة الإيقاف']];
  const Sec = ({ id, title, icon, children }: { id: string; title: string; icon: string; children: React.ReactNode }) => (
    <section id={`help-${id}`} className="mb-3 rounded-xl border-2 border-[#8a5a2a]/35 bg-white/35 p-2">
      <h3 className="mb-1 flex items-center gap-1.5 text-base font-black text-[#5a2a0c]"><Ico e={icon} t={title} /> {title}</h3>
      <div className="space-y-1 text-sm font-bold leading-relaxed">{children}</div>
    </section>
  );
  const Where = ({ children }: { children: React.ReactNode }) => (
    <p className="rounded-lg bg-[#3a2410]/10 px-2 py-1 text-[12px] font-black text-[#5a2a0c]">أين تجده: {children}</p>
  );
  const nav: [string, string][] = [['idea', 'فكرة اللعبة'], ['market', 'السوق'], ['mill', 'التصنيع'], ['contracts', 'العقود'], ['loan', 'القروض'], ['routes', 'المسارات'], ['cart', 'العربة'], ['horse', 'الحصان'], ['hq', 'الترقيات'], ['branches', 'الفروع'], ['road', 'الطرق'], ['money', 'الأسعار'], ['save', 'الحفظ'], ['hud', 'الواجهة'], ['gfx', 'الجرافيك'], ['keys', 'التحكم']];
  return (
    <div className="text-sm font-bold">
      <div className="mb-2 flex flex-wrap gap-1">
        {nav.map(([id, t]) => <button key={id} className="rounded-full border border-[#8a5a2a]/50 bg-white/50 px-2 py-0.5 text-[11px] font-black text-[#5a2a0c]" onClick={() => document.getElementById(`help-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t}</button>)}
      </div>

      <Sec id="idea" title="فكرة اللعبة في سطرين" icon="🏰">
        <p>أنت تاجر يبدأ بثلاثمئة ذهب وعربة وحصان. تشتري سلعة رخيصة من مدينة تنتجها، وتحملها إلى مدينة تحتاجها، وتبيعها بغلاء. الفرق بين سعر الشراء وسعر البيع هو ربحك، وهدفك أن تصبح «أمير التجار»: ثروة {fmt(WIN_WORTH)} ذهب وفرع في كل مدينة من المدن الست.</p>
        <p>الوقت يمشي: كل يوم سوق يتغيّر، والطرق فيها لصوص وذئاب وأمطار. خطط للرحلة قبل أن تنطلق.</p>
      </Sec>

      <Sec id="market" title="السوق — ما هو وأين" icon="⚖️">
        <p>السوق كشك كبير بمظلة مخططة في <b>ساحة كل مدينة</b>، والتاجر واقف خلف منصّته. اقترب منه حتى يظهر زر <b>E</b> «تحدّث مع التاجر» واضغطه — أو اضغط زر السوق في الواجهة عند وصولك.</p>
        <p>داخل اللوحة ثلاثة تبويبات: <b>اشترِ</b> (السلع التي تنتجها المدينة تكون أرخص)، <b>بِع</b> (السلع التي تحتاجها تكون أغلى)، و<b>عقود</b> (تسليم عقود هذه المدينة).</p>
        <p>الصندوق الذي تشتريه يظهر <b>بين يديك</b>. حمله إلى العربة (قف عندها واضغط E)، أو امشِ به إن كانت المسافة قصيرة.</p>
        <Where>ساحة كل مدينة — الكشك ذو المظلة، والتاجر تحته. على الخريطة (M) المدن دوائر، والمدينة القريبة مكتوب اسمها أعلى الشاشة.</Where>
      </Sec>

      <Sec id="mill" title="التصنيع — قمح ← دقيق ← خبز" icon="🏭">
        <p>بدل أن تبيع القمح كما هو، حوّله: <b>قمحان ← دقيق</b>، ثم <b>دقيق ← خبزان</b>. التحويل يكلّف ذهباً ونصف ساعة، لكن الخبز يُباع في المدن العطشى للطعام بضعف قيمة القمح الخام — وهذا ربح لا يعتمد على فرق السعر بين مدينة ومدينة فقط.</p>
        <p>المدخلات تؤخذ من <b>يديك</b>، والمخرجات تظهر في يدك. الطاحونة موجودة في المدن التي تنتج القمح، والفرن في كل مدينة. الدقيق والخبز يفسدان أسرع من القمح، فلا تخزّنهما طويلاً.</p>
        <Where>افتح سوق أي مدينة ← تبويب «المعمل». أمام كل وصفة ترى أجرة التحويل وسعر بيع الناتج هنا وصافي الدورة قبل أن تضغط.</Where>
      </Sec>

      <Sec id="contracts" title="العقود" icon="📜">
        <p>العقد طلب مكتوب: «سلّم 4 قمح إلى حصن الحديد مقابل 260 ذهباً قبل يومين». مبلغه ثابت، فقد يكون أفضل من السوق وقد يكون أسوأ — قارن قبل أن تقبل. تقبل أربعة عقود كحد أقصى في وقت واحد.</p>
        <p>بعد القبول يظهر <b>مؤشر على المدينة</b> في العالم بسهم ومسافة. سلّم البضاعة في تبويب «عقود» داخل سوق المدينة المقصودة.</p>
        <p>احترس: <b>التاجر المنافس</b> يمرّ بمدن الممالك ويخطف عقوداً من لوحاتها — اللوحة تعرض كم عقداً خطف حتى الآن. العقود التي تفتحها سمعة المدينة العالية (40+) حصرية لك ولا يستطيع أخذها.</p>
        <Where>لوحة الإعلانات الخشبية في ساحة كل مدينة (قف أمامها واضغط E). تُفتح بعد إتمام مهمة «بِع بربح».</Where>
      </Sec>

      <Sec id="loan" title="القروض والرهن" icon="🏦">
        <p>البنك يقرضك حتى 1500 ذهب لتوسّع تجارتك، لكن القرض ليس مجانياً: <b>فائدة 5% كل يوم</b> تُضاف على أصل الدَّين، و<b>مهلة سداد 3 أيام</b> من آخر قرض. إذا انتهت المهلة ولم تسدّد، يحجز البنك <b>عربتك وحصانك</b> — لا تحميل ولا سفر — وتخسر سمعة في كل مدينة، حتى تسدّد.</p>
        <p>القرض مفيد لشراء أول عربة أقوى أو فتح فرع مبكراً، لكن الفائدة اليومية تلتهم ربح الرحلات الطويلة. راقب الدَّين في الواجهة: يظهر معك المهلة المتبقية.</p>
        <Where>مقر النقابة في الوادي الأخضر ← تبويب «البنك». العربة المحجوزة تعود فور سداد كامل الدَّين.</Where>
      </Sec>

      <Sec id="routes" title="مسارات التجارة المحفوظة" icon="🔁">
        <p>المسار وصفة رحلة: «اشترِ 2 قمح من الوادي الأخضر وبِعهما في حصن الحديد». إذا شغّلته، ينفّذ اللعبة الدورة كلما مرّ وقت السفر الكامل: يشتري بالأسعار الحقيقية من مخزون السوق الحقيقي، ويسافر، ويبيع، ويحرّك السوق ضدك مثل أي تاجر.</p>
        <p>المخاطر حقيقية: 12% أن يضيع جزء من الحمولة على الطريق (40% إذا كان الطريق مقفلاً)، والوقت الذي يمضي لا يعود — عقودك لها مواعيد. لذلك القرار: هل تدير الرحلة بنفسك لتربح أكثر وتسلّم عقودك، أم تترك المسار يعمل وتنشغل بغيره؟</p>
        <Where>مقر النقابة ← تبويب «مسارات التجارة». يحتاج عربة غير محجوزة، ولكل مسار زر تشغيل وإيقاف وسجل دورات وأرباح.</Where>
      </Sec>

      <Sec id="cart" title="العربة والحصان" icon="🛒">
        <p>العربة تحمل الصناديق وتنقلك أسرع، لكنها لا تسير في الماء ولا فوق الجبال الوعرة. اقترب واضغط <b>E</b> لتركب، و<b>Space</b> للفرامل. الوزن الزائد يبطّئها، والجري السريع (Shift) يستهلك نشاط الحصان.</p>
        <p>إذا انكسرت عجلة (حادث على الطريق): انزل واضغط <b>E</b> عند العربة عدة مرات حتى تُصلحها.</p>
        <p>الحصان له ثلاث قدرات: سرعة السير، ومضاعف الجري، ومخزون التحمّل — كلها ترتفع من مقر النقابة.</p>
        <Where>عربتك تبدأ بجانبك في الوادي الأخضر، وتبقى حيث تركتها. على الخريطة (M) تظهر كمربع برتقالي.</Where>
      </Sec>

      <Sec id="horse" title="ترقيات الحصان" icon="🐎">
        <p>أربع ترقيات (من حصان عادي إلى حصان الملوك). كل ترقية ترفع ثلاثة أرقام معاً: سرعة السير (1 → 1.68)، مضاعف الجري (1.45 → 1.72)، ومخزون التحمّل (1 → 1.78) الذي يبطّئ نفاد نشاط الحصان ويسرّع استعادته. من الدرجة الثالثة تسير بحصانين في الفريق.</p>
        <Where>مقر نقابة التجار في الوادي الأخضر ← تبويب «الترقيات» ← صف «الخيل».</Where>
      </Sec>

      <Sec id="hq" title="مقر النقابة والترقيات" icon="🏛️">
        <p>في الوادي الأخضر مبنى النقابة (اللافتة الذهبية). داخله أربعة تبويبات: <b>الترقيات</b> (سعة العربة، الخيل، قوة الذراعين لتحمل أكثر، مهارة المساومة، رخصة التجارة، فانوس العربة)، <b>الفروع</b>، <b>البنك</b> (قرض وسمعة)، و<b>الإحصائيات</b>.</p>
        <Where>مبنى النقابة في ساحة الوادي الأخضر — اقترب واضغط E.</Where>
      </Sec>

      <Sec id="branches" title="فروع الشركة" icon="🏪">
        <p>الفرع ينتج سلعة المدينة ويخزّنها لك كل عدة ساعات، فتأخذها مجاناً (أو بسعر تكلفة) وتبيعها في مدينة أخرى. الفروع هي شرط الفوز، وكل فرع يحتاج أرضاً في المدينة وذهباً.</p>
        <Where>من مقر النقابة ← تبويب «الفروع»، أو من قطعة الأرض المعلّمة في المدينة نفسها.</Where>
      </Sec>

      <Sec id="road" title="الطرق: أحداث وخطر" icon="⚔️">
        <p>على الطرق تقابلك أحداث: لصوص يطلبون إتاوة، ذئاب، دوريات، شجرة ساقطة، عربة مزارع مكسورة، ساحر عجوز، مزار إله التجارة، ومسافرون. بعضها يعطيك ذهباً أو سمعة، وبعضها يأخذ. كل حدث له اختيارات مكتوبة، والاختيار يغيّر النتيجة.</p>
        <p>في المطر والثلج والضباب والليل قد يفزع حصانك: تهدّئه (نصف ساعة)، أو تدفعه (سرعة أو عجلة مكسورة)، أو تنزل وتمشي بجانبه.</p>
        <p>أحياناً يُقفل طريق بسبب حادث — الحواجز ظاهرة على الأرض، والطريق البديل أطول.</p>
      </Sec>

      <Sec id="money" title="الأسعار والسمعة والطقس" icon="💰">
        <p>سعر كل سلعة يتحرك مع مخزون المدينة وأحداث السوق (غلاء، رخص، حصار) والطقس (المطر يرفع القمح، الثلج يرفع الحطب والفراء). دفتر الأسعار (J) يحفظ آخر سعر رأيته في كل مدينة — لا يعرف الغيب، لكنه يكفي للمقارنة.</p>
        <p>عندك رقمان للسمعة: <b>سمعتك العامة</b> (تظهر أعلى الشاشة) وهي سمعتك كتاجر في كل الممالك، و<b>سمعة كل مدينة</b> على حدة (تظهر بجانب اسم المدينة في الواجهة، وفي سوق المدينة). الاثنتان تخفضان سعر الشراء وترفعان سعر البيع، لكن سمعة المدينة هي الأثقل: عند 40+ تفتح عقوداً حصرية، والناس في ساحة تلك المدينة يكلمونك بحسبها — مدحاً أو جفاءً. تزيد بالعقود والتسليم في وقتها والتبرعات، وتنقص بالمهل الفائتة والقروض المتعثرة.</p>
        <Where>دفتر الأسعار: زر «دفتر» في الواجهة أو حرف J. أخبار السوق تظهر في شريط الرسائل ويسردها المنادي في الساحة.</Where>
      </Sec>

      <Sec id="save" title="الحفظ والخانات" icon="💾">
        <p>أربع خانات حفظ، كل واحدة لعبة مستقلة باسمها. الحفظ التلقائي يعمل كل دقيقة وعند النوم في النزل. «تصدير» ينتج ملفاً صغيراً تنقله لجهاز آخر، و«استيراد» يقرأه.</p>
        <Where>قائمة الإيقاف (Esc) ← «خانات الحفظ»، أو من القائمة الرئيسية قبل بدء اللعب.</Where>
      </Sec>

      <Sec id="hud" title="محرر الواجهة" icon="🎛️">
        <p>كل صناديق الشاشة (الذهب، الخريطة، الأزرار، العصا، بطاقة الحمل) يمكن تحريكها وتصغيرها وتخفيف شفافيتها: افتح قائمة الإيقاف ← «تعديل الواجهة»، ثم اسحب أي صندوق لمكانه. المواضع تُحفظ على جهازك وتبقى داخل الشاشة مهما تغيّر مقاسها.</p>
        <Where>قائمة الإيقاف (Esc) ← «تعديل الواجهة».</Where>
      </Sec>

      <Sec id="gfx" title="إعدادات الجرافيك" icon="⚙️">
        <p>خمس درجات جودة جاهزة، ودقّة رسم (نسبة من دقّة الشاشة)، والظلال، ومدى الرؤية، و«رفع الدقة الذكي» الذي يرسم على دقة أقل ثم يرفعها بمرشّح. الجودة التلقائية تنزل درجة عند البطء وتعود عند التحسّن — أقفلها إن أردت التحكم بيدك. الإعدادات تُحفظ على جهازك.</p>
        <Where>قائمة الإيقاف ← «إعدادات الجرافيك».</Where>
      </Sec>

      <Sec id="keys" title="التحكم" icon="🎮">
        <div className="grid gap-1 sm:grid-cols-2">{keys.map(([k, v]) => <div key={k} className="row grid-cols-[auto_1fr]"><kbd className="rounded-md bg-[#3a2410] px-2 py-0.5 text-[#f2c75c]">{k}</kbd><span>{v}</span></div>)}</div>
        <p className="mt-1 text-xs opacity-80">على الجوال: عصا التحكم أسفل اليسار، اسحب على الشاشة لتدوير الكاميرا، وأزرار E / F تظهر عند وجود إجراء. كل شيء في الواجهة يعمل باللمس.</p>
      </Sec>

      <Sec id="goal" title="كيف تربح" icon="🏆">
        <p>اجمع ثروة {fmt(WIN_WORTH)} ذهب وافتح فرعاً في كل مدينة من الست. الثروة = الذهب + قيمة العربة والترقيات + البضاعة − الدَّين. المهام القصصية على اليسار تفتح الميزات واحدة واحدة: العقود، ثم الفروع، ثم القافلة المنافسة.</p>
      </Sec>
    </div>
  );
}
function HelpPanel() {
  const back = () => { S.panel = S.panelBack ?? null; S.panelBack = null; emit(); };
  return <Modal title="طريقة اللعب" icon="📖" onClose={back} wide footer="افتح هذه الصفحة في أي وقت من زر «؟» أعلى أي لوحة، أو من زر المساعدة في الواجهة، أو بحرف H."><HelpContent /></Modal>;
}
function WinPanel() {
  return (
    <Modal title="أنت أمير التجار!" icon="🏆" onClose={close}>
      <div className="text-center text-lg font-black"><p className="mb-3">بلغتَ ثروة {fmt(netWorth())} ذهب وفتحتَ فروعاً في الممالك الست. تُنشَد أسماؤك في الأسواق من الواحة إلى بوابة الصقيع!</p><p className="text-sm opacity-80">يمكنك متابعة اللعب بحرية وتحقيق المزيد.</p>
        <div className="mt-3 text-sm">اليوم {day()} · {clockText()}</div></div>
    </Modal>
  );
}

export function Panels({ onMenu }: { onMenu: () => void }) {
  const s = useGame();
  switch (s.panel) {
    case 'trade': return <TradePanel />;
    case 'hq': return <HQPanel />;
    case 'inn': return <InnPanel />;
    case 'board': return <BoardPanel />;
    case 'branch': return <BranchPanel />;
    case 'map': return <MapPanel />;
    case 'ledger': return <LedgerPanel />;
    case 'pause': return <PausePanel onMenu={onMenu} />;
    case 'gfx': return <GfxPanel />;
    case 'missions': return <MissionsPanel />;
    case 'slots': return <SlotsPanel onMenu={onMenu} />;
    case 'help': return <HelpPanel />;
    case 'win': return <WinPanel />;
    default: return null;
  }
}
void saveGame; void CART_CAP;
