import { createWebApp, supports, type MaxMethod } from '@mwa.js/bridge';
import * as sdk from '@mwa.js/sdk';
import type { Computed, MaxPlatform, MaxWebApp } from '@mwa.js/sdk';
import { ActionResult, createActions, type Action, type ManagerState } from './actions.js';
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
const busy = new Set<string>();
let managers: ManagerState = {};
const pendingManagers = new WeakMap<MaxWebApp, Map<string, Promise<unknown>>>();
let operations: {
  path: MaxMethod;
  action: Action;
  button: HTMLButtonElement;
  hint: HTMLElement;
}[] = [];

type ResultState = 'pending' | 'success' | 'cancelled' | 'error';

function format(value: unknown): string {
  if (value === undefined) return 'Команда отправлена';
  if (typeof value === 'string') return value;
  if (value instanceof Error) {
    return JSON.stringify({ ...value, name: value.name, message: value.message }, null, 2);
  }
  return JSON.stringify(value, null, 2) ?? String(value);
}

function setResult(id: string, text: string, state: ResultState) {
  const output = element(id + '-result');
  output.textContent = text;
  output.dataset.state = state;
}

function log(name: string, value: unknown, state: ResultState = 'success') {
  const title = state === 'error' ? ' · Ошибка' : state === 'cancelled' ? ' · Отменено' : '';
  const line = `${new Date().toLocaleTimeString()} · ${name}${title}\n${format(value)}`;
  logs.unshift(line);
  logs.splice(50);
  element('journal').textContent = logs.join('\n\n');
  element('result').textContent = line;
}

function clientErrorCode(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'error' in value) {
    const error = value.error;
    if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
      return error.code;
    }
  }
}

function report(id: string, value: unknown, failed = false) {
  const label = element(id).textContent ?? id;
  const code = clientErrorCode(value);
  const status = value && typeof value === 'object' && 'status' in value ? value.status : undefined;
  if (status === 'cancelled' || (code && /(?:^|[._])(?:cancelled|canceled|cancel)$/i.test(code))) {
    setResult(id, 'Отменено' + (code ? ` · ${code}` : ''), 'cancelled');
    log(label, value, 'cancelled');
  } else if (failed) {
    setResult(id, `Ошибка: ${code ?? (value instanceof Error ? value.message : format(value))}`, 'error');
    log(label, value, 'error');
  } else {
    const text = value instanceof ActionResult
      ? value.text
      : status === 'shared'
        ? 'Отправлено'
        : status === 'downloading' ? 'Загрузка началась' : format(value);
    setResult(id, text, 'success');
    log(label, value instanceof ActionResult ? value.data ?? value.text : value);
  }
}

function refresh() {
  for (const { path, action, button, hint } of operations) {
    const supported = Boolean(app && supports(path, app));
    const ready = supported && (action.ready?.() ?? true);
    button.disabled = !ready || busy.has(path);
    hint.textContent = !supported
      ? 'Недоступно в текущем клиенте'
      : !ready ? 'Требуется инициализация или доступ' : '';
  }

  element('state').textContent = format(app ? {
    initialized: sdk.isInitialized(),
    isMMA: sdk.isMMA(),
    isMMAActive: sdk.isMMA(app),
    platform: app.platform,
    version: app.version,
    deviceName: app.deviceName,
    managers,
    mock: mock && {
      biometricAvailable: mock.state.biometricAvailable,
      cameraAvailable: mock.state.cameraAvailable,
      micAvailable: mock.state.micAvailable,
      nfcAvailable: mock.state.nfcAvailable,
      nfcEnabled: mock.state.nfcEnabled,
    },
  } : { initialized: false });
  element<HTMLButtonElement>('refresh').disabled = !sdk.viewport.isSupported() || busy.has('refresh');
  element<HTMLButtonElement>('back-mock').disabled = !sdk.backButton.isVisible() || busy.has('back-mock');
  element<HTMLButtonElement>('cleanup').disabled = !app;
  element<HTMLButtonElement>('check-support').disabled = !app;
}

