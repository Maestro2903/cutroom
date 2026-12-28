import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { Guide, Transcript } from "../shared/input";
import type { EventType, NoticeKind } from "../shared/live";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const created = () => time("created_at").notNull().default(sql`(unixepoch() * 1000)`);

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  handle: text("handle").notNull().unique(),
  bio: text("bio").notNull().default(""),
  notify: text("notify", { enum: ["all", "mine"] }).notNull().default("all"),
  emails: integer("emails", { mode: "boolean" }).notNull().default(true),
  createdAt: created(),
  updatedAt: time("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
});
const userId = (name = "user_id") => text(name).notNull().references(() => user.id, { onDelete: "cascade" });

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: time("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: created(),
  updatedAt: time("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: userId(),
}, (t) => [index("session_user").on(t.userId)]);

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: userId(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: created(),
  updatedAt: time("updated_at").notNull(),
}, (t) => [index("account_user").on(t.userId)]);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: created(),
  updatedAt: time("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [index("verification_identifier").on(t.identifier)]);

export const objects = sqliteTable("objects", {
  key: text("key").primaryKey(),
  ownerId: userId("owner_id"),
  projectId: text("project_id").notNull(),
  kind: text("kind", { enum: ["video", "poster", "timeline", "audio", "stem", "image", "clip", "file", "page"] }).notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  size: integer("size").notNull(),
  uploadId: text("upload_id"),
  ready: integer("ready", { mode: "boolean" }).notNull().default(false),
  createdAt: created(),
}, (t) => [index("objects_owner").on(t.ownerId), index("objects_created").on(t.createdAt)]);

export const teams = sqliteTable("teams", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: created(),
});
export const teamMembers = sqliteTable("team_members", {
  teamId: text("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: userId(),
  role: text("role", { enum: ["owner", "editor", "reviewer"] }).notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.teamId, t.userId] }), index("team_members_user").on(t.userId)]);
export const teamInvites = sqliteTable("team_invites", {
  token: text("token").primaryKey(),
  teamId: text("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["editor", "reviewer"] }).notNull(),
  expiresAt: time("expires_at").notNull(),
}, (t) => [index("team_invites_team").on(t.teamId)]);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  teamId: text("team_id").references(() => teams.id, { onDelete: "set null" }),
  limited: integer("limited", { mode: "boolean" }).notNull().default(false),
  ownerId: userId("owner_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  visibility: text("visibility", { enum: ["private", "public"] }).notNull().default("private"),
  isTemplate: integer("is_template", { mode: "boolean" }).notNull().default(false),
  meeting: text("meeting"),
  forkedFrom: text("forked_from").references((): AnySQLiteColumn => projects.id, { onDelete: "set null" }),
  createdAt: created(),
  updatedAt: time("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [index("projects_owner").on(t.ownerId, t.updatedAt), index("projects_public").on(t.visibility, t.updatedAt), index("projects_team").on(t.teamId)]);
const projectId = () => text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" });

export const members = sqliteTable("members", {
  projectId: projectId(),
  userId: userId(),
  role: text("role", { enum: ["editor", "reviewer"] }).notNull(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("members_user").on(t.userId)]);

export const stars = sqliteTable("stars", {
  projectId: projectId(),
  userId: userId(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("stars_user").on(t.userId)]);

export const folders = sqliteTable("folders", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  parentId: text("parent_id").references((): AnySQLiteColumn => folders.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: created(),
}, (t) => [index("folders_project").on(t.projectId)]);

export const videos = sqliteTable("videos", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  title: text("title").notNull(),
  folderId: text("folder_id").references(() => folders.id, { onDelete: "set null" }),
  status: text("status", { enum: ["progress", "review", "changes", "approved"] }).notNull().default("review"),
  dueAt: time("due_at"),
  dueTold: integer("due_told", { mode: "boolean" }).notNull().default(false),
  createdAt: created(),
  deletedAt: time("deleted_at"),
}, (t) => [index("videos_project").on(t.projectId, t.createdAt), index("videos_due").on(t.dueAt)]);
const videoId = () => text("video_id").notNull().references(() => videos.id, { onDelete: "cascade" });

export const versions = sqliteTable("versions", {
  id: text("id").primaryKey(),
  videoId: videoId(),
  number: integer("number").notNull(),
  message: text("message").notNull().default(""),
  mediaKey: text("media_key").notNull(),
  posterKey: text("poster_key"),
  stripKey: text("strip_key"),
  timelineKey: text("timeline_key"),
  audio: text("audio", { mode: "json" }).$type<{ peaks: number[] | null; stems: { name: string; key: string; peaks: number[] }[] }>(),
  pages: text("pages", { mode: "json" }).$type<{ key: string; w: number; h: number }[]>(),
  transcript: text("transcript", { mode: "json" }).$type<Transcript>(),
  rateNum: integer("rate_num").notNull(),
  rateDen: integer("rate_den").notNull(),
  frames: integer("frames").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [uniqueIndex("versions_number").on(t.videoId, t.number)]);
const versionId = () => text("version_id").notNull().references(() => versions.id, { onDelete: "cascade" });

export const comments = sqliteTable("comments", {
  id: text("id").primaryKey(),
  videoId: videoId(),
  versionId: versionId(),
  parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, { onDelete: "cascade" }),
  frame: integer("frame"),
  endFrame: integer("end_frame"),
  atMs: integer("at_ms"),
  endMs: integer("end_ms"),
  body: text("body").notNull(),
  drawing: text("drawing", { mode: "json" }),
  pin: text("pin", { mode: "json" }).$type<[number, number]>(),
  audioKey: text("audio_key"),
  clipKey: text("clip_key"),
  guide: text("guide", { mode: "json" }).$type<Guide>(),
  imageSize: text("image_size", { mode: "json" }).$type<[number, number]>(),
  imageKey: text("image_key"),
  assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
  authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
  guestName: text("guest_name"),
  internal: integer("internal", { mode: "boolean" }).notNull().default(false),
  resolvedAt: time("resolved_at"),
  deletedAt: time("deleted_at"),
  createdAt: created(),
}, (t) => [index("comments_video").on(t.videoId, t.createdAt), index("comments_parent").on(t.parentId)]);

export const reviews = sqliteTable("reviews", {
  versionId: versionId(),
  userId: userId(),
  state: text("state", { enum: ["approved", "changes"] }).notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.versionId, t.userId] })]);

export const reactions = sqliteTable("reactions", {
  commentId: text("comment_id").notNull().references(() => comments.id, { onDelete: "cascade" }),
  userId: userId(),
  emoji: text("emoji").notNull(),
}, (t) => [primaryKey({ columns: [t.commentId, t.userId, t.emoji] })]);

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  videoId: text("video_id").references(() => videos.id, { onDelete: "set null" }),
  atMs: integer("at_ms"),
  authorId: userId("author_id"),
  body: text("body").notNull(),
  imageSize: text("image_size", { mode: "json" }).$type<[number, number]>(),
  clipKey: text("clip_key"),
  audioKey: text("audio_key"),
  sound: text("sound", { mode: "json" }).$type<{ length: number; wave: number[] }>(),
  imageKey: text("image_key"),
  replyTo: text("reply_to"),
  editedAt: time("edited_at"),
  createdAt: created(),
}, (t) => [index("messages_project").on(t.projectId, t.createdAt), index("messages_image").on(t.imageKey)]);
export const messageReactions = sqliteTable("message_reactions", {
  messageId: text("message_id").notNull().references(() => messages.id, { onDelete: "cascade" }),
  userId: userId(),
  emoji: text("emoji").notNull(),
}, (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })]);
export const chatReads = sqliteTable("chat_reads", {
  projectId: projectId(),
  userId: userId(),
  readAt: time("read_at").notNull(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] })]);

