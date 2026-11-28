#!/usr/bin/env python3
"""Reads model.json (extract_model.py) and computes findings -> findings.json (+ prints a digest)."""
import json, sys, collections, re
M = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'model.json'))
OUT = sys.argv[2] if len(sys.argv) > 2 else 'findings.json'
mods, cls, ents, views = M['modules'], M['classes'], M['entities'], M['views']
F = {}

def scc(nodes, edges):
    idx, low, st, on, res, c = {}, {}, [], set(), [], [0]
    adj = collections.defaultdict(set)
    for a, b in edges: adj[a].add(b)
    sys.setrecursionlimit(10000)
    def sc(v):
        idx[v] = low[v] = c[0]; c[0] += 1; st.append(v); on.add(v)
        for w in adj[v]:
            if w not in idx: sc(w); low[v] = min(low[v], low[w])
            elif w in on: low[v] = min(low[v], idx[w])
        if low[v] == idx[v]:
            comp = []
            while True:
                w = st.pop(); on.discard(w); comp.append(w)
                if w == v: break
            if len(comp) > 1 or v in adj[v]: res.append(sorted(comp))
    for v in nodes:
        if v not in idx: sc(v)
    return res

# ---------- A. module graph
gradle_edges = []   # (from,to,cfg,via,file,line)
for mid, m in mods.items():
    for d in m['deps']:
        if d.get('internal'):
            gradle_edges.append({'from': mid, 'to': d['internal'], 'cfg': d['cfg'], 'via': d['via'], 'file': m['gradleFile'], 'line': d['line']})
F['gradleEdges'] = gradle_edges
ext_deps = collections.defaultdict(lambda: collections.Counter())
for mid, m in mods.items():
    for d in m['deps']:
        if not d.get('internal') and 'group' in d and d['group'].startswith('io.jmix') and not d['cfg'].startswith('test'):
            ext_deps[mid][d['group'] + ':' + d['artifact']] += 1
F['externalJmixDeps'] = {k: sorted(v) for k, v in ext_deps.items()}

jm_edges = []
jm_by_mod = {j['module']: j for j in M['jmixModules'] if j['sourceSet'] == 'main'}
for j in M['jmixModules']:
    if j['sourceSet'] != 'main': continue
    for d in j['dependsOn']:
        if d['internal']: jm_edges.append({'from': j['module'], 'to': d['module'], 'file': j['file'], 'line': j['line']})
F['jmixModuleEdges'] = jm_edges
F['jmixModules'] = [{'module': j['module'], 'id': j['id'], 'class': j['class'], 'externalDependsOn': [d['class'] for d in j['dependsOn'] if not d['internal']]} for j in M['jmixModules'] if j['sourceSet'] == 'main']

# gradle closure visible at compile time (direct + api of deps, recursively)
adj_g = collections.defaultdict(list)
for e in gradle_edges:
    if e['cfg'] in ('api', 'implementation', 'compileOnly', 'compileOnlyApi'): adj_g[e['from']].append((e['to'], e['cfg']))
def visible(mid):
    seen, stack = set(), [(t, c) for t, c in adj_g[mid]]
    for t, _ in stack: seen.add(t)
    while stack:
        t, _ = stack.pop()
        for t2, c2 in adj_g[t]:
            if c2 in ('api', 'compileOnlyApi') and t2 not in seen: seen.add(t2); stack.append((t2, c2))
    return seen
vis = {m: visible(m) for m in mods}
# runtime closure: everything reachable
def reach(mid):
    seen, st = set(), [mid]
    while st:
        x = st.pop()
        for t, c in adj_g[x]:
            if t not in seen: seen.add(t); st.append(t)
    return seen
rch = {m: reach(m) for m in mods}

code_edges = collections.defaultdict(lambda: collections.Counter())
undeclared, evidence = [], collections.defaultdict(list)
for r in M['crossRefs']:
    if r['ss'] != 'main': continue
    a, b = r['fromModule'], r['toModule']
    code_edges[(a, b)][(r['fromRole'], r['toRole'])] += 1
    evidence[(a, b)].append(r)
for (a, b), cnt in code_edges.items():
    if b not in vis[a]:
        ev = evidence[(a, b)][0]
        undeclared.append({'from': a, 'to': b, 'refs': sum(cnt.values()), 'reachableTransitively': b in rch[a],
                           'example': '%s:%d -> %s' % (ev['file'], ev['line'], ev['to'])})
