import type { MessagesTableViewModel } from '@jmix-navigator/core';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function searchBlob(row: MessagesTableViewModel['rows'][number]): string {
  const parts = [row.key];
  for (const cell of Object.values(row.cells)) {
    if (cell.value) {
      parts.push(cell.value);
    }
  }
  return parts.join(' ').replace(/[\r\n]+/g, ' ').toLowerCase();
}

function cellTitle(cell: MessagesTableViewModel['rows'][number]['cells'][string]): string {
  const parts: string[] = [];
  if (cell.blockedReason) {
    parts.push(cell.blockedReason);
  }
  if (cell.fallback && cell.status !== 'value') {
    parts.push(`Fallback (${cell.fallback.label}): ${cell.fallback.value}`);
  }
  return parts.join('\n');
}

function renderCell(
  column: MessagesTableViewModel['columns'][number],
  cell: MessagesTableViewModel['rows'][number]['cells'][string] | undefined,
  key: string,
): string {
  if (!cell || cell.status === 'file-missing') {
    return '<td class="file-missing">—</td>';
  }
  const title = cellTitle(cell);
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  if (column.readOnly || cell.status === 'blocked') {
    const shown = cell.value.length > 0 ? escapeHtml(cell.value) : '—';
    return `<td class="${cell.status}"${titleAttr}><span class="readonly-value">${shown}</span></td>`;
  }
  const placeholder =
    cell.status === 'missing'
      ? '(missing)'
      : cell.status === 'empty'
        ? '(empty)'
        : cell.status === 'whitespace'
          ? '(whitespace)'
          : '';
  const common =
    `data-column="${escapeHtml(column.id)}" data-key="${escapeHtml(key)}" ` +
    `data-version="${String(column.version)}" data-status="${escapeHtml(cell.status)}"`;
  if (/[\r\n]/.test(cell.value)) {
    // HTML5 strips a single leading newline after <textarea>; prepend one so leading newlines in values survive.
    return `<td class="${cell.status}"${titleAttr}><textarea ${common} placeholder="${escapeHtml(placeholder)}" spellcheck="false">\n${escapeHtml(cell.value)}</textarea></td>`;
  }
  return `<td class="${cell.status}"${titleAttr}><input type="text" ${common} value="${escapeHtml(cell.value)}" placeholder="${escapeHtml(placeholder)}" spellcheck="false"></td>`;
}

