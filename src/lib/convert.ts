import { ALL_FORMATS, AudioSampleSink, BlobSource, BufferTarget, CanvasSink, Conversion, Input, Mp4OutputFormat, Output, Quality } from "mediabunny";
import { STRIP_CELLS } from "@shared/api";
import { fps, toRate, type Rate } from "@shared/timecode";

export interface Prepared {
  video: Blob;
  poster: Blob | null;
  strip: Blob | null;
  peaks: number[] | null;
  rate: Rate;
  frames: number;
  width: number;
  height: number;
}

const SHORT_SIDE = 720;
const COPY_BITRATE = 4_000_000;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const open = (blob: Blob) => new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });

export async function prepare(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<Prepared> {
  const input = open(file);
  const track = await input.getPrimaryVideoTrack().catch(() => null);
  if (!track) throw new Error("This file has no video we can read. Export an H.264 MP4 and try again.");
  const [width, height, codec, stats] = await Promise.all([
    track.getDisplayWidth(),
    track.getDisplayHeight(),
    track.getCodec(),
    track.computePacketStats(240),
  ]);
  const measured = stats.averagePacketRate;
  const rate = toRate(measured);
  const steady = Math.abs(fps(rate) - measured) < 0.02;
  const scale = Math.min(1, SHORT_SIDE / Math.min(width, height));
  const copy = codec === "avc" && scale === 1 && steady && stats.averageBitrate <= COPY_BITRATE;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input,
    output,
    video: copy
      ? {}
      : {
          codec: "avc",
          width: even(width * scale),
          height: even(height * scale),
          fit: "fill",
          frameRate: fps(rate),
          keyFrameInterval: 1,
          quality: new Quality({ bitrate: 2_500_000 }),
          forceTranscode: true,
        },
    showWarnings: false,
  });
  if (!conversion.isValid || conversion.discardedTracks.some((d) => d.track.type === "video"))
    throw new Error(`Your browser can't convert this ${codec ? codec.toUpperCase() : ""} file. Export an H.264 MP4 and upload that.`);
  const cancel = () => void conversion.cancel();
  signal.addEventListener("abort", cancel);
  conversion.onProgress = onProgress;
  try {
    await conversion.execute();
  } finally {
    signal.removeEventListener("abort", cancel);
  }

  const video = new Blob([output.target.buffer!], { type: "video/mp4" });
  const done = (await open(video).getPrimaryVideoTrack())!;
  const [final, poster, strip, peaks, w, h] = await Promise.all([done.computePacketStats(), makePoster(video), makeStrip(video), makePeaks(video), done.getDisplayWidth(), done.getDisplayHeight()]);
  return { video, poster, strip, peaks: peaks ?? [], rate, frames: final.packetCount, width: w, height: h };
}

async function makePoster(video: Blob): Promise<Blob | null> {
  try {
    const track = (await open(video).getPrimaryVideoTrack())!;
    const sink = new CanvasSink(track, { width: 640 });
    const shot = await sink.getCanvas((await track.computeDuration()) * 0.15);
    const canvas = shot?.canvas;
    if (!canvas) return null;
    return canvas instanceof OffscreenCanvas
      ? await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 })
      : await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
  } catch {
    return null;
  }
}

async function makeStrip(video: Blob): Promise<Blob | null> {
  try {
    const track = (await open(video).getPrimaryVideoTrack())!;
    const [duration, w, h] = await Promise.all([track.computeDuration(), track.getDisplayWidth(), track.getDisplayHeight()]);
    const cellH = 80;
    const cellW = even((cellH * w) / h);
    const canvas = new OffscreenCanvas(cellW * STRIP_CELLS, cellH);
    const ctx = canvas.getContext("2d")!;
    const times = Array.from({ length: STRIP_CELLS }, (_, i) => ((i + 0.5) / STRIP_CELLS) * duration);
    let i = 0;
    for await (const shot of new CanvasSink(track, { width: cellW, height: cellH, fit: "fill" }).canvasesAtTimestamps(times)) {
      if (shot) ctx.drawImage(shot.canvas, i * cellW, 0);
      i++;
    }
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.72 });
  } catch {
    return null;
  }
}