F['undeclaredCodeDeps'] = undeclared
used = {(a, b) for (a, b) in code_edges}
F['gradleDepsWithoutCodeRef'] = [{'from': e['from'], 'to': e['to'], 'cfg': e['cfg'], 'at': '%s:%d' % (e['file'], e['line'])}
                                 for e in gradle_edges if (e['from'], e['to']) not in used and not e['cfg'].startswith('test') and not e['to'].endswith('-starter')]
F['codeEdges'] = [{'from': a, 'to': b, 'refs': sum(c.values()), 'byRole': {'%s>%s' % k: v for k, v in c.items()}} for (a, b), c in code_edges.items()]
F['moduleCycles_gradle'] = scc(list(mods), [(e['from'], e['to']) for e in gradle_edges])
F['moduleCycles_code'] = scc(list(mods), [(a, b) for (a, b) in code_edges])
bg = collections.defaultdict(set)
for e in gradle_edges:
    a, b = mods[e['from']]['build'], mods[e['to']]['build']
    if a != b: bg[a].add(b)
F['buildEdges'] = {k: sorted(v) for k, v in bg.items()}
F['buildCycles'] = scc(list(M['builds']), [(a, b) for a, v in bg.items() for b in v])
# dependsOn vs gradle
gset = {(e['from'], e['to']) for e in gradle_edges}
F['dependsOnWithoutGradleDep'] = [e for e in jm_edges if (e['from'], e['to']) not in gset and e['to'] not in rch[e['from']]]
jset = {(e['from'], e['to']) for e in jm_edges}
F['gradleApiDepsNotInDependsOn'] = [{'from': e['from'], 'to': e['to'], 'cfg': e['cfg']} for e in gradle_edges
    if e['from'] in jm_by_mod and e['to'] in jm_by_mod and (e['from'], e['to']) not in jset and not e['cfg'].startswith('test')]

# ---------- B. entities
by_mod = collections.defaultdict(list)
for f, e in ents.items():
    if e['sourceSet'] == 'main': by_mod[e['module']].append(f)
cross_rel = []
for f, e in ents.items():
    if e['sourceSet'] != 'main': continue
    for r in e['rels']:
        t = r['target']
        if r['targetStatus'] == 'internal' and ents.get(t) and ents[t]['module'] != e['module']:
            cross_rel.append({'from': f, 'fromModule': e['module'], 'to': t, 'toModule': ents[t]['module'], 'field': r['field'], 'kind': r['kind'],
                              'composition': r['composition'], 'file': e['file'], 'line': r['line']})
F['crossModuleEntityRels'] = cross_rel
ext_rel = []
for f, e in ents.items():
    if e['sourceSet'] != 'main': continue
    for r in e['rels']:
        if r['targetStatus'] != 'internal' and r['kind'] != 'non-jpa-ref':
            ext_rel.append({'from': f, 'module': e['module'], 'field': r['field'], 'target': r['target'], 'kind': r['kind'], 'file': e['file'], 'line': r['line']})
F['entityRelsToExternal'] = ext_rel
F['replaceEntity'] = [{'class': f, 'module': e['module'], 'replaces': e['replaces'],
                       'replacedModule': ents[e['replaces']]['module'] if e['replaces'] in ents else None,
                       'file': e['file'], 'line': e.get('replacesLine'), 'table': e['table']} for f, e in ents.items() if e['replaces']]
F['entityExtendsCross'] = [{'class': f, 'module': e['module'], 'super': e['extends'], 'superModule': ents[e['extends']]['module'],
                           'file': e['file'], 'line': e['line'], 'sourceSet': e['sourceSet']}
                          for f, e in ents.items() if e['extends'] in ents and ents[e['extends']]['module'] != e['module']]
F['entityExtendsExternal'] = [{'class': f, 'module': e['module'], 'super': e['extends']} for f, e in ents.items()
                              if e['extends'] and e['extends'] not in ents and e['sourceSet'] == 'main']
def dups(key, items):
    d = collections.defaultdict(list)
    for x in items:
        k = key(x)
        if k: d[k].append(x)
    return {k: v for k, v in d.items() if len({(y['module'], y.get('fqn') or y.get('class')) for y in v}) > 1}
