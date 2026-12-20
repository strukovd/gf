<template>
	<div :class="['base-field', { invalid: error, disabled }]">
		<label class="bf-label">
			<header v-if="label || error" class="bf-header">
				<div class="bf-caption">{{ label }}</div>
				<div v-if="error" class="bf-error">{{ error }}</div>
			</header>

			<div class="bf-control">
				<BaseIcon v-if="prependIcon" class="bf-icon" size="1.4em" :name="prependIcon"/>
				<slot/>
				<slot name="append">
					<BaseIcon v-if="appendIcon" class="bf-icon" size="1.4em" :name="appendIcon"/>
				</slot>
			</div>
		</label>

		<!-- Вне label: клик по списку не должен фокусировать input -->
		<slot name="dropdown"/>
	</div>
</template>

<script lang="ts" setup>
import BaseIcon from './BaseIcon.vue';

/**
 * Общий каркас полей ввода: подпись, ошибка, рамка и иконки.
 * Input/textarea в слоте - с классом bf-input, иконки в слоте append - с bf-icon (кликабельные - ещё и action, крестик очистки - clearable).
 */
defineProps<{
	label?: string;
	error?: string | null;
	prependIcon?: string;
	appendIcon?: string;
	disabled?: boolean;
}>();
</script>

<style lang="scss">
.base-field {
	position: relative;

	.bf-label {
		display: block;

		.bf-header {
			display: flex;
			align-items: start;
			gap: 1em;
			padding-right: 1em;
			font-size: 14px;
			line-height: 1.4em;

			.bf-caption {
				flex: 1 1 auto;
				opacity: .6;
			}

			.bf-error {
				color: red;
				opacity: .6;
			}
		}

		.bf-control {
			display: flex;
			align-items: center;
			// Высота всех полей задаётся только здесь и не зависит от содержимого
			min-height: 40px;
			padding: .2em .4em .2em .6em;
			box-sizing: border-box;
			border: 1px solid #d4d4d4;
			border-radius: 7px;
			background: #fff;
			font-size: 16px;
			line-height: 1.4em;
			white-space: nowrap;

			.bf-input {
				flex: 1 1 0;
				width: 100%;
				min-width: 0;
				padding: .2em .4em;
				box-sizing: border-box;
				border: 0;
				outline: 0;
				background: transparent;
				color: inherit;
				font-family: inherit;
				font-size: inherit;
				line-height: inherit;

				&::placeholder {
					color: #95a3b8;
					font-weight: 300;
					opacity: .6;
				}
			}

			.bf-icon {
				flex: 0 0 auto;
				height: auto;
				color: #a6adb8; // #a3a3a3;

				&.action {
					cursor: pointer;

					&:hover {
						color: #525252;
					}
				}

				&.clearable {
					cursor: pointer;
					transition: color 250ms ease;

					&:hover {
						color: red;
					}
				}

				&.loading {
					animation: base-field-spin 900ms linear infinite;
				}
			}

			&:focus-within {
				border-color: #2563ea80;
				box-shadow: 0 0 0 2px #2563ea80;
			}
		}
	}

	&.invalid .bf-label .bf-control {
		border-color: red;
		border-style: dashed;
		color: red;
	}

	&.disabled .bf-label .bf-control {
		background: #f5f5f5;
		color: #737373;
	}
}

@keyframes base-field-spin {
	to {
		transform: rotate(360deg);
	}
}
</style>
