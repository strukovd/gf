import appStore from '../store/app.js';
import os from 'node:os';
import chalk from 'chalk';
import { userRecipesDir } from '../core/loadRecipes.js';
import { logger } from '../utils/logger.js';

type TreeNode = {
	children: Map<string, TreeNode>;
	id?: string;
};

/** Строит дерево по идентификаторам из store, без повторного чтения файлов. */
function formatRecipesTree(ids: Iterable<string>, label: (id: string) => string = () => ''): string {
	const root: TreeNode = { children: new Map() };
	for(const id of ids) {
		let node = root;
		for(const part of id.split('/')) {
			let child = node.children.get(part);
			if(!child) {
				child = { children: new Map() };
				node.children.set(part, child);
			}
			node = child;
		}
		node.id = id;
	}

	const lines = ['ff recipes:'];
	function render(node: TreeNode, prefix: string) {
		const children = [...node.children.entries()].sort(([a], [b]) => a.localeCompare(b));
		children.forEach(([name, child], index) => {
			const last = index === children.length - 1;
			lines.push(`${prefix}${last ? '└── ' : '├── '}${name}${child.id ? label(child.id) : ''}`);
			render(child, `${prefix}${last ? '    ' : '│   '}`);
		});
	}
	render(root, '');
	if(root.children.size === 0) lines.push('Рецепты не найдены.');
	return lines.join('\n');
}

export function showRecipes(): void {
	// Свои рецепты (~/.ff/recipes) помечаются, чтобы было видно, что перекрыто.
	const label = (id: string) => appStore.RECIPES.get(id)?.source === 'user' ? chalk.dim(` (${userRecipesDir().replace(os.homedir(), '~')})`) : '';
	const tree = formatRecipesTree(appStore.RECIPES.keys(), label)
		.replace('ff recipes:', chalk.bold.cyan('ff recipes:'))
		.replace(/^([│ ├└─]+)(.+)$/gm, (_, branch: string, name: string) => `${chalk.dim(branch)}${name}`);
	logger.output(tree);
}
