import type {
  ModuleConflict,
  ModuleCoupling,
  ModuleFinding,
  ModuleMapModule,
  ModuleMapResult,
} from '@jmix-navigator/core';

import { escapeHtml } from '../entity-card/render-entity-card-html.js';
import { MODULE_EDGE_KINDS, primaryCouplingKind } from './module-map-edge-kinds.js';

export interface RenderModuleMapHtmlOptions {
  nonce: string;
  notice?: string;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function locLink(file: string, line: number, label?: string): string {
  const text = label ?? `${file}:${line}`;
  return `<a href="#" class="loc-link" data-file="${escapeHtml(file)}" data-line="${String(line)}">${escapeHtml(text)}</a>`;
}

function roleBadge(role: string): string {
  return `<span class="badge role-${escapeHtml(role)}">${escapeHtml(role)}</span>`;
}

function sizesText(sizes: ModuleMapModule['sizes']): string {
  return `e${sizes.entities} v${sizes.views} s${sizes.services} lb${sizes.liquibase}`;
}

function kindBadges(countsByKind: ModuleCoupling['countsByKind']): string {
  const parts: string[] = [];
  for (const kind of MODULE_EDGE_KINDS) {
    const count = countsByKind[kind];
    if (count) {
      parts.push(
        `<span class="kind-chip kind-${escapeHtml(kind)}">${escapeHtml(kind)}:${count}</span>`,
      );
    }
  }
  return parts.join(' ');
}

function renderBuildsSection(map: ModuleMapResult): string {
  const modulesByBuild = new Map<string, ModuleMapModule[]>();
  for (const mod of map.modules) {
    const list = modulesByBuild.get(mod.buildId) ?? [];
    list.push(mod);
    modulesByBuild.set(mod.buildId, list);
  }
  const buildsSorted = [...map.builds].sort((a, b) => a.id.localeCompare(b.id));
  const blocks: string[] = [];
  for (const build of buildsSorted) {
    const mods = (modulesByBuild.get(build.id) ?? []).sort((a, b) => a.id.localeCompare(b.id));
    const dirLabel = build.dir === '.' ? '.' : build.dir;
    const meta: string[] = [];
    if (build.bomVersion) {
      meta.push(`bom ${escapeHtml(build.bomVersion)}`);
    }
    if (build.jmixPluginVersion) {
      meta.push(`plugin ${escapeHtml(build.jmixPluginVersion)}`);
    }
    const modRows =
      mods.length === 0
        ? '<p class="muted">(no modules)</p>'
        : `<ul class="module-list">${mods
            .map(
              (m) =>
                `<li data-module-id="${escapeHtml(m.id)}" data-role="${escapeHtml(m.role)}"><strong>${escapeHtml(m.name)}</strong> ${roleBadge(m.role)} <span class="muted sizes">${escapeHtml(sizesText(m.sizes))}</span><br/><span class="muted">${escapeHtml(m.projectPath)}</span></li>`,
            )
            .join('')}</ul>`;
    blocks.push(
      `<article class="build-block" data-build-id="${escapeHtml(build.id)}"><h3>${escapeHtml(dirLabel)}</h3><p class="muted build-meta">${meta.join(' · ') || '—'}</p>${modRows}</article>`,
    );
  }
  return blocks.join('');
}

function renderCouplingsTable(couplings: ModuleCoupling[]): string {
  if (couplings.length === 0) {
    return '<p class="muted">(no couplings)</p>';
  }
  const sorted = [...couplings].sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
  const rows = sorted
    .map((c, index) => {
      const primary = primaryCouplingKind(c.countsByKind);
      return `<tr class="coupling-row" data-row="${index}" data-primary-kind="${escapeHtml(primary)}" data-kinds="${escapeHtml(MODULE_EDGE_KINDS.filter((k) => (c.countsByKind[k] ?? 0) > 0).join(','))}">
<td>${escapeHtml(c.from)}</td>
<td>${escapeHtml(c.to)}</td>
<td>${kindBadges(c.countsByKind)}</td>
<td>${escapeHtml(String(c.totalCount))}</td>
</tr>`;
    })
    .join('');
  return `<table class="couplings"><thead><tr><th>From</th><th>To</th><th>Kinds</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderConflicts(conflicts: ModuleConflict[]): string {
  if (conflicts.length === 0) {
    return '<p class="muted">(none)</p>';
  }
  const sorted = [...conflicts].sort(
    (a, b) =>
      a.appModuleId.localeCompare(b.appModuleId) ||
      a.kind.localeCompare(b.kind) ||
      a.symbol.localeCompare(b.symbol),
  );
  return `<ul class="conflict-list">${sorted
    .map((c) => {
      const candidates = c.candidates
        .map((cand) => {
          const ev =
            cand.evidence.length > 0
              ? cand.evidence.map((e) => locLink(e.file, e.line, `${e.file}:${e.line}`)).join(', ')
              : '';
          return `<li><code>${escapeHtml(cand.moduleId)}</code>${ev ? ` — ${ev}` : ''}</li>`;
        })
        .join('');
      return `<li class="conflict-item"><strong>${escapeHtml(c.kind)}</strong> <code>${escapeHtml(c.symbol)}</code> in <code>${escapeHtml(c.appModuleId)}</code> <span class="conflict-flag">ambiguous (no winner)</span><ul>${candidates}</ul></li>`;
    })
    .join('')}</ul>`;
}

function renderFindings(findings: ModuleFinding[]): string {
  if (findings.length === 0) {
    return '<p class="muted">(none)</p>';
  }
  const sorted = [...findings].sort((a, b) => a.kind.localeCompare(b.kind));
  return `<ul class="finding-list">${sorted
    .map((f) => {
      const ev =
        f.evidence.length > 0
          ? `<ul>${f.evidence
              .map(
                (e) =>
                  `<li>${locLink(e.file, e.line, `${e.file}:${e.line}`)} — ${escapeHtml(e.detail)}</li>`,
              )
              .join('')}</ul>`
          : '';
      return `<li><span class="finding-kind finding-${escapeHtml(f.kind)}">${escapeHtml(f.kind)}</span> ${escapeHtml(f.message)}${ev}</li>`;
    })
    .join('')}</ul>`;
}

export function buildModuleMapWebviewPayload(map: ModuleMapResult): {
  builds: ModuleMapResult['builds'];
  modules: ModuleMapResult['modules'];
  couplings: ModuleCoupling[];
  conflicts: ModuleConflict[];
  findings: ModuleFinding[];
  edgeKinds: typeof MODULE_EDGE_KINDS;
} {
  return {
    builds: map.builds,
    modules: map.modules,
    couplings: map.couplings,
    conflicts: map.conflicts,
    findings: map.findings,
    edgeKinds: MODULE_EDGE_KINDS,
  };
}

export function renderModuleMapHtml(
  map: ModuleMapResult | undefined,
  options: RenderModuleMapHtmlOptions,
): string {
  const { nonce, notice } = options;

  if (!map) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; }
.muted { color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
<h1>Module Map</h1>
<p class="muted">${escapeHtml(notice ?? 'Scan not ready.')}</p>
</body>
</html>`;
  }

