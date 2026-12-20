<template>
	<BaseField class="base-text-box" :label="label" :error="error" :prependIcon="prependIcon" :disabled="disabled" @keydown.enter="onSubmit">
		<!-- FEATURES
		- [+] label
		- [+] placeholder
		- [+] autofocus
		- [+] error
		- [+] disabled
		- [+] readonly
		- [+] button - отправка по кнопке
		- [+] appendIcon
		- [+] prependIcon
		- [+] type - прокидывает в input
		- [+] value - передача значения снаружи (v-model), без v-model поле хранит значение само
		- [+] v-model.lazy - обновление значения по change, а не на каждый ввод
		- [+] name
		- [+] mask - #-цифра, A-буква, *-любой символ +996(###)###-###
		- [+] mask - курсор остаётся на месте при правке из середины
		- [+] mask - внешнее значение (initial value) показывается по маске
		- [+] password - маскирование пароля
		- [+] autocomplete - автозаполнение браузера: off, username, current-password, new-password
		- [+] clearable - очистка поля
		- [+] Composition API

		⚠️ в safari - не проверял
		-->
		<input class="bf-input" :name="name" :type="type === 'password' && !isSecret ? 'text' : type" :placeholder="placeholder" :autofocus="autofocus" :autocomplete="autocomplete" :disabled="disabled" :readonly="readonly" :value="displayValue" @input="onInput" @change="modifiers.lazy && setModel($event)"/>

		<template #append>
			<BaseIcon v-if="clearable && !disabled && !readonly && displayValue !== ''" class="bf-icon clearable" name="mdi-close" @mousedown.prevent @click.prevent.stop="model = ''"/>
			<BaseIcon v-if="type === 'password'" class="bf-icon action" size="1.4em" :name="isSecret ? 'mdi-eye-off' : 'mdi-eye'" @click="isSecret = !isSecret"/>
			<BaseIcon v-else-if="appendIcon" class="bf-icon" size="1.4em" :name="appendIcon"/>
			<BaseButton v-if="button" @click="onSubmit" variant="secondary">{{ button }}</BaseButton>
		</template>
	</BaseField>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import BaseButton from './BaseButton.vue';
import BaseField from './BaseField.vue';
import BaseIcon from './BaseIcon.vue';

const MASK_TOKENS: Record<string, RegExp> = {
	'#': /\d/,
	'A': /[a-zA-Z]/,
	'*': /./
};

const props = withDefaults(defineProps<{
	name?: string;
	label?: string;
	prependIcon?: string;
	appendIcon?: string;
	autofocus?: boolean;
	autocomplete?: string;
	disabled?: boolean;
	readonly?: boolean;
	clearable?: boolean;
	placeholder?: string;
	type?: 'text' | 'password' | 'color'
		| 'date' | 'datetime'
		| 'datetime-local' | 'month' | 'tel'
		| 'time' | 'url' | 'week' | 'email' | 'number';
	button?: string;
	error?: string | null;
	/** Пример: "+996 (###) ## ## ##" (# - цифра, A - буква, * - любой символ) */
	mask?: string;
}>(), {
	type: 'text',
});

const emit = defineEmits<{
	'submit': [value: string | number | undefined, event: Event];
}>();

// Без v-model defineModel хранит значение внутри компонента
const [model, modifiers] = defineModel<string | number>();
const isSecret = ref(true);

// Внешнее значение тоже показываем по маске, но обратно не эмитим, пока его не изменят
const displayValue = computed(() => props.mask ? applyMask(String(model.value ?? '')) : model.value ?? '');

function applyMask(value: string) {
	const mask = props.mask ?? '';
	let maskedValue = '';
	let maskIndex = 0;
	let inputIndex = 0;

	while (maskIndex < mask.length && inputIndex < value.length) {
		const maskChar = mask[maskIndex]!;
		const inputChar = value[inputIndex]!;
		const tokenRegex = MASK_TOKENS[maskChar];

		if(tokenRegex) {
			if (tokenRegex.test(inputChar)) {
				maskedValue += inputChar;
				maskIndex++;
			}
			inputIndex++;
		} else {
			maskedValue += maskChar; // Статический символ маски (скобки, пробелы и т.п.)
			if (inputChar === maskChar) {
				inputIndex++;
			}
			maskIndex++;
		}
	}

	return maskedValue;
}

function setModel(event: Event) {
	const value = (event.target as HTMLInputElement).value;
	model.value = props.type === 'number' && !props.mask && value !== '' ? Number(value) : value;
}

function onInput(event: Event) {
	if(props.mask) {
		const input = event.target as HTMLInputElement;
		// Маска идёт слева направо, поэтому маска текста до курсора - начало итогового значения,
		// а её длина - новая позиция курсора. Без этого после замены value курсор прыгает в конец
		const caret = input.selectionStart;
		const caretPosition = caret === null ? null : applyMask(input.value.slice(0, caret)).length;
		input.value = applyMask(input.value);
		if(caretPosition !== null) input.setSelectionRange(caretPosition, caretPosition);
	}
	if(!modifiers.lazy) setModel(event);
}

function onSubmit(event: Event) {
	emit('submit', model.value, event);
}
</script>
