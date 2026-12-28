# Time and frames

A comment has to land on the exact frame, for everyone, every time. That's harder than it sounds.

## The problem with seconds

A lot of video isn't really 24 frames a second. It's 23.976, which is 24000/1001 and doesn't divide nicely. If you store seconds, rounding adds up and comments drift.

## What I store instead

| Where | Unit |
|---|---|
| A position in a video | A whole frame number, plus the frame rate as a fraction |
| The timeline on screen | Ticks. There are 120,000 in a second, so frames and milliseconds both land on whole numbers |
| What people type and see | Milliseconds |

## The bug that taught me this

Comments are saved in milliseconds, and a frame rarely starts exactly on one. Frame 89 at 24 fps starts at 3708.33 ms. I saved 3708, and going back to it landed on frame 88.

So people drew on the picture, came back, and the drawing wasn't there. It was one frame away. That happened on about a third of all frames.

Now a saved time means "the frame that starts in this millisecond". A test checks 5,000 frames at ten frame rates.

**If you work on this code:** use `clock.seekMs` to go to a saved time and `frameAtMs` to read its frame. Never divide it yourself.

## Phones

Phones record with a frame rate that wanders. Cutroom converts those to a steady one, because "frame 89" has to mean the same picture for everybody.

## Pages are frames too

A PDF is treated like a video at one frame a second, where every page is a frame. That's why comments, pins, links and "how far did they get" work on storyboards.
