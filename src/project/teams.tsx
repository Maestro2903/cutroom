import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Link2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { TeamCard, TeamRole } from "@shared/api";
import { call, q, queryClient } from "@/lib/api";
import { message, plural } from "@/lib/format";
import { workIn } from "@/lib/team";
import { useTitle } from "@/lib/title";
import { AddPerson, Heading, PersonRow, RolePick } from "@/project/access";
import { Avatar, Button, buttonClass, Dialog, Field, Foot, IconButton, Spinner } from "@/ui";
import { Wordmark } from "@/ui/chrome";
import { ask } from "@/ui/confirm";
import { LogoField, type LogoChange } from "@/ui/logo";
import { TeamMark } from "@/ui/nav";

const refresh = () => Promise.all(["teams", "projects", "project", "people"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

export function NewTeam({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const make = async (name: string) => {
    setBusy(true);
    try {
      const { id } = await call<{ id: string }>("POST", "/teams", { name });
      await refresh();
      onClose();
      onMade(id);
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onClose} title="New team" description="Everyone in a team can open its projects." size="ask">
      <form onSubmit={(e) => { e.preventDefault(); void make(String(new FormData(e.currentTarget).get("name"))); }}>
        <Field bare label="Team name" name="name" required maxLength={60} autoComplete="off" />
        <Foot onCancel={onClose}><Button type="submit" variant="primary" busy={busy}>Create team</Button></Foot>
      </form>
    </Dialog>
  );
}

const ALL = ["owner", "editor", "reviewer"] as const;
const INVITED = ["editor", "reviewer"] as const;

export function TeamMembers({ team, open, onClose }: { team: TeamCard; open: boolean; onClose: () => void }) {
  const { data } = useQuery({ ...q.team(team.id), enabled: open });
  const { data: me } = useQuery(q.me);
  const navigate = useNavigate();
  const [as, setAs] = useState<"editor" | "reviewer">("editor");
  const owner = team.role === "owner";
  const after = () => Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ["team", team.id] })]);
  const place = (handle: string, role: TeamRole) => call("POST", `/teams/${team.id}/members`, { handle, role }).then(after);
  const invite = async (fresh: boolean) => {
    try {
      const { token } = await call<{ token: string }>("POST", `/teams/${team.id}/invite`, { role: as, fresh });
      const link = `${location.origin}/join/${token}`;
      await navigator.clipboard.writeText(link).then(() => toast(fresh ? "New link copied. The old one no longer works." : "Invite link copied"), () => toast.error("Your browser blocked copying. Here's the link", { description: link, duration: 30_000 }));
    } catch (e) {
      toast.error(message(e));
    }
  };
  const leave = () => ask({ title: "Leave team", about: <>You lose access to the projects in <span className="font-medium text-ink">{team.name}</span>. Projects you started there go to its owner.</>, button: "Leave team", run: async () => { await call("DELETE", `/teams/${team.id}/members/${me!.id}`); onClose(); workIn(null); await navigate({ to: "/projects" }); await refresh(); } });
  const list = data && (
    <>
      <Heading>{plural(data.members.length, "person", "people")} in this team</Heading>
      <ul>
        {data.members.map((m) => {
          const mine = m.id === me?.id;
          const out = mine ? { label: "Leave team", danger: true, onSelect: leave } : { label: "Remove from team", danger: true, onSelect: () => ask({ title: "Remove from team", about: <><span className="font-medium text-ink">{m.name}</span> loses access to every project in this team straight away. Projects they started stay in the team.</>, button: "Remove", run: () => call("DELETE", `/teams/${team.id}/members/${m.id}`).then(after) }) };
          return (
            <PersonRow key={m.id} who={m} note={mine ? "You" : undefined}>
              {owner ? <RolePick role={m.role} label={`Role of ${m.name}`} from={ALL} className="-mr-2.5" onPick={(to) => to !== m.role && void place(m.handle, to).catch((e) => toast.error(message(e)))} more={[out]} />
              : mine ? <Button variant="ghost" size="sm" className="-mr-3.5" onClick={leave}>Leave team</Button>
              : <span className="text-[13px] text-soft">{{ owner: "Owner", editor: "Editor", reviewer: "Reviewer" }[m.role]}</span>}
            </PersonRow>
          );
        })}
      </ul>
      {owner && (
        <div className="mt-4">
          <Heading>Invite link</Heading>
          <div className="flex h-[52px] items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.08] text-soft"><Link2 size={15} /></span>
            <div className="min-w-0 flex-1"><p className="truncate leading-5">Anyone with the link can join</p><p className="truncate text-[13px] leading-[18px] text-faint">It works for 14 days</p></div>
            <IconButton label="Make a new link" onClick={() => ask({ title: "Make a new link", about: "The link you've already sent stops working. People who joined with it stay.", button: "Make new link", run: () => invite(true) })}><RotateCcw size={14} /></IconButton>
            <RolePick role={as} label="They join as" from={INVITED} onPick={setAs} className="-mr-2.5" />
          </div>
        </div>
      )}
    </>
  );
  return (
    <Dialog open={open} onOpenChange={onClose} title={`Members of ${team.name}`} size="wide">
      {!data ? <Spinner /> : owner ? <AddPerson roles={ALL} start="editor" already={data.members.map((m) => m.id)} onAdd={place}>{list}</AddPerson> : list}
      <Foot left={owner && <Button onClick={() => void invite(false)}><Link2 size={15} /> Copy invite link</Button>}><Button variant="primary" onClick={onClose}>Done</Button></Foot>
    </Dialog>
  );
}

