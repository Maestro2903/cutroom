import { Mic, Pause, Play, Trash2, Video } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Guide, Stroke } from "@shared/api";
import { fps } from "@shared/timecode";
import type { FrameClock } from "@/lib/clock";
import { cx, IconButton } from "@/ui";
import { Dots, LiveDots } from "@/ui/dots";

export const TALK_MAX = 180;
let speaking: HTMLMediaElement | null = null;
const speak = (el: HTMLMediaElement) => {
  if (speaking !== el) speaking?.pause();
  speaking = el;
};
export interface Take {
  camera: boolean;
  blob: Blob;
  url: string;
  guide: Guide;
  frame: number;
  ms: number;
}
function toWave(levels: number[]): number[] {
  const n = Math.min(80, levels.length);
  const steps = Array.from({ length: n }, (_, i) => Math.max(...levels.slice(Math.floor((i / n) * levels.length), Math.max(Math.floor((i / n) * levels.length) + 1, Math.floor(((i + 1) / n) * levels.length)))));
  const top = Math.max(20, ...steps);
  return steps.map((v) => Math.round((v / top) * 99));
}

export function useTalk(clock: FrameClock | null, strokes: Stroke[]) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camera, setCamera] = useState(true);
  const [count, setCount] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const level = useRef<number[]>([]);
  const live = useRef<{ rec: MediaRecorder; began: number; guide: Guide; frame: number; keep: boolean } | null>(null);
  const open = useRef<MediaStream | null>(null);
  const ears = useRef<{ ctx: AudioContext; timer: number } | null>(null);
  const off = () => {
    open.current?.getTracks().forEach((t) => t.stop());
    open.current = null;
    clearInterval(ears.current?.timer);
    void ears.current?.ctx.close();
    ears.current = null;
    setStream(null);
  };
  const cancel = () => {
    if (live.current) {
      live.current.keep = false;
      if (live.current.rec.state === "recording") live.current.rec.stop();
    } else off();
  };
  useEffect(() => cancel, []);
  useEffect(() => () => void (take && URL.revokeObjectURL(take.url)), [take]);

  const start = async (withCamera: boolean) => {
    if (open.current) return;
    clock?.pause();
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: withCamera && { width: { ideal: 720 }, height: { ideal: 720 }, facingMode: "user" }, audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      return void toast.error(e instanceof DOMException && e.name === "NotFoundError" ? (withCamera ? "No camera found. You can record your voice instead." : "No microphone found.") : `Allow the ${withCamera ? "camera and microphone" : "microphone"} in your browser to record.`);
    }
    open.current = s;
    setCamera(withCamera);
    setStream(s);
    level.current = [];
    const ctx = new AudioContext();
    const listen = ctx.createAnalyser();
    listen.fftSize = 1024;
    ctx.createMediaStreamSource(s).connect(listen);
    const samples = new Float32Array(1024);
    ears.current = { ctx, timer: window.setInterval(() => {
      listen.getFloatTimeDomainData(samples);
      level.current.push(Math.round(Math.min(1, Math.sqrt(samples.reduce((a, x) => a + x * x, 0) / 1024) * 5) ** 0.7 * 99));
    }, 66) };
    for (let n = 3; n > 0 && withCamera; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 800));
      if (open.current !== s) return setCount(null);
    }
    setCount(null);
    level.current = [];
    const type = (withCamera ? ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"] : ["audio/webm;codecs=opus", "audio/mp4"]).find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 1_100_000, audioBitsPerSecond: withCamera ? 80_000 : 64_000 });
    const chunks: Blob[] = [];
    const guide: Guide = { length: 0, moves: [[0, clock?.frame ?? 0, false]], strokes: strokes.map((stroke) => ({ at: 0, stroke })), wave: [] };
    const from = clock?.ms ?? 0;
    const run = (live.current = { rec, began: performance.now(), guide, frame: clock?.frame ?? 0, keep: true });
    const ms = () => Math.round(performance.now() - run.began);
    let last = 0;
    const note = () => {
      if (!clock) return;
      const [, f, playing] = guide.moves.at(-1)!;
      const now = ms();
      if (clock.playing === playing && (playing ? now - last < 900 : clock.frame === f || now - last < 60)) return;
      if (guide.moves.length < 2990) guide.moves.push([now, clock.frame, clock.playing]);
      last = now;
    };
    const stopClock = clock?.subscribe(note);
    const settle = setInterval(note, 200);
    const tick = setInterval(() => {
      const s = Math.floor(ms() / 1000);
      setSeconds(s);
      if (s >= TALK_MAX && rec.state === "recording") rec.stop();
    }, 250);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stopClock?.();
      clearInterval(settle);
      clearInterval(tick);
      guide.length = Math.min(400_000, ms());
      guide.wave = toWave(level.current);
      live.current = null;
      setSeconds(null);
      off();
      clock?.pause();
      const blob = new Blob(chunks, { type: (rec.mimeType || (withCamera ? "video/webm" : "audio/webm")).split(";")[0] });
      if (run.keep && blob.size) setTake({ camera: withCamera, blob, url: URL.createObjectURL(blob), guide, frame: run.frame, ms: from });
    };
    rec.start(1000);
    setSeconds(0);
  };
  const seen = useRef(strokes.length);
  useEffect(() => {
    const run = live.current;
    if (run) {
      if (strokes.length > seen.current) for (const stroke of strokes.slice(seen.current)) run.guide.strokes.push({ at: Math.round(performance.now() - run.began), stroke });
      else if (strokes.length < seen.current) run.guide.strokes.length = strokes.length;
    }
    seen.current = strokes.length;
  }, [strokes]);
  return {
    stream,
    camera,
    count,
    seconds,
    take,
    level,
    start,
    cancel,
    stop: () => (live.current ? live.current.rec.stop() : off()),
    clear: () => setTake(null),
  };
}