export const notices = sqliteTable("notices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  kind: text("kind").$type<NoticeKind>().notNull(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  teamId: text("team_id").references(() => teams.id, { onDelete: "cascade" }),
  videoId: text("video_id"),
  commentId: text("comment_id"),
  actorName: text("actor_name").notNull(),
  actorImage: text("actor_image"),
  body: text("body").notNull().default(""),
  readAt: time("read_at"),
  emailedAt: time("emailed_at"),
  createdAt: created(),
}, (t) => [index("notices_user").on(t.userId, t.id)]);

export const shares = sqliteTable("shares", {
  token: text("token").primaryKey(),
  videoId: videoId(),
  title: text("title"),
  canComment: integer("can_comment", { mode: "boolean" }).notNull().default(true),
  watermark: text("watermark"),
  canDownload: integer("can_download", { mode: "boolean" }).notNull().default(false),
  password: text("password"),
  expiresAt: time("expires_at"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index("shares_video").on(t.videoId)]);
export const linkViews = sqliteTable("link_views", {
  token: text("token").notNull().references(() => shares.token, { onDelete: "cascade" }),
  videoId: videoId(),
  viewer: text("viewer").notNull(),
  name: text("name"),
  reached: integer("reached").notNull().default(0),
  seconds: integer("seconds").notNull().default(0),
  openedAt: created(),
  seenAt: time("seen_at").notNull(),
}, (t) => [primaryKey({ columns: [t.token, t.videoId, t.viewer] })]);

export const hooks = sqliteTable("hooks", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  kind: text("kind", { enum: ["discord", "slack"] }).notNull(),
  url: text("url").notNull(),
  broken: integer("broken", { mode: "boolean" }).notNull().default(false),
  createdAt: created(),
}, (t) => [index("hooks_project").on(t.projectId)]);

export const logos = sqliteTable("logos", {
  id: text("id").primaryKey(),
  type: text("type", { enum: ["image/png", "image/webp"] }).notNull(),
  data: text("data").notNull(),
  updatedAt: time("updated_at").notNull(),
});

export const shareVideos = sqliteTable("share_videos", {
  token: text("token").notNull().references(() => shares.token, { onDelete: "cascade" }),
  videoId: videoId(),
  position: integer("position").notNull(),
}, (t) => [primaryKey({ columns: [t.token, t.videoId] }), index("share_videos_video").on(t.videoId)]);

export const edits = sqliteTable("edits", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  videoId: text("video_id").references(() => videos.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  data: text("data", { mode: "json" }).$type<unknown>().notNull(),
  rev: integer("rev").notNull().default(0),
  createdAt: created(),
  updatedAt: time("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [index("edits_project").on(t.projectId, t.updatedAt), index("edits_video").on(t.videoId)]);

export const editSaves = sqliteTable("edit_saves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  editId: text("edit_id").notNull().references(() => edits.id, { onDelete: "cascade" }),
  data: text("data", { mode: "json" }).$type<unknown>().notNull(),
  byName: text("by_name").notNull(),
  name: text("name"),
  createdAt: created(),
}, (t) => [index("edit_saves_edit").on(t.editId, t.id)]);

export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: projectId(),
  videoId: text("video_id"),
  type: text("type").$type<EventType>().notNull(),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  actorName: text("actor_name").notNull(),
  detail: text("detail", { mode: "json" }).$type<Record<string, string | number>>().notNull(),
  createdAt: created(),
}, (t) => [index("events_project").on(t.projectId, t.id), index("events_video").on(t.videoId, t.id)]);

export const files = sqliteTable("files", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  createdAt: created(),
}, (t) => [index("files_project").on(t.projectId), index("files_key").on(t.key)]);
