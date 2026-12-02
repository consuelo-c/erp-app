-- By hand, before the generated drops: each non-zero peso discount moves into `attributes` as a
-- legacy discount, with no `discount_percent`, kept as it was until the record is saved through its
-- form (#781; the drop approved in #774).
UPDATE `orders` SET `attributes` = json_set(`attributes`, '$.discount', `discount`) WHERE `discount` <> 0;--> statement-breakpoint
UPDATE `quotes` SET `attributes` = json_set(`attributes`, '$.discount', `discount`) WHERE `discount` <> 0;--> statement-breakpoint
ALTER TABLE `orders` DROP COLUMN `discount`;--> statement-breakpoint
ALTER TABLE `quotes` DROP COLUMN `discount`;