export function RecordChoice({ onStart, keys }: { onStart: (camera: boolean) => void; keys?: boolean }) {
  return (
    <>
      <IconButton label="Record voice" keys={keys ? "V" : undefined} data-voice className="!size-8" onClick={() => onStart(false)}><Mic size={15} /></IconButton>
      <IconButton label="Record video" keys={keys ? "R" : undefined} data-film className="!size-8" onClick={() => onStart(true)}><Video size={16} /></IconButton>
    </>
  );
}
export function RecorderBar({ talk, finish, children }: { talk: ReturnType<typeof useTalk>; finish: string; children?: ReactNode }) {
  const on = talk.seconds !== null;
  return (
    <div className="write arrive flex h-11 items-center gap-1" data-recorder>
      <span className={cx("tc flex h-8 shrink-0 items-center justify-center gap-2 rounded-[8px] px-3 text-[13px] font-medium", on ? "min-w-[70px] bg-[#ff4d3a]/16 text-[#ff8a7c]" : "min-w-[92px] bg-white/[0.07] text-soft")} role="timer"><i className={cx("size-[7px] shrink-0 rounded-full", on ? "blink bg-[#ff4d3a]" : "bg-faint")} />{on ? `${Math.floor(talk.seconds! / 60)}:${String(talk.seconds! % 60).padStart(2, "0")}` : "Starting"}</span>
      <LiveDots level={talk.level} className="mx-1.5 min-w-0 flex-1" />
      {children}
      <IconButton label="Cancel recording" className="!size-8" onClick={talk.cancel}><Trash2 size={15} /></IconButton>
      <button type="button" data-film data-voice aria-label="Finish recording" disabled={!on} onClick={talk.stop} className="metal ml-1 h-8 shrink-0 rounded-[8px] px-3.5 text-[13px] font-medium disabled:opacity-40">{finish}</button>
    </div>
  );
}

const BUBBLE = "absolute bottom-[4%] left-[4%] z-20 aspect-square w-[34%] min-w-[84px] max-w-[156px] overflow-hidden rounded-full bg-raised shadow-[0_0_0_2.5px_rgb(255_255_255/0.92),0_10px_36px_rgb(0_0_0/0.5)]";

export function SelfView({ stream, count, className = BUBBLE }: { stream: MediaStream; count: number | null; className?: string }) {
  const attach = useCallback((el: HTMLVideoElement | null) => {
    if (el) el.srcObject = stream;
  }, [stream]);
  return (
    <div className={cx("arrive [container-type:inline-size]", className)} data-selfview>
      <video ref={attach} autoPlay muted playsInline className="size-full -scale-x-100 object-cover" />
      {count !== null && (
        <span className="absolute inset-0 grid place-items-center bg-black/45">
          <svg key={`ring-${count}`} viewBox="0 0 100 100" fill="none" className="absolute inset-0 size-full -rotate-90" aria-hidden><circle cx="50" cy="50" r="44" stroke="#fff" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" className="sweep" /></svg>
          <span key={count} className="arrive tc text-[clamp(30px,38cqw,56px)] font-semibold leading-none">{count}</span>
        </span>
      )}
    </div>
  );
}
export function Speaker({ from }: { from: HTMLMediaElement }) {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = el.current!;
    const follow = () => {
      if (Math.abs(v.currentTime - from.currentTime) > 0.15) v.currentTime = from.currentTime;
      if (from.paused !== v.paused) from.paused ? v.pause() : void v.play().catch(() => {});
    };
    follow();
    const t = setInterval(follow, 120);
    return () => clearInterval(t);
  }, [from]);
  return <button type="button" aria-label="Pause comment" onClick={() => from.pause()} className={cx("arrive", BUBBLE)} data-speaker><video ref={el} src={from.currentSrc || from.src} muted playsInline className="size-full object-cover" /></button>;
}

