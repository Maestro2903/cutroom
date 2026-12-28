import { Popover } from "@base-ui/react/popover";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { CalendarDays, Check, ChevronRight, Clock, Copy, Download, Ellipsis, Eye, FileUp, Folder as FolderIcon, FolderInput, FolderPlus, GitFork, Hash, Keyboard, LayoutGrid, Layers, Link2, List, MessageSquare, MessagesSquare, Paperclip, PanelLeft, Pencil, Plus, Search, Settings, SlidersHorizontal, Star, Trash2, Upload, UserCheck, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { canEdit, canReview, STATUSES, type Folder, type ProjectDetail, type Status, type VideoCard } from "@shared/api";
import { MeetButton } from "@/project/meet";
import { useChat } from "@/chat/chat";
import { ChatPanel } from "@/chat/panel";
import { call, q, queryClient } from "@/lib/api";
import { ago, bytes, lengthOf, message, plural } from "@/lib/format";
import { canReviewFile, enqueue, TIMELINE } from "@/lib/queue";
import { announce, RoomClient, RoomContext, useLiveRoom, usePeers } from "@/lib/room";
import { due } from "@/lib/due";
import { typing, useKey } from "@/lib/keys";
import { useTitle } from "@/lib/title";
import { useNewSteps, useUndoKeys } from "@/lib/undo";
import { upload } from "@/lib/upload";
import { NoticeBell } from "@/notices";
import { QuickLook } from "@/project/look";
import { ChannelsDialog } from "@/project/channels";
import { DueDialog, DueTag } from "@/ui/due";
import { PeopleDialog, RecentlyDeleted, SettingsDialog } from "@/project/dialogs";
import { Links, ShareDialog } from "@/review/share-dialog";
import { Avatar, Button, buttonClass, cx, Dialog, Empty, Field, flat, Foot, IconButton, Menu, RightClick, Line, Segmented, Select, Slider, type Item } from "@/ui";
import { Account, Home } from "@/ui/chrome";
import { Layout, Place, SearchPlace, Section, Switcher, Tip } from "@/ui/nav";
import { workIn } from "@/lib/team";
import { ask } from "@/ui/confirm";
import { shape, Still } from "@/ui/cut";
import { History } from "@/ui/history";
import { Faces, Online, onePerPerson } from "@/ui/people";
import { show as showCentre, useCommands } from "@/ui/command";
import { useGlide } from "@/ui/glide";
import { Pane, useOpen } from "@/ui/pane";
import { useSize } from "@/ui/size";
import { useSlide } from "@/ui/slide";
import { STATUS, StatusMark, statusItems, StatusPick } from "@/ui/status";

const DRAG = "text/cutroom-videos";
type Sort = "newest" | "oldest" | "name" | "updated" | "notes" | "due";
const SORTS: Record<Sort, string> = { newest: "Newest first", oldest: "Oldest first", updated: "Recently updated", name: "Name", notes: "Most open comments", due: "Due date" };
const compare: Record<Sort, (a: VideoCard, b: VideoCard) => number> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  updated: (a, b) => b.updatedAt - a.updatedAt,
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
  notes: (a, b) => b.openNotes - a.openNotes,
  due: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.createdAt - a.createdAt,
};

export function Project() {
  const { id } = useParams({ from: "/p/$id" });
  const { data: p } = useSuspenseQuery(q.project(id));
  const { data: me } = useQuery(q.me);
  const team = canReview(p.role);
  const room = useMemo(() => (team && me ? new RoomClient(`project/${id}`, {}, announce(me.id)) : null), [team, me?.id, id]);
  useLiveRoom(room);
  return <RoomContext value={room}><Space key={id} p={p} meId={me?.id} /></RoomContext>;
}

