import path from 'node:path';
import fs from 'fs-extra';
import chalk from 'chalk';

type Recipe = {
	id: string;
	title?: string;
	steps: RecipeStep[];
};

type RecipeStep =
	| CopyStep
	| InsertStep
	| ManualStep;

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

export async function applyRecipe(recipeName: string, projectRoot: string): Promise<void> {
	const recipeDir = path.resolve(import.meta.dirname, 'recipes', recipeName);
	const recipePath = path.join(recipeDir, 'recipe.json');

	if(!await fs.pathExists(recipePath)) {
		throw new Error(`Recipe not found: ${recipeName}`);
	}

	const recipe = await fs.readJson(recipePath) as Recipe;

	console.log(chalk.cyan(`Applying recipe: ${recipe.title ?? recipe.id}`));
	console.log('');

	for(const step of recipe.steps) {
		if(step.type === 'copy') {
			await applyCopyStep(step, recipeDir, projectRoot);
			continue;
		}

		if(step.type === 'insert') {
			await applyInsertStep(step, projectRoot);
			continue;
		}

		if(step.type === 'manual') {
			console.log(chalk.yellow(`Manual: ${step.title}`));
			console.log(step.text);
			console.log('');
			continue;
		}

		const unknownStep: never = step;
		throw new Error(`Unknown step: ${JSON.stringify(unknownStep)}`);
	}
}

async function applyCopyStep(step: CopyStep, recipeDir: string, projectRoot: string): Promise<void> {
	const sourcePath = path.join(recipeDir, step.from);
	const targetPath = resolveCandidatePath(projectRoot, step.to.candidates);

	if(!await fs.pathExists(sourcePath)) {
		throw new Error(`Template not found: ${sourcePath}`);
	}

	if(await fs.pathExists(targetPath)) {
		if(step.mode === 'overwrite') {
			await fs.copy(sourcePath, targetPath, { overwrite: true });
			console.log(chalk.green(`overwritten: ${relative(projectRoot, targetPath)}`));
			return;
		}

		console.log(chalk.gray(`skipped: ${relative(projectRoot, targetPath)} already exists`));
		return;
	}

	if(step.to.createParent) {
		await fs.ensureDir(path.dirname(targetPath));
	}

	await fs.copy(sourcePath, targetPath);
	console.log(chalk.green(`created: ${relative(projectRoot, targetPath)}`));
}

async function applyInsertStep(step: InsertStep, projectRoot: string): Promise<void> {
	const filePath = findExistingCandidate(projectRoot, step.file.candidates);

	if(!filePath) {
		console.log(chalk.yellow(`warning: target file not found: ${step.file.candidates.join(', ')}`));
		return;
	}

	const oldContent = await fs.readFile(filePath, 'utf8');

	if(step.skipIfContains && oldContent.includes(step.skipIfContains)) {
		console.log(chalk.gray(`skipped: ${relative(projectRoot, filePath)} already contains "${step.skipIfContains}"`));
		return;
	}

	let newContent: string | null = null;

	if(step.insert.before) {
		const index = oldContent.indexOf(step.insert.before);

		if(index === -1) {
			console.log(chalk.yellow(`warning: marker not found in ${relative(projectRoot, filePath)}: ${step.insert.before}`));
			return;
		}

		newContent = oldContent.slice(0, index) + step.insert.text + oldContent.slice(index);
	}

	if(step.insert.after) {
		const index = oldContent.indexOf(step.insert.after);

		if(index === -1) {
			console.log(chalk.yellow(`warning: marker not found in ${relative(projectRoot, filePath)}: ${step.insert.after}`));
			return;
		}

		const insertAt = index + step.insert.after.length;
		newContent = oldContent.slice(0, insertAt) + step.insert.text + oldContent.slice(insertAt);
	}

	if(newContent === null) {
		throw new Error('Insert step must have before or after marker.');
	}

	await fs.writeFile(filePath, newContent, 'utf8');
	console.log(chalk.green(`modified: ${relative(projectRoot, filePath)}`));
}

function resolveCandidatePath(projectRoot: string, candidates: string[]): string {
	for(const candidate of candidates) {
		const fullPath = path.join(projectRoot, candidate);
		const parentDir = path.dirname(fullPath);

		if(fs.existsSync(parentDir)) {
			return fullPath;
		}
	}

	return path.join(projectRoot, candidates[0]);
}

function findExistingCandidate(projectRoot: string, candidates: string[]): string | null {
	for(const candidate of candidates) {
		const fullPath = path.join(projectRoot, candidate);

		if(fs.existsSync(fullPath)) {
			return fullPath;
		}
	}

	return null;
}

function relative(projectRoot: string, filePath: string): string {
	return path.relative(projectRoot, filePath);
}