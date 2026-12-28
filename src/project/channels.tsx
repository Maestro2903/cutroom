import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { Hook } from "@shared/api";
import { call, queryClient } from "@/lib/api";
import { ago, message } from "@/lib/format";
import { Button, Dialog, Field, Foot, IconButton, Spinner } from "@/ui";
import { ask } from "@/ui/confirm";

const NAMES = { discord: "Discord", slack: "Slack" };
const help = { discord: "https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks", slack: "https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks" };

export function ChannelsDialog({ projectId, open, onClose }: { projectId: string; open: boolean; onClose: () => void }) {
  const key = ["hooks", projectId];
  const { data } = useQuery({ queryKey: key, queryFn: () => call<Hook[]>("GET", `/projects/${projectId}/hooks`), enabled: open });
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      await call("POST", `/projects/${projectId}/hooks`, { url });
      setUrl("");
      await queryClient.invalidateQueries({ queryKey: key });
      toast("Connected. There's a message waiting in the channel.");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  const link = (k: keyof typeof NAMES) => <a href={help[k]} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">{NAMES[k]}</a>;
  return (
    <Dialog open={open} onOpenChange={onClose} title="Discord and Slack" description="New comments, versions and approvals are posted to these channels. Internal comments never are." size="wide" quiet>
      {!data ? <Spinner /> : data.length > 0 && (
        <ul className="mb-4">
          {data.map((h) => (
            <li key={h.id} className="flex h-[52px] items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-white/[0.08]"><img src={`/logos/${h.kind}.svg`} alt="" className="size-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate leading-5">{NAMES[h.kind]} channel</span><span className={h.broken ? "block truncate text-[13px] leading-[18px] text-removed" : "block truncate text-[13px] leading-[18px] text-faint"}>{h.broken ? "Not working. The channel or its webhook was removed." : `Connected ${ago(h.createdAt)}`}</span></span>
              <IconButton label={`Disconnect ${NAMES[h.kind]} channel`} onClick={() => ask({ title: "Disconnect channel", about: `Nothing more is posted to this ${NAMES[h.kind]} channel. What's already there stays.`, button: "Disconnect", run: () => call("DELETE", `/projects/${projectId}/hooks/${h.id}`).then(() => queryClient.invalidateQueries({ queryKey: key })) })}><Trash2 size={15} /></IconButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Field label="Webhook address" value={url} onChange={(e) => setUrl(e.target.value)} type="url" required autoComplete="off" spellCheck={false} placeholder="https://discord.com/api/webhooks/" />
        <p className="mt-2 text-[13px] text-soft">Make one in your channel's settings, then paste it here. How to do it in {link("discord")} or {link("slack")}.</p>
        <Foot><Button variant="ghost" onClick={onClose}>Done</Button><Button type="submit" variant="primary" busy={busy} disabled={!url.trim()}>Connect</Button></Foot>
      </form>
    </Dialog>
  );
}
