import type { Comment, CommentInput, Person, VideoDetail } from "@shared/api";
import { sample } from ".";
import { whole } from "./files";

const you: Person = { id: "you", name: "You", handle: "you", image: null };
let comments: Comment[] = sample.comments;
const gone = new Map<string, Comment>();
let made = 0;

const ready = new Map<string, string>();

export const current = (): VideoDetail => ({
  ...sample,
  comments,
  versions: sample.versions.map((v) => ({
    ...v,
    url: ready.get(v.url) ?? `${v.url}#loading`,
    stems: v.stems.map((s) => ({ ...s, url: ready.get(s.url) ?? s.url, key: ready.has(s.url) ? `${s.key}-ready` : s.key })),
  })),
});

export async function load(changed: () => void) {
  for (const v of [...sample.versions].reverse()) {
    if (ready.has(v.url)) continue;
    const urls = [v.url, ...v.stems.map((s) => s.url)];
    const files = await Promise.all(urls.map((u) => whole(u).catch(() => u)));
    urls.forEach((u, i) => ready.set(u, files[i]!));
    changed();
  }
}

export function answer(method: string, path: string, data: unknown): unknown {
  const [, kind, id, action] = path.split("/");
  if (kind === "videos" && method === "POST") {
    const input = data as CommentInput;
    const comment: Comment = {
      id: `try-${++made}`,
      versionId: input.versionId,
      parentId: input.parentId ?? null,
      frame: input.parentId ? null : (input.frame ?? null),
      endFrame: input.endFrame ?? null,
      atMs: input.atMs ?? null,
      endMs: input.endMs ?? null,
      body: (input.body ?? "").trim(),
      drawing: input.drawing ?? null,
      pin: input.pin ?? null,
      audioUrl: input.audioKey ?? null,
      clipUrl: input.clipKey ?? null,
      guide: (input.guide as Comment["guide"]) ?? null,
      imageUrl: input.imageKey ?? null,
      imageSize: input.imageSize ?? null,
      assignee: null,
      reactions: [],
      author: you,
      guestName: null,
      hue: comments.reduce((n, c) => Math.max(n, c.hue + 1), 0),
      internal: false,
      resolved: false,
      createdAt: Date.now(),
      mine: true,
    };
    comments = [...comments, comment];
    return { id: comment.id, told: [] };
  }
  const found = comments.find((c) => c.id === id) ?? gone.get(id ?? "");
  if (kind !== "comments" || !found) return { ok: true };
  if (action === "restore") {
    if (gone.delete(found.id)) comments = [...comments, found];
  } else if (method === "DELETE") {
    gone.set(found.id, found);
    comments = comments.filter((c) => c.id !== found.id);
  } else if (method === "PATCH") {
    comments = comments.map((c) => (c.id === found.id ? { ...c, ...(data as Partial<Comment>) } : c));
  }
  return { ok: true };
}
