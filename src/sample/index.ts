import type { Comment, Person, Version, VideoDetail } from "@shared/api";
import type { Clip, Timeline } from "@shared/timeline";
import peaks from "./peaks.json";

const rate = { num: 24, den: 1 };
export const shots = {
  drone: "Above the light",
  island: "Headland",
  boat: "Boat out",
  rocks: "Storm",
  sea: "Open water",
  lamp: "Lamp",
  dusk: "Last light",
} as const;
export type Shot = keyof typeof shots;
type Cut = [shot: Shot, from: number, to: number];

const lay = (cut: Cut[]): (Clip & { shot: Shot })[] => {
  let t = 0;
  return cut.map(([shot, from, to], i) => {
    const start = t;
    t += to - from;
    return { shot, id: `v1-${i}`, name: shots[shot], media: `${shot}.mov`, start, end: t, in: from, out: to, speed: 1, enabled: true };
  });
};
export const first = lay([["island", 0, 110], ["boat", 0, 96], ["rocks", 0, 110], ["sea", 0, 72], ["lamp", 0, 96], ["dusk", 0, 96]]);
export const second = lay([["drone", 0, 72], ["island", 24, 110], ["rocks", 0, 84], ["boat", 0, 96], ["lamp", 0, 96], ["dusk", 0, 96]]);

const timeline = (clips: Clip[], titleAt: number): Timeline => {
  const duration = clips.at(-1)!.end;
  return {
    name: "The Keeper",
    rate,
    duration,
    tracks: [
      { kind: "video", index: 1, clips },
      { kind: "video", index: 2, clips: [{ id: "v2-0", name: "Title card", media: "title.png", start: titleAt, end: titleAt + 60, in: 0, out: 60, speed: 1, enabled: true }] },
    ],
  };
};
export const timelines: [Timeline, Timeline] = [timeline(first, 24), timeline(second, 72)];

const mara: Person = { id: "mara", name: "Mara Lind", handle: "mara", image: null };
const ana: Person = { id: "ana", name: "Ana Costa", handle: "ana", image: null };
const tomas: Person = { id: "tomas", name: "Tomas Reyes", handle: "tomas", image: null };
const day = 86_400_000;
const now = Date.now();

const version = (n: 1 | 2, frames: number, message: string, rest: Partial<Version>): Version => {
  const p = peaks[`v${n}`];
  return {
    id: `sample-${n}`,
    number: n,
    message,
    url: `/sample/v${n}.mp4`,
    poster: `/sample/shot-${n === 1 ? "island" : "drone"}.webp`,
    strip: `/sample/v${n}-strip.jpg`,
    peaks: p.mix,
    stems: (["Music", "Effects", "Sea"] as const).map((name) => ({ name, key: `${n}-${name}`, url: `/sample/v${n}-${name.toLowerCase()}.m4a`, peaks: p[name] })),
    timelineUrl: `sample:${n}`,
    hasTimeline: true, hasTranscript: false, pages: null,
    rate,
    frames,
    width: 1280,
    height: 720,
    author: tomas,
    createdAt: now - (3 - n) * day,
    reviews: [],
    ...rest,
  };
};
const HUES = ["ana", "mara", "you", "tomas"];
const note = (id: string, on: 1 | 2, frame: number, author: Person, body: string, rest: Partial<Comment> = {}): Comment => ({
  id, versionId: `sample-${on}`, parentId: null, hue: HUES.indexOf(author.id), frame, endFrame: null, body, drawing: null, pin: null, atMs: null, endMs: null, imageSize: null, internal: false, audioUrl: null, clipUrl: null, guide: null, imageUrl: null, assignee: null, reactions: [], author, guestName: null, resolved: false, createdAt: now - (3 - on) * day + frame * 1000, mine: false, ...rest,
});

const ring = (x: number, y: number, rx: number, ry: number): [number, number][] =>
  Array.from({ length: 44 }, (_, i) => {
    const a = -1.9 + (i / 43) * 6.75;
    const wobble = 0.96 + 0.045 * Math.sin(a * 2.3) + 0.02 * Math.sin(a * 5.1) + i * 0.0028;
    return [x + Math.cos(a) * rx * wobble, y + Math.sin(a) * ry * wobble];
  });

export const sample: VideoDetail = {
  id: "sample",
  title: "The Keeper",
  role: "viewer", status: "review", folder: null,
  canComment: true, hue: 2,
  people: [],
  canDownload: false,
  watermark: null, dueAt: null, brand: null,
  project: null,
  versions: [
    version(1, 580, "First assembly", { reviews: [{ person: mara, state: "changes" }] }),
    version(2, 530, "Opens from the air, storm before the boat, open water out", {}),
  ],
  comments: [
    note("a", 1, 52, ana, "Takes a second too long to get going. Could we open wider?", { resolved: true }),
    note("b", 1, 150, mara, "Show the storm before the boat, so we know what they are sailing into.", { resolved: true, drawing: [{ tool: "pen", color: "#ffd23f", points: ring(0.71, 0.62, 0.19, 0.33) }] }),
    note("b1", 1, 0, tomas, "Swapped them in v2.", { parentId: "b", frame: null }),
    note("c", 1, 350, mara, "Pretty, but we've already seen the sea.", { resolved: true }),
    note("d", 1, 436, ana, "Hold here until the lens comes all the way round.", { pin: [0.89, 0.46] }),
    note("e", 2, 30, mara, "Yes. This is the opening. Keep the light in the middle.", { drawing: [{ tool: "pen", color: "#ffd23f", points: ring(0.467, 0.47, 0.055, 0.15) }] }),
  ],
};
