import { useState, type KeyboardEvent, type RefObject } from "react";
import type { Person } from "@shared/api";
import { readMs, TIMES, useJump } from "@/lib/time";
import { Avatar, cx } from "@/ui";

export function useMentions(people: Person[], input: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, value: string, set: (v: string) => void) {
  const [caret, setCaret] = useState(0);
  const [index, setIndex] = useState(0);
  const [shut, setShut] = useState("");
  const typed = people.length ? /(?:^|\s)@([\w-]*)$/.exec(value.slice(0, caret)) : null;
  const word = typed?.[1]?.toLowerCase();
  const found = word === undefined || shut === value ? [] : people.filter((p) => p.handle.startsWith(word) || p.name.toLowerCase().split(" ").some((n) => n.startsWith(word))).slice(0, 5);
  const at = Math.min(index, found.length - 1);
  const choose = (p: Person) => {
    const start = caret - word!.length;
    const next = `${value.slice(0, start)}${p.handle} ${value.slice(caret)}`;
    set(next);
    const pos = start + p.handle.length + 1;
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  };
  return {
    track: () => setCaret(input.current?.selectionStart ?? 0),
    onKey(e: KeyboardEvent): boolean {
      if (!found.length) return false;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") setIndex((at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
      else if (e.key === "Enter" || e.key === "Tab") choose(found[at]!);
      else if (e.key === "Escape") setShut(value);
      else return false;
      e.preventDefault();
      e.stopPropagation();
      return true;
    },
    list: found.length > 0 && (
      <ul role="listbox" aria-label="People" className="pop absolute bottom-full left-0 z-50 mb-2 w-64 p-1">
        {found.map((p, i) => (
          <li key={p.id} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); choose(p); }} onPointerEnter={() => setIndex(i)} className={cx("flex items-center gap-2.5 rounded-[10px] px-2.5 py-1.5", i === at && "bg-fill-hover")}>
            <Avatar name={p.name} image={p.image} size={24} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="text-[12px] text-faint">@{p.handle}</span>
          </li>
        ))}
      </ul>
    ),
  };
}

export function Rich({ text, people }: { text: string; people: Person[] }) {
  const jump = useJump();
  return text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).flatMap((piece, n) => (n % 2 ? <a key={`l${n}`} href={piece} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="break-all underline decoration-white/40 underline-offset-2 hover:decoration-white">{piece.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a> : words(piece, n)));
  function words(text: string, n: number) {
  return text.split(/(@[a-z0-9][a-z0-9-]*)/gi).flatMap((part, i) => {
    const who = part.startsWith("@") && people.find((p) => p.handle === part.slice(1).toLowerCase());
    if (who) return <span key={`${n}-${i}`} className="rounded-[6px] bg-current/12 px-1 font-medium">@{who.name.split(" ")[0]}</span>;
    if (!jump) return part;
    return part.split(TIMES).map((t, k) => {
      const ms = k % 2 ? readMs(t) : null;
      return ms === null ? t : <button key={`${n}-${i}-${k}`} type="button" onClick={(e) => { e.stopPropagation(); jump(ms); }} className="tc font-medium text-wax underline-offset-2 hover:underline">{t}</button>;
    });
  });
  }
}
