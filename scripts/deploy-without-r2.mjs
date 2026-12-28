import { execSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env: { ...process.env, OUT_DIR: "dist-live" } });
const file = "dist-live/cutroom/wrangler.json";
try {
  run("npx vite build --logLevel warn");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), r2_buckets: [] }));
  run(`npx wrangler deploy -c ${file}`);
} finally {
  rmSync("dist-live", { recursive: true, force: true });
}
