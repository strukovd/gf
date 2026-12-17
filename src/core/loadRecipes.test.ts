import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadRecipes } from './loadRecipes.js';
import appStore from '../store/app.js';

test('загрузка локальных рецептов', async t => {
	const root = await mkdtemp(path.join(os.tmpdir(), 'ff-recipes-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	async function put(file: string, content: string) {
		const target = path.join(root, file);
		await mkdir(path.dirname(target), { recursive: true });
		await writeFile(target, content);
	}

	await t.test('вложенные группы, три формата и пропуск служебных файлов', async () => {
		await put('vue/modal.yml', 'key: modal\ntitle: Modal\nsteps: []\n$resources: {example: text}');
		await put('nest/modal.yaml', 'key: modal\nsteps: []');
		await put('linux/bash/setup.json', JSON.stringify({ key: 'setup', steps: [] }));
		await put('plain.yml', 'key: plain\nsteps: []');
		await put('index.yml', '- key: ignored');
		await put('vue/index.json', 'not a recipe');
		await put('notes.txt', 'not a recipe');
		const loaded = await loadRecipes(root);
		assert.deepEqual([...loaded.keys()], ['linux/bash/setup', 'nest/modal', 'plain', 'vue/modal']);
		assert.equal(appStore.RECIPES, loaded);
		assert.deepEqual(loaded.get('vue/modal'), {
			recipe: { key: 'modal', title: 'Modal', steps: [], $resources: { example: 'text' } },
			group: 'vue',
			filePath: path.join(root, 'vue/modal.yml'),
			recipeDir: path.join(root, 'vue'),
		});
	});

	await t.test('дубликат в одной группе отклоняется, store сохраняется', async () => {
		const previous = appStore.RECIPES;
		await put('vue/duplicate.yml', 'key: modal\nsteps: []');
		await assert.rejects(loadRecipes(root), /Дубликат рецепта "vue\/modal"/);
		assert.equal(appStore.RECIPES, previous);
		await rm(path.join(root, 'vue/duplicate.yml'));
	});

	await t.test('ошибки структуры и синтаксиса содержат путь, store сохраняется', async () => {
		const previous = appStore.RECIPES;
		for(const content of ['key: invalid', 'key: [', '[]']) {
			await put('broken.yml', content);
			await assert.rejects(loadRecipes(root), /Не удалось загрузить рецепт .*broken\.yml/);
			assert.equal(appStore.RECIPES, previous);
		}
		await rm(path.join(root, 'broken.yml'));
	});

	await t.test('повторная загрузка убирает удалённые рецепты', async () => {
		await rm(path.join(root, 'vue'), { recursive: true });
		assert.equal((await loadRecipes(root)).has('vue/modal'), false);
	});

	await t.test('пустая папка и отсутствующая папка различаются', async () => {
		const empty = path.join(root, 'empty');
		await mkdir(empty);
		assert.equal((await loadRecipes(empty)).size, 0);
		await assert.rejects(loadRecipes(path.join(root, 'missing')), /ENOENT/);
	});
});

