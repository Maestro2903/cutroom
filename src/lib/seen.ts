import { useEffect } from "react";
import type { FrameClock } from "./clock";
import { sharePassword } from "./api";

const viewer = () => {
  const had = localStorage.getItem("viewer");
  if (had) return had;
  const made = crypto.randomUUID();
  localStorage.setItem("viewer", made);
  return made;
};

export function useSeen(clock: FrameClock, videoId: string, token: string | undefined, paged: boolean) {
  useEffect(() => {
    if (!token) return;
    let reached = 0;
    let seconds = 0;
    let sent = "";
    const mark = () => {
      if (paged || clock.playing) reached = Math.max(reached, Math.min(100, Math.round(((clock.frame + 1) / clock.total) * 100)));
    };
    const tick = setInterval(() => {
      if (!document.hidden && (paged || clock.playing)) seconds++;
    }, 1000);
    const send = () => {
      const now = `${reached}/${Math.floor(seconds / 10)}`;
      if (now === sent) return;
      sent = now;
      void fetch("/api/share/seen", {
        method: "POST", keepalive: true,
        headers: { "content-type": "application/json", "x-share-token": token, "x-share-password": encodeURIComponent(sharePassword(token)) },
        body: JSON.stringify({ viewer: viewer(), name: localStorage.getItem("guest-name") ?? "", videoId, reached, seconds }),
      }).catch(() => {});
    };
    mark();
    const stop = clock.subscribe(mark);
    const first = setTimeout(send, 2500);
    const every = setInterval(send, 20_000);
    const hide = () => document.hidden && send();
    document.addEventListener("visibilitychange", hide);
    addEventListener("pagehide", send);
    return () => {
      stop();
      clearInterval(tick);
      clearInterval(every);
      clearTimeout(first);
      document.removeEventListener("visibilitychange", hide);
      removeEventListener("pagehide", send);
      if (sent) send();
    };
  }, [clock, videoId, token, paged]);
}
