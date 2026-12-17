import type { ExecuteOptions, RecipeContext, RecipeStep, StepContext } from '../../types/types.js';
import { createFile, addText, replaceText } from './actions/files.js';
import { run } from './actions/run.js';
import { insertText } from './actions/insert.js';
import { check } from './actions/check.js';
import { validateSteps } from './validate.js';
import { Workspace, type FileChange } from './workspace.js';
import { logger } from '../../utils/logger.js';

export type { FileChange } from './workspace.js';

// Точка входа executor: проверяем рецепт и последовательно выполняем действия.
const handlers = {
	CREATE_FILE: createFile,
	APPEND: addText,
	PREPEND: addText,
	INSERT_AFTER: insertText,
	INSERT_BEFORE: insertText,
	REPLACE: replaceText,
	CHECK: check,
	RUN: run,
	MANUAL: async (step, context) => {
		if(context.onManual) await context.onManual(step.title, step.text);
		else logger.output(`${step.title}\n${step.text}`);
	},
} satisfies { [Action in RecipeStep['action']]: (step: RecipeStep & { action: Action }, context: StepContext) => Promise<void> };

/**
 * Выполняет рецепт и возвращает изменённые файлы.
 * Изменения копятся в памяти и записываются перед RUN и после последнего шага;
 * при ошибке незаписанные изменения отбрасываются. В dry-run ничего не записывается.
 */
export async function execute(context: RecipeContext, options: ExecuteOptions = {}): Promise<FileChange[]> {
	const { recipe } = context.loadedRecipe;
	validateSteps(recipe.steps);
	const stepContext: StepContext = { ...context, ...options, workspace: new Workspace() };
	logger.info(`${options.dryRun ? 'Проверяю (dry-run)' : 'Применяю'} рецепт: ${recipe.title ?? recipe.key}`);
	for(const [index, step] of recipe.steps.entries()) {
		logger.info(`[${index + 1}/${recipe.steps.length}] ${step.action}${step.desc ? ` · ${step.desc}` : ''}`);
		try {
			// Валидация и таблица гарантируют соответствие действия обработчику.
			const handler = handlers[step.action] as (step: RecipeStep, context: StepContext) => Promise<void>;
			await handler(step, stepContext);
		} catch(error) {
			throw new Error(`Рецепт ${recipe.key}, шаг ${index + 1} (${step.action}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
		}
	}
	if(!options.dryRun) await stepContext.workspace.flush();
	const changes = await stepContext.workspace.changes();
	logger.success(`Рецепт ${recipe.key} ${options.dryRun ? 'проверен' : 'выполнен'} · шагов: ${recipe.steps.length} · файлов изменено: ${changes.length}`);
	return changes;
}