mn = [e for e in ents.values() if e['sourceSet'] == 'main']
F['dupEntityNames'] = {k: [{'class': x['fqn'], 'module': x['module'], 'file': x['file'], 'line': x['line']} for x in v] for k, v in dups(lambda e: e['entityName'], mn).items()}
F['dupTables'] = {k: [{'class': x['fqn'], 'module': x['module'], 'file': x['file'], 'line': x['line'], 'replaces': x['replaces']} for x in v] for k, v in dups(lambda e: (e['table'] or '').upper(), mn).items()}
F['entityNamePrefixByModule'] = {m: sorted({(ents[f]['entityName'] or '').split('_')[0] for f in fs if ents[f]['entityName']}) for m, fs in by_mod.items()}

# fan-in of each entity: modules that reference it in code (main)
fan = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.Counter()))
for r in M['crossRefs']:
    if r['ss'] == 'main' and r['to'] in ents:
        fan[r['to']][r['fromModule']][r['fromRole']] += 1
# plus same-module use is not counted here
F['entityFanIn'] = sorted([{'entity': e, 'ownerModule': ents[e]['module'], 'modules': len(v), 'refs': sum(sum(c.values()) for c in v.values()),
                            'byModule': {m: dict(c) for m, c in v.items()}} for e, v in fan.items()], key=lambda x: (-x['modules'], -x['refs']))

# ---------- C. views
vmain = [v for v in views.values() if v['sourceSet'] == 'main']
vid = collections.defaultdict(list)
for v in vmain: vid[v['id']].append(v)
F['dupViewIds'] = {k: [{'class': x['class'], 'module': x['module'], 'file': x['file'], 'line': x['idLine']} for x in v] for k, v in vid.items() if len(v) > 1}
vr = collections.defaultdict(list)
for v in vmain:
    if v['route']: vr[v['route']].append(v)
F['dupRoutes'] = {k: [{'class': x['class'], 'module': x['module'], 'file': x['file'], 'line': x['line']} for x in v] for k, v in vr.items() if len(v) > 1}
F['viewsExtendingInternalOtherModule'] = [{'view': v['class'], 'id': v['id'], 'module': v['module'], 'super': v['extends'],
        'superModule': cls[v['extends']]['module'], 'superId': views[v['extends']]['id'] if v['extends'] in views else None,
        'file': v['file'], 'line': v['line']} for v in vmain if v['extends'] in cls and cls[v['extends']]['module'] != v['module']]
F['viewsExtendingExternalNonStandard'] = [{'view': v['class'], 'id': v['id'], 'module': v['module'], 'super': v['extends'], 'file': v['file'], 'line': v['line']}
        for v in vmain if v['extends'] and v['extends'] not in cls and not re.search(r'(^|\.)(StandardListView|StandardDetailView|StandardView|StandardMainView|StandardLoginView)$', v['extends'] or '')]
# view -> entity (from generics or xml) across modules
view_ent_cross = []
for v in vmain:
    e = v['entity']
    if e in ents and ents[e]['module'] != v['module']:
        view_ent_cross.append({'view': v['class'], 'id': v['id'], 'module': v['module'], 'entity': e, 'entityModule': ents[e]['module'], 'file': v['file'], 'line': v['line']})
F['viewEntityCrossModule'] = view_ent_cross
xmlcross = []
for v in vmain:
    for d in v['xmlDataClasses']:
        c = d['class']
        if c in ents and ents[c]['module'] != v['module']:
            xmlcross.append({'view': v['id'], 'module': v['module'], 'xml': v['xml'], 'entity': c, 'entityModule': ents[c]['module']})
F['viewXmlEntityCrossModule'] = xmlcross
# menus
view_ids = {}
for v in vmain: view_ids.setdefault(v['id'], []).append(v)
mi = []
menu_ids = collections.defaultdict(list)
for mn_ in M['menus']:
    if mn_['sourceSet'] != 'main': continue
    for it in mn_['items']:
        if it['type'] == 'menu': menu_ids[it['id']].append({'module': mn_['module'], 'file': mn_['file'], 'line': it['line']})
        if it['type'] == 'item' and it.get('view'):
            vs = view_ids.get(it['view']) or []
            same = [x for x in vs if x['module'] == mn_['module']]
            v = same[0] if same else (vs[0] if vs else None)
            mi.append({'menuModule': mn_['module'], 'view': it['view'], 'viewModule': v['module'] if v else None, 'viewDefinedIn': sorted({x['module'] for x in vs}), 'file': mn_['file'], 'line': it['line'], 'order': mn_['order']})
