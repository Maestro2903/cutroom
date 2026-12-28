import { Popover } from "@base-ui/react/popover";
import { ArrowDown, ArrowUp, Camera, Clock, Copy, Ellipsis, ImagePlus, Pencil, Plus, Reply, SmilePlus, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { REACTIONS, type Message } from "@shared/api";
import { usePeers, useRoom } from "@/lib/room";
import { say } from "@/lib/time";
import { Rich, useMentions } from "@/review/mentions";
import { Avatar, Button, cx, Empty, flat, IconButton, Menu, Spinner, SendButton } from "@/ui";
import { Sized, usePicture } from "@/ui/picture";
import { GifPick } from "@/ui/gif";
import { Rewrite } from "@/ui/rewrite";
import { RecordChoice, RecorderBar, Recording, RoundClip, SelfView, useTalk } from "@/review/talk";
import { gist, type ChatState } from "./chat";

const day = (t: number) => {
  const d = new Date(t);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: days < 7 ? "long" : undefined, day: days < 7 ? undefined : "numeric", month: days < 7 ? undefined : "short" });
};
const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

const BIG = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s*){1,3}$/u;

export function ChatPanel({ chat, shown, here, onJump, grab }: {
  shown: boolean;
  chat: ChatState;
  here: { id: string; title: string; ms: () => number } | null;
  onJump: (videoId: string, ms: number) => void;
  grab?: () => Promise<Blob | null>;
}) {
  const { me, messages } = chat;
  const room = useRoom();
  const drafts = `chat-draft-${chat.projectId}`;
  const [text, setText] = useState(() => sessionStorage.getItem(drafts) ?? "");
  const [at, setAt] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const picture = usePicture();
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const low = useRef(true);
  const [away, setAway] = useState(false);
  const typing = useRef(0);
  const write = (v: string) => {
    setText(v);
    sessionStorage.setItem(drafts, v);
    room?.me({ chatting: Boolean(v) });
    clearTimeout(typing.current);
    typing.current = window.setTimeout(() => room?.me({ chatting: false }), 3000);
  };
  useEffect(() => () => {
    clearTimeout(typing.current);
    room?.me({ chatting: false });
  }, [room]);
  const mention = useMentions(chat.people.filter((p) => p.id !== me?.id), box, text, write);

  const last = messages.at(-1);
  const bottom = (smooth = false) => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    const el = list.current;
    if (!el?.firstElementChild) return;
    const watch = new ResizeObserver(() => low.current && bottom());
    watch.observe(el);
    watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [chat.ready]);
  useLayoutEffect(() => {
    if (last?.state === "sending") low.current = true;
    if (low.current) bottom();
    else if (last && last.author.id !== me?.id) setAway(true);
  }, [last?.id]);
  const [since, setSince] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!shown || !chat.ready) return;
    setSince(chat.firstUnread);
    if (low.current) bottom();
  }, [shown, chat.ready]);
  useEffect(() => {
    const seen = () => shown && !document.hidden && low.current && chat.markRead();
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  });
  const older = async () => {
    const el = list.current!;
    const row = el.querySelector<HTMLElement>("[data-message]");
    const was = row?.getBoundingClientRect().top ?? 0;
    await chat.older();
    requestAnimationFrame(() => row && (el.scrollTop += row.getBoundingClientRect().top - was));
  };

  const talk = useTalk(null, []);
  const recording = talk.stream !== null;
  const { take } = talk;
  useEffect(() => {
    if (!take) return;
    chat.send({ body: "", picture: null, take, replyTo, at: null });
    setReplyTo(null);
    low.current = true;
    talk.clear();
  }, [take]);
  const send = () => {
    if (!text.trim() && !picture.picture) return;
    chat.send({ body: text.trim(), picture: picture.picture, take: null, replyTo, at: at !== null && here ? { videoId: here.id, title: here.title, ms: at } : null });
    write("");
    setAt(null);
    setReplyTo(null);
    picture.clear();
    setSince(null);
    low.current = true;
    box.current?.focus();
  };
  const writing = [...new Set(usePeers().filter((p) => p.chatting).map((p) => p.name.split(" ")[0]))];
  if (!chat.ready || !me) return <Spinner />;
  const seen = last && !last.state ? chat.people.filter((p) => p.id !== me.id && p.id !== last.author.id && (chat.reads[p.id] ?? 0) >= last.at) : [];

  return (
    <div className="relative flex h-full min-h-0 flex-col max-lg:h-[64dvh]" {...picture.drop} onPaste={picture.paste} data-chat>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain" onScroll={(e) => { const el = e.currentTarget; if (!shown || !el.clientHeight) return; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; if (low.current) { setAway(false); chat.markRead(); } }}>
        <div className="flex min-h-full flex-col justify-end px-3 pb-2 pt-3">
          {chat.more && <Button size="sm" variant="ghost" className="mb-2 self-center" onClick={() => void older()}>Earlier messages</Button>}
          {!messages.length && <div className="my-auto"><Empty title="No messages yet">Everyone on this project can read and write here.</Empty></div>}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const mine = m.author.id === me.id;
            const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
            const joins = (x: Message | undefined, y: Message | undefined) => Boolean(x && y && x.author.id === y.author.id && Math.abs(x.at - y.at) < 4 * 60_000 && new Date(x.at).toDateString() === new Date(y.at).toDateString());
            const first = newDay || !joins(prev, m);
            const end = !joins(m, next);
            const big = !m.image && !m.recording && !m.reply && m.atMs === null && BIG.test(m.body);
            return (
              <div key={m.id} data-message={m.id}>
                {since === m.id && <p className="flex items-center gap-3 py-2 text-[12px] font-medium text-wax" role="separator" data-new><i className="h-px flex-1 bg-wax/40" />New<i className="h-px flex-1 bg-wax/40" /></p>}
                {newDay && <p className="py-3 text-center text-[12px] text-faint">{day(m.at)}</p>}
                <div className={cx("group/m relative flex gap-2", first ? "mt-3" : "mt-[3px]", m.reactions.length > 0 && "mb-3.5", mine && "flex-row-reverse")}>
                  {!mine && <span className="w-7 shrink-0 self-end">{end && <Avatar name={m.author.name} image={m.author.image} size={28} />}</span>}
                  <div className={cx("flex min-w-0 max-w-[80%] flex-col", mine ? "items-end" : "items-start", m.state && "arrive")}>
                    {first && <span className="mb-1 flex max-w-full items-baseline gap-1.5 px-1 text-[12px] text-soft">{!mine && <span className="truncate font-medium text-ink">{m.author.name}</span>}<span className="shrink-0 text-faint">{clock(m.at)}</span></span>}
                    <div className="relative max-w-full">
                    {editing === m.id ? (
                      <Rewrite label="Edit message" value={m.body} onSave={(v) => { chat.edit(m, v); setEditing(null); box.current?.focus(); }} onCancel={() => { setEditing(null); box.current?.focus(); }} className="!mt-0 w-[270px] max-w-full" />
                    ) : big ? (
                      <p title={clock(m.at)} className="px-1 text-[40px] leading-[1.25]">{m.body}</p>
                    ) : m.recording?.camera && !m.body ? (
                      <div title={clock(m.at)} className={cx(m.state === "sending" && "opacity-60")}><RoundClip src={m.recording.url} length={m.recording.length} /></div>
                    ) : (
                      <div title={clock(m.at)} className={cx("min-w-0 max-w-full overflow-hidden rounded-[18px] leading-[1.42]", mine ? "bg-white/[0.17]" : "bg-white/[0.065]", mine ? cx(!first && "rounded-tr-[6px]", !end && "rounded-br-[6px]") : cx(!first && "rounded-tl-[6px]", !end && "rounded-bl-[6px]"), m.state === "sending" && "opacity-60")}>
                        {m.reply && <button type="button" onClick={() => document.querySelector(`[data-message="${m.reply!.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" })} className="block w-full truncate px-3 pt-2 text-left text-[13px] text-soft"><span className="font-medium text-ink">{m.reply.name.split(" ")[0]}</span> {m.reply.body}</button>}
                        {m.image && <a href={m.image} target="_blank" rel="noreferrer" className="block p-1"><Sized src={m.image} size={m.imageSize} alt="Picture in this message" max={[248, 260]} className="rounded-[14px]" /></a>}
                        {m.recording && <Recording src={m.recording.url} camera={m.recording.camera} guide={{ length: m.recording.length, wave: m.recording.wave, moves: [], strokes: [] }} className="w-[248px] max-w-full !bg-transparent" />}
                        {(m.body || m.atMs !== null) && (
                          <p className="whitespace-pre-wrap break-words px-3 py-[7px]">
                            {m.atMs !== null && m.videoId && <button type="button" onClick={() => onJump(m.videoId!, m.atMs!)} className="moment mr-1.5">{say(m.atMs)}{m.videoId !== here?.id && m.videoTitle && ` in ${m.videoTitle.slice(0, 24)}`}</button>}
                            <Rich text={m.body} people={chat.people} />
                            {m.edited && <span className="ml-1.5 text-[12px] text-faint">edited</span>}
                          </p>
                        )}
                      </div>
                    )}
                    {m.reactions.length > 0 && <div className={cx("absolute -bottom-[14px] z-10 flex gap-0.5 whitespace-nowrap", mine ? "right-2" : "left-2")}>{m.reactions.map((r) => <button key={r.emoji} type="button" aria-label={`${r.emoji}, ${r.ids.length}`} aria-pressed={r.ids.includes(me.id)} title={r.ids.map((id) => (id === me.id ? "You" : chat.people.find((p) => p.id === id)?.name ?? "Someone")).join(", ")} onClick={() => chat.react(m, r.emoji)} className={cx("arrive tc flex h-6 items-center gap-1 rounded-full px-2 text-[12px]", r.ids.includes(me.id) ? "bg-[#4a4a48]" : "bg-[#2b2b2b]", "!h-[22px] !px-1.5 shadow-[0_0_0_2px_var(--color-ground)]")}>{r.emoji} {r.ids.length > 1 && r.ids.length}</button>)}</div>}
                  {!m.state && editing !== m.id && (
                    <div className={cx("absolute top-1/2 z-20 flex -translate-y-1/2 items-center rounded-full bg-ground/85 opacity-0 transition-opacity focus-within:opacity-100 group-hover/m:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-coarse:opacity-100", mine ? "right-full mr-1" : "left-full ml-1")}>
                      <Popover.Root>
                        <Popover.Trigger render={<button type="button" aria-label="React to message" className={cx(flat, "!size-7")}><SmilePlus size={14} /></button>} />
                        <Popover.Portal><Popover.Positioner sideOffset={5} className="z-50"><Popover.Popup className="pop flex gap-0.5 !rounded-full p-1 outline-none">{REACTIONS.map((e) => <Popover.Close key={e} aria-label={`React with ${e}`} onClick={() => chat.react(m, e)} className="grid size-9 place-items-center rounded-full text-[16px] transition-transform hover:scale-125">{e}</Popover.Close>)}</Popover.Popup></Popover.Positioner></Popover.Portal>
                      </Popover.Root>
                      <Menu
                        trigger={<button type="button" aria-label="Message options" className={cx(flat, "!size-7")}><Ellipsis size={14} /></button>}
                        items={[
                          { label: "Reply", icon: <Reply size={14} />, onSelect: () => { setReplyTo(m); setTimeout(() => box.current?.focus(), 30); } },
                          ...(m.body ? [{ label: "Copy text", icon: <Copy size={14} />, onSelect: () => void navigator.clipboard.writeText(m.body).catch(() => {}) }] : []),
                          ...(mine && m.body ? [{ label: "Edit", icon: <Pencil size={14} />, onSelect: () => setEditing(m.id) }] : []),
                          ...(mine ? [{ label: "Delete", icon: <Trash2 size={14} />, danger: true, onSelect: () => chat.remove(m) }] : []),
                        ]}
                      />
                    </div>
                  )}
                    </div>
                    {m.state === "failed" && <p className="mt-1 flex items-center gap-2 text-[12px] text-removed">{(m as { offline?: boolean }).offline ? "Waiting for a connection" : "Not sent"} <button type="button" onClick={() => chat.retry(m)} className="text-ink underline">Try again</button><button type="button" onClick={() => chat.drop(m)} className="text-soft underline">Remove</button></p>}
                  </div>
                </div>
              </div>
            );
          })}
          <div className="mt-2 flex h-5 shrink-0 items-center gap-2 px-1 text-[13px] text-soft">
            <p role="status" className="flex min-w-0 flex-1 items-center gap-2">{writing.length > 0 && <><span className="flex items-end gap-[3px]" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className="size-[5px] rounded-full bg-soft" style={{ animation: `writing 900ms ${i * 130}ms infinite ease-in-out` }} />)}</span><span className="truncate">{writing.length === 1 ? `${writing[0]} is typing` : `${writing.slice(0, -1).join(", ")} and ${writing.at(-1)} are typing`}</span></>}</p>
            {last?.state === "sending" ? <span className="text-faint">Sending</span> : seen.length > 0 && <span className="arrive flex items-center gap-1 text-faint" aria-label={`Seen by ${seen.map((p) => p.name).join(", ")}`} title={`Seen by ${seen.map((p) => p.name).join(", ")}`}>Seen {seen.slice(0, 4).map((p) => <Avatar key={p.id} name={p.name} image={p.image} size={16} />)}</span>}
          </div>
        </div>
      </div>
      {away && <button type="button" onClick={() => bottom(true)} className="metal arrive absolute bottom-[100px] left-1/2 z-10 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium"><ArrowDown size={14} /> New messages</button>}
      {recording ? (
        <div className="mx-2.5 mb-2.5 shrink-0">
          {talk.camera && <SelfView stream={talk.stream!} count={talk.count} className="relative mx-auto mb-3 aspect-square w-[62%] max-w-[230px] overflow-hidden rounded-full bg-raised shadow-[0_0_0_2.5px_rgb(255_255_255/0.92)]" />}
          <RecorderBar talk={talk} finish="Send" />
        </div>
      ) : (
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className={cx("write relative mx-2.5 mb-2.5 shrink-0", picture.over && "!shadow-[inset_0_0_0_1.5px_var(--color-wax)]")}>
        {mention.list}
        {replyTo && <div className="mb-1 flex items-center gap-2 pl-2.5 text-[13px] text-soft"><span className="min-w-0 flex-1 truncate">Replying to <span className="text-ink">{replyTo.author.name.split(" ")[0]}</span> {gist(replyTo)}</span><IconButton label="Stop replying" className="!size-6" onClick={() => setReplyTo(null)}><X size={12} /></IconButton></div>}
        {(picture.thumb || at !== null) && <div className="mb-1.5 flex flex-wrap items-center gap-2 px-1 pt-1">{picture.thumb}{at !== null && <span className="moment arrive !flex items-center !pr-0.5">{say(at)}<button type="button" aria-label="Remove time" onClick={() => setAt(null)} className="ml-1 grid size-5 place-items-center rounded-full hover:bg-black/10"><X size={11} /></button></span>}</div>}
          <textarea ref={box} rows={1} value={text} maxLength={4000} placeholder="Message" aria-label="Message" onChange={(e) => { write(e.target.value); mention.track(); }} onSelect={mention.track} onKeyDown={(e) => { if (mention.onKey(e)) return; if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } if (e.key === "ArrowUp" && !text) { const mine = messages.findLast((m) => m.author.id === me.id && !m.state && m.body); if (mine) { e.preventDefault(); setEditing(mine.id); } } if (e.key === "Escape") { if (replyTo) setReplyTo(null); else e.currentTarget.blur(); } }} className="block max-h-32 w-full resize-none bg-transparent px-1.5 pb-1 pt-1.5 leading-5 [field-sizing:content]" />
        <div className="mt-1 flex h-8 items-center">
          <Menu
            align="start"
            trigger={<button type="button" aria-label="Add to message" className={cx(flat, "!size-8")}><Plus size={17} /></button>}
            items={[
              { label: "Picture or GIF", icon: <ImagePlus size={15} />, onSelect: () => picker.current?.click() },
              ...(here ? [{ label: "This moment", hint: say(here.ms()), icon: <Clock size={14} />, onSelect: () => setAt(here.ms()) }] : []),
              ...(grab && here ? [{ label: "Screenshot of this frame", icon: <Camera size={15} />, onSelect: () => void grab().then((b) => { void picture.attach(b); setAt(here.ms()); }) }] : []),
            ]}
          />
          <GifPick onPick={picture.take} />
          <RecordChoice onStart={(camera) => void talk.start(camera)} />
          <span className="flex-1" />
          <SendButton label="Send message" ready={Boolean(text.trim() || picture.picture)} />
        </div>
        <input ref={picker} type="file" hidden accept="image/*" onChange={(e) => { void picture.attach(e.target.files?.[0]); e.target.value = ""; }} />
      </form>
      )}
    </div>
  );
}
