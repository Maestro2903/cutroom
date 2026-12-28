import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { queue, useQueue } from "@/lib/queue";
import { plural } from "@/lib/format";
import { cx, IconButton } from ".";
import { Progress, Ring } from "./load";

export function Uploads() {
  const jobs = useQueue();
  const [small, setSmall] = useState(false);
  if (!jobs.length) return null;
  const going = jobs.filter((j) => j.state !== "done" && j.state !== "failed");
  const failed = jobs.filter((j) => j.state === "failed").length;
  const p = jobs.reduce((n, j) => n + (j.state === "done" ? 1 : j.state === "Uploading" ? 0.5 + j.p / 2 : j.state === "Preparing" ? j.p / 2 : 0), 0) / jobs.length;
  return (
    <section aria-label="Uploads" className="pop arrive fixed bottom-4 left-4 z-40 w-[min(340px,calc(100vw-32px))] overflow-hidden !rounded-[20px]">
      <header className="flex h-12 items-center gap-1 pl-4 pr-2">
        <span className="min-w-0 flex-1 truncate font-medium" role="status">{going.length ? `Uploading ${plural(going.length, "file")}` : failed ? `${plural(failed, "file")} didn't upload` : `${plural(jobs.length, "file")} uploaded`}</span>
        <IconButton label={small ? "Show uploads" : "Hide details"} onClick={() => setSmall(!small)}><ChevronDown size={16} className={cx("transition-transform", small && "rotate-180")} /></IconButton>
        {!going.length && <IconButton label="Close uploads" onClick={queue.clear}><X size={15} /></IconButton>}
      </header>
      {going.length > 0 && <Progress p={p} className="mx-4" />}
      {!small && (
        <ul className="max-h-60 overflow-y-auto px-2 py-2">
          {jobs.map((j) => (
            <li key={j.id} className="flex min-h-11 items-center gap-2 py-1 rounded-[10px] pl-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px]">{j.videoId ? <Link to="/v/$id" params={{ id: j.videoId }} className="hover:underline">{j.name}</Link> : j.name}</span>
                <span className={cx("tc block text-[12px] leading-[17px]", j.state === "failed" ? "text-removed" : "truncate text-faint")} title={j.error}>{j.state === "waiting" ? "Waiting" : j.state === "failed" ? j.error : j.state === "done" ? "Done" : `${j.state} ${Math.round(j.p * 100)}%`}</span>
              </span>
              {j.state === "done" ? <span className="arrive grid size-[30px] place-items-center text-added"><Check size={17} /></span> : <>{j.state !== "failed" && <span className={j.state === "waiting" ? "text-faint" : "text-ink"}><Ring p={j.state === "Uploading" ? 0.5 + j.p / 2 : j.state === "Preparing" ? j.p / 2 : 0} /></span>}{j.state === "failed" && <IconButton label={`Try ${j.name} again`} onClick={() => queue.retry(j.id)}><RotateCcw size={14} /></IconButton>}<IconButton label={j.state === "failed" ? `Dismiss ${j.name}` : `Stop ${j.name}`} onClick={() => queue.cancel(j.id)}><X size={14} /></IconButton></>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
