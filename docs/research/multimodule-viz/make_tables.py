#!/usr/bin/env python3
"""model.json + findings.json -> Markdown table of module sizes.

Usage: make_tables.py [model.json] [findings.json] [tables_modules.md]
"""
import json, collections, sys
MODEL = sys.argv[1] if len(sys.argv) > 1 else 'model.json'
FIND = sys.argv[2] if len(sys.argv) > 2 else 'findings.json'
OUT = sys.argv[3] if len(sys.argv) > 3 else 'tables_modules.md'
M = json.load(open(MODEL)); F = json.load(open(FIND))
mods, sz = M['modules'], M['sizes']
out = []
out.append('| Build | Модуль | Роль | java main/test | LOC main | Entity (P/non-P/MSC) | View | XML-view/fragment | @Service | @Component | Repo | Interface | Role | Menu items | LB файлов/changeSet |')
out.append('|---|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|')
tot = collections.Counter()
for mid, m in mods.items():
    s = sz[mid]
    out.append('| %s | %s | %s | %d/%d | %d | %d/%d/%d | %d | %d/%d | %d | %d | %d | %d | %d | %d | %d/%d |' % (
        m['build'], m['name'], F['layers'][mid], s['javaFilesMain'], s['javaFilesTest'], s['locMain'],
        s['entitiesPersistent'], s['entitiesNonPersistent'], s['mappedSuperclass'], s['views'], s['viewXml'], s['fragmentXml'],
        s['services'], s['components'], s['repositories'], s['interfaces'], s['roles'], s['menuItems'], s['changelogFiles'], s['changeSets']))
    for k, v in s.items(): tot[k] += v
s = tot
out.append('| **Итого** | %d модулей | | **%d/%d** | **%d** | **%d/%d/%d** | **%d** | **%d/%d** | **%d** | **%d** | **%d** | **%d** | **%d** | **%d** | **%d/%d** |' % (
    len(mods), s['javaFilesMain'], s['javaFilesTest'], s['locMain'], s['entitiesPersistent'], s['entitiesNonPersistent'], s['mappedSuperclass'],
    s['views'], s['viewXml'], s['fragmentXml'], s['services'], s['components'], s['repositories'], s['interfaces'], s['roles'], s['menuItems'], s['changelogFiles'], s['changeSets']))
text = '\n'.join(out) + '\n'
open(OUT, 'w').write(text)
print(text, end='')
print('entities total', len(M['entities']),
      'main', sum(1 for e in M['entities'].values() if e['sourceSet']=='main'),
      'test', sum(1 for e in M['entities'].values() if e['sourceSet']=='test'))
print('views main', sum(1 for v in M['views'].values() if v['sourceSet']=='main'),
      'test', sum(1 for v in M['views'].values() if v['sourceSet']=='test'))
print('classes main', sum(1 for c in M['classes'].values() if c['sourceSet']=='main'))
print('gradle internal edges (non-test)', len({(e['from'],e['to']) for e in F['gradleEdges'] if not e['cfg'].startswith('test')}))
print('ref edges', M['refEdgesCount'], 'cross-module class refs main', sum(1 for r in M['crossRefs'] if r['ss']=='main'))
