<template>
	<BaseField class="base-memo" :label="label" :error="error" :prependIcon="prependIcon" :appendIcon="appendIcon" :disabled="disabled">
		<textarea class="bf-input" :style="{ height, resize }" :placeholder="placeholder" :disabled="disabled" :value="modelValue" @input="onInput"></textarea>
	</BaseField>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import BaseField from './BaseField.vue';

export default defineComponent({
	// TODO: добавить .lazy директиву
	name: 'BaseMemo',
	emits: [ 'update:modelValue' ],
	components: { BaseField },
	props: {
		modelValue: [ String, Number ],
		label: String,
		prependIcon: String,
		appendIcon: String,
		placeholder: String,
		disabled: Boolean,
		height: String,
		resize: { type: String as () => 'none' | 'both' | 'horizontal' | 'vertical', default: 'none' },
		error: String
	},
	methods: {
		onInput(event: Event) {
			this.$emit('update:modelValue', (event.target as any)?.value ?? '');
		}
	},
});
</script>
