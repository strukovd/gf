import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { execute } from './index.js';
import { resolveContent } from './content.js';
import { resolveTarget } from './paths.js';
import { exec } from '../../commands/exec.js';
import appStore from '../../store/app.js';
import type { RecipeContext, RecipeStep } from '../../types/types.js';

test('движок рецептов', async t => {
	const root = await mkdtemp(path.join(os.tmpdir(), 'ff-exec-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const context: RecipeContext = {
		projectRoot: root,
		loadedRecipe: {
			group: 'test', filePath: path.join(root, 'recipe.yml'), recipeDir: root, source: 'builtin',
			recipe: { key: 'test', steps: [], $resources: { body: 'owner=local\n' } },
		},
	};
	const run = async (steps: RecipeStep[]) => {
		context.loadedRecipe.recipe.steps = steps;
		await execute(context);
	};

	await t.test('создание, ресурсы, последовательность, повторный запуск и конфликт', async () => {
		const steps: RecipeStep[] = [
			{ action: 'CREATE_FILE', to: 'nested/config', from: 'mode=dev\n' },
			{ action: 'PREPEND', to: 'nested/config', from: '# header\n' },
			{ action: 'APPEND', to: 'nested/config', from: 'R::body', block: { start: '# [start]', end: '# [end]' } },
			{ action: 'REPLACE', to: 'nested/config', replace: [['mode=dev', 'mode=prod']], skipIfContains: 'mode=prod' },
		];
		await run(steps);
		const expected = '# header\nmode=prod\n# [start]\nowner=local\n# [end]\n';
		assert.equal(await readFile(path.join(root, 'nested/config'), 'utf8'), expected);
		await run(steps);
		assert.equal(await readFile(path.join(root, 'nested/config'), 'utf8'), expected);
		context.loadedRecipe.recipe.$resources!.body = 'owner=updated $&';
		await run([steps[2]!]);
		assert.match(await readFile(path.join(root, 'nested/config'), 'utf8'), /owner=updated \$&/);
		await run([{ action: 'CREATE_FILE', to: 'nested/config', from: '', onConflict: 'replace' }]);
		assert.equal(await readFile(path.join(root, 'nested/config'), 'utf8'), '');
	});

	await t.test('F:: относительно рецепта и пути ~/ относительно home', async () => {
		await writeFile(path.join(root, 'resource.txt'), 'file resource');
		assert.equal(await resolveContent('F::resource.txt', context), 'file resource');
		assert.equal(resolveTarget('~/example', context), path.join(os.homedir(), 'example'));
		await assert.rejects(resolveContent('R::missing', context), /Ресурс не найден/);
	});

	await t.test('APPEND и PREPEND создают файл и не дублируют текст', async () => {
		const steps: RecipeStep[] = [
			{ action: 'APPEND', to: 'new', from: 'tail' },
			{ action: 'PREPEND', to: 'new', from: 'head' },
		];
		await run(steps);
		await run(steps);
		assert.equal(await readFile(path.join(root, 'new'), 'utf8'), 'head\ntail\n');
	});

	await t.test('все шаги проверяются до первого изменения', async () => {
		for(const bad of [
			{ type: 'INSERT' }, { action: 'UNKNOWN' }, { action: 'RUN', command: '' },
			{ action: 'CREATE_FILE', to: 'x', from: null },
			{ action: 'REPLACE', to: 'x', replace: [['[', 'x']] },
		]) {
			const steps = [{ action: 'CREATE_FILE', to: 'must-not-exist', from: 'oops' }, bad] as RecipeStep[];
			await assert.rejects(run(steps), /Шаг 2/);
			await assert.rejects(readFile(path.join(root, 'must-not-exist')), /ENOENT/);
		}
	});

	await t.test('REPLACE: flags, группы и ошибка без частичной записи файла', async () => {
		await writeFile(path.join(root, 'replace'), 'a1 a2');
		await run([{ action: 'REPLACE', to: 'replace', flags: 'g', replace: [['a(\\d)', 'b$1']] }]);
		assert.equal(await readFile(path.join(root, 'replace'), 'utf8'), 'b1 b2');
		await assert.rejects(run([{ action: 'REPLACE', to: 'replace', replace: [['b1', 'c1'], ['missing', 'x']] }]), /Нет совпадения/);
		assert.equal(await readFile(path.join(root, 'replace'), 'utf8'), 'b1 b2');
	});

	await t.test('повреждённые маркеры отклоняются без изменения файла', async () => {
		await writeFile(path.join(root, 'broken'), '# start\nold');
		await assert.rejects(run([{ action: 'APPEND', to: 'broken', from: 'new', block: { start: '# start', end: '# end' } }]), /Повреждён/);
		assert.equal(await readFile(path.join(root, 'broken'), 'utf8'), '# start\nold');
	});

	await t.test('RUN ожидается; cwd, буквальные аргументы и остановка после ошибки', async () => {
		await run([
			{ action: 'RUN', command: '/bin/sh', args: ['-c', 'printf "%s" "$1" > exec-result', 'sh', '$HOME; literal'], cwd: 'nested' },
			{ action: 'REPLACE', to: 'nested/exec-result', replace: [['literal', 'ok']] },
		]);
		assert.equal(await readFile(path.join(root, 'nested/exec-result'), 'utf8'), '$HOME; ok');
		await assert.rejects(run([
			{ action: 'RUN', command: '/bin/sh', args: ['-c', 'exit 7'] },
			{ action: 'CREATE_FILE', to: 'after-error', from: 'oops' },
		]), /код 7/);
		await assert.rejects(readFile(path.join(root, 'after-error')), /ENOENT/);
		await assert.rejects(run([{ action: 'RUN', command: '/does-not-exist' }]), /ENOENT/);
	});

	await t.test('workspace: список изменений, dry-run и отказ без частичной записи', async () => {
		await writeFile(path.join(root, 'ws'), 'one\n');
		const steps: RecipeStep[] = [
			{ action: 'APPEND', to: 'ws', from: 'two' },
			{ action: 'CREATE_FILE', to: 'ws-new', from: 'new' },
			{ action: 'RUN', command: '/bin/sh', args: ['-c', 'exit 0'] },
		];
		context.loadedRecipe.recipe.steps = steps;
		const planned = await execute(context, { dryRun: true });
		assert.deepEqual(planned.map(change => [path.basename(change.path), change.before, change.after]), [
			['ws', 'one\n', 'one\ntwo\n'],
			['ws-new', null, 'new'],
		]);
		assert.equal(await readFile(path.join(root, 'ws'), 'utf8'), 'one\n');
		await assert.rejects(readFile(path.join(root, 'ws-new')), /ENOENT/);

		await assert.rejects(run([
			{ action: 'APPEND', to: 'ws', from: 'two' },
			{ action: 'REPLACE', to: 'ws', replace: [['missing', 'x']] },
		]), /Нет совпадения/);
		assert.equal(await readFile(path.join(root, 'ws'), 'utf8'), 'one\n');

		context.loadedRecipe.recipe.steps = steps;
		const applied = await execute(context);
		assert.equal(applied.length, 2);
		assert.equal(await readFile(path.join(root, 'ws'), 'utf8'), 'one\ntwo\n');
		context.loadedRecipe.recipe.steps = steps;
		assert.deepEqual(await execute(context), []);
	});

	await t.test('RUN видит изменения предыдущих шагов, а следующие шаги — результат RUN', async () => {
		await run([
			{ action: 'CREATE_FILE', to: 'before-run', from: 'from recipe', onConflict: 'replace' },
			{ action: 'RUN', command: '/bin/sh', args: ['-c', 'cat before-run > after-run; printf " + run" >> after-run'] },
			{ action: 'APPEND', to: 'after-run', from: ' + append' },
		]);
		assert.equal(await readFile(path.join(root, 'after-run'), 'utf8'), 'from recipe + run\n + append\n');
	});

	await t.test('runCommand и onManual подменяют RUN и MANUAL', async () => {
		const calls: string[] = [];
		context.loadedRecipe.recipe.steps = [
			{ action: 'CREATE_FILE', to: 'custom-run', from: 'written', onConflict: 'replace' },
			{ action: 'RUN', command: 'tool', args: ['a', 'b'], cwd: 'nested' },
		];
		await execute(context, {
			runCommand: async (command, args, cwd) => {
				calls.push(`${command} ${args.join(' ')} @ ${path.relative(root, cwd)}`);
				calls.push(await readFile(path.join(root, 'custom-run'), 'utf8'));
			},
		});
		assert.deepEqual(calls, ['tool a b @ nested', 'written']);
		const manual: string[] = [];
		context.loadedRecipe.recipe.steps = [{ action: 'MANUAL', title: 'Шаг', text: 'сделать руками' }];
		await execute(context, { onManual: (title, text) => { manual.push(`${title}: ${text}`); } });
		assert.deepEqual(manual, ['Шаг: сделать руками']);
		context.loadedRecipe.recipe.steps = [{ action: 'RUN', command: 'tool' }];
		await assert.rejects(execute(context, { runCommand: async () => { throw new Error('boom'); } }), /шаг 1 \(RUN\): boom/);
	});

	await t.test('INSERT_AFTER и INSERT_BEFORE: строкой ниже/выше, без дублей, CRLF', async () => {
		await writeFile(path.join(root, 'insert'), 'import a;\nconst app = create(\n  x);\nlisten();');
		const steps: RecipeStep[] = [
			{ action: 'INSERT_AFTER', to: 'insert', match: 'const app = create\\([^;]*\\);', from: '  setup();\n' },
			{ action: 'INSERT_BEFORE', to: 'insert', match: 'listen\\(', from: '  swagger();' },
			{ action: 'INSERT_AFTER', to: 'insert', match: 'listen\\(\\);', from: '// end' },
			{ action: 'INSERT_BEFORE', to: 'insert', match: '^import', from: '// start' },
		];
		await run(steps);
		await run(steps);
		const expected = '// start\nimport a;\nconst app = create(\n  x);\n  setup();\n  swagger();\nlisten();\n// end';
		assert.equal(await readFile(path.join(root, 'insert'), 'utf8'), expected);

		await writeFile(path.join(root, 'insert-crlf'), 'a\r\nb\r\n');
		await run([{ action: 'INSERT_AFTER', to: 'insert-crlf', match: '^a', from: 'x\ny\n' }]);
		assert.equal(await readFile(path.join(root, 'insert-crlf'), 'utf8'), 'a\r\nx\r\ny\r\nb\r\n');

		await assert.rejects(run([{ action: 'INSERT_AFTER', to: 'insert', match: 'missing', from: 'never-inserted' }]), /Нет совпадения/);
		await run([{ action: 'INSERT_AFTER', to: 'insert', match: '^import', from: 'other', skipIfContains: 'setup()' }]);
		assert.equal(await readFile(path.join(root, 'insert'), 'utf8'), expected);
	});

	await t.test('CHECK: файл, содержимое, зависимость; сообщение автора', async () => {
		await writeFile(path.join(root, 'package.json'), JSON.stringify({ devDependencies: { vue: '*' } }));
		await writeFile(path.join(root, 'checked'), 'createApp(App)');
		await run([
			{ action: 'CHECK', dependency: 'vue' },
			{ action: 'CHECK', file: 'checked', contains: 'createApp\\(', notContains: '\\.use\\(' },
		]);
		await assert.rejects(run([{ action: 'CHECK', dependency: '@nestjs/core', message: 'Это не Nest' }]), /Это не Nest \(в package\.json нет зависимости/);
		await assert.rejects(run([{ action: 'CHECK', file: 'nope' }]), /файл не найден/);
		await assert.rejects(run([{ action: 'CHECK', file: 'checked', notContains: 'App' }]), /есть совпадение/);
		await assert.rejects(run([{ action: 'CHECK', file: 'checked', dependency: 'vue' } as RecipeStep]), /ровно одно/);
		// CHECK видит изменения предыдущих шагов, ещё не записанные на диск.
		await run([
			{ action: 'APPEND', to: 'checked', from: '.use(x)' },
			{ action: 'CHECK', file: 'checked', contains: '\\.use\\(' },
		]);
	});

	await t.test('CLI-обработчик берёт рецепт из store и сбрасывает текущий рецепт', async () => {
		const oldDirectory = appStore.WORKDIR;
		const oldRecipes = appStore.RECIPES;
		const oldRecipe = appStore.RECIPE;
		try {
			appStore.WORKDIR = root;
			context.loadedRecipe.recipe.steps = [{ action: 'CREATE_FILE', to: 'from-store', from: 'ok' }];
			appStore.RECIPES = new Map([['test/test', context.loadedRecipe]]);
			await exec('test/test');
			assert.equal(await readFile(path.join(root, 'from-store'), 'utf8'), 'ok');
			assert.equal(appStore.RECIPE, oldRecipe);
			await assert.rejects(exec('missing'), /Рецепт не найден/);
		} finally {
			appStore.WORKDIR = oldDirectory;
			appStore.RECIPES = oldRecipes;
			appStore.RECIPE = oldRecipe;
		}
	});
});
