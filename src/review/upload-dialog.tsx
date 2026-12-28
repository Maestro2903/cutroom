import { useQueryClient } from "@tanstack/react-query";
import { AudioLines, Film, ListTree } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { LIMITS } from "@shared/api";
import { bytes, message, plural } from "@/lib/format";
import { isStill } from "@/lib/pages";
import { sendVideo } from "@/lib/send";
import { Progress } from "@/ui/load";
import { STEM_ACCEPT } from "./stems";
import { Button, cx, Dialog, Field, Foot } from "@/ui";

export async function readTimeline(file: File): Promise<{ blob: Blob; summary: string }> {
  const { parseTimeline } = await import("@shared/parse");
  const timeline = parseTimeline(await file.text());
  return {
    blob: new Blob([JSON.stringify(timeline)], { type: "application/json" }),
    summary: `${plural(timeline.tracks.reduce((n, t) => n + t.clips.length, 0), "clip")} on ${plural(timeline.tracks.length, "track")}`,
  };
}

export const VIDEOS = "video/*,.mkv,.mov,.mxf";
export const STILLS = "image/*,.pdf,application/pdf";
export const TIMELINE_ACCEPT = ".otio,.xml,application/xml,text/xml";

function Drop({ label, hint, icon, accept, onFiles, multiple, disabled }: { label: string; hint: string; icon: ReactNode; accept: string; onFiles: (f: File[]) => void; multiple?: boolean; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const list = [...e.dataTransfer.files];
        if (list.length) onFiles(multiple ? list : list.slice(0, 1));
      }}
      className={cx("flex w-full items-center gap-3.5 rounded-[16px] inset-field px-4 py-3.5 text-left transition-colors hover:bg-fill disabled:pointer-events-none disabled:opacity-60", over && "bg-fill-hover")}
    >
      <span className="text-soft">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        <span className="block truncate text-[13px] text-soft">{hint}</span>
      </span>
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => {
        const list = [...(e.target.files ?? [])];
        e.target.value = "";
        if (list.length) onFiles(list);
      }} />
    </button>
  );
}

export function UploadDialog({ open, onClose, projectId, video, onDone }: { open: boolean; onClose: () => void; projectId: string; video?: { id: string; title: string; next: number; still?: boolean }; onDone?: (videoId: string) => void }) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [timeline, setTimeline] = useState<{ name: string; blob: Blob; summary: string } | null>(null);
  const [stems, setStems] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<{ label: string; p: number } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const working = step !== null;
  useEffect(() => {
    if (!working) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", hold);
    return () => removeEventListener("beforeunload", hold);
  }, [working]);

  const close = () => {
    abort.current?.abort();
    setFile(null);
    setTimeline(null);
    setStems([]);
    setTitle("");
    setNote("");
    setStep(null);
    onClose();
  };
  const pickTimeline = async (f: File) => {
    try {
      setTimeline({ name: f.name, ...(await readTimeline(f)) });
    } catch (e) {
      toast.error(message(e));
    }
  };
  const submit = async () => {
    if (!file) return;
    const ctl = (abort.current = new AbortController());
    const signal = ctl.signal;
    try {
      const id = await sendVideo({ file, projectId, videoId: video?.id, title, message: note, timeline: still ? null : timeline, stems: still ? [] : stems, signal, onStep: (label, p) => setStep({ label, p }) });
      await Promise.all([client.invalidateQueries({ queryKey: ["project", projectId] }), client.invalidateQueries({ queryKey: ["video", id] }), client.invalidateQueries({ queryKey: ["me"] })]);
      close();
      onDone?.(id);
    } catch (e) {
      setStep(null);
      if (!signal.aborted) toast.error(message(e));
    }
  };
  const busy = step !== null;
  const still = file ? isStill(file) : Boolean(video?.still);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()} title={video ? "Upload a new version" : "Add to this project"} description={video ? <>This will be v{video.next} of <span className="font-medium text-ink">{video.title}</span>.</> : undefined} size="wide" quiet>
      <div className="space-y-3">
        <Drop
          disabled={busy}
          icon={<Film size={20} strokeWidth={1.75} />}
          label={file ? file.name : video ? (video.still ? "Choose a photo or a PDF" : "Choose a video") : "Choose a video, photo or PDF"}
          hint={file ? bytes(file.size) : video?.still ? `Up to ${LIMITS.pages} pages` : "Videos are converted to 720p on your computer first"}
          accept={video ? (video.still ? STILLS : VIDEOS) : `${VIDEOS},${STILLS}`}
          onFiles={([f]) => {
            if (!f) return;
            setFile(f);
            if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 80));
          }}
        />
        {!still && (<>
        <Drop
          disabled={busy}
          icon={<ListTree size={20} strokeWidth={1.75} />}
          label={timeline ? timeline.name : "Add its timeline (optional)"}
          hint={timeline ? timeline.summary : "OTIO or Final Cut Pro 7 XML, to see what changed"}
          accept={TIMELINE_ACCEPT}
          onFiles={([f]) => f && void pickTimeline(f)}
        />
        <Drop
          disabled={busy}
          multiple
          icon={<AudioLines size={20} strokeWidth={1.75} />}
          label={stems.length ? stems.map((f) => f.name).join(", ") : "Add separate audio (optional)"}
          hint={stems.length ? plural(stems.length, "track") : "Dialogue, music and effects, each on its own track"}
          accept={STEM_ACCEPT}
          onFiles={(list) => setStems(list.slice(0, 12))}
        />
        </>)}
        {!video && <Field label="Title" value={title} maxLength={80} disabled={busy} onChange={(e) => setTitle(e.target.value)} />}
        <Field label={video ? "What changed (optional)" : "Note (optional)"} value={note} maxLength={280} disabled={busy} placeholder={video ? "Tightened the intro, new music" : "First cut"} onChange={(e) => setNote(e.target.value)} />
        {step && (
          <div role="status">
            <div className="flex justify-between text-[13px] text-soft"><span>{step.label}</span><span className="tc">{Math.round(step.p * 100)}%</span></div>
            <Progress p={step.p} className="mt-2" />
            <p className="mt-2 text-[13px] text-faint">Keep this tab open until it finishes.</p>
          </div>
        )}
        <Foot onCancel={close}>
          <Button variant="primary" busy={busy} disabled={!file} onClick={() => void submit()}>{video ? `Upload v${video.next}` : "Upload"}</Button>
        </Foot>
      </div>
    </Dialog>
  );
}
