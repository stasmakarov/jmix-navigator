import type { ConfigMatrixModel } from './build-config-matrix-model.js';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cellText(state: string, text?: string): string {
  if (state === 'masked') {
    return '••••';
  }
  if (state === 'reference') {
    return text ?? '';
  }
  if (state === 'visible') {
    return text ?? '';
  }
  return '—';
}

function cellClasses(
  columnId: string,
  cell: { overridesBase?: boolean; uniqueToColumn?: boolean; display: { state: string } } | undefined,
): string {
  if (!cell) {
    return 'cell empty';
  }
  const parts = ['cell'];
  if (cell.display.state === 'masked') {
    parts.push('masked');
  }
  if (cell.overridesBase) {
    parts.push('override');
  }
  if (cell.uniqueToColumn) {
    parts.push('unique');
  }
  if (columnId === 'effective') {
    parts.push('effective-col');
  }
  return parts.join(' ');
}

export interface RenderConfigMatrixOptions {
  nonce: string;
  canRevealSecrets: boolean;
  revealSecrets: boolean;
}

export function renderConfigMatrixHtml(
  model: ConfigMatrixModel,
  options: RenderConfigMatrixOptions,
): string {
  const { nonce, canRevealSecrets, revealSecrets } = options;

  const headerCols = model.columns
    .map((c) => `<th scope="col">${escapeHtml(c.label)}</th>`)
    .join('');

  const bodyRows =
    model.rows.length === 0
      ? `<tr><td colspan="${model.columns.length + 1}" class="muted">(no keys${model.keyPrefix ? ` matching prefix ${escapeHtml(model.keyPrefix)}` : ''})</td></tr>`
      : model.rows
          .map((row) => {
            const cells = model.columns
              .map((col) => {
                const cell = row.cells[col.id];
                const text = cell ? cellText(cell.display.state, cell.display.text) : '';
                const file = cell?.provenanceFile;
                const line = cell?.provenanceLine;
                const dataLoc =
                  file && line
                    ? ` data-file="${escapeHtml(file)}" data-line="${String(line)}"`
                    : '';
                return `<td class="${cellClasses(col.id, cell)}"${dataLoc}>${escapeHtml(text)}</td>`;
              })
              .join('');
            return `<tr><th scope="row" class="key-cell">${escapeHtml(row.key)}</th>${cells}</tr>`;
          })
          .join('');

  const maskLabel = `Masking: ${model.maskingPolicy.mode} (${model.maskingPolicy.sensitiveProfiles.join(', ')})`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 0.75rem; margin: 0; }
.banner { background: var(--vscode-inputValidation-warningBackground); border: 1px solid var(--vscode-inputValidation-warningBorder); padding: 0.5rem 0.75rem; margin-bottom: 0.75rem; border-radius: 4px; }
.banner strong { display: block; margin-bottom: 0.25rem; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-bottom: 0.75rem; }
.toolbar input { flex: 1; min-width: 12rem; padding: 0.25rem 0.5rem; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
.muted { color: var(--vscode-descriptionForeground); font-size: 0.9em; }
.wrap { overflow: auto; max-height: calc(100vh - 8rem); }
table { border-collapse: collapse; width: 100%; font-size: 0.92em; }
th, td { border: 1px solid var(--vscode-panel-border); padding: 0.25rem 0.5rem; text-align: left; vertical-align: top; }
th { background: var(--vscode-editor-inactiveSelectionBackground); position: sticky; top: 0; z-index: 1; }
.key-cell { font-family: var(--vscode-editor-font-family); white-space: nowrap; position: sticky; left: 0; background: var(--vscode-editor-background); z-index: 1; }
td.cell { font-family: var(--vscode-editor-font-family); cursor: default; max-width: 14rem; overflow: hidden; text-overflow: ellipsis; }
td.cell[data-file] { cursor: pointer; text-decoration: underline dotted; }
td.override { background: color-mix(in srgb, var(--vscode-editorWarning-foreground) 12%, transparent); }
td.unique { background: color-mix(in srgb, var(--vscode-gitDecoration-addedResourceForeground) 10%, transparent); }
td.effective-col { border-left: 2px solid var(--vscode-focusBorder); }
td.masked { font-style: italic; color: var(--vscode-descriptionForeground); }
td.empty { color: var(--vscode-descriptionForeground); }
button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
</style>
</head>
<body>
<div class="banner">
  <strong>${escapeHtml(model.disclaimer)}</strong>
  <span class="muted">Module: ${escapeHtml(model.moduleName)} · ${escapeHtml(maskLabel)}${model.partial ? ' · partial preview' : ''}</span>
</div>
<div class="toolbar">
  <label>Key prefix <input type="search" id="prefix-filter" value="${escapeHtml(model.keyPrefix)}" placeholder="e.g. spring." /></label>
  <button type="button" id="btn-apply-filter">Apply filter</button>
  ${canRevealSecrets ? `<button type="button" class="secondary" id="btn-toggle-mask">${revealSecrets ? 'Hide secrets' : 'Reveal secrets'}</button>` : ''}
</div>
<div class="wrap">
<table>
  <thead><tr><th scope="col">Key</th>${headerCols}</tr></thead>
  <tbody>${bodyRows}</tbody>
</table>
</div>
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  document.querySelectorAll('td.cell[data-file]').forEach(function(td) {
    td.addEventListener('click', function() {
      vscode.postMessage({ type: 'openLocation', file: td.dataset.file, line: Number(td.dataset.line || 1) });
    });
  });
  document.getElementById('btn-apply-filter')?.addEventListener('click', function() {
    const v = document.getElementById('prefix-filter')?.value ?? '';
    vscode.postMessage({ type: 'setKeyPrefix', keyPrefix: v });
  });
  document.getElementById('btn-toggle-mask')?.addEventListener('click', function() {
    vscode.postMessage({ type: 'toggleRevealSecrets' });
  });
})();
</script>
</body>
</html>`;
}