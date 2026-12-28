import { XMLParser } from "fast-xml-parser";
import { toRate } from "./timecode";
import type { Clip, Timeline, Track } from "./timeline";

export class TimelineError extends Error {}

export function parseTimeline(text: string): Timeline {
  const head = text.trimStart().slice(0, 400);
  if (head.startsWith("{")) return finish(parseOtio(text));
  if (head.startsWith("<")) return finish(parseXmeml(text));
  throw new TimelineError("This isn't an OTIO or Final Cut Pro XML timeline.");
}

function finish(t: Timeline): Timeline {
  const tracks: Track[] = [];
  for (const track of t.tracks) {
    if (!track.clips.length) continue;
    track.clips.sort((a, b) => a.start - b.start);
    const prev = tracks.at(-1);
    if (track.kind === "audio" && prev?.kind === "audio" && signature(prev) === signature(track)) continue;
    const index = tracks.filter((x) => x.kind === track.kind).length + 1;
    tracks.push({ ...track, index, clips: track.clips.map((c, i) => ({ ...c, id: `${track.kind[0]}${index}-${i}` })) });
  }
  if (!tracks.length) throw new TimelineError("No clips found in this timeline.");
  return { ...t, tracks, duration: Math.max(...tracks.flatMap((x) => x.clips.map((c) => c.end))) };
}

const signature = (t: Track) => t.clips.map((c) => `${c.media}|${c.start}|${c.end}|${c.in}`).join("\n");

