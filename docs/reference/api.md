# API

The app talks to this API, and so can you. It isn't versioned, so it can change.

## Basics

- **Address:** `https://YOUR-ADDRESS/api`
- **Format:** JSON in, JSON out
- **Signing in:** a session cookie from Better Auth. From a script, send an `Origin` header that matches the address
- **With a share link:** send `x-share-token`, and `x-share-password` if the link has one

Errors have a status and a sentence you can show to people:

```json
{ "error": "That video isn't on this link." }
```

| Status | Meaning |
|---|---|
| 400 | Something in the request is wrong |
| 401 | Sign in first, or the link needs a password |
| 403 | You can see it, but you can't do this |
| 404 | It doesn't exist, or it isn't yours |
| 409 | It clashes with something that's already there |
| 413 | The file is too big |
| 429 | Too many requests, wait a minute |
| 507 | Storage is full, or not set up |

## You

| | |
|---|---|
| `POST /auth/sign-up/email` | Make an account |
| `POST /auth/sign-in/email` | Sign in |
| `GET /me` | Who you are |
| `PATCH /me` | Change your name, handle or bio |
| `PUT /me/logo` | Your logo on personal projects |
| `DELETE /me` | Delete your account |
| `GET /notices` | Your notifications |
| `POST /notices/read` | Mark them read |
| `GET /people` | People you already work with |
| `GET /users/:handle` | Someone's public profile |

The password you send isn't the real password. It's the 64 characters your browser works out from it. See [Security](../concepts/security.md).

## Teams

| | |
|---|---|
| `GET /teams` | Your teams |
| `POST /teams` | Make one |
| `GET /teams/:id` | One team and its people |
| `PATCH /teams/:id` | Rename it |
| `DELETE /teams/:id` | Delete it |
| `PUT /teams/:id/logo` | Its logo |
| `POST /teams/:id/members` | Add someone, or change their role |
| `DELETE /teams/:id/members/:userId` | Remove someone |
| `POST /teams/:id/invite` | Get an invite link |
| `GET /join/:token` | Look at an invite |
| `POST /join/:token` | Accept it |

## Projects

| | |
|---|---|
| `GET /projects` | Your projects |
| `POST /projects` | Make one |
| `GET /projects/:id` | Everything in it |
| `PATCH /projects/:id` | Change its name or settings |
| `DELETE /projects/:id` | Delete it |
| `POST /projects/:id/fork` | Copy it into your account |
| `PUT` `DELETE /projects/:id/star` | Star it, or take the star back |
| `POST /projects/:id/members` | Add someone |
| `DELETE /projects/:id/members/:userId` | Remove someone |
| `PUT /projects/:id/meeting` | Set the meeting link |
| `POST /projects/:id/meeting/invite` | Tell everyone to join |
| `GET` `POST /projects/:id/hooks` | Discord and Slack channels |
| `DELETE /projects/:id/hooks/:hook` | Disconnect one |
| `GET /projects/:id/history` | What happened |
| `GET /projects/:id/trash` | Recently deleted |
| `GET /find` | Names of everything you can open, for search |
| `GET /explore` | Public projects |

## Folders and files

| | |
|---|---|
| `POST /projects/:id/folders` | Make a folder |
| `PATCH /folders/:id` | Rename or move it |
| `DELETE /folders/:id` | Remove it. What was inside moves up |
| `POST /projects/:id/files` | Add an uploaded file |
| `DELETE /files/:id` | Remove one |

## Uploads

A file goes up in parts of 8 MB.

| | |
|---|---|
| `POST /uploads` | Ask for space. Returns a `key` and `partSize` |
| `PUT /uploads/part/:n?key=` | Send one part. Returns its `partNumber` and `etag` |
| `POST /uploads/complete?key=` | Finish, with the list of parts |
| `DELETE /uploads?key=` | Give up and free the space |

The `key` can't be guessed, so having it is the permission to finish that upload.

## Videos and versions

| | |
|---|---|
| `POST /projects/:id/videos` | Make a video from uploaded files |
| `GET /videos/:id` | The video, its versions and comments |
| `PATCH /videos/:id` | Title, status, folder or due date |
| `DELETE /videos/:id` | Move to recently deleted |
| `POST /videos/:id/restore` | Bring it back |
| `DELETE /videos/:id/forever` | Delete it for good |
| `POST /projects/:id/bulk` | Do one thing to several videos |
| `POST /videos/:id/versions` | Add a version |
| `POST /videos/:id/stack` | Put another video on top as its newest versions |
| `POST /versions/:id/split` | Turn a version into its own video |
| `POST /versions/:id/restore` | Put an old version back on top |
| `PUT /versions/:id/timeline` | Its timeline file |
| `PUT /versions/:id/stems` | Its sound tracks |
| `GET` `PUT /versions/:id/transcript` | Its transcript |
| `PUT /versions/:id/review` | Approve, ask for changes, or take it back |
| `GET /videos/:id/history` | What happened to it |

## Comments and chat

| | |
|---|---|
| `POST /videos/:id/comments` | Add a comment or a reply |
| `PATCH /comments/:id` | Edit, resolve, assign, or make internal |
| `DELETE /comments/:id` | Delete it |
| `POST /comments/:id/restore` | Undo that |
| `PUT /comments/:id/reactions` | React |
| `GET` `POST /projects/:id/chat` | Read or send messages |
| `PATCH` `DELETE /chat/:id` | Edit or delete one |
| `PUT /chat/:id/reactions` | React |
| `PUT /projects/:id/chat/read` | Mark as read |

## Share links

| | |
|---|---|
| `POST /projects/:id/shares` | Make a link |
| `DELETE /shares/:token` | Turn it off |
| `GET /shares/:token/views` | Who opened it |
| `GET /share` | The video on a link |
| `GET /share/list` | All videos on a link |
| `POST /share/seen` | How far someone has watched |

## Live updates

Open a WebSocket at `/api/live/:where/:id`. The messages are in [`shared/live.ts`](../../shared/live.ts), and [Architecture](../concepts/architecture.md#live-rooms) explains the idea.
