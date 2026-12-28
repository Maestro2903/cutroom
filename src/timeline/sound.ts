import { AudioSampleSink, type InputAudioTrack } from "mediabunny";

type Stereo = [Float32Array, Float32Array];
const PAGE = 2;
const KEEP = 48;

export class Sound {
  private pages = new Map<number, Stereo>();
  private loading = new Map<number, Promise<Stereo>>();
  private sink: AudioSampleSink;
  readonly size: number;
  constructor(track: InputAudioTrack, readonly rate: number, readonly duration: number) {
    this.sink = new AudioSampleSink(track);
    this.size = Math.round(PAGE * rate);
  }
  peek(page: number) {
    return this.pages.get(page);
  }
  page(n: number): Promise<Stereo> | Stereo {
    const hit = this.pages.get(n);
    if (hit) {
      this.pages.delete(n);
      this.pages.set(n, hit);
      return hit;
    }
    let job = this.loading.get(n);
    if (!job) {
      job = this.decode(n).finally(() => this.loading.delete(n));
      this.loading.set(n, job);
    }
    return job;
  }
  private async decode(n: number): Promise<Stereo> {
    const out: Stereo = [new Float32Array(this.size), new Float32Array(this.size)];
    if (n >= 0 && n * PAGE < this.duration) {
      const first = n * this.size;
      for await (const sample of this.sink.samples(Math.max(0, n * PAGE - 0.15), (n + 1) * PAGE)) {
        copy(sample, out, Math.round(sample.timestamp * this.rate) - first);
        sample.close();
      }
    }
    this.pages.set(n, out);
    if (this.pages.size > KEEP) this.pages.delete(this.pages.keys().next().value!);
    return out;
  }
  async ready(from: number, to: number) {
    const pages = new Map<number, Stereo>();
    for (let p = Math.floor(from / this.size); p <= Math.floor(to / this.size); p++) pages.set(p, await this.page(p));
    return pages;
  }
  async scan(onProgress: () => void): Promise<Peaks> {
    const n = Math.ceil(this.duration * 1000) + 1;
    const lo = new Int8Array(n);
    const hi = new Int8Array(n);
    const peaks = new Peaks(lo, hi);
    const buf: Stereo = [new Float32Array(0), new Float32Array(0)];
    let last = performance.now();
    for await (const sample of this.sink.samples()) {
      const len = sample.numberOfFrames;
      if (buf[0].length < len) buf[0] = new Float32Array(len), (buf[1] = new Float32Array(len));
      copy(sample, buf, 0);
      const t0 = sample.timestamp * 1000;
      const per = 1000 / sample.sampleRate;
      for (let i = 0; i < len; i++) {
        const at = Math.floor(t0 + i * per);
        if (at < 0 || at >= n) continue;
        const v = Math.max(-127, Math.min(127, Math.round((buf[0][i]! + buf[1][i]!) * 63.5)));
        if (v < lo[at]!) lo[at] = v;
        if (v > hi[at]!) hi[at] = v;
      }
      sample.close();
      if (performance.now() - last > 200) {
        peaks.build();
        onProgress();
        await new Promise((r) => setTimeout(r));
        last = performance.now();
      }
    }
    peaks.build();
    return peaks;
  }
}

function copy(sample: { numberOfFrames: number; numberOfChannels: number; copyTo(d: Float32Array, o: { format: "f32-planar"; planeIndex: number }): void }, out: Stereo, at: number) {
  const len = sample.numberOfFrames;
  const skip = Math.max(0, -at);
  const room = Math.min(len, out[0].length - at) - skip;
  if (room <= 0) return;
  const plane = new Float32Array(len);
  for (const ch of [0, 1] as const) {
    if (ch === 0 || sample.numberOfChannels > 1) sample.copyTo(plane, { format: "f32-planar", planeIndex: ch });
    out[ch].set(plane.subarray(skip, skip + room), at + skip);
  }
}

export class Peaks {
  private levels: { lo: Int8Array; hi: Int8Array }[];
  constructor(lo: Int8Array, hi: Int8Array) {
    this.levels = [{ lo, hi }];
  }
  build() {
    this.levels.length = 1;
    for (let prev = this.levels[0]!; prev.lo.length > 512; prev = this.levels.at(-1)!) {
      const n = Math.ceil(prev.lo.length / 4);
      const lo = new Int8Array(n);
      const hi = new Int8Array(n);
      for (let i = 0; i < prev.lo.length; i++) {
        const k = i >> 2;
        if (prev.lo[i]! < lo[k]!) lo[k] = prev.lo[i]!;
        if (prev.hi[i]! > hi[k]!) hi[k] = prev.hi[i]!;
      }
      this.levels.push({ lo, hi });
    }
  }
  range(from: number, to: number): [number, number] {
    let k = 0;
    while (k + 1 < this.levels.length && to - from >= 4 ** (k + 1) * 2) k++;
    const { lo, hi } = this.levels[k]!;
    const s = 4 ** k;
    let a = 0;
    let b = 0;
    for (let i = Math.max(0, Math.floor(from / s)), stop = Math.min(lo.length - 1, Math.ceil(to / s) - 1); i <= Math.max(i, stop) && i < lo.length; i++) {
      if (lo[i]! < a) a = lo[i]!;
      if (hi[i]! > b) b = hi[i]!;
      if (i >= stop) break;
    }
    return [a / 127, b / 127];
  }
}
