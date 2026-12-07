import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	checkBaselineNotRaised,
	checkFunctionCap,
	checkPrSize,
	checkRatchet,
	countSizedLines,
	OWNER_LABEL,
	parseRenames,
	parseTouches,
	renamedTo,
	SIZE_LABEL,
} from '../src/quality/checks.ts';
import { baselineOf, type Baseline } from '../src/quality/config.ts';
import { policyFor } from '../src/quality/git.ts';
import {
	assertCoverage,
	assertSnapshot,
	measureZones,
	toBaselineZones,
} from '../src/quality/snapshot.ts';
import { config, snapshot, zone } from './helpers.ts';

const baseline = (): Baseline => baselineOf(config());

const diff = (hunk: string, file = 'apps/api/Modules/A.cs') =>
	parseTouches(
		'diff --git a/' +
			file +
			' b/' +
			file +
			'\n--- a/' +
			file +
			'\n+++ b/' +
			file +
			'\n' +
			hunk +
			'\n',
	);

test('measureZones sums complexity and merges overlapping clone ranges', () => {
	const metrics = measureZones(
		snapshot([{ name: 'f', start: 1, end: 5, cognitive: 7 }]),
		config(),
	);
	assert.deepEqual(metrics.api, { sloc: 100, cognitive: 7, duplicated: 14 });
	assert.deepEqual(toBaselineZones(metrics, config()).api, {
		complexityPer1k: 70,
		duplicationPer1k: 140,
	});
});

test('the ratchet passes within tolerance and fails above it', () => {
	const ok = {
		...baseline().zones,
		api: { complexityPer1k: 10.5, duplicationPer1k: 20 },
	};
	assert.deepEqual(checkRatchet(ok, baseline()), []);
	const bad = {
		...baseline().zones,
		api: { complexityPer1k: 10.6, duplicationPer1k: 20 },
	};
	assert.equal(checkRatchet(bad, baseline()).length, 1);
	const nan = {
		...baseline().zones,
		api: { complexityPer1k: Number.NaN, duplicationPer1k: 1 },
	};
	assert.equal(checkRatchet(nan, baseline()).length, 1);
});

test('a zone the PR adds is not judged until it exists on the base branch', () => {
	const added = baseline();
	added.zones.newZone = { complexityPer1k: 1, duplicationPer1k: 1 };
	// Measured with the base zones: the new zone has no value yet.
	assert.deepEqual(checkRatchet(baseline().zones, added), []);
});

test('flags a touched function above the cap, ignores untouched ones', () => {
	const current = config();
	const snap = snapshot([
		{ name: 'big', start: 10, end: 30, cognitive: 16 },
		{ name: 'ok', start: 40, end: 50, cognitive: 15 },
	]);
	assert.equal(
		checkFunctionCap(snap, diff('@@ -12,0 +12,2 @@'), baseline(), current)
			.length,
		1,
	);
	assert.deepEqual(
		checkFunctionCap(snap, diff('@@ -45 +45 @@'), baseline(), current),
		[],
	);
	assert.deepEqual(
		checkFunctionCap(snap, diff('@@ -60 +60 @@'), baseline(), current),
		[],
	);
});

test('judges a nested function on its own, not its container', () => {
	const current = config();
	const snap = snapshot([
		{ name: 'describe', start: 1, end: 100, cognitive: 80 },
		{ name: 'it', start: 10, end: 20, cognitive: 3 },
	]);
	assert.deepEqual(
		checkFunctionCap(snap, diff('@@ -12 +12 @@'), baseline(), current),
		[],
	);
	assert.equal(
		checkFunctionCap(snap, diff('@@ -50 +50 @@'), baseline(), current)
			.length,
		1,
	);
});

test('counts a pure deletion inside a function and honours exceptions', () => {
	const current = config();
	const snap = snapshot([{ name: 'big', start: 10, end: 30, cognitive: 16 }]);
	assert.equal(
		checkFunctionCap(snap, diff('@@ -20,2 +19,0 @@'), baseline(), current)
			.length,
		1,
	);
	const waived = {
		...baseline(),
		exceptions: [
			{ path: 'apps/api/Modules/A.cs', name: 'big', reason: 'legacy' },
		],
	};
	assert.deepEqual(
		checkFunctionCap(snap, diff('@@ -20,2 +19,0 @@'), waived, current, () => snap),
		[],
	);
});

test('flags a pure deletion that removes the last line of a function', () => {
	const snap = snapshot([{ name: 'big', start: 10, end: 29, cognitive: 16 }]);
	const deletion =
		'diff --git a/apps/api/Modules/A.cs b/apps/api/Modules/A.cs\n+++ b/apps/api/Modules/A.cs\n@@ -30 +29,0 @@\n';
	assert.equal(
		checkFunctionCap(
			snap,
			parseTouches(deletion),
			baseline(),
			config(),
		).length,
		1,
	);
});

