import { createHmac } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

const firstName = 'Проверка + & = %';

function signedData() {
  const entries: [string, string][] = [
    ['auth_date', String(Math.floor(Date.now() / 1000))],
    ['chat', '{"id":-9223372036854775808,"type":"CHAT"}'],
    ['query_id', 'fixture-query'],
    ['user', `{"id":9223372036854775807,"first_name":${JSON.stringify(firstName)},"username":null}`],
  ];
  const check = entries.map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update('fixture-token').digest();
  entries.push(['hash', createHmac('sha256', secret).update(check).digest('hex')]);
  return entries
    .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value))
    .join('&');
}

interface StorageRead {
  key: string;
  requestId: string;
}

type WebViewWindow = Window & {
  WebApp?: { sendEvent(name: string, json: string): void };
  WebViewHandler?: { postEvent(name: string, json: string): void };
  storageReads: StorageRead[];
  storageWrites: StorageRead[];
  permissionReads: string[];
  accessRequests: { requestId: string; permissions: object[]; reason: string }[];
  clears: string[];
};

function installWebView(page: Page) {
  return page.addInitScript(() => {
    const host = window as unknown as WebViewWindow;
    host.storageReads = [];
    host.storageWrites = [];
    host.permissionReads = [];
    host.accessRequests = [];
    host.clears = [];
    host.WebViewHandler = {
      postEvent(name, json) {
        if (name === 'WebAppGetViewportSize') {
          const { requestId } = JSON.parse(json) as { requestId: string };
          host.WebApp!.sendEvent('WebAppResult', JSON.stringify({
            requestId,
            width: '390',
            height: '844',
          }));
        } else if (name === 'WebAppDeviceStorageGetKey') {
          host.storageReads.push(JSON.parse(json) as StorageRead);
        } else if (name === 'WebAppDeviceStorageSaveKey') {
          host.storageWrites.push(JSON.parse(json) as StorageRead);
        } else if (name === 'WebAppPermissionsGetInfo') {
          host.permissionReads.push((JSON.parse(json) as { requestId: string }).requestId);
        } else if (name === 'WebAppPermissionsRequestAccess') {
          host.accessRequests.push(JSON.parse(json));
        } else if (name === 'WebAppDeviceStorageClear' || name === 'WebAppSecureStorageClear') {
          host.clears.push(name);
          host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId: JSON.parse(json).requestId }));
        }
      },
    };
  });
}

function launchHash(platform: 'android' | 'web', raw: string) {
  return '#' + new URLSearchParams({
    WebAppData: raw,
    WebAppPlatform: platform,
    WebAppVersion: '26.20.0',
  });
}

test('mock lifecycle and ordinary browser', async ({ page }) => {
  const vendor: string[] = [];
  page.on('request', request => { if (request.url().includes('max-web-app.js')) vendor.push(request.url()); });
  await page.goto('/max-web-app-example/?mock=1');
  await expect(page.locator('#connection')).toHaveText('Режим имитации MAX');
  await page.getByRole('button', { name: 'Показать «Назад»', exact: true }).click();
  const backResult = page.locator('#back .result-text');
  await expect(backResult).toHaveText('Кнопка «Назад» показана.');
  await page.locator('#back-mock').click();
  await expect(backResult).toHaveText('Получено нажатие «Назад». Всего: 1.');
  await page.goto('/max-web-app-example/');
  await expect(page.locator('#connection')).toContainText('?mock=1');
  await expect(page.locator('#state')).toContainText('"isMWA": false');
  await expect(page.locator('#state')).toContainText('"mock": false');
  const mockLink = page.locator('#mock-link a');
  await expect(mockLink).toBeVisible();
  await expect(mockLink).toHaveAttribute('href', '?mock=1');
  expect(vendor).toEqual([]);
});

