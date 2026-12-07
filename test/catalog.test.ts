import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { checkCatalog } from '../src/catalog.ts';

interface Fixture {
	root?: Record<string, unknown>;
	manifests?: Record<string, Record<string, unknown>>;
	workspace?: Record<string, unknown>;
}

const workspace = (fixture: Fixture): string => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-catalog-'));
	const files: Record<string, unknown> = {
		'package.json': fixture.root ?? { name: 'root', private: true },
		'pnpm-workspace.yaml': {
			packages: ['apps/*', 'packages/*'],
			...(fixture.workspace ?? {}),
		},
		...Object.fromEntries(
			Object.entries(fixture.manifests ?? {}).map(([rel, manifest]) => [
				rel + '/package.json',
				manifest,
			]),
		),
	};
	for (const [rel, body] of Object.entries(files)) {
		const target = path.join(dir, rel);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(
			target,
			typeof body === 'string' ? body : JSON.stringify(body),
		);
	}
	return dir;
};

const withWorkspace = (fixture: Fixture, body: (dir: string) => void): void => {
	const dir = workspace(fixture);
	try {
		body(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
};

const shared = (spec = 'catalog:') => ({
	'apps/a': {
		dependencies: { react: spec },
	},
	'packages/a': {
		dependencies: { react: spec },
	},
});

test('accepts a shared dependency through the default catalog', () => {
	withWorkspace(
		{
			manifests: shared(),
			workspace: { catalog: { react: '19.3.1' } },
		},
		(dir) => {
			const result = checkCatalog(dir);
			assert.deepEqual(result.problems, []);
			assert.equal(result.manifests, 3);
			assert.equal(result.catalogued, 1);
		},
	);
});

test('accepts a shared dependency through a named catalog', () => {
	withWorkspace(
		{
			manifests: shared('catalog:web'),
			workspace: { catalogs: { web: { react: '19.3.1' } } },
		},
		(dir) => {
			assert.deepEqual(checkCatalog(dir).problems, []);
		},
	);
});

test('rejects a shared dependency with a repeated specifier', () => {
	withWorkspace(
		{
			manifests: shared('^19.3.1'),
			workspace: { catalog: { react: '19.3.1' } },
		},
		(dir) => {
			assert.match(
				checkCatalog(dir).problems.join('\n'),
				/react: shared \(\^19\.3\.1, \^19\.3\.1\), use "catalog:"/,
			);
		},
	);
});

test('leaves a single-workspace dependency local', () => {
	withWorkspace(
		{
			manifests: {
				'apps/a': { dependencies: { react: '^19.3.1' } },
				'packages/a': { dependencies: { lodash: '^4.17.21' } },
			},
			workspace: { catalog: { react: '19.3.1' } },
		},
		(dir) => {
			assert.deepEqual(checkCatalog(dir).problems, []);
		},
	);
});

test('accepts an overridden dependency exact-pinned in each manifest and absent from every catalog', () => {
	withWorkspace(
		{
			root: {
				name: 'root',
				private: true,
				pnpm: { overrides: { zod: '4.6.7' } },
			},
			manifests: {
				'apps/a': { dependencies: { zod: '4.6.7' } },
				'packages/a': { dependencies: { zod: '4.6.7' } },
			},
			workspace: { catalog: { react: '19.3.1' } },
		},
		(dir) => {
			assert.deepEqual(checkCatalog(dir).problems, []);
		},
	);
});

test('rejects an overridden dependency in a catalog or with a non-exact pin', () => {
	withWorkspace(
		{
			root: {
				name: 'root',
				private: true,
				pnpm: { overrides: { zod: '4.6.7' } },
			},
			manifests: {
				'apps/a': { dependencies: { zod: '^4.6.7' } },
				'packages/a': { dependencies: { zod: '4.6.7' } },
			},
			workspace: { catalog: { zod: '4.6.7' } },
		},
		(dir) => {
			const problems = checkCatalog(dir).problems.join('\n');
			assert.match(problems, /zod: overridden, must not be in any catalog/);
			assert.match(problems, /zod: overridden, must be exact-pinned, got \^4\.6\.7/);
		},
	);
});


test('counts peerDependencies as declarations', () => {
	withWorkspace(
		{
			manifests: {
				'apps/a': { peerDependencies: { react: '^19.3.1' } },
				'packages/a': { peerDependencies: { react: '^19.3.1' } },
			},
		},
		(dir) => {
			assert.match(
				checkCatalog(dir).problems.join('\n'),
				/react: shared/,
			);
		},
	);
});

test('ignores workspace protocol declarations for the catalog requirement', () => {
	withWorkspace(
		{
			manifests: {
				'apps/a': { dependencies: { '@scope/lib': 'workspace:*' } },
				'packages/a': { dependencies: { '@scope/lib': 'workspace:*' } },
			},
		},
		(dir) => {
			assert.deepEqual(checkCatalog(dir).problems, []);
		},
	);
});

test('requires catalog entries to be one exact version', () => {
	withWorkspace(
		{
			manifests: shared(),
			workspace: { catalog: { react: '^19.3.1' } },
		},
		(dir) => {
			assert.match(
				checkCatalog(dir).problems.join('\n'),
				/catalog react: catalog entries must be one exact version/,
			);
		},
	);
});

test('reads overrides from pnpm-workspace.yaml too', () => {
	withWorkspace(
		{
			manifests: {
				'apps/a': { dependencies: { zod: '4.6.7' } },
				'packages/a': { dependencies: { zod: '4.6.7' } },
			},
			workspace: {
				catalog: { zod: '4.6.7' },
				overrides: { zod: '4.6.7' },
			},
		},
		(dir) => {
			assert.match(
				checkCatalog(dir).problems.join('\n'),
				/zod: overridden, must not be in any catalog/,
			);
		},
	);
});

test('throws when pnpm-workspace.yaml is absent', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-catalog-'));
	try {
		fs.writeFileSync(path.join(dir, 'package.json'), '{}');
		assert.throws(() => checkCatalog(dir), /pnpm-workspace\.yaml not found/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
