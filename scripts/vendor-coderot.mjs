// Copies coderot and its exact production closure into `vendor/` before packing.
// npm's bundledDependencies is not used: pnpm strips the executable bit of jscpd's
// Rust binary and npm 11 fails to pack that layout. Regular files keep the tarball
// publishable with both npm and pnpm.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const vendor = path.join(root, 'vendor');
fs.rmSync(vendor, { recursive: true, force: true });

const [tree] = JSON.parse(
	execFileSync('pnpm', ['list', '--prod', '--depth', 'Infinity', '--json'], {
		cwd: root,
		encoding: 'utf8',
	}),
);
const versions = new Map();
const walk = (dependencies) => {
	for (const [name, dependency] of Object.entries(dependencies ?? {})) {
		if (dependency.version) {
			const seen = versions.get(name) ?? new Set();
			seen.add(dependency.version);
			versions.set(name, seen);
		}
		walk(dependency.dependencies);
	}
};
walk(tree.dependencies);
for (const [name, seen] of versions) {
	if (seen.size > 1) {
		throw new Error(
			`vendor-coderot: ${name} has several versions (${[...seen].join(', ')}); flattening would break resolution`,
		);
	}
}

let copied = 0;
for (const name of [...versions.keys()].sort()) {
	const source = path.join(root, 'node_modules', name);
	if (!fs.existsSync(source)) {
		continue; // optional native package for another platform
	}
	const target = path.join(vendor, 'node_modules', name);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.cpSync(source, target, {
		recursive: true,
		dereference: true,
		preserveTimestamps: true,
	});
	copied += 1;
}
if (!fs.existsSync(path.join(vendor, 'node_modules/@coderot-ai/cli/dist/coderot.js'))) {
	throw new Error('vendor-coderot: @coderot-ai/cli was not copied');
}
console.log(`vendored ${copied} packages into vendor/`);
