import { useLayoutEffect, useRef } from "react";

export function useSlide<B extends HTMLElement>() {
  const box = useRef<B>(null);
  const bar = useRef<HTMLElement>(null);
  const last = useRef<{ el: Element | null; at: string }>({ el: null, at: "" });
  const place = useRef((_glide: boolean) => {});
  place.current = (glide) => {
    const holder = box.current;
    const i = bar.current;
    if (!holder || !i) return;
    const on = holder.querySelector<HTMLElement>("[data-on]");
    if (!on?.offsetWidth) {
      i.style.opacity = "0";
      last.current = { el: null, at: "" };
      return;
    }
    let x = 0;
    let y = 0;
    for (let el: HTMLElement | null = on; el && el !== holder; el = el.offsetParent as HTMLElement | null) {
      x += el.offsetLeft;
      y += el.offsetTop;
    }
    const at = `${x} ${y} ${on.offsetWidth} ${on.offsetHeight}`;
    if (at === last.current.at) return;
    const jump = !glide || !last.current.el;
    last.current = { el: on, at };
    if (jump) i.style.transition = "none";
    i.style.opacity = "1";
    i.style.transform = `translate(${x}px, ${y}px)`;
    i.style.width = `${on.offsetWidth}px`;
    i.style.height = `${on.offsetHeight}px`;
    if (jump) {
      void i.offsetWidth;
      i.style.transition = "";
    }
  };
  useLayoutEffect(() => place.current(true));
  useLayoutEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(() => place.current(false));
    seen.observe(box.current);
    void document.fonts?.ready.then(() => place.current(false));
    return () => seen.disconnect();
  }, []);
  return { box, bar };
}