export function TeamSettings({ team, open, onClose }: { team: TeamCard; open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<LogoChange>(null);
  const save = async (name: string) => {
    setBusy(true);
    try {
      if (logo) await call("PUT", `/teams/${team.id}/logo`, logo);
      if (name !== team.name) await call("PATCH", `/teams/${team.id}`, { name });
      await refresh();
      onClose();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  const erase = () => {
    onClose();
    ask({ title: "Delete team", about: <><span className="font-medium text-ink">{team.name}</span> goes away for all {plural(team.people, "person", "people")} in it. Its projects aren't deleted. Each goes back to whoever owns it.</>, type: team.name, what: "team name", forever: `Deleting ${team.name} can't be undone.`, button: "Delete team", run: async () => { await call("DELETE", `/teams/${team.id}`); workIn(null); await refresh(); toast("Team deleted"); } });
  };
  return (
    <Dialog open={open} onOpenChange={onClose} title="Team settings">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(String(new FormData(e.currentTarget).get("name"))); }}>
        <Field label="Team name" name="name" defaultValue={team.name} required maxLength={60} autoComplete="off" />
        <LogoField now={team.logo} onChange={setLogo} />
        <Foot onCancel={onClose} left={<Button variant="ghost" className="-ml-4 !text-removed" onClick={erase}>Delete team</Button>}><Button type="submit" variant="primary" busy={busy}>Save changes</Button></Foot>
      </form>
    </Dialog>
  );
}

export function Join() {
  const { token } = useParams({ from: "/join/$token" });
  const { data: to } = useSuspenseQuery(q.invite(token));
  const { data: me } = useQuery(q.me);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  useTitle(`Join ${to.name}`);
  const enter = async () => {
    setBusy(true);
    try {
      if (!to.already) await call("POST", `/join/${token}`);
      workIn(to.id);
      await refresh();
      await navigate({ to: "/projects" });
    } catch (e) {
      toast.error(message(e));
      setBusy(false);
    }
  };
  const first = to.faces[0]?.name ?? "Someone";
  return (
    <main className="relative grid min-h-dvh place-items-center px-5">
      <span className="absolute left-6 top-5"><Wordmark size={17} /></span>
      <div className="flex w-full max-w-[340px] flex-col items-center text-center">
        {to.logo ? <img src={to.logo} alt="" className="max-h-14 max-w-[220px] object-contain" /> : <TeamMark name={to.name} size={56} />}
        <h1 className="mt-5 text-[28px] leading-8 [overflow-wrap:anywhere]">{to.already ? to.name : `Join ${to.name}`}</h1>
        <p className="mt-2 text-soft [text-wrap:balance]">{to.already ? "You're already in this team." : `You'll join as ${to.role === "editor" ? "an editor, so you can upload and organise videos" : "a reviewer, so you can comment and approve"}.`}</p>
        <div className="mt-5 flex items-center gap-2.5 text-[13px] text-faint"><span className="flex -space-x-1.5">{to.faces.map((f, i) => <span key={i} className="rounded-full shadow-[0_0_0_2px_var(--color-ground)]"><Avatar name={f.name} image={f.image} size={24} /></span>)}</span>{to.people > 1 ? `${first} and ${plural(to.people - 1, "other")} are in this team` : `${first} is in this team`}</div>
        {me ? <Button size="lg" variant="primary" busy={busy} className="mt-7 w-full" onClick={() => void enter()}>{to.already ? "Open team" : "Join team"}</Button>
        : <Link to="/login" search={{ next: `/join/${token}` }} className={`${buttonClass("primary", "lg")} mt-7 w-full`}>Sign in to join</Link>}
      </div>
    </main>
  );
}
