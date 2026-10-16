#!/usr/bin/env node

import packageJson from '../package.json' with { type: 'json' };
import { Command } from 'commander';
import chalk from 'chalk';
import { apply } from './commands/apply.js';
import { loadRecipes } from './core/loadRecipes.js';

// ЗАГРУЖАЕМ РЕЦЕПТЫ
await loadRecipes();

// ИНИЦИАЛИЗИРУЕМ КОНСОЛЬ
/*
const program = new Command();
program
	.name('gf')
	.description('Golden Fund CLI')
	.version(packageJson.version, '-v, --version', 'output the current version');

program
	.command('apply')
	.argument('<recipeName>', 'Recipe name')
	.description('Apply recipe to current project')
	.action(applyHandler);

// Короткая форма: gf vue-modals
program
	.argument('[recipeName]', 'Recipe name')
	.action(applyHandler);

program.parse();


async function applyHandler(recipeName?: string) {
	if(!recipeName) {
		program.help();
		return;
	}

	try {
		await apply(recipeName);
	} catch (error) {
		console.error(chalk.red('🗿 Failed to apply recipe.'));

		if(error instanceof Error) {
			console.error(chalk.red(error.message));
		} else {
			console.error(error);
		}

		process.exit(1);
	}
}
*/