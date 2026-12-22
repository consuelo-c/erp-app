import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const USAGE = 'Usage: node scripts/d1.js <subcommand> (--local | --remote) [cf d1 flags]';

/** `cf d1` arguments with the database ID after the subcommand; the target must be explicit. */
export function d1Arguments(id, flags) {
	const targets = flags.filter((argument) => '--local' === argument || '--remote' === argument);
	if (1 !== targets.length) {
		throw new Error(`Pass exactly one of --local or --remote. ${USAGE}`);
	}
	const firstFlag = flags.findIndex((argument) => argument.startsWith('--'));
	const split = -1 === firstFlag ? flags.length : firstFlag;
	const subcommand = flags.slice(0, split);
	if (0 === subcommand.length) {
		throw new Error(`Missing subcommand. ${USAGE}`);
	}
	// cf runs against the remote database unless it gets --local.
	const rest = flags.slice(split).filter((argument) => '--remote' !== argument);
	return ['cf', 'd1', ...subcommand, id, ...rest];
}

async function main() {
	const { default: config } = await import('../cloudflare.config.ts');
	try {
		const cfArguments = d1Arguments(config.worker.env.DB.id, process.argv.slice(2));
		execFileSync('npx', cfArguments, { stdio: 'inherit' });
	} catch (error) {
		console.error(error.message);
		process.exit(error.status ?? 2);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main();
}
