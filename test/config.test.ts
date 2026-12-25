import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import {
	baselineOf,
	loadConfig,
	parseConfig,
} from '../src/quality/config.ts';
import { configObject } from './helpers.ts';

const text = () => JSON.stringify(configObject());
const withChange = (from: string, to: string): string => {
	assert.ok(text().includes(from), 'fixture must contain ' + from);
	return text().replace(from, to);
};

test('parses a valid config', () => {
	const config = parseConfig(text());
	assert.equal(config.zones.length, 5);
	assert.equal(config.functionCap, 15);
	assert.equal(config.tolerancePer1k, 0.5);
	assert.deepEqual(config.exceptions, []);
	assert.deepEqual(config.ownerApproved, []);
	assert.deepEqual(baselineOf(config).zones.api, {
		complexityPer1k: 10,
		duplicationPer1k: 20,
	});
});

test('accepts the documented optional fields', () => {
	const config = parseConfig(
		JSON.stringify({
			...configObject(),
			extensions: ['.vue'],
			exceptions: [{ path: 'a.ts', name: 'f', reason: 'legacy' }],
			ownerApproved: ['functionCap=20'],
		}),
	);
	assert.deepEqual(config.extensions, ['.vue']);
	assert.equal(config.exceptions?.length, 1);
	assert.deepEqual(config.ownerApproved, ['functionCap=20']);
});

test('rejects quoted, deleted or mistyped thresholds', () => {
	const cases: [string, string][] = [
		['"tolerancePer1k":0.5', '"tolerancePer1k":"0.5"'],
		['"functionCap":15,', ''],
		['"prSizeMaxLines":600', '"prSizeMaxLines":-1'],
		['"complexityPer1k":10', '"complexityPer1k":"10"'],
		['"complexityPer1k":10', '"complexityPer1k":-1'],
	];
	for (const [from, to] of cases) {
		assert.throws(() => parseConfig(withChange(from, to)), /invalid/);
	}
});

test('rejects unknown keys instead of silently ignoring a typo', () => {
	assert.throws(
		() => parseConfig(withChange('"functionCap":15', '"functioncap":15')),
		/unknown key/,
	);
	assert.throws(
		() =>
			parseConfig(
				text().replace(
					'"complexityPer1k":10',
					'"complexityPer1K":10',
				),
			),
		/unknown key/,
	);
});

test('rejects a missing, empty or duplicate zone set', () => {
	const withoutZones = JSON.stringify({
		tolerancePer1k: 0.5,
		functionCap: 15,
		prSizeMaxLines: 600,
	});
	assert.throws(() => parseConfig(withoutZones), /zones/);
	assert.throws(
		() => parseConfig(withChange('"zones":[{', '"zones":[] ? [{')),
		/invalid/,
	);
	const duplicated = configObject();
	duplicated.zones[1].name = 'tooling';
	assert.throws(() => parseConfig(JSON.stringify(duplicated)), /duplicate zone/);
});

test('rejects a bad zone name, empty include and unknown baseline key', () => {
	const badName = configObject();
	badName.zones[0].name = 'not a key';
	assert.throws(() => parseConfig(JSON.stringify(badName)), /name/);

	const emptyInclude = configObject();
	emptyInclude.zones[0].include = [];
	assert.throws(() => parseConfig(JSON.stringify(emptyInclude)), /include/);

	assert.throws(
		() =>
			parseConfig(
				text().replace(
					'"complexityPer1k":10',
					'"complexityPer1K":10',
				),
			),
		/unknown key/,
	);
});

test('requires named waivers with a reason and string approvals', () => {
	const anonymous =
		'"exceptions":[{"path":"a","name":"<anonymous>","reason":"r"}]';
	assert.throws(
		() =>
			parseConfig(
				text().replace('"exceptions":[]', anonymous),
			),
		/anonymous/,
	);
	assert.throws(
		() =>
			parseConfig(
				text().replace(
					'"ownerApproved":[]',
					'"ownerApproved":[1]',
				),
			),
		/ownerApproved/,
	);
});

test('rejects malformed JSON and bad extensions', () => {
	assert.throws(() => parseConfig('{'), /not valid JSON/);
	assert.throws(
		() =>
			parseConfig(
				text().replace('"exclude":', '"extensions":["ts"],"exclude":'),
			),
		/extensions/,
	);
});

test('loadConfig gives a clear error when the file is absent', () => {
	assert.throws(
		() => loadConfig('/nonexistent-conventions-root', 'quality.config.json'),
		/quality config not found/,
	);
});

test('both shipped examples are valid and keep their numbers', () => {
	const publy = parseConfig(
		fs.readFileSync(
			new URL('../examples/publyapp.quality.config.json', import.meta.url),
			'utf8',
		),
	);
	assert.equal(publy.functionCap, 15);
	assert.equal(publy.prSizeMaxLines, 600);
	assert.equal(publy.tolerancePer1k, 0.5);
	assert.deepEqual(baselineOf(publy).zones.api, {
		complexityPer1k: 94.8,
		duplicationPer1k: 161.5,
	});
	assert.deepEqual(baselineOf(publy).zones['tests-front'], {
		complexityPer1k: 49.1,
		duplicationPer1k: 219.3,
	});
	assert.deepEqual(publy.ownerApproved, [
		'tests-api.complexityPer1k=25.7',
		'tests-front.complexityPer1k=49.1',
	]);

	const shopkart = parseConfig(
		fs.readFileSync(
			new URL('../examples/shopkartos.quality.config.json', import.meta.url),
			'utf8',
		),
	);
	assert.deepEqual(
		shopkart.zones.map((zone) => zone.name),
		['tooling', 'tests', 'src'],
	);
});

test('baseBranch is optional, kept when set, and must be a non-empty string', () => {
	const doc = (extra: string) =>
		'{"zones":[{"name":"a","include":["**"],"baseline":{"complexityPer1k":1,"duplicationPer1k":1}}],"tolerancePer1k":0.5,"functionCap":15,"prSizeMaxLines":600' + extra + '}';
	assert.equal(parseConfig(doc('')).baseBranch, undefined);
	assert.equal(parseConfig(doc(',"baseBranch":"origin/main"')).baseBranch, 'origin/main');
	assert.throws(() => parseConfig(doc(',"baseBranch":""')), /baseBranch/);
	assert.throws(() => parseConfig(doc(',"baseBranch":3')), /baseBranch/);
});
