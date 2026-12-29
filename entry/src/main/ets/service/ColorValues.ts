export class HsvColor { h: number = 0; s: number = 0; v: number = 1; }
export function hsvHex(h: number, s: number, v: number): string {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); v = Math.max(0, Math.min(1, v));
  const c = v * s; const x = c * (1 - Math.abs(h / 60 % 2 - 1)); const m = v - c;
  const rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + rgb.map((value: number) => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('');
}
export function hexHsv(hex: string): HsvColor {
  const result = new HsvColor(); if (!/^#[0-9a-f]{6}$/i.test(hex)) { return result; }
  const r = parseInt(hex.substring(1, 3), 16) / 255; const g = parseInt(hex.substring(3, 5), 16) / 255; const b = parseInt(hex.substring(5, 7), 16) / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const delta = max - min;
  result.v = max; result.s = max ? delta / max : 0;
  if (delta) { result.h = ((max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4) * 60 + 360) % 360; }
  return result;
}
export function wheelColor(x: number, y: number, radius: number): HsvColor {
  const color = new HsvColor(); color.h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; color.s = Math.min(1, Math.hypot(x, y) / radius); return color;
}
