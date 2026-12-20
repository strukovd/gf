<template>
	<BaseField
		class="base-user-picker"
		:label="label"
		:error="error"
		:disabled="disabled"
		:prependIcon="selected && !focused ? undefined : 'mdi-account-search-outline'"
	>
		<!-- Выбранный пользователь показывается карточкой; клик - поиск другого -->
		<div v-if="selected && !focused" class="up-selected" :tabindex="disabled ? undefined : 0" @mousedown.prevent="open" @focus="open">
			<span class="up-avatar">{{ initials(selected.name) }}</span>
			<span class="up-name">{{ selected.name }}</span>
			<span class="up-username">{{ selected.username }}</span>
		</div>
		<input
			v-else
			ref="inputEl"
			v-model="search"
			class="bf-input"
			type="text"
			autocomplete="off"
			:placeholder="selected?.name ?? placeholder"
			:disabled="disabled"
			@focus="open"
			@blur="focused = false"
			@input="onInput"
			@keydown="onKeydown"
		>

		<template #append>
			<BaseIcon v-if="loading" name="mdi-loading" class="bf-icon loading" size="1.4em"/>
			<BaseIcon v-else-if="selected && !disabled" name="mdi-close" class="bf-icon clearable" @mousedown.prevent @click.prevent.stop="select(null)"/>
		</template>

		<template #dropdown>
			<BaseDropdown
				v-if="focused"
				ref="dropdown"
				:items="items"
				:selectedKey="selected?.id"
				fieldKey="id"
				:loading="loading"
				emptyText="Никого не найдено"
				@select="select"
			>
				<template #item="{ item }">
					<div class="up-item">
						<span class="up-avatar">{{ initials(item.name) }}</span>
						<div class="up-item-content">
							<div class="up-item-topline">
								<span class="up-name">{{ item.name }}</span>
								<span class="up-username">{{ item.username }}</span>
							</div>
							<div class="up-item-sub">
								{{ item.position || 'Должность не указана' }}
								<span v-if="item.isActive === false" class="up-blocked">заблокирован</span>
							</div>
						</div>
					</div>
				</template>
			</BaseDropdown>
		</template>
	</BaseField>
</template>

<script lang="ts" setup>
import { ref, watch, nextTick } from 'vue';
import BaseDropdown from './BaseDropdown.vue';
import BaseField from './BaseField.vue';
import BaseIcon from './BaseIcon.vue';

export type PickerUser = {
	id: number;
	username: string;
	name: string;
	position?: string | null;
	isActive?: boolean;
};

/** find - строка поиска по логину и имени; ids - подгрузить конкретных (по v-model); size - сколько вернуть */
export type PickerUsersQuery = { find?: string; ids?: number[]; size: number };

/**
 * Выбор пользователя с поиском по логину и имени.
 * Откуда брать пользователей, решает проект: fetchUsers, например запрос к API через store.
 * v-model - id пользователя; полный объект приходит в @select.
 * Пользователей немного, поэтому при открытии сразу показываем первые, без минимальной длины запроса.
 */
const props = withDefaults(defineProps<{
	fetchUsers: (query: PickerUsersQuery) => Promise<PickerUser[]>;
	modelValue?: number | null;
	label?: string;
	placeholder?: string;
	error?: string;
	disabled?: boolean;
	/** Кого нельзя выбрать, напр. самого пользователя в поле «Руководитель» */
	excludeIds?: number[];
}>(), {
	placeholder: 'Логин или имя',
	excludeIds: () => [],
});

const emit = defineEmits<{
	'update:modelValue': [value: number | null];
	'select': [value: PickerUser | null];
}>();

const search = ref('');
const items = ref<PickerUser[]>([]);
const selected = ref<PickerUser | null>(null);
const focused = ref(false);
const loading = ref(false);
const dropdown = ref<InstanceType<typeof BaseDropdown> | null>(null);
const inputEl = ref<HTMLInputElement | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;

// Снаружи пришёл только id - подгружаем пользователя, чтобы показать имя
watch(() => props.modelValue, async (id) => {
	if(!id) {
		selected.value = null;
		return;
	}
	if(selected.value?.id === id) return;
	const users = await props.fetchUsers({ ids: [id], size: 1 });
	selected.value = users[0] ?? null;
}, { immediate: true });

async function fetchItems() {
	loading.value = true;
	try {
		const users = await props.fetchUsers({ find: search.value.trim() || undefined, size: 10 + props.excludeIds.length });
		items.value = users.filter(user => !props.excludeIds.includes(user.id)).slice(0, 10);
	}
	catch {
		items.value = [];
	}
	finally {
		loading.value = false;
	}
}

function open() {
	if(props.disabled || focused.value) return;
	focused.value = true;
	search.value = '';
	nextTick(() => inputEl.value?.focus());
	fetchItems();
}

function onInput() {
	if(timer) clearTimeout(timer);
	timer = setTimeout(fetchItems, 250);
}

function select(user: PickerUser | null) {
	selected.value = user;
	focused.value = false;
	inputEl.value?.blur(); // чтобы следующий клик по полю снова вызвал focus и открыл список
	emit('update:modelValue', user?.id ?? null);
	emit('select', user);
}

function initials(name: string) {
	return name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
}

function onKeydown(event: KeyboardEvent) {
	if(event.key === 'Escape') {
		// Не даём закрыться модалке, пока открыт список
		event.stopPropagation();
		inputEl.value?.blur();
	}
	else dropdown.value?.onKeydown(event);
}
</script>

<style lang="scss">
.base-user-picker {
	.up-avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 1.9em;
		height: 1.9em;
		border-radius: 50%;
		background: #e9effd;
		color: #2563ea;
		font-size: .8rem;
		font-weight: 700;
	}

	.up-name {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-weight: 600;
	}

	.up-username {
		flex: 0 0 auto;
		color: #2563ea;
		font-size: .8em;
	}

	.up-selected {
		display: flex;
		align-items: center;
		gap: .6em;
		flex: 1 1 auto;
		min-width: 0;
		cursor: pointer;
	}

	&.disabled .up-selected {
		cursor: default;
	}

	.up-item {
		display: flex;
		align-items: center;
		gap: .65em;
		color: #172b4d;

		.up-item-content {
			flex: 1 1 auto;
			min-width: 0;

			.up-item-topline {
				display: flex;
				align-items: baseline;
				justify-content: space-between;
				gap: .7em;
			}

			.up-item-sub {
				color: #737373;
				font-size: .8rem;

				.up-blocked {
					margin-left: .4em;
					color: #d32f2f;
				}
			}
		}
	}
}
</style>
