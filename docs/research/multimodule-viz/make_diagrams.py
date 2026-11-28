#!/usr/bin/env python3
"""model.json + findings.json -> Mermaid sources (*.mmd). Render with mmdc (see render.sh).

Usage: make_diagrams.py [model.json] [findings.json] [diagrams-dir] [entity-fqn]
  entity-fqn — optional; if omitted, the entity with the highest cross-module fan-in
  is used for the end-to-end diagram. The replacement entity (@ReplaceEntity) is
  included when findings.replaceEntity points at the chosen one.
"""
import json, re, collections, sys, os
MODEL = sys.argv[1] if len(sys.argv) > 1 else 'model.json'
FIND = sys.argv[2] if len(sys.argv) > 2 else 'findings.json'
OUTDIR = sys.argv[3] if len(sys.argv) > 3 else 'diagrams'
ENTITY_ARG = sys.argv[4] if len(sys.argv) > 4 else None
M = json.load(open(MODEL)); F = json.load(open(FIND))
mods, ents, views, cls = M['modules'], M['entities'], M['views'], M['classes']
os.makedirs(OUTDIR, exist_ok=True)
sm = lambda m: m.split('/')[-1]
sn = lambda f: f.split('.')[-1]
ids = {}
def nid(key):
    if key not in ids: ids[key] = 'n%d' % len(ids)
    return ids[key]
def q(s): return '"' + s.replace('"', "'") + '"'
def write(name, lines):
    open(os.path.join(OUTDIR, name), 'w').write('\n'.join(lines) + '\n')

# ================= (a) module map =================
size = M['sizes']
PLATFORM = ('io.jmix.core', 'io.jmix.data', 'io.jmix.flowui', 'io.jmix.security', 'io.jmix.localfs', 'io.jmix.datatools')
is_starter = lambda m: mods[m]['name'].endswith('-starter')
def base_of(m):   # starter -> module it wraps (same build, name without -starter)
    cand = mods[m]['build'] + '/' + mods[m]['name'][:-len('-starter')]
    return cand if cand in mods else m
ext_groups = collections.defaultdict(set)
for m, deps in F['externalJmixDeps'].items():
    for ga in deps:
        g = ga.split(':')[0]
        if g not in PLATFORM and g != 'io.jmix': ext_groups[base_of(m) if is_starter(m) else m].add(g)
used_ext = sorted({g for v in ext_groups.values() for g in v})
L = ['%%{init: {"flowchart": {"nodeSpacing": 30, "rankSpacing": 90, "curve": "basis"}}}%%', 'flowchart BT']
by_build = collections.defaultdict(list)
for mid, m in mods.items():
    if not is_starter(mid) or base_of(mid) == mid: by_build[m['build']].append(mid)
def label(mid):
    s = size[mid]; m = mods[mid]
    parts = []
    if s['entitiesPersistent'] + s['entitiesNonPersistent']: parts.append('%dE' % (s['entitiesPersistent'] + s['entitiesNonPersistent']))
    if s['views']: parts.append('%dV' % s['views'])
    if s['services'] + s['components']: parts.append('%dS/C' % (s['services'] + s['components']))
    if s['changeSets']: parts.append('%d LB' % s['changeSets'])
    has_starter = (m['build'] + '/' + m['name'] + '-starter') in mods
    ex = sorted(g.replace('io.jmix.', '') for g in ext_groups.get(mid, []))
    return '<b>%s</b>%s<br/>%s%s' % (m['name'], ' <i>+starter</i>' if has_starter else '', ' · '.join(parts) if parts else '%d cls' % s['javaFilesMain'], ('<br/>ext: ' + ', '.join(ex)) if ex else '')
for b, ms in by_build.items():
    bi = M['builds'][b]
    L.append('  subgraph %s[%s]' % (nid('b' + b), q('%s  (%s)' % (b, bi['group']))))
    for mid in ms: L.append('    %s[%s]' % (nid(mid), q(label(mid))))
    L.append('  end')
