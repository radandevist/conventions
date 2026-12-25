import fs from 'node:fs';
import path from 'node:path';

import { git } from './git.ts';

export interface ZoneBaseline {
	complexityPer1k: number;
	duplicationPer1k: number;
}

export interface Waiver {
	path: string;
	name: string;
	reason: string;
}

export interface ZoneConfig {
	name: string;
	include: string[];
	exclude?: string[];
	/** Highest priority wins; ties keep the declaration order. Default 0. */
	priority?: number;
	baseline: ZoneBaseline;
}

/** One project file: the numbers, the zones and the owner approvals. */
export interface QualityConfig {
	zones: ZoneConfig[];
	/** Diff base outside PR events and QUALITY_BASE. Default `origin/develop`. */
	baseBranch?: string;
	exclude?: string[];
	tests?: string[];
	/** Source extensions the gate judges. Defaults cover every language coderot parses. */
	extensions?: string[];
	tolerancePer1k: number;
	functionCap: number;
	prSizeMaxLines: number;
	exceptions?: Waiver[];
	ownerApproved?: string[];
}

/** The ratchet's view of a config: no globs, only the values it compares. */
export interface Baseline {
	functionCap: number;
	prSizeMaxLines: number;
	tolerancePer1k: number;
	zones: Record<string, ZoneBaseline>;
	exceptions: Waiver[];
	ownerApproved: string[];
}

const TOP_KEYS = new Set([
	'$comment',
	'zones',
	'baseBranch',
	'exclude',
	'tests',
	'extensions',
	'tolerancePer1k',
	'functionCap',
	'prSizeMaxLines',
	'exceptions',
	'ownerApproved',
]);
const ZONE_KEYS = new Set([
	'name',
	'include',
	'exclude',
	'priority',
	'baseline',
]);
const BASELINE_KEYS = new Set(['complexityPer1k', 'duplicationPer1k']);
/** Zone names become `zone.metric` keys in ownerApproved, so keep them simple. */
const ZONE_NAME = /^[A-Za-z0-9_-]+$/;

const invalid = (message: string): never => {
	throw new Error('quality.config.json is invalid: ' + message);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const unknownKeys = (
	value: Record<string, unknown>,
	allowed: Set<string>,
): string[] => Object.keys(value).filter((key) => !allowed.has(key));

const finite = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value);

const nonEmptyString = (value: unknown): value is string =>
	typeof value === 'string' && value.trim() !== '';

const stringList = (value: unknown, field: string): string[] => {
	if (!Array.isArray(value) || value.some((item) => !nonEmptyString(item))) {
		return invalid(field + ' must be an array of non-empty strings');
	}
	return value;
};

const parseZone = (value: unknown, index: number): ZoneConfig => {
	const where = 'zones[' + index + ']';
	if (!isObject(value)) {
		return invalid(where + ' must be an object');
	}
	const extra = unknownKeys(value, ZONE_KEYS);
	if (extra.length > 0) {
		return invalid(where + ' has unknown key(s): ' + extra.join(', '));
	}
	if (!nonEmptyString(value.name) || !ZONE_NAME.test(value.name)) {
		return invalid(
			where + '.name must match ' + ZONE_NAME.source + ' (it is used in ownerApproved keys)',
		);
	}
	if (!Array.isArray(value.include) || value.include.length === 0) {
		return invalid(where + '.include must be a non-empty array of globs');
	}
	const include = stringList(value.include, where + '.include');
	const exclude =
		value.exclude === undefined
			? undefined
			: stringList(value.exclude, where + '.exclude');
	if (value.priority !== undefined && !finite(value.priority)) {
		return invalid(where + '.priority must be a finite number');
	}
	if (!isObject(value.baseline)) {
		return invalid(where + '.baseline must be an object');
	}
	const extraBaseline = unknownKeys(value.baseline, BASELINE_KEYS);
	if (extraBaseline.length > 0) {
		return invalid(
			where + '.baseline has unknown key(s): ' + extraBaseline.join(', '),
		);
	}
	for (const key of BASELINE_KEYS) {
		if (!finite(value.baseline[key]) || (value.baseline[key] as number) < 0) {
			return invalid(
				where + '.baseline.' + key + ' must be a finite number >= 0',
			);
		}
	}
	return {
		name: value.name,
		include,
		...(exclude ? { exclude } : {}),
		...(value.priority === undefined ? {} : { priority: value.priority }),
		baseline: {
			complexityPer1k: value.baseline.complexityPer1k as number,
			duplicationPer1k: value.baseline.duplicationPer1k as number,
		},
	};
};

const parseWaiver = (value: unknown, index: number): Waiver => {
	const where = 'exceptions[' + index + ']';
	if (!isObject(value)) {
		return invalid(where + ' must be an object');
	}
	const extra = unknownKeys(value, new Set(['path', 'name', 'reason']));
	if (extra.length > 0) {
		return invalid(where + ' has unknown key(s): ' + extra.join(', '));
	}
	if (!nonEmptyString(value.path) || !nonEmptyString(value.name)) {
		return invalid(where + ' needs a non-empty path and name');
	}
	if (value.name === '<anonymous>') {
		return invalid(
			where +
				'.name must name a real function: "<anonymous>" is refused (it would waive every anonymous function)',
		);
	}
	if (!nonEmptyString(value.reason)) {
		return invalid(where + '.reason must explain why the waiver exists');
	}
	return { path: value.path, name: value.name, reason: value.reason };
};

