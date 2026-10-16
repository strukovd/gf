import type { LoadedRecipe, Recipe } from '../types/types.js';

// Глобальные переменные
const appStore = {
	WORKDIR: process.cwd(), // Текущий рабочий каталог
	RUN_PARAMS: { // TODO: нужно заполнить при запуске
		VERBOSE: true, // Флаг подробного вывода
	},
	RECIPES: new Map<string, LoadedRecipe>(), // Все рецепты, ключ — группа/key
	RECIPE: null as Recipe | null, // Текущий\исполняемый рецепт (объект)
};

export default appStore;
