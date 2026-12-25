import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { countSizedLines } from '../src/quality/checks.ts';
import { readConfigAt } from '../src/quality/config.ts';
import { baseRef, policyFor, resolveBase } from '../src/quality/git.ts';
import { config, configObject } from './helpers.ts';

const git = (cwd: string, ...args: string[]): string => {
	const result = spawnSync(
		'git',
		[
			'-c',
			'user.name=t',
			'-c',
			'user.email=t@t',
			'-c',
			'commit.gpgsign=false',
			...args,
		],
		{ cwd, encoding: 'utf8' },
	);
	if (result.status !== 0) {
		throw new Error(result.stderr);
	}
	return result.stdout.trim();
};
const write = (cwd: string, file: string, body: string): void =>
	fs.writeFileSync(path.join(cwd, file), body);
const lines = (count: number, tag: string): string =>
	Array.from(
		{ length: count },
		(_, index) => 'export const ' + tag + index + ' = ' + index + ';',
	).join('\n') + '\n';
const commit = (cwd: string, message: string): string => {
	git(cwd, 'add', '-A');
	git(cwd, 'commit', '-q', '-m', message);
	return git(cwd, 'rev-parse', 'HEAD');
};
const init = (): string => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-git-'));
	git(dir, 'init', '-q', '-b', 'develop');
	return dir;
};
const sized = (cwd: string, base: string): number =>
	countSizedLines(
		git(cwd, 'diff', '--numstat', '-M', base, 'HEAD'),
		config(),
	);

const withRepo = (body: (dir: string) => void): void => {
	const dir = init();
	try {
		body(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
};

test('takes the base from the event, not a hardcoded branch', () => {
	assert.equal(baseRef({ pull_request: { base: { sha: 'abc' } } }), 'abc');
	assert.equal(baseRef({ merge_group: { base_sha: 'def' } }), 'def');
	assert.equal(baseRef({}), 'origin/develop');
});

test('counts only the PR lines when base.sha is stale and HEAD is the merge checkout', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		const staleBase = commit(dir, 'base');
		write(dir, 'merged.ts', lines(719, 'm'));
		const developTip = commit(dir, 'merged elsewhere');
		git(dir, 'checkout', '-q', '-b', 'pr', staleBase);
		write(dir, 'pr.ts', lines(591, 'p'));
		const prHead = commit(dir, 'pr');
		git(dir, 'checkout', '-q', 'develop');
		git(dir, 'merge', '--no-ff', '-q', '-m', 'Merge pr into develop', 'pr');
		const event = {
			pull_request: { base: { sha: staleBase }, head: { sha: prHead } },
		};
		assert.equal(sized(dir, staleBase), 1310);
		assert.equal(resolveBase(event, dir), developTip);
		assert.equal(sized(dir, resolveBase(event, dir)), 591);
	});
});

test('keeps the merge-base against base.sha when HEAD is not a merge commit', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		const staleBase = commit(dir, 'base');
		write(dir, 'merged.ts', lines(719, 'm'));
		commit(dir, 'merged elsewhere');
		git(dir, 'checkout', '-q', '-b', 'pr', staleBase);
		write(dir, 'pr.ts', lines(591, 'p'));
		const prHead = commit(dir, 'pr');
		assert.equal(
			resolveBase(
				{ pull_request: { base: { sha: staleBase }, head: { sha: prHead } } },
				dir,
			),
			staleBase,
		);
		assert.equal(sized(dir, staleBase), 591);
	});
});

test('does not trust HEAD^1 when HEAD^2 is not the PR head', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		const staleBase = commit(dir, 'base');
		write(dir, 'merged.ts', lines(20, 'd'));
		const developTip = commit(dir, 'merged elsewhere');
		git(dir, 'checkout', '-q', '-b', 'pr', staleBase);
		write(dir, 'pr.ts', lines(500, 'p'));
		commit(dir, 'pr work');
		git(dir, 'merge', '--no-ff', '-q', '-m', 'Merge develop into pr', 'develop');
		const prHead = git(dir, 'rev-parse', 'HEAD');
		const event = {
			pull_request: { base: { sha: staleBase }, head: { sha: prHead } },
		};
		assert.equal(resolveBase(event, dir), staleBase);
		assert.notEqual(resolveBase(event, dir), developTip);
		assert.equal(sized(dir, resolveBase(event, dir)), 520);
	});
});

