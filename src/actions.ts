import * as sdk from '@mwa.js/sdk';
import type {
  ImpactStyle,
  MaxMethod,
  MaxWebApp,
  MediaPermission,
  NotificationType,
  PermissionInfo,
  PermissionsInfo,
} from '@mwa.js/bridge';

export class ActionResult {
  constructor(
    readonly text: string,
    readonly data?: unknown,
  ) {}
}

export interface Action {
  section: string;
  label: string;
  run(): unknown;
  ready?(): boolean;
}

function backVisibilityResult() {
  const isVisible = sdk.backButton.isVisible();
  return new ActionResult(
    isVisible ? 'Кнопка «Назад» показана.' : 'Кнопка «Назад» скрыта.',
    { isVisible },
  );
}

function closingResult() {
  const isConfirmationEnabled = sdk.closingBehavior.isConfirmationEnabled();
  return new ActionResult(
    isConfirmationEnabled
      ? 'Подтверждение закрытия включено.'
      : 'Подтверждение закрытия выключено.',
    { isConfirmationEnabled },
  );
}

function brightnessResult(data: { maxBrightness: boolean }) {
  return new ActionResult(
    data.maxBrightness
      ? 'Включена максимальная яркость.'
      : 'Яркость восстановлена.',
    data,
  );
}

function screenCaptureResult(data: { isScreenCaptureEnabled: boolean }) {
  return new ActionResult(
    data.isScreenCaptureEnabled
      ? 'Захват экрана разрешён.'
      : 'Захват экрана запрещён.',
    data,
  );
}

function permissionStatus(permission: PermissionInfo) {
  if (!permission.available) return 'недоступно';
  const system = permission.systemAccessGranted ? 'да' : 'нет';
  const app = permission.appAccessGranted ? 'да' : 'нет';
  return `система — ${system}, MAX — ${app}`;
}

