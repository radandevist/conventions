import path from 'node:path';

import type { QualityConfig, ZoneConfig } from './config.ts';

/**
 * Files no check looks at. Defaults are always applied; a project adds its own with `exclude`.
 * They are deliberately generic: generated code, vendored code, migrations, build output and the
 * other worktrees agents use.
 */
export const DEFAULT_EXCLUDE = [
	'**/node_modules/**',
	'**/.git/**',
	'**/.worktrees/**',
	'**/dist/**',
	'**/build/**',
	'**/coverage/**',
	'**/vendor/**',
	'**/generated/**',
	'**/__generated__/**',
	'**/Migrations/**',
	'**/*.g.cs',
	'**/*.generated.*',
	'**/routeTree.gen.ts',
];

/** Source files coderot parses. A project can extend this list in `extensions`. */
export const DEFAULT_EXTENSIONS = [
	'.cs',
	'.ts',
	'.tsx',
	'.mts',
	'.cts',
	'.js',
	'.jsx',
	'.mjs',
	'.cjs',
	'.py',
	'.go',
	'.rs',
];

/** Test files are measured (they have their own zone) but never count toward the PR size cap. */
const TEST_EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts', 'cs'];

/** Code files only: `docker-compose.test.yml` and the like are config and keep counting toward the size cap. */
export const DEFAULT_TESTS = [
	...TEST_EXTENSIONS.flatMap((ext) => ['**/*.test.' + ext, '**/*.spec.' + ext]),
	'**/*.Spec.cs',
	'**/__tests__/**',
];

/** Derived files that never count toward the PR size cap. */
export const DEFAULT_SIZE_EXEMPT = [
	'**/pnpm-lock.yaml',
	'**/package-lock.json',
	'**/packages.lock.json',
	'**/*.lock',
	'**/*.snap',
	'**/__snapshots__/**',
];

const matches = (file: string, glob: string): boolean =>
	path.matchesGlob(file, glob);

export const matchesAny = (file: string, globs: readonly string[]): boolean =>
	globs.some((glob) => matches(file, glob));

export const isExcluded = (file: string, config: QualityConfig): boolean =>
	matchesAny(file, [...DEFAULT_EXCLUDE, ...(config.exclude ?? [])]);

export const isCodePath = (file: string, config: QualityConfig): boolean => {
	const extension = path.extname(file).toLowerCase();
	return [...DEFAULT_EXTENSIONS, ...(config.extensions ?? [])].includes(
		extension,
	);
};

export const isTestPath = (file: string, config: QualityConfig): boolean =>
	matchesAny(file, [...DEFAULT_TESTS, ...(config.tests ?? [])]);

export const isSizeExempt = (file: string, config: QualityConfig): boolean =>
	isExcluded(file, config) ||
	isTestPath(file, config) ||
	matchesAny(file, DEFAULT_SIZE_EXEMPT);

/**
 * Zone of a source file, or null when the gate does not judge it.
 * Highest `priority` wins; a tie keeps the declaration order (put specific zones first).
 * Zones are plain globs, so a TypeScript-only project needs no PublyApp concept.
 */
export const classifyPath = (
	file: string,
	config: QualityConfig,
): ZoneConfig | null => {
	if (!isCodePath(file, config) || isExcluded(file, config)) {
		return null;
	}
	let best: ZoneConfig | null = null;
	for (const zone of config.zones) {
		if (!matchesAny(file, zone.include)) {
			continue;
		}
		if (zone.exclude && matchesAny(file, zone.exclude)) {
			continue;
		}
		if (!best || (zone.priority ?? 0) > (best.priority ?? 0)) {
			best = zone;
		}
	}
	return best;
};
