import * as vscode from 'vscode';
import { setLogSink, type LogLevel } from '../../src/utils/logger.js';
import appStore from '../../src/store/app.js';

const ANSI = /\x1b\[[0-9;]*m/g;

/** Сообщения ядра (logger) — в панель Output → FF. */
function connectLogger(log: vscode.LogOutputChannel): void {
	const write: Record<LogLevel, (message: string) => void> = {
		output: message => log.info(message),
		info: message => log.info(message),
		success: message => log.info(`✔ ${message}`),
		warn: message => log.warn(message),
		error: message => log.error(message),
		debug: message => log.info(`› ${message}`),
	};
	setLogSink((level, message) => write[level](message.replace(ANSI, '')));
}

function syncSettings(): void {
	appStore.RUN_PARAMS.VERBOSE = vscode.workspace.getConfiguration('ff').get('verbose', false);
}

export function activate(context: vscode.ExtensionContext): void {
	const log = vscode.window.createOutputChannel('FF', { log: true });
	context.subscriptions.push(log);
	connectLogger(log);
	syncSettings();
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
		if(event.affectsConfiguration('ff')) syncSettings();
	}));
}

export function deactivate(): void {}
