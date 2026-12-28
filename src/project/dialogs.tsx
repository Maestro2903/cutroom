import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Globe, Link2, Lock, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ProjectDetail, Trash } from "@shared/api";
import { call, q, queryClient } from "@/lib/api";
import { ago, plural } from "@/lib/format";
import { useTeams, workIn } from "@/lib/team";
import { ask } from "@/ui/confirm";
import { Area, Button, buttonClass, cx, Dialog, Empty, Field, Foot, Line, Menu, Select, Spinner, Switch } from "@/ui";
import { Still } from "@/ui/cut";
import { AddPerson, Heading, PersonRow, RolePick, ROLES } from "./access";

export type Run = (name: string, fn: () => Promise<unknown>) => Promise<boolean>;

export const eraseProject = (p: { id: string; name: string; videoCount: number }, then?: () => unknown) =>
  ask({ title: "Delete project", about: <><span className="font-medium text-ink">{p.name}</span> and everything in it{p.videoCount > 0 && `, including ${plural(p.videoCount, "video")},`} is deleted for everyone. Its share links stop working.</>, type: p.name, what: "project name", forever: `Deleting ${p.name} can't be undone.`, button: "Delete project", run: async () => { await call("DELETE", `/projects/${p.id}`); void queryClient.invalidateQueries({ queryKey: ["projects"] }); await then?.(); toast("Project deleted"); } });

export function SettingsDialog({ p, open, onClose, run }: { p: ProjectDetail; open: boolean; onClose: () => void; run: Run }) {
  const navigate = useNavigate();
  const { teams } = useTeams();
  const [template, setTemplate] = useState(p.isTemplate);
  const [team, setTeam] = useState(p.team?.id ?? "");
  const owner = p.role === "owner";
  const places = [["", "None, it's personal"], ...teams.filter((t) => t.role !== "reviewer" || t.id === p.team?.id).map((t) => [t.id, t.name] as const)] as const;
  const save = async (form: FormData) => {
    const moved = owner && team !== (p.team?.id ?? "");
    const ok = await run("settings", () => call("PATCH", `/projects/${p.id}`, { name: form.get("name"), description: form.get("description"), ...(moved && { teamId: team || null }), ...(owner && template !== p.isTemplate && { isTemplate: template, ...(template && { visibility: "public" }) }) }));
    if (!ok) return;
    if (moved) workIn(team);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={onClose} title="Project settings">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}>
        <Field label="Name" name="name" defaultValue={p.name} required maxLength={80} />
        <Area label="Description" name="description" defaultValue={p.description} maxLength={280} />
        {owner && (
          <div className="space-y-1">
            <Line label="Team"><Select label="Team" value={team} options={places} onChange={setTeam} className="w-[210px]" /></Line>
            <Switch label="Template" hint="Anyone can see it and start a project from it" on={template} onChange={setTemplate} />
          </div>
        )}
        <Foot onCancel={onClose} left={owner && <Button variant="ghost" className="-ml-4 !text-removed" onClick={() => { onClose(); eraseProject(p, () => navigate({ to: "/projects" })); }}>Delete project</Button>}><Button type="submit" variant="primary">Save changes</Button></Foot>
      </form>
    </Dialog>
  );
}

