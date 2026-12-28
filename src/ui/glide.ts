import { useLayoutEffect, useRef } from "react";

interface Spot { x: number; y: number; w: number; h: number }

export function useGlide<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const spots = useRef(new Map<string, Spot>());
  const read = useRef(() => {});
  read.current = () => {
    const list = ref.current;
    if (!list) return;
    const next = new Map<string, Spot>();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || list.children.length > 250;
    const moves: [HTMLElement, number, number][] = [];
    for (const el of list.children as Iterable<HTMLElement>) {
      const id = el.dataset.video ?? el.dataset.key;
      if (!id) continue;
      const at = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      next.set(id, at);
      const was = spots.current.get(id);
      if (!was || still) continue;
      const dx = was.x - at.x;
      const dy = was.y - at.y;
      if (Math.abs(dx) < at.w * 0.5 && Math.abs(dy) < at.h * 0.5) continue;
      const now = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      moves.push([el, dx + now.e, dy + now.f]);
    }
    spots.current = next;
    for (const [el, x, y] of moves) {
      for (const a of el.getAnimations()) if (a.id === "glide") a.cancel();
      const a = el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      a.id = "glide";
    }
  };
  const last = useRef(key);
  if (last.current !== key) {
    last.current = key;
    spots.current = new Map();
  }
  useLayoutEffect(() => read.current());
  useLayoutEffect(() => {
    if (!ref.current) return;
    const seen = new ResizeObserver(() => read.current());
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, [key]);
  return ref;
}
