import * as sdk from '@mwa.js/sdk';
import type {
  MaxWebApp,
  MaxPlatform,
  MaxMethod,
  Computed,
} from '@mwa.js/sdk';
import { createActions, type Action } from './actions.js';
import { createMockWebApp } from './mock.js';
import './style.css';

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const read = (id: string) => element<HTMLInputElement>(id).value;
const mockMode = new URLSearchParams(location.search).get('mock') === '1';
let mock = mockMode ? createMockWebApp() : undefined;
let app: MaxWebApp | undefined;
let dispose: (() => void) | undefined;
let stopBack: (() => void) | undefined;
let generation = 0;
let clicks = 0;
const observations: (() => void)[] = [];
const logs: string[] = [];
let operations: [MaxMethod, Action][] = [];
const busy = new Set<string>();

function format(value: unknown): string {
  if (value === undefined) return 'Команда отправлена';
  if (value instanceof Error)
    return JSON.stringify(
      { ...value, name: value.name, message: value.message },
      null,
      2,
    );
  return JSON.stringify(value, null, 2);
}
function log(name: string, value: unknown, failed = false) {
  const line =
    new Date().toLocaleTimeString() +
    ' · ' +
    name +
    (failed ? ' · Ошибка\n' : '\n') +
    format(value);
  logs.unshift(line);
  logs.splice(50);
  element('journal').textContent = logs.join('\n\n');
  element('result').textContent = line;
}
function refresh() {
  for (const [path, action] of operations) {
    const button = element<HTMLButtonElement>(path);
    const supported = Boolean(
      app && sdk.isInitialized() && sdk.supports(path, app),
    );
    const ready = !action.ready || action.ready();
    button.disabled = !supported || !ready || busy.has(path);
    element(path + '-hint').textContent = !supported
      ? 'Недоступно в текущем клиенте'
      : !ready
        ? 'Требуется инициализация или доступ'
        : '';
  }
  if (app && sdk.isInitialized()) {
    const data = {
      initialized: sdk.isInitialized(),
      isMMA: sdk.isMMA(),
      isMMAActive: sdk.isMMA(app),
      platform: app.platform,
      version: app.version,
      deviceName: app.deviceName,
      biometric: app.BiometricManager,
      permissions: app.PermissionsManager,
      nfc: { isInited: app.NfcManager?.isInited },
      mock: mock?.state,
    };
    element('state').textContent = format(data);
  } else element('state').textContent = format({ initialized: false });
  element<HTMLButtonElement>('refresh').disabled = !sdk.isInitialized();
  element<HTMLButtonElement>('back-mock').disabled =
    !sdk.isInitialized() || !sdk.backButton.isVisible();
}
function run(name: string, action: () => unknown, output?: HTMLElement) {
  const session = generation;
  busy.add(name);
  refresh();
  if (output) output.textContent = 'Выполняется…';
  const complete = (value: unknown, failed = false) => {
    if (session !== generation) return;
    busy.delete(name);
    if (output) output.textContent = (failed ? 'Ошибка\n' : '') + format(value);
    log(name, value, failed);
    refresh();
  };
  try {
    const result = action();
    Promise.resolve(result).then(
      (value) => complete(value),
      (error) => complete(error, true),
    );
  } catch (error) {
    complete(error, true);
  }
}
function unsubscribe() {
  stopBack?.();
  stopBack = undefined;
}
function subscribe() {
  unsubscribe();
  stopBack = sdk.backButton.onClick(() => {
    clicks++;
    element('clicks').textContent = String(clicks);
    element('result').textContent = 'Получено нажатие «Назад».';
  });
}
function observe<T>(source: Computed<T>, update: (value: T) => void) {
  update(source());
  observations.push(source.subscribe(update));
}
function cleanup() {
  generation++;
  busy.clear();
  unsubscribe();
  for (const stop of observations.splice(0)) stop();
  dispose?.();
  dispose = undefined;
  element('connection').textContent = 'Сессия очищена';
  element('launch').textContent = format(sdk.launchParams() ?? null);
  element('back-state').textContent = sdk.backButton.isVisible() ? 'Видна' : 'Скрыта';
  element('viewport').textContent = '—';
  refresh();
}
function connect() {
  const targetOrigin = read('target-origin').trim();
  const candidate =
    mock?.webApp ?? sdk.getWebApp(targetOrigin ? { targetOrigin } : {});
  if (!candidate) throw new sdk.MaxEnvironmentError();
  const nextDispose = sdk.init({ webApp: candidate });
  cleanup();
  app = candidate;
  clicks = 0;
  element('clicks').textContent = '0';
  dispose = nextDispose;
  element('connection').textContent = mock
    ? 'Режим имитации MAX'
    : 'Подключено к MAX';
  element('platform').textContent = [app.platform, app.version]
    .filter(Boolean)
    .join(' · ');
  element('user').textContent = app.initDataUnsafe?.user?.first_name ?? '—';
  element('launch').textContent = format(sdk.retrieveLaunchParams(app));
  for (const container of document.querySelectorAll('.method-actions'))
    container.replaceChildren();
  operations = Object.entries(
    createActions(app, read, subscribe, unsubscribe),
  ) as [MaxMethod, Action][];
  element<HTMLSelectElement>('method').replaceChildren();
  for (const [path, action] of operations) {
    const row = document.createElement('div');
    const button = document.createElement('button');
    button.id = path;
    button.textContent = action.label;
    const hint = document.createElement('small');
    hint.id = path + '-hint';
    button.onclick = () =>
      run(path, action.run, element(action.section + '-result'));
    row.append(button, hint);
    element(action.section + '-actions').append(row);
    const option = document.createElement('option');
    option.value = path;
    option.textContent = path;
    element('method').append(option);
  }
  observe(sdk.backButton.isVisible, (visible) => {
    element('back-state').textContent = visible ? 'Видна' : 'Скрыта';
  });
  observe(sdk.viewport.size, (size) => {
    element('viewport').textContent = size
      ? size.width + ' × ' + size.height
      : '—';
  });
  observe(sdk.isInitialized, () => refresh());
  observe(sdk.launchParams, (value) => {
    element('launch').textContent = format(value);
  });
  if (sdk.supports('BackButton.onClick') && sdk.supports('BackButton.offClick'))
    subscribe();
  refresh();
  if (sdk.supports('getViewportSize'))
    run('viewport.refresh', () => sdk.viewport.refresh());
}
element('connect').onclick = () => {
  try {
    connect();
  } catch (error) {
    log('init', error, true);
  }
};
element('cleanup').onclick = cleanup;
element('refresh').onclick = () =>
  run('viewport.refresh', () => sdk.viewport.refresh());
