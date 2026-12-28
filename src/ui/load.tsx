import { cx } from ".";

export const Loader = ({ size = 18, now }: { size?: number; now?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden className={cx("shrink-0", !now && "late")}>
    <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" opacity="0.2" />
    <path d="M10 2a8 8 0 0 1 8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="turn" />
  </svg>
);

export const Progress = ({ p, className }: { p: number; className?: string }) => (
  <span role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} className={cx("block h-1 overflow-hidden rounded-full bg-white/10", className)}>
    <i className="block h-full rounded-full bg-ink transition-transform duration-300 ease-out" style={{ transform: `translateX(${(Math.min(1, Math.max(0, p)) - 1) * 100}%)` }} />
  </span>
);

export const Ring = ({ p, size = 18 }: { p: number; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden className="shrink-0 -rotate-90">
    <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" opacity="0.2" />
    <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - Math.min(1, Math.max(0.02, p))} className="transition-[stroke-dashoffset] duration-300 ease-out" />
  </svg>
);
