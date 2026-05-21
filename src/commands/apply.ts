import path from 'node:path';
import fs from 'fs-extra';
import os from 'os';
import chalk from 'chalk';
import state from '../state.js';
import YAML from 'yaml';
import type { Recipe } from '../types.js';


// type RecipeContext = {
// 	recipe: Recipe;
// 	recipeDir: string;
// 	projectRoot: string;
// };

export async function apply(recipeName: string): Promise<void> {
	const recipe = await findRecipe(recipeName);
	if(!recipe) {
		console.log(chalk.red(`Рецепт не найден: ${recipeName}`));
		return;
	}

	console.log(chalk.cyan(`Applying recipe: ${recipe.title ?? recipe.key}`));
	console.log('');

	for(const step of recipe.steps) {
		if('desc' in step && step.desc) {
			console.log(chalk.cyan(`- ${step.desc}`));
		}

		switch(step.type) {
			case 'CREATE_FILE':
				await Instructions.CREATE_FILE(step);
				break;
			case 'INSERT':
				await Instructions.INSERT(step);
				break;
			case 'manual':
				console.log(chalk.yellow(`Manual: ${step.title}`));
				console.log(step.text);
				console.log('');
				break;
			default: {
				const unknownStep: never = step;
				throw new Error(`Unknown step: ${JSON.stringify(unknownStep)}`);
			}
		}
	}
}

/** ✅ */
async function findRecipe(recipeName: string): Promise<Recipe | null> {
	let recipe: Recipe | null = null;
	// Прикидываем возмоные расположения вызываемого рецепта
	const paths = [
		path.resolve(recipeName), // ищем в текущем директории (там где вызван скрипт)
		path.resolve(state.WORKDIR, 'recipes', recipeName), // там где вызван скрипт, но в папке recipes
		path.resolve(os.homedir(), '.gf/recipes', recipeName), // в домашней директории пользователя
	]
		.map( p => ['.json', '.yaml', '.yml'].map(ext => `${p}${ext}`) ) // добавляем разные расширения
		.flat(); // собираем все в один список

	// Пытаемся найти рецепт
	for(const p of paths) {
		if(await fs.pathExists(p)) {
			const stat = await fs.stat(p);
			if(stat.isFile()) {
				console.log(chalk.green(`📜 Нашёл рецепт: ${p}`));
				const fileContent = await fs.readFileSync(p, 'utf-8');
				recipe = YAML.parse(fileContent) as Recipe;
			}
		}
	}

	console.log(chalk.yellow(`⚠️  Команда ${recipeName} локально не найдена`));
	console.log(chalk.blue(`🌐 Пытаемся найти в репозитории`));

	// Пытаемся найти рецепт в репозитории
	const recipeContent = await fetchRecipe(recipeName);
	if(recipeContent) {
		recipe = YAML.parse(recipeContent) as Recipe;
	}

	if(recipe) {
		state.RECIPE = recipe;
		return recipe;
	}

	return null;
	// throw new Error(`Recipe not found: ${recipeName}`);
}

async function fetchRecipe(recipeName: string): Promise<string | null> {
	const ext = '.yml';
	const url = `https://raw.githubusercontent.com/strukovd/gf/refs/heads/master/recipes/${recipeName}${ext}`;
	// const cacheDir = path.resolve(os.homedir(), '.gf/cache');
	// const targetPath = path.resolve(cacheDir, `${recipeName}${ext}`);

	try {
		const resp = await fetch(url);
		if (resp.ok) {
			const content = await resp.text();

			// Создаем папку кэша (если её ещё нет) и записываем туда свежую версию рецепта
			// await fs.mkdir(cacheDir, { recursive: true });
			// await fs.writeFile(targetPath, content, 'utf-8');

			return content;
		}
	} catch (error) {
		// Если нет интернета (Network Error)
		console.log(chalk.red(`  error: failed to fetch recipe from ${url}`));
		return 'OFFLINE';
	}

	return null;
}

