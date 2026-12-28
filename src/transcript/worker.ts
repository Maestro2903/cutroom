import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import engine from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import type { CaptionReply, CaptionRequest, Word } from "./listen";

env.allowLocalModels = false;
env.backends.onnx.wasm!.wasmPaths = { wasm: new URL(engine, self.location.origin).href };
const MODEL = "onnx-community/whisper-base_timestamped";
const REVISION = "608c49e61301901684bc36cac8f74b95ff6b5a8e";
const RATE = 16000;
const post = (m: CaptionReply) => (self as unknown as Worker).postMessage(m);

self.onmessage = async ({ data }: MessageEvent<CaptionRequest>) => {
  try {
    const sizes = new Map<string, [number, number]>();
    const hear = (await pipeline("automatic-speech-recognition", MODEL, {
      revision: REVISION,
      device: "wasm",
      dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status !== "progress" || !p.file) return;
        sizes.set(p.file, [p.loaded ?? 0, p.total ?? 1]);
        const [a, b] = [...sizes.values()].reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
        post({ t: "progress", step: "Loading", p: Math.min(1, a / Math.max(b, 80e6)) });
      },
    })) as AutomaticSpeechRecognitionPipeline;
    const { sound, language } = data;
    const words: Word[] = [];
    for (let at = 0; at < sound.length; ) {
      post({ t: "progress", step: "Listening", p: at / sound.length });
      let stop = Math.min(sound.length, at + 28 * RATE);
      if (stop < sound.length) {
        let best = Infinity;
        for (let s = at + 20 * RATE; s < at + 28 * RATE; s += RATE / 20) {
          let loud = 0;
          for (let i = 0; i < RATE / 5; i++) loud += Math.abs(sound[s + i] ?? 0);
          if (loud < best) (best = loud), (stop = s + RATE / 10);
        }
      }
      const piece = sound.subarray(at, stop);
      if (piece.some((v) => Math.abs(v) > 0.012)) {
        const out = (await hear(piece, { return_timestamps: "word", language, task: "transcribe" })) as { chunks?: { text: string; timestamp: [number, number | null] }[] };
        for (const c of out.chunks ?? []) {
          const text = c.text.trim();
          if (!text || /^[[(♪]/.test(text)) continue;
          const start = at / RATE + c.timestamp[0];
          words.push({ text, start, end: Math.max(start + 0.05, at / RATE + (c.timestamp[1] ?? c.timestamp[0] + 0.3)) });
        }
      }
      at = stop;
    }
    post({ t: "done", words });
  } catch (e) {
    post({ t: "error", message: e instanceof Error && /fetch|network/i.test(e.message) ? "The caption model didn't download. Check your connection and try again." : "Captions didn't work in this browser. Try Chrome or Edge on a computer." });
    console.error(e);
  }
};
