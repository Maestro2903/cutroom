import { describe, expect, it } from "vitest";
import { frameAtPlayhead, frameAtPresented, seekTime, timecode, toRate, delta } from "../shared/timecode";
import { parseTimeline, TimelineError } from "../shared/parse";
import { diffTimelines, frameMapper, type Timeline } from "../shared/timeline";
import { toCsv, toEdl, toPremiereXml } from "../shared/markers";

const r2997 = { num: 30000, den: 1001 };
const r24 = { num: 24, den: 1 };

describe("timecode", () => {
  it("skips the dropped numbers at 29.97", () => {
    expect(timecode(1799, r2997)).toBe("00:00:59;29");
    expect(timecode(1800, r2997)).toBe("00:01:00;02");
    expect(timecode(17981, r2997)).toBe("00:09:59;29");
    expect(timecode(17982, r2997)).toBe("00:10:00;00");
    expect(timecode(107892, r2997)).toBe("01:00:00;00");
  });
  it("never repeats or produces an illegal drop-frame label", () => {
    for (const r of [r2997, { num: 60000, den: 1001 }]) {
      let last = "";
      for (let f = 0; f < 80000; f++) {
        const tc = timecode(f, r);
        expect(tc > last).toBe(true);
        if (/:[0-9][1-9]:00;0[01]$/.test(tc)) throw new Error(`illegal ${tc}`);
        last = tc;
      }
    }
  });
  it("seeks land on the same frame however it is read back", () => {
    for (const v of [23.976, 24, 25, 29.97, 50, 59.94]) {
      const r = toRate(v);
      for (let f = 0; f < 200000; f += 37) {
        expect(frameAtPresented(seekTime(f, r), r)).toBe(f);
        expect(frameAtPlayhead(seekTime(f, r), r)).toBe(f);
        expect(frameAtPlayhead((f * r.den) / r.num, r)).toBe(f);
      }
    }
  });
  it("snaps measured rates", () => {
    expect(toRate(23.98)).toEqual({ num: 24000, den: 1001 });
    expect(toRate(24.0)).toEqual(r24);
    expect(toRate(12.5)).toEqual({ num: 12500, den: 1000 });
  });
  it("formats deltas", () => {
    expect(delta(-6, r24)).toBe("−6f");
    expect(delta(36, r24)).toBe("+1.5s");
  });
});

type C = [media: string, inn: number, out: number, start?: number];
const tl = (main: C[], over: C[] = [], audio: C[] = []): Timeline => {
  const lay = (cs: C[], p: string) => {
    let t = 0;
    return cs.map(([media, i, o, s], n) => {
      const start = s ?? t;
      t = start + (o - i);
      return { id: `${p}-${n}`, name: media, media, start, end: t, in: i, out: o, speed: 1, enabled: true };
    });
  };
  const tracks = [{ kind: "video" as const, index: 1, clips: lay(main, "v1") }];
  if (over.length) tracks.push({ kind: "video", index: 2, clips: lay(over, "v2") });
  const all: Timeline["tracks"] = audio.length ? [...tracks, { kind: "audio", index: 1, clips: lay(audio, "a1") }] : tracks;
  return { name: "t", rate: r24, duration: Math.max(...all.flatMap((x) => x.clips.map((c) => c.end))), tracks: all };
};
const kinds = (a: Timeline, b: Timeline) => diffTimelines(a, b).changes.map((c) => `${c.type}:${(c.after ?? c.before)!.media}`);

describe("diff", () => {
  const v1 = tl([["a", 0, 100], ["b", 0, 100], ["c", 0, 100]]);
  it("is empty for the same cut", () => expect(diffTimelines(v1, v1).changes).toEqual([]));
  it("reports only the insert when a shot goes in at the start", () => {
    const v2 = tl([["x", 0, 50], ["a", 0, 100], ["b", 0, 100], ["c", 0, 100]]);
    expect(kinds(v1, v2)).toEqual(["added:x"]);
    expect(diffTimelines(v1, v2).durationDelta).toBe(50);
  });
  it("reports a trim with its edges, and nothing downstream", () => {
    const d = diffTimelines(v1, tl([["a", 0, 100], ["b", 10, 80], ["c", 0, 100]]));
    expect(d.changes).toHaveLength(1);
    expect(d.changes[0]).toMatchObject({ type: "trimmed", head: -10, tail: -20 });
    expect(d.unchanged).toBe(2);
  });
  it("names one clip when one clip is moved", () => {
    expect(kinds(v1, tl([["c", 0, 100], ["a", 0, 100], ["b", 0, 100]]))).toEqual(["moved:c"]);
  });
  it("keeps repeated shots from the same source apart", () => {
    const a = tl([["cam", 0, 50], ["cam", 200, 260], ["cam", 500, 600]]);
    expect(kinds(a, tl([["cam", 0, 50], ["cam", 500, 600]]))).toEqual(["removed:cam"]);
  });
  it("ignores overlays and audio that just ripple, flags ones that slide", () => {
    const a = tl([["a", 0, 100], ["b", 0, 100]], [["logo", 0, 20, 120]], [["a", 0, 100], ["b", 0, 100]]);
    const rippled = tl([["a", 0, 80], ["b", 0, 100]], [["logo", 0, 20, 100]], [["a", 0, 80], ["b", 0, 100]]);
    expect(kinds(a, rippled)).toEqual(["trimmed:a", "trimmed:a"]);
    const slid = tl([["a", 0, 100], ["b", 0, 100]], [["logo", 0, 20, 140]], [["a", 0, 100], ["b", 0, 100]]);
    expect(kinds(a, slid)).toEqual(["moved:logo"]);
  });
  it("carries a note to where its picture went, or says it was cut", () => {
    const map = frameMapper(v1, tl([["x", 0, 50], ["a", 0, 100], ["b", 10, 80], ["c", 0, 100]]));
    expect(map(20)).toEqual({ frame: 70, status: "kept" });
    expect(map(150)).toEqual({ frame: 190, status: "kept" });
    expect(map(195)).toEqual({ frame: null, status: "cut" });
    expect(map(210)).toEqual({ frame: 230, status: "kept" });
  });
});

