#!/usr/bin/env python3
"""
Jmix multi-module project extractor (regex + balanced-paren scanner, no Gradle run, no code generation).

Usage: extract_model.py <composite-root> [<out.json>]
  <composite-root> must contain settings.gradle with includeBuild(...).

Produces one JSON model:
  builds, modules, gradle deps (internal by project() and by Maven coordinates resolved against
  included builds), classes (annotations, extends/implements, fields with relations), entities,
  views (Java + XML), menus, beans, interfaces + implementers, event listeners, roles,
  class-level references, Liquibase tables/changesets, split packages, duplicates.
Skips macOS AppleDouble files (._*).
Source sets: main / test are tagged on every fact (path contains /src/test/).
"""
import os, re, sys, json, collections
import xml.etree.ElementTree as ET

if len(sys.argv) < 2:
    sys.exit('Usage: extract_model.py <composite-root> [model.json]\n'
             '  <composite-root> must contain settings.gradle with includeBuild(...)')
ROOT = os.path.abspath(sys.argv[1])
OUT = sys.argv[2] if len(sys.argv) > 2 else 'model.json'

def read(p):
    with open(p, encoding='utf-8', errors='replace') as f:
        return f.read()

def rel(p):
    return os.path.relpath(p, os.path.dirname(ROOT))  # relative to parent of composite root

# ---------------------------------------------------------------- gradle
def strip_gradle_comments(s):
    s = re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), s, flags=re.S)
    return re.sub(r'(?m)^\s*//.*$', '', s)

def parse_settings(path):
    s = strip_gradle_comments(read(path))
    includes = re.findall(r"(?m)^\s*include\s*\(?\s*((?:['\"][^'\"]+['\"]\s*,?\s*)+)", s)
    inc = []
    for g in includes:
        inc += re.findall(r"['\"]([^'\"]+)['\"]", g)
    inc_builds = re.findall(r"includeBuild\s*\(\s*['\"]([^'\"]+)['\"]", s)
    rn = re.search(r"rootProject\.name\s*=\s*['\"]([^'\"]+)['\"]", s)
    return [i.lstrip(':') for i in inc], inc_builds, rn.group(1) if rn else None

CFG = r'(api|implementation|compileOnly|runtimeOnly|testImplementation|testRuntimeOnly|testCompileOnly|annotationProcessor|developmentOnly|compileOnlyApi)'
def parse_deps(path):
    s = strip_gradle_comments(read(path))
    deps = []
    for m in re.finditer(r"(?m)^\s*" + CFG + r"\s*\(?\s*(?:project\(\s*['\"]:?([\w\-]+)['\"]\s*\)|['\"]([^'\"\s]+)['\"])", s):
        cfg, proj, gav = m.group(1), m.group(2), m.group(3)
        line = s[:m.start()].count('\n') + 1
        if proj:
            deps.append({'cfg': cfg, 'project': proj, 'line': line})
        else:
            p = gav.split(':')
            if len(p) >= 2:
                deps.append({'cfg': cfg, 'group': p[0], 'artifact': p[1], 'version': p[2] if len(p) > 2 else None, 'line': line})
    return deps

def gget(s, key):
    m = re.search(r"(?m)^\s*" + key + r"\s*=\s*['\"]([^'\"]+)['\"]", s)
    return m.group(1) if m else None

builds, modules = {}, {}
root_settings = os.path.join(ROOT, 'settings.gradle')
_, inc_builds, root_name = parse_settings(root_settings)
build_dirs = [os.path.normpath(os.path.join(ROOT, b)) for b in inc_builds]
for bd in build_dirs:
    st = os.path.join(bd, 'settings.gradle')
    incs, _, rname = parse_settings(st)
    bname = os.path.basename(bd)
    bg = read(os.path.join(bd, 'build.gradle')) if os.path.exists(os.path.join(bd, 'build.gradle')) else ''
    bgc = strip_gradle_comments(bg)
    group = gget(bgc, 'group')
    ver = gget(bgc, 'version')
    bom = re.search(r"bomVersion\s*=\s*['\"]([^'\"]+)['\"]", bgc)
    pid = re.search(r"projectId\s*=\s*(.+)", bgc)
    plug = re.search(r"jmix-gradle-plugin:([\d.]+)|id\s+'io\.jmix'\s+version\s+'([\d.]+)'", bgc)
    builds[bname] = {'dir': rel(bd), 'rootProject': rname, 'group': group, 'version': ver,
                     'bomVersion': bom.group(1) if bom else None,
                     'jmixPlugin': (plug.group(1) or plug.group(2)) if plug else None,
                     'projectId': pid.group(1).strip() if pid else None,
                     'subprojects': incs, 'composite_root_listing': False}
    mods = incs if incs else [None]
    for mn in mods:
        mdir = os.path.join(bd, mn) if mn else bd
        mname = mn or rname
        gf = os.path.join(mdir, (mn + '.gradle') if mn else 'build.gradle')
        if mn and not os.path.exists(gf):
            gf = os.path.join(mdir, 'build.gradle')
        gtxt = strip_gradle_comments(read(gf)) if os.path.exists(gf) else ''
        art = gget(gtxt, 'archivesName') or mname
        mid = bname + '/' + mname if mn else bname
        modules[mid] = {'id': mid, 'build': bname, 'name': mname, 'dir': rel(mdir), 'gradleFile': rel(gf),
                        'group': group, 'artifact': art, 'version': ver,
                        'deps': parse_deps(gf) if os.path.exists(gf) else []}
