export type SplitMode = "two" | "four";
export interface SplitRequest {
  blob: Blob;
  mode: SplitMode;
  slow: boolean;
}
export type SplitReply =
  | { t: "progress"; step: string; p: number }
  | { t: "done"; tracks: { name: string; data: ArrayBuffer; peaks: number[] }[] }
  | { t: "error"; message: string };

export async function hasGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<{ features: { has(n: string): boolean } } | null> } }).gpu;
  return Boolean((await gpu?.requestAdapter().catch(() => null))?.features.has("shader-f16"));
}

export function split(blob: Blob, mode: SplitMode, slow: boolean, onProgress: (step: string, p: number) => void, signal: AbortSignal) {
  return new Promise<{ name: string; blob: Blob; peaks: number[] }[]>((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const stop = () => worker.terminate();
    signal.addEventListener("abort", () => {
      stop();
      reject(signal.reason);
    }, { once: true });
    worker.onerror = () => {
      stop();
      reject(new Error("Splitting stopped. Close some other tabs and try again."));
    };
    worker.onmessage = ({ data }: MessageEvent<SplitReply>) => {
      if (data.t === "progress") return onProgress(data.step, data.p);
      stop();
      if (data.t === "error") return reject(new Error(data.message));
      resolve(data.tracks.map((t) => ({ name: t.name, blob: new Blob([t.data], { type: "audio/mp4" }), peaks: t.peaks })));
    };
    worker.postMessage({ blob, mode, slow } satisfies SplitRequest);
  });
}
