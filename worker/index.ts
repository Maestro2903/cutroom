import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, like, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import * as api from "../shared/api";
import * as shape from "../shared/input";
import type { Comment, HistoryItem, Me, ProjectCard, ProjectDetail, VideoCard, VideoDetail } from "../shared/api";
import { editableProject, fail, person, placesOn, projectAccess, teamAccess, toPerson, unreferenced, videoAccess, workersOn, worksOn, type Session } from "./access";
import { makeAuth } from "./auth";
import { readHook, tellChannels, type Post } from "./channels";
import { canStore, files as fileStore } from "./files";
import { canEmail, sendDigests, stopKey } from "./email";
import { database, devLogin, newId, type Db, type Env } from "./env";
import { mediaUrl, serveMedia } from "./media";
import { withPreview } from "./preview";
import { readMeeting } from "../shared/meetings";
import type { EventType, NoticeKind } from "../shared/live";
import type { Identity, Room } from "./room";
import { account, chatReads, hooks, linkViews, logos, messageReactions, messages, notices, reactions, comments, events, files, folders, members, objects, projects, reviews, session, shareVideos, shares, stars, teamInvites, teamMembers, teams, user, versions, videos } from "./schema";

type App = { Bindings: Env; Variables: { db: Db; me: Session } };
const app = new Hono<App>().basePath("/api");

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof z.ZodError) return c.json({ error: err.issues[0]?.message ?? "Check what you entered." }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on our side. Try again." }, 500);
});
app.notFound((c) => c.json({ error: "Not found" }, 404));

app.post("/auth/:way{sign-in|sign-up}/email", async (c, next) => {
  const { email } = (await c.req.raw.clone().json().catch(() => ({}))) as { email?: unknown };
  const keys = [`from:${c.req.header("cf-connecting-ip") ?? "local"}`, `to:${String(email).trim().toLowerCase().slice(0, 200)}`];
  for (const key of keys) if (!(await c.env.AUTH_LIMIT.limit({ key })).success) throw fail(429, "Too many tries. Wait a minute, then try again.");
  await next();
});
app.on(["GET", "POST"], "/auth/*", (c) => makeAuth(c.env, c.req.url).handler(c.req.raw));

app.get("/config", (c) =>
  c.json({ google: Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET), demo: devLogin(c.env, c.req.url), gifs: Boolean(c.env.KLIPY_KEY), email: canEmail(c.env) }),
);

app.use(async (c, next) => {
  const origin = c.req.header("origin");
  if (c.req.method !== "GET" && origin && origin !== new URL(c.req.url).origin) throw fail(403, "Request blocked.");
  c.set("db", database(c.env));
  const signedIn = c.req.header("cookie")?.includes("session_token");
  const session = signedIn ? await makeAuth(c.env, c.req.url).api.getSession({ headers: c.req.raw.headers }) : null;
  c.set("me", session ? { id: session.user.id, name: session.user.name, image: session.user.image ?? null } : null);
  await next();
});

app.post("/demo/:who", async (c) => {
  if (!devLogin(c.env, c.req.url)) throw fail(404, "Not found");
  const who = c.req.param("who") === "reviewer" ? "Reviewer" : "Editor";
  const body = { email: `${who.toLowerCase()}@demo.localhost`, password: `demo-only-${who}`, name: `Demo ${who}` };
  const auth = makeAuth(c.env, c.req.url);
  const [existing] = await c.var.db.select({ id: user.id }).from(user).where(eq(user.email, body.email));
  return existing
    ? auth.api.signInEmail({ body, asResponse: true })
    : auth.api.signUpEmail({ body, asResponse: true });
});

const need = (c: Context<App>) => {
  if (!c.var.me) throw fail(401, "Sign in to continue.");
  return c.var.me;
};
const share = (c: Context<App>) => c.req.header("x-share-token") || undefined;
const seal = async (env: Env, token: string, password: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`share:${env.BETTER_AUTH_SECRET}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${token}\n${password}`))), (b) => b.toString(16).padStart(2, "0")).join("");
};
async function checkShare(c: Context<App>, token: string, password: string) {
  const [row] = await c.var.db.select().from(shares).where(eq(shares.token, token));
  if (!row) return;
  if (row.expiresAt && row.expiresAt < new Date()) throw fail(404, "This link has expired. Ask for a new one.");
  if (!row.password) return;
  if (!password) throw fail(401, "This video needs a password.");
  if ((await seal(c.env, token, password)) !== row.password) {
    await limit(c);
    throw fail(401, "That password isn't right.");
  }
}
app.use(async (c, next) => {
  const token = share(c);
  if (token) await checkShare(c, token, decodeURIComponent(c.req.header("x-share-password") ?? ""));
  await next();
});
const body = async <T extends z.ZodType>(c: Context<App>, schema: T): Promise<z.output<T>> =>
  schema.parse(await c.req.json().catch(() => ({})));
const limit = async (c: Context<App>, what = "") => {
  const key = what + (c.var.me?.id ?? c.req.header("cf-connecting-ip") ?? "local");
  if (!(await c.env.WRITE_LIMIT.limit({ key })).success) throw fail(429, "You're going a little fast. Wait a moment and try again.");
};
const room = (env: Env, projectId: string) => env.ROOM.get(env.ROOM.idFromName(projectId));

async function record(c: Context<App>, projectId: string, videoId: string | null, type: EventType, detail: Record<string, string | number> = {}, guest?: string) {
  const name = c.var.me?.name ?? guest ?? "Someone";
  await c.var.db.insert(events).values({ projectId, videoId, type, actorId: c.var.me?.id ?? null, actorName: name, detail });
  c.executionCtx.waitUntil(room(c.env, projectId).announce({ t: "changed", type, video: videoId, by: c.var.me?.id ?? null, name, detail }).catch(() => {}));
}
const post = (c: Context<App>, projectId: string, videoId: string, p: Omit<Post, "url">, commentId?: string) =>
  c.executionCtx.waitUntil(tellChannels(c.env, projectId, { ...p, url: `${new URL(c.req.url).origin}/v/${videoId}${commentId ? `#${commentId}` : ""}` }).catch(() => {}));
interface Tell { to: Iterable<string | null | undefined>; kind: NoticeKind; projectId?: string | null; teamId?: string; videoId?: string | null; commentId?: string | null; body?: string; guest?: string }
async function notify(c: Context<App>, list: Tell[]): Promise<string[]> {
  const db = c.var.db;
  const chosen = new Map<string, Tell>();
  for (const n of list) for (const id of n.to) if (id && id !== c.var.me?.id && !chosen.has(id)) chosen.set(id, n);
  if (!chosen.size) return [];
  const people = await db.select({ id: user.id, name: user.name, notify: user.notify }).from(user).where(inArray(user.id, [...chosen.keys()].slice(0, 90)));
  const told = people.filter((p) => p.notify === "all" || !["note", "version", "call", "opened", "due"].includes(chosen.get(p.id)!.kind));
  for (let i = 0; i < told.length; i += 9)
    await db.insert(notices).values(told.slice(i, i + 9).map((p) => {
      const n = chosen.get(p.id)!;
      return { userId: p.id, kind: n.kind, projectId: n.projectId ?? null, teamId: n.teamId ?? null, videoId: n.videoId ?? null, commentId: n.commentId ?? null, actorName: c.var.me?.name ?? n.guest ?? "Someone", actorImage: c.var.me?.image ?? null, body: n.kind === "call" ? (n.body ?? "") : clip(n.body ?? "") };
    }));
  c.executionCtx.waitUntil(Promise.all(told.map((p) => room(c.env, `user:${p.id}`).ping())).catch(() => {}));
  return told.map((p) => p.name);
}
const team = async (db: Db, project: Parameters<typeof workersOn>[1], only?: "editor") =>
  (await workersOn(db, project)).filter((m) => !only || m.role !== "reviewer").map(({ role: _, viaTeam: __, ...p }) => p);
const clip = (s: string) => (s.length > 90 ? `${s.slice(0, 88).trimEnd()}…` : s);
const cutOf = async (env: Env, v: { posterKey: string | null; stripKey: string | null; width: number; height: number }) => ({
  poster: v.posterKey ? await mediaUrl(env, v.posterKey) : null,
  strip: v.stripKey ? await mediaUrl(env, v.stripKey) : null,
  width: v.width,
  height: v.height,
});
const touch = (db: Db, id: string) => db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));

app.get("/me", async (c) => {
  if (!c.var.me) return c.json(null);
  const id = c.var.me.id;
  const [row] = await c.var.db
    .select({ ...person, email: user.email, bio: user.bio, notify: user.notify, emails: user.emails, logo: sql<number | null>`(SELECT updated_at FROM logos WHERE id = ${`u${id}`})`, used: sql<number>`(SELECT coalesce(sum(size), 0) FROM objects WHERE owner_id = ${id})` })
    .from(user)
    .where(eq(user.id, id));
  if (!row) return c.json(null);
  const { used, logo, ...rest } = row;
  return c.json({ ...rest, logo: logoUrl(`u${id}`, logo), usedBytes: used, limitBytes: Number(c.env.USER_BYTES) } satisfies Me);
});

app.patch("/me", async (c) => {
  const me = need(c);
  const patch = await body(c, shape.profilePatch);
  if (patch.handle) {
    const [taken] = await c.var.db.select({ id: user.id }).from(user).where(eq(user.handle, patch.handle));
    if (taken && taken.id !== me.id) throw fail(409, "That username is taken.");
  }
  if (Object.keys(patch).length) await c.var.db.update(user).set({ ...patch, updatedAt: new Date() }).where(eq(user.id, me.id));
  return c.json({ ok: true });
});

const logoUrl = (id: string, at: number | null | undefined) => (at ? `/api/logo/${id}?v=${at}` : null);
app.get("/logo/:id", async (c) => {
  const [row] = await c.var.db.select().from(logos).where(eq(logos.id, c.req.param("id")));
  if (!row) throw fail(404, "No logo here.");
  return c.body(Uint8Array.from(atob(row.data), (x) => x.charCodeAt(0)), 200, { "content-type": row.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" });
});
const setLogo = async (c: Context<App>, id: string) => {
  const { data } = await body(c, z.object({ data: z.string().max(Math.ceil(api.LIMITS.logo * 1.34) + 8, "That logo is too big.").regex(/^[A-Za-z0-9+/]+={0,2}$/).nullable() }));
  if (data === null) return void (await c.var.db.delete(logos).where(eq(logos.id, id)));
  const head = atob(data.slice(0, 24));
  const type = head.startsWith("\x89PNG") ? "image/png" : head.startsWith("RIFF") && head.slice(8, 12) === "WEBP" ? "image/webp" : null;
  if (!type) throw fail(400, "Use a picture for the logo.");
  const row = { type, data, updatedAt: new Date() } as const;
  await c.var.db.insert(logos).values({ id, ...row }).onConflictDoUpdate({ target: logos.id, set: row });
};
app.put("/me/logo", async (c) => {
  const me = need(c);
  await limit(c);
  await setLogo(c, `u${me.id}`);
  return c.json({ ok: true });
});
const brandOf = async (db: Db, project: { teamId: string | null; ownerId: string }): Promise<api.Brand | null> => {
  const id = project.teamId ? `t${project.teamId}` : `u${project.ownerId}`;
  const [[logo], [who]] = await Promise.all([
    db.select({ at: logos.updatedAt }).from(logos).where(eq(logos.id, id)),
    project.teamId ? db.select({ name: teams.name }).from(teams).where(eq(teams.id, project.teamId)) : db.select({ name: user.name }).from(user).where(eq(user.id, project.ownerId)),
  ]);
  return logo && who ? { name: who.name, logo: logoUrl(id, logo.at.getTime())! } : null;
};

const handOver = async (db: Db, teamId: string, from: string, to: string) => {
  const theirs = db.select({ id: projects.id }).from(projects).where(eq(projects.teamId, teamId));
  await db.update(projects).set({ ownerId: to }).where(and(eq(projects.teamId, teamId), eq(projects.ownerId, from)));
  await db.update(objects).set({ ownerId: to }).where(and(eq(objects.ownerId, from), inArray(objects.projectId, theirs)));
  await db.delete(members).where(and(eq(members.userId, from), inArray(members.projectId, theirs)));
};
app.delete("/me", async (c) => {
  const me = need(c);
  await limit(c);
  const db = c.var.db;
  const { username } = await body(c, z.object({ username: z.string() }));
  const [row] = await db.select({ handle: user.handle }).from(user).where(eq(user.id, me.id));
  if (!row || username.trim().toLowerCase() !== row.handle) throw fail(400, "Type your username exactly to delete your account.");
  const mine = await db.select({ id: teams.id, name: teams.name }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId)).where(eq(teamMembers.userId, me.id)).limit(50);
  const everyone = mine.length ? await db.select().from(teamMembers).where(inArray(teamMembers.teamId, mine.map((t) => t.id))).orderBy(asc(teamMembers.createdAt)) : [];
  const plan = mine.map((t) => { const others = everyone.filter((m) => m.teamId === t.id && m.userId !== me.id); return { ...t, others: others.length, heir: others.find((m) => m.role === "owner")?.userId }; });
  const stuck = plan.filter((t) => t.others && !t.heir);
  if (stuck.length) throw fail(409, `Make someone else an owner of ${stuck.map((t) => t.name).join(", ")} first, so the team isn't left without one.`);
  for (const t of plan) {
    if (t.heir) await changePlaces(c, eq(projects.teamId, t.id), async () => { await db.delete(teamMembers).where(and(eq(teamMembers.teamId, t.id), eq(teamMembers.userId, me.id))); await handOver(db, t.id, me.id, t.heir!); });
    else await db.delete(teams).where(eq(teams.id, t.id));
  }
  await changePlaces(c, eq(projects.ownerId, me.id), () => db.delete(projects).where(eq(projects.ownerId, me.id)));
  await db.update(comments).set({ guestName: "Deleted account", authorId: null }).where(eq(comments.authorId, me.id));
  await db.update(comments).set({ assigneeId: null }).where(eq(comments.assigneeId, me.id));
  await db.update(events).set({ actorName: "Deleted account" }).where(eq(events.actorId, me.id));
  await db.delete(messages).where(eq(messages.authorId, me.id));
  await db.delete(members).where(eq(members.userId, me.id));
  await db.delete(notices).where(eq(notices.userId, me.id));
  await db.delete(logos).where(eq(logos.id, `u${me.id}`));
  await db.delete(account).where(eq(account.userId, me.id));
  await db.delete(session).where(eq(session.userId, me.id));
  await db.update(user).set({ name: "Deleted account", email: `${me.id}@deleted.invalid`, handle: `deleted-${newId(12)}`, image: null, bio: "", emails: false, updatedAt: new Date() }).where(eq(user.id, me.id));
  c.executionCtx.waitUntil(sweep(c.env, eq(objects.ownerId, me.id)).catch(() => {}));
  for (const pair of (c.req.header("cookie") ?? "").split(";")) {
    const name = pair.split("=")[0]!.trim();
    if (/session_(token|data)/.test(name)) c.header("set-cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${name.startsWith("__Secure-") ? "; Secure" : ""}`, { append: true });
  }
  return c.json({ ok: true });
});

const stopCheck = async (c: Context<App>) => {
  const id = c.req.query("u") ?? "";
  if (!id || (await stopKey(c.env, id)) !== c.req.query("s")) throw fail(400, "This link isn't complete. Copy the whole address from the email.");
  return id;
};
app.get("/email/stop", async (c) => {
  await stopCheck(c);
  return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Stop emails</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0c;color:#fafafa;font:15px/1.5 system-ui"><form method="post" style="text-align:center"><h1 style="font-size:26px;font-weight:500">Stop emails from Cutroom?</h1><p style="color:#a8a8a8">You'll still see notifications in the app.</p><button style="margin-top:12px;border:0;border-radius:99px;padding:11px 22px;font:500 15px system-ui;background:#ddd">Stop emails</button></form>`);
});
app.post("/email/stop", async (c) => {
  await c.var.db.update(user).set({ emails: false }).where(eq(user.id, await stopCheck(c)));
  return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Emails stopped</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0c;color:#fafafa;font:15px/1.5 system-ui"><p>Done. You can turn them back on in your notification settings.</p>`);
});

app.get("/gifs", async (c) => {
  if (!c.env.KLIPY_KEY) throw fail(404, "GIF search isn't set up.");
  if (!c.var.me) await onLink(c);
  await limit(c, "gif:");
  const words = (c.req.query("q") ?? "").trim().slice(0, 60);
  const query = new URLSearchParams({ per_page: "24", content_filter: "high", customer_id: c.var.me?.id ?? "guest", ...(words && { q: words }) });
  const r = await fetch(`${c.env.KLIPY_URL ?? "https://api.klipy.com"}/api/v1/${encodeURIComponent(c.env.KLIPY_KEY)}/gifs/${words ? "search" : "trending"}?${query}`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!r?.ok) throw fail(502, "GIF search isn't answering. Try again in a moment.");
  const json = (await r.json()) as { data?: { data?: { id?: number | string; title?: string; file?: Record<string, { gif?: Shot; webp?: Shot } | undefined> }[] } };
  const list = (json.data?.data ?? []).flatMap((g): api.Gif[] => {
    const full = g.file?.md?.gif ?? g.file?.hd?.gif;
    const small = g.file?.xs?.webp ?? g.file?.sm?.webp ?? full;
    return full?.url && small?.url && isGif(full.url) && isGif(small.url) ? [{ id: String(g.id), title: (g.title ?? "GIF").slice(0, 80), preview: small.url, url: full.url, w: full.width || 200, h: full.height || 200 }] : [];
  });
  c.header("cache-control", "private, max-age=300");
  return c.json(list);
});
const isGif = (url: string) => /^https:\/\/static\.klipy\.com\/[\w./-]{5,300}\.(?:gif|webp)$/.test(url);
const pictureUrl = (env: Env, key: string) => (key.startsWith("gif:") ? key.slice(4) : mediaUrl(env, key));
interface Shot { url?: string; width?: number; height?: number }

app.get("/notices", async (c) => {
  const me = need(c);
  const rows = await c.var.db
    .select({ n: notices, project: projects.name, team: teams.name, video: videos.title })
    .from(notices)
    .leftJoin(projects, eq(projects.id, notices.projectId))
    .leftJoin(teams, eq(teams.id, notices.teamId))
    .leftJoin(videos, eq(videos.id, notices.videoId))
    .where(and(eq(notices.userId, me.id), or(isNull(notices.videoId), and(isNotNull(videos.id), isNull(videos.deletedAt))), or(isNull(notices.projectId), worksOn(me.id))))
    .orderBy(desc(notices.id))
    .limit(60);
  return c.json(rows.map(({ n, project, team, video }) => ({ id: n.id, kind: n.kind, projectId: n.projectId, teamId: n.teamId, projectName: project ?? team ?? "", videoId: n.videoId, videoTitle: video, commentId: n.commentId, by: n.actorName, image: n.actorImage, body: n.body, read: n.readAt !== null, at: n.createdAt.getTime() })) satisfies api.Notice[]);
});
app.post("/notices/read", async (c) => {
  const me = need(c);
  const { ids } = await body(c, z.object({ ids: z.array(z.number().int()).max(80).nullable().default(null) }));
  await c.var.db.update(notices).set({ readAt: new Date() }).where(and(eq(notices.userId, me.id), isNull(notices.readAt), ids ? inArray(notices.id, ids) : undefined));
  return c.json({ ok: true });
});

async function cards(c: Context<App>, where: SQL | undefined, max = 60): Promise<ProjectCard[]> {
  const me = c.var.me?.id ?? "";
  const rows = await c.var.db
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      visibility: projects.visibility,
      isTemplate: projects.isTemplate,
      updatedAt: projects.updatedAt,
      teamId: sql<string | null>`(SELECT t.team_id FROM team_members t WHERE t.team_id = ${projects.teamId} AND t.user_id = ${me})`,
      limited: projects.limited,
      owner: person,
      stars: sql<number>`(SELECT count(*) FROM stars s WHERE s.project_id = ${projects.id})`,
      starred: sql<number>`EXISTS (SELECT 1 FROM stars s WHERE s.project_id = ${projects.id} AND s.user_id = ${me})`,
      videoCount: sql<number>`(SELECT count(*) FROM videos v WHERE v.project_id = ${projects.id} AND v.deleted_at IS NULL)`,
      fileCount: sql<number>`(SELECT count(*) FROM files f WHERE f.project_id = ${projects.id})`,
      cuts: sql<string>`(SELECT json_group_array(json_object('posterKey', p, 'stripKey', s, 'width', w, 'height', h)) FROM (
        SELECT ver.poster_key p, ver.strip_key s, ver.width w, ver.height h, max(ver.number) FROM videos v JOIN versions ver ON ver.video_id = v.id
        WHERE v.project_id = ${projects.id} AND v.deleted_at IS NULL GROUP BY v.id ORDER BY max(ver.created_at) DESC LIMIT 8))`,
    })
    .from(projects)
    .innerJoin(user, eq(user.id, projects.ownerId))
    .where(where)
    .orderBy(desc(projects.updatedAt))
    .limit(max);
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      starred: Boolean(r.starred),
      updatedAt: r.updatedAt.getTime(),
      cuts: await Promise.all((JSON.parse(r.cuts) as Parameters<typeof cutOf>[1][]).map((v) => cutOf(c.env, v))),
    })),
  );
}

