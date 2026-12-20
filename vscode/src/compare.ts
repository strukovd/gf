import * as vscode from 'vscode';
import path from 'node:path';
import {
	collectReferences, compareProject, matchFile, matchFileName, renderReference, sameText,
	type Reference, type ReferenceEntry,
} from '../../src/core/references.js';
import type { RecipesTree } from './recipesTree.js';
import type { Snapshots } from './apply.js';
import { pickProjectRoot } from './pick.js';

const CONTEXT_KEY = 'ff.referenceDiff';

/** Открытое сравнение: слева эталон, справа файл проекта. */
type Session = { reference: Reference; left: vscode.Uri; right: vscode.Uri; editable: boolean };

/**
 * Сравнение файлов проекта с эталонами из рецептов и перенос правок в обе стороны.
 * Эталон — файл, который рецепт создаёт целиком (CREATE_FILE).
 */
export class ReferenceCompare {
	private readonly sessions = new Map<string, Session>();

	constructor(
		private readonly tree: RecipesTree,
		private readonly snapshots: Snapshots,
		/** Встроенные рецепты можно править, только если они читаются из репозитория (F5), а не из копии в расширении. */
		private readonly builtinEditable: boolean,
	) {}

	register(): vscode.Disposable[] {
		const update = () => void vscode.commands.executeCommand('setContext', CONTEXT_KEY, this.active() !== undefined);
		return [
			vscode.window.tabGroups.onDidChangeTabs(event => {
				for(const tab of event.closed) {
					if(tab.input instanceof vscode.TabInputTextDiff) this.sessions.delete(key(tab.input.original, tab.input.modified));
				}
				update();
			}),
			vscode.window.tabGroups.onDidChangeTabGroups(update),
			vscode.window.onDidChangeActiveTextEditor(update),
		];
	}

	/** ПКМ по файлу: найти его эталон по пути из рецептов (или по имени) и открыть сравнение. */
	async compareFile(uri?: vscode.Uri): Promise<void> {
		const file = uri ?? vscode.window.activeTextEditor?.document.uri;
		if(!file || file.scheme !== 'file') {
			void vscode.window.showInformationMessage('Откройте или выберите файл проекта для сравнения с эталоном');
			return;
		}
		const references = collectReferences(this.tree.recipes);
		let reference = await pick(matchFile(references, file.fsPath).map(match => match.reference), 'Файл создают разные рецепты. С каким эталоном сравнить?');
		if(!reference) {
			const byName = matchFileName(references, file.fsPath);
			if(!byName.length) {
				void vscode.window.showInformationMessage(`Для ${path.basename(file.fsPath)} в рецептах нет эталона`);
				return;
			}
			reference = await pick(byName, 'Файл лежит не там, куда его кладёт рецепт. С каким эталоном сравнить?', true);
			if(!reference) return;
		}
		const root = vscode.workspace.getWorkspaceFolder(file)?.uri.fsPath ?? path.dirname(file.fsPath);
		const left = await this.referenceUri(reference, root);
		const leftText = (await vscode.workspace.openTextDocument(left)).getText();
		const rightText = (await vscode.workspace.openTextDocument(file)).getText();
		if(sameText(leftText, rightText)) {
			void vscode.window.showInformationMessage(`${path.basename(file.fsPath)} совпадает с эталоном (${reference.recipeIds.join(', ')})`);
			return;
		}
		await this.openDiff(reference, left, file);
	}

	/** ПКМ по папке проекта: какие файлы из рецептов отличаются от эталона, каких нет. */
	async compareProject(uri?: vscode.Uri): Promise<void> {
		const root = await pickProjectRoot(uri);
		if(!root) return;
		const entries = await compareProject(collectReferences(this.tree.recipes), root);
		if(!entries.length) {
			void vscode.window.showInformationMessage(`В ${path.basename(root)} нет файлов, которые создают рецепты`);
			return;
		}
		const different = entries.filter(entry => entry.status === 'different');
		type Item = vscode.QuickPickItem & { entry?: ReferenceEntry; all?: true };
		const items: Item[] = [];
		if(different.length > 1) items.push({ label: `$(diff-multiple) Все отличия одним списком (${different.length})`, all: true });
		const sections: [ReferenceEntry['status'], string, string][] = [
			['different', 'Отличаются от эталона', 'diff'],
			['missing', 'Нет в проекте', 'circle-slash'],
			['same', 'Совпадают', 'check'],
		];
		for(const [status, title, icon] of sections) {
			const list = entries.filter(entry => entry.status === status);
			if(!list.length) continue;
			items.push({ label: `${title} (${list.length})`, kind: vscode.QuickPickItemKind.Separator });
			for(const entry of list) {
				items.push({
					label: `$(${icon}) ${path.posix.basename(entry.reference.target)}`,
					description: entry.reference.target,
					detail: status === 'missing' ? `можно создать рецептом: ${entry.reference.recipeIds.join(', ')}` : entry.reference.recipeIds.join(', '),
					entry,
				});
			}
		}
		const picked = await vscode.window.showQuickPick(items, {
			placeHolder: `${path.basename(root)}: отличаются ${different.length} из ${entries.length}. Выберите файл, чтобы открыть сравнение`,
			matchOnDescription: true,
		});
		if(!picked) return;
		if(picked.all) return this.openAll(different, root);
		const entry = picked.entry!;
		const left = await this.referenceUri(entry.reference, root);
		if(entry.status === 'missing') {
			await vscode.window.showTextDocument(left, { preview: true });
			return;
		}
		await this.openDiff(entry.reference, left, vscode.Uri.file(entry.file));
	}

