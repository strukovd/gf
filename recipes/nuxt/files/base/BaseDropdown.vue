<template>
	<!-- mousedown.prevent: клик и прокрутка списка не забирают фокус у input -->
	<!-- tabindex="-1": иначе Chrome по Tab ставит фокус на список с прокруткой -->
	<ul ref="listEl" class="base-dropdown" tabindex="-1" @mousedown.prevent>
		<li
			v-for="(item, index) of items"
			:key="item[fieldKey]"
			:class="['bd-item', { active: activeIndex === index, selected: isSelected(item) }]"
			@click="emit('select', item)"
			@mousemove="activeIndex = index"
		>
			<BaseIcon v-if="item.icon" class="bd-icon" :name="item.icon" size="1.3em"/>
			<div class="bd-content">
				<slot name="item" :item="item">
					{{ item[fieldValue] }}
					<span v-if="showKey" class="bd-key">{{ item[fieldKey] }}</span>
				</slot>
			</div>
			<BaseIcon v-if="isSelected(item)" class="bd-check" name="mdi-check" size="1.2em"/>
		</li>
		<li v-if="!items.length" class="bd-empty">{{ loading ? 'Загрузка...' : emptyText }}</li>
	</ul>
</template>

<script lang="ts" setup>
import { ref, computed, watch, onMounted } from 'vue';
import BaseIcon from './BaseIcon.vue';

/**
 * Выпадающий список для полей. Сам хранит подсвеченный пункт;
 * поле передаёт сюда нажатия клавиш через onKeydown.
 * Если у пункта есть icon (любая для BaseIcon), она показывается слева.
 */
const props = withDefaults(defineProps<{
	items: any[];
	/** Ключ выбранного пункта или массив ключей */
	selectedKey?: string | number | null | any[];
	fieldKey?: string;
	fieldValue?: string;
	showKey?: boolean;
	loading?: boolean;
	emptyText?: string;
}>(), {
	fieldKey: 'key',
	fieldValue: 'value',
	emptyText: 'Ничего не найдено',
});

const emit = defineEmits<{
	'select': [item: any];
}>();

const listEl = ref<HTMLElement | null>(null);
const activeIndex = ref(0);
const selectedKeys = computed(() => [props.selectedKey].flat().map(String));

// Следим за ключами, а не за массивом: items часто передают литералом, и ссылка меняется при каждом рендере
watch(() => props.items.map(item => item[props.fieldKey]).join('|'), () => {
	activeIndex.value = Math.max(props.items.findIndex(isSelected), 0);
}, { immediate: true });

onMounted(scrollToActive);

function isSelected(item: any) {
	return selectedKeys.value.includes(String(item[props.fieldKey]));
}

function scrollToActive() {
	listEl.value?.children[activeIndex.value]?.scrollIntoView({ block: 'nearest' });
}

function onKeydown(event: KeyboardEvent) {
	if(event.key === 'ArrowDown' || event.key === 'ArrowUp') {
		event.preventDefault();
		if(!props.items.length) return;
		const step = event.key === 'ArrowDown' ? 1 : -1;
		activeIndex.value = (activeIndex.value + step + props.items.length) % props.items.length;
		scrollToActive();
	}
	else if(event.key === 'Enter') {
		event.preventDefault(); // Enter выбирает пункт, а не отправляет форму
		if(props.items[activeIndex.value]) emit('select', props.items[activeIndex.value]);
	}
}

defineExpose({ onKeydown });
</script>

<style lang="scss">
.base-dropdown {
	position: absolute;
	top: calc(100% + .3em);
	left: 0;
	right: 0;
	z-index: 100;
	max-height: 320px;
	margin: 0;
	padding: .35em;
	box-sizing: border-box;
	overflow-x: hidden;
	overflow-y: auto;
	list-style: none;
	border: 1px solid #dbe2ea;
	border-radius: 8px;
	background: #fff;
	box-shadow: 0 14px 40px rgb(15 23 42 / 14%);

	.bd-item {
		display: flex;
		align-items: center;
		gap: .65em;
		padding: .5em .6em;
		border-radius: 6px;
		line-height: 1.4em;
		cursor: pointer;

		.bd-icon {
			flex: 0 0 auto;
			height: auto;
			color: #a3a3a3;
		}

		.bd-content {
			flex: 1 1 auto;
			min-width: 0;
			overflow-wrap: anywhere;

			.bd-key {
				margin-left: .3em;
				opacity: .4;
			}
		}

		.bd-check {
			flex: 0 0 auto;
			height: auto;
			color: #2563ea;
		}

		&.selected {
			color: #2563ea;
		}

		&.active {
			background: #eef5ff;
		}

		&.selected, &.active {
			.bd-icon {
				color: #2563ea;
			}
		}
	}

	.bd-empty {
		padding: .8em;
		color: #737373;
		text-align: center;
	}
}
</style>