function Space({ p, meId }: { p: ProjectDetail; meId?: string }) {
  const { id } = p;
  const navigate = useNavigate();
  const { at = "all" } = useSearch({ from: "/p/$id" });
  const go = (to: string) => void navigate({ to: "/p/$id", params: { id }, search: to === "all" ? {} : { at: to }, viewTransition: false });
  const editor = canEdit(p.role);
  const team = canReview(p.role);
  useTitle(p.name);
  useEffect(() => { if (team) workIn(p.team?.id ?? null); }, [team, p.team?.id]);
  const [dialog, setDialog] = useState<"settings" | "people" | "links" | "channels" | null>(null);
  const [making, setMaking] = useState(false);
  const [sharing, setSharing] = useState<string[] | null>(null);
  const [naming, setNaming] = useState<{ title: string; label: string; value: string; button: string; done: (v: string) => Promise<unknown> } | null>(null);
  const [dueFor, setDueFor] = useState<VideoCard | null>(null);
  const [stacking, setStacking] = useState<{ top: VideoCard; under: VideoCard } | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [text, setText] = useState("");
  const [sort, setSortState] = useState<Sort>(() => (localStorage.getItem("sort") as Sort | null) ?? "newest");
  const [layout, setLayoutState] = useState<"grid" | "list">(() => (localStorage.getItem("layout") as "grid" | "list" | null) ?? "grid");
  const setLook = (to: "grid" | "list") => (localStorage.setItem("layout", to), setLayoutState(to));
  const [size, setSize] = useSize("cards", 280, 200, () => 460);
  const [looking, setLooking] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);
  const [chatted, setChatted] = useState(false);
  const [over, setOver] = useState(false);
  const viewing = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const steps = useNewSteps();
  useUndoKeys(steps.undo, steps.redo);
  const chat = useChat(team ? id : undefined);
  const peers = usePeers();
  const others = onePerPerson(peers).filter((x) => x.user !== meId);

  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["project", id] }), queryClient.invalidateQueries({ queryKey: ["projects"] }), queryClient.invalidateQueries({ queryKey: ["trash", id] })]);
  const run = async (_: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refresh();
      return true;
    } catch (e) {
      toast.error(message(e));
      void refresh();
      return false;
    }
  };

  const folder = p.folders.find((f) => f.id === at) ?? null;
  const special = ["history", "files", "deleted"].includes(at);
  const inside = folder?.id ?? null;
  const path: Folder[] = [];
  for (let f = folder; f; f = p.folders.find((x) => x.id === f!.parentId) ?? null) path.unshift(f);
  const words = text.trim().toLowerCase();
  const collection = at.startsWith("is-") ? (at.slice(3) as Status) : null;
  const videos = p.videos
    .filter((v) => (words ? `${v.title} ${v.author ?? ""}`.toLowerCase().includes(words) : collection ? v.status === collection : at === "mine" ? v.forMe : v.folderId === inside))
    .sort(compare[sort]);
  const folders = words || collection || at === "mine" ? (words ? p.folders.filter((f) => f.name.toLowerCase().includes(words)) : []) : p.folders.filter((f) => f.parentId === inside);
  const title = special ? { history: "History", files: "Files", deleted: "Recently deleted" }[at] : collection ? STATUS[collection].name : at === "mine" ? "Assigned to me" : (folder?.name ?? "All videos");
  const ids = [...picked].filter((x) => p.videos.some((v) => v.id === x));
  const chosen = p.videos.filter((v) => picked.has(v.id));
  useEffect(() => setPicked(new Set()), [at]);

  const show = (change: (v: VideoCard) => VideoCard) => queryClient.setQueryData<ProjectDetail>(["project", id], (d) => d && { ...d, videos: d.videos.map(change) });
  const bulk = (list: string[], change: { folderId?: string | null; status?: Status }, what: string) => {
    const was = p.videos.filter((v) => list.includes(v.id));
    const set = new Set(list);
    show((v) => (set.has(v.id) ? { ...v, ...change } : v));
    const send = () => call("POST", `/projects/${id}/bulk`, { ids: list, ...change });
    const back = async () => {
      const groups = Map.groupBy(was, (v) => ("status" in change ? v.status : v.folderId));
      for (const [value, some] of groups) await call("POST", `/projects/${id}/bulk`, { ids: some.map((v) => v.id), ...("status" in change ? { status: value } : { folderId: value }) });
      await refresh();
    };
    return run("bulk", send).then((ok) => ok && steps.did({ what, redo: () => send().then(refresh), undo: back }));
  };
  const mark = (list: string[], status: Status) => bulk(list, { status }, `marked ${list.length === 1 ? "a video" : plural(list.length, "video")} ${STATUS[status].name.toLowerCase()}`);
  const moveTo = (list: string[], to: string | null) => {
    const real = list.filter((x) => p.videos.find((v) => v.id === x)?.folderId !== to);
    if (!real.length) return;
    void bulk(real, { folderId: to }, `moved ${plural(real.length, "video")}`);
    toast(`Moved to ${p.folders.find((f) => f.id === to)?.name ?? "All videos"}`, { id: "moved" });
    setPicked(new Set());
  };
  const bin = (list: string[]) => {
    const one = list.length === 1 ? p.videos.find((v) => v.id === list[0]) : null;
    const send = (deleted: boolean) => call("POST", `/projects/${id}/bulk`, { ids: list, deleted }).then(refresh);
    ask({
      title: one ? "Delete video" : `Delete ${list.length} videos`,
      about: <>{one ? <span className="font-medium text-ink">{one.title}</span> : "They"} and every version and comment {one ? "move" : "in them move"} to Recently deleted. You can restore {one ? "it" : "them"} for 30 days.</>,
      type: "delete",
      button: one ? "Delete video" : `Delete ${list.length} videos`,
      run: async () => {
        await send(true);
        setPicked(new Set());
        steps.did({ what: `deleted ${plural(list.length, "video")}`, redo: () => send(true), undo: () => send(false) });
        toast(`${plural(list.length, "video")} deleted`, { action: { label: "Undo", onClick: () => void steps.undo() } });
      },
    });
  };
  const rename = (v: VideoCard) => setNaming({ title: "Rename video", label: "Title", value: v.title, button: "Save", done: (to) => {
    const set = (title: string) => call("PATCH", `/videos/${v.id}`, { title }).then(refresh);
    return set(to).then(() => steps.did({ what: "renamed a video", redo: () => set(to), undo: () => set(v.title) }));
  } });
  const setDue = (v: VideoCard, at: number | null) => {
    const set = (dueAt: number | null) => (show((x) => (x.id === v.id ? { ...x, dueAt } : x)), call("PATCH", `/videos/${v.id}`, { dueAt }).then(refresh));
    void run("due", () => set(at)).then((ok) => ok && steps.did({ what: at ? "set a due date" : "removed a due date", redo: () => set(at), undo: () => set(v.dueAt) }));
  };
  const newFolder = (parentId: string | null, take: string[] = []) => setNaming({ title: "New folder", label: "Folder name", value: "", button: "Create folder", done: async (name) => {
    const made = await call<{ id: string }>("POST", `/projects/${id}/folders`, { name, parentId });
    await refresh();
    if (take.length) moveTo(take, made.id);
  } });
  const folderItems = (f: Folder): (Item | "line")[] => [
    { label: "New folder inside", icon: <FolderPlus size={14} />, onSelect: () => newFolder(f.id) },
    { label: "Rename", icon: <Pencil size={14} />, onSelect: () => setNaming({ title: "Rename folder", label: "Name", value: f.name, button: "Save", done: (name) => call("PATCH", `/folders/${f.id}`, { name }) }) },
    { label: "Share its videos", icon: <Link2 size={14} />, disabled: !p.videos.some((v) => v.folderId === f.id), onSelect: () => setSharing(p.videos.filter((v) => v.folderId === f.id).map((v) => v.id)) },
    "line",
    { label: "Remove folder, keep its videos", icon: <Trash2 size={14} />, danger: true, onSelect: () => ask({ title: "Remove folder", about: <><span className="font-medium text-ink">{f.name}</span> goes away. Its videos stay, one level up.</>, button: "Remove folder", run: async () => { await call("DELETE", `/folders/${f.id}`); if (at === f.id) go(f.parentId ?? "all"); await refresh(); } }) },
  ];
  const moveItems = (list: string[]): (Item | "line")[] => [
    { label: "All videos", icon: <Layers size={14} />, onSelect: () => moveTo(list, null) },
    ...nested(p.folders).map(({ f, depth }) => ({ label: <span style={{ paddingLeft: depth * 12 }}>{f.name}</span>, icon: <FolderIcon size={14} />, onSelect: () => moveTo(list, f.id) })),
    "line",
    { label: "New folder", icon: <FolderPlus size={14} />, onSelect: () => newFolder(inside, list) },
  ];
  const videoItems = (v: VideoCard): (Item | "line")[] => [
    { label: "Open", icon: <ChevronRight size={14} />, onSelect: () => void navigate({ to: "/v/$id", params: { id: v.id } }) },
    { label: "Quick look", hint: "Space", icon: <Eye size={14} />, onSelect: () => setLooking(v.id) },
    ...(editor ? ([
      { label: "Share", icon: <Link2 size={14} />, onSelect: () => setSharing([v.id]) },
      { label: "Upload a new version", icon: <Upload size={14} />, onSelect: () => { onto.current = v.id; picker.current?.click(); } },
      { label: "Rename", icon: <Pencil size={14} />, onSelect: () => rename(v) },
      { label: v.dueAt ? "Change due date" : "Set due date", icon: <CalendarDays size={14} />, onSelect: () => setDueFor(v) },
      "line",
      ...statusItems(v.status, (s) => void mark([v.id], s)),
      "line",
      { label: "Delete", icon: <Trash2 size={14} />, danger: true, onSelect: () => bin([v.id]) },
    ] as const) : []),
  ];
  const onto = useRef<string | undefined>(undefined);
  const add = (files: File[], under?: string) => {
    const good = files.filter(canReviewFile);
    if (files.some((f) => !canReviewFile(f) && !TIMELINE.test(f.name))) toast(good.length ? "Only videos, photos and PDFs are being uploaded. Other files go in Files." : "Only videos, photos and PDFs can be reviewed. Add other files under Files.");
    if (!good.length) return;
    enqueue(files, id, inside, under);
    if (under) toast(`Uploading as v${(p.videos.find((v) => v.id === under)?.versions ?? 0) + 1} of ${p.videos.find((v) => v.id === under)?.title}`);
  };
  const addFiles = (list: File[]) => run("files", async () => { for (const f of list) await call("POST", `/projects/${id}/files`, { key: await upload("file", f, f.name, { projectId: id }) }); });

  const pick = (v: VideoCard, e: { shiftKey: boolean }) => {
    const next = new Set(picked);
    const from = videos.findIndex((x) => x.id === anchor.current);
    const to = videos.findIndex((x) => x.id === v.id);
    if (e.shiftKey && from >= 0) for (const x of videos.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x.id);
    else if (!next.delete(v.id)) next.add(v.id);
    anchor.current = v.id;
    setPicked(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("input, textarea, [role=dialog], [role=menu]")) return;
      if (e.key === "Escape" && picked.size) setPicked(new Set());
      else if (editor && (e.key === "Backspace" || e.key === "Delete") && ids.length) bin(ids);
      else if (editor && (e.metaKey || e.ctrlKey) && e.key === "a" && !special) setPicked(new Set(videos.map((v) => v.id)));
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const grid = useGlide<HTMLUListElement>(`${at}${layout}`);
  const chatOpen = chatting;
  useEffect(() => void (chatOpen && setChatted(true)), [chatOpen]);
  const pickVideos = () => { onto.current = undefined; picker.current?.click(); };
  const look = videos.find((v) => v.id === looking) ?? null;
  useCommands([
    ...(editor ? [
      { label: "Upload videos", also: "add new import", icon: <Upload size={15} />, run: pickVideos },
      { label: "New folder", also: "create", icon: <FolderPlus size={15} />, run: () => newFolder(inside) },
      { label: "Share links", also: "client send", icon: <Link2 size={15} />, run: () => setDialog("links") },
      { label: "Discord and Slack", also: "channel webhook notifications connect", icon: <Hash size={15} />, run: () => setDialog("channels") },
      { label: "Project settings", also: "rename public private template delete", icon: <Settings size={15} />, run: () => setDialog("settings") },
    ] : []),
    ...(p.role === "owner" ? [{ label: "Share this project", also: "members invite add people access", icon: <UserPlus size={15} />, run: () => setDialog("people") }] : []),
    ...(team ? [{ label: chatting ? "Close chat" : "Open chat", also: "message talk", icon: <MessagesSquare size={15} />, run: () => setChatting(!chatting) }] : []),
    { label: layout === "grid" ? "Show as a list" : "Show as a grid", also: "view layout", icon: layout === "grid" ? <List size={15} /> : <LayoutGrid size={15} />, run: () => setLook(layout === "grid" ? "list" : "grid") },
    ...STATUSES.map((s) => ({ label: `Show ${STATUS[s].name.toLowerCase()}`, also: "status filter", icon: <StatusMark status={s} />, run: () => go(`is-${s}`) })),
  ]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || special) return;
      const all = [...document.querySelectorAll<HTMLElement>("[data-video]")];
      const on = (e.target as Element).closest<HTMLElement>("[data-video]");
      if (e.key === " ") {
        const el = on ?? document.querySelector<HTMLElement>("[data-video]:hover");
        if (!el || ((e.target as Element).closest("button") as HTMLElement | null)?.matches(":focus-visible")) return;
        e.preventDefault();
        return setLooking(el.dataset.video!);
      }
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 }[e.key];
      if (by === undefined || !all.length || (e.target as Element).closest("nav, aside, header, [role=separator], input")) return;
      e.preventDefault();
      const i = on ? all.indexOf(on) : -1;
      let next = i < 0 ? all[0] : all[i + by];
      if (i >= 0 && !by) {
        const down = e.key === "ArrowDown";
        const rows = all.filter((x) => (down ? x.offsetTop > on!.offsetTop : x.offsetTop < on!.offsetTop));
        const row = down ? rows[0]?.offsetTop : rows.at(-1)?.offsetTop;
        next = rows.filter((x) => x.offsetTop === row).sort((a, b) => Math.abs(a.offsetLeft - on!.offsetLeft) - Math.abs(b.offsetLeft - on!.offsetLeft))[0];
      }
      next?.querySelector<HTMLElement>("a")?.focus();
      next?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [special]);

  const dragVideos = (v: VideoCard) => (e: DragEvent) => {
    e.dataTransfer.setData(DRAG, JSON.stringify(picked.has(v.id) ? ids : [v.id]));
    e.dataTransfer.effectAllowed = "move";
  };
  const into = (to: string | null) => editor ? dropZone((e) => {
    const list = dragged(e);
    if (list) moveTo(list, to);
    else if (e.dataTransfer.files.length) enqueue([...e.dataTransfer.files], id, to);
  }) : {};
  const ontoVideo = (v: VideoCard) => editor ? dropZone((e) => {
    const list = dragged(e);
    if (e.dataTransfer.files.length) return add([...e.dataTransfer.files], v.id);
    const top = list?.length === 1 && list[0] !== v.id && p.videos.find((x) => x.id === list[0]);
    if (top) setStacking({ top, under: v });
  }) : {};

  const count = (fn: (v: VideoCard) => boolean) => p.videos.filter(fn).length;
  const goto = (to: string) => { setText(""); go(to); };
  const place = (key: string, icon: ReactNode, label: string, n?: number, extra?: object) => <Place key={key} icon={icon} label={label} n={n} on={at === key && !words} onClick={() => goto(key)} {...extra} />;
  const sidebar = (
    <>
      <div className="space-y-1">{meId && <Switcher />}<SearchPlace /></div>
      <div>{place("all", <Layers size={15} />, "All videos", p.videos.length, into(null))}{team && place("mine", <UserCheck size={15} />, "Assigned to me", count((v) => v.forMe))}</div>
      {(p.folders.length > 0 || editor) && (
        <Section title="Folders" action={editor && p.folders.length > 0 && <IconButton label="New folder" className="!size-6" onClick={() => newFolder(null)}><Plus size={14} /></IconButton>}>
          <Tree folders={p.folders} at={words ? "" : at} counts={(f) => count((v) => v.folderId === f)} onGo={goto} drop={into} menu={editor ? folderItems : undefined} />
          {!p.folders.length && <Place icon={<FolderPlus size={15} />} label="New folder" onClick={() => newFolder(null)} />}
        </Section>
      )}
      <Section title="Status">{STATUSES.map((s) => place(`is-${s}`, <StatusMark status={s} />, STATUS[s].name, count((v) => v.status === s)))}</Section>
      <Section title="Project">
        {editor && <Place icon={<Link2 size={15} />} label="Share links" n={p.shares.length} onClick={() => setDialog("links")} />}
        {editor && <Place icon={<Hash size={15} />} label="Discord and Slack" onClick={() => setDialog("channels")} />}
        {(editor || p.files.length > 0) && place("files", <Paperclip size={15} />, "Files", p.files.length)}
        {team && place("history", <Clock size={15} />, "History")}
        {editor && place("deleted", <Trash2 size={15} />, "Recently deleted")}
        {editor && <Place icon={<Settings size={15} />} label="Settings" onClick={() => setDialog("settings")} />}
      </Section>
      {others.length > 0 && (
        <Section title="Online">
          {others.slice(0, 8).map((x) => {
            const watching = p.videos.find((v) => v.id === x.video);
            const doing = watching ? `${x.playing ? "Watching" : "In"} ${watching.title}` : "Browsing videos";
            return (
              <Tip key={x.user} label={`${x.name}, ${doing.charAt(0).toLowerCase()}${doing.slice(1)}`}>
                <button type="button" aria-disabled={!watching} onClick={() => watching && void navigate({ to: "/v/$id", params: { id: watching.id } })} className="flex h-10 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors hover:bg-white/[0.05]">
                  <Online><Avatar name={x.name} image={x.image} size={24} /></Online>
                  <span data-words className="min-w-0 flex-1"><span className="block truncate leading-[18px]">{x.name}</span><span className="block truncate text-[12px] leading-4 text-faint">{doing}</span></span>
                </button>
              </Tip>
            );
          })}
        </Section>
      )}
    </>
  );
  const needsAccount = (fn: () => void) => () => (meId ? fn() : void navigate({ to: "/login", search: { next: `/p/${id}` } }));

  return (
    <Layout
      label="This project"
      side={sidebar}
      over={over}
      onDragOver={(e) => { if (!editor || !e.dataTransfer.types.includes("Files")) return; e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => { setOver(false); if (!e.dataTransfer.files.length || !editor) return; e.preventDefault(); if (at === "files") void addFiles([...e.dataTransfer.files]); else add([...e.dataTransfer.files]); }}
      crumbs={
        <>
          {meId && <span className="flex shrink-0 items-center gap-1 max-md:hidden"><Home team={p.team} plain /><ChevronRight size={14} className="shrink-0 text-faint" /></span>}
          <h1 className="min-w-0 truncate px-1 text-[14px] font-medium tracking-normal">{p.name}</h1>
          {p.visibility === "public" && <span className="ml-1 whitespace-nowrap text-[13px] text-faint max-md:hidden">{p.isTemplate ? "Template" : "Public"} by <Link to="/u/$handle" params={{ handle: p.owner.handle }} className="text-soft hover:text-ink">{p.owner.name}</Link></span>}
        </>
      }
      tools={
        <>
          {others.length > 0 && <div className="mr-1.5 max-sm:hidden"><Faces peers={peers} tip={(x) => (x.video ? `${x.name}, watching ${p.videos.find((v) => v.id === x.video)?.title ?? "a video"}` : x.name)} onPick={(x) => { if (x.video) void navigate({ to: "/v/$id", params: { id: x.video } }); }} /></div>}
          {team && <MeetButton projectId={id} />}
          {team && <span className="relative"><IconButton label="Chat" active={chatting} onClick={() => setChatting(!chatting)}><MessagesSquare size={16} /></IconButton>{chat.unread > 0 && !chatting && <i className="tc pointer-events-none absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-wax px-1 text-[11px] font-semibold not-italic leading-none text-ground">{Math.min(99, chat.unread)}</i>}</span>}
          {meId && <NoticeBell />}
          <Menu
            trigger={<button type="button" aria-label="Project options" className={flat}><Ellipsis size={16} /></button>}
            items={[
              ...(p.visibility === "public" ? [{ label: p.starred ? "Remove star" : "Star", hint: p.stars || undefined, icon: <Star size={14} fill={p.starred ? "currentColor" : "none"} />, onSelect: needsAccount(() => void run("star", () => call(p.starred ? "DELETE" : "PUT", `/projects/${id}/star`))) }] : []),
              { label: p.isTemplate ? "Use template" : "Make a copy", icon: <GitFork size={14} />, onSelect: needsAccount(() => void run("fork", async () => { const made = await call<{ id: string }>("POST", `/projects/${id}/fork`); toast("Copied to your personal projects"); await navigate({ to: "/p/$id", params: { id: made.id }, search: {} }); })) },
              { label: "Copy project address", icon: <Copy size={14} />, onSelect: () => void navigator.clipboard.writeText(`${location.origin}/p/${id}`).then(() => toast("Copied")) },
              ...(team ? [{ label: "Who has access", icon: <UserPlus size={14} />, onSelect: () => setDialog("people") }] : []),
              { label: "Keyboard shortcuts", hint: "?", icon: <Keyboard size={14} />, onSelect: () => showCentre("keys") },
              ...(editor ? [{ label: "Settings", icon: <Settings size={14} />, onSelect: () => setDialog("settings") }] : []),
            ]}
          />
          {meId ? <span className="max-sm:hidden"><Account /></span> : <Account />}
          {team && <Button size="sm" className="ml-1.5 max-sm:!hidden" onClick={() => setDialog("people")}>Share</Button>}
          {editor && <Button size="sm" variant="primary" onClick={pickVideos}><Upload size={14} /> <span className="max-sm:sr-only">Upload</span></Button>}
        </>
      }
      after={team && (
        <Pane name="project-chat" label="chat" side="right" open={chatOpen} onOpen={setChatting} width={348} min={300} max={() => Math.min(560, innerWidth - 520)} small="cover" className="pb-2 pr-2 max-lg:p-0">
          <aside aria-label="Chat" className="card flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-3"><h2 className="flex items-baseline gap-2.5 text-[16px]">Chat{others.length > 0 && <span className="text-[13px] font-normal tracking-normal text-faint">{others.length} online</span>}</h2><IconButton label="Close chat" onClick={() => setChatting(false)}><X size={15} /></IconButton></div>
            {chatted && <div className="min-h-0 flex-1"><ChatPanel shown={chatOpen} chat={chat} here={null} onJump={(v, ms) => void navigate({ to: "/v/$id", params: { id: v }, hash: `t=${ms}` })} /></div>}
          </aside>
        </Pane>
      )}
    >
          <div className="flex min-h-14 shrink-0 items-center gap-x-1.5 gap-y-1 px-5 py-2 max-sm:flex-wrap max-sm:px-3">
            {path.length > 0 && !words && <><button type="button" {...into(null)} onClick={() => go("all")} className="rounded-[8px] px-1 text-[20px] leading-7 tracking-[-0.02em] text-faint hover:text-ink data-[over]:bg-wax/25 max-sm:hidden">All videos</button><ChevronRight size={15} className="text-faint max-sm:hidden" /></>}
            {!words && path.slice(0, -1).map((f) => <span key={f.id} className="contents"><button type="button" {...into(f.id)} onClick={() => go(f.id)} className="rounded-[8px] px-1 text-[20px] leading-7 tracking-[-0.02em] text-faint hover:text-ink data-[over]:bg-wax/25">{f.name}</button><ChevronRight size={15} className="text-faint" /></span>)}
            <h2 className="truncate px-1 text-[20px] leading-7 tracking-[-0.02em]">{words ? "Results" : title}</h2>
            {!special && <span className="tc text-faint">{videos.length || ""}</span>}
            <div className="flex-1" />
            {!special && (
              <>
                <label className="inset-field cap flex h-8 w-52 min-w-24 shrink-[99] items-center gap-2 pl-3.5 pr-1.5 max-sm:shrink-0 max-sm:order-last max-sm:w-full"><Search size={14} className="shrink-0 text-faint" /><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (setText(""), e.currentTarget.blur())} placeholder="Filter by name" aria-label="Filter videos" className="min-w-0 flex-1 bg-transparent outline-none" />{text && <button type="button" aria-label="Clear filter" onClick={() => setText("")} className="grid size-6 place-items-center text-faint hover:text-ink"><X size={13} /></button>}</label>
                <Popover.Root>
                  <Popover.Trigger render={<button type="button" className={cx(buttonClass("ghost", "sm"), "data-[popup-open]:bg-fill-hover")}><SlidersHorizontal size={14} /> View</button>} />
                  <Popover.Portal>
                    <Popover.Positioner align="end" sideOffset={6} className="z-50">
                      <Popover.Popup ref={viewing} initialFocus={viewing} aria-label="View" className="pop w-[272px] space-y-1 p-3 outline-none">
                        <Segmented label="Layout" value={layout} onChange={setLook} options={[{ value: "grid", label: <><LayoutGrid size={14} /> Grid</> }, { value: "list", label: <><List size={15} /> List</> }]} />
                        <div className="px-1 pt-1.5">
                          <Line label="Sort by"><Select label="Sort by" value={sort} options={(Object.keys(SORTS) as Sort[]).map((s) => [s, SORTS[s]] as const)} onChange={(s) => (localStorage.setItem("sort", s), setSortState(s))} className="w-[150px]" /></Line>
                          <div className={cx("transition-opacity", layout === "list" && "pointer-events-none opacity-40")}><Line label="Size"><Slider label="Card size" className="w-[150px]" min={200} max={460} step={2} reset={280} value={size} onChange={setSize} /></Line></div>
                        </div>
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </>
            )}
            {at === "files" && editor && p.files.length > 0 && <Button size="sm" onClick={() => filePicker.current?.click()}><FileUp size={14} /> Add files</Button>}
          </div>

          <div key={`${at}-scroll`} className="min-h-0 flex-1 overflow-y-auto px-5 pb-28 pt-2 max-sm:px-3" onClick={(e) => (e.target === e.currentTarget || (e.target as Element).matches(".swap")) && setPicked(new Set())}>
            <div className="swap">
            {at === "history" ? <div className="max-w-[760px]"><History of="projects" id={id} /></div>
            : at === "deleted" && editor ? <RecentlyDeleted id={id} run={run} />
            : at === "files" ? <Files p={p} editor={editor} onAdd={() => filePicker.current?.click()} onRemove={(f) => ask({ title: "Delete file", about: <><span className="font-medium text-ink">{p.files.find((x) => x.id === f)?.name}</span> is removed for everyone on this project.</>, type: "delete", forever: `Deleting ${p.files.find((x) => x.id === f)?.name} can't be undone.`, button: "Delete file", run: () => call("DELETE", `/files/${f}`).then(refresh) })} />
            : (
              <>
                {folders.length > 0 && (
                  <ul className="mb-5 grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
                    {folders.map((f) => (
                      <li key={f.id}>
                        <RightClick items={editor ? folderItems(f) : [{ label: "Open", onSelect: () => go(f.id) }]}>
                          <button type="button" {...into(f.id)} onClick={() => { setText(""); go(f.id); }} className="group flex h-[60px] w-full items-center gap-3 rounded-[16px] bg-white/[0.045] px-4 text-left transition-colors hover:bg-white/[0.08] data-[over]:shadow-[inset_0_0_0_2px_var(--color-wax)]">
                            <FolderIcon size={19} className="shrink-0 text-soft" fill="currentColor" fillOpacity={0.2} />
                            <span className="min-w-0"><span className="block truncate font-medium">{f.name}</span><span className="block truncate text-[13px] text-faint">{plural(count((v) => v.folderId === f.id), "video")}</span></span>
                          </button>
                        </RightClick>
                      </li>
                    ))}
                  </ul>
                )}
                {videos.length > 0 && (layout === "grid" ? (
                  <ul ref={grid} className="grid gap-x-3 gap-y-5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${size}px), 1fr))` }}>
                    {videos.map((v) => <Card key={v.id} v={v} place={words || collection || at === "mine" ? (p.folders.find((f) => f.id === v.folderId)?.name ?? null) : null} picked={picked.has(v.id)} picking={picked.size > 0} editor={editor} items={videoItems(v)} onPick={(e) => pick(v, e)} onStatus={(s) => void mark([v.id], s)} drag={editor ? { draggable: true, onDragStart: dragVideos(v), ...ontoVideo(v) } : {}} />)}
                    {editor && !words && !collection && at !== "mine" && videos.length < 4 && <Room onClick={pickVideos} />}
                  </ul>
                ) : (
                  <><Heads editor={editor} /><ul ref={grid} className="-mx-2">{videos.map((v) => <Row key={v.id} v={v} picked={picked.has(v.id)} editor={editor} items={videoItems(v)} onPick={(e) => pick(v, e)} onStatus={(s) => void mark([v.id], s)} drag={editor ? { draggable: true, onDragStart: dragVideos(v), ...ontoVideo(v) } : {}} />)}</ul></>
                ))}
                {!videos.length && !folders.length && (
                  <Empty title={words ? "Nothing matches" : collection ? `No videos are ${STATUS[collection].name.toLowerCase()}` : at === "mine" ? "Nothing assigned to you" : folder ? "This folder is empty" : "No videos yet"} action={editor && !words && !collection && at !== "mine" && <Button variant="primary" onClick={pickVideos}><Upload size={15} /> Upload</Button>}>
                    {words ? "Try another word, or the name of whoever uploaded it." : collection ? "Change a video's status from its card." : at === "mine" ? "Videos with comments assigned to you show up here." : editor ? "Drop videos, photos or PDFs anywhere on this page. A timeline with the same name (OTIO or Final Cut Pro XML) is added to its video." : "Nothing has been added here yet."}
                  </Empty>
                )}
              </>
            )}
            </div>
          </div>

          {ids.length > 0 && editor && (
            <div role="toolbar" aria-label="Selected videos" className="pop arrive absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 !rounded-full p-1.5 pl-4 max-sm:inset-x-3 max-sm:translate-x-0">
              <span className="tc mr-2 whitespace-nowrap font-medium">{ids.length} selected</span>
              <Menu align="start" trigger={<button type="button" className={buttonClass("ghost", "sm")}><StatusMark status={chosen[0]!.status} /> <span className="max-sm:sr-only">Status</span></button>} items={statusItems(chosen.every((v) => v.status === chosen[0]!.status) ? chosen[0]!.status : null, (s) => void mark(ids, s))} />
              <Menu align="start" trigger={<button type="button" className={buttonClass("ghost", "sm")}><FolderInput size={15} /> <span className="max-sm:sr-only">Move</span></button>} items={moveItems(ids)} />
              <Button size="sm" variant="ghost" onClick={() => setSharing(ids)}><Link2 size={15} /> <span className="max-sm:sr-only">Share</span></Button>
              <Button size="sm" variant="ghost" onClick={() => bin(ids)}><Trash2 size={14} /> <span className="max-sm:sr-only">Delete</span></Button>
              <IconButton label="Clear selection" onClick={() => setPicked(new Set())}><X size={15} /></IconButton>
            </div>
          )}
      <QuickLook video={look} onClose={() => setLooking(null)} onOpen={(v) => { setLooking(null); void navigate({ to: "/v/$id", params: { id: v.id } }); }} onStep={(by) => { const next = videos[videos.findIndex((v) => v.id === looking) + by]; if (next) { setLooking(next.id); document.querySelector<HTMLElement>(`[data-video="${next.id}"] a`)?.scrollIntoView({ block: "nearest" }); } }} />
      <input ref={picker} type="file" multiple hidden accept="video/*,.mkv,.mov,.mxf,.otio,.xml,image/*,.pdf" onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ""; if (list.length) add(list, onto.current); }} />
      <input ref={filePicker} type="file" multiple hidden onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ""; if (list.length) void addFiles(list); }} />
      {editor && <SettingsDialog p={p} open={dialog === "settings"} onClose={() => setDialog(null)} run={run} />}
      {team && <PeopleDialog p={p} open={dialog === "people"} onClose={() => setDialog(null)} run={run} online={new Set([...(meId ? [meId] : []), ...others.map((x) => x.user)])} />}
      {editor && <ShareDialog open={sharing !== null} onClose={() => setSharing(null)} projectId={id} videos={(sharing ?? []).flatMap((x) => p.videos.find((v) => v.id === x) ?? [])} />}
      <Dialog open={dialog === "links"} onOpenChange={() => setDialog(null)} title="Share links" size="wide" close description={p.shares.length ? "Anyone with a link can watch until you turn it off." : undefined}>
        {p.shares.length ? <Links links={p.shares.map((s) => (s.title || s.videoIds.length > 1 ? s : { ...s, title: p.videos.find((v) => v.id === s.videoIds[0])?.title ?? "Deleted video" }))} onChange={refresh} /> : (
          <div className="flex flex-col items-center pb-2 pt-3 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-white/[0.06] text-soft"><Link2 size={20} /></span>
            <p className="mt-3 text-[14px] font-medium">No links yet</p>
            <p className="mt-1 max-w-[34ch] text-soft [text-wrap:balance]">{p.videos.length ? "Send clients a link to watch and comment. They don't need an account." : "Upload a video first, then send clients a link to it."}</p>
          </div>
        )}
        <Foot>{p.videos.length ? <Button variant="primary" onClick={() => { setDialog(null); setMaking(true); }}><Plus size={15} /> New link</Button> : <Button variant="primary" onClick={() => { setDialog(null); pickVideos(); }}><Upload size={15} /> Upload</Button>}</Foot>
      </Dialog>
      {editor && <ChannelsDialog projectId={id} open={dialog === "channels"} onClose={() => setDialog(null)} />}
      {editor && <DueDialog key={dueFor?.id} open={dueFor !== null} at={dueFor?.dueAt ?? null} title={dueFor?.title ?? ""} onClose={() => setDueFor(null)} onSet={(at) => setDue(dueFor!, at)} />}
      {making && <ShareDialog open onClose={() => setMaking(false)} projectId={id} videos={[]} choices={[...p.videos].sort(compare.newest)} />}
      <Dialog open={naming !== null} onOpenChange={() => setNaming(null)} title={naming?.title ?? ""} size="ask">
        <form onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("name")).trim(); const { done } = naming!; if (v) { setNaming(null); void run("name", () => done(v)); } }}>
          <Field bare label={naming?.label ?? ""} name="name" defaultValue={naming?.value} maxLength={80} required autoFocus autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
          <Foot onCancel={() => setNaming(null)}><Button type="submit" variant="primary">{naming?.button}</Button></Foot>
        </form>
      </Dialog>
      <Dialog open={stacking !== null} onOpenChange={() => setStacking(null)} title="Stack as a new version" size="ask" description={stacking ? <><span className="font-medium text-ink">{stacking.top.title}</span> becomes v{stacking.under.versions + 1} of <span className="font-medium text-ink">{stacking.under.title}</span>, along with its comments. You can split them again later.</> : undefined}>
        <Foot onCancel={() => setStacking(null)}><Button variant="primary" onClick={() => { const s = stacking!; setStacking(null); setPicked(new Set()); void run("stack", () => call("POST", `/videos/${s.under.id}/stack`, { from: s.top.id })); }}>Stack</Button></Foot>
      </Dialog>
    </Layout>
  );
}

