import type {
  MaxWebApp,
  MaxPlatform,
  BiometryInfo,
  PermissionsInfo,
  MediaPermission,
} from '@mwa.js/bridge';

export function createMockWebApp(
  platform: MaxPlatform = 'android',
  version = '26.20.0',
) {
  const listeners = new Set<() => void>();
  const state = {
    visible: false,
    nfcInited: false,
    nfcEnabled: true,
    nfcAvailable: true,
    biometricInited: false,
    biometricAvailable: true,
    permissionsInited: false,
    get cameraAvailable() {
      return permissions.camera.available;
    },
    set cameraAvailable(available: boolean) {
      if (available !== permissions.camera.available)
        Object.assign(permissions.camera, permission(), { available });
    },
    get micAvailable() {
      return permissions.mic.available;
    },
    set micAvailable(available: boolean) {
      if (available !== permissions.mic.available)
        Object.assign(permissions.mic, permission(), { available });
    },
  };
  let nextOutcome: { outcome: string; errorCode: string } | undefined;
  let token: string | undefined;
  const biometric: BiometryInfo = {
    available: true,
    type: ['face'],
    accessRequested: false,
    accessGranted: false,
    tokenSaved: false,
    deviceId: 'mock-device',
  };
  const permission = () => ({
    available: true,
    systemAccessGranted: false,
    systemAccessRequested: false,
    appAccessGranted: false,
    appAccessRequested: false,
  });
  const permissions: PermissionsInfo = {
    camera: permission(),
    mic: permission(),
  };
  const fail = (code: string): never => {
    throw { error: { code } };
  };
  const takeOutcome = async () => {
    const selected = nextOutcome;
    nextOutcome = undefined;
    await new Promise((resolve) => setTimeout(resolve, 120));
    return selected;
  };
  const response = async <T>(value: T): Promise<T> => {
    const selected = await takeOutcome();
    if (selected?.outcome === 'cancel') fail('client.demo.cancelled');
    if (selected && selected.outcome !== 'success') fail(selected.errorCode);
    return value;
  };
  const interactive = async () => {
    const selected = await takeOutcome();
    if (selected?.outcome === 'error') fail(selected.errorCode);
    return selected?.outcome === 'cancel' ? 'cancelled' : 'shared';
  };
  const requireBiometric = () => {
    if (!state.biometricInited) fail('client.biometry.not_inited');
    if (!state.biometricAvailable) fail('client.biometry.not_supported');
  };
  const storage = () => {
    const data = new Map<string, string>();
    return {
      async setItem(key: string, value: string) {
        await response(undefined);
        data.set(key, value);
        return { status: 'updated' as const };
      },
      async getItem(key: string) {
        await response(undefined);
        if (!data.has(key)) fail('client.storage.not_found');
        return { key, value: data.get(key)! };
      },
      async removeItem(key: string) {
        await response(undefined);
        data.delete(key);
        return { status: 'removed' as const };
      },
      async clear() {
        await response(undefined);
        data.clear();
        return {};
      },
    };
  };
  const webApp: MaxWebApp = {
    initData: 'query_id=mock&start_param=mock',
    initDataUnsafe: {
      query_id: 'mock',
      user: { id: '1', first_name: 'Демо-пользователь' },
      start_param: 'mock',
    },
    platform,
    version,
    deviceName: 'Mock MAX',
    BackButton: {
      get isVisible() {
        return state.visible;
      },
      show() {
        state.visible = true;
      },
      hide() {
        state.visible = false;
      },
      onClick(callback) {
        listeners.add(callback);
      },
      offClick(callback) {
        listeners.delete(callback);
      },
    },
    getViewportSize: () =>
      response({
        width: String(window.innerWidth),
        height: String(window.innerHeight),
      }),
    getLaunchContext: () => response({ entryPoint: 'default' }),
    requestContact: () =>
      response({ phone: '+70000000000', authDate: '0', hash: 'mock' }),
    enableClosingConfirmation() {},
    disableClosingConfirmation() {},
    openLink() {},
    openMaxLink() {},
    async downloadFile() {
      const result = await interactive();
      return { status: result === 'shared' ? 'downloading' : 'cancelled' };
    },
    async shareContent() {
      return { status: await interactive() };
    },
    async shareMaxContent() {
      return { status: await interactive() };
    },
    openCodeReader: () => response({ value: 'https://max.ru/mock' }),
    async requestScreenMaxBrightness() {
      await response(undefined);
      return { maxBrightness: true };
    },
    async restoreScreenBrightness() {
      await response(undefined);
      return { maxBrightness: false };
    },
    ScreenCapture: {
      async enableScreenCapture() {
        await response(undefined);
        return { isScreenCaptureEnabled: true };
      },
      async disableScreenCapture() {
        await response(undefined);
        return { isScreenCaptureEnabled: false };
      },
    },
    DeviceStorage: storage(),
    SecureStorage: storage(),
    HapticFeedback: {
      impactOccurred: () => response({ status: 'impactOccured' }),
      notificationOccurred: () => response({ status: 'notificationOccured' }),
      selectionChanged: () => response({ status: 'selectionChanged' }),
    },
    BiometricManager: {
      get isInited() {
        return state.biometricInited;
      },
      get isBiometricAvailable() {
        return state.biometricAvailable;
      },
      get isAccessRequested() {
        return biometric.accessRequested;
      },
      get isAccessGranted() {
        return biometric.accessGranted;
      },
      get isBiometricTokenSaved() {
        return biometric.tokenSaved;
      },
      get biometricType() {
        return [...biometric.type];
      },
      get deviceId() {
        return biometric.deviceId;
      },
      async init() {
        await response(undefined);
        state.biometricInited = true;
        return { ...biometric, available: state.biometricAvailable };
      },
      async requestAccess() {
        requireBiometric();
        await response(undefined);
        requireBiometric();
        biometric.accessRequested = true;
        biometric.accessGranted = true;
        return { ...biometric };
      },
      async authenticate() {
        requireBiometric();
        if (!biometric.accessGranted) fail('client.biometry.permission_denied');
        if (!token) fail('client.biometry.not_found');
        return response({ status: 'authorized', token: token! });
      },
      async updateBiometricToken(value) {
        requireBiometric();
        if (!biometric.accessGranted) fail('client.biometry.permission_denied');
        await response(undefined);
        requireBiometric();
        token = value;
        biometric.tokenSaved = Boolean(token);
        return { status: token ? 'updated' : 'removed' };
      },
      async openSettings() {
        requireBiometric();
        if (biometric.accessGranted) fail('client.biometry.permission_denied');
        return response({ status: 'opened' });
      },
    },
    PermissionsManager: {
      get isInited() {
        return state.permissionsInited;
      },
      get isCameraAvailable() {
        return state.cameraAvailable;
      },
      get isCameraSystemAccessGranted() {
        return permissions.camera.systemAccessGranted;
      },
      get isCameraSystemAccessRequested() {
        return permissions.camera.systemAccessRequested;
      },
      get isCameraAppAccessGranted() {
        return permissions.camera.appAccessGranted;
      },
      get isCameraAppAccessRequested() {
        return permissions.camera.appAccessRequested;
      },
      get isMicAvailable() {
        return state.micAvailable;
      },
      get isMicSystemAccessGranted() {
        return permissions.mic.systemAccessGranted;
      },
      get isMicSystemAccessRequested() {
        return permissions.mic.systemAccessRequested;
      },
      get isMicAppAccessGranted() {
        return permissions.mic.appAccessGranted;
      },
      get isMicAppAccessRequested() {
        return permissions.mic.appAccessRequested;
      },
      async init() {
        await response(undefined);
        state.permissionsInited = true;
        return structuredClone(permissions);
      },
      async requestAccess(selected) {
        if (!state.permissionsInited) fail('client.permissions.not_inited');

        await response(undefined);
        const names: readonly MediaPermission[] =
          typeof selected === 'string' ? [selected] : selected;
        for (const name of names) {
          if (
            (name === 'camera' && !state.cameraAvailable) ||
            (name === 'mic' && !state.micAvailable)
          )
            fail('client.permissions.not_supported');
        }
        for (const name of names)
          Object.assign(permissions[name], {
            systemAccessGranted: true,
            systemAccessRequested: true,
            appAccessGranted: true,
            appAccessRequested: true,
          });
        return structuredClone(permissions);
      },
      async openMaxSettings() {
        if (!state.permissionsInited) fail('client.permissions.not_inited');
        return response({ status: 'opened' });
      },
      async openSystemSettings() {
        if (!state.permissionsInited) fail('client.permissions.not_inited');
        return response({ status: 'opened' });
      },
    },
    NfcManager: {
      get isInited() {
        return state.nfcInited;
      },
      async init() {
        await response(undefined);
        state.nfcInited = true;
        return {
          available: state.nfcAvailable,
          enabled: state.nfcEnabled,
          accessRevoked: false,
        };
      },
      async openSystemSettings() {
        if (!state.nfcInited) fail('client.nfc_open_system_settings.not_inited');
        if (!state.nfcAvailable) fail('client.nfc_open_system_settings.not_supported');
        if (state.nfcEnabled) fail('client.nfc_open_system_settings.permission_denied');
        return response({ status: 'opened' });
      },
      async emulateNfcTag(nfctag) {
        if (!state.nfcInited) fail('client.nfc.not_inited');
        if (!state.nfcAvailable) fail('client.nfc.not_supported');
        if (!state.nfcEnabled) fail('client.nfc.not_enabled');
        return response({ status: nfctag ? 'scanned' : 'stopped' });
      },
    },
  };
  return {
    webApp,
    state,
    nextResult(value: string, code: string) {
      nextOutcome = { outcome: value, errorCode: code };
    },
    pressBack() {
      for (const callback of [...listeners]) callback();
    },
  };
}
