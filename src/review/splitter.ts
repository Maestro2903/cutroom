import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Stem, Version } from "@shared/api";
import { message } from "@/lib/format";
import { upload } from "@/lib/upload";
import type { SplitMode } from "@/split";

type Track = Omit<Stem, "url">;

export function useSplitter(version: Version, projectId: string | undefined, save: (tracks: Track[]) => Promise<unknown>) {
  const [job, setJob] = useState<{ version: string; step: string; p: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), [version.id]);
  useEffect(() => {
    if (!job) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", hold);
    return () => removeEventListener("beforeunload", hold);
  }, [Boolean(job)]);

  const start = async (mode: SplitMode) => {
    if (!projectId || job) return;
    const ctl = (abort.current = new AbortController());
    const show = (step: string, p: number) => setJob({ version: version.id, step, p });
    show("Loading", 0);
    try {
      const { hasGpu, split } = await import("@/split");
      const slow = !(await hasGpu());
      if (slow) toast("This browser has to split without the graphics card, so it takes much longer. Keep this tab open.", { duration: 9000 });
      const res = await fetch(version.url, { signal: ctl.signal });
      if (!res.ok) throw new Error("The video didn't load. Refresh and try again.");
      const tracks = await split(await res.blob(), mode, slow, show, ctl.signal);
      show("Splitting", 1);
      const saved = await Promise.all(tracks.map(async (t): Promise<Track> => ({ name: t.name, peaks: t.peaks, key: await upload("stem", t.blob, `${t.name}.m4a`, { projectId, signal: ctl.signal }) })));
      ctl.signal.throwIfAborted();
      await save(saved);
    } catch (e) {
      if (!ctl.signal.aborted) toast.error(message(e));
    } finally {
      if (abort.current === ctl) setJob(null);
    }
  };
  return { job: job?.version === version.id ? job : null, start: (mode: SplitMode) => void start(mode), cancel: () => { abort.current?.abort(); setJob(null); } };
}

export async function saveSound(url: string, name: string) {
  const [{ prepareStem }, video] = await Promise.all([import("@/lib/convert"), fetch(url).then((r) => r.blob())]);
  const { blob } = await prepareStem(new File([video], name));
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name}.m4a` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
