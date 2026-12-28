import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ReviewScreen } from "@/review/screen";
import { current, load } from "@/sample/live";

export function Sample() {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["video", "sample"], queryFn: () => current(), initialData: current, staleTime: 0 });
  useEffect(() => void load(() => client.setQueryData(["video", "sample"], current())), [client]);
  return <ReviewScreen video={data} home="/" />;
}
