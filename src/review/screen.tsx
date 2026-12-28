import { marked } from "@/lib/marks";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown, Columns2, Download, Ellipsis, Keyboard, MessageSquare, PanelRight, Pencil, Redo2, RotateCcw, Share, Split, Trash2, Undo2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { canEdit, canReview, type SharedList, type Status, type Stem, type Stroke, type Version, type VideoDetail } from "@shared/api";
import { fps } from "@shared/timecode";
import { useChat } from "@/chat/chat";
import { ChatPanel } from "@/chat/panel";
import { JumpContext } from "@/lib/time";
import { StepsContext, useNewSteps, useUndoKeys } from "@/lib/undo";
import { screenshot, usePicture } from "@/ui/picture";
import { conform, diffTimelines, frameMapper } from "@shared/timeline";
import { call, q, queryClient } from "@/lib/api";
import { useClock, useFrame, usePlaying, type FrameClock } from "@/lib/clock";
import { ago, message, plural } from "@/lib/format";
import { upload } from "@/lib/upload";
import { Button, buttonClass, cx, Dialog, Empty, Field, Foot, flat, IconButton, Menu, Segmented, StateLabel, Tabs } from "@/ui";
import { colorOf, usePeers, useRoom, useRoomStatus } from "@/lib/room";
import { Wordmark } from "@/ui/chrome";
import { History } from "@/ui/history";
import { Faces } from "@/ui/people";
import { ChangeList, DiffSummary } from "./changes";
import { useFollower } from "./compare";
import { Composer, emptyDraft, readDraft, type Draft, type Span } from "./composer";
import { Cursors, LiveInk, useTogether } from "./presence";
import { useBackfill } from "./backfill";
import { Drawing } from "./drawing";
import { placeNotes, useTimelines, type PlacedNote, lasts, useLive, type Filter } from "./notes";
import { NotesPanel } from "./panel";
import { PageBar } from "./paper";
import { Pin } from "./pin";
import { isPdf } from "@/lib/pages";
import { useSeen } from "@/lib/seen";
import { DueDialog, DueTag } from "@/ui/due";
import { ShareDialog } from "./share-dialog";
import { Desk, type Comparison } from "./desk";
import { sendStems, STEM_ACCEPT } from "./stems";
import { saveSound, useSplitter } from "./splitter";
import { NoticeBell } from "@/notices";
import { ask } from "@/ui/confirm";
import { Pane, useOpen } from "@/ui/pane";
import { show as showCentre, useCommands } from "@/ui/command";
import { useKey } from "@/lib/keys";
import { useTitle } from "@/lib/title";
import { STATUS, StatusMark, StatusPick, statusItems } from "@/ui/status";
import { TranscriptPanel } from "@/transcript/panel";
import { enqueue, isVideo } from "@/lib/queue";
import { Speaker, useGuided, type Guided } from "./talk";
import type { OnTalk } from "./panel";
import { readTimeline, TIMELINE_ACCEPT, UploadDialog } from "./upload-dialog";

const stateOf = (v: Version) => (v.reviews.some((r) => r.state === "changes") ? "changes" : v.reviews.length ? "approved" : "open");

function useSteadyUrl(v: Version | null) {
  const held = useRef(new Map<string, string>());
  const [, retry] = useState(0);
  const stale = useRef(false);
  const asked = useRef(0);
  if (v && !v.url.endsWith("#loading") && (!held.current.has(v.id) || (stale.current && held.current.get(v.id) !== v.url))) {
    held.current.set(v.id, v.url);
    stale.current = false;
  }
  const onError = () => {
    if (!v) return;
    stale.current = true;
    if (held.current.get(v.id) !== v.url) return retry((n) => n + 1);
    if (Date.now() - asked.current < 10_000) return;
    asked.current = Date.now();
    void queryClient.invalidateQueries({ queryKey: ["video"] });
  };
  return { src: v ? held.current.get(v.id) : undefined, onError };
}

function Marks({ clock, notes, active, resolved, w, h, onPick }: { clock: FrameClock; notes: PlacedNote[]; active: string | null; resolved: boolean; w: number; h: number; onPick: (n: PlacedNote) => void }) {
  const frame = useFrame(clock);
  const playing = usePlaying(clock);
  const second = clock.rate.num / clock.rate.den;
  const near = notes.filter((n) => {
    if ((!n.note.drawing && !n.note.pin) || n.at === null || (n.note.resolved && !resolved && n.note.id !== active)) return false;
    if (second <= 1) return n.at === frame;
    return frame >= n.at - (playing ? 0 : second / 4) && frame <= lasts(n, second);
  });
  const shown = near.some((n) => n.note.id === active) ? near.filter((n) => n.note.id === active) : near;
  return (
    <>
      {shown.map((n) => n.note.drawing && <div key={n.note.id} className="contents" style={marked(n.note.hue)}><Drawing strokes={n.note.drawing} w={w} h={h} /></div>)}
      {shown.map((n) => n.note.pin && <Pin key={`${n.note.id}p`} hue={n.note.hue} at={n.note.pin} name={n.name} image={n.note.author?.image} label={`${n.name}: ${n.note.body || "pointed here"}`} onClick={() => onPick(n)} />)}
    </>
  );
}

