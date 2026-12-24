DROP INDEX `users_phone_unique`;--> statement-breakpoint
ALTER TABLE `users` ADD `phone_login` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Contas criadas antes do e-mail continuam entrando pelo celular.
UPDATE `users` SET `phone_login` = 1 WHERE `account_id` IS NOT NULL AND `phone` IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `users_phone_login` ON `users` (`phone`) WHERE "users"."phone_login" = 1;--> statement-breakpoint
CREATE UNIQUE INDEX `users_contact_phone` ON `users` (`created_by`,`phone`) WHERE "users"."phone_login" = 0;