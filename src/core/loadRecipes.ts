import path from 'node:path';
import os from 'node:os';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import glob from 'fast-glob';
import YAML from 'yaml';
import appStore from '../store/app.js';
import type { LoadedRecipe, Recipe, RecipeSource } from '../types/types.js';
import { logger } from '../utils/logger.js';

/** Папка recipes рядом с утилитой. Считается при вызове: в сборке расширения import.meta.url нет. */
export function builtinRecipesDir(): string {
	return path.join(fileURLToPath(new URL('../../', import.meta.url)), 'recipes');
}

/** Свои рецепты: FF_RECIPES_DIR или ~/.ff/recipes. */
export function userRecipesDir(): string {
	return process.env.FF_RECIPES_DIR || path.join(os.homedir(), '.ff', 'recipes');
}

/** Встроенные и свои рецепты; оболочка может указать, где лежат встроенные. */
export function defaultSources(builtinDir = builtinRecipesDir()): RecipeSource[] {
	return [
		{ dir: builtinDir, kind: 'builtin' },
		{ dir: userRecipesDir(), kind: 'user', optional: true },
	];
}

/**
 * Проверяет и загружает рецепты в (store) память.
 * Источники читаются по порядку: рецепт из следующего источника с тем же id
 * перекрывает предыдущий (свой рецепт важнее встроенного).
 */
export async function loadRecipes(sources: string | RecipeSource[] = defaultSources()): Promise<Map<string, LoadedRecipe>> {
	const startedAt = performance.now();
	const list = typeof sources === 'string' ? [{ dir: sources, kind: 'builtin' as const }] : sources;
	const recipes = new Map<string, LoadedRecipe>();
	for(const source of list) {
		for(const [id, loaded] of await scanSource(source)) {
			const previous = recipes.get(id);
			if(previous) logger.debug(`  ↻ ${id}: ${loaded.filePath} перекрывает ${previous.filePath}`);
			recipes.set(id, loaded);
		}
	}
	appStore.RECIPES = recipes;
	logger.debug(`Рецепты · загружено: ${recipes.size} · ${(performance.now() - startedAt).toFixed(0)} мс`);
	return recipes;
}

async function scanSource(source: RecipeSource): Promise<Map<string, LoadedRecipe>> {
	// УБЕДИМСЯ В КОРРЕКТНОСТИ ПУТИ
	const RECIPES_DIR_ABSOLUTE = path.resolve(source.dir);
	let isDirectory: boolean;
	try {
		isDirectory = (await stat(RECIPES_DIR_ABSOLUTE)).isDirectory();
	} catch(error) {
		if(source.optional && (error as NodeJS.ErrnoException).code === 'ENOENT') {
			logger.debug(`Рецепты · ${source.kind}: папки нет, пропускаю ${RECIPES_DIR_ABSOLUTE}`);
			return new Map();
		}
		throw error;
	}
	if(!isDirectory) {
		throw new Error(`Путь к рецептам не является директорией: ${RECIPES_DIR_ABSOLUTE}`);
	}

	// ИЩЕМ ФАЙЛЫ РЕЦЕПТОВ
	logger.debug(`Рецепты · ${source.kind} · сканирование`);
	logger.debug(`  Директория: ${RECIPES_DIR_ABSOLUTE}`);
	const files = await glob('**/*.{json,yaml,yml}', {
		cwd: RECIPES_DIR_ABSOLUTE,
		onlyFiles: true,
		followSymbolicLinks: false,
		ignore: ['**/index.{json,yaml,yml}'],
	});
	logger.debug(`  Найдено файлов: ${files.length}`);

	// ПРОВЕЯЕМ КАЖДЫЙ РЕЦЕПТ НА КОРРЕКТНОСТЬ и СОХРАНЯЕМ В КАРТУ
	const recipes = new Map<string, LoadedRecipe>();
	for(const file of files.sort()) {
		const FILE_PATH_ABSOLUTE = path.resolve(RECIPES_DIR_ABSOLUTE, file);
		let recipe: Recipe;
		try {
			// ПАРСИМ И ПРОВЕРЯЕМ ФОРМАТ РЕЦЕПТА
			const content = await readFile(FILE_PATH_ABSOLUTE, 'utf8');
			const parsed: unknown = path.extname(file) === '.json'
				? JSON.parse(content)
				: YAML.parse(content);
			checkRecipeFormat(parsed);
			recipe = parsed;
		} catch(error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new Error(`Не удалось загрузить рецепт ${FILE_PATH_ABSOLUTE}: ${message}`, { cause: error });
		}

		// ОПРЕДЕЛЯЕМ ГРУППУ И ID РЕЦЕПТА
		const group = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file);
		const id = group ? `${group}/${recipe.key}` : recipe.key;
		// ЗАЩИТА ОТ ДУБЛИКАТОВ (внутри одного источника)
		const existing = recipes.get(id);
		if(existing) {
			throw new Error(`Дубликат рецепта "${id}": ${existing.filePath} и ${FILE_PATH_ABSOLUTE}`);
		}
		// СОХРАНЯЕМ РЕЦЕПТ В КАРТУ (по id)
		recipes.set(id, { recipe, group, filePath: FILE_PATH_ABSOLUTE, recipeDir: path.dirname(FILE_PATH_ABSOLUTE), source: source.kind });
		logger.debug(`  ✔ ${id} ← ${file}`);
	}
	return recipes;
}


/** Проверяет, что объект соответствует формату рецепта. Если нет, выбрасывает исключение. */
function checkRecipeFormat(value: unknown): asserts value is Recipe {
	if(typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error('Рецепт должен быть объектом');
	}
	const recipe = value as Record<string, unknown>;
	if(typeof recipe.key !== 'string' || !/^[\w-]+$/.test(recipe.key)) {
		throw new Error('Поле key должно содержать буквы a-z, цифры, _ или -');
	}
	if(!Array.isArray(recipe.steps)) {
		throw new Error('Поле steps должно быть массивом');
	}
	for(const field of ['title', 'description']) {
		if(recipe[field] !== undefined && typeof recipe[field] !== 'string') {
			throw new Error(`Поле ${field} должно быть строкой`);
		}
	}
	if(recipe.$resources !== undefined && (
		typeof recipe.$resources !== 'object' || recipe.$resources === null ||
		Array.isArray(recipe.$resources) ||
		Object.values(recipe.$resources).some(value => typeof value !== 'string')
	)) {
		throw new Error('Поле $resources должно быть объектом со строковыми значениями');
	}
}
