import { expect, it, vi } from "vitest";
import { Steps } from "@/lib/undo";

vi.mock("sonner", () => ({ toast: Object.assign(() => {}, { error: () => {} }) }));
const later = (fn: () => void) => () => new Promise<void>((r) => setTimeout(() => (fn(), r()), 5));

it("keeps every quick press, in order", async () => {
  const log: string[] = [];
  const steps = new Steps();
  for (const n of ["a", "b"]) steps.did({ what: n, undo: later(() => log.push(`-${n}`)), redo: later(() => log.push(`+${n}`)) });
  await Promise.all([steps.undo(), steps.undo(), steps.redo()]);
  expect(log).toEqual(["-b", "-a", "+a"]);
});
it("carries on after a step that can't be undone", async () => {
  const log: string[] = [];
  const steps = new Steps();
  steps.did({ what: "a", undo: later(() => log.push("-a")), redo: later(() => {}) });
  steps.did({ what: "b", undo: () => Promise.reject(new Error("gone")), redo: later(() => {}) });
  await Promise.all([steps.undo(), steps.undo()]);
  expect(log).toEqual(["-a"]);
});
