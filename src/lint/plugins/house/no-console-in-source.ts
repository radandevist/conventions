import type { Context, Fix, Fixer, Scope, Visitor } from '@oxlint/plugins';
import type { ESTree } from '@oxlint/plugins';

import { isSourceFile } from './path-scopes.ts';

/**
 * `house/no-console-in-source` - disallow `console.<method>(...)` calls in app source files.
 *
 * The rule is intentionally scoped to application/source package files and is
 * enabled in `.oxlintrc.json` at error level. It does not report test files,
 * scripts, server scripts, or obvious Node CLI entrypoints. It only reports:
 * without the `logger` option the shared config cannot know a consumer's logger, so there is no
 * autofix. With `{ logger: { from, import, methods? } }` it rewrites `console.x(` to `<import>.x(`
 * (only for methods the logger has; default info/warn/error) and adds the import when missing.
 */
const CONSOLE_METHODS: ReadonlySet<string> = new Set(['log', 'warn', 'error', 'info', 'debug', 'trace']);

interface LoggerOption {
	from: string;
	import: string;
	methods?: string[];
}
const DEFAULT_LOGGER_METHODS = ['info', 'warn', 'error'];

/**
 * Local name of an existing value import of the named logger export (null if none). `blocked` when the
 * logger module is imported as default/namespace: we cannot know what that binding is, so no fix.
 */
const loggerLocal = (program: ESTree.Program, logger: LoggerOption): { local: string | null; blocked: boolean } => {
	let local: string | null = null;
	let blocked = false;
	for (const st of program.body) {
		if (st.type !== 'ImportDeclaration' || st.source.value !== logger.from || st.importKind === 'type') {
			continue;
		}
		for (const sp of st.specifiers ?? []) {
			if (sp.type !== 'ImportSpecifier') {
				blocked = true;
			} else if (
				sp.importKind !== 'type' &&
				(sp.imported.type === 'Identifier' ? sp.imported.name : sp.imported.value) === logger.import
			) {
				local ??= sp.local.name;
			}
		}
	}
	return { local, blocked };
};

/** The last leading directive (`'use client'`...): an import must follow it, not precede it. */
const lastDirective = (program: ESTree.Program): ESTree.Node | null => {
	let last: ESTree.Node | null = null;
	for (const st of program.body) {
		if (st.type !== 'ExpressionStatement' || typeof st.directive !== 'string') {
			break;
		}
		last = st;
	}
	return last;
};

/**
 * `name` is bound in any enclosing scope (module scope excepted when it is the logger import itself).
 * The global scope counts only its own declarations (script files), not configured globals.
 */
const isNameShadowed = (scope: Scope | null, name: string, importedHere: boolean): boolean => {
	for (let s = scope; s !== null; s = s.upper) {
		const v = s.set.get(name);
		if (v && (s.type !== 'global' || v.defs.length > 0) && !(importedHere && s.type === 'module')) {
			return true;
		}
	}
	return false;
};

const hasNodeShebang = (context: Context): boolean => context.sourceCode?.text?.startsWith('#!') === true;

/** A local `console` binding (import, parameter, variable) shadows the global one. */
const isConsoleShadowed = (scope: Scope | null): boolean => {
	for (let s = scope; s !== null && s.type !== 'global'; s = s.upper) {
		if (s.set.has('console')) {
			return true;
		}
	}
	return false;
};

const getConsoleMethod = (callee: ESTree.MemberExpression): string | null => {
	if (callee.computed) {
		return null;
	}

	// StaticMemberExpression — object and property are typed
	const obj = callee.object;
	if (obj.type !== 'Identifier' || obj.name !== 'console') {
		return null;
	}

	const prop = callee.property;
	if (prop.type !== 'Identifier') {
		return null;
	}

	const method = prop.name;
	if (CONSOLE_METHODS.has(method)) {
		return method;
	}
	return null;
};

export const noConsoleInSource = {
	meta: {
		type: 'problem' as const,
		docs: {
			description: 'Disallow console calls in app source files; use the app logger instead.',
			recommended: false,
		},
		fixable: 'code' as const,
		schema: [
			{
				type: 'object',
				properties: {
					logger: {
						type: 'object',
						properties: {
							from: { type: 'string', minLength: 1 },
							import: { type: 'string', minLength: 1 },
							methods: { type: 'array', items: { type: 'string' } },
						},
						required: ['from', 'import'],
						additionalProperties: false,
					},
				},
				additionalProperties: false,
			},
		],
		messages: {
			unexpected: 'Use the app logger instead of `console.{{method}}(...)` in source files.',
		},
	},
	create(context: Context): Visitor {
		if (!isSourceFile(context.filename, context.cwd) || hasNodeShebang(context)) {
			return {};
		}

		const logger = (context.options[0] as { logger?: LoggerOption } | undefined)?.logger;
		const methods = new Set(logger?.methods ?? DEFAULT_LOGGER_METHODS);
		let program: ESTree.Program | null = null;

		return {
			Program(node) {
				program = node;
			},
			CallExpression(n) {
				const callee = n.callee;

				if (callee.type !== 'MemberExpression') {
					return;
				}

				const method = getConsoleMethod(callee);
				if (method === null) {
					return;
				}

				const scope = context.sourceCode.getScope(n);
				if (isConsoleShadowed(scope)) {
					return;
				}

				const prog: ESTree.Program | null = program;
				const found = logger && prog ? loggerLocal(prog, logger) : null;
				const existing = found?.local ?? null;
				const name = existing ?? logger?.import ?? '';
				const fixable =
					logger && prog && !found?.blocked && methods.has(method) && !isNameShadowed(scope, name, existing !== null);
				context.report({
					node: n,
					messageId: 'unexpected',
					data: { method },
					fix:
						fixable && logger && prog
							? (fixer: Fixer): Fix[] => {
									const fixes = [fixer.replaceText(callee, name + '.' + method)];
									if (existing === null) {
										const line = 'import { ' + logger.import + " } from '" + logger.from + "';";
										const dir = lastDirective(prog);
										fixes.push(
											dir ? fixer.insertTextAfter(dir, '\n' + line) : fixer.insertTextBefore(prog, line + '\n'),
										);
									}
									return fixes;
								}
							: undefined,
				});
			},
		};
	},
};
