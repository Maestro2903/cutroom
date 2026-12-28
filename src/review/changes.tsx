import { clock as clockTime, delta, type Rate } from "@shared/timecode";
import type { Change, Diff } from "@shared/timeline";
import { plural } from "@/lib/format";
import { changeStyle } from "@/ui";

function detail(c: Change, rate: Rate): string {
  const { before: a, after: b } = c;
  if (c.type === "trimmed") {
    const parts = [c.head && `${delta(c.head, rate)} at the start`, c.tail && `${delta(c.tail, rate)} at the end`].filter(Boolean);
    return `${parts.join(", ")}`;
  }
  if (c.type === "moved" && a && b) return `${clockTime(a.start, rate)} to ${clockTime(b.start, rate)}`;
  if (c.type === "retimed" && a && b) return `${Math.round(a.speed * 100)}% to ${Math.round(b.speed * 100)}%`;
  if (c.type === "toggled") return `turned ${b?.enabled ? "on" : "off"}`;
  const clip = (b ?? a)!;
  return `${((clip.end - clip.start) * rate.den / rate.num).toFixed(1)}s long`;
}

export function DiffSummary({ diff, rate }: { diff: Diff; rate: Rate }) {
  if (!diff.changes.length) return <p className="text-soft">The timelines match. Colour, effects and titles aren't compared.</p>;
  return (
    <p className="text-soft">
      <span className="text-ink">{plural(diff.changes.length, "change")}</span>, {plural(diff.unchanged, "clip")} untouched
      {diff.durationDelta !== 0 && <>, {delta(diff.durationDelta, rate)} overall</>}
    </p>
  );
}

export function ChangeList({ diff, rate, onSelect }: { diff: Diff; rate: Rate; onSelect?: (frame: number) => void }) {
  return (
    <ul>
      {diff.changes.slice(0, 300).map((c, i) => {
        const { icon: Icon, label, color } = changeStyle[c.type];
        const clip = (c.after ?? c.before)!;
        return (
          <li key={i}>
            <button
              type="button"
              onClick={() => onSelect?.(clip.start)}
              className="flex w-full items-start gap-3 rounded-clip px-2.5 py-2.5 text-left transition-colors hover:bg-fill"
            >
              <span className="mt-px grid size-5 shrink-0 place-items-center rounded-[6px] text-ground" style={{ background: color }} aria-hidden><Icon size={13} strokeWidth={2.6} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{clip.name}</span>
                <span className="block truncate text-[14px] text-soft">{label}, {detail(c, rate)}</span>
              </span>
              <span className="tc text-[14px] text-faint">{clockTime(clip.start, rate)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
