import { useEffect, useRef, useState } from 'react';
import { useGame, S, emit } from './game/state';
import { loadTextures } from './game/textures';
import { Game } from './game/engine';
import { Loading, MainMenu, HUD, DialogBox, useTouchDetect } from './ui/Hud';
import { useViewport } from './ui/layout';
import { Panels, HelpContent } from './ui/Panels';
import { Modal } from './ui/atoms';

let game: Game | null = null;
let booting = false;

export default function App() {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = useGame();
  const [help, setHelp] = useState(false);
  const [err, setErr] = useState('');
  const v = useViewport();
  useTouchDetect();
  useEffect(() => {
    // كل لمسة داخل اللعبة ملك للعبة: لا تمرير للصفحة، لا تكبير، لا قائمة ضغط طويل.
    // الاستثناء الوحيد: مناطق التمرير داخل اللوحات.
    const scrollable = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.panel-body, .scroll, input, textarea, select');
    const block = (e: TouchEvent) => { if (!scrollable(e.target)) e.preventDefault(); };
    const ctx = (e: Event) => { if (!scrollable(e.target)) e.preventDefault(); };
    document.addEventListener('touchmove', block, { passive: false });
    document.addEventListener('gesturestart', ctx as EventListener);
    document.addEventListener('contextmenu', ctx);
    document.addEventListener('dblclick', ctx);
    return () => {
      document.removeEventListener('touchmove', block);
      document.removeEventListener('gesturestart', ctx as EventListener);
      document.removeEventListener('contextmenu', ctx);
      document.removeEventListener('dblclick', ctx);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.ui = v.compact ? 'compact' : 'full';
    document.documentElement.style.setProperty('--gap', `${v.gap}px`);
    document.documentElement.style.setProperty('--vw', `${v.w}px`);
    document.documentElement.style.setProperty('--vh', `${v.h}px`);
  }, [v.compact, v.gap, v.w, v.h]);
  useEffect(() => {
    if (booting || !ref.current) return; booting = true;
    (async () => {
      try {
        await loadTextures((p) => { S.loadProgress = p * 0.25; (S as any).loadMsg = 'تحميل الخامات (Poly Haven)…'; emit(); });
        game = new Game(ref.current!);
        await game.init((p, msg) => { S.loadProgress = 0.25 + p * 0.75; (S as any).loadMsg = msg; emit(); });
        S.screen = 'menu'; emit();
      } catch (e: any) { console.error(e); setErr(String(e?.message || e)); }
    })();
  }, []);
  return (
    <div className="fixed inset-0" dir="rtl">
      <canvas ref={ref} className="game" tabIndex={0} />
      {err && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-6 text-center text-lg font-bold text-red-300">حدث خطأ أثناء التحميل: {err}<br />جرّب تحديث الصفحة أو استخدام متصفح يدعم WebGL.</div>}
      {s.screen === 'loading' && <Loading />}
      {s.screen === 'menu' && <MainMenu onHelp={() => setHelp(true)} />}
      {s.screen === 'play' && <><HUD /><DialogBox /><Panels onMenu={() => emit()} /></>}
      {help && s.screen === 'menu' && <Modal title="طريقة اللعب" icon="📖" onClose={() => setHelp(false)} wide><HelpContent /></Modal>}
    </div>
  );
}
