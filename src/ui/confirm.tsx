import { CircleAlert } from "lucide-react";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { message } from "@/lib/format";
import { Button, cx, Dialog, Foot } from ".";

interface Ask {
  title: string;
  about: ReactNode;
  button: string;
  type?: string;
  what?: string;
  forever?: string;
  run: () => Promise<unknown> | unknown;
}
let now: (Ask & { id: number }) | null = null;
let count = 0;
const listeners = new Set<() => void>();
const set = (to: typeof now) => {
  now = to;
  listeners.forEach((fn) => fn());
};
export const ask = (a: Ask) => set({ ...a, id: ++count });

export function Confirm() {
  const a = useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => now);
  const [last, setLast] = useState(a);
  if (a && a !== last) setLast(a);
  const shown = a ?? last;
  return shown && <Question key={shown.id} a={shown} open={a !== null} />;
}

function Question({ a, open }: { a: Ask; open: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [missed, setMissed] = useState(false);
  const ids = useId();
  const ready = !a.type || text.trim() === a.type;
  const close = () => !busy && set(null);
  const go = async () => {
    if (busy) return;
    if (!ready) return setMissed(true);
    setBusy(true);
    setWrong(null);
    try {
      await a.run();
      set(null);
    } catch (e) {
      setWrong(message(e));
    } finally {
      setBusy(false);
    }
  };
  const problem = wrong ?? (missed && !ready ? `${a.what ? `The ${a.what}` : "It"} has to match exactly.` : null);
  return (
    <Dialog open={open} onOpenChange={close} title={a.title} description={a.about} size={a.type ? "form" : "ask"}>
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {a.forever && (
          <p className="mb-5 flex gap-2.5 rounded-[10px] bg-[#ff4d3a]/14 px-3 py-2.5 leading-5 text-[#ff9384]">
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{a.forever}</span>
          </p>
        )}
        {a.type && (
          <>
            <label id={`${ids}l`} htmlFor={ids} className="mb-2 block leading-5 text-soft [overflow-wrap:anywhere]">To confirm, type {a.what && `the ${a.what} `}“<span translate="no" className="font-medium text-ink">{a.type}</span>”</label>
            <input id={ids} data-confirm value={text} disabled={busy} onChange={(e) => { setText(e.target.value); setMissed(false); }} onKeyDown={(e) => { if (e.key === "Enter" && !ready) { e.preventDefault(); setMissed(Boolean(text.trim())); } }} aria-invalid={Boolean(problem)} aria-describedby={problem ? `${ids}e` : undefined} translate="no" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="inset-field h-10 w-full rounded-[10px] px-3" />
          </>
        )}
        <div className={cx("text-[13px] leading-[18px] text-removed", a.type && "-mb-2 mt-1.5 min-h-[18px]")}>{problem && <p id={`${ids}e`} role="alert">{problem}</p>}</div>
        <Foot><Button variant="ghost" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" variant="danger" disabled={!ready} busy={busy}>{a.button}</Button></Foot>
      </form>
    </Dialog>
  );
}
