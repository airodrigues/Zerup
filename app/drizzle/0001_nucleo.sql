CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`guid` text NOT NULL,
	`group_id` text,
	`description` text NOT NULL,
	`cost_minor` integer NOT NULL,
	`currency_code` text NOT NULL,
	`date` text NOT NULL,
	`category_id` text DEFAULT 'geral' NOT NULL,
	`notes` text,
	`is_payment` integer DEFAULT false NOT NULL,
	`split_type` text NOT NULL,
	`split_input` text,
	`creation_method` text,
	`repeat_interval` text DEFAULT 'never' NOT NULL,
	`next_repeat_date` text,
	`reminder_days` integer,
	`repeat_of` text,
	`receipt_key` text,
	`created_by` text NOT NULL,
	`updated_by` text,
	`deleted_at` integer,
	`deleted_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_guid_unique` ON `expenses` (`guid`);--> statement-breakpoint
CREATE INDEX `expenses_group_idx` ON `expenses` (`group_id`,`date`);--> statement-breakpoint
CREATE INDEX `expenses_date_idx` ON `expenses` (`date`);--> statement-breakpoint
CREATE TABLE `group_members` (
	`group_id` text NOT NULL,
	`user_id` text NOT NULL,
	`added_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_members_pk` ON `group_members` (`group_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `group_members_user_idx` ON `group_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`group_type` text DEFAULT 'other' NOT NULL,
	`simplify_by_default` integer DEFAULT false NOT NULL,
	`default_split` text,
	`whiteboard` text,
	`whiteboard_updated_at` integer,
	`whiteboard_updated_by` text,
	`whiteboard_version` integer DEFAULT 0 NOT NULL,
	`whatsapp_url` text,
	`invite_code` text,
	`avatar_key` text,
	`created_by` text NOT NULL,
	`deleted_at` integer,
	`deleted_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `shares` (
	`expense_id` text NOT NULL,
	`user_id` text NOT NULL,
	`paid_minor` integer DEFAULT 0 NOT NULL,
	`owed_minor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shares_pk` ON `shares` (`expense_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `shares_user_idx` ON `shares` (`user_id`);