# (root build.gradle lists modules once more by hand: parse for drift check)
root_bg = read(os.path.join(ROOT, 'build.gradle'))
hard_listed = {}
for m in re.finditer(r"'([\w\-]+)'\s*:\s*\[(.*?)\]", root_bg, flags=re.S):
    hard_listed[m.group(1)] = re.findall(r"':([\w\-]+)'", m.group(2))

gav2mod = {(m['group'], m['artifact']): mid for mid, m in modules.items()}
for mid, m in modules.items():
    b = m['build']
    for d in m['deps']:
        if 'project' in d:
            t = b + '/' + d['project']
            d['internal'] = t if t in modules else None
            d['via'] = 'project()'
        else:
            t = gav2mod.get((d['group'], d['artifact']))
            d['internal'] = t
            d['via'] = 'composite-substitution(GAV)' if t else 'external'

# ---------------------------------------------------------------- java masking / parsing
def mask_comments(src):
    out, i, n = [], 0, len(src)
    while i < n:
        c = src[i]
        if src.startswith('//', i):
            j = src.find('\n', i); j = n if j < 0 else j
            out.append(' ' * (j - i)); i = j
        elif src.startswith('/*', i):
            j = src.find('*/', i + 2); j = n if j < 0 else j + 2
            out.append(re.sub(r'[^\n]', ' ', src[i:j])); i = j
        elif src.startswith('"""', i):
            j = src.find('"""', i + 3); j = n if j < 0 else j + 3
            out.append(src[i:j]); i = j
        elif c == '"':
            j = i + 1
            while j < n and src[j] != '"':
                j += 2 if src[j] == '\\' else 1
            out.append(src[i:j + 1]); i = j + 1
        elif c == "'":
            j = i + 1
            while j < n and src[j] != "'":
                j += 2 if src[j] == '\\' else 1
            out.append(src[i:j + 1]); i = j + 1
        else:
            out.append(c); i += 1
    return ''.join(out)

def blank_strings(s):
    """same length text with string/char literal contents blanked (for brace scanning)"""
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if s.startswith('"""', i):
            j = s.find('"""', i + 3); j = n if j < 0 else j + 3
            out.append(re.sub(r'[^\n]', ' ', s[i:j])); i = j
        elif c == '"' or c == "'":
            j = i + 1
            while j < n and s[j] != c:
                j += 2 if s[j] == '\\' else 1
            out.append(c + ' ' * (j - i - 1) + c); i = j + 1
        else:
            out.append(c); i += 1
    return ''.join(out)

def split_top(s, sep=','):
    parts, depth, cur = [], 0, []
    inq = None
    for ch in s:
        if inq:
            cur.append(ch)
            if ch == inq: inq = None
            continue
        if ch in '"\'': inq = ch; cur.append(ch); continue
        if ch in '<({[': depth += 1
        elif ch in '>)}]': depth -= 1
        if ch == sep and depth == 0:
            parts.append(''.join(cur).strip()); cur = []
        else:
            cur.append(ch)
    if ''.join(cur).strip(): parts.append(''.join(cur).strip())
    return parts

def parse_annotations(seg, base_off, line_of):
    """parse leading annotations of a declaration segment. returns (anns, rest_text)"""
    anns, i, n = [], 0, len(seg)
    while True:
        while i < n and seg[i].isspace(): i += 1
        if i < n and seg[i] == '@' and not seg.startswith('@interface', i):
            j = i + 1
            while j < n and (seg[j].isalnum() or seg[j] in '._$'): j += 1
            name = seg[i + 1:j]
            k = j
            while k < n and seg[k].isspace(): k += 1
            args = ''
            if k < n and seg[k] == '(':
                depth, q, m = 0, None, k
                while m < n:
                    ch = seg[m]
                    if q:
                        if ch == '\\': m += 1
                        elif ch == q: q = None
                    elif ch in '"\'': q = ch
                    elif ch == '(': depth += 1
                    elif ch == ')':
                        depth -= 1
                        if depth == 0: break
                    m += 1
                args = seg[k + 1:m]
                j = m + 1
            anns.append({'name': name.split('.')[-1], 'args': args, 'line': line_of(base_off + i)})
            i = j
        else:
            break
    return anns, seg[i:]

def ann_named(args):
    res = {}
    for p in split_top(args):
        m = re.match(r'(\w+)\s*=\s*(.*)$', p, flags=re.S)
        if m: res[m.group(1)] = m.group(2).strip()
        else: res['value'] = p.strip()
    return res

def lit(v):
    if v is None: return None
    m = re.match(r'^"((?:[^"\\]|\\.)*)"$', v.strip())
    return m.group(1) if m else None

def class_lits(v):
    return re.findall(r'([\w.]+?)\.class\b', v or '')

def parse_type(t):
    t = re.sub(r'\s+', ' ', t.strip())
    t = re.sub(r'@\w+(\([^)]*\))?\s*', '', t)
    m = re.match(r'^([\w.]+)\s*(?:<(.*)>)?\s*(\[\])*$', t)
    if not m: return t, []
    args = []
    if m.group(2):
        for a in split_top(m.group(2)):
            a = re.sub(r'^\?\s*(extends|super)\s+', '', a.strip())
            if a != '?': args.append(parse_type(a)[0])
    return m.group(1), args

