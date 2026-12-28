import { QueryClient, queryOptions } from "@tanstack/react-query";
import type { Found, Invite, Me, Notice, TeamCard, TeamDetail, ProjectCard, ProjectDetail, Person, SharedList, VideoDetail } from "@shared/api";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const sharePassword = (token: string, set?: string) => (set !== undefined && sessionStorage.setItem(`share-${token}`, set), sessionStorage.getItem(`share-${token}`) ?? "");

export async function call<T = { ok: true }>(method: string, path: string, data?: unknown, token?: string): Promise<T> {
  if (path.startsWith("/videos/sample/") || path.startsWith("/comments/try-")) return (await import("@/sample/live")).answer(method, path, data) as T;
  const raw = data instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(data !== undefined && !raw && { "content-type": "application/json" }), ...(token && { "x-share-token": token, "x-share-password": encodeURIComponent(sharePassword(token)) }) },
      body: raw ? data : data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0);
  }
  const json: any = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(json?.error ?? json?.message ?? "Something went wrong. Try again.", res.status);
  return json as T;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) },
  },
});

export const q = {
  me: queryOptions({ queryKey: ["me"], queryFn: () => call<Me | null>("GET", "/me"), staleTime: 60_000 }),
  config: queryOptions({ queryKey: ["config"], queryFn: () => call<{ google: boolean; demo: boolean; gifs: boolean; email: boolean }>("GET", "/config"), staleTime: Infinity }),
  notices: queryOptions({ queryKey: ["notices"], queryFn: () => call<Notice[]>("GET", "/notices"), refetchInterval: 5 * 60_000 }),
  find: queryOptions({ queryKey: ["projects", "find"], queryFn: () => call<Found>("GET", "/find"), staleTime: 15_000 }),
  teams: queryOptions({ queryKey: ["teams"], queryFn: () => call<TeamCard[]>("GET", "/teams"), staleTime: 60_000 }),
  team: (id: string) => queryOptions({ queryKey: ["team", id], queryFn: () => call<TeamDetail>("GET", `/teams/${id}`) }),
  invite: (token: string) => queryOptions({ queryKey: ["invite", token], queryFn: () => call<Invite>("GET", `/join/${encodeURIComponent(token)}`) }),
  people: queryOptions({ queryKey: ["people"], queryFn: () => call<Person[]>("GET", "/people"), staleTime: 60_000 }),
  projects: queryOptions({ queryKey: ["projects"], queryFn: () => call<ProjectCard[]>("GET", "/projects") }),
  project: (id: string) => queryOptions({ queryKey: ["project", id], queryFn: () => call<ProjectDetail>("GET", `/projects/${id}`) }),
  explore: (text: string, templates: boolean) =>
    queryOptions({
      queryKey: ["explore", text, templates],
      queryFn: () => call<ProjectCard[]>("GET", `/explore?${new URLSearchParams({ ...(text && { q: text }), ...(templates && { templates: "1" }) })}`),
      placeholderData: (prev) => prev,
    }),
  profile: (handle: string) =>
    queryOptions({ queryKey: ["profile", handle], queryFn: () => call<Person & { bio: string; projects: ProjectCard[] }>("GET", `/users/${encodeURIComponent(handle)}`) }),
  video: (id: string) => queryOptions({ queryKey: ["video", id], queryFn: () => call<VideoDetail>("GET", `/videos/${id}`), refetchInterval: 60_000 }),
  shared: (token: string, v?: string) =>
    queryOptions({ queryKey: ["video", "share", token, v ?? ""], queryFn: () => call<VideoDetail>("GET", `/share${v ? `?v=${encodeURIComponent(v)}` : ""}`, undefined, token), refetchInterval: 60_000 }),
  sharedList: (token: string) => queryOptions({ queryKey: ["shared", token], queryFn: () => call<SharedList>("GET", "/share/list", undefined, token) }),
};
