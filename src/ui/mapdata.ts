import { H, ROAD_PATHS, LAKES, biomeW } from '../game/world';
import { WORLD } from '../game/data';

let cache: HTMLCanvasElement | null = null;
/** خريطة التضاريس الملوّنة (تُرسم مرة واحدة) */
export function terrainMap(): HTMLCanvasElement {
  if (cache) return cache;
  const N = 220, c = document.createElement('canvas'); c.width = c.height = N * 2;
  const x = c.getContext('2d')!; const img = x.createImageData(N, N);
  const t = document.createElement('canvas'); t.width = t.height = N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = -WORLD.half + ((i + 0.5) / N) * WORLD.half * 2, wz = -WORLD.half + ((j + 0.5) / N) * WORLD.half * 2;
    const h = H(wx, wz); const b = biomeW(wx, wz);
    let r: number, g: number, bl: number;
    if (h < 0) { const d = Math.min(1, -h / 8); r = 40 - d * 20; g = 110 - d * 40; bl = 150 - d * 30; }
    else if (h < 2.3) { r = 214; g = 200; bl = 150; }
    else {
      r = 98; g = 150; bl = 70;
      if (b.forest > 0.4) { r = 58; g = 108; bl = 58; }
      if (b.desert > 0.4) { r = 222; g = 196; bl = 132; }
      if (b.snow > 0.4 || h > 46) { r = 240; g = 244; bl = 250; }
      else if (h > 24 || b.mountain > 0.5 && h > 16) { r = 128; g = 124; bl = 118; }
      const sh = Math.min(1.25, Math.max(0.75, 0.9 + (h - 10) * 0.008)); r *= sh; g *= sh; bl *= sh;
    }
    const k = (j * N + i) * 4; img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = bl; img.data[k + 3] = 255;
  }
  t.getContext('2d')!.putImageData(img, 0, 0);
  x.imageSmoothingEnabled = true; x.drawImage(t, 0, 0, N * 2, N * 2);
  // الطرق
  const k = (N * 2) / (WORLD.half * 2); const X = (v: number) => (v + WORLD.half) * k;
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const [w, col] of [[5, 'rgba(60,35,10,.55)'], [3, '#e6c88a']] as const) {
    x.strokeStyle = col; x.lineWidth = w;
    for (const r of ROAD_PATHS) { x.beginPath(); r.pts.forEach((p, i) => (i ? x.lineTo(X(p.x), X(p.z)) : x.moveTo(X(p.x), X(p.z)))); x.stroke(); }
  }
  void LAKES;
  cache = c; return c;
}
