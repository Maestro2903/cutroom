# Security

## Passwords

Checking a password properly is slow on purpose, and the free plan gives me 10 ms per request. So the work is split:

1. Your browser runs 600,000 rounds of PBKDF2 and sends the result.
2. The server hashes that again, with a random salt and a secret that isn't in the database.

Your real password never leaves your computer. Someone who steals the database still has to do those 600,000 rounds for every guess, and needs the secret too. After about ten tries in a minute, you have to wait.

**The trade-off:** the "at least 8 characters" rule is only checked in the browser, because the server never sees the real password.

## Who can open what

All of it is decided in one file, `worker/access.ts`. If you ask for something that isn't yours, you get the same answer as if it didn't exist, so nobody can go looking for private projects.

## Files

Files are never public. The server signs a link that works for a few hours, and checks the signature every time a piece of the video is asked for. When you upload, the server makes up the file's name, and checks that a file belongs to your project before using it.

## Live rooms

The server decides who you are before the connection opens, and tells the room. Your browser never gets to say who it is.

## Webhooks

A Discord or Slack address is never shown again after you save it, because anybody who has it can post.

## Found a problem?

[Open an issue](https://github.com/Maestro2903/cutroom/issues) that says you found something, without the details, and I'll get in touch.
