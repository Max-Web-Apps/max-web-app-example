import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionResult, createActions } from './actions.js';
import { createMockWebApp } from './mock.js';

const storage = vi.hoisted(() => ({
  deviceStorage: { clear: vi.fn(async () => ({})) },
  secureStorage: { clear: vi.fn(async () => ({})) },
}));
vi.mock('@mwa.js/sdk', () => storage);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('playground client mock', () => {
  it('does not grant biometric access when availability changes during the prompt', async () => {
    const { state, webApp } = createMockWebApp();
    const manager = webApp.BiometricManager!;
    await manager.init!();
    const pending = manager.requestAccess!();
    state.biometricAvailable = false;
    await expect(pending).rejects.toMatchObject({ error: { code: 'client.biometry.not_supported' } });
    expect(manager.isAccessGranted).toBe(false);
  });
  it('synchronizes availability and permission snapshots after toggles', async () => {
    const mock = createMockWebApp();
    const manager = mock.webApp.PermissionsManager!;
    await manager.init!();
    await manager.requestAccess!(['camera', 'mic']);
    mock.state.cameraAvailable = false;
    mock.state.micAvailable = false;
    const unavailable = await manager.init!();
    for (const name of ['camera', 'mic'] as const) {
      expect(unavailable[name]).toEqual({
        available: false,
        systemAccessGranted: false,
        systemAccessRequested: false,
        appAccessGranted: false,
        appAccessRequested: false,
      });
    }
    expect(manager.isCameraAppAccessGranted).toBe(false);
    expect(manager.isMicSystemAccessGranted).toBe(false);
    mock.state.cameraAvailable = true;
    const mixed = await manager.requestAccess!('camera');
    expect(mixed.camera).toMatchObject({ available: true, appAccessGranted: true });
    expect(mixed.mic).toMatchObject({ available: false, appAccessGranted: false });
    mock.state.micAvailable = true;
    const enabled = await manager.requestAccess!('mic');
    expect(enabled.mic).toMatchObject({ available: true, appAccessGranted: true });
  });
  it('matches NFC settings availability and enabled errors', async () => {
    const mock = createMockWebApp();
    const manager = mock.webApp.NfcManager!;
    await expect(manager.openSystemSettings!()).rejects.toMatchObject({
      error: { code: 'client.nfc_open_system_settings.not_inited' },
    });
    await manager.init!();
    await expect(manager.openSystemSettings!()).rejects.toMatchObject({
      error: { code: 'client.nfc_open_system_settings.permission_denied' },
    });
    mock.state.nfcAvailable = false;
    await expect(manager.openSystemSettings!()).rejects.toMatchObject({
      error: { code: 'client.nfc_open_system_settings.not_supported' },
    });
    mock.state.nfcAvailable = true;
    mock.state.nfcEnabled = false;
    await expect(manager.openSystemSettings!()).resolves.toEqual({ status: 'opened' });
  });
  it.each([
    ['DeviceStorage.clear', 'DeviceStorage', storage.deviceStorage],
    ['SecureStorage.clear', 'SecureStorage', storage.secureStorage],
  ] as const)('confirms %s only in real mode', async (action, name, target) => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('window', { confirm });
    const app = createMockWebApp().webApp;
    const actions = (mockMode: boolean) =>
      createActions(app, {}, () => '', () => {}, () => {}, mockMode);
    await expect(actions(false)[action].run()).resolves.toEqual({ status: 'cancelled' });
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${name}.*все ключи`)));
    expect(target.clear).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    expect(await actions(false)[action].run()).toBeInstanceOf(ActionResult);
    expect(target.clear).toHaveBeenCalledTimes(1);
    confirm.mockClear();
    expect(await actions(true)[action].run()).toBeInstanceOf(ActionResult);
    expect(confirm).not.toHaveBeenCalled();
    expect(target.clear).toHaveBeenCalledTimes(2);
  });
  it('keeps storage isolated and supports removal and clear', async () => {
    const { webApp } = createMockWebApp();
    await webApp.DeviceStorage!.setItem!('key', 'value + & =');
    await expect(webApp.DeviceStorage!.getItem!('key')).resolves.toEqual({
      key: 'key',
      value: 'value + & =',
    });
    await expect(webApp.SecureStorage!.getItem!('key')).rejects.toMatchObject({
      error: { code: 'client.storage.not_found' },
    });
    await webApp.DeviceStorage!.removeItem!('key');
    await expect(webApp.DeviceStorage!.getItem!('key')).rejects.toBeDefined();
    await webApp.DeviceStorage!.setItem!('key', 'again');
    await webApp.DeviceStorage!.clear!();
    await expect(webApp.DeviceStorage!.getItem!('key')).rejects.toBeDefined();
  });
  it('uses one-shot errors and cancellation without mutating storage on failure', async () => {
    const mock = createMockWebApp();
    const storage = mock.webApp.DeviceStorage!;
    mock.nextResult('error', 'client.fixture.refused');
    const write = expect(storage.setItem!('key', 'value')).rejects.toMatchObject({
      error: { code: 'client.fixture.refused' },
    });
    mock.nextResult('error', 'client.fixture.share_refused');
    const share = expect(
      mock.webApp.shareContent!({ text: 'hello' }),
    ).rejects.toMatchObject({ error: { code: 'client.fixture.share_refused' } });
    mock.nextResult('cancel', 'client.fixture.ignored');
    const cancel = expect(storage.setItem!('key', 'value')).rejects.toMatchObject({
      error: { code: 'client.demo.cancelled' },
    });
    await Promise.all([write, share, cancel]);
    await expect(storage.getItem!('key')).rejects.toMatchObject({
      error: { code: 'client.storage.not_found' },
    });
    mock.nextResult('cancel', 'client.fixture.refused');
    await expect(mock.webApp.shareContent!({ text: 'hello' })).resolves.toEqual(
      { status: 'cancelled' },
    );
    await expect(mock.webApp.shareContent!({ text: 'hello' })).resolves.toEqual(
      { status: 'shared' },
    );
  });
  it('maintains biometric lifecycle and token deletion', async () => {
    const manager = createMockWebApp().webApp.BiometricManager!;
    await expect(manager.authenticate!()).rejects.toBeDefined();
    await manager.init!();
    await manager.requestAccess!();
    await manager.updateBiometricToken!('fixture-token');
    await expect(manager.authenticate!()).resolves.toEqual({
      status: 'authorized',
      token: 'fixture-token',
    });
    await manager.updateBiometricToken!();
    expect(manager.isBiometricTokenSaved).toBe(false);
    await expect(manager.authenticate!()).rejects.toBeDefined();
  });
  it('deduplicates listeners and supports explicit unsubscription', () => {
    const mock = createMockWebApp();
    let clicks = 0;
    const listener = () => clicks++;
    mock.webApp.BackButton!.onClick!(listener);
    mock.webApp.BackButton!.onClick!(listener);
    mock.pressBack();
    expect(clicks).toBe(1);
    mock.webApp.BackButton!.offClick!(listener);
    mock.pressBack();
    expect(clicks).toBe(1);
  });
});
