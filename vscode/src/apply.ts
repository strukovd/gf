import * as vscode from 'vscode';
import path from 'node:path';
import { execute, type FileChange } from '../../src/core/executor/index.js';
import type { CommandRunner, ExecuteOptions, LoadedRecipe } from '../../src/types/types.js';
import { hasRun, recipeTitle } from './recipesTree.js';

const SCHEME = 'ff-snapshot';

/**
 * Снимки содержимого файлов (до / после рецепта) для вкладок сравнения.
 * Хранятся только последние запуски.
 */
export class Snapshots implements vscode.TextDocumentContentProvider {
	private readonly runs: Map<string, string>[] = [];

	provideTextDocumentContent(uri: vscode.Uri): string {
		for(const run of this.runs) {
			const content = run.get(uri.toString());
			if(content !== undefined) return content;
		}
		return '';
	}

	/** Сохраняет снимки одного запуска и возвращает функцию для адресов. */
	add(): (side: string, file: string, content: string) => vscode.Uri {
		const run = new Map<string, string>();
		this.runs.unshift(run);
		this.runs.length = Math.min(this.runs.length, 10);
		const id = Date.now().toString(36);
		return (side, file, content) => {
			const uri = vscode.Uri.from({ scheme: SCHEME, path: `/${id}/${side}${vscode.Uri.file(file).path}` });
			run.set(uri.toString(), content);
			return uri;
		};
	}

	register(): vscode.Disposable {
		return vscode.workspace.registerTextDocumentContentProvider(SCHEME, this);
	}
}

/** Выполнение рецептов из VS Code. Одновременно — только один рецепт: ядро использует общий store. */
export class RecipeRunner {
	private busy = false;

	constructor(private readonly snapshots: Snapshots, private readonly log: vscode.LogOutputChannel) {}

	/** Показывает, что изменит рецепт, ничего не меняя (RUN не запускается). */
	async preview(loaded: LoadedRecipe, projectRoot: string): Promise<void> {
		await this.guard(loaded, async () => {
			const changes = await this.execute(loaded, projectRoot, { dryRun: true });
			if(!changes.length) return void vscode.window.showInformationMessage(nothingToDo(loaded));
			await this.showChanges(loaded, projectRoot, changes, 'after');
		});
	}

	async apply(loaded: LoadedRecipe, projectRoot: string): Promise<void> {
		if(hasRun(loaded)) return this.applyWithRun(loaded, projectRoot);
		await this.guard(loaded, async () => {
			const manual: string[] = [];
			const changes = await this.execute(loaded, projectRoot, {
				dryRun: true,
				onManual: (title, text) => { manual.push(`${title}\n${text}`); },
			});
			if(!changes.length) {
				void vscode.window.showInformationMessage(nothingToDo(loaded));
				return this.showManual(manual);
			}
			const confirm = vscode.workspace.getConfiguration('ff').get('confirmChanges', true);
			const applied = await applyChanges(loaded, projectRoot, changes, confirm);
			if(!applied) {
				this.log.info(`Рецепт ${loaded.recipe.key}: изменения отменены`);
				return;
			}
			this.log.info(`✔ Рецепт ${loaded.recipe.key} применён · файлов: ${changes.length}`);
			await this.showManual(manual);
			const action = await vscode.window.showInformationMessage(
				`«${recipeTitle(loaded)}» применён · файлов изменено: ${changes.length}`,
				'Показать изменения',
			);
			if(action) await this.showChanges(loaded, projectRoot, changes, 'disk');
		});
	}

	/**
	 * Рецепт с RUN нельзя показать заранее целиком: команды меняют файлы сами.
	 * Поэтому — подтверждение со списком команд, затем настоящее выполнение
	 * (как ff exec), команды — в терминале VS Code.
	 */
	private async applyWithRun(loaded: LoadedRecipe, projectRoot: string): Promise<void> {
		const commands = loaded.recipe.steps.flatMap(step => step.action === 'RUN' ? [[step.command, ...(step.args ?? [])].join(' ')] : []);
		const choice = await vscode.window.showWarningMessage(
			`«${recipeTitle(loaded)}» запускает команды в ${path.basename(projectRoot)}`,
			{ modal: true, detail: `Предпросмотр изменений для таких рецептов недоступен (можно посмотреть изменения без команд — «Предпросмотр»).\n\n${commands.join('\n')}` },
			'Выполнить',
		);
		if(choice !== 'Выполнить') return;
		await this.guard(loaded, async () => {
			const manual: string[] = [];
			const changes = await this.execute(loaded, projectRoot, {
				runCommand: runInTerminal,
				onManual: (title, text) => { manual.push(`${title}\n${text}`); },
			});
			await this.showManual(manual);
			const action = await vscode.window.showInformationMessage(
				`«${recipeTitle(loaded)}» выполнен · файлов изменено рецептом: ${changes.length}`,
				...(changes.length ? ['Показать изменения'] : []),
			);
			if(action) await this.showChanges(loaded, projectRoot, changes, 'disk');
		});
	}

