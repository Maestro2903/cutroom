import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { diffTimelines } from "@shared/timeline";
import { q } from "@/lib/api";
import { ChangeList } from "@/review/changes";
import { marked } from "@/lib/marks";
import { say } from "@/lib/time";
import { Drawing } from "@/review/drawing";
import { Pin } from "@/review/pin";
import { useWhole } from "@/sample/files";
import { first, sample, second, shots, timelines, type Shot } from "@/sample";
import { Avatar, buttonClass, cx, IconButton, Segmented, Switch } from "@/ui";
import { Header, Wordmark } from "@/ui/chrome";
import { WaxCross } from "@/ui/film";
import { Wave } from "@/ui/wave";

const rate = { num: 24, den: 1 };
const diff = diffTimelines(...timelines);
const span = Math.max(first.at(-1)!.end, second.at(-1)!.end);
const still = (shot: Shot) => `/sample/shot-${shot}.webp`;

function useSeen(ref: RefObject<HTMLElement | null>, amount = 0.35) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e!.isIntersecting && setSeen(true), { threshold: amount });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [ref, amount]);
  return seen;
}

const places = (Object.keys(shots) as Shot[]).map((shot) => {
  const a = first.find((c) => c.shot === shot);
  const b = second.find((c) => c.shot === shot);
  const splice = shot === "drone" ? 0 : second.find((c) => c.shot === "lamp")!.start;
  return { shot, a: a ? [a.start, a.end] : [splice, splice], b: b ? [b.start, b.end] : [splice, splice], out: !b };
});

