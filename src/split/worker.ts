import { ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, Conversion, getFirstEncodableAudioCodec, Input, Mp4OutputFormat, Output, Quality, WavOutputFormat } from "mediabunny";
import { prepareModelInput, standaloneIspec, standaloneMask } from "demucs-web";
import type * as Ort from "onnxruntime-web/webgpu";
import type { SplitMode, SplitReply, SplitRequest } from "./index";

const RATE = 44100;
const WINDOW = 343980;
const STRIDE = Math.floor(WINDOW * 0.75);
const PEAKS = 1000;
const GROUPS: Record<SplitMode, { name: string; from: number[] }[]> = {
  two: [{ name: "Voice", from: [3] }, { name: "Background", from: [0, 1, 2] }],
  four: [{ name: "Voice", from: [3] }, { name: "Drums", from: [0] }, { name: "Bass", from: [1] }, { name: "Everything else", from: [2] }],
};
const ON_CPU = ["/ReduceMean", "/Sub", "/Pow", "/ReduceMean_1", "/Clip", "/Sqrt", "/Add", "/Div", "/ReduceMean_2", "/Sub_1", "/Pow_1", "/ReduceMean_3", "/Clip_1", "/Sqrt_1", "/Add_1", "/Div_1"];

const post = (m: SplitReply, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

async function load(path: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const url = `/models/${path}`;
  const cache = await caches.open("cutroom-models-1").catch(() => null);
  const hit = await cache?.match(url);
  if (hit) {
    const data = await hit.arrayBuffer();
    onBytes(data.byteLength);
    return data;
  }
  const res = await fetch(url);
  if (!res.ok || res.headers.get("content-type")?.includes("text/html")) throw new Error("Audio splitting isn't set up on this site. Run npm run models.");
  const data = await res.arrayBuffer();
  await cache?.put(url, new Response(data.slice(0))).catch(() => {});
  onBytes(data.byteLength);
  return data;
}

type Piece = { file: string; inputs: string[]; outputs: string[] };

async function prepareModel(slow: boolean, progress: (p: number) => void) {
  const TOTAL = 154_600_000;
  let got = 0;
  const count = (n: number) => progress(Math.min(1, (got += n) / TOTAL));
  const [code, a, b, manifestData] = await Promise.all([load("ort/ort.mjs", count), load("ort/wasm.0", count), load("ort/wasm.1", count), load("demucs/htdemucs_split_manifest.json", count)]);
  const wasm = new Uint8Array(a.byteLength + b.byteLength);
  wasm.set(new Uint8Array(a));
  wasm.set(new Uint8Array(b), a.byteLength);
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  const ort = (await import(/* @vite-ignore */ url)) as typeof Ort;
  ort.env.wasm.wasmBinary = wasm.buffer;
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = "error";
  const manifest = JSON.parse(new TextDecoder().decode(manifestData)) as { pieces: Piece[]; outputs: { freq: string; time: string } };
  const files = new Map<string, ArrayBuffer>();
  const queue = manifest.pieces.map((p) => p.file);
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) files.set(f, await load(`demucs/${f}`, count));
  }));
  const lastUse = new Map<string, number>();
  manifest.pieces.forEach((p, i) => p.inputs.forEach((n) => lastUse.set(n, i)));
  const sessions: Ort.InferenceSession[] = [];
  for (const [i, p] of manifest.pieces.entries()) {
    sessions.push(
      await ort.InferenceSession.create(files.get(p.file)!, {
        executionProviders: slow ? ["wasm"] : [i === 0 ? ({ name: "webgpu", forceCpuNodeNames: ON_CPU } as Ort.InferenceSession.ExecutionProviderConfig) : "webgpu"],
        graphOptimizationLevel: "all",
        ...(!slow && { preferredOutputLocation: "gpu-buffer" as const }),
      }),
    );
    files.delete(p.file);
  }
  return async (left: Float32Array, right: Float32Array) => {
    const input = prepareModelInput(left, right);
    const live = new Map<string, Ort.Tensor>([
      ["mix", new ort.Tensor("float32", input.waveform, [1, 2, WINDOW])],
      ["mag", new ort.Tensor("float32", input.magSpec, [1, 4, 2048, 336])],
    ]);
    const { freq, time } = manifest.outputs;
    for (const [i, p] of manifest.pieces.entries()) {
      const out = await sessions[i]!.run(Object.fromEntries(p.inputs.map((n) => [n, live.get(n)!])));
      for (const [n, t] of Object.entries(out)) live.set(n, t);
      for (const [n, t] of live)
        if (n !== freq && n !== time && (lastUse.get(n) ?? -1) <= i) {
          t.dispose();
          live.delete(n);
        }
      await new Promise((r) => setTimeout(r, 0));
    }
    const spectrum = (await live.get(freq)!.getData()) as Float32Array;
    const wave = (await live.get(time)!.getData()) as Float32Array;
    for (const t of live.values()) t.dispose();
    return standaloneMask(spectrum).map((spec, s) => {
      const pair = standaloneIspec(spec, WINDOW);
      const at = s * 2 * WINDOW;
      for (let i = 0; i < WINDOW; i++) {
        pair.left[i]! += wave[at + i]!;
        pair.right[i]! += wave[at + WINDOW + i]!;
      }
      return pair;
    });
  };
}

