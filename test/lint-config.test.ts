import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../lint/${name}.json`, import.meta.url), 'utf8'));
const fixtures = new URL('./lint/fixtures/', import.meta.url).pathname;
const lint = (file: string) =>
	spawnSync('pnpm', ['exec', 'oxlint', '-c', `${fixtures}.oxlintrc.json`, `${fixtures}${file}`], { encoding: 'utf8' });

describe('lint configs', () => {
	it('every export is valid JSON', () => {
		for (const name of ['oxlint', 'oxlint-react', 'oxfmt']) assert.equal(typeof read(name), 'object');
	});

	it('oxlint-react extends the base and adds React; the base has no React', () => {
		const base = read('oxlint');
		const react = read('oxlint-react');
		assert.deepEqual(react.extends, ['./oxlint.json']);
		assert.ok(react.plugins.includes('react'));
		assert.ok(!base.plugins.includes('react'));
		assert.ok(!Object.keys(base.rules).some((rule) => rule.startsWith('react/')));
		assert.ok('react/rules-of-hooks' in react.rules);
		assert.ok('house/arrow-function-components' in react.rules);
	});

	it('extending oxlint-react loads the house and anti-slop plugins', () => {
		const bad = lint('bad.tsx');
		assert.equal(bad.status, 1);
		assert.match(bad.stdout, /house\(no-iife\)/);
		assert.match(bad.stdout, /anti-slop\(no-reflect-apply\)/);
	});

	it('a clean file passes', () => {
		const good = lint('good.tsx');
		assert.doesNotMatch(good.stdout, /\b[1-9]\d* (errors?|warnings?)\b/);
		assert.equal(good.status, 0);
	});
});
