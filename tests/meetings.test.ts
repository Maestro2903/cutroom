import { expect, it } from "vitest";
import { readMeeting } from "@shared/meetings";

it("knows the usual links", () => {
  for (const [text, name] of [["https://us02web.zoom.us/j/123?pwd=x", "Zoom"], ["meet.google.com/abc-defg-hij", "Google Meet"], ["https://discord.gg/abc", "Discord"], ["https://teams.microsoft.com/l/meetup-join/19%3a", "Microsoft Teams"], ["https://app.slack.com/huddle/T1/C1", "Slack huddle"]])
    expect(readMeeting(text!)?.service.name).toBe(name);
});
it("finds the link in a pasted invitation", () => expect(readMeeting("Join Zoom Meeting\nhttps://zoom.us/j/99 \nID: 99")?.url).toBe("https://zoom.us/j/99"));
it("refuses look-alikes and anything that isn't a web link", () => {
  for (const bad of ["https://zoom.us.evil.com/j/1", "https://evilzoom.us/j/1", "javascript:alert(1)//zoom.us/j/1", "http://zoom.us/j/1", "https://zoom.us@evil.com/j/1", "https://zoom.us:99/j/1", "https://zoom.us/", "https://meet.google.com/new", "hello", ""])
    expect(readMeeting(bad), bad).toBeNull();
});
