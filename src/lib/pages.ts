import { LIMITS } from "@shared/api";

const PHOTO = /\.(jpe?g|png|webp|avif|gif|bmp|heic|heif|tiff?)$/i;
export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
export const isStill = (f: File) => isPdf(f) || f.type.startsWith("image/") || PHOTO.test(f.name);

export interface Page {
  blob: Blob;
  w: number;
  h: number;
}
export interface Pages {
  pages: Page[];
  poster: Blob;
}
const LONG = { photo: 3200, pdf: 2200 };
const fit = (w: number, h: number, to: number) => {
  const k = Math.min(1, to / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] as const;
};
async function shrink(from: CanvasImageSource, w: number, h: number, to: number, type: string, quality: number) {
  const [cw, ch] = fit(w, h, to);
  const canvas = new OffscreenCanvas(cw, ch);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cw, ch);
  }
  ctx.drawImage(from, 0, 0, cw, ch);
  return { blob: await canvas.convertToBlob({ type, quality }), w: cw, h: ch };
}

export async function readPages(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<Pages> {
  return isPdf(file) ? readPdf(file, onProgress, signal) : readPhoto(file);
}

async function readPhoto(file: File): Promise<Pages> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error(`Your browser can't open ${file.name}. Save it as JPEG or PNG and upload that.`);
  });
  try {
    let page = await shrink(img, img.width, img.height, LONG.photo, "image/webp", 0.92);
    if (page.blob.type !== "image/webp" && page.blob.size > 2_000_000) page = await shrink(img, img.width, img.height, LONG.photo, "image/jpeg", 0.92);
    return { pages: [page], poster: (await shrink(img, img.width, img.height, 640, "image/jpeg", 0.82)).blob };
  } finally {
    img.close();
  }
}

async function readPdf(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<Pages> {
  const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), standardFontDataUrl: "/pdf/standard_fonts/", cMapUrl: "/pdf/cmaps/", cMapPacked: true, wasmUrl: "/pdf/wasm/" });
  const doc = await task.promise.catch((e: Error) => {
    throw new Error(e.name === "PasswordException" ? "This PDF has a password. Save a copy without one and upload that." : "This PDF can't be opened. It may be damaged.");
  });
  try {
    if (doc.numPages > LIMITS.pages) throw new Error(`This PDF has ${doc.numPages} pages. The limit is ${LIMITS.pages}.`);
    const pages: Page[] = [];
    let poster: Blob | null = null;
    for (let n = 1; n <= doc.numPages; n++) {
      signal.throwIfAborted();
      const page = await doc.getPage(n);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONG.pdf / Math.max(natural.width, natural.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#fff" }).promise;
      poster ??= (await shrink(canvas, canvas.width, canvas.height, 640, "image/jpeg", 0.82)).blob;
      pages.push(await shrink(canvas, canvas.width, canvas.height, LONG.pdf, "image/jpeg", 0.88));
      page.cleanup();
      canvas.width = canvas.height = 0;
      onProgress(n / doc.numPages);
    }
    return { pages, poster: poster! };
  } finally {
    void task.destroy();
  }
}
