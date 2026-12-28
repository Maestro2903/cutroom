import { clock, type Rate } from "@shared/timecode";
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
export function ago(ms: number): string {
  const s = (ms - Date.now()) / 1000;
  if (s > -45) return "just now";
  for (const [unit, size] of [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]] as const)
    if (-s >= size) return relative.format(Math.round(s / size), unit);
  return "just now";
}
export const bytes = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

export function saveText(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const lengthOf = (v: { frames: number; rate: Rate; pages: number | null }) => (v.pages === null ? clock(v.frames, v.rate) : v.pages === 1 ? "Image" : `${v.pages} pages`);
