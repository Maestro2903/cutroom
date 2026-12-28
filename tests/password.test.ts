import { expect, it } from "vitest";
import { stretch, weak } from "../src/lib/password";
import { passwords, STRETCHED } from "../worker/password";

it("lets the right password in and nothing else", async () => {
  const p = passwords("site-secret", false);
  const sent = await stretch(" Ana@Example.com ", "harbour at dawn");
  expect(sent).toMatch(STRETCHED);
  expect(await stretch("ana@example.com", "harbour at dawn")).toBe(sent);
  expect(await stretch("bo@example.com", "harbour at dawn")).not.toBe(sent);
  const hash = await p.hash(sent);
  expect(hash).not.toContain(sent);
  expect(await p.hash(sent)).not.toBe(hash);
  expect(await p.verify({ hash, password: sent })).toBe(true);
  expect(await p.verify({ hash, password: "0".repeat(64) })).toBe(false);
  expect(await passwords("another-secret", false).verify({ hash, password: sent })).toBe(false);
  expect(await p.verify({ hash: "c1:aa:", password: sent })).toBe(false);
  expect(await p.verify({ hash: "old:format", password: sent })).toBe(false);
});
it("turns down passwords anyone would guess", () => {
  for (const bad of ["short", "password1", "12345678", "123456789", "aaaaaaaa", "Qwerty123!", "ana@example.com"]) expect(weak(bad, "ana@example.com"), bad).not.toBeNull();
  for (const good of ["harbour at dawn", "correct horse", "k9!vTq2pLz"]) expect(weak(good, "ana@example.com"), good).toBeNull();
});