app.get("/projects", async (c) => {
  const me = need(c);
  return c.json(await cards(c, worksOn(me.id), 200));
});

app.get("/find", async (c) => {
  const me = need(c);
  const db = c.var.db;
  const mine = worksOn(me.id);
  const [p, f, v] = await Promise.all([
    db.select({ id: projects.id, name: projects.name }).from(projects).where(mine).orderBy(desc(projects.updatedAt)).limit(300),
    db.select({ id: folders.id, projectId: folders.projectId, name: folders.name }).from(folders).innerJoin(projects, eq(projects.id, folders.projectId)).where(mine).limit(500),
    db.select({ id: videos.id, projectId: videos.projectId, title: videos.title, folder: folders.name, status: videos.status }).from(videos).innerJoin(projects, eq(projects.id, videos.projectId)).leftJoin(folders, eq(folders.id, videos.folderId)).where(and(mine, isNull(videos.deletedAt))).orderBy(desc(videos.createdAt)).limit(1000),
  ]);
  return c.json({ projects: p, folders: f, videos: v } satisfies api.Found);
});

app.get("/explore", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
  const like = `%${q}%`;
  return c.json(
    await cards(
      c,
      and(
        eq(projects.visibility, "public"),
        c.req.query("templates") ? eq(projects.isTemplate, true) : undefined,
        q ? sql`(${projects.name} LIKE ${like} ESCAPE '\\' OR ${projects.description} LIKE ${like} ESCAPE '\\')` : undefined,
      ),
    ),
  );
});

app.get("/users/:handle", async (c) => {
  const [who] = await c.var.db.select({ ...person, bio: user.bio }).from(user).where(eq(user.handle, c.req.param("handle")));
  if (!who) throw fail(404, "No one here goes by that name.");
  return c.json({ ...who, projects: await cards(c, and(eq(projects.ownerId, who.id), eq(projects.visibility, "public"))) });
});

const canAddTo = async (c: Context<App>, teamId: string) => {
  const { role } = await teamAccess(c.var.db, teamId, c.var.me);
  if (role === "reviewer") throw fail(403, "Reviewers can't add projects to this team.");
};
app.post("/projects", async (c) => {
  const me = need(c);
  await limit(c);
  const input = await body(c, shape.projectInput);
  if (input.teamId) await canAddTo(c, input.teamId);
  const id = newId();
  await c.var.db.insert(projects).values({ id, ownerId: me.id, ...input });
  await record(c, id, null, "project.created", { name: input.name });
  return c.json({ id });
});

const linkOf = (s: typeof shares.$inferSelect, ids: string[], seen?: { n: number; at: number | null }): api.ShareLink => ({
  opened: seen?.n ?? 0, lastOpened: seen?.at ?? null,
  token: s.token, title: s.title, videoIds: ids.length ? ids : [s.videoId], canComment: s.canComment, canDownload: s.canDownload,
  watermark: s.watermark, locked: s.password !== null, expiresAt: s.expiresAt?.getTime() ?? null, createdAt: s.createdAt.getTime(),
});

app.get("/projects/:id", async (c) => {
  const db = c.var.db;
  const { project, role, teamRole } = await projectAccess(db, c.req.param("id"), c.var.me);
  const inside = api.canReview(role);
  const [[card], videoRows, fileRows, memberRows, origin, folderRows, shareRows, itemRows, [teamRow], seenRows] = await Promise.all([
    cards(c, eq(projects.id, project.id), 1),
    db
      .select({
        id: videos.id,
        title: videos.title,
        version: versions,
        author: user.name,
        folderId: videos.folderId,
        status: videos.status,
        dueAt: videos.dueAt,
        createdAt: videos.createdAt,
        notes: sql<number>`(SELECT count(*) FROM comments k WHERE k.video_id = ${videos.id} AND k.parent_id IS NULL AND k.deleted_at IS NULL${inside ? sql`` : sql` AND k.internal = 0`})`,
        openNotes: sql<number>`(SELECT count(*) FROM comments k WHERE k.video_id = ${videos.id} AND k.parent_id IS NULL AND k.resolved_at IS NULL AND k.deleted_at IS NULL${inside ? sql`` : sql` AND k.internal = 0`})`,
        forMe: sql<number>`EXISTS (SELECT 1 FROM comments k WHERE k.video_id = ${videos.id} AND k.assignee_id = ${c.var.me?.id ?? ""} AND k.resolved_at IS NULL AND k.deleted_at IS NULL)`,
      })
      .from(videos)
      .innerJoin(versions, eq(versions.videoId, videos.id))
      .leftJoin(user, eq(user.id, versions.authorId))
      .where(and(eq(videos.projectId, project.id), isNull(videos.deletedAt)))
      .orderBy(desc(videos.createdAt), desc(versions.number))
      .limit(400),
    db.select().from(files).where(eq(files.projectId, project.id)).orderBy(asc(files.name)),
    inside ? workersOn(db, project) : [],
    project.forkedFrom
      ? db.select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.id, project.forkedFrom), eq(projects.visibility, "public")))
      : [],
    db.select({ id: folders.id, parentId: folders.parentId, name: folders.name }).from(folders).where(eq(folders.projectId, project.id)).orderBy(asc(folders.name)),
    api.canEdit(role) ? db.select({ share: shares }).from(shares).innerJoin(videos, eq(videos.id, shares.videoId)).where(eq(videos.projectId, project.id)).orderBy(desc(shares.createdAt)).limit(100) : [],
    api.canEdit(role) ? db.select({ token: shareVideos.token, videoId: shareVideos.videoId }).from(shareVideos).innerJoin(videos, eq(videos.id, shareVideos.videoId)).where(eq(videos.projectId, project.id)).orderBy(asc(shareVideos.position)).limit(2000) : [],
    project.teamId && teamRole ? db.select({ id: teams.id, name: teams.name, people: sql<number>`(SELECT count(*) FROM team_members t WHERE t.team_id = ${project.teamId})` }).from(teams).where(eq(teams.id, project.teamId)) : [],
    api.canEdit(role) ? db.select({ token: linkViews.token, n: sql<number>`count(DISTINCT ${linkViews.viewer})`, at: sql<number>`max(${linkViews.seenAt})` }).from(linkViews).innerJoin(videos, eq(videos.id, linkViews.videoId)).where(eq(videos.projectId, project.id)).groupBy(linkViews.token) : [],
  ]);
  const states = await db
    .select({ versionId: reviews.versionId, state: reviews.state })
    .from(reviews)
    .innerJoin(versions, eq(versions.id, reviews.versionId))
    .innerJoin(videos, eq(videos.id, versions.videoId))
    .where(eq(videos.projectId, project.id));
  const stateOf = (id: string): api.ReviewState => {
    const all = states.filter((s) => s.versionId === id);
    return all.some((s) => s.state === "changes") ? "changes" : all.length ? "approved" : "open";
  };
  const detail: ProjectDetail = {
    ...card!,
    meeting: inside ? project.meeting : null,
    role,
    forkedFrom: origin[0] ?? null,
    folders: folderRows,
    shares: shareRows.map(({ share: x }) => linkOf(x, itemRows.filter((v) => v.token === x.token).map((v) => v.videoId), seenRows.find((v) => v.token === x.token))),
    videos: await Promise.all(
      [...Map.groupBy(videoRows, (v) => v.id).values()].map(async (rows) => {
        const { id, title, openNotes, notes, folderId, status, forMe, createdAt, dueAt, author, version } = rows[0]!;
        const history = await Promise.all(
          rows.slice(0, 5).map(async ({ version: v, author }) => ({
            number: v.number,
            message: v.message,
            author,
            cut: await cutOf(c.env, v),
            state: stateOf(v.id),
            createdAt: v.createdAt.getTime(),
          })),
        );
        return {
          id,
          title,
          openNotes,
          notes,
          folderId,
          status,
          forMe: Boolean(forMe),
          dueAt: inside ? (dueAt?.getTime() ?? null) : null,
          pages: version.pages?.length ?? null,
          author,
          createdAt: createdAt.getTime(),
          history,
          versions: version.number,
          cut: history[0]!.cut,
          frames: version.frames,
          rate: { num: version.rateNum, den: version.rateDen },
          updatedAt: history[0]!.createdAt,
        };
      }),
    ),
    files: await Promise.all(
      fileRows.map(async (f) => ({ id: f.id, name: f.name, size: f.size, url: await mediaUrl(c.env, f.key, f.name), createdAt: f.createdAt.getTime() })),
    ),
    members: memberRows,
    team: teamRow && teamRole ? { id: teamRow.id, name: teamRow.name, people: teamRow.people } : null,
  };
  return c.json(detail);
});

