import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { q } from "@/lib/api";
import { message } from "@/lib/format";
import { Empty, Segmented, Spinner } from "@/ui";
import { ProjectList, Shell, Title } from "@/ui/chrome";

export function Explore() {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState<"templates" | "all">("templates");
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
        <Segmented label="Show" value={kind} onChange={setKind} options={[{ value: "templates", label: "Templates" }, { value: "all", label: "Everything" }]} />
      </div>
      {error ? <Empty title="This didn't load">{message(error)}</Empty> : !data ? <Spinner /> : data.length ? <ProjectList projects={data} showOwner /> : (
        <Empty title={term ? `Nothing matches "${term}"` : kind === "templates" ? "No templates yet" : "Nothing public yet"}>
          {term ? "Try a different word." : "Set one of your projects to Template or Public and it shows up here."}
        </Empty>
      )}
    </Shell>
  );
}