function Picture({ zoom = 1, version, videoRef, clock, main, label, children, muted, side = "place-items-center", frameRef, name, page, onSpot }: { zoom?: number; side?: string; frameRef?: RefObject<HTMLDivElement | null>; name?: string; page?: { url: string; w: number; h: number } | null; onSpot?: (x: number, y: number) => void; version: Version; videoRef: RefObject<HTMLVideoElement | null>; clock?: FrameClock; main?: boolean; label?: string; children?: React.ReactNode; muted?: boolean }) {
  const { src, onError } = useSteadyUrl(version);
  const attach = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    clock?.attach(el);
  }, [clock, videoRef]);
  const room = useRoom();
  const ratio = page ? page.w / page.h : version.width / version.height;
  return (
    <div className={cx("grid min-h-0 min-w-0 flex-1 [container-type:size]", side === "place-items-center" ? "[place-items:safe_center]" : cx("items-center", side), zoom > 1 && "overflow-auto overscroll-contain")} data-picture={main || undefined}>
      <div
        ref={frameRef}
        onPointerMove={room && main ? (e) => {
          const r = e.currentTarget.getBoundingClientRect();
          room.cursor({ on: "picture", x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
        } : undefined}
        onPointerLeave={room && main ? () => room.cursor(null) : undefined}
        className="relative overflow-hidden bg-black lg:rounded-[6px]"
        style={{ viewTransitionName: name, aspectRatio: ratio, width: `calc(min(100cqw, 100cqh * ${ratio}) * ${zoom})` }}
      >
        {page ? <img src={page.url} alt="" decoding="async" draggable={false} className="size-full bg-white" /> : <video key={version.id} ref={attach} src={src} poster={version.poster ?? undefined} onError={onError} playsInline preload="auto" muted={muted} data-main={main || undefined} onClick={clock?.toggle} className="size-full" />}
        {onSpot && <button type="button" data-spot aria-label="Point at a spot" className="absolute inset-0 z-[5] cursor-crosshair" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const at = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e4) / 1e4; onSpot(at((e.clientX - r.left) / r.width), at((e.clientY - r.top) / r.height)); }} />}
        {children}
        {label && <span className="tc pointer-events-none absolute left-0 top-0 bg-black/70 px-2 py-0.5 text-[14px] font-medium">{label}</span>}
      </div>
    </div>
  );
}

