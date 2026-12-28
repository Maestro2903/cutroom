import { useEffect, useMemo, useSyncExternalStore } from "react";
import { frameAtMs, frameTicks, MS } from "@shared/ticks";
import { clampFrame, frameAtPlayhead, frameAtPresented, seekTime, type Rate } from "@shared/timecode";

export class FrameClock {
  frame = 0;
  playing = false;
  private listeners = new Set<() => void>();
  private video: HTMLVideoElement | null = null;
  private stop: (() => void) | null = null;
  private wanted: number | null = null;
  private held: number | null = null;
  private presented: number | null = null;
  private check = 0;
  private hops = 0;
  private hopping = false;

  constructor(readonly rate: Rate, readonly total: number, start = 0) {
    this.frame = clampFrame(start, total);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private emit() {
    for (const fn of this.listeners) fn();
  }
  private fine: number | null = null;
  get ticks() {
    const f = frameTicks(this.rate);
    return this.fine !== null && Math.floor(this.fine / f + 1e-6) === this.frame ? this.fine : this.frame * f;
  }
  get ms() {
    return Math.round(this.ticks / MS);
  }
  seekTicks = (t: number) => {
    const f = frameTicks(this.rate);
    this.fine = Math.max(0, Math.min(this.total * f - 1, t));
    const frame = Math.floor(this.fine / f + 1e-6);
    if (frame !== this.frame) this.seek(frame);
    else this.emit();
  };
  seekMs = (ms: number) => this.seekTicks(Math.max(ms * MS, frameAtMs(ms, this.rate) * frameTicks(this.rate)));
  nudge = () => this.emit();
  private set(frame: number) {
    const f = clampFrame(frame, this.total);
    if (f === this.frame) return;
    this.frame = f;
    this.emit();
  }

  attach = (video: HTMLVideoElement | null) => {
    this.stop?.();
    this.stop = null;
    this.video = video;
    if (!video) return;
    let handle = 0;
    const presented = typeof video.requestVideoFrameCallback === "function";
    const tick = () => {
      handle = presented
        ? video.requestVideoFrameCallback((_, m) => {
            this.presented = frameAtPresented(m.mediaTime, this.rate);
            if (this.held === null) this.set(this.presented);
            tick();
          })
        : requestAnimationFrame(() => {
            if (!video.paused) this.set(frameAtPlayhead(video.currentTime, this.rate));
            tick();
          });
    };
    const state = () => {
      this.playing = !video.paused && !video.ended;
      if (this.playing) this.held = this.wanted = this.fine = null;
      this.emit();
    };
    const seeked = () => {
      const target = this.wanted;
      this.wanted = null;
      if (target !== null && frameAtPlayhead(video.currentTime, this.rate) !== target) return this.push(target);
      if (presented) this.confirm(video);
    };
    const ready = () => {
      if (this.frame > 0 && video.currentTime === 0) this.push(this.frame);
    };
    const events = [["play", state], ["pause", state], ["ended", state], ["seeked", seeked], ["loadedmetadata", ready]] as const;
    for (const [name, fn] of events) video.addEventListener(name, fn);
    if (video.readyState >= 1) ready();
    tick();
    this.stop = () => {
      for (const [name, fn] of events) video.removeEventListener(name, fn);
      clearTimeout(this.check);
      this.presented = this.held = this.wanted = null;
      if (presented) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
    };
  };

  private push(frame: number) {
    if (!this.video) return;
    this.held = this.wanted = frame;
    if (!this.video.seeking) this.video.currentTime = seekTime(frame, this.rate);
  }

  private confirm(video: HTMLVideoElement) {
    clearTimeout(this.check);
    const hopped = this.hopping;
    this.hopping = false;
    this.check = window.setTimeout(() => {
      const frame = this.held;
      if (frame === null || !video.paused || video.seeking) return;
      if (hopped) return this.push(frame);
      if (this.presented === frame || this.hops >= 3) return;
      this.hops++;
      this.hopping = true;
      video.currentTime = seekTime(clampFrame(frame >= 60 ? frame - 60 : frame + 60, this.total), this.rate);
    }, hopped ? 60 : 120);
  }
  seek = (frame: number) => {
    if (this.fine !== null && Math.floor(this.fine / frameTicks(this.rate) + 1e-6) !== frame) this.fine = null;
    this.set(frame);
    this.hops = 0;
    this.hopping = false;
    this.push(this.frame);
  };
  step = (by: number) => {
    this.pause();
    this.seek(this.frame + by);
  };
  play = () => {
    if (!this.video) return;
    if (this.frame >= this.total - 1) this.seek(0);
    void this.video?.play().catch(() => {});
  };
  pause = () => this.video?.pause();
  toggle = () => (this.playing ? this.pause() : this.play());
}

export function useClock(rate: Rate, total: number, id: string): FrameClock {
  const clock = useMemo(() => new FrameClock(rate, total), [id]);
  useEffect(() => () => clock.attach(null), [clock]);
  return clock;
}
export const useFrame = (c: FrameClock) => useSyncExternalStore(c.subscribe, () => c.frame);
export const usePlaying = (c: FrameClock) => useSyncExternalStore(c.subscribe, () => c.playing);
