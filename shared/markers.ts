import { timecode, type Rate } from "./timecode";

export interface Marker {
  frame: number;
  endFrame: number | null;
  author: string;
  body: string;
  resolved: boolean;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const xml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

export function toEdl(markers: Marker[], title: string, rate: Rate): string {
  const drop = rate.den === 1001 && rate.num >= 30000;
  const hour = drop ? (rate.num === 60000 ? 215784 : 107892) : Math.round(rate.num / rate.den) * 3600;
  const lines = [`TITLE: ${oneLine(title)}`, `FCM: ${drop ? "DROP FRAME" : "NON-DROP FRAME"}`, ""];
  markers.forEach((m, i) => {
    const from = timecode(m.frame + hour, rate);
    const to = timecode(m.frame + hour + 1, rate);
    const length = m.endFrame ? Math.max(1, m.endFrame - m.frame) : 1;
    const note = oneLine(`${m.author}: ${m.body}`).replace(/\|/g, "/");
    lines.push(
      `${String(i + 1).padStart(3, "0")}  001      V     C        ${from} ${to} ${from} ${to}`,
      ` |C:${m.resolved ? "ResolveColorGreen" : "ResolveColorBlue"} |M:${note} |D:${length}`,
      "",
    );
  });
  return lines.join("\n");
}

export function toPremiereXml(markers: Marker[], title: string, rate: Rate, frames: number): string {
  const timebase = Math.round(rate.num / rate.den);
  const r = `<rate><timebase>${timebase}</timebase><ntsc>${rate.den === 1001 ? "TRUE" : "FALSE"}</ntsc></rate>`;
  const items = markers
    .map(
      (m) =>
        `    <marker><name>${xml(m.author)}</name><comment>${xml(m.body)}</comment><in>${m.frame}</in><out>${m.endFrame ?? -1}</out></marker>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence>
    <name>${xml(title)} notes</name>
    <duration>${frames}</duration>
    ${r}
    <media><video><track/></video><audio><track/></audio></media>
${items}
  </sequence>
</xmeml>
`;
}

export function toCsv(markers: Marker[], rate: Rate, pages = false): string {
  const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  return [
    pages ? "Page,Author,Status,Note" : "Timecode,Frame,Author,Status,Note",
    ...markers.map((m) =>
      [...(pages ? [m.frame + 1] : [timecode(m.frame, rate), m.frame]), cell(m.author), m.resolved ? "Resolved" : "Open", cell(m.body)].join(","),
    ),
  ].join("\r\n");
}
