import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { LoadedRecipe, ReplaceStep } from '../types/types.js';
import { resolveContent } from './executor/content.js';

/**
 * Эталон — файл, который рецепт создаёт целиком (CREATE_FILE).
 * По шагам рецептов известно, какой файл проекта какому эталону соответствует,
 * поэтому файл проекта можно сравнить с эталоном и перенести правки в любую сторону.
 */
export type Reference = {
	/** Рецепты, которые создают этот файл (BaseButton создают и base-components, и modal). */
	recipeIds: string[];
	loaded: LoadedRecipe;
	group: string;
	/** Путь в проекте, как в рецепте: app/components/common/base/BaseButton.vue */
	target: string;
	/** Источник, как в рецепте: F::files/base/BaseButton.vue */
	from: string;
	/** Файл эталона для F:: — только его можно обновить версией из проекта. */
	sourcePath?: string;
	/** REPLACE того же рецепта по этому файлу: эталон для проекта = источник + эти замены. */
	transforms: ReplaceStep[];
};

export type ReferenceStatus = 'same' | 'different' | 'missing';
export type ReferenceEntry = { reference: Reference; file: string; status: ReferenceStatus };

/** Все эталоны из рецептов; одинаковые (тот же файл проекта, тот же источник) объединяются. */
export function collectReferences(recipes: Map<string, LoadedRecipe>): Reference[] {
	const byKey = new Map<string, Reference>();
	for(const [id, loaded] of recipes) {
		const steps = loaded.recipe.steps;
		steps.forEach((step, index) => {
			if(step.action !== 'CREATE_FILE' || step.to.startsWith('~')) return;
			const target = normalize(step.to);
			const sourcePath = step.from.startsWith('F::') ? path.resolve(loaded.recipeDir, step.from.slice(3)) : undefined;
			const transforms = steps.slice(index + 1).filter((next): next is ReplaceStep => next.action === 'REPLACE' && normalize(next.to) === target);
			const key = [loaded.group, target, sourcePath ?? `${id}:${index}`, JSON.stringify(transforms)].join('\0');
			const existing = byKey.get(key);
			if(existing) existing.recipeIds.push(id);
			else byKey.set(key, { recipeIds: [id], loaded, group: loaded.group, target, from: step.from, sourcePath, transforms });
		});
	}
	return [...byKey.values()];
}

/** Содержимое эталона таким, каким его положил бы рецепт. */
export async function renderReference(reference: Reference, projectRoot: string): Promise<string> {
	const context = { loadedRecipe: reference.loaded, projectRoot };
	let content = await resolveContent(reference.from, context);
	for(const step of reference.transforms) {
		if(step.skipIfContains && content.includes(await resolveContent(step.skipIfContains, context))) continue;
		for(const [pattern, source] of step.replace) {
			// В отличие от рецепта, отсутствие совпадения здесь не ошибка: эталон мог измениться.
			content = content.replace(new RegExp(pattern, step.flags ?? 'm'), await resolveContent(source, context));
		}
	}
	return content;
}

/**
 * Эталоны, которым соответствует файл: путь файла заканчивается путём из рецепта.
 * Корень проекта при этом вычисляется — файл можно сравнить, не выбирая проект.
 */
export function matchFile(references: Reference[], file: string): { reference: Reference; root: string }[] {
	const normalized = normalize(file);
	return references.flatMap(reference => {
		const suffix = `/${reference.target}`;
		return normalized.endsWith(suffix)
			? [{ reference, root: file.slice(0, file.length - reference.target.length - 1) }]
			: [];
	});
}

/** Эталоны с тем же именем файла — когда файл в проекте лежит не там, где его кладёт рецепт. */
export function matchFileName(references: Reference[], file: string): Reference[] {
	const name = path.basename(file);
	return references.filter(reference => path.posix.basename(reference.target) === name);
}

/**
 * Сравнение проекта с эталонами. Учитываются только рецепты, которые подходят проекту:
 * - их группа уже оставила в проекте хотя бы один файл (иначе Nuxt-проект пестрил бы «отсутствующими» файлами Vue);
 * - их проверки зависимостей (CHECK dependency) хоть в чём-то выполняются (иначе свой .env.example
 *   Nuxt-проекта сравнивался бы с эталоном из рецепта для Nest).
 */
export async function compareProject(allReferences: Reference[], projectRoot: string): Promise<ReferenceEntry[]> {
	const installed = await readDependencies(projectRoot);
	const references = allReferences.filter(reference => fitsDependencies(reference.loaded, installed));
	const entries: ReferenceEntry[] = [];
	const contents = new Map<string, string | null>();
	for(const reference of references) {
		const file = path.join(projectRoot, reference.target);
		if(!contents.has(file)) contents.set(file, await readFile(file, 'utf8').catch(() => null));
	}
	const groups = new Set(references.filter(reference => contents.get(path.join(projectRoot, reference.target)) !== null).map(reference => reference.group));
	const seen = new Set<string>();
	for(const reference of references) {
		if(!groups.has(reference.group)) continue;
		const file = path.join(projectRoot, reference.target);
		// Один файл проекта — одна строка, даже если его создают рецепты разных групп.
		if(seen.has(file)) continue;
		seen.add(file);
		const actual = contents.get(file) ?? null;
		const status: ReferenceStatus = actual === null
			? 'missing'
			: sameText(actual, await renderReference(reference, projectRoot)) ? 'same' : 'different';
		entries.push({ reference, file, status });
	}
	return entries;
}

/** Рецепт без проверок зависимостей подходит всем; с проверками — если есть хоть одна из зависимостей. */
function fitsDependencies(loaded: LoadedRecipe, installed: Set<string>): boolean {
	const required = loaded.recipe.steps.flatMap(step => step.action === 'CHECK' && step.dependency ? [step.dependency] : []);
	return !required.length || required.some(name => installed.has(name));
}

async function readDependencies(projectRoot: string): Promise<Set<string>> {
	try {
		const pkg = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
		return new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap(field => Object.keys(pkg[field] ?? {})));
	} catch {
		return new Set();
	}
}

/** Различие только в переводах строк (CRLF/LF) различием не считается. */
export function sameText(a: string, b: string): boolean {
	return a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
}

function normalize(value: string): string {
	return value.replace(/\\/g, '/').replace(/^\.\//, '');
}
