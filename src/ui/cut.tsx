import { useState, type CSSProperties, type ReactNode } from "react";
import { STRIP_CELLS, type Cut } from "@shared/api";
import { cx } from ".";

export const shape = (c: { width: number; height: number }) => (c.width && c.height ? c.width / c.height : 16 / 9);

const cell = (strip: string, i: number): CSSProperties => ({
  backgroundImage: `url("${strip}")`,
  backgroundSize: `${STRIP_CELLS * 100}% 100%`,
  backgroundPosition: `${(Math.min(STRIP_CELLS - 1, Math.max(0, i)) / (STRIP_CELLS - 1)) * 100}% 0`,
});

export function CutStack({ cuts, more }: { cuts: Cut[]; more: number }) {
  const some = cuts.slice(0, 3);
  const across = some.reduce((n, c) => n + shape(c), 0);
  return (
    <div className="relative flex h-[232px] items-center justify-center gap-2 overflow-hidden rounded-[20px] bg-panel p-4 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.1)] transition-colors duration-200 group-hover:bg-[#191919]">
      {some.map((c, i) => <Still key={i} cut={c} className="min-w-0 rounded-[8px]" style={{ width: `min(${(shape(c) / across) * 100}%, ${200 * shape(c)}px)` }} />)}
      {more > 0 && <span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-2.5 text-[12px] font-medium leading-6">{more} more</span>}
    </div>
  );
}

export function Still({ cut, className, style, children, name }: { cut: Cut; className?: string; style?: CSSProperties; children?: ReactNode; name?: string }) {
  const [at, setAt] = useState<number | null>(null);
  return (
    <div
      className={cx("relative overflow-hidden bg-panel", className)}
      style={{ aspectRatio: `${cut.width} / ${cut.height}`, viewTransitionName: name, ...style }}
      onPointerMove={(e) => {
        if (!cut.strip || e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        setAt((e.clientX - r.left) / r.width);
      }}
      onPointerLeave={() => setAt(null)}
    >
      {cut.poster && <img src={cut.poster} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
      {at !== null && cut.strip && (
        <>
          <div className="absolute inset-0" style={cell(cut.strip, Math.floor(at * STRIP_CELLS))} />
          <i className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-white" style={{ left: `${at * 100}%` }} />
        </>
      )}
      {children}
    </div>
  );
}
