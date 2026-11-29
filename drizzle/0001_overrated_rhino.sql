ALTER TABLE `users` ADD `ranking_alias` text;--> statement-breakpoint
CREATE UNIQUE INDEX `users_ranking_alias_unique` ON `users` (`ranking_alias`);--> statement-breakpoint
CREATE INDEX `journeys_rank_period` ON `journeys` (`status`,`finished`,`user_id`);