const dragged = (e: DragEvent): string[] | null => {
  const s = e.dataTransfer.getData(DRAG);
  return s ? (JSON.parse(s) as string[]) : null;
};
const dropZone = (onDrop: (e: DragEvent) => void) => ({
  onDragOver: (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG) && !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).dataset.over = "";
  },
  onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && delete (e.currentTarget as HTMLElement).dataset.over,
  onDrop: (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    delete (e.currentTarget as HTMLElement).dataset.over;
    onDrop(e);
  },
});
const nested = (all: Folder[], parent: string | null = null, depth = 0): { f: Folder; depth: number }[] => all.filter((f) => f.parentId === parent).flatMap((f) => [{ f, depth }, ...nested(all, f.id, depth + 1)]);

function Tree({ folders, at, counts, onGo, drop, menu, parent = null, depth = 0 }: { folders: Folder[]; at: string; counts: (id: string) => number; onGo: (id: string) => void; drop: (id: string) => object; menu?: (f: Folder) => (Item | "line")[]; parent?: string | null; depth?: number }) {
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  return folders.filter((f) => f.parentId === parent).map((f) => {
    const kids = folders.some((x) => x.parentId === f.id);
    const closed = shut.has(f.id);
    return (
      <div key={f.id}>
        <div {...drop(f.id)} data-on={at === f.id || undefined} data-deep={depth || undefined} className={cx("group/row relative flex h-8 items-center rounded-[10px] transition-colors data-[over]:bg-wax/20", at === f.id ? "text-ink" : "text-soft hover:bg-white/[0.05] hover:text-ink")} style={{ paddingLeft: 12 + depth * 14 }}>
          <FolderIcon data-rail-only size={15} className="absolute left-[12.5px] opacity-0" />
          <button data-words type="button" aria-label={closed ? `Open ${f.name}` : `Close ${f.name}`} disabled={!kids} onClick={() => setShut((s) => { const n = new Set(s); if (!n.delete(f.id)) n.add(f.id); return n; })} className="relative z-10 grid h-8 w-4 shrink-0 place-items-center">{kids ? <ChevronRight size={13} className={cx("transition-transform", !closed && "rotate-90")} /> : <FolderIcon size={15} />}</button>
          <Tip label={f.name}><button type="button" aria-label={f.name} aria-current={at === f.id ? "page" : undefined} onClick={() => onGo(f.id)} className="absolute inset-0 rounded-[10px]" /></Tip>
          <span data-words className="pointer-events-none ml-3 min-w-0 flex-1 truncate">{f.name}</span>
          <span data-words className={cx("tc pr-3 text-[12px] text-faint", menu && "group-hover/row:invisible")}>{counts(f.id) || ""}</span>
          {menu && <span data-words className="absolute right-0.5 opacity-0 focus-within:opacity-100 group-hover/row:opacity-100 has-[[data-popup-open]]:opacity-100"><Menu trigger={<button type="button" aria-label={`${f.name} options`} className={cx(flat, "!size-7")}><Ellipsis size={14} /></button>} items={menu(f)} /></span>}
        </div>
        {kids && <div className={cx("grid transition-[grid-template-rows,visibility,opacity] duration-[240ms] ease-out", closed ? "invisible grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]")}><div className="min-h-0 overflow-hidden"><Tree folders={folders} at={at} counts={counts} onGo={onGo} drop={drop} menu={menu} parent={f.id} depth={depth + 1} /></div></div>}
      </div>
    );
  });
}

