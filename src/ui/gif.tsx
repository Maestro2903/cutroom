import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Gif } from "@shared/api";
import { call, q } from "@/lib/api";
import { message } from "@/lib/format";
import { cx, flat } from ".";
import { Loader } from "./load";

export function GifPick({ token, onPick }: { token?: string; onPick: (g: Gif) => void }) {
  const { data: config } = useQuery(q.config);
  const [open, setOpen] = useState(false);
  if (!config?.gifs) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<button type="button" aria-label="Find a GIF" title="Find a GIF" className={cx(flat, "!size-8")}><span className="rounded-[5px] px-[3px] text-[11px] font-semibold leading-[14px] shadow-[0_0_0_1.4px_currentColor]">GIF</span></button>} />
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={10} className="z-50">
          <Popover.Popup className="pop flex h-[400px] w-[min(344px,calc(100vw-24px))] flex-col overflow-hidden outline-none">
            <Results token={token} onPick={(g) => (setOpen(false), onPick(g))} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
function Results({ token, onPick }: { token?: string; onPick: (g: Gif) => void }) {
  const [text, setText] = useState("");
  const [words, setWords] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    const t = setTimeout(() => setWords(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);
  const { data, error, isFetching } = useQuery({ queryKey: ["gifs", words], queryFn: () => call<Gif[]>("GET", `/gifs?${new URLSearchParams({ q: words })}`, undefined, token), staleTime: 10 * 60_000, retry: false, placeholderData: (was) => was });
  const cols: Gif[][] = [[], []];
  const tall = [0, 0];
  for (const g of data ?? []) {
    const c = tall[0]! <= tall[1]! ? 0 : 1;
    cols[c]!.push(g);
    tall[c]! += g.h / g.w;
  }
  return (
    <>
      <div className="p-2.5"><label className="inset-field flex h-9 items-center gap-2 rounded-full px-3.5"><Search size={14} className="shrink-0 text-faint" /><input ref={box} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search KLIPY" aria-label="Search GIFs" className="min-w-0 flex-1 bg-transparent outline-none" />{isFetching && <Loader size={14} />}</label></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5">
        {error ? <p className="px-4 pt-16 text-center text-soft">{message(error)}</p> : data && !data.length ? <p className="px-4 pt-16 text-center text-soft">No GIFs for “{words}”</p> : (
          <div className="flex gap-1.5">
            {cols.map((list, i) => (
              <div key={i} className="flex min-w-0 flex-1 flex-col gap-1.5">
                {list.map((g) => <button key={g.id} type="button" aria-label={g.title} title={g.title} onClick={() => onPick(g)} className="overflow-hidden rounded-[8px] bg-white/[0.06] transition-opacity hover:opacity-80" style={{ aspectRatio: `${g.w} / ${g.h}` }}><img src={g.preview} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" /></button>)}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