function runAction(id: string, action: () => unknown, session: number) {
  const manager = id.split('.')[0];
  if (!app || (manager !== 'BiometricManager' && manager !== 'PermissionsManager' && manager !== 'NfcManager')) {
    return action();
  }

  // The Bridge facade is shared, so a new session must not join its previous pending init.
  const pending = pendingManagers.get(app) ?? new Map<string, Promise<unknown>>();
  pendingManagers.set(app, pending);
  const previous = pending.get(manager);
  const execute = () => session === generation ? action() : undefined;
  const result = previous ? previous.then(execute, execute) : Promise.resolve().then(execute);
  pending.set(manager, result);
  const release = () => {
    if (pending.get(manager) === result) pending.delete(manager);
  };
  void result.then(release, release);
  return result;
}

async function run(id: string, action: () => unknown) {
  if (busy.has(id)) return;
  const session = generation;
  busy.add(id);
  setResult(id, 'Выполняется…', 'pending');
  refresh();

  try {
    const value = await runAction(id, action, session);
    if (session === generation) report(id, value);
  } catch (error) {
    if (session === generation) report(id, error, true);
  } finally {
    if (session === generation) {
      busy.delete(id);
      refresh();
    }
  }
}

function unsubscribe() {
  const stop = stopBack;
  stopBack = undefined;
  stop?.();
}

function subscribe() {
  unsubscribe();
  stopBack = sdk.backButton.onClick(() => {
    clicks++;
    element('clicks').textContent = String(clicks);
    log('Кнопка «Назад»', `Получено нажатие «Назад». Всего: ${clicks}.`);
  });
}

function observe<T>(source: Computed<T>, update: (value: T) => void) {
  update(source());
  observations.push(source.subscribe(update));
}

function cleanup() {
  generation++;
  busy.clear();
  managers = {};
  for (const output of document.querySelectorAll<HTMLElement>('.action-result')) {
    output.textContent = '';
    delete output.dataset.state;
  }
  const stop = dispose;
  dispose = undefined;
  app = undefined;
  for (const detach of observations.splice(0)) detach();
  try {
    try {
      unsubscribe();
    } finally {
      stop?.();
    }
  } finally {
    clicks = 0;
    element('clicks').textContent = '0';
    element('connection').textContent = 'Сессия очищена';
    for (const id of ['platform', 'user', 'launch', 'viewport', 'back-state']) {
      element(id).textContent = '—';
    }
    refresh();
  }
}

function renderActions(webApp: MaxWebApp) {
  for (const container of document.querySelectorAll('.method-actions')) {
    container.replaceChildren();
  }
  const methods = element<HTMLSelectElement>('method');
  methods.replaceChildren();
  const actions = Object.entries(createActions(webApp, managers, read, subscribe, unsubscribe)) as [MaxMethod, Action][];
  operations = actions.map(([path, action]) => {
    const row = document.createElement('div');
    row.className = 'action';
    const button = document.createElement('button');
    button.id = path;
    button.textContent = action.label;
    const output = document.createElement('output');
    output.id = path + '-result';
    output.className = 'action-result';
    output.setAttribute('for', path);
    output.setAttribute('role', 'status');
    const hint = document.createElement('small');
    hint.id = path + '-hint';
    button.setAttribute('aria-describedby', hint.id);
    button.onclick = () => { void run(path, action.run); };
    row.append(button, output, hint);
    element(action.section + '-actions').append(row);
    methods.add(new Option(path, path));
    return { path, action, button, hint };
  });
}

function renderViewport() {
  const width = sdk.viewport.width();
  const height = sdk.viewport.height();
  element('viewport').textContent = width !== undefined && height !== undefined ? `${width} × ${height}` : '—';
}

async function updateViewport() {
  if (sdk.viewport.isMounted()) {
    const size = await sdk.viewport.refresh();
    return new ActionResult(`${size.width} × ${size.height}`, size);
  }
  await sdk.viewport.mount();
  const width = sdk.viewport.width();
  const height = sdk.viewport.height();
  return new ActionResult(`${width} × ${height}`, { width, height });
}

