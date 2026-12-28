CREATE TABLE `hooks` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`url` text NOT NULL,
	`broken` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hooks_project` ON `hooks` (`project_id`);--> statement-breakpoint
CREATE TABLE `link_views` (
	`token` text NOT NULL,
	`video_id` text NOT NULL,
	`viewer` text NOT NULL,
	`name` text,
	`reached` integer DEFAULT 0 NOT NULL,
	`seconds` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`token`, `video_id`, `viewer`),
	FOREIGN KEY (`token`) REFERENCES `shares`(`token`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `logos` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`project_id` text,
	`team_id` text,
	`video_id` text,
	`comment_id` text,
	`actor_name` text NOT NULL,
	`actor_image` text,
	`body` text DEFAULT '' NOT NULL,
	`read_at` integer,
	`emailed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_notices`("id", "user_id", "kind", "project_id", "video_id", "comment_id", "actor_name", "actor_image", "body", "read_at", "created_at") SELECT "id", "user_id", "kind", "project_id", "video_id", "comment_id", "actor_name", "actor_image", "body", "read_at", "created_at" FROM `notices`;--> statement-breakpoint
DROP TABLE `notices`;--> statement-breakpoint
ALTER TABLE `__new_notices` RENAME TO `notices`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `notices_user` ON `notices` (`user_id`,`id`);--> statement-breakpoint
ALTER TABLE `comments` ADD `pin` text;--> statement-breakpoint
ALTER TABLE `shares` ADD `created_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `user` ADD `emails` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `versions` ADD `pages` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `due_at` integer;--> statement-breakpoint
ALTER TABLE `videos` ADD `due_told` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `videos_due` ON `videos` (`due_at`);