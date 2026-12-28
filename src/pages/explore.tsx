import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { q } from "@/lib/api";
import { message } from "@/lib/format";
import { AddSample } from "@/sample/button";
import { buttonClass, Empty, Segmented, Spinner } from "@/ui";
import { ProjectList, Shell, Title } from "@/ui/chrome";

const SHOTS = ["dusk", "boat", "island", "rocks", "drone"] as const;

function Featured() {
  const { data: me } = useQuery(q.me);
  return (
    <section className="mb-10 grid overflow-hidden rounded-[16px] bg-white/[0.04] md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Link to="/sample" aria-label="Open The Keeper" tabIndex={-1} className="flex h-[clamp(180px,24vw,300px)] gap-[3px]">
        {SHOTS.map((shot, i) => <span key={shot} className={i > 2 ? "h-full flex-1 bg-cover bg-center max-sm:hidden" : "h-full flex-1 bg-cover bg-center"} style={{ backgroundImage: `url(/sample/shot-${shot}.webp)` }} />)}
      </Link>
      <div className="flex flex-col items-start justify-center px-6 py-7 sm:px-9">
        <h2 className="text-[20px] leading-7">The Keeper</h2>
        <p className="mt-1.5 max-w-[40ch] text-soft">A short film in two versions. See what changed between them, then comment and draw on it yourself. No account needed.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/sample" className={buttonClass("primary", "md")}>Open the sample</Link>
          {me && <AddSample label="Add to my projects" />}
        </div>
      </div>
    </section>
  );
}

export function Explore() {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState<"templates" | "all">("all");
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data, error } = useQuery(q.explore(useDeferredValue(term), kind === "templates"));
  return (
    <Shell at="explore">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="mr-auto max-sm:w-full"><Title>Explore</Title></div>
        <label className="inset-field cap flex h-[34px] w-full items-center gap-2 px-3.5 sm:w-60">
          <Search size={14} className="shrink-0 text-faint" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search" aria-label="Search projects" className="min-w-0 flex-1 bg-transparent" />
        </label>
        <Segmented label="Show" value={kind} onChange={setKind} options={[{ value: "all", label: "Everything" }, { value: "templates", label: "Templates" }]} />
      </div>
      {!term && <Featured />}
      {error ? <Empty title="This didn't load">{message(error)}</Empty> : !data ? <Spinner /> : data.length ? <ProjectList projects={data} showOwner /> : (
        <Empty title={term ? `Nothing matches "${term}"` : kind === "templates" ? "No templates yet" : "No shared projects yet"}>
          {term ? "Try a different word." : "Projects people share with everyone show up here. You can share yours from its settings."}
        </Empty>
      )}
    </Shell>
  );
}
