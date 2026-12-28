# Cutroom

A place for video editors to review and work together, like Frame.io and flask.do. There is **no video editor** in it, and no live calls: teams already have Premiere, Resolve, Zoom and Discord.

## Rules
- Never add Claude or any AI as an author or co-author, anywhere.
- Commit, push or publish only when asked.
- Free to host: Cloudflare Workers, D1, R2 and Durable Objects. 10 ms of CPU a request, files under 25 MB, 9 GB of storage in all.
- Video, sound splitting and transcripts are worked out in the browser, never on the server.
- No comments in the code. What someone needs to know goes in `CONTRIBUTING.md` or `docs/`.
- Don't copy names, logos, artwork or wording from other products. Layout and behaviour are fair to learn from.

## Running it
- `npm run dev` to change it. `npx vite build`, then `npx vite preview --port 5173`, to use it.
- **Never build into `dist` while the preview is running.** It keeps serving a page whose files are gone. Test with `OUT_DIR=dist-test` on another port.
- Before finishing: `npx tsc --noEmit` and `npx vitest run`, then look at the real screens, enlarged.
- After changing `worker/schema.ts`: `npx drizzle-kit generate --name what_changed`, then `npx wrangler d1 migrations apply cutroom --local`. Copy `.wrangler/state/v3/d1` somewhere first.

## Design
- **Text:** 12 (small facts), 13 (secondary), 14 (everything), 16 (titles in panels and dialogs), 20 (page titles), then 28 and up for headlines. Nothing between, except 11 inside count badges. Weight 400 or 500, 600 only in tiny badges.
- **Corners:** 6 tags, 8 thumbnails, 10 rows and fields, 16 cards, 20 dialogs, round for pills. Curves inside curves run parallel.
- **Pills:** buttons and search fields only, plain half-round ends. Never a pill inside a box or another pill.
- **Where people write** (comments, chat, recorder): the `write` box, 14 corners, 6 inside, 8 corners on what is in it. Words on top; under them plain icons on the left, who sees it and send on the right. Send never moves.
- **A time in the video** is the `moment` tag everywhere: small, solid, bright, dark text, 6 corners. Tinted when the comment is resolved.
- **Lines:** none for decoration. Space and surface separate things. A line only where content scrolls under something fixed and it would be unreadable without.
- **Colour:** greys everywhere. Each person has their own colour in a project (Google's palette, `src/lib/marks.ts`), and the time, marker, line, pin and drawing of their comments share it through `--mark`. Yellow is unread and anything else waiting for someone. Red is the playhead, recording and deleting. Green is approved and online.
- **An icon in a menu** is the colour of the words beside it, red ones included.
- **One bright button** a screen. Everything else is flat until it's touched.
- **Dialogs, by what they're for:**
  - *Question* (380): title, one sentence, Cancel and the action. No close button.
  - *Name something* (380): title, one field, no label repeated above it.
  - *Form* (440 to 520): Cancel and the action. No close button.
  - *Something to look at or manage* (520): Done at the bottom, or a close button when there are no buttons. Never both.
  - *Deleting*: goes through `ask()`, and the word or name is typed first when it can't be undone on the spot. Title and button say the same thing. The red box above the field names what can't be undone, and is left out when it can be. The button is grey until the text matches, and errors keep the dialog open.
- **On or off is a switch.** One of a few is a segmented control. One of many is a dropdown.
- **Nothing moves while it's being used.** Fixed widths for numbers and anything that swaps.
- **Words:** plain sentences, sentence case, no slogans, no em dashes. Comment, resolve, internal, assigned, version, status, team, project.
- Check with panels at their narrowest, long names, one item and none, and on a phone.

## Who can see what
Team → projects → folders → videos → versions. A project is in one team or in none (personal). Everyone in the team can open its projects unless the project is limited to people added to it. All of that is decided in `worker/access.ts` and nowhere else.

## Things that bite
- **A saved time is in milliseconds, and frames rarely start on one.** Go to it with `clock.seekMs` and read its frame with `frameAtMs`, never by dividing. Dividing lands a frame early about a third of the time.
- **Static files can't be jumped into.** Cloudflare sends `public/` files whole, so a video there has to be loaded first (`src/sample/files.ts`), or the playhead moves and the picture doesn't.
- **Storage** goes through `files()` in `worker/files.ts`. Test both R2 and Backblaze after touching it.
- **Photos and PDFs** are versions with `pages`. A page is a frame at one a second, so comments, pins and link views work without knowing the difference. There is no video element, so check `pages` before using one.
- **drizzle-kit** leaves `ON DELETE` off added columns, and when it rebuilds a table it "copies" new columns that weren't there, which SQLite fills with their names. Read every migration before applying it.
- **Email and GIF search** switch on by themselves when their keys are set. Nothing in the app mentions them until then.
- **Passwords** are stretched in the browser (`src/lib/password.ts`) because the server only has 10 ms. The server gets 64 hex characters, never the password. Changing the rounds or the salt locks everyone out, and so does changing `BETTER_AUTH_SECRET`.
