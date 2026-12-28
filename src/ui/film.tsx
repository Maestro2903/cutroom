import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { STRIP_CELLS } from "@shared/api";
import type { Change, Clip } from "@shared/timeline";
import { changeStyle, cx } from ".";

export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

function Frames({ strip, from, to, frames, width, height, aspect }: { strip: string; from: number; to: number; frames: number; width: number; height: number; aspect: number }) {
  const tile = height * aspect;
  const lowest = Math.ceil((from / frames) * STRIP_CELLS - 0.5);
  const highest = Math.floor((to / frames) * STRIP_CELLS - 0.51);
  const count = Math.min(80, Math.ceil(width / tile));
  return (
    <div className="flex h-full" aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const at = from + ((Math.min(width, (i + 0.5) * tile) || 0) / width) * (to - from);
        const near = Math.floor((at / frames) * STRIP_CELLS);
        const cell = Math.min(STRIP_CELLS - 1, Math.max(0, lowest <= highest ? Math.min(highest, Math.max(lowest, near)) : near));
        return <div key={i} className="h-full shrink-0" style={{ width: tile, backgroundImage: `url("${strip}")`, backgroundSize: `${STRIP_CELLS * 100}% 100%`, backgroundPosition: `${(cell / (STRIP_CELLS - 1)) * 100}% 0` }} />;
      })}
    </div>
  );
}

export const WaxCross = () => (
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
    <path d="M4 12C30 34 66 62 97 90M95 9C70 36 34 60 5 92" fill="none" stroke="var(--color-removed)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
  </svg>
);

export function FilmLane({ strip, aspect, frames, clips, marks, span, width, height, dim, children }: {
  strip: string | null;
  aspect: number;
  frames: number;
  clips?: Clip[];
  marks?: Map<string, Change>;
  span: number;
  width: number;
  height: number;
  dim?: boolean;
  children?: ReactNode;
}) {
  const parts = clips ?? [{ id: "all", name: "", start: 0, end: frames, enabled: true }];
  const px = width / span;
  return (
    <div className="relative" style={{ height }}>
      {width > 0 && parts.map((c) => {
        const mark = marks?.get(c.id);
        const style = mark && changeStyle[mark.type];
        const w = (c.end - c.start) * px;
        const gap = clips && w > 6 ? 2 : 0;
        return (
          <div key={c.id} title={style ? `${c.name}, ${style.label.toLowerCase()}` : c.name || undefined} className="absolute inset-y-0 overflow-hidden rounded-[6px] bg-raised" style={{ left: c.start * px, width: Math.max(1, w - gap) }}>
            {strip && <div className={cx("size-full", mark?.type === "removed" ? "opacity-35 grayscale" : (dim || !c.enabled) && "opacity-45")}><Frames strip={strip} from={c.start} to={c.end} frames={frames} width={w} height={height} aspect={aspect} /></div>}
            {mark?.type === "removed" && <WaxCross />}
            {style && <span className="absolute inset-0 rounded-[6px]" style={{ boxShadow: `inset 0 0 0 2px ${style.color}` }} />}
            {c.name && w > 64 && (
              <span className={cx("absolute bottom-0 left-0 max-w-full truncate rounded-tr-[2px] px-1.5 text-[12px] font-medium leading-[18px]", style ? "text-ground" : "bg-black/65 text-ink")} style={{ background: style?.color }}>{c.name}</span>
            )}
          </div>
        );
      })}
      {children}
    </div>
  );
}
