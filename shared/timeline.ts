import { fps, type Rate } from "./timecode";

export interface Clip {
  id: string;
  name: string;
  media: string;
  start: number;
  end: number;
  in: number;
  out: number;
  speed: number;
  enabled: boolean;
}
export interface Track {
  kind: "video" | "audio";
  index: number;
  clips: Clip[];
}
export interface Timeline {
  name: string;
  rate: Rate;
  duration: number;
  tracks: Track[];
}

export type ChangeType = "added" | "removed" | "trimmed" | "moved" | "retimed" | "toggled";
export interface Change {
  type: ChangeType;
  kind: Track["kind"];
  track: number;
  before?: Clip;
  after?: Clip;
  head?: number;
  tail?: number;
}
export interface Diff {
  changes: Change[];
  counts: Record<ChangeType, number>;
  unchanged: number;
  durationDelta: number;
}

interface Placed extends Clip {
  track: number;
  order: number;
}
interface Pair {
  a: Placed;
  b: Placed;
}

const flatten = (t: Timeline, kind: Track["kind"]): Placed[] =>
  t.tracks.filter((x) => x.kind === kind).flatMap((x) => x.clips.map((c, order) => ({ ...c, track: x.index, order })));

function pairClips(before: Placed[], after: Placed[]) {
  const pairs: Pair[] = [];
  const usedA = new Set<Placed>();
  const usedB = new Set<Placed>();
  const take = (a: Placed, b: Placed) => {
    usedA.add(a);
    usedB.add(b);
    pairs.push({ a, b });
  };

  const exact = new Map<string, Placed[]>();
  const key = (c: Placed) => `${c.media}|${c.in}|${c.out}|${c.track}`;
  for (const b of after) exact.set(key(b), [...(exact.get(key(b)) ?? []), b]);
  for (const a of before) {
    const b = exact.get(key(a))?.shift();
    if (b) take(a, b);
  }

  const byMedia = new Map<string, Placed[]>();
  for (const b of after) if (!usedB.has(b)) byMedia.set(b.media, [...(byMedia.get(b.media) ?? []), b]);
  const scored: { a: Placed; b: Placed; score: number }[] = [];
  for (const a of before) {
    if (usedA.has(a)) continue;
    for (const b of byMedia.get(a.media) ?? []) {
      const overlap = Math.min(a.out, b.out) - Math.max(a.in, b.in);
      if (overlap <= 0) continue;
      const share = overlap / Math.max(a.out - a.in, b.out - b.in);
      const near = 1 / (1 + Math.abs(a.order - b.order));
      scored.push({ a, b, score: share * 2 + near * 0.5 + (a.track === b.track ? 0.5 : 0) });
    }
  }
  scored.sort((x, y) => y.score - x.score);
  for (const { a, b } of scored) if (!usedA.has(a) && !usedB.has(b)) take(a, b);

  return { pairs, removed: before.filter((c) => !usedA.has(c)), added: after.filter((c) => !usedB.has(c)) };
}

function keptOrder(pairs: Pair[]): Set<Pair> {
  const sorted = [...pairs].sort((x, y) => x.a.start - y.a.start);
  const tails: number[] = [];
  const prev: number[] = [];
  sorted.forEach((p, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[tails[mid]!]!.b.start < p.b.start) lo = mid + 1;
      else hi = mid;
    }
    prev[i] = lo ? tails[lo - 1]! : -1;
    tails[lo] = i;
  });
  const kept = new Set<Pair>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]!) kept.add(sorted[i]!);
  return kept;
}

const mainTrack = (t: Timeline) => t.tracks.find((x) => x.kind === "video") ?? t.tracks[0]!;

export type Mapped = { frame: number; status: "kept" } | { frame: null; status: "cut" };

export function conform(t: Timeline, rate: Timeline["rate"]): Timeline {
  const k = fps(rate) / fps(t.rate);
  if (Math.abs(k - 1) < 1e-9) return t;
  const f = (n: number) => Math.round(n * k);
  return { ...t, rate, duration: f(t.duration), tracks: t.tracks.map((x) => ({ ...x, clips: x.clips.map((c) => ({ ...c, start: f(c.start), end: f(c.end), in: f(c.in), out: f(c.out) })) })) };
}

export function frameMapper(before: Timeline, after: Timeline): (frame: number) => Mapped {
  const main = mainTrack(before);
  const { pairs } = pairClips(flatten(before, main.kind), flatten(after, main.kind));
  const target = new Map(pairs.map((p) => [p.a.id, p.b]));
  return (frame) => {
    let clip: Clip | undefined;
    for (const c of main.clips) {
      if (c.start > frame) break;
      clip = c;
    }
    if (!clip) return { frame, status: "kept" };
    const to = target.get(clip.id);
    if (!to) return { frame: null, status: "cut" };
    if (frame >= clip.end) return { frame: Math.max(0, to.end + (frame - clip.end)), status: "kept" };
    const source = clip.in + (frame - clip.start) * Math.abs(clip.speed);
    if (source < to.in || source >= to.out) return { frame: null, status: "cut" };
    return { frame: Math.round(to.start + (source - to.in) / Math.abs(to.speed)), status: "kept" };
  };
}

export function diffTimelines(original: Timeline, after: Timeline): Diff {
  const before = conform(original, after.rate);
  const changes: Change[] = [];
  let unchanged = 0;
  const main = mainTrack(before);
  const follow = frameMapper(before, after);

  for (const kind of ["video", "audio"] as const) {
    const { pairs, removed, added } = pairClips(flatten(before, kind), flatten(after, kind));
    const mainPairs = pairs.filter((p) => kind === main.kind && p.a.track === main.index && p.b.track === main.index);
    const kept = keptOrder(mainPairs);
    const isMain = new Set(mainPairs);

    for (const c of removed) changes.push({ type: "removed", kind, track: c.track, before: c });
    for (const c of added) changes.push({ type: "added", kind, track: c.track, after: c });
    for (const pair of pairs) {
      const { a, b } = pair;
      const base = { kind, track: b.track, before: a, after: b };
      const count = changes.length;
      if (a.speed !== b.speed) changes.push({ type: "retimed", ...base });
      else if (a.in !== b.in || a.out !== b.out)
        changes.push({ type: "trimmed", ...base, head: a.in - b.in, tail: b.out - a.out });
      if (a.enabled !== b.enabled) changes.push({ type: "toggled", ...base });

      let moved = a.track !== b.track;
      if (!moved && isMain.has(pair)) moved = !kept.has(pair);
      else if (!moved) {
        const at = follow(a.start);
        if (at.frame !== null) {
          const expected = at.frame - a.start;
          moved = b.start - a.start !== expected && b.start - b.in - (a.start - a.in) !== expected;
        }
      }
      if (moved) changes.push({ type: "moved", ...base });
      if (changes.length === count) unchanged++;
    }
  }

  changes.sort((x, y) => (x.after ?? x.before)!.start - (y.after ?? y.before)!.start || x.track - y.track);
  const counts: Diff["counts"] = { added: 0, removed: 0, trimmed: 0, moved: 0, retimed: 0, toggled: 0 };
  for (const c of changes) counts[c.type]++;
  return { changes, counts, unchanged, durationDelta: after.duration - before.duration };
}
