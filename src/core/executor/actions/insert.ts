import type { InsertStep, StepContext } from '../../../types/types.js';
import { resolveContent } from '../content.js';
import { resolveTarget } from '../paths.js';
import { detectNewline, readExisting } from './files.js';
import { logger } from '../../../utils/logger.js';

/**
 * Вставляет текст отдельной строкой ниже (INSERT_AFTER) или выше (INSERT_BEFORE)
 * строки с первым совпадением match. Найденный текст не меняется.
 */
export async function insertText(step: InsertStep, context: StepContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const content = await readExisting(target, context);
	const newline = detectNewline(content);
	const text = (await resolveContent(step.from, context)).replace(/\r?\n/g, newline).replace(/(\r?\n)+$/, '');
	const marker = step.skipIfContains ? await resolveContent(step.skipIfContains, context) : text;
	if(content.includes(marker)) {
		logger.debug(`Уже вставлено: ${target}`);
		return;
	}
	const found = new RegExp(step.match, (step.flags ?? 'm').replace('g', '')).exec(content);
	if(!found) throw new Error(`Нет совпадения с ${step.match} в ${target}`);

	let next: string;
	if(step.action === 'INSERT_BEFORE') {
		const lineStart = content.lastIndexOf('\n', found.index - 1) + 1;
		next = content.slice(0, lineStart) + text + newline + content.slice(lineStart);
	} else {
		const matchEnd = found.index + found[0].length;
		const lineEnd = content.indexOf('\n', Math.max(matchEnd - 1, found.index));
		next = lineEnd === -1
			? content + newline + text
			: content.slice(0, lineEnd + 1) + text + newline + content.slice(lineEnd + 1);
	}
	await context.workspace.write(target, next);
	logger.debug(`Вставлен текст: ${target}`);
}
