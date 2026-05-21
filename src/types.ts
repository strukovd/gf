export type Recipe = {
	key: string;
	title?: string;
	description?: string;
	steps: RecipeStep[];
	$resources?: Record<string, string>;
};

export type RecipeStep =
	| CreateFileStep
	| InsertStep
	| ManualStep;

export type CreateFileStep = {
	type: 'CREATE_FILE';
	desc?: string;
	from: string;
	to: string;
	onConflict?: 'skip' | 'replace' | 'overwrite';
};

export type InsertStep = {
	type: 'INSERT';
	desc?: string;
	to: string;
	replace: ReplaceGroup[];
};

export type ReplaceGroup = ReplaceRule[];
export type ReplaceRule = [pattern: string, replacement: string];


export type ManualStep = {
	type: 'manual';
	title: string;
	text: string;
};
