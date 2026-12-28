import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { message } from "@/lib/format";
import { Button } from "@/ui";

export function AddSample({ label }: { label: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const note = toast.loading("Adding the sample. Keep this tab open.");
    try {
      const id = await (await import("./add")).addSample();
      await client.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Sample project added", { id: note });
      await navigate({ to: "/p/$id", params: { id } });
    } catch (e) {
      toast.error(message(e), { id: note });
    } finally {
      setBusy(false);
    }
  };
  return <Button busy={busy} onClick={() => void add()}>{label}</Button>;
}