async function changePlaces(c: Context<App>, which: SQL, change: () => Promise<unknown>) {
  const ids = (await c.var.db.select({ id: projects.id }).from(projects).where(which).orderBy(desc(projects.updatedAt)).limit(90)).map((p) => p.id);
  const before = await placesOn(c.var.db, ids);
  await change();
  const after = await placesOn(c.var.db, ids);
  const out = [...before].flatMap(([id, people]) => [...people].filter((p) => !after.get(id)?.has(p)).map((p) => [id, p] as const));
  c.executionCtx.waitUntil(Promise.all(out.slice(0, 200).map(([id, p]) => room(c.env, id).remove({ user: p }))).catch(() => {}));
}

app.patch("/projects/:id", async (c) => {
  const { project, role } = await editableProject(c.var.db, c.req.param("id"), c.var.me);
  const patch = await body(c, shape.projectPatch);
  if ((patch.visibility || patch.limited !== undefined || patch.teamId !== undefined) && role !== "owner") throw fail(403, "Only the owner can change who sees this project.");
  if (patch.teamId && patch.teamId !== project.teamId) await canAddTo(c, patch.teamId);
  const save = () => c.var.db.update(projects).set({ ...patch, updatedAt: new Date() }).where(eq(projects.id, project.id));
  await (patch.limited !== undefined || patch.teamId !== undefined ? changePlaces(c, eq(projects.id, project.id), save) : save());
  if (patch.name && patch.name !== project.name) await record(c, project.id, null, "project.renamed", { from: project.name, to: patch.name });
  const kind = (p: { visibility: string; isTemplate: boolean }) => (p.isTemplate ? "template" : p.visibility);
  const next = kind({ ...project, ...patch });
  if (next !== kind(project)) await record(c, project.id, null, "project.shared", { to: next });
  return c.json({ ok: true });
});

const meetingProject = async (c: Context<App>) => {
  await limit(c);
  const { project, role } = await projectAccess(c.var.db, c.req.param("id") ?? "", need(c));
  if (!api.canReview(role)) throw fail(403, "Only people on this project can do that.");
  return project;
};
app.put("/projects/:id/meeting", async (c) => {
  const project = await meetingProject(c);
  const { url } = await body(c, z.object({ url: z.string().max(1000).nullable() }));
  const found = url === null ? null : readMeeting(url);
  if (url !== null && !found) throw fail(400, "That isn't a link from a meeting app we know.");
  await c.var.db.update(projects).set({ meeting: found?.url ?? null }).where(eq(projects.id, project.id));
  await record(c, project.id, null, found ? "meeting.set" : "meeting.removed", found ? { service: found.service.name } : {});
  return c.json({ ok: true });
});
app.post("/projects/:id/meeting/invite", async (c) => {
  const project = await meetingProject(c);
  if (!project.meeting) throw fail(400, "Add a meeting link first.");
  const told = await notify(c, [{ to: (await team(c.var.db, project)).map((p) => p.id), kind: "call", projectId: project.id, body: project.meeting }]);
  return c.json({ told });
});

app.delete("/projects/:id", async (c) => {
  const { project, role } = await projectAccess(c.var.db, c.req.param("id"), c.var.me);
  if (role !== "owner") throw fail(403, "Only the owner can delete this project.");
  const keys = await mediaKeys(c.var.db, eq(videos.projectId, project.id), project.id);
  await c.var.db.delete(projects).where(eq(projects.id, project.id));
  c.executionCtx.waitUntil(sweep(c.env, or(eq(objects.projectId, project.id), inArray(objects.key, keys))));
  return c.json({ ok: true });
});

app.put("/projects/:id/star", async (c) => {
  const me = need(c);
  const { project } = await projectAccess(c.var.db, c.req.param("id"), me);
  await c.var.db.insert(stars).values({ projectId: project.id, userId: me.id }).onConflictDoNothing();
  return c.json({ ok: true });
});
app.delete("/projects/:id/star", async (c) => {
  const me = need(c);
  await c.var.db.delete(stars).where(and(eq(stars.projectId, c.req.param("id")), eq(stars.userId, me.id)));
  return c.json({ ok: true });
});

app.post("/projects/:id/fork", async (c) => {
  const me = need(c);
  await limit(c);
  const db = c.var.db;
  const { project } = await projectAccess(db, c.req.param("id"), me);
  const [fileRows, cuts] = await Promise.all([
    db.select().from(files).where(eq(files.projectId, project.id)),
    db
      .select({ title: videos.title, version: versions, top: sql<number>`max(${versions.number})` })
      .from(videos)
      .innerJoin(versions, eq(versions.videoId, videos.id))
      .where(and(eq(videos.projectId, project.id), isNull(videos.deletedAt)))
      .groupBy(videos.id),
  ]);
  const id = newId();
  const now = new Date();
  const steps = [
    ...fileRows.map((f) => db.insert(files).values({ ...f, id: newId(), projectId: id, createdAt: now })),
    ...cuts.flatMap(({ title, version }) => {
      const videoId = newId();
      return [
        db.insert(videos).values({ id: videoId, projectId: id, title }),
        db.insert(versions).values({ ...version, id: newId(), videoId, number: 1, message: `From ${project.name}`, createdAt: now }),
      ];
    }),
  ];
  await db.batch([
    db.insert(projects).values({ id, ownerId: me.id, name: project.name, description: project.description, forkedFrom: project.id }),
    ...steps,
  ]);
  await record(c, id, null, "project.forked", { from: project.name });
  return c.json({ id });
});

app.post("/projects/:id/members", async (c) => {
  const { project, role } = await projectAccess(c.var.db, c.req.param("id"), c.var.me);
  if (role !== "owner") throw fail(403, "Only the owner can add people.");
  const input = await body(c, z.object({ handle: z.string().trim(), role: z.enum(["editor", "reviewer"]) }));
  const [who] = await c.var.db.select({ id: user.id, name: user.name }).from(user).where(eq(user.handle, input.handle.replace(/^@/, "").toLowerCase()));
  if (!who) throw fail(404, "Nobody has that username. They need to sign in once first.");
  if (who.id === project.ownerId) throw fail(400, "You already own this project.");
  await c.var.db
    .insert(members)
    .values({ projectId: project.id, userId: who.id, role: input.role })
    .onConflictDoUpdate({ target: [members.projectId, members.userId], set: { role: input.role } });
  await record(c, project.id, null, "member.added", { name: who.name, role: input.role });
  await notify(c, [{ to: [who.id], kind: "added", projectId: project.id, body: input.role === "editor" ? "an editor" : "a reviewer" }]);
  return c.json({ ok: true });
});
app.delete("/projects/:id/members/:userId", async (c) => {
  const me = need(c);
  const { project, role } = await projectAccess(c.var.db, c.req.param("id"), me);
  if (role !== "owner" && c.req.param("userId") !== me.id) throw fail(403, "Only the owner can remove people.");
  await changePlaces(c, eq(projects.id, project.id), () => c.var.db.delete(members).where(and(eq(members.projectId, project.id), eq(members.userId, c.req.param("userId")))));
  const [who] = await c.var.db.select({ name: user.name }).from(user).where(eq(user.id, c.req.param("userId")));
  await record(c, project.id, null, "member.removed", { name: who?.name ?? "Someone" });
  return c.json({ ok: true });
});

app.get("/projects/:id/hooks", async (c) => {
  const { project } = await editableProject(c.var.db, c.req.param("id"), need(c));
  return c.json((await c.var.db.select({ id: hooks.id, kind: hooks.kind, broken: hooks.broken, createdAt: hooks.createdAt }).from(hooks).where(eq(hooks.projectId, project.id)).orderBy(asc(hooks.createdAt))).map((h) => ({ ...h, createdAt: h.createdAt.getTime() })) satisfies api.Hook[]);
});
app.post("/projects/:id/hooks", async (c) => {
  await limit(c);
  const db = c.var.db;
  const { project } = await editableProject(db, c.req.param("id"), need(c));
  const { url } = await body(c, z.object({ url: z.string().trim().max(400) }));
  const kind = readHook(url);
  if (!kind) throw fail(400, "That isn't a webhook address from Discord or Slack.");
  const have = await db.select({ url: hooks.url }).from(hooks).where(eq(hooks.projectId, project.id));
  if (have.some((h) => h.url === url)) throw fail(400, "That channel is already connected.");
  if (have.length >= 5) throw fail(400, "A project can post to five channels at most.");
  const id = newId();
  await db.insert(hooks).values({ id, projectId: project.id, kind, url });
  if (!(await tellChannels(c.env, project.id, { title: `${project.name} is connected`, body: "New comments, versions and approvals will show up here.", url: `${new URL(c.req.url).origin}/p/${project.id}`, tone: "good" }, id))) {
    await db.delete(hooks).where(eq(hooks.id, id));
    throw fail(400, `${kind === "slack" ? "Slack" : "Discord"} didn't accept that address. Copy it again and check the channel still exists.`);
  }
  await record(c, project.id, null, "hook.added", { kind });
  return c.json({ id });
});
app.delete("/projects/:id/hooks/:hook", async (c) => {
  const { project } = await editableProject(c.var.db, c.req.param("id"), need(c));
  const [gone] = await c.var.db.delete(hooks).where(and(eq(hooks.id, c.req.param("hook")), eq(hooks.projectId, project.id))).returning();
  if (gone) await record(c, project.id, null, "hook.removed", { kind: gone.kind });
  return c.json({ ok: true });
});

