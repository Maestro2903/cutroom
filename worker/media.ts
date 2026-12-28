import type { Env } from "./env";
import { files, type Found } from "./files";

const HOUR = 3600;
const encoder = new TextEncoder();
let cached: { secret: string; key: Promise<CryptoKey> } | undefined;

function signingKey(secret: string) {
  if (cached?.secret !== secret)
    cached = {
      secret,
      key: crypto.subtle.importKey("raw", encoder.encode(`media:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]),
    };
  return cached.key;
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

export async function mediaUrl(env: Env, key: string, download?: string): Promise<string> {
  const expires = (Math.floor(Date.now() / 1000 / (6 * HOUR)) + 2) * 6 * HOUR;
  const name = download ?? "";
  const mac = await crypto.subtle.sign("HMAC", await signingKey(env.BETTER_AUTH_SECRET), encoder.encode(`${key}\n${expires}\n${name}`));
  const query = new URLSearchParams({ e: String(expires), s: hex(mac), ...(name && { d: name }) });
  return `/media/${key}?${query}`;
}

export async function serveMedia(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  const expires = Number(url.searchParams.get("e"));
  const name = url.searchParams.get("d") ?? "";
  const sig = url.searchParams.get("s") ?? "";
  if (!/^[0-9a-f]{64}$/.test(sig) || !(expires > Date.now() / 1000)) return new Response("This link has expired.", { status: 403 });
  const bytes = Uint8Array.from(sig.match(/../g)!, (h) => parseInt(h, 16));
  const ok = await crypto.subtle.verify("HMAC", await signingKey(env.BETTER_AUTH_SECRET), bytes, encoder.encode(`${key}\n${expires}\n${name}`));
  if (!ok) return new Response("This link isn't valid.", { status: 403 });

  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=21600, immutable",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  const describe = (o: Found) => {
    headers.set("etag", o.httpEtag);
    headers.set("content-type", o.httpMetadata?.contentType ?? "application/octet-stream");
    if (name) headers.set("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  };

  const range = parseRange(req.headers.get("range"));
  if (req.method === "HEAD") {
    const o = await files(env).head(key);
    if (!o) return new Response(null, { status: 404 });
    describe(o);
    headers.set("content-length", String(o.size));
    return new Response(null, { headers });
  }
  let o: Awaited<ReturnType<ReturnType<typeof files>["get"]>>;
  try {
    o = await files(env).get(key, { range, onlyIf: req.headers });
  } catch (e) {
    if (range) return new Response(null, { status: 416 });
    throw e;
  }
  if (!o) return new Response("Not found", { status: 404 });
  describe(o);
  if (!("body" in o)) return new Response(null, { status: 304, headers });
  if (!range) {
    headers.set("content-length", String(o.size));
    return new Response(o.body, { headers });
  }
  const start = "suffix" in range ? Math.max(0, o.size - range.suffix) : range.offset;
  if (start >= o.size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${o.size}` } });
  const end = "suffix" in range || range.length === undefined ? o.size - 1 : Math.min(o.size, start + range.length) - 1;
  headers.set("content-range", `bytes ${start}-${end}/${o.size}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(o.body, { status: 206, headers });
}

type Range = { offset: number; length?: number } | { suffix: number };
export function parseRange(header: string | null): Range | undefined {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return undefined;
  if (!m[1]) return { suffix: Number(m[2]) };
  const offset = Number(m[1]);
  if (!m[2]) return { offset };
  const length = Number(m[2]) - offset + 1;
  return length > 0 ? { offset, length } : undefined;
}
