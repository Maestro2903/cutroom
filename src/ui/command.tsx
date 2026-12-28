import { Dialog as Base } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Clapperboard, Compass, Folder, Keyboard, Layers, LogOut, Search, User } from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Found } from "@shared/api";
import { q } from "@/lib/api";
import { typing } from "@/lib/keys";
import { rank } from "@/lib/rank";
import { cx, Dialog } from ".";
import { signOut } from "./chrome";
import { StatusMark } from "./status";

export interface Command {
  label: string;
  also?: string;
  icon?: ReactNode;
  keys?: string;
  run: () => void;
}

const pages = new Set<{ current: Command[] }>();
export function useCommands(list: Command[]) {
  const latest = useRef(list);
  latest.current = list;
  useEffect(() => {
    pages.add(latest);
    return () => void pages.delete(latest);
  }, []);
}

let showing: "find" | "keys" | null = null;
const listeners = new Set<() => void>();
export const show = (what: typeof showing) => {
  showing = what;
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export function CommandCentre() {
  const now = useSyncExternalStore(subscribe, () => showing);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        if (!showing && document.querySelector("[role=dialog][aria-modal=true], [role=dialog][data-open]:not([data-side])")) return;
        e.preventDefault();
        show(showing === "find" ? null : "find");
      } else if (e.key === "?" && !e.metaKey && !e.ctrlKey && !typing(e) && !document.querySelector("[role=menu]")) {
        e.preventDefault();
        show("keys");
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <Base.Root open={now === "find"} onOpenChange={(o) => show(o ? "find" : null)}>
        <Base.Portal>
          <Base.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Base.Popup aria-label="Search and commands" finalFocus={(how) => how === "keyboard"} className="pop fixed left-1/2 top-[14dvh] z-50 w-[min(620px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden !rounded-[22px]">
            <Finder close={() => show(null)} />
          </Base.Popup>
        </Base.Portal>
      </Base.Root>
      <Shortcuts open={now === "keys"} onClose={() => show(null)} />
    </>
  );
}

