import { createWebApp, supports, type MaxMethod } from '@mwa.js/bridge';
import * as sdk from '@mwa.js/sdk';
import type { MaxPlatform, MaxWebApp } from '@mwa.js/sdk';
import { ActionResult, createActions, type Action, type ManagerState } from './actions.js';
import { createMockWebApp } from './mock.js';
import { diagnostic, hideSpoilers, spoiler } from './spoiler.js';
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
type WriteResult = (message: string, state: ResultState, secret?: string) => void;

function createResultCard(section: HTMLElement) {
  const template = element<HTMLTemplateElement>('result-card-template');
  const card = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  const output = card.querySelector('output')!;
  const text = card.querySelector('.result-text')!;
  const clearButton = card.querySelector('button')!;
  let revision = 0;

  function clear() {
    revision++;
    text.textContent = 'Пусто';
    delete output.dataset.state;
    clearButton.setAttribute('aria-disabled', 'true');
  }

  clearButton.onclick = () => {
    if (output.dataset.state) clear();
  };
  section.append(card);
  return {
    clear,
    start(): WriteResult {
      const current = ++revision;
      return (message, state, secret) => {
        if (revision !== current) return;
        text.replaceChildren(message);
        if (secret !== undefined) text.append(spoiler('значение', secret));
        output.dataset.state = state;
        clearButton.setAttribute('aria-disabled', 'false');
      };
    },
  };
}

const cards = new Map(Array.from(
  document.querySelectorAll<HTMLElement>('section[data-results]'),
  section => [section, createResultCard(section)],
));

function resultCard(id: string) {
  return cards.get(element(id).closest('section')!)!;
}

function actionLabel(id: string) {
  const control = element(id);
  if (control.closest('.method-actions')) return id;
  if (id === 'refresh') return sdk.viewport.isMounted() ? 'viewport.refresh' : 'viewport.mount';
  const label = control instanceof HTMLInputElement ? control.labels?.[0]?.textContent : control.textContent;
  return label?.replace(/\s+/g, ' ').trim() || id;
}

function format(value: unknown): string {
  if (value === undefined) return 'Команда отправлена';
  if (typeof value === 'string') return value;
  if (value instanceof Error) {
    return JSON.stringify({ ...value, name: value.name, message: value.message }, null, 2);
  }
  return JSON.stringify(value, null, 2) ?? String(value);
}

function log(name: string, value: unknown, state: ResultState = 'success') {
  const title = state === 'error' ? ' · Ошибка' : state === 'cancelled' ? ' · Отменено' : '';
  const entry = document.createElement('span');
  entry.append(`${new Date().toLocaleTimeString()} · ${name}${title}\n`);
  entry.append(diagnostic(value === undefined ? 'Команда отправлена' : value, name.startsWith('SecureStorage.')));
  const journal = element('journal');
  journal.prepend(entry);
  if (journal.childElementCount > 50) journal.lastElementChild!.remove();
}

function clientErrorCode(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'error' in value) {
    const error = value.error;
    if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
      return error.code;
    }
  }
}

function report(label: string, write: WriteResult, value: unknown, failed = false) {
  const code = clientErrorCode(value);
  const status = value && typeof value === 'object' && 'status' in value ? value.status : undefined;
  if (status === 'cancelled' || (code && /(?:^|[._])(?:cancelled|canceled|cancel)$/i.test(code))) {
    write('Отменено' + (code ? ` · ${code}` : ''), 'cancelled');
    log(label, value, 'cancelled');
  } else if (failed) {
    write(`Ошибка: ${code ?? (value instanceof Error ? value.message : 'Не удалось выполнить команду')}`, 'error');
    log(label, value, 'error');
  } else {
    const text = value instanceof ActionResult
      ? value.text
      : status === 'shared'
        ? 'Отправлено'
        : status === 'downloading' ? 'Загрузка началась' : format(value);
    write(text, 'success', value instanceof ActionResult ? value.secret : undefined);
    log(label, value instanceof ActionResult ? value.data ?? value.text : value);
  }
}

function reportResult(id: string, value: unknown, failed = false) {
  const label = actionLabel(id);
  report(label, resultCard(id).start(), value, failed);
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

  const environment = {
    initialized: sdk.isInitialized(),
    isMWA: sdk.isMWA(),
    mock: mockMode,
  };
  element('state').replaceChildren(diagnostic(app ? {
    ...environment,
    platform: app.platform,
    version: app.version,
    deviceName: app.deviceName,
    managers,
    mockSettings: mock && {
      biometricAvailable: mock.state.biometricAvailable,
      cameraAvailable: mock.state.cameraAvailable,
      micAvailable: mock.state.micAvailable,
      nfcAvailable: mock.state.nfcAvailable,
      nfcEnabled: mock.state.nfcEnabled,
    },
  } : environment));
  element<HTMLButtonElement>('refresh').disabled = !sdk.viewport.isSupported() || busy.has('refresh');
  element<HTMLButtonElement>('back-mock').disabled = !sdk.backButton.isVisible() || busy.has('back-mock');
  element<HTMLButtonElement>('cleanup').disabled = !app;
  element<HTMLButtonElement>('check-support').disabled = !app;
}

