import { useRef, useState } from "react";
import { toast } from "sonner";
import { LIMITS } from "@shared/api";
import { message } from "@/lib/format";
import { Button } from ".";

async function readLogo(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = Object.assign(new Image(), { src: url });
    await img.decode().catch(() => {
      throw new Error("Your browser can't open that picture. Try a PNG or an SVG.");
    });
    const [w, h] = [img.naturalWidth || 480, img.naturalHeight || 160];
    for (const k of [1, 0.7, 0.5, 0.35]) {
      const s = Math.min(480 / w, 160 / h) * k;
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.92 });
      if (blob.size > LIMITS.logo) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = "";
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const data = btoa(text);
      return { data, shown: `data:${blob.type};base64,${data}` };
    }
    throw new Error("That picture is too detailed for a logo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
export type LogoChange = { data: string | null } | null;

export function LogoField({ now, onChange }: { now: string | null; onChange: (c: LogoChange) => void }) {
  const [shown, setShown] = useState(now);
  const pick = useRef<HTMLInputElement>(null);
  const take = (f: File | undefined) => f && void readLogo(f).then((l) => (setShown(l.shown), onChange({ data: l.data })), (e) => toast.error(message(e)));
  return (
    <div>
      <span className="mb-1.5 block text-[13px] text-soft">Logo on client links</span>
      <div className="inset-field flex h-[72px] items-center gap-2 rounded-[10px] !bg-ground pl-4 pr-3" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files[0]); }}>
        <span className="min-w-0 flex-1">{shown ? <img src={shown} alt="Your logo" className="max-h-9 max-w-[180px] object-contain object-left" /> : <span className="text-faint">Shown at the top of links you send</span>}</span>
        {shown && <Button size="sm" variant="ghost" onClick={() => { setShown(null); onChange({ data: null }); }}>Remove</Button>}
        <Button size="sm" onClick={() => pick.current?.click()}>{shown ? "Replace" : "Choose"}</Button>
      </div>
      <input ref={pick} type="file" hidden accept="image/*" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}
