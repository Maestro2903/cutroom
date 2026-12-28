import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { call, q, queryClient } from "@/lib/api";
import { message } from "@/lib/format";
import { Area, Avatar, Button, Dialog, Empty, Field, Foot } from "@/ui";
import { ask } from "@/ui/confirm";
import { LogoField, type LogoChange } from "@/ui/logo";
import { ProjectList, Shell, Title } from "@/ui/chrome";

export function Profile() {
  const { handle } = useParams({ from: "/u/$handle" });
  const { data: who } = useSuspenseQuery(q.profile(handle));
  const { data: me } = useQuery(q.me);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [logo, setLogo] = useState<LogoChange>(null);
  const mine = me?.id === who.id;
  const save = async (form: FormData) => {
    const next = String(form.get("handle"));
    try {
      if (logo) await call("PUT", "/me/logo", logo);
      await call("PATCH", "/me", { name: form.get("name"), handle: next, bio: form.get("bio") });
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      if (next === handle) await queryClient.invalidateQueries({ queryKey: ["profile"] });
      else await navigate({ to: "/u/$handle", params: { handle: next }, replace: true });
    } catch (e) {
      toast.error(message(e));
    }
  };
  const erase = () => {
    setOpen(false);
    ask({
      title: "Delete account",
      about: "Your personal projects, every video in them and their share links are deleted. Projects you started in a team stay with the team. Comments you left on other people's videos stay, without your name.",
      type: who.handle,
      what: "username",
      forever: "Deleting your account can't be undone.",
      button: "Delete account",
      run: async () => {
        await call("DELETE", "/me", { username: who.handle });
        queryClient.clear();
        location.href = "/";
      },
    });
  };
  return (
    <Shell>
      <div className="mb-8 flex flex-wrap items-center gap-5">
        <Avatar name={who.name} image={who.image} size={72} />
        <div className="min-w-0 flex-1 basis-60">
          <Title>{who.name}</Title>
          <p className="text-soft">@{who.handle}</p>
          {who.bio && <p className="mt-1.5 max-w-lg">{who.bio}</p>}
        </div>
        {mine && <Button onClick={() => setOpen(true)}>Edit profile</Button>}
      </div>
      {who.projects.length ? <ProjectList projects={who.projects} /> : <Empty title="No public projects">{mine ? "Make a project public in its settings to show it here." : "Nothing to see here yet."}</Empty>}
      {mine && (
        <Dialog open={open} onOpenChange={setOpen} title="Edit profile">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}>
            <Field label="Name" name="name" defaultValue={who.name} required maxLength={80} />
            <Field label="Username" name="handle" defaultValue={who.handle} required maxLength={30} autoCapitalize="none" hint="Give this to people so they can add you to projects." />
            <Area label="Bio (optional)" name="bio" defaultValue={who.bio} maxLength={160} />
            <LogoField now={me.logo} onChange={setLogo} />
            <Foot onCancel={() => setOpen(false)} left={<Button variant="ghost" className="-ml-4 !text-removed" onClick={erase}>Delete account</Button>}><Button type="submit" variant="primary">Save changes</Button></Foot>
          </form>
        </Dialog>
      )}
    </Shell>
  );
}
