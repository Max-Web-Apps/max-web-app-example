import { test, expect } from '@playwright/test';

test('all 42 methods and static actions have adjacent status outputs', async ({
  page,
}) => {
  await page.goto('/max-web-app-example/?mock=1');
  const methods = page.locator('.method-actions button');
  await expect(methods).toHaveCount(42);
  const methodIds = await methods.evaluateAll((buttons) =>
    buttons.map((button) => button.id),
  );
  expect(new Set(methodIds).size).toBe(42);

  const staticIds = [
    'refresh',
    'back-mock',
    'cleanup',
    'connect',
    'inspect',
    'check-support',
    'apply-mock',
    'next-result',
    'clear-journal',
  ];
  const actionIds = [...methodIds, ...staticIds];
  for (const id of actionIds) {
    await expect(
      page.locator(`[id="${id}"] + output[id="${id}-result"]`),
    ).toHaveRole('status');
  }
  const resultIds = await page
    .locator('[id$="-result"]:not(button)')
    .evaluateAll((results) => results.map((result) => result.id));
  expect(resultIds.sort()).toEqual(actionIds.map((id) => `${id}-result`).sort());

  const journal = page.locator('details').filter({ has: page.locator('#result') });
  await expect(journal).toHaveJSProperty('open', false);
  await expect(journal.locator('#journal')).toBeAttached();
});

test('complete client demo covers methods, managers, profiles and cleanup', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/max-web-app-example/?mock=1');
  const button = (id: string) => page.locator(`button[id="${id}"]`);
  const click = (id: string) => button(id).click();
  const result = (id: string) => page.locator(`output[id="${id}-result"]`);
  const storageMethods = ['DeviceStorage.getItem', 'DeviceStorage.setItem'];

  for (const method of storageMethods) {
    await expect(button(method)).toBeEnabled();
    await page.locator('#method').selectOption(method);
    await click('check-support');
    await expect(result('check-support')).toHaveText(`${method}: поддерживается`);
  }
  await click('getLaunchContext');
  await expect(result('getLaunchContext')).toHaveText('Обычный запуск.');

  const deviceKey = 'ключ + & = %';
  const deviceValue = 'Тест + & = %';
  const written = result('DeviceStorage.setItem');
  const read = result('DeviceStorage.getItem');
  await page.locator('#device-key').fill(deviceKey);
  await page.locator('#device-value').fill(deviceValue);
  await click('DeviceStorage.setItem');
  await expect(written).toContainText(deviceKey);
  await expect(written).toContainText(deviceValue);
  const writtenText = await written.innerText();
  await click('DeviceStorage.getItem');
  await expect(read).toContainText(deviceKey);
  await expect(read).toContainText(deviceValue);
  const readText = await read.innerText();
  await click('DeviceStorage.removeItem');
  await expect(result('DeviceStorage.removeItem')).toHaveText(/удал/i);
  await expect(written).toHaveText(writtenText);
  await expect(read).toHaveText(readText);

  const secureKey = 'секрет + & = %';
  const secureValue = 'Защищено + & = %';
  await page.locator('#secure-key').fill(secureKey);
  await page.locator('#secure-value').fill(secureValue);
  await click('SecureStorage.setItem');
  await expect(result('SecureStorage.setItem')).toContainText(secureKey);
  await expect(result('SecureStorage.setItem')).toContainText(secureValue);
  await click('SecureStorage.getItem');
  await expect(result('SecureStorage.getItem')).toContainText(secureKey);
  await expect(result('SecureStorage.getItem')).toContainText(secureValue);

  await click('BiometricManager.init');
  await expect(result('BiometricManager.init')).toHaveText('Биометрия доступна.');
  await click('BiometricManager.requestAccess');
  await expect(result('BiometricManager.requestAccess')).toHaveText(
    'Доступ к биометрии предоставлен.',
  );
  await click('BiometricManager.updateBiometricToken');
  await expect(result('BiometricManager.updateBiometricToken')).toHaveText(
    'Биометрический токен сохранён.',
  );
  await click('BiometricManager.authenticate');
  await expect(result('BiometricManager.authenticate')).toHaveText(
    'Биометрическая аутентификация пройдена.',
  );

  await click('PermissionsManager.init');
  await expect(result('PermissionsManager.init')).toHaveText(
    'Камера: система — нет, MAX — нет; микрофон: система — нет, MAX — нет.',
  );
  await page.locator('#permissions').selectOption('both');
  await click('PermissionsManager.requestAccess');
  await expect(result('PermissionsManager.requestAccess')).toHaveText(
    'Камера: система — да, MAX — да; микрофон: система — да, MAX — да.',
  );

  await click('NfcManager.init');
  await expect(result('NfcManager.init')).toHaveText(/включ[её]н/i);
  await click('NfcManager.emulateNfcTag');
  await expect(result('NfcManager.emulateNfcTag')).toHaveText(/считан|сканир/i);
  await page.locator('#nfc-available').uncheck();
  await click('NfcManager.init');
  await expect(result('NfcManager.init')).toHaveText(/недоступ/i);

  await page.locator('#outcome').selectOption('cancel');
  await click('next-result');
  await click('shareContent');
  await expect(result('shareContent')).toHaveText(/отмен/i);
  await page.locator('#outcome').selectOption('error');
  await click('next-result');
  await click('requestContact');
  await expect(result('requestContact')).toContainText('client.demo.refused');

  await page.locator('#mock-platform').selectOption('web');
  await click('apply-mock');
  await expect(button('NfcManager.init')).toBeDisabled();
  for (const method of storageMethods) {
    await expect(button(method)).toBeDisabled();
    await page.locator('#method').selectOption(method);
    await click('check-support');
    await expect(result('check-support')).toHaveText(`${method}: не поддерживается`);
  }
  await page.locator('#mock-platform').selectOption('android');
  await page.locator('#mock-version').fill('26.19.1');
  await click('apply-mock');
  await expect(button('getLaunchContext')).toBeDisabled();

  await click('cleanup');
  await expect(page.locator('#state')).toContainText('"initialized": false');
  await click('connect');
  await expect(page.locator('#connection')).toHaveText('Режим имитации MAX');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    requests.some(
      (url) => url.includes('/api/validate') || url.includes('max-web-app.js'),
    ),
  ).toBe(false);
});