collapsed = collections.OrderedDict()   # (from,to) -> style
for e in F['gradleEdges']:
    if e['cfg'].startswith('test'): continue
    a = base_of(e['from']) if is_starter(e['from']) else e['from']
    b = base_of(e['to']) if is_starter(e['to']) else e['to']
    if a == b: continue
    kind = 'bundle' if is_starter(e['from']) else ('cross' if mods[a]['build'] != mods[b]['build'] else 'in')
    # dependency of starter on a non-base module = "bundled into the starter"
    if (a, b) not in collapsed or kind == 'in': collapsed[(a, b)] = kind
def _reach_without(a, b):
    adjm = collections.defaultdict(set)
    for (x, y), k in collapsed.items():
        if k != 'bundle' and (x, y) != (a, b): adjm[x].add(y)
    seen, st = set(), [a]
    while st:
        x = st.pop()
        for t in adjm[x]:
            if t == b: return True
            if t not in seen: seen.add(t); st.append(t)
    return False
direct_all = len(collapsed)
for (a, b), kind in list(collapsed.items()):
    if kind != 'bundle' and _reach_without(a, b): del collapsed[(a, b)]
print('module edges: direct %d, after transitive reduction %d' % (direct_all, len(collapsed)))
edge_i = 0; styles = []
for (a, b), kind in collapsed.items():
    if kind == 'bundle': L.append('  %s -.->|bundled by starter| %s' % (nid(a), nid(b))); styles.append((edge_i, '#888'))
    elif kind == 'cross': L.append('  %s ==> %s' % (nid(a), nid(b))); styles.append((edge_i, '#1f618d'))
    else: L.append('  %s --> %s' % (nid(a), nid(b)))
    edge_i += 1
for i, c in styles: L.append('  linkStyle %d stroke:%s' % (i, c))
for mid in mods:
    if mid not in [x for v in by_build.values() for x in v]: continue
    if F['layers'][mid] == 'demo': L.append('  style %s fill:#fff3cd,stroke:#d4a017' % nid(mid))
    elif F['layers'][mid] == 'ui': L.append('  style %s fill:#d6eaf8,stroke:#2e86c1' % nid(mid))
write('a_modules.mmd', L)

# ================= (a2) coupling kinds between modules =================
kinds = collections.defaultdict(collections.Counter)
for x in F['entityExtendsCross']: kinds[(x['module'], x['superModule'])]['entity extends'] += 1
for x in F['replaceEntity']: kinds[(x['module'], x['replacedModule'])]['@ReplaceEntity'] += 1
for x in F['viewsExtendingInternalOtherModule']: kinds[(x['module'], x['superModule'])]['view extends'] += 1
rch = {}
adj = collections.defaultdict(set)
for e in F['gradleEdges']: adj[e['from']].add(e['to'])
def reach(m):
    s, st = set(), [m]
    while st:
        x = st.pop()
        for t in adj[x]:
            if t not in s: s.add(t); st.append(t)
    return s
for m in mods: rch[m] = reach(m)
for vid, defs in F['dupViewIds'].items():
    dm = [d['module'] for d in defs]
    for a in dm:
        for b in dm:
            if a != b and b in rch[a]: kinds[(a, b)]['same view id (override)'] += 1
for x in F['interfacesCrossModuleImpl']:
    for i in x['crossModuleImplementers']: kinds[(i['module'], x['module'])]['SPI impl'] += 1
for x in F['crossModuleEntityRels']: kinds[(x['fromModule'], x['toModule'])]['entity ref'] += 1
for x in F['listenersCrossModule']: kinds[(x['listenerModule'], x['targetModule'])]['listener'] += 1
for x in F['menuCrossModule']:
    for dm in x['viewDefinedIn']:
        if dm == x['viewModule'] and x['menuModule'] != dm: pass
    kinds[(x['menuModule'], x['viewModule'])]['menu item→view'] += 1
for x in F['rolesRefsCrossModule']: kinds[(x['module'], x['targetModule'])]['role→entity'] += 1
codeedges = {(e['from'], e['to']): e['refs'] for e in F['codeEdges']}
nodes = sorted({a for a, b in codeedges} | {b for a, b in codeedges})
nodes = [n for n in nodes if not mods[n]['name'].endswith('-starter')]
L = ['%%{init: {"flowchart": {"nodeSpacing": 30, "rankSpacing": 110}}}%%', 'flowchart LR']
for n in nodes:
    L.append('  %s[%s]' % (nid('c' + n), q('<b>%s</b>' % mods[n]['name'])))
    if F['layers'][n] == 'demo': L.append('  style %s fill:#fff3cd,stroke:#d4a017' % nid('c' + n))
    elif F['layers'][n] == 'ui': L.append('  style %s fill:#d6eaf8,stroke:#2e86c1' % nid('c' + n))