test('does not flag a deleted blank or comment line at a function edge', () => {
	const current = config();
	const snap = snapshot([{ name: 'big', start: 10, end: 29, cognitive: 16 }]);
	const head =
		'diff --git a/apps/api/Modules/A.cs b/apps/api/Modules/A.cs\n+++ b/apps/api/Modules/A.cs\n@@ -30 +29,0 @@\n';
	assert.deepEqual(
		checkFunctionCap(snap, parseTouches(head + '-\n'), baseline(), current),
		[],
	);
	assert.deepEqual(
		checkFunctionCap(
			snap,
			parseTouches(head + '-  // old\n'),
			baseline(),
			current,
		),
		[],
	);
	assert.equal(
		checkFunctionCap(
			snap,
			parseTouches(head + '-  doIt();\n'),
			baseline(),
			current,
		).length,
		1,
	);
});

test('ignores functions outside a judged zone', () => {
	const snap = snapshot(
		[{ name: 'big', start: 10, end: 30, cognitive: 16 }],
		'apps/mobile/src/a.ts',
	);
	assert.deepEqual(
		checkFunctionCap(
			snap,
			diff('@@ -12 +12 @@', 'apps/mobile/src/a.ts'),
			baseline(),
			config(),
		),
		[],
	);
});

test('PR size counts added lines only, ignoring tests, lockfiles, migrations and binaries', () => {
	const current = config();
	const numstat = [
		'500\t200\tapps/api/Modules/A.cs',
		'900\t0\tapps/api/Modules/A.Spec.cs',
		'900\t0\tpnpm-lock.yaml',
		'900\t0\tapps/api/Migrations/M.cs',
		'-\t-\timage.png',
	].join('\n');
	assert.equal(countSizedLines(numstat, current), 500);
	assert.equal(countSizedLines('10\t5000\tapps/front/src/a.ts', current), 10);
	assert.equal(checkPrSize(601, [], baseline()).length, 1);
	assert.equal(checkPrSize(600, [], baseline()).length, 0);
	assert.equal(checkPrSize(900, [SIZE_LABEL], baseline()).length, 0);
});

test('keeps the new path of a rename and counts a pure move as 0', () => {
	const current = config();
	assert.equal(renamedTo('a/{old => new}/x.ts'), 'a/new/x.ts');
	assert.equal(renamedTo('old.ts => new.ts'), 'new.ts');
	assert.equal(
		countSizedLines('0\t0\tapps/front/scripts/{a.mts => a.ts}', current),
		0,
	);
	assert.equal(
		countSizedLines('3\t1\tapps/api/{Old => New}/A.cs', current),
		3,
	);
	const pure =
		'diff --git a/apps/api/A.cs b/apps/api/B.cs\nsimilarity index 100%\nrename from apps/api/A.cs\nrename to apps/api/B.cs\n';
	assert.equal(parseTouches(pure).size, 0);
	const deleted = '--- a/x.ts\n+++ /dev/null\n@@ -1,3 +0,0 @@\n';
	assert.equal(parseTouches(deleted).size, 0);
});

test('exempts generated or derived files from the size budget', () => {
	const current = config();
	const stat = (file: string) =>
		countSizedLines('700\t0\t' + file, current);
	assert.equal(stat('apps/api/Data/X.g.cs'), 0);
	assert.equal(stat('apps/front/src/routeTree.gen.ts'), 0);
	assert.equal(stat('packages/client-ts/src/a.ts'), 0);
	assert.equal(stat('apps/front/src/a.tsx'), 700);
});

test('the baseline cannot rise: value, tolerance, size cap or new exception', () => {
	const current = baseline();
	const raised = {
		...current,
		zones: { ...current.zones, api: { ...zone, complexityPer1k: 11 } },
	};
	assert.equal(checkBaselineNotRaised(current, raised, []).length, 1);
	assert.equal(
		checkBaselineNotRaised(current, { ...current, functionCap: 16 }, [])
			.length,
		1,
	);
	assert.equal(
		checkBaselineNotRaised(current, { ...current, tolerancePer1k: 1 }, [])
			.length,
		1,
	);
	assert.equal(
		checkBaselineNotRaised(current, { ...current, prSizeMaxLines: 900 }, [])
			.length,
		1,
	);
	const waived = {
		...current,
		exceptions: [{ path: 'a', name: 'b', reason: 'r' }],
	};
	assert.equal(checkBaselineNotRaised(current, waived, []).length, 1);
	const removed = {
		...current,
		zones: Object.fromEntries(
			Object.entries(current.zones).filter(([name]) => name !== 'api'),
		),
	};
	assert.equal(checkBaselineNotRaised(current, removed, []).length, 2);
});

