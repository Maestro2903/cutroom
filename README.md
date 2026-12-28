<div align="center">

# Cutroom

**Video review for teams that edit together.**<br>
Comment on the exact frame, and see what changed between two cuts.

[![checks](https://github.com/Maestro2903/cutroom/actions/workflows/checks.yml/badge.svg)](https://github.com/Maestro2903/cutroom/actions/workflows/checks.yml)
[![Live site](https://img.shields.io/website?url=https%3A%2F%2Fcutroom.shreeshanthr2006.workers.dev&label=live%20site&up_message=online&down_message=offline)](https://cutroom.shreeshanthr2006.workers.dev)
[![Last commit](https://img.shields.io/github/last-commit/Maestro2903/cutroom)](https://github.com/Maestro2903/cutroom/commits/main)
[![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.19-5FA04E?logo=nodedotjs&logoColor=white)](docs/quickstart.md)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React%2019-20232A?logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS%204-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-F38020?logo=cloudflareworkers&logoColor=white)

[**Open it**](https://cutroom.shreeshanthr2006.workers.dev) · [**Try the sample**](https://cutroom.shreeshanthr2006.workers.dev/sample) · [Docs](docs/README.md) · [Architecture](docs/concepts/architecture.md) · [Report a bug](https://github.com/Maestro2903/cutroom/issues)

</div>

![A comment pinned to a sailing boat, with the timeline below](docs/images/review.webp)

## Why I built this

Editing with other people is messy. Someone sends `final_v3_REAL.mp4` in a chat, the feedback comes back as "around 1 minute something feels off", and nobody remembers what changed since the last version.

Developers already solved this. GitHub has versions, diffs, comments on the exact line and approvals. I wanted that for video.

Cutroom is not a video editor. You keep using Premiere or Resolve, and this is where everybody looks at the cut and talks about it.

## See what changed

Upload a new version with its timeline file, and Cutroom tells you which shots were added, removed, trimmed or moved. Comments follow their shots too. If the boat moves from 0:04 to 0:10, the comment about the boat moves with it.

![Two versions of a cut lined up shot by shot, with a list of what changed](docs/images/changes.webp)

You can try exactly this in the [sample](https://cutroom.shreeshanthr2006.workers.dev/sample). Comment and draw on it as much as you like, nothing gets sent anywhere.

## Features

| | |
|---|---|
| **Frame-exact comments** | Down to the millisecond, with drawings, pins, screenshots, voice and camera messages |
| **Version compare** | Shot by shot, from OTIO or Final Cut Pro 7 XML |
| **Live** | See who's online, follow their playhead, chat, mention, assign |
| **Client links** | No account needed. Password, end date, watermark and your own logo |
| **Link views** | Who opened it and how far they watched |
| **Photos and PDFs** | Reviewed the same way as videos, so storyboards live next to the cut |
| **Sound** | Separate tracks, or split a mix into voice, music and drums in the browser |
| **Back to your editor** | Export comments as markers for Resolve and Premiere, or as a spreadsheet |

| | |
|---|---|
| ![A project with folders, statuses and three files](docs/images/project.webp) | ![A PDF storyboard with two comments pinned on it](docs/images/storyboard.webp) |
| ![A list of who opened a link and how much they watched](docs/images/opened.webp) | <img src="docs/images/phone.webp" alt="The review page on a phone" width="240"> |

## Quick start

You need Node 22.19 or newer. Everything runs on your computer, no cloud account needed.

```sh
git clone https://github.com/Maestro2903/cutroom.git
cd cutroom
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

Open the address it prints and pick a demo account. The [quick start](docs/quickstart.md) walks you through your first review.

## How it works

It has to run for free, so there is no video server. Converting, splitting sound and writing transcripts all happen in your browser. The server only stores things and decides who can see them.

```mermaid
flowchart LR
  subgraph You["Your browser"]
    UI["React app"]
    Work["Convert, split sound,<br>transcribe, read PDFs"]
  end
  subgraph CF["Cloudflare"]
    API["Worker<br>API and access rules"]
    Room["Durable Object<br>one live room per project"]
    DB[("D1<br>everything except files")]
  end
  Files[("R2 or Backblaze B2<br>video and pictures")]
  UI -- "HTTPS" --> API
  UI <-- "WebSocket" --> Room
  Work -- "finished files, in parts" --> API
  API --> DB
  API --> Files
  API -- "something changed" --> Room
```

## Documentation

| | |
|---|---|
| [Quick start](docs/quickstart.md) | Running, and your first review |
| [Guides](docs/README.md#guides) | Reviewing, versions, sharing, teams |
| [Concepts](docs/README.md#concepts) | Architecture, time and frames, security, why I chose what I chose |
| [Reference](docs/README.md#reference) | API, data, settings, limits, shortcuts |
| [Self-hosting](docs/self-hosting.md) | Your own copy on Cloudflare's free plan |
| [Contributing](CONTRIBUTING.md) | Finding your way around the code |

## Where it is right now

- **Uploading on the live site is off** until file storage is connected there. Everything else works, and it all works when you run it locally.
- You can't reset a forgotten password yet. That needs email.
- Email and GIF search are built, but off until I add their keys.
- The review copy is 720p. It's for feedback, not for grading.
- Splitting sound needs WebGPU, so mostly recent Chrome and Edge.

## Credits

The sample film is cut from public domain and CC0 footage. [Who filmed what](docs/credits.md).
