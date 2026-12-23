import type { RoleHeatMatrix, RoleHeatMatrixEntityRow, RoleHeatGrantState } from '@jmix-navigator/core';

import { escapeHtml } from '../entity-card/render-entity-card-html.js';

export interface RenderRoleHeatMatrixHtmlOptions {
  nonce: string;
  notice?: string;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const GRANT_LABELS: Record<RoleHeatGrantState, string> = {
  explicit: 'explicit',
  inherited: 'inherited',
  wildcard: 'wildcard *',
  none: 'no grant —',
  unknown: 'unknown ?',
};

function chipClass(state: RoleHeatGrantState): string {
  return `grant-${state}`;
}

function crudChips(
  create: RoleHeatGrantState,
  read: RoleHeatGrantState,
  update: RoleHeatGrantState,
  del: RoleHeatGrantState,
  entityId: string,
  roleId: string,
  evidenceJson: string,
): string {
  const parts = [
    { letter: 'C', state: create },
    { letter: 'R', state: read },
    { letter: 'U', state: update },
    { letter: 'D', state: del },
  ];
  return parts
    .map(
      (p) =>
        `<button type="button" class="crud-chip ${chipClass(p.state)}" data-entity-id="${escapeHtml(entityId)}" data-role-id="${escapeHtml(roleId)}" data-action="${escapeHtml(p.letter)}" data-evidence="${escapeHtml(evidenceJson)}" title="${escapeHtml(GRANT_LABELS[p.state])}">${escapeHtml(p.letter)}</button>`,
    )
    .join('');
}

function viewChip(
  state: RoleHeatGrantState,
  viewId: string,
  roleId: string,
  evidenceJson: string,
): string {
  return `<button type="button" class="view-chip ${chipClass(state)}" data-view-id="${escapeHtml(viewId)}" data-role-id="${escapeHtml(roleId)}" data-evidence="${escapeHtml(evidenceJson)}" title="${escapeHtml(GRANT_LABELS[state])}">VIEW</button>`;
}

function rlBadge(count: number, entityId: string, roleId: string): string {
  if (count <= 0) {
    return '';
  }
  return `<span class="rl-badge" data-entity-id="${escapeHtml(entityId)}" data-role-id="${escapeHtml(roleId)}" title="Row-level restrictions">RL${count > 1 ? count : ''}</span>`;
}

function renderEntityTable(matrix: RoleHeatMatrix): string {
  if (matrix.entities.length === 0) {
    return '<p class="muted">(no entities)</p>';
  }
  const headerRoles = matrix.roles
    .map(
      (r) =>
        `<th scope="col" class="role-col" data-role-id="${escapeHtml(r.id)}" title="${escapeHtml(r.parents.length ? `extends: ${r.parents.join(', ')}` : '')}"><span class="role-code">${escapeHtml(r.code)}</span><span class="role-kind">${escapeHtml(r.kind)}</span></th>`,
    )
    .join('');
  const rows = matrix.entities.map((row) => renderEntityRow(row, matrix)).join('');
  return `<div class="table-wrap"><table class="heat-table" id="entity-table"><thead><tr><th scope="col" class="row-label">Entity</th>${headerRoles}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderEntityRow(row: RoleHeatMatrixEntityRow, matrix: RoleHeatMatrix): string {
  const label = row.entityName ? `${row.entityFqn} (${row.entityName})` : row.entityFqn;
  const cells = matrix.roles
    .map((role) => {
      const cell = row.cells[role.id];
      if (!cell) {
        return '<td class="heat-cell">—</td>';
      }
      const ev = JSON.stringify({
        create: cell.create,
        read: cell.read,
        update: cell.update,
        delete: cell.delete,
        rowLevel: cell.rowLevelRestrictions,
        attrCount: cell.attributePoliciesCount,
      });
      const chips = crudChips(
        cell.create.state,
        cell.read.state,
        cell.update.state,
        cell.delete.state,
        row.entityId,
        role.id,
        ev,
      );
      const rl = rlBadge(cell.rowLevelRestrictions.length, row.entityId, role.id);
      const attr =
        cell.attributePoliciesCount > 0
          ? `<span class="attr-count" title="Attribute policies">${cell.attributePoliciesCount} attr</span>`
          : '';
      return `<td class="heat-cell" data-entity-id="${escapeHtml(row.entityId)}" data-role-id="${escapeHtml(role.id)}">${chips}${rl}${attr}</td>`;
    })
    .join('');
  return `<tr data-entity-label="${escapeHtml(label.toLowerCase())}"><th scope="row" class="row-label">${escapeHtml(label)}</th>${cells}</tr>`;
}

function renderViewTable(matrix: RoleHeatMatrix): string {
  if (matrix.views.length === 0) {
    return '<p class="muted">(no views)</p>';
  }
  const headerRoles = matrix.roles
    .map(
      (r) =>
        `<th scope="col" class="role-col" data-role-id="${escapeHtml(r.id)}">${escapeHtml(r.code)}</th>`,
    )
    .join('');
  const rows = matrix.views
    .map((row) => {
      const cells = matrix.roles
        .map((role) => {
          const cell = row.cells[role.id];
          const state = cell?.viewGrant.state ?? 'none';
          const ev = JSON.stringify({ viewGrant: cell?.viewGrant });
          return `<td class="heat-cell" data-view-id="${escapeHtml(row.viewId)}" data-role-id="${escapeHtml(role.id)}">${viewChip(state, row.viewId, role.id, ev)}</td>`;
        })
        .join('');
      return `<tr data-view-label="${escapeHtml(row.viewId.toLowerCase())}"><th scope="row" class="row-label">${escapeHtml(row.viewId)}</th>${cells}</tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="heat-table" id="view-table"><thead><tr><th scope="row" class="row-label">View</th>${headerRoles}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function buildRoleHeatMatrixWebviewPayload(matrix: RoleHeatMatrix): RoleHeatMatrix {
  return matrix;
}

export function renderRoleHeatMatrixHtml(
  matrix: RoleHeatMatrix | undefined,
  options: RenderRoleHeatMatrixHtmlOptions,
): string {
  const { nonce, notice } = options;

  if (!matrix) {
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
<h1>Role Heat Matrix</h1>
<p class="muted">${escapeHtml(notice ?? 'Scan not ready.')}</p>
</body>
</html>`;
  }

  const payload = buildRoleHeatMatrixWebviewPayload(matrix);
  const legend = Object.entries(GRANT_LABELS)
    .map(
      ([state, label]) =>
        `<span class="legend-item"><span class="legend-swatch ${chipClass(state as RoleHeatGrantState)}"></span>${escapeHtml(label)}</span>`,
    )
    .join(' ');

  const body = `
<header class="matrix-header">
  <h1>Role Heat Matrix</h1>
  <div class="disclaimer" role="note">${escapeHtml(matrix.disclaimer)}</div>
  ${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}
  <div class="toolbar">
    <button type="button" id="btn-refresh" class="action-btn">Refresh</button>
    <label class="filter-label">Scope
      <select id="scope-filter">
        <option value="ALL">All</option>
        <option value="UI">UI</option>
        <option value="API">API</option>
      </select>
    </label>
    <label class="filter-label"><input type="search" id="search-filter" placeholder="Filter rows…" /></label>
    <label class="toggle"><input type="checkbox" id="wildcard-toggle" checked /> Highlight wildcard grants</label>
  </div>
  <div class="tabs" role="tablist">
    <button type="button" class="tab active" data-tab="entities" role="tab" aria-selected="true">Entities (C / R / U / D)</button>
    <button type="button" class="tab" data-tab="views" role="tab" aria-selected="false">Views (VIEW)</button>
  </div>
  <div class="legend" aria-label="Grant legend">${legend} <span class="legend-item"><span class="rl-swatch"></span>RL row-level restriction</span></div>
</header>
<div class="layout">
  <section id="panel-entities" class="tab-panel" role="tabpanel">${renderEntityTable(matrix)}</section>
  <section id="panel-views" class="tab-panel hidden" role="tabpanel" hidden>${renderViewTable(matrix)}</section>
  <aside class="evidence-panel" id="evidence-panel" hidden>
    <h2>Evidence</h2>
    <p id="evidence-title" class="muted">Select a cell chip.</p>
    <ul id="evidence-list"></ul>
  </aside>
</div>
<script type="application/json" id="role-heat-matrix-data">${jsonForScript(payload)}</script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; line-height: 1.45; margin: 0; }
h1 { font-size: 1.35em; margin: 0 0 0.5rem; }
h2 { font-size: 1.1em; margin: 0 0 0.5rem; }
.disclaimer { background: var(--vscode-inputValidation-warningBackground); border: 1px solid var(--vscode-inputValidation-warningBorder); color: var(--vscode-foreground); padding: 0.5rem 0.75rem; border-radius: 4px; margin: 0.5rem 0 0.75rem; font-size: 0.92em; }
.toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; margin: 0.5rem 0; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
.action-btn:hover { background: var(--vscode-button-hoverBackground); }
.tabs { display: flex; gap: 0.25rem; margin: 0.75rem 0 0.5rem; }
.tab { background: var(--vscode-editor-inactiveSelectionBackground); border: 1px solid var(--vscode-panel-border); color: inherit; padding: 0.35rem 0.75rem; cursor: pointer; }
.tab.active { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
.legend { display: flex; flex-wrap: wrap; gap: 0.35rem 0.75rem; font-size: 0.85em; margin-bottom: 0.75rem; }
.legend-item { display: inline-flex; align-items: center; gap: 0.25rem; }
.legend-swatch { width: 0.85rem; height: 0.85rem; border-radius: 2px; display: inline-block; }
.rl-swatch { width: 0.85rem; height: 0.85rem; border-radius: 2px; display: inline-block; background: var(--vscode-editorWarning-foreground); opacity: 0.35; }
.layout { display: grid; grid-template-columns: 1fr min(300px, 32%); gap: 1rem; align-items: start; }
.evidence-panel { border-left: 1px solid var(--vscode-panel-border); padding-left: 1rem; position: sticky; top: 0; max-height: 100vh; overflow: auto; }
.evidence-panel[hidden] { display: none; }
.tab-panel.hidden { display: none; }
.table-wrap { overflow: auto; max-height: 70vh; }
.heat-table { border-collapse: collapse; font-size: 0.82em; min-width: 100%; }
.heat-table th, .heat-table td { border: 1px solid var(--vscode-panel-border); padding: 0.25rem 0.35rem; vertical-align: middle; }
.row-label { text-align: left; white-space: nowrap; font-weight: 500; position: sticky; left: 0; background: var(--vscode-editor-background); z-index: 1; }
.role-col { text-align: center; min-width: 4.5rem; }
.role-code { display: block; font-weight: 600; }
.role-kind { font-size: 0.75em; color: var(--vscode-descriptionForeground); }
.heat-cell { text-align: center; }
.crud-chip, .view-chip { font-size: 0.72em; padding: 0.1rem 0.25rem; margin: 0.05rem; border-radius: 3px; border: 1px solid transparent; cursor: pointer; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
.grant-explicit { background: #2ea043; color: #fff; }
.grant-inherited { background: #1f6feb; color: #fff; }
.grant-wildcard { background: #9e6a03; color: #fff; }
.grant-none { opacity: 0.45; }
.grant-unknown { background: #8957e5; color: #fff; }
.wildcard-dimmed .grant-wildcard { opacity: 0.35; }
.rl-badge { font-size: 0.65em; background: var(--vscode-editorWarning-foreground); color: var(--vscode-editor-background); padding: 0.05rem 0.2rem; border-radius: 3px; margin-left: 0.15rem; cursor: pointer; }
.attr-count { font-size: 0.65em; color: var(--vscode-descriptionForeground); display: block; }
.evidence-link { color: var(--vscode-textLink-foreground); cursor: pointer; text-decoration: underline; background: none; border: none; font: inherit; padding: 0; }
.muted { color: var(--vscode-descriptionForeground); }
.notice { color: var(--vscode-editorWarning-foreground); }
.filter-label { font-size: 0.9em; }
tr.filtered-out { display: none; }
.role-col.filtered-out, .heat-cell.filtered-out { display: none; }
</style>
</head>
<body>
${body}
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  const dataEl = document.getElementById('role-heat-matrix-data');
  const matrix = dataEl ? JSON.parse(dataEl.textContent || '{}') : {};

  function setTab(name) {
    document.querySelectorAll('.tab').forEach(function(btn) {
      const active = btn.getAttribute('data-tab') === name;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.getElementById('panel-entities').classList.toggle('hidden', name !== 'entities');
    document.getElementById('panel-entities').hidden = name !== 'entities';
    document.getElementById('panel-views').classList.toggle('hidden', name !== 'views');
    document.getElementById('panel-views').hidden = name !== 'views';
  }

  document.querySelectorAll('.tab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      setTab(btn.getAttribute('data-tab') || 'entities');
    });
  });

  document.getElementById('btn-refresh').addEventListener('click', function() {
    vscode.postMessage({ type: 'refresh' });
  });

  document.getElementById('wildcard-toggle').addEventListener('change', function(e) {
    document.body.classList.toggle('wildcard-dimmed', !e.target.checked);
  });

  function applySearch() {
    const q = (document.getElementById('search-filter').value || '').trim().toLowerCase();
    document.querySelectorAll('#panel-entities tbody tr, #panel-views tbody tr').forEach(function(row) {
      const label = row.getAttribute('data-entity-label') || row.getAttribute('data-view-label') || '';
      row.classList.toggle('filtered-out', q.length > 0 && !label.includes(q));
    });
  }
  document.getElementById('search-filter').addEventListener('input', applySearch);

  document.getElementById('scope-filter').addEventListener('change', function(e) {
    const scope = e.target.value;
    const roles = Array.isArray(matrix.roles) ? matrix.roles : [];
  const allowed = new Set(roles.filter(function(r) {
      if (scope === 'ALL') return true;
      if (r.scope === 'ALL' || r.scope === 'unknown') return true;
      return r.scope === scope;
    }).map(function(r) { return r.id; }));
    document.querySelectorAll('.role-col, .heat-cell').forEach(function(el) {
      const roleId = el.getAttribute('data-role-id');
      if (!roleId) return;
      el.classList.toggle('filtered-out', !allowed.has(roleId));
    });
  });

  const panel = document.getElementById('evidence-panel');
  const titleEl = document.getElementById('evidence-title');
  const listEl = document.getElementById('evidence-list');

  function openLoc(file, line) {
    vscode.postMessage({ type: 'openLocation', file: file, line: line });
  }

  function showEvidence(label, items) {
    panel.hidden = false;
    titleEl.textContent = label;
    listEl.innerHTML = '';
    items.forEach(function(item) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'evidence-link';
      btn.textContent = item.file + ':' + item.line + (item.extra ? ' — ' + item.extra : '');
      btn.addEventListener('click', function() { openLoc(item.file, item.line); });
      li.appendChild(btn);
      listEl.appendChild(li);
    });
  }

  document.body.addEventListener('click', function(ev) {
    const chip = ev.target.closest('.crud-chip, .view-chip, .rl-badge');
    if (!chip) return;
    const evidenceRaw = chip.getAttribute('data-evidence');
    if (chip.classList.contains('rl-badge')) {
      const entityId = chip.getAttribute('data-entity-id');
      const roleId = chip.getAttribute('data-role-id');
      const entityRow = (matrix.entities || []).find(function(e) { return e.entityId === entityId; });
      const cell = entityRow && entityRow.cells ? entityRow.cells[roleId] : null;
      const rl = cell && cell.rowLevelRestrictions ? cell.rowLevelRestrictions : [];
      showEvidence('Row-level restrictions', rl.map(function(r) {
        return { file: r.file, line: r.line, extra: r.kind + ' (' + r.roleCode + ')' };
      }));
      return;
    }
    if (!evidenceRaw) return;
    let parsed;
    try { parsed = JSON.parse(evidenceRaw); } catch { return; }
    const items = [];
    if (chip.classList.contains('view-chip') && parsed.viewGrant && parsed.viewGrant.evidence) {
      const ev = parsed.viewGrant.evidence;
      items.push({ file: ev.file, line: ev.line, extra: parsed.viewGrant.state });
    } else if (chip.classList.contains('crud-chip')) {
      const action = chip.getAttribute('data-action');
      const keyMap = { C: 'create', R: 'read', U: 'update', D: 'delete' };
      const key = keyMap[action];
      const grant = key && parsed[key];
      if (grant && grant.evidence) {
        items.push({ file: grant.evidence.file, line: grant.evidence.line, extra: grant.state + (grant.evidence.viaRoleCode ? ' via ' + grant.evidence.viaRoleCode : '') });
      }
      if (parsed.rowLevel && parsed.rowLevel.length) {
        parsed.rowLevel.forEach(function(r) {
          items.push({ file: r.file, line: r.line, extra: 'RL ' + r.kind });
        });
      }
    }
    if (items.length === 0) return;
    showEvidence(chip.textContent || 'Evidence', items);
    if (items[0]) {
      openLoc(items[0].file, items[0].line);
    }
  });
})();
</script>
</body>
</html>`;
}