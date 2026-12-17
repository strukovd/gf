import type { Workspace } from '../core/executor/workspace.js';

export type LoadedRecipe = {
	recipe: Recipe;
	group: string;
	filePath: string;
	recipeDir: string;
};

export type Recipe = {
	key: string;
	title?: string;
	description?: string;
	steps: RecipeStep[];
	$resources?: Record<string, string>;
};

export type RecipeContext = {
	loadedRecipe: LoadedRecipe;
	projectRoot: string;
};

export type ExecuteOptions = {
	/** Не записывать файлы и не запускать RUN, только собрать изменения. */
	dryRun?: boolean;
};

/** Контекст, который получают обработчики действий. */
export type StepContext = RecipeContext & ExecuteOptions & {
	workspace: Workspace;
};

type StepBase = { desc?: string };
export type CreateFileStep = StepBase & {
	action: 'CREATE_FILE';
	from: string;
	to: string;
	onConflict?: 'skip' | 'replace' | 'overwrite';
};
export type AddTextStep = StepBase & {
	action: 'APPEND' | 'PREPEND';
	from: string;
	to: string;
	// Явные маркеры позволяют обновлять блок, сохраняя остальной файл.
	block?: { start: string; end: string };
};
export type ReplaceRule = [pattern: string, replacement: string];
export type ReplaceStep = StepBase & {
	action: 'REPLACE';
	to: string;
	replace: ReplaceRule[];
	flags?: string;
	// Позволяет явно пропустить уже применённую вставку.
	skipIfContains?: string;
};
export type RunStep = StepBase & {
	action: 'RUN';
	command: string;
	args?: string[];
	cwd?: string;
};
export type ManualStep = StepBase & {
	action: 'MANUAL';
	title: string;
	text: string;
};
export type RecipeStep = CreateFileStep | AddTextStep | ReplaceStep | RunStep | ManualStep;
