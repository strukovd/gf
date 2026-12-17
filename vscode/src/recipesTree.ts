import * as vscode from 'vscode';
import path from 'node:path';
import os from 'node:os';
import { defaultSources, loadRecipes, userRecipesDir } from '../../src/core/loadRecipes.js';
import type { LoadedRecipe } from '../../src/types/types.js';

export type GroupNode = { kind: 'group'; name: string; children: TreeNode[] };
export type RecipeNode = { kind: 'recipe'; id: string; loaded: LoadedRecipe };
type ErrorNode = { kind: 'error'; message: string };
export type TreeNode = GroupNode | RecipeNode | ErrorNode;

export function hasRun(loaded: LoadedRecipe): boolean {
	return loaded.recipe.steps.some(step => step.action === 'RUN');
}

export function recipeTitle(loaded: LoadedRecipe): string {
	return loaded.recipe.title ?? loaded.recipe.key;
}

/**
 * Каталог рецептов (те же источники, что у CLI) и дерево для боковой панели.
 * В режиме разработки встроенные рецепты читаются прямо из репозитория.
 */
export class RecipesTree implements vscode.TreeDataProvider<TreeNode> {
	private readonly changed = new vscode.EventEmitter<void>();
	readonly onDidChangeTreeData = this.changed.event;
	recipes = new Map<string, LoadedRecipe>();
	private error: string | null = null;
	private roots: TreeNode[] = [];

	constructor(readonly builtinDir: string, private readonly log: vscode.LogOutputChannel) {}

	async reload(): Promise<void> {
		try {
			this.recipes = await loadRecipes(defaultSources(this.builtinDir));
			this.error = null;
		} catch(error) {
			// Битый рецепт не должен прятать панель: показываем ошибку вместо дерева.
			this.error = error instanceof Error ? error.message : String(error);
			this.log.error(this.error);
		}
		this.roots = this.error ? [{ kind: 'error', message: this.error }] : buildTree(this.recipes);
		this.changed.fire();
	}

	getChildren(node?: TreeNode): TreeNode[] {
		if(!node) return this.roots;
		return node.kind === 'group' ? node.children : [];
	}

	getTreeItem(node: TreeNode): vscode.TreeItem {
		if(node.kind === 'error') {
			const item = new vscode.TreeItem('Не удалось загрузить рецепты');
			item.description = node.message;
			item.tooltip = node.message;
			item.iconPath = new vscode.ThemeIcon('error', new vscode.ThemeColor('errorForeground'));
			item.command = { command: 'ff.showLog', title: 'Показать лог' };
			return item;
		}
		if(node.kind === 'group') {
			const item = new vscode.TreeItem(node.name, vscode.TreeItemCollapsibleState.Expanded);
			item.iconPath = vscode.ThemeIcon.Folder;
			item.contextValue = 'group';
			return item;
		}
		const { loaded } = node;
		const run = hasRun(loaded);
		const item = new vscode.TreeItem(recipeTitle(loaded));
		item.id = node.id;
		item.description = [loaded.recipe.key, loaded.source === 'user' ? '~/.ff' : ''].filter(Boolean).join(' · ');
		item.tooltip = tooltip(node.id, loaded);
		item.iconPath = new vscode.ThemeIcon(run ? 'terminal' : 'symbol-snippet');
		item.contextValue = 'recipe';
		return item;
	}
}

function buildTree(recipes: Map<string, LoadedRecipe>): TreeNode[] {
	const root: GroupNode = { kind: 'group', name: '', children: [] };
	for(const [id, loaded] of recipes) {
		let group = root;
		for(const part of loaded.group ? loaded.group.split('/') : []) {
			let next = group.children.find((child): child is GroupNode => child.kind === 'group' && child.name === part);
			if(!next) {
				next = { kind: 'group', name: part, children: [] };
				group.children.push(next);
			}
			group = next;
		}
		group.children.push({ kind: 'recipe', id, loaded });
	}
	sort(root);
	return root.children;
}

/** Сначала группы, потом рецепты; внутри — по алфавиту. */
function sort(group: GroupNode): void {
	const name = (node: TreeNode) => node.kind === 'group' ? node.name : node.kind === 'recipe' ? recipeTitle(node.loaded) : '';
	group.children.sort((a, b) => Number(a.kind === 'recipe') - Number(b.kind === 'recipe') || name(a).localeCompare(name(b)));
	for(const child of group.children) if(child.kind === 'group') sort(child);
}

function tooltip(id: string, loaded: LoadedRecipe): vscode.MarkdownString {
	const md = new vscode.MarkdownString();
	md.appendMarkdown(`**${escape(recipeTitle(loaded))}** \`${id}\`\n\n`);
	if(loaded.recipe.description) md.appendMarkdown(`${escape(loaded.recipe.description)}\n\n`);
	loaded.recipe.steps.forEach((step, index) => {
		md.appendMarkdown(`${index + 1}. \`${step.action}\`${step.desc ? ` ${escape(step.desc)}` : ''}\n`);
	});
	if(hasRun(loaded)) md.appendMarkdown('\n$(terminal) запускает команды — предпросмотр без них\n');
	md.appendMarkdown(`\n---\n${escape(loaded.filePath.replace(os.homedir(), '~'))}`);
	md.supportThemeIcons = true;
	return md;
}

function escape(text: string): string {
	return text.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, '\\$&');
}

/** Следит за папкой своих рецептов (и встроенных — в режиме разработки). */
export function watchRecipes(tree: RecipesTree, watchBuiltin: boolean): vscode.Disposable {
	const dirs = [userRecipesDir(), ...(watchBuiltin ? [tree.builtinDir] : [])];
	let timer: NodeJS.Timeout | undefined;
	const reload = () => {
		clearTimeout(timer);
		timer = setTimeout(() => void tree.reload(), 300);
	};
	const watchers = dirs.map(dir => {
		const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.resolve(dir)), '**/*'));
		watcher.onDidCreate(reload);
		watcher.onDidChange(reload);
		watcher.onDidDelete(reload);
		return watcher;
	});
	return new vscode.Disposable(() => {
		clearTimeout(timer);
		for(const watcher of watchers) watcher.dispose();
	});
}
