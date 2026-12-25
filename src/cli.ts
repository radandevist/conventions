#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { runCatalog } from './catalog.ts';
import { packageRoot } from './quality/coderot.ts';
import { runQuality } from './quality/run.ts';

const USAGE = `conventions — shared rules and the tools that enforce them

Usage:
  conventions quality [--config <path>]
  conventions catalog
  conventions --help | --version

quality   Complexity and duplication ratchet, per-function cap and PR size cap.
          Measures the working tree with the bundled coderot (local only, never uploaded).
          Reads quality.config.json (default: ./quality.config.json).
          Local overrides: QUALITY_BASE=<rev> (an event base wins), base from baseBranch (default origin/develop), QUALITY_SIZE_EXCEPTION=1.
catalog   pnpm catalog rule: a dependency shared by 2+ workspace manifests goes through
          a catalog; an override-pinned dependency is exact-pinned in each manifest and
          absent from every catalog. Reads pnpm-workspace.yaml and the workspace manifests.`;

const version = (): string => {
	const manifest = JSON.parse(
		fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
	) as { version?: string };
	return manifest.version ?? '0.0.0';
};

const main = (): number => {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			config: { type: 'string' },
			help: { type: 'boolean', short: 'h' },
			version: { type: 'boolean', short: 'v' },
		},
	});
	if (values.version) {
		console.log(version());
		return 0;
	}
	if (values.help || positionals.length === 0) {
		console.log(USAGE);
		return values.help ? 0 : 1;
	}
	const [command, ...rest] = positionals;
	if (rest.length > 0) {
		throw new Error('unexpected argument(s): ' + rest.join(' '));
	}
	if (command === 'quality') {
		return runQuality({ configPath: values.config });
	}
	if (command === 'catalog') {
		return runCatalog();
	}
	throw new Error('unknown command "' + command + '"\n\n' + USAGE);
};

try {
	process.exitCode = main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
