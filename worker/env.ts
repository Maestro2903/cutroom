import { drizzle } from "drizzle-orm/d1";
import type { Room } from "./room";
import * as schema from "./schema";

export interface Env {
  DB: D1Database;
  BUCKET?: R2Bucket;
  B2_ENDPOINT?: string;
  B2_BUCKET?: string;
  B2_KEY_ID?: string;
  B2_KEY?: string;
  ASSETS: Fetcher;
  WRITE_LIMIT: RateLimit;
  AUTH_LIMIT: RateLimit;
  ROOM: DurableObjectNamespace<Room>;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  DEV_LOGIN?: string;
  EMAIL_KEY?: string;
  EMAIL_FROM?: string;
  SITE_URL?: string;
  EMAIL_URL?: string;
  KLIPY_KEY?: string;
  KLIPY_URL?: string;
  TOTAL_BYTES: string;
  USER_BYTES: string;
}

export const database = (env: Env) => drizzle(env.DB, { schema });
export type Db = ReturnType<typeof database>;

export function newId(length = 16): string {
  const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b & 31]).join("");
}

export const isLocal = (url: string) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);
export const devLogin = (env: Env, url: string) => env.DEV_LOGIN === "1" && isLocal(url);
