import { Popover } from "@base-ui/react/popover";
import { ArrowUpRight, Camera, ChevronDown, Globe, ImagePlus, Lock, MapPin, Pencil, Square, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import type { CommentInput, Person, Stroke } from "@shared/api";
import { frameAtMs } from "@shared/ticks";
import { call } from "@/lib/api";
import { useFrame, type FrameClock } from "@/lib/clock";
import { message } from "@/lib/format";
import { useRoom } from "@/lib/room";
import { upload } from "@/lib/upload";
import { useSteps } from "@/lib/undo";
import { readMs, say } from "@/lib/time";
import { Button, cx, flat, IconButton, Menu, SendButton } from "@/ui";
import { GifPick } from "@/ui/gif";
import { screenshot, sendPicture, usePicture } from "@/ui/picture";
import { useMentions } from "./mentions";
import { RecordChoice, RecorderBar, Recording, SelfView, useTalk } from "./talk";
import { COLORS } from "./drawing";

export interface Draft {
  drawing: boolean;
  tool: Stroke["tool"];
  color: Stroke["color"];
  strokes: Stroke[];
  pin: [number, number] | null;
  pointing: boolean;
}
interface Saved {
  text: string;
  strokes: Stroke[];
  frame: number;
  pin?: [number, number] | null;
}
export interface Span {
  from: number | null;
  to: number | null;
}
export function readDraft(versionId: string): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(`draft-${versionId}`) ?? "null");
  } catch {
    return null;
  }
}
export const emptyDraft: Draft = { drawing: false, tool: "pen", color: "#ffd23f", strokes: [], pin: null, pointing: false };

const useMs = (clock: FrameClock) => useSyncExternalStore(clock.subscribe, () => clock.ms);

