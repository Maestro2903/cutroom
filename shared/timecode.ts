export interface Rate {
  num: number;
  den: number;
}

const STANDARD: Rate[] = [
  { num: 24000, den: 1001 },
  { num: 24, den: 1 },
  { num: 25, den: 1 },
  { num: 30000, den: 1001 },
  { num: 30, den: 1 },
  { num: 48, den: 1 },
  { num: 50, den: 1 },
  { num: 60000, den: 1001 },
  { num: 60, den: 1 },
  { num: 120, den: 1 },
];

export const fps = (r: Rate) => r.num / r.den;

export function toRate(value: number): Rate {
  if (!Number.isFinite(value) || value <= 0) return { num: 30, den: 1 };
  const best = STANDARD.reduce((a, b) => (Math.abs(fps(b) - value) < Math.abs(fps(a) - value) ? b : a));
  return Math.abs(fps(best) - value) < 0.012 ? best : { num: Math.round(value * 1000), den: 1000 };
}

export const frameAtPresented = (seconds: number, r: Rate) => Math.max(0, Math.round((seconds * r.num) / r.den));

export const frameAtPlayhead = (seconds: number, r: Rate) =>
  Math.max(0, Math.floor((seconds * r.num) / r.den + 1e-4));

export const seekTime = (frame: number, r: Rate) => ((frame + 0.25) * r.den) / r.num;

export const clampFrame = (frame: number, total: number) => Math.min(Math.max(0, frame), Math.max(0, total - 1));

const pad = (n: number) => String(n).padStart(2, "0");

export function timecode(frame: number, r: Rate, drop = isDrop(r)): string {
  const base = Math.max(1, Math.round(fps(r)));
  let f = Math.max(0, Math.floor(frame));
  if (drop) {
    const skip = base / 15;
    const perMinute = base * 60 - skip;
    const perTen = base * 600 - skip * 9;
    const tens = Math.floor(f / perTen);
    const rest = f % perTen;
    f += skip * 9 * tens + (rest >= base * 60 ? skip * Math.floor((rest - skip) / perMinute) : 0);
  }
  const s = Math.floor(f / base);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}${drop ? ";" : ":"}${pad(f % base)}`;
}

export const isDrop = (r: Rate) => r.den === 1001 && (r.num === 30000 || r.num === 60000);

export function clock(frame: number, r: Rate): string {
  const s = Math.floor((frame * r.den) / r.num);
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function delta(frames: number, r: Rate): string {
  const sign = frames < 0 ? "−" : "+";
  const abs = Math.abs(frames);
  return abs < fps(r) ? `${sign}${abs}f` : `${sign}${(abs / fps(r)).toFixed(1).replace(/\.0$/, "")}s`;
}