function connect() {
  const targetOrigin = read('target-origin').trim();
  const options = targetOrigin ? { targetOrigin } : {};
  const candidate = mock?.webApp ?? createWebApp(options);
  if (!candidate) throw new sdk.MaxEnvironmentError();

  cleanup();
  dispose = sdk.init(mock ? { webApp: candidate } : options);
  app = candidate;
  try {
    sdk.initData.restore();
    const launch = sdk.launchParams();
    const mode = mock ? 'Режим имитации MAX' : 'Подключено к MAX';
    element('connection').textContent = mode;
    element('mock-link').hidden = true;
    element('platform').textContent = [launch?.platform, launch?.version].filter(Boolean).join(' · ') || '—';
    element('user').textContent = sdk.initData.unsafe()?.user?.first_name ?? '—';
    element('launch').textContent = format(launch ?? null);
    renderActions(candidate);

    if (sdk.backButton.isSupported()) {
      sdk.backButton.mount();
      subscribe();
    }
    if (sdk.closingBehavior.isSupported()) sdk.closingBehavior.mount();
    observe(sdk.backButton.isVisible, visible => {
      element('back-state').textContent = visible ? 'Видна' : 'Скрыта';
    });
    observe(sdk.viewport.width, renderViewport);
    observe(sdk.viewport.height, renderViewport);
    refresh();
    if (sdk.viewport.isSupported()) void run('refresh', updateViewport);
    return mode;
  } catch (error) {
    cleanup();
    throw error;
  }
}

element('connect').onclick = () => {
  try {
    report('connect', connect());
  } catch (error) {
    report('connect', error, true);
  }
};
element('cleanup').onclick = () => {
  try {
    cleanup();
    report('cleanup', 'Сессия очищена');
  } catch (error) {
    report('cleanup', error, true);
  }
};
element('refresh').onclick = () => { void run('refresh', updateViewport); };
element('inspect').onclick = () => {
  void run('inspect', () => {
    const detected = sdk.isMMA();
    const initialized = sdk.isInitialized();
    return new ActionResult(
      `${mock ? 'Имитация MAX' : detected ? 'Клиент MAX' : 'Обычный браузер'} · ${initialized ? 'SDK подключён' : 'SDK не подключён'}`,
      { isMMA: detected, initialized, launchParams: sdk.launchParams() },
    );
  });
};
element('check-support').onclick = () => {
  void run('check-support', () => {
    const method = read('method') as MaxMethod;
    const supported = Boolean(app && supports(method, app));
    return new ActionResult(`${method}: ${supported ? 'поддерживается' : 'не поддерживается'}`, { method, supported });
  });
};
element('clear-journal').onclick = () => {
  logs.length = 0;
  element('journal').textContent = '';
  element('result').textContent = '';
  setResult('clear-journal', 'Журнал очищен', 'success');
};
element('back-mock').hidden = !mockMode;
element('back-mock').onclick = () => {
  void run('back-mock', () => {
    const previous = clicks;
    mock?.pressBack();
    return clicks === previous ? 'Обработчик не вызван' : `Получено нажатие «Назад». Всего: ${clicks}.`;
  });
};
element('mock-panel').hidden = !mockMode;
element('apply-mock').onclick = () => {
  try {
    const platform = read('mock-platform') as MaxPlatform;
    const version = read('mock-version');
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Версия должна иметь формат 26.20.0');
    mock = createMockWebApp(platform, version);
    for (const id of ['biometric-available', 'camera-available', 'mic-available', 'nfc-available', 'nfc-enabled']) {
      element<HTMLInputElement>(id).checked = true;
    }
    connect();
    report('apply-mock', `${platform} · ${version}. Хранилища сброшены.`);
  } catch (error) {
    report('apply-mock', error, true);
  }
};
element('next-result').onclick = () => {
  void run('next-result', () => {
    const outcome = read('outcome');
    const errorCode = read('error-code');
    mock?.nextResult(outcome, errorCode);
    return outcome === 'error'
      ? `Следующий результат: ошибка ${errorCode}`
      : `Следующий результат: ${outcome === 'cancel' ? 'отмена' : 'успех'}`;
  });
};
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
window.addEventListener('pagehide', event => {
  if (!event.persisted) cleanup();
});
refresh();
try {
  connect();
} catch (error) {
  const unavailable = error instanceof sdk.MaxEnvironmentError;
  element('connection').textContent = unavailable
    ? 'Откройте мини-приложение в MAX или добавьте ?mock=1 для локального запуска.'
    : format(error);
  element('mock-link').hidden = !unavailable;
}