element('inspect').onclick = () =>
  run('Окружение', () => ({
    isMMA: sdk.isMMA(),
    active: app && sdk.isMMA(app),
    getWebApp: Boolean(sdk.getWebApp()),
    initialized: sdk.isInitialized(),
    launchParams: sdk.launchParams(),
    retrieved: app && sdk.retrieveLaunchParams(app),
  }));
element('check-support').onclick = () =>
  log('supports', app ? sdk.supports(read('method') as MaxMethod, app) : false);
element('clear-journal').onclick = () => {
  logs.length = 0;
  element('journal').textContent = '';
};
element('back-mock').hidden = !mockMode;
element('back-mock').onclick = () => mock?.pressBack();
element('mock-panel').hidden = !mockMode;
element('apply-mock').onclick = () => {
  try {
    if (!/^\d+\.\d+\.\d+$/.test(read('mock-version')))
      throw new Error('Версия должна иметь формат 26.20.0');
    mock = createMockWebApp(
      read('mock-platform') as MaxPlatform,
      read('mock-version'),
    );
    for (const id of [
      'biometric-available',
      'camera-available',
      'mic-available',
      'nfc-available',
      'nfc-enabled',
    ])
      element<HTMLInputElement>(id).checked = true;
    connect();
  } catch (error) {
    log('Mock', error, true);
  }
};
element('next-result').onclick = () =>
  mock?.nextResult(read('outcome'), read('error-code'));
for (const [id, key] of [
  ['biometric-available', 'biometricAvailable'],
  ['camera-available', 'cameraAvailable'],
  ['mic-available', 'micAvailable'],
  ['nfc-available', 'nfcAvailable'],
  ['nfc-enabled', 'nfcEnabled'],
] as const) {
  element<HTMLInputElement>(id).onchange = () => {
    if (mock) mock.state[key] = element<HTMLInputElement>(id).checked;
    refresh();
  };
}
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) cleanup();
});
try {
  connect();
} catch (error) {
  element('connection').textContent =
    error instanceof sdk.MaxEnvironmentError
      ? 'Откройте мини-приложение в MAX или добавьте ?mock=1 для локального запуска.'
      : format(error);
}
