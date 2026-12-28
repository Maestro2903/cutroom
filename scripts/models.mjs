import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const lock = JSON.parse(readFileSync(at("scripts/models.lock.json"), "utf8"));
const out = "public/models/demucs/";
mkdirSync(at(out), { recursive: true });
mkdirSync(at("public/models/ort/"), { recursive: true });

const good = (data, f) => data.length === f.size && (!f.sha256 || createHash("sha256").update(data).digest("hex") === f.sha256);
const todo = lock.files.filter((f) => !existsSync(at(out + f.path)) || !good(readFileSync(at(out + f.path)), f));
const fetchOne = async (f) => {
  const res = await fetch(`https://huggingface.co/${lock.repo}/resolve/${lock.revision}/${f.path}`);
  if (!res.ok) throw new Error(`${f.path}: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (!good(data, f)) throw new Error(`${f.path}: checksum doesn't match`);
  writeFileSync(at(out + f.path), data);
  console.log("fetched", f.path);
};
const queue = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await fetchOne(queue.shift()); }));

const dist = "node_modules/onnxruntime-web/dist/";
copyFileSync(at(dist + "ort.webgpu.bundle.min.mjs"), at("public/models/ort/ort.mjs"));
const wasm = readFileSync(at(dist + "ort-wasm-simd-threaded.asyncify.wasm"));
const half = Math.ceil(wasm.length / 2);
writeFileSync(at("public/models/ort/wasm.0"), wasm.subarray(0, half));
writeFileSync(at("public/models/ort/wasm.1"), wasm.subarray(half));
console.log(todo.length ? "Audio splitting is ready." : "Audio splitting was already set up.");
