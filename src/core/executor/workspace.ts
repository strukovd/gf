import fs from 'fs-extra';

/** Итоговое изменение файла за время выполнения рецепта. null — файла не было. */
export type FileChange = {
	path: string;
	before: string | null;
	after: string;
};

type Entry = {
	original: string | null; // Содержимое до начала рецепта
	current?: string | null; // undefined — не прочитано (или сброшено после RUN)
	dirty: boolean; // Изменено в памяти, но ещё не записано
};

/**
 * Файлы рецепта в памяти: действия читают и пишут сюда, а не на диск.
 * На диск изменения попадают только через flush() — перед RUN и в конце рецепта.
 * Так рецепт без RUN либо применяется целиком, либо не меняет ничего,
 * а dry-run и diff получают готовый список изменений.
 */
export class Workspace {
	private entries = new Map<string, Entry>();

	async read(path: string): Promise<string | null> {
		const entry = this.entries.get(path);
		if(entry && entry.current !== undefined) return entry.current;
		const content = await readOrNull(path);
		if(entry) entry.current = content;
		else this.entries.set(path, { original: content, current: content, dirty: false });
		return content;
	}

	async exists(path: string): Promise<boolean> {
		return (await this.read(path)) !== null;
	}

	async write(path: string, content: string): Promise<void> {
		await this.read(path); // фиксирует original при первом обращении
		const entry = this.entries.get(path)!;
		if(entry.current === content) return;
		entry.current = content;
		entry.dirty = true;
	}

	/** Записывает накопленные изменения на диск. */
	async flush(): Promise<void> {
		for(const [path, entry] of this.entries) {
			if(!entry.dirty) continue;
			await fs.outputFile(path, entry.current!, 'utf8');
			entry.dirty = false;
		}
	}

	/** Внешняя команда могла изменить файлы: дальше читаем их с диска заново. */
	forget(): void {
		for(const entry of this.entries.values()) {
			if(entry.dirty) throw new Error('Workspace: сброс кэша с незаписанными изменениями');
			entry.current = undefined;
		}
	}

	/** Файлы, которые отличаются от состояния до рецепта. */
	async changes(): Promise<FileChange[]> {
		const result: FileChange[] = [];
		for(const [path, entry] of this.entries) {
			const after = entry.current !== undefined ? entry.current : await readOrNull(path);
			if(after === null || after === entry.original) continue;
			result.push({ path, before: entry.original, after });
		}
		return result.sort((a, b) => a.path.localeCompare(b.path));
	}
}

async function readOrNull(path: string): Promise<string | null> {
	try {
		return await fs.readFile(path, 'utf8');
	} catch(error) {
		if((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
}
