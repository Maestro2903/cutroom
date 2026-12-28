import { describe, expect, it } from "vitest";
import { frameTicks, MS, onFrame, stamp, TICKS, toFrame } from "@shared/ticks";
import { readMs, say } from "@/lib/time";

describe("time", () => {
  it("holds every usual frame rate exactly", () => {
    for (const [num, den] of [[24, 1], [25, 1], [30, 1], [60, 1], [24000, 1001], [30000, 1001], [60000, 1001]] as const) {
      const r = { num, den };
      for (const f of [0, 1, 7, 1799, 107_892]) expect(toFrame(f * frameTicks(r), r)).toBe(f);
      expect(onFrame(frameTicks(r) * 100 + 3, r)).toBe(Math.round(frameTicks(r) * 100));
    }
  });
  it("writes milliseconds and frames", () => {
    expect(stamp(62.345 * TICKS, { num: 25, den: 1 }, "ms")).toBe("01:02.345");
    expect(stamp(62 * TICKS + 10 * frameTicks({ num: 25, den: 1 }), { num: 25, den: 1 }, "frames")).toBe("01:02:10");
    expect(MS * 1000).toBe(TICKS);
  });
  it("reads typed times", () => {
    expect(readMs("0:12.345")).toBe(12345);
    expect(readMs("1:02:03.5")).toBe(3723500);
    expect(readMs("7.25")).toBe(7250);
    expect(readMs("soon")).toBeNull();
    expect(readMs(say(3723500))).toBe(3723500);
  });
});
