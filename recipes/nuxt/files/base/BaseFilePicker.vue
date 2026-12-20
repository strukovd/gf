<template>
	<!-- Файлы можно бросить на всё поле, вместе с подписью -->
	<BaseField :class="['base-file-picker', { selected: files.length, dragging: dragDepth > 0 }]" :label="label" :error="error"
		@dragenter.prevent="dragDepth++" @dragleave="dragDepth--" @dragover.prevent @drop.prevent="onDrop">
		<!-- Первым в label, чтобы клик по любому месту поля открывал выбор файла -->
		<input ref="fileInput" class="bfp-input" type="file" :multiple="multiple" :accept="accept" @change="onChange"/>

		<BaseIcon v-if="!files.length" class="bfp-icon" :name="multiple ? 'mdi-file-document-multiple-outline' : 'mdi-file-document-plus-outline'"/>
		<div v-else class="bfp-files">
			<div v-for="(file, index) of files" :key="fileKey(file)" class="bfp-file">
				<BaseIcon name="mdi-paperclip" size="1.1em"/>
				<span class="bfp-name">{{ file.name }}</span>
				<!-- prevent - иначе клик дойдёт до label и откроет выбор файла -->
				<BaseIcon class="bf-icon clearable" name="mdi-close-circle" size="1.1em" @click.prevent="remove(index)"/>
			</div>
		</div>

		<div class="bfp-hint">Перетащите {{ multiple ? 'файлы' : 'файл' }} сюда или нажмите <br/> «Выбрать {{ multiple ? 'файлы' : 'файл' }}».</div>
		<BaseButton class="bfp-button" prependIcon="mdi-plus" @click="fileInput?.click()">Выбрать {{ multiple ? 'файлы' : 'файл' }}</BaseButton>
	</BaseField>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import BaseButton from './BaseButton.vue';
import BaseField from './BaseField.vue';
import BaseIcon from './BaseIcon.vue';

const props = defineProps<{
	label?: string;
	/** Как у input: ".xls,.xlsx,application/vnd.ms-excel,image/*" */
	accept?: string;
	error?: string | null;
	/** Значение - массив файлов, новые файлы добавляются к выбранным */
	multiple?: boolean;
}>();

const model = defineModel<File | File[] | null>({ default: null });
const fileInput = ref<HTMLInputElement | null>(null);
// dragenter/dragleave приходят и от вложенных элементов, поэтому считаем глубину, а не ставим флаг
const dragDepth = ref(0);

const files = computed(() => [model.value ?? []].flat());

function fileKey(file: File) {
	return `${file.name}-${file.size}-${file.lastModified}`;
}

// Диалог выбора фильтрует файлы по accept сам, а при перетаскивании проверяем вручную
function isAccepted(file: File) {
	const rules = props.accept?.split(',').map(rule => rule.trim().toLowerCase()).filter(Boolean) ?? [];
	const name = file.name.toLowerCase();
	const type = file.type.toLowerCase();
	return !rules.length || rules.some(rule => rule.startsWith('.') ? name.endsWith(rule)
		: rule.endsWith('/*') ? type.startsWith(rule.slice(0, -1))
		: type === rule);
}

function add(list: FileList | null | undefined) {
	const added = Array.from(list ?? []).filter(isAccepted);
	if(!added.length) return;

	if(props.multiple) {
		// Повторно выбранный файл не дублируем
		const keys = new Set(files.value.map(fileKey));
		model.value = [...files.value, ...added.filter(file => !keys.has(fileKey(file)))];
	}
	else model.value = added[0]!;
}

function onChange(event: Event) {
	const input = event.target as HTMLInputElement;
	add(input.files);
	input.value = ''; // Иначе повторный выбор того же файла не вызовет change
}

function onDrop(event: DragEvent) {
	dragDepth.value = 0;
	add(event.dataTransfer?.files);
}

function remove(index: number) {
	model.value = props.multiple ? files.value.filter((_, i) => i !== index) : null;
}
</script>

<style lang="scss">
.base-file-picker {
	.bf-label {
		.bf-control {
			flex-direction: column;
			gap: .5em;
			padding: 1.5em 1em;
			border-style: dashed;
			text-align: center;
			white-space: normal;
			user-select: none;
			cursor: pointer;
			transition: border-color 200ms ease, background-color 200ms ease;

			.bfp-input {
				display: none;
			}

			.bfp-icon {
				font-size: 5em;
				opacity: .8;
			}

			.bfp-files {
				display: flex;
				flex-direction: column;
				align-items: center;
				gap: .3em;
				max-width: 100%;

				.bfp-file {
					display: flex;
					align-items: center;
					gap: .3em;
					max-width: 100%;
					font-size: 1.2em;

					.bfp-name {
						// Длинное имя переносим: с обрезкой по nowrap оно распирает сетку формы
						overflow-wrap: anywhere;
					}
				}
			}

			.bfp-hint {
				opacity: .8;
				font-size: .9em;
			}

			.bfp-button {
				margin-top: .5em;
				font-size: .9em;
			}
		}
	}

	&.selected:not(.invalid) .bf-label .bf-control {
		border-color: forestgreen;
		background: #90ee901a;
	}

	&.dragging .bf-label .bf-control {
		border-color: #2563ea;
		background: #2563ea0d;
	}
}
</style>