java_files = []
for mid, m in modules.items():
    for dp, dn, fn in os.walk(os.path.join(os.path.dirname(ROOT), m['dir'])):
        dn[:] = [d for d in dn if d not in ('build', '.gradle', '.jmix', 'node_modules', 'out')]
        # do not descend into nested modules: handled by module dir containment check below
        for f in fn:
            if f.startswith('._'): continue
            p = os.path.join(dp, f)
            java_files.append((mid, p))
# a file may be reached from two modules only for single-project builds nested in a build dir; dedupe by deepest module
def best_module(p):
    best = None
    for mid, m in modules.items():
        d = os.path.join(os.path.dirname(ROOT), m['dir']) + os.sep
        if p.startswith(d) and (best is None or len(d) > len(best[1])): best = (mid, d)
    return best[0]
seen = {}
for mid, p in java_files:
    seen[p] = best_module(p)
all_files = sorted(seen.items())

classes = {}      # fqn -> dict
files_info = {}
kt_files = [p for p, _ in all_files if p.endswith('.kt')]
sourceset = lambda p: 'test' if '/src/test/' in p else ('main' if '/src/main/' in p else 'other')

for p, mid in all_files:
    if not p.endswith('.java'): continue
    src = read(p)
    clean = mask_comments(src)
    bl = blank_strings(clean)
    line_starts = [0]
    for m in re.finditer('\n', src): line_starts.append(m.end())
    import bisect
    line_of = lambda off: bisect.bisect_right(line_starts, off)
    pkg = re.search(r'(?m)^\s*package\s+([\w.]+)\s*;', clean)
    pkg = pkg.group(1) if pkg else ''
    imports, wild, static_imp = {}, [], []
    for m in re.finditer(r'(?m)^\s*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;', clean):
        if m.group(1): static_imp.append(m.group(2)); continue
        if m.group(3): wild.append(m.group(2))
        else: imports[m.group(2).split('.')[-1]] = m.group(2)
    # top-level scan
    depth, i, n = 0, 0, len(bl)
    seg_start = 0
    # skip header (package/imports)
    hdr_end = 0
    for m in re.finditer(r'(?m)^\s*(package|import)\s+[^;]*;', bl): hdr_end = m.end()
    i = seg_start = hdr_end
    types = []
    while i < n:
        c = bl[i]
        if c == '{':
            if depth == 0:
                head = bl[seg_start:i]
                tm = re.search(r'\b(class|interface|enum|record|@interface)\s+(\w+)', head)
                if tm:
                    # find matching close
                    d, j = 0, i
                    while j < n:
                        if bl[j] == '{': d += 1
                        elif bl[j] == '}':
                            d -= 1
                            if d == 0: break
                        j += 1
                    types.append((seg_start, i, j, tm))
                    i = j; depth = 0; seg_start = j + 1; i += 1; continue
            depth += 1
        elif c == '}':
            depth -= 1
        elif c == ';' and depth == 0:
            seg_start = i + 1
        i += 1
    for (s0, b0, b1, tm) in types:
        head_clean = clean[s0:b0]
        anns, rest = parse_annotations(head_clean, s0, line_of)
        kind = tm.group(1)
        name = tm.group(2)
        # header after the name
        after = bl[s0 + tm.end() - 0: b0] if False else clean[s0 + (tm.end() - s0 if False else 0): b0]
        hdr = clean[s0:b0]
        hm = re.search(r'\b' + re.escape(kind) + r'\s+' + name + r'\b(.*)$', hdr, flags=re.S)
        tail = hm.group(1) if hm else ''
        # strip type params
        tail = tail.strip()
        if tail.startswith('<'):
            d = 0
            for k, ch in enumerate(tail):
                if ch == '<': d += 1
                elif ch == '>':
                    d -= 1
                    if d == 0: tail = tail[k + 1:].strip(); break
        if kind == 'record' and tail.startswith('('):
            d = 0
            for k, ch in enumerate(tail):
                if ch == '(': d += 1
                elif ch == ')':
                    d -= 1
                    if d == 0: tail = tail[k + 1:].strip(); break
        ext, impl = None, []
        mm = re.search(r'\bextends\s+(.*?)(?=\bimplements\b|\bpermits\b|$)', tail, flags=re.S)
        if mm:
            if kind == 'interface': impl += [parse_type(x)[0] for x in split_top(mm.group(1))]
            else: ext = parse_type(mm.group(1))
        mm = re.search(r'\bimplements\s+(.*?)(?=\bpermits\b|$)', tail, flags=re.S)
        if mm: impl += [parse_type(x)[0] for x in split_top(mm.group(1))]
        fqn = (pkg + '.' if pkg else '') + name
        # members
        body = clean[b0 + 1:b1]
        bbody = bl[b0 + 1:b1]
        members, d, st = [], 0, 0
        for k, ch in enumerate(bbody):
            if ch == '{':
                if d == 0:
                    members.append((st, k, '{'))
                d += 1
            elif ch == '}':
                d -= 1
                if d == 0: st = k + 1
            elif ch == ';' and d == 0:
                members.append((st, k, ';')); st = k + 1
        fields, methods = [], []
        for (a, b, term) in members:
            seg = body[a:b]
            off = b0 + 1 + a
            manns, rest = parse_annotations(seg, off, line_of)
            rest = rest.strip()
            bseg = blank_strings(rest)
            eq = bseg.find('=')
            par = bseg.find('(')
            line = line_of(off + len(seg) - len(seg.lstrip()))
            if par >= 0 and (eq < 0 or par < eq):
                mn = re.search(r'(\w+)\s*$', rest[:par])
                if mn:
                    pre = rest[:par]
                    ret = re.sub(r'\b(public|protected|private|static|final|abstract|synchronized|default|native)\b', '', pre[:mn.start()]).strip()
                    # params
                    d2, e = 0, par
                    for q in range(par, len(rest)):
                        if rest[q] == '(': d2 += 1
                        elif rest[q] == ')':
                            d2 -= 1
                            if d2 == 0: e = q; break
                    params = [re.sub(r'^(final\s+)?(@\w+(\([^)]*\))?\s*)*', '', x).strip() for x in split_top(rest[par + 1:e])]
                    ptypes = []
                    for x in params:
                        x = re.sub(r'\bfinal\s+', '', x)
                        mt = re.match(r'^(.*\S)\s+\w+$', x)
                        if mt: ptypes.append(parse_type(mt.group(1)))
                    methods.append({'name': mn.group(1), 'line': line, 'anns': manns, 'ret': ret, 'params': ptypes})
            elif term == ';' and rest and not rest.startswith(('case ', 'return')):
                head = rest[:eq] if eq >= 0 else rest
                head = re.sub(r'\b(public|protected|private|static|final|transient|volatile)\b', '', head)
                fm = re.match(r'^\s*(.+?)\s+(\w+)\s*$', head, flags=re.S)
                if fm:
                    t, args = parse_type(fm.group(1))
                    fields.append({'name': fm.group(2), 'type': t, 'targs': args, 'line': line, 'anns': manns})
        classes[fqn] = {'fqn': fqn, 'name': name, 'pkg': pkg, 'kind': kind, 'module': mid, 'file': rel(p),
                        'sourceSet': sourceset(p), 'line': line_of(s0 + (len(head_clean) - len(head_clean.lstrip()))),
                        'anns': anns, 'extends': ext[0] if ext else None, 'extendsArgs': ext[1] if ext else [],
                        'implements': impl, 'fields': fields, 'methods': methods,
                        '_imports': imports, '_wild': wild, '_static': static_imp,
                        '_body_ids': set(re.findall(r'\b[A-Z]\w*\b', clean[hdr_end:]))}

