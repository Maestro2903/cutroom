import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Copy, ExternalLink, Trash2, Video } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { canReview } from "@shared/api";
import { readMeeting, SERVICES, type Service } from "@shared/meetings";
import { call, q, queryClient } from "@/lib/api";
import { message } from "@/lib/format";
import { Button, buttonClass, cx, flat, IconButton } from "@/ui";

export const Logo = ({ of, size = 24 }: { of: Service["id"]; size?: number }) => {
  const square = of === "facetime" || of === "whereby";
  return <img src={`/logos/${of}.${square ? "png" : "svg"}`} alt="" width={size} height={size} draggable={false} className="shrink-0 object-contain" style={{ width: size, height: size, borderRadius: square ? size * 0.23 : undefined }} />;
};

export function MeetButton({ projectId, className }: { projectId: string; className?: string }) {
  const { data: p } = useQuery(q.project(projectId));
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState<Service | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  if (!p || !canReview(p.role)) return null;
  const now = p.meeting ? readMeeting(p.meeting) : null;
  const found = readMeeting(text);
  const save = async (url: string | null) => {
    setBusy(true);
    try {
      await call("PUT", `/projects/${projectId}/meeting`, { url });
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      setText("");
      setStarting(null);
      setAsked(false);
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  const invite = async () => {
    setAsked(true);
    try {
      const { told } = await call<{ told: string[] }>("POST", `/projects/${projectId}/meeting/invite`);
      toast(told.length ? `Invited ${told.length > 2 ? `${told.length} people` : told.join(" and ")}` : "There's nobody else on this project to invite yet");
    } catch (e) {
      setAsked(false);
      toast.error(message(e));
    }
  };
  const near = SERVICES.filter((s) => s.start);
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setStarting(null); setText(""); setAsked(false); } }}>
      <Popover.Trigger render={<button type="button" aria-label={now ? `Meeting on ${now.service.name}` : "Meet"} title="Meet" className={cx(flat, "relative", className)}><Video size={17} />{now && <i className="absolute right-[3px] top-[3px] size-[7px] rounded-full bg-added shadow-[0_0_0_2px_var(--color-ground)]" />}</button>} />
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-50">
          <Popover.Popup ref={popup} initialFocus={popup} className="pop w-[min(330px,calc(100vw-24px))] !rounded-[20px] p-4 outline-none">
            {now ? (
              <>
                <div className="flex items-center gap-3">
                  <Logo of={now.service.id} size={34} />
                  <div className="min-w-0 flex-1"><Popover.Title className="truncate text-[14px] tracking-normal">{now.service.name}</Popover.Title><p className="truncate text-[13px] text-faint">{now.url.replace(/^https:\/\//, "")}</p></div>
                  <IconButton label="Copy meeting link" onClick={() => void navigator.clipboard.writeText(now.url).then(() => toast("Copied"))}><Copy size={15} /></IconButton>
                  <IconButton label="Remove meeting link" disabled={busy} onClick={() => void save(null)}><Trash2 size={15} /></IconButton>
                </div>
                <div className="mt-4 flex gap-2">
                  <a href={now.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={cx(buttonClass("primary"), "flex-1")}>Join meeting</a>
                  <Button disabled={asked} onClick={() => void invite()}><BellRing size={14} /> {asked ? "Invited" : "Invite team"}</Button>
                </div>
              </>
            ) : (
              <>
                <Popover.Title className="text-[16px]">{starting ? `Paste your ${starting.name} link` : "Meet with your team"}</Popover.Title>
                <Popover.Description className="mt-1 text-soft">{starting ? `${starting.name} opened in a new tab. Start your meeting there, copy its link and paste it here.` : "Start one, or paste a link you have."}</Popover.Description>
                {!starting && (
                  <ul className="-mx-2 my-2">
                    {near.map((s) => (
                      <li key={s.id}>
                        <a href={s.start!} target="_blank" rel="noopener noreferrer" onClick={() => { setStarting(s); setTimeout(() => field.current?.focus(), 60); }} className="flex h-10 items-center gap-3 rounded-[10px] px-2 transition-colors hover:bg-fill-hover">
                          <Logo of={s.id} /><span className="flex-1">{s.name}</span><ExternalLink size={13} className="text-faint" aria-label="Opens in a new tab" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                <form className={cx("flex gap-2", starting && "mt-4")} onSubmit={(e) => { e.preventDefault(); if (found) void save(found.url); }}>
                  <label className="inset-field flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-full pl-3 pr-3">{found && <Logo of={found.service.id} size={18} />}<input ref={field} value={text} onChange={(e) => setText(e.target.value)} aria-label="Meeting link" placeholder={starting?.hint || "Paste a meeting link"} autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent" /></label>
                  <Button type="submit" variant="primary" disabled={!found} busy={busy}>Save</Button>
                </form>
                {text.trim() && !found && <p role="status" className="mt-2 text-[13px] text-trimmed">That isn't a full link from a meeting app we know. Zoom, Meet, Discord, Teams, Slack, Webex, WhatsApp, FaceTime, Whereby and Jitsi all work.</p>}
                {starting && <button type="button" onClick={() => setStarting(null)} className="mt-3 text-[13px] text-soft hover:text-ink">Choose another app</button>}
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