app.get("/teams", async (c) => {
  const me = need(c);
  const rows = await c.var.db
    .select({ id: teams.id, name: teams.name, role: teamMembers.role, people: sql<number>`(SELECT count(*) FROM team_members t WHERE t.team_id = ${teams.id})`, logo: sql<number | null>`(SELECT l.updated_at FROM logos l WHERE l.id = 't' || ${teams.id})` })
    .from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId)).where(eq(teamMembers.userId, me.id)).orderBy(asc(teams.createdAt)).limit(50);
  return c.json(rows.map((t) => ({ ...t, logo: logoUrl(`t${t.id}`, t.logo) })) satisfies api.TeamCard[]);
});
const teamInput = z.object({ name: z.string().trim().min(1, "Give it a name").max(60) });
app.post("/teams", async (c) => {
  const me = need(c);
  await limit(c);
  const { name } = await body(c, teamInput);
  const [mine] = await c.var.db.select({ n: count() }).from(teamMembers).where(eq(teamMembers.userId, me.id));
  if (mine!.n >= 50) throw fail(400, "You can be in 50 teams at most.");
  const id = newId();
  await c.var.db.insert(teams).values({ id, name });
  await c.var.db.insert(teamMembers).values({ teamId: id, userId: me.id, role: "owner" });
  return c.json({ id });
});
app.get("/teams/:id", async (c) => {
  const { team: t, role } = await teamAccess(c.var.db, c.req.param("id"), need(c));
  const people = await c.var.db.select({ ...person, role: teamMembers.role }).from(teamMembers).innerJoin(user, eq(user.id, teamMembers.userId)).where(eq(teamMembers.teamId, t.id)).orderBy(asc(teamMembers.createdAt)).limit(200);
  return c.json({ id: t.id, name: t.name, role, members: people } satisfies api.TeamDetail);
});
const ownTeam = async (c: Context<App>) => {
  await limit(c);
  const access = await teamAccess(c.var.db, c.req.param("id") ?? "", need(c));
  if (access.role !== "owner") throw fail(403, "Only the team's owners can do that.");
  return access.team;
};
app.patch("/teams/:id", async (c) => {
  const t = await ownTeam(c);
  await c.var.db.update(teams).set(await body(c, teamInput)).where(eq(teams.id, t.id));
  return c.json({ ok: true });
});
app.delete("/teams/:id", async (c) => {
  const t = await ownTeam(c);
  await c.var.db.delete(logos).where(eq(logos.id, `t${t.id}`));
  await changePlaces(c, eq(projects.teamId, t.id), () => c.var.db.delete(teams).where(eq(teams.id, t.id)));
  return c.json({ ok: true });
});
const ownersOf = async (db: Db, teamId: string) => (await db.select({ id: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, "owner"))).orderBy(asc(teamMembers.createdAt))).map((o) => o.id);
app.put("/teams/:id/logo", async (c) => {
  await setLogo(c, `t${(await ownTeam(c)).id}`);
  return c.json({ ok: true });
});
app.post("/teams/:id/members", async (c) => {
  const t = await ownTeam(c);
  const input = await body(c, z.object({ handle: z.string().trim(), role: z.enum(["owner", "editor", "reviewer"]) }));
  const [who] = await c.var.db.select({ id: user.id }).from(user).where(eq(user.handle, input.handle.replace(/^@/, "").toLowerCase()));
  if (!who) throw fail(404, "Nobody has that username. They need to sign in once first.");
  const owners = await ownersOf(c.var.db, t.id);
  const [had] = await c.var.db.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, t.id), eq(teamMembers.userId, who.id)));
  if (input.role !== "owner" && owners.length === 1 && owners[0] === who.id) throw fail(400, "A team needs an owner. Make someone else an owner first.");
  await changePlaces(c, eq(projects.teamId, t.id), () => c.var.db.insert(teamMembers).values({ teamId: t.id, userId: who.id, role: input.role }).onConflictDoUpdate({ target: [teamMembers.teamId, teamMembers.userId], set: { role: input.role } }));
  if (!had) await notify(c, [{ to: [who.id], kind: "team", teamId: t.id, body: { owner: "an owner", editor: "an editor", reviewer: "a reviewer" }[input.role] }]);
  else c.executionCtx.waitUntil(room(c.env, `user:${who.id}`).ping().catch(() => {}));
  return c.json({ ok: true });
});
app.delete("/teams/:id/members/:userId", async (c) => {
  const me = need(c);
  await limit(c);
  const db = c.var.db;
  const { team: t, role } = await teamAccess(db, c.req.param("id"), me);
  const who = c.req.param("userId");
  if (role !== "owner" && who !== me.id) throw fail(403, "Only the team's owners can remove people.");
  const owners = await ownersOf(db, t.id);
  const heir = owners.find((o) => o !== who);
  if (!heir) throw fail(400, "You're the only owner. Make someone else an owner first, or delete the team.");
  await changePlaces(c, eq(projects.teamId, t.id), async () => {
    await db.delete(teamMembers).where(and(eq(teamMembers.teamId, t.id), eq(teamMembers.userId, who)));
    await handOver(db, t.id, who, heir);
  });
  return c.json({ ok: true });
});
app.post("/teams/:id/invite", async (c) => {
  const t = await ownTeam(c);
  const input = await body(c, z.object({ role: z.enum(["editor", "reviewer"]), fresh: z.boolean().default(false) }));
  const db = c.var.db;
  const same = and(eq(teamInvites.teamId, t.id), eq(teamInvites.role, input.role));
  const [had] = input.fresh ? [] : await db.select().from(teamInvites).where(and(same, gt(teamInvites.expiresAt, new Date(Date.now() + 86_400_000))));
  if (had) return c.json({ token: had.token, expiresAt: had.expiresAt.getTime() });
  await db.delete(teamInvites).where(same);
  const token = newId() + newId();
  const expiresAt = new Date(Date.now() + 14 * 86_400_000);
  await db.insert(teamInvites).values({ token, teamId: t.id, role: input.role, expiresAt });
  return c.json({ token, expiresAt: expiresAt.getTime() });
});
const invited = async (c: Context<App>) => {
  const [row] = await c.var.db.select({ team: teams, role: teamInvites.role }).from(teamInvites).innerJoin(teams, eq(teams.id, teamInvites.teamId)).where(and(eq(teamInvites.token, c.req.param("token") ?? ""), gt(teamInvites.expiresAt, new Date())));
  if (!row) throw fail(404, "This invite has expired or been turned off. Ask for a new one.");
  return row;
};
app.get("/join/:token", async (c) => {
  const { team: t, role } = await invited(c);
  const people = await c.var.db.select({ id: user.id, name: user.name, image: user.image }).from(teamMembers).innerJoin(user, eq(user.id, teamMembers.userId)).where(eq(teamMembers.teamId, t.id)).orderBy(asc(teamMembers.createdAt)).limit(200);
  const [logo] = await c.var.db.select({ at: logos.updatedAt }).from(logos).where(eq(logos.id, `t${t.id}`));
  return c.json({ id: t.id, name: t.name, role, logo: logoUrl(`t${t.id}`, logo?.at.getTime()), people: people.length, faces: people.slice(0, 5).map(({ id: _, ...p }) => p), already: people.some((p) => p.id === c.var.me?.id) } satisfies api.Invite);
});
app.post("/join/:token", async (c) => {
  const me = need(c);
  await limit(c);
  const { team: t, role } = await invited(c);
  await c.var.db.insert(teamMembers).values({ teamId: t.id, userId: me.id, role }).onConflictDoNothing();
  return c.json({ id: t.id });
});
app.get("/people", async (c) => {
  const me = need(c);
  const rows = await c.var.db.select(person).from(user).where(sql`${user.id} <> ${me.id} AND (
    ${user.id} IN (SELECT o.user_id FROM team_members t JOIN team_members o ON o.team_id = t.team_id WHERE t.user_id = ${me.id})
    OR ${user.id} IN (SELECT m.user_id FROM members m JOIN projects p ON p.id = m.project_id WHERE p.owner_id = ${me.id})
    OR ${user.id} IN (SELECT p.owner_id FROM members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ${me.id}))`).orderBy(asc(user.name)).limit(200);
  return c.json(rows satisfies api.Person[]);
});

const TYPES: Partial<Record<z.infer<typeof shape.uploadInput>["kind"], RegExp>> = {
  video: /^video\/(mp4|webm|quicktime)$/,
  poster: /^image\/jpeg$/,
  audio: /^audio\/(webm|mp4|ogg)$/,
  stem: /^audio\/mp4$/,
  page: /^image\/(jpeg|png|webp)$/,
  image: /^image\/(jpeg|png|webp|gif)$/,
  clip: /^video\/(mp4|webm)$/,
};

app.post("/uploads", async (c) => {
  const db = c.var.db;
  const input = await body(c, shape.uploadInput);
  await limit(c, input.kind === "page" ? "page:" : "");
  let project;
  if (input.videoId && ["audio", "clip", "image"].includes(input.kind)) {
    const access = await videoAccess(db, input.videoId ?? "", c.var.me, share(c));
    if (!access.canComment) throw fail(403, "You can watch this video but not comment on it.");
    project = access.project;
  } else if (["image", "audio", "clip"].includes(input.kind)) {
    const access = await projectAccess(db, input.projectId, need(c));
    if (!api.canReview(access.role)) throw fail(403, "Only people on this project can send this.");
    project = access.project;
  } else project = (await editableProject(db, input.projectId, need(c))).project;

  if (!canStore(c.env)) throw fail(507, "Uploads aren't turned on for this site yet.");
  const type = input.type.split(";")[0]!.trim().toLowerCase();
  const allowed = TYPES[input.kind];
  if (allowed && !allowed.test(type)) throw fail(400, "That file type isn't supported here.");
  if (input.size > api.LIMITS[input.kind])
    throw fail(413, `That file is too big. The limit is ${Math.round(api.LIMITS[input.kind] / 1e6)} MB.`);

  const key = `${input.kind}/${newId(26)}`;
  const reserved = await c.env.DB.prepare(
    `INSERT INTO objects (key, owner_id, project_id, kind, name, type, size, ready)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 0
     WHERE (SELECT coalesce(sum(size), 0) FROM objects WHERE owner_id = ?2) + ?7 <= ?8
       AND (SELECT coalesce(sum(size), 0) FROM objects) + ?7 <= ?9`,
  )
    .bind(key, project.ownerId, project.id, input.kind, input.name, type, input.size, Number(c.env.USER_BYTES), Number(c.env.TOTAL_BYTES))
    .run();
  if (!reserved.meta.changes) throw fail(507, "There isn't enough storage left for this. Delete older videos to make room.");

  const contentType = allowed ? type : "application/octet-stream";
  const upload = await fileStore(c.env).createMultipartUpload(key, { httpMetadata: { contentType } });
  await db.update(objects).set({ uploadId: upload.uploadId }).where(eq(objects.key, key));
  return c.json({ key, partSize: api.LIMITS.part });
});

async function pending(c: Context<App>) {
  const [row] = await c.var.db.select().from(objects).where(and(eq(objects.key, c.req.query("key") ?? ""), eq(objects.ready, false)));
  if (!row?.uploadId) throw fail(404, "This upload has expired. Start it again.");
  return { row, upload: fileStore(c.env).resumeMultipartUpload(row.key, row.uploadId) };
}

app.put("/uploads/part/:n", async (c) => {
  const { row, upload } = await pending(c);
  const n = Number(c.req.param("n"));
  const count = Math.ceil(row.size / api.LIMITS.part);
  const expected = n === count ? row.size - (count - 1) * api.LIMITS.part : api.LIMITS.part;
  if (!Number.isInteger(n) || n < 1 || n > count || Number(c.req.header("content-length")) !== expected || !c.req.raw.body)
    throw fail(400, "That part doesn't match the upload.");
  const part = await upload.uploadPart(n, c.req.raw.body, expected);
  return c.json({ partNumber: part.partNumber, etag: part.etag });
});

app.post("/uploads/complete", async (c) => {
  const { row, upload } = await pending(c);
  const { parts } = await body(c, z.object({ parts: z.array(z.object({ partNumber: z.number().int(), etag: z.string() })).min(1).max(1000) }));
  const done = await upload.complete(parts.sort((a, b) => a.partNumber - b.partNumber));
  if (done.size !== row.size) {
    await fileStore(c.env).delete([row.key]);
    await c.var.db.delete(objects).where(eq(objects.key, row.key));
    throw fail(400, "The upload was incomplete. Try again.");
  }
  await c.var.db.update(objects).set({ ready: true, uploadId: null }).where(eq(objects.key, row.key));
  return c.json({ key: row.key });
});

app.delete("/uploads", async (c) => {
  const { row, upload } = await pending(c);
  await upload.abort();
  await c.var.db.delete(objects).where(eq(objects.key, row.key));
  return c.json({ ok: true });
});

async function claim(db: Db, projectId: string, wanted: [string | null, string][]) {
  const list = wanted.filter((w): w is [string, string] => {
    if (w[1] === "image" && w[0]?.startsWith("gif:")) {
      if (!isGif(w[0].slice(4))) throw fail(400, "That GIF can't be used here.");
      return false;
    }
    return w[0] !== null;
  });
  if (!list.length) return [];
  const rows = await db.select().from(objects).where(and(inArray(objects.key, list.map((w) => w[0])), eq(objects.projectId, projectId), eq(objects.ready, true)));
  for (const [key, kind] of list) if (!rows.some((r) => r.key === key && r.kind === kind)) throw fail(400, "That upload didn't finish. Try again.");
  return rows;
}

app.post("/projects/:id/files", async (c) => {
  const { project } = await editableProject(c.var.db, c.req.param("id"), c.var.me);
  const { key } = await body(c, z.object({ key: z.string() }));
  const [object] = await claim(c.var.db, project.id, [[key, "file"]]);
  await c.var.db.insert(files).values({ id: newId(), projectId: project.id, key, name: object!.name, size: object!.size });
  await touch(c.var.db, project.id);
  await record(c, project.id, null, "file.added", { name: object!.name });
  return c.json({ ok: true });
});
app.delete("/files/:id", async (c) => {
  const [file] = await c.var.db.select().from(files).where(eq(files.id, c.req.param("id")));
  if (!file) throw fail(404, "That file is already gone.");
  await editableProject(c.var.db, file.projectId, c.var.me);
  await c.var.db.delete(files).where(eq(files.id, file.id));
  await record(c, file.projectId, null, "file.removed", { name: file.name });
  c.executionCtx.waitUntil(sweep(c.env, eq(objects.key, file.key)));
  return c.json({ ok: true });
});

async function addVersion(c: Context<App>, projectId: string, videoId: string, input: z.output<typeof shape.versionInput>) {
  const { pages } = input;
  if (pages && (input.frames !== pages.length || input.rate.num !== 1 || input.rate.den !== 1 || input.stems.length || input.timelineKey)) throw fail(400, "Those pages don't add up. Upload the file again.");
  await claim(c.var.db, projectId, [...(pages ?? []).map((p): [string, string] => [p.key, "page"]), [input.mediaKey, !pages ? "video" : pages.some((p) => p.key === input.mediaKey) ? "page" : "file"], [input.posterKey, "poster"], [input.stripKey, "poster"], [input.timelineKey, "timeline"], ...input.stems.map((s): [string, string] => [s.key, "stem"])]);
  return c.var.db.insert(versions).values({
    id: newId(),
    videoId,
    number: sql`(SELECT coalesce(max(number), 0) + 1 FROM versions WHERE video_id = ${videoId})`,
    message: input.message,
    mediaKey: input.mediaKey,
    posterKey: input.posterKey,
    stripKey: input.stripKey,
    timelineKey: input.timelineKey,
    pages,
    audio: { peaks: input.peaks, stems: input.stems },
    rateNum: input.rate.num,
    rateDen: input.rate.den,
    frames: input.frames,
    width: input.width,
    height: input.height,
    authorId: c.var.me!.id,
  });
}

