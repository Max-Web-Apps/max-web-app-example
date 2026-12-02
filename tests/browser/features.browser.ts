import { test, expect } from '@playwright/test';

test('all categories have one result card below the controls', async ({
  page,
}) => {
  await page.goto('/max-web-app-example/?mock=1');
  const methods = page.locator('.method-actions button');
  await expect(methods).toHaveCount(42);
  const methodIds = await methods.evaluateAll((buttons) =>
    buttons.map((button) => button.id),
  );
  expect(new Set(methodIds).size).toBe(42);

  const categories = [
    'connection-section', 'mock-panel', 'back', 'viewport-section', 'closing',
    'links', 'contact', 'qr', 'sharing', 'device', 'secure', 'biometric',
    'permissions-section', 'haptics', 'nfc', 'screen', 'journal-section',
  ];
  await expect(page.locator('.result-card')).toHaveCount(categories.length);
  for (const id of categories) {
    const card = page.locator(`#${id} > .result-card:last-child`);
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('heading', { name: 'Результат', level: 3 })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Очистить', exact: true })).toBeVisible();
    await expect(card.locator('output')).toHaveRole('status');
  }

  const journal = page.locator('#journal-section details');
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
  const result = (section: string) => page.locator(`#${section} .result-text`);
  const storageMethods = ['DeviceStorage.getItem', 'DeviceStorage.setItem'];

  for (const method of storageMethods) {
    await expect(button(method)).toBeEnabled();
    await page.locator('#method').selectOption(method);
    await click('check-support');
    await expect(result('connection-section')).toHaveText(`${method}: поддерживается`);
  }
  await click('getLaunchContext');
  await expect(result('viewport-section')).toHaveText('Обычный запуск.');

  const deviceKey = 'ключ + & = %';
  const deviceValue = 'Тест + & = %';
  const device = result('device');
  await page.locator('#device-key').fill(deviceKey);
  await page.locator('#device-value').fill(deviceValue);
  await click('DeviceStorage.setItem');
  await expect(device).toHaveText(`Записано: «${deviceKey}» = «${deviceValue}».`);
  await click('DeviceStorage.getItem');
  await expect(device).toHaveText(`Прочитано: «${deviceKey}» = «${deviceValue}».`);
  await click('DeviceStorage.removeItem');
  await expect(device).toHaveText(`Удалён ключ «${deviceKey}».`);

  const secureKey = 'секрет + & = %';
  const secureValue = 'Защищено + & = %';
  await page.locator('#secure-key').fill(secureKey);
  await page.locator('#secure-value').fill(secureValue);
  await click('SecureStorage.setItem');
  await expect(result('secure')).toHaveText(`Записано: «${secureKey}» = «${secureValue}».`);
  await click('SecureStorage.getItem');
  await expect(result('secure')).toHaveText(`Прочитано: «${secureKey}» = «${secureValue}».`);
  await expect(device).toHaveText(`Удалён ключ «${deviceKey}».`);
  await page.locator('#device .clear-result').click();
  await expect(device).toHaveText('Пока нет результатов');
  await expect(result('secure')).toContainText(secureValue);
  await expect(page.locator('#journal')).toContainText(deviceKey);

  await page.locator('#journal-section summary').click();
  await click('clear-journal');
  await expect(page.locator('#journal')).toBeEmpty();
  await expect(result('journal-section')).toHaveText('Журнал очищен');
  await expect(result('secure')).toContainText(secureValue);

  await click('BiometricManager.init');
  await expect(result('biometric')).toHaveText('Биометрия доступна.');
  await click('BiometricManager.requestAccess');
  await expect(result('biometric')).toHaveText(
    'Доступ к биометрии предоставлен.',
  );
  await click('BiometricManager.updateBiometricToken');
  await expect(result('biometric')).toHaveText(
    'Биометрический токен сохранён.',
  );
  await click('BiometricManager.authenticate');
  await expect(result('biometric')).toHaveText(
    'Биометрическая аутентификация пройдена.',
  );

  await click('PermissionsManager.init');
  await expect(result('permissions-section')).toHaveText(
    'Камера: система — нет, MAX — нет; микрофон: система — нет, MAX — нет.',
  );
  await page.locator('#permissions').selectOption('both');
  await click('PermissionsManager.requestAccess');
  await expect(result('permissions-section')).toHaveText(
    'Камера: система — да, MAX — да; микрофон: система — да, MAX — да.',
  );

  await click('NfcManager.init');
  await expect(result('nfc')).toHaveText(/включ[её]н/i);
  await click('NfcManager.emulateNfcTag');
  await expect(result('nfc')).toHaveText(/считан|сканир/i);
  await page.locator('#nfc-available').uncheck();
  await click('NfcManager.init');
  await expect(result('nfc')).toHaveText(/недоступ/i);

  await page.locator('#outcome').selectOption('cancel');
  await click('next-result');
  await click('shareContent');
  await expect(result('sharing')).toHaveText(/отмен/i);
  await page.locator('#outcome').selectOption('error');
  await click('next-result');
  await click('requestContact');
  await expect(result('contact')).toContainText('client.demo.refused');

  await page.locator('#mock-platform').selectOption('web');
  await click('apply-mock');
  await expect(button('NfcManager.init')).toBeDisabled();
  for (const method of storageMethods) {
    await expect(button(method)).toBeDisabled();
    await page.locator('#method').selectOption(method);
    await click('check-support');
    await expect(result('connection-section')).toHaveText(`${method}: не поддерживается`);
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
