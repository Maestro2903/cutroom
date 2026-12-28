import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { useMemo } from "react";
import { canReview, type SharedList, type VideoDetail } from "@shared/api";
import { lengthOf, plural } from "@/lib/format";
import { useTitle } from "@/lib/title";
import { Wordmark } from "@/ui/chrome";
import { shape, Still } from "@/ui/cut";
import { q, sharePassword } from "@/lib/api";
import { announce, RoomClient, RoomContext, useLiveRoom } from "@/lib/room";
import { ReviewScreen } from "@/review/screen";

function Live({ video, token, many }: { video: VideoDetail; token?: string; many?: SharedList }) {
  const { data: me, isPending } = useQuery(q.me);
  const welcome = token ? video.canComment : canReview(video.role);
  const room = useMemo(
    () => (isPending || !welcome ? null : new RoomClient(`video/${video.id}`, token ? { share: token, password: sharePassword(token) } : {}, announce(me?.id, (c) => c.video !== video.id || c.type === "version.added"))),
    [isPending, welcome, me?.id, video.id, token],
  );
  useLiveRoom(room);
  return (
    <RoomContext value={room}>
      <ReviewScreen video={video} token={token} many={many} />
    </RoomContext>
  );
}

export function Video() {
  const { id } = useParams({ from: "/v/$id" });
  const { data } = useSuspenseQuery(q.video(id));
  return <Live key={id} video={data} />;
}
export function Shared() {
  const { token } = useParams({ from: "/s/$token" });
  const { v } = useSearch({ from: "/s/$token" });
  const { data: list } = useSuspenseQuery(q.sharedList(token));
  if (list.items.length > 1 && !v) return <Gallery token={token} list={list} />;
  return <SharedVideo token={token} v={v} many={list.items.length > 1 ? list : undefined} />;
}
function SharedVideo({ token, v, many }: { token: string; v?: string; many?: SharedList }) {
  const { data } = useSuspenseQuery(q.shared(token, v));
  return <Live key={`${token}${v}`} video={data} token={token} many={many} />;
}

function Gallery({ token, list }: { token: string; list: SharedList }) {
  useTitle(list.title);
  return (
    <div className="mx-auto min-h-dvh max-w-[1280px] px-6 pb-20 pt-5 max-sm:px-4">
      {list.brand ? <img src={list.brand.logo} alt={list.brand.name} className="max-h-9 max-w-[200px] object-contain object-left" /> : <Link to="/" aria-label="Cutroom home"><Wordmark size={17} /></Link>}
      <h1 className="mt-14 max-w-[24ch] text-[clamp(30px,4vw,52px)] leading-[1.04] tracking-[-0.03em]">{list.title}</h1>
      <p className="mt-2 text-[16px] text-soft">{plural(list.items.length, list.items.some((x) => x.pages) ? "file" : "video")} from {list.brand?.name ?? list.by}</p>
      <ul className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-x-4 gap-y-7">
        {list.items.map((x) => (
          <li key={x.id} className="group/card">
            <Link to="/s/$token" params={{ token }} search={{ v: x.id }} className="block">
              <span className="relative grid aspect-video place-items-center overflow-hidden rounded-[16px] bg-black shadow-[0_0_0_0.5px_rgb(255_255_255/0.14)] transition-shadow group-hover/card:shadow-[0_0_0_1px_rgb(255_255_255/0.45)]"><Still cut={x.cut} style={shape(x.cut) > 16 / 9 ? { width: "100%" } : { height: "100%" }} /><span className="tc absolute bottom-2.5 right-2.5 rounded-[6px] bg-black/75 px-1.5 text-[12px] font-medium leading-5">{lengthOf(x)}</span></span>
              <span className="mt-2.5 line-clamp-2 px-1 text-[16px] font-medium leading-[22px] [overflow-wrap:anywhere]">{x.title}</span>
              <span className="block px-1 text-[14px] text-soft">{x.notes ? plural(x.notes, "comment") : "No comments yet"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
