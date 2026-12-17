import type { AddTextStep, CreateFileStep, ReplaceStep, StepContext } from '../../../types/types.js';
import { resolveContent } from '../content.js';
import { resolveTarget } from '../paths.js';
import { logger } from '../../../utils/logger.js';

export async function createFile(step: CreateFileStep, context: StepContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const exists = await context.workspace.exists(target);
	if(exists && (step.onConflict ?? 'skip') === 'skip') {
		logger.debug(`Пропущен существующий файл: ${target}`);
		return;
	}
	const content = await resolveContent(step.from, context);
	await context.workspace.write(target, content);
	logger.debug(`${exists ? 'Перезаписан' : 'Создан'} файл: ${target}`);
}

export async function addText(step: AddTextStep, context: StepContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const content = await context.workspace.read(target) ?? '';
	const source = await resolveContent(step.from, context);
	const newline = detectNewline(content);
	let block = source;
	let next: string;
	if(step.block) {
		const { start, end } = step.block;
		const starts = [...content.matchAll(new RegExp(`^${escapeRegExp(start)}\\r?$`, 'gm'))];
		const ends = [...content.matchAll(new RegExp(`^${escapeRegExp(end)}\\r?$`, 'gm'))];
		block = `${start}${newline}${source.replace(/\r?\n$/, '')}${newline}${end}`;
		if(starts.length || ends.length) {
			if(starts.length !== 1 || ends.length !== 1 || starts[0]!.index! >= ends[0]!.index!) {
				throw new Error(`Повреждён или повторяется блок в ${target}`);
			}
			const pattern = new RegExp(`^${escapeRegExp(start)}\\r?\\n[\\s\\S]*?^${escapeRegExp(end)}(?=\\r?$)`, 'gm');
			if(!pattern.test(content)) throw new Error(`Не удалось найти границы блока в ${target}`);
			pattern.lastIndex = 0;
			next = content.replace(pattern, () => block);
		} else {
			next = joinText(content, block, step.action, newline);
		}
	} else {
		// Повторный запуск с тем же текстом ничего не добавляет.
		next = !source || content.includes(source) ? content : joinText(content, block, step.action, newline);
	}
	await context.workspace.write(target, next);
	logger.debug(`${next === content ? 'Без изменений' : 'Обновлён'}: ${target}`);
}

function joinText(content: string, source: string, action: AddTextStep['action'], newline: string): string {
	if(action === 'PREPEND') return source + (source.endsWith('\n') ? '' : newline) + content;
	return content + (content && !content.endsWith('\n') ? newline : '') + source + (source.endsWith('\n') ? '' : newline);
}

export async function replaceText(step: ReplaceStep, context: StepContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const original = await readExisting(target, context);
	if(step.skipIfContains && original.includes(await resolveContent(step.skipIfContains, context))) {
		logger.debug(`Замена уже применена: ${target}`);
		return;
	}
	let content = original;
	for(const [pattern, source] of step.replace) {
		const regex = new RegExp(pattern, step.flags ?? 'm');
		const replacement = await resolveContent(source, context);
		if(!regex.test(content)) throw new Error(`Нет совпадения с ${pattern} в ${target}`);
		regex.lastIndex = 0;
		content = content.replace(regex, replacement);
	}
	await context.workspace.write(target, content);
	logger.debug(`${content === original ? 'Без изменений' : 'Заменён текст'}: ${target}`);
}

export async function readExisting(target: string, context: StepContext): Promise<string> {
	const content = await context.workspace.read(target);
	if(content === null) throw new Error(`Файл не найден: ${target}`);
	return content;
}

export function detectNewline(content: string): string {
	return content.includes('\r\n') ? '\r\n' : '\n';
}

export function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