export function PeopleDialog({ p, open, onClose, run, online }: { online: ReadonlySet<string>; p: ProjectDetail; open: boolean; onClose: () => void; run: Run }) {
  const { data: me } = useQuery(q.me);
  const owner = p.role === "owner";
  const roles = ["editor", "reviewer"] as const;
  const set = (handle: string, role: "editor" | "reviewer") => call("POST", `/projects/${p.id}/members`, { handle, role });
  const again = () => run("member", async () => {});
  const added = p.members.filter((m) => !m.viaTeam || m.id === me?.id);
  const now = p.visibility === "public" ? "public" : p.team && !p.limited ? "team" : "added";
  const kinds = {
    added: { name: "Only people added", about: p.team ? `The people above, and owners of ${p.team.name}` : "The people above", icon: <Lock size={15} />, change: { visibility: "private", isTemplate: false, limited: true } },
    team: { name: `Everyone in ${p.team?.name}`, about: `${plural(p.team?.people ?? 0, "person", "people")}, with the role they have in the team`, icon: <Users size={15} />, change: { visibility: "private", isTemplate: false, limited: false } },
    public: { name: "Anyone", about: p.isTemplate ? "It's a template: anyone can watch it and start from it" : "Anyone can find it, watch it and make a copy", icon: <Globe size={15} />, change: { visibility: "public" } },
  } as const;
  const pick = (k: keyof typeof kinds) => {
    if (k === now) return;
    const go = () => run("access", () => call("PATCH", `/projects/${p.id}`, kinds[k].change));
    if (k === "public") ask({ title: "Let anyone see it", about: <>Every video and file in <span className="font-medium text-ink">{p.name}</span> can be watched and copied by anyone, and it's listed under Explore.</>, button: "Let anyone see it", run: go });
    else void go();
  };
  const list = (
    <>
      <Heading>People with access</Heading>
      <ul>
        {added.map((m) => (
          <PersonRow key={m.id} who={m} on={online.has(m.id)} note={m.id === me?.id ? "You" : undefined}>
            {!owner || m.role === "owner" || m.viaTeam ? <span className="text-[13px] text-soft">{ROLES[m.role]}</span> : (
              <RolePick role={m.role as "editor" | "reviewer"} from={roles} label={`Role of ${m.name}`} className="-mr-2.5" onPick={(to) => to !== m.role && void run("member", () => set(m.handle, to))} more={[{ label: "Remove from project", danger: true, onSelect: () => ask({ title: "Remove from project", about: <><span className="font-medium text-ink">{m.name}</span> loses access {now === "added" ? "" : "they were given here "}straight away. Their comments stay.</>, button: "Remove", run: () => call("DELETE", `/projects/${p.id}/members/${m.id}`).then(again) }) }]} />
            )}
          </PersonRow>
        ))}
      </ul>
      <div className="mt-4">
        <Heading>Who else can open it</Heading>
        <div className="flex h-[52px] items-center gap-3">
          <span className={cx("grid size-8 shrink-0 place-items-center rounded-full", now === "public" ? "bg-added/20 text-added" : "bg-white/[0.08] text-soft")}>{kinds[now].icon}</span>
          <div className="min-w-0 flex-1">
            {owner ? (
              <Menu align="start" trigger={<button type="button" aria-label={`Who else can open it: ${kinds[now].name}`} className={cx(buttonClass("ghost", "sm"), "-ml-2.5 !h-6 max-w-full !px-2.5 !text-[14px] !font-normal !text-ink")}><span className="truncate">{kinds[now].name}</span><ChevronDown size={13} className="shrink-0 text-faint" /></button>} items={(["added", ...(p.team ? (["team"] as const) : []), "public"] as const).map((k) => ({ label: kinds[k].name, icon: kinds[k].icon, checked: k === now, onSelect: () => pick(k) }))} />
            ) : <p className="truncate leading-6">{kinds[now].name}</p>}
            <p className="truncate text-[13px] leading-[18px] text-faint">{kinds[now].about}</p>
          </div>
        </div>
      </div>
    </>
  );
  return (
    <Dialog open={open} onOpenChange={onClose} title={`Share “${p.name}”`} size="wide">
      {owner ? <AddPerson roles={roles} start="reviewer" already={added.map((m) => m.id)} onAdd={(handle, role) => set(handle, role).then(again)}>{list}</AddPerson> : list}
      <Foot left={<Button onClick={() => void navigator.clipboard.writeText(`${location.origin}/p/${p.id}`).then(() => toast("Link copied. It opens for people with access."), () => toast.error("Your browser blocked copying."))}><Link2 size={15} /> Copy link</Button>}><Button variant="primary" onClick={onClose}>Done</Button></Foot>
    </Dialog>
  );
}

export function RecentlyDeleted({ id, run }: { id: string; run: Run }) {
  const { data } = useQuery({ queryKey: ["trash", id], queryFn: () => call<Trash>("GET", `/projects/${id}/trash`) });
  if (!data) return <Spinner />;
  if (!data.videos.length) return <Empty title="Nothing deleted">Deleted videos stay here for 30 days, in case you want them back.</Empty>;
  const after = () => queryClient.invalidateQueries({ queryKey: ["trash", id] });
  return (
    <section className="max-w-[820px]">
      <p className="text-soft">Kept for 30 days. They still count towards your storage until then.</p>
      <ul className="mt-3">
        {data.videos.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <span className="grid h-12 w-[86px] shrink-0 place-items-center overflow-hidden rounded-[8px] bg-black"><Still cut={v.cut} className="opacity-60" style={v.cut.width / v.cut.height > 86 / 48 ? { width: "100%" } : { height: "100%" }} /></span>
            <span className="min-w-0 flex-1"><span className="block truncate">{v.title}</span><span className="text-[13px] text-faint">Deleted {ago(v.deletedAt)}</span></span>
            <Button size="sm" onClick={() => void run("restore", () => call("POST", `/videos/${v.id}/restore`)).then(after)}>Restore</Button>
            <Button size="sm" variant="ghost" onClick={() => ask({ title: "Delete for good", about: <><span className="font-medium text-ink">{v.title}</span>, every version of it and all its comments are deleted.</>, type: v.title.length <= 32 ? v.title : "delete forever", what: v.title.length <= 32 ? "video title" : undefined, forever: `Deleting ${v.title} for good can't be undone.`, button: "Delete for good", run: () => call("DELETE", `/videos/${v.id}/forever`).then(() => Promise.all([after(), queryClient.invalidateQueries({ queryKey: ["me"] })])) })}>Delete now</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

