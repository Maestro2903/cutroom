import { z } from "zod";

const unit = z.number().min(0).max(1);

export const strokeSchema = z.object({
  tool: z.enum(["pen", "arrow", "box"]),
  color: z.enum(["#ffffff", "#f4452f", "#ffd23f", "#56c98d", "#6aa5f5"]),
  points: z.array(z.tuple([unit, unit])).min(2).max(400),
});
export type Stroke = z.infer<typeof strokeSchema>;

const imageSize = z.tuple([z.number().int().min(1).max(20_000), z.number().int().min(1).max(20_000)]).nullable().default(null);
export const guideSchema = z.object({
  length: z.number().int().min(0).max(400_000),
  moves: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0), z.boolean()])).max(3000),
  strokes: z.array(z.object({ at: z.number().int().min(0), stroke: strokeSchema })).max(60),
  wave: z.array(z.number().int().min(0).max(99)).max(80).default([]),
});
export type Guide = z.infer<typeof guideSchema>;
export const REACTIONS = ["👍", "❤️", "🔥", "😂", "👀", "✅"] as const;

export const name = z.string().trim().min(1, "Add a name").max(80);

export const projectInput = z.object({ name, description: z.string().trim().max(280).default(""), teamId: z.string().max(40).nullable().default(null) });
export const projectPatch = z
  .object({ name, description: z.string().trim().max(280), visibility: z.enum(["private", "public"]), isTemplate: z.boolean(), teamId: z.string().max(40).nullable(), limited: z.boolean() })
  .partial();
export const profilePatch = z
  .object({
    name,
    bio: z.string().trim().max(160),
    notify: z.enum(["all", "mine"]),
    emails: z.boolean(),
    handle: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/, "Use 3 to 30 lowercase letters, numbers or hyphens"),
  })
  .partial();
export const uploadInput = z.object({
  projectId: z.string(),
  videoId: z.string().optional(),
  kind: z.enum(["video", "poster", "timeline", "audio", "stem", "image", "clip", "file", "page"]),
  name: z.string().trim().min(1).max(200),
  type: z.string().max(100).default(""),
  size: z.number().int().positive(),
});
const peaks = z.array(z.number().int().min(0).max(99)).max(1200);
export const stemInput = z.object({ name: z.string().trim().min(1).max(40), key: z.string(), peaks });
export const stemsInput = z.object({ stems: z.array(stemInput).max(12, "A version can have up to 12 audio tracks") });
export const extrasInput = z.object({ stripKey: z.string().nullable().default(null), peaks: peaks.nullable().default(null) });
export const versionInput = z.object({
  folderId: z.string().max(40).nullable().optional(),
  title: name.optional(),
  message: z.string().trim().max(280).default(""),
  mediaKey: z.string(),
  posterKey: z.string().nullable().default(null),
  stripKey: z.string().nullable().default(null),
  timelineKey: z.string().nullable().default(null),
  peaks: peaks.nullable().default(null),
  stems: stemsInput.shape.stems.default([]),
  pages: z.array(z.object({ key: z.string().max(60), w: z.number().int().min(1).max(20_000), h: z.number().int().min(1).max(20_000) })).min(1).max(50).nullable().default(null),
  rate: z.object({ num: z.number().int().positive().max(1_000_000), den: z.number().int().positive().max(1001) }),
  frames: z.number().int().positive().max(5_000_000),
  width: z.number().int().positive().max(16384),
  height: z.number().int().positive().max(16384),
});
export const messageInput = z.object({ nonce: z.string().regex(/^[\w-]{8,40}$/), imageSize, body: z.string().trim().max(4000).default(""), imageKey: z.string().nullable().default(null), clipKey: z.string().nullable().default(null), audioKey: z.string().nullable().default(null), sound: z.object({ length: z.number().int().min(0).max(400_000), wave: z.array(z.number().int().min(0).max(99)).max(80) }).nullable().default(null), replyTo: z.string().max(40).nullable().default(null), videoId: z.string().max(40).nullable().default(null), atMs: z.number().int().min(0).nullable().default(null) }).refine((m) => m.body || m.imageKey || m.clipKey || m.audioKey, "Write something first");
export const commentInput = z
  .object({
    versionId: z.string(),
    parentId: z.string().nullable().default(null),
    frame: z.number().int().min(0).nullable().default(null),
    endFrame: z.number().int().min(0).nullable().default(null),
    atMs: z.number().int().min(0).nullable().default(null),
    endMs: z.number().int().min(0).nullable().default(null),
    body: z.string().trim().max(4000).default(""),
    drawing: z.array(strokeSchema).max(40).nullable().default(null),
    pin: z.tuple([unit, unit]).nullable().default(null),
    audioKey: z.string().nullable().default(null),
    clipKey: z.string().nullable().default(null),
    guide: guideSchema.nullable().default(null),
    imageKey: z.string().nullable().default(null),
    imageSize,
    assigneeId: z.string().nullable().default(null),
    guestName: z.string().trim().min(1).max(60).optional(),
    internal: z.boolean().default(false),
  })
  .refine((c) => c.body || c.drawing?.length || c.pin || c.audioKey || c.clipKey || c.imageKey, "Write something, draw or record a comment")
  .refine((c) => c.endFrame === null || (c.frame !== null && c.endFrame > c.frame), "The range ends before it starts");
export type CommentInput = z.input<typeof commentInput>;

export const STATUSES = ["progress", "review", "changes", "approved"] as const;
export type Status = (typeof STATUSES)[number];
const some = z.array(z.string().max(40)).min(1).max(200);
export const folderInput = z.object({ name, parentId: z.string().max(40).nullable().default(null) });
export const bulkInput = z.object({ ids: some, folderId: z.string().max(40).nullable().optional(), status: z.enum(STATUSES).optional(), deleted: z.boolean().optional() });
export const shareInput = z.object({
  ids: some,
  title: z.string().trim().max(80).default(""),
  watermark: z.string().trim().max(60).default(""),
  canComment: z.boolean().default(true),
  canDownload: z.boolean().default(false),
  password: z.string().trim().max(80).default(""),
  days: z.number().int().min(1).max(365).nullable().default(null),
});
export const transcriptInput = z.object({ language: z.string().max(8), words: z.array(z.tuple([z.string().max(120), z.number().min(0), z.number().min(0)])).max(30_000) });
export type Transcript = z.infer<typeof transcriptInput>;
export const seenInput = z.object({ viewer: z.string().regex(/^[\w-]{8,40}$/), name: z.string().trim().max(60).default(""), videoId: z.string().max(40), reached: z.number().int().min(0).max(100), seconds: z.number().int().min(0).max(86_400) });
