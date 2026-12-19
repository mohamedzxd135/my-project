import { S, emit, exportSave, applySave, newGame } from './state';

// ============================================================
//  ثلاث خانات حفظ + تصدير/استيراد ملف
// ============================================================
const KEY = (i: number) => `tajer.slot${i}.v1`;
const ACTIVE = 'tajer.slot.active';
export const SLOT_COUNT = 3;

export interface SlotInfo { i: number; name: string; at: string; gold: number; day: number; empty: boolean }

function readSlot(i: number): { name?: string; at?: string; state?: any } | null {
  try { const raw = localStorage.getItem(KEY(i)); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export function listSlots(): SlotInfo[] {
  const out: SlotInfo[] = [];
  for (let i = 1; i <= SLOT_COUNT; i++) {
    const d = readSlot(i);
    if (!d) { out.push({ i, name: '', at: '', gold: 0, day: 1, empty: true }); continue; }
    const st = d.state || {};
    out.push({ i, name: d.name || `خانة ${i}`, at: d.at || '', gold: Math.round(st.gold || 0), day: Math.floor((st.hours || 0) / 24) + 1, empty: false });
  }
  return out;
}

export function activeSlot(): number {
  try { const v = Number(localStorage.getItem(ACTIVE)); return v >= 1 && v <= SLOT_COUNT ? v : 1; } catch { return 1; }
}
export function setActiveSlot(i: number) { try { localStorage.setItem(ACTIVE, String(i)); } catch { /* */ } emit(); }

export function saveToSlot(i: number, name?: string) {
  try {
    const prev = readSlot(i);
    const payload = { name: name ?? prev?.name ?? `خانة ${i}`, at: new Date().toISOString(), state: JSON.parse(exportSave()).state };
    localStorage.setItem(KEY(i), JSON.stringify(payload));
    setActiveSlot(i);
    return true;
  } catch { return false; }
}

export function loadFromSlot(i: number): boolean {
  const d = readSlot(i); if (!d) return false;
  const ok = applySave({ state: d.state }) !== null;
  if (ok) setActiveSlot(i);
  return ok;
}

export function deleteSlot(i: number) {
  try { localStorage.removeItem(KEY(i)); } catch { /* */ }
  emit();
}

export function renameSlot(i: number, name: string) {
  const d = readSlot(i); if (!d) return;
  try { localStorage.setItem(KEY(i), JSON.stringify({ ...d, name: name.slice(0, 24) })); } catch { /* */ }
  emit();
}

/** ملف حفظ صغير قابل للنقل بين الأجهزة */
export function downloadSlotFile(i: number) {
  const d = readSlot(i) || { state: JSON.parse(exportSave()).state };
  const blob = new Blob([JSON.stringify({ game: 'tajer-al-mamalek', version: 1, name: d.name, at: d.at, state: d.state })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tajer-${(d.name || 'save').replace(/[^\w\u0600-\u06FF-]+/g, '_')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function importSlotFile(text: string, i: number): boolean {
  try {
    const d = JSON.parse(text);
    if (!d || !d.state) return false;
    localStorage.setItem(KEY(i), JSON.stringify({ name: d.name || `مستورد ${i}`, at: new Date().toISOString(), state: d.state }));
    setActiveSlot(i);
    return true;
  } catch { return false; }
}

/** بدء لعبة جديدة في خانة محددة */
export function startNewInSlot(i: number) { newGame(); saveToSlot(i); S.screen = 'play'; emit(); }
