import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { due, dueDay, endOf } from "@/lib/due";
import { Button, cx, Dialog, Foot, IconButton } from ".";

const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const firstDay = (() => {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1;
  } catch {
    return 1;
  }
})() % 7;

function Calendar({ value, onPick }: { value: Date | null; onPick: (d: Date) => void }) {
  const today = new Date();
  const [month, setMonth] = useState(() => new Date((value ?? today).getFullYear(), (value ?? today).getMonth(), 1));
  const lead = (month.getDay() - firstDay + 7) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - lead + 1));
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const move = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-day]")];
    all[all.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus();
  };
  return (
    <div>
      <div className="mb-2 flex h-8 items-center">
        <span className="flex-1 pl-2.5 font-medium" aria-live="polite">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
        <IconButton label="Earlier month" onClick={() => turn(-1)}><ChevronLeft size={16} /></IconButton>
        <IconButton label="Later month" onClick={() => turn(1)}><ChevronRight size={16} /></IconButton>
      </div>
      <div className="grid grid-cols-7 place-items-center gap-y-0.5" onKeyDown={move}>
        {days.slice(0, 7).map((d) => <span key={d.getDay()} aria-hidden className="grid h-7 place-items-center text-[12px] text-faint">{d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}</span>)}
        {days.map((d) => {
          const on = value !== null && same(d, value);
          const past = endOf(d) <= today.getTime();
          return <button key={d.toDateString()} type="button" data-day disabled={past} aria-pressed={on} aria-label={d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} onClick={() => onPick(d)} className={cx("tc grid size-9 place-items-center rounded-full transition-colors", on ? "bg-white font-medium text-ground" : past ? "text-white/20" : cx("hover:bg-fill-hover", d.getMonth() !== month.getMonth() && "text-faint"), !on && same(d, today) && "shadow-[inset_0_0_0_1px_rgb(255_255_255/0.3)]")}>{d.getDate()}</button>;
        })}
      </div>
    </div>
  );
}

export function DueDialog({ open, at, title, onClose, onSet }: { open: boolean; at: number | null; title: string; onClose: () => void; onSet: (at: number | null) => void }) {
  const [day, setDay] = useState<Date | null>(null);
  const shown = day ?? (at ? dueDay(at) : null);
  const close = () => (setDay(null), onClose());
  return (
    <Dialog open={open} onOpenChange={close} title="Due date" description={<span className="line-clamp-2">For <span className="font-medium text-ink">{title}</span></span>} size="ask" quiet>
      {open && <Calendar key={title} value={shown} onPick={setDay} />}
      <Foot onCancel={close} left={at !== null && <Button variant="ghost" className="-ml-4" onClick={() => (onSet(null), close())}>Remove</Button>}>
        <Button variant="primary" disabled={!day} onClick={() => (onSet(endOf(day!)), close())}>Set date</Button>
      </Foot>
    </Dialog>
  );
}

export function DueTag({ at, done, onClick, icon, className }: { at: number; done?: boolean; onClick?: () => void; icon?: boolean; className?: string }) {
  const { text, late, soon } = due(at, done);
  const look = cx("flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full text-[13px]", late ? "text-removed" : soon ? "text-wax" : "text-soft", className);
  const words = <>{icon && <CalendarDays size={13} />}{late ? "Was due" : "Due"} {text}</>;
  return onClick ? <button type="button" onClick={onClick} className={cx(look, "px-2 transition-colors hover:bg-fill-hover")}>{words}</button> : <span className={look}>{words}</span>;
}
