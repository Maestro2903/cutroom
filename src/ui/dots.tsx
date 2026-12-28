import { useEffect, useRef, type RefObject } from "react";
import { cx } from ".";

const ROWS = 5;
export function Dots({ wave, progress = 0, onSeek, className }: { wave: number[]; progress?: number; onSeek?: (p: number) => void; className?: string }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = el.current!;
    const draw = () => paint(c, wave, progress);
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(c);
    return () => watch.disconnect();
  }, [wave, progress]);
  return <canvas ref={el} aria-hidden onClick={onSeek && ((e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width); })} className={cx("block h-6 w-full min-w-0", onSeek && "cursor-pointer", className)} />;
}
function paint(c: HTMLCanvasElement, wave: number[], progress: number) {
  const dpr = Math.min(3, devicePixelRatio);
  const [w, h] = [c.clientWidth, c.clientHeight];
  if (!w || !h) return;
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const gap = h / ROWS;
  const n = Math.floor(w / gap);
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * wave.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * wave.length));
    const v = wave.length ? Math.max(...wave.slice(a, b)) / 99 : 0;
    const lit = 1 + 2 * Math.round(v * ((ROWS - 1) / 2));
    const on = (i + 0.5) / n <= progress;
    for (let r = 0; r < ROWS; r++) {
      const inside = Math.abs(r - (ROWS - 1) / 2) <= (lit - 1) / 2;
      g.fillStyle = inside ? (on ? "#fff" : "rgb(255 255 255 / 0.42)") : "rgb(255 255 255 / 0.07)";
      g.beginPath();
      g.arc((i + 0.5) * gap, (r + 0.5) * gap, gap * 0.29, 0, 7);
      g.fill();
    }
  }
}

export function LiveDots({ level, className }: { level: RefObject<number[]>; className?: string }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const show = () => {
      const c = el.current;
      if (!c) return;
      const n = Math.floor(c.clientWidth / (c.clientHeight / ROWS));
      const last = level.current.slice(-n);
      paint(c, [...Array<number>(Math.max(0, n - last.length)).fill(0), ...last], 1);
    };
    show();
    const t = setInterval(show, 66);
    return () => clearInterval(t);
  }, [level]);
  return <canvas ref={el} aria-hidden className={cx("block h-6 w-full min-w-0", className)} />;
}

export const DotMark = () => (
  <svg width="17" height="15" viewBox="0 0 17 15" fill="currentColor" aria-hidden>
    {[1, 3, 5, 3, 1].flatMap((n, x) => Array.from({ length: 5 }, (_, y) => <circle key={`${x}${y}`} cx={1.5 + x * 3.5} cy={1.5 + y * 3} r={1.15} opacity={Math.abs(y - 2) <= (n - 1) / 2 ? 1 : 0.22} />))}
  </svg>
);