i = 0; cst = []
for (a, b), refs in sorted(codeedges.items()):
    if a not in nodes or b not in nodes: continue
    kk = kinds.get((a, b), {})
    lab = 'refs %d' % refs + ''.join('<br/>%s %d' % (k, v) for k, v in kk.items())
    L.append('  %s -->|%s| %s' % (nid('c' + a), q(lab), nid('c' + b)))
    if kk: cst.append(i)
    i += 1
for i in cst: L.append('  linkStyle %d stroke:#c0392b,stroke-width:2px' % i)
write('a2_module_coupling.mmd', L)

# ================= (b) entity graph =================
em = {f: e for f, e in ents.items() if e['sourceSet'] == 'main'}
names = collections.Counter(sn(f) for f in em)
def elabel(f):
    return sn(f) + ('<br/>(' + sm(em[f]['module']) + ')' if names[sn(f)] > 1 else '')
def eshape(f):
    e = em[f]; l = q(elabel(f))
    if e['mappedSuperclass']: return '{{%s}}' % l
    if not e['persistent']: return '([%s])' % l
    return '[%s]' % l
def entity_edges(only_cross=False):
    res = []
    for f, e in em.items():
        for r in e['rels']:
            t = r['target']
            if r['targetStatus'] == 'internal' and t in em:
                cross = em[t]['module'] != e['module']
                if only_cross and not cross: continue
                res.append((f, t, 'rel', r, cross))
        if e['extends'] in em:
            cross = em[e['extends']]['module'] != e['module']
            if not only_cross or cross: res.append((f, e['extends'], 'replace' if e['replaces'] == e['extends'] else 'extends', None, cross))
    return res
def entity_diagram(name, only_cross, pred=None):
    edges = entity_edges(only_cross)
    if pred: edges = [x for x in edges if pred(em[x[0]]['module']) and pred(em[x[1]]['module'])]
    nodes = {f for a, b, *_ in edges for f in (a, b)} if only_cross else {f for f in em if (not pred or pred(em[f]['module']))}
    if only_cross:
        for f, e in em.items():
            if any(r['targetStatus'] != 'internal' and r['kind'] != 'non-jpa-ref' for r in e['rels']) or e['extends'] in [x['super'] for x in F['entityExtendsExternal']]:
                nodes.add(f)
    L = ['%%{init: {"flowchart": {"nodeSpacing": 20, "rankSpacing": 60}}}%%', 'flowchart LR']
    bym = collections.defaultdict(list)
    for f in sorted(nodes): bym[em[f]['module']].append(f)
    ext_nodes = {}
    for m, fs in bym.items():
        L.append('  subgraph %s[%s]' % (nid('sg' + name + m), q(sm(m))))
        for f in fs: L.append('    %s%s' % (nid(name + f), eshape(f)))
        L.append('  end')
    if only_cross:
        for f, e in em.items():
            for r in e['rels']:
                if r['targetStatus'] != 'internal' and r['kind'] != 'non-jpa-ref':
                    ext_nodes[(f, r['target'])] = r
            if e['extends'] and e['extends'] not in em and e['extends'] in [x['super'] for x in F['entityExtendsExternal']]:
                ext_nodes[(f, e['extends'])] = None
        done = set()
        for (f, t), r in ext_nodes.items():
            if t not in done:
                L.append('  %s[[%s]]' % (nid(name + 'ext' + t), q('ext: ' + sn(t)))); done.add(t)
    i = 0; red = []; dash = []
    for a, b, k, r, cross in edges:
        lab = ''
        if k == 'rel':
            lab = r['field'] + (' ◆' if r['composition'] else '')
            arrow = '-->' if r['kind'] != 'non-jpa-ref' else '-.->'
        else:
            arrow, lab = '-.->', k
            if k == 'replace': lab = '@ReplaceEntity'
        if only_cross or cross or (k == 'replace'):
            L.append('  %s %s|%s| %s' % (nid(name + a), arrow, q(lab), nid(name + b)))
        else:
            L.append('  %s %s %s' % (nid(name + a), arrow, nid(name + b)))
        if cross: red.append(i)
        i += 1
    if only_cross:
        for (f, t), r in ext_nodes.items():
            L.append('  %s -->|%s| %s' % (nid(name + f), q(r['field'] if r else 'extends'), nid(name + 'ext' + t))); i += 1
    for j in red: L.append('  linkStyle %d stroke:#c0392b,stroke-width:2px' % j)
    write(name, L)
