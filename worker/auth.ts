import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { passwords } from "./password";
import { database, devLogin, newId, type Env } from "./env";
import * as schema from "./schema";

export function makeAuth(env: Env, url: string) {
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET;
  return betterAuth({
    baseURL: new URL(url).origin,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(database(env), { provider: "sqlite", schema }),
    socialProviders: google ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } } : {},
    emailAndPassword: { enabled: true, password: passwords(env.BETTER_AUTH_SECRET, devLogin(env, url)), ...(devLogin(env, url) ? {} : { minPasswordLength: 64, maxPasswordLength: 64 }) },
    account: { accountLinking: { enabled: false } },
    disabledPaths: ["/update-user", "/change-email", "/delete-user", "/request-password-reset", "/reset-password"],
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    user: {
      additionalFields: {
        handle: { type: "string", required: false, input: false },
        bio: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            const name = u.name.trim().slice(0, 80);
            if (!name) throw new APIError("BAD_REQUEST", { message: "Add your name." });
            const image = /^https:\/\/lh3\.googleusercontent\.com\//.test(u.image ?? "") ? u.image : null;
            const stem = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20);
            return { data: { ...u, name, image, handle: `${stem || "editor"}-${newId(4)}`, bio: "" } };
          },
        },
      },
    },
  });
}
