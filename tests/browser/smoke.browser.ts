import { createHmac } from 'node:crypto';
import { test, expect } from '@playwright/test';

function signedData() {
  const entries = [
    ['auth_date', String(Math.floor(Date.now() / 1000))],
    ['query_id', 'fixture-query'],
    ['user', '{"id":9223372036854775807,"first_name":"Проверка + & = %","username":null}'],
  ];
  const check = entries.map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update('fixture-token').digest();
  return [...entries, ['hash', createHmac('sha256', secret).update(check).digest('hex')]].map(([key, value]) => encodeURIComponent(key!) + '=' + encodeURIComponent(value!)).join('&');
}

test('mock lifecycle and ordinary browser', async ({ page }) => {
  const vendor: string[] = [];
  page.on('request', request => { if (request.url().includes('max-web-app.js')) vendor.push(request.url()); });
  await page.goto('/max-web-app-example/?mock=1');
  await expect(page.locator('#connection')).toHaveText('Режим имитации MAX');
  await page.getByRole('button', { name: 'Показать «Назад»', exact: true }).click();
  await expect(page.locator('#back-state')).toHaveText('Видна');
  await page.locator('#back-mock').click();
  await expect(page.locator('#result')).toContainText('Получено нажатие');
  await page.goto('/max-web-app-example/');
  await expect(page.locator('#connection')).toContainText('?mock=1');
  expect(vendor).toEqual([]);
});

test('own native transport and raw launch data', async ({ page }) => {
  const vendor: string[] = [];
  page.on('request', request => { if (request.url().includes('max-web-app.js')) vendor.push(request.url()); });
  await page.addInitScript(() => {
    const host = window as unknown as {
      WebApp?: { sendEvent(name: string, json: string): void };
      WebViewHandler?: { postEvent(name: string, json: string): void };
    };
    host.WebViewHandler = {
      postEvent(name, json) {
        const request = JSON.parse(json);
        if (name === 'WebAppGetViewportSize') {
          host.WebApp!.sendEvent('WebAppResult', JSON.stringify({ requestId: request.requestId, width: '390', height: '844' }));
        }
      },
    };
  });
  const raw = signedData();
  await page.goto('/max-web-app-example/#' + new URLSearchParams({ WebAppData: raw, WebAppPlatform: 'android', WebAppVersion: '26.20.0' }));
  await expect(page.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(page.locator('#viewport')).toContainText('390');
  await expect(page.locator('#launch')).toContainText('922337203685477');
  await expect(page.locator('#validate')).toHaveCount(0);
  expect(vendor).toEqual([]);
});

test('iframe parent messages and native back event', async ({ page }) => {
  const raw = signedData();
  await page.route('https://miniapp.test/**', async route => {
    const response = await route.fetch({ url: route.request().url().replace('https://miniapp.test', 'http://127.0.0.1:5183') });
    await route.fulfill({ response });
  });
  const app = 'https://miniapp.test/max-web-app-example/#' + new URLSearchParams({ WebAppData: raw, WebAppPlatform: 'web', WebAppVersion: '26.20.0' });
  await page.route('https://web.max.ru/sdk-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe src="' + app.replaceAll('&', '&amp;') + '"></iframe><script>window.addEventListener("message", e => { const d = JSON.parse(e.data); if(d.type === "WebAppGetViewportSize") e.source.postMessage(JSON.stringify({type:"WebAppResult",requestId:d.requestId,width:"800",height:"600"}), e.origin); if(d.type === "WebAppSetupBackButton") e.source.postMessage(JSON.stringify({type:"WebAppBackButtonPressed"}), e.origin); });</script>',
  }));
  await page.goto('https://web.max.ru/sdk-fixture');
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#connection')).toHaveText('Подключено к MAX');
  await expect(frame.locator('#viewport')).toContainText('800');
  await frame.getByRole('button', { name: 'Показать «Назад»', exact: true }).click();
  await expect(frame.locator('#result')).toContainText('Получено нажатие');
});
