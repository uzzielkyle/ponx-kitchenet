CREATE TABLE `allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`menu_item_id` text NOT NULL,
	`field_id` text NOT NULL,
	`qty` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	`tier` text NOT NULL,
	`show_in_collage` integer DEFAULT false NOT NULL,
	`is_addon` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `corrections` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`target_table` text NOT NULL,
	`target_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer,
	`into_id` text,
	`reason` text
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`merged_into_id` text
);
--> statement-breakpoint
CREATE TABLE `delivery_events` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`order_id` text NOT NULL,
	`field_id` text NOT NULL,
	`kind` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`role` text NOT NULL,
	`pair_key` text NOT NULL,
	`paired_at` text NOT NULL,
	`revoked_at` text
);
--> statement-breakpoint
CREATE TABLE `dishes` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`name` text NOT NULL,
	`category_id` text NOT NULL,
	`default_price` integer NOT NULL,
	`is_best_seller` integer DEFAULT false NOT NULL,
	`photo_path` text,
	`notes` text,
	`archived` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`menu_id` text NOT NULL,
	`dish_id` text NOT NULL,
	`price` integer NOT NULL,
	`is_highlight` integer DEFAULT false NOT NULL,
	`capacity` integer,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `menu_items_menu` ON `menu_items` (`menu_id`);--> statement-breakpoint
CREATE TABLE `menus` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`delivery_date` text NOT NULL,
	`aspect` text NOT NULL,
	`status` text NOT NULL,
	`show_price` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`order_id` text NOT NULL,
	`menu_item_id` text NOT NULL,
	`qty` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`filled_qty` integer,
	`resolution` text,
	`replaced_by_line_id` text
);
--> statement-breakpoint
CREATE INDEX `order_lines_order` ON `order_lines` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`number` text NOT NULL,
	`menu_id` text NOT NULL,
	`customer_id` text,
	`source` text NOT NULL,
	`received_at` text NOT NULL,
	`note` text,
	`assigned_field_id` text,
	`status` text NOT NULL,
	`audited_at` text
);
--> statement-breakpoint
CREATE INDEX `orders_menu` ON `orders` (`menu_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`number` text NOT NULL,
	`customer_id` text NOT NULL,
	`order_id` text,
	`amount` integer NOT NULL,
	`method` text NOT NULL,
	`reference` text,
	`paid_at` text NOT NULL,
	`audited_at` text
);
--> statement-breakpoint
CREATE TABLE `peer_cursors` (
	`peer_id` text PRIMARY KEY NOT NULL,
	`last_seq_received` integer DEFAULT 0 NOT NULL,
	`last_seq_acked` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shift_closes` (
	`id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`seq` integer NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`field_id` text NOT NULL,
	`menu_id` text NOT NULL,
	`summary_json` text NOT NULL,
	`accepted_at` text
);