test('own native transport and raw launch data', async ({ page }) => {
  const vendor: string[] = [];
  page.on('request', request => { if (request.url().includes('max-web-app.js')) vendor.push(request.url()); });
  await installWebView(page);
  const raw = signedData();
  await page.goto('/max-web-app-example/' + launchHash('android', raw));
  await expect(page.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(page.locator('#state')).toContainText('"isMWA": true');
  await expect(page.locator('#state')).toContainText('"mock": false');
  const viewport = page.locator('#viewport-section .result-text');
  await expect(viewport).toHaveText('390 × 844');
  await page.locator('#refresh').click();
  await expect(viewport).toHaveText('390 × 844');
  await page.locator('#getViewportSize').click();
  await expect(viewport).toHaveText('390 × 844');
  await expect(page.locator('#viewport-section output')).toHaveText('390 × 844');
  await expect(page.locator('#user')).toHaveText(firstName);
  const launch = page.locator('#launch');
  await expect(launch).not.toContainText(raw);
  await expect(launch).not.toContainText('fixture-query');
  await page.getByText('Параметры запуска', { exact: true }).click();
  await expect(launch).toContainText('"id": "9223372036854775807"');
  await expect(launch).toContainText('"id": "-9223372036854775808"');
  const reveal = launch.getByTitle('Показать или скрыть: initData');
  await reveal.click();
  await expect(reveal).toHaveText(raw);
  await reveal.click();
  await expect(launch).not.toContainText(raw);
  const url = page.url();
  await page.locator('nav a[href="#back"]').click();
  await expect(page.locator('#back')).toBeInViewport();
  expect(page.url()).toBe(url);
  await page.reload();
  await expect(page.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(page.locator('#user')).toHaveText(firstName);
  await expect(page.locator('#validate')).toHaveCount(0);
  expect(vendor).toEqual([]);
});

test('a queued permission request uses the selection and reason from the click', async ({ page }) => {
  await installWebView(page);
  await page.goto('/max-web-app-example/' + launchHash('android', signedData()));
  const answer = () => page.evaluate(() => {
    const host = window as unknown as WebViewWindow;
    const info = {
      available: true, systemAccessGranted: false, systemAccessRequested: false,
      appAccessGranted: false, appAccessRequested: false,
    };
    const requestId = host.accessRequests[0]?.requestId ?? host.permissionReads.at(-1);
    host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId, camera: info, mic: info }));
  });
  const init = page.locator('[id="PermissionsManager.init"]');
  await init.click();
  await answer();
  await init.click();
  await page.locator('#permissions').selectOption('camera');
  await page.locator('#permissions-reason').fill('Для сканера');
  await page.locator('[id="PermissionsManager.requestAccess"]').click();
  await page.locator('#permissions').selectOption('mic');
  await page.locator('#permissions-reason').fill('Для записи');
  await answer();
  await expect.poll(() => page.evaluate(() => (window as unknown as WebViewWindow).accessRequests))
    .toMatchObject([{ permissions: [{ camera: true }], reason: 'Для сканера' }]);
  await answer();
});

test('real-mode storage clears require confirmation before sending to MAX', async ({ page }) => {
  await installWebView(page);
  await page.goto('/max-web-app-example/' + launchHash('android', signedData()));
  const commands = () => page.evaluate(() => (window as unknown as WebViewWindow).clears);
  for (const storage of ['DeviceStorage', 'SecureStorage']) {
    const button = page.locator(`[id="${storage}.clear"]`);
    const before = await commands();
    page.once('dialog', dialog => dialog.dismiss());
    await button.click();
    expect(await commands()).toEqual(before);
    page.once('dialog', dialog => dialog.accept());
    await button.click();
    expect(await commands()).toEqual([...before, `WebApp${storage}Clear`]);
  }
});

test('reconnect discards a pending WebView result without unblocking a new request', async ({
  page,
}) => {
  await installWebView(page);
  await page.goto('/max-web-app-example/' + launchHash('android', signedData()));
  await expect(page.locator('#viewport-section .result-text')).toHaveText('390 × 844');
  const read = page.locator('[id="DeviceStorage.getItem"]');
  const result = page.locator('#device .result-text');
  const key = page.locator('#device-key');
  const busy = /выполня/i;
  const oldKey = 'Старый ключ';
  const newKey = 'Новый ключ';
  const oldValue = 'Запоздалый ответ';
  const newValue = 'Актуальный ответ + & = %';
  const requestedKeys = () => page.evaluate(() =>
    (window as unknown as WebViewWindow).storageReads.map(({ key }) => key),
  );
  const reply = (index: number, value: string) => page.evaluate(
    ({ index, value }) => {
      const host = window as unknown as WebViewWindow;
      const { requestId, key } = host.storageReads[index]!;
      host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId, key, value }));
    },
    { index, value },
  );

  await key.fill(oldKey);
  await read.click();
  await expect.poll(requestedKeys).toEqual([oldKey]);
  await expect(read).toBeDisabled();
  await expect(result).toHaveText(busy);
  await expect(page.locator('[id="DeviceStorage.setItem"]')).toBeEnabled();

  await page.locator('#connect').click();
  await expect(page.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(read).toBeEnabled();
  await expect(result).toHaveText('Пусто');

  await key.fill(newKey);
  await read.click();
  await expect.poll(requestedKeys).toEqual([oldKey, newKey]);
  await reply(0, oldValue);
  await expect(read).toBeDisabled();
  await expect(result).toHaveText(busy);
  await expect(page.locator('#journal')).not.toContainText(oldValue);

  await reply(1, newValue);
  await expect(result).toContainText(newKey);
  await expect(result).toContainText(newValue);
  await expect(read).toBeEnabled();
  await expect(result).not.toContainText(oldValue);
});

