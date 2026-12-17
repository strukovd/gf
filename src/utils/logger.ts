import { chalkStderr } from 'chalk';
import appStore from '../store/app.js';

export type LogLevel = 'output' | 'info' | 'success' | 'warn' | 'error' | 'debug';
export type LogSink = (level: LogLevel, message: string) => void;

// Результаты команд идут в stdout, служебные сообщения — в stderr.
// Chalk автоматически отключает цвета, если поток не поддерживает их.
const icons: Record<Exclude<LogLevel, 'output'>, string> = {
	info: chalkStderr.cyan('ℹ'),
	success: chalkStderr.green('✔'),
	warn: chalkStderr.yellow('⚠'),
	error: chalkStderr.red('✖'),
	debug: chalkStderr.dim('›'),
};

export const consoleSink: LogSink = (level, message) => {
	if(level === 'output') return console.log(message);
	console.error(`${icons[level]} ${level === 'debug' ? chalkStderr.dim(message) : message}`);
};

let sink: LogSink = consoleSink;

/**
 * Куда писать сообщения. CLI оставляет консоль по умолчанию,
 * другие оболочки (VS Code-расширение) подставляют свой вывод.
 */
export function setLogSink(next: LogSink): void {
	sink = next;
}

export const logger = {
	output: (message: string) => sink('output', message),
	info: (message: string) => sink('info', message),
	success: (message: string) => sink('success', message),
	warn: (message: string) => sink('warn', message),
	error: (message: string) => sink('error', message),
	debug(message: string): void {
		if(appStore.RUN_PARAMS.VERBOSE) sink('debug', message);
	},
};