test('uses HEAD^1 for a stacked base branch', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		commit(dir, 'base');
		git(dir, 'checkout', '-q', '-b', 'feat-a');
		write(dir, 'a.ts', lines(50, 'a'));
		const stackedBase = commit(dir, 'feat a');
		git(dir, 'checkout', '-q', '-b', 'feat-b');
		write(dir, 'b.ts', lines(30, 'b'));
		const prHead = commit(dir, 'feat b');
		git(dir, 'checkout', '-q', 'feat-a');
		git(dir, 'merge', '--no-ff', '-q', '-m', 'Merge feat-b', 'feat-b');
		const event = {
			pull_request: { base: { sha: stackedBase }, head: { sha: prHead } },
		};
		assert.equal(resolveBase(event, dir), stackedBase);
		assert.equal(sized(dir, stackedBase), 30);
	});
});

test('keeps the merge-base for a merge_group and disables the size check there', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		const baseSha = commit(dir, 'base');
		git(dir, 'checkout', '-q', '-b', 'pr');
		write(dir, 'pr.ts', lines(5, 'p'));
		commit(dir, 'pr');
		git(dir, 'checkout', '-q', 'develop');
		git(dir, 'merge', '--no-ff', '-q', '-m', 'Merge pr', 'pr');
		assert.equal(
			resolveBase({ merge_group: { base_sha: baseSha } }, dir),
			baseSha,
		);
		assert.equal(policyFor('merge_group').size, false);
	});
});

test('throws when the base cannot be resolved', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		commit(dir, 'base');
		assert.throws(
			() =>
				resolveBase(
					{ pull_request: { base: { sha: 'deadbeef' } } },
					dir,
				),
			/merge-base/,
		);
	});
});

test('honours QUALITY_BASE without touching git, but a PR event base wins', () => {
	process.env.QUALITY_BASE = 'origin/develop';
	try {
		assert.equal(resolveBase({}, os.tmpdir()), 'origin/develop');
		assert.throws(
			() => resolveBase({ pull_request: { base: { sha: 'deadbeef' } } }, os.tmpdir()),
			/merge-base|failed/,
		);
	} finally {
		delete process.env.QUALITY_BASE;
	}
});

test('readConfigAt: null when absent, parsed when present, throws on an unreadable base', () => {
	withRepo((dir) => {
		git(dir, 'commit', '-q', '--allow-empty', '-m', 'a');
		assert.equal(readConfigAt(dir, 'HEAD', 'quality.config.json'), null);
		const body = JSON.stringify(configObject());
		write(dir, 'quality.config.json', body);
		commit(dir, 'b');
		assert.deepEqual(
			readConfigAt(dir, 'HEAD', 'quality.config.json'),
			JSON.parse(body),
		);
		assert.equal(readConfigAt(dir, 'HEAD~1', 'quality.config.json'), null);
		assert.throws(
			() => readConfigAt(dir, 'deadbeef', 'quality.config.json'),
			/cannot read/,
		);
	});
});

test('baseBranch is the diff base when no event and no QUALITY_BASE', () => {
	withRepo((dir) => {
		delete process.env.QUALITY_BASE;
		write(dir, 'base.ts', 'export const base = 1;\n');
		const tip = commit(dir, 'base');
		git(dir, 'branch', 'trunk');
		write(dir, 'x.ts', 'export const x = 1;\n');
		commit(dir, 'work');
		assert.equal(resolveBase({}, dir, 'trunk'), tip);
		assert.equal(baseRef({}, 'trunk'), 'trunk');
		assert.equal(baseRef({ pull_request: { base: { sha: 'abc' } } }, 'trunk'), 'abc');
	});
});
