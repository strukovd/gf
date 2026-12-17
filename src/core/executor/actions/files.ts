import fs from 'fs-extra';
import type { AddTextStep, CreateFileStep, RecipeContext, ReplaceStep } from '../../../types/types.js';
import { resolveContent } from '../content.js';
import { resolveTarget } from '../paths.js';
import { logger } from '../../../utils/logger.js';

export async function createFile(step: CreateFileStep, context: RecipeContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const exists = await fs.pathExists(target);
	if(exists && (step.onConflict ?? 'skip') === 'skip') {
		logger.debug(`Пропущен существующий файл: ${target}`);
		return;
	}
	const content = await resolveContent(step.from, context);
	await fs.outputFile(target, content, { encoding: 'utf8', flag: exists ? 'w' : 'wx' });
	logger.debug(`${exists ? 'Перезаписан' : 'Создан'} файл: ${target}`);
}

export async function addText(step: AddTextStep, context: RecipeContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const content = await readOrEmpty(target);
	const source = await resolveContent(step.from, context);
	const newline = content.includes('\r\n') ? '\r\n' : '\n';
	let block = source;
	let next: string;
	if(step.block) {
		const { start, end } = step.block;
		const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const starts = [...content.matchAll(new RegExp(`^${escape(start)}\\r?$`, 'gm'))];
		const ends = [...content.matchAll(new RegExp(`^${escape(end)}\\r?$`, 'gm'))];
		block = `${start}${newline}${source.replace(/\r?\n$/, '')}${newline}${end}`;
		if(starts.length || ends.length) {
			if(starts.length !== 1 || ends.length !== 1 || starts[0]!.index! >= ends[0]!.index!) {
				throw new Error(`Повреждён или повторяется блок в ${target}`);
			}
			const pattern = new RegExp(`^${escape(start)}\\r?\\n[\\s\\S]*?^${escape(end)}(?=\\r?$)`, 'gm');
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
	if(next !== content) await fs.outputFile(target, next, 'utf8');
	logger.debug(`${next === content ? 'Без изменений' : 'Обновлён'}: ${target}`);
}

function joinText(content: string, source: string, action: AddTextStep['action'], newline: string): string {
	if(action === 'PREPEND') return source + (source.endsWith('\n') ? '' : newline) + content;
	return content + (content && !content.endsWith('\n') ? newline : '') + source + (source.endsWith('\n') ? '' : newline);
}

async function readOrEmpty(target: string): Promise<string> {
	try {
		return await fs.readFile(target, 'utf8');
	} catch(error) {
		if((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
		throw error;
	}
}

export async function replaceText(step: ReplaceStep, context: RecipeContext): Promise<void> {
	const target = resolveTarget(step.to, context);
	const original = await fs.readFile(target, 'utf8');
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
	if(content !== original) await fs.writeFile(target, content, 'utf8');
	logger.debug(`${content === original ? 'Без изменений' : 'Заменён текст'}: ${target}`);
}