F['menuItems'] = mi
F['menuCrossModule'] = [x for x in mi if x['viewModule'] and x['viewModule'] != x['menuModule']]
F['menuToUnknownView'] = [x for x in mi if not x['viewModule']]
F['dupMenuIds'] = {k: v for k, v in menu_ids.items() if len(v) > 1}
F['menuOrders'] = [{'module': m['module'], 'order': m['order'], 'file': m['file']} for m in M['menus'] if m['sourceSet'] == 'main']

# ---------- D. beans / spi
bn = collections.defaultdict(list)
for b in M['beans']:
    if b['sourceSet'] == 'main': bn[b['beanName']].append(b)
apps = [m for m in mods if layer(m) == 'demo'] if False else []
F['dupBeanNames'] = {k: [{'class': x['class'], 'module': x['module'], 'explicit': x['explicit'], 'file': x['file'], 'line': x['line'], 'primary': x['primary']} for x in v] for k, v in bn.items() if len({x['module'] for x in v}) > 1}
spi = []
for s in M['spi']:
    ims = [i for i in s['implementers'] if i['sourceSet'] == 'main']
    cm = [i for i in ims if i['module'] != s['module']]
    spi.append({'interface': s['interface'], 'module': s['module'], 'file': s['file'], 'line': s['line'], 'implementers': len(ims), 'crossModuleImplementers': cm})
F['interfacesCrossModuleImpl'] = [s for s in spi if s['crossModuleImplementers']]
F['interfacesTotalByModule'] = collections.Counter(s['module'] for s in spi)
F['interfacesNoImpl'] = sum(1 for s in spi if s['implementers'] == 0)
F['subclassCross'] = [x for x in M['subclassCross'] if x['sourceSet'] == 'main']
lst = []
for l in M['listeners']:
    if l['sourceSet'] != 'main': continue
    for ev in l['events']:
        targets = [(ev['type'], ev['module'])] + [(a['type'], a['module']) for a in ev['args']]
        for t, mm in targets:
            if mm and mm != l['module']:
                lst.append({'listener': l['class'], 'listenerModule': l['module'], 'method': l['method'], 'target': t, 'targetModule': mm, 'file': l['file'], 'line': l['line']})
F['listenersCrossModule'] = lst
F['rolesRefsCrossModule'] = [{'role': r['class'], 'module': r['module'], 'ann': x['ann'], 'target': x['target'], 'targetModule': ents[x['target']]['module'], 'file': r['file'], 'line': x['line']}
                             for r in M['roles'] if r['sourceSet'] == 'main' for x in r['refs'] if x['target'] in ents and ents[x['target']]['module'] != r['module']]

# ---------- E. liquibase
own = {}
alt = collections.defaultdict(set)
cs_ids = collections.defaultdict(list)
for l in M['liquibase']:
    if l['sourceSet'] != 'main': continue
    for t in l['create']: own.setdefault(t, set()).add(l['module'])
    for t in l['alter']: alt[t].add(l['module'])
    for c in l['changeSets']: cs_ids[(c['id'], c['author'])].append(l['module'])
F['tableOwners'] = {t: sorted(v) for t, v in own.items()}
F['tablesAlteredByForeignModule'] = [{'table': t, 'owner': sorted(own.get(t, [])), 'alteredBy': sorted(ms - own.get(t, set()))} for t, ms in alt.items() if ms - own.get(t, set())]
fkc = []
for l in M['liquibase']:
    if l['sourceSet'] != 'main': continue
    for fk in l['fks']:
        a, b = fk.split('->')
        oa, ob = own.get(a, set()), own.get(b, set())
        if ob and not ob & {l['module']} and (oa and l['module'] in oa or True): fkc.append({'module': l['module'], 'from': a, 'to': b, 'ownerOfTo': sorted(ob), 'ownerOfFrom': sorted(oa), 'file': l['file']})
