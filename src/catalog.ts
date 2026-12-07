import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

import { packageRoot } from './quality/coderot.ts';
import { repoRoot } from './quality/git.ts';

// In the published package, use the vendored exact yaml rather than a consumer-resolved copy.
const yamlFromVendor = fs.existsSync(
	path.join(packageRoot, 'vendor/node_modules/yaml'),
);
const { parse } = (
	yamlFromVendor
		? createRequire(path.join(packageRoot, 'vendor/node_modules/'))('yaml')
		: createRequire(import.meta.url)('yaml')
) as typeof import('yaml');

const DEPENDENCY_GROUPS = [
	'dependencies',
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
] as const;

const SKIP_DIRS = new Set([
	'node_modules',
	'dist',
	'build',
	'coverage',
	'vendor',
	'.next',
	'.turbo',
]);

interface WorkspaceFile {
	packages?: unknown;
	catalog?: Record<string, unknown>;
	catalogs?: Record<string, Record<string, unknown>>;
	overrides?: Record<string, unknown>;
}

interface Declaration {
	manifest: string;
	spec: string;
}

export interface CatalogResult {
	manifests: number;
	dependencies: number;
	catalogued: number;
	problems: string[];
}

const readJson = (file: string): Record<string, unknown> => {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<
			string,
			unknown
		>;
	} catch (error) {
		throw new Error(
			'catalog: cannot read ' +
				file +
				': ' +
				(error as Error).message,
		);
	}
};

const isExactPin = (spec: string): boolean =>
	/^\d+\.\d+\.\d+$/.test(spec) || /^\d+\.\d+\.\d+[-+][\w.+-]+$/.test(spec);

const workspaceDirs = (root: string, patterns: string[]): string[] => {
	const positive = patterns.filter((pattern) => !pattern.startsWith('!'));
	const negative = patterns
		.filter((pattern) => pattern.startsWith('!'))
		.map((pattern) => pattern.slice(1));
	if (positive.length === 0) {
		return [];
	}
	const found: string[] = [];
	const walk = (dir: string, rel: string): void => {
		if (rel !== '') {
			const ignored = negative.some((pattern) => path.matchesGlob(rel, pattern));
			if (!ignored && fs.existsSync(path.join(dir, 'package.json'))) {
				if (positive.some((pattern) => path.matchesGlob(rel, pattern))) {
					found.push(rel);
				}
			}
		}
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (
				!entry.isDirectory() ||
				entry.isSymbolicLink() ||
				entry.name.startsWith('.') ||
				SKIP_DIRS.has(entry.name)
			) {
				continue;
			}
			walk(path.join(dir, entry.name), rel === '' ? entry.name : rel + '/' + entry.name);
		}
	};
	walk(root, '');
	return found.sort();
};

/**
 * `conventions catalog`: PublyApp's pnpm catalog rule.
 * A dependency declared in 2+ workspace manifests goes through a catalog (default or named).
 * A dependency pinned by an override is in no catalog and is exact-pinned in each manifest.
 * A dependency used by one workspace stays local.
 */
export const checkCatalog = (root: string): CatalogResult => {
	const workspacePath = path.join(root, 'pnpm-workspace.yaml');
	if (!fs.existsSync(workspacePath)) {
		throw new Error(
			'catalog: pnpm-workspace.yaml not found at ' +
				workspacePath +
				' (run from the pnpm workspace root)',
		);
	}
	let workspace: WorkspaceFile;
	try {
		workspace = (parse(fs.readFileSync(workspacePath, 'utf8')) ??
			{}) as WorkspaceFile;
	} catch (error) {
		throw new Error(
			'catalog: pnpm-workspace.yaml is invalid: ' + (error as Error).message,
		);
	}
	const patterns = Array.isArray(workspace.packages)
		? workspace.packages.filter(
				(pattern): pattern is string => typeof pattern === 'string',
			)
		: [];
	const roots = [
		'',
		...workspaceDirs(root, patterns).filter((rel) => rel !== ''),
	];
	const manifests = roots.map((rel) => ({
		rel: rel === '' ? 'package.json' : rel + '/package.json',
		json: readJson(path.join(root, rel === '' ? 'package.json' : rel + '/package.json')),
	}));
	const rootManifest = manifests[0].json;
	const pnpm = (rootManifest.pnpm ?? {}) as { overrides?: Record<string, unknown> };
	// PublyApp's rule matches override keys literally: a version-scoped key such as
	// "vite@>=8 <9" does not override every declaration of vite, so it is not applied
	// to a catalogued version it does not target.
	const overridden = new Set([
		...Object.keys(pnpm.overrides ?? {}),
		...Object.keys(workspace.overrides ?? {}),
	]);

	const catalogEntries: { where: string; name: string; spec: unknown }[] = [];
	for (const [name, spec] of Object.entries(workspace.catalog ?? {})) {
		catalogEntries.push({ where: 'catalog', name, spec });
	}
	for (const [catalog, entries] of Object.entries(workspace.catalogs ?? {})) {
		for (const [name, spec] of Object.entries(entries ?? {})) {
			catalogEntries.push({ where: 'catalogs.' + catalog, name, spec });
		}
	}
	const catalogued = new Set(catalogEntries.map((entry) => entry.name));

	const problems: string[] = [];
	for (const entry of catalogEntries) {
		if (typeof entry.spec !== 'string' || !isExactPin(entry.spec)) {
			problems.push(
				entry.where +
					' ' +
					entry.name +
					': catalog entries must be one exact version, got ' +
					String(entry.spec),
			);
		}
	}

	const declarations = new Map<string, Declaration[]>();
	for (const manifest of manifests) {
		for (const group of DEPENDENCY_GROUPS) {
			const dependencies = manifest.json[group];
			if (typeof dependencies !== 'object' || dependencies === null) {
				continue;
			}
			for (const [name, spec] of Object.entries(
				dependencies as Record<string, unknown>,
			)) {
				if (typeof spec !== 'string') {
					continue;
				}
				declarations.set(name, [
					...(declarations.get(name) ?? []),
					{ manifest: manifest.rel, spec },
				]);
			}
		}
	}

	for (const [name, list] of declarations) {
		const raw = list
			.map((declaration) => declaration.spec)
			.filter((spec) => !spec.startsWith('workspace:'));
		if (overridden.has(name)) {
			if (catalogued.has(name)) {
				problems.push(name + ': overridden, must not be in any catalog');
			}
			if (list.length > 1) {
				for (const spec of raw) {
					if (!isExactPin(spec)) {
						problems.push(
							name + ': overridden, must be exact-pinned, got ' + spec,
						);
					}
				}
			}
		} else if (
			list.length > 1 &&
			raw.some((spec) => !spec.startsWith('catalog:'))
		) {
			problems.push(
				name +
					': shared (' +
					list.map((declaration) => declaration.spec).join(', ') +
					'), use "catalog:"',
			);
		}
	}

	return {
		manifests: manifests.length,
		dependencies: declarations.size,
		catalogued: catalogued.size,
		problems,
	};
};

export const runCatalog = (cwd = process.cwd()): number => {
	let root: string;
	try {
		root = repoRoot(cwd);
	} catch {
		root = path.resolve(cwd);
	}
	const result = checkCatalog(root);
	for (const problem of result.problems) {
		console.error('CATALOG ' + problem);
	}
	if (result.problems.length === 0) {
		console.log(
			'catalog OK: ' +
				result.manifests +
				' manifests, ' +
				result.dependencies +
				' dependencies, ' +
				result.catalogued +
				' catalogued',
		);
	}
	return result.problems.length === 0 ? 0 : 1;
};
