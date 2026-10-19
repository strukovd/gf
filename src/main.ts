#!/usr/bin/env node

import packageJson from '../package.json' with { type: 'json' };
import { Command } from 'commander';
import { loadRecipes } from './core/loadRecipes.js';
import { showRecipes } from './commands/recipes.js';
import appStore from './store/app.js';
import { logger } from './utils/logger.js';

const commands = [
	{ command: 'recipes', desc: 'Показать дерево загруженных рецептов', action: showRecipes },
]

function registerCommands(program: Command) {
	for(const cmd of commands) {
		program
			.command(cmd.command)
			.description(cmd.desc)
			.action(cmd.action);
	}
}

async function main() {
	// ИНИЦИАЛИЗИРУЕМ КОНСОЛЬ
	const program = new Command();
	program
		.name('gf')
		.description('Golden Fund CLI')
		.version(packageJson.version, '-v, --version', 'Показать версию')
		.option('--verbose', 'Показать подробные служебные сообщения');

	registerCommands(program);

	// Параметры уже разобраны; загружаем рецепты перед выполнением команды.
	// Для --help и --version загрузка не нужна.
	program.hook('preAction', async () => {
		appStore.RUN_PARAMS.VERBOSE = program.opts<{ verbose?: boolean }>().verbose ?? false;
		await loadRecipes();
	});

	try {
		await program.parseAsync();
	} catch(error) {
		logger.error(error instanceof Error ? error.message : String(error));
		if(error instanceof Error && error.stack) logger.debug(error.stack);
		process.exitCode = 1;
	}
}

main().catch(error => {
	logger.error(error instanceof Error ? error.message : String(error));
	if(error instanceof Error && error.stack) logger.debug(error.stack);
	process.exitCode = 1;
});










/*


program
	.command('apply')
	.argument('<recipeName>', 'Recipe name')
	.description('Apply recipe to current project')
	.action(applyHandler);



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
