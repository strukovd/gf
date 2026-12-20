<template>
	<div class="base-icon">
		<i v-if="iconType === 'mdi'" :class="mdiClass" :style="fontStyle"></i>
		<span v-else-if="iconType === 'emoji'">{{ name }}</span>
		<svg v-else xmlns="http://www.w3.org/2000/svg"
			:width="size ?? width"
			:height="size ?? height"
			:viewBox="viewBox"
			:fill="fill"
			:stroke="stroke"
			v-html="svgContent"
		></svg>
	</div>
</template>

<script lang="ts">
// В директории public/icons должны лежать .svg файлы
// name: mdi-* / mdil-*, эмодзи или имя .svg файла (без расширения)

import { defineComponent } from 'vue';

export default defineComponent({
	props: {
		name: { type: String, required: true },
		width: { type: String },
		height: { type: String },
		vWidth: { type: String },
		vHeight: { type: String },
		size: { type: String, default: '1em' },
		stroke: { type: String, default: 'none', },
		fill: { type: String },
	},
	name: 'BaseIcon',
	data() {
		return {
			svgContent: null as string | null
		};
	},
	computed: {
		iconType(): string {
			if(this.name.startsWith('mdi-') || this.name.startsWith('mdil-')) return 'mdi';
			else if(/^(\p{Extended_Pictographic}|\p{Regional_Indicator}|.\uFE0F?\u20E3)/u.test(this.name)) return 'emoji';
			else return 'svg';
		},
		mdiClass(): string {
			const base = this.name.startsWith('mdil-') ? 'mdil' : 'mdi';
			const name = this.name.replace(/^mdi(-light)?-/, 'mdi-');
			return `${base} ${name}`;
		},
		fontStyle(): Record<string, string> {
			let fontSize = this.size;
			if( /\d$/.test(fontSize) ) fontSize += 'px';
			const styles = {} as Record<string, string>;
			if( this.fill ) styles.color = this.fill;
			if( fontSize ) styles.fontSize = fontSize;
			styles.lineHeight = '1em';

			return styles;
		},

		viewBox(): string {
			return `0 0 ${this.vWidth ?? 24} ${this.vHeight ?? 24}`;
		}
	},
	watch: {
		name: {
			immediate: true, // вызов сразу (что бы не было пустого изображения)
			handler() {
				this.svgContent = null;
				if( this.iconType === 'svg' ) this.loadIcon(this.name);
			}
		}
	},
	methods: {
		async loadIcon(iconName: string) {
			try {
				const urlPrefix = String(import.meta.env.BASE_URL).replace(/\/$/, '');
				const response = await fetch(`${urlPrefix}/icons/${iconName}.svg`);
				// Если файла нет, сервер может вернуть 200 и HTML-страницу вместо 404
				const isSvg = response.headers.get('content-type')?.includes('image/svg+xml');
				if (!response.ok || !isSvg) throw new Error('Icon not found');

				const content = await response.text();
				if (iconName === this.name) this.svgContent = content; // Пока грузили, name мог смениться
			} catch (error) {
				console.error(`Failed to load icon: ${iconName}`, error);
			}
		}
	},
});
</script>

<style lang="scss">
.base-icon {
	display: inline-flex;
	justify-content: center;
	align-items: center;
	height: 100%;
	// width: 100%;
}
</style>
