import path from 'node:path';
import appStore from '../store/app.js';
import { execute } from '../core/executor/index.js';

/** CLI-обработчик: использует уже загруженный каталог, не ищет рецепты повторно. */
export async function exec(recipeId: string): Promise<void> {
	const loadedRecipe = appStore.RECIPES.get(recipeId);
	if(!loadedRecipe) throw new Error(`Рецепт не найден: ${recipeId}. Доступные рецепты: ff recipes`);
	const previous = appStore.RECIPE;
	appStore.RECIPE = loadedRecipe.recipe;
	try {
		await execute({ loadedRecipe, projectRoot: path.resolve(appStore.WORKDIR) });
	} finally {
		appStore.RECIPE = previous;
	}
}
