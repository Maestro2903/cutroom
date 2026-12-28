import { marked } from "@/lib/marks";
import { AudioLines, ChevronDown, Download, Ellipsis, Maximize, Pause, Play, Plus, RotateCcw, Split, Volume2, VolumeX, X } from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { STRIP_CELLS, type Version, type VideoDetail } from "@shared/api";
import { queryClient } from "@/lib/api";
import { frameTicks, MS, onFrame, stamp, TICKS } from "@shared/ticks";
import { timecode } from "@shared/timecode";
import type { Change, Clip, Diff, Timeline } from "@shared/timeline";
import { usePlaying, type FrameClock } from "@/lib/clock";
import { useRoom } from "@/lib/room";
import { Avatar, changeStyle, cx, flat, IconButton, Menu, Slider, type Item } from "@/ui";
import { DotMark } from "@/ui/dots";
import { useOpen } from "@/ui/pane";
import { Divider, useSize } from "@/ui/size";
import type { SplitMode } from "@/split";
import { Contents, Ruler, Scrollbar, ZoomBar } from "@/timeline/draw";
import type { Library, Media } from "@/timeline/library";
import { CLOSEST, useUnit, useViewport, useWheel, Viewport, type Unit } from "@/timeline/view";
import { FilmLane, useWidth } from "@/ui/film";
import { Wave } from "@/ui/wave";
import type { PlacedNote } from "./notes";
import { PeerHeads } from "./presence";
import { useMixer } from "./stems";


function Readout({ clock, now, unit, setUnit }: { clock: FrameClock; now: () => number; unit: Unit; setUnit: (u: Unit) => void }) {
  const el = useRef<HTMLSpanElement>(null);
  const say = (t: number) => (unit === "ms" ? stamp(t, clock.rate, "ms") : timecode(Math.floor(t / frameTicks(clock.rate) + 1e-6), clock.rate));
  useEffect(() => {
    let raf = 0;
    const show = () => {
      if (el.current) el.current.textContent = say(now());
      cancelAnimationFrame(raf);
      if (clock.playing) raf = requestAnimationFrame(show);
    };
    show();
    const stop = clock.subscribe(show);
    return () => (stop(), cancelAnimationFrame(raf));
  }, [clock, unit, now]);
  return (
    <button type="button" aria-label={unit === "ms" ? "Show frames" : "Show milliseconds"} title={unit === "ms" ? "Click to show frames" : "Click to show milliseconds"} onClick={() => setUnit(unit === "ms" ? "frames" : "ms")} className="tc whitespace-nowrap rounded-full px-1.5 py-1.5 text-[14px] font-medium leading-none">
      <span ref={el} data-time />
      <span className="ml-2 text-[14px] font-normal text-faint max-sm:hidden">{say(clock.total * frameTicks(clock.rate))}</span>
    </button>
  );
}

function mediaOf(v: Version): Record<string, Media> {
  const duration = Math.round(v.frames * frameTicks(v.rate));
  const add = (id: string, key: string, kind: Media["kind"]): Media => ({ id, key, kind, duration, width: v.width, height: v.height });
  return Object.fromEntries([add("main", "video", "video"), ...v.stems.map((s) => add(s.key, s.key, "audio"))].map((m) => [m.id, m]));
}

export interface Comparison {
  before: { version: Pick<Version, "number" | "strip" | "frames" | "width" | "height">; timeline: Timeline };
  after: { version: Pick<Version, "number" | "strip" | "frames" | "width" | "height">; timeline: Timeline };
  diff: Diff;
}

const main = (t: Timeline) => t.tracks.find((x) => x.kind === "video") ?? t.tracks[0]!;

