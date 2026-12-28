import { and, eq } from "drizzle-orm";
import { database, type Env } from "./env";
import { hooks } from "./schema";

export function readHook(url: string): "discord" | "slack" | null {
  if (/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,30}\/[\w-]{20,120}$/.test(url)) return "discord";
  if (/^https:\/\/hooks\.slack\.com\/(?:services|triggers|workflows)\/[\w/-]{20,200}$/.test(url)) return "slack";
  return null;
}

export interface Post {
  title: string;
  body?: string;
  url: string;
  tone?: "good" | "bad" | "note";
}
const COLOR = { good: 0x56c98d, bad: 0xf39b46, note: 0xffd23f };
const slackSafe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const shape = (kind: "discord" | "slack", p: Post) =>
  kind === "discord"
    ?
      { username: "Cutroom", allowed_mentions: { parse: [] }, embeds: [{ title: p.title.slice(0, 250), url: p.url, description: p.body?.slice(0, 1500), color: COLOR[p.tone ?? "note"] }] }
    : { text: slackSafe(p.title), blocks: [{ type: "section", text: { type: "mrkdwn", text: `<${p.url}|${slackSafe(p.title).replace(/\|/g, "/")}>${p.body ? `\n${slackSafe(p.body.slice(0, 1500))}` : ""}` } }] };

async function send(kind: "discord" | "slack", url: string, p: Post): Promise<number> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(shape(kind, p)), redirect: "manual", signal: AbortSignal.timeout(5000) });
    await r.body?.cancel();
    return r.status;
  } catch {
    return 0;
  }
}
export async function tellChannels(env: Env, projectId: string, p: Post, only?: string): Promise<boolean> {
  const db = database(env);
  const rows = await db.select().from(hooks).where(and(eq(hooks.projectId, projectId), only ? eq(hooks.id, only) : undefined)).limit(5);
  const sent = await Promise.all(rows.map(async (h) => {
    const status = await send(h.kind, h.url, p);
    const ok = status >= 200 && status < 300;
    const broken = [401, 403, 404, 410].includes(status);
    if (broken !== h.broken && (ok || broken)) await db.update(hooks).set({ broken }).where(eq(hooks.id, h.id));
    return ok;
  }));
  return sent.length > 0 && sent.every(Boolean);
}
