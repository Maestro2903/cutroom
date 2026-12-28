import { ChevronDown } from "lucide-react";
import { STATUSES, type Status } from "@shared/api";
import { cx, Menu } from ".";

export const STATUS: Record<Status, { name: string; color: string }> = {
  progress: { name: "In progress", color: "#8ab4ff" },
  review: { name: "Needs review", color: "var(--color-wax)" },
  changes: { name: "Changes requested", color: "var(--color-trimmed)" },
  approved: { name: "Approved", color: "var(--color-added)" },
};
export function StatusMark({ status, size = 12 }: { status: Status; size?: number }) {
  const { color } = STATUS[status];
  const part = { progress: 0.25, review: 0.5, changes: 0.75, approved: 1 }[status];
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" className="shrink-0 -rotate-90" aria-hidden>
      <circle cx="6" cy="6" r="5" fill="none" stroke={color} strokeWidth="1.6" opacity={part === 1 ? 1 : 0.55} />
      <circle cx="6" cy="6" r={part === 1 ? 3 : 1.6} fill="none" stroke={color} strokeWidth={part === 1 ? 6 : 3.2} pathLength={1} strokeDasharray={`${part} 1`} />
    </svg>
  );
}
export const statusItems = (now: Status | null, set: (s: Status) => void) => STATUSES.map((s) => ({ label: STATUS[s].name, icon: <StatusMark status={s} />, checked: s === now, onSelect: () => set(s) }));

export function StatusPick({ status, onSet, className, align }: { status: Status; onSet?: (s: Status) => void; className?: string; align?: "start" | "end" }) {
  const look = cx("flex h-[26px] min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[13px] text-soft", className);
  if (!onSet) return <span className={look}><StatusMark status={status} /> {STATUS[status].name}</span>;
  return <Menu align={align ?? "start"} trigger={<button type="button" aria-label={`Status: ${STATUS[status].name}`} className={cx(look, "transition-colors hover:bg-fill-hover hover:text-ink data-[popup-open]:bg-fill-hover")}><StatusMark status={status} /> {STATUS[status].name} <ChevronDown size={12} className="text-faint" /></button>} items={statusItems(status, onSet)} />;
}
