import { useCallback, useEffect, useRef, useState } from "react";
import type { Stem } from "@shared/api";
import { fps } from "@shared/timecode";
import type { FrameClock } from "@/lib/clock";
import { upload } from "@/lib/upload";

export interface Mixer {
  muted: Set<string>;
  solo: string | null;
  toggleMute: (key: string) => void;
  toggleSolo: (key: string) => void;
  hears: (key: string) => boolean;
  level: (key: string) => number;
  setLevel: (key: string, v: number) => void;
}

export function useMixer(clock: FrameClock, stems: Stem[], silent: boolean, speed: number): Mixer {
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const [solo, setSolo] = useState<string | null>(null);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const players = useRef(new Map<string, HTMLAudioElement>());
  const keys = stems.map((s) => s.key).join();
  const hears = useCallback((key: string) => (solo ? solo === key : !muted.has(key)), [solo, muted]);

  useEffect(() => {
    if (!stems.length) return;
    const made = new Map(stems.map((s) => [s.key, Object.assign(new Audio(s.url), { preload: "auto" })]));
    players.current = made;
    const sync = () => {
      const now = clock.frame / fps(clock.rate);
      for (const a of made.values()) {
        if (!clock.playing) {
          if (!a.paused) a.pause();
          continue;
        }
        if (a.ended || now >= a.duration) continue;
        if (!a.seeking && Math.abs(a.currentTime - now) > 0.1) a.currentTime = now;
        if (a.paused) void a.play().catch(() => {});
      }
    };
    const stop = clock.subscribe(sync);
    return () => {
      stop();
      for (const a of made.values()) {
        a.pause();
        a.removeAttribute("src");
        a.load();
      }
    };
  }, [clock, keys]);

  useEffect(() => {
    for (const [key, a] of players.current) {
      a.muted = silent || !hears(key);
      a.playbackRate = speed;
      a.volume = levels[key] ?? 1;
    }
  }, [levels, hears, silent, speed, keys, clock]);

  return {
    muted,
    solo,
    hears,
    level: (key) => levels[key] ?? 1,
    setLevel: (key, v) => setLevels((l) => ({ ...l, [key]: v })),
    toggleSolo: (key) => setSolo((s) => (s === key ? null : key)),
    toggleMute: (key) =>
      setMuted((m) => {
        const next = new Set(m);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };
}

export const STEM_ACCEPT = "audio/*,.wav,.mp3,.m4a,.aac,.flac,.aif,.aiff";

export async function ownTracks(file: File, projectId: string, signal?: AbortSignal): Promise<Omit<Stem, "url">[]> {
  const { soundtracks } = await import("@/lib/convert");
  const found = await soundtracks(file).catch(() => []);
  return Promise.all(found.map(async (t) => ({ name: t.name, peaks: t.peaks, key: await upload("stem", t.blob, `${t.name}.m4a`, { projectId, signal }) })));
}

export async function sendStems(files: File[], projectId: string, signal?: AbortSignal): Promise<Omit<Stem, "url">[]> {
  const { prepareStem } = await import("@/lib/convert");
  const done: Omit<Stem, "url">[] = [];
  for (const file of files) {
    const { blob, peaks } = await prepareStem(file);
    const key = await upload("stem", blob, file.name, { projectId, signal });
    done.push({ name: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 40) || "Audio", key, peaks });
  }
  return done;
}
