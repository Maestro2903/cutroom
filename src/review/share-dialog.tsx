import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Eye, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { LinkView, ShareLink, VideoCard } from "@shared/api";
import { call, q } from "@/lib/api";
import { ask } from "@/ui/confirm";
import { ago, message } from "@/lib/format";
import { Progress } from "@/ui/load";
import { useState } from "react";
import { Avatar, Button, cx, Dialog, Field, Foot, IconButton, Line, Select, Spinner, Switch } from "@/ui";

export function ShareDialog({ open, onClose, projectId, videos: given, choices }: { open: boolean; onClose: () => void; projectId: string; videos: { id: string; title: string }[]; choices?: VideoCard[] }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(choices?.length === 1 ? [choices[0]!.id] : []));
  const videos = choices ? choices.filter((v) => chosen.has(v.id)) : given;
  const client = useQueryClient();
  const { data } = useQuery({ ...q.project(projectId), enabled: open });
  const links = choices ? [] : (data?.shares ?? []).filter((l) => videos.every((v) => l.videoIds.includes(v.id)));
  const [can, setCan] = useState(true);
  const [days, setDays] = useState<"0" | "7" | "30">("0");
  const [download, setDownload] = useState(false);
  const [password, setPassword] = useState("");
  const [watermark, setWatermark] = useState("");
  const [title, setTitle] = useState("");
  const [locked, setLocked] = useState(false);
  const [marked, setMarked] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["project", projectId] });
  const create = async () => {
    try {
      const { token } = await call<{ token: string }>("POST", `/projects/${projectId}/shares`, { ids: videos.map((v) => v.id), title, canComment: can, canDownload: download, watermark: marked ? watermark : "", password: locked ? password : "", days: Number(days) || null });
      setPassword("");
      setLocked(false);
      setMarked(false);
      setWatermark("");
      setTitle("");
      await refresh();
      await copyLink(token);
      if (choices) onClose();
    } catch (e) {
      toast.error(message(e));
    }
  };
  const many = videos.length > 1;
  return (
    <Dialog open={open} onOpenChange={onClose} title={choices ? "New share link" : many ? `Share ${videos.length} videos` : "Share video"} description={choices || many ? "Anyone with the link can watch. They don't need an account." : <>Anyone with the link can watch <span className="font-medium text-ink">{videos[0]?.title}</span>. They don't need an account.</>} >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        {choices && (
          <ul aria-label="Videos to share" className="-mx-2 max-h-[232px] overflow-y-auto">
            {choices.map((v) => {
              const on = chosen.has(v.id);
              return (
                <li key={v.id}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => setChosen((c) => { const n = new Set(c); if (!n.delete(v.id)) n.add(v.id); return n; })} className="flex h-[52px] w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors hover:bg-white/[0.045]">
                    <span className={cx("grid size-5 shrink-0 place-items-center rounded-[6px] transition-colors", on ? "bg-white text-ground" : "shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.3)]")}>{on && <Check size={13} strokeWidth={3} />}</span>
                    <span className="grid h-9 w-16 shrink-0 place-items-center overflow-hidden rounded-[6px] bg-black">{v.cut.poster && <img src={v.cut.poster} alt="" className="size-full object-contain" />}</span>
                    <span className="min-w-0 flex-1 truncate">{v.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {many && <Field label="Link name (optional)" value={title} maxLength={80} autoComplete="off" placeholder="First cuts for the client" onChange={(e) => setTitle(e.target.value)} />}
        <div>
          <Switch label="Allow comments" on={can} onChange={setCan} />
          <Switch label="Allow downloads" on={download} onChange={setDownload} />
          <Switch label="Password" on={locked} onChange={setLocked} />
          {locked && <input autoFocus required value={password} maxLength={80} aria-label="Password for this link" placeholder="Choose a password" autoComplete="off" onChange={(e) => setPassword(e.target.value)} className="inset-field arrive mb-2 h-10 w-full rounded-[10px] px-3" />}
          <Switch label="Watermark" hint={marked && download ? "Shown over the player, not on downloaded files" : undefined} on={marked} onChange={setMarked} />
          {marked && <input autoFocus required value={watermark} maxLength={60} aria-label="Watermark text" placeholder="Client name, or Draft" autoComplete="off" onChange={(e) => setWatermark(e.target.value)} className="inset-field arrive mb-2 h-10 w-full rounded-[10px] px-3" />}
          <Line label="Link expires"><Select label="Link expires" value={days} onChange={setDays} options={[["0", "Never"], ["7", "In 7 days"], ["30", "In 30 days"]]} className="w-[128px]" /></Line>
        </div>
        {links.length > 0 && <div><h3 className="mb-1 text-[14px] font-medium tracking-normal">{many ? "Links with all of these" : "Links to this video"}</h3><Links links={links} onChange={refresh} /></div>}
        <Foot onCancel={onClose}><Button type="submit" variant="primary" disabled={!videos.length}>Create and copy link</Button></Foot>
      </form>
    </Dialog>
  );
}

async function copyLink(token: string) {
  try {
    await navigator.clipboard.writeText(`${location.origin}/s/${token}`);
    toast("Link copied");
  } catch {
    toast.error("Your browser blocked copying. Here's the link", { description: `${location.origin}/s/${token}`, duration: 30_000 });
  }
}
const about = (s: ShareLink) =>
  [s.canComment ? "Can comment" : "Can only watch", s.canDownload && "can download", s.locked && "has a password", s.watermark && "has a watermark", s.expiresAt && (s.expiresAt < Date.now() ? "expired" : `until ${new Date(s.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`)].filter(Boolean).join(", ");

const spent = (s: number) => (s < 60 ? `${s} sec` : `${Math.round(s / 60)} min`);
function Opened({ link, onClose }: { link: ShareLink | null; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["views", link?.token], queryFn: () => call<LinkView[]>("GET", `/shares/${link!.token}/views`), enabled: Boolean(link) });
  const people = Map.groupBy(data ?? [], (v) => v.viewer);
  const many = (link?.videoIds.length ?? 0) > 1;
  let unnamed = 0;
  return (
    <Dialog open={link !== null} onOpenChange={onClose} title="Who opened it" description="People have a name here once they've commented or signed in." size="wide" close>
      {!data ? <Spinner /> : !data.length ? <p className="pb-4 text-soft">Nobody yet.</p> : (
        <ul className="space-y-1">
          {[...people].map(([id, views]) => {
            const name = views.find((v) => v.name)?.name ?? `Someone${++unnamed > 1 ? ` ${unnamed}` : ""}`;
            return (
              <li key={id} className="flex gap-3 py-2">
                <Avatar name={name} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2"><span className="truncate font-medium">{name}</span><span className="shrink-0 text-[13px] text-faint">{ago(Math.max(...views.map((v) => v.seenAt)))}</span></div>
                  {views.map((v) => (
                    <div key={v.videoId} className="mt-1 flex items-center gap-3 text-[13px] text-soft">
                      {many && <span className="w-[38%] shrink-0 truncate">{v.title}</span>}
                      <Progress p={v.reached / 100} className="min-w-0 flex-1" />
                      <span className="tc w-[150px] shrink-0 text-right">{v.reached === 0 ? "Didn't play it" : v.reached >= 97 ? (v.pages ? "Saw it all" : "Watched it all") : `${v.pages ? "Saw" : "Watched"} ${v.reached}%`}{v.seconds > 4 && `, ${spent(v.seconds)}`}</span>
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}

export function Links({ links, onChange }: { links: ShareLink[]; onChange: () => unknown }) {
  const [looking, setLooking] = useState<ShareLink | null>(null);
  return (
    <>
    <ul>
      {links.map((s) => (
        <li key={s.token} className="flex min-h-[52px] items-center gap-1">
          <div className="min-w-0 flex-1">
            <p className="truncate">{s.title || (s.videoIds.length > 1 ? `${s.videoIds.length} videos` : `Link from ${new Date(s.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`)}</p>
            <p className="truncate text-[13px] text-faint">{about(s)}</p>
          </div>
          <button type="button" onClick={() => setLooking(s)} title={s.lastOpened ? `Last opened ${ago(s.lastOpened)}` : "Nobody has opened it"} aria-label={`Opened by ${s.opened}, see who`} className="tc flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] text-soft transition-colors hover:bg-fill-hover hover:text-ink"><Eye size={14} />{s.opened}</button>
          <IconButton label="Copy link" onClick={() => void copyLink(s.token)}><Copy size={15} /></IconButton>
          <IconButton label="Turn off link" onClick={() => ask({ title: "Turn off link", about: "Anyone using it loses access straight away, even if they're watching now. You can make a new link any time.", button: "Turn off link", run: () => call("DELETE", `/shares/${s.token}`).then(onChange) })}><Trash2 size={15} /></IconButton>
        </li>
      ))}
    </ul>
      <Opened link={looking} onClose={() => setLooking(null)} />
    </>
  );
}
