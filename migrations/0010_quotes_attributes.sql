-- Drizzle's recreation, with the copy into `attributes` first. No table references `quotes`, so
-- dropping the old one deletes, nulls or orphans nothing; its own foreign keys are checked on the
-- copy. `events` rows aren't touched. A quote that isn't cancelled gets no `cancelled_at` key.
UPDATE `quotes` SET `attributes` = json_set(coalesce(`attributes`, '{}'), '$.transported_by', `transported_by`, '$.valid_until', `valid_until`);--> statement-breakpoint
UPDATE `quotes` SET `attributes` = json_set(`attributes`, '$.cancelled_at', `cancelled_at`) WHERE `cancelled_at` IS NOT NULL;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_quotes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`public_token` text NOT NULL,
	`client_id` integer NOT NULL,
	`order_id` integer,
	`event_date` text,
	`rental_days` integer NOT NULL,
	`client_attributes` text NOT NULL,
	`quote_items` text NOT NULL,
	`items_total` integer NOT NULL,
	`transport_cost` integer,
	`quote_total` integer NOT NULL,
	`attributes` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_quotes`("id", "public_token", "client_id", "order_id", "event_date", "rental_days", "client_attributes", "quote_items", "items_total", "transport_cost", "quote_total", "attributes", "created_at", "created_by", "updated_at", "updated_by") SELECT "id", "public_token", "client_id", "order_id", "event_date", "rental_days", "client_attributes", "quote_items", "items_total", "transport_cost", "quote_total", "attributes", "created_at", "created_by", "updated_at", "updated_by" FROM `quotes`;--> statement-breakpoint
DROP TABLE `quotes`;--> statement-breakpoint
ALTER TABLE `__new_quotes` RENAME TO `quotes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `quotes_public_token_unique` ON `quotes` (`public_token`);--> statement-breakpoint
CREATE UNIQUE INDEX `quotes_order_id_unique` ON `quotes` (`order_id`);--> statement-breakpoint
CREATE INDEX `quotes_client_id` ON `quotes` (`client_id`);