const inProject = async (c: Context<App>, projectId: string, folderId: string) => (await c.var.db.select().from(folders).where(and(eq(folders.id, folderId), eq(folders.projectId, projectId))))[0];
const folderAccess = async (c: Context<App>) => {
  const [folder] = await c.var.db.select().from(folders).where(eq(folders.id, c.req.param("id") ?? ""));
  if (!folder) throw fail(404, "That folder is gone.");
  return { folder, ...(await editableProject(c.var.db, folder.projectId, need(c))) };
};
app.post("/projects/:id/folders", async (c) => {
  await limit(c);
  const { project } = await editableProject(c.var.db, c.req.param("id"), need(c));
  const { name, parentId } = await body(c, shape.folderInput);
  if (parentId && !(await inProject(c, project.id, parentId))) throw fail(400, "That folder is gone.");
  const id = newId();
  await c.var.db.insert(folders).values({ id, projectId: project.id, parentId, name });
  await record(c, project.id, null, "folder.added", { name });
  return c.json({ id });
});
app.patch("/folders/:id", async (c) => {
  const { folder, project } = await folderAccess(c);
  const patch = await body(c, shape.folderInput.partial());
  for (let at = patch.parentId, n = 0; at; n++) {
    if (at === folder.id || n > 50) throw fail(400, "A folder can't go inside itself.");
    const up = await inProject(c, project.id, at);
    if (!up) throw fail(400, "That folder is gone.");
    at = up.parentId;
  }
  await c.var.db.update(folders).set({ ...(patch.name && { name: patch.name }), ...(patch.parentId !== undefined && { parentId: patch.parentId }) }).where(eq(folders.id, folder.id));
  await touch(c.var.db, project.id);
  c.executionCtx.waitUntil(room(c.env, project.id).announce({ t: "changed", type: "video.moved", video: null, by: c.var.me!.id, name: c.var.me!.name, detail: { title: folder.name, to: "another place" } }).catch(() => {}));
  return c.json({ ok: true });
});
app.delete("/folders/:id", async (c) => {
  const { folder, project } = await folderAccess(c);
  const db = c.var.db;
  await db.batch([
    db.update(videos).set({ folderId: folder.parentId }).where(eq(videos.folderId, folder.id)),
    db.update(folders).set({ parentId: folder.parentId }).where(eq(folders.parentId, folder.id)),
    db.delete(folders).where(eq(folders.id, folder.id)),
  ]);
  await record(c, project.id, null, "folder.removed", { name: folder.name });
  return c.json({ ok: true });
});
app.post("/projects/:id/bulk", async (c) => {
  await limit(c);
  const db = c.var.db;
  const { project } = await editableProject(db, c.req.param("id"), need(c));
  const { ids, folderId, status, deleted } = await body(c, shape.bulkInput);
  const to = folderId ? await inProject(c, project.id, folderId) : null;
  if (folderId && !to) throw fail(400, "That folder is gone.");
  const rows: { id: string; title: string }[] = [];
  for (let i = 0; i < ids.length; i += 80)
    rows.push(...(await db.update(videos).set({ ...(folderId !== undefined && { folderId }), ...(status && { status }), ...(deleted !== undefined && { deletedAt: deleted ? new Date() : null }) }).where(and(eq(videos.projectId, project.id), inArray(videos.id, ids.slice(i, i + 80)))).returning({ id: videos.id, title: videos.title })));
  if (!rows.length) throw fail(404, "Those videos are gone.");
  await touch(db, project.id);
  const what: Record<string, string | number> = rows.length > 1 ? { count: rows.length, title: rows[0]!.title } : { title: rows[0]!.title };
  const about = rows.length === 1 ? rows[0]!.id : null;
  if (deleted !== undefined) for (const v of rows.slice(0, 20)) await record(c, project.id, v.id, deleted ? "video.deleted" : "video.restored", { title: v.title });
  else if (status) await record(c, project.id, about, "video.status", { ...what, status });
  else await record(c, project.id, about, "video.moved", { ...what, to: to?.name ?? project.name });
  return c.json({ ok: true, count: rows.length });
});
app.post("/videos/:id/stack", async (c) => {
  const db = c.var.db;
  const { video, project } = await editableVideo(c, c.req.param("id"));
  const { from } = await body(c, z.object({ from: z.string() }));
  const { video: top } = await editableVideo(c, from);
  if (top.id === video.id || top.projectId !== video.projectId) throw fail(400, "Those can't be stacked.");
  const [last] = await db.select({ n: sql<number>`max(${versions.number})` }).from(versions).where(eq(versions.videoId, video.id));
  const n = last!.n;
  const kinds = await db.select({ still: sql<number>`${versions.pages} IS NOT NULL` }).from(versions).where(inArray(versions.videoId, [video.id, top.id])).groupBy(sql`${versions.pages} IS NOT NULL`);
  if (kinds.length > 1) throw fail(400, "A video can't be stacked with a photo or a PDF.");
  const links = await db.select({ token: shareVideos.token }).from(shareVideos).where(eq(shareVideos.videoId, video.id));
  const both = links.map((l) => l.token);
  await db.batch([
    db.update(versions).set({ videoId: video.id, number: sql`${versions.number} + ${n}` }).where(eq(versions.videoId, top.id)),
    db.update(comments).set({ videoId: video.id }).where(eq(comments.videoId, top.id)),
    db.update(shares).set({ videoId: video.id }).where(eq(shares.videoId, top.id)),
    ...(both.length ? [db.delete(shareVideos).where(and(eq(shareVideos.videoId, top.id), inArray(shareVideos.token, both.slice(0, 90))))] : []),
    db.update(shareVideos).set({ videoId: video.id }).where(eq(shareVideos.videoId, top.id)),
    db.update(videos).set({ status: "review" }).where(eq(videos.id, video.id)),
    db.delete(videos).where(eq(videos.id, top.id)),
  ]);
  await touch(db, project.id);
  await record(c, project.id, video.id, "version.stacked", { title: top.title, number: n + 1 });
  return c.json({ ok: true, first: n + 1 });
});
app.post("/versions/:id/split", async (c) => {
  const db = c.var.db;
  const [version] = await db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!version) throw fail(404, "That version is gone.");
  const { video, project } = await editableVideo(c, version.videoId);
  const all = await db.select({ id: versions.id, number: versions.number }).from(versions).where(eq(versions.videoId, video.id)).orderBy(asc(versions.number));
  if (all.length < 2) throw fail(400, "It's already on its own.");
  const id = newId();
  await db.batch([
    db.insert(videos).values({ id, projectId: project.id, title: `${video.title} v${version.number}`.slice(0, 80), folderId: video.folderId }),
    db.update(versions).set({ videoId: id, number: 1 }).where(eq(versions.id, version.id)),
    db.update(comments).set({ videoId: id }).where(eq(comments.versionId, version.id)),
    ...all.filter((v) => v.number > version.number).map((v) => db.update(versions).set({ number: v.number - 1 }).where(eq(versions.id, v.id))),
  ]);
  await record(c, project.id, video.id, "version.split", { number: version.number });
  return c.json({ id });
});

app.post("/projects/:id/videos", async (c) => {
  const db = c.var.db;
  const { project } = await editableProject(db, c.req.param("id"), c.var.me);
  const input = await body(c, shape.versionInput);
  const id = newId();
  if (input.folderId && !(await inProject(c, project.id, input.folderId))) throw fail(400, "That folder is gone.");
  await db.insert(videos).values({ id, projectId: project.id, title: input.title ?? "Untitled", folderId: input.folderId ?? null });
  try {
    await addVersion(c, project.id, id, input);
  } catch (e) {
    await db.delete(videos).where(eq(videos.id, id));
    throw e;
  }
  await touch(db, project.id);
  await record(c, project.id, id, "video.added", { title: input.title ?? "Untitled", message: input.message });
  return c.json({ id });
});

const editableVideo = async (c: Context<App>, id: string) => {
  const access = await videoAccess(c.var.db, id, need(c));
  if (!api.canEdit(access.role)) throw fail(403, "Only editors can change this video.");
  return access;
};

app.post("/videos/:id/versions", async (c) => {
  const { video, project } = await editableVideo(c, c.req.param("id"));
  const input = await body(c, shape.versionInput);
  const [was] = await c.var.db.select({ pages: versions.pages }).from(versions).where(eq(versions.videoId, video.id)).orderBy(desc(versions.number)).limit(1);
  if (was && (was.pages !== null) !== (input.pages !== null)) throw fail(400, was.pages ? "This isn't a video, so its next version has to be a photo or a PDF." : "The next version of a video has to be a video.");
  await addVersion(c, project.id, video.id, input);
  const [top] = await c.var.db.select({ n: sql<number>`max(${versions.number})` }).from(versions).where(eq(versions.videoId, video.id));
  await c.var.db.update(videos).set({ status: "review" }).where(eq(videos.id, video.id));
  await touch(c.var.db, project.id);
  await record(c, project.id, video.id, "version.added", { number: top!.n, message: input.message });
  await notify(c, [{ to: (await team(c.var.db, project)).map((p) => p.id), kind: "version", projectId: project.id, videoId: video.id, body: `v${top!.n}${input.message ? `: ${input.message}` : ""}` }]);
  post(c, project.id, video.id, { title: `${c.var.me!.name} uploaded v${top!.n} of ${video.title}`, body: input.message });
  return c.json({ ok: true });
});

app.put("/versions/:id/timeline", async (c) => {
  const [version] = await c.var.db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!version) throw fail(404, "That version is gone.");
  const { project } = await editableVideo(c, version.videoId);
  const { key } = await body(c, z.object({ key: z.string() }));
  await claim(c.var.db, project.id, [[key, "timeline"]]);
  await c.var.db.update(versions).set({ timelineKey: key }).where(eq(versions.id, version.id));
  await record(c, project.id, version.videoId, "version.timeline", { number: version.number });
  return c.json({ ok: true });
});

app.put("/versions/:id/stems", async (c) => {
  const [version] = await c.var.db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!version) throw fail(404, "That version is gone.");
  const { project } = await editableVideo(c, version.videoId);
  const { stems } = await body(c, shape.stemsInput);
  const before = version.audio?.stems ?? [];
  await claim(c.var.db, project.id, stems.filter((s) => !before.some((b) => b.key === s.key)).map((s): [string, string] => [s.key, "stem"]));
  await c.var.db.update(versions).set({ audio: { peaks: version.audio?.peaks ?? null, stems } }).where(eq(versions.id, version.id));
  await record(c, project.id, version.videoId, "version.audio", { number: version.number, tracks: stems.length });
  const dropped = before.filter((b) => !stems.some((s) => s.key === b.key)).map((b) => b.key);
  if (dropped.length) c.executionCtx.waitUntil(sweep(c.env, inArray(objects.key, dropped)));
  return c.json({ ok: true });
});

app.patch("/videos/:id", async (c) => {
  const { video, project } = await editableVideo(c, c.req.param("id"));
  const { title, status, dueAt } = await body(c, z.object({ title: shape.name, status: z.enum(api.STATUSES), dueAt: z.number().int().min(0).max(4_102_444_800_000).nullable() }).partial());
  await c.var.db.update(videos).set({ title: title ?? video.title, status: status ?? video.status, ...(dueAt !== undefined && { dueAt: dueAt === null ? null : new Date(dueAt), dueTold: false }) }).where(eq(videos.id, video.id));
  if (status && status !== video.status) await record(c, project.id, video.id, "video.status", { title: video.title, status });
  if (dueAt !== undefined && dueAt !== (video.dueAt?.getTime() ?? null)) await record(c, project.id, video.id, "video.due", { title: video.title, ...(dueAt && { on: new Date(dueAt - 43_200_000).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) }) });
  if (title && title !== video.title) await record(c, project.id, video.id, "video.renamed", { from: video.title, to: title });
  return c.json({ ok: true });
});

app.delete("/videos/:id", async (c) => {
  const { video, project } = await editableVideo(c, c.req.param("id"));
  await c.var.db.update(videos).set({ deletedAt: new Date() }).where(eq(videos.id, video.id));
  await record(c, project.id, video.id, "video.deleted", { title: video.title });
  return c.json({ ok: true });
});

async function deletedVideo(c: Context<App>) {
  const [video] = await c.var.db.select().from(videos).where(and(eq(videos.id, c.req.param("id") ?? ""), isNotNull(videos.deletedAt)));
  if (!video) throw fail(404, "That video isn't in recently deleted any more.");
  await editableProject(c.var.db, video.projectId, need(c));
  return video;
}
app.post("/videos/:id/restore", async (c) => {
  const video = await deletedVideo(c);
  await c.var.db.update(videos).set({ deletedAt: null }).where(eq(videos.id, video.id));
  await record(c, video.projectId, video.id, "video.restored", { title: video.title });
  return c.json({ ok: true });
});
app.delete("/videos/:id/forever", async (c) => {
  const video = await deletedVideo(c);
  const keys = await mediaKeys(c.var.db, eq(videos.id, video.id));
  await c.env.DB.prepare("UPDATE shares SET video_id = (SELECT s.video_id FROM share_videos s WHERE s.token = shares.token AND s.video_id <> ?1 ORDER BY s.position LIMIT 1) WHERE video_id = ?1 AND EXISTS (SELECT 1 FROM share_videos s WHERE s.token = shares.token AND s.video_id <> ?1)").bind(video.id).run();
  await c.var.db.delete(videos).where(eq(videos.id, video.id));
  c.executionCtx.waitUntil(sweep(c.env, inArray(objects.key, keys)));
  return c.json({ ok: true });
});

