import * as vscode from 'vscode';
import type { LoadedRecipe } from '../../src/types/types.js';
import { hasRun, recipeTitle } from './recipesTree.js';

type RecipeItem = vscode.QuickPickItem & { loaded?: LoadedRecipe };

/** Список рецептов с поиском, сгруппированный как дерево. */
export async function pickRecipe(recipes: Map<string, LoadedRecipe>, placeHolder: string): Promise<LoadedRecipe | undefined> {
	const items: RecipeItem[] = [];
	const sorted = [...recipes.entries()].sort(([a], [b]) => a.localeCompare(b));
	let group: string | undefined;
	for(const [id, loaded] of sorted) {
		if(loaded.group !== group) {
			group = loaded.group;
			items.push({ label: group || 'без группы', kind: vscode.QuickPickItemKind.Separator });
		}
		items.push({
			label: `$(${hasRun(loaded) ? 'terminal' : 'symbol-snippet'}) ${recipeTitle(loaded)}`,
			description: id,
			detail: loaded.recipe.description,
			loaded,
		});
	}
	const picked = await vscode.window.showQuickPick(items, { placeHolder, matchOnDescription: true, matchOnDetail: true });
	return picked?.loaded;
}

/**
 * Куда применять рецепт: явно выбранная папка (меню Explorer),
 * единственная папка workspace или выбор из нескольких / диалог.
 */
export async function pickProjectRoot(explicit?: vscode.Uri): Promise<string | undefined> {
	if(explicit) {
		const stat = await vscode.workspace.fs.stat(explicit);
		return stat.type & vscode.FileType.Directory ? explicit.fsPath : vscode.Uri.joinPath(explicit, '..').fsPath;
	}
	const folders = vscode.workspace.workspaceFolders ?? [];
	if(folders.length === 1) return folders[0]!.uri.fsPath;
	if(folders.length > 1) {
		return (await vscode.window.showWorkspaceFolderPick({ placeHolder: 'К какому проекту применить рецепт?' }))?.uri.fsPath;
	}
	const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Выбрать папку проекта' });
	return picked?.[0]?.fsPath;
}
