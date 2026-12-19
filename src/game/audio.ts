// صوت اللعبة بالكامل مُولَّد برمجياً (WebAudio) — لا ملفات خارجية
let ctx: AudioContext | null = null;
let master: GainNode, sfxG: GainNode, musicG: GainNode, windG: GainNode, rainG: GainNode, noiseBuf: AudioBuffer;
let muted = false;
let musicTimer = 0;
let started = false;

export function initAudio() {
  if (started) { ctx?.resume(); return; }
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new AC(); started = true;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxG = ctx.createGain(); sfxG.gain.value = 0.7; sfxG.connect(master);
    musicG = ctx.createGain(); musicG.gain.value = 0.35; musicG.connect(master);
    const len = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const mkNoise = (type: BiquadFilterType, freq: number, q: number) => {
      const s = ctx!.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx!.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx!.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); return g;
    };
    windG = mkNoise('lowpass', 420, 0.7); rainG = mkNoise('highpass', 2400, 0.4);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12; const lg = ctx.createGain(); lg.gain.value = 0.02; lfo.connect(lg); lg.connect(windG.gain); lfo.start();
    scheduleMusic();
  } catch { /* لا صوت */ }
}
export function setMuted(m: boolean) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; }
export function setAmbience(wind: number, rain: number) {
  if (!ctx) return; const t = ctx.currentTime;
  windG.gain.setTargetAtTime(0.03 + wind * 0.09, t, 0.5); rainG.gain.setTargetAtTime(rain * 0.07, t, 0.5);
}
function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, when = 0, dest?: AudioNode, slide = 0) {
  if (!ctx) return; const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur: number, freq: number, vol = 0.2, type: BiquadFilterType = 'bandpass', when = 0, q = 1) {
  if (!ctx) return; const t = ctx.currentTime + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfxG); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
