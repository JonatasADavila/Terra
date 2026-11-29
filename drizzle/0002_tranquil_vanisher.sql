CREATE TABLE `mobility_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`mode` text NOT NULL,
	`traveled_at` integer NOT NULL,
	`meters` integer NOT NULL,
	`replaced_car` integer DEFAULT 0 NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mobility_logs_user_date` ON `mobility_logs` (`user_id`,`traveled_at`);