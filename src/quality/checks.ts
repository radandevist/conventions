import type { Baseline, QualityConfig, ZoneBaseline } from './config.ts';
import type { CoderotFunction, CoderotSnapshot } from './snapshot.ts';
import { classifyPath, isSizeExempt } from './zones.ts';

/** Owner-only controls: constants here, never in a file a PR can edit. */
export const SIZE_LABEL = 'size-exception';
export const OWNER_LABEL = 'quality-baseline-exception';

const KEYS = ['complexityPer1k', 'duplicationPer1k'] as const;

const zoneNums = (
	zones: Record<string, ZoneBaseline>,
): Record<string, number> =>
	Object.fromEntries(
		Object.keys(zones).flatMap((zone) =>
			KEYS.map((key) => [zone + '.' + key, zones[zone][key]]),
		),
	);

/** Ratchet: every zone metric must stay <= committed baseline + tolerance. */
export const checkRatchet = (
	measured: Record<string, ZoneBaseline>,
	baseline: Baseline,
): string[] => {
	const limit = zoneNums(baseline.zones);
	const now = zoneNums(measured);
	// A zone the PR adds (or renames) is not measured yet: zones come from the base revision. It is judged
	// from the next PR on, once it exists on the base branch.
	return Object.keys(limit)
		.filter((key) => key in now)
		.filter((key) => !(now[key] <= limit[key] + baseline.tolerancePer1k))
		.map(
			(key) =>
				'RATCHET ' +
				key +
				': ' +
				now[key] +
				' > baseline ' +
				limit[key] +
				' (+' +
				baseline.tolerancePer1k +
				' tolerance). Reduce complexity/duplication in this zone; never raise the baseline without an owner exception.',
		);
};

const waiverKey = (waiver: { path: string; name: string }): string =>
	waiver.path + '::' + waiver.name;

const thresholds = (baseline: Baseline): Map<string, number> =>
	new Map([
		['functionCap', baseline.functionCap],
		['prSizeMaxLines', baseline.prSizeMaxLines],
		['tolerancePer1k', baseline.tolerancePer1k],
		...Object.entries(zoneNums(baseline.zones)),
	]);

/** The PR baseline may only get stricter than the base branch's (owner label aside). */
export const checkBaselineNotRaised = (
	before: Baseline | null,
	after: Baseline,
	labels: string[],
): string[] => {
	if (labels.includes(OWNER_LABEL)) {
		return [];
	}
	if (!before) {
		return [
			'BASELINE introduced: the base branch has no quality.config.json; only the owner can allow it with the "' +
				OWNER_LABEL +
				'" label: add the owner label "' +
				OWNER_LABEL +
				'" to introduce the first baseline.',
		];
	}
	const was = thresholds(before);
	const now = thresholds(after);
	const known = new Set(before.exceptions.map(waiverKey));
	// Only approvals added by this PR count: a stale entry cannot re-authorize a later raise.
	const old = new Set(before.ownerApproved);
	const approved = new Set(after.ownerApproved.filter((entry) => !old.has(entry)));
	const raised = [
		...[...was]
			.filter(([key, value]) => (now.get(key) ?? 0) > value)
			.map(([key, value]) => ({
				id: key + '=' + now.get(key),
				text: key + ' ' + value + ' -> ' + now.get(key),
			})),
		// Removing a zone or a threshold would stop judging it: that is a loosening, not a cleanup.
		...[...was.keys()]
			.filter((key) => !now.has(key))
			.map((key) => ({
				id: key + '=removed',
				text: key + ' removed',
			})),
		...after.exceptions
			.filter((waiver) => !known.has(waiverKey(waiver)))
			.map((waiver) => ({
				id: 'exception:' + waiverKey(waiver),
				text: 'new exception ' + waiverKey(waiver),
			})),
	].filter((raise) => !approved.has(raise.id));
	return raised.map(
		(raise) =>
			'BASELINE raised (' +
			raise.text +
			'). A baseline never rises; only the owner can allow it: the "' +
			OWNER_LABEL +
			'" label on the PR, or "' +
			raise.id +
			'" in ownerApproved (CODEOWNERS review).',
	);
};

export interface Touch {
	start: number;
	end: number;
	/** Pure deletion between lines start and end: only touches a function spanning both. */
	between: boolean;
	/** Pure deletion of only blank/comment lines: no function is modified. */
	trivial?: boolean;
}

const GIT_ESCAPES = new Map<string, number>([
	['a', 7],
	['b', 8],
	['t', 9],
	['n', 10],
	['v', 11],
	['f', 12],
	['r', 13],
	['"', 34],
	['\\', 92],
]);