entity_diagram('b1_entities_all.mmd', False)
entity_diagram('b1a_entities_addons.mmd', False, lambda m: F['layers'][m] != 'demo')
entity_diagram('b1b_entities_demos.mmd', False, lambda m: F['layers'][m] == 'demo')
entity_diagram('b2_entities_cross_module.mmd', True)


# ================= (c) end-to-end slice for one entity (grouped per module) =================
def pick_focus():
    if ENTITY_ARG:
        if ENTITY_ARG not in ents:
            sys.exit('unknown entity FQN: %s' % ENTITY_ARG)
        return ENTITY_ARG
    fan = F.get('entityFanIn') or []
    if fan:
        return fan[0]['entity']
    mains = [f for f, e in ents.items() if e.get('sourceSet') == 'main']
    if not mains:
        sys.exit('no entities in model')
    return mains[0]

E = pick_focus()
# include @ReplaceEntity partners (either direction)
partners = set()
for x in F.get('replaceEntity') or []:
    if x.get('class') == E and x.get('replaces'):
        partners.add(x['replaces'])
    if x.get('replaces') == E and x.get('class'):
        partners.add(x['class'])
focus = {E} | {p for p in partners if p in ents}

def names_of(lst, k=5):
    n = sorted({sn(x) for x in lst})
    return ', '.join(n[:k]) + (' +%d' % (len(n) - k) if len(n) > k else '')
groups = collections.defaultdict(lambda: collections.defaultdict(set))   # (module, grp) -> target -> classes
vm = [v for v in views.values() if v['sourceSet'] == 'main' and (v['entity'] in focus or any(d['class'] in focus for d in v['xmlDataClasses']))]
view_of_id = collections.defaultdict(list)
for v in vm:
    tg = next((x for x in focus if v['entity'] == x or any(d['class'] == x for d in v['xmlDataClasses'])), E)
    groups[(v['module'], 'views')][tg].add(v['class']); view_of_id[v['id']].append(v)
vm_cls = {v['class'] for v in vm}
for a, b in M['refEdges']:
    if b in focus and cls[a]['sourceSet'] == 'main' and a not in focus:
        r = cls[a]['role']
        if a in vm_cls: continue
        g = {'entity': 'entities', 'view': 'views', 'service': 'beans', 'component': 'beans', 'repository': 'beans', 'config': 'beans', 'role': 'beans'}.get(r, 'other')
        groups[(cls[a]['module'], g)][b].add(a)
nodes_by_mod = collections.defaultdict(list); edges = []
GL = {'entities': 'entities', 'views': 'views', 'beans': 'services / components / repos', 'other': 'other classes (interfaces, DTO, helpers)'}
for (m, g), bt in sorted(groups.items()):
    allc = set().union(*bt.values())
    key = 'g:%s:%s' % (m, g)
    nodes_by_mod[m].append('%s[%s]' % (nid(key), q('<b>%d %s</b><br/>%s' % (len(allc), GL[g], names_of(allc)))))
    for tgt, lst in bt.items():
        edges.append((nid(key), nid('f:' + tgt), '-->' if g in ('views', 'entities') else '-.->', '', m != ents[tgt]['module']))
for f in focus:
    lab = sn(f)
    extra = []
    if ents[f].get('replaces'):
        extra.append('@ReplaceEntity(%s)' % sn(ents[f]['replaces']))
    if ents[f].get('table'):
        extra.append('table ' + ents[f]['table'])
    nodes_by_mod[ents[f]['module']].append('%s[%s]' % (nid('f:' + f), q('<b>%s</b><br/>%s' % (lab, '<br/>'.join(extra)))))