function basename(path: string): string {
  const last = path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

type Json = Record<string, any>;

function parseOtio(text: string): Timeline {
  let root: Json;
  try {
    root = JSON.parse(text);
  } catch {
    throw new TimelineError("This OTIO file isn't valid JSON.");
  }
  const schema = (o: Json | null | undefined) => String(o?.OTIO_SCHEMA ?? "").split(".")[0];
  if (schema(root) !== "Timeline") throw new TimelineError("This file has no OTIO timeline in it.");

  const children: Json[] = root.tracks?.children ?? [];
  const mediaRef = (c: Json): Json | null =>
    c.media_references?.[c.active_media_reference_key ?? "DEFAULT_MEDIA"] ?? c.media_reference ?? null;
  const rangeOf = (c: Json): Json | null => c.source_range ?? mediaRef(c)?.available_range ?? null;

  let rateValue = Number(root.global_start_time?.rate) || 0;
  for (const t of children) {
    for (const c of t.children ?? []) {
      if (!rateValue) rateValue = Number(rangeOf(c)?.duration?.rate) || 0;
    }
  }
  const rate = toRate(rateValue || 24);
  const base = rateValue || 24;
  const frames = (t: Json | null | undefined) => (t ? (Number(t.value) / (Number(t.rate) || base)) * base : 0);

  const lengthOf = (c: Json): number => {
    const range = rangeOf(c);
    if (range) return frames(range.duration);
    const parts: number[] = (c.children ?? []).filter((x: Json) => schema(x) !== "Transition").map(lengthOf);
    return schema(c) === "Stack" ? Math.max(0, ...parts) : parts.reduce((a, b) => a + b, 0);
  };

  const tracks = children
    .filter((t) => schema(t) === "Track")
    .map((t): Track => {
      let cursor = 0;
      const clips: Clip[] = [];
      for (const c of (t.children ?? []) as Json[]) {
        const kind = schema(c);
        if (kind === "Transition") continue;
        const length = lengthOf(c);
        if (kind !== "Gap" && length > 0) {
          const warp = (c.effects ?? []).find((e: Json) => typeof e.time_scalar === "number");
          const speed = warp?.time_scalar || 1;
          const from = Math.round(frames(rangeOf(c)?.start_time));
          const start = Math.round(cursor);
          const end = Math.round(cursor + length);
          const url = mediaRef(c)?.target_url;
          clips.push({
            id: "",
            name: c.name || (url ? basename(url) : "Untitled clip"),
            media: url ? basename(url) : c.name || "Untitled clip",
            start,
            end,
            in: from,
            out: from + Math.round((end - start) * Math.abs(speed)),
            speed,
            enabled: c.enabled !== false,
          });
        }
        cursor += length;
      }
      return { kind: t.kind === "Audio" ? "audio" : "video", index: 0, clips };
    });
  return { name: root.name || "Timeline", rate, duration: 0, tracks };
}

const list = <T>(v: T | T[] | undefined | null): T[] => (v == null || v === "" ? [] : Array.isArray(v) ? v : [v]) as T[];

function findSequence(node: any): any {
  if (!node || typeof node !== "object") return null;
  for (const s of list<any>(node.sequence)) if (s?.media) return s;
  for (const key of ["project", "bin", "children"]) {
    for (const child of list<any>(node[key])) {
      const hit = findSequence(child);
      if (hit) return hit;
    }
  }
  return null;
}

function parseXmeml(text: string): Timeline {
  if (/<fcpxml[\s>]/.test(text.slice(0, 2000)))
    throw new TimelineError("This is a Final Cut Pro X file. Export OTIO or Final Cut Pro 7 XML instead.");
  let doc: any;
  try {
    doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false }).parse(text);
  } catch {
    throw new TimelineError("This XML file couldn't be read.");
  }
  if (!doc.xmeml) throw new TimelineError("This XML isn't a Final Cut Pro 7 timeline.");
  const seq = findSequence(doc.xmeml);
  if (!seq) throw new TimelineError("No sequence found in this XML.");

  const timebase = Number(seq.rate?.timebase) || 30;
  const ntsc = String(seq.rate?.ntsc).toUpperCase() === "TRUE";
  const rate = toRate(ntsc ? (timebase * 1000) / 1001 : timebase);

  const files = new Map<string, string>();
  const remember = (c: any) => {
    const f = c?.file;
    if (f?.["@id"] && (f.pathurl || f.name)) files.set(f["@id"], f.pathurl ? basename(f.pathurl) : f.name);
  };
  const groups = [
    ["video", list<any>(seq.media?.video?.track)],
    ["audio", list<any>(seq.media?.audio?.track)],
  ] as const;
  for (const [, tracks] of groups) for (const t of tracks) list<any>(t.clipitem).forEach(remember);

  const tracks: Track[] = [];
  for (const [kind, source] of groups) {
    for (const t of source) {
      const clips: Clip[] = [];
      let prevEnd = 0;
      for (const c of [...list<any>(t.clipitem), ...list<any>(t.generatoritem)]) {
        const from = Number(c.in) || 0;
        const to = Number(c.out) || 0;
        const speed = Math.abs(readSpeed(c)) || 1;
        const length = Math.max(1, to - from);
        let start = Number(c.start ?? -1);
        let end = Number(c.end ?? -1);
        if (start < 0 && end < 0) start = prevEnd;
        if (start < 0) start = Math.max(0, end - length);
        if (end < 0) end = start + length;
        prevEnd = end;
        const media = files.get(c.file?.["@id"]) ?? (c.file?.name || c.name || "Untitled clip");
        clips.push({
          id: "",
          name: c.name || media,
          media,
          start,
          end,
          in: Math.round(from * speed),
          out: Math.round(from * speed) + Math.round((end - start) * speed),
          speed,
          enabled: String(c.enabled ?? "TRUE").toUpperCase() !== "FALSE",
        });
      }
      tracks.push({ kind, index: 0, clips });
    }
  }
  return { name: seq.name || "Sequence", rate, duration: 0, tracks };
}

function readSpeed(c: any): number {
  for (const f of list<any>(c.filter)) {
    if (f?.effect?.effectid !== "timeremap") continue;
    const p = list<any>(f.effect.parameter).find((x) => x.parameterid === "speed");
    if (p) return Number(p.value) / 100;
  }
  return 1;
}
