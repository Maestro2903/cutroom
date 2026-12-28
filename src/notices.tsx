import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CalendarDays, Settings2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Notice } from "@shared/api";
import { readMeeting } from "@shared/meetings";
import { call, q, queryClient } from "@/lib/api";
import { ago } from "@/lib/format";
import { RoomClient } from "@/lib/room";
import { workIn } from "@/lib/team";
import { titleCount } from "@/lib/title";
import { Avatar, Button, cx, flat, Segmented, Switch } from "@/ui";

const said = (n: Notice): string =>
  ({ chat: "mentioned you in chat", mention: "mentioned you", assigned: "assigned you a comment", note: "left a comment", reply: "replied", done: "resolved your comment", approved: `approved ${n.body}`, changes: `asked for changes on ${n.body}`, version: `uploaded ${n.body}`, added: `added you as ${n.body}`, call: "invited you to a meeting", team: `added you to the team as ${n.body}`, opened: "opened your link", due: `is due ${n.body}` })[n.kind];
const who = (n: Notice) => (n.kind === "due" ? (n.videoTitle ?? "A video") : n.by);
const quoted = (n: Notice) => (["chat", "mention", "assigned", "note", "reply", "done"].includes(n.kind) ? n.body : "");
const personal = (n: Notice) => ["chat", "mention", "assigned", "call", "added", "team", "opened", "due"].includes(n.kind);
const watching = (n: Notice) => Boolean(n.videoId && location.pathname === `/v/${n.videoId}`);
const read = (ids: number[] | null) => {
  queryClient.setQueryData<Notice[]>(["notices"], (all) => all?.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)));
  void call("POST", "/notices/read", { ids });
};

function useOpenNotice() {
  const navigate = useNavigate();
  return (n: Notice) => {
    read([n.id]);
    const meeting = n.kind === "call" && readMeeting(n.body);
    if (meeting) return void window.open(meeting.url, "_blank", "noopener");
    if (n.videoId) void navigate({ to: "/v/$id", params: { id: n.videoId }, hash: n.kind === "chat" ? "chat" : (n.commentId ?? undefined) });
    else if (n.projectId) void navigate({ to: "/p/$id", params: { id: n.projectId } });
    else if (n.teamId) void queryClient.invalidateQueries({ queryKey: ["teams"] }).then(() => (workIn(n.teamId), navigate({ to: "/projects" })));
  };
}

export function NoticeWatcher() {
  const { data: me } = useQuery(q.me);
  const { data } = useQuery({ ...q.notices, enabled: Boolean(me) });
  const go = useOpenNotice();
  const last = useRef<number | null>(null);
  const room = useMemo(() => (me ? new RoomClient("me/me", {}) : null), [me?.id]);
  useEffect(() => {
    if (!room) return;
    room.onNotice = () => void ["notices", "teams", "projects"].map((k) => queryClient.invalidateQueries({ queryKey: [k] }));
    room.open();
    return () => room.close();
  }, [room]);

  const unread = data?.filter((n) => !n.read).length ?? 0;
  useEffect(() => {
    titleCount(unread);
  }, [unread]);

  useEffect(() => {
    if (!data) return;
    const fresh = last.current === null ? [] : data.filter((n) => n.id > last.current! && !n.read);
    last.current = data[0]?.id ?? 0;
    const here = data.filter((n) => !n.read && !document.hidden && watching(n) && !personal(n));
    if (here.length) read(here.map((n) => n.id));
    for (const n of fresh.slice(0, 3)) {
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        const box = new Notification(`${who(n)} ${said(n)}`, { body: quoted(n) || (n.kind === "due" ? "" : n.videoTitle) || n.projectName, tag: `n${n.id}`, icon: "/favicon.svg" });
        box.onclick = () => (window.focus(), go(n), box.close());
      } else if (personal(n) || !watching(n)) toast(`${who(n)} ${said(n)}`, { id: `n${n.id}`, description: quoted(n) || (n.kind === "due" ? "" : n.videoTitle) || n.projectName, duration: n.kind === "call" ? 20_000 : 7000, action: { label: n.kind === "call" ? "Join" : "Open", onClick: () => go(n) } });
    }
  }, [data]);
  return null;
}