app.get("/projects/:id/trash", async (c) => {
  const { project } = await editableProject(c.var.db, c.req.param("id"), need(c));
  const rows = await c.var.db
    .select({ video: videos, version: versions, top: sql<number>`max(${versions.number})` })
    .from(videos)
    .innerJoin(versions, eq(versions.videoId, videos.id))
    .where(and(eq(videos.projectId, project.id), isNotNull(videos.deletedAt)))
    .groupBy(videos.id)
    .orderBy(desc(videos.deletedAt));
  return c.json({
    videos: await Promise.all(rows.map(async ({ video, version }) => ({ id: video.id, title: video.title, cut: await cutOf(c.env, version), deletedAt: video.deletedAt!.getTime() }))),
  });
});

app.post("/versions/:id/restore", async (c) => {
  const [old] = await c.var.db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!old) throw fail(404, "That version is gone.");
  const { video, project } = await editableVideo(c, old.videoId);
  const id = newId();
  await c.var.db.insert(versions).values({
    ...old,
    id,
    number: sql`(SELECT max(number) + 1 FROM versions WHERE video_id = ${video.id})`,
    message: `Back to v${old.number}${old.message ? `: ${old.message}` : ""}`.slice(0, 280),
    authorId: c.var.me!.id,
    createdAt: new Date(),
  });
  await touch(c.var.db, project.id);
  await record(c, project.id, video.id, "version.restored", { number: old.number });
  return c.json({ id });
});

app.put("/versions/:id/extras", async (c) => {
  const [version] = await c.var.db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!version) throw fail(404, "That version is gone.");
  const { project } = await editableVideo(c, version.videoId);
  const input = await body(c, shape.extrasInput);
  await claim(c.var.db, project.id, [[input.stripKey, "poster"]]);
  await c.var.db
    .update(versions)
    .set({ stripKey: version.stripKey ?? input.stripKey, audio: { stems: version.audio?.stems ?? [], peaks: version.audio?.peaks ?? input.peaks } })
    .where(eq(versions.id, version.id));
  return c.json({ ok: true });
});

const history = async (c: Context<App>, where: SQL | undefined) => {
  const before = Number(c.req.query("before")) || Number.MAX_SAFE_INTEGER;
  const rows = await c.var.db
    .select({ event: events, image: user.image, title: videos.title })
    .from(events)
    .leftJoin(user, eq(user.id, events.actorId))
    .leftJoin(videos, eq(videos.id, events.videoId))
    .where(and(where, lt(events.id, before), sql`${events.type} NOT LIKE 'edit.%'`))
    .orderBy(desc(events.id))
    .limit(60);
  return c.json(
    rows.map(({ event: e, image, title }): HistoryItem => ({ id: e.id, type: e.type, videoId: e.videoId, videoTitle: title, by: e.actorName, image, detail: e.detail, at: e.createdAt.getTime() })),
  );
};
app.get("/projects/:id/history", async (c) => {
  const { project, role } = await projectAccess(c.var.db, c.req.param("id"), need(c));
  if (!api.canReview(role)) throw fail(403, "Only people on this project can see its history.");
  return history(c, eq(events.projectId, project.id));
});
app.get("/videos/:id/history", async (c) => {
  const { video, role } = await videoAccess(c.var.db, c.req.param("id"), need(c));
  if (!api.canReview(role)) throw fail(403, "Only people on this project can see its history.");
  return history(c, eq(events.videoId, video.id));
});

async function videoDetail(c: Context<App>, id: string): Promise<VideoDetail> {
  const db = c.var.db;
  const { video, project, role, canComment } = await videoAccess(db, id, c.var.me, share(c));
  const showPeople = role !== "guest" && role !== "viewer";
  const [versionRows, commentRows, reviewRows, reactionRows, people, folderRows, link, brand, order] = await Promise.all([
    db.select({ v: versions, author: person }).from(versions).leftJoin(user, eq(user.id, versions.authorId)).where(eq(versions.videoId, id)).orderBy(asc(versions.number)),
    db.select({ k: comments, author: person }).from(comments).leftJoin(user, eq(user.id, comments.authorId)).where(and(eq(comments.videoId, id), isNull(comments.deletedAt), showPeople ? undefined : eq(comments.internal, false))).orderBy(asc(comments.createdAt)).limit(1000),
    db.select({ versionId: reviews.versionId, state: reviews.state, person }).from(reviews).innerJoin(user, eq(user.id, reviews.userId)).innerJoin(versions, eq(versions.id, reviews.versionId)).where(eq(versions.videoId, id)),
    db.select({ commentId: reactions.commentId, emoji: reactions.emoji, userId: reactions.userId, name: user.name }).from(reactions).innerJoin(user, eq(user.id, reactions.userId)).innerJoin(comments, eq(comments.id, reactions.commentId)).where(eq(comments.videoId, id)).limit(3000),
    showPeople ? team(db, project) : [],
    showPeople && video.folderId ? db.select({ id: folders.id, name: folders.name }).from(folders).where(eq(folders.id, video.folderId)) : [],
    role === "guest" ? db.select({ canDownload: shares.canDownload, watermark: shares.watermark }).from(shares).where(eq(shares.token, share(c) ?? "")) : [],
    role === "guest" ? brandOf(db, project) : null,
    db.select({ authorId: comments.authorId, guestName: comments.guestName, first: sql<number>`min(${comments.createdAt})` }).from(comments).innerJoin(videos, eq(videos.id, comments.videoId)).where(eq(videos.projectId, project.id)).groupBy(comments.authorId, comments.guestName).orderBy(sql`min(${comments.createdAt})`, sql`min(${comments.id})`),
  ]);
  const who = (x: { authorId: string | null; guestName: string | null }) => x.authorId ?? `guest:${x.guestName ?? ""}`;
  const hues = new Map(order.map((o, i) => [who(o), i]));
  const showTimeline = role !== "guest";
  return {
    id,
    folder: folderRows[0] ?? null,
    status: video.status,
    title: video.title,
    role,
    canComment,
    project: role === "guest" ? null : { id: project.id, name: project.name },
    versions: await Promise.all(
      versionRows.map(async ({ v, author }) => ({
        id: v.id,
        number: v.number,
        message: v.message,
        url: await mediaUrl(c.env, v.mediaKey, v.pages && !v.pages.some((p) => p.key === v.mediaKey) ? `${video.title}.pdf` : undefined),
        poster: v.posterKey ? await mediaUrl(c.env, v.posterKey) : null,
        strip: v.stripKey ? await mediaUrl(c.env, v.stripKey) : null,
        peaks: v.audio?.peaks ?? null,
        stems: await Promise.all((v.audio?.stems ?? []).map(async (s) => ({ ...s, url: await mediaUrl(c.env, s.key) }))),
        timelineUrl: showTimeline && v.timelineKey ? await mediaUrl(c.env, v.timelineKey) : null,
        hasTimeline: v.timelineKey !== null,
        hasTranscript: v.transcript !== null,
        pages: v.pages ? await Promise.all(v.pages.map(async ({ key, w, h }) => ({ url: await mediaUrl(c.env, key), w, h }))) : null,
        rate: { num: v.rateNum, den: v.rateDen },
        frames: v.frames,
        width: v.width,
        height: v.height,
        author: toPerson(author),
        createdAt: v.createdAt.getTime(),
        reviews: reviewRows.filter((r) => r.versionId === v.id).map(({ person, state }) => ({ person, state })),
      })),
    ),
    comments: await Promise.all(
      commentRows.map(async ({ k, author }): Promise<Comment> => ({
        id: k.id,
        versionId: k.versionId,
        parentId: k.parentId,
        frame: k.frame,
        endFrame: k.endFrame,
        atMs: k.atMs,
        endMs: k.endMs,
        body: k.body,
        drawing: k.drawing as Comment["drawing"],
        audioUrl: k.audioKey ? await mediaUrl(c.env, k.audioKey) : null,
        clipUrl: k.clipKey ? await mediaUrl(c.env, k.clipKey) : null,
        guide: k.guide,
        imageSize: k.imageSize,
        pin: k.pin,
        imageUrl: k.imageKey ? await pictureUrl(c.env, k.imageKey) : null,
        assignee: people.find((p) => p.id === k.assigneeId) ?? null,
        reactions: [...Map.groupBy(reactionRows.filter((x) => x.commentId === k.id), (x) => x.emoji)].map(([emoji, all]) => ({ emoji, names: all.map((x) => x.name), mine: all.some((x) => x.userId === c.var.me?.id) })),
        author: toPerson(author),
        guestName: k.guestName,
        hue: hues.get(who(k)) ?? 0,
        internal: k.internal,
        resolved: k.resolvedAt !== null,
        createdAt: k.createdAt.getTime(),
        mine: Boolean(k.authorId && k.authorId === c.var.me?.id),
      })),
    ),
    people,
    hue: (c.var.me && hues.get(c.var.me.id)) ?? hues.size,
    canDownload: role === "guest" ? Boolean(link[0]?.canDownload) : true,
    watermark: link[0]?.watermark ?? null,
    dueAt: showPeople ? (video.dueAt?.getTime() ?? null) : null,
    brand,
  };
}

app.get("/videos/:id", async (c) => c.json(await videoDetail(c, c.req.param("id"))));
const onLink = async (c: Context<App>) => {
  const token = share(c) ?? "";
  const [row] = await c.var.db.select().from(shares).where(eq(shares.token, token));
  if (!row) throw fail(404, "This link was turned off or never existed.");
  const items = await c.var.db.select({ id: shareVideos.videoId }).from(shareVideos).innerJoin(videos, eq(videos.id, shareVideos.videoId)).where(and(eq(shareVideos.token, token), isNull(videos.deletedAt))).orderBy(asc(shareVideos.position));
  return { row, ids: items.length ? items.map((x) => x.id) : [row.videoId] };
};
app.get("/share", async (c) => {
  const { ids } = await onLink(c);
  const want = c.req.query("v");
  return c.json(await videoDetail(c, want && ids.includes(want) ? want : ids[0]!));
});
app.get("/share/list", async (c) => {
  const { row, ids } = await onLink(c);
  const rows = await c.var.db
    .select({ id: videos.id, title: videos.title, status: videos.status, version: versions, by: user.name, teamId: projects.teamId, ownerId: projects.ownerId, top: sql<number>`max(${versions.number})`, notes: sql<number>`(SELECT count(*) FROM comments k WHERE k.video_id = ${videos.id} AND k.parent_id IS NULL AND k.deleted_at IS NULL AND k.internal = 0)` })
    .from(videos).innerJoin(versions, eq(versions.videoId, videos.id)).innerJoin(projects, eq(projects.id, videos.projectId)).innerJoin(user, eq(user.id, projects.ownerId))
    .where(and(inArray(videos.id, ids.slice(0, 90)), isNull(videos.deletedAt))).groupBy(videos.id);
  if (!rows.length) throw fail(404, "These videos aren't available any more.");
  const items = await Promise.all(ids.flatMap((id) => rows.filter((x) => x.id === id)).map(async (x) => ({ id: x.id, title: x.title, status: x.status, cut: await cutOf(c.env, x.version), frames: x.version.frames, rate: { num: x.version.rateNum, den: x.version.rateDen }, version: x.version.number, notes: x.notes, pages: x.version.pages?.length ?? null })));
  return c.json({ title: row.title || (items.length === 1 ? items[0]!.title : `${items.length} videos`), by: rows[0]!.by, brand: await brandOf(c.var.db, rows[0]!), items } satisfies api.SharedList);
});
app.post("/share/seen", async (c) => {
  await limit(c, "seen:");
  const db = c.var.db;
  const { row, ids } = await onLink(c);
  const input = await body(c, shape.seenInput);
  if (!ids.includes(input.videoId)) throw fail(404, "That video isn't on this link.");
  const [at] = await db.select({ project: projects }).from(videos).innerJoin(projects, eq(projects.id, videos.projectId)).where(eq(videos.id, input.videoId));
  if (c.var.me && (await workersOn(db, at!.project)).some((p) => p.id === c.var.me!.id)) return c.json({ ok: true });
  const viewer = c.var.me?.id ?? `g:${input.viewer}`;
  const name = c.var.me?.name ?? (input.name || null);
  const before = await db.select({ viewer: linkViews.viewer, n: count() }).from(linkViews).where(eq(linkViews.token, row.token)).groupBy(linkViews.viewer).limit(501);
  const known = before.some((v) => v.viewer === viewer);
  if (!known && before.length > 500) return c.json({ ok: true });
  await db.insert(linkViews).values({ token: row.token, videoId: input.videoId, viewer, name, reached: input.reached, seconds: input.seconds, seenAt: new Date() })
    .onConflictDoUpdate({ target: [linkViews.token, linkViews.videoId, linkViews.viewer], set: { reached: sql`max(${linkViews.reached}, ${input.reached})`, seconds: sql`max(${linkViews.seconds}, ${input.seconds})`, seenAt: new Date(), ...(name && { name }) } });
  if (!known) await notify(c, [{ to: [row.createdBy ?? at!.project.ownerId], kind: "opened", projectId: at!.project.id, videoId: input.videoId, body: row.title ?? "", guest: name ?? "Someone" }]);
  return c.json({ ok: true });
});
app.get("/shares/:token/views", async (c) => {
  const [row] = await c.var.db.select().from(shares).where(eq(shares.token, c.req.param("token")));
  if (!row) throw fail(404, "This link was turned off.");
  await editableVideo(c, row.videoId);
  const rows = await c.var.db.select({ v: linkViews, title: videos.title, pages: sql<number>`EXISTS (SELECT 1 FROM versions x WHERE x.video_id = ${videos.id} AND x.pages IS NOT NULL)` }).from(linkViews).innerJoin(videos, eq(videos.id, linkViews.videoId)).where(eq(linkViews.token, row.token)).orderBy(desc(linkViews.seenAt)).limit(300);
  return c.json(rows.map(({ v, title, pages }) => ({ viewer: v.viewer.slice(0, 12), name: v.name, videoId: v.videoId, title, reached: v.reached, seconds: v.seconds, pages: Boolean(pages), seenAt: v.seenAt.getTime() })) satisfies api.LinkView[]);
});
app.get("/versions/:id/transcript", async (c) => {
  const [v] = await c.var.db.select({ videoId: versions.videoId, transcript: versions.transcript }).from(versions).where(eq(versions.id, c.req.param("id")));
  if (!v) throw fail(404, "That version is gone.");
  await videoAccess(c.var.db, v.videoId, c.var.me, share(c));
  return c.json(v.transcript);
});
app.put("/versions/:id/transcript", async (c) => {
  await limit(c);
  const [v] = await c.var.db.select({ id: versions.id, videoId: versions.videoId }).from(versions).where(eq(versions.id, c.req.param("id")));
  if (!v) throw fail(404, "That version is gone.");
  const { role, project } = await videoAccess(c.var.db, v.videoId, need(c));
  if (!api.canReview(role)) throw fail(403, "Only people on this project can add a transcript.");
  await c.var.db.update(versions).set({ transcript: await body(c, shape.transcriptInput) }).where(eq(versions.id, v.id));
  c.executionCtx.waitUntil(room(c.env, project.id).refresh(v.videoId).catch(() => {}));
  return c.json({ ok: true });
});

