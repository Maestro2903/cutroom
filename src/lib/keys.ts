import { useEffect, useRef } from "react";

const BUSY = "input:not([type=range]), textarea, select, [contenteditable=true], [role=menu], [role=dialog]";
export const typing = (e: KeyboardEvent) => Boolean((e.target as Element).closest?.(BUSY));

export function useKey(key: string, fn: (() => void) | null) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const mod = key.startsWith("mod+");
    const want = mod ? key.slice(4) : key;
    const onKey = (e: KeyboardEvent) => {
      if (!latest.current || e.key.toLowerCase() !== want || (e.metaKey || e.ctrlKey) !== mod || e.altKey || e.repeat || typing(e)) return;
      e.preventDefault();
      latest.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [key]);
}
