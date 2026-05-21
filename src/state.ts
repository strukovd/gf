// Глобальные переменные
const state = {
	WORKDIR: process.cwd(), // Текущий рабочий каталог
	RECIPE: null as Recipe | null, // Текущий\исполняемый рецепт (объект)
};

export default state;