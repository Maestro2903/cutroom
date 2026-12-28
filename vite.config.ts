import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  build: { outDir: process.env.OUT_DIR ?? "dist", assetsDir: "static" },
  plugins: [react(), tailwindcss(), cloudflare({ persistState: process.env.STATE_DIR ? { path: process.env.STATE_DIR } : true })],
  resolve: { alias: { "onnxruntime-web/webgpu": at("./node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs"), "@shared": at("./shared"), "@": at("./src") } },
  optimizeDeps: { exclude: ["@huggingface/transformers"] },
});
