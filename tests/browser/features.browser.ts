import { test, expect } from '@playwright/test';

test('complete client demo covers methods, managers, profiles and cleanup', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/max-web-app-example/?mock=1');
  const click = async (id: string) => {
    await page.locator('[id="' + id + '"]').click();
  };
  await expect(page.locator('.method-actions button')).toHaveCount(42);
  await page.locator('#device-value').fill('Тест + & =');
  await click('DeviceStorage.setItem');
  await expect(page.locator('#device-result')).toContainText('updated');
  await click('DeviceStorage.getItem');
  await expect(page.locator('#device-result')).toContainText('Тест + & =');
  await click('DeviceStorage.removeItem');
  await expect(page.locator('#device-result')).toContainText('removed');
  await click('SecureStorage.setItem');
  await expect(page.locator('#secure-result')).toContainText('updated');
  await click('BiometricManager.init');
  await expect(page.locator('#biometric-result')).toContainText('available');
  await click('BiometricManager.requestAccess');
  await expect(page.locator('#biometric-result')).toContainText(
    '"accessGranted": true',
  );
  await click('BiometricManager.updateBiometricToken');
  await expect(page.locator('#biometric-result')).toContainText('updated');
  await click('BiometricManager.authenticate');
  await expect(page.locator('#biometric-result')).toContainText('authorized');
  await click('PermissionsManager.init');
  await expect(page.locator('#permissions-result')).toContainText('camera');
  await page.locator('#permissions').selectOption('both');
  await click('PermissionsManager.requestAccess');
  await expect(page.locator('#permissions-result')).toContainText(
    '"appAccessGranted": true',
  );
  await click('NfcManager.init');
  await expect(page.locator('#nfc-result')).toContainText('enabled');
  await click('NfcManager.emulateNfcTag');
  await expect(page.locator('#nfc-result')).toContainText('scanned');
  await page.locator('#outcome').selectOption('cancel');
  await click('next-result');
  await click('shareContent');
  await expect(page.locator('#sharing-result')).toContainText('cancelled');
  await page.locator('#outcome').selectOption('error');
  await click('next-result');
  await click('requestContact');
  await expect(page.locator('#contact-result')).toContainText(
    'client.demo.refused',
  );
  await page.locator('#mock-platform').selectOption('web');
  await click('apply-mock');
  await expect(page.locator('[id="NfcManager.init"]')).toBeDisabled();
  await expect(page.locator('[id="DeviceStorage.setItem"]')).toBeDisabled();
  await page.locator('#mock-platform').selectOption('android');
  await page.locator('#mock-version').fill('26.19.1');
  await click('apply-mock');
  await expect(page.locator('[id="getLaunchContext"]')).toBeDisabled();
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
