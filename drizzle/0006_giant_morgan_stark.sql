CREATE TABLE `pay_methods` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`code` text NOT NULL,
	`label` text NOT NULL,
	`sort_order` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL
);