async function applyFirstMatchingReplace(
	content: string,
	group: ReplaceGroup,
	context: RecipeContext,
): Promise<{ content: string; changed: boolean } | null> {
	for(const [pattern, replacementValue] of group) {
		const replacement = await resolveContent(replacementValue, context);
		const alreadyInsertedMarker = getAlreadyInsertedMarker(replacement);

		if(alreadyInsertedMarker && content.includes(alreadyInsertedMarker)) {
			return {
				content,
				changed: false,
			};
		}

		const regex = new RegExp(pattern, 'm');

		if(!regex.test(content)) {
			continue;
		}

		regex.lastIndex = 0;
		const nextContent = content.replace(regex, replacement);

		return {
			content: nextContent,
			changed: nextContent !== content,
		};
	}

	return null;
}

function getAlreadyInsertedMarker(replacement: string): string | null {
	const marker = replacement.replaceAll('$&', '').trim();

	return marker.length > 0 ? marker : null;
}



function relative(context: RecipeContext, filePath: string): string {
	return path.relative(context.projectRoot, filePath);
}


class Utils {
	/**
	 * 
	 * @param value 
	 * @returns 
	 */
	static async resolveContent(value: string): Promise<string> { // context: RecipeContext
		if(value.startsWith('R::')) { // Содержимое в ресурсах (секция $resources)
			const key = value.slice('R::'.length);
			const resource = context.recipe.$resources?.[key];

			if(resource === undefined) {
				throw new Error(`Resource not found in recipe "${context.recipe.key}": ${key}`);
			}

			return resource;
		}
		else if(value.startsWith('F::')) { // Содержимое в файле
			const filePath = path.resolve(context.recipeDir, value.slice('F::'.length));

			if(!await fs.pathExists(filePath)) {
				throw new Error(`Recipe file resource not found: ${filePath}`);
			}

			return fs.readFile(filePath, 'utf8');
		}
		else if(value.startsWith('L::')) { // Содержимое по ссылке (например: на raw.githubusercontent.com)
			throw new Error('L:: resources are not supported yet. Use R:: or F:: for now.');
		}
		return value;
	}
}


class Instructions {
	static async CREATE_FILE(step: CreateFileStep, context: RecipeContext): Promise<void> {
		const targetPath = path.resolve(context.projectRoot, step.to);
		const conflictMode = step.onConflict ?? 'skip';

		if(await fs.pathExists(targetPath)) {
			if(conflictMode === 'replace' || conflictMode === 'overwrite') {
				const content = await resolveContent(step.from, context);
				await fs.outputFile(targetPath, content, 'utf8');
				console.log(chalk.green(`  replaced: ${relative(context, targetPath)}`));
				return;
			}

			console.log(chalk.gray(`  skipped: ${relative(context, targetPath)} already exists`));
			return;
		}

		const content = await resolveContent(step.from, context);
		await fs.outputFile(targetPath, content, 'utf8');
		console.log(chalk.green(`  created: ${relative(context, targetPath)}`));
	}

	static async INSERT(step: InsertStep, context: RecipeContext): Promise<void> {
		const targetPath = path.resolve(context.projectRoot, step.to);

		if(!await fs.pathExists(targetPath)) {
			console.log(chalk.yellow(`  warning: target file not found: ${relative(context, targetPath)}`));
			return;
		}

		let content = await fs.readFile(targetPath, 'utf8');
		let changed = false;

		for(const group of step.replace) {
			const result = await applyFirstMatchingReplace(content, group, context);

			if(!result) {
				console.log(chalk.yellow(`  warning: no replacement matched in ${relative(context, targetPath)}`));
				continue;
			}

			content = result.content;
			changed = changed || result.changed;
		}

		if(!changed) {
			console.log(chalk.gray(`  unchanged: ${relative(context, targetPath)}`));
			return;
		}

		await fs.writeFile(targetPath, content, 'utf8');
		console.log(chalk.green(`  modified: ${relative(context, targetPath)}`));
	}
}
