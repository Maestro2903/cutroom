import { useEffect, useState } from "react";

const got = new Map<string, Promise<string>>();

export function whole(url: string): Promise<string> {
  let file = got.get(url);
  if (!file) {
    file = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`${url} didn't load`);
      return URL.createObjectURL(await r.blob());
    });
    file.catch(() => got.delete(url));
    got.set(url, file);
  }
  return file;
}

export function useWhole(url: string): string | undefined {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let on = true;
    whole(url).then((s) => on && setSrc(s), () => on && setSrc(url));
    return () => void (on = false);
  }, [url]);
  return src;
}