export function NoticeBell() {
  const { data: me } = useQuery(q.me);
  const { data = [] } = useQuery({ ...q.notices, enabled: Boolean(me) });
  const { data: config } = useQuery(q.config);
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState(false);
  const popup = useRef<HTMLDivElement>(null);
  const [allowed, setAllowed] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  const go = useOpenNotice();
  if (!me) return null;
  const unread = data.filter((n) => !n.read);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={
        <button type="button" aria-label={unread.length ? `Notifications, ${unread.length} new` : "Notifications"} className={cx(flat, "relative")}>
          <Bell size={15} />
          {unread.length > 0 && <span className="tc absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-wax px-1 text-[11px] font-semibold leading-none text-ground">{unread.length > 9 ? "9+" : unread.length}</span>}
        </button>
      } />
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} className="z-50">
          <Popover.Popup ref={popup} initialFocus={popup} className="pop flex max-h-[min(560px,80dvh)] w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden !rounded-[22px] outline-none">
            <div className="flex items-center gap-2 px-4 pb-2 pt-3.5">
              <Popover.Title className="flex-1 text-[16px]">Notifications</Popover.Title>
              {unread.length > 0 && <Button size="sm" variant="ghost" onClick={() => read(null)}>Mark all read</Button>}
              <button type="button" aria-label="Notification settings" aria-expanded={setup} onClick={() => setSetup(!setup)} className={cx(flat, setup && "bg-fill-hover text-ink")}><Settings2 size={14} /></button>
            </div>
            {setup && (
              <div className="space-y-3 px-4 pb-4 pt-1">
                <Segmented label="Tell me about" value={me.notify} onChange={(notify) => { queryClient.setQueryData(["me"], { ...me, notify }); void call("PATCH", "/me", { notify }); }} options={[{ value: "all", label: "Everything" }, { value: "mine", label: "Only what's for me" }]} />
                {config?.email && <Switch label="Email me what I miss" hint="One email with everything, not one for each" on={me.emails} onChange={(emails) => { queryClient.setQueryData(["me"], { ...me, emails }); void call("PATCH", "/me", { emails }); }} />}
                {allowed === "granted" ? <p className="text-[13px] text-soft">Desktop notifications are on while Cutroom is open in a tab.</p> : allowed === "denied" ? <p className="text-[13px] text-soft">Desktop notifications are blocked in your browser's settings for this site.</p> : <Button size="sm" onClick={() => void Notification.requestPermission().then(setAllowed)}>Turn on desktop notifications</Button>}
              </div>
            )}
            {data.length ? (
              <ul className="min-h-0 overflow-y-auto p-1.5">
                {data.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => { setOpen(false); go(n); }} className="flex w-full gap-3 rounded-[16px] px-2.5 py-2.5 text-left hover:bg-white/[0.06]">
                      {n.kind === "due" ? <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-wax/20 text-wax"><CalendarDays size={15} /></span> : <Avatar name={n.by} image={n.image} size={30} />}
                      <span className="min-w-0 flex-1">
                        <span className={cx("block", n.read ? "text-soft" : "text-ink")}><span className="font-medium">{who(n)}</span> {said(n)}</span>
                        {quoted(n) && <span className="line-clamp-2 text-soft">{quoted(n)}</span>}
                        <span className="block truncate text-[12px] text-faint">{(n.kind === "due" ? null : n.videoTitle) ?? n.projectName}, {ago(n.at)}</span>
                      </span>
                      {!n.read && <i className="mt-2 size-2 shrink-0 rounded-full bg-wax" aria-label="New" />}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="px-6 pb-10 pt-6 text-center text-soft">Comments, replies and approvals from your team show up here.</p>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
