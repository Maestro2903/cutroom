import { getStroke } from "perfect-freehand";
import { useRef, useState, type PointerEvent } from "react";
import type { Stroke } from "@shared/api";

export const COLORS: Stroke["color"][] = ["#ffffff", "#f4452f", "#ffd23f", "#56c98d", "#6aa5f5"];
type Point = [number, number];

function Shape({ stroke, w, h }: { stroke: Stroke; w: number; h: number }) {
  const pts = stroke.points.map(([x, y]): Point => [x * w, y * h]);
  const size = Math.max(w, h) / 115;
  const [a, b] = [pts[0]!, pts.at(-1)!];
  const color = stroke.color === "#ffd23f" ? "var(--mark, #ffd23f)" : stroke.color;
  const line = { stroke: color, strokeWidth: size, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (stroke.tool === "box")
    return <rect x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(a[0] - b[0])} height={Math.abs(a[1] - b[1])} rx={size} {...line} />;
  if (stroke.tool === "arrow") {
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const head = (turn: number) => `${b[0] - size * 5 * Math.cos(angle + turn)},${b[1] - size * 5 * Math.sin(angle + turn)}`;
    return <path d={`M${a.join()}L${b.join()}M${head(0.5)}L${b.join()}L${head(-0.5)}`} {...line} />;
  }
  const outline = getStroke(pts, { size: size * 1.35, thinning: 0.5, smoothing: 0.6, streamline: 0.4 });
  if (!outline.length) return null;
  const d = outline.reduce((s, [x, y], i, all) => {
    const [nx, ny] = all[(i + 1) % all.length]!;
    return `${s}${x!.toFixed(1)},${y!.toFixed(1)} ${((x! + nx!) / 2).toFixed(1)},${((y! + ny!) / 2).toFixed(1)} `;
  }, `M${outline[0]![0]},${outline[0]![1]}Q`);
  return <path d={`${d}Z`} fill={color} />;
}

export function Drawing({ strokes, w, h, tool, color, onAdd, onLive }: { strokes: Stroke[]; w: number; h: number; tool?: Stroke["tool"]; color?: Stroke["color"]; onAdd?: (s: Stroke) => void; onLive?: (s: Stroke | null) => void }) {
  const [live, setLive] = useState<Stroke | null>(null);
  const liveRef = useRef<Stroke | null>(null);
  const update = (s: Stroke | null) => {
    setLive((liveRef.current = s));
    onLive?.(s);
  };
  const at = (e: { clientX: number; clientY: number }, el: Element): Point => {
    const r = el.getBoundingClientRect();
    const unit = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e4) / 1e4;
    return [unit((e.clientX - r.left) / r.width), unit((e.clientY - r.top) / r.height)];
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!onAdd || !tool || !color || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e, e.currentTarget);
    update({ tool, color, points: [p, p] });
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const s = liveRef.current;
    if (!s) return;
    if (s.tool !== "pen") return update({ ...s, points: [s.points[0]!, at(e, e.currentTarget)] });
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const next = (samples.length ? samples : [e.nativeEvent]).map((x) => at(x, e.currentTarget));
    update({ ...s, points: [...s.points, ...next] });
  };
  const up = () => {
    const s = liveRef.current;
    if (!s) return;
    update(null);
    const step = Math.ceil(s.points.length / 380);
    const points = step > 1 ? s.points.filter((_, i, all) => i % step === 0 || i === all.length - 1) : s.points;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    if (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) > 0.006) onAdd?.({ ...s, points });
  };
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="absolute inset-0 size-full"
      style={{ touchAction: onAdd ? "none" : undefined, pointerEvents: onAdd ? "auto" : "none", cursor: onAdd ? "crosshair" : undefined, filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.45))" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => update(null)}
      aria-hidden
    >
      <filter id="wax" x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="4" result="grain" />
        <feDisplacementMap in="SourceGraphic" in2="grain" scale={Math.max(w, h) / 200} result="rough" />
        <feColorMatrix in="grain" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -6 0 0 0 4.75" result="gaps" />
        <feComposite in="rough" in2="gaps" operator="in" />
      </filter>
      <g filter="url(#wax)">
      {[...strokes, ...(live ? [live] : [])].map((s, i) => <Shape key={i} stroke={s} w={w} h={h} />)}
      </g>
    </svg>
  );
}