# split dup fqn per source set (main + test same fqn)? keep first; report dups
# ---- resolution
internal_by_pkg = collections.defaultdict(dict)
for f, c in classes.items(): internal_by_pkg[c['pkg']][c['name']] = f
def resolve(c, name):
    if not name: return None, None
    base = name.split('.')
    # qualified
    if name in classes: return name, 'internal'
    first = base[0]
    if first in c['_imports']:
        fq = c['_imports'][first] + ('.' + '.'.join(base[1:]) if len(base) > 1 else '')
        return fq, ('internal' if fq in classes else 'external')
    if first in internal_by_pkg.get(c['pkg'], {}): 
        fq = internal_by_pkg[c['pkg']][first]
        if len(base) == 1: return fq, 'internal'
    for w in c['_wild']:
        if first in internal_by_pkg.get(w, {}): return internal_by_pkg[w][first], 'internal'
    if first and first[0].islower() and name in classes: return name, 'internal'
    # nested like Outer.Inner not tracked
    return name, 'unresolved'

def ann(c_or_m, nm):
    for a in c_or_m['anns']:
        if a['name'] == nm: return a
    return None

# ---------------------------------------------------------------- classification
REL = {'ManyToOne': 'many-to-one', 'OneToMany': 'one-to-many', 'OneToOne': 'one-to-one', 'ManyToMany': 'many-to-many'}
ent_info, views, beans, roles = {}, {}, [], []
for f, c in classes.items():
    c['isEntity'] = bool(ann(c, 'JmixEntity') or ann(c, 'Entity') or ann(c, 'MappedSuperclass') or ann(c, 'Embeddable'))
    c['ext_res'] = resolve(c, c['extends'])[0] if c['extends'] else None

def hierarchy_up(f, seen=None):
    seen = seen or set()
    c = classes.get(f)
    while c and c['fqn'] not in seen and c['ext_res']:
        seen.add(c['fqn'])
        yield c['ext_res']
        c = classes.get(c['ext_res'])

