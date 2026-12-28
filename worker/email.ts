import { and, asc, eq, gt, inArray, isNull, lt, ne, notLike } from "drizzle-orm";
import { database, type Env } from "./env";
import { notices, projects, teams, user, videos } from "./schema";

export const canEmail = (env: Env) => Boolean(env.EMAIL_KEY && env.EMAIL_FROM && env.SITE_URL);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function stopKey(env: Env, id: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`stop:${env.BETTER_AUTH_SECRET}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(id))), (b) => b.toString(16).padStart(2, "0")).join("");
}

interface Line { by: string; said: string; quote: string; where: string; url: string }
export function letter(site: string, name: string, lines: Line[], stop: string) {
  const first = lines[0]!;
  const subject = (lines.length === 1 ? `${first.by} ${first.said}${first.where ? ` (${first.where})` : ""}` : `${lines.length} new things in Cutroom`).slice(0, 150);
  const text = `Hi ${name.split(" ")[0]},\n\n${lines.map((l) => `${l.by} ${l.said}${l.where ? ` (${l.where})` : ""}${l.quote ? `\n  "${l.quote}"` : ""}\n${l.url}`).join("\n\n")}\n\nStop these emails: ${stop}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f3;font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#161616"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><p style="margin:0 0 18px;font-weight:700">Cutroom</p>${lines.map((l) => `<a href="${esc(l.url)}" style="display:block;margin:0 0 10px;padding:14px 16px;background:#fff;border-radius:12px;color:#161616;text-decoration:none"><b>${esc(l.by)}</b> ${esc(l.said)}${l.quote ? `<br><span style="color:#444">${esc(l.quote)}</span>` : ""}${l.where ? `<br><span style="color:#777;font-size:13px">${esc(l.where)}</span>` : ""}</a>`).join("")}<p style="margin:22px 0 0;color:#777;font-size:13px">Sent because you weren't on ${esc(new URL(site).host)} when these happened. <a href="${esc(stop)}" style="color:#777">Stop these emails</a></p></div></body></html>`;
  return { subject, text, html };
}
const SAID: Record<string, (body: string) => string> = {
  chat: () => "mentioned you in chat", mention: () => "mentioned you", assigned: () => "assigned you a comment", note: () => "left a comment", reply: () => "replied", done: () => "resolved your comment",
  approved: (b) => `approved ${b}`, changes: (b) => `asked for changes on ${b}`, version: (b) => `uploaded ${b}`, added: (b) => `added you as ${b}`, call: () => "invited you to a meeting",
  team: (b) => `added you to the team as ${b}`, opened: () => "opened your link", due: (b) => `is due ${b}`,
};
const QUOTED = new Set(["chat", "mention", "assigned", "note", "reply", "done"]);

export async function sendDigests(env: Env) {
  if (!canEmail(env)) return;
  const db = database(env);
  const now = Date.now();
  const rows = await db
    .select({ n: notices, to: { id: user.id, name: user.name, email: user.email }, project: projects.name, team: teams.name, video: videos.title })
    .from(notices).innerJoin(user, eq(user.id, notices.userId)).leftJoin(projects, eq(projects.id, notices.projectId)).leftJoin(teams, eq(teams.id, notices.teamId)).leftJoin(videos, eq(videos.id, notices.videoId))
    .where(and(isNull(notices.readAt), isNull(notices.emailedAt), eq(user.emails, true), eq(user.emailVerified, true), ne(notices.kind, "call"), notLike(user.email, "%.localhost"), notLike(user.email, "%.invalid"), lt(notices.createdAt, new Date(now - 600_000)), gt(notices.createdAt, new Date(now - 86_400_000))))
    .orderBy(asc(notices.id)).limit(400);
  const people = [...Map.groupBy(rows, (r) => r.to.id).values()].slice(0, 25);
  if (!people.length) return;
  const mail = await Promise.all(people.map(async (list) => {
    const { to } = list[0]!;
    const stop = `${env.SITE_URL}/api/email/stop?u=${to.id}&s=${await stopKey(env, to.id)}`;
    const lines = list.slice(-12).map(({ n, project, team, video }): Line => ({
      by: n.kind === "due" ? (video ?? "A video") : n.actorName, said: SAID[n.kind]?.(n.body) ?? "did something", quote: QUOTED.has(n.kind) ? n.body : "",
      where: n.kind === "due" ? (project ?? "") : (video ?? project ?? team ?? ""),
      url: n.videoId ? `${env.SITE_URL}/v/${n.videoId}${n.commentId ? `#${n.commentId}` : ""}` : n.projectId ? `${env.SITE_URL}/p/${n.projectId}` : `${env.SITE_URL}/projects`,
    }));
    return { from: env.EMAIL_FROM, to: [to.email], ...letter(env.SITE_URL!, to.name, lines, stop), headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
  }));
  const r = await fetch(env.EMAIL_URL ?? "https://api.resend.com/emails/batch", { method: "POST", headers: { authorization: `Bearer ${env.EMAIL_KEY}`, "content-type": "application/json" }, body: JSON.stringify(mail), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return console.error("Email wasn't sent", r.status, (await r.text()).slice(0, 300));
  const ids = people.flat().map((x) => x.n.id);
  for (let i = 0; i < ids.length; i += 90) await db.update(notices).set({ emailedAt: new Date() }).where(inArray(notices.id, ids.slice(i, i + 90)));
}