test('allows lowering, an owner-labelled bootstrap and the owner label', () => {
	const current = baseline();
	const lowered = {
		...current,
		zones: { ...current.zones, api: { ...zone, complexityPer1k: 5 } },
	};
	assert.deepEqual(checkBaselineNotRaised(current, lowered, []), []);
	assert.deepEqual(
		checkBaselineNotRaised(null, current, [OWNER_LABEL]),
		[],
	);
	assert.equal(checkBaselineNotRaised(null, current, []).length, 1);
	assert.match(
		checkBaselineNotRaised(null, current, [])[0],
		/add the owner label "quality-baseline-exception" to introduce the first baseline/,
	);
	assert.equal(checkBaselineNotRaised(null, current, ['size-exception']).length, 1);
	assert.deepEqual(
		checkBaselineNotRaised(
			current,
			{ ...current, functionCap: 20 },
			[OWNER_LABEL],
		),
		[],
	);
});

test('only an ownerApproved addition made by this PR authorizes a raise', () => {
	const current = baseline();
	const raised = { ...current, functionCap: 20 };
	const approved = { ...raised, ownerApproved: ['functionCap=20'] };
	assert.deepEqual(checkBaselineNotRaised(current, approved, []), []);
	assert.equal(checkBaselineNotRaised(current, raised, []).length, 1);

	const stale = {
		...current,
		functionCap: 20,
		ownerApproved: ['functionCap=25'],
	};
	const later = { ...stale, functionCap: 25 };
	assert.equal(checkBaselineNotRaised(stale, later, []).length, 1);
});

test('fails closed on an empty, clone-less, invalid or incomplete scan', () => {
	const current = config();
	const full = (): ReturnType<typeof snapshot> => ({
		files: [
			{ path: 'apps/api/A.cs', blob: 'a', test: false },
			{ path: 'apps/api/A.Spec.cs', blob: 'a', test: false },
			{ path: 'apps/front/src/a.ts', blob: 'a', test: false },
			{ path: 'apps/front/src/a.test.ts', blob: 'a', test: false },
			{ path: 'packages/scripts-ts/src/a.ts', blob: 'a', test: false },
		],
		blobs: { a: { sloc: 1, functions: [] } },
		clones: [
			{
				locations: [
					{ path: 'apps/api/A.cs', start: 1, end: 5 },
					{ path: 'apps/api/A.Spec.cs', start: 1, end: 5 },
				],
			},
		],
	});
	assert.doesNotThrow(() => assertSnapshot(full(), current));
	assert.throws(() => assertSnapshot({ ...full(), files: [] }, current));
	assert.throws(() => assertSnapshot({ ...full(), clones: undefined }, current));
	assert.throws(() => assertSnapshot({ ...full(), clones: [] }, current), /valid clone/);
	assert.throws(
		() => assertSnapshot({ ...full(), clones: [{ locations: [] }] }, current),
		/valid clone/,
	);
	assert.throws(() => assertSnapshot({ ...full(), blobs: {} }, current), /measure/);
	assert.throws(
		() => assertSnapshot(null as never, current),
		/invalid/,
	);

	const unparsed = full();
	unparsed.blobs.a = { sloc: 1, functions: [], parsed: false };
	assert.throws(() => assertSnapshot(unparsed, current));

	const nan = full();
	nan.blobs.a = {
		sloc: 1,
		functions: [{ name: 'f', start: 1, end: 2, cognitive: Number.NaN }],
	};
	assert.throws(() => assertSnapshot(nan, current), /measure/);

	const partial = full();
	partial.blobs.a = { sloc: 1, functions: [], unmeasuredFunctions: 2 };
	assert.throws(() => assertSnapshot(partial, current));
});

test('validates every clone location against the scan', () => {
	const current = config();
	const at = (file: string, start: number, end: number) => ({
		path: file,
		start,
		end,
	});
	const base = {
		files: [
			{ path: 'apps/api/A.cs', blob: 'a', test: false },
			{ path: 'apps/api/A.Spec.cs', blob: 'a', test: false },
		],
		blobs: { a: { sloc: 1, functions: [] } },
	};
	const ok = [
		{
			locations: [
				at('apps/api/A.cs', 1, 5),
				at('apps/api/A.Spec.cs', 1, 5),
			],
		},
	];
	assert.doesNotThrow(() => assertSnapshot({ ...base, clones: ok }, current));
	const stray = [
		...ok,
		{
			locations: [
				at('apps/api/A.cs', 1, 5),
				at('apps/api/Missing.cs', 1, 5),
			],
		},
	];
	assert.throws(
		() => assertSnapshot({ ...base, clones: stray }, current),
		/location/,
	);
	const backwards = [
		...ok,
		{
			locations: [
				at('apps/api/A.cs', 1, 5),
				at('apps/api/A.cs', 9, 2),
			],
		},
	];
	assert.throws(
		() => assertSnapshot({ ...base, clones: backwards }, current),
		/location/,
	);
});

