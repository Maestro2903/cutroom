import { z } from "zod";
import type { Message } from "./api";
import { strokeSchema } from "./input";

const place = z.object({
  on: z.enum(["picture", "timeline", "tracks"]),
  x: z.number().finite(),
  y: z.number().min(-10_000).max(10_000),
});
export type Place = z.infer<typeof place>;

export const fromClient = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("me"),
    video: z.string().max(40).nullable().optional(),
    version: z.string().max(40).nullable().optional(),
    frame: z.number().int().min(0).optional(),
    playing: z.boolean().optional(),
    typing: z.boolean().optional(),
    chatting: z.boolean().optional(),
    picked: z.array(z.string().max(40)).max(40).optional(),
  }),
  z.object({ t: z.literal("cursor"), at: place.nullable() }),
  z.object({ t: z.literal("ink"), strokes: z.array(strokeSchema).max(41) }),
]);
export type FromClient = z.infer<typeof fromClient>;

export interface Peer {
  id: string;
  user: string;
  name: string;
  image: string | null;
  color: number;
  video: string | null;
  version: string | null;
  frame: number;
  playing: boolean;
  typing: boolean;
  chatting?: boolean;
  picked?: string[];
}

export type EventType =
  | "project.created" | "project.renamed" | "project.shared" | "project.forked"
  | "member.added" | "member.removed" | "file.added" | "file.removed"
  | "video.added" | "video.renamed" | "video.deleted" | "video.restored"
  | "version.added" | "version.restored" | "version.timeline" | "version.audio"
  | "note.added" | "note.replied" | "note.done" | "note.reopened" | "note.edited" | "note.deleted" | "note.restored"
  | "review.approved" | "review.changes" | "review.cleared"
  | "edit.started" | "edit.deleted" | "edit.restored"
  | "video.status" | "video.moved" | "version.stacked" | "version.split" | "folder.added" | "folder.removed"
  | "meeting.set" | "meeting.removed"
  | "link.created" | "link.removed" | "hook.added" | "hook.removed" | "video.due";

export type NoticeKind = "chat" | "mention" | "assigned" | "note" | "reply" | "done" | "approved" | "changes" | "version" | "added" | "call" | "team" | "opened" | "due";

export type FromServer =
  | { t: "ended" }
  | { t: "notice" }
  | { t: "fresh" }
  | { t: "chat"; op: "new" | "change"; message: Message }
  | { t: "chat"; op: "gone"; id: string }
  | { t: "read"; user: string; at: number }
  | { t: "hello"; you: string; peers: Peer[] }
  | { t: "peer"; peer: Peer }
  | { t: "left"; id: string }
  | { t: "cursor"; id: string; at: Place | null }
  | { t: "ink"; id: string; strokes: z.infer<typeof strokeSchema>[] }
  | { t: "changed"; type: EventType; video: string | null; by: string | null; name: string; detail: Record<string, string | number> };
