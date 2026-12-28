import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowDownUp, ChevronRight, FolderInput, LayoutGrid, Plus, Search, Settings, Trash2, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ProjectCard } from "@shared/api";
import { call, q, queryClient } from "@/lib/api";
import { message } from "@/lib/format";
import { useTeams, workIn } from "@/lib/team";
import { useTitle } from "@/lib/title";
import { eraseProject } from "@/project/dialogs";
import { TeamMembers, TeamSettings } from "@/project/teams";
import { AddSample } from "@/sample/button";
import { Area, Button, Dialog, Empty, Field, flat, Foot, Menu, type Item } from "@/ui";
import { ProjectList, Shell, Title } from "@/ui/chrome";
import { Place, Section } from "@/ui/nav";

const SORTS = { recent: "Last changed", name: "Name" } as const;
type Sort = keyof typeof SORTS;

export function Projects() {
  const { data } = useSuspenseQuery(q.projects);
  const { teams, team, me } = useTeams();
  const navigate = useNavigate();
  const [shared, setShared] = useState(false);
  const [dialog, setDialog] = useState<"new" | "members" | "settings" | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("projects-sort") as Sort | null) ?? "recent");
  const others = data.filter((p) => !p.teamId && p.owner.id !== me?.id);
  const own = data.filter((p) => (team ? p.teamId === team.id : !p.teamId && p.owner.id === me?.id));
  const looking = shared && !team;
  const all = looking ? others : own;
  const words = text.trim().toLowerCase();
  const shown = all.filter((p) => `${p.name} ${p.owner.name}`.toLowerCase().includes(words)).sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));
  const title = looking ? "Shared with me" : "Projects";
  useTitle(team ? `${team.name} projects` : "Projects");
  const canAdd = !looking && team?.role !== "reviewer";

  const create = async (form: FormData) => {
    setBusy(true);
    try {
      const { id } = await call<{ id: string }>("POST", "/projects", { name: form.get("name"), description: form.get("description"), teamId: team?.id ?? null });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      await navigate({ to: "/p/$id", params: { id } });
    } catch (e) {
      toast.error(message(e));
      setBusy(false);
    }
  };
  const move = async (p: ProjectCard, to: string | null) => {
    try {
      await call("PATCH", `/projects/${p.id}`, { teamId: to });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast(`Moved to ${teams.find((t) => t.id === to)?.name ?? "Personal"}`, { action: { label: "Show", onClick: () => workIn(to) } });
    } catch (e) {
      toast.error(message(e));
    }
  };
  const menu = (p: ProjectCard): (Item | "line")[] => {
    const rules = p.owner.id === me?.id || (p.teamId && teams.find((t) => t.id === p.teamId)?.role === "owner");
    const places = [...(p.teamId ? [{ id: null, name: "Personal" }] : []), ...teams.filter((t) => t.id !== p.teamId && t.role !== "reviewer")];
    return [
      { label: "Open", icon: <ChevronRight size={14} />, onSelect: () => void navigate({ to: "/p/$id", params: { id: p.id } }) },
      ...(rules ? [
        ...places.map((t) => ({ label: `Move to ${t.name}`, icon: <FolderInput size={14} />, onSelect: () => void move(p, t.id) })),
        "line" as const,
        { label: "Delete", icon: <Trash2 size={14} />, danger: true, onSelect: () => eraseProject(p) },
      ] : []),
    ];
  };
  const add = <Button size="sm" variant="primary" onClick={() => setDialog("new")}><Plus size={15} /> New project</Button>;
  const side = (
    <>
      <div>
        <Place icon={<LayoutGrid size={15} />} label="Projects" n={own.length} on={!looking} onClick={() => setShared(false)} />
        {!team && others.length > 0 && <Place icon={<Users size={15} />} label="Shared with me" n={others.length} on={looking} onClick={() => setShared(true)} />}
      </div>
      {team && (
        <Section title="Team">
          <Place icon={<Users size={15} />} label="Members" n={team.people} onClick={() => setDialog("members")} />
          {team.role === "owner" && <Place icon={<Settings size={15} />} label="Team settings" onClick={() => setDialog("settings")} />}
        </Section>
      )}
    </>
  );
  return (
    <Shell at="projects" side={side} tools={canAdd && add}>
      <div key={`${team?.id}${looking}`} className="swap">
        <div className="mb-5 flex h-[34px] items-center gap-2">
          <Title>{title}</Title>
          <span className="flex-1" />
          {all.length > 1 && (
            <>
              <label className="inset-field cap flex h-[34px] w-52 min-w-0 items-center gap-2 pl-3.5 pr-1.5"><Search size={14} className="shrink-0 text-faint" /><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter projects" aria-label="Filter projects" className="min-w-0 flex-1 bg-transparent" />{text && <button type="button" aria-label="Clear filter" onClick={() => setText("")} className="grid size-6 place-items-center text-faint hover:text-ink"><X size={13} /></button>}</label>
              <Menu trigger={<button type="button" aria-label={`Sort: ${SORTS[sort]}`} title={`Sort: ${SORTS[sort]}`} className={flat}><ArrowDownUp size={15} /></button>} items={(Object.keys(SORTS) as Sort[]).map((s) => ({ label: SORTS[s], checked: s === sort, onSelect: () => (localStorage.setItem("projects-sort", s), setSort(s)) }))} />
            </>
          )}
        </div>
        {shown.length ? <ProjectList projects={shown} showOwner={looking} menu={menu} /> : words ? <Empty title="Nothing matches">Try another word.</Empty> : (
          <Empty title={team ? `No projects in ${team.name} yet` : "No projects yet"} action={<div className="flex flex-wrap justify-center gap-2">{canAdd && <Button variant="primary" onClick={() => setDialog("new")}><Plus size={15} /> New project</Button>}{!team && <AddSample label="Add a sample project" />}{team?.role === "owner" && <Button onClick={() => setDialog("members")}><UserPlus size={15} /> Invite people</Button>}{!team && <Button onClick={() => void navigate({ to: "/sample" })}>Open the sample</Button>}</div>}>
            {team ? (canAdd ? "Everyone in the team can open what you add here." : "Projects your team adds show up here.") : "A project holds your videos, every version of them, and the files that go with them."}
          </Empty>
        )}
      </div>
      <Dialog open={dialog === "new"} onOpenChange={() => setDialog(null)} title="New project" description={team ? <>Everyone in <span className="font-medium text-ink">{team.name}</span> can open it.</> : "Only you can open it until you share it."}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(new FormData(e.currentTarget)); }}>
          <Field label="Name" name="name" required maxLength={80} autoComplete="off" />
          <Area label="Description (optional)" name="description" maxLength={280} />
          <Foot onCancel={() => setDialog(null)}><Button type="submit" variant="primary" busy={busy}>Create project</Button></Foot>
        </form>
      </Dialog>
      {team && <TeamMembers team={team} open={dialog === "members"} onClose={() => setDialog(null)} />}
      {team?.role === "owner" && dialog === "settings" && <TeamSettings team={team} open onClose={() => setDialog(null)} />}
    </Shell>
  );
}