test('a late reply cannot replace a newer action or restore a cleared card', async ({ page }) => {
  await installWebView(page);
  await page.goto('/max-web-app-example/' + launchHash('android', signedData()));
  const read = page.locator('[id="DeviceStorage.getItem"]');
  const write = page.locator('[id="DeviceStorage.setItem"]');
  const card = page.locator('#device .result-card');
  const result = card.locator('.result-text');
  const journal = page.locator('#journal');
  const replyToRead = (index: number, value: string) => page.evaluate(({ index, value }) => {
    const host = window as unknown as WebViewWindow;
    const { requestId, key } = host.storageReads[index]!;
    host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId, key, value }));
  }, { index, value });

  await read.click();
  await expect(read).toBeDisabled();
  await expect(card.locator('output')).toHaveText('Выполняется…');
  await write.click();
  await expect(write).toBeDisabled();
  await expect(result).toHaveText('Выполняется…');
  await page.evaluate(() => {
    const host = window as unknown as WebViewWindow;
    const { requestId } = host.storageWrites[0]!;
    host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId, status: 'updated' }));
  });
  await expect(result).toHaveText('Записано: «demo:key» = «Демо».');
  await replyToRead(0, 'Позднее чтение');
  await expect(journal).toContainText('Позднее чтение');
  await expect(card.locator('output')).toHaveText('Записано: «demo:key» = «Демо».');

  await read.click();
  await expect(result).toHaveText('Выполняется…');
  await card.getByRole('button', { name: 'Очистить', exact: true }).click();
  await expect(result).toHaveText('Пусто');
  await expect(read).toBeDisabled();
  await replyToRead(1, 'Ответ после очистки');
  await expect(journal).toContainText('Ответ после очистки');
  await expect(read).toBeEnabled();
  await expect(result).toHaveText('Пусто');
});

test('a late manager reply cannot initialize the reconnected session', async ({ page }) => {
  await installWebView(page);
  await page.goto('/max-web-app-example/' + launchHash('android', signedData()));
  await expect(page.locator('#viewport-section .result-text')).toHaveText('390 × 844');
  const init = page.locator('[id="PermissionsManager.init"]');
  const result = page.locator('#permissions-section .result-text');
  const request = page.locator('[id="PermissionsManager.requestAccess"]');
  const requestCount = () => page.evaluate(() => (window as unknown as WebViewWindow).permissionReads.length);
  const reply = (index: number, granted: boolean) => page.evaluate(({ index, granted }) => {
    const host = window as unknown as WebViewWindow;
    const permission = {
      available: true,
      appAccessGranted: granted,
      appAccessRequested: granted,
      systemAccessGranted: granted,
      systemAccessRequested: granted,
    };
    host.WebApp!.sendEvent('WebAppResult', JSON.stringify({
      requestId: host.permissionReads[index],
      camera: permission,
      mic: permission,
    }));
  }, { index, granted });

  await init.click();
  await expect.poll(requestCount).toBe(1);
  await page.locator('#connect').click();
  await init.click();
  await expect(result).toHaveText('Выполняется…');
  await reply(0, true);
  await expect.poll(requestCount).toBe(2);
  await expect(result).toHaveText('Выполняется…');
  await expect(request).toBeDisabled();
  await expect(page.locator('#state')).not.toContainText('"appAccessGranted": true');

  await reply(1, false);
  await expect(result).toContainText('Камера: система — нет, MAX — нет');
  await expect(request).toBeEnabled();
});

test('iframe parent messages and native back event', async ({ page }) => {
  const raw = signedData();
  await page.route('https://miniapp.test/**', async route => {
    const response = await route.fetch({ url: route.request().url().replace('https://miniapp.test', 'http://127.0.0.1:5183') });
    await route.fulfill({ response });
  });
  const app = 'https://miniapp.test/max-web-app-example/' + launchHash('web', raw);
  await page.route('https://web.max.ru/sdk-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe src="' + app.replaceAll('&', '&amp;') + '"></iframe><script>window.addEventListener("message", e => { const d = JSON.parse(e.data); if(d.type === "WebAppGetViewportSize") e.source.postMessage(JSON.stringify({type:"WebAppResult",requestId:d.requestId,width:"800",height:"600"}), e.origin); if(d.type === "WebAppSetupBackButton") e.source.postMessage(JSON.stringify({type:"WebAppBackButtonPressed"}), e.origin); });</script>',
  }));
  await page.goto('https://web.max.ru/sdk-fixture');
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(frame.locator('#viewport-section .result-text')).toHaveText('800 × 600');
  await frame.getByRole('button', { name: 'Показать «Назад»', exact: true }).click();
  await expect(frame.locator('#back .result-text')).toHaveText('Получено нажатие «Назад». Всего: 1.');
});
