import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import type { CoderotSnapshot } from './snapshot.ts';

/**
 * The measurement tool is pinned by version AND by one SHA-256 over every file of the installed
 * package (sorted relative paths + bytes). The package ships this exact build as a bundled
 * dependency, so a consumer's lockfile cannot resolve another coderot or another version of its
 * closure.
 */
export const CODEROT_VERSION = '1.5.0';
export const CODEROT_TREE_SHA256 =
	'87c39d527df121ed4f84227529715ca1e8a47f29ac1ecb2053d00753f0f8b152';

const here = path.dirname(fileURLToPath(import.meta.url));
/** src/quality or dist/quality -> package root. */
export const packageRoot = path.resolve(here, '..', '..');
/** Published tarball: the vendored, pinned closure. Dev install: node_modules. */
export const coderotDir = fs.existsSync(
	path.join(packageRoot, 'vendor/node_modules/@coderot-ai/cli'),
)
	? path.join(packageRoot, 'vendor/node_modules/@coderot-ai/cli')
	: path.join(packageRoot, 'node_modules/@coderot-ai/cli');
const coderotBin = path.join(coderotDir, 'dist/coderot.js');

const packageFiles = (dir: string, rel = ''): string[] =>
	fs
		.readdirSync(path.join(dir, rel), { withFileTypes: true })
		.filter((entry) => rel + entry.name !== 'node_modules/.bin')
		.flatMap((entry) =>
			entry.isDirectory()
				? packageFiles(dir, rel + entry.name + '/')
				: [rel + entry.name],
		)
		.sort();

export const hashPackageTree = (dir: string): string => {
	const hash = createHash('sha256');
	for (const rel of packageFiles(dir)) {
		hash.update(rel + '\0').update(fs.readFileSync(path.join(dir, rel)));
		hash.update('\0');
	}
	return hash.digest('hex');
};

export const assertCoderotIntegrity = (dir = coderotDir): void => {
	if (!fs.existsSync(path.join(dir, 'package.json'))) {
		throw new Error(
			'@coderot-ai/cli is missing from the package (expected the bundled copy at ' +
				dir +
				'); run pnpm install',
		);
	}
	const manifest = JSON.parse(
		fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
	) as { version?: string };
	if (
		manifest.version !== CODEROT_VERSION ||
		hashPackageTree(dir) !== CODEROT_TREE_SHA256
	) {
		throw new Error(
			'@coderot-ai/cli is not the pinned ' +
				CODEROT_VERSION +
				' build (version or file hash differs): refusing to trust its output',
		);
	}
};

/**
 * npm/pnpm pack artifacts lose the executable bit of the bundled jscpd Rust binary (stored 0644),
 * so restore it before coderot spawns it. Only our own bundled copy is touched.
 */
export const ensureJscpdExecutable = (root = packageRoot): void => {
	if (process.platform === 'win32') {
		return;
	}
	for (const modules of [
		path.join(root, 'vendor/node_modules'),
		path.join(root, 'node_modules'),
	]) {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(modules, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (!entry.name.startsWith('jscpd-')) {
				continue;
			}
			const binary = path.join(modules, entry.name, 'bin', 'jscpd');
			if (!fs.existsSync(binary)) {
				continue;
			}
			const mode = fs.statSync(binary).mode;
			if ((mode & 0o111) === 0) {
				try {
					fs.chmodSync(binary, mode | 0o755);
				} catch (error) {
					throw new Error(
						'cannot make the bundled jscpd binary executable (' +
							binary +
							'): ' +
							(error as Error).message,
					);
				}
			}
		}
	}
};

/** Runs the pinned `coderot analyze` (local mode only, nothing sent) in `cwd` and returns its snapshot. */
const analyze = (cwd: string): CoderotSnapshot => {
	assertCoderotIntegrity();
	ensureJscpdExecutable();
	const out = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-quality-'));
	try {
		const result = spawnSync(
			process.execPath,
			[coderotBin, 'analyze', '--since-commit', 'HEAD', '--out', out],
			{
				cwd,
				encoding: 'utf8',
				maxBuffer: 512 * 1024 * 1024,
				timeout: 10 * 60 * 1000,
			},
		);
		if (result.error || result.status !== 0) {
			throw new Error(
				'coderot analyze failed:\n' +
					(result.error ?? '') +
					result.stderr +
					result.stdout,
			);
		}
		const dir = path.join(out, 'snapshots');
		const names = fs
			.readdirSync(dir)
			.filter((name) => name.endsWith('.json'))
			.sort();
		if (names.length === 0) {
			throw new Error('coderot produced no snapshot');
		}
		return JSON.parse(
			fs.readFileSync(path.join(dir, names[0]), 'utf8'),
		) as CoderotSnapshot;
	} finally {
		fs.rmSync(out, { recursive: true, force: true });
	}
};

export const readSnapshot = (root: string): unknown => analyze(root);

/**
 * Measures another commit with the same pinned tool in a throwaway worktree (local, nothing leaves the
 * machine). Only called when a touched function sits above the cap.
 */
export const measureCommit = (rev: string, root: string): CoderotSnapshot => {
	const worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-base-'));
	try {
		spawnSync('git', ['worktree', 'add', '--detach', '--quiet', worktree, rev], {
			cwd: root,
		});
		return analyze(worktree);
	} finally {
		spawnSync('git', ['worktree', 'remove', '--force', worktree], { cwd: root });
		fs.rmSync(worktree, { recursive: true, force: true });
		spawnSync('git', ['worktree', 'prune'], { cwd: root });
	}
};
