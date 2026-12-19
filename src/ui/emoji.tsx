// ============================================================
//  الرموز التعبيرية: كشف مرة واحدة هل الجهاز يرسمها فعلاً،
//  وإن لم يرسمها نعرض كلمة قصيرة بدل مربع فارغ.
//  يمكن فرض الحالة يدوياً: data-emoji="0" على <html> يفرض البديل النصي،
//  و data-emoji="1" يفرض الرموز (مفيد لمن يفضّل النص).
// ============================================================
// عيّنة من الرموز المستخدمة فعلاً في الواجهة: إن فشل أي واحد منها نعتبر الجهاز بلا رموز
const SAMPLE = ['\u{1F4B0}', '\u{1F6D2}', '\u{1F4DC}', '\u{1F4CD}', '\u2B50', '\u{1F5D3}\uFE0F', '\u{1F434}', '\u2696\uFE0F', '\u{1F3F0}', '\u{1F4E6}'];
// حرف من منطقة الاستخدام الخاص: لا خط يرسمه، فيُعطي شكل "الحرف المفقود" الذي نقارن به
const MISSING = '\uE000';
let cached: boolean | null = null;

function ink(ctx: CanvasRenderingContext2D, ch: string) {
  ctx.clearRect(0, 0, 28, 28);
  ctx.font = '20px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Noto Emoji",sans-serif';
  ctx.textBaseline = 'top'; ctx.fillStyle = '#000'; ctx.fillText(ch, 1, 1);
  const d = ctx.getImageData(0, 0, 28, 28).data;
  let count = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 20) { count++; hash = (hash * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13 + d[i + 3] * 3) | 0; }
  }
  return { count, hash };
}

export function emojiOk(): boolean {
  const forced = typeof document !== 'undefined' ? document.documentElement.dataset.emoji : undefined;
  if (forced === '0') return false;
  if (forced === '1') return true;
  if (cached !== null) return cached;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 28;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) { cached = true; return cached; }
    const none = ink(x, MISSING);
    let ok = true;
    for (const e of SAMPLE) {
      const px = ink(x, e);
      if (px.count === none.count && px.hash === none.hash) { ok = false; break; } // نفس شكل الحرف المفقود
    }
    cached = ok;
  } catch { cached = true; }
  return cached;
}

// نطاقات الرموز التعبيرية: تُحذف من النصوص الطويلة حين لا يرسمها الجهاز
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}\u{2699}\u{2696}\u{26A1}\u{2B50}\u{2714}\u{2716}\u{274C}\u{23F3}\u{2B06}\u{2B07}]/gu;
/** نص طويل (رسالة، خبر، حوار): يبقى كما هو إن كانت الرموز مدعومة، وتُحذف إن لم تكن */
export function plain(s: string): string {
  if (emojiOk()) return s;
  return s.replace(EMOJI_RE, '').replace(/[ \t]{2,}/g, ' ').replace(/^\s+|\s+$/g, '');
}

/**
 * رمز تعبيري، ومع بديل نصي إن كان الجهاز لا يرسم الرموز:
 *  mode="none"  لا شيء — حين يكون النص بجانب الرمز أصلاً (الافتراضي)
 *  mode="short" حرفان — للخانات الصغيرة التي لا نص فيها
 *  mode="text"  الكلمة كاملة — للأزرار التي رمزها وحدها
 */
export function Ico({ e, t, mode = 'none' }: { e: string; t: string; mode?: 'none' | 'short' | 'text' }) {
  if (emojiOk()) return <span className="emo" aria-hidden>{e}</span>;
  if (mode === 'none') return null;
  return <span className="ico-fb" title={t}>{mode === 'short' ? t.slice(0, 2) : t}</span>;
}