function runAction(id: string, action: Action['run'], session: number) {
  const manager = id.split('.')[0];
  if (!app || (manager !== 'BiometricManager' && manager !== 'PermissionsManager' && manager !== 'NfcManager')) {
    return action(read);
  }

  // The Bridge facade is shared, so a new session must not join its previous pending init.
  const pending = pendingManagers.get(app) ?? new Map<string, Promise<unknown>>();
  pendingManagers.set(app, pending);
  const previous = pending.get(manager);
  const fields = element(id).closest('section')!.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select');
  const values = new Map(Array.from(fields, field => [field.id, field.value]));
  const execute = () => session === generation ? action(name => values.get(name)!) : undefined;
  const result = previous ? previous.then(execute, execute) : Promise.resolve().then(execute);
  pending.set(manager, result);
  const release = () => {
    if (pending.get(manager) === result) pending.delete(manager);
  };
  void result.then(release, release);
  return result;
}

async function run(id: string, action: Action['run']) {
  if (busy.has(id)) return;
  const session = generation;
  const label = actionLabel(id);
  const write = resultCard(id).start();
  busy.add(id);
  write('Выполняется…', 'pending');
  refresh();

  try {
    const value = await runAction(id, action, session);
    if (session === generation) report(label, write, value);
  } catch (error) {
    if (session === generation) report(label, write, error, true);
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
    // The mock button reports the same event through its own action.
    if (busy.has('back-mock')) return;
    const label = 'Нажатие «Назад»';
    report(label, resultCard('back-mock').start(), backPressResult());
  });
}

function backPressResult() {
  return `Получено нажатие «Назад». Всего: ${clicks}.`;
}

function cleanup() {
  generation++;
  busy.clear();
  managers = {};
  for (const card of cards.values()) card.clear();
  for (const entry of Array.from(element('journal').children)) {
    if (entry.querySelector('.spoiler')) entry.remove();
  }
  if (app) {
    for (const id of ['token', 'secure-value']) {
      const input = element<HTMLInputElement>(id);
      input.value = input.defaultValue;
    }
  }
  const stop = dispose;
  dispose = undefined;
  app = undefined;
  try {
    try {
      unsubscribe();
    } finally {
      stop?.();
    }
  } finally {
    clicks = 0;
    element('connection').textContent = 'Сессия очищена';
    for (const id of ['platform', 'user', 'launch']) {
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
  const actions = Object.entries(createActions(webApp, managers, read, subscribe, unsubscribe, mockMode)) as [MaxMethod, Action][];
  operations = actions.map(([path, action]) => {
    const row = document.createElement('div');
    row.className = 'action';
    const button = document.createElement('button');
    button.id = path;
    button.textContent = action.label;
    const hint = document.createElement('small');
    hint.id = path + '-hint';
    button.setAttribute('aria-describedby', hint.id);
    button.onclick = () => { void run(path, action.run); };
    row.append(button, hint);
    element(action.section + '-actions').append(row);
    methods.add(new Option(path, path));
    return { path, action, button, hint };
  });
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
    element('launch').replaceChildren(diagnostic(launch));
    renderActions(candidate);

    if (sdk.backButton.isSupported()) {
      sdk.backButton.mount();
      subscribe();
    }
    if (sdk.closingBehavior.isSupported()) sdk.closingBehavior.mount();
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
    reportResult('connect', connect());
  } catch (error) {
    reportResult('connect', error, true);
  }
};
element('cleanup').onclick = () => {
  try {
    cleanup();
    reportResult('cleanup', 'Сессия очищена');
  } catch (error) {
    reportResult('cleanup', error, true);
  }
};
element('refresh').onclick = () => { void run('refresh', updateViewport); };
element('inspect').onclick = () => {
  void run('inspect', () => {
    const detected = sdk.isMWA();
    const initialized = sdk.isInitialized();
    return new ActionResult(
      `${mock ? 'Имитация MAX' : detected ? 'Клиент MAX' : 'Обычный браузер'} · ${initialized ? 'SDK подключён' : 'SDK не подключён'}`,
      { isMWA: detected, mock: mockMode, initialized, launchParams: sdk.launchParams() },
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
  element('journal').replaceChildren();
};
element('back-mock').hidden = !mockMode;
element('back-mock').onclick = () => {
  void run('back-mock', () => {
    const previous = clicks;
    mock?.pressBack();
    return clicks === previous ? 'Обработчик не вызван' : backPressResult();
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
    reportResult('apply-mock', `${platform} · ${version}. Хранилища сброшены.`);
  } catch (error) {
    reportResult('apply-mock', error, true);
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
  const control = element<HTMLInputElement>(id);
  control.onchange = () => {
    if (!mock) return;
    mock.state[key] = control.checked;
    if (key === 'biometricAvailable') delete managers.biometric;
    else if (key === 'cameraAvailable' || key === 'micAvailable') delete managers.permissions;
    else delete managers.nfc;
    reportResult(id, control.checked ? 'Да' : 'Нет');
    refresh();
  };
}
document.querySelectorAll<HTMLAnchorElement>('nav a[href^="#"]').forEach(link => {
  link.onclick = event => {
    // MAX keeps the launch parameters in the URL fragment, including across reloads.
    event.preventDefault();
    const section = element(link.hash.slice(1));
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    section.scrollIntoView();
  };
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hideSpoilers();
});
window.addEventListener('pagehide', event => {
  hideSpoilers();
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
