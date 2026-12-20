<template>
	<BaseAutocompleteMultiple v-if="multiple" v-bind="commonProps"/>
	<BaseAutocompleteSingle v-else v-bind="commonProps" :autoselect="autoselect"/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import BaseAutocompleteMultiple from './BaseAutocompleteMultiple.vue';
import BaseAutocompleteSingle from './BaseAutocompleteSingle.vue';

/** Общие пропсы BaseAutocomplete, Single и Multiple */
export interface AutocompleteProps {
	label?: string;
	placeholder?: string;
	appendIcon?: string;
	items?: any[];
	/** Показывать крестик; при очистке приходит undefined, в Multiple - [] */
	clearable?: boolean;
	disabled?: boolean;
	showKey?: boolean;
	loading?: boolean;
	error?: string;

	fieldKey?: string;
	fieldValue?: string;
	/** Возвращать значение (fieldValue) вместо ключа */
	emitValue?: boolean;
}

/**
 * Обёртка без своей логики: выбирает Single или Multiple.
 * modelValue здесь не объявлять: v-model проходит через $attrs, а для объявленного
 * пропа Vue не передаст дальше onUpdate:modelValue.
 */
const props = defineProps<AutocompleteProps & {
	multiple?: boolean;
	/** Только для одиночного выбора */
	autoselect?: boolean;
}>();

const commonProps = computed(() => {
	const { multiple, autoselect, ...common } = props;
	return common;
});
</script>