export function renderMessagesTableHtml(model: MessagesTableViewModel, nonce: string): string {
  const columnCount = model.columns.length + 1;
  const readOnlyNotes = model.columns
    .filter((column) => column.readOnly && column.readOnlyReason)
    .map((column) => `${column.fileName}: ${column.readOnlyReason}`);

  const head = model.columns
    .map((column) => {
      const hint = [column.fileName, column.readOnlyReason].filter(Boolean).join(' — ');
      return `<th scope="col"${hint ? ` title="${escapeHtml(hint)}"` : ''}><div>${escapeHtml(column.label)}</div>${
        column.fileName ? `<div class="file-name">${escapeHtml(column.fileName)}</div>` : ''
      }</th>`;
    })
    .join('');

  let body = '';
  if (model.rows.length === 0) {
    body = `<tr><td colspan="${columnCount}" class="muted">No keys in this bundle.</td></tr>`;
  } else {
    let lastGroup: string | undefined;
    for (const row of model.rows) {
      if (row.group && row.group !== lastGroup) {
        body += `<tr class="group-row"><th colspan="${columnCount}" scope="colgroup">${escapeHtml(row.group)}</th></tr>`;
      }
      lastGroup = row.group;
      const cells = model.columns.map((column) => renderCell(column, row.cells[column.id], row.key)).join('');
      body += `<tr data-key="${escapeHtml(row.key)}" data-search="${escapeHtml(searchBlob(row))}" data-missing="${row.missing ? 'true' : 'false'}"><th scope="row"><code>${escapeHtml(row.key)}</code> <button type="button" class="linkish open" data-key="${escapeHtml(row.key)}">source</button> <button type="button" class="linkish delete" data-key="${escapeHtml(row.key)}">delete</button></th>${cells}</tr>`;
    }
  }

  const addFields = model.columns
    .map((column) => {
      if (column.readOnly) {
        return `<label class="add-field muted">${escapeHtml(column.label)}<input type="text" disabled placeholder="read-only"></label>`;
      }
      const create = column.createOffered
        ? `<label class="create-file"><input type="checkbox" data-create-column="${escapeHtml(column.id)}"> Create ${escapeHtml(column.fileName)}</label>`
        : '';
      return `<label class="add-field">${escapeHtml(column.label)}<input type="text" data-add-column="${escapeHtml(column.id)}" spellcheck="false"></label>${create}`;
    })
    .join('');

  const writeTargets = model.columns
    .filter((column) => !column.readOnly && !column.fileMissing)
    .map((column) => column.fileName)
    .filter(Boolean);

  const conflictHtml =
    model.conflicts.length === 0
      ? ''
      : `<ul class="conflicts">${model.conflicts
          .map(
            (conflict) =>
              `<li>Key <code>${escapeHtml(conflict.key)}</code> also appears in <code>${escapeHtml(conflict.otherBundle)}</code>. This table does not edit that bundle.</li>`,
          )
          .join('')}</ul>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>${escapeHtml(model.title)}</title>
<style nonce="${nonce}">
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 12px 16px 32px; }
  h1 { font-size: 1.2rem; font-weight: 600; margin: 0 0 8px; }
  .toolbar, .add-form, .legend { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin: 8px 0; }
  input[type="search"], input[type="text"], textarea { font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); padding: 2px 6px; min-width: 8rem; width: 100%; box-sizing: border-box; }
  textarea { min-height: 3.2rem; resize: vertical; }
  button, .linkish { font: inherit; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: none; padding: 4px 10px; cursor: pointer; }
  button.linkish, .linkish { color: var(--vscode-textLink-foreground); background: transparent; padding: 0 4px; }
  table { border-collapse: collapse; width: 100%; margin-top: 8px; }
  th, td { border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.35)); padding: 4px 8px; vertical-align: top; text-align: left; }
  thead th { position: sticky; top: 0; background: var(--vscode-editor-background); z-index: 1; }
  th code { word-break: break-all; }
  .file-name, .muted { color: var(--vscode-descriptionForeground); font-size: 0.85em; }
  .group-row th { background: var(--vscode-sideBar-background); font-weight: 600; }
  td.missing { box-shadow: inset 3px 0 0 var(--vscode-editorWarning-foreground, var(--vscode-editorWarning.foreground)); }
  td.empty { box-shadow: inset 3px 0 0 var(--vscode-editorInfo-foreground, var(--vscode-editorInfo.foreground)); }
  td.whitespace { box-shadow: inset 3px 0 0 var(--vscode-editorWarning-foreground, var(--vscode-editorWarning.foreground)); }
  td.blocked { box-shadow: inset 3px 0 0 var(--vscode-editorError-foreground, var(--vscode-editorError.foreground)); }
  td.file-missing { color: var(--vscode-descriptionForeground); }
  .notice, .conflicts { background: var(--vscode-inputValidation-warningBackground); padding: 8px; }
  .add-field { display: flex; flex-direction: column; min-width: 10rem; flex: 1; }
  .swatch { display: inline-block; width: 0.7rem; height: 0.7rem; margin-right: 4px; vertical-align: baseline; }
  .swatch.missing { background: var(--vscode-editorWarning-foreground, var(--vscode-editorWarning.foreground)); }
  .swatch.empty { background: var(--vscode-editorInfo-foreground, var(--vscode-editorInfo.foreground)); }
  .swatch.whitespace { background: var(--vscode-editorWarning-foreground, var(--vscode-editorWarning.foreground)); }
</style>
</head>
<body>
<h1>${escapeHtml(model.title)}</h1>
${model.notice ? `<p class="notice" role="status">${escapeHtml(model.notice)}</p>` : ''}
${readOnlyNotes.length ? `<p class="notice">${readOnlyNotes.map((note) => escapeHtml(note)).join('<br>')}</p>` : ''}
${conflictHtml}
<div class="toolbar">
  <label>Filter <input id="filter" type="search" placeholder="Keys and values"></label>
  <label><input id="only-missing" type="checkbox"> Only missing</label>
  <button type="button" id="undo">Undo</button>
  <button type="button" id="save">Save</button>
  <span class="muted" id="dirty">${
    model.dirtyFiles.length
      ? `Dirty: ${escapeHtml(model.dirtyFiles.join(', '))}`
      : 'No unsaved edits in this bundle'
  }</span>
</div>
<p class="legend muted"><span class="swatch missing"></span> missing <span class="swatch empty"></span> empty <span class="swatch whitespace"></span> whitespace-only. Fallback is a tooltip, not the cell value. Enter commits a single-line cell, Escape reverts it.</p>
<div class="table-wrap">
<table>
<thead><tr><th scope="col">Key</th>${head}</tr></thead>
<tbody>${body}</tbody>
</table>
</div>
${
    model.columns.length === 0
      ? ''
      : `<form id="add-form" class="add-form">
  <label class="add-field">New key<input id="add-key" type="text" spellcheck="false" placeholder="group/Key.name" required></label>
  ${addFields}
  <button type="submit">Add key</button>
</form>
<p class="muted">Add writes the key to ${writeTargets.length ? escapeHtml(writeTargets.join(', ')) : 'no existing file'}. Empty fields are stored as empty translations. A missing locale file is created only when its checkbox is checked.</p>`
  }
<script nonce="${nonce}">
const vscodeApi = acquireVsCodeApi();
const filter = document.getElementById('filter');
const onlyMissing = document.getElementById('only-missing');
const saved = vscodeApi.getState() || {};
if (filter && typeof saved.filter === 'string') filter.value = saved.filter;
if (onlyMissing && saved.onlyMissing === true) onlyMissing.checked = true;

function applyFilter() {
  const needle = filter && 'value' in filter ? String(filter.value).trim().toLowerCase() : '';
  const only = !!(onlyMissing && 'checked' in onlyMissing && onlyMissing.checked);
  vscodeApi.setState({ filter: filter && 'value' in filter ? String(filter.value) : '', onlyMissing: only });
  document.querySelectorAll('tr[data-key]').forEach((tr) => {
    const hay = (tr.getAttribute('data-search') || '').toLowerCase();
    const miss = tr.getAttribute('data-missing') === 'true';
    tr.hidden = (needle.length > 0 && hay.indexOf(needle) === -1) || (only && !miss);
  });
  document.querySelectorAll('tr.group-row').forEach((group) => {
    let sibling = group.nextElementSibling;
    let visible = false;
    while (sibling && !sibling.classList.contains('group-row')) {
      if (sibling.matches('tr[data-key]') && !sibling.hidden) visible = true;
      sibling = sibling.nextElementSibling;
    }
    group.hidden = !visible;
  });
}
if (filter) filter.addEventListener('input', applyFilter);
if (onlyMissing) onlyMissing.addEventListener('change', applyFilter);
applyFilter();

document.querySelectorAll('td input[data-column], td textarea[data-column]').forEach((el) => {
  const original = 'value' in el ? String(el.value) : '';
  el.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.key === 'Escape' && 'value' in el) {
      el.value = original;
      if ('blur' in el && typeof el.blur === 'function') el.blur();
    } else if (event.key === 'Enter' && el.tagName === 'INPUT') {
      event.preventDefault();
      if ('blur' in el && typeof el.blur === 'function') el.blur();
    }
  });
  el.addEventListener('blur', () => {
    if (!('value' in el) || el.getAttribute('data-sent') === '1') return;
    if (String(el.value) === original) return;
    el.setAttribute('data-sent', '1');
    vscodeApi.postMessage({
      type: 'setValue',
      columnId: el.getAttribute('data-column'),
      key: el.getAttribute('data-key'),
      previousValue: original,
      nextValue: String(el.value),
      status: el.getAttribute('data-status'),
    });
  });
});

document.body.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest('button');
  if (!button) return;
  const key = button.getAttribute('data-key');
  if (!key) return;
  if (button.classList.contains('delete')) {
    vscodeApi.postMessage({ type: 'deleteKey', key });
  } else if (button.classList.contains('open')) {
    vscodeApi.postMessage({ type: 'open', key });
  }
});

const addForm = document.getElementById('add-form');
if (addForm) {
  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const keyInput = document.getElementById('add-key');
    const values = {};
    document.querySelectorAll('[data-add-column]').forEach((el) => {
      const id = el.getAttribute('data-add-column');
      if (id && 'value' in el) values[id] = String(el.value);
    });
    const createLocales = [];
    document.querySelectorAll('[data-create-column]').forEach((el) => {
      const id = el.getAttribute('data-create-column');
      if (id && 'checked' in el && el.checked) createLocales.push(id);
    });
    vscodeApi.postMessage({
      type: 'addKey',
      key: keyInput && 'value' in keyInput ? String(keyInput.value) : '',
      values,
      createLocales,
    });
  });
}

document.getElementById('undo')?.addEventListener('click', () => {
  vscodeApi.postMessage({ type: 'undo' });
});
document.getElementById('save')?.addEventListener('click', () => {
  vscodeApi.postMessage({ type: 'save' });
});
</script>
</body>
</html>`;
}
