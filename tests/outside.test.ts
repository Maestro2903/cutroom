import { describe, expect, it } from "vitest";
import { readHook, shape } from "../worker/channels";
import { letter } from "../worker/email";
import { frameAtMs, frameTicks, MS } from "../shared/ticks";

describe("a saved millisecond", () => {
  it("leads back to the frame it came from, at every rate", () => {
    for (const [num, den] of [[24, 1], [24000, 1001], [25, 1], [30000, 1001], [30, 1], [50, 1], [60000, 1001], [60, 1], [120, 1], [1, 1]] as const) {
      const rate = { num, den };
      for (let f = 0; f < 5000; f++) expect(frameAtMs(Math.round((f * frameTicks(rate)) / MS), rate)).toBe(f);
    }
  });
});
describe("channel addresses", () => {
  const discord = `https://discord.com/api/webhooks/123456789012345678/${"a".repeat(68)}`;
  const slack = ["https://hooks.slack.com/services", "T00000000", "B00000000", "X".repeat(24)].join("/");
  it("takes the two services and nothing else", () => {
    expect(readHook(discord)).toBe("discord");
    expect(readHook(slack)).toBe("slack");
    for (const bad of ["http://discord.com/api/webhooks/1/x", discord.replace("discord.com", "discord.com.evil.test"), discord.replace("https://", "https://a@evil.test/"), "https://hooks.slack.com.evil.test/services/aaaaaaaaaaaaaaaaaaaaaaaa", "http://localhost/", `${discord}?x=1`]) expect(readHook(bad)).toBeNull();
  });
  it("can't ping a server or break out of a link", () => {
    expect(JSON.stringify(shape("discord", { title: "a", body: "@everyone", url: "https://x.test" }))).toContain('"parse":[]');
    expect(JSON.stringify(shape("slack", { title: "<!channel>", body: "<!here>", url: "https://x.test" }))).not.toMatch(/<!(channel|here)>/);
  });
});
it("puts what people wrote in an email as words, not markup", () => {
  const m = letter("https://x.test", "Ana B", [{ by: "<b>Eve</b>", said: "left a comment", quote: "<img src=x>", where: "Film", url: "https://x.test/v/1" }], "https://x.test/stop");
  expect(m.html).not.toContain("<img");
  expect(m.html).not.toContain("<b>Eve</b>");
  expect(m.subject).toBe("<b>Eve</b> left a comment (Film)");
});
