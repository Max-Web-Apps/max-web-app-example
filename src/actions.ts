import * as sdk from '@mwa.js/sdk';
import type {
  MaxMethod,
  MaxWebApp,
  ImpactStyle,
  NotificationType,
  MediaPermission,
} from '@mwa.js/sdk';

export interface Action {
  section: string;
  label: string;
  run(): unknown;
  ready?(): boolean;
}
export function createActions(
  app: MaxWebApp,
  read: (name: string) => string,
  subscribe: () => void,
  unsubscribe: () => void,
) {
  const required = (name: string) => {
    const value = read(name);
    if (!value.trim()) throw new Error('Заполните поле ' + name);
    return value;
  };
  const share = () => {
    const text = read('share-text');
    const link = read('share-link');
    if (!text && !link) throw new Error('Введите текст или ссылку.');
    return text ? { text, ...(link ? { link } : {}) } : { link };
  };
  const biomReady = () =>
    Boolean(
      app.BiometricManager?.isInited &&
        app.BiometricManager.isBiometricAvailable,
    );
  const permissionsReady = () => Boolean(app.PermissionsManager?.isInited);
  const nfcReady = () => Boolean(app.NfcManager?.isInited);
  return {
    'BackButton.show': {
      section: 'back',
      label: 'Показать «Назад»',
      run: () => sdk.backButton.show(),
    },
    'BackButton.hide': {
      section: 'back',
      label: 'Скрыть «Назад»',
      run: () => sdk.backButton.hide(),
    },
    'BackButton.onClick': {
      section: 'back',
      label: 'Подписаться',
      run: subscribe,
    },
    'BackButton.offClick': {
      section: 'back',
      label: 'Отписаться',
      run: unsubscribe,
    },
    getViewportSize: {
      section: 'viewport',
      label: 'Прямой getViewportSize',
      run: () => app.getViewportSize!(),
    },
    getLaunchContext: {
      section: 'viewport',
      label: 'Контекст запуска',
      run: () => app.getLaunchContext!(),
    },
    requestContact: {
      section: 'contact',
      label: 'Запросить контакт',
      run: () => sdk.requestContact(),
    },
    enableClosingConfirmation: {
      section: 'closing',
      label: 'Включить подтверждение',
      run: () => sdk.enableClosingConfirmation(),
    },
    disableClosingConfirmation: {
      section: 'closing',
      label: 'Выключить подтверждение',
      run: () => sdk.disableClosingConfirmation(),
    },
    openLink: {
      section: 'links',
      label: 'Открыть ссылку',
      run: () => sdk.openLink(new URL(required('url')).href),
    },
    openMaxLink: {
      section: 'links',
      label: 'Открыть MAX',
      run: () => sdk.openMaxLink(new URL(required('max-url')).href),
    },
    downloadFile: {
      section: 'links',
      label: 'Скачать файл',
      run: () => {
        const url = read('file-url');
        if (new URL(url).protocol !== 'https:')
          throw new Error('Для файла нужен HTTPS URL.');
        return sdk.downloadFile(url, required('file-name'));
      },
    },
    shareContent: {
      section: 'sharing',
      label: 'Поделиться',
      run: () => sdk.shareContent(share()),
    },
    shareMaxContent: {
      section: 'sharing',
      label: 'Поделиться в MAX',
      run: () =>
        sdk.shareMaxContent(
          read('share-mode') === 'message'
            ? {
                mid: required('mid'),
                chatType: read('chat-type') as 'DIALOG' | 'CHAT',
              }
            : share(),
        ),
    },
    openCodeReader: {
      section: 'qr',
      label: 'Открыть сканер',
      run: () => sdk.openCodeReader(read('file-select') === 'true'),
    },
    requestScreenMaxBrightness: {
      section: 'screen',
      label: 'Максимальная яркость',
      run: () => app.requestScreenMaxBrightness!(),
    },
    restoreScreenBrightness: {
      section: 'screen',
      label: 'Восстановить яркость',
      run: () => app.restoreScreenBrightness!(),
    },
    'ScreenCapture.enableScreenCapture': {
      section: 'screen',
      label: 'Разрешить захват экрана',
      run: () => app.ScreenCapture!.enableScreenCapture!(),
    },
    'ScreenCapture.disableScreenCapture': {
      section: 'screen',
      label: 'Запретить захват экрана',
      run: () => app.ScreenCapture!.disableScreenCapture!(),
    },
    'DeviceStorage.setItem': {
      section: 'device',
      label: 'Записать',
      run: () =>
        sdk.deviceStorage.setItem(required('device-key'), read('device-value')),
    },
    'DeviceStorage.getItem': {
      section: 'device',
      label: 'Прочитать',
      run: () => sdk.deviceStorage.getItem(required('device-key')),
    },
    'DeviceStorage.removeItem': {
      section: 'device',
      label: 'Удалить ключ',
      run: () => sdk.deviceStorage.removeItem(required('device-key')),
    },
    'DeviceStorage.clear': {
      section: 'device',
      label: 'Очистить хранилище',
      run: () => sdk.deviceStorage.clear(),
    },
    'SecureStorage.setItem': {
      section: 'secure',
      label: 'Записать',
      run: () =>
        sdk.secureStorage.setItem(required('secure-key'), read('secure-value')),
    },
    'SecureStorage.getItem': {
      section: 'secure',
      label: 'Прочитать',
      run: () => sdk.secureStorage.getItem(required('secure-key')),
    },
    'SecureStorage.removeItem': {
      section: 'secure',
      label: 'Удалить ключ',
      run: () => sdk.secureStorage.removeItem(required('secure-key')),
    },
    'SecureStorage.clear': {
      section: 'secure',
      label: 'Очистить хранилище',
      run: () => sdk.secureStorage.clear(),
    },
    'BiometricManager.init': {
      section: 'biometric',
      label: 'Инициализировать биометрию',
      run: () => app.BiometricManager!.init!(),
    },
    'BiometricManager.requestAccess': {
      section: 'biometric',
      label: 'Запросить доступ',
      ready: biomReady,
      run: () =>
        app.BiometricManager!.requestAccess!(read('reason') || undefined),
    },
    'BiometricManager.authenticate': {
      section: 'biometric',
      label: 'Аутентифицировать',
      ready: () =>
        biomReady() &&
        Boolean(
          app.BiometricManager?.isAccessGranted &&
            app.BiometricManager.isBiometricTokenSaved,
        ),
      run: () =>
        app.BiometricManager!.authenticate!(read('reason') || undefined),
    },
    'BiometricManager.updateBiometricToken': {
      section: 'biometric',
      label: 'Сохранить / удалить токен',
      ready: () =>
        biomReady() && Boolean(app.BiometricManager?.isAccessGranted),
      run: () =>
        app.BiometricManager!.updateBiometricToken!(
          read('token') || undefined,
          read('reason') || undefined,
        ),
    },
    'BiometricManager.openSettings': {
      section: 'biometric',
      label: 'Настройки биометрии',
      ready: biomReady,
      run: () => app.BiometricManager!.openSettings!(),
    },
    'PermissionsManager.init': {
      section: 'permissions',
      label: 'Инициализировать разрешения',
      run: () => app.PermissionsManager!.init!(),
    },
    'PermissionsManager.requestAccess': {
      section: 'permissions',
      label: 'Запросить разрешения',
      ready: permissionsReady,
      run: () => {
        const value = read('permissions');
        const names:
          | MediaPermission
          | readonly [MediaPermission, ...MediaPermission[]] =
          value === 'both' ? ['camera', 'mic'] : (value as MediaPermission);
        return app.PermissionsManager!.requestAccess!(
          names,
          read('permissions-reason') || undefined,
        );
      },
    },
    'PermissionsManager.openMaxSettings': {
      section: 'permissions',
      label: 'Настройки MAX',
      ready: permissionsReady,
      run: () => app.PermissionsManager!.openMaxSettings!(),
    },
    'PermissionsManager.openSystemSettings': {
      section: 'permissions',
      label: 'Настройки ОС',
      ready: permissionsReady,
      run: () => app.PermissionsManager!.openSystemSettings!(),
    },
    'NfcManager.init': {
      section: 'nfc',
      label: 'Инициализировать NFC',
      run: () => app.NfcManager!.init!(),
    },
    'NfcManager.openSystemSettings': {
      section: 'nfc',
      label: 'Настройки NFC',
      ready: nfcReady,
      run: () => app.NfcManager!.openSystemSettings!(),
    },
    'NfcManager.emulateNfcTag': {
      section: 'nfc',
      label: 'Эмуляция / остановка NFC',
      ready: nfcReady,
      run: () => app.NfcManager!.emulateNfcTag!(read('nfctag') || undefined),
    },
    'HapticFeedback.impactOccurred': {
      section: 'haptics',
      label: 'Удар',
      run: () =>
        app.HapticFeedback!.impactOccurred!(
          read('impact') as ImpactStyle,
          read('fallback') === 'true',
        ),
    },
    'HapticFeedback.notificationOccurred': {
      section: 'haptics',
      label: 'Уведомление',
      run: () =>
        app.HapticFeedback!.notificationOccurred!(
          read('notification') as NotificationType,
          read('fallback') === 'true',
        ),
    },
    'HapticFeedback.selectionChanged': {
      section: 'haptics',
      label: 'Выбор',
      run: () =>
        app.HapticFeedback!.selectionChanged!(read('fallback') === 'true'),
    },
  } satisfies Record<MaxMethod, Action>;
}