for f, c in classes.items():
    if c['kind'] != 'class' and c['kind'] != 'record' and c['kind'] != 'enum' and c['kind'] != 'interface': continue
    a_entity = ann(c, 'Entity'); a_je = ann(c, 'JmixEntity'); a_ms = ann(c, 'MappedSuperclass')
    if a_entity or a_je or a_ms or ann(c, 'Embeddable'):
        e = {'fqn': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'], 'line': c['line'],
             'persistent': bool(a_entity), 'mappedSuperclass': bool(a_ms), 'embeddable': bool(ann(c, 'Embeddable')),
             'jmixEntity': bool(a_je),
             'entityName': lit(ann_named(a_entity['args']).get('name')) if a_entity else None,
             'table': lit(ann_named(ann(c, 'Table')['args']).get('name')) if ann(c, 'Table') else None,
             'discriminator': lit(ann_named(ann(c, 'DiscriminatorValue')['args']).get('value')) if ann(c, 'DiscriminatorValue') else None,
             'inheritance': ann(c, 'Inheritance')['args'] if ann(c, 'Inheritance') else None,
             'extends': c['ext_res'], 'replaces': None, 'rels': []}
        ra = ann(c, 'ReplaceEntity')
        if ra:
            lits = class_lits(ra['args'])
            e['replaces'] = resolve(c, lits[0])[0] if lits else None
            e['replacesLine'] = ra['line']
        for fl in c['fields']:
            names = {a['name'] for a in fl['anns']}
            rk = next((REL[x] for x in names if x in REL), None)
            cand = fl['targs'][-1] if fl['targs'] else fl['type']
            tgt, status = resolve(c, cand)
            if rk or (status == 'internal' and classes.get(tgt, {}).get('isEntity')) or (rk is None and status != 'internal' and False):
                mapped = None
                for a in fl['anns']:
                    if a['name'] in REL:
                        mapped = lit(ann_named(a['args']).get('mappedBy'))
                e['rels'].append({'field': fl['name'], 'kind': rk or 'non-jpa-ref', 'target': tgt, 'targetStatus': status,
                                  'composition': 'Composition' in names, 'aggregation': 'Aggregation' in names,
                                  'transient': 'Transient' in names, 'mappedBy': mapped,
                                  'onDelete': next((a['args'] for a in fl['anns'] if a['name'] in ('OnDelete', 'OnDeleteInverse')), None),
                                  'line': fl['line']})
        ent_info[f] = e
    if ann(c, 'ViewController'):
        vc = ann(c, 'ViewController'); vd = ann(c, 'ViewDescriptor'); rt = ann(c, 'Route')
        vid = lit(ann_named(vc['args']).get('value')) or lit(ann_named(vc['args']).get('id'))
        eg = None
        if c['extendsArgs']:
            eg = resolve(c, c['extendsArgs'][0])[0]
        prim = None
        for pn in ('PrimaryListView', 'PrimaryDetailView', 'PrimaryLookupView'):
            pa = ann(c, pn)
            if pa:
                l = class_lits(pa['args']); prim = resolve(c, l[0])[0] if l else None
        views[f] = {'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'], 'line': c['line'],
                    'id': vid, 'idLine': vc['line'],
                    'route': lit(ann_named(rt['args']).get('value')) if rt else None,
                    'descriptor': lit(ann_named(vd['args']).get('value')) if vd else None,
                    'extends': c['ext_res'], 'extendsResolved': 'internal' if c['ext_res'] in classes else 'external',
                    'entity': eg, 'primaryFor': prim, 'xml': None}
    # beans
    for bn in ('Service', 'Component', 'Repository', 'Configuration', 'RestController', 'Controller'):
        a = ann(c, bn)
        if a:
            explicit = lit(ann_named(a['args']).get('value')) if a['args'] else None
            dflt = c['name'][0].lower() + c['name'][1:]
            beans.append({'kind': bn, 'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'],
                          'line': a['line'], 'beanName': explicit or dflt, 'explicit': bool(explicit),
                          'primary': bool(ann(c, 'Primary'))})
    ra = ann(c, 'ResourceRole'); rr = ann(c, 'RowLevelRole')
    if ra or rr:
        refs = []
        for m in c['methods']:
            for a in m['anns']:
                for l in class_lits(a['args']):
                    t, st = resolve(c, l)
                    refs.append({'ann': a['name'], 'target': t, 'status': st, 'line': a['line']})
        roles.append({'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'], 'line': c['line'],
                      'kind': 'ResourceRole' if ra else 'RowLevelRole', 'refs': refs,
                      'code': lit(ann_named((ra or rr)['args']).get('code'))})

# repositories (JmixDataRepository interfaces)
repos = []
for f, c in classes.items():
    if c['kind'] == 'interface' and any(('JmixDataRepository' in x or 'Repository' in x) and x not in classes for x in c['implements']):
        repos.append({'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'], 'line': c['line']})

# ---------------------------------------------------------------- class-level reference edges
class_edges = collections.defaultdict(lambda: collections.Counter())  # (from,to)->roles
def role_of(c):
    f = c['fqn']
    if f in ent_info: return 'entity'
    if f in views: return 'view'
    if ann(c, 'ResourceRole') or ann(c, 'RowLevelRole'): return 'role'
    if ann(c, 'Service') : return 'service'
    if ann(c, 'Repository') or any('Repository' in x for x in c['implements']): return 'repository'
    if ann(c, 'Configuration'): return 'config'
    if ann(c, 'Component'): return 'component'
    return 'other'
for f, c in classes.items():
    c['role'] = role_of(c)
ref_edges = []   # (from, to)
for f, c in classes.items():
    targets = set()
    for nm, fq in c['_imports'].items():
        if fq in classes and nm in c['_body_ids']: targets.add(fq)
    for nm in c['_body_ids']:
        if nm in internal_by_pkg.get(c['pkg'], {}) and nm != c['name']: targets.add(internal_by_pkg[c['pkg']][nm])
    for w in c['_wild']:
        for nm, fq in internal_by_pkg.get(w, {}).items():
            if nm in c['_body_ids']: targets.add(fq)
    # direct qualified references skipped (rare)
    targets.discard(f)
    for t in targets: ref_edges.append((f, t))

