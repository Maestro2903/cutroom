import { memo } from "react";

export const Wave = memo(function Wave({ peaks, height, color = "var(--color-soft)", className }: { peaks: number[]; height: number; color?: string; className?: string }) {
  const n = peaks.length;
  if (!n) return <div className="rounded-[6px] bg-fill" style={{ height }} />;
  const y = (v: number) => (Math.max(1.5, (v / 99) * 47)).toFixed(1);
  const d = `M0,50${peaks.map((v, i) => `L${i},${50 - +y(v)}`).join("")}L${n},50${peaks.map((_, i) => `L${n - 1 - i},${50 + +y(peaks[n - 1 - i]!)}`).join("")}Z`;
  return (
    <div className={`overflow-hidden rounded-[6px] bg-fill ${className ?? ""}`} style={{ height }}>
      <svg viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" className="block size-full" aria-hidden><path d={d} fill={color} /></svg>
    </div>
  );
});
