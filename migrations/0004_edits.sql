CREATE TABLE `edit_saves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`edit_id` text NOT NULL,
	`data` text NOT NULL,
	`by_name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`edit_id`) REFERENCES `edits`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `edit_saves_edit` ON `edit_saves` (`edit_id`,`id`);--> statement-breakpoint
CREATE TABLE `edits` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`video_id` text,
	`title` text NOT NULL,
	`data` text NOT NULL,
	`rev` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `edits_project` ON `edits` (`project_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `edits_video` ON `edits` (`video_id`);