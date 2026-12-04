CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`body` text NOT NULL,
	`employee_id` integer,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notes_entity_type" CHECK("notes"."entity_type" IN ('CONTACT', 'ORDER', 'QUOTE', 'EMPLOYEE', 'PRODUCT', 'PAYROLL_RUN', 'CASH_MOVEMENT'))
);
--> statement-breakpoint
CREATE INDEX `notes_entity` ON `notes` (`entity_type`,`entity_id`);