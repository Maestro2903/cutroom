import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, CircleCheck, Download, Ellipsis, ImagePlus, Lock, LockOpen, Pencil, Search, SmilePlus, Trash2, UserCheck } from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { canEdit, canReview, REACTIONS, type Comment, type Person, type Version, type VideoDetail } from "@shared/api";
import { toCsv, toEdl, toPremiereXml, type Marker } from "@shared/markers";
import type { Rate } from "@shared/timecode";
import { call } from "@/lib/api";
import { ago, message, plural, saveText } from "@/lib/format";
import { Rewrite } from "@/ui/rewrite";
import { Avatar, buttonClass, cx, Empty, flat, IconButton, Menu, type Item } from "@/ui";
import { Writing } from "./presence";
import { Rich, useMentions } from "./mentions";
import { authorName, type PlacedNote, type Filter } from "./notes";
import { marked } from "@/lib/marks";
import { say } from "@/lib/time";
import { useSteps } from "@/lib/undo";
import { GifPick } from "@/ui/gif";
import { sendPicture, Sized, usePicture } from "@/ui/picture";
import { Recording } from "./talk";

export type OnTalk = (n: PlacedNote, c: Comment, el: HTMLMediaElement | null, camera?: boolean) => void;

const frameMs = (frame: number, r: Rate) => (frame * 1000 * r.den) / r.num;

function Extras({ c, n, onTalk }: { c: Comment; n: PlacedNote; onTalk: OnTalk }) {
  return (
    <>
      {(c.clipUrl ?? c.audioUrl) && <Recording className="mt-2" src={(c.clipUrl ?? c.audioUrl)!} camera={Boolean(c.clipUrl)} guide={c.guide} onPlay={(el) => onTalk(n, c, el, Boolean(c.clipUrl))} onStop={() => onTalk(n, c, null)} />}
      {c.imageUrl && <a href={c.imageUrl} target="_blank" rel="noreferrer" className="mt-2 block"><Sized src={c.imageUrl} size={c.imageSize} alt="Picture attached to this comment" max={[290, 208]} className="rounded-[16px]" /></a>}
    </>
  );
}
type Act = (fn: () => Promise<unknown>) => Promise<boolean>;
const quiet = "opacity-0 focus-visible:opacity-100 group-hover/n:opacity-100 data-[popup-open]:opacity-100 pointer-coarse:opacity-100";
const react = (c: Comment, act: Act, emoji: string, on: boolean) => void act(() => call("PUT", `/comments/${c.id}/reactions`, { emoji, on }));
function ReactPick({ c, act }: { c: Comment; act: Act }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<button type="button" aria-label="React" title="React" className={cx("grid size-7 shrink-0 place-items-center rounded-full text-faint hover:bg-fill-hover hover:text-ink", quiet)}><SmilePlus size={14} /></button>} />
      <Popover.Portal><Popover.Positioner align="end" sideOffset={5} className="z-50"><Popover.Popup className="pop flex gap-0.5 !rounded-full p-1 outline-none">{REACTIONS.map((e) => <button key={e} type="button" aria-label={`React with ${e}`} onClick={() => { setOpen(false); react(c, act, e, !c.reactions.find((r) => r.emoji === e)?.mine); }} className="grid size-9 place-items-center rounded-full text-[20px] transition-transform hover:scale-125">{e}</button>)}</Popover.Popup></Popover.Positioner></Popover.Portal>
    </Popover.Root>
  );
}
const Reactions = ({ c, can, act }: { c: Comment; can: boolean; act: Act }) =>
  c.reactions.length > 0 && (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {c.reactions.map((r) => <button key={r.emoji} type="button" disabled={!can} title={r.names.join(", ")} aria-label={`${r.emoji} from ${r.names.join(", ")}`} aria-pressed={r.mine} onClick={() => react(c, act, r.emoji, !r.mine)} className={cx("arrive tc flex h-6 items-center gap-1 rounded-full px-2 text-[12px]", r.mine ? "bg-white/16 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]" : "bg-white/[0.07]")}>{r.emoji} {r.names.length}</button>)}
    </div>
  );

function Body({ c, onSave, editing, stop, people }: { people: Person[]; c: Comment; editing: boolean; stop: () => void; onSave: (text: string) => void }) {
  if (editing)
    return (
      <Rewrite label="Edit comment" value={c.body} onSave={(t) => (onSave(t), stop())} onCancel={stop} />
    );
  return (
    <>
      {c.body && <p className="mt-0.5 whitespace-pre-wrap break-words"><Rich text={c.body} people={people} /></p>}
    </>
  );
}

