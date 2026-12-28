import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Person } from "@shared/api";
import { q } from "@/lib/api";
import { message } from "@/lib/format";
import { Avatar, Button, buttonClass, cx, Menu, type Item } from "@/ui";
import { Online } from "@/ui/people";

export const ROLES = { owner: "Owner", editor: "Editor", reviewer: "Reviewer" } as const;
export type AnyRole = keyof typeof ROLES;

export const RolePick = <R extends AnyRole>({ role, label, from, onPick, more = [], className }: { role: R; label: string; from: readonly R[]; onPick: (r: R) => void; more?: Item[]; className?: string }) => (
  <Menu
    trigger={<button type="button" aria-label={`${label}: ${ROLES[role]}`} className={cx(buttonClass("ghost", "sm"), "!px-2.5 !font-normal", className)}>{ROLES[role]}<ChevronDown size={13} className="text-faint" /></button>}
    items={[...from.map((x) => ({ label: ROLES[x], checked: x === role, onSelect: () => onPick(x) })), ...(more.length ? (["line", ...more] as const) : [])]}
  />
);

export const PersonRow = ({ who, note, on, children }: { who: Person; note?: string; on?: boolean; children?: ReactNode }) => (
  <li className="flex h-[52px] items-center gap-3">
    <Online on={Boolean(on)}><Avatar name={who.name} image={who.image} size={32} /></Online>
    <div className="min-w-0 flex-1"><p className="truncate leading-5">{who.name}</p><p className="truncate text-[13px] leading-[18px] text-faint">{note ?? `@${who.handle}`}</p></div>
    {children}
  </li>
);

export function AddPerson<R extends AnyRole>({ roles, start, already, onAdd, children }: { roles: readonly R[]; start: R; already: string[]; onAdd: (handle: string, role: R) => Promise<unknown>; children: ReactNode }) {
  const [text, setText] = useState("");
  const [role, setRole] = useState<R>(start);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: known = [] } = useQuery(q.people);
  const words = text.trim().replace(/^@/, "").toLowerCase();
  const found = words ? known.filter((p) => !already.includes(p.id) && `${p.name} ${p.handle}`.toLowerCase().includes(words)).slice(0, 5) : [];
  const add = async (handle: string) => {
    if (!handle || busy) return;
    setBusy(true);
    try {
      await onAdd(handle, role);
      setText("");
    } catch (e) {
      setWrong(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <form className="inset-field cap flex h-11 items-center gap-1 pl-[18px] pr-[5px]" onSubmit={(e) => { e.preventDefault(); void add(words); }}>
        <input value={text} onChange={(e) => { setText(e.target.value); setWrong(null); }} aria-label="Add someone by username" aria-invalid={wrong !== null} placeholder="Add people by name or username" autoComplete="off" autoCapitalize="none" spellCheck={false} className="h-full min-w-0 flex-1 bg-transparent" />
        <RolePick role={role} label="Role" from={roles} onPick={setRole} />
        <Button type="submit" variant="primary" disabled={!words} busy={busy}>Add</Button>
      </form>
      {wrong && <p role="alert" className="mt-2 pl-[18px] text-[13px] text-removed">{wrong}</p>}
      {words && !wrong ? (
        <div className="mt-4 min-h-[120px]">
          {found.length ? (
            <ul className="-mx-2">
              {found.map((p) => <li key={p.id}><button type="button" onClick={() => void add(p.handle)} className="flex h-[52px] w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors hover:bg-white/[0.06]"><Avatar name={p.name} image={p.image} size={32} /><span className="min-w-0 flex-1"><span className="block truncate leading-5">{p.name}</span><span className="block truncate text-[13px] leading-[18px] text-faint">@{p.handle}</span></span></button></li>)}
            </ul>
          ) : <p className="px-[18px] text-[13px] text-faint">Nobody you work with has that name. To add someone new, type the username from their profile page.</p>}
        </div>
      ) : <div className="mt-5">{children}</div>}
    </>
  );
}
export const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-1 text-[14px] font-medium tracking-normal">{children}</h3>;