# module-level class edges
mod_ref = collections.defaultdict(lambda: {'main': collections.Counter(), 'test': collections.Counter()})
cross_refs = []  # cross-module class refs (main only) for evidence
for f, t in ref_edges:
    a, b = classes[f], classes[t]
    if a['module'] == b['module']: continue
    ss = 'test' if a['sourceSet'] == 'test' else 'main'
    mod_ref[(a['module'], b['module'])][ss][(a['role'], b['role'])] += 1
    cross_refs.append({'from': f, 'to': t, 'fromModule': a['module'], 'toModule': b['module'], 'ss': ss,
                       'fromRole': a['role'], 'toRole': b['role'], 'file': a['file'], 'line': a['line']})

# ---------------------------------------------------------------- JmixModule
jmix_modules = []
for f, c in classes.items():
    a = ann(c, 'JmixModule')
    if not a: continue
    nm = ann_named(a['args'])
    dep = class_lits(nm.get('dependsOn', ''))
    res = [resolve(c, d) for d in dep]
    jmix_modules.append({'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'file': c['file'], 'line': a['line'],
                         'id': lit(nm.get('id')), 'dependsOn': [{'class': r[0], 'internal': r[1] == 'internal',
                                                                'module': classes[r[0]]['module'] if r[1] == 'internal' else None} for r in res]})
# component scan base packages / @Import per config class
scan_info = []
for f, c in classes.items():
    a = ann(c, 'ComponentScan')
    if a and ann(c, 'JmixModule'):
        scan_info.append({'class': f, 'module': c['module'], 'args': re.sub(r'\s+', ' ', a['args'])[:200]})
# Spring Boot auto configuration imports / spring.factories
autocfg = []
for mid, m in modules.items():
    base = os.path.join(os.path.dirname(ROOT), m['dir'])
    for dp, dn, fn in os.walk(base):
        dn[:] = [d for d in dn if d not in ('build', 'node_modules', '.jmix')]
        for f_ in fn:
            if f_.endswith('.imports') or f_ == 'spring.factories':
                if f_.startswith('._'): continue
                txt = read(os.path.join(dp, f_))
                for ln in txt.splitlines():
                    ln = ln.strip()
                    if ln and not ln.startswith('#') and '.' in ln:
                        autocfg.append({'module': mid, 'file': rel(os.path.join(dp, f_)), 'entry': ln.split('=')[-1].strip(' \\')})

# ---------------------------------------------------------------- interfaces / implementers (SPI)
def all_supers(c):
    out, stack, seen = [], [c], set()
    while stack:
        x = stack.pop()
        if x['fqn'] in seen: continue
        seen.add(x['fqn'])
        sup = []
        if x['ext_res']: sup.append(x['ext_res'])
        for i in x['implements']:
            sup.append(resolve(x, i)[0])
        for s in sup:
            out.append(s)
            if s in classes: stack.append(classes[s])
    return out
impls = collections.defaultdict(list)    # supertype fqn -> list of classes (transitive)
for f, c in classes.items():
    for s in set(all_supers(c)):
        if s in classes: impls[s].append(f)
spi = []
for f, c in classes.items():
    if c['kind'] != 'interface' or c['sourceSet'] != 'main': continue
    ims = [i for i in impls.get(f, []) if classes[i]['kind'] != 'interface']
    if not ims and not any(classes[i]['kind'] == 'interface' for i in impls.get(f, [])): 
        spi.append({'interface': f, 'module': c['module'], 'file': c['file'], 'line': c['line'], 'implementers': []}); continue
    spi.append({'interface': f, 'module': c['module'], 'file': c['file'], 'line': c['line'],
                'implementers': [{'class': i, 'module': classes[i]['module'], 'sourceSet': classes[i]['sourceSet'],
                                  'file': classes[i]['file'], 'line': classes[i]['line'], 'kind': classes[i]['kind']} for i in impls.get(f, [])]})
# cross-module subclassing (non-interface)
subclass_cross = []
for f, c in classes.items():
    if c['ext_res'] in classes and classes[c['ext_res']]['module'] != c['module']:
        subclass_cross.append({'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'super': c['ext_res'],
                               'superModule': classes[c['ext_res']]['module'], 'role': c['role'], 'file': c['file'], 'line': c['line']})

# event listeners
listeners = []
for f, c in classes.items():
    for m in c['methods']:
        for a in m['anns']:
            if a['name'] in ('EventListener', 'TransactionalEventListener'):
                evs = []
                for (pt, pargs) in m['params']:
                    t = resolve(c, pt)
                    ev = {'type': t[0], 'internal': t[1] == 'internal', 'args': []}
                    for pa in pargs:
                        r = resolve(c, pa)
                        ev['args'].append({'type': r[0], 'internal': r[1] == 'internal',
                                           'module': classes[r[0]]['module'] if r[1] == 'internal' else None})
                    ev['module'] = classes[t[0]]['module'] if t[1] == 'internal' else None
                    evs.append(ev)
                listeners.append({'class': f, 'module': c['module'], 'sourceSet': c['sourceSet'], 'method': m['name'],
                                  'ann': a['name'], 'events': evs, 'file': c['file'], 'line': a['line']})

