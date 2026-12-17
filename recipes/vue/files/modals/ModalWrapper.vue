<template>
	<div class="modal-shadow" @keydown.esc="close" @click.self="close">
		<div class="modal-window">
		<header class="modal-header">
			<h3>
			<span v-if="visibleModal?.options?.title" class="title">{{ visibleModal?.options.title }}</span>
			</h3>
		</header>
		<nav></nav>
		<main class="main">
			<component
				v-if="visibleModalComponent"
				:is="visibleModalComponent"
				:payload="visibleModal?.options?.payload"
			/>
		</main>
		<footer class="footer"></footer>
		</div>
	</div>
</template>

<script lang="ts">
import { mapStores } from 'pinia';
import { useAppStore } from '@/stores/app';
import { defineAsyncComponent, type Component } from 'vue';

const modalModules = import.meta.glob('./*Modal.vue');
const modalsCache = {} as Record<string, Component>;

function preparePathToFile(template: string) {
	const fileName = String(template)
		.trim()
		.replace(/Modal$|Modal.vue$/g, '')
		.concat('Modal.vue');
	return `./${fileName}`;
}

function resolveModalComponent(template?: string) {
	if (!template) return null;

	// Ищем шаблон в кэше
	const cached = modalsCache[template];
	if (cached) return cached;

	// Если в кэше нет, загружаем шаблон с сервера
	const path = preparePathToFile(template);
	const loader = modalModules[path];
	if (!loader) {
		console.warn(`[ModalWrapper] Unknown modal template: "${template}"`);
		return null;
	}
	const asyncComponent = defineAsyncComponent(loader as () => Promise<{ default: Component }>);
	// Сохраняем в кэш
	modalsCache[template] = asyncComponent;
	return asyncComponent;
}


export default {
	computed: {
		...mapStores(useAppStore),
		visibleModal() {
			return this.appStore.modals[this.appStore.modals.length-1];
		},
		visibleModalComponent() {
			return resolveModalComponent(this.visibleModal?.template);
		}
	},
	methods: {
		onKeydown(e: KeyboardEvent) {
			if( e.key === 'Escape' ) {
				this.close(e);
			}
		},

		close(e: Event) {
			if( !this.visibleModal?.options?.nonCloseable ) {
				this.appStore.modals.pop();
			}
		},
	},
	created() {
		window.addEventListener('keydown', this.onKeydown);
	},
	beforeUnmount() {
		window.removeEventListener('keydown', this.onKeydown);
	}
};
</script>

<style lang="scss">
.modal-shadow {
	position: fixed;
	top: 0;
	right: 0;
	left: 0;
	bottom: 0;
	height:100vh;
	display: flex;
	background-color: rgb(20 33 51 / 60%);
	z-index:9999999;

	.modal-window {
		min-width:600px;
		max-width: 800px;
		margin:auto;
		background: white;
		border-radius:6px;

		.modal-header {
		border-radius:6px 6px 0 0;
		// color: #656565;
		border-bottom: 1px solid #e0e0e0;
		background: #f5f5f5;

		h3 {
			line-height: 3em;
			margin: 0 1em;
			font-size: 17px;
			font-weight: 500;

			.title {
			vertical-align:middle;
			margin-left:.6em;
			}
		}
		}

		.main {
		padding:.6em 1.8em 1em;
		// overflow: auto;
		max-height: 90vh;
		}

	}
}
</style>
