import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import fs from 'fs-extra';
import chalk from 'chalk';
import { createTwoFilesPatch, diffLines } from 'diff';
import type { FileChange } from './executor/index.js';
import { logger } from '../utils/logger.js';

export const DIFF_MODES = ['none', 'terminal', 'code'] as const;
export type DiffMode = typeof DIFF_MODES[number];

/**
 * Режим diff из флага CLI и переменной окружения FF_DIFF.
 * --diff без значения: VS Code, если ff запущен из его терминала, иначе терминал.
 */
export function resolveDiffMode(flag: string | boolean | undefined, dryRun = false): DiffMode {
	let value: string | boolean | undefined = flag ?? process.env.FF_DIFF ?? (dryRun ? true : 'none');
	if(value === false) return 'none';
	if(value === true || value === 'auto') value = process.env.TERM_PROGRAM === 'vscode' ? 'code' : 'terminal';
	if(!DIFF_MODES.includes(value as DiffMode)) {
		throw new Error(`Неизвестный режим diff: ${value}. Допустимо: ${DIFF_MODES.join(', ')}, auto`);
	}
	return value as DiffMode;
}

/** Краткий список изменённых файлов: всегда выводится после рецепта. */
export function printSummary(changes: FileChange[], root: string): void {
	for(const change of changes) {
		const name = relative(change.path, root);
		if(change.before === null) {
			logger.output(`${chalk.green('  + создан  ')} ${name}`);
			continue;
		}
		let added = 0;
		let removed = 0;
		for(const part of diffLines(change.before, change.after)) {
			if(part.added) added += part.count ?? 0;
			if(part.removed) removed += part.count ?? 0;
		}
		logger.output(`${chalk.yellow('  ~ изменён ')} ${name} ${chalk.green(`+${added}`)} ${chalk.red(`-${removed}`)}`);
	}
}

export async function showDiff(changes: FileChange[], mode: DiffMode, root: string, dryRun = false): Promise<void> {
	if(mode === 'none' || changes.length === 0) return;
	if(mode === 'code') {
		if(await openInVSCode(changes, root, dryRun)) return;
		logger.warn('Не удалось открыть VS Code (команда code), показываю diff в терминале');
	}
	printPatch(changes, root);
}

function printPatch(changes: FileChange[], root: string): void {
	for(const change of changes) {
		const name = relative(change.path, root);
		const patch = createTwoFilesPatch(
			change.before === null ? '/dev/null' : `a/${name}`, `b/${name}`,
			change.before ?? '', change.after, undefined, undefined, { context: 3 },
		);
		const colored = patch
			.split('\n')
			.slice(1) // строка "====="
			.map(line => {
				if(line.startsWith('+++') || line.startsWith('---')) return chalk.bold(line);
				if(line.startsWith('+')) return chalk.green(line);
				if(line.startsWith('-')) return chalk.red(line);
				if(line.startsWith('@@')) return chalk.cyan(line);
				return line;
			})
			.join('\n');
		logger.output(colored);
	}
}

/**
 * Открывает каждое изменение во вкладке сравнения VS Code.
 * Слева — копия файла до рецепта, справа — сам файл (его можно сразу поправить).
 * В dry-run правая сторона тоже временная копия.
 */
async function openInVSCode(changes: FileChange[], root: string, dryRun: boolean): Promise<boolean> {
	const tmp = await mkdtemp(path.join(os.tmpdir(), 'ff-diff-'));
	for(const change of changes) {
		const name = relative(change.path, root).replace(/^(\.\.\/)+/, '');
		const before = path.join(tmp, 'before', name);
		await fs.outputFile(before, change.before ?? '', 'utf8');
		let after = change.path;
		if(dryRun) {
			after = path.join(tmp, 'after', name);
			await fs.outputFile(after, change.after, 'utf8');
		}
		if(!await spawnDetached('code', ['--reuse-window', '--diff', before, after])) return false;
	}
	return true;
}

function spawnDetached(command: string, args: string[]): Promise<boolean> {
	return new Promise(resolve => {
		const child = spawn(command, args, { stdio: 'ignore', detached: true });
		child.once('error', () => resolve(false));
		child.once('spawn', () => {
			child.unref();
			resolve(true);
		});
	});
}

function relative(file: string, root: string): string {
	const result = path.relative(root, file);
	return result.startsWith('..') || path.isAbsolute(result) ? file.replace(os.homedir(), '~') : result;
}
