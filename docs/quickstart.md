# Quick start

From nothing to your first review in about five minutes.

**You need:** Node 22.19 or newer, and a recent Chrome, Edge, Safari or Firefox.

## 1. Get it running

```sh
git clone https://github.com/Maestro2903/cutroom.git
cd cutroom
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

`db:local` makes a database on your computer. Nothing here touches the cloud.

## 2. Sign in

Open the address it prints. On the sign-in page, press **Use the demo editor**. Demo accounts only exist on localhost.

## 3. Upload a video

No video at hand? Press **Add a sample project** instead. You get a short film in two versions, with sound tracks and comments, and can skip to step 5.

1. Press **New project** and give it a name.
2. Drop a video on the page.

It's converted on your computer first, so keep the tab open until it's done.

## 4. Leave a comment

1. Open the video and pause somewhere.
2. Press `D`, draw a circle on the picture, and type what you mean.
3. Press **Enter**.

Click the marker on the timeline and you're back on that exact frame, with your drawing.

## 5. Try it as two people

Open a private window, sign in with **Use the demo reviewer**, and add them to the project from the first window. You'll see each other's cursors.

## Next

- [Upload a second version and see what changed](guides/versions.md)
- [Send it to a client](guides/sharing.md)
- [Put it online](self-hosting.md)

## If something goes wrong

| You see | Do this |
|---|---|
| `Wrangler requires at least Node.js v22.19.0` | Update Node, then run `npm run db:local` again |
| Error 500 when signing in | The database isn't there yet. Run `npm run db:local` |
| "Audio splitting isn't set up on this site" | Run `npm run models` once (about 150 MB) |
