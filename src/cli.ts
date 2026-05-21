#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { apply } from './commands/apply.js';

const program = new Command();
program
	.name('gf')
	.description('Golden Fund CLI')
	.version('0.0.1');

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