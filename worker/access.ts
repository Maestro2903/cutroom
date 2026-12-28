import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { canEdit, canReview, type Person, type Role } from "../shared/api";
import type { Db } from "./env";
import { comments, edits, editSaves, files, members, messages, objects, projects, shares, teamMembers, teams, user, versions, videos } from "./schema";

export type Session = { id: string; name: string; image: string | null } | null;

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 502 | 507, message: string) =>
  new HTTPException(status, { message });

export const person = { id: user.id, name: user.name, handle: user.handle, image: user.image };
export const toPerson = (p: Person | null | undefined): Person | null => (p?.id ? p : null);

const RANK = { viewer: 0, guest: 0, reviewer: 1, editor: 2, owner: 3 } satisfies Record<Role, number>;
export const strongest = (...roles: (Role | null | undefined)[]): Role | null => roles.reduce<Role | null>((best, r) => (r && (!best || RANK[r] > RANK[best]) ? r : best), null);
export const throughTeam = (role: "owner" | "editor" | "reviewer" | null | undefined, limited: boolean): Role | null => (role && (!limited || role === "owner") ? role : null);

export async function projectAccess(db: Db, id: string, me: Session) {
  const [row] = await db
    .select({ project: projects, memberRole: members.role, teamRole: teamMembers.role })
    .from(projects)
    .leftJoin(members, and(eq(members.projectId, projects.id), eq(members.userId, me?.id ?? "")))
    .leftJoin(teamMembers, and(eq(teamMembers.teamId, projects.teamId), eq(teamMembers.userId, me?.id ?? "")))
    .where(eq(projects.id, id));
  const role: Role | null = !row
    ? null
    : strongest(me && row.project.ownerId === me.id ? "owner" : null, row.memberRole, throughTeam(row.teamRole, row.project.limited), row.project.visibility === "public" ? "viewer" : null);
  if (!row || !role) throw fail(404, "This project doesn't exist or you don't have access.");
  return { project: row.project, role, teamRole: row.teamRole };
}

export const worksOn = (id: string) => sql`(${projects.ownerId} = ${id}
  OR EXISTS (SELECT 1 FROM members m WHERE m.project_id = ${projects.id} AND m.user_id = ${id})
  OR EXISTS (SELECT 1 FROM team_members t WHERE t.team_id = ${projects.teamId} AND t.user_id = ${id} AND (${projects.limited} = 0 OR t.role = 'owner')))`;

export interface Worker extends Person {
  role: "owner" | "editor" | "reviewer";
  viaTeam: boolean;
}
export async function workersOn(db: Db, project: { id: string; ownerId: string; teamId: string | null; limited: boolean }): Promise<Worker[]> {
  const [owner, added, inTeam] = await Promise.all([
    db.select(person).from(user).where(eq(user.id, project.ownerId)),
    db.select({ ...person, role: members.role }).from(members).innerJoin(user, eq(user.id, members.userId)).where(eq(members.projectId, project.id)),
    project.teamId ? db.select({ ...person, role: teamMembers.role }).from(teamMembers).innerJoin(user, eq(user.id, teamMembers.userId)).where(eq(teamMembers.teamId, project.teamId)) : [],
  ]);
  const all = new Map<string, Worker>();
  for (const p of owner) all.set(p.id, { ...p, role: "owner", viaTeam: false });
  for (const p of added) if (!all.has(p.id)) all.set(p.id, { ...p, viaTeam: false });
  for (const p of inTeam) {
    const role = throughTeam(p.role, project.limited) as Worker["role"] | null;
    if (!role) continue;
    const had = all.get(p.id);
    if (!had || RANK[role] > RANK[had.role]) all.set(p.id, { ...p, role, viaTeam: true });
  }
  return [...all.values()];
}

export async function placesOn(db: Db, ids: string[]): Promise<Map<string, Set<string>>> {
  if (!ids.length) return new Map();
  const [rows, added] = await Promise.all([
    db.select({ id: projects.id, ownerId: projects.ownerId, teamId: projects.teamId, limited: projects.limited }).from(projects).where(inArray(projects.id, ids)),
    db.select().from(members).where(inArray(members.projectId, ids)),
  ]);
  const teamIds = [...new Set(rows.flatMap((p) => p.teamId ?? []))];
  const inTeams = teamIds.length ? await db.select().from(teamMembers).where(inArray(teamMembers.teamId, teamIds)) : [];
  return new Map(rows.map((p) => [p.id, new Set([
    p.ownerId,
    ...added.filter((m) => m.projectId === p.id).map((m) => m.userId),
    ...inTeams.filter((m) => m.teamId === p.teamId && throughTeam(m.role, p.limited)).map((m) => m.userId),
  ])]));
}

export async function teamAccess(db: Db, id: string, me: Session) {
  const [row] = await db.select({ team: teams, role: teamMembers.role }).from(teams).innerJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), eq(teamMembers.userId, me?.id ?? ""))).where(eq(teams.id, id));
  if (!row) throw fail(404, "This team doesn't exist or you aren't in it.");
  return row;
}

export async function editableProject(db: Db, id: string, me: Session) {
  const access = await projectAccess(db, id, me);
  if (!canEdit(access.role)) throw fail(403, "Only editors can change this project.");
  return access;
}

export async function videoAccess(db: Db, id: string, me: Session, token?: string) {
  const [video] = await db.select().from(videos).where(and(eq(videos.id, id), isNull(videos.deletedAt)));
  if (!video) throw fail(404, "This video doesn't exist or you don't have access.");
  let viaProject: Awaited<ReturnType<typeof projectAccess>> | null = null;
  try {
    viaProject = await projectAccess(db, video.projectId, me);
  } catch (e) {
    if (!token) throw e;
  }
  if (viaProject && canReview(viaProject.role)) return { video, ...viaProject, canComment: true };
  if (token) {
    const [share] = await db.select().from(shares).where(and(eq(shares.token, token), or(eq(shares.videoId, id), sql`EXISTS (SELECT 1 FROM share_videos s WHERE s.token = ${token} AND s.video_id = ${id})`)));
    if (share) {
      const project = viaProject?.project ?? (await db.select().from(projects).where(eq(projects.id, video.projectId)))[0]!;
      return { video, project, role: "guest" as Role, canComment: share.canComment };
    }
  }
  if (!viaProject) throw fail(404, "This video doesn't exist or you don't have access.");
  return { video, ...viaProject, canComment: false };
}

export const unreferenced = sql`
  NOT EXISTS (SELECT 1 FROM ${versions} v WHERE v.media_key = ${objects.key} OR v.poster_key = ${objects.key} OR v.strip_key = ${objects.key} OR v.timeline_key = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${versions} v, json_each(v.pages) p WHERE p.value ->> 'key' = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${versions} v, json_each(v.audio, '$.stems') t WHERE t.value ->> 'key' = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${edits} e, json_each(e.data, '$.media') m WHERE m.value ->> 'key' = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${editSaves} e, json_each(e.data, '$.media') m WHERE m.value ->> 'key' = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${comments} c WHERE c.audio_key = ${objects.key} OR c.clip_key = ${objects.key} OR c.image_key = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${messages} m WHERE m.image_key = ${objects.key} OR m.clip_key = ${objects.key} OR m.audio_key = ${objects.key})
  AND NOT EXISTS (SELECT 1 FROM ${files} f WHERE f.key = ${objects.key})`;
