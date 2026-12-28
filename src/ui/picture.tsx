import { X } from "lucide-react";
import { useCallback, useEffect, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { LIMITS, type Gif } from "@shared/api";
import { upload } from "@/lib/upload";
import { message } from "@/lib/format";
import { cx, IconButton } from ".";

async function shrink(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = Object.assign(new Image(), { src: url });
    await img.decode().catch(() => {
      throw new Error(`Your browser can't read ${file.name}. Save it as PNG or JPEG.`);
    });
    const w0 = img.naturalWidth || 1280;
    const h0 = img.naturalHeight || 720;
    const k = Math.min(1, 1920 / Math.max(w0, h0));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readPicture(file: File): Promise<Blob> {
  if (file.type === "image/gif") {
    if (file.size > LIMITS.image) throw new Error(`That GIF is too big. The limit is ${LIMITS.image / 1e6} MB.`);
    return file;
  }
  return (await shrink(file)).blob;
}
export const pictureIn = (d: DataTransfer | null) => [...(d?.files ?? [])].find((f) => f.type.startsWith("image/"));

export interface Picture {
  blob: Blob;
  url: string;
  size: [number, number] | null;
  link?: string;
}
export const sendPicture = async (p: Picture | null, name: string, to: Parameters<typeof upload>[3]) => p && (p.link ?? upload("image", p.blob, name, to));
export function usePicture() {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => () => void (picture && !picture.link && URL.revokeObjectURL(picture.url)), [picture]);
  const attach = useCallback(async (file: File | Blob | undefined | null) => {
    if (!file) return;
    try {
      const blob = file instanceof File ? await readPicture(file) : file;
      const size = await createImageBitmap(blob).then((b): [number, number] => [b.width, b.height], () => null);
      setPicture({ blob, url: URL.createObjectURL(blob), size });
    } catch (e) {
      toast.error(message(e));
    }
  }, []);
  return {
    picture,
    over,
    attach,
    take: (g: Gif) => setPicture({ blob: new Blob(), url: g.url, size: [g.w, g.h], link: `gif:${g.url}` }),
    clear: () => setPicture(null),
    paste: (e: React.ClipboardEvent) => {
      const f = pictureIn(e.clipboardData);
      if (!f) return;
      e.preventDefault();
      void attach(f);
    },
    drop: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      },
      onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        const f = pictureIn(e.dataTransfer);
        if (f) void attach(f);
        else toast("Drop a picture or a GIF here.");
      },
    },
    thumb: picture && (
      <div className="arrive relative w-fit">
        <img src={picture.url} alt="Attached picture" referrerPolicy="no-referrer" className="h-[84px] max-w-[190px] rounded-[10px] object-cover" />
        <IconButton label="Remove picture" className="absolute right-1.5 top-1.5 !size-6 !bg-black/70 !text-white" onClick={() => setPicture(null)}><X size={12} /></IconButton>
      </div>
    ),
  };
}

export function Sized({ src, size, alt, max, className }: { src: string; size: [number, number] | null; alt: string; max: [number, number]; className?: string }) {
  const k = size && Math.min(1, max[0] / size[0], max[1] / size[1]);
  return <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" width={size?.[0]} height={size?.[1]} className={cx("bg-white/[0.05] object-cover", className)} style={k ? { width: Math.max(72, size![0] * k), aspectRatio: `${size![0]} / ${size![1]}`, height: "auto", maxWidth: "100%" } : { maxHeight: max[1], maxWidth: "100%" }} />;
}
export async function screenshot(video: HTMLVideoElement | null): Promise<Blob | null> {
  if (!video?.videoWidth) return null;
  const c = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  c.getContext("2d")!.drawImage(video, 0, 0);
  return c.convertToBlob({ type: "image/webp", quality: 0.92 });
}
