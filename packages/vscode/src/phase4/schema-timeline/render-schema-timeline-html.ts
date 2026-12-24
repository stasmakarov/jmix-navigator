import type { SchemaChronologyResult } from '@jmix-navigator/core';

import { cspMetaContent, escapeHtml, jsonForScript } from '../../webview/html-utils.js';

export type SchemaTimelineActiveTab = 'schema' | 'changes';

export interface RenderSchemaTimelineHtmlOptions {
  nonce: string;
  chronology?: SchemaChronologyResult;
  gitMarkdown?: string;
  gitError?: string;
  baseRef: string;
  headRef: string;
  notice?: string;
  /** Which tab is visible on first paint (`changes` = Git Changes). */
  activeTab?: SchemaTimelineActiveTab;
}

function locLink(file: string, line: number): string {
  return `<a href="#" class="loc-link" data-file="${escapeHtml(file)}" data-line="${String(line)}">${escapeHtml(file)}:${line}</a>`;
}

function renderChronology(ch: SchemaChronologyResult, schemaActive: boolean): string {
  const tableFilter = `<label>Table filter <input type="search" id="table-filter" placeholder="table name…" /></label>`;
  const tables = ch.tables
    .map((t) => {
      const css = `table-block`;
      const csRows = t.changesets
        .map(
          (cs) =>
            `<li><code>${escapeHtml(cs.changesetId)}</code> / ${escapeHtml(cs.author)} ${cs.partial ? '<span class="badge warn">partial</span>' : ''} — ${locLink(cs.changelogFile, 1)}</li>`,
        )
        .join('');
      return `<article class="${css}" data-table="${escapeHtml(t.tableName)}"><h3>${escapeHtml(t.displayTableName || t.tableName)}</h3><ul>${csRows || '<li class="muted">(no changesets)</li>'}</ul></article>`;
    })
    .join('');
  const global = ch.orderedChangesets
    .slice(0, 200)
    .map(
      (cs, i) =>
        `<li data-idx="${i}"><span class="muted">${String(i + 1)}.</span> <code>${escapeHtml(cs.changesetId)}</code> — ${locLink(cs.changelogFile, 1)}</li>`,
    )
    .join('');
  return `
<section id="tab-schema" class="tab-panel${schemaActive ? ' active' : ''}">
  <h2>Schema timeline</h2>
  ${ch.partial ? `<p class="notice">Partial chronology: ${escapeHtml(ch.partialReasons.join(', '))}</p>` : ''}
  <div class="toolbar">${tableFilter}</div>
  <h3>Per-table evolution</h3>
  <div id="table-list">${tables}</div>
  <h3>Ordered changesets (global)</h3>
  <ol class="changeset-list">${global}</ol>
</section>`;
}

function renderGitTab(
  markdown: string | undefined,
  error: string | undefined,
  baseRef: string,
  headRef: string,
  gitActive: boolean,
): string {
  return `
<section id="tab-git" class="tab-panel${gitActive ? ' active' : ''}" data-tab-panel="changes">
  <h2>Git semantic diff</h2>
  <form id="git-form" class="toolbar">
    <label>Base ref <input name="baseRef" id="base-ref" value="${escapeHtml(baseRef)}" /></label>
    <label>Head ref <input name="headRef" id="head-ref" value="${escapeHtml(headRef)}" /></label>
    <button type="submit" class="action-btn">Compare</button>
    <button type="button" id="btn-copy-md" class="action-btn">Copy Markdown</button>
  </form>
  ${error ? `<p class="notice">${escapeHtml(error)}</p>` : ''}
  <pre class="md-box" id="git-md">${escapeHtml(markdown ?? '(run compare)')}</pre>
</section>`;
}

export function renderSchemaTimelineHtml(options: RenderSchemaTimelineHtmlOptions): string {
  const { nonce, chronology, gitMarkdown, gitError, baseRef, headRef, notice, activeTab = 'schema' } =
    options;
  const schemaActive = activeTab === 'schema';
  const gitActive = activeTab === 'changes';

  if (!chronology) {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">body{font-family:var(--vscode-font-family);padding:1rem;}</style></head>
<body><h1>Schema timeline</h1><p>${escapeHtml(notice ?? 'Not ready')}</p></body></html>`;
  }

  const payload = { gitMarkdown: gitMarkdown ?? '' };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspMetaContent(nonce)}">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; margin: 0; }
.tabs { display: flex; gap: 0.5rem; margin-bottom: 1rem; }
.tab-btn { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: none; padding: 0.4rem 0.85rem; cursor: pointer; }
.tab-btn.active { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
.tab-panel { display: none; }
.tab-panel.active { display: block; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin: 0.75rem 0; }
input { background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); padding: 0.3rem 0.5rem; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; }
.md-box { background: var(--vscode-textCodeBlock-background); border: 1px solid var(--vscode-panel-border); padding: 0.75rem; white-space: pre-wrap; max-height: 480px; overflow: auto; font-size: 0.85em; }
.badge.warn { background: var(--vscode-inputValidation-warningBackground); }
.loc-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
.muted { color: var(--vscode-descriptionForeground); }
.notice { color: var(--vscode-editorWarning-foreground); }
.table-block.hidden { display: none; }
</style>
</head>
<body>
<h1>Schema timeline &amp; git changes</h1>
${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
<nav class="tabs">
  <button type="button" class="tab-btn${schemaActive ? ' active' : ''}" data-tab="tab-schema">Schema timeline</button>
  <button type="button" class="tab-btn${gitActive ? ' active' : ''}" data-tab="tab-git" data-tab-kind="changes">Git changes</button>
</nav>
${renderChronology(chronology, schemaActive)}
${renderGitTab(gitMarkdown, gitError, baseRef, headRef, gitActive)}
<script type="application/json" id="schema-meta">${jsonForScript(payload)}</script>
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  document.querySelectorAll('.tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      const id = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.toggle('active', b === btn); });
      document.querySelectorAll('.tab-panel').forEach(function(p) { p.classList.toggle('active', p.id === id); });
    });
  });
  const filter = document.getElementById('table-filter');
  if (filter) filter.addEventListener('input', function() {
    const q = filter.value.toLowerCase();
    document.querySelectorAll('.table-block').forEach(function(el) {
      const name = (el.getAttribute('data-table') || '').toLowerCase();
      el.classList.toggle('hidden', q && name.indexOf(q) < 0);
    });
  });
  document.body.addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('loc-link')) {
      e.preventDefault();
      vscode.postMessage({ type: 'openLocation', file: t.getAttribute('data-file'), line: Number(t.getAttribute('data-line')) });
    }
  });
  const form = document.getElementById('git-form');
  if (form) form.addEventListener('submit', function(e) {
    e.preventDefault();
    const base = document.getElementById('base-ref').value;
    const head = document.getElementById('head-ref').value;
    vscode.postMessage({ type: 'compareGit', baseRef: base, headRef: head });
  });
  document.getElementById('btn-copy-md').addEventListener('click', function() {
    vscode.postMessage({ type: 'copyGitMarkdown' });
  });
  document.getElementById('btn-refresh') && document.getElementById('btn-refresh').addEventListener('click', function() {
    vscode.postMessage({ type: 'refresh' });
  });
})();
</script>
</body>
</html>`;
}