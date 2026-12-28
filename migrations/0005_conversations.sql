CREATE TABLE `notices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`project_id` text NOT NULL,
	`video_id` text,
	`comment_id` text,
	`actor_name` text NOT NULL,
	`actor_image` text,
	`body` text DEFAULT '' NOT NULL,
	`read_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notices_user` ON `notices` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `reactions` (
	`comment_id` text NOT NULL,
	`user_id` text NOT NULL,
	`emoji` text NOT NULL,
	PRIMARY KEY(`comment_id`, `user_id`, `emoji`),
	FOREIGN KEY (`comment_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `comments` ADD `clip_key` text;--> statement-breakpoint
ALTER TABLE `comments` ADD `guide` text;--> statement-breakpoint
ALTER TABLE `comments` ADD `image_key` text;--> statement-breakpoint
ALTER TABLE `comments` ADD `assignee_id` text REFERENCES user(id);--> statement-breakpoint
ALTER TABLE `shares` ADD `can_download` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shares` ADD `password` text;--> statement-breakpoint
ALTER TABLE `shares` ADD `expires_at` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `notify` text DEFAULT 'all' NOT NULL;