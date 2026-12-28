# Architecture

This is how Cutroom is put together and why each piece is where it is. If you only read one thing, read the first section.

## One rule that shaped everything

**It has to fit in Cloudflare's free plan.** That means:

| Limit | What it forced |
|---|---|
| 10 ms of CPU per request | No video work on the server. Not even normal password hashing |
| 50 database queries per request | Lists are built with a few bigger queries, never one per item |
| 10 GB of free file storage | The app stops itself at 9 GB in total and 1 GB a person |
| 25 MB per static file | The sound model is split into pieces |

So the browser does the heavy work, and the server stays small: it keeps things and decides who can see them.

## The pieces

```mermaid
flowchart TB
  subgraph Browser
    App["React app<br>src/"]
    Clock["Frame clock<br>outside React"]
    Workers["Web workers<br>Demucs, Whisper"]
    Codecs["WebCodecs<br>through Mediabunny"]
  end
  subgraph Cloudflare
    W["Worker: API, sign-in, signed links<br>worker/index.ts"]
    A["Access rules<br>worker/access.ts"]
    DO["Room: one per project, one per person<br>worker/room.ts"]
    D1[("D1")]
    R2[("R2 or Backblaze B2")]
    Cron["Every 15 minutes:<br>clean up, reminders, email"]
  end
  App --> W
  App <--> DO
  App --- Clock
  App --- Workers
  App --- Codecs
  W --> A --> D1
  W --> R2
  W --> DO
  Cron --> D1
  Cron --> R2
```

- **Shared code** (`shared/`) is used on both sides: request shapes, timecode, reading timelines, comparing them. It never touches the browser or the server directly, so it's easy to test.
- **Static files** are served by Cloudflare without waking the Worker, so they cost nothing.

## What happens when you upload a video

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Worker
  participant D as D1
  participant R as R2
  B->>B: Convert to 720p, make poster,<br>filmstrip and waveform
  B->>W: I want to upload 42 MB
  W->>D: Reserve the space, if there is room
  W->>R: Start the upload
  W-->>B: A key that can't be guessed
  loop 8 MB parts, three at a time
    B->>W: Part
    W->>R: Pass it straight through
  end
  B->>W: Finished
  W->>D: Mark the file ready
  B->>W: Make a version from these files
  W->>D: Check every file belongs to this project, save it
```

Two details I care about here:

- Reserving space and checking the limit is **one SQL statement**. If ten uploads start together, they can't all squeeze past the limit.
- If a video is already small and steady enough, it's repackaged without converting again. That takes seconds.

Phones record with a frame rate that wanders. Those get converted to a steady one, because "frame 89" has to mean the same picture for everybody.

## Watching

As the video plays, the review page works out which comment the playhead is on. That lights up its row, its marker and its drawing. The page only redraws when that comment changes, not on every frame.

Files are never public. The Worker signs a link with a secret and an expiry time. When the player asks for the next piece of video, the Worker only checks the signature. No database, so scrubbing around stays quick.

## Live rooms

Every project has a room, a Durable Object that holds the open WebSockets. It passes along cursors, playheads, drawings in progress and chat.

```mermaid
sequenceDiagram
  participant M as Mara
  participant W as Worker
  participant D as D1
  participant R as Room
  participant T as Tomas
  M->>W: New comment
  W->>D: Save it, and add it to the history
  W-->>M: Done
  W->>R: Something changed on this video
  R-->>T: Look again
  T->>W: Load the video
```

**The room is never the source of truth.** The database is. The room only says "look again". So if a connection drops or a room restarts, nothing is lost. Your browser just loads the latest when it's back.

Rooms hibernate. A tab somebody left open overnight costs nothing.

The Worker decides who you are *before* the socket opens and tells the room. The browser never gets to say who it is.

## Who can see what

```mermaid
flowchart LR
  Team --> Project --> Folder --> Video --> Version
  Project -. share link .-> Client
```

| Role | Can |
|---|---|
| Owner | Everything, including deleting and access |
| Editor | Upload, organise, share, comment |
| Reviewer | Comment, chat, approve |
| Client with a link | Watch, and comment if the link allows it |

You can be on a project more than one way (in the team, and also added by name). The strongest one counts. All of this is decided in one file, `worker/access.ts`, and nowhere else.

If you ask for something that isn't yours, you get the same answer as if it didn't exist. That way nobody can go fishing for private projects.

## Comparing two versions

Premiere and Resolve can both export the timeline as a file. Cutroom reads OTIO and Final Cut Pro 7 XML, and turns both into the same simple shape.

Then it matches clips **by the footage they use**, not by where they sit. That's the whole trick. A shot that moved is still the same shot, so it shows as "moved" and not as "one deleted, one added".

The same matching gives a map from old frames to new frames. That's how comments follow their shots.

## The data

These are the tables that matter most. The full list is in the [data model](../reference/data.md).

```mermaid
erDiagram
  TEAM ||--o{ PROJECT : has
  USER ||--o{ PROJECT : owns
  PROJECT ||--o{ VIDEO : has
  PROJECT ||--o{ EVENT : "history"
  PROJECT ||--o{ MESSAGE : chat
  VIDEO ||--o{ VERSION : has
  VIDEO ||--o{ COMMENT : has
  COMMENT ||--o{ COMMENT : replies
  VERSION ||--o{ REVIEW : "approved or not"
  VIDEO }o--o{ SHARE : "in a link"
  SHARE ||--o{ LINK_VIEW : "who watched"
```

There's also `objects`, with one row for every stored file. Limits are counted from it, and it's how files that nothing uses any more get found and removed.

## Things that run by themselves

Every 15 minutes the Worker:

1. Removes what was deleted more than 30 days ago
2. Clears files nothing points at
3. Reminds people about videos due within a day
4. Sends one email with everything somebody missed (when email is set up)

Each job is on its own. One failing doesn't stop the others.

## Read next

- [Time and frames](time.md)
- [Security](security.md)
- [Decisions](decisions.md)
