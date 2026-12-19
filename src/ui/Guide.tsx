import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { S, useGame } from '../game/state';
import { GUIDE, guideStep, skipGuide } from '../game/guide';
import type { Game } from '../game/engine';
import { Ico, plain } from './emoji';
import { useViewport } from './layout';

const eng = () => S.engine as Game;

// ============================================================
//  المؤشرات: سهم على الهدف + مسافة حيّة، ويتحوّل لسهم على حافة الشاشة
//  حين يكون الهدف خارج الرؤية. يظهر ويختفي وحده مع أهداف اللعبة.
// ============================================================
const _v = new THREE.Vector3();

export function PingLayer() {
  const s = useGame();
  const host = useRef<HTMLDivElement>(null);
  const key = s.pings.map((p) => p.id).join('|');

  useEffect(() => {
    const el = host.current; if (!el) return;
    let raf = 0;
    type Node = { wrap: HTMLDivElement; arrow: HTMLDivElement; dist: HTMLElement };
    const nodes = new Map<string, Node>();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const g = eng(); if (!g || !g.camera) return;
      const W = window.innerWidth, H = window.innerHeight;
      const seen = new Set<string>();
      for (const p of S.pings) {
        seen.add(p.id);
        let n: Node | undefined = nodes.get(p.id);
        if (!n) {
          const wrap = document.createElement('div');
          wrap.className = 'ping';
          const arrow = document.createElement('div'); arrow.className = 'ping-arrow';
          const chip = document.createElement('div'); chip.className = 'ping-chip';
          chip.innerHTML = `<span class="ping-ico emo"></span><span class="ping-lbl"></span>`;
          const dist = document.createElement('span'); dist.className = 'ping-dist';
          chip.appendChild(dist);
          wrap.appendChild(arrow); wrap.appendChild(chip);
          el.appendChild(wrap);
          n = { wrap, arrow, dist };
          nodes.set(p.id, n);
          (chip.querySelector('.ping-ico') as HTMLElement).textContent = p.icon;
          (chip.querySelector('.ping-lbl') as HTMLElement).textContent = plain(p.label);
        }
        _v.set(p.x, 1.9, p.z);
        _v.project(g.camera);
        const behind = _v.z > 1;
        const cur = n;
        const d = Math.hypot(p.x - g.pl.x, p.z - g.pl.z);
        cur.dist.textContent = `${Math.round(d)}م`;
        let sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H;
        // هامش يحسب عرض الشريحة نفسها حتى لا تُقصّ عند الحافة
        const hw = (cur.wrap.offsetWidth || 120) / 2 + 8, hh = (cur.wrap.offsetHeight || 30) / 2 + 20;
        const marginX = hw, marginY = hh;
        const off = behind || sx < marginX || sx > W - marginX || sy < marginY || sy > H - marginY;
        if (behind) { sx = W - sx; sy = H - sy; }
        let ang = 0;
        if (off) {
          const cx = W / 2, cy = H / 2;
          let dx = sx - cx, dy = sy - cy;
          if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) dy = -1;
          const k = Math.min((W / 2 - marginX) / Math.max(1e-3, Math.abs(dx)), (H / 2 - marginY) / Math.max(1e-3, Math.abs(dy)));
          sx = cx + dx * k; sy = cy + dy * k;
          ang = Math.atan2(dy, dx) + Math.PI / 2;
        }
        cur.wrap.style.transform = `translate(-50%,-50%) translate(${Math.round(sx)}px,${Math.round(sy)}px)`;
        cur.wrap.style.opacity = '1';
        cur.arrow.style.transform = `rotate(${ang}rad)`;
        cur.arrow.style.display = off ? 'block' : 'none';
        cur.wrap.classList.toggle('ping-edge', off);
      }
      for (const [id, n] of nodes) if (!seen.has(id)) { n.wrap.remove(); nodes.delete(id); }
    };
    loop();
    return () => { cancelAnimationFrame(raf); el.innerHTML = ''; };
  }, [key]);

  if (!s.pings.length) return null;
  return <div ref={host} className="pointer-events-none fixed inset-0 z-[24]" dir="rtl" />;
}

// ============================================================
//  بطاقة الدليل: تظهر أثناء الافتتاحية فقط، وتُخفى مع أي لوحة أو حوار.
//  لا تستخدم الرسائل العائمة إطلاقاً حتى لا تزاحم تلميحات المهام.
// ============================================================
export function GuideCard({ width }: { width: number }) {
  const s = useGame();
  const v = useViewport();
  const st = guideStep();
  if (!st || s.panel || s.dialog || s.screen !== 'play') return null;
  const g = eng();
  const t = g ? st.target(g) : null;
  const d = t && g ? Math.round(Math.hypot(t.x - g.pl.x, t.z - g.pl.z)) : 0;
  const n = s.guide.i + 1;
  return (
    <div className="hud-card pointer-events-auto" dir="rtl" style={{ padding: v.compact ? '4px 8px' : '6px 10px', width, borderColor: '#f2c75c' }}>
      <div className="flex items-center gap-1.5 font-black text-[#f2c75c]" style={{ fontSize: v.compact ? 11 : 13 }}>
        <Ico e="🧭" t="دليل" mode="short" /> دليل البداية {n}/{GUIDE.length}
        <span className="mr-auto rounded-full bg-[#3a2410] px-2 text-[#f2c75c]" style={{ fontSize: v.compact ? 10 : 12 }}>{d}م</span>
      </div>
      <div className="font-black text-white" style={{ fontSize: v.compact ? 12 : 14 }}>{plain(st.title)}</div>
      <div className="font-bold text-[#e8d4a0]" style={{ fontSize: v.compact ? 10.5 : 12, lineHeight: 1.35 }}>{plain(st.hint)}</div>
      <button className="mt-1 rounded-md border border-[#b8893a]/60 bg-black/30 px-2 py-0.5 font-bold text-[#e8d4a0]" style={{ fontSize: v.compact ? 10 : 11 }} onClick={skipGuide}>تخطّي الدليل</button>
    </div>
  );
}
