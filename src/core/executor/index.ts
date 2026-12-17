import type { RecipeContext, RecipeStep } from '../../types/types.js';
import { createFile, addText, replaceText } from './actions/files.js';
import { run } from './actions/run.js';
import { validateSteps } from './validate.js';
import { logger } from '../../utils/logger.js';

// Точка входа executor: проверяем рецепт и последовательно выполняем действия.
const handlers = {
	CREATE_FILE: createFile,
	APPEND: addText,
	PREPEND: addText,
	REPLACE: replaceText,
	RUN: run,
	MANUAL: async (step, _context) => {
		logger.output(`${step.title}\n${step.text}`);
	},
} satisfies { [Action in RecipeStep['action']]: (step: RecipeStep & { action: Action }, context: RecipeContext) => Promise<void> };

export async function execute(context: RecipeContext): Promise<void> {
	const { recipe } = context.loadedRecipe;
	validateSteps(recipe.steps);
	logger.info(`Применяю рецепт: ${recipe.title ?? recipe.key}`);
	for(const [index, step] of recipe.steps.entries()) {
		logger.info(`[${index + 1}/${recipe.steps.length}] ${step.action}${step.desc ? ` · ${step.desc}` : ''}`);
		try {
			// Валидация и таблица гарантируют соответствие действия обработчику.
			const handler = handlers[step.action] as (step: RecipeStep, context: RecipeContext) => Promise<void>;
			await handler(step, context);
		} catch(error) {
			throw new Error(`Рецепт ${recipe.key}, шаг ${index + 1} (${step.action}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
		}
	}
	logger.success(`Рецепт ${recipe.key} выполнен · шагов: ${recipe.steps.length}`);
}
