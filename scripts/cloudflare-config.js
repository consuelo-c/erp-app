export function findConfigMismatches(cloudflareConfig, wranglerConfig) {
	const { worker } = cloudflareConfig;
	const database = wranglerConfig.d1_databases[0];
	const checks = [
		['Worker name', worker.name, wranglerConfig.name],
		['account ID', cloudflareConfig.accountId, wranglerConfig.account_id],
		['D1 database name', worker.env.DB.name, database.database_name],
		['D1 database ID', worker.env.DB.id, database.database_id],
		['bucket name', worker.env.BUCKET.name, wranglerConfig.r2_buckets[0].bucket_name]
	];
	return checks
		.filter(([, fromCloudflare, fromWrangler]) => fromCloudflare !== fromWrangler)
		.map(
			([label, fromCloudflare, fromWrangler]) =>
				`${label}: cloudflare.config.ts has "${fromCloudflare}", wrangler.jsonc has "${fromWrangler}"`
		);
}