app.put("/versions/:id/review", async (c) => {
  const me = need(c);
  const db = c.var.db;
  const [version] = await db.select().from(versions).where(eq(versions.id, c.req.param("id")));
  if (!version) throw fail(404, "That version is gone.");
  const { role, project, video } = await videoAccess(db, version.videoId, me);
  if (!api.canReview(role)) throw fail(403, "Only people on this project can review it.");
  const { state } = await body(c, z.object({ state: z.enum(["approved", "changes"]).nullable() }));
  const mine = and(eq(reviews.versionId, version.id), eq(reviews.userId, me.id));
  if (!state) await db.delete(reviews).where(mine);
  else
    await db
      .insert(reviews)
      .values({ versionId: version.id, userId: me.id, state })
      .onConflictDoUpdate({ target: [reviews.versionId, reviews.userId], set: { state, createdAt: new Date() } });
  const now = await db.select({ state: reviews.state }).from(reviews).where(eq(reviews.versionId, version.id));
  await db.update(videos).set({ status: now.some((x) => x.state === "changes") ? "changes" : now.length ? "approved" : "review" }).where(eq(videos.id, version.videoId));
  await record(c, project.id, version.videoId, !state ? "review.cleared" : state === "approved" ? "review.approved" : "review.changes", { number: version.number });
  if (state) await notify(c, [{ to: (await team(db, project, "editor")).map((p) => p.id), kind: state, projectId: project.id, videoId: version.videoId, body: `v${version.number}` }]);
  if (state) post(c, project.id, video.id, { title: state === "approved" ? `${me.name} approved ${video.title} v${version.number}` : `${me.name} asked for changes on ${video.title} v${version.number}`, tone: state === "approved" ? "good" : "bad" });
  return c.json({ ok: true });
});

const mentioned = (text: string, people: api.Person[]) => {
  const handles = new Set([...text.toLowerCase().matchAll(/@([a-z0-9][a-z0-9-]*)/g)].map((m) => m[1]));
  return people.filter((p) => handles.has(p.handle)).map((p) => p.id);
};

const momentOf = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
app.post("/videos/:id/comments", async (c) => {
  await limit(c);
  const db = c.var.db;
  const { video, project, role, canComment } = await videoAccess(db, c.req.param("id"), c.var.me, share(c));
  if (!canComment) throw fail(403, "You can watch this video but not comment on it.");
  const input = await body(c, shape.commentInput);
  if (!c.var.me && !input.guestName) throw fail(400, "Add your name so the editor knows who this is from.");
  const [version] = await db.select().from(versions).where(and(eq(versions.id, input.versionId), eq(versions.videoId, video.id)));
  if (!version) throw fail(400, "That version is gone.");
  if (input.frame !== null && Math.max(input.frame, input.endFrame ?? 0) > version.frames) throw fail(400, "That frame is past the end of the video.");
  const inside = api.canReview(role);
  let internal = inside && input.internal;
  let parentAuthor: string | null = null;
  if (input.parentId) {
    const [parent] = await db.select({ id: comments.id, authorId: comments.authorId, internal: comments.internal }).from(comments).where(and(eq(comments.id, input.parentId), eq(comments.videoId, video.id), isNull(comments.parentId), isNull(comments.deletedAt)));
    if (!parent) throw fail(400, "The comment you're replying to is gone.");
    if (parent.internal && !inside) throw fail(400, "The comment you're replying to is gone.");
    parentAuthor = parent.authorId;
    internal = parent.internal;
  }
  await claim(db, project.id, [[input.audioKey, "audio"], [input.clipKey, "clip"], [input.imageKey, "image"]]);
  const people = await team(db, project);
  const assignee = c.var.me && input.assigneeId ? people.find((p) => p.id === input.assigneeId) : undefined;
  const reply = input.parentId !== null;
  const id = newId();
  await db.insert(comments).values({
    id,
    videoId: video.id,
    versionId: version.id,
    parentId: input.parentId,
    frame: reply ? null : input.frame,
    endFrame: reply ? null : input.endFrame,
    atMs: reply ? null : input.atMs,
    endMs: reply ? null : input.endMs,
    body: input.body,
    drawing: reply ? null : input.drawing,
    pin: reply ? null : input.pin,
    audioKey: input.audioKey,
    clipKey: input.clipKey,
    guide: input.clipKey || input.audioKey ? input.guide : null,
    imageKey: input.imageKey,
    imageSize: input.imageSize,
    assigneeId: assignee?.id ?? null,
    authorId: c.var.me?.id ?? null,
    guestName: c.var.me ? null : input.guestName,
    internal,
  });
  const said = clip(input.body || (input.clipKey ? "Video message" : input.audioKey ? "Voice message" : input.imageKey ? "Picture" : input.drawing?.length ? "Drawing" : "Pointed at the picture"));
  await record(c, project.id, video.id, reply ? "note.replied" : "note.added", { note: input.parentId ?? id, body: said, number: version.number, ...(internal && { internal: 1 }) }, input.guestName);
  const about = { projectId: project.id, videoId: video.id, commentId: input.parentId ?? id, body: said, guest: input.guestName };
  const others = reply ? await db.select({ id: comments.authorId }).from(comments).where(eq(comments.parentId, input.parentId!)).limit(60) : [];
  const told = await notify(c, [
    { ...about, to: mentioned(input.body, people), kind: "mention" },
    { ...about, to: [assignee?.id], kind: "assigned" },
    { ...about, to: [parentAuthor, ...others.map((o) => o.id)], kind: "reply" },
    { ...about, to: people.map((p) => p.id), kind: reply ? "reply" : "note" },
  ]);
  if (!internal) {
    const at = !reply && input.frame !== null ? (version.pages ? `, page ${input.frame + 1}` : ` at ${momentOf(input.atMs ?? Math.round((input.frame * 1000 * version.rateDen) / version.rateNum))}`) : "";
    post(c, project.id, video.id, { title: `${c.var.me?.name ?? input.guestName ?? "Someone"} ${reply ? "replied" : "commented"} on ${video.title}${at}`, body: input.body || said }, input.parentId ?? id);
  }
  return c.json({ id, told: c.var.me ? told : [] });
});

const commentAccess = async (c: Context<App>) => {
  const me = need(c);
  const [comment] = await c.var.db.select().from(comments).where(eq(comments.id, c.req.param("id") ?? ""));
  if (!comment) throw fail(404, "That comment is already gone.");
  const { role, project } = await videoAccess(c.var.db, comment.videoId, me);
  const log = (type: EventType, body = comment.body) => record(c, project.id, comment.videoId, type, { note: comment.parentId ?? comment.id, body: clip(body || (comment.audioKey ? "Voice message" : "Drawing")), ...(comment.internal && { internal: 1 }) });
  return { comment, role, project, log, mine: comment.authorId === me.id };
};
app.patch("/comments/:id", async (c) => {
  const { comment, role, project, mine, log } = await commentAccess(c);
  const patch = await body(c, z.object({ body: z.string().trim().min(1).max(4000), resolved: z.boolean(), internal: z.boolean(), assigneeId: z.string().nullable() }).partial());
  if (patch.assigneeId !== undefined && !api.canReview(role)) throw fail(403, "Only people on this project can assign comments.");
  const about = { projectId: project.id, videoId: comment.videoId, commentId: comment.parentId ?? comment.id, body: comment.body || (comment.clipKey ? "Video message" : comment.audioKey ? "Voice message" : comment.imageKey ? "Picture" : "Drawing") };
  if (patch.assigneeId && !(await team(c.var.db, project)).some((p) => p.id === patch.assigneeId)) throw fail(400, "They aren't on this project.");
  if (patch.body !== undefined && !mine) throw fail(403, "You can only edit your own comments.");
  if (patch.resolved !== undefined && !api.canReview(role)) throw fail(403, "Only people on this project can resolve comments.");
  await c.var.db
    .update(comments)
    .set({
      ...(patch.internal !== undefined && api.canReview(role) && !comment.parentId && { internal: patch.internal }),
      ...(patch.body !== undefined && { body: patch.body }),
      ...(patch.assigneeId !== undefined && { assigneeId: patch.assigneeId }),
      ...(patch.resolved !== undefined && { resolvedAt: patch.resolved ? new Date() : null }),
    })
    .where(eq(comments.id, comment.id));
  if (patch.internal !== undefined && api.canReview(role) && !comment.parentId) {
    await c.var.db.update(comments).set({ internal: patch.internal }).where(eq(comments.parentId, comment.id));
    c.executionCtx.waitUntil(room(c.env, project.id).refresh(comment.videoId).catch(() => {}));
  }
  if (patch.resolved !== undefined && patch.resolved !== (comment.resolvedAt !== null)) await log(patch.resolved ? "note.done" : "note.reopened");
  if (patch.body !== undefined && patch.body !== comment.body) await log("note.edited", patch.body);
  if (patch.assigneeId && patch.assigneeId !== comment.assigneeId) await notify(c, [{ ...about, to: [patch.assigneeId], kind: "assigned" }]);
  if (patch.resolved && !comment.resolvedAt) await notify(c, [{ ...about, to: [comment.authorId], kind: "done" }]);
  if (patch.assigneeId !== undefined) c.executionCtx.waitUntil(room(c.env, project.id).refresh(comment.videoId).catch(() => {}));
  return c.json({ ok: true });
});
app.put("/comments/:id/reactions", async (c) => {
  await limit(c);
  const { comment, project, role } = await commentAccess(c);
  if (!api.canReview(role)) throw fail(403, "Only people on this project can react.");
  const { emoji, on } = await body(c, z.object({ emoji: z.enum(api.REACTIONS), on: z.boolean() }));
  const mine = { commentId: comment.id, userId: c.var.me!.id, emoji };
  if (on) await c.var.db.insert(reactions).values(mine).onConflictDoNothing();
  else await c.var.db.delete(reactions).where(and(eq(reactions.commentId, mine.commentId), eq(reactions.userId, mine.userId), eq(reactions.emoji, emoji)));
  c.executionCtx.waitUntil(room(c.env, project.id).refresh(comment.videoId).catch(() => {}));
  return c.json({ ok: true });
});
app.post("/comments/:id/restore", async (c) => {
  const { comment, role, mine, log } = await commentAccess(c);
  if (!mine && !api.canEdit(role)) throw fail(403, "You can only restore your own comments.");
  await c.var.db.update(comments).set({ deletedAt: null }).where(eq(comments.id, comment.id));
  await log("note.restored");
  return c.json({ ok: true });
});
app.delete("/comments/:id", async (c) => {
  const { comment, role, mine, log } = await commentAccess(c);
  if (!mine && !api.canEdit(role)) throw fail(403, "You can only delete your own comments.");
  await c.var.db.update(comments).set({ deletedAt: new Date() }).where(eq(comments.id, comment.id));
  await log("note.deleted");
  return c.json({ ok: true });
});

const chatAccess = async (c: Context<App>, id: string) => {
  const access = await projectAccess(c.var.db, id, need(c));
  if (!api.canReview(access.role)) throw fail(403, "Only people on this project can chat.");
  return access;
};
const PAGE_OF_CHAT = 50;
async function readMessages(c: Context<App>, where: SQL | undefined, max: number): Promise<api.Message[]> {
  const db = c.var.db;
  const rows = await db.select({ m: messages, author: person, video: videos.title }).from(messages).innerJoin(user, eq(user.id, messages.authorId)).leftJoin(videos, eq(videos.id, messages.videoId)).where(where).orderBy(desc(messages.createdAt), desc(messages.id)).limit(max);
  if (!rows.length) return [];
  const ids = rows.map((x) => x.m.id);
  const quoted = [...new Set(rows.flatMap((x) => (x.m.replyTo ? [x.m.replyTo] : [])))];
  const [reacted, replies] = await Promise.all([
    db.select().from(messageReactions).where(inArray(messageReactions.messageId, ids)),
    quoted.length ? db.select({ id: messages.id, body: messages.body, clip: messages.clipKey, audio: messages.audioKey, name: user.name }).from(messages).innerJoin(user, eq(user.id, messages.authorId)).where(inArray(messages.id, quoted)) : [],
  ]);
  return Promise.all(
    rows.reverse().map(async ({ m, author, video }) => {
      const q = replies.find((x) => x.id === m.replyTo);
      return {
        id: m.id, author, body: m.body, image: m.imageKey ? await pictureUrl(c.env, m.imageKey) : null,
        imageSize: m.imageSize,
        recording: (m.clipKey ?? m.audioKey) ? { url: await mediaUrl(c.env, (m.clipKey ?? m.audioKey)!), camera: Boolean(m.clipKey), length: m.sound?.length ?? 0, wave: m.sound?.wave ?? [] } : null,
        reply: q ? { id: q.id, name: q.name, body: clip(q.body || (q.clip ? "Video message" : q.audio ? "Voice message" : "Picture")) } : null,
        videoId: m.videoId, videoTitle: video, atMs: m.atMs, edited: m.editedAt !== null, at: m.createdAt.getTime(),
        reactions: [...Map.groupBy(reacted.filter((x) => x.messageId === m.id), (x) => x.emoji)].map(([emoji, all]) => ({ emoji, ids: all.map((x) => x.userId) })),
      };
    }),
  );
}
const sayChat = (c: Context<App>, projectId: string, msg: Parameters<Room["chat"]>[0]) => c.executionCtx.waitUntil(room(c.env, projectId).chat(msg).catch(() => {}));

