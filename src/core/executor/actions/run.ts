import { spawn } from 'node:child_process';
import type { RunStep, StepContext } from '../../../types/types.js';
import { resolveTarget } from '../paths.js';
import { logger } from '../../../utils/logger.js';

export async function run(step: RunStep, context: StepContext): Promise<void> {
	const cwd = step.cwd ? resolveTarget(step.cwd, context) : context.projectRoot;
	const commandLine = [step.command, ...(step.args ?? [])].join(' ');
	if(context.dryRun) {
		logger.warn(`dry-run: команда не запускается: ${commandLine}`);
		return;
	}
	// Внешняя команда должна видеть уже сделанные рецептом изменения,
	// а после неё файлы перечитываются с диска.
	await context.workspace.flush();
	logger.debug(`RUN: ${JSON.stringify([step.command, ...(step.args ?? [])])} · ${cwd}`);
	try {
		await new Promise<void>((resolve, reject) => {
			const child = spawn(step.command, step.args ?? [], { cwd, stdio: 'inherit', shell: false });
			child.once('error', reject);
			child.once('close', (code, signal) => {
				if(code === 0) resolve();
				else reject(new Error(`Команда ${step.command} завершилась: ${signal ? `сигнал ${signal}` : `код ${code}`}`));
			});
		});
	} finally {
		context.workspace.forget();
	}
}
