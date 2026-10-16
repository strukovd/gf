import { chalkStderr } from 'chalk';
import appStore from '../store/app.js';

// Результаты команд идут в stdout, служебные сообщения — в stderr.
// Chalk автоматически отключает цвета, если поток не поддерживает их.
export const logger = {
	output(message: string): void {
		console.log(message);
	},
	info(message: string): void {
		console.error(`${chalkStderr.cyan('ℹ')} ${message}`);
	},
	success(message: string): void {
		console.error(`${chalkStderr.green('✔')} ${message}`);
	},
	warn(message: string): void {
		console.error(`${chalkStderr.yellow('⚠')} ${message}`);
	},
	error(message: string): void {
		console.error(`${chalkStderr.red('✖')} ${message}`);
	},
	debug(message: string): void {
		if(appStore.RUN_PARAMS.VERBOSE) {
			console.error(`${chalkStderr.dim('›')} ${chalkStderr.dim(message)}`);
		}
	},
};
