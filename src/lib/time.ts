import { createContext, useContext } from "react";

export function say(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor(t / 60_000) % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(Math.floor(t / 1000) % 60).padStart(2, "0")}.${String(t % 1000).padStart(3, "0")}`;
}
export function readMs(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(:\d{1,2}){0,2}(\.\d{1,3})?$/.test(s)) return null;
  return Math.round(s.split(":").reduce((t, n) => t * 60 + Number(n), 0) * 1000);
}
export const TIMES = /(\b(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?\b)/;

export const JumpContext = createContext<((ms: number) => void) | null>(null);
export const useJump = () => useContext(JumpContext);
