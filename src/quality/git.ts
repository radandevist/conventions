import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import process from 'node:process';

/** Runs a command and fails with its combined output: a silent partial run is never acceptable. */
export const run = (cmd: string, args: string[], cwd: string): string => {
	const result = spawnSync(cmd, args, {
		cwd,
		encoding: 'utf8',
		maxBuffer: 512 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	if (result.error || result.status !== 0) {
		throw new Error(
			cmd +
				' ' +
				args.join(' ') +
				' failed:\n' +
				(result.error ?? '') +
				result.stderr +
				result.stdout,
		);
	}
	return result.stdout;
};

export const git = (args: string[], cwd: string): string =>
	run('git', args, cwd);

export const repoRoot = (cwd: string): string =>
	git(['rev-parse', '--show-toplevel'], cwd).trim();

export interface EventPayload {
	pull_request?: {
		base?: { sha?: string };
		head?: { sha?: string };
		labels?: { name: string }[];
	};
	merge_group?: { base_sha?: string };
}

export const readEvent = (): EventPayload => {
	const eventPath = process.env.GITHUB_EVENT_PATH;
	if (!eventPath) {
		return {};
	}
	if (!fs.existsSync(eventPath)) {
		throw new Error('GITHUB_EVENT_PATH does not exist: ' + eventPath);
	}
	return JSON.parse(fs.readFileSync(eventPath, 'utf8')) as EventPayload;
};

/** The branch the PR targets (event base sha), not a hardcoded branch. */
export const baseRef = (event: EventPayload): string =>
	event.pull_request?.base?.sha ??
	event.merge_group?.base_sha ??
	'origin/develop';

/**
 * A pull_request checkout of refs/pull/N/merge is a synthetic merge: HEAD^1 is the target tip and
 * HEAD^2 the PR head. A PR head that is itself a merge commit also has two parents, so HEAD^1 is
 * only trusted when HEAD^2 is the event head.
 */
export const mergeParent = (
	event: EventPayload,
	cwd: string,
): string | null => {
	const head = event.pull_request?.head?.sha;
	if (!event.pull_request?.base?.sha || !head) {
		return null;
	}
	const parents = git(['rev-list', '--parents', '-n', '1', 'HEAD'], cwd)
		.trim()
		.split(' ');
	return parents.length === 3 && parents[2] === head ? parents[1] : null;
};

/** Diff base: the commit the checkout was actually built on (QUALITY_BASE overrides it). */
export const resolveBase = (event: EventPayload, cwd: string): string => {
	if (process.env.QUALITY_BASE) {
		return process.env.QUALITY_BASE;
	}
	const merge = mergeParent(event, cwd);
	if (merge) {
		return merge;
	}
	const base = git(['merge-base', 'HEAD', baseRef(event)], cwd).trim();
	if (!base) {
		throw new Error('cannot resolve a diff base against ' + baseRef(event));
	}
	return base;
};

/** Baseline-not-raised runs on the PR event and in the merge queue; size on PRs and locally. */
export const policyFor = (eventName?: string) => ({
	baseline: eventName === 'pull_request' || eventName === 'merge_group',
	size: eventName === undefined || eventName === 'pull_request',
});
