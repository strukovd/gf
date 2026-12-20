import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadRecipes } from './loadRecipes.js';
import { collectReferences, compareProject, matchFile, matchFileName, renderReference } from './references.js';

test('эталоны из рецептов', async t => {
	const root = await mkdtemp(path.join(os.tmpdir(), 'ff-references-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	async function put(file: string, content: string) {
		const target = path.join(root, file);
		await mkdir(path.dirname(target), { recursive: true });
		await writeFile(target, content);
	}

	await put('recipes/nuxt/files/Button.vue', '<NuxtLink/>\n');
	await put('recipes/nuxt/files/Icon.vue', 'icon\n');
	await put('recipes/nuxt/base.yml', [
		'key: base',
		'steps:',
		'  - { action: CREATE_FILE, from: F::files/Button.vue, to: app/Button.vue }',
		'  - { action: CREATE_FILE, from: F::files/Icon.vue, to: app/Icon.vue }',
		'  - { action: CREATE_FILE, from: inline, to: ~/home.txt }',
	].join('\n'));
	await put('recipes/nest/config.yml', "key: config\nsteps:\n  - { action: CHECK, dependency: '@nestjs/core' }\n  - { action: CREATE_FILE, from: env, to: .env.example }");
	await put('recipes/nuxt/modal.yml', 'key: modal\nsteps:\n  - { action: CREATE_FILE, from: F::files/Icon.vue, to: ./app/Icon.vue }');
	await put('recipes/vue/base.yml', [
		'key: base',
		'steps:',
		'  - { action: CREATE_FILE, from: F::../nuxt/files/Button.vue, to: src/Button.vue }',
		"  - { action: REPLACE, to: src/Button.vue, flags: g, skipIfContains: RouterLink, replace: [['NuxtLink', 'RouterLink']] }",
	].join('\n'));
	const references = collectReferences(await loadRecipes(path.join(root, 'recipes')));

	await t.test('один файл из нескольких рецептов — один эталон, ~/ не учитывается', () => {
		assert.deepEqual(references.map(r => `${r.group}:${r.target}:${r.recipeIds.join(',')}`).sort(), [
			'nest:.env.example:nest/config',
			'nuxt:app/Button.vue:nuxt/base',
			'nuxt:app/Icon.vue:nuxt/base,nuxt/modal',
			'vue:src/Button.vue:vue/base',
		]);
	});

	await t.test('эталон учитывает REPLACE того же рецепта', async () => {
		const vue = references.find(r => r.target === 'src/Button.vue')!;
		assert.equal(vue.sourcePath, path.join(root, 'recipes/nuxt/files/Button.vue'));
		assert.equal(await renderReference(vue, root), '<RouterLink/>\n');
	});

	await t.test('файл проекта находит эталон и корень проекта', () => {
		const file = path.join(root, 'project/app/Icon.vue');
		assert.deepEqual(matchFile(references, file).map(m => [m.reference.target, m.root]), [['app/Icon.vue', path.join(root, 'project')]]);
		assert.deepEqual(matchFile(references, path.join(root, 'project/other/Icon.vue')), []);
		assert.deepEqual(matchFileName(references, path.join(root, 'project/other/Icon.vue')).map(r => r.target), ['app/Icon.vue']);
	});

	await t.test('сравнение проекта: только подходящие рецепты, CRLF не различие', async () => {
		await put('project/package.json', JSON.stringify({ dependencies: { nuxt: '^4' } }));
		await put('project/.env.example', 'A=1');
		await put('project/app/Icon.vue', 'icon\r\n');
		await put('project/app/Button.vue', '<NuxtLink to="/"/>\n');
		const entries = await compareProject(references, path.join(root, 'project'));
		assert.deepEqual(entries.map(e => `${e.reference.target}:${e.status}`), ['app/Button.vue:different', 'app/Icon.vue:same']);
	});

	await t.test('в пустом проекте нечего сравнивать', async () => {
		await mkdir(path.join(root, 'empty'));
		assert.deepEqual(await compareProject(references, path.join(root, 'empty')), []);
	});
});
