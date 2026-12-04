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
CREATE INDEX `notes_entity` ON `notes` (`entity_type`,`entity_id`);--> statement-breakpoint
-- Each trip's note becomes a nota on its order, by the order's last editor on its last change.
INSERT INTO `notes` (`entity_type`, `entity_id`, `body`, `employee_id`, `created_at`, `created_by`, `updated_at`, `updated_by`)
SELECT 'ORDER', `orders`.`id`, `trips`.`body`, `users`.`employee_id`, `orders`.`updated_at`, `orders`.`updated_by`, `orders`.`updated_at`, `orders`.`updated_by`
FROM `orders`
JOIN (
	SELECT `id`, 1 AS `position`, json_extract(`delivery_attributes`, '$.notes') AS `body` FROM `orders`
	UNION ALL
	SELECT `id`, 2 AS `position`, json_extract(`pickup_attributes`, '$.notes') AS `body` FROM `orders`
) AS `trips` ON `trips`.`id` = `orders`.`id`
LEFT JOIN `users` ON `users`.`username` = `orders`.`updated_by`
WHERE '' <> trim(coalesce(`trips`.`body`, ''))
ORDER BY `orders`.`id`, `trips`.`position`;
--> statement-breakpoint
UPDATE `orders` SET `delivery_attributes` = json_remove(`delivery_attributes`, '$.notes'), `pickup_attributes` = json_remove(`pickup_attributes`, '$.notes');
--> statement-breakpoint
-- Each contact's notes become a nota on it, by the contact's last editor on its last change.
INSERT INTO `notes` (`entity_type`, `entity_id`, `body`, `employee_id`, `created_at`, `created_by`, `updated_at`, `updated_by`)
SELECT 'CONTACT', `contacts`.`id`, json_extract(`contacts`.`attributes`, '$.notes'), `users`.`employee_id`, `contacts`.`updated_at`, `contacts`.`updated_by`, `contacts`.`updated_at`, `contacts`.`updated_by`
FROM `contacts`
LEFT JOIN `users` ON `users`.`username` = `contacts`.`updated_by`
WHERE '' <> trim(coalesce(json_extract(`contacts`.`attributes`, '$.notes'), ''))
ORDER BY `contacts`.`id`;
--> statement-breakpoint
UPDATE `contacts` SET `attributes` = json_remove(`attributes`, '$.notes') WHERE json_type(`attributes`, '$.notes') IS NOT NULL;
--> statement-breakpoint
-- Each cash movement's notes become a nota on it, by the movement's last editor on its last change.
INSERT INTO `notes` (`entity_type`, `entity_id`, `body`, `employee_id`, `created_at`, `created_by`, `updated_at`, `updated_by`)
SELECT 'CASH_MOVEMENT', `cash_movements`.`id`, json_extract(`cash_movements`.`attributes`, '$.notes'), `users`.`employee_id`, `cash_movements`.`updated_at`, `cash_movements`.`updated_by`, `cash_movements`.`updated_at`, `cash_movements`.`updated_by`
FROM `cash_movements`
LEFT JOIN `users` ON `users`.`username` = `cash_movements`.`updated_by`
WHERE '' <> trim(coalesce(json_extract(`cash_movements`.`attributes`, '$.notes'), ''))
ORDER BY `cash_movements`.`id`;
--> statement-breakpoint
UPDATE `cash_movements` SET `attributes` = json_remove(`attributes`, '$.notes') WHERE json_type(`attributes`, '$.notes') IS NOT NULL;
--> statement-breakpoint
-- Each order's notes, internal until now, become a nota on it, by the order's last editor on its last change.
INSERT INTO `notes` (`entity_type`, `entity_id`, `body`, `employee_id`, `created_at`, `created_by`, `updated_at`, `updated_by`)
SELECT 'ORDER', `orders`.`id`, json_extract(`orders`.`attributes`, '$.notes'), `users`.`employee_id`, `orders`.`updated_at`, `orders`.`updated_by`, `orders`.`updated_at`, `orders`.`updated_by`
FROM `orders`
LEFT JOIN `users` ON `users`.`username` = `orders`.`updated_by`
WHERE '' <> trim(coalesce(json_extract(`orders`.`attributes`, '$.notes'), ''))
ORDER BY `orders`.`id`;
--> statement-breakpoint
UPDATE `orders` SET `attributes` = json_remove(`attributes`, '$.notes') WHERE json_type(`attributes`, '$.notes') IS NOT NULL;
--> statement-breakpoint
-- Each quote's notes, already printed for the client, are its «Observaciones para el cliente».
UPDATE `quotes` SET `attributes` = json_remove(json_set(`attributes`, '$.observations', json_extract(`attributes`, '$.notes')), '$.notes') WHERE json_type(`attributes`, '$.notes') IS NOT NULL;
