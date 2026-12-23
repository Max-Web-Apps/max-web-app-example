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
  await expect(connection.locator('#state')).toContainText('"isMWA": false');
  await expect(connection.locator('#state')).toContainText('"mock": true');
  await page.locator('#inspect').click();
  await expect(journal.locator('#journal')).toContainText('"isMWA": false');
  await expect(journal.locator('#journal')).toContainText('"mock": true');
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
  const secure = result('secure');
  await expect(secure).toHaveText(`Записано: «${secureKey}» =`);
  await expect(page.locator('#journal')).toContainText('SecureStorage.setItem');
  await expect(page.locator('#journal')).toContainText('DeviceStorage.setItem');
  await expect(page.locator('#journal')).not.toContainText(secureValue);
  const reveal = secure.locator('.spoiler');
  await reveal.press('Enter');
  await expect(secure).toContainText(secureValue);
  await click('SecureStorage.getItem');
  await expect(secure).toHaveText(`Прочитано: «${secureKey}» =`);
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  await reveal.click();
  await expect(secure).toContainText(secureValue);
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
  await expect(result('biometric')).toContainText('Биометрическая аутентификация пройдена.');
  await expect(result('biometric').locator('.spoiler')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#biometric-available').uncheck();
  await expect(button('BiometricManager.requestAccess')).toBeDisabled();
  await expect(button('BiometricManager.authenticate')).toBeDisabled();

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

  for (const platform of ['ios', 'desktop']) {
    await page.locator('#mock-platform').selectOption(platform);
    await click('apply-mock');
    await expect(button('PermissionsManager.init')).toBeDisabled();
  }
  await page.locator('#mock-platform').selectOption('web');
  await click('apply-mock');
  await expect(button('PermissionsManager.init')).toBeEnabled();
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

test('secret values stay out of HTML until revealed, and are hidden on page exit and removed on cleanup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/max-web-app-example/?mock=1');
  const token = 'sample-private-<b>token</b>';
  const click = (id: string) => page.locator(`[id="${id}"]`).click();
  await page.locator('#token').fill(token);
  for (const method of ['init', 'requestAccess', 'updateBiometricToken', 'authenticate']) {
    await click(`BiometricManager.${method}`);
  }
  const biometric = page.locator('#biometric .spoiler');
  await expect(biometric).toBeVisible();
  await expect(biometric).toHaveCSS('animation-name', 'none');
  await click('requestContact');
  const phone = page.locator('#contact .spoiler');
  await expect(phone).toBeVisible();
  await click('inspect');
  await page.locator('#journal-section summary').click();
  const history = page.locator('#journal');
  for (const secret of [token, '+70000000000', 'query_id=mock']) {
    expect(await page.content()).not.toContain(secret);
  }
  await biometric.click();
  await expect(biometric).toHaveText(token);
  await expect(biometric.locator('b')).toHaveCount(0);
  await expect(history).not.toContainText(token);
  const logged = history.getByTitle('Показать или скрыть: token');
  await logged.press('Space');
  await expect(logged).toHaveText(token);
  await phone.click();
  await expect(phone).toHaveText('+70000000000');
  await phone.click();
  await expect(phone).toBeEmpty();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(page.locator('.spoiler[aria-expanded=true]')).toHaveCount(0);
  await expect(history).not.toContainText(token);
  await click('cleanup');
  await expect(page.locator('.spoiler')).toHaveCount(0);
  await expect(history).not.toContainText('BiometricManager.authenticate');
  await expect(history).not.toContainText('requestContact');
  await expect(history).toContainText('BiometricManager.init');
});