function CutStrip({ cut }: { cut: "first" | "second" }) {
  return (
    <div className="relative h-[clamp(110px,17vw,220px)]" role="img" aria-label={cut === "first" ? "The first cut as a strip of six shots" : "The second cut: a new opening shot, the rocks moved before the boat, and open water removed"}>
      {places.map(({ shot, a, b, out }) => {
        const [from, to] = (cut === "first" ? a : b) as [number, number];
        return (
          <div
            key={shot}
            className="absolute inset-y-0 overflow-hidden transition-[left,width] duration-[1100ms] ease-out"
            style={{ left: `${(from / span) * 100}%`, width: `${((to - from) / span) * 100}%` }}
          >
            <div className="absolute inset-y-0 left-0 right-[3px] overflow-hidden rounded-[6px]">
              <img src={still(shot)} alt="" className="absolute left-1/2 top-0 h-full w-auto max-w-none -translate-x-1/2" style={{ aspectRatio: "16 / 9" }} />
              {out && cut === "first" && <WaxCross />}
              <span className="absolute bottom-0 left-0 hidden whitespace-nowrap rounded-tr-[6px] bg-black/65 px-2 text-[13px] font-medium leading-6 md:block">{shots[shot]}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Tracks() {
  const { stems } = sample.versions[1]!;
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const press = (key: string, url: string) => {
    const el = audio.current!;
    if (playing === key) {
      el.pause();
      return setPlaying(null);
    }
    el.src = url;
    setPlaying(key);
    void el.play().catch(() => setPlaying(null));
  };
  return (
    <div className="space-y-[3px]">
      {stems.map((s) => (
        <button key={s.key} type="button" onClick={() => press(s.key, s.url)} aria-pressed={playing === s.key} className="group flex w-full items-center gap-4 text-left">
          <span className="w-20 shrink-0 text-[16px] font-medium">{s.name}</span>
          <Wave peaks={s.peaks} height={56} className="min-w-0 flex-1 !bg-raised rounded-[8px]" color={playing === s.key ? "var(--color-ink)" : "var(--color-faint)"} />
          <span className={cx("w-12 shrink-0 text-right", playing === s.key ? "text-ink" : "text-soft group-hover:text-ink")}>{playing === s.key ? "Stop" : "Play"}</span>
        </button>
      ))}
      <audio ref={audio} preload="none" onEnded={() => setPlaying(null)} />
    </div>
  );
}

const FILM = sample.versions[1]!;
const length = FILM.frames / 24;
const beats = [
  { id: "e", at: 30 },
  { id: "b", at: second.find((c) => c.shot === "boat")!.start + 40 },
  { id: "d", at: second.find((c) => c.shot === "lamp")!.start + 48 },
].map(({ id, at }) => ({ ...sample.comments.find((c) => c.id === id)!, at: at / 24 }));

function Stage() {
  const src = useWhole("/sample/hero.mp4");
  const video = useRef<HTMLVideoElement>(null);
  const head = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const wanted = useRef(true);
  useEffect(() => {
    const el = video.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) wanted.current = false;
    const io = new IntersectionObserver(([e]) => (e!.isIntersecting && wanted.current ? void el.play().catch(() => {}) : el.pause()), { threshold: 0.2 });
    io.observe(box.current!);
    let raf = 0;
    const tick = () => {
      const t = el.currentTime;
      if (head.current) head.current.style.left = `${(t / length) * 100}%`;
      setNear(beats.findLast((b) => t >= b.at - 0.05 && t < b.at + 2.6)?.id ?? null);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => (io.disconnect(), cancelAnimationFrame(raf));
  }, [src]);
  const toggle = () => {
    const el = video.current!;
    wanted.current = el.paused;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  };
  const go = (at: number) => {
    const el = video.current!;
    wanted.current = false;
    el.pause();
    el.currentTime = at + 0.02;
  };
  const mark = beats.find((b) => b.id === near);
  return (
    <div ref={box} className="rounded-[20px] bg-panel p-2 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.12),0_40px_120px_-40px_rgb(0_0_0/0.9)] sm:p-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_304px]">
        <div className="relative aspect-video overflow-hidden rounded-[12px] bg-ground">
          <video ref={video} src={src} poster={still("drone")} muted loop playsInline preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={toggle} className="size-full object-cover" />
          {mark && (
            <div key={mark.id} style={marked(mark.hue)} className="pointer-events-none absolute inset-0 motion-safe:animate-[pencil_700ms_var(--ease-out)_backwards]">
              {mark.drawing && <Drawing strokes={mark.drawing} w={1280} h={720} />}
              {mark.pin && <Pin hue={mark.hue} at={mark.pin} name={mark.author!.name} image={null} label={mark.body} />}
            </div>
          )}
        </div>
        <ul className="flex flex-col gap-1 max-lg:order-last lg:py-1">
          {beats.map((b) => (
            <li key={b.id} style={marked(b.hue)}>
              <button type="button" onClick={() => go(b.at)} aria-pressed={near === b.id} className={cx("flex w-full gap-2.5 rounded-[10px] p-3 text-left transition-colors duration-300", near === b.id ? "bg-mark-soft" : "hover:bg-white/[0.03]")}>
                <Avatar name={b.author!.name} image={null} size={24} mark={b.hue} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-6">{b.author!.name}</span>
                  <span className="block leading-[22px]"><span className="moment mr-1.5">{say(b.at * 1000)}</span>{b.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-3 flex items-end gap-3 px-1 pb-1">
        <IconButton label={playing ? "Pause" : "Play"} className="ctl !size-10 shrink-0" onClick={toggle}>{playing ? <Pause size={15} fill="currentColor" strokeWidth={0} /> : <Play size={15} fill="currentColor" strokeWidth={0} />}</IconButton>
        <div className="relative min-w-0 flex-1 pt-8" onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button")) return; const r = e.currentTarget.getBoundingClientRect(); go(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * length); }}>
          {beats.map((b) => <button key={b.id} type="button" aria-label={`Go to the comment at ${say(b.at * 1000)}`} onClick={() => go(b.at)} className={cx("absolute top-0 rounded-full rounded-bl-[3px] p-[3px] transition-colors", "bg-mark", near === b.id && "shadow-[0_0_0_2px_var(--color-panel),0_0_0_3.5px_white]")} style={marked(b.hue, { left: `${(b.at / length) * 100}%` })}><Avatar name={b.author!.name} image={null} size={20} mark={b.hue} /></button>)}
          <div className="flex h-12 gap-[2px] overflow-hidden rounded-[8px]">{second.map((c) => <span key={c.id} className="h-full" style={{ width: `${((c.end - c.start) / FILM.frames) * 100}%`, backgroundImage: `url(${still(c.shot)})`, backgroundSize: "auto 100%" }} />)}</div>
          <i ref={head} className="pointer-events-none absolute -bottom-1 top-6 w-[2px] -translate-x-1/2 bg-playhead" />
        </div>
      </div>
    </div>
  );
}

const Card = ({ title, text, className, children }: { title: string; text: string; className?: string; children: ReactNode }) => (
  <article className={cx("flex min-w-0 flex-col overflow-hidden rounded-[16px] bg-panel", className)}>
    <div className="px-6 pt-6 sm:px-8 sm:pt-8">
      <h3 className="text-[20px] leading-7">{title}</h3>
      <p className="mt-1 max-w-[46ch] text-soft">{text}</p>
    </div>
    <div className="mt-auto pt-7">{children}</div>
  </article>
);

function LinkCard() {
  const [on, setOn] = useState({ comment: true, password: true, mark: false });
  const row = (key: keyof typeof on, label: string) => <Switch label={label} on={on[key]} onChange={(v) => setOn({ ...on, [key]: v })} />;
  return (
    <div className="mx-6 mb-6 overflow-hidden rounded-[12px] bg-raised sm:mx-8 sm:mb-8">
      <div className="relative">
        <img src={still("dusk")} alt="" loading="lazy" className="aspect-[2/1] w-full object-cover" />
        {on.mark && <span className="absolute inset-0 grid place-items-center text-[20px] font-medium text-white/40">ana@northlight.film</span>}
      </div>
      <div className="px-4 pb-2 pt-2">{row("comment", "Can comment")}{row("password", "Needs a password")}{row("mark", "Show a watermark")}</div>
    </div>
  );
}

const seenBy = [["Ana Costa", 100, "Watched it all"], ["Tomas Reyes", 62, "Watched 62%"], ["Mara Lind", 38, "Watched 38%"]] as const;

const h2 = "text-[clamp(30px,3.6vw,48px)] leading-[1.06] tracking-[-0.032em]";
const wide = "mx-auto max-w-[1264px] px-5 sm:px-8";
const gap = "mt-[clamp(88px,11vw,152px)]";

export function Home() {
  const { data: me } = useQuery(q.me);
  const [cut, setCut] = useState<"first" | "second">("first");
  const touched = useRef(false);
  const strip = useRef<HTMLElement>(null);
  const seen = useSeen(strip);
  const film = useRef<HTMLVideoElement>(null);
  const closing = useRef<HTMLElement>(null);
  const ending = useSeen(closing, 0.2);
  const start = me ? "/projects" : "/login";
  const late = cut === "second";
  const boat = sample.comments.find((c) => c.id === "b")!;
  useEffect(() => {
    if (!seen) return;
    const t = setTimeout(() => !touched.current && setCut("second"), 1100);
    return () => clearTimeout(t);
  }, [seen]);
  useEffect(() => {
    if (ending && !matchMedia("(prefers-reduced-motion: reduce)").matches) void film.current?.play().catch(() => {});
  }, [ending]);

  return (
    <div className="overflow-x-clip">
      <Header over />

      <section className="pt-[clamp(40px,6vw,88px)]">
        <div className={cx(wide, "text-center")}>
          <h1 className="mx-auto max-w-[18ch] text-[clamp(42px,6.4vw,84px)] leading-[1] tracking-[-0.045em]">See what changed <br className="max-sm:hidden" />in the cut</h1>
          <p className="mx-auto mt-6 max-w-[50ch] text-[clamp(16px,1.4vw,18px)] leading-[1.5] text-soft [text-wrap:balance]">Cutroom is where video teams review together. Comment on the exact frame, and every comment follows its shot into the next version.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            <Link to={start} className={buttonClass("primary", "lg")}>{me ? "Open your projects" : "Start a project"}</Link>
            <Link to="/sample" className={buttonClass("secondary", "lg")}>Try the sample</Link>
          </div>
        </div>
        <div className="mx-auto mt-[clamp(44px,5vw,72px)] max-w-[1264px] px-3 sm:px-8"><Stage /></div>
      </section>

      <section ref={strip} className={gap}>
        <div className={cx(wide, "flex flex-wrap items-end justify-between gap-x-10 gap-y-6")}>
          <div>
            <h2 className={h2}>Two cuts, side by side</h2>
            <p className="mt-3 max-w-[52ch] text-[16px] text-soft">Add the timeline from Premiere or Resolve, and see which shots were added, removed, trimmed or moved.</p>
          </div>
          <Segmented label="Which cut" value={cut} onChange={(v) => { touched.current = true; setCut(v); }} options={[{ value: "first", label: "First cut" }, { value: "second", label: "Second cut" }]} />
        </div>
        <div className={cx(wide, "mt-10")}><CutStrip cut={cut} /></div>
        <div className={cx(wide, "mt-8 transition-opacity duration-700 sm:columns-2 lg:columns-3 [&_li]:break-inside-avoid", !late && "opacity-25")}><ChangeList diff={diff} rate={rate} /></div>
      </section>

      <section className={cx(gap, wide)}>
        <h2 className={cx(h2, "max-w-[18ch]")}>Feedback nobody has to guess about</h2>
        <div className="mt-10 grid gap-3 lg:grid-cols-12">
          <Card className="lg:col-span-7" title="Draw on the picture" text="Circle it, point at it, or say it with your voice or camera.">
            <div style={marked(boat.hue)} className="relative ml-6 aspect-[16/9] overflow-hidden rounded-tl-[12px] bg-ground sm:ml-8">
              <img src="/sample/shot-boat.webp" alt="A sailing boat seen from above, circled in yellow" loading="lazy" className="size-full object-cover" />
              <div className="absolute inset-0"><Drawing strokes={boat.drawing!} w={1280} h={720} /></div>
              <figure className="absolute bottom-5 left-5 max-w-[272px] rounded-[14px] bg-pop p-3.5 shadow-[0_16px_40px_rgb(0_0_0/0.5)] max-sm:hidden">
                <figcaption className="flex items-center gap-2.5 font-medium"><Avatar name={boat.author!.name} image={null} size={24} mark={boat.hue} />{boat.author!.name}</figcaption>
                <blockquote className="mt-2 leading-[22px]"><span className="moment mr-1.5">0:06.250</span>{boat.body}</blockquote>
              </figure>
            </div>
          </Card>
          <Card className="lg:col-span-5" title="One link for the client" text="They open it in the browser and start watching. No account."><LinkCard /></Card>
          <Card className="lg:col-span-5" title="Know who has watched" text="See who opened your link and how far they got.">
            <ul className="space-y-5 px-6 pb-8 sm:px-8">
              {seenBy.map(([name, part, words]) => (
                <li key={name} className="grid grid-cols-[24px_minmax(0,1fr)_108px] items-center gap-3">
                  <Avatar name={name} image={null} size={24} />
                  <span className="min-w-0"><span className="block truncate font-medium">{name}</span><span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/12"><i className="block h-full rounded-full bg-ink" style={{ width: `${part}%` }} /></span></span>
                  <span className="tc text-right text-[13px] text-soft">{words}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="lg:col-span-7" title="Hear one track at a time" text="Play the music, the effects or the sea alone. Try it."><div className="px-6 pb-8 sm:px-8"><Tracks /></div></Card>
        </div>
      </section>

      <section className={cx(gap, wide)}>
        <h2 className={cx(h2, "max-w-[20ch]")}>Keep the editor you already use</h2>
        <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-3">
          {[
            ["Bring a timeline in", "OTIO or Final Cut Pro 7 XML, from Resolve, Premiere and others."],
            ["Take comments back", "Markers for Resolve and Premiere, or a spreadsheet."],
            ["Share how you work", "Publish a project as a template with its LUTs, presets and project files."],
          ].map(([t, d]) => <div key={t}><dt className="text-[16px] font-medium">{t}</dt><dd className="mt-1 max-w-[36ch] text-soft">{d}</dd></div>)}
        </dl>
      </section>

      <section ref={closing} className={cx(gap, "mx-auto max-w-[1264px] px-3 sm:px-8")}>
        <div className="relative isolate overflow-hidden rounded-[20px]">
          <video ref={film} src="/sample/loop.mp4" poster={still("dusk")} muted loop playsInline preload="none" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />
          <div className="flex min-h-[clamp(380px,46vw,600px)] flex-col items-center justify-end px-6 pb-[clamp(36px,5vw,64px)] text-center">
            <h2 className="text-[clamp(36px,5vw,64px)] leading-[1.02] tracking-[-0.04em]">Bring your next cut</h2>
            <Link to={start} className={cx(buttonClass("primary", "lg"), "mt-6")}>{me ? "Open your projects" : "Start a project"}</Link>
          </div>
        </div>
      </section>
      <footer className={cx(wide, "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-10 text-soft")}>
        <Wordmark />
        <nav className="flex gap-6" aria-label="Footer"><Link to="/sample" className="hover:text-ink">Sample</Link><Link to="/explore" className="hover:text-ink">Explore</Link><a href="https://github.com/Maestro2903/cutroom" className="hover:text-ink">GitHub</a></nav>
      </footer>
    </div>
  );
}
