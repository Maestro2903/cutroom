import { useState, type PointerEvent } from "react";
import { cx } from ".";

export function useSize(key: string, normal: number, min: number, max: () => number) {
  const [size, set] = useState(() => {
    const saved = Number(localStorage.getItem(`size-${key}`));
    return Math.max(min, Math.min(max(), saved || normal));
  });
  const change = (n: number) => {
    const next = Math.round(Math.max(min, Math.min(max(), n)) * 100) / 100;
    localStorage.setItem(`size-${key}`, String(next));
    set(next);
  };
  return [size, change, () => change(normal)] as const;
}

export function Divider({ label, axis, size, scale = 1, onSize, onReset, className }: { label: string; axis: "x" | "y"; size: number; scale?: number; onSize: (n: number) => void; onReset: () => void; className?: string }) {
  const down = (e: PointerEvent) => {
    e.preventDefault();
    const from = axis === "x" ? e.clientX : e.clientY;
    document.body.style.cursor = axis === "x" ? "ew-resize" : "ns-resize";
    const go = (m: globalThis.PointerEvent) => onSize(size + ((axis === "x" ? m.clientX : m.clientY) - from) * scale);
    const up = () => {
      document.body.style.cursor = "";
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      title="Drag to resize, double-click to reset"
      onPointerDown={down}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        onSize(size + by * 16 * scale);
      }}
      className={cx("group/div absolute z-40 touch-none outline-none", axis === "x" ? "inset-y-0 w-3 cursor-ew-resize" : "inset-x-0 h-3 cursor-ns-resize", className)}
    >
      <i className={cx("absolute rounded-full bg-white/25 transition-[background-color] group-hover/div:bg-white/70 group-focus-visible/div:bg-white", axis === "x" ? "left-1/2 top-1/2 h-9 w-[3px] -translate-x-1/2 -translate-y-1/2" : "left-1/2 top-1/2 h-[3px] w-9 -translate-x-1/2 -translate-y-1/2")} />
    </div>
  );
}
