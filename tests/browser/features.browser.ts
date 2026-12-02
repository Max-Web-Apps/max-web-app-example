import { test, expect } from '@playwright/test';

test('all interactive categories except the journal have one result card', async ({
  page,
}) => {
  await page.goto('/max-web-app-example/?mock=1');
  const methods = page.locator('.method-actions button[id]');
  await expect(methods).toHaveCount(42);
  const methodIds = await methods.evaluateAll((buttons) =>
    buttons.map((button) => button.id),
  );
  expect(new Set(methodIds).size).toBe(42);

  const categories = [
    'connection-section', 'mock-panel', 'back', 'viewport-section', 'closing',
    'links', 'contact', 'qr', 'sharing', 'device', 'secure', 'biometric',
    'permissions-section', 'haptics', 'nfc', 'screen',
  ];
  await expect(page.locator('.result-card')).toHaveCount(categories.length);
  for (const id of categories) {
    const card = page.locator(`#${id} > .result-card:last-child`);
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('heading', { name: 'Вывод', level: 3 })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Очистить', exact: true })).toBeVisible();
    await expect(card.locator('output')).toHaveRole('status');
  }

  const journal = page.locator('#journal-section details');
  await expect(page.locator('#journal-section').getByRole('heading', { name: 'Журнал', exact: true })).toBeVisible();
  await expect(page.locator('#journal-section .result-card')).toHaveCount(0);
  const connection = page.locator('#connection-section');
  await expect(connection.locator(':scope > details > summary')).toHaveText([
    'Состояние SDK и менеджеров', 'Параметры запуска',
  ]);
  await expect(connection.locator('details + label select')).toHaveId('method');
  await expect(journal).toHaveJSProperty('open', false);
  await expect(journal.locator('#journal')).toBeAttached();
});

test('mobile method labels fit inside full-width buttons', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/max-web-app-example/?mock=1');
  const methods = page.locator('.method-actions button[id]');
  await expect(methods).toHaveCount(42);

  for (const [width, fontSize] of [[320, 16], [390, 16], [430, 16], [390, 20]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(size => { document.documentElement.style.fontSize = `${size}px`; }, fontSize);
    const layout = await methods.evaluateAll(buttons => {
      const failures = [];
      for (const button of buttons) {
        const bounds = button.getBoundingClientRect();
        const group = button.closest('.method-actions')!.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(button);
        const fits = Array.from(text.getClientRects()).every(line =>
          line.left >= bounds.left - 1 && line.right <= bounds.right + 1,
        );
        if (!fits || Math.abs(bounds.width - group.width) > 1) failures.push(button.id);
      }
      return { failures, pageWidth: document.documentElement.scrollWidth };
    });
    expect(layout.failures, `${width}px, шрифт ${fontSize}px`).toEqual([]);
    expect(layout.pageWidth).toBeLessThanOrEqual(width);
  }
});

test('the last action offers a keyboard jump to its card without changing the URL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 620 });
  await page.goto('/max-web-app-example/?mock=1');
  const category = page.locator('#device');
  const clear = category.getByRole('button', { name: 'Очистить', exact: true });
  const write = category.getByRole('button', { name: 'Записать', exact: true });
  const read = category.getByRole('button', { name: 'Прочитать', exact: true });
  const result = category.locator('.result-text');
  const jump = category.getByRole('button', { name: 'К выводу ↓' });
  const heading = category.getByRole('heading', { name: 'Вывод', level: 3 });
  await expect(clear).toBeDisabled();
  await write.click();
  await expect(result).toHaveText(/Записано/);
  await expect(category.locator('[id="DeviceStorage.setItem"] + .result-jump')).toBeVisible();
  await read.click();
  await expect(result).toHaveText(/Прочитано/);
  await expect(category.locator('[id="DeviceStorage.getItem"] + .result-jump')).toBeVisible();
  await read.focus();
  await page.keyboard.press('Tab');
  await expect(jump).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(page).toHaveURL(/\/max-web-app-example\/\?mock=1$/);
  await page.keyboard.press('Tab');
  await expect(clear).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(clear).toBeFocused();
  await expect(clear).toBeDisabled();
  await expect(jump).toHaveCount(0);
  await expect(result).toHaveText('Пусто');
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
  await expect(device).toHaveText('Пусто');
  await expect(result('secure')).toContainText(secureValue);
  await expect(page.locator('#journal')).toContainText(deviceKey);

  await page.locator('#journal-section summary').click();
  await click('clear-journal');
  await expect(page.locator('#journal')).toBeEmpty();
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
  await expect(page.locator('#permissions-section output')).toHaveText(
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
