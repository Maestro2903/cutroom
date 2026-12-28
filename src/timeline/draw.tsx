import { Maximize2, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { frameTicks, MS, seconds, stamp, TICKS } from "@shared/ticks";
import type { Rate } from "@shared/timecode";
import { cx, IconButton, Slider } from "@/ui";
import type { Library, Media } from "./library";
import { ruler, type Unit, type Viewport } from "./view";

let tick = 0;
const useLibraryTick = (l: Library) =>
  useSyncExternalStore(
    (fn) => l.subscribe(() => (tick++, fn())),
    () => tick,
  );

export function Contents({ media, audio, rate, view, library, height, dim }: { media: Media; audio?: boolean; rate: Rate; view: Viewport; library: Library; height: number; dim: boolean }) {
  const el = useRef<HTMLCanvasElement>(null);
  const x0 = view.x(0);
  const from = Math.max(0, -x0);
  const wide = Math.ceil(Math.min(media.duration * view.scale, view.width - x0) - from);
  const fresh = useLibraryTick(library);
  useEffect(() => {
    const c = el.current;
    if (!c || wide <= 0) return;
    const dpr = Math.min(2, devicePixelRatio);
    c.width = Math.ceil(wide * dpr);
    c.height = Math.ceil(height * dpr);
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    const at = (x: number) => (from + x) / view.scale;
    const src = (x: number) => seconds(at(x));
    if (!audio) {
      const tile = Math.max(8, (height * media.width) / Math.max(1, media.height));
      const span = seconds(tile / view.scale);
      const step = Math.max(seconds(frameTicks(rate)), 2 ** Math.floor(Math.log2(Math.max(0.001, span))));
      for (let i = Math.floor(from / tile); i * tile < from + wide; i++) {
        const x = i * tile - from;
        const shot = library.thumb(media.id, Math.min(seconds(media.duration) - 0.02, src(i * tile - from + Math.min(tile, media.duration * view.scale - i * tile) / 2)), step);
        if (shot) g.drawImage(shot, x, 0, tile + 0.5, height);
      }
      return;
    }
    const mid = height / 2;
    const reach = mid - 3;
    g.fillStyle = g.strokeStyle = dim ? "rgb(255 255 255 / 0.28)" : "rgb(255 255 255 / 0.82)";
    const perPx = 1000 / (view.scale * TICKS);
    if (perPx < 0.34) {
      const page = library.samples(media.id, src(0));
      const hz = page?.rate ?? 48000;
      const s0 = Math.floor(src(0) * hz);
      const s1 = Math.ceil(src(wide) * hz);
      const pxPer = (TICKS * view.scale) / hz;
      g.beginPath();
      let got: ReturnType<Library["samples"]> = null;
      let pen = false;
      for (let s = s0; s <= s1; s++) {
        if (!got || s < got.first || s >= got.first + got.data[0].length) got = library.samples(media.id, s / hz);
        if (!got) {
          pen = false;
          s += Math.ceil(hz / 100);
          continue;
        }
        const x = (s / hz - src(0)) * TICKS * view.scale;
        const v = Math.max(-1, Math.min(1, ((got.data[0][s - got.first]! + got.data[1][s - got.first]!) / 2)));
        if (pen) g.lineTo(x, mid - v * reach);
        else g.moveTo(x, mid - v * reach);
        pen = true;
        if (pxPer > 5) g.fillRect(x - 1.25, mid - v * reach - 1.25, 2.5, 2.5);
      }
      g.lineWidth = 1.25;
      g.stroke();
      if (page) return;
    }
    const peaks = library.peaks(media.id);
    g.fillRect(0, mid - 0.5, wide, 1);
    if (!peaks) return;
    for (let x = 0; x < wide; x += 1 / dpr) {
      const ms = src(x) * 1000;
      const [lo, hi] = peaks.range(ms, ms + perPx / dpr);
      const up = Math.min(1, hi) ** 0.7 * reach;
      const down = Math.min(1, -lo) ** 0.7 * reach;
      if (up + down > 0.6) g.fillRect(x, mid - up, 1 / dpr, up + down);
    }
  }, [rate, media, audio, view.scale, from, wide, height, dim, fresh, library]);
  if (wide <= 0) return null;
  return <canvas ref={el} className="pointer-events-none absolute top-0" style={{ left: from, width: wide, height }} aria-hidden />;
}

export function ZoomBar({ view, head }: { view: Viewport; head: () => number; stamp: number }) {
  const z = Math.log(view.scale / view.widest) / Math.log(view.closest / view.widest);
  const around = () => {
    const x = view.x(head());
    return x >= 0 && x <= view.width ? x : undefined;
  };
  return (
    <div className="flex items-center">
      {view.zoomed && <IconButton label="Fit everything" keys="\\" onClick={() => view.fit()}><Maximize2 size={13} /></IconButton>}
      <IconButton label="Zoom out" keys="−" onClick={() => view.zoom(1 / 1.6, around())}><Minus size={15} /></IconButton>
      <span title="Zoom. You can also pinch, or hold ⌘ and scroll." className="mx-1 max-sm:hidden"><Slider label="Zoom" className="w-28" min={0} max={1} step={0.001} value={Number.isFinite(z) ? Math.min(1, Math.max(0, z)) : 0} onChange={(v) => view.zoom((view.widest * (view.closest / view.widest) ** v) / view.scale, around())} /></span>
      <IconButton label="Zoom in" keys="+" onClick={() => view.zoom(1.6, around())}><Plus size={15} /></IconButton>
    </div>
  );
}

export function Ruler({ view, edit, unit }: { view: Viewport; edit: { rate: Rate }; unit: Unit; stamp: number }) {
  const { step, inner } = ruler(view, edit, unit);
  const from = Math.max(0, Math.floor(view.t(0) / step));
  const to = Math.ceil(view.t(view.width) / step);
  const marks: ReactNode[] = [];
  const n = Math.round(step / inner);
  for (let i = from; i <= to; i++) {
    const x = view.x(i * step);
    if (x + 44 < view.width) marks.push(<span key={i} className="tc absolute bottom-[12px] ml-[5px] whitespace-nowrap text-[11px] leading-none text-faint" style={{ left: i ? x : x + 5 }}>{label(i * step, step, edit, unit)}</span>);
    for (let k = 0; k < n; k++) marks.push(<i key={`${i}-${k}`} className={cx("absolute bottom-0 w-px", k ? "h-[4px] bg-white/18" : "h-[18px] bg-white/22")} style={{ left: view.x(i * step + k * inner) }} />);
  }
  return <>{marks}</>;
}
function label(t: number, step: number, e: { rate: Rate }, unit: "ms" | "frames") {
  if (unit === "frames") {
    const s = stamp(t, e.rate, "frames");
    return step < 120_000 ? s : s.slice(0, 5);
  }
  const ms = Math.round(t / MS);
  const m = Math.floor(ms / 60_000);
  const s = Math.floor(ms / 1000) % 60;
  const digits = step >= 1000 * MS ? 0 : step >= 100 * MS ? 1 : step >= 10 * MS ? 2 : 3;
  return `${m}:${String(s).padStart(2, "0")}${digits ? `.${String(ms % 1000).padStart(3, "0").slice(0, digits)}` : ""}`;
}

export function Scrollbar({ view, inset = 0, room = 1 }: { view: Viewport; stamp: number; inset?: number; room?: number }) {
  const bar = useRef<HTMLDivElement>(null);
  const span = view.length * room;
  const a = Math.max(0, view.t(0) / span);
  const b = Math.min(1, view.t(view.width) / span);
  const grab = (part: "move" | "a" | "b") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const w = bar.current!.clientWidth;
    let x = e.clientX;
    const go = (m: PointerEvent) => {
      const d = (m.clientX - x) / w;
      x = m.clientX;
      if (part === "move") return view.pan(d * span * view.scale);
      const from = view.t(0);
      const to = view.t(view.width);
      const next = Math.max(view.width / view.closest, to - from + (part === "a" ? -d : d) * span);
      view.zoom((to - from) / next, part === "a" ? view.width : 0);
    };
    const up = () => (removeEventListener("pointermove", go), removeEventListener("pointerup", up));
    addEventListener("pointermove", go);
    addEventListener("pointerup", up);
  };
  return (
    <div className="shrink-0 py-2 pr-3" style={{ paddingLeft: inset }}>
      <div ref={bar} className="relative h-[10px] rounded-full bg-white/[0.04]">
        <div onPointerDown={grab("move")} className="absolute inset-y-0 min-w-7 touch-none rounded-full bg-white/18 transition-colors hover:bg-white/28" style={{ left: `${Math.min(97, a * 100)}%`, width: `${Math.max(1, (b - a) * 100)}%` }}>
          <i onPointerDown={grab("a")} className="absolute left-0 top-0 size-[10px] cursor-ew-resize rounded-full bg-white/50" />
          <i onPointerDown={grab("b")} className="absolute right-0 top-0 size-[10px] cursor-ew-resize rounded-full bg-white/50" />
        </div>
      </div>
    </div>
  );
}

