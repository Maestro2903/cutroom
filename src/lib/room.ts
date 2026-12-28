import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { Stroke } from "@shared/api";
import type { FromClient, FromServer, Peer, Place } from "@shared/live";
import { queryClient } from "./api";
import { sentence } from "./history";

type Changed = Extract<FromServer, { t: "changed" }>;
type Patch = Omit<Extract<FromClient, { t: "me" }>, "t">;

export const PEER_COLORS = ["#ff8ac2", "#4fd6d2", "#b9a1ff", "#c6e05a", "#ffab91", "#7fc4ff", "#f0a6ff", "#8fe0a8"];
export const colorOf = (p: Peer) => PEER_COLORS[p.color % PEER_COLORS.length]!;

const guestKey = () => {
  let key = sessionStorage.getItem("guest-key");
  if (!key) sessionStorage.setItem("guest-key", (key = crypto.randomUUID().slice(0, 12)));
  return key;
};

export class RoomClient {
  peers: Peer[] = [];
  status: "connecting" | "live" | "offline" | "ended" = "connecting";
  you = "";
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private cursors = new Map<string, (at: Place | null) => void>();
  private inks = new Map<string, Stroke[]>();
  private mine: Patch = {};
  private tries = 0;
  private timer = 0;
  private closed = false;
  private lastCursor = 0;
  private lastMe = 0;
  private pendingMe = 0;
  private pendingCursor = 0;

  onChat: ((m: Extract<FromServer, { t: "chat" | "read" }>) => void) | null = null;
  onNotice: (() => void) | null = null;

  constructor(private path: string, private query: Record<string, string>, private onChange?: (c: Changed) => void) {}

