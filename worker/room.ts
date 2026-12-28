import { DurableObject } from "cloudflare:workers";
import { fromClient, type FromServer, type Peer } from "../shared/live";
import type { Env } from "./env";

export interface Identity {
  key: string;
  name: string;
  image: string | null;
  only: string | null;
  share: string | null;
}
interface Seat extends Identity {
  peer: Peer;
}

const COLORS = 8;

export class Room extends DurableObject<Env> {
  private pace = new WeakMap<WebSocket, { second: number; count: number }>();

  async fetch(req: Request): Promise<Response> {
    const who = JSON.parse(decodeURIComponent(req.headers.get("x-identity")!)) as Identity;
    const { 0: client, 1: server } = new WebSocketPair();
    const others = this.seats();
    const taken = new Set(others.map(([, s]) => s.peer.color));
    const mine = others.find(([, s]) => s.key === who.key);
    const free = Array.from({ length: COLORS }, (_, i) => i).find((i) => !taken.has(i));
    const peer: Peer = {
      id: crypto.randomUUID().slice(0, 8),
      user: who.key,
      name: who.name,
      image: who.image,
      color: mine?.[1].peer.color ?? free ?? others.length % COLORS,
      video: who.only,
      version: null,
      frame: 0,
      playing: false,
      typing: false,
    };
    const seat: Seat = { ...who, peer };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(seat);
    server.send(JSON.stringify({ t: "hello", you: peer.id, peers: others.filter(([, s]) => this.sees(seat, s.peer.video)).map(([, s]) => s.peer) } satisfies FromServer));
    this.tell({ t: "peer", peer }, server, peer.video);
    return new Response(null, { status: 101, webSocket: client });
  }

  private seats(): [WebSocket, Seat][] {
    return this.ctx.getWebSockets().flatMap((ws): [WebSocket, Seat][] => {
      const seat = ws.deserializeAttachment() as Seat | null;
      return seat && ws.readyState === 1 ? [[ws, seat]] : [];
    });
  }
  private sees = (seat: Seat, video: string | null) => !seat.only || seat.only === video;

  private tell(msg: FromServer, except: WebSocket | null, video: string | null) {
    const text = JSON.stringify(msg);
    for (const [ws, seat] of this.seats()) {
      if (ws === except || !this.sees(seat, video)) continue;
      try {
        ws.send(text);
      } catch {
      }
    }
  }

  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 60_000) return;
    const second = Math.floor(Date.now() / 1000);
    const pace = this.pace.get(ws);
    const count = pace?.second === second ? pace.count + 1 : 1;
    this.pace.set(ws, { second, count });
    if (count > 120) return;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return;
    }
    const parsed = fromClient.safeParse(json);
    const seat = ws.deserializeAttachment() as Seat | null;
    if (!parsed.success || !seat) return;
    const msg = parsed.data;
    const id = seat.peer.id;
    if (msg.t === "cursor") return this.tell({ t: "cursor", id, at: msg.at }, ws, seat.peer.video);
    if (msg.t === "ink") return this.tell({ t: "ink", id, strokes: msg.strokes }, ws, seat.peer.video);
    const left = seat.peer.video;
    const { t: _, ...patch } = msg;
    seat.peer = { ...seat.peer, ...patch, ...(seat.only && { video: seat.only }) };
    ws.serializeAttachment(seat);
    this.tell({ t: "peer", peer: seat.peer }, ws, seat.peer.video);
    if (left && left !== seat.peer.video) this.tell({ t: "left", id }, ws, left);
  }

  webSocketClose(ws: WebSocket) {
    this.gone(ws);
  }
  webSocketError(ws: WebSocket) {
    this.gone(ws);
  }
  private gone(ws: WebSocket) {
    const seat = ws.deserializeAttachment() as Seat | null;
    if (!seat) return;
    ws.serializeAttachment(null);
    this.tell({ t: "left", id: seat.peer.id }, ws, seat.peer.video);
  }

  announce(change: Extract<FromServer, { t: "changed" }>) {
    if (change.detail.internal) for (const [ws, seat] of this.seats()) seat.only || ws.send(JSON.stringify(change));
    else this.tell(change, null, change.video);
  }
  chat(msg: Extract<FromServer, { t: "chat" | "read" }>) {
    for (const [ws, seat] of this.seats()) if (!seat.only) ws.send(JSON.stringify(msg));
  }
  refresh(video: string) {
    this.tell({ t: "fresh" }, null, video);
  }
  ping() {
    for (const [ws] of this.seats()) ws.send(JSON.stringify({ t: "notice" } satisfies FromServer));
  }
  remove(match: { user?: string; share?: string }) {
    for (const [ws, seat] of this.seats())
      if ((match.user && seat.key === match.user) || (match.share && seat.share === match.share)) {
        this.gone(ws);
        ws.send(JSON.stringify({ t: "ended" } satisfies FromServer));
        ws.close(4003, "access ended");
      }
  }
}
