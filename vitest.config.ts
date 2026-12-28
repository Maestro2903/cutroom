import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] }, resolve: { alias: { "@shared": at("./shared"), "@": at("./src") } } });
