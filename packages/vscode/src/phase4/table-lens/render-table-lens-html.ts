import type { TableLensMetrics } from '@jmix-navigator/core';

import { cspMetaContent, escapeHtml, jsonForScript } from '../../webview/html-utils.js';
import type { TableLensWebviewRow } from './build-table-lens-webview-rows.js';

export interface RenderTableLensHtmlOptions {
  nonce: string;
  metrics: TableLensMetrics;
  rows: TableLensWebviewRow[];
  notice?: string;
}

export function renderTableLensHtml(
  options: RenderTableLensHtmlOptions | { nonce: string; notice: string },
): string {
  if (!('metrics' in options)) {
    const { nonce, notice } = options;
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">body{font-family:var(--vscode-font-family);padding:1rem;color:var(--vscode-foreground);}</style></head>
<body><h1>TableLens</h1><p>${escapeHtml(notice)}</p></body></html>`;
  }

  const { nonce, metrics, rows, notice } = options;
  const payload = { rows, summary: metrics.summary, columnMax: metrics.summary.max };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; margin: 0; }
h1 { font-size: 1.35em; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin: 0.75rem 0; }
select, input { background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); padding: 0.3rem 0.5rem; }
table { width: 100%; border-collapse: collapse; font-size: 0.85em; }
th, td { padding: 0.35rem 0.45rem; border-bottom: 1px solid var(--vscode-panel-border); text-align: left; vertical-align: middle; }
th.sortable { cursor: pointer; user-select: none; }
tr.row-anomaly { background: color-mix(in srgb, var(--vscode-inputValidation-warningBackground) 35%, transparent); }
.bar { display: inline-block; height: 0.55em; min-width: 2px; background: var(--vscode-charts-blue); vertical-align: middle; margin-right: 0.35rem; }
.badge { display: inline-block; font-size: 0.72em; padding: 0.05rem 0.35rem; border-radius: 3px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); margin: 0.1rem; }
.name-link { color: var(--vscode-textLink-foreground); cursor: pointer; text-decoration: none; }
.muted { color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
<h1>TableLens metrics</h1>
${notice ? `<p class="muted">${escapeHtml(notice)}</p>` : ''}
<div class="toolbar">
  <label>Kind <select id="kind-filter">
    <option value="all">All</option>
    <option value="entity">Entity</option>
    <option value="view">View</option>
    <option value="role">Role</option>
    <option value="module">Module</option>
  </select></label>
  <label>Search <input type="search" id="search-filter" placeholder="name or id…" /></label>
  <button type="button" id="btn-refresh" class="action-btn" style="background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none;padding:0.35rem 0.75rem;cursor:pointer;">Refresh</button>
</div>
<table id="lens-table">
  <thead><tr id="header-row"></tr></thead>
  <tbody id="table-body"></tbody>
</table>
<script type="application/json" id="lens-data">${jsonForScript(payload)}</script>
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  const data = JSON.parse(document.getElementById('lens-data').textContent || '{}');
  const rows = Array.isArray(data.rows) ? data.rows : [];
  let sortKey = 'name';
  let sortDir = 1;

  const kindCols = {
    entity: ['attributes','relations','views','roles','changesets','findings','loc'],
    view: ['containers','actions','roles','findings','loc'],
    role: ['entityPolicies','viewPolicies','menuPolicies'],
    module: ['entities','views'],
  };

  function activeKind() {
    const el = document.getElementById('kind-filter');
    return el ? el.value : 'all';
  }

  function filteredRows() {
    const kind = activeKind();
    const q = (document.getElementById('search-filter').value || '').toLowerCase();
    return rows.filter(function(r) {
      if (kind !== 'all' && r.kind !== kind) return false;
      if (!q) return true;
      return (r.name || '').toLowerCase().indexOf(q) >= 0 || (r.id || '').toLowerCase().indexOf(q) >= 0;
    });
  }

  function maxFor(kind, key) {
    const max = data.columnMax || {};
    if (kind === 'entity' && max.entity) return max.entity[key] || 1;
    if (kind === 'view' && max.view) return max.view[key] || 1;
    return Math.max.apply(null, filteredRows().map(function(r) { return (r.metrics && r.metrics[key]) || 0; }).concat([1]));
  }

  function render() {
    const list = filteredRows().slice().sort(function(a, b) {
      if (sortKey === 'name') return sortDir * String(a.name).localeCompare(String(b.name));
      if (sortKey === 'kind') return sortDir * String(a.kind).localeCompare(String(b.kind));
      if (sortKey === 'module') return sortDir * String(a.module).localeCompare(String(b.module));
      const av = (a.metrics && a.metrics[sortKey]) || 0;
      const bv = (b.metrics && b.metrics[sortKey]) || 0;
      return sortDir * (av - bv);
    });
    const kind = activeKind() === 'all' ? 'entity' : activeKind();
    const cols = kindCols[kind] || kindCols.entity;
    const header = document.getElementById('header-row');
    header.innerHTML = '';
    ['kind','name','module'].concat(cols, ['anomalies']).forEach(function(col) {
      const th = document.createElement('th');
      th.textContent = col;
      th.className = 'sortable';
      th.setAttribute('data-col', col);
      header.appendChild(th);
    });
    const body = document.getElementById('table-body');
    body.innerHTML = '';
    list.forEach(function(r) {
      const tr = document.createElement('tr');
      if (r.anomalies && r.anomalies.length) tr.className = 'row-anomaly';
      function td(text) {
        const c = document.createElement('td');
        c.textContent = text == null ? '' : String(text);
        return c;
      }
      tr.appendChild(td(r.kind));
      const nameTd = document.createElement('td');
      const a = document.createElement('a');
      a.href = '#';
      a.className = 'name-link';
      a.textContent = r.name;
      a.setAttribute('data-file', r.sourceFile || '');
      a.setAttribute('data-line', String(r.sourceLine || 1));
      nameTd.appendChild(a);
      tr.appendChild(nameTd);
      tr.appendChild(td(r.module));
      cols.forEach(function(key) {
        const c = document.createElement('td');
        const val = (r.metrics && r.metrics[key]) || 0;
        const max = maxFor(r.kind, key);
        const bar = document.createElement('span');
        bar.className = 'bar';
        bar.style.width = Math.round((val / max) * 48) + 'px';
        c.appendChild(bar);
        c.appendChild(document.createTextNode(String(val)));
        tr.appendChild(c);
      });
      const an = document.createElement('td');
      (r.anomalies || []).forEach(function(x) {
        const b = document.createElement('span');
        b.className = 'badge';
        b.textContent = x.code;
        b.title = x.detail;
        an.appendChild(b);
      });
      tr.appendChild(an);
      body.appendChild(tr);
    });
  }

  document.getElementById('header-row').addEventListener('click', function(e) {
    const col = e.target && e.target.getAttribute && e.target.getAttribute('data-col');
    if (!col) return;
    if (sortKey === col) sortDir = -sortDir; else { sortKey = col; sortDir = 1; }
    render();
  });
  document.getElementById('kind-filter').addEventListener('change', render);
  document.getElementById('search-filter').addEventListener('input', render);
  document.getElementById('btn-refresh').addEventListener('click', function() { vscode.postMessage({ type: 'refresh' }); });
  document.getElementById('table-body').addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('name-link')) {
      e.preventDefault();
      const file = t.getAttribute('data-file');
      if (!file) return;
      vscode.postMessage({ type: 'openLocation', file: file, line: Number(t.getAttribute('data-line')) });
    }
  });
  render();
})();
</script>
</body>
</html>`;
}