import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { q } from "./api";

let now = localStorage.getItem("team") ?? "";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
export const workIn = (id: string | null) => {
  if (now === (id ?? "")) return;
  now = id ?? "";
  localStorage.setItem("team", now);
  listeners.forEach((fn) => fn());
};
export function useTeams() {
  const { data: me } = useQuery(q.me);
  const { data: teams = [], isPending } = useQuery({ ...q.teams, enabled: Boolean(me) });
  const id = useSyncExternalStore(subscribe, () => now);
  return { teams, team: teams.find((t) => t.id === id) ?? null, me: me ?? null, isPending };
}
