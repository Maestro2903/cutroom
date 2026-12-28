import { Dialog as Base } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { VideoCard } from "@shared/api";
import { q } from "@/lib/api";
import { buttonClass } from "@/ui";
import { shape } from "@/ui/cut";
import { StatusMark } from "@/ui/status";

export function QuickLook({ video, onClose, onStep, onOpen }: { video: VideoCard | null; onClose: () => void; onStep: (by: number) => void; onOpen: (v: VideoCard) => void }) {
  const last = useRef(video);
  if (video) last.current = video;
  const v = last.current;
  const { data } = useQuery({ ...q.video(v?.id ?? ""), enabled: Boolean(video), refetchInterval: false });
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!video) el.current?.pause();
  }, [video]);
  if (!v) return null;
  const ratio = shape(v.cut);
  const top = data?.versions.at(-1);
  const url = top && !top.pages ? top.url : null;
  return (
    <Base.Root open={video !== null} onOpenChange={(o) => !o && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="fixed inset-0 z-50 bg-black/70 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Base.Popup
          aria-label={`Quick look at ${v.title}`}
          finalFocus={(how) => how === "keyboard"}
          className="pop fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 overflow-hidden !rounded-[22px] outline-none"
          style={{ width: `min(92vw, ${80 * ratio}dvh)` }}
          onKeyDown={(e) => {
            if (e.key === " ") onClose();
            else if (e.key === "Enter" && !(e.target as Element).closest("button")) onOpen(v);
            else if (["ArrowRight", "ArrowDown"].includes(e.key)) onStep(1);
            else if (["ArrowLeft", "ArrowUp"].includes(e.key)) onStep(-1);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div className="relative bg-black" style={{ aspectRatio: ratio }}>
            {v.cut.poster && <img src={v.cut.poster} alt="" className="absolute inset-0 size-full object-contain" />}
            {top?.pages && <img src={top.pages[0]!.url} alt="" className="absolute inset-0 size-full object-contain" />}
            {url && <video ref={el} key={url} src={url} autoPlay loop playsInline onClick={(e) => (e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause())} className="absolute inset-0 size-full" />}
          </div>
          <div className="flex h-14 items-center gap-3 pl-5 pr-3">
            <StatusMark status={v.status} />
            <Base.Title className="min-w-0 flex-1 truncate text-[14px] tracking-normal">{v.title}</Base.Title>
            <button type="button" onClick={() => onOpen(v)} className={buttonClass("primary", "sm")}>Open</button>
          </div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
