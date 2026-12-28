import { useSyncExternalStore } from "react";
import { queryClient } from "./api";
import { message } from "./format";
import { isStill } from "./pages";
import { sendVideo } from "./send";

export interface Job {
  id: number;
  name: string;
  state: "waiting" | "Preparing" | "Uploading" | "done" | "failed";
  p: number;
  error?: string;
  videoId?: string;
}
interface Work extends Job {
  file: File;
  projectId: string;
  folderId: string | null;
  onto?: string;
  timeline?: File;
  ctl: AbortController;
}
let work: Work[] = [];
let shown: Job[] = [];
let next = 1;
let running = false;
const listeners = new Set<() => void>();
const changed = () => {
  shown = work.map(({ id, name, state, p, error, videoId }) => ({ id, name, state, p, error, videoId }));
  listeners.forEach((fn) => fn());
};
const set = (w: Work, change: Partial<Work>) => (Object.assign(w, change), changed());

async function run() {
  if (running) return;
  running = true;
  for (let w = work.find((x) => x.state === "waiting"); w; w = work.find((x) => x.state === "waiting")) {
    const job = w;
    try {
      const timeline = job.timeline && (await (await import("@/review/upload-dialog")).readTimeline(job.timeline).then((t) => ({ name: job.timeline!.name, blob: t.blob }), () => null));
      const videoId = await sendVideo({ timeline, file: job.file, projectId: job.projectId, folderId: job.folderId, videoId: job.onto, signal: job.ctl.signal, onStep: (state, p) => set(job, { state, p }) });
      set(job, { state: "done", p: 1, videoId });
      for (const key of [["project", job.projectId], ["video", videoId], ["projects"], ["me"]]) void queryClient.invalidateQueries({ queryKey: key });
    } catch (e) {
      if (job.ctl.signal.aborted) work = work.filter((x) => x !== job);
      else Object.assign(job, { state: "failed", error: message(e) });
      changed();
    }
  }
  running = false;
}
export const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|mxf)$/i;
export const TIMELINE = /\.(otio|xml)$/i;
export const isVideo = (f: File) => f.type.startsWith("video/") || VIDEO.test(f.name);
export const canReviewFile = (f: File) => isVideo(f) || isStill(f);

const stem = (f: File) => f.name.replace(/\.[^.]+$/, "").toLowerCase();
export function enqueue(all: File[], projectId: string, folderId: string | null, onto?: string) {
  const files = all.filter(canReviewFile).slice(0, onto ? 1 : undefined);
  const timelines = all.filter((f) => TIMELINE.test(f.name));
  work = [...work, ...files.map((file) => ({ timeline: timelines.find((t) => stem(t) === stem(file)), id: next++, name: file.name, state: "waiting" as const, p: 0, file, projectId, folderId, onto, ctl: new AbortController() }))];
  changed();
  void run();
}
export const queue = {
  cancel(id: number) {
    const w = work.find((x) => x.id === id);
    w?.ctl.abort();
    if (w?.state === "waiting" || w?.state === "failed") work = work.filter((x) => x !== w);
    changed();
  },
  retry(id: number) {
    const w = work.find((x) => x.id === id);
    if (w) set(w, { state: "waiting", p: 0, error: undefined, ctl: new AbortController() });
    void run();
  },
  clear() {
    work = work.filter((w) => w.state !== "done" && w.state !== "failed");
    changed();
  },
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const useQueue = () => useSyncExternalStore(subscribe, () => shown);
addEventListener("beforeunload", (e) => work.some((w) => !["done", "failed"].includes(w.state)) && e.preventDefault());
