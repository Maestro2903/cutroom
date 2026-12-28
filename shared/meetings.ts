export const SERVICES = [
  { id: "zoom", name: "Zoom", hosts: ["zoom.us", "zoom.com"], start: "https://zoom.us/start/videomeeting", hint: "zoom.us/j/" },
  { id: "meet", name: "Google Meet", hosts: ["meet.google.com"], start: "https://meet.google.com/new", hint: "meet.google.com/" },
  { id: "discord", name: "Discord", hosts: ["discord.gg", "discord.com"], start: "https://discord.com/channels/@me", hint: "discord.gg/" },
  { id: "teams", name: "Microsoft Teams", hosts: ["teams.microsoft.com", "teams.live.com", "teams.cloud.microsoft"], start: "https://teams.microsoft.com/l/meeting/new", hint: "teams.microsoft.com/" },
  { id: "slack", name: "Slack huddle", hosts: ["slack.com"], start: "https://app.slack.com/client", hint: "app.slack.com/huddle/" },
  { id: "webex", name: "Webex", hosts: ["webex.com"], start: null, hint: "" },
  { id: "whatsapp", name: "WhatsApp", hosts: ["call.whatsapp.com"], start: null, hint: "" },
  { id: "facetime", name: "FaceTime", hosts: ["facetime.apple.com"], start: null, hint: "" },
  { id: "whereby", name: "Whereby", hosts: ["whereby.com"], start: null, hint: "" },
  { id: "jitsi", name: "Jitsi", hosts: ["meet.jit.si"], start: null, hint: "" },
] as const;
export type Service = (typeof SERVICES)[number];

export function readMeeting(text: string): { url: string; service: Service } | null {
  for (const piece of text.trim().split(/[\s<>"]+/)) {
    let url: URL;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(piece) ? piece : `https://${piece}`);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.username || url.port || url.href.length > 1000) continue;
    const service = SERVICES.find((s) => s.hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)));
    if (!service || url.pathname.length < 2 || service.start === url.href) continue;
    return { url: url.href, service };
  }
  return null;
}
