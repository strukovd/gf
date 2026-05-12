#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { applyRecipe } from './applyRecipe.js';

const program = new Command();

program
	.name('gf')
	.description('Golden Fund CLI')
	.version('0.0.1');

program
	.command('apply')
	.argument('<recipeName>', 'Recipe name')
	.description('Apply recipe to current project')
	.action(async (recipeName: string) => {
		try {
			await applyRecipe(recipeName, process.cwd());
		} catch (error) {
			console.error(chalk.red('Failed to apply recipe.'));

			if(error instanceof Error) {
				console.error(chalk.red(error.message));
			} else {
				console.error(error);
			}

			process.exit(1);
		}
	});

// Короткая форма: gf vue-modals
program
	.argument('[recipeName]', 'Recipe name')
	.action(async (recipeName?: string) => {
		if(!recipeName) {
			program.help();
			return;
		}

		try {
			await applyRecipe(recipeName, process.cwd());
		} catch (error) {
			console.error(chalk.red('Failed to apply recipe.'));

			if(error instanceof Error) {
				console.error(chalk.red(error.message));
			} else {
				console.error(error);
			}

			process.exit(1);
		}
	});

program.parse();