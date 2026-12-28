const ROUNDS = 600_000;

export async function stretch(email: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: ROUNDS, salt: enc.encode(`cutroom:${email.trim().toLowerCase()}`) }, key, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}
const COMMON = /^(password|passw0rd|qwerty|letmein|iloveyou|welcome|admin|abc)[\d!]*$|^(\d)\2+$|^0?123456789?0?$|^(.)\3+$/i;
export function weak(password: string, email: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (COMMON.test(password) || password.toLowerCase() === email.trim().toLowerCase()) return "That one is too easy to guess.";
  return null;
}
