// Сборка расширения: ядро ff (../src) и код расширения собираются в один CommonJS-файл.
// Встроенные рецепты копируются рядом, чтобы попасть в .vsix.
import { build, context } from 'esbuild';
import { cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');

await rm(path.join(here, 'recipes'), { recursive: true, force: true });
await cp(path.join(here, '..', 'recipes'), path.join(here, 'recipes'), { recursive: true });

/** @type {import('esbuild').BuildOptions} */
const options = {
	entryPoints: [path.join(here, 'src', 'extension.ts')],
	outfile: path.join(here, 'dist', 'extension.js'),
	bundle: true,
	platform: 'node',
	format: 'cjs',
	target: 'node20',
	external: ['vscode'],
	sourcemap: !production,
	minify: production,
	// В CommonJS нет import.meta: ядро использует его только для пути
	// к встроенным рецептам, а расширение передаёт этот путь само.
	define: { 'import.meta.url': '__ffImportMetaUrl' },
	banner: { js: 'const __ffImportMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
	logLevel: 'info',
};

if(watch) {
	const ctx = await context(options);
	await ctx.watch();
} else {
	await build(options);
}
