<template>
	<BaseField class="base-autocomplete-multiple" :label="label" :error="error" :disabled="disabled">
		<div class="bam-values">
			<span v-for="{ value, item } of selected" :key="value" class="bam-badge">
				<BaseIcon v-if="item?.icon" :name="item.icon"/>
				<span class="bam-text">{{ item?.[fieldValue] ?? value }}</span>
				<BaseIcon v-if="!disabled" class="bam-remove" name="mdi-close" @mousedown.prevent @click.prevent.stop="remove(value)"/>
			</span>
			<input
				ref="inputEl"
				v-model="search"
				class="bf-input"
				type="text"
				autocomplete="off"
				:placeholder="selected.length ? undefined : placeholder"
				:disabled="disabled"
				@focus="opened = true"
				@click="opened = true"
				@blur="close"
				@input="opened = true"
				@keydown="onKeydown"
			>
		</div>

		<template #append>
			<BaseIcon v-if="loading" class="bf-icon loading" name="mdi-loading" size="1.4em"/>
			<BaseIcon v-else-if="clearable && !disabled && selected.length" class="bf-icon clearable" name="mdi-close" @mousedown.prevent @click.prevent.stop="update([])"/>
			<BaseIcon :class="['bf-icon', 'bam-arrow', { opened }]" :name="appendIcon ?? 'mdi-menu-down'" size="1.4em"/>
		</template>

		<template #dropdown>
			<BaseDropdown
				v-if="opened"
				ref="dropdown"
				:items="filteredItems"
				:selectedKey="selected.map(({ item }) => item?.[fieldKey])"
				:fieldKey="fieldKey"
				:fieldValue="fieldValue"
				:showKey="showKey"
				:loading="loading"
				@select="toggle"
			/>
		</template>
	</BaseField>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import type { AutocompleteProps } from './BaseAutocomplete.vue';
import BaseDropdown from './BaseDropdown.vue';
import BaseField from './BaseField.vue';
import BaseIcon from './BaseIcon.vue';

/**
 * Выбор нескольких значений из списка с поиском.
 * Список не закрывается после выбора, повторный выбор снимает отметку.
 * Выбранные пункты не хранятся отдельно, а вычисляются из modelValue и items.
 */
const props = withDefaults(defineProps<AutocompleteProps & {
	modelValue?: any[] | null;
}>(), {
	items: () => [],
	fieldKey: 'key',
	fieldValue: 'value',
});

const emit = defineEmits<{
	'update:modelValue': [value: any[]];
	'change': [value: any[]]; // для обработки выбора без v-model
}>();

const dropdown = ref<InstanceType<typeof BaseDropdown> | null>(null);
const inputEl = ref<HTMLInputElement | null>(null);
const opened = ref(false);
const search = ref('');

const emitField = computed(() => props.emitValue ? props.fieldValue : props.fieldKey);
// Значения, которых нет в items, не теряем: item будет undefined, показываем само значение
const selected = computed(() => (props.modelValue || []).map(value => ({
	value,
	item: props.items.find(item => String(item[emitField.value]) === String(value)),
})));
const filteredItems = computed(() => {
	const query = search.value.trim().toLowerCase();
	return props.items.filter(item => [item[props.fieldKey], item[props.fieldValue]].some(text => String(text).toLowerCase().includes(query)));
});

function update(values: any[]) {
	emit('update:modelValue', values);
	emit('change', values);
}

function remove(value: any) {
	update(selected.value.map(entry => entry.value).filter(other => other !== value));
}

function toggle(item: any) {
	const entry = selected.value.find(entry => entry.item === item);
	if(entry) remove(entry.value);
	else update([...selected.value.map(entry => entry.value), item[emitField.value]]);

	inputEl.value?.select(); // следующий ввод заменит прошлый поиск
}

function close() {
	opened.value = false;
	search.value = '';
}

function onKeydown(event: KeyboardEvent) {
	if(event.key === 'Backspace' && !search.value) {
		// Backspace убирает последнее значение, Ctrl+Backspace - все.
		// repeat: зажатый Backspace стирает поиск, но не выбранные значения
		if(selected.value.length && !event.repeat) update(event.ctrlKey ? [] : selected.value.map(entry => entry.value).slice(0, -1));
	}
	else if(opened.value) {
		if(event.key === 'Escape') {
			event.stopPropagation(); // Не даём закрыться модалке, пока открыт список
			close();
		}
		else dropdown.value?.onKeydown(event);
	}
	else if(event.key === 'ArrowDown' || event.key === 'ArrowUp') {
		event.preventDefault();
		opened.value = true;
	}
}
</script>

<style lang="scss">
.base-autocomplete-multiple {
	.bf-label {
		.bf-control {
			.bam-values {
				display: flex;
				flex: 1 1 0;
				flex-wrap: wrap;
				align-items: center;
				gap: .25em;
				min-width: 0;

				.bam-badge {
					display: flex;
					align-items: center;
					gap: .35em;
					max-width: 100%;
					padding: .1em .5em;
					box-sizing: border-box;
					border: 1px solid #cbe7ff;
					border-radius: 5px;
					background: #f0f7ff;
					color: #2563ea;
					font-size: .85em;

					.bam-text {
						overflow: hidden;
						text-overflow: ellipsis;
					}

					.bam-remove {
						opacity: .6;
						cursor: pointer;

						&:hover {
							opacity: 1;
						}
					}
				}

				.bf-input {
					flex: 1 1 4em;
					width: 4em;
				}
			}

			.bam-arrow {
				transition: transform 150ms ease;

				&.opened {
					transform: rotate(180deg);
				}
			}
		}
	}

	&.disabled .bf-label .bf-control .bam-values .bam-badge {
		border-color: #d4d4d4;
		background: #ececec;
		color: inherit;
	}
}
</style>
