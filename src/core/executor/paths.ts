import path from 'node:path';
import os from 'node:os';
import type { RecipeContext } from '../../types/types.js';

/** Относительные пути — от проекта; ~/ — от домашней директории. */
export function resolveTarget(value: string, context: RecipeContext): string {
	if(value === '~') return os.homedir();
	if(value.startsWith('~/')) return path.resolve(os.homedir(), value.slice(2));
	return path.resolve(context.projectRoot, value);
}