for x in F.get('replaceEntity') or []:
    if x.get('class') in focus and x.get('replaces') in focus:
        edges.append((nid('f:' + x['class']), nid('f:' + x['replaces']), '==>', 'replace + extends', True))
for mn in M['menus']:
    if mn['sourceSet'] != 'main': continue
    hit = collections.defaultdict(list)
    for it in mn['items']:
        if it['type'] == 'item' and it.get('view') in view_of_id:
            for v in view_of_id[it['view']]:
                hit[v['module']].append(it['view'])
    if hit:
        k = 'menu:' + mn['module']
        tot = sorted({x for l in hit.values() for x in l})
        nodes_by_mod[mn['module']].append('%s>%s]' % (nid(k), q('<b>menu.xml</b><br/>items %d: %s' % (len(tot), ', '.join(tot[:4]) + ('…' if len(tot) > 4 else '')))))
        for vm_, l in hit.items():
            if (vm_, 'views') in groups: edges.append((nid(k), nid('g:%s:views' % vm_), '-.->', '', vm_ != mn['module']))
# liquibase for tables of focus entities
for f in focus:
    tab = ents[f].get('table')
    if not tab: continue
    owners = (F.get('tableOwners') or {}).get(tab) or []
    if not owners: continue
    own_m = owners[0]
    nodes_by_mod[own_m].append('%s[(%s)]' % (nid('tbl:' + tab), q('table ' + tab + '<br/>created in changelog')))
    edges.append((nid('f:' + f), nid('tbl:' + tab), '-->', '', False))
    for x in F.get('tablesAlteredByForeignModule') or []:
        if x['table'] == tab:
            for m in x['alteredBy']:
                nodes_by_mod[m].append('%s[(%s)]' % (nid('lb:' + m + tab), q('changeSets that ALTER ' + tab)))
                edges.append((nid('lb:' + m + tab), nid('tbl:' + tab), '-.->', 'alter', True))
    fk = collections.defaultdict(list)
    for x in F.get('fkCrossModule') or []:
        if x['to'] == tab: fk[x['module']].append(x['from'])
    for m, tl in fk.items():
        nodes_by_mod[m].append('%s[(%s)]' % (nid('fk:' + m + tab), q('%d FK tables → %s<br/>%s' % (len(tl), tab, ', '.join(t.lower() for t in tl[:3]) + ('…' if len(tl) > 3 else '')))))
        edges.append((nid('fk:' + m + tab), nid('tbl:' + tab), '-.->', 'FK', m != own_m))
# SPI implemented in another module, related to the focus short names
focus_names = {sn(f) for f in focus}
for x in F.get('interfacesCrossModuleImpl') or []:
    related = any(n.lower() in x['interface'].lower() for n in focus_names)
    if not related:
        continue
    for i in x['crossModuleImplementers']:
        nodes_by_mod[x['module']].append('%s{{%s}}' % (nid('spi:' + x['interface']), q('SPI ' + sn(x['interface']))))
        nodes_by_mod[i['module']].append('%s[%s]' % (nid('impl:' + i['class']), q(sn(i['class']))))
        edges.append((nid('impl:' + i['class']), nid('spi:' + x['interface']), '-.->', 'implements', True))
L = ['%%{init: {"flowchart": {"nodeSpacing": 25, "rankSpacing": 90}}}%%', 'flowchart LR']
for m, lines in nodes_by_mod.items():
    L.append('  subgraph %s[%s]' % (nid('sg_c' + m), q(sm(m))))
    seen_l = set()
    for l in lines:
        if l not in seen_l: L.append('    ' + l); seen_l.add(l)
    L.append('  end')
red = []
for i, (a, b, ar, lab, cross) in enumerate(edges):
    L.append('  %s %s%s %s' % (a, ar, ('|%s|' % q(lab)) if lab else '', b))
    if cross: red.append(i)
for j in red: L.append('  linkStyle %d stroke:#c0392b' % j)
for f in focus: L.append('  style %s fill:#f9e79f,stroke:#b7950b,stroke-width:3px' % nid('f:' + f))
write('c_entity_end_to_end.mmd', L)
print('written', sorted(f for f in os.listdir(OUTDIR) if f.endswith('.mmd')), 'focus', sn(E), file=sys.stderr)
