<template>
	<ul class="popup" v-if="appStore.popup"
		:style="{ left: appStore.popup.event.pageX + 'px', top: appStore.popup.event.pageY + 'px' }"
		@keydown.esc="close"
		@click.self="close">
		<li v-for="(item, index) of appStore.popup.items" :key="index" @click="item.fn(item)">
			<BaseIcon class="popup-icon" v-if="item.icon" fill="#071b3eCC" :name="item.icon" size="20"/>
			<span>{{ item.name }}</span>
		</li>
	</ul>
</template>

<script lang="ts">
import { mapStores } from 'pinia';
import { useAppStore } from '@/stores/app';
import BaseIcon from './base/BaseIcon.vue';


export default {
	components: { BaseIcon },
	computed: {
		...mapStores(useAppStore),
	},
	props: { items: Array },
	methods: {
		onKeydown(e: KeyboardEvent) {
			if( e.key === 'Escape' ) {
				this.close(e);
			}
		},

		close(e: Event) {
			this.appStore.popup = null;
		},
	},
	created() {
		window.addEventListener('keydown', this.onKeydown);
		window.addEventListener('click', this.close);
	},
	beforeUnmount() {
		window.removeEventListener('keydown', this.onKeydown);
		window.removeEventListener('click', this.close);
	}
};
</script>

<style lang="scss">
.popup {
	position:absolute;
	list-style: none;
	border-radius:5px;
	box-shadow: 0 0 1em rgba(0,0,0,0.2);
	background:#fff;
	z-index:9999;

	li {
		display:flex;
		justify-content:start;
		align-items:center;
		gap:.6em;
		padding:.6em 1em;
		cursor: pointer;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;

		&:first-child, &:last-child {
			border-radius:5px 5px 0 0;
		}

		&:not(:last-child) {
			border-bottom:1px solid #f6f6f6;
		}

		&:hover {
			background: #f6f6f6;
		}


		.popup-icon {

		}
	}
}
</style>

