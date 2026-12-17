ALTER TABLE `invites` ADD `group_id` text REFERENCES groups(id);--> statement-breakpoint
CREATE INDEX `invites_group_idx` ON `invites` (`group_id`);