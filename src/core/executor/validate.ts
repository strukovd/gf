import type { RecipeStep } from '../../types/types.js';

/** Проверяем все шаги до любых изменений в проекте. */
export function validateSteps(steps: unknown[]): asserts steps is RecipeStep[] {
	for(const [index, value] of steps.entries()) {
		try {
			validateStep(value);
		} catch(error) {
			throw new Error(`Шаг ${index + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
		}
	}
}

function validateStep(value: unknown): void {
	if(!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Ожидается объект шага');
	const step = value as Record<string, unknown>;
	const string = (key: string, allowEmpty = false) => {
		if(typeof step[key] !== 'string' || (!allowEmpty && !step[key].trim())) {
			throw new Error(`Поле ${key} должно быть ${allowEmpty ? '' : 'непустой '}строкой`);
		}
	};
	if('type' in step) throw new Error('Поле type заменено на action');
	if(step.desc !== undefined) string('desc', true);
	switch(step.action) {
		case 'CREATE_FILE':
			string('to');
			string('from', true);
			if(step.onConflict !== undefined && !['skip', 'replace', 'overwrite'].includes(String(step.onConflict))) {
				throw new Error('Неизвестный onConflict');
			}
			break;
		case 'APPEND':
		case 'PREPEND': {
			string('to');
			string('from', true);
			if(step.block !== undefined) {
				const block = step.block as Record<string, unknown> | null;
				if(!block || typeof block.start !== 'string' || typeof block.end !== 'string' ||
					!block.start.trim() || !block.end.trim() || block.start === block.end ||
					/[\r\n]/.test(block.start + block.end)) {
					throw new Error('block должен содержать разные непустые однострочные start и end');
				}
			}
			break;
		}
		case 'REPLACE':
			string('to');
			if(step.flags !== undefined) string('flags', true);
			if(step.skipIfContains !== undefined) string('skipIfContains');
			if(!Array.isArray(step.replace) || step.replace.length === 0) throw new Error('replace должен быть непустым массивом пар [pattern, replacement]');
			for(const rule of step.replace) {
				if(!Array.isArray(rule) || rule.length !== 2 || rule.some(item => typeof item !== 'string')) {
					throw new Error('Ожидается пара строк [pattern, replacement]');
				}
				new RegExp(rule[0], step.flags as string | undefined ?? 'm');
			}
			break;
		case 'INSERT_AFTER':
		case 'INSERT_BEFORE':
			string('to');
			string('match');
			string('from');
			if(step.flags !== undefined) string('flags', true);
			if(step.skipIfContains !== undefined) string('skipIfContains');
			new RegExp(step.match as string, step.flags as string | undefined ?? 'm');
			break;
		case 'CHECK': {
			const subjects = ['file', 'dependency'].filter(key => step[key] !== undefined);
			if(subjects.length !== 1) throw new Error('CHECK проверяет ровно одно: file или dependency');
			for(const key of ['file', 'dependency', 'contains', 'notContains']) {
				if(step[key] !== undefined) string(key);
			}
			if(step.message !== undefined) string('message');
			if(step.dependency !== undefined && (step.contains !== undefined || step.notContains !== undefined)) {
				throw new Error('contains и notContains применимы только к file');
			}
			for(const key of ['contains', 'notContains']) {
				if(step[key] !== undefined) new RegExp(step[key] as string, 'm');
			}
			break;
		}
		case 'RUN':
			string('command');
			if(step.cwd !== undefined) string('cwd');
			if(step.args !== undefined && (!Array.isArray(step.args) || step.args.some(arg => typeof arg !== 'string'))) {
				throw new Error('args должен быть массивом строк');
			}
			break;
		case 'MANUAL':
			string('title');
			string('text', true);
			break;
		default:
			throw new Error(`Неизвестное действие: ${String(step.action)}`);
	}
}
