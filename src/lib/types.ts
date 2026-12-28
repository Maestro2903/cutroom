import type { uploadInput } from "@shared/input";
import type { z } from "zod";
export type UploadKind = z.infer<typeof uploadInput>["kind"];
