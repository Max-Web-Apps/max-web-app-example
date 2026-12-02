import { describe, expect, it } from 'vitest';
import { createMockWebApp } from './mock.js';

describe('playground client mock', () => {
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
