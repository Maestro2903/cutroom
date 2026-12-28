import { fps, type Rate } from "./timecode";

export const TICKS = 120_000;
export const MS = TICKS / 1000;
export const frameTicks = (r: Rate) => (TICKS * r.den) / r.num;
export const toFrame = (t: number, r: Rate) => Math.round(t / frameTicks(r));
export const onFrame = (t: number, r: Rate) => Math.round(toFrame(t, r) * frameTicks(r));
export const frameAtMs = (ms: number, r: Rate) => Math.floor((ms * MS + MS / 2) / frameTicks(r) + 1e-6);
export const seconds = (t: number) => t / TICKS;
export function stamp(t: number, r: Rate, unit: "ms" | "frames"): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  if (unit === "frames") {
    const base = Math.round(fps(r));
    const n = toFrame(t, r);
    return `${pad(Math.floor(n / base / 60))}:${pad(Math.floor(n / base) % 60)}:${pad(n % base)}`;
  }
  const ms = Math.round(t / MS);
  return `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}
