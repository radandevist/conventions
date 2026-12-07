import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
	assertCoderotIntegrity,
	ensureJscpdExecutable,
	hashPackageTree,
} from '../src/quality/coderot.ts';

test('accepts the installed pinned coderot build', () => {
	assert.doesNotThrow(() => assertCoderotIntegrity());
});

test('rejects a build whose bytes differ from the pin', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-coderot-'));
	try {
		fs.mkdirSync(path.join(dir, 'dist'));
		fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.5.0"}');
		fs.writeFileSync(path.join(dir, 'dist/coderot.js'), 'console.log(1)');
		assert.throws(
			() => assertCoderotIntegrity(dir),
			/pinned 1\.5\.0 build/,
		);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('hashes every file, including a nested dependency', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-coderot-'));
	try {
		fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.5.0"}');
		const before = hashPackageTree(dir);
		fs.writeFileSync(path.join(dir, 'extra.wasm'), '0');
		assert.notEqual(hashPackageTree(dir), before);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('restores the executable bit lost by packing a bundled jscpd', () => {
	if (process.platform === 'win32') {
		return;
	}
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conventions-jscpd-'));
	try {
		const bin = path.join(dir, 'node_modules/jscpd-linux-x64-gnu/bin');
		fs.mkdirSync(bin, { recursive: true });
		const binary = path.join(bin, 'jscpd');
		fs.writeFileSync(binary, '');
		fs.chmodSync(binary, 0o644);
		ensureJscpdExecutable(dir);
		assert.ok((fs.statSync(binary).mode & 0o111) !== 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