/** Git quotes paths with non-ASCII, control or quote characters as C-style octal escapes. */
const unquoteGitPath = (quoted: string): string => {
	const bytes: number[] = [];
	for (let i = 1; i < quoted.length - 1; i++) {
		if (quoted[i] !== '\\') {
			// One code point, not one UTF-16 unit: an emoji is two units.
			const char = String.fromCodePoint(quoted.codePointAt(i) ?? 0);
			bytes.push(...Buffer.from(char));
			i += char.length - 1;
			continue;
		}
		const octal = quoted.slice(i + 1, i + 4);
		if (/^[0-7]{3}$/.test(octal)) {
			bytes.push(Number.parseInt(octal, 8));
			i += 3;
			continue;
		}
		const escaped = GIT_ESCAPES.get(quoted[i + 1]);
		if (escaped === undefined) {
			throw new Error('cannot decode a quoted diff path: ' + quoted);
		}
		bytes.push(escaped);
		i += 1;
	}
	return Buffer.from(bytes).toString('utf8');
};

/** New path of one `+++` header, or null for `/dev/null`; an unreadable path fails instead of skipping it. */
const diffPath = (line: string): string | null => {
	const spec = line.slice(4);
	if (spec === '/dev/null') {
		return null;
	}
	let text = spec;
	if (spec.startsWith('"')) {
		const close = spec.lastIndexOf('"');
		const rest = spec.slice(close + 1);
		if (close < 1 || (rest !== '' && rest !== '\t')) {
			throw new Error('cannot parse the changed path in ' + line);
		}
		text = unquoteGitPath(spec.slice(0, close + 1));
	} else if (text.endsWith('\t')) {
		// git appends a tab when the name contains a space
		text = text.slice(0, -1);
	}
	if (!text.startsWith('b/') || text.length === 2) {
		throw new Error('cannot parse the changed path in ' + line);
	}
	return text.slice(2);
};

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

const hunkToTouch = (line: string): Touch | null => {
	const match = HUNK.exec(line);
	if (!match) {
		return null;
	}
	const start = Number(match[1]);
	const count = match[2] === undefined ? 1 : Number(match[2]);
	if (count === 0) {
		return { start, end: start + 1, between: true };
	}
	return { start, end: start + count - 1, between: false };
};

