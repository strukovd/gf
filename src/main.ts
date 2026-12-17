#!/usr/bin/env node

import packageJson from '../package.json' with { type: 'json' };
import { Command } from 'commander';
import { loadRecipes } from './core/loadRecipes.js';
import { showRecipes } from './commands/recipes.js';
import { exec } from './commands/exec.js';
import appStore from './store/app.js';
import { logger } from './utils/logger.js';

type CommandDefinition = {
	command: string;
	desc: string;
	options?: [flags: string, desc: string][];
	action: (...args: any[]) => void | Promise<void>;
};

const commands: CommandDefinition[] = [
	{ command: 'recipes', desc: 'Показать дерево загруженных рецептов', action: showRecipes },
	{
		command: 'exec <recipeId>',
		desc: 'Применить рецепт к текущей директории',
		options: [
			['--dry-run', 'Не менять файлы и не запускать RUN, только показать изменения'],
			['--diff [mode]', 'Показать diff после применения: terminal | code | auto (по умолчанию — FF_DIFF или none)'],
			['--no-diff', 'Не показывать diff, даже если задан FF_DIFF'],
		],
		action: exec,
	},
];

function registerCommands(program: Command) {
	for(const cmd of commands) {
		const command = program
			.command(cmd.command)
			.description(cmd.desc);
		for(const [flags, desc] of cmd.options ?? []) command.option(flags, desc);
		command.action(cmd.action);
	}
}

async function main() {
	// ИНИЦИАЛИЗИРУЕМ КОНСОЛЬ
	const program = new Command();
	program
		.name('ff')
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
