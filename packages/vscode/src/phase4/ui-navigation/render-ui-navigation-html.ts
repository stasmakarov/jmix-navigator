import type { UiNavigationEdge, UiNavigationMap } from '@jmix-navigator/core';

import { cspMetaContent, escapeHtml, jsonForScript } from '../../webview/html-utils.js';

export interface RenderUiNavigationHtmlOptions {
  nonce: string;
  notice?: string;
  /** Initial view to scroll/highlight in the edge table. */
  focusViewId?: string;
  mermaidSource: string;
}

function locLink(file: string, line: number, label?: string): string {
  const text = label ?? `${file}:${line}`;
  return `<a href="#" class="loc-link" data-file="${escapeHtml(file)}" data-line="${String(line)}">${escapeHtml(text)}</a>`;
}

function edgeKindLabel(kind: UiNavigationEdge['kind']): string {
  switch (kind) {
    case 'opensDialog':
      return 'dialog';
    case 'menuOpensView':
      return 'menu';
    default:
      return 'nav';
  }
}

function renderEdgesTable(map: UiNavigationMap, focusViewId?: string): string {
  const sorted = [...map.edges].sort(
    (a, b) =>
      a.fromViewId.localeCompare(b.fromViewId) ||
      (a.toViewId ?? '').localeCompare(b.toViewId ?? '') ||
      a.kind.localeCompare(b.kind),
  );
  if (sorted.length === 0) {
    return '<p class="muted">(no navigation edges)</p>';
  }
  const rows = sorted
    .map((e, index) => {
      const target = e.toViewId ?? e.targetClassFqn ?? e.targetExpression ?? '—';
      const highlight =
        focusViewId &&
        (e.fromViewId === focusViewId || e.toViewId === focusViewId)
          ? ' row-focus'
          : '';
      const evidence =
        e.evidence.length > 0
          ? e.evidence.map((ev) => locLink(ev.file, ev.line)).join('<br/>')
          : '—';
      return `<tr class="edge-row${highlight}" data-row="${index}" data-from="${escapeHtml(e.fromViewId)}" data-to="${escapeHtml(e.toViewId ?? '')}">
<td><a href="#" class="view-link" data-view-id="${escapeHtml(e.fromViewId)}">${escapeHtml(e.fromViewId)}</a></td>
<td>${escapeHtml(edgeKindLabel(e.kind))}</td>
<td>${typeof target === 'string' ? escapeHtml(target) : '—'}</td>
<td>${escapeHtml(e.confidence)}</td>
<td class="evidence-cell">${evidence}</td>
</tr>`;
    })
    .join('');
  return `<table class="edges"><thead><tr><th>From view</th><th>Kind</th><th>Target</th><th>Confidence</th><th>Evidence</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderUnreachable(map: UiNavigationMap): string {
  if (map.unreachableViewCandidates.length === 0) {
    return '<p class="muted">(none)</p>';
  }
  return `<ul class="unreachable-list">${map.unreachableViewCandidates
    .map(
      (c) =>
        `<li><a href="#" class="view-link" data-view-id="${escapeHtml(c.viewId)}">${escapeHtml(c.viewId)}</a> — <span class="muted">${escapeHtml(c.reason)}</span></li>`,
    )
    .join('')}</ul>`;
}

export function renderUiNavigationHtml(
  map: UiNavigationMap | undefined,
  options: RenderUiNavigationHtmlOptions,
): string {
  const { nonce, notice, focusViewId, mermaidSource } = options;
  if (!map) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; }
.muted { color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
<h1>UI Navigation Map</h1>
<p class="muted">${escapeHtml(notice ?? 'Scan not ready.')}</p>
</body>
</html>`;
  }

  const payload = { focusViewId: focusViewId ?? null, edgeCount: map.edges.length };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; line-height: 1.45; margin: 0; }
h1 { font-size: 1.35em; margin: 0 0 0.5rem; }
h2 { font-size: 1.1em; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 0.25rem; margin-top: 1.25rem; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0.75rem 0; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
.action-btn:hover { background: var(--vscode-button-hoverBackground); }
.mermaid-box { background: var(--vscode-textCodeBlock-background); border: 1px solid var(--vscode-panel-border); padding: 0.75rem; font-family: var(--vscode-editor-font-family); font-size: 0.85em; white-space: pre-wrap; overflow-x: auto; max-height: 240px; }
table { width: 100%; border-collapse: collapse; font-size: 0.88em; }
th, td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--vscode-panel-border); vertical-align: top; }
.row-focus { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
.loc-link, .view-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
.loc-link:hover, .view-link:hover { text-decoration: underline; }
.muted { color: var(--vscode-descriptionForeground); }
.notice { color: var(--vscode-editorWarning-foreground); }
.filter-row { margin: 0.5rem 0; }
#view-filter { width: min(100%, 360px); padding: 0.35rem 0.5rem; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
</style>
</head>
<body>
<header>
  <h1>UI Navigation Map</h1>
  ${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
  <div class="toolbar">
    <button type="button" id="btn-refresh" class="action-btn">Refresh</button>
    <button type="button" id="btn-copy-mermaid" class="action-btn">Copy Mermaid</button>
  </div>
  <div class="filter-row">
    <label>Filter views <input type="search" id="view-filter" placeholder="view id substring…" /></label>
  </div>
</header>
<section><h2>View transitions</h2>${renderEdgesTable(map, focusViewId)}</section>
<section><h2>Unreachable view candidates</h2>${renderUnreachable(map)}</section>
<section><h2>Mermaid source</h2><pre class="mermaid-box" id="mermaid-source">${escapeHtml(mermaidSource)}</pre></section>
<script type="application/json" id="nav-meta">${jsonForScript(payload)}</script>
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  const filterEl = document.getElementById('view-filter');
  function applyFilter() {
    const q = (filterEl && filterEl.value ? filterEl.value : '').toLowerCase();
    document.querySelectorAll('.edge-row').forEach(function(row) {
      const from = (row.getAttribute('data-from') || '').toLowerCase();
      const to = (row.getAttribute('data-to') || '').toLowerCase();
      const hit = !q || from.indexOf(q) >= 0 || to.indexOf(q) >= 0;
      row.style.display = hit ? '' : 'none';
    });
  }
  if (filterEl) filterEl.addEventListener('input', applyFilter);
  document.body.addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList) {
      if (t.classList.contains('loc-link')) {
        e.preventDefault();
        vscode.postMessage({ type: 'openLocation', file: t.getAttribute('data-file'), line: Number(t.getAttribute('data-line')) });
        return;
      }
      if (t.classList.contains('view-link')) {
        e.preventDefault();
        const vid = t.getAttribute('data-view-id');
        if (vid && filterEl) {
          filterEl.value = vid;
          applyFilter();
        }
      }
    }
  });
  const refresh = document.getElementById('btn-refresh');
  if (refresh) refresh.addEventListener('click', function() { vscode.postMessage({ type: 'refresh' }); });
  const copyBtn = document.getElementById('btn-copy-mermaid');
  if (copyBtn) copyBtn.addEventListener('click', function() { vscode.postMessage({ type: 'copyMermaid' }); });
  applyFilter();
})();
</script>
</body>
</html>`;
}