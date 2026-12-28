import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { BRAND } from "../shared/api";
import { database, type Env } from "./env";
import { mediaUrl } from "./media";
import { projects, shares, user, versions, videos } from "./schema";

export async function withPreview(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (/^\/(static|assets)\/|\.\w{2,5}$/.test(url.pathname)) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store", "content-type": "text/plain" } });
  const page = await env.ASSETS.fetch(new Request(new URL("/", url), { headers: req.headers }));
  if (!page.headers.get("content-type")?.includes("text/html")) return page;
  const meta = await describe(new URL(req.url), env).catch(() => null);
  if (!meta) return page;
  const title = `${meta.title} · ${BRAND}`;
  const tags: [string, string][] = [
    ["og:title", meta.title],
    ["og:site_name", BRAND],
    ["og:description", meta.description],
    ["description", meta.description],
    ["twitter:card", meta.image ? "summary_large_image" : "summary"],
    ...(meta.image ? ([["og:image", meta.image]] as [string, string][]) : []),
    ...(meta.index ? [] : ([["robots", "noindex"]] as [string, string][])),
  ];
  return new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(title) })
    .on('meta[name="description"]', { element: (e) => void e.remove() })
    .on("head", {
      element(e) {
        for (const [key, value] of tags)
          e.append(`<meta ${key.startsWith("og:") ? "property" : "name"}="${key}" content="${escape(value)}">`, { html: true });
      },
    })
    .transform(page);
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

async function describe(url: URL, env: Env) {
  const [, section, id] = url.pathname.split("/");
  if (!id) return null;
  const db = database(env);
  const image = async (key: string | null | undefined) => (key ? url.origin + (await mediaUrl(env, key)) : null);
  if (section === "s") {
    const [row] = await db
      .select({ title: sql<string>`coalesce(${shares.title}, ${videos.title})`, many: sql<number>`(SELECT count(*) FROM share_videos x WHERE x.token = ${id})`, number: versions.number, poster: versions.posterKey, locked: shares.password, expires: shares.expiresAt })
      .from(shares)
      .innerJoin(videos, eq(videos.id, shares.videoId))
      .innerJoin(versions, eq(versions.videoId, videos.id))
      .where(and(eq(shares.token, id), isNull(videos.deletedAt)))
      .orderBy(desc(versions.number))
      .limit(1);
    if (row?.locked || (row?.expires && row.expires < new Date())) return { title: "A video to review", description: "Open the link to watch it.", image: null, index: false };
    return row && { title: row.title, description: row.many > 1 ? `${row.many} videos are ready for your comments.` : `Version ${row.number} is ready for your comments.`, image: await image(row.poster), index: false };
  }
  if (section === "p") {
    const [row] = await db
      .select({ name: projects.name, description: projects.description, by: user.name, poster: versions.posterKey })
      .from(projects)
      .innerJoin(user, eq(user.id, projects.ownerId))
      .leftJoin(videos, and(eq(videos.projectId, projects.id), isNull(videos.deletedAt)))
      .leftJoin(versions, eq(versions.videoId, videos.id))
      .where(and(eq(projects.id, id), eq(projects.visibility, "public")))
      .orderBy(desc(versions.createdAt))
      .limit(1);
    return row && { title: row.name, description: row.description || `A project by ${row.by}.`, image: await image(row.poster), index: true };
  }
  const [row] = await db.select({ name: user.name, bio: user.bio }).from(user).where(eq(user.handle, id));
  return row && { title: row.name, description: row.bio || `Projects and templates by ${row.name}.`, image: null, index: true };
}
