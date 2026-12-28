import { call } from "./api";
import { upload } from "./upload";
import { isPdf, isStill } from "./pages";
import { ownTracks, sendStems } from "@/review/stems";

export interface Sending {
  file: File;
  projectId: string;
  folderId?: string | null;
  videoId?: string;
  title?: string;
  message?: string;
  timeline?: { name: string; blob: Blob } | null;
  stems?: File[];
  signal: AbortSignal;
  onStep: (label: "Preparing" | "Uploading", p: number) => void;
}
export async function sendVideo({ file, projectId, folderId, videoId, title, message = "", timeline, stems = [], signal, onStep }: Sending): Promise<string> {
  if (isStill(file)) return sendStill({ file, projectId, folderId, videoId, title, message, signal, onStep });
  onStep("Preparing", 0);
  const { prepare } = await import("./convert");
  const ready = await prepare(file, (p) => onStep("Preparing", p), signal);
  signal.throwIfAborted();
  onStep("Uploading", 0);
  const at = { projectId, signal };
  const [mediaKey, posterKey, stripKey, timelineKey, tracks] = await Promise.all([
    upload("video", ready.video, file.name, { ...at, onProgress: (p) => onStep("Uploading", p) }),
    ready.poster && upload("poster", ready.poster, "poster.jpg", at),
    ready.strip && upload("poster", ready.strip, "strip.jpg", at),
    timeline && upload("timeline", timeline.blob, timeline.name, at),
    stems.length ? sendStems(stems, projectId, signal) : ownTracks(file, projectId, signal),
  ]);
  signal.throwIfAborted();
  const { video: _, poster: __, strip: ___, ...facts } = ready;
  return place({ file, projectId, folderId, videoId, title }, { mediaKey, posterKey, stripKey, timelineKey, stems: tracks, message, ...facts });
}
async function place({ file, projectId, folderId, videoId, title }: Pick<Sending, "file" | "projectId" | "folderId" | "videoId" | "title">, input: object): Promise<string> {
  if (videoId) {
    await call("POST", `/videos/${videoId}/versions`, input);
    return videoId;
  }
  const name = title?.trim() || file.name.replace(/\.[^.]+$/, "").slice(0, 80) || undefined;
  return (await call<{ id: string }>("POST", `/projects/${projectId}/videos`, { ...input, folderId, title: name })).id;
}

async function sendStill({ file, projectId, folderId, videoId, title, message, signal, onStep }: Sending): Promise<string> {
  onStep("Preparing", 0);
  const { readPages } = await import("./pages");
  const { pages, poster } = await readPages(file, (p) => onStep("Preparing", p), signal);
  signal.throwIfAborted();
  onStep("Uploading", 0);
  const at = { projectId, signal };
  const keys: string[] = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < pages.length) {
      const i = next++;
      keys[i] = await upload("page", pages[i]!.blob, `page ${i + 1}`, at);
      onStep("Uploading", ++done / pages.length);
    }
  };
  const [original, posterKey] = await Promise.all([isPdf(file) ? upload("file", file, file.name, at) : null, upload("poster", poster, "poster.jpg", at), ...Array.from({ length: 4 }, worker)]);
  signal.throwIfAborted();
  return place({ file, projectId, folderId, videoId, title }, {
    mediaKey: original ?? keys[0], posterKey, message, rate: { num: 1, den: 1 }, frames: pages.length, width: pages[0]!.w, height: pages[0]!.h,
    pages: pages.map(({ w, h }, i) => ({ key: keys[i], w, h })),
  });
}
