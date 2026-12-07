import { parseConfig, type QualityConfig } from '../src/quality/config.ts';
import type { CoderotSnapshot } from '../src/quality/snapshot.ts';

export const zone = { complexityPer1k: 10, duplicationPer1k: 20 };

/** PublyApp-shaped zones: the same precedence the original hardcoded. */
export const configObject = () => ({
	zones: [
		{
			name: 'tooling',
			priority: 30,
			include: ['packages/scripts-ts/**', 'apps/front/scripts/**'],
			baseline: zone,
		},
		{
			name: 'tests-api',
			priority: 20,
			include: [
				'apps/api/**/*.Spec.cs',
				'apps/api/Lib/Testing/**',
				'apps/api/Tests/**',
			],
			baseline: zone,
		},
		{
			name: 'tests-front',
			priority: 20,
			include: [
				'apps/front/src/**/*.test.*',
				'apps/front/src/**/*.spec.*',
				'apps/front/src/**/__tests__/**',
				'apps/front/e2e/**',
				'apps/front/tests/**',
			],
			baseline: zone,
		},
		{
			name: 'api',
			priority: 10,
			include: ['apps/api/**'],
			baseline: zone,
		},
		{
			name: 'front',
			priority: 10,
			include: ['apps/front/src/**', 'packages/shared-ts/**'],
			baseline: zone,
		},
	],
	exclude: ['packages/client-ts/**'],
	tests: [
		'**/*.test.*',
		'**/*.spec.*',
		'**/*.Spec.cs',
		'**/__tests__/**',
		'apps/api/Lib/Testing/**',
		'apps/api/Tests/**',
		'apps/front/e2e/**',
		'apps/front/tests/**',
	],
	tolerancePer1k: 0.5,
	functionCap: 15,
	prSizeMaxLines: 600,
	exceptions: [],
	ownerApproved: [],
});

export const config = (): QualityConfig =>
	parseConfig(JSON.stringify(configObject()));

export const snapshot = (
	functions: {
		name: string;
		start: number;
		end: number;
		cognitive: number;
	}[],
	file = 'apps/api/Modules/A.cs',
): CoderotSnapshot => ({
	files: [{ path: file, blob: 'b', test: false }],
	blobs: {
		b: { sloc: 100, functions: functions.map((fn) => ({ ...fn })) },
	},
	clones: [
		{
			locations: [
				{ path: file, start: 1, end: 10 },
				{ path: file, start: 5, end: 14 },
			],
		},
	],
});