const PEAKS = 1000;

async function makePeaks(media: Blob): Promise<number[] | null> {
  try {
    const track = await open(media).getPrimaryAudioTrack();
    if (!track) return null;
    const duration = await track.computeDuration();
    const top = new Float32Array(PEAKS);
    for await (const sample of new AudioSampleSink(track).samples()) {
      const data = new Float32Array(sample.allocationSize({ format: "f32-planar", planeIndex: 0 }) / 4);
      sample.copyTo(data, { format: "f32-planar", planeIndex: 0 });
      const start = (sample.timestamp / duration) * PEAKS;
      const step = PEAKS / (duration * sample.sampleRate);
      for (let i = 0; i < data.length; i += 4) {
        const at = Math.floor(start + i * step);
        const v = Math.abs(data[i]!);
        if (at >= 0 && at < PEAKS && v > top[at]!) top[at] = v;
      }
      sample.close();
    }
    return Array.from(top, (v) => Math.min(99, Math.round(Math.sqrt(v) * 99)));
  } catch {
    return null;
  }
}

export async function analyse(video: Blob) {
  const [strip, peaks] = await Promise.all([makeStrip(video), makePeaks(video)]);
  return { strip, peaks: peaks ?? [] };
}

export async function tidyClip(raw: Blob): Promise<Blob> {
  try {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const conversion = await Conversion.init({ input: open(raw), output, video: { codec: "avc" }, audio: { codec: "aac" }, showWarnings: false });
    if (!conversion.isValid || conversion.discardedTracks.length) return raw;
    await conversion.execute();
    return new Blob([output.target.buffer!], { type: "video/mp4" });
  } catch {
    return raw;
  }
}

export async function soundtracks(file: File): Promise<{ name: string; blob: Blob; peaks: number[] }[]> {
  const tracks = await open(file).getAudioTracks().catch(() => []);
  if (tracks.length < 2) return [];
  const out: { name: string; blob: Blob; peaks: number[] }[] = [];
  for (const [i, t] of tracks.slice(0, 12).entries()) {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const conversion = await Conversion.init({ input: open(file), output, video: { discard: true }, audio: (track) => (track.number === t.number ? { quality: new Quality({ bitrate: 128_000 }), numberOfChannels: 2, forceTranscode: true } : { discard: true }), showWarnings: false }).catch(() => null);
    if (!conversion?.isValid) continue;
    await conversion.execute();
    const blob = new Blob([output.target.buffer!], { type: "audio/mp4" });
    const [title, code] = await Promise.all([t.getName().catch(() => null), t.getLanguageCode().catch(() => "und")]);
    let language = "";
    try {
      if (code && code !== "und") language = new Intl.DisplayNames(undefined, { type: "language" }).of(code) ?? "";
    } catch {
    }
    out.push({ name: (title || language || `Track ${i + 1}`).slice(0, 40), blob, peaks: (await makePeaks(blob)) ?? [] });
  }
  return out;
}

export async function prepareStem(file: File): Promise<{ blob: Blob; peaks: number[] }> {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const conversion = await Conversion.init({ input: open(file), output, video: { discard: true }, audio: { quality: new Quality({ bitrate: 128_000 }), numberOfChannels: 2, forceTranscode: true }, showWarnings: false }).catch(() => null);
  if (!conversion?.isValid) throw new Error(`Your browser can't read ${file.name}. Export it as WAV or MP3.`);
  await conversion.execute();
  const blob = new Blob([output.target.buffer!], { type: "audio/mp4" });
  return { blob, peaks: (await makePeaks(blob)) ?? [] };
}
