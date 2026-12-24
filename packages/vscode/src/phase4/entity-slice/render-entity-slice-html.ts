import type {
  EntitySliceByModule,
  GroupedEntityGraph,
  GroupedEntityGraphEdge,
} from '@jmix-navigator/core';

import { cspMetaContent, escapeHtml, jsonForScript } from '../../webview/html-utils.js';

export interface RenderEntitySliceHtmlOptions {
  nonce: string;
  entityLabel: string;
  slice: EntitySliceByModule;
  grouped: GroupedEntityGraph;
  erMermaid: string;
  sliceMermaid: string;
  notice?: string;
}

function locLink(file: string, line: number, label?: string): string {
  const text = label ?? `${file}:${line}`;
  return `<a href="#" class="loc-link" data-file="${escapeHtml(file)}" data-line="${String(line)}">${escapeHtml(text)}</a>`;
}

function renderSliceGroups(slice: EntitySliceByModule): string {
  if (slice.groups.length === 0) {
    return '<p class="muted">(empty slice)</p>';
  }
  return slice.groups
    .map((g) => {
      const items = g.items
        .map((item) => {
          const loc =
            item.provenance?.file && item.provenance.line
              ? ` — ${locLink(item.provenance.file, item.provenance.line)}`
              : '';
          return `<li><code>${escapeHtml(item.id)}</code> ${escapeHtml(item.label)} <span class="muted">(${escapeHtml(item.kind)})</span>${loc}</li>`;
        })
        .join('');
      return `<article class="slice-group"><h3>${escapeHtml(g.moduleName)} · ${escapeHtml(g.role)}</h3><ul>${items}</ul></article>`;
    })
    .join('');
}

function renderGroupedEdges(edges: GroupedEntityGraphEdge[]): string {
  if (edges.length === 0) {
    return '<p class="muted">(no relations in grouped graph)</p>';
  }
  const sorted = [...edges].sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
  const rows = sorted
    .map((e) => {
      const loc =
        e.provenance?.file && e.provenance.line
          ? locLink(e.provenance.file, e.provenance.line, 'src')
          : '—';
      return `<tr><td>${escapeHtml(e.from)}</td><td>${escapeHtml(e.relation)}</td><td>${escapeHtml(e.to)}</td><td>${e.crossModule ? 'cross' : 'intra'}</td><td>${loc}</td></tr>`;
    })
    .join('');
  return `<table class="relations"><thead><tr><th>From</th><th>Relation</th><th>To</th><th>Scope</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function renderEntitySliceHtml(options: RenderEntitySliceHtmlOptions): string {
  const { nonce, entityLabel, slice, grouped, erMermaid, sliceMermaid, notice } = options;
  const stats = grouped.stats;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; line-height: 1.45; }
h1 { font-size: 1.35em; }
h2 { font-size: 1.1em; border-bottom: 1px solid var(--vscode-panel-border); margin-top: 1.25rem; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0.75rem 0; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
.mermaid-box { background: var(--vscode-textCodeBlock-background); border: 1px solid var(--vscode-panel-border); padding: 0.75rem; font-family: var(--vscode-editor-font-family); font-size: 0.85em; white-space: pre-wrap; overflow-x: auto; max-height: 200px; }
.slice-group { margin-bottom: 1rem; }
table { width: 100%; border-collapse: collapse; font-size: 0.88em; }
th, td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--vscode-panel-border); }
.loc-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
.muted { color: var(--vscode-descriptionForeground); }
.notice { color: var(--vscode-editorWarning-foreground); }
</style>
</head>
<body>
<h1>Entity slice: ${escapeHtml(entityLabel)}</h1>
${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
<div class="toolbar">
  <button type="button" id="btn-refresh" class="action-btn">Refresh</button>
  <button type="button" id="btn-copy-er" class="action-btn">Copy ER Mermaid</button>
  <button type="button" id="btn-copy-slice" class="action-btn">Copy slice Mermaid</button>
</div>
<p class="muted">Grouped graph: ${escapeHtml(String(stats.nodeCount))} nodes, ${escapeHtml(String(stats.edgeCount))} edges (depth ${escapeHtml(String(stats.depth))})</p>
<section><h2>Slice by module</h2>${renderSliceGroups(slice)}</section>
<section><h2>Grouped entity relations</h2>${renderGroupedEdges(grouped.edges)}</section>
<section><h2>ER diagram (Mermaid)</h2><pre class="mermaid-box">${escapeHtml(erMermaid)}</pre></section>
<section><h2>Slice diagram (Mermaid)</h2><pre class="mermaid-box">${escapeHtml(sliceMermaid)}</pre></section>
<script type="application/json" id="slice-meta">${jsonForScript({ entityId: slice.entityId })}</script>
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  document.body.addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('loc-link')) {
      e.preventDefault();
      vscode.postMessage({ type: 'openLocation', file: t.getAttribute('data-file'), line: Number(t.getAttribute('data-line')) });
    }
  });
  const refresh = document.getElementById('btn-refresh');
  if (refresh) refresh.addEventListener('click', function() { vscode.postMessage({ type: 'refresh' }); });
  document.getElementById('btn-copy-er').addEventListener('click', function() { vscode.postMessage({ type: 'copyErMermaid' }); });
  document.getElementById('btn-copy-slice').addEventListener('click', function() { vscode.postMessage({ type: 'copySliceMermaid' }); });
})();
</script>
</body>
</html>`;
}

export function renderEntitySliceErrorHtml(nonce: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">body { font-family: var(--vscode-font-family); padding: 1rem; color: var(--vscode-foreground); }</style>
</head>
<body><h1>Entity slice</h1><p>${escapeHtml(message)}</p></body>
</html>`;
}