export function ReviewScreen({ video, token, many, home = token ? "/" : "/projects" }: { video: VideoDetail; token?: string; many?: SharedList; home?: "/" | "/projects" }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { versions } = video;
  useTitle(video.title);
  const latest = versions.at(-1)!;
  const [versionId, setVersionId] = useState(latest.id);
  const version = versions.find((v) => v.id === versionId) ?? latest;
  const [compareId, setCompareId] = useState<string | null>(null);
  const other = versions.find((v) => v.id === compareId && v.id !== version.id) ?? null;
  const [byShot, setByShot] = useState(true);
  const [tab, setTab] = useState<"notes" | "chat" | "words" | "changes" | "history">("notes");
  const [panel, setPanel] = useOpen("notes");
  const writing = useRef(() => {});
  const reveal = useRef(() => {});
  const [active, setActive] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [draft, setDraft] = useState<Draft>(() => ({ ...emptyDraft, strokes: readDraft(latest.id)?.strokes ?? [], pin: readDraft(latest.id)?.pin ?? null }));
  const frame = useRef<HTMLDivElement>(null);
  const [followId, setFollowId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"upload" | "share" | "rename" | "due" | null>(null);

  const clock = useClock(version.rate, version.frames, version.id);
  const paged = version.pages !== null;
  const pageNo = useSyncExternalStore(clock.subscribe, () => (paged ? clock.frame : 0));
  const page = version.pages?.[pageNo] ?? null;
  const size = { w: page?.w ?? version.width, h: page?.h ?? version.height };
  useSeen(clock, video.id, token, paged);
  const mainRef = useRef<HTMLVideoElement>(null);
  const otherRef = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const stemInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const room = useRoom();
  const peers = usePeers();
  const status = useRoomStatus();
  const { data: me } = useQuery(q.me);
  const following = peers.find((p) => p.id === followId);
  useEffect(() => {
    const at = readDraft(version.id)?.frame;
    if (at) clock.seek(at);
  }, [clock, version.id]);
  useEffect(() => {
    if (followId && !following) setFollowId(null);
  }, [followId, following]);

  const inkAt = useRef(0);
  const shareStroke = (live: Stroke | null) => {
    const now = performance.now();
    if (live && now - inkAt.current < 60) return;
    inkAt.current = now;
    const step = live ? Math.ceil(live.points.length / 200) : 1;
    room?.ink([...draft.strokes, ...(live ? [{ ...live, points: live.points.filter((_, i, all) => i % step === 0 || i === all.length - 1) }] : [])].slice(-40));
  };
  useEffect(() => {
    room?.ink(draft.strokes);
  }, [room, draft.strokes]);

  const seen = useRef(latest.number);
  useEffect(() => {
    if (latest.number <= seen.current) return;
    seen.current = latest.number;
    if (version.id !== latest.id && latest.author?.id !== me?.id) toast(`v${latest.number} is here`, { id: "new-version", duration: 12_000, action: { label: "Open it", onClick: () => switchTo(latest.id) } });
  }, [latest.number]);
  const timelineInput = useRef<HTMLInputElement>(null);

  const timelines = useTimelines(versions);
  const notes = useMemo(() => placeNotes(video.comments, versions, version, timelines), [video.comments, versions, version, timelines]);
  const guest = video.role === "guest" ? localStorage.getItem("guest-name") : null;
  const nextHue = video.comments.find((c) => guest && c.guestName === guest)?.hue ?? video.hue;
  const showsResolved = filter === "all" || filter === "done";
  const live = useLive(clock, notes, showsResolved);
  const running = usePlaying(clock);
  useEffect(() => {
    if (running && active && live !== active && !document.activeElement?.closest("[data-reply]")) setActive(null);
  }, [running, live, active]);
  const [zoom, setZoom] = useState(1);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => {
        const next = Math.min(6, Math.max(0.25, z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01)));
        return Math.abs(next - 1) < 0.03 ? 1 : next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const [span, setSpan] = useState<Span>({ from: null, to: null });
  const picture = usePicture();
  const hold = () => setSpan((x) => (x.from === null && !paged ? { from: clock.ms, to: null } : x));
  const spot = (x: number, y: number) => {
    lead();
    clock.pause();
    hold();
    flushSync(() => (setTab("notes"), setPanel(true), setDraft((d) => ({ ...d, pin: [x, y], pointing: false }))));
    input.current?.focus({ preventScroll: innerWidth >= 1024 });
  };
  const steps = useNewSteps();
  const chat = useChat(canReview(video.role) ? video.project?.id : undefined);
  const [opened, setOpened] = useState(false);
  useEffect(() => void (tab === "chat" && setOpened(true)), [tab]);
  const inkBack = useRef<Stroke[]>([]);
  const undo = () => {
    if (!draft.drawing || !draft.strokes.length) return void steps.undo();
    inkBack.current.push(draft.strokes.at(-1)!);
    setDraft({ ...draft, strokes: draft.strokes.slice(0, -1) });
  };
  const redo = () => {
    const back = draft.drawing && inkBack.current.pop();
    if (back) setDraft({ ...draft, strokes: [...draft.strokes, back] });
    else void steps.redo();
  };
  useUndoKeys(undo, redo);
  const jump = useCallback((ms: number) => {
    clock.pause();
    clock.seekMs(ms);
  }, [clock]);
  const goTo = (id: string, ms: number) => (id === video.id ? jump(ms) : void navigate({ to: "/v/$id", params: { id }, hash: `t=${ms}` }));
  const [talk, setTalk] = useState<Guided | null>(null);
  const onTalk = useCallback<OnTalk>((n, c, el, camera) => {
    if (!el || !c.guide) return setTalk((t) => (el ? t : null));
    const source = versions.find((v) => v.id === n.note.versionId);
    if (!source || n.at === null) return;
    setTalk({ el, camera: Boolean(camera), guide: c.guide, rate: fps(source.rate), shift: n.at - Math.round(((n.note.frame ?? 0) / fps(source.rate)) * fps(version.rate)) });
  }, [versions, version]);
  const guided = useGuided(clock, talk);
  useEffect(() => {
    if (mainRef.current) mainRef.current.volume = talk ? 0.25 : 1;
  }, [talk]);
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id === "chat" || id.startsWith("t=")) {
      history.replaceState(history.state, "", location.pathname);
      if (id === "chat") return setTab("chat"), setPanel(true);
      return jump(Number(id.slice(2)) || 0);
    }
    const n = id && notes.find((x) => x.note.id === id);
    if (!n) return;
    history.replaceState(history.state, "", location.pathname);
    setTab("notes");
    setPanel(true);
    setActive(n.note.id);
    if (n.at !== null) clock.seek(n.at);
  });
  const activeNote = notes.find((n) => n.note.id === active);

  const base = other ?? versions.filter((v) => v.number < version.number).at(-1) ?? null;
  const [older, newer] = base && base.number > version.number ? [version, base] : [base, version];
  const before = older && timelines.get(older.id);
  const after = timelines.get(newer.id);
  const diff = useMemo(() => (before && after ? diffTimelines(before, after) : null), [before, after]);

  const map = useMemo(() => {
    const [a, b] = [timelines.get(version.id), other && timelines.get(other.id)];
    if (!a || !b || !byShot) return null;
    const m = frameMapper(conform(a, b.rate), b);
    return (f: number) => {
      const at = m(Math.round((f * fps(b.rate)) / fps(version.rate))).frame;
      return at === null ? null : Math.round((at * fps(other!.rate)) / fps(b.rate));
    };
  }, [timelines, version.id, other, byShot]);
  useFollower(clock, otherRef, other, map);

  const select = useCallback((n: PlacedNote) => {
    setActive(n.note.id);
    if (n.at !== null) {
      clock.pause();
      if (n.note.atMs !== null && !n.carried) clock.seekMs(n.note.atMs);
      else clock.seek(n.at);
    }
  }, [clock]);

  const step = useRef<(by: number) => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input:not([type=range]), textarea, audio, [role=menu], [role=dialog]")) return;
      if (el.matches("input[type=range]") && /^(Arrow|Home|End|Page)/.test(e.key)) return;
      const press = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click();
      const big = e.shiftKey ? 10 : 1;
      const actions: Record<string, () => void> = {
        " ": clock.toggle,
        k: clock.toggle,
        arrowleft: () => clock.step(-big),
        arrowright: () => clock.step(big),
        ",": () => clock.step(-1),
        ".": () => clock.step(1),
        j: () => clock.seek(clock.frame - Math.round((clock.rate.num / clock.rate.den) * 5)),
        l: () => clock.seek(clock.frame + Math.round((clock.rate.num / clock.rate.den) * 5)),
        home: () => clock.seek(0),
        end: () => clock.seek(clock.total - 1),
        c: () => writing.current(),
        i: () => setSpan((s) => ({ from: clock.ms, to: s.to !== null && s.to > clock.ms ? s.to : null })),
        o: () => setSpan((s) => (clock.ms > (s.from ?? 0) ? { from: s.from ?? 0, to: clock.ms } : s)),
        d: () => (reveal.current(), press("[data-draw]")),
        ...(!e.shiftKey && { p: () => (reveal.current(), press("[data-point]")) }),
        r: () => (reveal.current(), press("[data-film]")),
        v: () => (reveal.current(), press("[data-voice]")),
        m: () => press("[data-mute]"),
        f: () => press("[data-full]"),
        t: () => press("[data-lanes-toggle]"),
        ...(e.shiftKey && { n: () => step.current(1), p: () => step.current(-1) }),
      };
      const run = actions[e.key.toLowerCase()];
      if (!run || (e.key === " " && el.closest("button, a")?.matches(":focus-visible"))) return;
      e.preventDefault();
      setFollowId(null);
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clock]);

  const refresh = () => client.invalidateQueries({ queryKey: ["video"] });
  const act = (fn: () => Promise<unknown>, done?: string) =>
    fn().then(refresh).then(() => void (done && toast(done)), (e) => void toast.error(message(e)));
  const save = () => {
    const work = fetch(version.url).then((x) => (x.ok ? x.blob() : Promise.reject(new Error("It didn't download. Try again.")))).then((blob) => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${video.title} v${version.number}.${({ "video/mp4": "mp4", "application/octet-stream": "pdf", "application/pdf": "pdf", "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" } as Record<string, string>)[blob.type] ?? "mp4"}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    toast.promise(work, { loading: paged ? "Getting the file" : "Getting the video", success: "Saved to your downloads", error: message });
  };
  const mine = version.reviews.find((r) => r.person.id === me?.id)?.state ?? null;
  const review = (state: "approved" | "changes" | null) => {
    const set = (state: "approved" | "changes" | null) => call("PUT", `/versions/${version.id}/review`, { state }).then(refresh);
    return act(() => set(state).then(() => steps.did({ what: state === "approved" ? "approved" : state ? "asked for changes" : "cleared your review", redo: () => set(state), undo: () => set(mine) })));
  };
  const setStatus = (status: Status) => {
    const from = video.status;
    const set = (status: Status) => call("PATCH", `/videos/${video.id}`, { status }).then(refresh);
    void act(() => set(status).then(() => steps.did({ what: `marked it ${STATUS[status].name.toLowerCase()}`, redo: () => set(status), undo: () => set(from) })));
  };
  const setDue = (at: number | null) => {
    const from = video.dueAt;
    const set = (dueAt: number | null) => call("PATCH", `/videos/${video.id}`, { dueAt }).then(refresh);
    void act(() => set(at).then(() => steps.did({ what: at ? "set a due date" : "removed the due date", redo: () => set(at), undo: () => set(from) })));
  };
  const rename = (title: string) => {
    const from = video.title;
    const set = (title: string) => call("PATCH", `/videos/${video.id}`, { title }).then(refresh);
    return act(() => set(title).then(() => steps.did({ what: "renamed the video", redo: () => set(title), undo: () => set(from) })));
  };
  const erase = () => ask({
    title: "Delete video",
    about: <><span className="font-medium text-ink">{video.title}</span> and every version and comment move to Recently deleted. You can restore it for 30 days.</>,
    type: "delete",
    button: "Delete video",
    run: async () => {
      await call("DELETE", `/videos/${video.id}`);
      void client.invalidateQueries({ queryKey: ["project"] });
      await navigate({ to: "/p/$id", params: { id: video.project!.id }, search: {} });
      toast("Video deleted");
    },
  });
  const attachTimeline = (file: File) =>
    act(async () => {
      const { blob } = await readTimeline(file);
      const key = await upload("timeline", blob, file.name, { projectId: video.project!.id });
      await call("PUT", `/versions/${version.id}/timeline`, { key });
    });
  const switchTo = (id: string) => {
    if (id === latest.id) toast.dismiss("new-version");
    setVersionId(id);
    setActive(null);
    setDraft({ ...emptyDraft, strokes: readDraft(id)?.strokes ?? [], pin: readDraft(id)?.pin ?? null });
  };
  const lead = () => followId && setFollowId(null);
  const editor = canEdit(video.role);
  const team = canReview(video.role);
  useTogether(clock, video.id, version.id, following, switchTo);
  useBackfill(version, editor ? video.project?.id : undefined);
  const state = stateOf(version);
  const compare = useMemo<Comparison | null>(
    () => (tab === "changes" && diff && before && after && older ? { before: { version: { ...older, frames: Math.round((older.frames * fps(after.rate)) / fps(older.rate)) }, timeline: conform(before, after.rate) }, after: { version: newer, timeline: after }, diff } : null),
    [tab, diff, before, after, older, newer],
  );
  const setStems = (stems: Omit<Stem, "url">[]) => act(() => call("PUT", `/versions/${version.id}/stems`, { stems: stems.map(({ name, key, peaks }) => ({ name, key, peaks })) }));
  const splitter = useSplitter(version, video.project?.id, setStems);
  const addAudio = (files: File[]) => {
    const work = sendStems(files, video.project!.id).then((fresh) => setStems([...version.stems, ...fresh]));
    toast.promise(work, { loading: "Preparing audio", success: "Audio added", error: message });
  };

  const { data: around } = useQuery({ ...q.project(video.project?.id ?? ""), enabled: Boolean(video.project) });
  const others = useMemo(() => (around?.videos ?? []).filter((v) => v.folderId === (video.folder?.id ?? null)).sort((a, b) => b.createdAt - a.createdAt), [around, video.folder?.id]);
  const open = (id: string) => void navigate({ to: "/v/$id", params: { id } });
  const shared = many?.items ?? [];
  const beside = (by: number) => {
    const list = token ? shared : others;
    const next = list[list.findIndex((v) => v.id === video.id) + by];
    if (!next) return void (list.length > 1 && toast(by > 0 ? "That's the last one" : "That's the first one", { id: "beside", duration: 1500 }));
    if (token) void navigate({ to: "/s/$token", params: { token }, search: { v: next.id } });
    else open(next.id);
  };
  step.current = beside;
  reveal.current = () => flushSync(() => (setTab("notes"), setPanel(true)));
  const flip = () => setPanel(!panel);
  useKey("]", flip);
  useKey("mod+b", flip);
  const to = (t: typeof tab) => () => (setTab(t), setPanel(true));
  writing.current = () => {
    flushSync(to("notes"));
    input.current?.focus({ preventScroll: innerWidth >= 1024 });
  };
  useCommands([
    { label: "Write a comment", also: "comment feedback", keys: "C", icon: <MessageSquare size={15} />, run: () => writing.current() },
    ...(editor ? [
      { label: "Share this video", also: "client link send", icon: <Share size={15} />, run: () => setDialog("share") },
      { label: "Upload a new version", also: "add cut", icon: <Upload size={15} />, run: () => setDialog("upload") },
    ] : []),
    ...(team ? [
      { label: "Approve", also: "review done", icon: <Check size={15} className="text-added" />, run: () => void review("approved") },
      { label: "Request changes", also: "review", icon: <MessageSquare size={15} className="text-trimmed" />, run: () => void review("changes") },
      { label: "Open chat", also: "message talk", run: to("chat") },
    ] : []),
    ...((token ? shared : others).length > 1 ? [{ label: "Next video", keys: "⇧ N", run: () => beside(1) }, { label: "Previous video", keys: "⇧ P", run: () => beside(-1) }] : []),
    { label: "Transcript", also: "words speech captions", run: to("words") },
    { label: "What changed", also: "changes diff compare", run: to("changes") },
    { label: panel ? "Hide the side panel" : "Show the side panel", also: "collapse minimise expand", keys: "]", icon: <PanelRight size={15} />, run: flip },
    ...(editor ? statusItems(video.status, setStatus).map((x) => ({ label: `Mark as ${String(x.label).toLowerCase()}`, also: "status", icon: x.icon, run: x.onSelect })) : []),
    ...(editor ? [{ label: "Rename this video", icon: <Pencil size={15} />, run: () => setDialog("rename") }] : []),
    ...versions.filter((v) => v.id !== version.id).slice(-6).reverse().map((v) => ({ label: `Open v${v.number}`, also: `version ${v.message}`, run: () => switchTo(v.id) })),
  ]);

  return (
    <StepsContext value={steps}><JumpContext value={jump}>
    <div ref={root} style={marked(nextHue)} {...picture.drop} onDrop={(e) => {
      const cut = [...e.dataTransfer.files].find(paged ? isPdf : isVideo);
      if (!cut || !editor || !video.project) return picture.drop.onDrop(e);
      e.preventDefault();
      enqueue([cut], video.project.id, null, video.id);
      toast(`Uploading as v${latest.number + 1}`);
    }} onPointerDownCapture={(e) => (e.target as Element).closest("[data-timeline], video, [data-play]") && lead()} className="relative flex h-dvh flex-col overflow-clip bg-ground max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible">
      <header className="flex h-14 shrink-0 items-center gap-1.5 px-4 max-sm:gap-1 max-sm:px-3">
        {video.brand ? <img src={video.brand.logo} alt={video.brand.name} className="mr-3 max-h-7 max-w-[132px] object-contain object-left max-sm:max-w-[88px]" /> : <Link to={home} aria-label="Home" className="mr-3 max-sm:hidden"><Wordmark size={17} /></Link>}
        {video.project && (
          <>
            <Link to="/p/$id" params={{ id: video.project.id }} search={video.folder ? { at: video.folder.id } : {}} title={video.folder ? `${video.folder.name} in ${video.project.name}` : undefined} className="max-w-48 truncate text-soft hover:text-ink max-lg:hidden">{video.folder?.name ?? video.project.name}</Link>
            <ChevronRight size={14} className="shrink-0 text-faint max-lg:hidden" />
          </>
        )}
        {many && token && (() => {
          const i = many.items.findIndex((x) => x.id === video.id);
          const next = many.items[i + 1];
          return <><Link to="/s/$token" params={{ token }} search={{}} className="max-w-48 truncate text-soft hover:text-ink">{many.title}</Link><span className="tc whitespace-nowrap text-faint max-sm:hidden">{i + 1} of {many.items.length}</span>{next && <Link to="/s/$token" params={{ token }} search={{ v: next.id }} className={cx(buttonClass("ghost", "sm"), "max-sm:hidden")}>Next video</Link>}<ChevronRight size={14} className="shrink-0 text-faint" /></>;
        })()}
        <h1 className="flex max-w-[26vw] shrink-0 max-sm:min-w-8 max-sm:shrink text-[14px] tracking-normal">
          {others.length > 1 ? (
            <Menu
              align="start"
              trigger={<button type="button" aria-label={`${video.title}, go to another video`} className="-mx-2 flex h-[30px] min-w-0 items-center gap-1 rounded-full px-2 transition-colors hover:bg-fill-hover data-[popup-open]:bg-fill-hover"><span className="truncate">{video.title}</span><ChevronsUpDown size={13} className="shrink-0 text-faint" /></button>}
              items={others.slice(0, 60).map((v) => ({ label: v.title, icon: <StatusMark status={v.status} />, checked: v.id === video.id, onSelect: () => v.id !== video.id && open(v.id) }))}
            />
          ) : <span className="truncate">{video.title}</span>}
        </h1>
        <Menu
          align="start"
          trigger={<button type="button" aria-label={`Version ${version.number}, change version`} className={cx(buttonClass("ghost", "sm"), "ml-1 !px-2.5")}><span className="tc">v{version.number}</span><ChevronDown size={14} className="text-soft" /></button>}
          items={[
            ...[...versions].reverse().map((v) => ({ label: <><span className="tc">v{v.number}</span>{v.message && <span className="ml-2.5 text-soft">{v.message}</span>}</>, hint: ago(v.createdAt), checked: v.id === version.id, onSelect: () => switchTo(v.id) })),
            ...(versions.length > 1 ? (["line", ...versions.filter((v) => v.id !== version.id).slice(-4).reverse().map((v) => ({ label: `Compare with v${v.number}`, icon: <Columns2 size={14} />, onSelect: () => setCompareId(v.id) }))] as const) : []),
            ...(editor ? (["line", { label: "Upload a new version", icon: <Upload size={14} />, onSelect: () => setDialog("upload") }] as const) : []),
          ]}
        />
        <div className="max-md:hidden">{video.role !== "guest" && video.role !== "viewer" ? <span className="flex items-center"><StatusPick status={video.status} onSet={editor ? setStatus : undefined} />{video.dueAt && <DueTag at={video.dueAt} done={video.status === "approved"} onClick={editor ? () => setDialog("due") : undefined} className="max-xl:hidden" />}</span> : <StateLabel state={state} />}</div>
        {version.id !== latest.id && <button type="button" onClick={() => switchTo(latest.id)} className="ml-1 whitespace-nowrap text-soft underline-offset-4 hover:text-ink hover:underline max-sm:hidden">Go to latest</button>}
        <div className="flex-1" />
        {status === "offline" && <span role="status" className="arrive mr-2 text-trimmed">Reconnecting</span>}
        {peers.length > 0 && (
          <div className="mr-3">
            <Faces
              peers={peers}
              following={followId}
              tip={(p) => (p.id === followId ? `Stop following ${p.name}` : p.video === video.id ? `Follow ${p.name}` : `${p.name} is in another video`)}
              onPick={(p) => setFollowId(p.id === followId || p.video !== video.id ? null : p.id)}
            />
          </div>
        )}
        {other && <Button size="sm" onClick={() => setCompareId(null)}><X size={14} /> Stop comparing</Button>}
        <NoticeBell />
        {editor && <Button size="sm" className="ml-1.5 max-md:!hidden" onClick={() => setDialog("share")}>Share</Button>}
        {!editor && video.canDownload && token && <IconButton label="Download this version" onClick={() => void save()}><Download size={15} /></IconButton>}
        {canReview(video.role) && (
          <Menu
            trigger={<button type="button" className={cx(buttonClass("primary", "sm"), "mr-1")}>Review <ChevronDown size={14} /></button>}
            items={[
              { label: "Approve", icon: <Check size={15} className="text-added" />, onSelect: () => void review("approved") },
              { label: "Request changes", icon: <MessageSquare size={14} className="text-trimmed" />, onSelect: () => void review("changes") },
              ...(version.reviews.length ? (["line", ...version.reviews.map((r) => ({ label: `${r.person.name}: ${r.state === "approved" ? "approved" : "wants changes"}`, disabled: true, onSelect: () => {} })), { label: "Clear my review", onSelect: () => void review(null) }] as const) : []),
            ]}
          />
        )}
        {editor && (
          <Menu
            trigger={<button type="button" aria-label="Video options" className={flat}><Ellipsis size={16} /></button>}
            items={[
              { label: "Undo", hint: "⌘Z", icon: <Undo2 size={14} />, disabled: !steps.canUndo, onSelect: undo },
              { label: "Redo", hint: "⇧⌘Z", icon: <Redo2 size={14} />, disabled: !steps.canRedo, onSelect: redo },
              "line",
              ...(version.id !== latest.id ? [{ label: `Restore v${version.number} as v${latest.number + 1}`, icon: <RotateCcw size={14} />, onSelect: () => void act(async () => { const { id } = await call<{ id: string }>("POST", `/versions/${version.id}/restore`); await refresh(); switchTo(id); }) }] : []),
              ...(innerWidth < 768 ? [{ label: "Share", icon: <Share size={14} />, onSelect: () => setDialog("share") }] : []),
              { label: "Upload a new version", icon: <Upload size={14} />, onSelect: () => setDialog("upload") },
              { label: "Download this version", icon: <Download size={14} />, onSelect: () => void save() },
              ...(versions.length > 1 ? [{ label: `Make v${version.number} its own video`, icon: <Split size={14} />, onSelect: () => void act(async () => { const { id } = await call<{ id: string }>("POST", `/versions/${version.id}/split`); toast(`v${version.number} is its own video now`, { action: { label: "Open it", onClick: () => void navigate({ to: "/v/$id", params: { id } }) } }); setVersionId(versions.find((v) => v.id !== version.id)!.id); }) }] : []),
              { label: "Rename", icon: <Pencil size={14} />, onSelect: () => setDialog("rename") },
              { label: video.dueAt ? "Change due date" : "Set due date", icon: <CalendarDays size={14} />, onSelect: () => setDialog("due") },
              { label: "Keyboard shortcuts", hint: "?", icon: <Keyboard size={14} />, onSelect: () => showCentre("keys") },
              { label: "Delete video", icon: <Trash2 size={14} />, danger: true, onSelect: erase },
            ]}
          />
        )}
        <span data-pane-toggle className="max-lg:hidden"><IconButton label={panel ? "Hide side panel" : "Show side panel"} keys="]" aria-expanded={panel} onClick={flip}><PanelRight size={16} /></IconButton></span>
      </header>

      <div className="flex min-h-0 flex-1 max-lg:contents">
        <main className="flex min-w-0 flex-1 flex-col max-lg:order-1 max-lg:flex-none">
          <div ref={stage} className="relative flex min-h-0 flex-1 gap-1 px-4 max-lg:px-0 max-lg:h-[min(62dvh,calc(100vw*var(--shape)))] max-lg:flex-none" style={{ "--shape": other ? 0.5 * Math.max(size.h / size.w, other.height / other.width) : size.h / size.w } as CSSProperties}>
            {zoom !== 1 && <Menu
              trigger={<button type="button" aria-label="Picture size" className="tc ctl arrive absolute right-4 top-0 z-20 h-[28px] rounded-full !bg-black/65 px-2.5 text-[12px] font-medium max-lg:right-2 max-lg:top-2">{zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}</button>}
              items={[0.5, 0.75, 1, 1.5, 2, 4].map((z) => ({ label: z === 1 ? "Fit" : `${z * 100}%`, checked: Math.abs(z - zoom) < 0.01, onSelect: () => setZoom(z) }))}
            />}
            {other && <Picture zoom={zoom} page={other.pages?.[Math.min(pageNo, other.pages.length - 1)]} version={other} videoRef={otherRef} label={`v${other.number}`} muted side="justify-items-end" />}
            <Picture zoom={zoom} page={page} onSpot={video.canComment && !draft.drawing && (draft.pointing || paged) ? spot : undefined} version={version} videoRef={mainRef} clock={clock} main frameRef={frame} name={`video-${video.id}`} side={other ? "justify-items-start" : undefined} label={other ? `v${version.number}` : undefined}>
              <LiveInk version={version.id} w={size.w} h={size.h} />
              {guided.length > 0 && <Drawing strokes={guided} w={size.w} h={size.h} />}
              {!draft.drawing && !draft.strokes.length && !talk && <Marks clock={clock} notes={notes} active={active ?? live} resolved={showsResolved} w={size.w} h={size.h} onPick={select} />}
              {talk?.camera && <Speaker from={talk.el} />}
              {video.watermark && <span className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden [container-type:inline-size]" aria-hidden data-watermark><span className="-rotate-[24deg] whitespace-nowrap text-[clamp(14px,8cqw,56px)] font-semibold text-white/25 [text-shadow:0_1px_6px_rgb(0_0_0/0.5)]">{video.watermark}</span></span>}
              {(draft.drawing || draft.strokes.length > 0) && (
                <Drawing strokes={draft.strokes} w={size.w} h={size.h} tool={draft.tool} color={draft.color} onLive={shareStroke} onAdd={draft.drawing ? (s) => (inkBack.current = [], hold(), setDraft((d) => ({ ...d, strokes: [...d.strokes, s].slice(-40) }))) : undefined} />
              )}
              {draft.pin && <Pin fresh at={draft.pin} name={me?.name ?? localStorage.getItem("guest-name") ?? "You"} image={me?.image} label="Where your comment points" />}
            </Picture>
          </div>
          {other && timelines.has(other.id) && timelines.has(version.id) && (
            <div className="mx-auto pt-2"><Segmented label="Line up by" value={byShot ? "shot" : "time"} onChange={(v) => setByShot(v === "shot")} options={[{ value: "shot", label: "Same shot" }, { value: "time", label: "Same time" }]} /></div>
          )}
          <div className="h-3 shrink-0" />
        </main>

        <Pane name="notes" label="the side panel" side="right" open={panel} onOpen={setPanel} width={384} min={364} max={() => Math.min(720, innerWidth - 480)} small="flow" peek className="pb-2 pr-2 max-lg:p-0">
          <aside className="card flex min-h-0 flex-1 flex-col overflow-hidden pt-2 max-lg:overflow-visible max-lg:bg-transparent" aria-label="Comments and changes">
            <div className={cx("[container-type:inline-size] px-4 pb-2 max-lg:pt-4", video.role === "guest" && "hidden")}>
              <Tabs line label="Side panel" value={tab} onChange={setTab} options={[{ value: "notes", label: "Comments" }, ...(team ? [{ value: "chat" as const, label: "Chat", mark: chat.unread }] : []), ...(paged ? [] : [{ value: "words" as const, label: "Transcript" }, { value: "changes" as const, label: "Changes" }]), ...(team ? [{ value: "history" as const, label: "History" }] : [])]} />
            </div>
            <div className={cx("min-h-0 flex-1", tab !== "chat" && tab !== "words" && "overflow-y-auto", video.role === "guest" && "pt-3")}>
              {opened && <div className={cx("swap h-full [--mark:var(--color-wax)]", tab !== "chat" && "hidden")}><ChatPanel shown={tab === "chat" && panel} chat={chat} here={paged ? null : { id: video.id, title: video.title, ms: () => clock.ms }} onJump={goTo} grab={() => screenshot(mainRef.current)} /></div>}
              <div key={tab} className={cx("swap", tab === "words" && "h-full", tab === "chat" && "hidden")}>
              {tab === "chat" ? null : tab === "words" ? (
                <TranscriptPanel key={version.id} version={version} clock={clock} token={token} canMake={team} />
              ) : tab === "history" ? (
                <div className="px-4 pt-3">
                  <History
                    of="videos"
                    id={video.id}
                    onOpen={(e) => {
                      const n = notes.find((x) => x.note.id === e.detail.note);
                      if (n) {
                        setTab("notes");
                        return select(n);
                      }
                      const v = versions.find((x) => x.number === e.detail.number);
                      if (v) switchTo(v.id);
                    }}
                  />
                </div>
              ) : tab === "notes" ? (
                <NotesPanel onTalk={onTalk} me={me?.id} video={video} version={version} notes={notes} active={active} live={live} filter={filter} setFilter={setFilter} onSelect={select} token={token} />
              ) : (
                <div className="pb-6">
                  {version.message && <p className="mx-4 mb-4 text-[16px] leading-snug">{version.message}</p>}
                  {diff ? (
                    <>
                      <div className="px-4 pb-3"><DiffSummary diff={diff} rate={newer.rate} /></div>
                      <div className="px-1.5"><ChangeList diff={diff} rate={newer.rate} onSelect={newer.id === version.id ? clock.seek : undefined} /></div>
                    </>
                  ) : !base ? (
                    <Empty title="This is the first version">Upload another to see what changed between them.</Empty>
                  ) : (
                    <Empty title="No timeline to compare" action={editor && !timelines.has(version.id) ? <Button onClick={() => timelineInput.current?.click()}>Add timeline for v{version.number}</Button> : undefined}>
                      {`Both v${older!.number} and v${newer.number} need a timeline file. Export OTIO or Final Cut Pro 7 XML from your editor.`}
                    </Empty>
                  )}
                </div>
              )}
              </div>
            </div>
            {video.canComment && (
              <div className={cx("shrink-0 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:bg-ground", tab !== "notes" && "hidden")}><Composer pages={version.pages?.length ?? null} people={video.people.filter((p) => p.id !== me?.id)} key={version.id} clock={clock} videoId={video.id} versionId={version.id} token={token} guest={video.role === "guest"} draft={draft} setDraft={setDraft} inputRef={input} span={span} setSpan={setSpan} picture={picture} video={mainRef} frameRef={frame} onSent={async (id) => { await refresh(); setTab("notes"); setActive(id); }} /></div>
            )}
          </aside>
        </Pane>
      </div>

      {paged ? <PageBar clock={clock} version={version} notes={notes} zoom={zoom} setZoom={setZoom} root={root} /> : <Desk
        zoom={zoom}
        setZoom={setZoom}
        clock={clock}
        video={mainRef}
        version={version}
        notes={notes}
        active={active ?? live}
        onNote={(n) => {
          setTab("notes");
          setPanel(true);
          select(n);
        }}
        root={root}
        compare={compare}
        audio={
          editor
            ? {
                job: splitter.job,
                cancel: splitter.cancel,
                split: splitter.start,
                add: version.stems.length < 12 ? () => stemInput.current?.click() : undefined,
                download: () => toast.promise(saveSound(version.url, `${video.title} v${version.number}`), { loading: "Getting the sound", success: "Saved to your downloads", error: message }),
                remove: (key) => ask({ title: "Remove audio track", about: <><span className="font-medium text-ink">{version.stems.find((x) => x.key === key)?.name}</span> is removed from this version for everyone.</>, type: "delete", forever: `Removing ${version.stems.find((x) => x.key === key)?.name} can't be undone. You'd have to upload it again.`, button: "Remove track", run: () => setStems(version.stems.filter((x) => x.key !== key)) }),
                restore: () => ask({ title: "Go back to the original sound", about: `All ${plural(version.stems.length, "separate track")} are removed from this version.`, type: "delete", forever: "Removing these tracks can't be undone. You'd have to split or upload them again.", button: "Remove tracks", run: () => setStems([]) }),
              }
            : undefined
        }
      />}

      <Cursors root={root} picture={frame} version={version.id} />
      {following && (
        <div className="pointer-events-none fixed inset-0 z-40" style={{ boxShadow: `inset 0 0 0 3px ${colorOf(following)}` }}>
          <button type="button" onClick={() => setFollowId(null)} className="arrive pointer-events-auto absolute left-1/2 top-0 h-7 -translate-x-1/2 rounded-b-clip px-3 text-[14px] font-medium text-ground" style={{ background: colorOf(following) }}>Following {following.name.split(" ")[0]}. Stop</button>
        </div>
      )}

      <input ref={stemInput} type="file" multiple hidden accept={STEM_ACCEPT} onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ""; if (list.length) addAudio(list.slice(0, 12 - version.stems.length)); }} />
      <input ref={timelineInput} type="file" hidden accept={TIMELINE_ACCEPT} onChange={(e) => { const f = e.target.files?.[0]; if (f) void attachTimeline(f); e.target.value = ""; }} />
      {editor && video.project && (
        <>
          <UploadDialog open={dialog === "upload"} onClose={() => setDialog(null)} projectId={video.project.id} video={{ id: video.id, title: video.title, next: latest.number + 1, still: paged }} onDone={async () => { await refresh(); const fresh = queryClient.getQueryData<VideoDetail>(["video", video.id]); if (fresh) switchTo(fresh.versions.at(-1)!.id); }} />
          <ShareDialog open={dialog === "share"} onClose={() => setDialog(null)} projectId={video.project.id} videos={[{ id: video.id, title: video.title }]} />
          <DueDialog open={dialog === "due"} at={video.dueAt} title={video.title} onClose={() => setDialog(null)} onSet={setDue} />
          <Dialog open={dialog === "rename"} onOpenChange={() => setDialog(null)} title="Rename video" size="ask">
            <form onSubmit={(e) => { e.preventDefault(); const title = String(new FormData(e.currentTarget).get("title")); setDialog(null); void rename(title); }}>
              <Field bare label="Title" name="title" defaultValue={video.title} maxLength={80} required autoFocus />
              <Foot onCancel={() => setDialog(null)}><Button type="submit" variant="primary">Save</Button></Foot>
            </form>
          </Dialog>
        </>
      )}
    </div>
    </JumpContext></StepsContext>
  );
}
