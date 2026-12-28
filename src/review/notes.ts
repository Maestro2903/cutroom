import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Comment, Version } from "@shared/api";
import { fps } from "@shared/timecode";
import type { FrameClock } from "@/lib/clock";
import { conform, frameMapper, type Timeline } from "@shared/timeline";

export interface PlacedNote {
  note: Comment;
  name: string;
  replies: Comment[];
  at: number | null;
  end: number | null;
  from: number;
  cut: boolean;
  carried: boolean;
}

export type Filter = "all" | "open" | "mine" | "done";

const STAYS = 2;
export const lasts = (n: PlacedNote, second: number) => Math.max(n.end ?? 0, (n.at ?? 0) + second * STAYS);

export function useLive(clock: FrameClock, notes: PlacedNote[], resolved: boolean): string | null {
  const second = clock.rate.num / clock.rate.den;
  const now = useCallback(() => {
    if (second <= 1) return null;
    let found: PlacedNote | null = null;
    for (const n of notes) {
      if (n.at === null || n.at > clock.frame || clock.frame > lasts(n, second) || (n.note.resolved && !resolved)) continue;
      if (!found || n.at >= found.at!) found = n;
    }
    return found?.note.id ?? null;
  }, [clock, notes, resolved, second]);
  return useSyncExternalStore(clock.subscribe, now);
}

export const authorName = (c: Comment) => c.author?.name ?? c.guestName ?? "Someone";

export function useTimelines(versions: Version[]): Map<string, Timeline> {
  const results = useQueries({
    queries: versions.map((v) => ({
      queryKey: ["timeline", v.id, Boolean(v.timelineUrl)],
      enabled: Boolean(v.timelineUrl),
      staleTime: Infinity,
      queryFn: async (): Promise<Timeline | null> => {
        if (v.timelineUrl!.startsWith("sample:")) return (await import("@/sample")).timelines[v.number - 1]!;
        const res = await fetch(v.timelineUrl!);
        const data = res.ok ? ((await res.json()) as Timeline) : null;
        return data && Array.isArray(data.tracks) && data.tracks.length && data.rate?.num ? data : null;
      },
    })),
  });
  const ready = results.map((r) => r.dataUpdatedAt).join();
  return useMemo(() => new Map(versions.flatMap((v, i) => (results[i]?.data ? [[v.id, results[i].data] as const] : []))), [ready, versions.length]);
}

export function placeNotes(comments: Comment[], versions: Version[], current: Version, timelines: Map<string, Timeline>): PlacedNote[] {
  const byId = new Map(versions.map((v) => [v.id, v]));
  const mappers = new Map<string, ReturnType<typeof frameMapper>>();
  const target = timelines.get(current.id);
  const placed: PlacedNote[] = [];
  for (const note of comments) {
    const from = byId.get(note.versionId);
    if (note.parentId || !from || from.number > current.number) continue;
    const base = { note, name: authorName(note), replies: comments.filter((c) => c.parentId === note.id), from: from.number, carried: from.id !== current.id };
    const pace = fps(current.rate) / fps(from.rate);
    let at = note.frame === null ? null : Math.round(note.frame * pace);
    let cut = false;
    const source = timelines.get(from.id);
    if (note.frame !== null && base.carried && source && target) {
      if (!mappers.has(from.id)) mappers.set(from.id, frameMapper(conform(source, target.rate), target));
      const mapped = mappers.get(from.id)!(Math.round((note.frame * fps(target.rate)) / fps(from.rate))).frame;
      at = mapped === null ? null : Math.round((mapped * fps(current.rate)) / fps(target.rate));
      cut = at === null;
    } else if (base.carried && from.hasTimeline && current.hasTimeline) {
      at = null;
    }
    if (at !== null) at = Math.min(at, current.frames - 1);
    const end = at !== null && note.endFrame !== null ? Math.min(current.frames, at + Math.round((note.endFrame - note.frame!) * pace)) : null;
    placed.push({ ...base, at, end, cut });
  }
  return placed.sort((a, b) => (a.at ?? a.note.frame ?? -1) - (b.at ?? b.note.frame ?? -1) || a.note.createdAt - b.note.createdAt);
}
