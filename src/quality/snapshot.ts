import type { QualityConfig, ZoneBaseline } from './config.ts';
import { classifyPath } from './zones.ts';

export interface CoderotFunction {
	name: string;
	start: number;
	end: number;
	cognitive: number;
}

export interface CoderotBlob {
	parsed?: boolean;
	unmeasuredFunctions?: number;
	sloc: number;
	functions: CoderotFunction[];
}

export interface CloneLocation {
	path: string;
	start: number;
	end: number;
}

export interface CoderotSnapshot {
	files: { path: string; blob: string; test: boolean }[];
	blobs: Record<string, CoderotBlob>;
	clones?: { locations: CloneLocation[] }[];
}

export interface ZoneMetric {
	sloc: number;
	cognitive: number;
	duplicated: number;
}

export type ZoneMetrics = Record<string, ZoneMetric>;

/** A blob the gate can trust: parsed, fully measured, finite non-negative numbers. */
const validBlob = (blob?: CoderotBlob): boolean =>
	!!blob &&
	blob.parsed !== false &&
	!blob.unmeasuredFunctions &&
	Number.isFinite(blob.sloc) &&
	blob.sloc >= 0 &&
	(blob.functions.length === 0 || blob.sloc > 0) &&
	blob.functions.every(
		(fn) =>
			Number.isFinite(fn.start) &&
			fn.start >= 1 &&
			fn.start <= fn.end &&
			Number.isFinite(fn.cognitive) &&
			fn.cognitive >= 0,
	);

const validClone = (paths: Set<string>, locations: CloneLocation[]): boolean =>
	locations.length > 1 &&
	locations.every(
		(location) =>
			paths.has(location.path) &&
			Number.isFinite(location.end) &&
			location.start >= 1 &&
			location.start <= location.end,
	);

/** Fails closed: an empty scan, one with no valid clone, or an invalid in-scope file. */
export const assertSnapshot = (
	snapshot: CoderotSnapshot,
	config: QualityConfig,
): void => {
	if (
		!snapshot ||
		typeof snapshot !== 'object' ||
		!Array.isArray(snapshot.files) ||
		typeof snapshot.blobs !== 'object' ||
		snapshot.blobs === null
	) {
		throw new Error('coderot snapshot is empty or invalid');
	}
	const paths = new Set(snapshot.files.map((file) => file.path));
	const clones = snapshot.clones ?? [];
	if (paths.size === 0 || !clones.some((clone) => validClone(paths, clone.locations))) {
		throw new Error(
			'coderot snapshot is empty or has no valid clone (a real tree always has some)',
		);
	}
	if (
		clones.some((clone) =>
			clone.locations.some(
				(location) =>
					!paths.has(location.path) ||
					!(location.start >= 1 && location.start <= location.end),
			),
		)
	) {
		throw new Error(
			'coderot snapshot has a clone location outside the scan or out of range',
		);
	}
	for (const file of snapshot.files) {
		if (classifyPath(file.path, config) && !validBlob(snapshot.blobs[file.blob])) {
			throw new Error('coderot could not fully measure ' + file.path);
		}
	}
};

/** Every tracked file the gate judges must be in the scan (coderot silently skips some files). */
export const assertCoverage = (
	tracked: string[],
	snapshot: CoderotSnapshot,
	config: QualityConfig,
): void => {
	const seen = new Set(snapshot.files.map((file) => file.path));
	const missing = tracked.filter(
		(file) => classifyPath(file, config) && !seen.has(file),
	);
	if (missing.length > 0) {
		throw new Error(
			'coderot did not measure judged file(s): ' + missing.join(', '),
		);
	}
};

const unionLength = (ranges: [number, number][]): number => {
	let total = 0;
	let end = 0;
	for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
		total += Math.max(0, to - Math.max(from - 1, end));
		end = Math.max(end, to);
	}
	return total;
};

const cloneRanges = (snapshot: CoderotSnapshot) => {
	const byPath = new Map<string, [number, number][]>();
	for (const location of (snapshot.clones ?? []).flatMap(
		(clone) => clone.locations,
	)) {
		byPath.set(location.path, [
			...(byPath.get(location.path) ?? []),
			[location.start, location.end],
		]);
	}
	return byPath;
};

export const measureZones = (
	snapshot: CoderotSnapshot,
	config: QualityConfig,
): ZoneMetrics => {
	const metrics = Object.fromEntries(
		config.zones.map((zone) => [
			zone.name,
			{ sloc: 0, cognitive: 0, duplicated: 0 },
		]),
	) as ZoneMetrics;
	const clones = cloneRanges(snapshot);
	for (const file of snapshot.files) {
		const zone = classifyPath(file.path, config);
		const blob = snapshot.blobs[file.blob];
		if (!zone || !blob) {
			continue;
		}
		metrics[zone.name].sloc += blob.sloc;
		for (const fn of blob.functions) {
			metrics[zone.name].cognitive += fn.cognitive;
		}
		metrics[zone.name].duplicated += unionLength(
			clones.get(file.path) ?? [],
		);
	}
	return metrics;
};

const per1k = (value: number, sloc: number): number =>
	sloc === 0 ? 0 : Math.round((value / sloc) * 10000) / 10;

export const toBaselineZones = (
	metrics: ZoneMetrics,
	config: QualityConfig,
): Record<string, ZoneBaseline> =>
	Object.fromEntries(
		config.zones.map((zone) => [
			zone.name,
			{
				complexityPer1k: per1k(
					metrics[zone.name]?.cognitive ?? 0,
					metrics[zone.name]?.sloc ?? 0,
				),
				duplicationPer1k: per1k(
					metrics[zone.name]?.duplicated ?? 0,
					metrics[zone.name]?.sloc ?? 0,
				),
			},
		]),
	);
