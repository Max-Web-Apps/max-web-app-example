const privateFields = new Set(['initData', 'hash', 'query_id', 'ip', 'phone', 'token']);

export function spoiler(name: string, value: string) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'spoiler';
  button.title = `Показать или скрыть: ${name}`;
  button.setAttribute('aria-expanded', 'false');
  button.onclick = () => {
    const reveal = button.getAttribute('aria-expanded') === 'false';
    button.setAttribute('aria-expanded', String(reveal));
    button.textContent = reveal ? value : '';
  };
  return button;
}

export function hideSpoilers() {
  for (const button of document.querySelectorAll('.spoiler[aria-expanded="true"]')) {
    button.setAttribute('aria-expanded', 'false');
    button.textContent = '';
  }
}

/** Render diagnostic fields without placing concealed values in the DOM. */
export function diagnostic(value: unknown, secureStorage = false) {
  const result = document.createDocumentFragment();
  function append(data: unknown, indent: string) {
    if (!data || typeof data !== 'object') {
      result.append(JSON.stringify(data) ?? '—');
      return;
    }
    const array = Array.isArray(data);
    const entries = Object.entries(data).filter(([, item]) => item !== undefined);
    result.append(array ? '[' : '{');
    for (const [index, [key, item]] of entries.entries()) {
      if (index) result.append(',');
      result.append('\n' + indent + '  ');
      if (!array) result.append(JSON.stringify(key) + ': ');
      if (item !== null && (privateFields.has(key) || (secureStorage && key === 'value'))) {
        result.append(spoiler(key, String(item)));
      } else {
        append(item, indent + '  ');
      }
    }
    if (entries.length) result.append('\n' + indent);
    result.append(array ? ']' : '}');
  }
  if (typeof value === 'string') result.append(value);
  else if (value instanceof Error) append({ ...value, name: value.name, message: value.message }, '');
  else append(value, '');
  return result;
}
