/**
 * Harness test for `house/no-console-in-source`.
 */
import assert from 'node:assert/strict';

import type { Rule } from '@oxlint/plugins';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'node:test';

import plugin from '../../src/lint/plugins/house/index.ts';
import { noConsoleInSource } from '../../src/lint/plugins/house/no-console-in-source.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const RULE_NAME = 'no-console-in-source';

describe('plugin entrypoint wiring (house)', () => {
	it(`wires rules["${RULE_NAME}"] to the rule object`, () => {
		assert.strictEqual(plugin.rules[RULE_NAME], noConsoleInSource);
	});
});

const ruleTester = new RuleTester();

const runCases = (rule: Rule, label: string) => {
	describe(`house/${RULE_NAME} (${label})`, () => {
		ruleTester.run(RULE_NAME, rule, {
			valid: [
				{
					code: "console.log('apps/<name>/scripts is not source');",
					filename: 'apps/web/scripts/seed.ts',
				},
				{
					code: "console.log('packages/<name>/tests is not source');",
					filename: 'packages/ui/tests/setup.ts',
				},
				{
					code: "console.log('too deep: not apps/<name>/src');",
					filename: 'apps/web/extra/src/x.ts',
				},
				{
					code: "console.log('allowed in scripts');",
					filename: 'scripts/example.ts',
				},
				{
					code: "console.log('allowed in tests');",
					filename: 'src/routes/example/example.test.tsx',
				},
				{
					code: "console.log('allowed in jsx tests');",
					filename: 'src\\routes\\example\\example.test.jsx',
				},
				{
					code: "console.log('not under src - ignored');",
					filename: 'tools/example.ts',
				},
				{
					code: 'const console = mockLogger;\n' + 'export const Example = () => console.log("x");',
					filename: 'src/routes/example/example.ts',
				},
				{
					code: "console.log('windows test file is ignored');",
					filename: 'src\\routes\\example\\example.test.tsx',
				},
			],
			invalid: [
				{
					code: "console.log('monorepo package source');",
					filename: 'packages/ui/src/button.tsx',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: "console.log('monorepo-root cwd');",
					filename: 'apps/web/src/routes/example.tsx',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: "export const warn = () => console.warn('deprecated');",
					filename: 'src/warn.ts',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: 'export const report = () => {\n' + "\tconsole.error('failed');\n" + '};',
					filename: 'src/report.ts',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: "console.debug('front should still be checked');",
					filename: 'src/routes/example/example.tsx',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: "console.log('front component');",
					filename: 'src/components/auth/page.tsx',
					errors: [{ messageId: 'unexpected' }],
				},
				{
					code: "console.log('front _components');",
					filename: 'src\\_components\\auth\\page.tsx',
					errors: [{ messageId: 'unexpected' }],
				},
			],
		});
	});
};

const logger = { logger: { from: '~/server/log', import: 'log' } };
describe(`house/${RULE_NAME} (logger autofix)`, () => {
	ruleTester.run(RULE_NAME, noConsoleInSource, {
		valid: [],
		invalid: [
			{
				code: "console.error('x');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: "import { log } from '~/server/log';\nlog.error('x');",
			},
			{
				code: "import { log } from '~/server/log';\nconsole.warn('x');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: "import { log } from '~/server/log';\nlog.warn('x');",
			},
			{
				// `console.log` is not a logger method: reported, never rewritten.
				code: "console.log('x');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "console.debug('x');",
				filename: 'src/a.ts',
				options: [{ logger: { ...logger.logger, methods: ['debug'] } }],
				errors: [{ messageId: 'unexpected' }],
				output: "import { log } from '~/server/log';\nlog.debug('x');",
			},
			{
				code: "'use client';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: "'use client';\nimport { log } from '~/server/log';\nlog.error('a');",
			},
			{
				code: "import log from '~/server/log';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},

			{
				code: "import * as log from '~/server/log';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},

			{
				code: "import { log as l } from '~/server/log';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: "import { log as l } from '~/server/log';\nl.error('a');",
			},
			{
				code: "export function f(log: string) { console.error(log); }",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "import { log } from './other';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "import type { log } from '~/server/log';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "import * as logmod from '~/server/log';\nimport { log } from '~/server/log';\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "const log = 1;\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
			{
				code: "function log() {}\nconsole.error('a');",
				filename: 'src/a.ts',
				options: [logger],
				errors: [{ messageId: 'unexpected' }],
				output: null,
			},
		],
	});
});

runCases(noConsoleInSource, 'via direct import');
runCases(plugin.rules[RULE_NAME]!, 'via plugin index export');