export const sfx = {
  click: () => tone(660, 0.07, 'triangle', 0.12),
  coin: () => { tone(1320, 0.12, 'square', 0.07); tone(1760, 0.25, 'square', 0.07, 0.07); noise(0.1, 6000, 0.06, 'highpass'); },
  buy: () => { tone(520, 0.1, 'triangle', 0.16); tone(780, 0.16, 'triangle', 0.16, 0.08); },
  sell: () => { tone(880, 0.1, 'triangle', 0.16); tone(1175, 0.1, 'triangle', 0.16, 0.08); tone(1568, 0.3, 'triangle', 0.16, 0.16); noise(0.2, 7000, 0.05, 'highpass', 0.1); },
  error: () => { tone(160, 0.2, 'sawtooth', 0.14); tone(120, 0.25, 'sawtooth', 0.14, 0.1); },
  pick: () => { noise(0.12, 500, 0.25, 'lowpass'); tone(300, 0.08, 'triangle', 0.08); },
  drop: () => { noise(0.18, 220, 0.4, 'lowpass'); tone(110, 0.15, 'sine', 0.2); },
  load: () => { noise(0.25, 300, 0.4, 'lowpass'); tone(90, 0.2, 'sine', 0.25); },
  hammer: () => { tone(900, 0.06, 'square', 0.1); noise(0.07, 3000, 0.25, 'highpass'); },
  bump: () => { noise(0.25, 160, 0.5, 'lowpass'); tone(70, 0.2, 'sine', 0.25); },
  step: (v = 1) => noise(0.06, 260 + Math.random() * 120, 0.07 * v, 'lowpass'),
  hoof: (v = 1) => { noise(0.05, 900, 0.1 * v, 'bandpass', 0, 3); tone(140 + Math.random() * 30, 0.05, 'sine', 0.06 * v); },
  wheel: (v = 1) => noise(0.08, 160, 0.06 * v, 'lowpass'),
  bell: () => { tone(880, 1.2, 'sine', 0.12); tone(1320, 1.0, 'sine', 0.07, 0.01); tone(1760, 0.8, 'sine', 0.04, 0.02); },
  horn: () => { tone(220, 0.5, 'sawtooth', 0.12); tone(330, 0.5, 'sawtooth', 0.1, 0.01); },
  thunder: () => { noise(2.6, 120, 0.9, 'lowpass', 0, 0.3); noise(1.6, 70, 0.8, 'lowpass', 0.4); },
  roar: () => { noise(1.8, 200, 0.7, 'lowpass', 0, 0.5); tone(90, 1.6, 'sawtooth', 0.25, 0, undefined, -40); tone(140, 1.2, 'sawtooth', 0.12, 0.1, undefined, -60); },
  howl: () => { tone(420, 1.6, 'sine', 0.12, 0, undefined, 260); tone(630, 1.4, 'sine', 0.05, 0.1, undefined, 360); },
  magic: () => { [660, 880, 1320, 1760].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, i * 0.09)); },
  fanfare: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.28, 'square', 0.08, i * 0.14)); },
  dialog: () => tone(500 + Math.random() * 200, 0.05, 'triangle', 0.06),
  lute: (n: number) => { tone(n, 1.1, 'triangle', 0.17, 0, musicG); tone(n * 2, 0.6, 'sine', 0.05, 0, musicG); },
};
// موسيقى عود هادئة بمقام دوري — ولكل منطقة مقامها وإيقاعها
const SCALE = [146.8, 164.8, 174.6, 196, 220, 246.9, 261.6, 293.7, 329.6, 349.2, 392, 440];
/** مقام وإيقاع لكل بيئة: الصحراء حجازي، الثلج بطيء حزين، الغابة خماسي، المروج دافئ */
const REGIONS: Record<string, { scale: number[]; gap: [number, number]; timber: OscillatorType; bass: number }> = {
  meadow: { scale: SCALE, gap: [650, 1500], timber: 'triangle', bass: 0.08 },
  forest: { scale: [146.8, 174.6, 196, 220, 261.6, 293.7, 349.2, 392, 440, 523.3], gap: [520, 1300], timber: 'triangle', bass: 0.06 },
  desert: { scale: [138.6, 155.6, 185, 207.7, 233.1, 277.2, 311.1, 369.9, 415.3], gap: [420, 900], timber: 'sawtooth', bass: 0.05 },
  snow: { scale: [130.8, 155.6, 174.6, 196, 233.1, 261.6, 311.1, 349.2], gap: [900, 2100], timber: 'sine', bass: 0.1 },
  mountain: { scale: [130.8, 155.6, 174.6, 196, 233.1, 261.6, 311.1, 349.2], gap: [900, 2100], timber: 'sine', bass: 0.1 },
};
let region = 'meadow';
export function setRegion(r: string) { if (REGIONS[r] && r !== region) { region = r; mi = Math.min(REGIONS[r].scale.length - 1, mi); } }
let mi = 4;
function scheduleMusic() {
  if (!ctx) return;
  const tick = () => {
    if (!ctx) return;
    if (!muted) {
      const R = REGIONS[region] || REGIONS.meadow;
      mi = Math.max(0, Math.min(R.scale.length - 1, mi + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
      const n = R.scale[mi];
      tone(n, 1.1, R.timber, 0.17, 0, musicG); tone(n * 2, 0.6, 'sine', 0.05, 0, musicG);
      if (Math.random() < 0.25) tone(R.scale[Math.max(0, mi - 4)] * 0.5, 2.4, 'sine', R.bass, 0, musicG);
    }
    const R2 = REGIONS[region] || REGIONS.meadow;
    musicTimer = window.setTimeout(tick, R2.gap[0] + Math.random() * (R2.gap[1] - R2.gap[0]) + (Math.random() < 0.15 ? 2500 : 0));
  };
  musicTimer = window.setTimeout(tick, 1500);
}
export function stopMusic() { clearTimeout(musicTimer); }