function permissionsResult(data: PermissionsInfo) {
  return new ActionResult(
    `Камера: ${permissionStatus(data.camera)}; микрофон: ${permissionStatus(data.mic)}.`,
    data,
  );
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
  const storageActions = (
    section: 'device' | 'secure',
    storage: typeof sdk.deviceStorage,
  ) => ({
    setItem: {
      section,
      label: 'Записать',
      run: async () => {
        const key = required(`${section}-key`);
        const value = read(`${section}-value`);
        const result = await storage.setItem(key, value);
        return new ActionResult(`Записано: «${key}» = «${value}».`, {
          ...result,
          key,
          value,
        });
      },
    },
    getItem: {
      section,
      label: 'Прочитать',
      run: async () => {
        const key = required(`${section}-key`);
        const data = await storage.getItem(key);
        return new ActionResult(
          `Прочитано: «${data.key}» = «${data.value}».`,
          data,
        );
      },
    },
    removeItem: {
      section,
      label: 'Удалить ключ',
      run: async () => {
        const key = required(`${section}-key`);
        const result = await storage.removeItem(key);
        return new ActionResult(`Удалён ключ «${key}».`, {
          ...result,
          key,
          value: null,
        });
      },
    },
    clear: {
      section,
      label: 'Очистить хранилище',
      run: async () =>
        new ActionResult('Хранилище очищено.', await storage.clear()),
    },
  });
  const deviceStorage = storageActions('device', sdk.deviceStorage);
  const secureStorage = storageActions('secure', sdk.secureStorage);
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
      run: () => {
        sdk.backButton.show();
        return backVisibilityResult();
      },
    },
    'BackButton.hide': {
      section: 'back',
      label: 'Скрыть «Назад»',
      run: () => {
        sdk.backButton.hide();
        return backVisibilityResult();
      },
    },
    'BackButton.onClick': {
      section: 'back',
      label: 'Подписаться',
      run: () => {
        subscribe();
        return new ActionResult('Подписка на кнопку «Назад» включена.', {
          subscribed: true,
        });
      },
    },
    'BackButton.offClick': {
      section: 'back',
      label: 'Отписаться',
      run: () => {
        unsubscribe();
        return new ActionResult('Подписка на кнопку «Назад» отключена.', {
          subscribed: false,
        });
      },
    },
    getViewportSize: {
      section: 'viewport',
      label: 'Запросить размеры через Bridge',
      run: async () => {
        const data = await app.getViewportSize!();
        return new ActionResult(`${data.width} × ${data.height}`, data);
      },
    },
    getLaunchContext: {
      section: 'viewport',
      label: 'Контекст запуска',
      run: async () => {
        const data = await app.getLaunchContext!();
        return new ActionResult(
          data.entryPoint === 'tabbar'
            ? 'Запуск с панели вкладок.'
            : 'Обычный запуск.',
          data,
        );
      },
    },
    requestContact: {
      section: 'contact',
      label: 'Запросить контакт',
      run: async () => {
        const data = await sdk.requestContact();
        return new ActionResult(`Телефон: ${data.phone}`, data);
      },
    },
    enableClosingConfirmation: {
      section: 'closing',
      label: 'Включить подтверждение',
      run: () => {
        sdk.closingBehavior.enableConfirmation();
        return closingResult();
      },
    },
    disableClosingConfirmation: {
      section: 'closing',
      label: 'Выключить подтверждение',
      run: () => {
        sdk.closingBehavior.disableConfirmation();
        return closingResult();
      },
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
      run: async () => {
        const data = await sdk.qrScanner.open(read('file-select') === 'true');
        return new ActionResult(`Содержимое QR-кода: ${data.value}`, data);
      },
    },
    requestScreenMaxBrightness: {
      section: 'screen',
      label: 'Максимальная яркость',
      run: async () => brightnessResult(await app.requestScreenMaxBrightness!()),
    },
    restoreScreenBrightness: {
      section: 'screen',
      label: 'Восстановить яркость',
      run: async () => brightnessResult(await app.restoreScreenBrightness!()),
    },
    'ScreenCapture.enableScreenCapture': {
      section: 'screen',
      label: 'Разрешить захват экрана',
      run: async () =>
        screenCaptureResult(await app.ScreenCapture!.enableScreenCapture!()),
    },
    'ScreenCapture.disableScreenCapture': {
      section: 'screen',
      label: 'Запретить захват экрана',
      run: async () =>
        screenCaptureResult(await app.ScreenCapture!.disableScreenCapture!()),
    },
    'DeviceStorage.setItem': deviceStorage.setItem,
    'DeviceStorage.getItem': deviceStorage.getItem,
    'DeviceStorage.removeItem': deviceStorage.removeItem,
    'DeviceStorage.clear': deviceStorage.clear,
    'SecureStorage.setItem': secureStorage.setItem,
    'SecureStorage.getItem': secureStorage.getItem,
    'SecureStorage.removeItem': secureStorage.removeItem,
    'SecureStorage.clear': secureStorage.clear,
    'BiometricManager.init': {
      section: 'biometric',
      label: 'Инициализировать биометрию',
      run: async () => {
        const data = await app.BiometricManager!.init!();
        return new ActionResult(
          data.available ? 'Биометрия доступна.' : 'Биометрия недоступна.',
          data,
        );
      },
    },
    'BiometricManager.requestAccess': {
      section: 'biometric',
      label: 'Запросить доступ',
      ready: biomReady,
      run: async () => {
        const data = await app.BiometricManager!.requestAccess!(
          read('reason') || undefined,
        );
        return new ActionResult(
          data.accessGranted
            ? 'Доступ к биометрии предоставлен.'
            : 'Доступ к биометрии не предоставлен.',
          data,
        );
      },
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
      run: async () => {
        const data = await app.BiometricManager!.authenticate!(
          read('reason') || undefined,
        );
        return new ActionResult('Биометрическая аутентификация пройдена.', data);
      },
    },
    'BiometricManager.updateBiometricToken': {
      section: 'biometric',
      label: 'Сохранить / удалить токен',
      ready: () =>
        biomReady() && Boolean(app.BiometricManager?.isAccessGranted),
      run: async () => {
        const data = await app.BiometricManager!.updateBiometricToken!(
          read('token') || undefined,
          read('reason') || undefined,
        );
        return new ActionResult(
          data.status === 'updated'
            ? 'Биометрический токен сохранён.'
            : 'Биометрический токен удалён.',
          data,
        );
      },
    },
    'BiometricManager.openSettings': {
      section: 'biometric',
      label: 'Настройки биометрии',
      ready: biomReady,
      run: async () =>
        new ActionResult(
          'Открыты настройки биометрии.',
          await app.BiometricManager!.openSettings!(),
        ),
    },
    'PermissionsManager.init': {
      section: 'permissions',
      label: 'Инициализировать разрешения',
      run: async () => permissionsResult(await app.PermissionsManager!.init!()),
    },
    'PermissionsManager.requestAccess': {
      section: 'permissions',
      label: 'Запросить разрешения',
      ready: permissionsReady,
      run: async () => {
        const value = read('permissions');
        const names:
          | MediaPermission
          | readonly [MediaPermission, ...MediaPermission[]] =
          value === 'both' ? ['camera', 'mic'] : (value as MediaPermission);
        const data = await app.PermissionsManager!.requestAccess!(
          names,
          read('permissions-reason') || undefined,
        );
        return permissionsResult(data);
      },
    },
    'PermissionsManager.openMaxSettings': {
      section: 'permissions',
      label: 'Настройки MAX',
      ready: permissionsReady,
      run: async () =>
        new ActionResult(
          'Открыты настройки MAX.',
          await app.PermissionsManager!.openMaxSettings!(),
        ),
    },
    'PermissionsManager.openSystemSettings': {
      section: 'permissions',
      label: 'Настройки ОС',
      ready: permissionsReady,
      run: async () =>
        new ActionResult(
          'Открыты настройки ОС.',
          await app.PermissionsManager!.openSystemSettings!(),
        ),
    },
    'NfcManager.init': {
      section: 'nfc',
      label: 'Инициализировать NFC',
      run: async () => {
        const data = await app.NfcManager!.init!();
        let text = 'NFC недоступен.';
        if (data.available) {
          text = data.enabled ? 'NFC включён.' : 'NFC выключен.';
          if (data.accessRevoked) text += ' Доступ к NFC отозван.';
        }
        return new ActionResult(text, data);
      },
    },
    'NfcManager.openSystemSettings': {
      section: 'nfc',
      label: 'Настройки NFC',
      ready: nfcReady,
      run: async () =>
        new ActionResult(
          'Открыты настройки NFC.',
          await app.NfcManager!.openSystemSettings!(),
        ),
    },
    'NfcManager.emulateNfcTag': {
      section: 'nfc',
      label: 'Эмуляция / остановка NFC',
      ready: nfcReady,
      run: async () => {
        const data = await app.NfcManager!.emulateNfcTag!(
          read('nfctag') || undefined,
        );
        return new ActionResult(
          data.status === 'scanned'
            ? 'NFC-метка считана.'
            : 'Эмуляция NFC остановлена.',
          data,
        );
      },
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
