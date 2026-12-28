import { Tooltip } from "@base-ui/react/tooltip";
import { Link } from "@tanstack/react-router";
import { ChevronsUpDown, PanelLeft, Plus, Search } from "lucide-react";
import { createContext, use, useState, type ComponentProps, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useKey } from "@/lib/keys";
import { useTeams, workIn } from "@/lib/team";
import { NewTeam } from "@/project/teams";
import { Avatar, cx, IconButton, Menu } from ".";
import { Wordmark } from "./chrome";
import { show as showCentre } from "./command";
import { Pane, useOpen } from "./pane";
import { useSlide } from "./slide";

const Side = createContext({ rail: false, done: () => {} });

export function Tip({ label, children }: { label: ReactNode; children: ComponentProps<typeof Tooltip.Trigger>["render"] }) {
  const { rail } = use(Side);
  return (
    <Tooltip.Root disabled={!rail}>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal><Tooltip.Positioner side="right" sideOffset={10} className="z-50"><Tooltip.Popup className="pop cap px-3 py-1 text-[13px]">{label}</Tooltip.Popup></Tooltip.Positioner></Tooltip.Portal>
    </Tooltip.Root>
  );
}
export const rowClass = (on?: boolean) => cx("group/row relative flex h-8 w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors data-[over]:bg-wax/20", on ? "text-ink" : "text-soft hover:bg-white/[0.05] hover:text-ink");

export function Place({ icon, label, n, on, onClick, end, ...rest }: Omit<ComponentProps<"button">, "children"> & { icon: ReactNode; label: string; n?: number; on?: boolean; end?: ReactNode }) {
  const { done } = use(Side);
  return (
    <Tip label={<>{label}{Boolean(n) && <span className="tc ml-2 text-faint">{n}</span>}</>}>
      <button type="button" aria-label={label} aria-current={on ? "page" : undefined} data-on={on || undefined} onClick={(e) => { onClick?.(e); done(); }} {...rest} className={rowClass(on)}>
        <span className="grid size-4 shrink-0 place-items-center">{icon}</span>
        <span data-words className="flex min-w-0 flex-1 items-center gap-2"><span className="min-w-0 flex-1 truncate">{label}</span>{end}{Boolean(n) && <span className="tc text-[12px] text-faint">{n}</span>}</span>
      </button>
    </Tip>
  );
}
export const Section = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section aria-label={title}><div data-words className="mb-0.5 flex h-7 items-center justify-between pl-3 pr-1"><h2 className="whitespace-nowrap text-[12px] font-medium tracking-normal text-faint">{title}</h2>{action}</div>{children}</section>
);
export const SearchPlace = () => <Place icon={<Search size={15} />} label="Search" onClick={() => showCentre("find")} end={<kbd className="font-sans text-[12px] text-faint">⌘K</kbd>} />;

export const TeamMark = ({ name, size = 24 }: { name: string; size?: number }) => {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return <span aria-hidden className="grid shrink-0 select-none place-items-center font-semibold uppercase leading-none text-white/95" style={{ width: size, height: size, borderRadius: size * 0.29, fontSize: size * 0.46, background: `oklch(0.47 0.09 ${hue})` }}>{[...name.trim()][0] ?? "?"}</span>;
};

export function Switcher() {
  const { teams, team, me } = useTeams();
  const navigate = useNavigate();
  const [making, setMaking] = useState(false);
  if (!me) return null;
  const go = (id: string) => (workIn(id), void navigate({ to: "/projects" }));
  const name = team?.name ?? "Personal";
  return (
    <>
      <Menu
        align="start"
        trigger={
          <button type="button" aria-label={`${name}, change team`} className="flex h-10 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors hover:bg-white/[0.05] data-[popup-open]:bg-white/[0.07]">
            {team ? <TeamMark name={team.name} /> : <Avatar name={me.name} image={me.image} size={24} />}
            <span data-words className="flex min-w-0 flex-1 items-center gap-2 pr-1"><span className="min-w-0 flex-1 truncate font-medium">{name}</span><ChevronsUpDown size={13} className="shrink-0 text-faint" /></span>
          </button>
        }
        items={[
          { label: "Personal", icon: <Avatar name={me.name} image={me.image} size={20} />, checked: !team, onSelect: () => go("") },
          ...teams.map((t) => ({ label: t.name, icon: <TeamMark name={t.name} size={20} />, checked: t.id === team?.id, onSelect: () => go(t.id) })),
          "line",
          { label: "New team", icon: <Plus size={16} />, onSelect: () => setMaking(true) },
        ]}
      />
      <NewTeam open={making} onClose={() => setMaking(false)} onMade={go} />
    </>
  );
}

export function Layout({ label, crumbs, tools, side, children, after, over, ...rest }: Omit<ComponentProps<"div">, "children"> & { label: string; crumbs?: ReactNode; tools?: ReactNode; side: ReactNode; children: ReactNode; after?: ReactNode; over?: boolean }) {
  const [open, setOpen] = useOpen("side");
  const [drawer, setDrawer] = useState(false);
  const { box, bar } = useSlide<HTMLDivElement>();
  const { me } = useTeams();
  const flip = () => setOpen(!open);
  useKey("[", flip);
  useKey("mod+b", flip);
  return (
    <div {...rest} className="flex h-dvh flex-col overflow-clip bg-ground">
      <header className="flex h-14 shrink-0 items-center gap-1 pl-3 pr-4 max-sm:px-3">
        <IconButton label={open ? "Close sidebar" : "Open sidebar"} keys="[" aria-expanded={open} className="mr-1 !size-8 max-lg:!hidden" onClick={flip}><PanelLeft size={16} /></IconButton>
        <IconButton label="Browse" className="!size-8 lg:hidden" onClick={() => setDrawer(true)}><PanelLeft size={16} /></IconButton>
        <Link to={me ? "/projects" : "/"} aria-label={me ? "All projects" : "Cutroom home"} className="mr-4 max-sm:hidden"><Wordmark size={17} /></Link>
        <div className="flex min-w-0 flex-1 items-center gap-1">{crumbs}</div>
        <div className="flex shrink-0 items-center gap-1.5 max-sm:gap-0.5">{tools}</div>
      </header>
      <div className="flex min-h-0 flex-1">
        <Side value={{ rail: !open, done: () => setDrawer(false) }}>
          <Pane name="project-side" label="the sidebar" side="left" open={open} onOpen={setOpen} width={240} min={220} max={() => 360} small="drawer" drawer={drawer} onDrawer={setDrawer} rail={56}>
            <nav aria-label={label} className="h-full overflow-y-auto overflow-x-hidden overscroll-contain px-2 pb-6 [scrollbar-width:none] max-lg:pt-3">
              <div ref={box} className="relative space-y-4"><i ref={bar} aria-hidden className="slide !m-0 rounded-[10px] bg-white/[0.09]" />{side}</div>
            </nav>
          </Pane>
        </Side>
        <main className={cx("card relative mb-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden max-lg:!m-0", over && "shadow-[inset_0_0_0_2px_var(--color-wax)]")}>{children}</main>
        {after}
      </div>
    </div>
  );
}
