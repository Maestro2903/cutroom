import { useEffect, useRef, type RefObject } from "react";
import type { Peer, Place } from "@shared/live";
import { fps } from "@shared/timecode";
import type { FrameClock } from "@/lib/clock";
import { colorOf, useInks, usePeers, useRoom, type RoomClient } from "@/lib/room";
import { Drawing } from "./drawing";

function Cursor({ peer, box, picture }: { peer: Peer; box: RefObject<HTMLElement | null>; picture: RefObject<HTMLElement | null> }) {
  const room = useRoom();
  const el = useRef<HTMLDivElement>(null);
  const color = colorOf(peer);
  const origin = () => box.current!.getBoundingClientRect();
  useGlide(room, peer.id, el, (at) => {
    const el = at.on === "picture" ? picture.current : document.querySelector<HTMLElement>("[data-timeline]");
    const area = el?.getBoundingClientRect();
    if (!el || !area) return null;
    const o = origin();
    const across = at.on === "picture" ? at.x * area.width : Math.max(-20, Math.min(area.width + 20, (at.x - Number(el.dataset.left)) * Number(el.dataset.scale)));
    return { x: area.left - o.left + across, y: area.top - o.top + at.y * area.height };
  });
  return (
    <div ref={el} className="pointer-events-none absolute left-0 top-0 z-30 opacity-0 transition-opacity duration-200 will-change-transform" aria-hidden>
      <Pointer color={color} name={peer.name} />
    </div>
  );
}
export const Pointer = ({ color, name }: { color: string; name: string }) => (
  <>
    <svg width="20" height="22" viewBox="0 0 20 22" className="drop-shadow-[0_1px_2px_rgb(0_0_0/0.5)]"><path d="M2 1.5 17.5 11l-7.2 1.5L6.6 19z" fill={color} stroke="#0c0c0c" strokeWidth="1.5" strokeLinejoin="round" /></svg>
    <span className="absolute left-4 top-4 whitespace-nowrap rounded-full rounded-tl-[4px] px-2 text-[12px] font-medium leading-5 text-ground" style={{ background: color }}>{name.split(" ")[0]}</span>
  </>
);

export function useGlide(room: RoomClient | null, id: string, el: RefObject<HTMLElement | null>, toPx: (at: Place) => { x: number; y: number } | null) {
  const map = useRef(toPx);
  map.current = toPx;
  useEffect(() => {
    if (!room) return;
    let raf = 0;
    let last = 0;
    let target: Place | null = null;
    let now: { x: number; y: number } | null = null;
    const step = (t: number) => {
      raf = 0;
      const to = target && map.current(target);
      if (!to || !el.current) return;
      const dt = Math.min(50, Math.max(1, t - last));
      last = t;
      now ??= to;
      const k = 1 - Math.exp(-dt / 55);
      now = { x: now.x + (to.x - now.x) * k, y: now.y + (to.y - now.y) * k };
      el.current.style.opacity = "1";
      el.current.style.transform = `translate(${now.x}px, ${now.y}px)`;
      if (Math.abs(to.x - now.x) + Math.abs(to.y - now.y) > 0.3) raf = requestAnimationFrame(step);
    };
    const stop = room.onCursor(id, (at) => {
      target = at;
      if (!at) {
        now = null;
        if (el.current) el.current.style.opacity = "0";
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(step);
      }
    });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
  }, [room, id, el]);
}

export function Cursors({ root, picture, version }: { root: RefObject<HTMLElement | null>; picture: RefObject<HTMLElement | null>; version: string }) {
  return usePeers().filter((p) => p.version === version).map((p) => <Cursor key={p.id} peer={p} box={root} picture={picture} />);
}

export function LiveInk({ version, w, h }: { version: string; w: number; h: number }) {
  const inks = useInks();
  return usePeers().filter((p) => p.version === version && inks.get(p.id)?.length).map((p) => <Drawing key={p.id} strokes={inks.get(p.id)!} w={w} h={h} />);
}

export function PeerHeads({ version, x }: { version: string; x: (frame: number) => number }) {
  return usePeers().filter((p) => p.version === version).map((p) => (
    <div key={p.id} className="pointer-events-none absolute -top-[42px] bottom-0 z-[9] w-0 transition-[left] duration-150 ease-linear" style={{ left: x(p.frame) }} aria-hidden>
      <i className="absolute inset-y-0 -left-px w-[2px]" style={{ background: colorOf(p) }} />
      <i className="absolute -left-[5px] top-0 size-2.5 rounded-full" style={{ background: colorOf(p) }} />
    </div>
  ));
}

export function Writing({ version }: { version: string }) {
  const names = [...new Set(usePeers().filter((p) => p.typing && p.version === version).map((p) => p.name.split(" ")[0]))];
  if (!names.length) return null;
  return (
    <p className="arrive flex items-center gap-2 px-4 pb-3 text-soft" role="status">
      <span className="flex items-end gap-[3px]" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className="size-[5px] rounded-full bg-wax" style={{ animation: `writing 900ms ${i * 130}ms infinite ease-in-out` }} />)}</span>
      {names.length === 1 ? `${names[0]} is writing a comment` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are writing`}
    </p>
  );
}

export function useTogether(clock: FrameClock, video: string, version: string, following: Peer | undefined, switchTo: (id: string) => void) {
  const room = useRoom();
  useEffect(() => {
    if (!room) return;
    const share = () => room.me({ video, version, frame: clock.frame, playing: clock.playing });
    share();
    return clock.subscribe(share);
  }, [room, clock, video, version]);

  useEffect(() => {
    if (!following?.version) return;
    if (following.version !== version) return switchTo(following.version);
    const rate = fps(clock.rate);
    if (following.playing) {
      if (Math.abs(following.frame - clock.frame) > rate * 0.6) clock.seek(following.frame + Math.round(rate * 0.12));
      if (!clock.playing) clock.play();
    } else {
      if (clock.playing) clock.pause();
      if (following.frame !== clock.frame) clock.seek(following.frame);
    }
  }, [following?.version, following?.frame, following?.playing, version, clock]);
}
