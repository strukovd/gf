import * as vscode from 'vscode';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { setLogSink, type LogLevel } from '../../src/utils/logger.js';
import { userRecipesDir } from '../../src/core/loadRecipes.js';
import appStore from '../../src/store/app.js';
import { RecipesTree, watchRecipes, type RecipeNode } from './recipesTree.js';
import { RecipeRunner, Snapshots } from './apply.js';
import { pickProjectRoot, pickRecipe } from './pick.js';
import { ReferenceCompare } from './compare.js';

const ANSI = /\x1b\[[0-9;]*m/g;

/** Сообщения ядра (logger) — в панель Output → FF. */
function connectLogger(log: vscode.LogOutputChannel): void {
	const write: Record<LogLevel, (message: string) => void> = {
		output: message => log.info(message),
		info: message => log.info(message),
		success: message => log.info(`✔ ${message}`),
		warn: message => log.warn(message),
		error: message => log.error(message),
		debug: message => log.info(`› ${message}`),
	};
	setLogSink((level, message) => write[level](message.replace(ANSI, '')));
}

function syncSettings(): void {
	appStore.RUN_PARAMS.VERBOSE = vscode.workspace.getConfiguration('ff').get('verbose', false);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	const log = vscode.window.createOutputChannel('FF', { log: true });
	context.subscriptions.push(log);
	connectLogger(log);
	syncSettings();

	// При разработке (F5) встроенные рецепты читаются из репозитория, а не из копии в vscode/recipes.
	const development = context.extensionMode === vscode.ExtensionMode.Development;
	const builtinDir = development
		? path.resolve(context.extensionPath, '..', 'recipes')
		: path.join(context.extensionPath, 'recipes');
	const tree = new RecipesTree(builtinDir, log);
	let watcher = watchRecipes(tree, development);
	const snapshots = new Snapshots();
	const runner = new RecipeRunner(snapshots, log);
	const compare = new ReferenceCompare(tree, snapshots, development);

	/** Ошибка команды — сообщение и лог, а не тихий сбой. */
	const safe = <A extends unknown[]>(run: (...args: A) => Promise<void>) => async (...args: A) => {
		try {
			await run(...args);
		} catch(error) {
			const message = error instanceof Error ? error.message : String(error);
			log.error(message);
			const choice = await vscode.window.showErrorMessage(message, 'Показать лог');
			if(choice) log.show();
		}
	};

	/** Рецепт из дерева или из списка; папка — из Explorer или выбор пользователя. */
	const withRecipe = (action: 'apply' | 'preview') => async (arg?: RecipeNode | vscode.Uri) => {
		const node = arg && !(arg instanceof vscode.Uri) && arg.kind === 'recipe' ? arg : undefined;
		const loaded = node?.loaded ?? await pickRecipe(tree.recipes, action === 'apply' ? 'Какой рецепт применить?' : 'Предпросмотр рецепта');
		if(!loaded) return;
		const root = await pickProjectRoot(arg instanceof vscode.Uri ? arg : undefined);
		if(!root) return;
		await runner[action](loaded, root);
	};

	context.subscriptions.push(
		snapshots.register(),
		...compare.register(),
		vscode.commands.registerCommand('ff.compareFile', safe((uri?: vscode.Uri) => compare.compareFile(uri))),
		vscode.commands.registerCommand('ff.compareProject', safe((uri?: vscode.Uri) => compare.compareProject(uri))),
		vscode.commands.registerCommand('ff.takeReference', safe(() => compare.takeReference())),
		vscode.commands.registerCommand('ff.pushToReference', safe(() => compare.pushToReference())),
		vscode.commands.registerCommand('ff.apply', withRecipe('apply')),
		vscode.commands.registerCommand('ff.preview', withRecipe('preview')),
		vscode.window.createTreeView('ff.recipes', { treeDataProvider: tree, showCollapseAll: true }),
		{ dispose: () => watcher.dispose() },
		vscode.workspace.onDidChangeConfiguration(event => {
			if(event.affectsConfiguration('ff')) syncSettings();
		}),
		vscode.commands.registerCommand('ff.refresh', () => tree.reload()),
		vscode.commands.registerCommand('ff.showLog', () => log.show()),
		vscode.commands.registerCommand('ff.openRecipe', async (node?: RecipeNode) => {
			if(node?.kind !== 'recipe') return;
			await vscode.window.showTextDocument(vscode.Uri.file(node.loaded.filePath));
		}),
		vscode.commands.registerCommand('ff.openUserRecipes', async () => {
			// Своих рецептов может ещё не быть: создаём папку и начинаем следить за ней.
			const dir = userRecipesDir();
			await mkdir(dir, { recursive: true });
			watcher.dispose();
			watcher = watchRecipes(tree, development);
			await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dir), { forceNewWindow: true });
		}),
	);
	await tree.reload();
}

export function deactivate(): void {}
