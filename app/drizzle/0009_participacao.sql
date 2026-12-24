CREATE TABLE `access_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`requester` text NOT NULL,
	`participant` text,
	`invite_id` text,
	`code` text,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requester`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`participant`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invite_id`) REFERENCES `invites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `request_member` ON `access_requests` (`group_id`,`requester`);--> statement-breakpoint
CREATE TABLE `departures` (
	`group_id` text NOT NULL,
	`user_id` text NOT NULL,
	`left_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `left_group` ON `departures` (`group_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `payment_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`guid` text NOT NULL,
	`group_id` text,
	`payer` text NOT NULL,
	`creditor` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`date` text NOT NULL,
	`notes` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`payer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creditor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_reports_guid_unique` ON `payment_reports` (`guid`);--> statement-breakpoint
CREATE INDEX `reports_creditor` ON `payment_reports` (`creditor`,`status`);--> statement-breakpoint
CREATE INDEX `reports_payer` ON `payment_reports` (`payer`,`status`);--> statement-breakpoint
CREATE TABLE `expense_revisions` (
	`expense_id` text NOT NULL,
	`version` integer NOT NULL,
	`editor` text NOT NULL,
	`at` integer NOT NULL,
	`previous` text NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`editor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `revision_number` ON `expense_revisions` (`expense_id`,`version`);--> statement-breakpoint
ALTER TABLE `groups` ADD `invite_expires_at` integer;--> statement-breakpoint
ALTER TABLE `groups` ADD `auto_join` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `account_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `users_account_id_unique` ON `users` (`account_id`);
--> statement-breakpoint
UPDATE users SET account_id=id WHERE registration_status='confirmed';
--> statement-breakpoint
UPDATE groups SET invite_code=NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX pending_pair ON payment_reports(ifnull(group_id,''), payer, creditor, currency) WHERE status='pending';