interface CardProps { v: VideoCard; picked: boolean; editor: boolean; items: (Item | "line")[]; onPick: (e: { shiftKey: boolean }) => void; onStatus: (s: Status) => void; drag: object }
const Tick = ({ picked, picking, label, onPick, className }: { picked: boolean; picking?: boolean; label: string; onPick: (e: { shiftKey: boolean }) => void; className?: string }) => (
  <button type="button" role="checkbox" aria-checked={picked} aria-label={`Select ${label}`} onClick={(e) => { e.preventDefault(); onPick(e); }} className={cx("grid size-6 place-items-center rounded-[8px] transition-opacity focus-visible:opacity-100", picked ? "bg-white text-ground" : "bg-black/55 shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.75)]", !picked && !picking && "opacity-0 group-hover/card:opacity-100 pointer-coarse:opacity-100", className)}>{picked && <Check size={14} strokeWidth={3} />}</button>
);

function Card({ v, place, picked, picking, editor, items, onPick, onStatus, drag }: CardProps & { place: string | null; picking: boolean }) {
  const here = usePeers().filter((x) => x.video === v.id);
  const ratio = shape(v.cut);
  return (
    <li {...drag} data-video={v.id} className="group/card relative flex min-w-0 flex-col rounded-[16px] data-[over]:shadow-[0_0_0_2px_var(--color-wax)]">
      <RightClick items={items}>
        <div className={cx("relative overflow-hidden rounded-[16px] bg-black transition-shadow", picked ? "shadow-[0_0_0_2px_#fff]" : "shadow-[0_0_0_0.5px_rgb(255_255_255/0.14)] group-hover/card:shadow-[0_0_0_1px_rgb(255_255_255/0.4)]")}>
          <Link to="/v/$id" params={{ id: v.id }} aria-label={`Open ${v.title}`} draggable={false} onClick={(e) => { if (editor && (e.metaKey || e.ctrlKey || e.shiftKey || picking)) { e.preventDefault(); onPick(e); } }} className="relative grid aspect-video place-items-center">
            <Around cut={v.cut} />
            <Still cut={v.cut} name={`video-${v.id}`} style={ratio > 16 / 9 ? { width: "100%" } : { height: "100%" }} />
          </Link>
          <span className="tc pointer-events-none absolute bottom-2 right-2 rounded-[6px] bg-black/75 px-1.5 text-[12px] font-medium leading-5">{lengthOf(v)}</span>
          {v.versions > 1 && <span className="tc pointer-events-none absolute right-2 top-2 rounded-[6px] bg-black/75 px-1.5 text-[12px] font-medium leading-5">v{v.versions}</span>}
          {editor && <Tick picked={picked} picking={picking} label={v.title} onPick={onPick} className="absolute left-2 top-2" />}
          {here.length > 0 && <span className="absolute bottom-2 left-2"><Faces peers={here} size={20} /></span>}
        </div>
      </RightClick>
      <div className="px-1 pt-2.5">
        <h3 className="line-clamp-2 text-[14px] font-medium leading-5 tracking-normal [overflow-wrap:anywhere] [text-wrap:wrap]"><Link to="/v/$id" params={{ id: v.id }} draggable={false} title={v.title} className="hover:underline">{v.title}</Link></h3>
        <p className="mt-0.5 truncate text-[13px] text-faint">{v.author && `${v.author}, `}{ago(v.updatedAt)}{place && ` in ${place}`}</p>
      </div>
      <div className="mt-1 flex h-7 items-center gap-1">
        <StatusPick status={v.status} onSet={editor ? onStatus : undefined} className="-ml-1" />
        <span className="flex-1" />
        {v.dueAt && v.status !== "approved" && <DueTag at={v.dueAt} className="mr-1.5 shrink-0" />}
        {v.notes > 0 && <span className="tc flex shrink-0 items-center gap-1 text-[13px] text-soft" title={`${plural(v.openNotes, "open comment")}, ${v.notes} in all`}><MessageSquare size={13} />{v.openNotes || <Check size={13} className="text-added" />}</span>}
        <Menu trigger={<button type="button" aria-label={`${v.title} options`} className={cx(flat, "!size-7 text-faint")}><Ellipsis size={15} /></button>} items={items} />
      </div>
    </li>
  );
}

