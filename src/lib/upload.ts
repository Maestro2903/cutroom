import type { UploadKind } from "./types";
import { call } from "./api";

interface Options {
  projectId?: string;
  videoId?: string;
  token?: string;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}

export async function upload(kind: UploadKind, blob: Blob, name: string, o: Options): Promise<string> {
  if (o.videoId === "sample") return URL.createObjectURL(blob);
  const { key, partSize } = await call<{ key: string; partSize: number }>(
    "POST",
    "/uploads",
    { kind, name, type: blob.type, size: blob.size, projectId: o.projectId ?? "", videoId: o.videoId },
    o.token,
  );
  const query = `?key=${encodeURIComponent(key)}`;
  const count = Math.ceil(blob.size / partSize);
  const parts: { partNumber: number; etag: string }[] = [];
  let next = 1;
  const worker = async () => {
    while (next <= count) {
      const n = next++;
      const chunk = blob.slice((n - 1) * partSize, n * partSize);
      for (let attempt = 0; ; attempt++) {
        o.signal?.throwIfAborted();
        try {
          parts.push(await call("PUT", `/uploads/part/${n}${query}`, chunk));
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      }
      o.onProgress?.(parts.length / count);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(3, count) }, worker));
    await call("POST", `/uploads/complete${query}`, { parts });
  } catch (e) {
    next = count + 1;
    void call("DELETE", `/uploads${query}`).catch(() => {});
    throw e;
  }
  return key;
}