# ---------------------------------------------------------------- XML: views, menu, liquibase
def parse_xml(p):
    try:
        return ET.parse(p).getroot()
    except Exception as e:
        return None
def ln(e): return e.tag.split('}')[-1]
xml_views, menus, liquibase, msg_bundles = [], [], [], collections.Counter()
xml_count = collections.Counter()
res_index = {}   # (module, resource path relative to resources root) -> abs path
for mid, m in modules.items():
    base = os.path.join(os.path.dirname(ROOT), m['dir'])
    for dp, dn, fn in os.walk(base):
        dn[:] = [d for d in dn if d not in ('build', 'node_modules', '.jmix', 'generated', 'bundles')]
        for f_ in fn:
            if f_.startswith('._'): continue
            p = os.path.join(dp, f_)
            ss = sourceset(p)
            mm = re.search(r'/src/(main|test)/resources/(.*)$', p)
            if mm: res_index[(mid, mm.group(2), ss)] = p
            if f_.startswith('messages') and f_.endswith('.properties'): msg_bundles[mid] += 1
            if not f_.endswith('.xml'): continue
            root = parse_xml(p)
            if root is None: continue
            tag, ns = ln(root), root.tag[1:].split('}')[0] if root.tag.startswith('{') else ''
            if tag in ('view', 'fragment') and 'flowui/view' in ns or (tag == 'fragment' and 'flowui/fragment' in ns):
                classes_in = []
                for el in root.iter():
                    cl = el.get('class')
                    if cl and re.match(r'^[a-z][\w.]+\.[A-Z]\w*$', cl): classes_in.append({'tag': ln(el), 'class': cl, 'id': el.get('id')})
                fr_refs = [el.get('class') for el in root.iter() if ln(el) == 'fragment' and el.get('class')]
                txt = read(p).splitlines()
                xml_views.append({'module': mid, 'sourceSet': ss, 'file': rel(p), 'root': tag, 'rootAttrs': dict(root.attrib),
                                  'dataClasses': classes_in, 'fragmentRefs': fr_refs, 'res': mm.group(2) if mm else None})
                xml_count[(mid, 'fragment' if tag == 'fragment' else 'viewXml')] += 1
            elif tag == 'menu-config':
                items = []
                def walk(el, path):
                    for ch in el:
                        t = ln(ch)
                        if t == 'menu':
                            items.append({'type': 'menu', 'id': ch.get('id'), 'path': '/'.join(path), 'line': None})
                            walk(ch, path + [ch.get('id') or '?'])
                        elif t == 'item':
                            items.append({'type': 'item', 'id': ch.get('id'), 'view': ch.get('view'), 'bean': ch.get('bean'),
                                          'path': '/'.join(path)})
                walk(root, [])
                # line numbers
                txt = read(p).splitlines()
                for it in items:
                    key = it.get('view') or it.get('id')
                    for k, l in enumerate(txt, 1):
                        if it['type'] == 'item' and it.get('view') and ('view="%s"' % it['view']) in l: it['line'] = k; break
                        if it['type'] == 'menu' and ('<menu id="%s"' % it['id']) in l: it['line'] = k; break
                menus.append({'module': mid, 'sourceSet': ss, 'file': rel(p), 'order': root.get('order'), 'items': items})
            elif tag == 'databaseChangeLog':
                cs, tables, incs = [], collections.defaultdict(set), []
                txt = read(p)
                for el in root.iter():
                    t = ln(el)
                    if t == 'changeSet':
                        cs.append({'id': el.get('id'), 'author': el.get('author')})
                    elif t == 'include' or t == 'includeAll':
                        incs.append(el.get('file') or el.get('path'))
                    elif t == 'createTable': tables['create'].add((el.get('tableName') or '').upper())
                    elif t == 'renameTable':
                        tables['create'].add((el.get('newTableName') or '').upper())
                        tables['rename'].add((el.get('oldTableName') or '').upper() + '->' + (el.get('newTableName') or '').upper())
                    elif t in ('addColumn', 'dropColumn', 'modifyDataType', 'createIndex', 'addNotNullConstraint', 'dropNotNullConstraint',
                               'addUniqueConstraint', 'dropTable', 'renameColumn', 'addDefaultValue', 'update', 'insert', 'delete', 'dropIndex'):
                        if el.get('tableName'): tables['alter:' + t].add(el.get('tableName').upper())
                    elif t == 'addForeignKeyConstraint':
                        tables['fk'].add((el.get('baseTableName') or '').upper() + '->' + (el.get('referencedTableName') or '').upper())
                    elif t == 'dropForeignKeyConstraint' and el.get('baseTableName'):
                        tables['alter:dropFk'].add(el.get('baseTableName').upper())
                liquibase.append({'module': mid, 'sourceSet': ss, 'file': rel(p), 'changeSets': cs,
                                  'create': sorted(tables['create']), 'renames': sorted(tables['rename']), 'fks': sorted(tables['fk']),
                                  'alter': sorted({x for k, v in tables.items() if k.startswith('alter:') for x in v}),
                                  'includes': incs})
            xml_count[(mid, 'xml')] += 1