function Note({ n, video, rate, active, live, onSelect, token, onTalk, me }: { live: boolean; me?: string; onTalk: OnTalk; n: PlacedNote; video: VideoDetail; rate: Version["rate"]; active: boolean; onSelect: () => void; token?: string }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const box = useRef<HTMLLIElement>(null);
  const replyBox = useRef<HTMLInputElement>(null);
  const mention = useMentions(video.people.filter((p) => p.id !== me), replyBox, reply, setReply);
  const picture = usePicture();
  const attach = useRef<HTMLInputElement>(null);
  const steps = useSteps();
  const [sending, setSending] = useState(false);
  const team = canReview(video.role);
  const { note } = n;
  const paged = video.versions.at(-1)?.pages ?? null;
  const source = video.versions.find((v) => v.id === note.versionId);
  const was = source && note.frame !== null ? frameMs(note.frame, source.rate) : null;
  const moved = n.carried && !paged && n.at !== null && was !== null && Math.abs(was - frameMs(n.at, rate)) > 60 ? was : null;
  const when = paged ? (paged.length > 1 || (note.frame ?? 0) > 0 ? { on: n.at !== null, text: `Page ${(n.at ?? note.frame ?? 0) + 1}` } : null) : n.at !== null
    ? { on: true, text: note.atMs !== null && !n.carried ? `${say(note.atMs)}${note.endMs !== null ? ` to ${say(note.endMs)}` : ""}` : `${say(frameMs(n.at, rate))}${n.end ? ` to ${say(frameMs(n.end, rate))}` : ""}` }
    : n.cut ? { on: false, text: "Shot removed in this version" } : note.frame !== null ? { on: false, text: `${say(frameMs(note.frame, rate))} in v${n.from}` } : null;
  useEffect(() => {
    if (active) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  useEffect(() => {
    const row = box.current;
    const list = row?.closest<HTMLElement>(".overflow-y-auto");
    if (!live || !row || !list || list.scrollHeight <= list.clientHeight + 1) return;
    const [r, l] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
    if (r.top < l.top + 8) list.scrollBy({ top: r.top - l.top - 8, behavior: "smooth" });
    else if (r.bottom > l.bottom - 8) list.scrollBy({ top: Math.min(r.bottom - l.bottom + 8, r.top - l.top - 8), behavior: "smooth" });
  }, [live]);
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await client.invalidateQueries({ queryKey: ["video"] });
      return true;
    } catch (e) {
      toast.error(message(e));
      void client.invalidateQueries({ queryKey: ["video"] });
      return false;
    }
  };
  const step = (what: string, redo: () => Promise<unknown>, undo: () => Promise<unknown>) => act(redo).then((ok) => (ok && steps?.did({ what, redo: () => redo().then(refresh), undo: () => undo().then(refresh) }), ok));
  const refresh = () => client.invalidateQueries({ queryKey: ["video"] });
  const save = (c: Comment, body: string) => void step("edited a comment", () => call("PATCH", `/comments/${c.id}`, { body }), () => call("PATCH", `/comments/${c.id}`, { body: c.body }));
  const finish = (resolved: boolean) => {
    client.setQueriesData<VideoDetail>({ queryKey: ["video"] }, (d) => d && { ...d, comments: d.comments.map((c) => (c.id === note.id ? { ...c, resolved } : c)) });
    void step(resolved ? "resolved a comment" : "reopened a comment", () => call("PATCH", `/comments/${note.id}`, { resolved }), () => call("PATCH", `/comments/${note.id}`, { resolved: !resolved })).then((ok) => ok && resolved && toast("Comment resolved", { id: "resolved", action: { label: "Undo", onClick: () => void steps?.undo() } }));
  };
  const give = (c: Comment, to: string | null) => void step(to ? "assigned a comment" : "unassigned a comment", () => call("PATCH", `/comments/${c.id}`, { assigneeId: to }), () => call("PATCH", `/comments/${c.id}`, { assigneeId: c.assignee?.id ?? null }));
  const erase = (c: Comment) => void step("deleted a comment", () => call("DELETE", `/comments/${c.id}`), () => call("POST", `/comments/${c.id}/restore`)).then((ok) => ok && toast("Comment deleted", { action: { label: "Undo", onClick: () => void steps?.undo() } }));
  const menuFor = (c: Comment) => {
    const items: Item[] = [
      ...(c.mine && c.body ? [{ label: "Edit", icon: <Pencil size={14} />, onSelect: () => setEditing(c.id) }] : []),
      ...(team && !c.parentId ? video.people.map((p) => ({ label: c.assignee?.id === p.id ? `Unassign ${p.name}` : `Assign to ${p.name}`, icon: <UserCheck size={14} />, checked: c.assignee?.id === p.id, onSelect: () => give(c, c.assignee?.id === p.id ? null : p.id) })) : []),
      ...(team && !c.parentId && (c.mine || canEdit(video.role)) ? [{ label: c.internal ? "Make public" : "Make internal", icon: c.internal ? <LockOpen size={14} /> : <Lock size={14} />, onSelect: () => void step(c.internal ? "made a comment public" : "made a comment internal", () => call("PATCH", `/comments/${c.id}`, { internal: !c.internal }), () => call("PATCH", `/comments/${c.id}`, { internal: c.internal })) }] : []),
      ...(c.mine || canEdit(video.role) ? [{ label: "Delete", icon: <Trash2 size={14} />, danger: true, onSelect: () => erase(c) }] : []),
    ];
    if (!items.length) return null;
    return (
      <Menu items={items} trigger={<button type="button" aria-label="Comment options" className="grid size-7 place-items-center rounded-full text-faint opacity-0 hover:bg-fill-hover hover:text-ink focus-visible:opacity-100 group-hover/n:opacity-100 data-[popup-open]:opacity-100 pointer-coarse:opacity-100"><Ellipsis size={15} /></button>} />
    );
  };
  return (
    <li ref={box} style={marked(note.hue)} data-live={live || undefined} className={cx("arrive group/n mx-1.5 rounded-[10px] px-2.5 py-2.5 transition-colors", active || live ? "bg-mark-soft" : "hover:bg-white/[0.03]")}>
      <div className="flex gap-2.5">
        <Avatar name={n.name} image={note.author?.image} size={24} mark={note.hue} />
        <div className="min-w-0 flex-1">
          <div className="flex h-6 items-center gap-2">
            <span className="truncate font-medium">{n.name}</span>
            <span className="shrink-0 text-[13px] text-faint">{n.carried ? `v${n.from}${moved !== null ? `, was at ${say(moved)}` : ""}` : ago(note.createdAt)}</span>
            {note.internal && <Lock size={12} className="shrink-0 text-wax" aria-label="Internal"><title>Internal, only your team sees this</title></Lock>}
            <span className="flex-1" />
            <span className="-mr-1 flex items-center">
            {team && <ReactPick c={note} act={act} />}
            {menuFor(note)}
            {canReview(video.role) && (
              <IconButton label={note.resolved ? "Reopen" : "Resolve"} className={cx("!size-7", note.resolved ? "text-added" : !active && "opacity-0 focus-visible:opacity-100 group-hover/n:opacity-100 pointer-coarse:opacity-100")} onClick={() => finish(!note.resolved)}>
                {note.resolved ? <CircleCheck size={16} /> : <Check size={16} />}
              </IconButton>
            )}
            </span>
          </div>
          {((editing !== note.id && (note.body || note.drawing || note.pin)) || when) && (
            <p onClick={onSelect} className={cx("whitespace-pre-wrap break-words leading-[22px]", note.resolved && "text-soft")}>
              {when && <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(); }} className={cx("moment mr-1.5", !when.on ? "!bg-white/[0.07] !text-soft" : note.resolved && "moment-done")}>{when.text}</button>}
              {editing !== note.id && (note.body ? <Rich text={note.body} people={video.people} /> : (note.drawing || note.pin) && !note.imageUrl && !note.clipUrl && !note.audioUrl && <span className="text-soft">{note.drawing ? "Drew on the picture" : "Pointed at the picture"}</span>)}
            </p>
          )}
          {editing === note.id ? (
            <Body people={video.people} c={note} editing stop={() => setEditing(null)} onSave={(t) => save(note, t)} />
          ) : (
            <Extras c={note} n={n} onTalk={onTalk} />
          )}
          {note.assignee && <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-soft"><Avatar name={note.assignee.name} image={note.assignee.image} size={18} mark={video.comments.find((c) => c.author?.id === note.assignee!.id)?.hue} />For {note.assignee.name}</p>}
          <Reactions c={note} can={team} act={act} />
          {n.replies.map((r) => (
            <div key={r.id} className="group/n mt-3 flex gap-2">
              <Avatar name={authorName(r)} image={r.author?.image} size={20} mark={r.hue} />
              <div className="min-w-0 flex-1">
                <div className="flex h-5 items-center gap-2">
                  <span className="truncate font-medium">{authorName(r)}</span>
                  <span className="shrink-0 text-[13px] text-faint">{ago(r.createdAt)}</span>
                  <span className="flex-1" />
                  {team && <ReactPick c={r} act={act} />}
                  {menuFor(r)}
                </div>
                <Body people={video.people} c={r} editing={editing === r.id} stop={() => setEditing(null)} onSave={(t) => save(r, t)} />
                <Extras c={r} n={n} onTalk={onTalk} />
                <Reactions c={r} can={team} act={act} />
              </div>
            </div>
          ))}
          {active && video.canComment && (
            <form
              data-reply
              className="relative mt-2.5"
              onPaste={picture.paste}
              {...picture.drop}
              onSubmit={(e) => {
                e.preventDefault();
                const guestName = localStorage.getItem("guest-name") ?? undefined;
                if (sending || (!reply.trim() && !picture.picture)) return;
                if (video.role === "guest" && !guestName) return void toast.error("Add your name under the video first.");
                setSending(true);
                void act(async () => {
                  const imageKey = await sendPicture(picture.picture, "picture", { videoId: video.id, token });
                  await call("POST", `/videos/${video.id}/comments`, { versionId: note.versionId, parentId: note.id, body: reply, imageKey, imageSize: picture.picture?.size ?? null, ...(video.role === "guest" && { guestName }) }, token);
                }).then((ok) => { setSending(false); if (ok) { setReply(""); picture.clear(); } });
              }}
            >
              {mention.list}
              {picture.thumb && <div className="mb-1.5">{picture.thumb}</div>}
              <div className={cx("inset-field flex h-9 items-center rounded-[10px] pl-3 pr-1", picture.over && "!shadow-[inset_0_0_0_1.5px_var(--color-wax)]")}>
                <input ref={replyBox} value={reply} onChange={(e) => { setReply(e.target.value); mention.track(); }} onSelect={mention.track} onKeyDown={mention.onKey} placeholder="Reply" aria-label="Reply" className="h-full min-w-0 flex-1 bg-transparent outline-none" />
                <GifPick token={token} onPick={picture.take} />
                <IconButton label="Add a picture or GIF" className="!size-7" onClick={() => attach.current?.click()}><ImagePlus size={15} /></IconButton>
              </div>
              <input ref={attach} type="file" hidden accept="image/*" onChange={(e) => { void picture.attach(e.target.files?.[0]); e.target.value = ""; }} />
            </form>
          )}
        </div>
      </div>
    </li>
  );
}

