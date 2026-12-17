import { useAppStore } from '@/stores/app';
import { type App } from 'vue';


type PopupPlugin = {
	show: (popupOptions: PopupModel) => Promise<any>;
}
export type PopupModel = {
	items: PopupItem[];
	event: any;

	resolve?: (payload: any) => void;
	reject?: (payload: any) => void;
}
export type PopupItem = {
	key: string;
	name: string;
	fn: (image: any) => void;
	icon?: string;
	disabled?: boolean;
}
declare module 'vue' {
	interface ComponentCustomProperties {
		$popup: PopupPlugin;
	}
}


const popupPlugin = {
	install(app: App) {
		const popup: PopupPlugin = {
			show: (popupOptions: PopupModel) => {
				return new Promise<any>((resolve, reject) => {
					const appStore = useAppStore();
					if (appStore) {
						console.log(popupOptions.event);

						appStore.popup = popupOptions;
					} else {
						console.warn('Метод $popup.show: Невозможно открыть контекстное меню, appStore еще не инициализирован');
					}
				});

			}
		};

		app.config.globalProperties.$popup = popup;
	}
};


export default popupPlugin;

