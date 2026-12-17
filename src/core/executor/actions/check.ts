import path from 'node:path';
import type { CheckStep, StepContext } from '../../../types/types.js';
import { resolveTarget } from '../paths.js';
import { logger } from '../../../utils/logger.js';

/** Останавливает рецепт, если проект не подходит. Ничего не меняет. */
export async function check(step: CheckStep, context: StepContext): Promise<void> {
	const fail = (reason: string) => {
		throw new Error(step.message ? `${step.message} (${reason})` : reason);
	};

	if(step.dependency !== undefined) {
		const file = path.join(context.projectRoot, 'package.json');
		const content = await context.workspace.read(file);
		if(content === null) fail(`не найден ${file}`);
		const pkg = JSON.parse(content!) as Record<string, Record<string, string> | undefined>;
		const found = ['dependencies', 'devDependencies', 'peerDependencies'].some(key => pkg[key]?.[step.dependency!] !== undefined);
		if(!found) fail(`в package.json нет зависимости ${step.dependency}`);
		logger.debug(`Зависимость найдена: ${step.dependency}`);
		return;
	}

	const target = resolveTarget(step.file!, context);
	const content = await context.workspace.read(target);
	if(content === null) fail(`файл не найден: ${step.file}`);
	if(step.contains !== undefined && !new RegExp(step.contains, 'm').test(content!)) {
		fail(`в ${step.file} нет совпадения с ${step.contains}`);
	}
	if(step.notContains !== undefined && new RegExp(step.notContains, 'm').test(content!)) {
		fail(`в ${step.file} есть совпадение с ${step.notContains}`);
	}
	logger.debug(`Проверка пройдена: ${step.file}`);
}
