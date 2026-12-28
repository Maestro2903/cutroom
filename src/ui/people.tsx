import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Peer } from "@shared/live";
import { q } from "@/lib/api";
import { colorOf } from "@/lib/room";
import { Avatar, cx, IconButton } from ".";

export const onePerPerson = (peers: Peer[]) => [...new Map(peers.map((p) => [p.user, p])).values()];

export function Faces({ peers, size = 28, following, onPick, tip }: { peers: Peer[]; size?: number; following?: string | null; onPick?: (p: Peer) => void; tip?: (p: Peer) => string }) {
  const { data: me } = useQuery(q.me);
  const people = onePerPerson(peers).filter((p) => p.user !== me?.id);
  if (!people.length) return null;
  return (
    <div className="flex items-center" role="group" aria-label={`Here now: ${people.map((p) => p.name).join(", ")}`}>
      {people.slice(0, 5).map((p, i) => {
        const face = (
          <span className="block rounded-full p-[2px] transition-shadow" style={{ boxShadow: `0 0 0 2px ${colorOf(p)}${following === p.id ? `, 0 0 0 5px color-mix(in srgb, ${colorOf(p)} 35%, transparent)` : ""}` }}>
            <Avatar name={p.name} image={p.image} size={size - 4} />
          </span>
        );
        return (
          <span key={p.user} className={cx("arrive rounded-full bg-ground", i > 0 && "-ml-1.5")} style={{ zIndex: 9 - i }}>
            {onPick ? <IconButton label={tip?.(p) ?? p.name} className="!size-auto !rounded-full !bg-transparent" onClick={() => onPick(p)}>{face}</IconButton> : <span title={p.name}>{face}</span>}
          </span>
        );
      })}
      {people.length > 5 && <span className="ml-2 text-soft">+{people.length - 5}</span>}
    </div>
  );
}

export const Online = ({ children, on = true }: { children: ReactNode; on?: boolean }) => (
  <span className="relative inline-flex shrink-0">{children}{on && <i className="absolute -bottom-px -right-px size-[9px] rounded-full bg-added shadow-[0_0_0_2px_var(--surface,var(--color-ground))]" title="Online" />}</span>
);
