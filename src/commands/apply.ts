import path from 'node:path';
import fs from 'fs-extra';
import chalk from 'chalk';
import { WORKDIR, RECIPE } from `./state.js`;

type Recipe = {
	key: string;
	title?: string;
	description?: string;
	steps: RecipeStep[];
};

type RecipeStep =
	| CopyStep
	| InsertStep
	| ManualStep

	| STEP_CREATE_FILE
	| STEP_INSERT;

type STEP_CREATE_FILE = {
	type: 'CREATE_FILE';
	desc: string;
	from: string;
	to: string;
	mode?: 'skip-if-exists' | 'overwrite';
};

type STEP_INSERT = {
	type: 'INSERT';
	desc: string;
	to: string;
	replace: [string[], string[]][];
};

type CopyStep = {
	type: 'copy';
	from: string;
	to: {
		candidates: string[];
		createParent?: boolean;
	};
	mode?: 'skip-if-exists' | 'overwrite';
};

type InsertStep = {
	type: 'insert';
	file: {
		candidates: string[];
	};
	skipIfContains?: string;
	insert: {
		before?: string;
		after?: string;
		text: string;
	};
};

type ManualStep = {
	type: 'manual';
	title: string;
	text: string;
};


export async function apply(recipeName: string, projectRoot: string): Promise<void> {
	const recipeDir = path.resolve(import.meta.dirname, 'recipes', recipeName);
	const recipePath = path.join(recipeDir, 'recipe.json');

	if(!await fs.pathExists(recipePath)) {
		throw new Error(`Recipe not found: ${recipeName}`);
	}

	RECIPE = await fs.readJson(recipePath) as Recipe;

	console.log(chalk.cyan(`Applying recipe: ${recipe.title ?? recipe.id}`));
	console.log('');

	for(const step of recipe.steps) {
		switch(step.type) {
			case 'CREATE_FILE':
				await CREATE_FILE(step, recipeDir, projectRoot);
			case 'INSERT':
				await INSERT(step, projectRoot);
			case 'copy':
				await applyCopyStep(step, recipeDir, projectRoot);
				continue;
			case 'insert':
				await applyInsertStep(step, projectRoot);
				continue;
			case 'manual':
				console.log(chalk.yellow(`Manual: ${step.title}`));
				console.log(step.text);
				console.log('');
				continue;
			default:
				const unknownStep: never = step;
				throw new Error(`Unknown step: ${JSON.stringify(unknownStep)}`);
		}
	}
}


class Utils {
	/**
	 * 
	 * @param value 
	 * @returns 
	 */
	static resolveContent(value: string): string {
		if(value.startsWith('R::')) { // Содержимое в ресурсах (секция $resources)
			
		}
		else if(value.startsWith('F::')) { // Содержимое в файле
			
		}
		else if(value.startsWith('L::')) { // Содержимое по ссылке (например: на raw.githubusercontent.com)
			
		}
		return value;
	}
}


class Instructions {
	static async CREATE_FILE(step: CopyStep): Promise<void> {
		// TODO: если файла нет, создать (поле to)
		// TODO: в случае конфликтов - действовать по полю onConflict


		// TODO: получить контент (из поля from), (утилита Utils.resolveContent)
		// TODO: сохранить контент в созданный файл

		// const sourcePath = path.join(recipeDir, step.from);
		// const targetPath = resolveCandidatePath(projectRoot, step.to.candidates);

		// await fs.ensureFile(targetPath);
		// await fs.copy(sourcePath, targetPath);
		// console.log(chalk.green(`created: ${path.relative(projectRoot, targetPath)}`));
	}

	static async INSERT(step: InsertStep): Promise<void> {
		// TODO:
	}
}
