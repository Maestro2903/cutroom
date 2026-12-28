import type { CommentInput, Guide, Status, Stroke, Transcript } from "./input";

import type { EventType, NoticeKind } from "./live";

export type { CommentInput, Guide, Status, Stroke, Transcript };
export { REACTIONS, STATUSES } from "./input";

export const BRAND = "Cutroom";

export const LIMITS = {
  part: 8 * 1024 * 1024,
  video: 500_000_000,
  poster: 900_000,
  timeline: 3_000_000,
  audio: 6_000_000,
  stem: 40_000_000,
  image: 8_000_000,
  clip: 80_000_000,
  file: 50_000_000,
  page: 6_000_000,
  logo: 90_000,
  pages: 50,
} as const;

export type Role = "owner" | "editor" | "reviewer" | "viewer" | "guest";
export interface Person {
  id: string;
  name: string;
  handle: string;
  image: string | null;
}
export interface Me extends Person {
  email: string;
  bio: string;
  notify: "all" | "mine";
  emails: boolean;
  logo: string | null;
  usedBytes: number;
  limitBytes: number;
}
export interface Cut {
  poster: string | null;
  strip: string | null;
  width: number;
  height: number;
}
export type TeamRole = "owner" | "editor" | "reviewer";
export interface TeamCard {
  id: string;
  name: string;
  role: TeamRole;
  people: number;
  logo: string | null;
}
export interface TeamDetail {
  id: string;
  name: string;
  role: TeamRole;
  members: (Person & { role: TeamRole })[];
}
export interface Invite {
  id: string;
  name: string;
  role: TeamRole;
  people: number;
  logo: string | null;
  faces: { name: string; image: string | null }[];
  already: boolean;
}
export interface ProjectCard {
  id: string;
  teamId: string | null;
  limited: boolean;
  name: string;
  description: string;
  visibility: "private" | "public";
  isTemplate: boolean;
  owner: Person;
  updatedAt: number;
  stars: number;
  starred: boolean;
  videoCount: number;
  fileCount: number;
  cuts: Cut[];
}
export type ReviewState = "approved" | "changes" | "open";
export interface VideoCard {
  id: string;
  title: string;
  versions: number;
  openNotes: number;
  notes: number;
  folderId: string | null;
  status: Status;
  author: string | null;
  createdAt: number;
  dueAt: number | null;
  pages: number | null;
  forMe: boolean;
  cut: Cut;
  frames: number;
  rate: { num: number; den: number };
  updatedAt: number;
  history: { number: number; message: string; author: string | null; cut: Cut; state: ReviewState; createdAt: number }[];
}
export interface HistoryItem {
  id: number;
  type: EventType;
  videoId: string | null;
  videoTitle: string | null;
  by: string;
  image: string | null;
  detail: Record<string, string | number>;
  at: number;
}
export interface Trash {
  videos: { id: string; title: string; cut: Cut; deletedAt: number }[];
}
export interface ProjectFile {
  id: string;
  name: string;
  size: number;
  url: string;
  createdAt: number;
}
export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
}
export interface Found {
  projects: { id: string; name: string }[];
  folders: { id: string; projectId: string; name: string }[];
  videos: { id: string; projectId: string; title: string; folder: string | null; status: Status }[];
}
export interface ShareLink {
  token: string;
  title: string | null;
  videoIds: string[];
  canComment: boolean;
  canDownload: boolean;
  watermark: string | null;
  locked: boolean;
  expiresAt: number | null;
  createdAt: number;
  opened: number;
  lastOpened: number | null;
}
export interface LinkView { viewer: string; name: string | null; videoId: string; title: string; reached: number; seconds: number; pages: boolean; seenAt: number }
export interface Hook { id: string; kind: "discord" | "slack"; broken: boolean; createdAt: number }
export interface Gif { id: string; title: string; preview: string; url: string; w: number; h: number }
export interface Brand { name: string; logo: string }
export interface SharedList {
  title: string;
  by: string;
  brand: Brand | null;
  items: { id: string; title: string; cut: Cut; frames: number; rate: { num: number; den: number }; status: Status; version: number; notes: number; pages: number | null }[];
}
export interface ProjectDetail extends ProjectCard {
  folders: Folder[];
  shares: ShareLink[];
  meeting: string | null;
  role: Role;
  forkedFrom: { id: string; name: string } | null;
  videos: VideoCard[];
  files: ProjectFile[];
  members: (Person & { role: TeamRole; viaTeam: boolean })[];
  team: { id: string; name: string; people: number } | null;
}
export interface Stem {
  name: string;
  key: string;
  url: string;
  peaks: number[];
}
export interface Version {
  id: string;
  number: number;
  message: string;
  url: string;
  poster: string | null;
  strip: string | null;
  peaks: number[] | null;
  stems: Stem[];
  timelineUrl: string | null;
  hasTimeline: boolean;
  hasTranscript: boolean;
  pages: { url: string; w: number; h: number }[] | null;
  rate: { num: number; den: number };
  frames: number;
  width: number;
  height: number;
  author: Person | null;
  createdAt: number;
  reviews: { person: Person; state: "approved" | "changes" }[];
}
export interface Comment {
  id: string;
  versionId: string;
  parentId: string | null;
  frame: number | null;
  endFrame: number | null;
  atMs: number | null;
  endMs: number | null;
  body: string;
  drawing: Stroke[] | null;
  pin: [number, number] | null;
  audioUrl: string | null;
  clipUrl: string | null;
  guide: Guide | null;
  imageUrl: string | null;
  imageSize: [number, number] | null;
  assignee: Person | null;
  reactions: { emoji: string; names: string[]; mine: boolean }[];
  author: Person | null;
  guestName: string | null;
  hue: number;
  internal: boolean;
  resolved: boolean;
  createdAt: number;
  mine: boolean;
}
export interface VideoDetail {
  id: string;
  status: Status;
  title: string;
  role: Role;
  canComment: boolean;
  hue: number;
  folder: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
  versions: Version[];
  comments: Comment[];
  people: Person[];
  canDownload: boolean;
  watermark: string | null;
  dueAt: number | null;
  brand: Brand | null;
}
export interface Message {
  id: string;
  nonce?: string;
  author: Person;
  body: string;
  image: string | null;
  imageSize: [number, number] | null;
  recording: { url: string; camera: boolean; length: number; wave: number[] } | null;
  reply: { id: string; name: string; body: string } | null;
  videoId: string | null;
  videoTitle: string | null;
  atMs: number | null;
  edited: boolean;
  at: number;
  reactions: { emoji: string; ids: string[] }[];
  state?: "sending" | "failed";
}
export interface Chat {
  messages: Message[];
  more: boolean;
  reads: Record<string, number>;
  people: Person[];
}
export interface Notice {
  id: number;
  kind: NoticeKind;
  projectId: string | null;
  projectName: string;
  teamId: string | null;
  videoId: string | null;
  videoTitle: string | null;
  commentId: string | null;
  by: string;
  image: string | null;
  body: string;
  read: boolean;
  at: number;
}

export const STRIP_CELLS = 48;

export const canEdit = (r: Role) => r === "owner" || r === "editor";
export const canReview = (r: Role) => canEdit(r) || r === "reviewer";
