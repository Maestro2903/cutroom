import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { cx } from ".";

export function useOpen(key: string, normal = true) {
  const [open, set] = useState(() => (localStorage.getItem(`open-${key}`) ?? (normal ? "1" : "0")) === "1");
  return [open, useCallback((to: boolean) => { localStorage.setItem(`open-${key}`, to ? "1" : "0"); set(to); }, [key])] as const;
}

interface Props {
  name: string;
  label: string;
  side: "left" | "right";
  open: boolean;
  onOpen: (open: boolean) => void;
  width: number;
  min: number;
  max: () => number;
  small: "drawer" | "cover" | "flow";
  drawer?: boolean;
  onDrawer?: (open: boolean) => void;
  peek?: boolean;
  rail?: number;
  className?: string;
  children: ReactNode;
}

export function Pane({ name, label, side, open, onOpen, width, min, max, small, drawer, onDrawer, peek, rail, className, children }: Props) {
  const fit = (n: number) => Math.round(Math.max(min, Math.min(Math.max(min, max()), n)));
  const [size, setSize] = useState(() => fit(Number(localStorage.getItem(`size-${name}`)) || width));
  const outer = useRef<HTMLDivElement>(null);
  const [peeking, setPeeking] = useState(false);
  const keep = (n: number) => {
    const next = fit(n);
    localStorage.setItem(`size-${name}`, String(next));
    outer.current?.style.setProperty("--w", `${next}px`);
    setSize(next);
  };

  const down = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault();
    const el = outer.current!;
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const from = e.clientX;
    const dir = side === "left" ? 1 : -1;
    let next = size;
    let shown = true;
    let moved = false;
    el.dataset.drag = "";
    document.body.style.cursor = "ew-resize";
    const move = (m: globalThis.PointerEvent) => {
      if (!moved && Math.abs(m.clientX - from) < 3) return;
      moved = true;
      const raw = size + (m.clientX - from) * dir;
      const show = raw > min * 0.6;
      if (show !== shown) {
        shown = show;
        delete el.dataset.drag;
        el.toggleAttribute("data-open", show);
      } else if (show && el.dataset.drag === undefined && !el.getAnimations().length) el.dataset.drag = "";
      if (show) {
        next = fit(raw);
        el.style.setProperty("--w", `${next}px`);
      }
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("lostpointercapture", up);
      document.body.style.cursor = "";
      delete el.dataset.drag;
      if (shown) keep(next);
      else {
        el.style.setProperty("--w", `${size}px`);
        onOpen(false);
      }
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", up);
  };

  useEffect(() => {
    if (!peeking) return;
    let timer = 0;
    const move = (e: globalThis.PointerEvent) => {
      const el = outer.current!;
      const t = e.target as Element;
      const inside = el.contains(t) || t.closest?.("[data-pane-toggle]") || el.querySelector("[data-popup-open]");
      if (inside) timer = (clearTimeout(timer), 0);
      else timer ||= window.setTimeout(() => setPeeking(false), 220);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPeeking(false);
    addEventListener("pointermove", move);
    addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      removeEventListener("pointermove", move);
      removeEventListener("keydown", key);
    };
  }, [peeking]);
  useEffect(() => void (open && setPeeking(false)), [open]);

  return (
    <>
      {small === "drawer" && <button type="button" tabIndex={-1} aria-label="Close" data-shown={drawer || undefined} onClick={() => onDrawer?.(false)} className="pointer-events-none fixed inset-0 z-40 bg-black/60 opacity-0 transition-opacity duration-200 data-[shown]:pointer-events-auto data-[shown]:opacity-100 lg:hidden" />}
      <div ref={outer} data-pane={side} data-small={small} data-open={open ? "" : undefined} data-rail={rail ? "" : undefined} data-drawer={drawer ? "" : undefined} data-peek={peeking && !open ? "" : undefined} style={{ "--w": `${size}px`, "--rail": rail ? `${rail}px` : undefined } as CSSProperties}>
        <div data-pane-in className={cx("flex flex-col", className)}>{children}</div>
        {open ? (
          <div
            role="separator"
            tabIndex={0}
            aria-label={`Width of ${label}`}
            aria-orientation="vertical"
            aria-valuenow={size}
            aria-valuemin={min}
            title="Drag to resize or close. Double-click to reset."
            onPointerDown={down}
            onDoubleClick={() => keep(width)}
            onKeyDown={(e) => {
              const by = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
              if (e.key === "Enter") onOpen(false);
              else if (by) keep(size + by * (side === "left" ? 1 : -1));
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
            className={cx("group/div absolute inset-y-0 z-30 w-3 cursor-ew-resize touch-none outline-none max-lg:hidden", side === "left" ? "-right-1.5" : "-left-2.5")}
          >
            <i className="absolute left-1/2 top-1/2 h-9 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/0 transition-[background-color,height] duration-200 group-hover/div:h-14 group-hover/div:bg-white/60 group-active/div:bg-white group-focus-visible/div:bg-white" />
          </div>
        ) : (
          peek && <div aria-hidden onPointerEnter={(e) => e.pointerType === "mouse" && !e.buttons && setPeeking(true)} className={cx("absolute inset-y-0 z-20 w-2.5 max-lg:hidden", side === "left" ? "left-0" : "right-0")} />
        )}
      </div>
    </>
  );
}