F['fkCrossModule'] = [x for x in fkc if x['ownerOfFrom'] != x['ownerOfTo']]
F['dupChangeSetIds'] = {'%s|%s' % k: v for k, v in cs_ids.items() if len(set(v)) > 1}
persist = [e for e in mn if e['persistent'] and e['table']]
F['entityTablesNotCreatedInAnyChangelog'] = [{'entity': e['fqn'], 'table': e['table'], 'module': e['module'], 'file': e['file'], 'line': e['line']} for e in persist if e['table'].upper() not in own]
F['liquibaseFiles'] = [{'module': l['module'], 'file': l['file'], 'sourceSet': l['sourceSet'], 'changeSets': len(l['changeSets']), 'creates': len(l['create'])} for l in M['liquibase']]

# ---------- F. packages / classes
pk = collections.defaultdict(set)
for f, c in cls.items():
    if c['sourceSet'] == 'main': pk[c['pkg']].add(c['module'])
F['splitPackages'] = {p: sorted(m) for p, m in pk.items() if len(m) > 1}
nm = collections.defaultdict(list)
for f, c in cls.items():
    if c['sourceSet'] == 'main' and c['name'] not in ('package-info',): nm[c['name']].append(c)
F['dupSimpleNames'] = {n: [{'fqn': c['fqn'], 'module': c['module'], 'file': c['file'], 'line': c['line'], 'role': c['role']} for c in v]
                       for n, v in nm.items() if len({c['module'] for c in v}) > 1}
# ---------- G. layers
def layer(mid):
    n = mods[mid]['name']
    if mods[mid]['build'].startswith('org-model-demo') or mods[mid]['build'] in ('nonconformity-demo',) or n.endswith('-demo'): return 'demo'
    if n.endswith('-starter'): return 'starter'
    if n.endswith('-flowui'): return 'ui'
    if 'connector' in n: return 'connector'
    return 'core/domain'
F['layers'] = {m: layer(m) for m in mods}
layer_viol = []
for r in M['crossRefs']:
    if r['ss'] != 'main': continue
    la, lb = layer(r['fromModule']), layer(r['toModule'])
    if la in ('core/domain',) and lb in ('ui', 'demo'): layer_viol.append(r)
    if la in ('ui', 'core/domain', 'connector', 'starter') and lb == 'demo': layer_viol.append(r)
    if la == 'core/domain' and lb == 'connector': layer_viol.append(r)
F['layerViolations'] = [{'from': r['from'], 'to': r['to'], 'file': r['file'], 'line': r['line']} for r in layer_viol]
# imports of UI libs from non-ui modules: need per-class imports -> re-read quickly from sources

# ---------- H. extras: co-loaded duplicates, copy-paste between demos, table prefixes, entity usage incl. XML/JPQL strings
import hashlib, os
apps = [m for m in mods if layer(m) == 'demo']
F['apps'] = apps
F['appClosures'] = {m: sorted(rch[m] | {m}) for m in apps}
def coloaded(ms):
    res = []
    for ap in apps:
        cl = rch[ap] | {ap}
        if len([x for x in ms if x in cl]) > 1: res.append(ap)
    return res
F['dupBeanNamesColoaded'] = {k: coloaded({x['module'] for x in v}) for k, v in F['dupBeanNames'].items() if coloaded({x['module'] for x in v})}
F['dupViewIdsColoaded'] = {k: coloaded({x['module'] for x in v}) for k, v in F['dupViewIds'].items()}
F['dupRoutesColoaded'] = {k: coloaded({x['module'] for x in v}) for k, v in F['dupRoutes'].items()}
F['dupMenuIdsColoaded'] = {k: coloaded({x['module'] for x in v}) for k, v in F['dupMenuIds'].items()}
# copy-paste: same simple name in 2 demo modules with equal normalised content
def norm(path):
    t = open(os.path.join(M['absBase'], path), encoding='utf-8', errors='replace').read()
    t = re.sub(r'(?m)^package .*$', '', t); t = re.sub(r'(?m)^import .*$', '', t)
    t = re.sub(r'/\*.*?\*/', '', t, flags=re.S); t = re.sub(r'//.*', '', t)
    t = re.sub(r'\b(demo|nonconformity|ncr)\b', 'X', t)
    return hashlib.md5(re.sub(r'\s+', '', t).encode()).hexdigest()
