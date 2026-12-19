export const Input = {
  keys: new Set<string>(),
  pressed: new Set<string>(),
  joy: { x: 0, y: 0 },
  look: { dx: 0, dy: 0 },
  run: false,
  locked: false,
  dragging: false,
  touch: false,
  down(code: string) { return this.keys.has(code); },
  take(code: string) { const r = this.pressed.has(code); this.pressed.delete(code); return r; },
  press(code: string) { this.pressed.add(code); },
  axisX() { let x = this.joy.x; if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1; if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1; return Math.max(-1, Math.min(1, x)); },
  axisY() { let y = this.joy.y; if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1; if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1; return Math.max(-1, Math.min(1, y)); },
  sprint() { return this.run || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); },
  clear() { this.keys.clear(); this.pressed.clear(); this.joy.x = 0; this.joy.y = 0; this.look.dx = 0; this.look.dy = 0; },
};
export function bindInput(canvas: HTMLElement) {
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) Input.pressed.add(e.code);
    Input.keys.add(e.code);
  };
  const ku = (e: KeyboardEvent) => { Input.keys.delete(e.code); };
  const mm = (e: MouseEvent) => { if (Input.locked || Input.dragging) { Input.look.dx += e.movementX; Input.look.dy += e.movementY; } };
  const md = (e: MouseEvent) => { if (e.target === canvas) { Input.dragging = true; if (!Input.locked && e.button === 0 && !Input.touch) canvas.requestPointerLock?.(); } };
  const mu = () => { Input.dragging = false; };
  const pl = () => { Input.locked = document.pointerLockElement === canvas; };
  const blur = () => Input.clear();
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('mousemove', mm);
  window.addEventListener('mousedown', md); window.addEventListener('mouseup', mu); document.addEventListener('pointerlockchange', pl); window.addEventListener('blur', blur);
  const cm = (e: Event) => e.preventDefault(); canvas.addEventListener('contextmenu', cm);
  // لمس الشاشة: السحب في الجانب الأيمن يدير الكاميرا
  let lookId = -1, lx = 0, ly = 0;
  const ts = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) { if (t.target === canvas && lookId < 0) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } } Input.touch = true; };
  const tm = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === lookId) { Input.look.dx += (t.clientX - lx) * 1.4; Input.look.dy += (t.clientY - ly) * 1.4; lx = t.clientX; ly = t.clientY; } };
  const te = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === lookId) lookId = -1; };
  canvas.addEventListener('touchstart', ts, { passive: true }); canvas.addEventListener('touchmove', tm, { passive: true }); canvas.addEventListener('touchend', te); canvas.addEventListener('touchcancel', te);
  return () => {
    window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('mousemove', mm);
    window.removeEventListener('mousedown', md); window.removeEventListener('mouseup', mu); document.removeEventListener('pointerlockchange', pl); window.removeEventListener('blur', blur);
    canvas.removeEventListener('contextmenu', cm);
  };
}