function Extras({ timeline, marks, span }: { timeline: Timeline; marks: Map<string, Change>; span: number }) {
  const tracks = timeline.tracks.filter((t) => t !== main(timeline)).slice(0, 4);
  return tracks.map((t) => (
    <div key={t.kind + t.index} className="relative my-[2px] h-1.5">
      {t.clips.map((c) => {
        const mark = marks.get(c.id);
        return <div key={c.id} title={c.name} className="absolute inset-y-0 rounded-[6px]" style={{ left: `${(c.start / span) * 100}%`, width: `calc(${((c.end - c.start) / span) * 100}% - 1px)`, background: mark ? changeStyle[mark.type].color : "rgb(255 255 255 / 0.16)" }} />;
      })}
    </div>
  ));
}

export const CompareLanes = memo(function CompareLanes({ before, after, diff, span, width, tall, height }: Comparison & { span: number; width: number; tall?: boolean; height?: number }) {
  const { left, right, ribbons } = useMemo(() => {
    const left = new Map<string, Change>();
    const right = new Map<string, Change>();
    const ribbons: { a: Clip; b: Clip; color: string }[] = [];
    const lead = new Set(main(before.timeline).clips.map((c) => c.id));
    const lands = new Set(main(after.timeline).clips.map((c) => c.id));
    for (const c of diff.changes) {
      if (c.before) left.set(c.before.id, c);
      if (c.after) right.set(c.after.id, c);
      if (c.before && c.after && lead.has(c.before.id) && lands.has(c.after.id)) ribbons.push({ a: c.before, b: c.after, color: changeStyle[c.type].color });
    }
    return { left, right, ribbons };
  }, [before, after, diff]);
  const x = (f: number) => (f / span) * 1000;
  const h = height ?? (tall ? 72 : 46);
  const lane = (side: Comparison["before"]) => ({ strip: side.version.strip, aspect: side.version.width / side.version.height, frames: side.version.frames, clips: main(side.timeline).clips, span, width });
  return (
    <>
      <Extras timeline={before.timeline} marks={left} span={span} />
      <FilmLane {...lane(before)} marks={left} height={h} />
      <svg viewBox="0 0 1000 24" preserveAspectRatio="none" className="block h-7 w-full" aria-hidden>
        {ribbons.map(({ a, b, color }, i) => (
          <path key={i} fill={color} opacity={0.3} d={`M${x(a.start)},0 C${x(a.start)},12 ${x(b.start)},12 ${x(b.start)},24 L${x(b.end)},24 C${x(b.end)},12 ${x(a.end)},12 ${x(a.end)},0Z`} />
        ))}
      </svg>
      <FilmLane {...lane(after)} marks={right} height={h} />
      <Extras timeline={after.timeline} marks={right} span={span} />
    </>
  );
});

const extra = (t: Timeline) => Math.min(4, t.tracks.length - 1) * 10;

function Label({ height, gap, low, children }: { height: number; gap?: boolean; low?: boolean; children: ReactNode }) {
  return <div className={cx("group/lane flex gap-1 pl-4 pr-2 text-[14px] sm:pr-3 text-soft", low ? "items-end pb-3.5" : "items-center", gap && "mt-[3px]")} style={{ height }}>{children}</div>;
}
function LaneButton({ on, solo, label, onClick, className, children }: { className?: string; on: boolean; solo?: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={cx("grid size-[21px] shrink-0 place-items-center rounded-full text-[11px] font-semibold", on ? (solo ? "bg-added text-ground" : "bg-white/20 text-ink") : "text-faint hover:bg-fill-hover hover:text-ink", className)}>{children}</button>
  );
}

export interface AudioTools {
  job: { step: string; p: number } | null;
  cancel: () => void;
  split: (mode: SplitMode) => void;
  add?: () => void;
  download: () => void;
  remove: (key: string) => void;
  restore: () => void;
}

