# Contributing

Bug reports, ideas and pull requests are all welcome. For anything big, open an issue first so we can talk about it.

## Set up

Follow the [quick start](docs/quickstart.md). Before you send a pull request:

```sh
npm run typecheck
npm test
```

The same checks run on GitHub.

## Where things are

| Where | What |
|---|---|
| `shared/` | Used by both sides: request shapes, time, reading and comparing timelines |
| `worker/index.ts` | The API |
| `worker/access.ts` | Who can see and do what. Only here |
| `worker/schema.ts` | The database |
| `worker/room.ts` | Live rooms |
| `worker/files.ts`, `worker/media.ts` | Storing files, and signed links |
| `src/pages/` | One file a page |
| `src/review/` | The review page: comments, drawing, recording, comparing |
| `src/timeline/` | The timeline: filmstrip, waveforms, zoom |
| `src/lib/clock.ts` | The frame clock. It's outside React, so playing a video doesn't redraw the page 60 times a second |
| `src/lib/convert.ts` | Getting videos ready |
| `src/split/`, `src/transcript/` | Sound splitting and transcripts, in web workers |
| `src/chat/` | Chat. Sends in order, and waits when you're offline |
| `src/ui/` | Buttons, dialogs, menus |
| `src/sample/` | The sample at `/sample`. Comments there stay in the tab |

## Be careful with

- **Going to a saved time.** Use `clock.seekMs` and `frameAtMs`, never divide. [Why](docs/concepts/time.md).
- **Changing something people see.** Go through `record()`. It saves the history and tells everyone who's watching.
- **New kinds of files.** Check them with `claim()`, and add the key to `unreferenced` in `worker/access.ts`, or the clean-up deletes the file.
- **`db.batch()` with joins.** On D1, columns with the same name overwrite each other. Use separate queries.
- **Big inserts.** D1 takes 100 values in one statement.
- **Videos in `public/`.** The static server can't jump into the middle of a file. Load them whole first, like `src/sample/files.ts` does.
- **Building while the preview runs.** Use `OUT_DIR=dist-test npx vite build` for a second copy.

## Style

- Plain words, short sentences, no slogans.
- Grey everywhere, so the picture is the only colourful thing. Each person has their own bright colour, from `src/lib/marks.ts`. Red is the playhead, recording and deleting.
- One bright button on a screen.
- Nothing moves while you're using it.