async function decode(blob: Blob): Promise<Int16Array> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  if (!(await input.getPrimaryAudioTrack())) throw new Error("This video has no sound to split.");
  const output = new Output({ format: new WavOutputFormat(), target: new BufferTarget() });
  const conversion = await Conversion.init({ input, output, video: { discard: true }, audio: { codec: "pcm-s16", sampleRate: RATE, numberOfChannels: 2, forceTranscode: true }, showWarnings: false });
  if (!conversion.isValid) throw new Error("Your browser can't read this video's sound.");
  await conversion.execute();
  const file = output.target.buffer!;
  const view = new DataView(file);
  let at = 12;
  while (at < file.byteLength - 8 && view.getUint32(at) !== 0x64617461) at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) & 1);
  const start = at + 8;
  return new Int16Array(file.slice(start, start + Math.floor((file.byteLength - start) / 4) * 4));
}

async function makeWriter(name: string, total: number) {
  const codec = await getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: RATE });
  if (!codec) throw new Error("Your browser can't save audio. Try Chrome or Edge.");
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const source = new AudioSampleSource({ codec, quality: new Quality({ bitrate: 128_000 }) });
  output.addAudioTrack(source);
  await output.start();
  const peaks = new Float32Array(PEAKS);
  let written = 0;
  return {
    async write(left: Float32Array, right: Float32Array) {
      const data = new Float32Array(left.length * 2);
      data.set(left);
      data.set(right, left.length);
      for (let i = 0; i < left.length; i += 3) {
        const b = Math.min(PEAKS - 1, Math.floor(((written + i) / total) * PEAKS));
        const v = Math.max(Math.abs(left[i]!), Math.abs(right[i]!));
        if (v > peaks[b]!) peaks[b] = v;
      }
      const sample = new AudioSample({ data, format: "f32-planar", numberOfChannels: 2, sampleRate: RATE, timestamp: written / RATE });
      written += left.length;
      await source.add(sample);
      sample.close();
    },
    async finish() {
      await output.finalize();
      return { name, data: output.target.buffer!, peaks: Array.from(peaks, (v) => Math.min(99, Math.round(Math.sqrt(v) * 99))) };
    },
  };
}

self.onmessage = async ({ data: { blob, mode, slow } }: MessageEvent<SplitRequest>) => {
  try {
    const [separate, sound] = await Promise.all([prepareModel(slow, (p) => post({ t: "progress", step: "Getting the splitter", p })), decode(blob)]);
    const total = sound.length / 2;
    const groups = GROUPS[mode];
    const writers = await Promise.all(groups.map((g) => makeWriter(g.name, total)));
    const sums = groups.map(() => ({ left: new Float32Array(WINDOW), right: new Float32Array(WINDOW) }));
    const weight = new Float32Array(WINDOW);
    const steps = Math.max(1, Math.ceil((total - WINDOW) / STRIDE) + 1);
    const fade = WINDOW - STRIDE;
    for (let step = 0; step < steps; step++) {
      post({ t: "progress", step: "Splitting", p: step / steps });
      const start = step * STRIDE;
      const left = new Float32Array(WINDOW);
      const right = new Float32Array(WINDOW);
      let loudest = 0;
      for (let i = 0; i < Math.min(WINDOW, total - start); i++) {
        left[i] = sound[(start + i) * 2]! / 32768;
        right[i] = sound[(start + i) * 2 + 1]! / 32768;
        loudest = Math.max(loudest, Math.abs(left[i]!), Math.abs(right[i]!));
      }
      const parts = loudest > 1e-4 ? await separate(left, right) : null;
      for (let i = 0; i < WINDOW; i++) {
        const w = Math.max(1e-4, Math.min(1, step ? i / fade : 1, step < steps - 1 ? (WINDOW - i) / fade : 1));
        weight[i]! += w;
        if (!parts) continue;
        groups.forEach((g, k) => {
          for (const s of g.from) {
            sums[k]!.left[i]! += parts[s]!.left[i]! * w;
            sums[k]!.right[i]! += parts[s]!.right[i]! * w;
          }
        });
      }
      const ready = step === steps - 1 ? total - start : STRIDE;
      for (const [k, writer] of writers.entries()) {
        const s = sums[k]!;
        const l = new Float32Array(ready);
        const r = new Float32Array(ready);
        for (let i = 0; i < ready; i++) {
          l[i] = s.left[i]! / weight[i]!;
          r[i] = s.right[i]! / weight[i]!;
        }
        await writer.write(l, r);
        s.left.copyWithin(0, STRIDE);
        s.right.copyWithin(0, STRIDE);
        s.left.fill(0, WINDOW - STRIDE);
        s.right.fill(0, WINDOW - STRIDE);
      }
      weight.copyWithin(0, STRIDE);
      weight.fill(0, WINDOW - STRIDE);
    }
    const tracks = await Promise.all(writers.map((w) => w.finish()));
    post({ t: "done", tracks }, tracks.map((t) => t.data));
  } catch (e) {
    post({ t: "error", message: e instanceof Error ? e.message : "Splitting failed. Try again." });
  }
};