export function Desk({ clock, video, version, notes, active, onNote, root, zoom, setZoom, compare, audio }: {
  clock: FrameClock;
  video: RefObject<HTMLVideoElement | null>;
  version: Version;
  notes: PlacedNote[];
  active: string | null;
  onNote: (n: PlacedNote) => void;
  root: RefObject<HTMLElement | null>;
  zoom: number;
  setZoom: (z: number) => void;
  compare: Comparison | null;
  audio?: AudioTools;
}) {
  const playing = usePlaying(clock);
  const room = useRoom();
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const width = useWidth(area);
  const [unit, setUnit] = useUnit();
  const [view] = useState(() => new Viewport(0, 1));
  const stampNo = useViewport(view);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useOpen("timeline");
  const [tall, setTall, resetTall] = useSize("lanes", 1, 0.6, () => 4);
  const pic = Math.round(60 * tall);
  const snd = Math.round(34 * tall);
  const lead = Math.round(46 * tall);
  const F = frameTicks(clock.rate);
  const span = compare ? Math.max(version.frames, compare.before.timeline.duration, compare.after.timeline.duration) : version.frames;

  const mixer = useMixer(clock, version.stems, muted, speed);
  const separate = version.stems.length > 0;

  useEffect(() => {
    if (!video.current) return;
    video.current.playbackRate = speed;
    video.current.muted = muted || separate;
  }, [speed, muted, separate, clock, video]);

  view.closest = compare ? Math.min(CLOSEST, 60_000 / (span * F)) : CLOSEST;
  useLayoutEffect(() => view.resize(width, span * F), [view, width, span, F]);
  const at = (f: number) => view.x(f * F);

  const now = useCallback(() => (clock.playing && video.current ? Math.min(span * F, video.current.currentTime * TICKS) : clock.ticks), [clock, video, span, F]);
  const go = clock.seekTicks;

  useEffect(() => {
    let raf = 0;
    const paint = () => {
      const t = now();
      if (clock.playing) view.reveal(t, true);
      const x = view.x(t);
      if (line.current) {
        line.current.style.transform = `translateX(${x}px)`;
        line.current.style.opacity = x < -8 || x > view.width + 8 ? "0" : "1";
      }
      area.current?.setAttribute("aria-valuenow", String(clock.frame));
      area.current?.setAttribute("aria-valuetext", stamp(t, clock.rate, "ms"));
      cancelAnimationFrame(raf);
      if (clock.playing) raf = requestAnimationFrame(paint);
    };
    const onClock = () => {
      paint();
      if (!clock.playing) view.reveal(now());
    };
    paint();
    const stops = [clock.subscribe(onClock), view.subscribe(paint)];
    return () => (stops.forEach((s) => s()), cancelAnimationFrame(raf));
  }, [clock, view, now]);
  useWheel(view, box, area, now);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || (e.target as Element).closest("input, textarea, [role=menu], [role=dialog]")) return;
      const arrow = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const by = arrow && e.altKey ? () => (clock.pause(), go(now() + arrow * MS * (e.shiftKey ? 10 : 1))) : null;
      const zoom = !e.altKey && ({ "+": 1.6, "=": 1.6, "-": 1 / 1.6 } as Record<string, number>)[e.key];
      if (by) by();
      else if (zoom) view.zoom(zoom, view.x(now()));
      else if (e.key === "\\") view.fit();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const [library, setLibrary] = useState<{ id: string; lib: Library } | null>(null);
  const [near, setNear] = useState(false);
  const close = view.zoomed && !compare;
  const parts = useMemo(() => mediaOf(version), [version.id, version.stems.map((s) => s.key).join()]);
  useEffect(() => {
    if (!close && !near) return;
    let left = false;
    void import("@/timeline/library").then(({ Library }) => {
      if (left) return;
      const links = (v: Version) => ({ video: v.url, ...Object.fromEntries(v.stems.map((s) => [s.key, s.url])) });
      const lib = new Library(links(version), async () => {
        await queryClient.refetchQueries({ queryKey: ["video"] });
        const fresh = queryClient.getQueriesData<VideoDetail>({ queryKey: ["video"] }).flatMap(([, d]) => d?.versions ?? []).find((v) => v.id === version.id);
        return fresh ? links(fresh) : {};
      });
      lib.add(parts);
      void lib.hint("main", version.strip, STRIP_CELLS, version.peaks).catch(() => {});
      for (const s of version.stems) void lib.hint(s.key, null, 0, s.peaks);
      setLibrary({ id: version.id, lib });
    });
    return () => void (left = true);
  }, [close || near, parts]);
  const detail = close && library?.id === version.id ? library.lib : null;
  const lane = (id: string, audio: boolean, height: number, dim = false) => <div className="relative overflow-hidden rounded-[6px] bg-fill" style={{ height }}>{detail && parts[id] && <div className="absolute inset-y-0" style={{ left: view.x(0) }}><Contents media={parts[id]} audio={audio} rate={clock.rate} view={view} library={detail} height={height} dim={dim} /></div>}</div>;

  const scrub = (e: React.PointerEvent) => {
    if (e.button) return;
    clock.pause();
    const r = area.current!.getBoundingClientRect();
    const to = (x: number) => {
      const t = Math.max(0, view.t(x - r.left));
      go(F * view.scale > 24 ? Math.round(t / MS) * MS : onFrame(t - F / 2, clock.rate));
    };
    to(e.clientX);
    const drag = (m: PointerEvent) => {
      if (m.clientX > r.right - 20) view.pan((m.clientX - r.right + 20) * 0.4);
      else if (m.clientX < r.left + 20) view.pan((m.clientX - r.left - 20) * 0.4);
      to(m.clientX);
    };
    const up = () => (removeEventListener("pointermove", drag), removeEventListener("pointerup", up), removeEventListener("pointercancel", up));
    addEventListener("pointermove", drag);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };
  const xOf = (n: PlacedNote) => (n.note.atMs !== null && !n.carried ? view.x(n.note.atMs * MS) : at(n.at!));
  const endOf = (n: PlacedNote) => (n.note.endMs !== null && !n.carried ? view.x(n.note.endMs * MS) : n.end !== null ? at(n.end) : null);
  const pins = notes.filter((n) => n.at !== null && (endOf(n) ?? xOf(n)) > -30 && xOf(n) < width + 30);
  const audioItems: (Item | "line")[] = audio
    ? [
        ...(!separate && version.peaks?.length
          ? ([
              { label: "Split voice from everything else", icon: <Split size={15} />, disabled: Boolean(audio.job), onSelect: () => audio.split("two") },
              { label: "Split into voice, drums, bass and the rest", icon: <Split size={15} />, disabled: Boolean(audio.job), onSelect: () => audio.split("four") },
            ] as const)
          : []),
        ...(audio.add ? [{ label: "Add audio files", icon: <Plus size={15} />, onSelect: audio.add }] : []),
        ...(version.peaks?.length ? [{ label: "Download the sound", icon: <Download size={15} />, onSelect: audio.download }] : []),
        ...(separate ? [{ label: "Remove tracks, play the original sound", icon: <RotateCcw size={15} />, onSelect: audio.restore }] : []),
      ]
    : [];

  return (
    <section
      aria-label="Timeline"
      onClick={(e) => {
        const button = (e.target as Element).closest("button");
        if (e.detail > 0 && button && !button.hasAttribute("aria-haspopup")) button.blur();
      }}
      className={cx("card relative mx-2 mb-2 shrink-0 pt-3 max-lg:mx-0 max-lg:mb-0 transition-[padding] duration-300 max-lg:order-2", open ? "pb-4" : "pb-1")}>
      {open && <Divider label="Height of the timeline" axis="y" size={tall} scale={-1 / (compare ? 92 : 60 + 37 * Math.max(1, version.stems.length))} onSize={setTall} onReset={resetTall} className="-top-1.5 max-lg:hidden" />}
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2 max-sm:px-3">
        <button type="button" aria-label={playing ? "Pause" : "Play"} title="Space" data-play onClick={clock.toggle} className="mr-1 grid size-[34px] shrink-0 place-items-center rounded-full ctl !text-ink">
          {playing ? <Pause size={17} fill="currentColor" strokeWidth={0} /> : <Play size={17} fill="currentColor" strokeWidth={0} />}
        </button>
        <Readout clock={clock} now={now} unit={unit} setUnit={setUnit} />
        <div className="flex-1" />
        <div className="max-sm:order-last max-sm:flex max-sm:w-full max-sm:justify-end"><span className={cx("transition-opacity duration-200", !open && "pointer-events-none invisible opacity-0 max-sm:hidden")}><ZoomBar view={view} head={now} stamp={stampNo} /></span></div>
        <span className="w-4 max-sm:hidden" />
        <div className="flex items-center">
          <Menu
            trigger={<button type="button" aria-label="Playback speed" className="tc h-[30px] rounded-full px-2.5 text-soft transition-colors hover:bg-fill-hover hover:text-ink data-[popup-open]:bg-fill-hover data-[popup-open]:text-ink">{speed}×</button>}
            items={[0.25, 0.5, 1, 1.5, 2].map((s) => ({ label: `${s}×`, checked: s === speed, onSelect: () => setSpeed(s) }))}
          />
          <IconButton label={muted ? "Unmute" : "Mute"} keys="M" data-mute onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</IconButton>
          <IconButton label="Full screen" keys="F" data-full onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void root.current?.requestFullscreen?.())}><Maximize size={15} /></IconButton>
          <Menu
            trigger={<button type="button" aria-label="View options" className={flat}><Ellipsis size={16} /></button>}
            items={[
              ...[0.5, 1, 2, 4].map((z) => ({ label: z === 1 ? "Fit the picture" : `Picture at ${z * 100}%`, checked: Math.abs(z - zoom) < 0.01, onSelect: () => setZoom(z) })),
              "line",
              { label: "Milliseconds", checked: unit === "ms", onSelect: () => setUnit("ms") },
              { label: "Frames", checked: unit === "frames", onSelect: () => setUnit("frames") },
              ...(audioItems.length ? (["line", ...audioItems] as const) : []),
            ]}
          />
          <IconButton label={open ? "Hide timeline" : "Show timeline"} keys="T" data-lanes-toggle aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={17} className={cx("transition-transform duration-300", !open && "rotate-180")} /></IconButton>
        </div>
      </div>

      {!open && <Slim clock={clock} />}
      <div data-lanes-box className={cx("grid transition-[grid-template-rows,visibility] duration-300 ease-out", open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}><div className="min-h-0 min-w-0 overflow-hidden">
      <div ref={box} onPointerEnter={() => setNear(true)} className="grid max-h-[62dvh] overflow-y-auto overflow-x-hidden grid-cols-[92px_minmax(0,1fr)] pr-4 sm:grid-cols-[196px_minmax(0,1fr)]">
        <div className="pt-[62px]">
          {compare ? (
            <>
              <Label height={extra(compare.before.timeline) + lead} low><span className="tc">v{compare.before.version.number}</span></Label>
              <div className="h-7" />
              <Label height={lead + extra(compare.after.timeline)}><span className="tc">v{compare.after.version.number}</span></Label>
            </>
          ) : (
            <Label height={pic}>Picture</Label>
          )}
          {!separate && Boolean(version.peaks?.length) && (
            <Label height={snd} gap>
              {audio?.job ? (
                <>
                  <span className="min-w-0 flex-1 truncate text-ink" role="status">{audio.job.step === "Splitting" ? "Splitting" : "Loading"} <span className="tc">{Math.round(audio.job.p * 100)}%</span></span>
                  <button type="button" aria-label="Stop splitting" onClick={audio.cancel} className="grid size-5 place-items-center rounded-[6px] text-soft hover:bg-fill-hover hover:text-ink"><X size={13} /></button>
                </>
              ) : (
                <>
                  <span className="flex-1">Sound</span>
                  {audioItems.length > 0 && <Menu trigger={<button type="button" aria-label="Audio" title="Split or add audio" className={cx(flat, "!size-7")}><AudioLines size={15} /></button>} items={audioItems} />}
                </>
              )}
            </Label>
          )}
          {version.stems.map((s) => (
            <Label key={s.key} height={snd} gap>
              <span className="min-w-0 flex-1 truncate" title={s.name}>{s.name}</span>
              <Slider label={`Volume of ${s.name}`} className="w-11 shrink-0 max-sm:hidden" min={0} max={1} step={0.01} reset={1} value={mixer.level(s.key)} onChange={(v) => mixer.setLevel(s.key, v)} />
              <LaneButton on={mixer.muted.has(s.key)} label={`Mute ${s.name}`} onClick={() => mixer.toggleMute(s.key)}>M</LaneButton>
              <LaneButton className="max-sm:hidden" on={mixer.solo === s.key} solo label={`Solo ${s.name}`} onClick={() => mixer.toggleSolo(s.key)}>S</LaneButton>
              <a href={s.url} download={`${s.name}.m4a`} aria-label={`Download ${s.name}`} title={`Download ${s.name}`} className="hidden size-5 place-items-center rounded-[6px] text-faint hover:bg-fill-hover hover:text-ink sm:group-focus-within/lane:grid sm:group-hover/lane:grid"><Download size={12} /></a>
              {audio && <button type="button" aria-label={`Remove ${s.name}`} title={`Remove ${s.name}`} onClick={() => audio.remove(s.key)} className="hidden size-5 place-items-center rounded-[6px] text-faint hover:bg-fill-hover hover:text-ink sm:group-focus-within/lane:grid sm:group-hover/lane:grid"><X size={12} /></button>}
            </Label>
          ))}
        </div>
        <div className="relative min-w-0">
          <div data-ruler onPointerDown={scrub} className="relative h-[30px] touch-none overflow-hidden"><Ruler view={view} edit={{ rate: clock.rate }} unit={unit} stamp={stampNo} /></div>
        <div className="relative h-8">
          {pins.map((n) => {
            const on = active === n.note.id;
            return (
              <button
                key={n.note.id}
                type="button"
                aria-label={`Comment from ${n.name} at ${timecode(n.at!, clock.rate)}`}
                onClick={() => onNote(n)}
                className={cx("absolute bottom-[3px] z-20 rounded-full rounded-bl-[3px] p-[3px] transition-transform duration-200 ease-out hover:z-30 hover:-translate-y-0.5", "bg-mark", on && "z-30 -translate-y-0.5 shadow-[0_0_0_2px_var(--color-panel),0_0_0_3.5px_white]", n.note.resolved && !on && "opacity-55")}
                style={marked(n.note.hue, { left: xOf(n) })}
              >
                <span className={"flex items-center text-ground"}>{(n.note.clipUrl ?? n.note.audioUrl) && <span className="flex items-center gap-1 pl-1 pr-1.5"><Play size={9} fill="currentColor" strokeWidth={0} /><DotMark /></span>}<Avatar name={n.name} image={n.note.author?.image} size={20} mark={n.note.hue} /></span>
              </button>
            );
          })}
        </div>
        <div
          ref={area}
          data-timeline
          role="slider"
          tabIndex={0}
          aria-label="Position"
          aria-valuemin={0}
          aria-valuemax={clock.total - 1}
          data-left={view.left / F}
          data-scale={view.scale * F}
          className="relative cursor-ew-resize touch-none select-none"
          onPointerDown={scrub}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            room?.cursor({ on: "timeline", x: view.t(e.clientX - r.left) / F, y: (e.clientY - r.top) / r.height });
          }}
          onPointerLeave={() => room?.cursor(null)}
        >
          {detail ? (
            <>
              {lane("main", false, pic)}
              {!separate && Boolean(version.peaks?.length) && <div className="mt-[3px]">{lane("main", true, snd, muted)}</div>}
              {version.stems.map((s) => <div key={s.key} className="mt-[3px]">{lane(s.key, true, snd, muted || !mixer.hears(s.key))}</div>)}
            </>
          ) : (
            <div className="overflow-hidden">
              <div style={{ marginLeft: at(0), width: span * F * view.scale }}>
                {compare ? (
                  <CompareLanes {...compare} height={lead} span={span} width={span * F * view.scale} />
                ) : (
                  <FilmLane strip={version.strip} aspect={version.width / version.height} frames={version.frames} span={span} width={span * F * view.scale} height={pic} />
                )}
                <div style={{ width: `${(version.frames / span) * 100}%` }}>
                  {!separate && Boolean(version.peaks?.length) && (
                    <div className="relative">
                      <Wave peaks={version.peaks!} height={snd} className="mt-[3px]" color={muted || audio?.job ? "rgb(255 255 255 / 0.2)" : undefined} />
                      {audio?.job?.step === "Splitting" && <div className="absolute inset-0 transition-[clip-path] duration-500 ease-linear" style={{ clipPath: `inset(0 ${100 - audio.job.p * 100}% 0 0)` }}><Wave peaks={version.peaks!} height={snd} color="var(--color-ink)" /></div>}
                    </div>
                  )}
                  {version.stems.map((s) => <Wave key={s.key} peaks={s.peaks} height={snd} className="mt-[3px]" color={muted || !mixer.hears(s.key) ? "rgb(255 255 255 / 0.2)" : undefined} />)}
                </div>
              </div>
            </div>
          )}
          {pins.map((n) => { const to = endOf(n); return to !== null && to - xOf(n) > 2 ? <i key={`${n.note.id}-to`} data-range className="pointer-events-none absolute inset-y-0 bg-mark-soft shadow-[inset_0_0_0_1px_var(--mark)]" style={marked(n.note.hue, { left: xOf(n), width: to - xOf(n), opacity: n.note.resolved ? 0.35 : 1 })} /> : null; })}
          {pins.map((n) => <i key={n.note.id} className={cx("pointer-events-none absolute inset-y-0 bg-mark", compare ? "w-px opacity-60" : "w-[2px]")} style={marked(n.note.hue, { left: xOf(n), ...(n.note.resolved && { opacity: 0.5 }) })} />)}
          <div className="pointer-events-none absolute inset-x-0 -top-[42px] bottom-0 overflow-hidden"><div className="absolute inset-x-0 bottom-0 top-[42px]"><PeerHeads version={version.id} x={at} /></div></div>
          <div ref={line} className="pointer-events-none absolute -top-[60px] bottom-0 left-0 z-10 w-0">
            <div className="absolute inset-y-0 -left-px w-[2px] rounded-full bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.7)]" />
            <div className="knob absolute -left-[7px] -top-px size-3.5" />
          </div>
        </div>
        </div>
      </div>
      </div></div>
      {open && view.zoomed && <div className="pl-[92px] pt-1 sm:pl-[196px]"><Scrollbar view={view} stamp={stampNo} inset={0} room={1} /></div>}
    </section>
  );
}

function Slim({ clock }: { clock: FrameClock }) {
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLElement>(null);
  useEffect(() => {
    const draw = () => {
      if (fill.current) fill.current.style.transform = `scaleX(${clock.frame / Math.max(1, clock.total - 1)})`;
    };
    draw();
    return clock.subscribe(draw);
  }, [clock]);
  const to = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    clock.seek(Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * (clock.total - 1)));
  };
  return (
    <div ref={bar} data-timeline className="group/slim arrive mx-4 flex h-5 cursor-ew-resize touch-none items-center" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); clock.pause(); to(e.clientX); }} onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && to(e.clientX)}>
      <span className="h-1 w-full overflow-hidden rounded-full bg-white/12 transition-[height] duration-150 group-hover/slim:h-1.5"><i ref={fill} className="block h-full origin-left bg-white" /></span>
    </div>
  );
}