  const payload = buildModuleMapWebviewPayload(map);
  const filterChips = MODULE_EDGE_KINDS.map(
    (kind) =>
      `<label class="filter-chip"><input type="checkbox" class="kind-filter" data-kind="${escapeHtml(kind)}" checked /> ${escapeHtml(kind)}</label>`,
  ).join('');

  const body = `
<header class="map-header">
  <h1>Module Map</h1>
  ${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
  <div class="toolbar">
    <button type="button" id="btn-refresh" class="action-btn">Refresh</button>
    <button type="button" id="btn-copy-mermaid" class="action-btn">Copy Mermaid</button>
    <button type="button" id="btn-open-mermaid" class="action-btn">Open Mermaid Document</button>
    <label class="toggle"><input type="checkbox" id="collapse-starters" /> Collapse starters</label>
  </div>
  <div class="filters" aria-label="Edge kind filters">${filterChips}</div>
</header>
<div class="layout">
  <main class="main-col">
    <section><h2>Modules by build</h2>${renderBuildsSection(map)}</section>
    <section><h2>Module couplings</h2>${renderCouplingsTable(map.couplings)}</section>
    <section><h2>Conflicts</h2>${renderConflicts(map.conflicts)}</section>
    <section><h2>Boundary findings</h2>${renderFindings(map.findings)}</section>
  </main>
  <aside class="evidence-panel" id="evidence-panel" hidden>
    <h2>Evidence</h2>
    <p id="evidence-title" class="muted">Select a coupling row.</p>
    <ul id="evidence-list"></ul>
  </aside>
</div>
<script type="application/json" id="module-map-data">${jsonForScript(payload)}</script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; line-height: 1.45; margin: 0; }
h1 { font-size: 1.35em; margin: 0 0 0.5rem; }
h2 { font-size: 1.1em; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 0.25rem; margin-top: 1.25rem; }
.badge { display: inline-block; font-size: 0.75em; padding: 0.1rem 0.45rem; border-radius: 4px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin: 0.75rem 0; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
.action-btn:hover { background: var(--vscode-button-hoverBackground); }
.filters { display: flex; flex-wrap: wrap; gap: 0.35rem 0.75rem; margin-bottom: 0.75rem; }
.filter-chip { font-size: 0.9em; cursor: pointer; }
.toggle { font-size: 0.9em; margin-left: 0.5rem; }
.layout { display: grid; grid-template-columns: 1fr min(320px, 35%); gap: 1rem; align-items: start; }
.evidence-panel { border-left: 1px solid var(--vscode-panel-border); padding-left: 1rem; position: sticky; top: 0; max-height: 100vh; overflow: auto; }
.evidence-panel[hidden] { display: none; }
table { width: 100%; border-collapse: collapse; font-size: 0.88em; }
th, td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--vscode-panel-border); vertical-align: top; }
.coupling-row { cursor: pointer; }
.coupling-row:hover { background: var(--vscode-list-hoverBackground); }
.coupling-row.selected { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
.kind-chip { display: inline-block; font-size: 0.8em; padding: 0.05rem 0.35rem; margin: 0.1rem 0.15rem 0.1rem 0; border-radius: 3px; border: 1px solid var(--vscode-panel-border); }
.kind-gradleDependsOn { border-color: #4e9a06; }
.kind-jmixDependsOn { border-color: #3465a4; }
.kind-replacesEntity { border-color: #c4a000; }
.kind-extends { border-color: #75507b; }
.kind-overridesView { border-color: #cc0000; }
.kind-implements { border-color: #06989a; }
.kind-listensTo { border-color: #f57900; }
.kind-menuToView { border-color: #204a87; }
.tr[data-primary-kind] .kind-chip { font-weight: 600; }
.build-block { margin-bottom: 1rem; }
.build-meta { margin: 0.15rem 0 0.5rem; }
.module-list { list-style: none; padding: 0; margin: 0; }
.module-list li { padding: 0.35rem 0; border-bottom: 1px solid var(--vscode-panel-border); }
.conflict-flag { color: var(--vscode-editorWarning-foreground); font-size: 0.9em; }
.finding-kind { font-weight: 600; }
.loc-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
.loc-link:hover { text-decoration: underline; }
.muted { color: var(--vscode-descriptionForeground); }
.notice { color: var(--vscode-editorWarning-foreground); }
li[data-role="starter"].hidden-by-collapse { display: none; }
</style>
</head>
<body>
${body}
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  const dataEl = document.getElementById('module-map-data');
  const payload = dataEl ? JSON.parse(dataEl.textContent || '{}') : {};
  const couplings = Array.isArray(payload.couplings) ? payload.couplings : [];

  function collapseStarters() {
    const el = document.getElementById('collapse-starters');
    return el && el.checked;
  }

  function activeKinds() {
    const set = new Set();
    document.querySelectorAll('.kind-filter').forEach(function(input) {
      if (input.checked && input.getAttribute('data-kind')) {
        set.add(input.getAttribute('data-kind'));
      }
    });
    return set;
  }

  function couplingVisible(row) {
    const kinds = (row.getAttribute('data-kinds') || '').split(',').filter(Boolean);
    const active = activeKinds();
    if (active.size === 0) return true;
    return kinds.some(function(k) { return active.has(k); });
  }

  function applyFilters() {
    document.querySelectorAll('.coupling-row').forEach(function(row) {
      row.style.display = couplingVisible(row) ? '' : 'none';
    });
    document.querySelectorAll('.module-list li').forEach(function(li) {
      if (!collapseStarters()) {
        li.classList.remove('hidden-by-collapse');
        return;
      }
      if (li.getAttribute('data-role') === 'starter') {
        li.classList.add('hidden-by-collapse');
      } else {
        li.classList.remove('hidden-by-collapse');
      }
    });
  }

  function showEvidence(index) {
    const panel = document.getElementById('evidence-panel');
    const title = document.getElementById('evidence-title');
    const list = document.getElementById('evidence-list');
    if (!panel || !title || !list) return;
    const c = couplings[index];
    if (!c) return;
    document.querySelectorAll('.coupling-row').forEach(function(r) {
      r.classList.toggle('selected', r.getAttribute('data-row') === String(index));
    });
    panel.hidden = false;
    title.textContent = c.from + ' → ' + c.to + ' (' + c.totalCount + ')';
    list.innerHTML = '';
    const evidence = Array.isArray(c.evidence) ? c.evidence : [];
    evidence.forEach(function(ev) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#';
      a.className = 'loc-link';
      a.setAttribute('data-file', String(ev.file || ''));
      a.setAttribute('data-line', String(ev.line || 1));
      a.textContent = String(ev.file || '') + ':' + String(ev.line || 1);
      li.appendChild(a);
      if (ev.detail) {
        const span = document.createElement('span');
        span.className = 'muted';
        span.textContent = ' — ' + String(ev.detail);
        li.appendChild(span);
      }
      list.appendChild(li);
    });
  }

  document.body.addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('loc-link')) {
      e.preventDefault();
      vscode.postMessage({ type: 'openLocation', file: t.getAttribute('data-file'), line: Number(t.getAttribute('data-line')) });
      return;
    }
    const row = t && t.closest ? t.closest('.coupling-row') : null;
    if (row) {
      const index = Number(row.getAttribute('data-row'));
      if (!Number.isNaN(index)) showEvidence(index);
    }
  });

  document.querySelectorAll('.kind-filter').forEach(function(input) {
    input.addEventListener('change', applyFilters);
  });
  const collapseEl = document.getElementById('collapse-starters');
  if (collapseEl) collapseEl.addEventListener('change', applyFilters);

  const refresh = document.getElementById('btn-refresh');
  if (refresh) refresh.addEventListener('click', function() { vscode.postMessage({ type: 'refresh' }); });
  const copyBtn = document.getElementById('btn-copy-mermaid');
  if (copyBtn) copyBtn.addEventListener('click', function() {
    vscode.postMessage({ type: 'copyMermaid', collapseStarters: collapseStarters() });
  });
  const openBtn = document.getElementById('btn-open-mermaid');
  if (openBtn) openBtn.addEventListener('click', function() {
    vscode.postMessage({ type: 'openMermaidDocument', collapseStarters: collapseStarters() });
  });

  applyFilters();
})();
</script>
</body>
</html>`;
}