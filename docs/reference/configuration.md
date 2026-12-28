# Settings

## Secrets

On your computer they go in `.dev.vars`. Online, use `npx wrangler secret put NAME`.

| Name | Needed | What it does |
|---|:-:|---|
| `BETTER_AUTH_SECRET` | Yes | Signs sessions and file links, and protects passwords. **If you change it, nobody can sign in with their password** |
| `B2_ENDPOINT` `B2_BUCKET` `B2_KEY_ID` `B2_KEY` | Without R2 | Keeps files in Backblaze B2 |
| `GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET` | No | Adds "Continue with Google" |
| `EMAIL_KEY` `EMAIL_FROM` `SITE_URL` | No | Emails people what they missed. All three are needed |
| `KLIPY_KEY` | No | GIF search |
| `DEV_LOGIN` | No | `1` adds demo accounts. Only works on localhost |

Things that aren't set up don't show in the app.

## `wrangler.jsonc`

| Setting | Default | What it does |
|---|---|---|
| `TOTAL_BYTES` | 9 GB | Uploads stop here for the whole site |
| `USER_BYTES` | 1 GB | And here for one person |
| `WRITE_LIMIT` | 60 a minute | Changes one person can make |
| `AUTH_LIMIT` | 10 a minute | Sign-in tries |
| `crons` | Every 15 minutes | Clean-up, reminders and email |
| `run_worker_first` | | Paths the server answers. Everything else is a free static file |
| `preview_database_id` | | Your local data is filed under this. Change it and your local projects seem to disappear |
