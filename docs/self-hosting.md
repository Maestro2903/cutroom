# Putting it online

You need a Cloudflare account. The free plan is enough. For files you need either R2, which asks for a card, or Backblaze B2, which doesn't.

## Steps

```sh
npx wrangler login
npx wrangler d1 create cutroom                 # copy the id into database_id in wrangler.jsonc
npx wrangler r2 bucket create cutroom-media
npm run db:remote                              # makes the tables
npm run deploy                                 # prints your address
npx wrangler secret put BETTER_AUTH_SECRET     # paste the output of: openssl rand -hex 32
```

That's it. People can sign up with an email and password.

Leave `preview_database_id` as it is. Your local data is filed under it.

Don't change `BETTER_AUTH_SECRET` later. Passwords are hashed with it, so everybody would be locked out.

### No card for R2?

R2 needs a card or PayPal, even for the free part. Backblaze B2 gives you 10 GB without one, and downloads through Cloudflare are free.

1. Make a **private** bucket. In its lifecycle settings choose **Keep only the last version of the file**, or deleted files keep taking up space.
2. Under **Application Keys**, add a new key for **only that bucket**, with read and write access. The master key doesn't work here.
3. In Cloudflare, open the Worker, then **Settings**, then **Variables and Secrets**, and add these as secrets:

| Name | Value |
|---|---|
| `B2_ENDPOINT` | The bucket's endpoint, like `s3.us-west-004.backblazeb2.com` |
| `B2_BUCKET` | The bucket's name |
| `B2_KEY_ID` | keyID |
| `B2_KEY` | applicationKey |

4. Deploy with `node scripts/deploy-without-r2.mjs`.

If you turn on R2 later, use `npm run deploy`. New files go to R2, and the old ones are still found in Backblaze.

## Optional

**Google sign-in.** Make an OAuth client in Google Cloud, with `https://YOUR-ADDRESS/api/auth/callback/google` as the redirect address. Then:

```sh
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

**Email.** Through [Resend](https://resend.com). Set `EMAIL_KEY`, `EMAIL_FROM` and `SITE_URL`.

**GIF search.** Through [KLIPY](https://docs.klipy.com). Set `KLIPY_KEY`.

These stay hidden in the app until their keys are there.

## Staying free

`TOTAL_BYTES` and `USER_BYTES` in `wrangler.jsonc` set how much can be stored. The total is 9 GB, below the 10 GB R2 gives you for free.
