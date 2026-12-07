import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const run = (cmd: string, args: string[], cwd: string) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });

// Consumer view: the packed tarball extracted OUTSIDE the repo (no ancestor node_modules), so a plugin
// importing an undeclared runtime package fails here like it would for a real consumer.
it('the packed package loads the house and anti-slop plugins in a bare project', () => {
	const tmp = mkdtempSync(join(tmpdir(), 'conventions-pack-'));
	try {
		const packed = run('npm', ['pack', '--ignore-scripts', '--pack-destination', tmp], root);
		assert.equal(packed.status, 0, packed.stderr);
		const tgz = readdirSync(tmp).find((f) => f.endsWith('.tgz'))!;
		const pkg = join(tmp, 'project/node_modules/@radandevist/conventions');
		const extract = run('sh', ['-c', `mkdir -p ${pkg} && tar -xzf ${join(tmp, tgz)} -C ${pkg} --strip-components=1`], tmp);
		assert.equal(extract.status, 0, extract.stderr);
		const project = join(tmp, 'project');
		writeFileSync(join(project, '.oxlintrc.json'), JSON.stringify({ extends: ['./node_modules/@radandevist/conventions/lint/oxlint-react.json'] }));
		cpSync(join(root, 'test/lint/fixtures/bad.tsx'), join(project, 'bad.tsx'));
		const oxlint = join(root, 'node_modules/.bin/oxlint');
		const res = run(oxlint, ['-c', '.oxlintrc.json', 'bad.tsx'], project);
		assert.doesNotMatch(res.stderr + res.stdout, /Failed to (load|parse)/);
		assert.match(res.stdout, /house\(no-iife\)/);
		assert.match(res.stdout, /anti-slop\(no-reflect-apply\)/);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
});