/** Parses `git diff -U0` output into touched new-file line ranges per path. */
export const parseTouches = (diff: string): Map<string, Touch[]> => {
	const touches = new Map<string, Touch[]>();
	let current: Touch[] = [];
	let deletion: Touch | undefined;
	for (const line of diff.split('\n')) {
		const touch = hunkToTouch(line);
		if (line.startsWith('+++ ')) {
			current = [];
			const file = diffPath(line);
			if (file !== null) {
				touches.set(file, current);
			}
		} else if (touch) {
			deletion = touch.between ? { ...touch } : undefined;
			current.push(deletion ?? touch);
		} else if (deletion && line.startsWith('-')) {
			// trivial only when every deleted line is blank or a comment
			const blank = /^-\s*(\/\/|\/\*|\*|#|$)/.test(line);
			deletion.trivial = deletion.trivial !== false && blank;
		}
	}
	return touches;
};

/** Innermost function whose body holds the line: a nested function is judged alone. */
const ownerOf = (
	functions: CoderotFunction[],
	line: number,
): CoderotFunction | undefined =>
	functions
		.filter((fn) => line >= fn.start && line <= fn.end)
		.sort((a, b) => a.end - a.start - (b.end - b.start))[0];

const touchedLines = (touch: Touch): number[] => {
	if (touch.between) {
		return touch.trivial ? [] : [touch.start, touch.end];
	}
	return Array.from(
		{ length: touch.end - touch.start + 1 },
		(_, index) => touch.start + index,
	);
};

/** Functions of one file whose own body holds a touched line. */
const touchedFunctions = (
	functions: CoderotFunction[],
	touches: Touch[],
): CoderotFunction[] => {
	const lines = touches.flatMap(touchedLines);
	const owners = new Set<CoderotFunction>();
	for (const line of lines) {
		const owner = ownerOf(functions, line);
		if (owner) {
			owners.add(owner);
		}
	}
	return [...owners];
};

/** Base-tree snapshot, loaded at most once and only when a touched function is above the cap. */
export type BaseLoader = () => CoderotSnapshot;

const EMPTY_BASE: CoderotSnapshot = { files: [], blobs: {} };

const nameCount = (fns: CoderotFunction[], name: string): number =>
	fns.filter((fn) => fn.name === name).length;

/**
 * Base complexity of a head function, or undefined when it cannot be identified: same file (renames
 * followed), and its name unique in both trees (two overloads cannot be told apart, so they fail closed).
 */
const baseComplexity = (
	head: CoderotFunction[],
	snapshot: CoderotSnapshot,
	file: string,
	fn: CoderotFunction,
): number | undefined => {
	const found = snapshot.files.find((entry) => entry.path === file);
	const blob = found ? snapshot.blobs[found.blob] : undefined;
	if (!blob || nameCount(head, fn.name) !== 1) {
		return undefined;
	}
	const same = blob.functions.filter((other) => other.name === fn.name);
	return same.length === 1 ? same[0].cognitive : undefined;
};

/** A function above the cap passes only if it existed at the base and went strictly down. */
const verdict = (fn: CoderotFunction, was: number | undefined, cap: number) =>
	fn.cognitive <= cap
		? 'ok'
		: was !== undefined && was > cap && fn.cognitive < was
			? 'ok'
			: was !== undefined && was > cap
				? 'not-lowered'
				: 'new-over-cap';

export const checkFunctionCap = (
	snapshot: CoderotSnapshot,
	touches: Map<string, Touch[]>,
	baseline: Baseline,
	config: QualityConfig,
	base: BaseLoader = () => EMPTY_BASE,
	/** New path -> old path, from `git diff --numstat -M`: a renamed file keeps its base functions. */
	renames: Map<string, string> = new Map(),
): string[] => {
	let baseSnap: CoderotSnapshot | undefined;
	return snapshot.files.flatMap((file) => {
		const fileTouches = touches.get(file.path);
		const blob = snapshot.blobs[file.blob];
		if (!fileTouches || !blob || !classifyPath(file.path, config)) {
			return [];
		}
		const waived = (fn: CoderotFunction) =>
			baseline.exceptions.some(
				(waiver) => waiverKey(waiver) === file.path + '::' + fn.name,
			);
		// A waiver covers the functions that existed, never a new overload above the cap.
		const waivedNames = [
			...new Set(
				blob.functions
					.filter((fn) => fn.cognitive > baseline.functionCap && waived(fn))
					.map((fn) => fn.name),
			),
		];
		const grown = waivedNames.flatMap((name) => {
			baseSnap ??= base();
			const found = baseSnap.files.find(
				(entry) => entry.path === (renames.get(file.path) ?? file.path),
			);
			const before = (found ? baseSnap.blobs[found.blob]?.functions ?? [] : []).filter(
				(fn) => fn.name === name && fn.cognitive > baseline.functionCap,
			).length;
			const now = blob.functions.filter(
				(fn) => fn.name === name && fn.cognitive > baseline.functionCap,
			).length;
			return now > before
				? [
						'FUNCTION ' +
							file.path +
							' ' +
							name +
							': ' +
							now +
							' functions above the cap ' +
							baseline.functionCap +
							' (was ' +
							before +
							'). An exception never covers a new function above the cap.',
					]
				: [];
		});
		return [...grown, ...touchedFunctions(blob.functions, fileTouches)
			.filter(
				(fn) =>
					fn.cognitive > baseline.functionCap && !waived(fn),
			)
			.flatMap((fn) => {
				baseSnap ??= base();
				const was = baseComplexity(
					blob.functions,
					baseSnap,
					renames.get(file.path) ?? file.path,
					fn,
				);
				const result = verdict(fn, was, baseline.functionCap);
				if (result === 'ok') {
					return [];
				}
				const where =
					'FUNCTION ' + file.path + ':' + fn.start + ' ' + fn.name + ': cognitive complexity ';
				return result === 'not-lowered'
					? [
							where +
								fn.cognitive +
								' (was ' +
								was +
								') > ' +
								baseline.functionCap +
								'. A function above the cap must go down in every PR that touches it.',
						]
					: [
							where +
								fn.cognitive +
								' > ' +
								baseline.functionCap +
								'. A new or modified function must be <= ' +
								baseline.functionCap +
								': split it.',
						];
			})];
	});
};

/** `git diff --numstat -M` prints renames as `a => b` or `d/{a => b}/x`: keep the new path. */
export const renamedTo = (name: string): string =>
	name
		.replace(/\{[^{}]* => ([^{}]*)\}/, '$1')
		.replace(/^.* => /, '')
		.replace('//', '/');

/** Old path of the same numstat name. */
const renamedFrom = (name: string): string =>
	name
		.replace(/\{([^{}]*) => [^{}]*\}/, '$1')
		.replace(/ => .*$/, '')
		.replace('//', '/');

/** New path -> old path of every rename in `git diff --numstat -M` output. */
export const parseRenames = (numstat: string): Map<string, string> =>
	new Map(
		numstat
			.split('\n')
			.map((line) => line.split('\t').slice(2).join('\t'))
			.filter((name) => name.includes(' => '))
			.map((name): [string, string] => [renamedTo(name), renamedFrom(name)]),
	);

/** Only added lines count: deleting code is cheap to review and must never push a PR over the budget. */
export const countSizedLines = (
	numstat: string,
	config: QualityConfig,
): number => {
	let total = 0;
	for (const line of numstat.split('\n')) {
		const [added, , ...rest] = line.split('\t');
		const file = renamedTo(rest.join('\t'));
		if (!file || isSizeExempt(file, config) || added === '-') {
			continue;
		}
		total += Number(added);
	}
	return total;
};

export const checkPrSize = (
	lines: number,
	labels: string[],
	baseline: Baseline,
): string[] => {
	if (lines <= baseline.prSizeMaxLines || labels.includes(SIZE_LABEL)) {
		return [];
	}
	return [
		'SIZE ' +
			lines +
			' added lines (excluding tests, generated files, migrations, lockfiles, snapshots) > ' +
			baseline.prSizeMaxLines +
			'. Split the PR; only the owner may allow it with the "' +
			SIZE_LABEL +
			'" label.',
	];
};
