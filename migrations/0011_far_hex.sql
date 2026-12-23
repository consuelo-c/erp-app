CREATE TABLE `product_counts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`status` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`details` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "product_counts_status" CHECK("product_counts"."status" IN ('PENDING', 'APPROVED', 'REJECTED'))
);
--> statement-breakpoint
CREATE INDEX `product_counts_product_id_created_at` ON `product_counts` (`product_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `product_counts_pending` ON `product_counts` (`product_id`) WHERE "product_counts"."status" = 'PENDING';--> statement-breakpoint
DROP TABLE `inventory_counts`;