app.get("/projects/:id/chat", async (c) => {
  const { project } = await chatAccess(c, c.req.param("id"));
  const before = Number(c.req.query("before")) || null;
  const [list, reads, people] = await Promise.all([
    readMessages(c, and(eq(messages.projectId, project.id), before ? lt(messages.createdAt, new Date(before)) : undefined), PAGE_OF_CHAT + 1),
    c.var.db.select().from(chatReads).where(eq(chatReads.projectId, project.id)),
    team(c.var.db, project),
  ]);
  return c.json({ messages: list.slice(-PAGE_OF_CHAT), more: list.length > PAGE_OF_CHAT, reads: Object.fromEntries(reads.map((x) => [x.userId, x.readAt.getTime()])), people } satisfies api.Chat);
});
app.post("/projects/:id/chat", async (c) => {
  await limit(c, "chat:");
  const { project } = await chatAccess(c, c.req.param("id"));
  const db = c.var.db;
  const input = await body(c, shape.messageInput);
  const [sent] = await db.select({ author: messages.authorId, project: messages.projectId }).from(messages).where(eq(messages.id, input.nonce));
  if (sent) {
    if (sent.author !== c.var.me!.id || sent.project !== project.id) throw fail(409, "That message was already sent.");
    const [message] = await readMessages(c, eq(messages.id, input.nonce), 1);
    return c.json({ ...message!, nonce: input.nonce });
  }
  await claim(db, project.id, [[input.imageKey, "image"], [input.clipKey, "clip"], [input.audioKey, "audio"]]);
  if (input.videoId) {
    const [v] = await db.select({ id: videos.id }).from(videos).where(and(eq(videos.id, input.videoId), eq(videos.projectId, project.id)));
    if (!v) throw fail(400, "That video isn't in this project.");
  }
  const id = input.nonce;
  const now = new Date();
  await db.insert(messages).values({ id, projectId: project.id, videoId: input.videoId, atMs: input.atMs, authorId: c.var.me!.id, body: input.body, imageKey: input.imageKey, imageSize: input.imageSize, clipKey: input.clipKey, audioKey: input.audioKey, sound: input.sound, replyTo: input.replyTo, createdAt: now });
  const [message] = await readMessages(c, eq(messages.id, id), 1);
  sayChat(c, project.id, { t: "chat", op: "new", message: { ...message!, nonce: input.nonce } });
  const named = input.body.includes("@") ? mentioned(input.body, await team(db, project)) : [];
  if (named.length) await notify(c, [{ to: named, kind: "chat", projectId: project.id, videoId: input.videoId, body: input.body }]);
  return c.json({ ...message!, nonce: input.nonce });
});
const ownMessage = async (c: Context<App>) => {
  const [m] = await c.var.db.select().from(messages).where(eq(messages.id, c.req.param("id") ?? ""));
  if (!m) throw fail(404, "That message is already gone.");
  return { m, ...(await chatAccess(c, m.projectId)) };
};
app.patch("/chat/:id", async (c) => {
  const { m } = await ownMessage(c);
  if (m.authorId !== c.var.me!.id) throw fail(403, "You can only edit your own messages.");
  const { body: text } = await body(c, z.object({ body: z.string().trim().min(1).max(4000) }));
  await c.var.db.update(messages).set({ body: text, editedAt: new Date() }).where(eq(messages.id, m.id));
  const [message] = await readMessages(c, eq(messages.id, m.id), 1);
  sayChat(c, m.projectId, { t: "chat", op: "change", message: message! });
  return c.json(message!);
});
app.delete("/chat/:id", async (c) => {
  const { m, role } = await ownMessage(c);
  if (m.authorId !== c.var.me!.id && role !== "owner") throw fail(403, "You can only delete your own messages.");
  await c.var.db.delete(messages).where(eq(messages.id, m.id));
  sayChat(c, m.projectId, { t: "chat", op: "gone", id: m.id });
  const keys = [m.imageKey, m.clipKey, m.audioKey].filter((k) => k !== null && !k.startsWith("gif:")) as string[];
  if (keys.length) c.executionCtx.waitUntil(sweep(c.env, inArray(objects.key, keys)));
  return c.json({ ok: true });
});
app.put("/chat/:id/reactions", async (c) => {
  await limit(c, "chat:");
  const { m } = await ownMessage(c);
  const { emoji, on } = await body(c, z.object({ emoji: z.enum(api.REACTIONS), on: z.boolean() }));
  const mine = { messageId: m.id, userId: c.var.me!.id, emoji };
  if (on) await c.var.db.insert(messageReactions).values(mine).onConflictDoNothing();
  else await c.var.db.delete(messageReactions).where(and(eq(messageReactions.messageId, m.id), eq(messageReactions.userId, mine.userId), eq(messageReactions.emoji, emoji)));
  const [message] = await readMessages(c, eq(messages.id, m.id), 1);
  sayChat(c, m.projectId, { t: "chat", op: "change", message: message! });
  return c.json(message!);
});
app.put("/projects/:id/chat/read", async (c) => {
  const { project } = await chatAccess(c, c.req.param("id"));
  const now = new Date();
  await c.var.db.insert(chatReads).values({ projectId: project.id, userId: c.var.me!.id, readAt: now }).onConflictDoUpdate({ target: [chatReads.projectId, chatReads.userId], set: { readAt: now } });
  sayChat(c, project.id, { t: "read", user: c.var.me!.id, at: now.getTime() });
  return c.json({ ok: true });
});

app.post("/projects/:id/shares", async (c) => {
  await limit(c);
  const db = c.var.db;
  const { project } = await editableProject(db, c.req.param("id"), need(c));
  const { ids, title, canComment, canDownload, password, days, watermark } = await body(c, shape.shareInput);
  const have = new Set((await db.select({ id: videos.id }).from(videos).where(and(eq(videos.projectId, project.id), isNull(videos.deletedAt), inArray(videos.id, ids.slice(0, 80))))).map((v) => v.id));
  const list = [...new Set(ids)].filter((id) => have.has(id));
  if (!list.length) throw fail(400, "Choose at least one video to share.");
  const token = newId(24);
  const sealed = password ? await seal(c.env, token, password) : null;
  await db.batch([
    db.insert(shares).values({ token, videoId: list[0]!, title: title || null, canComment, canDownload, watermark: watermark || null, password: sealed, expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null, createdBy: c.var.me!.id }),
    ...list.map((videoId, position) => db.insert(shareVideos).values({ token, videoId, position })),
  ]);
  await record(c, project.id, list.length === 1 ? list[0]! : null, "link.created", { kind: canComment ? "notes" : "watch" });
  return c.json({ token });
});
app.delete("/shares/:token", async (c) => {
  const [row] = await c.var.db.select().from(shares).where(eq(shares.token, c.req.param("token")));
  if (!row) return c.json({ ok: true });
  const { project } = await editableVideo(c, row.videoId);
  await c.var.db.delete(shares).where(eq(shares.token, row.token));
  await record(c, project.id, row.videoId, "link.removed");
  c.executionCtx.waitUntil(room(c.env, project.id).remove({ share: row.token }));
  return c.json({ ok: true });
});

app.get("/live/:where/:id", async (c) => {
  if (c.req.header("upgrade") !== "websocket") throw fail(400, "Expected a WebSocket.");
  if (c.req.header("origin") !== new URL(c.req.url).origin) throw fail(403, "Request blocked.");
  const id = c.req.param("id");
  if (c.req.param("where") === "me") {
    const me = need(c);
    const who: Identity = { key: me.id, name: me.name, image: null, only: null, share: null };
    return room(c.env, `user:${me.id}`).fetch(new Request(c.req.url, { headers: { upgrade: "websocket", "x-identity": encodeURIComponent(JSON.stringify(who)) } }));
  }
  const token = c.req.query("share");
  if (token) await checkShare(c, token, c.req.query("password") ?? "");
  let projectId = id;
  let role: api.Role;
  let only: string | null = null;
  if (c.req.param("where") === "video") {
    const access = await videoAccess(c.var.db, id, c.var.me, token);
    projectId = access.project.id;
    role = access.role;
    if (role === "guest") only = id;
  } else role = (await projectAccess(c.var.db, id, c.var.me)).role;
  if (role === "viewer") throw fail(403, "Only people on this project can join live.");
  const guest = (c.req.query("name") ?? "").trim().slice(0, 60) || "Guest";
  const who: Identity = {
    key: c.var.me?.id ?? `guest:${(c.req.query("guest") ?? newId()).slice(0, 24)}`,
    name: c.var.me?.name ?? guest,
    image: c.var.me?.image ?? null,
    only,
    share: only ? (token ?? null) : null,
  };
  return room(c.env, projectId).fetch(new Request(c.req.url, { headers: { upgrade: "websocket", "x-identity": encodeURIComponent(JSON.stringify(who)) } }));
});

async function mediaKeys(db: Db, where: SQL, projectId?: string): Promise<string[]> {
  const [cuts, notes, attached] = await Promise.all([
    db.select({ a: versions.mediaKey, b: versions.posterKey, c: versions.timelineKey, d: versions.stripKey, audio: versions.audio, pages: versions.pages }).from(versions).innerJoin(videos, eq(videos.id, versions.videoId)).where(where),
    db.select({ a: comments.audioKey, b: comments.clipKey, c: comments.imageKey }).from(comments).innerJoin(videos, eq(videos.id, comments.videoId)).where(where),
    projectId ? db.select({ a: files.key }).from(files).where(eq(files.projectId, projectId)) : [],
  ]);
  const keys = [...cuts.flatMap((r) => [r.a, r.b, r.c, r.d, ...(r.audio?.stems.map((s) => s.key) ?? []), ...(r.pages?.map((p) => p.key) ?? [])]), ...notes.flatMap((r) => [r.a, r.b, r.c]), ...attached.map((r) => r.a)];
  return [...new Set(keys.filter((k): k is string => k !== null))].slice(0, 90);
}

async function remindDue(env: Env) {
  const db = database(env);
  const now = Date.now();
  const rows = await db.select({ video: videos, project: projects }).from(videos).innerJoin(projects, eq(projects.id, videos.projectId))
    .where(and(eq(videos.dueTold, false), isNull(videos.deletedAt), ne(videos.status, "approved"), gt(videos.dueAt, new Date(now)), lt(videos.dueAt, new Date(now + 86_400_000)))).limit(6);
  for (const { video, project } of rows) {
    await db.update(videos).set({ dueTold: true }).where(eq(videos.id, video.id));
    const people = (await team(db, project, "editor")).slice(0, 9);
    await db.insert(notices).values(people.map((p) => ({ userId: p.id, kind: "due" as const, projectId: project.id, videoId: video.id, actorName: "Cutroom", body: "within a day" })));
    await Promise.all(people.map((p) => room(env, `user:${p.id}`).ping().catch(() => {})));
  }
}

async function sweep(env: Env, where: SQL | undefined) {
  const db = database(env);
  const dead = await db.select({ key: objects.key, uploadId: objects.uploadId }).from(objects).where(and(where, unreferenced)).limit(80);
  if (!dead.length) return;
  await Promise.all(
    dead.filter((o) => o.uploadId).slice(0, 20).map((o) => fileStore(env).resumeMultipartUpload(o.key, o.uploadId!).abort().catch(() => {})),
  );
  await fileStore(env).delete(dead.map((o) => o.key));
  await db.delete(objects).where(inArray(objects.key, dead.map((o) => o.key)));
}

export { Room } from "./room";

export default {
  async fetch(req, env, ctx) {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/media/")) return serveMedia(req, env);
    if (pathname.startsWith("/api/")) return app.fetch(req, env, ctx);
    return withPreview(req, env);
  },
  async scheduled(_event, env) {
    const month = new Date(Date.now() - 30 * 24 * 3600_000);
    const db = database(env);
    const jobs: Record<string, () => Promise<unknown>> = {
      videos: () => db.delete(videos).where(lt(videos.deletedAt, month)),
      comments: () => db.delete(comments).where(lt(comments.deletedAt, month)),
      notices: () => db.delete(notices).where(lt(notices.createdAt, new Date(Date.now() - 90 * 24 * 3600_000))),
      storage: () => sweep(env, lt(objects.createdAt, new Date(Date.now() - 24 * 3600_000))),
      accounts: () => db.delete(user).where(and(like(user.email, "%@deleted.invalid"), notInArray(user.id, db.select({ id: objects.ownerId }).from(objects)))),
      due: () => remindDue(env),
      email: () => sendDigests(env),
    };
    for (const [name, job] of Object.entries(jobs)) await job().catch((e) => console.error(`Scheduled ${name} failed`, e));
  },
} satisfies ExportedHandler<Env>;