	private async execute(loaded: LoadedRecipe, projectRoot: string, options: ExecuteOptions): Promise<FileChange[]> {
		return execute({ loadedRecipe: loaded, projectRoot }, options);
	}

	/** Многофайловое сравнение: слева — до рецепта, справа — результат (снимок или файл на диске). */
	private async showChanges(loaded: LoadedRecipe, projectRoot: string, changes: FileChange[], right: 'after' | 'disk'): Promise<void> {
		const uri = this.snapshots.add();
		const resources = changes.map(change => {
			const file = vscode.Uri.file(change.path);
			const before = uri('before', change.path, change.before ?? '');
			const after = right === 'disk' ? file : uri('after', change.path, change.after);
			return [file, before, after] as const;
		});
		const title = `ff: ${recipeTitle(loaded)}${right === 'after' ? ' (предпросмотр)' : ''} · ${path.basename(projectRoot)}`;
		await vscode.commands.executeCommand('vscode.changes', title, resources);
	}

	private async showManual(manual: string[]): Promise<void> {
		if(!manual.length) return;
		await vscode.window.showInformationMessage('Ручные шаги', { modal: true, detail: manual.join('\n\n') });
	}

	private async guard(loaded: LoadedRecipe, action: () => Promise<void>): Promise<void> {
		if(this.busy) {
			void vscode.window.showWarningMessage('Дождитесь окончания предыдущего рецепта');
			return;
		}
		this.busy = true;
		try {
			await action();
		} catch(error) {
			const message = error instanceof Error ? error.message : String(error);
			this.log.error(message);
			const choice = await vscode.window.showErrorMessage(`«${recipeTitle(loaded)}»: ${message}`, 'Показать лог');
			if(choice) this.log.show();
		} finally {
			this.busy = false;
		}
	}
}

/**
 * Применяет изменения dry-run как одну правку VS Code.
 * С подтверждением открывается панель предпросмотра (можно снять галочки с файлов);
 * после применения изменения отменяются обычным Ctrl+Z.
 */
async function applyChanges(loaded: LoadedRecipe, projectRoot: string, changes: FileChange[], confirm: boolean): Promise<boolean> {
	const edit = new vscode.WorkspaceEdit();
	const metadata: vscode.WorkspaceEditEntryMetadata = {
		label: recipeTitle(loaded),
		description: path.basename(projectRoot),
		needsConfirmation: confirm,
	};
	const opened: vscode.TextDocument[] = [];
	for(const change of changes) {
		const uri = vscode.Uri.file(change.path);
		if(change.before === null) {
			edit.createFile(uri, { contents: new TextEncoder().encode(change.after) }, metadata);
			continue;
		}
		const document = await vscode.workspace.openTextDocument(uri);
		// Рецепт считался по файлу на диске: несохранённые правки в редакторе затёрлись бы.
		if(document.isDirty) throw new Error(`Сохраните ${vscode.workspace.asRelativePath(uri)} и примените рецепт ещё раз`);
		opened.push(document);
		const all = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
		edit.replace(uri, all, change.after, metadata);
	}
	const applied = await vscode.workspace.applyEdit(edit, { isRefactoring: true });
	if(!applied) return false;
	// Правка меняет открытые документы в памяти — сохраняем только их, чужие несохранённые файлы не трогаем.
	for(const document of opened) if(document.isDirty) await document.save();
	return true;
}

let taskCounter = 0;

/**
 * RUN в терминале VS Code: задача без shell (как в CLI), с видимым выводом
 * и вводом — например, Nest CLI спрашивает имя проекта.
 */
const runInTerminal: CommandRunner = async (command, args, cwd) => {
	const name = `${[command, ...args].join(' ')} #${++taskCounter}`;
	const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(cwd)) ?? vscode.workspace.workspaceFolders?.[0];
	const task = new vscode.Task(
		{ type: 'ff', command },
		folder ?? vscode.TaskScope.Workspace,
		name,
		'ff',
		new vscode.ProcessExecution(command, args, { cwd }),
	);
	task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, focus: true, panel: vscode.TaskPanelKind.Dedicated, clear: true };
	// Подписываемся до запуска: короткая команда может завершиться раньше, чем вернётся executeTask.
	const exitCode = new Promise<number | undefined>(resolve => {
		const listener = vscode.tasks.onDidEndTaskProcess(event => {
			if(event.execution.task.name !== name) return;
			listener.dispose();
			resolve(event.exitCode);
		});
	});
	await vscode.tasks.executeTask(task);
	const code = await exitCode;
	if(code !== 0) throw new Error(`Команда ${command} завершилась: ${code === undefined ? 'прервана' : `код ${code}`}`);
};

function nothingToDo(loaded: LoadedRecipe): string {
	return `«${recipeTitle(loaded)}» ничего не меняет — похоже, уже применён`;
}
