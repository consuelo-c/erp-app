-- By hand (#782): tabs belong to employees, not logins. Each movement's tab, by the rule that read it
-- until now (an offset's original's `paid_by`, then `paid_by`, then the original's `created_by`,
-- then `created_by`), becomes `holder_employee_id`: that login's current employee. A login with no
-- employee leaves the key out: the movement is on no tab, as the drawer's always were. `paid_by`
-- stays as the audit record; its employee becomes `paid_by_employee_id`.
UPDATE `cash_movements` SET `attributes` = json_set(`attributes`, '$.holder_employee_id', (
	SELECT `users`.`employee_id` FROM `users` WHERE `users`.`username` = coalesce(
		(SELECT json_extract(`original`.`attributes`, '$.paid_by') FROM `cash_movements` AS `original`
			WHERE `original`.`id` = `cash_movements`.`reverses_id`),
		json_extract(`cash_movements`.`attributes`, '$.paid_by'),
		(SELECT `original`.`created_by` FROM `cash_movements` AS `original`
			WHERE `original`.`id` = `cash_movements`.`reverses_id`),
		`cash_movements`.`created_by`)))
WHERE (
	SELECT `users`.`employee_id` FROM `users` WHERE `users`.`username` = coalesce(
		(SELECT json_extract(`original`.`attributes`, '$.paid_by') FROM `cash_movements` AS `original`
			WHERE `original`.`id` = `cash_movements`.`reverses_id`),
		json_extract(`cash_movements`.`attributes`, '$.paid_by'),
		(SELECT `original`.`created_by` FROM `cash_movements` AS `original`
			WHERE `original`.`id` = `cash_movements`.`reverses_id`),
		`cash_movements`.`created_by`)) IS NOT NULL;--> statement-breakpoint
UPDATE `cash_movements` SET `attributes` = json_set(`attributes`, '$.paid_by_employee_id', (
	SELECT `users`.`employee_id` FROM `users`
	WHERE `users`.`username` = json_extract(`cash_movements`.`attributes`, '$.paid_by')))
WHERE (
	SELECT `users`.`employee_id` FROM `users`
	WHERE `users`.`username` = json_extract(`cash_movements`.`attributes`, '$.paid_by')) IS NOT NULL;--> statement-breakpoint
-- The recreation copies every row: who handed it, from `user_id`'s login to its employee; the
-- receiver, from `created_by`'s login's employee (none for a login with no employee). `user_id` is
-- dropped (approved on #776).
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_cash_handovers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`employee_id` integer NOT NULL,
	`amount` integer NOT NULL,
	`handover_date` text NOT NULL,
	`note` text,
	`attributes` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cash_handovers_amount" CHECK("__new_cash_handovers"."amount" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_cash_handovers`("id", "employee_id", "amount", "handover_date", "note", "attributes", "created_at", "created_by", "updated_at", "updated_by") SELECT `cash_handovers`.`id`,
	(SELECT `users`.`employee_id` FROM `users` WHERE `users`.`id` = `cash_handovers`.`user_id`),
	`cash_handovers`.`amount`, `cash_handovers`.`handover_date`, `cash_handovers`.`note`,
	CASE WHEN `receiver`.`employee_id` IS NULL THEN '{}'
		ELSE json_object('receiver_employee_id', `receiver`.`employee_id`) END,
	`cash_handovers`.`created_at`, `cash_handovers`.`created_by`, `cash_handovers`.`updated_at`,
	`cash_handovers`.`updated_by`
FROM `cash_handovers` LEFT JOIN `users` AS `receiver` ON `receiver`.`username` = `cash_handovers`.`created_by`;--> statement-breakpoint
DROP TABLE `cash_handovers`;--> statement-breakpoint
ALTER TABLE `__new_cash_handovers` RENAME TO `cash_handovers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `cash_handovers_employee_id` ON `cash_handovers` (`employee_id`,`handover_date`);
