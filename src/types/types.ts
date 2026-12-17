import type { Workspace } from '../core/executor/workspace.js';

export type LoadedRecipe = {
	recipe: Recipe;
	group: string;
	filePath: string;
	recipeDir: string;
	source: RecipeSourceKind;
};

/** builtin — папка recipes самой утилиты, user — ~/.ff/recipes. */
export type RecipeSourceKind = 'builtin' | 'user';
export type RecipeSource = {
	dir: string;
	kind: RecipeSourceKind;
	// Отсутствующая необязательная папка пропускается без ошибки.
	optional?: boolean;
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

/** Запускает внешнюю команду и завершается после её успешного окончания (иначе — ошибка). */
export type CommandRunner = (command: string, args: string[], cwd: string) => Promise<void>;

export type ExecuteOptions = {
	/** Не записывать файлы и не запускать RUN, только собрать изменения. */
	dryRun?: boolean;
	/** Как запускать RUN. По умолчанию — дочерний процесс с выводом в текущий терминал. */
	runCommand?: CommandRunner;
	/** Как показать ручной шаг MANUAL. По умолчанию — вывод в stdout. */
	onManual?: (title: string, text: string) => void | Promise<void>;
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
export type InsertStep = StepBase & {
	action: 'INSERT_AFTER' | 'INSERT_BEFORE';
	to: string;
	// Регулярное выражение; текст вставляется отдельной строкой ниже/выше найденной строки.
	match: string;
	from: string;
	flags?: string;
	// По умолчанию шаг пропускается, если файл уже содержит вставляемый текст.
	skipIfContains?: string;
};
export type CheckStep = StepBase & {
	action: 'CHECK';
	// Проверяется ровно одно: файл (и, при необходимости, его содержимое) или зависимость.
	file?: string;
	contains?: string;
	notContains?: string;
	dependency?: string;
	message?: string;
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
export type RecipeStep = CreateFileStep | AddTextStep | InsertStep | ReplaceStep | CheckStep | RunStep | ManualStep;
