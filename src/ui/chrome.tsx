import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Compass, Ellipsis, LayoutGrid, Star } from "lucide-react";
import { useTeams, workIn } from "@/lib/team";
import { Layout, Place, SearchPlace, Section, Switcher, TeamMark } from "./nav";
import type { ReactNode } from "react";
import { type ProjectCard } from "@shared/api";
import { q, queryClient } from "@/lib/api";
import { ago, bytes, plural } from "@/lib/format";
import { Avatar, buttonClass, cx, flat, Menu, RightClick, type Item } from ".";
import { NoticeBell } from "@/notices";
import { CutStack } from "./cut";

export const Wordmark = ({ size = 20 }: { size?: number }) => (
  <span className="inline-flex select-none items-center font-display leading-none" style={{ fontSize: size }}>
    <span className="font-[720]" style={{ fontStretch: "125%" }}>Cut</span>
    <i className="mx-[0.13em] h-[1.25em] w-[0.12em] bg-playhead" aria-hidden />
    <span className="font-medium" style={{ fontStretch: "68%" }}>room</span>
  </span>
);

export async function signOut() {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  queryClient.clear();
  location.href = "/";
}

export function Account() {
  const { data: me } = useQuery(q.me);
  const navigate = useNavigate();
  if (!me) return <Link to="/login" className={buttonClass("secondary", "sm")}>Sign in</Link>;
  return (
    <Menu
      trigger={<button type="button" aria-label="Account" className="ml-1 rounded-full"><Avatar name={me.name} image={me.image} size={28} /></button>}
      items={[
        { label: "Your profile", onSelect: () => void navigate({ to: "/u/$handle", params: { handle: me.handle } }) },
        { label: "Storage used", hint: `${bytes(me.usedBytes)} of ${bytes(me.limitBytes)}`, disabled: true, onSelect: () => {} },
        "line",
        { label: "Sign out", onSelect: () => void signOut() },
      ]}
    />
  );
}

export function Header({ over }: { over?: boolean }) {
  const { data: me } = useQuery(q.me);
  const link = "px-3 py-2 text-soft transition-colors hover:text-ink data-[status=active]:text-ink";
  return (
    <header className={cx("z-30", over ? "relative" : "sticky top-0 bg-ground")}>
      <nav className={cx("mx-auto flex h-16 items-center px-5 sm:px-8", over ? "max-w-[1264px]" : "max-w-[1360px]")} aria-label="Main">
        <Link to={me && !over ? "/projects" : "/"} aria-label="Cutroom home" className="mr-5"><Wordmark /></Link>
        {me && <Link to="/projects" className={link}>Projects</Link>}
        <Link to="/explore" className={link}>Explore</Link>
        <div className="flex-1" />
        {me && <span className="mr-2"><NoticeBell /></span>}
        <Account />
      </nav>
    </header>
  );
}

export function Shell({ at, crumbs, tools, side, children }: { at?: "projects" | "explore"; crumbs?: ReactNode; tools?: ReactNode; side?: ReactNode; children: ReactNode }) {
  const { me, team } = useTeams();
  const navigate = useNavigate();
  if (!me) return <div className="min-h-dvh"><Header /><main className="mx-auto max-w-[1360px] px-5 pb-24 pt-8 sm:px-8">{children}</main></div>;
  return (
    <Layout
      label="Cutroom"
      crumbs={crumbs}
      tools={<><NoticeBell /><Account />{tools && <span className="ml-1.5">{tools}</span>}</>}
      side={
        <>
          <div className="space-y-1"><Switcher /><SearchPlace /></div>
          {side ?? <div><Place icon={<LayoutGrid size={15} />} label="Projects" onClick={() => void navigate({ to: "/projects" })} /></div>}
          <Section title="Discover"><Place icon={<Compass size={15} />} label="Explore" on={at === "explore"} onClick={() => void navigate({ to: "/explore" })} /></Section>
        </>
      }
    >
      <div data-page={team?.id ?? "me"} className="min-h-0 flex-1 overflow-y-auto px-6 pb-16 pt-[11px] max-sm:px-4">{children}</div>
    </Layout>
  );
}
export function Home({ team, plain }: { team: { id: string; name: string } | null; plain?: boolean }) {
  return <Link to="/projects" onClick={() => workIn(team?.id ?? null)} className="flex max-w-[200px] shrink-0 items-center gap-2 rounded-[8px] px-1.5 py-1 text-soft transition-colors hover:text-ink">{team && !plain && <TeamMark name={team.name} size={18} />}<span className="truncate">{(!plain && team?.name) || "Projects"}</span></Link>;
}

export const Title = ({ children }: { children: ReactNode }) => <h1 className="min-w-0 text-[20px] leading-7 tracking-[-0.02em] [overflow-wrap:anywhere]">{children}</h1>;

export function ProjectList({ projects, showOwner, menu }: { projects: ProjectCard[]; showOwner?: boolean; menu?: (p: ProjectCard) => (Item | "line")[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-x-5 gap-y-8">
      {projects.map((p) => {
        const items = menu?.(p) ?? [];
        const card = (
          <Link to="/p/$id" params={{ id: p.id }} className="group block">
            {p.cuts.length ? <CutStack cuts={p.cuts} more={p.videoCount - Math.min(3, p.cuts.length)} /> : <div className="grid h-[232px] place-items-center rounded-[16px] bg-white/[0.03] text-faint">No videos yet</div>}
          </Link>
        );
        return (
          <li key={p.id} data-project={p.id} className="group/card min-w-0">
            {items.length ? <RightClick items={items}>{card}</RightClick> : card}
            <div className="mt-2.5 flex items-start gap-1 pl-1">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[14px] font-medium leading-5 tracking-normal"><Link to="/p/$id" params={{ id: p.id }} className="hover:underline">{p.name}</Link></h2>
                <p className="flex items-center gap-1.5 truncate text-[13px] text-faint">{p.isTemplate && p.fileCount ? plural(p.fileCount, "file") : plural(p.videoCount, "video")}, {showOwner ? `by ${p.owner.name}` : ago(p.updatedAt)}{p.stars > 0 && <span className="flex items-center gap-1"><Star size={12} fill={p.starred ? "currentColor" : "none"} aria-label="Stars" />{p.stars}</span>}</p>
              </div>
              {items.length > 0 && <Menu trigger={<button type="button" aria-label={`${p.name} options`} className={cx(flat, "text-faint")}><Ellipsis size={15} /></button>} items={items} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
