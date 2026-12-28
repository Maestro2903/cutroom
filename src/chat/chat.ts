import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Chat, Message } from "@shared/api";
import type { FromServer } from "@shared/live";
import { ApiError, call, q, queryClient } from "@/lib/api";
import { message as explain } from "@/lib/format";
import { useRoom } from "@/lib/room";
import { upload } from "@/lib/upload";
import type { Take } from "@/review/talk";
import { sendPicture, type Picture } from "@/ui/picture";

export interface Outgoing {
  body: string;
  picture: Picture | null;
  take: Take | null;
  replyTo: Message | null;
  at: { videoId: string; title: string; ms: number } | null;
}
type Pending = Message & { out: Outgoing; keys?: { image: string | null; recorded: string | null }; offline?: boolean };

export const gist = (m: Message) => m.body || (m.recording ? `${m.recording.camera ? "Video" : "Voice"} message` : "Picture");

export function useChat(projectId: string | undefined) {
  const room = useRoom();
  const { data: me } = useQuery(q.me);
  const key = useMemo(() => ["chat", projectId], [projectId]);
  const { data } = useQuery({ queryKey: key, queryFn: () => call<Chat>("GET", `/projects/${projectId}/chat`), enabled: Boolean(projectId), staleTime: 60_000 });
  const [pending, setPending] = useState<Pending[]>([]);
  const waiting = useRef<Pending[]>([]);
  waiting.current = pending;
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const local = useRef(new Map<string, Pick<Message, "image" | "recording">>());
  const removed = useRef(new Set<string>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const change = useCallback((fn: (c: Chat) => Chat) => queryClient.setQueryData<Chat>(key, (c) => c && fn(c)), [key]);

  const settle = useCallback((m: Message) => {
    setPending((p) => (p.some((x) => x.id === m.id) ? p.filter((x) => x.id !== m.id) : p));
    change((c) => (c.messages.some((x) => x.id === m.id) ? c : { ...c, messages: [...c.messages, m].sort((a, b) => a.at - b.at) }));
  }, [change]);
  useEffect(() => {
    if (!room || !projectId) return;
    const hear = (m: Extract<FromServer, { t: "chat" | "read" }>) => {
      if (m.t === "read") return void change((c) => ({ ...c, reads: { ...c.reads, [m.user]: m.at } }));
      if (m.op === "new") return settle(m.message);
      change((c) => ({ ...c, messages: m.op === "gone" ? c.messages.filter((x) => x.id !== m.id) : c.messages.map((x) => (x.id === m.message.id ? m.message : x)) }));
    };
    room.onChat = hear;
    return () => void (room.onChat === hear && (room.onChat = null));
  }, [room, projectId, change, settle]);

  const deliver = async (m: Pending) => {
    if (removed.current.has(m.id)) return;
    const { out } = m;
    try {
      const send = async (kind: "clip" | "audio", blob: Blob) => upload(kind, blob, `chat ${kind}`, { projectId });
      m.keys ??= {
        image: await sendPicture(out.picture, "chat image", { projectId }),
        recorded: out.take && (await send(out.take.camera ? "clip" : "audio", out.take.camera ? await (await import("@/lib/convert")).tidyClip(out.take.blob) : out.take.blob)),
      };
      const { image, recorded } = m.keys;
      settle(await call<Message>("POST", `/projects/${projectId}/chat`, {
        nonce: m.id, body: out.body, imageKey: image, imageSize: out.picture?.size ?? null,
        clipKey: out.take?.camera ? recorded : null, audioKey: out.take && !out.take.camera ? recorded : null, sound: out.take && { length: out.take.guide.length, wave: out.take.guide.wave },
        replyTo: out.replyTo?.id ?? null, videoId: out.at?.videoId ?? null, atMs: out.at?.ms ?? null,
      }));
    } catch (e) {
      const offline = e instanceof ApiError && e.status === 0;
      setPending((p) => p.map((x) => (x.id === m.id ? { ...x, keys: m.keys, state: "failed" as const, offline } : x)));
      if (!offline) toast.error(explain(e));
    }
  };
  const enqueue = (m: Pending) => {
    setPending((p) => (p.some((x) => x.id === m.id) ? p.map((x) => (x.id === m.id ? { ...x, state: "sending" as const } : x)) : [...p, { ...m, state: "sending" as const }]));
    queue.current = queue.current.then(() => deliver(m));
  };
  const again = useRef(() => {});
  again.current = () => waiting.current.filter((m) => m.state === "failed" && m.offline).forEach(enqueue);
  useEffect(() => {
    const back = () => again.current();
    addEventListener("online", back);
    return () => removeEventListener("online", back);
  }, []);
  const stuck = pending.some((m) => m.state === "failed" && m.offline);
  useEffect(() => {
    if (!stuck) return;
    const t = setInterval(() => navigator.onLine && again.current(), 3000);
    return () => clearInterval(t);
  }, [stuck]);
  useEffect(() => {
    if (!pending.length) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", hold);
    return () => removeEventListener("beforeunload", hold);
  }, [pending.length]);

  const send = (out: Outgoing) => {
    if (!me) return;
    const id = crypto.randomUUID();
    const mine = {
      image: out.picture && (out.picture.link ? out.picture.url : URL.createObjectURL(out.picture.blob)),
      recording: out.take && { url: URL.createObjectURL(out.take.blob), camera: out.take.camera, length: out.take.guide.length, wave: out.take.guide.wave },
    };
    if (mine.image || mine.recording) local.current.set(id, mine);
    enqueue({ id, author: me, body: out.body, ...mine, imageSize: out.picture?.size ?? null, reply: out.replyTo && { id: out.replyTo.id, name: out.replyTo.author.name, body: gist(out.replyTo) }, videoId: out.at?.videoId ?? null, videoTitle: out.at?.title ?? null, atMs: out.at?.ms ?? null, edited: false, at: Date.now(), reactions: [], out });
  };
  const attempt = (fn: () => Promise<unknown>) => void fn().catch((e) => (toast.error(explain(e)), queryClient.invalidateQueries({ queryKey: key })));

  const messages = useMemo(() => {
    const settled = (data?.messages ?? []).filter((m) => !gone.has(m.id)).map((m) => ({ ...m, ...local.current.get(m.id) }));
    const have = new Set(settled.map((m) => m.id));
    return [...settled, ...pending.filter((m) => !have.has(m.id))];
  }, [data, pending, gone]);
  const read = me && data ? (data.reads[me.id] ?? 0) : Infinity;
  const fresh = (data?.messages ?? []).filter((m) => m.at > read && m.author.id !== me?.id);
  return {
    projectId,
    me,
    ready: Boolean(data),
    messages,
    people: data?.people ?? [],
    reads: data?.reads ?? {},
    more: data?.more ?? false,
    unread: fresh.length,
    firstUnread: fresh[0]?.id ?? null,
    send,
    retry: (m: Message) => { const p = pending.find((x) => x.id === m.id); if (p) enqueue(p); },
    drop: (m: Message) => (removed.current.add(m.id), setPending((p) => p.filter((x) => x.id !== m.id))),
    edit: (m: Message, body: string) => {
      change((c) => ({ ...c, messages: c.messages.map((x) => (x.id === m.id ? { ...x, body, edited: true } : x)) }));
      attempt(() => call("PATCH", `/chat/${m.id}`, { body }));
    },
    remove: (m: Message) => {
      const show = () => setGone((g) => new Set([...g].filter((id) => id !== m.id)));
      setGone((g) => new Set(g).add(m.id));
      let kept = false;
      const erase = () => {
        removeEventListener("pagehide", now);
        if (!kept) attempt(() => call("DELETE", `/chat/${m.id}`).then(() => change((c) => ({ ...c, messages: c.messages.filter((x) => x.id !== m.id) }))));
      };
      const now = () => !kept && void fetch(`/api/chat/${m.id}`, { method: "DELETE", keepalive: true });
      const timer = setTimeout(erase, 5000);
      addEventListener("pagehide", now);
      toast("Message deleted", { duration: 4800, action: { label: "Undo", onClick: () => { kept = true; clearTimeout(timer); removeEventListener("pagehide", now); show(); } } });
    },
    react: (m: Message, emoji: string) => {
      const on = !m.reactions.find((r) => r.emoji === emoji)?.ids.includes(me!.id);
      const next = m.reactions.map((r) => (r.emoji === emoji ? { ...r, ids: on ? [...r.ids, me!.id] : r.ids.filter((x) => x !== me!.id) } : r)).filter((r) => r.ids.length);
      if (on && !next.some((r) => r.emoji === emoji)) next.push({ emoji, ids: [me!.id] });
      change((c) => ({ ...c, messages: c.messages.map((x) => (x.id === m.id ? { ...x, reactions: next } : x)) }));
      attempt(() => call("PUT", `/chat/${m.id}/reactions`, { emoji, on }));
    },
    older: async () => {
      const first = data?.messages[0];
      if (!first) return;
      const page = await call<Chat>("GET", `/projects/${projectId}/chat?before=${first.at}`);
      change((c) => ({ ...c, more: page.more, messages: [...page.messages.filter((m) => !c.messages.some((x) => x.id === m.id)), ...c.messages] }));
    },
    markRead: () => {
      if (!fresh.length || !me) return;
      const upTo = Math.max(Date.now(), data!.messages.at(-1)?.at ?? 0);
      change((c) => ({ ...c, reads: { ...c.reads, [me.id]: upTo } }));
      void call("PUT", `/projects/${projectId}/chat/read`).catch(() => {});
    },
  };
}
export type ChatState = ReturnType<typeof useChat>;
