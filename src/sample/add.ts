import type { CommentInput } from "@shared/api";
import { ApiError, call } from "@/lib/api";
import { upload } from "@/lib/upload";
import { sample, timelines } from ".";

const file = async (url: string, type: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error("The sample didn't load. Try again.");
  return new Blob([await r.arrayBuffer()], { type });
};

const jpeg = async (url: string) => {
  const picture = await createImageBitmap(await file(url, "image/webp"));
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  canvas.getContext("2d")!.drawImage(picture, 0, 0, 1280, 720);
  return new Promise<Blob>((done, no) => canvas.toBlob((b) => (b ? done(b) : no(new Error("The sample didn't load. Try again."))), "image/jpeg", 0.86));
};

const asClient = async (token: string, path: string, data: CommentInput & { guestName: string }) => {
  const r = await fetch(`/api${path}`, { method: "POST", credentials: "omit", headers: { "content-type": "application/json", "x-share-token": token }, body: JSON.stringify(data) });
  const json = (await r.json().catch(() => null)) as { id: string; error?: string } | null;
  if (!r.ok || !json) throw new ApiError(json?.error ?? "Something went wrong. Try again.", r.status);
  return json.id;
};

async function fill(projectId: string) {
  let videoId = "";
  for (const [i, v] of sample.versions.entries()) {
    const send = async (kind: Parameters<typeof upload>[0], blob: Blob | Promise<Blob>, name: string) => upload(kind, await blob, name, { projectId });
    const [mediaKey, posterKey, stripKey, timelineKey, ...stems] = await Promise.all([
      send("video", file(v.url, "video/mp4"), `The Keeper v${v.number}.mp4`),
      send("poster", jpeg(v.poster!), "poster.jpg"),
      send("poster", file(v.strip!, "image/jpeg"), "strip.jpg"),
      send("timeline", new Blob([JSON.stringify(timelines[i])], { type: "application/json" }), "timeline.json"),
      ...v.stems.map((s) => send("stem", file(s.url, "audio/mp4"), `${s.name}.m4a`)),
    ]);
    const cut = {
      title: sample.title, message: v.message, mediaKey, posterKey, stripKey, timelineKey, peaks: v.peaks,
      stems: v.stems.map((s, n) => ({ name: s.name, key: stems[n]!, peaks: s.peaks })),
      rate: v.rate, frames: v.frames, width: v.width, height: v.height,
    };
    if (videoId) await call("POST", `/videos/${videoId}/versions`, cut);
    else videoId = (await call<{ id: string }>("POST", `/projects/${projectId}/videos`, cut)).id;
  }

  const { versions } = await call<{ versions: { id: string; number: number }[] }>("GET", `/videos/${videoId}`);
  const versionOf = (id: string) => versions.find((v) => `sample-${v.number}` === id)!.id;
  const { token } = await call<{ token: string }>("POST", `/projects/${projectId}/shares`, { ids: [videoId], canComment: true });
  const made = new Map<string, string>();
  try {
    for (const c of sample.comments) {
      const input: CommentInput = {
        versionId: versionOf(c.versionId), parentId: c.parentId ? made.get(c.parentId)! : null, frame: c.frame,
        atMs: c.frame === null ? null : Math.round((c.frame * 1000) / 24), body: c.body, drawing: c.drawing, pin: c.pin,
      };
      const path = `/videos/${videoId}/comments`;
      made.set(c.id, c.parentId ? (await call<{ id: string }>("POST", path, input)).id : await asClient(token, path, { ...input, guestName: c.author!.name }));
    }
  } finally {
    await call("DELETE", `/shares/${token}`);
  }
  for (const c of sample.comments) if (c.resolved && !c.parentId) await call("PATCH", `/comments/${made.get(c.id)}`, { resolved: true });
}

export async function addSample(): Promise<string> {
  const { id } = await call<{ id: string }>("POST", "/projects", { name: "The Keeper", description: "A short film in two versions, with comments from a client." });
  try {
    await fill(id);
  } catch (e) {
    await call("DELETE", `/projects/${id}`).catch(() => {});
    throw e;
  }
  return id;
}
