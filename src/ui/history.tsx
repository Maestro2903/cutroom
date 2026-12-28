import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { HistoryItem } from "@shared/api";
import { call } from "@/lib/api";
import { ago, message } from "@/lib/format";
import { sentence } from "@/lib/history";
import { Avatar, Button, cx, Empty, Spinner } from ".";

const dayName = (ms: number) => {
  const d = new Date(ms);
  const start = new Date().setHours(0, 0, 0, 0);
  if (ms >= start) return "Today";
  if (ms >= start - 86_400_000) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
};

export function History({ of, id, onOpen }: { of: "projects" | "videos"; id: string; onOpen?: (e: HistoryItem) => void }) {
  const { data, error, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["history", of, id],
    queryFn: ({ pageParam }) => call<HistoryItem[]>("GET", `/${of}/${id}/history${pageParam ? `?before=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === 60 ? last.at(-1)!.id : undefined),
  });
  if (error) return <Empty title="History didn't load">{message(error)}</Empty>;
  if (!data) return <Spinner />;
  const items = data.pages.flat();
  if (!items.length) return <Empty title="No history yet">Uploads, comments and approvals are listed here from now on.</Empty>;
  const days = Map.groupBy(items, (e) => dayName(e.at));
  return (
    <div className="space-y-7 pb-6">
      {[...days].map(([day, list]) => (
        <section key={day}>
          <h3 className="mb-1 text-[13px] font-medium tracking-normal text-faint">{day}</h3>
          <ol>
            {list.map((e) => {
              const linked = of === "projects" && e.videoId && e.videoTitle && !e.type.startsWith("video.");
              const row = (
                <>
                  <Avatar name={e.by} image={e.image} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2"><span className="font-medium">{e.by}</span> <span className="text-soft">{sentence(e.type, e.detail)}</span></span>
                    <span className="text-[13px] text-faint">{ago(e.at)}</span>
                  </span>
                </>
              );
              const style = "-mx-2 flex w-[calc(100%+16px)] items-start gap-3 rounded-[10px] px-2 py-2 text-left";
              return (
                <li key={e.id}>
                  {onOpen && (e.detail.note || e.detail.number) ? (
                    <button type="button" onClick={() => onOpen(e)} className={cx(style, "hover:bg-fill")}>{row}</button>
                  ) : (
                    <div className={style}>{row}{linked && <Link to="/v/$id" params={{ id: e.videoId! }} className="shrink-0 text-soft hover:text-ink hover:underline">{e.videoTitle}</Link>}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {hasNextPage && <Button size="sm" busy={isFetchingNextPage} onClick={() => void fetchNextPage()}>Show older</Button>}
    </div>
  );
}