	/** Кнопка на сравнении: заменить файл проекта эталоном. */
	async takeReference(): Promise<void> {
		const session = this.active();
		if(!session) return;
		const name = path.basename(session.right.fsPath);
		const choice = await vscode.window.showWarningMessage(
			`Заменить ${name} в проекте эталоном?`,
			{ modal: true, detail: `Эталон: ${session.reference.from} (${session.reference.recipeIds.join(', ')}).\nОтменить можно через Ctrl+Z в файле.` },
			'Заменить',
		);
		if(choice !== 'Заменить') return;
		const text = (await vscode.workspace.openTextDocument(session.left)).getText();
		await replaceDocument(session.right, text);
		void vscode.window.showInformationMessage(`${name} обновлён из эталона`);
	}

	/** Кнопка на сравнении: записать версию из проекта в эталон (файл рецепта). */
	async pushToReference(): Promise<void> {
		const session = this.active();
		if(!session) return;
		const { reference } = session;
		if(!session.editable) {
			void vscode.window.showWarningMessage(readonlyReason(reference, this.builtinEditable), { modal: true });
			return;
		}
		const relative = vscode.workspace.asRelativePath(session.left);
		const choice = await vscode.window.showWarningMessage(
			`Записать версию из проекта в эталон?`,
			{ modal: true, detail: `${relative}\nИзменится для всех рецептов: ${reference.recipeIds.join(', ')}.\nОтменить можно через Ctrl+Z в файле эталона.` },
			'Записать',
		);
		if(choice !== 'Записать') return;
		const text = (await vscode.workspace.openTextDocument(session.right)).getText();
		await replaceDocument(session.left, text);
		void vscode.window.showInformationMessage(`Эталон обновлён: ${relative}. Не забудьте закоммитить его в ff.`);
	}

	private async openDiff(reference: Reference, left: vscode.Uri, right: vscode.Uri): Promise<void> {
		const editable = left.scheme === 'file';
		this.sessions.set(key(left, right), { reference, left, right, editable });
		const title = `Эталон (${reference.recipeIds[0]}) ↔ ${path.basename(right.fsPath)}`;
		await vscode.commands.executeCommand('vscode.diff', left, right, title);
		void vscode.commands.executeCommand('setContext', CONTEXT_KEY, true);
	}

	/** Все отличающиеся файлы в одной вкладке; переносить правки — из сравнения отдельного файла. */
	private async openAll(entries: ReferenceEntry[], root: string): Promise<void> {
		const resources: [vscode.Uri, vscode.Uri, vscode.Uri][] = [];
		for(const entry of entries) {
			const file = vscode.Uri.file(entry.file);
			resources.push([file, await this.referenceUri(entry.reference, root), file]);
		}
		await vscode.commands.executeCommand('vscode.changes', `Эталон ↔ ${path.basename(root)}`, resources);
	}

	/**
	 * Эталон открывается самим файлом рецепта, если его можно править: тогда правки
	 * переносятся прямо в сравнении. Иначе (замены REPLACE, R::, L::, копия в расширении) —
	 * снимок только для чтения.
	 */
	private async referenceUri(reference: Reference, root: string): Promise<vscode.Uri> {
		if(reference.sourcePath && !readonlyReason(reference, this.builtinEditable, true)) return vscode.Uri.file(reference.sourcePath);
		const uri = this.snapshots.add();
		return uri('reference', path.join(root, reference.target), await renderReference(reference, root));
	}

	private active(): Session | undefined {
		const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		return input instanceof vscode.TabInputTextDiff ? this.sessions.get(key(input.original, input.modified)) : undefined;
	}
}

/** Почему эталон нельзя обновить из проекта; пусто — можно. */
function readonlyReason(reference: Reference, builtinEditable: boolean, short = false): string {
	if(!reference.sourcePath) return short ? 'source' : `Эталон задан в самом рецепте (${reference.from.slice(0, 3)}), а не отдельным файлом — перенесите правки в рецепт вручную.`;
	if(reference.transforms.length) return short ? 'transforms' : 'Рецепт дорабатывает этот файл заменами (REPLACE), поэтому версию из проекта нельзя записать в эталон как есть — перенесите нужные правки вручную.';
	if(reference.loaded.source === 'builtin' && !builtinEditable) return short ? 'builtin' : 'Встроенные рецепты в установленном расширении — копия. Обновлять эталоны можно из репозитория ff (запуск расширения по F5) или в своих рецептах (~/.ff/recipes).';
	return '';
}

async function pick(references: Reference[], placeHolder: string, always = false): Promise<Reference | undefined> {
	if(!references.length) return undefined;
	if(references.length === 1 && !always) return references[0];
	const picked = await vscode.window.showQuickPick(references.map(reference => ({
		label: reference.target,
		description: reference.recipeIds.join(', '),
		detail: reference.from,
		reference,
	})), { placeHolder });
	return picked?.reference;
}

/** Замена всего текста как правка редактора: отменяется Ctrl+Z, файл сохраняется. */
async function replaceDocument(uri: vscode.Uri, text: string): Promise<void> {
	const document = await vscode.workspace.openTextDocument(uri);
	const edit = new vscode.WorkspaceEdit();
	edit.replace(uri, new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)), text);
	if(!await vscode.workspace.applyEdit(edit)) throw new Error(`Не удалось изменить ${uri.fsPath}`);
	await document.save();
}

function key(left: vscode.Uri, right: vscode.Uri): string {
	return `${left.toString()}|${right.toString()}`;
}
