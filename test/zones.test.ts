import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { parseConfig } from '../src/quality/config.ts';
import {
	classifyPath,
	isExcluded,
	isSizeExempt,
	isTestPath,
} from '../src/quality/zones.ts';
import { config, configObject } from './helpers.ts';

const zoneOf = (file: string): string | null =>
	classifyPath(file, config())?.name ?? null;

test('maps PublyApp paths to their zones and drops excluded files', () => {
	assert.equal(zoneOf('apps/api/Modules/A.cs'), 'api');
	assert.equal(zoneOf('apps/api/Modules/A.Spec.cs'), 'tests-api');
	assert.equal(zoneOf('apps/api/A.Spec.cs'), 'tests-api');
	assert.equal(zoneOf('apps/front/src/a.test.tsx'), 'tests-front');
	assert.equal(zoneOf('apps/front/src/a.tsx'), 'front');
	assert.equal(zoneOf('packages/scripts-ts/src/x.ts'), 'tooling');
	assert.equal(zoneOf('apps/front/scripts/guards/x.ts'), 'tooling');
	assert.equal(zoneOf('apps/api/Migrations/M.cs'), null);
	assert.equal(zoneOf('apps/front/src/routeTree.gen.ts'), null);
	assert.equal(zoneOf('apps/api/Data/X.g.cs'), null);
	assert.equal(zoneOf('README.md'), null);
	assert.equal(zoneOf('apps/mobile/src/a.ts'), null);
	assert.equal(zoneOf('packages/scripts-ts/src/a.test.ts'), 'tooling');
	assert.equal(zoneOf('apps/api/Lib/Testing/H.cs'), 'tests-api');
	assert.equal(zoneOf('apps/api/Tests/A.cs'), 'tests-api');
	assert.equal(zoneOf('apps/front/deploy/a.test.ts'), null);
	assert.equal(zoneOf('apps/front/src/__tests__/h.ts'), 'tests-front');
	assert.equal(zoneOf('apps/front/e2e/a.ts'), 'tests-front');
	assert.equal(zoneOf('packages/client-ts/src/a.ts'), null);
});

test('does not judge non-source files', () => {
	for (const file of [
		'apps/api/Directory.Build.props',
		'apps/api/PublyApp.Api.csproj',
		'apps/api/appsettings.json',
		'apps/front/src/styles/app.css',
		'apps/front/src/assets/logo.svg',
	]) {
		assert.equal(zoneOf(file), null, file);
	}
});

test('highest priority wins and a tie keeps declaration order', () => {
	const custom = parseConfig(
		JSON.stringify({
			...configObject(),
			zones: [
				{
					name: 'first',
					priority: 5,
					include: ['src/**'],
					baseline: { complexityPer1k: 1, duplicationPer1k: 1 },
				},
				{
					name: 'second',
					priority: 5,
					include: ['src/**'],
					baseline: { complexityPer1k: 1, duplicationPer1k: 1 },
				},
				{
					name: 'specific',
					priority: 9,
					include: ['src/special/**'],
					baseline: { complexityPer1k: 1, duplicationPer1k: 1 },
				},
			],
		}),
	);
	assert.equal(classifyPath('src/a.ts', custom)?.name, 'first');
	assert.equal(classifyPath('src/special/a.ts', custom)?.name, 'specific');
});

test('a zone-level exclude keeps a path out of that zone only', () => {
	const custom = parseConfig(
		JSON.stringify({
			...configObject(),
			zones: configObject().zones.map((zone) =>
				zone.name === 'api' ? { ...zone, exclude: ['**/Legacy/**'] } : zone,
			),
		}),
	);
	assert.equal(classifyPath('apps/api/Legacy/A.cs', custom), null);
	assert.equal(classifyPath('apps/api/Modules/A.cs', custom)?.name, 'api');
});

test('detects test files and size exemptions with sensible defaults', () => {
	const current = config();
	assert.equal(isTestPath('apps/front/src/a.test.tsx', current), true);
	assert.equal(isTestPath('apps/front/src/a.spec.ts', current), true);
	assert.equal(isTestPath('apps/api/Modules/A.Spec.cs', current), true);
	assert.equal(isTestPath('apps/front/src/__tests__/a.ts', current), true);
	assert.equal(isTestPath('apps/front/src/__mocks__/a.ts', current), false);

	// Default globs only (the helper config overrides `tests`): test yml are config and count.
	const defaults = { ...current, tests: undefined };
	assert.equal(isSizeExempt('docker-compose.test.yml', defaults), false);
	assert.equal(isSizeExempt('infra/traefik-dynamic.test.yml', defaults), false);
	assert.equal(isSizeExempt('src/a.test.mjs', defaults), true);
	assert.equal(isSizeExempt('pnpm-lock.yaml', current), true);
	assert.equal(isSizeExempt('apps/front/pnpm-lock.yaml', current), true);
	assert.equal(isSizeExempt('apps/front/src/a.test.tsx', current), true);
	assert.equal(isSizeExempt('apps/api/Data/X.g.cs', current), true);
	assert.equal(isSizeExempt('apps/front/src/a.tsx', current), false);
	assert.equal(isSizeExempt('apps/front/src/styles/app.css', current), false);
	assert.equal(isExcluded('packages/client-ts/src/a.ts', current), true);
});

test('a TypeScript-only project needs no PublyApp concept', () => {
	const shopkart = parseConfig(
		fs.readFileSync(
			new URL('../examples/shopkartos.quality.config.json', import.meta.url),
			'utf8',
		),
	);
	assert.equal(classifyPath('src/a.ts', shopkart)?.name, 'src');
	assert.equal(classifyPath('src/a.test.ts', shopkart)?.name, 'tests');
	assert.equal(classifyPath('tests/a.ts', shopkart)?.name, 'tests');
	assert.equal(classifyPath('scripts/build.ts', shopkart)?.name, 'tooling');
	assert.equal(classifyPath('src/a.css', shopkart), null);
});
