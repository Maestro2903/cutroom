CREATE TABLE `folders` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `folders_project` ON `folders` (`project_id`);--> statement-breakpoint
CREATE TABLE `share_videos` (
	`token` text NOT NULL,
	`video_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`token`, `video_id`),
	FOREIGN KEY (`token`) REFERENCES `shares`(`token`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `share_videos_video` ON `share_videos` (`video_id`);--> statement-breakpoint
ALTER TABLE `comments` ADD `internal` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shares` ADD `title` text;--> statement-breakpoint
ALTER TABLE `versions` ADD `transcript` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `folder_id` text REFERENCES folders(id);--> statement-breakpoint
ALTER TABLE `videos` ADD `status` text DEFAULT 'review' NOT NULL;--> statement-breakpoint
UPDATE `videos` SET `status` = CASE
  WHEN EXISTS (SELECT 1 FROM reviews r JOIN versions v ON v.id = r.version_id WHERE v.video_id = videos.id AND r.state = 'changes' AND v.number = (SELECT max(number) FROM versions x WHERE x.video_id = videos.id)) THEN 'changes'
  WHEN EXISTS (SELECT 1 FROM reviews r JOIN versions v ON v.id = r.version_id WHERE v.video_id = videos.id AND v.number = (SELECT max(number) FROM versions x WHERE x.video_id = videos.id)) THEN 'approved'
  ELSE 'review' END;
