// ============================================================
//  إعدادات الجرافيك: تُحفظ في الجهاز وتبقى بين الجلسات
// ============================================================
export interface Settings {
  /** جودة تلقائية: تنزل درجة أو درجتين عند البطء وترجع، لا مع كل إطار */
  auto: boolean;
  /** الجودة العامة 0=منخفض 1=متوسط 2=عالي 3=أقصى */
  quality: number;
  /** دقّة الرسم 0.5 – 1.5 (مضروبة في دقّة الشاشة) */
  renderScale: number;
  /** الظلال 0=إيقاف 1=منخفض 2=متوسط 3=عالي */
  shadows: number;
  /** مدى الرؤية بالأمتار (LOD + حدّ الضباب) */
  lod: number;
  /** رفع الدقة الذكي (EASU+RCAS مبسّط) — مفيد فقط مع دقّة رسم أقل من 100% */
  fsr: boolean;
}

const KEY = 'tajer.settings.v1';

// البداية على «متوسط» في كل شيء: جودة عامة، دقة رسم، ظل، ومدى رؤية
export const DEFAULTS: Settings = { auto: true, quality: 1, renderScale: 0.85, shadows: 1, lod: 230, fsr: false };

function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* لا تخزين متاح */ }
  return { ...DEFAULTS };
}

let cur: Settings = read();
export const settings = () => cur;

export function saveSettings(patch: Partial<Settings>) {
  cur = { ...cur, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* لا تخزين متاح */ }
  return cur;
}

export function resetSettings() {
  cur = { ...DEFAULTS };
  try { localStorage.removeItem(KEY); } catch { /* لا تخزين متاح */ }
  return cur;
}

/** مقادير مشتقة من الجودة العامة، تُستخدم كبداية عند تغييرها */
export const QUALITY_NAMES = ['منخفضة', 'متوسطة', 'عالية', 'أقصى'];
export const SHADOW_NAMES = ['مقفلة', 'منخفضة', 'متوسطة', 'عالية'];
export function qualityPreset(q: number): Pick<Settings, 'renderScale' | 'shadows' | 'lod'> {
  if (q <= 0) return { renderScale: 0.7, shadows: 1, lod: 180 };
  if (q === 1) return { renderScale: 0.85, shadows: 1, lod: 230 };
  if (q === 2) return { renderScale: 1, shadows: 2, lod: 300 };
  return { renderScale: 1.25, shadows: 3, lod: 360 };
}