/** Strict: a quoted, deleted, misspelled or unknown value fails instead of disabling a check. */
export const parseConfig = (text: string): QualityConfig => {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch (error) {
		return invalid('not valid JSON (' + (error as Error).message + ')');
	}
	if (!isObject(raw)) {
		return invalid('the root must be an object');
	}
	const extra = unknownKeys(raw, TOP_KEYS);
	if (extra.length > 0) {
		return invalid('unknown key(s): ' + extra.join(', ') + ' (typo?)');
	}
	if (!Array.isArray(raw.zones) || raw.zones.length === 0) {
		return invalid('zones must be a non-empty array');
	}
	const zones = raw.zones.map(parseZone);
	const names = new Set<string>();
	for (const zone of zones) {
		if (names.has(zone.name)) {
			return invalid('duplicate zone name: ' + zone.name);
		}
		names.add(zone.name);
	}
	if (raw.baseBranch !== undefined && !nonEmptyString(raw.baseBranch)) {
		return invalid('baseBranch must be a non-empty string (e.g. "origin/main")');
	}
	const exclude =
		raw.exclude === undefined
			? undefined
			: stringList(raw.exclude, 'exclude');
	const tests =
		raw.tests === undefined ? undefined : stringList(raw.tests, 'tests');
	const extensions =
		raw.extensions === undefined
			? undefined
			: stringList(raw.extensions, 'extensions');
	if (extensions?.some((extension) => !/^\.[A-Za-z0-9]+$/.test(extension))) {
		return invalid('extensions entries must look like ".ts" or ".cs"');
	}
	if (!finite(raw.tolerancePer1k) || raw.tolerancePer1k < 0) {
		return invalid('tolerancePer1k must be a finite number >= 0');
	}
	if (
		!finite(raw.functionCap) ||
		!Number.isInteger(raw.functionCap) ||
		raw.functionCap < 1
	) {
		return invalid('functionCap must be an integer >= 1');
	}
	if (
		!finite(raw.prSizeMaxLines) ||
		!Number.isInteger(raw.prSizeMaxLines) ||
		raw.prSizeMaxLines < 1
	) {
		return invalid('prSizeMaxLines must be an integer >= 1');
	}
	const exceptions =
		raw.exceptions === undefined
			? []
			: (() => {
					if (!Array.isArray(raw.exceptions)) {
						return invalid('exceptions must be an array');
					}
					return raw.exceptions.map(parseWaiver);
				})();
	const ownerApproved =
		raw.ownerApproved === undefined
			? []
			: stringList(raw.ownerApproved, 'ownerApproved');
	return {
		zones,
		...(raw.baseBranch ? { baseBranch: raw.baseBranch } : {}),
		...(exclude ? { exclude } : {}),
		...(tests ? { tests } : {}),
		...(extensions ? { extensions } : {}),
		tolerancePer1k: raw.tolerancePer1k,
		functionCap: raw.functionCap,
		prSizeMaxLines: raw.prSizeMaxLines,
		exceptions,
		ownerApproved,
	};
};

export const baselineOf = (config: QualityConfig): Baseline => ({
	functionCap: config.functionCap,
	prSizeMaxLines: config.prSizeMaxLines,
	tolerancePer1k: config.tolerancePer1k,
	zones: Object.fromEntries(
		config.zones.map((zone) => [zone.name, { ...zone.baseline }]),
	),
	exceptions: (config.exceptions ?? []).map((waiver) => ({ ...waiver })),
	ownerApproved: [...(config.ownerApproved ?? [])],
});

export const loadConfig = (root: string, configPath: string): QualityConfig => {
	const absolute = path.resolve(root, configPath);
	if (!fs.existsSync(absolute)) {
		throw new Error(
			'quality config not found: ' +
				configPath +
				' (run from the repo root or pass --config <path>)',
		);
	}
	return parseConfig(fs.readFileSync(absolute, 'utf8'));
};

/**
 * Reads the config at a git revision. Only a clean "path not in tree" means absent (bootstrap);
 * an unreadable base, tree or blob throws. A PR cannot loosen its own gate by editing the file
 * it is judged with: zones, thresholds and approvals are compared against this revision.
 */
export const readConfigAt = (
	root: string,
	rev: string,
	configPath: string,
): QualityConfig | null => {
	const rel = configPath.replaceAll('\\', '/');
	const read = (args: string[]): string => {
		try {
			return git(args, root);
		} catch (error) {
			throw new Error(
				'cannot read ' +
					rev +
					' (shallow or corrupt checkout?): ' +
					(error as Error).message,
			);
		}
	};
	read(['rev-parse', '--verify', rev + '^{commit}']);
	if (read(['ls-tree', rev, '--', rel]).trim() === '') {
		return null;
	}
	return parseConfig(read(['show', rev + ':' + rel]));
};
