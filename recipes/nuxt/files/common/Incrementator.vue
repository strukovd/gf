<template>
	<span ref="element">{{ displayedValue.toLocaleString('ru-RU', { maximumFractionDigits: progress < 1 ? 0 : 20 }) }}</span>
</template>

<script lang="ts" setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
const props = defineProps({
	duration: { type: Number, default: 500, },
	value: { type: Number, required: true, },
});

const displayedValue = ref(0); // Текущее значение для отображения
const progress = ref(0); // Прогресс текущей анимации от 0 до 1
const element = ref<HTMLElement | null>(null); // Ссылка на DOM-элемент
let observer: IntersectionObserver | null = null;
let visible = false; // Элемент хотя бы раз попал в область видимости
let frameId: number | null = null;

// Анимирует от текущего отображаемого значения к props.value
const startAnimation = () => {
	if (frameId !== null) cancelAnimationFrame(frameId);
	const from = displayedValue.value;
	const to = props.value;
	let startTime: number | null = null;
	progress.value = 0;

	const animate = (timestamp: number) => {
		if (startTime === null) startTime = timestamp;
		progress.value = Math.min((timestamp - startTime) / props.duration, 1);
		displayedValue.value = progress.value < 1 ? from + (to - from) * progress.value : to;
		frameId = progress.value < 1 ? requestAnimationFrame(animate) : null;
	};
	frameId = requestAnimationFrame(animate);
};

onMounted(() => {
	if (!element.value) return;
	observer = new IntersectionObserver(entries => {
		if (!entries.some(entry => entry.isIntersecting)) return;
		visible = true;
		startAnimation(); // Начинаем анимацию, когда элемент появился в области видимости
		observer?.disconnect(); // Первая анимация запускается только один раз
	}, { threshold: 0.1 });
	observer.observe(element.value);
});

onBeforeUnmount(() => {
	observer?.disconnect();
	if (frameId !== null) cancelAnimationFrame(frameId);
});

watch(() => props.value, () => {
	if (visible) startAnimation(); // Иначе анимация стартует при появлении элемента
});
</script>