# link views with xml descriptors
for f, v in views.items():
    if v['descriptor']:
        c = classes[f]
        path = v['descriptor'] if '/' in v['descriptor'] else c['pkg'].replace('.', '/') + '/' + v['descriptor']
        for ss in ('main', 'test'):
            p = res_index.get((v['module'], path, ss))
            if p: v['xml'] = rel(p); break
        if not v['xml']: v['xmlMissing'] = path
xml_by_file = {x['file']: x for x in xml_views}
for f, v in views.items():
    x = xml_by_file.get(v['xml'])
    v['xmlRoot'] = x['rootAttrs'] if x else None
    v['xmlDataClasses'] = x['dataClasses'] if x else []

# ---------------------------------------------------------------- sizes
LOC = collections.Counter()
for p, mid in all_files:
    if p.endswith('.java') and sourceset(p) == 'main':
        LOC[mid] += sum(1 for l in read(p).splitlines() if l.strip())
sizes = {}
for mid in modules:
    cl = [c for c in classes.values() if c['module'] == mid and c['sourceSet'] == 'main']
    sizes[mid] = {
        'javaFilesMain': sum(1 for p, m in all_files if m == mid and p.endswith('.java') and sourceset(p) == 'main'),
        'javaFilesTest': sum(1 for p, m in all_files if m == mid and p.endswith('.java') and sourceset(p) == 'test'),
        'locMain': LOC[mid],
        'entitiesPersistent': sum(1 for e in ent_info.values() if e['module'] == mid and e['sourceSet'] == 'main' and e['persistent']),
        'entitiesNonPersistent': sum(1 for e in ent_info.values() if e['module'] == mid and e['sourceSet'] == 'main' and not e['persistent'] and not e['mappedSuperclass'] and not e['embeddable']),
        'mappedSuperclass': sum(1 for e in ent_info.values() if e['module'] == mid and e['sourceSet'] == 'main' and e['mappedSuperclass']),
        'enums': sum(1 for c in cl if c['kind'] == 'enum'),
        'views': sum(1 for v in views.values() if v['module'] == mid and v['sourceSet'] == 'main'),
        'viewXml': sum(1 for x in xml_views if x['module'] == mid and x['sourceSet'] == 'main' and x['root'] == 'view'),
        'fragmentXml': sum(1 for x in xml_views if x['module'] == mid and x['sourceSet'] == 'main' and x['root'] == 'fragment'),
        'services': sum(1 for b in beans if b['module'] == mid and b['sourceSet'] == 'main' and b['kind'] == 'Service'),
        'components': sum(1 for b in beans if b['module'] == mid and b['sourceSet'] == 'main' and b['kind'] == 'Component'),
        'restControllers': sum(1 for b in beans if b['module'] == mid and b['sourceSet'] == 'main' and b['kind'] in ('RestController', 'Controller')),
        'repositories': sum(1 for r in repos if r['module'] == mid and r['sourceSet'] == 'main'),
        'configs': sum(1 for b in beans if b['module'] == mid and b['sourceSet'] == 'main' and b['kind'] == 'Configuration'),
        'interfaces': sum(1 for c in cl if c['kind'] == 'interface'),
        'roles': sum(1 for r in roles if r['module'] == mid and r['sourceSet'] == 'main'),
        'menuItems': sum(1 for mm_ in menus if mm_['module'] == mid and mm_['sourceSet'] == 'main' for it in mm_['items'] if it['type'] == 'item'),
        'changelogFiles': sum(1 for l in liquibase if l['module'] == mid and l['sourceSet'] == 'main'),
        'changeSets': sum(len(l['changeSets']) for l in liquibase if l['module'] == mid and l['sourceSet'] == 'main'),
        'messageBundles': msg_bundles[mid],
    }

# ---------------------------------------------------------------- JSON
def clean_cls(c):
    return {k: v for k, v in c.items() if not k.startswith('_')}
model = {
    'root': rel(ROOT), 'absBase': os.path.dirname(ROOT), 'kotlinFiles': len(kt_files),
    'builds': builds, 'modules': modules, 'hardListedInRootBuildGradle': hard_listed,
    'classes': {f: {k: v for k, v in clean_cls(c).items() if k in ('fqn', 'name', 'pkg', 'kind', 'module', 'file', 'sourceSet', 'line', 'extends', 'ext_res', 'implements', 'role')} for f, c in classes.items()},
    'entities': ent_info, 'views': views, 'xmlViews': xml_views, 'menus': menus, 'beans': beans, 'roles': roles,
    'repositories': repos, 'jmixModules': jmix_modules, 'componentScans': scan_info, 'autoConfigImports': autocfg,
    'spi': spi, 'subclassCross': subclass_cross, 'listeners': listeners, 'liquibase': liquibase,
    'crossRefs': cross_refs, 'sizes': sizes,
    'refEdgesCount': len(ref_edges), 'refEdges': ref_edges,
}
json.dump(model, open(OUT, 'w'), indent=1, ensure_ascii=False)
print('classes', len(classes), 'entities', len(ent_info), 'views', len(views), 'beans', len(beans), 'xml views', len(xml_views),
      'menus', len(menus), 'liquibase', len(liquibase), 'modules', len(modules), 'kt', len(kt_files), file=sys.stderr)
