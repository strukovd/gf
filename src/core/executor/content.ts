import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { RecipeContext } from '../../types/types.js';

export async function resolveContent(value: string, context: RecipeContext): Promise<string> {
	if(value.startsWith('R::')) {
		const key = value.slice(3);
		const resource = context.loadedRecipe.recipe.$resources?.[key];
		if(resource === undefined) throw new Error(`Ресурс не найден: ${key}`);
		return resource;
	}
	if(value.startsWith('F::')) {
		return readFile(path.resolve(context.loadedRecipe.recipeDir, value.slice(3)), 'utf8');
	}
	if(value.startsWith('L::')) {
		const url = new URL(value.slice(3));
		if(!['https:', 'http:'].includes(url.protocol)) throw new Error(`Неподдерживаемый URL: ${url}`);
		const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
		if(!response.ok) throw new Error(`Не удалось скачать ${url}: HTTP ${response.status}`);
		return response.text();
	}
	return value;
}
