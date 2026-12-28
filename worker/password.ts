import { verifyPassword } from "better-auth/crypto";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, "0")).join("");
export const STRETCHED = /^[0-9a-f]{64}$/;

async function seal(secret: string, salt: string, stretched: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(`password:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${salt}\n${stretched}`)));
}
export const passwords = (secret: string, local: boolean) => ({
  hash: async (stretched: string) => {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    return `c1:${salt}:${hex(await seal(secret, salt, stretched))}`;
  },
  verify: async ({ hash, password }: { hash: string; password: string }) => {
    const [kind, salt, want] = hash.split(":");
    if (kind !== "c1" || !salt || !want) return local ? verifyPassword({ hash, password }) : false;
    const got = await seal(secret, salt, password);
    const right = Uint8Array.from(want.match(/../g) ?? [], (x) => parseInt(x, 16));
    let off = got.length ^ right.length;
    for (let i = 0; i < got.length; i++) off |= got[i]! ^ (right[i] ?? 0);
    return off === 0;
  },
});