  open() {
    this.closed = false;
    addEventListener("online", this.retryNow);
    document.addEventListener("visibilitychange", this.retryNow);
    this.connect();
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.pendingMe);
    clearTimeout(this.pendingCursor);
    removeEventListener("online", this.retryNow);
    document.removeEventListener("visibilitychange", this.retryNow);
    this.ws?.close();
  }
  private retryNow = () => {
    if (this.status === "offline" && !document.hidden) {
      clearTimeout(this.timer);
      this.connect();
    }
  };

  private connect() {
    if (this.closed || this.status === "ended") return;
    const query = new URLSearchParams({ ...this.query, guest: guestKey(), name: localStorage.getItem("guest-name") ?? "" });
    const ws = (this.ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live/${this.path}?${query}`));
    ws.onmessage = (e) => this.receive(JSON.parse(e.data));
    ws.onclose = (e) => {
      if (this.ws !== ws || this.closed) return;
      this.peers = [];
      this.inks.clear();
      this.status = e.code === 4003 ? "ended" : "offline";
      this.emit();
      if (this.status === "ended") return void queryClient.invalidateQueries();
      this.timer = window.setTimeout(() => this.connect(), Math.min(30_000, 800 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
    };
  }

  private receive(msg: FromServer) {
    if (msg.t === "ended") {
      this.status = "ended";
      this.peers = [];
      this.ws?.close();
      this.emit();
      return void Promise.all([queryClient.resetQueries({ queryKey: ["video"] }), queryClient.resetQueries({ queryKey: ["project"] }), queryClient.invalidateQueries()]);
    }
    if (msg.t === "hello") {
      const back = this.tries > 0 || this.status === "offline";
      this.tries = 0;
      this.you = msg.you;
      this.peers = msg.peers;
      this.status = "live";
      this.send({ t: "me", ...this.mine });
      if (back) void queryClient.invalidateQueries();
    } else if (msg.t === "peer") {
      const known = this.peers.some((p) => p.id === msg.peer.id);
      if (!known) this.send({ t: "me", ...this.mine });
      this.peers = known ? this.peers.map((p) => (p.id === msg.peer.id ? msg.peer : p)) : [...this.peers, msg.peer];
    } else if (msg.t === "left") {
      this.peers = this.peers.filter((p) => p.id !== msg.id);
      this.inks.delete(msg.id);
      this.cursors.get(msg.id)?.(null);
    } else if (msg.t === "cursor") return this.cursors.get(msg.id)?.(msg.at);
    else if (msg.t === "fresh") return void queryClient.invalidateQueries({ queryKey: ["video"] });
    else if (msg.t === "chat" || msg.t === "read") return this.onChat?.(msg);
    else if (msg.t === "notice") return this.onNotice?.();
    else if (msg.t === "ink") this.inks = new Map(this.inks).set(msg.id, msg.strokes);
    else return this.onChange?.(msg);
    this.emit();
  }

  send(msg: FromClient) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private emit() {
    for (const fn of this.listeners) fn();
  }
  getPeers = () => this.peers;
  getStatus = () => this.status;
  getInks = () => this.inks;

  onCursor(id: string, fn: (at: Place | null) => void) {
    this.cursors.set(id, fn);
    return () => void this.cursors.delete(id);
  }

  me(patch: Patch) {
    const changed = Object.entries(patch).some(([k, v]) => (Array.isArray(v) ? v.join() !== (this.mine[k as keyof Patch] as unknown as string[] | undefined)?.join() : this.mine[k as keyof Patch] !== v));
    if (!changed) return;
    const minor = Object.keys(patch).every((k) => k === "frame");
    this.mine = { ...this.mine, ...patch };
    if (minor && !this.peers.length) return;
    const wait = minor ? 120 - (performance.now() - this.lastMe) : 0;
    clearTimeout(this.pendingMe);
    if (wait > 0) this.pendingMe = window.setTimeout(this.flushMe, wait);
    else this.flushMe();
  }
  private flushMe = () => {
    this.lastMe = performance.now();
    this.send({ t: "me", ...this.mine });
  };
  cursor(at: Place | null) {
    if (!this.peers.length) return;
    clearTimeout(this.pendingCursor);
    const wait = at ? 50 - (performance.now() - this.lastCursor) : 0;
    if (wait > 0) return void (this.pendingCursor = window.setTimeout(() => this.cursor(at), wait));
    this.lastCursor = performance.now();
    this.send({ t: "cursor", at });
  }
  ink(strokes: Stroke[]) {
    if (this.peers.length) this.send({ t: "ink", strokes });
  }
}

export const RoomContext = createContext<RoomClient | null>(null);
export const useRoom = () => useContext(RoomContext);
const none: Peer[] = [];
const noInk = new Map<string, Stroke[]>();
const idle = () => () => {};
export const usePeers = () => {
  const room = useRoom();
  return useSyncExternalStore(room?.subscribe ?? idle, room?.getPeers ?? (() => none));
};
export const useInks = () => {
  const room = useRoom();
  return useSyncExternalStore(room?.subscribe ?? idle, room?.getInks ?? (() => noInk));
};
export const useRoomStatus = () => {
  const room = useRoom();
  return useSyncExternalStore(room?.subscribe ?? idle, room?.getStatus ?? (() => "live" as const));
};

export function announce(me: string | undefined, quiet?: (c: Changed) => boolean) {
  return (c: Changed) => {
    void queryClient.invalidateQueries({ queryKey: ["project"] });
    void queryClient.invalidateQueries({ queryKey: ["history"] });
    void queryClient.invalidateQueries({ queryKey: ["trash"] });
    if (c.video) void queryClient.invalidateQueries({ queryKey: ["video"] });
    if ((c.by && c.by === me) || quiet?.(c)) return;
    if (!c.by && c.name === localStorage.getItem("guest-name")) return;
    toast(`${c.name} ${sentence(c.type, c.detail)}`, { id: `${c.type}-${c.video}` });
  };
}

export function useLiveRoom(room: RoomClient | null) {
  useEffect(() => {
    if (!room) return;
    room.open();
    return () => room.close();
  }, [room]);
}