export function NotesPanel({ video, version, notes, active, live, filter, setFilter, onSelect, token, onTalk, me }: { live: string | null; filter: Filter; setFilter: Dispatch<SetStateAction<Filter>>; onTalk: OnTalk; me?: string; video: VideoDetail; version: Version; notes: PlacedNote[]; active: string | null; onSelect: (n: PlacedNote) => void; token?: string }) {
  const [find, setFind] = useState<string | null>(null);
  const picked = notes.find((n) => n.note.id === active);
  useEffect(() => {
    if (!picked) return;
    setFind(null);
    setFilter((f) => ((f === "open" && picked.note.resolved) || (f === "done" && !picked.note.resolved) || (f === "mine" && !mine.includes(picked)) ? "all" : f));
  }, [active, picked?.note.id]);
  const open = notes.filter((n) => !n.note.resolved);
  const done = notes.filter((n) => n.note.resolved);
  const handle = video.people.find((p) => p.id === me)?.handle;
  const mine = open.filter((n) => n.note.assignee?.id === me || (handle && [n.note, ...n.replies].some((c) => c.body.toLowerCase().includes(`@${handle}`))));
  const names = { all: "All", open: "Open", mine: "Assigned to me", done: "Resolved" };
  const counts = { all: notes.length, open: open.length, mine: mine.length, done: done.length };
  const words = find?.trim().toLowerCase();
  const shown = (words || filter === "all" ? notes : filter === "open" ? open : filter === "mine" ? mine : done).filter((n) => !words || [n.note, ...n.replies].some((c) => `${c.body} ${authorName(c)}`.toLowerCase().includes(words)));
  const carried = notes.filter((n) => n.carried);
  const addressed = carried.filter((n) => n.note.resolved).length;

  const markers = (): Marker[] => notes.filter((n) => n.at !== null).map((n) => ({ frame: n.at!, endFrame: n.end, author: n.name, body: n.note.body || (n.note.clipUrl ? "Video message" : n.note.audioUrl ? "Voice message" : n.note.drawing ? "Drawing" : "Pointed at the picture"), resolved: n.note.resolved }));
  const file = `${video.title} v${version.number} comments`;
  return (
    <>
      {notes.length > 0 && <div className="flex h-9 items-center gap-0.5 pl-2.5 pr-3">
        <Menu
          align="start"
          trigger={<button type="button" aria-label={`Showing ${names[filter].toLowerCase()} comments`} className={cx(buttonClass("ghost", "sm"), "!px-2.5 data-[popup-open]:bg-fill-hover")}>{names[filter]}<span className="tc font-normal text-faint">{counts[filter]}</span><ChevronDown size={13} className="text-faint" /></button>}
          items={(["all", "open", ...(me && video.people.length > 1 ? (["mine"] as const) : []), "done"] as const).map((f) => ({ label: names[f], hint: counts[f], checked: f === filter, onSelect: () => setFilter(f) }))}
        />
        <span className="flex-1" />
        {notes.length > 0 && <IconButton label="Search comments" active={find !== null} onClick={() => setFind(find === null ? "" : null)}><Search size={14} /></IconButton>}
        {notes.length > 0 && (
          <Menu
            trigger={<button type="button" aria-label="Export comments" title="Export comments" className={flat}><Download size={14} /></button>}
            items={version.pages ? [{ label: "Spreadsheet", hint: ".csv", onSelect: () => saveText(`${file}.csv`, toCsv(markers(), version.rate, true), "text/csv") }] : [
              { label: "DaVinci Resolve markers", hint: ".edl", onSelect: () => saveText(`${file}.edl`, toEdl(markers(), video.title, version.rate)) },
              { label: "Premiere Pro markers", hint: ".xml", onSelect: () => saveText(`${file}.xml`, toPremiereXml(markers(), video.title, version.rate, version.frames), "application/xml") },
              { label: "Spreadsheet", hint: ".csv", onSelect: () => saveText(`${file}.csv`, toCsv(markers(), version.rate), "text/csv") },
            ]}
          />
        )}
      </div>}
      {find !== null && <div className="px-4 pb-2"><input autoFocus value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setFind(null)} placeholder="Search every comment" aria-label="Search comments" className="inset-field h-9 w-full rounded-[10px] px-3" /></div>}
      {carried.length > 0 && !words && (
        <div className="mx-4 mb-3 mt-1">
          <p className="text-[13px] text-soft"><span className="text-ink">{addressed} of {carried.length}</span> earlier {carried.length === 1 ? "comment" : "comments"} resolved</p>
          <div className="mt-1.5 flex h-1 gap-[2px]">
            {carried.map((n, i) => <i key={n.note.id} className={cx("h-full flex-1 rounded-[6px] transition-colors duration-300", i < addressed ? "bg-added" : "bg-white/14")} />)}
          </div>
        </div>
      )}
      <Writing version={version.id} />
      {shown.length ? (
        <ul className="space-y-0.5 pb-6">
          {shown.map((n) => <Note key={n.note.id} n={n} video={video} rate={version.rate} active={active === n.note.id} live={active === null && live === n.note.id} onSelect={() => onSelect(n)} token={token} onTalk={onTalk} me={me} />)}
        </ul>
      ) : (
        <Empty title={words ? "No matching comments" : filter === "mine" ? "Nothing assigned to you" : filter === "done" ? "Nothing resolved yet" : notes.length ? "All caught up" : "No comments yet"}>
          {words ? "Try another word or a name." : filter === "mine" ? "Comments assigned to you, or that mention you, show up here." : filter === "done" ? "Resolved comments move here." : notes.length ? `${plural(done.length, "comment")} resolved.` : video.canComment ? version.pages ? "Click a spot, then write what you think below." : "Pause on a frame and write below. Your comment is pinned to that moment." : "Comments left on this video show up here."}
        </Empty>
      )}
    </>
  );
}