function Finder({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const { data: me } = useQuery(q.me);
  const { data: found, isPending } = useQuery({ ...q.find, enabled: Boolean(me) });
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [here] = useState(() => [...pages].flatMap((p) => p.current));

  const groups = useMemo(() => {
    const data: Found = found ?? { projects: [], folders: [], videos: [] };
    const project = new Map(data.projects.map((p) => [p.id, p.name]));
    const go: Command[] = [
      ...(me ? [{ label: "Projects", also: "home all", icon: <Layers size={15} />, run: () => void navigate({ to: "/projects" }) }] : []),
      { label: "Explore", also: "public templates", icon: <Compass size={15} />, run: () => void navigate({ to: "/explore" }) },
      ...(me ? [{ label: "Your profile", also: "account me", icon: <User size={15} />, run: () => void navigate({ to: "/u/$handle", params: { handle: me.handle } }) }] : []),
      { label: "Keyboard shortcuts", also: "keys help", keys: "?", icon: <Keyboard size={15} />, run: () => show("keys") },
      ...(me ? [{ label: "Sign out", also: "log out leave", icon: <LogOut size={15} />, run: () => void signOut() }] : []),
    ];
    const all: { name: string; items: (Command & { note?: string })[]; most: number }[] = [
      { name: "On this page", items: here, most: query ? 8 : 6 },
      { name: "Videos", most: query ? 12 : 5, items: data.videos.map((v) => ({ label: v.title, also: `${project.get(v.projectId) ?? ""} ${v.folder ?? ""}`, note: [project.get(v.projectId), v.folder].filter(Boolean).join(", "), icon: <StatusMark status={v.status} />, run: () => void navigate({ to: "/v/$id", params: { id: v.id } }) })) },
      { name: "Projects", most: query ? 8 : 4, items: data.projects.map((p) => ({ label: p.name, icon: <Clapperboard size={15} />, run: () => void navigate({ to: "/p/$id", params: { id: p.id }, search: {} }) })) },
      { name: "Folders", most: query ? 6 : 0, items: data.folders.map((f) => ({ label: f.name, note: project.get(f.projectId), icon: <Folder size={15} />, run: () => void navigate({ to: "/p/$id", params: { id: f.projectId }, search: { at: f.id } }) })) },
      { name: "Go to", items: go, most: 6 },
    ];
    const scored = all.map((g) => {
      const some = query ? g.items.map((item) => ({ item, n: Math.max(rank(item.label, query), rank(`${item.label} ${item.also ?? ""}`, query) * 0.6) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n) : g.items.map((item) => ({ item, n: 1 }));
      return { name: g.name, best: some[0]?.n ?? 0, items: some.slice(0, g.most).map((x) => x.item) };
    });
    return (query ? scored.sort((a, b) => b.best - a.best) : scored).filter((g) => g.items.length);
  }, [found, query, me, here, navigate]);
  const flat = groups.flatMap((g) => g.items);
  useEffect(() => setAt(0), [query]);
  const to = Math.min(at, flat.length - 1);
  const move = (n: number) => {
    const next = (to + n + flat.length) % flat.length;
    setAt(next);
    list.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const run = (c?: Command) => {
    if (!c) return;
    close();
    setTimeout(c.run, 0);
  };
  let i = -1;
  return (
    <>
      <label className="flex h-14 items-center gap-3 px-5 text-[16px]">
        <Search size={17} className="shrink-0 text-faint" />
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          role="combobox"
          aria-expanded
          aria-controls={id}
          aria-activedescendant={flat.length ? `${id}-${to}` : undefined}
          aria-label="Search and commands"
          placeholder="Search videos, projects and actions"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) move(1);
            else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) move(-1);
            else if (e.key === "Enter") run(flat[to]);
            else return;
            e.preventDefault();
          }}
        />
      </label>
      <div ref={list} id={id} role="listbox" aria-label="Results" className="max-h-[min(440px,56dvh)] overflow-y-auto overscroll-contain border-t px-2 pb-2">
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name}>
            <p className="px-3 pb-1 pt-3 text-[12px] font-medium text-faint">{g.name}</p>
            {g.items.map((c) => {
              const n = ++i;
              return (
                <div key={n} id={`${id}-${n}`} data-i={n} role="option" aria-selected={n === to} onPointerMove={() => n !== to && setAt(n)} onClick={() => run(c)} className={cx("flex h-10 items-center gap-3 rounded-[10px] px-3", n === to && "bg-fill-hover")}>
                  <span className="grid w-4 shrink-0 place-items-center">{c.icon}</span>
                  <span className="min-w-0 truncate">{c.label}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-faint">{(c as { note?: string }).note}</span>
                  {c.keys && <Keys of={c.keys} />}
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length && <p className="px-3 py-8 text-center text-soft">{isPending && me ? "Loading" : `Nothing matches "${query}"`}</p>}
      </div>
    </>
  );
}

const Keys = ({ of }: { of: string }) => <span className="flex shrink-0 gap-1">{of.split(" ").map((k) => <kbd key={k} className="grid h-[22px] min-w-[22px] place-items-center rounded-[6px] bg-white/[0.07] px-1.5 font-sans text-[12px] text-soft shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.14)]">{k}</kbd>)}</span>;

const EVERYWHERE: [string, string][] = [["Search and commands", "⌘ K"], ["Undo", "⌘ Z"], ["Redo", "⇧ ⌘ Z"], ["Show or hide the side panel", "⌘ B"], ["This list", "?"]];
const PROJECT: [string, string][] = [["Show or hide the sidebar", "["], ["Move between videos", "← ↑ ↓ →"], ["Quick look", "Space"], ["Open", "Enter"], ["Select all", "⌘ A"], ["Delete what's selected", "⌫"]];
const VIDEO: [string, string][] = [["Play or pause", "Space"], ["One frame", "← →"], ["Ten frames", "⇧ ← →"], ["One millisecond", "⌥ ← →"], ["Five seconds", "J L"], ["Start or end", "Home End"], ["Write a comment", "C"], ["Draw on the picture", "D"], ["Point at a spot", "P"], ["Record your voice", "V"], ["Record your camera", "R"], ["Mark a range", "I O"], ["Next or previous video", "⇧ N P"], ["Show or hide the timeline", "T"], ["Show or hide the side panel", "]"], ["Mute", "M"], ["Full screen", "F"]];
function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  const video = /^\/(v|s|sample)(\/|$)/.test(location.pathname);
  const groups: [string, [string, string][]][] = [[video ? "Watching" : "In a project", video ? VIDEO : PROJECT], ["Everywhere", EVERYWHERE]];
  return (
    <Dialog open={open} onOpenChange={onClose} close title="Keyboard shortcuts" size={video ? "sheet" : "form"}>
      <div className={cx("gap-x-10", video && "sm:columns-2")}>
        {groups.map(([name, list]) => (
          <section key={name} className="mb-4">
            <h3 className="mb-1 break-after-avoid text-[13px] tracking-normal text-faint">{name}</h3>
            <dl>{list.map(([what, keys]) => <div key={what} className="flex h-9 break-inside-avoid items-center justify-between gap-4"><dt>{what}</dt><dd><Keys of={keys} /></dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
