ALTER TABLE `receivables` ADD `public_token` text;--> statement-breakpoint
UPDATE `receivables` SET `public_token` = lower(substr(hex(randomblob(7)), 1, 13)) WHERE `public_token` IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `receivables_public_token_unique` ON `receivables` (`public_token`);
