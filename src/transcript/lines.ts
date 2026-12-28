import type { Transcript } from "@shared/api";

type Words = Transcript["words"];
export function lines(words: Words, most = 90): { from: number; to: number; start: number; end: number; text: string }[] {
  const out: { from: number; to: number; start: number; end: number; text: string }[] = [];
  words.forEach(([text, start, end], i) => {
    const last = out.at(-1);
    const joins = last && start - last.end < 0.8 && last.text.length + text.length < most && !(/[.!?।。？！]$/.test(last.text) && last.text.length > most / 3);
    if (joins) Object.assign(last, { to: i + 1, end, text: `${last.text} ${text}` });
    else out.push({ from: i, to: i + 1, start, end, text });
  });
  return out;
}
export function toSrt(words: Words): string {
  const at = (s: number) => {
    const ms = Math.round(s * 1000);
    const pad = (n: number, w = 2) => String(n).padStart(w, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  return lines(words, 42).map((l, i) => `${i + 1}\n${at(l.start)} --> ${at(l.end)}\n${l.text}\n`).join("\n");
}
