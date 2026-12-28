import { expect, it } from "vitest";
import { lines, toSrt } from "@/transcript/lines";

const words: [string, number, number][] = [["Hold", 0, 0.3], ["the", 0.3, 0.4], ["wide.", 0.4, 0.9], ["Then", 2.5, 2.7], ["cut", 2.7, 3.0625]];
it("breaks lines at pauses and keeps every word once", () => {
  const l = lines(words);
  expect(l.map((x) => x.text)).toEqual(["Hold the wide.", "Then cut"]);
  expect(l.flatMap((x) => words.slice(x.from, x.to))).toEqual(words);
});
it("writes subtitles", () => expect(toSrt(words)).toBe("1\n00:00:00,000 --> 00:00:00,900\nHold the wide.\n\n2\n00:00:02,500 --> 00:00:03,063\nThen cut\n"));
