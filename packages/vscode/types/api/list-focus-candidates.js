"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listFocusCandidatesFromScan = listFocusCandidatesFromScan;
const core_1 = require("@jmix-navigator/core");
function isWildcardRoleHidden(scan, roleId) {
    for (const p of scan.roleEntityPolicies) {
        if (p.roleId === roleId && p.wildcardEntity) {
            return true;
        }
    }
    for (const p of scan.roleEntityAttributePolicies) {
        if (p.roleId === roleId && p.wildcardEntity) {
            return true;
        }
    }
    for (const p of scan.roleViewPolicies) {
        if (p.roleId === roleId && p.wildcardViews) {
            return true;
        }
    }
    for (const p of scan.roleMenuPolicies) {
        if (p.roleId === roleId && p.wildcardMenus) {
            return true;
        }
    }
    return false;
}
/** Matches {@link buildProjectGraph} / focus-graph view indexing (skips synthetic descriptor ids). */
function isFocusGraphView(view) {
    return Boolean(view.viewId && !view.viewId.startsWith('descriptor:') && !view.viewId.startsWith('controller:'));
}
/**
 * Lists focus targets using the same stable node ids as `buildFocusGraph` / `buildFocusAdjacency`.
 */
function listFocusCandidatesFromScan(scan) {
    const out = [];
    for (const mod of [...scan.modules].sort((a, b) => a.name.localeCompare(b.name))) {
        out.push({
            id: (0, core_1.moduleNodeId)(mod.name),
            label: mod.name,
            kind: 'module',
        });
    }
    for (const e of [...scan.entities].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
        out.push({
            id: e.id,
            label: e.entityName || e.fqn,
            kind: 'entity',
        });
    }
    for (const v of [...scan.views].filter(isFocusGraphView).sort((a, b) => a.viewId.localeCompare(b.viewId))) {
        out.push({
            id: v.id,
            label: v.viewId,
            kind: 'view',
        });
    }
    for (const r of [...scan.roles].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
        if (isWildcardRoleHidden(scan, r.id)) {
            continue;
        }
        out.push({
            id: r.id,
            label: r.code || r.fqn,
            kind: 'role',
        });
    }
    for (const b of [...scan.beans].sort((a, c) => a.fqn.localeCompare(c.fqn))) {
        out.push({
            id: b.id,
            label: b.fqn,
            kind: 'service',
        });
    }
    for (const cs of [...scan.liquibaseChangesets].sort((a, b) => {
        const file = a.file.localeCompare(b.file);
        return file !== 0 ? file : a.changesetId.localeCompare(b.changesetId);
    })) {
        out.push({
            id: cs.id,
            label: `${cs.changesetId} (${cs.author})`,
            kind: 'changeset',
        });
    }
    return out;
}
//# sourceMappingURL=list-focus-candidates.js.map