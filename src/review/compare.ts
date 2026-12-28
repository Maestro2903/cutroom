import { useEffect, type RefObject } from "react";
import { fps, seekTime, frameAtPlayhead, clampFrame } from "@shared/timecode";
import type { Version } from "@shared/api";
import type { FrameClock } from "@/lib/clock";

export function useFollower(clock: FrameClock, video: RefObject<HTMLVideoElement | null>, version: Version | null, map: ((f: number) => number | null) | null) {
  useEffect(() => {
    if (!version) return;
    let speed = 0;
    const sync = () => {
      const v = video.current;
      if (!v || v.readyState < 1) return;
      const same = Math.round((clock.frame / fps(clock.rate)) * fps(version.rate));
      const mapped = map ? map(clock.frame) : same;
      if (mapped === null) return v.pause();
      const target = clampFrame(mapped, version.frames);
      const off = Math.abs(frameAtPlayhead(v.currentTime, version.rate) - target);
      if (!v.seeking && off > (clock.playing ? 2 : 0)) v.currentTime = seekTime(target, version.rate);
      if (clock.playing && v.paused && target < version.frames - 1) void v.play().catch(() => {});
      if (!clock.playing && !v.paused) v.pause();
      const main = document.querySelector<HTMLVideoElement>("[data-main]");
      if (main && main.playbackRate !== speed) v.playbackRate = speed = main.playbackRate;
    };
    const v = video.current;
    v?.addEventListener("loadedmetadata", sync);
    v?.addEventListener("seeked", sync);
    sync();
    const stop = clock.subscribe(sync);
    return () => {
      stop();
      v?.removeEventListener("loadedmetadata", sync);
      v?.removeEventListener("seeked", sync);
    };
  }, [clock, version?.id, map, video]);
}
