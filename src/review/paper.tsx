import { ChevronLeft, ChevronRight, Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import type { Version } from "@shared/api";
import { useFrame, type FrameClock } from "@/lib/clock";
import { cx, IconButton, Menu } from "@/ui";
import type { PlacedNote } from "./notes";

export function PageBar({ clock, version, notes, zoom, setZoom, root }: { clock: FrameClock; version: Version; notes: PlacedNote[]; zoom: number; setZoom: (z: number) => void; root: RefObject<HTMLElement | null> }) {
  const at = useFrame(clock);
  const pages = version.pages!;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current?.children[at] as HTMLElement | undefined;
    if (el && strip.current) strip.current.scrollTo({ left: el.offsetLeft - strip.current.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [at]);
  const closer = (by: number) => setZoom(Math.min(6, Math.max(0.25, zoom * by)));
  const open = (n: number) => notes.filter((x) => x.at === n && !x.note.resolved).length;
  return (
    <section aria-label={pages.length > 1 ? "Pages" : "Picture"} className="card relative mx-2 mb-2 shrink-0 px-4 py-2.5 max-lg:order-2 max-lg:mx-0 max-lg:mb-0">
      <div className="flex h-9 items-center">
        {pages.length > 1 && (
          <>
            <IconButton label="Previous page" keys="←" disabled={at === 0} onClick={() => clock.step(-1)}><ChevronLeft size={17} /></IconButton>
            <span className="tc min-w-[104px] text-center" role="status">Page {at + 1} of {pages.length}</span>
            <IconButton label="Next page" keys="→" disabled={at === pages.length - 1} onClick={() => clock.step(1)}><ChevronRight size={17} /></IconButton>
          </>
        )}
        <span className="flex-1" />
        <IconButton label="Smaller" onClick={() => closer(1 / 1.4)}><Minus size={16} /></IconButton>
        <Menu trigger={<button type="button" aria-label="Picture size" className="tc h-[30px] w-[60px] rounded-full text-soft transition-colors hover:bg-fill-hover hover:text-ink data-[popup-open]:bg-fill-hover">{Math.abs(zoom - 1) < 0.01 ? "Fit" : `${Math.round(zoom * 100)}%`}</button>} items={[1, 1.5, 2, 3, 4].map((z) => ({ label: z === 1 ? "Fit" : `${z * 100}%`, checked: Math.abs(z - zoom) < 0.01, onSelect: () => setZoom(z) }))} />
        <IconButton label="Larger" onClick={() => closer(1.4)}><Plus size={16} /></IconButton>
        <IconButton label="Full screen" keys="F" data-full onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void root.current?.requestFullscreen?.())}><Maximize size={15} /></IconButton>
      </div>
      {pages.length > 1 && (
        <div ref={strip} className="relative -mx-1 mt-2 flex gap-2 overflow-x-auto p-1">
          {pages.map((p, i) => (
            <button key={i} type="button" aria-label={`Page ${i + 1}${open(i) ? `, ${open(i)} open` : ""}`} aria-current={i === at ? "page" : undefined} onClick={() => clock.seek(i)} className={cx("relative h-[76px] shrink-0 overflow-hidden rounded-[6px] bg-white transition-[box-shadow,opacity]", i === at ? "shadow-[0_0_0_2px_#fff]" : "opacity-60 hover:opacity-100")} style={{ aspectRatio: `${p.w} / ${p.h}` }}>
              <img src={p.url} alt="" loading="lazy" decoding="async" className="size-full object-contain" />
              {open(i) > 0 && <span className="tc absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-wax px-1 text-[11px] font-semibold leading-none text-ground">{open(i)}</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
