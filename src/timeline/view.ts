import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { frameTicks, MS, TICKS } from "@shared/ticks";
import type { Rate } from "@shared/timecode";

export const CLOSEST = 14 / MS;

export class Viewport {
  left = 0;
  scale = 100 / TICKS;
  width = 0;
  length = TICKS * 10;
  private listeners = new Set<() => void>();
  private stamp = 0;
  fitted = false;
  closest = CLOSEST;
  constructor(private pad = 14, private room = 1.25) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  get = () => this.stamp;
  private emit() {
    this.stamp++;
    this.listeners.forEach((fn) => fn());
  }
  x = (t: number) => (t - this.left) * this.scale;
  t = (x: number) => x / this.scale + this.left;
  get widest() {
    return Math.max(1, this.width - this.pad * 2) / (this.length * this.room);
  }
  private clamp() {
    this.scale = Math.min(this.closest, Math.max(this.widest, this.scale));
    const spare = this.room > 1 ? 120 : 0;
    const most = Math.max(-this.pad / this.scale, this.length * (this.room > 1 ? 1.1 : 1) - (this.width - spare) / this.scale);
    this.left = Math.max(-this.pad / this.scale, Math.min(most, this.left));
  }
  resize(width: number, length: number) {
    if (width === this.width && Math.max(TICKS / 2, length) === this.length) return;
    const whole = this.fitted && this.room === 1 && !this.zoomed;
    this.width = width;
    this.length = Math.max(TICKS / 2, length);
    if ((whole || !this.fitted) && width && length) {
      this.fitted = true;
      return this.fit();
    }
    if (!length) this.fitted = false;
    this.clamp();
    this.emit();
  }
  get zoomed() {
    return this.scale > this.widest * 1.02;
  }
  pan(px: number) {
    this.left += px / this.scale;
    this.clamp();
    this.emit();
  }
  zoom(by: number, x = this.width / 2) {
    const at = this.t(x);
    this.scale *= by;
    this.scale = Math.min(this.closest, Math.max(this.widest, this.scale));
    this.left = at - x / this.scale;
    this.clamp();
    this.emit();
  }
  fit() {
    this.scale = Math.max(1, this.width - this.pad * 2 - (this.pad ? 24 : 0)) / this.length;
    this.left = -this.pad / this.scale;
    this.clamp();
    this.emit();
  }
  show(from: number, to: number) {
    this.scale = (this.width - this.pad * 2) / Math.max(1, to - from);
    this.left = from - this.pad / this.scale;
    this.clamp();
    this.emit();
  }
  reveal(t: number, page = false) {
    const x = this.x(t);
    if (x >= 0 && x <= this.width - (page ? 24 : 4)) return;
    this.left = t - (page ? 40 : this.width / 2) / this.scale;
    this.clamp();
    this.emit();
  }
}
export function useWheel(view: Viewport, box: RefObject<HTMLElement | null>, area: RefObject<HTMLElement | null>, head: () => number, onTall?: (by: number) => void) {
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      const x = e.clientX - area.current!.getBoundingClientRect().left;
      const px = e.deltaMode === 1 ? 16 : 1;
      const onRuler = (e.target as Element).closest("[data-ruler]") && Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey;
      if (e.ctrlKey || e.metaKey || onRuler) {
        e.preventDefault();
        const at = view.x(head());
        view.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * px)) * 0.011), Math.abs(x - at) < 14 ? at : Math.max(0, x));
      } else if (e.altKey && onTall) {
        e.preventDefault();
        onTall(-e.deltaY * 0.25);
      } else {
        const tall = el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY === "auto";
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        if (dx || (!tall && onTall)) {
          e.preventDefault();
          view.pan((dx || e.deltaY) * px);
          if (dx && tall && !e.shiftKey) el.scrollTop += e.deltaY;
        }
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [view, box, area]);
}

export type Unit = "ms" | "frames";
export function useUnit() {
  const [unit, set] = useState<Unit>(() => (localStorage.getItem("edit-unit") === "frames" ? "frames" : "ms"));
  return [unit, (u: Unit) => (localStorage.setItem("edit-unit", u), set(u))] as const;
}
export const useViewport = (v: Viewport) => useSyncExternalStore(v.subscribe, v.get);

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000];
export function ruler(v: Viewport, e: { rate: Rate }, unit: "ms" | "frames") {
  const f = frameTicks(e.rate);
  const second = Math.round(TICKS / f);
  const steps = unit === "ms" ? STEPS.map((s) => s * MS) : [...[1, 2, 5, 10].filter((n) => n < second), ...[1, 2, 5, 10, 15, 30, 60, 120, 300, 600].map((s) => s * second)].map((n) => n * f);
  const step = steps.find((s) => s * v.scale >= 84) ?? steps.at(-1)!;
  const inner = [10, 5, 4, 2].map((n) => step / n).find((s) => s * v.scale >= 7 && (unit === "ms" ? Number.isInteger(s / MS) : Number.isInteger(Math.round((s / f) * 1000) / 1000))) ?? step;
  return { step, inner };
}
