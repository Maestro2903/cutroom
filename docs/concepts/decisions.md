# Decisions

What I chose, what I gave up for it, and a few things I got wrong first.

## Do the video work in the browser

A video server is the expensive part of every product like this. Browsers can encode video now (WebCodecs), so I used that.

**What it costs:** a long video takes a while, and you have to keep the tab open. Some formats can't be read. For review copies I'm okay with that.

## No video editor

I actually built one: tracks, effects, keyframes, stickers. Then I removed all of it.

Editors already have Premiere and Resolve, and mine was never going to be better. It made the app confusing, because people couldn't tell what it was for. Taking it out was the best decision in this project.

Same with video calls. Teams already use Zoom and Discord, so a project just keeps a meeting link.

## Count frames, not seconds

Seconds drift. Frames don't. This one has a page of its own: [Time and frames](time.md).

## Match shots by footage, not position

My first idea was to compare timelines like text. That falls apart as soon as you move one shot, because everything after it looks different. Matching by source file and source range fixed it.

## The database is the truth, the room is a doorbell

Real-time apps get complicated when the live part also stores things. Mine doesn't. The room says "something changed", and you load it from the database. It's a little slower than pushing the data, but there's only one place that can be right.

Chat is the exception. Messages come through the room straight away, because waiting feels bad there. They're still saved first.

## Stretch passwords in the browser

Explained in [security](security.md). The trade-off is that the "at least 8 characters" rule is only checked in the browser, since the server never sees the real password.

## Two places for files

I wanted R2, but Cloudflare asks for a card even for the free part. So the storage code (`worker/files.ts`) only uses a handful of actions, and both R2 and Backblaze B2 can do them. The rest of the app doesn't know which one it's talking to.

## Type it before you delete it

Deleting a project makes you type its name, like Vercel does. Videos go to "Recently deleted" for 30 days first. Comments and chat messages just get an Undo, because asking every time would be annoying.

## Pages are frames

When I added photos and PDFs, I didn't build a second review screen. A PDF is treated like a video at one frame a second, where every page is a frame. Comments, pins, drawings, share links and "how far did they get" all worked with very little extra code.

## A few design rules

- Grey everywhere, so the picture is the only colourful thing on the page
- Every comment has its own bright colour, and everything that belongs to it uses the same one
- Red is only the playhead, recording and deleting
- One bright button per screen
- Nothing moves while you're using it

The full list is in [CLAUDE.md](../../CLAUDE.md).
