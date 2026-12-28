import { useEffect } from "react";
import type { Version } from "@shared/api";
import { call, queryClient } from "@/lib/api";
import { upload } from "@/lib/upload";

const tried = new Set<string>();

export function useBackfill(version: Version, projectId: string | undefined) {
  useEffect(() => {
    if (!projectId || version.pages || (version.strip && version.peaks) || tried.has(version.id)) return;
    tried.add(version.id);
    void (async () => {
      const [{ analyse }, video] = await Promise.all([import("@/lib/convert"), fetch(version.url).then((r) => (r.ok ? r.blob() : null))]);
      if (!video) return;
      const { strip, peaks } = await analyse(video);
      const stripKey = strip && !version.strip ? await upload("poster", strip, "strip.jpg", { projectId }) : null;
      await call("PUT", `/versions/${version.id}/extras`, { stripKey, peaks });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["video"] }), queryClient.invalidateQueries({ queryKey: ["projects"] })]);
    })().catch(() => tried.delete(version.id));
  }, [version, projectId]);
}
