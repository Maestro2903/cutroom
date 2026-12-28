import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Ellipsis, RotateCcw, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Transcript, Version } from "@shared/api";
import { call } from "@/lib/api";
import type { FrameClock } from "@/lib/clock";
import { message, saveText } from "@/lib/format";
import { say } from "@/lib/time";
import { Button, cx, flat, Menu, Select, Spinner } from "@/ui";
import { Progress } from "@/ui/load";
import { LANGUAGES, transcribe } from "./listen";
import { lines, toSrt } from "./lines";

export function TranscriptPanel({ version, clock, token, canMake }: { version: Version; clock: FrameClock; token?: string; canMake: boolean }) {
  const client = useQueryClient();
  const key = ["transcript", version.id, version.hasTranscript];
  const { data, isPending } = useQuery({ queryKey: key, queryFn: () => call<Transcript | null>("GET", `/versions/${version.id}/transcript`, undefined, token), enabled: version.hasTranscript, staleTime: Infinity });
  const [job, setJob] = useState<{ step: string; p: number } | null>(null);
  const [language, setLanguage] = useState(() => localStorage.getItem("transcript-language") ?? "en");
  const [find, setFind] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), [version.id]);
  const make = async () => {
    const ctl = (abort.current = new AbortController());
    localStorage.setItem("transcript-language", language);
    setJob({ step: "Loading", p: 0 });
    try {
      const file = await fetch(version.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("The video didn't load. Refresh and try again."))));
      const words = await transcribe(file, language, (step, p) => setJob({ step, p }), ctl.signal);
      if (!words.length) throw new Error("No speech found in this video.");
      const made: Transcript = { language, words: words.slice(0, 30_000).map((w) => [w.text.slice(0, 120), Math.round(w.start * 1000) / 1000, Math.round(w.end * 1000) / 1000]) };
      await call("PUT", `/versions/${version.id}/transcript`, made);
      client.setQueryData(["transcript", version.id, true], made);
      await client.invalidateQueries({ queryKey: ["video"] });
    } catch (e) {
      if (!ctl.signal.aborted) toast.error(message(e));
    } finally {
      setJob(null);
    }
  };
  const parts = useMemo(() => (data ? lines(data.words) : []), [data]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!data) return;
    let lit: HTMLElement | null = null;
    const follow = () => {
      const t = clock.ms / 1000;
      let at = -1;
      for (let lo = 0, hi = data.words.length - 1; lo <= hi; ) {
        const mid = (lo + hi) >> 1;
        if (data.words[mid]![1] <= t + 0.02) (at = mid), (lo = mid + 1);
        else hi = mid - 1;
      }
      const el = at < 0 || t > data.words[at]![2] + 0.6 ? null : (list.current?.querySelector<HTMLElement>(`[data-w="${at}"]`) ?? null);
      if (el === lit) return;
      lit?.removeAttribute("data-lit");
      lit = el;
      el?.setAttribute("data-lit", "");
      if (el && clock.playing) {
        const box = list.current!.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (r.top < box.top + 20 || r.bottom > box.bottom - 40) list.current!.scrollBy({ top: r.top - box.top - box.height / 3, behavior: "smooth" });
      }
    };
    follow();
    return clock.subscribe(follow);
  }, [data, clock, find]);

  if (job)
    return (
      <div className="px-4 pt-4" role="status">
        <div className="flex justify-between"><span>{job.step === "Loading" ? "Getting ready" : "Listening"}</span><span className="tc text-soft">{Math.round(job.p * 100)}%</span></div>
        <Progress p={job.p} className="mt-2.5" />
        <p className="mt-3 text-soft">This happens on your computer. The first time downloads about 80 MB. Keep this tab open.</p>
        <Button size="sm" variant="ghost" className="-ml-3 mt-2" onClick={() => { abort.current?.abort(); setJob(null); }}>Stop</Button>
      </div>
    );
  if (!version.hasTranscript)
    return (
      <div className="flex flex-col items-center px-6 pt-16 text-center">
        <h2 className="text-[16px]">No transcript yet</h2>
        <p className="mt-1.5 max-w-sm text-soft [text-wrap:balance]">{canMake ? "Turn what's said into text you can search. Click a word and the video goes there." : "The team hasn't made one for this version."}</p>
        {canMake && (
          <div className="mt-5 flex w-full max-w-[320px] items-center gap-2 text-left">
            <Select label="Language spoken" value={language} options={LANGUAGES} onChange={setLanguage} className="min-w-0 flex-1" />
            <Button variant="primary" onClick={() => void make()}>Make transcript</Button>
          </div>
        )}
      </div>
    );
  if (isPending || !data) return <Spinner />;
  const words = find.trim().toLowerCase();
  const shown = parts.map((l) => ({ ...l, hit: !words || l.text.toLowerCase().includes(words) })).filter((l) => l.hit);
  const plain = parts.map((l) => l.text).join("\n");
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-4 pb-2">
        <label className="inset-field flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full px-3"><Search size={14} className="shrink-0 text-faint" /><input value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setFind("")} placeholder="Search what's said" aria-label="Search the transcript" className="min-w-0 flex-1 bg-transparent outline-none" /></label>
        <Menu trigger={<button type="button" aria-label="Transcript options" className={flat}><Ellipsis size={16} /></button>} items={[
          { label: "Copy text", icon: <Copy size={14} />, onSelect: () => void navigator.clipboard.writeText(plain).then(() => toast("Copied")) },
          { label: "Subtitles", hint: ".srt", icon: <Download size={14} />, onSelect: () => saveText("transcript.srt", toSrt(data.words)) },
          { label: "Text", hint: ".txt", icon: <Download size={14} />, onSelect: () => saveText("transcript.txt", plain) },
          ...(canMake ? (["line", { label: "Make it again", icon: <RotateCcw size={14} />, onSelect: () => void make() }] as const) : []),
        ]} />
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 max-lg:max-h-[60dvh]" data-transcript>
        {shown.map((l) => (
          <div key={l.from} className="flex gap-3 rounded-[10px] px-2 py-1.5 hover:bg-white/[0.03]">
            <button type="button" onClick={() => { clock.pause(); clock.seekTicks(l.start * 120_000); }} className="tc h-6 w-[52px] shrink-0 text-left text-[13px] text-faint hover:text-wax">{say(l.start * 1000).slice(0, -4)}</button>
            <p className="min-w-0 leading-6">
              {data.words.slice(l.from, l.to).map(([text, start], i) => (
                <span key={i}><button type="button" data-w={l.from + i} onClick={() => { clock.pause(); clock.seekTicks(start * 120_000); }} className={cx("rounded-[6px] px-[1px] text-left transition-colors hover:bg-white/12 data-[lit]:bg-wax data-[lit]:text-ground", words && text.toLowerCase().includes(words) && "bg-wax/25")}>{text}</button> </span>
              ))}
            </p>
          </div>
        ))}
        {!shown.length && <p className="px-2 py-6 text-center text-soft">Nobody says that.</p>}
      </div>
    </div>
  );
}