export interface Guided {
  el: HTMLMediaElement;
  camera: boolean;
  guide: Guide;
  shift: number;
  rate: number;
}
export function useGuided(clock: FrameClock, talk: Guided | null): Stroke[] {
  const [shown, setShown] = useState<Stroke[]>([]);
  useEffect(() => {
    if (!talk) {
      const { frame } = clock;
      return clock.subscribe(() => (clock.playing || clock.frame !== frame) && setShown((s) => (s.length ? [] : s)));
    }
    const here = fps(clock.rate);
    let raf = 0;
    let drawn = -1;
    const step = () => {
      raf = requestAnimationFrame(step);
      const t = talk.el.currentTime * 1000;
      const move = talk.guide.moves.findLast(([at]) => at <= t) ?? talk.guide.moves[0];
      if (move && !talk.el.paused) {
        const [at, frame, playing] = move;
        const want = Math.max(0, Math.round(((frame / talk.rate) + (playing ? (t - at) / 1000 : 0)) * here + talk.shift));
        if (playing) {
          if (Math.abs(clock.frame - want) > here * 0.35) clock.seek(want);
          if (!clock.playing && want < clock.total - 2) clock.play();
        } else {
          if (clock.playing) clock.pause();
          if (Math.min(clock.total - 1, want) !== clock.frame) clock.seek(want);
        }
      } else if (clock.playing) clock.pause();
      const strokes = talk.guide.strokes.filter((s) => s.at <= t);
      if (strokes.length !== drawn) {
        drawn = strokes.length;
        setShown(strokes.map((s) => s.stroke));
      }
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      clock.pause();
    };
  }, [talk, clock]);
  return shown;
}

export function Recording({ src, camera, guide, onPlay, onStop, className }: { src: string; camera: boolean; guide: Guide | null; onPlay?: (el: HTMLMediaElement) => void; onStop?: () => void; className?: string }) {
  const el = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [found, setFound] = useState(0);
  const length = guide?.length ? guide.length / 1000 : found;
  const toggle = () => (el.current!.paused ? void el.current!.play().catch(() => {}) : el.current!.pause());
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => el.current && setAt(el.current.currentTime), 50);
    return () => clearInterval(t);
  }, [playing]);
  const media = {
    ref: (x: HTMLMediaElement | null) => void (el.current = x),
    src,
    preload: "metadata" as const,
    onPlay: () => (speak(el.current!), setPlaying(true), onPlay?.(el.current!)),
    onPause: () => (setPlaying(false), onStop?.()),
    onEnded: () => { setPlaying(false); setAt(0); if (el.current) el.current.currentTime = 0; onStop?.(); },
    onLoadedMetadata: () => Number.isFinite(el.current?.duration) && setFound(el.current!.duration),
  };
  const left = Math.max(0, Math.round(length - at));
  const kind = camera ? "camera" : "voice";
  return (
    <div className={cx("flex items-center gap-2.5 rounded-[12px] bg-white/[0.055] p-1 pr-3", className)} onClick={(e) => e.stopPropagation()} data-recording={kind}>
      <button type="button" aria-label={`${playing ? "Pause" : "Play"} ${kind === "camera" ? "video" : kind} message`} onClick={toggle} className="group/play relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-[8px] bg-white/10 text-white">
        {camera ? <video {...media} playsInline className="absolute inset-0 size-full object-cover" /> : <audio {...media} />}
        <span className={cx("relative grid size-full place-items-center transition-colors", camera && "bg-black/30 group-hover/play:bg-black/15")}>{playing ? <Pause size={15} fill="currentColor" strokeWidth={0} /> : <Play size={15} fill="currentColor" strokeWidth={0} className="ml-0.5" />}</span>
      </button>
      <Dots wave={guide?.wave.length ? guide.wave : FLAT} progress={length ? at / length : 0} onSeek={length ? (p) => { el.current!.currentTime = p * length; setAt(p * length); } : undefined} className="flex-1" />
      <span className="tc shrink-0 text-[13px] text-soft">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
    </div>
  );
}
const FLAT = Array<number>(20).fill(12);

export function RoundClip({ src, length }: { src: string; length: number }) {
  const el = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => el.current && setAt(el.current.currentTime * 1000), 60);
    return () => clearInterval(t);
  }, [playing]);
  const left = Math.max(0, Math.round((length - at) / 1000));
  return (
    <button type="button" data-round aria-label={playing ? "Pause video message" : "Play video message"} onClick={() => (playing ? el.current!.pause() : void el.current!.play().catch(() => {}))} className="relative block size-[184px] max-w-full rounded-full p-[5px]">
      <video ref={el} src={src} playsInline preload="metadata" onPlay={(e) => { speak(e.currentTarget); setPlaying(true); }} onPause={() => setPlaying(false)} onEnded={(e) => { setPlaying(false); setAt(0); e.currentTarget.currentTime = 0; }} className="size-full rounded-full bg-raised object-cover" />
      <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 -rotate-90" aria-hidden><circle cx="50" cy="50" r="49" fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="1.6" /><circle cx="50" cy="50" r="49" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - Math.min(1, length ? at / length : 0)} opacity={at ? 1 : 0} /></svg>
      {!playing && <span className="absolute inset-0 grid place-items-center"><span className="grid size-12 place-items-center rounded-full bg-black/50 text-white"><Play size={19} fill="currentColor" strokeWidth={0} className="ml-0.5" /></span></span>}
      <span className="tc absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 text-[12px] leading-5 text-white">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
    </button>
  );
}