cp = []
for n, v in F['dupSimpleNames'].items():
    byhash = collections.defaultdict(list)
    for x in v:
        if layer(x['module']) == 'demo': byhash[norm(x['file'])].append(x)
    for h, xs in byhash.items():
        if len({x['module'] for x in xs}) > 1: cp.append({'name': n, 'copies': [{'module': x['module'], 'file': x['file']} for x in xs]})
F['demoCopyPaste'] = cp
dm = [c for c in cls.values() if layer(c['module']) == 'demo' and c['sourceSet'] == 'main' and c['name'] != 'package-info']
F['demoClassesPerModule'] = dict(collections.Counter(c['module'] for c in dm))
# table prefix vs owner
pref = collections.defaultdict(lambda: collections.Counter())
for t, ms in own.items():
    for m in ms: pref[t.split('_')[0]][m] += 1
F['tablePrefixOwners'] = {p: dict(c) for p, c in pref.items()}
# entity usage by module, including XML data classes and JPQL/entity-name strings
use = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.Counter()))
for x in M['xmlViews']:
    if x['sourceSet'] != 'main': continue
    for d in x['dataClasses']:
        if d['class'] in ents: use[d['class']][x['module']]['xml'] += 1
for r in M['crossRefs']:
    if r['ss'] == 'main' and r['to'] in ents: use[r['to']][r['fromModule']][r['fromRole']] += 1
F['entityUsage'] = {e: {m: dict(c) for m, c in v.items()} for e, v in use.items()}
# which modules mention each entity name as a string (JPQL / XML / literals)
name2fqn = {e['entityName']: f for f, e in ents.items() if e['entityName'] and e['sourceSet'] == 'main'}
jp = collections.defaultdict(lambda: collections.Counter())
for mid, m in mods.items():
    base = os.path.join(M['absBase'], m['dir'])
    for dp, dn, fn in os.walk(base):
        dn[:] = [d for d in dn if d in ('src',) or dp != base or d == 'src']
        if '/src/' not in dp + '/': continue
        for f in fn:
            if f.startswith('._') or not f.endswith(('.java', '.xml', '.yml', '.yaml')): continue
            if '/src/test/' in dp: continue
            t = open(os.path.join(dp, f), encoding='utf-8', errors='replace').read()
            for en, fq in name2fqn.items():
                if en in t: jp[fq][mid] += t.count(en)
F['entityNameStringUsage'] = {e: dict(c) for e, c in jp.items()}

json.dump(F, open(OUT, 'w'), indent=1, ensure_ascii=False)
def show(k, n=40):
    v = F[k]
    print('==', k, len(v) if hasattr(v, '__len__') else v)
    if isinstance(v, dict):
        for a, b in list(v.items())[:n]: print('  ', a, json.dumps(b, ensure_ascii=False)[:300])
    else:
        for x in v[:n]: print('  ', json.dumps(x, ensure_ascii=False)[:300])
for k in ['buildEdges', 'buildCycles', 'moduleCycles_gradle', 'moduleCycles_code', 'undeclaredCodeDeps', 'gradleDepsWithoutCodeRef', 'dependsOnWithoutGradleDep', 'gradleApiDepsNotInDependsOn', 'replaceEntity', 'entityExtendsCross', 'crossModuleEntityRels', 'entityRelsToExternal','dupEntityNames', 'dupTables', 'dupViewIds', 'dupRoutes', 'viewsExtendingInternalOtherModule', 'menuCrossModule', 'dupMenuIds', 'dupBeanNames', 'interfacesCrossModuleImpl', 'subclassCross', 'listenersCrossModule', 'rolesRefsCrossModule', 'tablesAlteredByForeignModule', 'fkCrossModule', 'entityTablesNotCreatedInAnyChangelog', 'splitPackages', 'layerViolations', 'menuOrders', 'viewEntityCrossModule']:
    show(k, 25)
print('== fan-in top'); 
for x in F['entityFanIn'][:12]: print('  ', x['entity'], x['ownerModule'], x['modules'], x['refs'])
print('== dupSimpleNames', len(F['dupSimpleNames']), list(F['dupSimpleNames'])[:40])
print('== viewsExtendingExternalNonStandard'); 
for x in F['viewsExtendingExternalNonStandard']: print('  ', x)
