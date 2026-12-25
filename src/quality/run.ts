import process from 'node:process';

import { checkBaselineNotRaised, checkFunctionCap, checkPrSize, checkRatchet, countSizedLines, OWNER_LABEL, parseRenames, parseTouches, SIZE_LABEL } from './checks.ts';
import { measureCommit, readSnapshot } from './coderot.ts';
import { baselineOf, loadConfig, readConfigAt, type QualityConfig } from './config.ts';
import { baseRef, git, localBase, mergeParent, policyFor, readEvent, repoRoot, resolveBase } from './git.ts';
import { assertCoverage, assertSnapshot, measureZones, toBaselineZones, type CoderotSnapshot } from './snapshot.ts';

export interface QualityOptions {
	cwd?: string;
	configPath?: string;
}

/**
 * `conventions quality`: the PublyApp ratchet, generalised by `quality.config.json`.
 * Measurement is local only (`coderot analyze`, never `coderot ci`); nothing leaves the machine.
 */
export const runQuality = (options: QualityOptions = {}): number => {
	const cwd = options.cwd ?? process.cwd();
	const configPath = options.configPath ?? 'quality.config.json';
	const root = repoRoot(cwd);
	const headConfig = loadConfig(root, configPath);
	const event = readEvent();
	const base = resolveBase(event, root, headConfig.baseBranch);
	const policy = policyFor(process.env.GITHUB_EVENT_NAME);
	const local = process.env.GITHUB_EVENT_NAME === undefined;
	const labels = [
		...(event.pull_request?.labels ?? []).map((label) => label.name),
		...(local && process.env.QUALITY_SIZE_EXCEPTION ? [SIZE_LABEL] : []),
	];

	// Zones come from the base revision, so a PR cannot stop judging a zone it is measured with.
	// Thresholds are the head ones and may only rise when the owner approved it (checked below).
	const tip =
		localBase(event) ??
		mergeParent(event, root) ??
		baseRef(event, headConfig.baseBranch);
	const baseConfig: QualityConfig | null = policy.baseline
		? readConfigAt(root, tip, configPath)
		: null;
	const scope = baseConfig ?? headConfig;
	const baseline = baselineOf(headConfig);

	const snapshot = readSnapshot(root) as CoderotSnapshot;
	assertSnapshot(snapshot, scope);
	assertCoverage(git(['ls-files'], root).split('\n'), snapshot, scope);
	const measured = toBaselineZones(measureZones(snapshot, scope), scope);
	console.log(JSON.stringify(measured));

	const queueIntro =
		process.env.GITHUB_EVENT_NAME === 'merge_group' && !baseConfig;
	// Measured only when a touched function is above the cap; a base equal to HEAD reuses the scanned tree.
	const loadBase = (): CoderotSnapshot =>
		git(['rev-parse', base], root).trim() === git(['rev-parse', 'HEAD'], root).trim()
			? snapshot
			: measureCommit(base, root);
	// Unquoted numstat paths: parseRenames/countSizedLines read them raw.
	const numstat = git(['-c', 'core.quotePath=false', 'diff', '--numstat', '-M', base, 'HEAD'], root);
	const renames = parseRenames(numstat);
	const errors = [
		...(policy.baseline
			? checkBaselineNotRaised(
					baseConfig ? baselineOf(baseConfig) : null,
					baseline,
					queueIntro ? [OWNER_LABEL] : labels,
				)
			: []),
		...checkRatchet(measured, baseline),
		...checkFunctionCap(
			snapshot,
			parseTouches(git(['diff', '-U0', '-M', base, 'HEAD'], root)),
			baseline,
			scope,
			loadBase,
			renames,
		),
		...(policy.size
			? checkPrSize(
					countSizedLines(numstat, scope),
					labels,
					baseline,
				)
			: []),
	];
	for (const error of errors) {
		console.error(error);
	}
	return errors.length === 0 ? 0 : 1;
};
