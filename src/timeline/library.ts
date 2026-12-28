import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputVideoTrack } from "mediabunny";
import { TICKS } from "@shared/ticks";
import { Sound, type Peaks } from "./sound";

export interface Media {
  id: string;
  key: string;
  kind: "video" | "audio";
  duration: number;
  width: number;
  height: number;
}
interface Entry {
  media: Media;
  blob: Promise<Blob>;
  input?: Promise<Input>;
  sound?: Promise<Sound | null>;
  video?: Promise<InputVideoTrack | null>;
  peaks?: Peaks | "loading";
  thumbs: Map<number, HTMLCanvasElement | OffscreenCanvas>;
  rough?: { shots: [number, OffscreenCanvas][]; peaks: Pick<Peaks, "range"> | null };
  failed?: number;
}
const THUMBS = 260;
const THUMB_H = 96;

export class Library {
  private items = new Map<string, Entry>();
  private wanted = new Map<string, { id: string; at: number }>();
  private drawing = false;
  private listeners = new Set<() => void>();
  urls: Record<string, string>;
  constructor(urls: Record<string, string>, private renew?: () => Promise<Record<string, string>>) {
    this.urls = urls;
  }
  async hint(id: string, strip: string | null, cells: number, peaks: number[] | null) {
    const it = this.items.get(id);
    if (!it || it.rough) return;
    const total = it.media.duration / TICKS;
    it.rough = {
      shots: [],
      peaks: peaks?.length ? { range: (a, b) => {
        const n = peaks.length / (total * 1000);
        let top = 0;
        for (let i = Math.max(0, Math.floor(a * n)); i <= Math.min(peaks.length - 1, Math.floor(b * n)); i++) top = Math.max(top, peaks[i]!);
        const v = (top / 99) ** (1 / 0.7);
        return [-v, v];
      } } : null,
    };
    this.changed();
    if (!strip) return;
    const img = Object.assign(new Image(), { src: strip });
    await img.decode();
    const w = img.naturalWidth / cells;
    for (let i = 0; i < cells; i++) {
      const c = new OffscreenCanvas(Math.max(1, Math.round(w)), img.naturalHeight);
      c.getContext("2d")!.drawImage(img, i * w, 0, w, img.naturalHeight, 0, 0, c.width, c.height);
      it.rough.shots.push([((i + 0.5) / cells) * total, c]);
    }
    this.changed();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private changed = () => this.listeners.forEach((fn) => fn());

  add(all: Record<string, Media>) {
    for (const m of Object.values(all)) {
      if (!this.items.has(m.id)) this.open(m);
    }
  }
  private open(m: Media, rough?: Entry["rough"]) {
    const it: Entry = { media: m, blob: this.fetch(m.key), thumbs: new Map(), rough };
    it.blob.catch(() => {
      it.failed = Date.now();
      setTimeout(this.changed, 6000);
    });
    this.items.set(m.id, it);
    return it;
  }
  private async fetch(key: string): Promise<Blob> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(this.urls[key] ?? "");
        if (!res.ok) throw new Error(`${res.status}`);
        return await res.blob();
      } catch {
        if (attempt === 0 && this.renew) Object.assign(this.urls, await this.renew().catch(() => ({})));
        if (attempt >= 3) throw new Error("This video didn't load. Refresh to try again.");
        await new Promise((r) => setTimeout(r, 600 * 2 ** attempt));
      }
    }
  }
  private get(id: string) {
    const it = this.look(id);
    if (!it) throw new Error("That file is missing.");
    return it;
  }
  private look(id: string) {
    const it = this.items.get(id);
    return it?.failed && Date.now() - it.failed > 5000 ? this.open(it.media, it.rough) : it;
  }
  blob = (id: string) => this.get(id).blob;
  private input(it: Entry) {
    return (it.input ??= it.blob.then((b) => new Input({ source: new BlobSource(b), formats: ALL_FORMATS })));
  }
  sound(id: string): Promise<Sound | null> {
    const it = this.get(id);
    return (it.sound ??= this.input(it).then(async (input) => {
      const track = await input.getPrimaryAudioTrack();
      return track && new Sound(track, await track.getSampleRate(), await track.computeDuration());
    }));
  }
  video(id: string): Promise<InputVideoTrack | null> {
    const it = this.get(id);
    return (it.video ??= this.input(it).then((i) => i.getPrimaryVideoTrack()));
  }

  peaks(id: string): Pick<Peaks, "range"> | null {
    const it = this.look(id);
    if (!it) return null;
    if (!it.peaks) {
      it.peaks = "loading";
      void this.sound(id)
        .then(async (s) => {
          if (!s) return;
          it.peaks = await s.scan(this.changed);
          this.changed();
        })
        .catch(() => {});
    }
    return it.peaks === "loading" ? (it.rough?.peaks ?? null) : it.peaks;
  }
  samples(id: string, second: number): { data: [Float32Array, Float32Array]; first: number; rate: number } | null {
    const it = this.items.get(id) as (Entry & { open?: Sound }) | undefined;
    if (!it) return null;
    if (!it.open) {
      void this.sound(id).then((s) => s && ((it.open = s), this.changed())).catch(() => {});
      return null;
    }
    const page = Math.floor((second * it.open.rate) / it.open.size);
    const data = it.open.peek(page);
    if (data) return { data, first: page * it.open.size, rate: it.open.rate };
    if (page >= 0 && second <= it.open.duration) void Promise.resolve(it.open.page(page)).then(this.changed).catch(() => {});
    return null;
  }

  thumb(id: string, second: number, step: number): CanvasImageSource | null {
    const it = this.look(id);
    if (!it) return null;
    const at = Math.max(0, Math.round((Math.round(second / step) * step) * 1000) / 1000);
    const hit = it.thumbs.get(at);
    if (hit) return hit;
    this.wanted.set(`${id}:${at}`, { id, at });
    void this.drawThumbs();
    let near: HTMLCanvasElement | OffscreenCanvas | null = null;
    let gap = Infinity;
    for (const [t, c] of [...(it.rough?.shots ?? []), ...it.thumbs]) if (Math.abs(t - at) < gap) (gap = Math.abs(t - at)), (near = c);
    return near;
  }
  private async drawThumbs() {
    if (this.drawing) return;
    this.drawing = true;
    await new Promise((r) => setTimeout(r, 30));
    let last = performance.now();
    while (this.wanted.size) {
      const { id } = [...this.wanted.values()].at(-1)!;
      const batch = [...this.wanted].filter(([, w]) => w.id === id).slice(-24);
      batch.forEach(([k]) => this.wanted.delete(k));
      const times = batch.map(([, w]) => w.at).sort((a, b) => a - b);
      const it = this.items.get(id)!;
      try {
        const track = await this.video(id);
        if (!track) continue;
        let i = 0;
        for await (const shot of new CanvasSink(track, { height: THUMB_H }).canvasesAtTimestamps(times)) {
          if (shot) it.thumbs.set(times[i]!, shot.canvas);
          i++;
          if (it.thumbs.size > THUMBS) it.thumbs.delete(it.thumbs.keys().next().value!);
          if (performance.now() - last > 80) {
            this.changed();
            last = performance.now();
          }
        }
        if (this.wanted.size > 200) this.wanted = new Map([...this.wanted].slice(-80));
      } catch {
      }
      this.changed();
    }
    this.drawing = false;
  }
}