const PageTag = ({ clock }: { clock: FrameClock }) => <span className="moment tc">Page {useFrame(clock) + 1}</span>;
function Moment({ clock, span, setSpan }: { clock: FrameClock; span: Span; setSpan: (s: Span) => void }) {
  const now = useMs(clock);
  const at = span.from ?? now;
  const field = (label: string, value: number | null, set: (ms: number | null) => void, optional?: boolean) => (
    <div className="flex items-center gap-2">
      <span className="w-11 text-soft">{label}</span>
      <TimeInput label={label} value={value} optional={optional} onSet={set} />
      <Button size="sm" variant="ghost" onClick={() => set(clock.ms)}>Use current time</Button>
    </div>
  );
  return (
    <Popover.Root>
      <Popover.Trigger render={<button type="button" aria-label={`Comment time ${say(at)}${span.to !== null ? ` to ${say(span.to)}` : ""}`} title="Set the exact time" className="moment">{say(at)}{span.to !== null && ` to ${say(span.to)}`}</button>} />
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={16} className="z-50">
          <Popover.Popup className="pop space-y-2 p-3 outline-none">
            {field("From", at, (ms) => { if (ms === null) return; setSpan({ from: ms, to: span.to !== null && span.to > ms ? span.to : null }); clock.pause(); clock.seekMs(ms); })}
            {field("To", span.to, (ms) => setSpan({ from: at, to: ms !== null && ms > at ? ms : null }), true)}
            {(span.from !== null || span.to !== null) && <Button size="sm" variant="ghost" onClick={() => setSpan({ from: null, to: null })}>Follow the playhead</Button>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
function TimeInput({ label, value, optional, onSet }: { label: string; value: number | null; optional?: boolean; onSet: (ms: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  const bad = text !== null && text.trim() !== "" && readMs(text) === null;
  const commit = () => {
    if (text !== null && !bad) onSet(text.trim() ? readMs(text) : null);
    setText(null);
  };
  return <input aria-label={label} aria-invalid={bad} value={text ?? (value === null ? "" : say(value))} placeholder={optional ? "Optional" : undefined} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} className={cx("tc inset-field h-8 w-[104px] rounded-[8px] px-2.5", bad && "text-removed")} />;
}

export function Composer({ clock, videoId, versionId, token, guest, draft, setDraft, onSent, inputRef, people, span, setSpan, picture, video, frameRef, pages }: {
  pages: number | null;
  people: Person[];
  clock: FrameClock;
  videoId: string;
  versionId: string;
  token?: string;
  guest: boolean;
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSent: (id: string) => Promise<unknown>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  span: Span;
  setSpan: (s: Span) => void;
  picture: ReturnType<typeof usePicture>;
  video: RefObject<HTMLVideoElement | null>;
  frameRef: RefObject<HTMLDivElement | null>;
}) {
  const saved = `draft-${versionId}`;
  const [text, setText] = useState(() => readDraft(versionId)?.text ?? "");
  const room = useRoom();
  const steps = useSteps();
  const typing = useRef(0);
  const [name, setName] = useState(() => localStorage.getItem("guest-name") ?? "");
  const [busy, setBusy] = useState(false);
  const talk = useTalk(clock, draft.strokes);
  const recording = talk.stream !== null;
  const [internal, setInternal] = useState(() => !guest && sessionStorage.getItem("team-only") === "1");
  const picker = useRef<HTMLInputElement>(null);
  const has = Boolean(text.trim() || draft.strokes.length || talk.take || picture.picture || draft.pin);
  const ready = !recording && has && (!guest || Boolean(name.trim()));

  useEffect(() => {
    const t = setTimeout(() => {
      if (text.trim() || draft.strokes.length || draft.pin) localStorage.setItem(saved, JSON.stringify({ text, strokes: draft.strokes, pin: draft.pin, frame: clock.frame } satisfies Saved));
      else localStorage.removeItem(saved);
    }, 300);
    return () => clearTimeout(t);
  }, [text, draft.strokes, draft.pin, saved, clock]);
  useEffect(() => () => {
    clearTimeout(typing.current);
    room?.me({ typing: false });
  }, [room]);
  useEffect(() => {
    if (!recording && !talk.take) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", hold);
    return () => removeEventListener("beforeunload", hold);
  }, [recording, talk.take]);
  const write = (value: string) => {
    setText(value);
    room?.me({ typing: Boolean(value) });
    clearTimeout(typing.current);
    typing.current = window.setTimeout(() => room?.me({ typing: false }), 3500);
  };
  const mention = useMentions(people, inputRef, text, write);

  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    if (guest) localStorage.setItem("guest-name", name.trim());
    try {
      const { take } = talk;
      const kind = take?.camera ? "clip" : "audio";
      const [recorded, imageKey] = await Promise.all([
        take && (take.camera ? import("@/lib/convert").then((m) => m.tidyClip(take.blob)) : Promise.resolve(take.blob)).then((blob) => upload(kind, blob, `${take.camera ? "camera" : "voice"} comment`, { videoId, token })),
        sendPicture(picture.picture, "picture", { videoId, token }),
      ]);
      const toFrame = (ms: number) => Math.min(clock.total - 1, frameAtMs(ms, clock.rate));
      const atMs = span.from ?? take?.ms ?? clock.ms;
      const frame = span.from !== null ? toFrame(span.from) : (take?.frame ?? clock.frame);
      const endFrame = span.to !== null ? Math.max(frame + 1, toFrame(span.to)) : null;
      const input: CommentInput = {
        versionId,
        frame,
        endFrame,
        atMs,
        endMs: span.to,
        body: text,
        drawing: draft.strokes.length && !take ? draft.strokes : null,
        pin: draft.pin,
        clipKey: take?.camera ? recorded : null,
        audioKey: take && !take.camera ? recorded : null,
        guide: take?.guide ?? null,
        internal: !guest && internal,
        imageKey,
        imageSize: picture.picture?.size ?? null,
        ...(guest && { guestName: name.trim() }),
      };
      const { id, told } = await call<{ id: string; told: string[] }>("POST", `/videos/${videoId}/comments`, input, token);
      if (!guest) steps?.did({ what: "added a comment", undo: () => call("DELETE", `/comments/${id}`), redo: () => call("POST", `/comments/${id}/restore`) });
      if (told.length) toast(`Sent. ${told.length > 3 ? `${told.length} people were` : `${new Intl.ListFormat("en").format(told)} ${told.length > 1 ? "were" : "was"}`} notified.`);
      talk.clear();
      picture.clear();
      setSpan({ from: null, to: null });
      write("");
      localStorage.removeItem(saved);
      setDraft({ ...draft, drawing: false, strokes: [], pin: null, pointing: false });
      inputRef.current?.blur();
      await onSent(id);
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };
  const drawButton = (
    <IconButton label={pages ? "Draw on this" : "Draw on this frame"} keys="D" data-draw className="!size-8" active={draft.drawing} onClick={() => { if (!recording) clock.pause(); setDraft({ ...draft, drawing: !draft.drawing, pointing: false }); }}><Pencil size={15} /></IconButton>
  );

  const pointButton = (
    <IconButton label="Point at a spot" keys="P" data-point className="!size-8" active={draft.pointing} onClick={() => { clock.pause(); setDraft({ ...draft, pointing: !draft.pointing, drawing: false }); }}><MapPin size={15} /></IconButton>
  );

  return (
    <div className="relative z-20 shrink-0 px-2.5 pb-2.5 pt-1" onPaste={picture.paste}>
      {talk.stream && talk.camera && frameRef.current && createPortal(<SelfView stream={talk.stream} count={talk.count} />, frameRef.current)}
      {draft.drawing && frameRef.current && createPortal(
        <div className="pop arrive absolute bottom-3 left-1/2 z-30 flex w-max -translate-x-1/2 items-center gap-0.5 !rounded-full px-1.5 py-1" onPointerDown={(e) => e.stopPropagation()}>
          <IconButton label="Pen" active={draft.tool === "pen"} onClick={() => setDraft({ ...draft, tool: "pen" })}><Pencil size={15} /></IconButton>
          <IconButton label="Arrow" active={draft.tool === "arrow"} onClick={() => setDraft({ ...draft, tool: "arrow" })}><ArrowUpRight size={17} /></IconButton>
          <IconButton label="Box" active={draft.tool === "box"} onClick={() => setDraft({ ...draft, tool: "box" })}><Square size={14} /></IconButton>
          <span className="w-1.5" />
          {COLORS.map((c, i) => (
            <button key={c} type="button" aria-label={["White", "Red", "This comment's colour", "Green", "Blue"][i]} aria-pressed={draft.color === c} onClick={() => setDraft({ ...draft, color: c })} className="grid size-6 place-items-center rounded-full hover:bg-fill">
              <span className={cx("rounded-full transition-[width,height,box-shadow] duration-150", draft.color === c ? "size-3.5 shadow-[0_0_0_2px_var(--color-ground),0_0_0_3.5px_white]" : "size-3")} style={{ background: c === "#ffd23f" ? "var(--mark)" : c }} />
            </button>
          ))}
          <span className="w-1.5" />
          <IconButton label="Undo stroke" disabled={!draft.strokes.length} onClick={() => setDraft({ ...draft, strokes: draft.strokes.slice(0, -1) })}><Undo2 size={16} /></IconButton>
          <IconButton label="Discard drawing" onClick={() => { setDraft({ ...draft, drawing: false, strokes: [] }); if (!draft.pin) setSpan({ from: null, to: null }); }}><X size={16} /></IconButton>
        </div>, frameRef.current)}
      {recording ? (
        <RecorderBar talk={talk} finish="Done">{drawButton}</RecorderBar>
      ) : (
        <form
          {...picture.drop}
          data-composer
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className={cx("write relative", picture.over && "!shadow-[inset_0_0_0_1.5px_var(--color-wax)]")}
        >
          {mention.list}
          {guest && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Your name" aria-label="Your name" autoComplete="name" className="mb-0.5 h-8 w-full rounded-[8px] bg-white/[0.05] px-2 font-medium" />}
          {(talk.take || picture.picture) && (
            <div className="mb-1.5 flex flex-wrap items-center gap-2 px-1 pt-1">
              {talk.take && <div className="arrive flex min-w-full flex-1 items-center gap-1"><Recording src={talk.take.url} camera={talk.take.camera} guide={talk.take.guide} className="flex-1" /><IconButton label={`Delete ${talk.take.camera ? "video" : "voice"} message`} onClick={talk.clear}><Trash2 size={15} /></IconButton></div>}
              {picture.thumb}
            </div>
          )}
          <div className="flex items-start gap-2 px-1.5 pb-1 pt-1.5">
            {pages === null ? <Moment clock={clock} span={span} setSpan={setSpan} /> : pages > 1 && <PageTag clock={clock} />}
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              maxLength={4000}
              placeholder={talk.take || picture.picture || draft.pin || draft.strokes.length ? "Add text (optional)" : internal ? "Leave an internal comment" : "Leave a comment"}
              aria-label="Comment"
              onFocus={() => clock.pause()}
              onChange={(e) => { write(e.target.value); mention.track(); }}
              onSelect={mention.track}
              onKeyDown={(e) => {
                if (mention.onKey(e)) return;
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
                if (e.key === "Escape") e.currentTarget.blur();
              }}
              className="block max-h-40 min-w-0 flex-1 resize-none bg-transparent leading-5 [field-sizing:content]"
            />
          </div>
          <div className="mt-1 flex h-8 items-center">
            {drawButton}
            {pointButton}
            <Menu
              align="start"
              trigger={<button type="button" aria-label="Add to this comment" title="Add a picture" className={cx(flat, "!size-8")}><ImagePlus size={15} /></button>}
              items={[
                { label: "Picture or GIF", icon: <ImagePlus size={15} />, onSelect: () => picker.current?.click() },
                ...(pages !== null ? [] : [{ label: "Screenshot of this frame", icon: <Camera size={15} />, onSelect: () => void screenshot(video.current).then((b) => { if (b) void picture.attach(b); else toast.error("The video is still loading."); }) }]),
              ]}
            />
            <GifPick token={token} onPick={picture.take} />
            <RecordChoice keys onStart={(camera) => void talk.start(camera)} />
            <span className="flex-1" />
            {!guest && (
              <Menu
                trigger={<button type="button" hidden={videoId === "sample"} aria-label={internal ? "Internal, only your team sees it" : "Public, anyone with the link sees it"} data-visibility className={cx("mr-1.5 flex h-8 items-center gap-1.5 rounded-[8px] px-2 text-[13px] transition-colors hover:bg-fill-hover data-[popup-open]:bg-fill-hover", internal ? "text-wax" : "text-soft hover:text-ink")}>{internal ? <Lock size={13} /> : <Globe size={13} />}{internal ? "Internal" : "Public"}<ChevronDown size={12} className="opacity-60" /></button>}
                items={[false, true].map((x) => ({ label: x ? "Internal" : "Public", hint: x ? "Only your team" : "Anyone with the link", icon: x ? <Lock size={14} /> : <Globe size={14} />, checked: x === internal, onSelect: () => { sessionStorage.setItem("team-only", x ? "1" : "0"); setInternal(x); } }))}
              />
            )}
            <SendButton label="Send comment" ready={ready && !busy} title={guest && has && !name.trim() ? "Add your name first" : undefined} />
          </div>
          <input ref={picker} type="file" hidden accept="image/*" onChange={(e) => { void picture.attach(e.target.files?.[0]); e.target.value = ""; }} />
        </form>
      )}
    </div>
  );
}
