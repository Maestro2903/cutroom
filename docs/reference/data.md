# Data model

Everything except files lives in one SQLite database (D1). The tables are in [`worker/schema.ts`](../../worker/schema.ts).

| Group | Table | One row is |
|---|---|---|
| People | `user` | A person |
| | `session`, `account`, `verification` | Sign-in, managed by Better Auth |
| | `notices` | One notification |
| Teams | `teams` | A team |
| | `team_members` | Someone in a team, with a role |
| | `team_invites` | An invite link |
| Projects | `projects` | A project |
| | `members` | Someone added to one project |
| | `stars` | A star |
| | `folders`, `files` | A folder, or an extra file |
| | `hooks` | A Discord or Slack channel |
| | `events` | One line of history |
| Videos | `videos` | A video, with its status and due date |
| | `versions` | One cut of it |
| Review | `comments` | A comment or a reply |
| | `reactions` | A reaction to a comment |
| | `reviews` | One person's approval, or request for changes |
| Chat | `messages`, `message_reactions` | A message, or a reaction to it |
| | `chat_reads` | How far someone has read |
| Links | `shares` | A share link |
| | `share_videos` | A video on a link |
| | `link_views` | How far someone watched |
| Storage | `objects` | One stored file |
| | `logos` | A logo |
| Old | `edits`, `edit_saves` | From the video editor I removed |

The old tables stay so nobody's work disappears. Nothing reads them.

## Changing it

```sh
npx drizzle-kit generate --name what_changed
npm run db:local
```

**Read the SQL before you run it.** Drizzle leaves `ON DELETE` off added columns. When it rebuilds a table, it can also copy a new column's name in as if it were data.