test('fails when a judged tracked file is missing from the scan', () => {
	const current = config();
	const snap = {
		files: [{ path: 'apps/api/A.cs', blob: 'a', test: false }],
		blobs: {},
		clones: [],
	};
	assert.doesNotThrow(() =>
		assertCoverage(['apps/api/A.cs', 'README.md'], snap, current),
	);
	assert.throws(
		() => assertCoverage(['apps/api/A.cs', 'apps/api/B.cs'], snap, current),
		/B\.cs/,
	);
});

test('checks the baseline on PRs and in the queue, size on PRs and locally', () => {
	assert.deepEqual(policyFor('pull_request'), { baseline: true, size: true });
	assert.deepEqual(policyFor('merge_group'), { baseline: true, size: false });
	assert.deepEqual(policyFor(undefined), { baseline: false, size: true });
});

const fn = (cognitive: number, name = 'big') => [
	{ name, start: 10, end: 30, cognitive },
];
const capCheck = (
	headFns: ReturnType<typeof fn>,
	baseFns: ReturnType<typeof fn>,
	renames = new Map<string, string>(),
	baseFile = 'apps/api/Modules/A.cs',
) =>
	checkFunctionCap(
		snapshot(headFns),
		diff('@@ -12 +12 @@'),
		baseline(),
		config(),
		() => snapshot(baseFns, baseFile),
		renames,
	);

test('a function above the cap passes when it strictly went down', () => {
	assert.deepEqual(capCheck(fn(20), fn(25)), []);
});

test('a function above the cap fails when equal, higher, or not above at base', () => {
	assert.equal(capCheck(fn(25), fn(25)).length, 1);
	assert.equal(capCheck(fn(26), fn(25)).length, 1);
	assert.match(capCheck(fn(25), fn(25))[0], /must go down/);
	// base at the cap: rising above it is a new offence, not a decrease
	assert.equal(capCheck(fn(20), fn(15)).length, 1);
});

test('a new or renamed function above the cap is judged at the cap', () => {
	assert.equal(capCheck(fn(20), []).length, 1);
	assert.equal(capCheck(fn(20, 'renamed'), fn(25)).length, 1);
});

test('a renamed file keeps its base functions', () => {
	const renames = new Map([['apps/api/Modules/A.cs', 'apps/api/Modules/Old.cs']]);
	assert.deepEqual(capCheck(fn(20), fn(25), renames, 'apps/api/Modules/Old.cs'), []);
	assert.equal(capCheck(fn(20), fn(25), new Map(), 'apps/api/Modules/Old.cs').length, 1);
	assert.deepEqual(
		[...parseRenames('1\t1\tapps/{Old => New}/x.cs\n2\t0\ta => b\n')],
		[
			['apps/New/x.cs', 'apps/Old/x.cs'],
			['b', 'a'],
		],
	);
});

test('an exception never covers a new function above the cap with the same name', () => {
	const waived = {
		...baseline(),
		exceptions: [{ path: 'apps/api/Modules/A.cs', name: 'big', reason: 'legacy' }],
	};
	const run = (head: ReturnType<typeof fn>, base: ReturnType<typeof fn>) =>
		checkFunctionCap(snapshot(head), diff('@@ -12 +12 @@'), waived, config(), () =>
			snapshot(base),
		);
	const one = fn(20);
	const two = [...fn(20), { name: 'big', start: 40, end: 60, cognitive: 30 }];
	assert.deepEqual(run(one, one), []);
	assert.equal(run(two, one).length, 1);
	assert.match(run(two, one)[0], /exception never covers/);
	assert.deepEqual(run(two, two), []);
});

test('parseTouches decodes git-quoted octal paths', () => {
	const file = 'apps/api/Modules/caf\u00e9 \u{1F600}.cs';
	const quoted = '"apps/api/Modules/caf\\303\\251 \\360\\237\\230\\200.cs"';
	const touches = parseTouches(
		'diff --git "a/x" "b/x"\n--- "a/x"\n+++ "b/' +
			quoted.slice(1) +
			'\n@@ -1 +1 @@\n',
	);
	assert.deepEqual([...touches.keys()], [file]);
});