const time = (value: number, rate = 24) => ({ OTIO_SCHEMA: "RationalTime.1", value, rate });
const range = (s: number, d: number, rate = 24) => ({ OTIO_SCHEMA: "TimeRange.1", start_time: time(s, rate), duration: time(d, rate) });

describe("parsers", () => {
  it("reads OTIO with gaps, transitions, warps and both clip schemas", () => {
    const t = parseTimeline(JSON.stringify({
      OTIO_SCHEMA: "Timeline.1", name: "Cut", global_start_time: null,
      tracks: { OTIO_SCHEMA: "Stack.1", children: [
        { OTIO_SCHEMA: "Track.1", kind: "Video", children: [
          { OTIO_SCHEMA: "Clip.2", name: "One", source_range: range(10, 48), active_media_reference_key: "DEFAULT_MEDIA",
            media_references: { DEFAULT_MEDIA: { OTIO_SCHEMA: "ExternalReference.1", target_url: "file:///x/My%20Shot.mov" } } },
          { OTIO_SCHEMA: "Transition.1" },
          { OTIO_SCHEMA: "Gap.1", source_range: range(0, 12) },
          { OTIO_SCHEMA: "Clip.1", name: "Two", source_range: range(0, 24), effects: [{ OTIO_SCHEMA: "LinearTimeWarp.1", time_scalar: 2 }] },
        ] },
        { OTIO_SCHEMA: "Track.1", kind: "Audio", children: [{ OTIO_SCHEMA: "Clip.1", name: "Mus", source_range: range(0, 96000, 48000) }] },
      ] },
    }));
    expect(t.rate).toEqual(r24);
    expect(t.tracks[0]!.clips[0]).toMatchObject({ media: "My Shot.mov", start: 0, end: 48, in: 10, out: 58 });
    expect(t.tracks[0]!.clips[1]).toMatchObject({ start: 60, end: 84, speed: 2, in: 0, out: 48 });
    expect(t.tracks[1]!.clips[0]).toMatchObject({ start: 0, end: 48 });
  });
  it("reads Premiere XML: file ids, transition edges, duplicate stereo tracks", () => {
    const audio = `<track><clipitem><name>A</name><start>0</start><end>50</end><in>5</in><out>55</out><file id="f1"/></clipitem></track>`;
    const t = parseTimeline(`<?xml version="1.0"?><!DOCTYPE xmeml><xmeml version="4"><project><children><sequence><name>S</name>
      <rate><timebase>24</timebase><ntsc>TRUE</ntsc></rate><media><video><track>
      <clipitem><name>A</name><start>0</start><end>-1</end><in>5</in><out>55</out><file id="f1"><name>a.mov</name><pathurl>file://localhost/v/a.mov</pathurl></file></clipitem>
      <clipitem><name>B</name><start>-1</start><end>90</end><in>0</in><out>40</out><file id="f1"/></clipitem></track></video>
      <audio>${audio}${audio}</audio></media></sequence></children></project></xmeml>`);
    expect(t.rate).toEqual({ num: 24000, den: 1001 });
    expect(t.tracks).toHaveLength(2);
    expect(t.tracks[0]!.clips.map((c) => [c.media, c.start, c.end])).toEqual([["a.mov", 0, 50], ["a.mov", 50, 90]]);
  });
  it("explains files it can't use", () => {
    expect(() => parseTimeline("hello")).toThrow(TimelineError);
    expect(() => parseTimeline("<fcpxml version='1'/>")).toThrow(/Final Cut Pro X/);
    expect(() => parseTimeline("{}")).toThrow(TimelineError);
  });
});

describe("marker export", () => {
  const m = [{ frame: 48, endFrame: null, author: "Ana", body: "Too <dark> | fix\nplease", resolved: false }];
  it("offsets EDL to hour one and protects the field separator", () => {
    const edl = toEdl(m, "Cut", r24);
    expect(edl).toContain("01:00:02:00 01:00:02:01");
    expect(edl).toContain("|M:Ana: Too <dark> / fix please |D:1");
    expect(toEdl([{ ...m[0]!, frame: 0 }], "Cut", r2997)).toContain("01:00:00;00");
  });
  it("escapes XML and spreadsheet formulas", () => {
    expect(toPremiereXml(m, "A&B", r24, 100)).toContain("Too &lt;dark&gt;");
    expect(toCsv([{ ...m[0]!, body: "=1+1" }], r24)).toContain(`"'=1+1"`);
  });
});
