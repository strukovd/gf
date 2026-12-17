import path from 'node:path';
import appStore from '../store/app.js';
import { execute } from '../core/executor/index.js';
import { printSummary, resolveDiffMode, showDiff } from '../core/diff.js';

export type ExecOptions = {
	dryRun?: boolean;
	diff?: string | boolean;
};

/** CLI-обработчик: использует уже загруженный каталог, не ищет рецепты повторно. */
export async function exec(recipeId: string, options: ExecOptions = {}): Promise<void> {
	const loadedRecipe = appStore.RECIPES.get(recipeId);
	if(!loadedRecipe) throw new Error(`Рецепт не найден: ${recipeId}. Доступные рецепты: ff recipes`);
	const dryRun = options.dryRun ?? false;
	const diffMode = resolveDiffMode(options.diff, dryRun); // ошибку в флаге — до выполнения
	const projectRoot = path.resolve(appStore.WORKDIR);
	const previous = appStore.RECIPE;
	appStore.RECIPE = loadedRecipe.recipe;
	try {
		const changes = await execute({ loadedRecipe, projectRoot }, { dryRun });
		printSummary(changes, projectRoot);
		await showDiff(changes, diffMode, projectRoot, dryRun);
	} finally {
		appStore.RECIPE = previous;
	}
}