const Around = ({ cut }: { cut: VideoCard["cut"] }) => (cut.poster && Math.abs(shape(cut) - 16 / 9) > 0.03 ? <img src={cut.poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full scale-[1.4] object-cover opacity-45 blur-[22px] saturate-[1.2]" /> : null);

const Room = ({ onClick }: { onClick: () => void }) => (
  <li><button type="button" onClick={onClick} className="group flex aspect-video w-full flex-col items-center justify-center gap-1.5 rounded-[16px] border border-dashed border-white/[0.14] text-soft transition-colors hover:border-white/35 hover:bg-white/[0.025] hover:text-ink"><Plus size={18} /><span>Drop files here</span></button></li>
);

const COLUMNS = "tc shrink-0 text-right text-soft";
const Heads = ({ editor }: { editor: boolean }) => (
  <div aria-hidden className={cx("-mx-2 mb-1 flex h-8 items-center gap-3 pr-2 text-[12px] text-faint max-md:hidden", editor ? "pl-10" : "pl-2")}>
    <span className="min-w-0 flex-1">Name</span><span className="w-16 text-right">Version</span><span className="w-16 text-right">Length</span><span className="w-20 text-right">Comments</span><span className="w-28 text-right max-lg:hidden">Due</span><span className="w-[176px] pl-2">Status</span><span className="w-7" />
  </div>
);

const DueDay = ({ at, done }: { at: number; done: boolean }) => {
  const d = due(at, done);
  return <span className={d.late ? "text-removed" : d.soon ? "text-wax" : undefined}>{d.text.charAt(0).toUpperCase() + d.text.slice(1)}</span>;
};
function Row({ v, picked, editor, items, onPick, onStatus, drag }: CardProps) {
  return (
    <li {...drag} data-video={v.id} className={cx("group/card relative flex h-[60px] items-center gap-3 rounded-[16px] pr-2 data-[over]:shadow-[inset_0_0_0_2px_var(--color-wax)]", editor ? "pl-10" : "pl-2", picked ? "bg-white/[0.09]" : "hover:bg-white/[0.04]")}>
      <Link to="/v/$id" params={{ id: v.id }} draggable={false} aria-label={`Open ${v.title}`} className="relative grid h-11 w-[78px] shrink-0 place-items-center overflow-hidden rounded-[8px] bg-black"><Around cut={v.cut} /><Still cut={v.cut} style={shape(v.cut) > 78 / 44 ? { width: "100%" } : { height: "100%" }} /></Link>
      {editor && <Tick picked={picked} picking={picked} label={v.title} onPick={onPick} className="absolute left-2 top-[18px]" />}
      <div className="min-w-0 flex-1"><h3 className="truncate text-[14px] font-medium tracking-normal"><Link to="/v/$id" params={{ id: v.id }} draggable={false} className="hover:underline">{v.title}</Link></h3><p className="truncate text-[13px] text-faint">{v.author && `${v.author}, `}{ago(v.updatedAt)}</p></div>
      <span className={cx(COLUMNS, "w-16 max-md:hidden")}>v{v.versions}</span>
      <span className={cx(COLUMNS, "w-16 max-md:hidden")}>{lengthOf(v)}</span>
      <span className={cx(COLUMNS, "w-20 max-sm:hidden")} title={v.notes ? `${v.openNotes} open, ${v.notes} in all` : undefined}>{v.notes > 0 && v.openNotes}</span>
      <span className={cx(COLUMNS, "w-28 truncate max-lg:hidden")}>{v.dueAt && <DueDay at={v.dueAt} done={v.status === "approved"} />}</span>
      <span className="w-[176px] shrink-0 max-sm:w-auto"><StatusPick status={v.status} onSet={editor ? onStatus : undefined} /></span>
      <Menu trigger={<button type="button" aria-label={`${v.title} options`} className={cx(flat, "!size-7")}><Ellipsis size={15} /></button>} items={items} />
    </li>
  );
}

function Files({ p, editor, onAdd, onRemove }: { p: ProjectDetail; editor: boolean; onAdd: () => void; onRemove: (id: string) => void }) {
  if (!p.files.length) return <Empty title="No files yet" action={editor && <Button onClick={onAdd}><FileUp size={15} /> Add files</Button>}>Keep project files, LUTs, presets and briefs here, up to 50 MB each.</Empty>;
  return (
    <ul className="max-w-[820px]">
      {p.files.map((f) => (
        <li key={f.id} className="flex h-12 items-center gap-2 rounded-[10px] px-2 hover:bg-white/[0.04]">
          <Paperclip size={15} className="shrink-0 text-faint" />
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
          <span className="tc text-soft">{bytes(f.size)}</span>
          <a href={f.url} download aria-label={`Download ${f.name}`} className={flat}><Download size={15} /></a>
          {editor && <IconButton label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}><Trash2 size={15} /></IconButton>}
        </li>
      ))}
    </ul>
  );
}
