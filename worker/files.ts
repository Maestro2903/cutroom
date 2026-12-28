import { AwsClient } from "aws4fetch";
import type { Env } from "./env";

interface Part { partNumber: number; etag: string }
interface Upload {
  uploadId: string;
  uploadPart(n: number, body: ReadableStream, size: number): Promise<Part>;
  complete(parts: Part[]): Promise<{ size: number }>;
  abort(): Promise<void>;
}
export interface Found {
  size: number;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
}
export type Range = { offset: number; length?: number } | { suffix: number };
export interface Storage {
  createMultipartUpload(key: string, o: { httpMetadata: { contentType: string } }): Promise<Upload>;
  resumeMultipartUpload(key: string, uploadId: string): Upload;
  head(key: string): Promise<Found | null>;
  get(key: string, o: { range?: Range; onlyIf: Headers }): Promise<Found | (Found & { body: ReadableStream }) | null>;
  delete(keys: string[]): Promise<void>;
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const read = (text: string, tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(text)?.[1];

function backblaze(env: Env): Storage {
  const host = env.B2_ENDPOINT!.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const base = `${env.B2_ENDPOINT!.startsWith("http://") ? "http" : "https"}://${host}/${env.B2_BUCKET}`;
  const aws = new AwsClient({ accessKeyId: env.B2_KEY_ID!, secretAccessKey: env.B2_KEY!, service: "s3", region: /^s3\.([^.]+)\./.exec(host)?.[1] ?? "us-east-1" });
  const send = async (method: string, path: string, headers: Record<string, string> = {}, body?: BodyInit) => {
    const signed = await aws.sign(`${base}${path}`, { method, headers });
    return fetch(signed.url, { method, headers: signed.headers, body });
  };
  const must = async (r: Response, what: string) => {
    const text = await r.text();
    if (!r.ok || /<Error>/.test(text)) throw new Error(`Storage couldn't ${what} (${r.status} ${read(text, "Code") ?? ""})`);
    return text;
  };
  const found = (r: Response): Found => ({
    size: Number(/\/(\d+)$/.exec(r.headers.get("content-range") ?? "")?.[1] ?? r.headers.get("content-length")),
    httpEtag: r.headers.get("etag") ?? "",
    httpMetadata: { contentType: r.headers.get("content-type") ?? undefined },
  });
  const head = async (key: string) => {
    const r = await send("HEAD", `/${key}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Storage couldn't find a file (${r.status})`);
    return found(r);
  };
  const upload = (key: string, uploadId: string): Upload => ({
    uploadId,
    async uploadPart(n, body, size) {
      const { readable, writable } = new FixedLengthStream(size);
      const [r] = await Promise.all([send("PUT", `/${key}?partNumber=${n}&uploadId=${encodeURIComponent(uploadId)}`, {}, readable), body.pipeTo(writable)]);
      await must(r, "save a part");
      return { partNumber: n, etag: r.headers.get("etag")! };
    },
    async complete(parts) {
      const list = parts.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${xml(p.etag)}</ETag></Part>`).join("");
      await must(await send("POST", `/${key}?uploadId=${encodeURIComponent(uploadId)}`, { "content-type": "application/xml" }, `<CompleteMultipartUpload xmlns="http://s3.amazonaws.com/doc/2006-03-01/">${list}</CompleteMultipartUpload>`), "finish an upload");
      return { size: (await head(key))?.size ?? 0 };
    },
    async abort() {
      const r = await send("DELETE", `/${key}?uploadId=${encodeURIComponent(uploadId)}`);
      if (r.status !== 404) await must(r, "stop an upload");
    },
  });
  return {
    async createMultipartUpload(key, { httpMetadata }) {
      const id = read(await must(await send("POST", `/${key}?uploads=`, { "content-type": httpMetadata.contentType }), "start an upload"), "UploadId");
      if (!id) throw new Error("Storage didn't start the upload");
      return upload(key, id);
    },
    resumeMultipartUpload: upload,
    head,
    async get(key, { range, onlyIf }) {
      const known = onlyIf.get("if-none-match");
      const r = await send("GET", `/${key}`, {
        ...(range && { range: "suffix" in range ? `bytes=-${range.suffix}` : `bytes=${range.offset}-${range.length === undefined ? "" : range.offset + range.length - 1}` }),
        ...(known && { "if-none-match": known }),
      });
      if (r.status === 404) return null;
      if (r.status === 416) throw new RangeError("Past the end");
      if (r.status === 304) return { size: 0, httpEtag: r.headers.get("etag") ?? known! };
      if (!r.ok || !r.body) throw new Error(`Storage couldn't read a file (${r.status})`);
      return { ...found(r), body: r.body };
    },
    async delete(keys) {
      const text = `<Delete xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Quiet>true</Quiet>${keys.map((k) => `<Object><Key>${xml(k)}</Key></Object>`).join("")}</Delete>`;
      const md5 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("MD5", new TextEncoder().encode(text)))));
      await must(await send("POST", "?delete=", { "content-type": "application/xml", "content-md5": md5 }, text), "delete files");
    },
  };
}

const hasB2 = (env: Env) => Boolean(env.B2_ENDPOINT && env.B2_BUCKET && env.B2_KEY_ID && env.B2_KEY);
export const canStore = (env: Env) => Boolean(env.BUCKET) || hasB2(env);
const plain = (up: R2MultipartUpload): Upload => ({
  uploadId: up.uploadId,
  uploadPart: (n, body) => up.uploadPart(n, body),
  complete: (parts) => up.complete(parts),
  abort: () => up.abort(),
});
const cloudflare = (bucket: R2Bucket): Storage => ({
  createMultipartUpload: async (key, o) => plain(await bucket.createMultipartUpload(key, o)),
  resumeMultipartUpload: (key, id) => plain(bucket.resumeMultipartUpload(key, id)),
  head: (key) => bucket.head(key),
  get: (key, o) => bucket.get(key, o),
  delete: (keys) => bucket.delete(keys),
});

export function files(env: Env): Storage {
  if (!env.BUCKET) {
    if (!hasB2(env)) throw new Error("There's nowhere to keep files yet");
    return backblaze(env);
  }
  const r2 = cloudflare(env.BUCKET);
  if (!hasB2(env)) return r2;
  const b2 = backblaze(env);
  return {
    ...r2,
    head: async (key) => (await r2.head(key)) ?? b2.head(key),
    get: async (key, o) => (await r2.get(key, o)) ?? b2.get(key, o),
    delete: async (keys) => void (await Promise.all([r2.delete(keys), b2.delete(keys)])),
  };
}
