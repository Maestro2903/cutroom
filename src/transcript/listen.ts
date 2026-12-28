export interface Word {
  text: string;
  start: number;
  end: number;
}
export interface CaptionRequest {
  sound: Float32Array;
  language: string;
}
export type CaptionReply = { t: "progress"; step: string; p: number } | { t: "done"; words: Word[] } | { t: "error"; message: string };

export const LANGUAGES = [["en", "English"], ["hi", "Hindi"], ["ta", "Tamil"], ["te", "Telugu"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["pt", "Portuguese"], ["it", "Italian"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["ar", "Arabic"], ["id", "Indonesian"], ["ru", "Russian"], ["tr", "Turkish"]] as const;

async function listen(file: Blob): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, 16_000);
  const heard = await ctx.decodeAudioData(await file.arrayBuffer());
  const out = new Float32Array(heard.length);
  for (let c = 0; c < heard.numberOfChannels; c++) heard.getChannelData(c).forEach((v, i) => (out[i]! += v / heard.numberOfChannels));
  return out;
}
export async function transcribe(file: Blob, language: string, onProgress: (step: string, p: number) => void, signal: AbortSignal): Promise<Word[]> {
  onProgress("Loading", 0);
  const sound = await listen(file);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    signal.addEventListener("abort", () => (worker.terminate(), reject(signal.reason)), { once: true });
    worker.onerror = () => (worker.terminate(), reject(new Error("Listening stopped. Close some other tabs and try again.")));
    worker.onmessage = ({ data }: MessageEvent<CaptionReply>) => {
      if (data.t === "progress") return onProgress(data.step, data.p);
      worker.terminate();
      if (data.t === "error") reject(new Error(data.message));
      else resolve(data.words);
    };
    worker.postMessage({ sound, language } satisfies CaptionRequest, [sound.buffer]);
  });
}
