#!/usr/bin/env python3
"""Fact-check skills/*/SKILL.md against the jmix-framework sources (shallow clones by tag).

Extracts Java identifiers, property keys, XML-extension namespace and Gradle/artifact names from the
skills and checks each one against one or more jmix source trees. No Gradle, no build: plain file
reading + regex. Typical runtime: a few seconds.
"""
import argparse, json, os, re, sys
from collections import defaultdict

# ---------- external (non-Jmix) identifiers: not checked, never fail ----------
EXTERNAL = {
    # Spring Framework / Spring Boot / Spring Security
    "Component": "Spring", "Configuration": "Spring", "ComponentScan": "Spring", "Primary": "Spring",
    "Bean": "Spring", "Order": "Spring", "PropertySource": "Spring", "RestController": "Spring",
    "Environment": "Spring", "Environment.getProperty": "Spring", "SecurityFilterChain": "Spring Security",
    "HttpSecurity": "Spring Security", "securityMatcher": "Spring Security", "permitAll": "Spring Security",
    "MockMvc": "Spring Test", "ConditionalOnProperty": "Spring Boot",
    # Vaadin
    "Route": "Vaadin", "AnonymousAllowed": "Vaadin", "com.vaadin.flow.server.auth.AnonymousAllowed": "Vaadin",
    "vaadinBuildFrontend": "Vaadin Gradle plugin", "vaadinClean": "Vaadin Gradle plugin",
    "vaadin.productionMode": "Vaadin Gradle plugin",
    "WebSecurityCustomizer": "Spring Security",
    "Column": "JPA (jakarta.persistence)", "Entity": "JPA (jakarta.persistence)",
    # Gradle / Spring Boot Gradle tasks
    "bootJar": "Spring Boot Gradle plugin", "bootRun": "Spring Boot Gradle plugin",
    "compileJava": "Gradle", "includeBuild": "Gradle", "distributionUrl": "Gradle wrapper",
}
# ---------- Jmix-related names that are examples / placeholders / other projects ----------
IGNORE = {
    "ExtDepartment": "example class from docs", "Department": "example class from docs",
    "ExtDepartmentListView": "example class from docs", "DepartmentListView": "example class from docs",
    "ExtDepartmentService": "example class from docs", "DepartmentService": "example class from docs",
    "MainView": "app template class (jmix-templates), not framework", "LoginView": "app template class (jmix-templates), not framework",
    "DatabaseUserRepository": "app template class (jmix-templates)", "DatabaseUserRepository.initAnonymousUser": "app template class (jmix-templates)",
    "Ext": "word fragment",
    "Replace": "mentioned only as \"do not invent @Replace-style annotations\"; not a Jmix annotation",
    "PublicSecurityConfiguration": "example class defined in the skill itself", "ext_": "prefix", "ntf_ReceivedInAppNotificationsDialog": "forum view id (example)",
    "appClosure": "navigator graph term", "overridesView": "navigator graph term", "replacesEntity": "navigator graph term",
    "listensTo": "navigator graph term", "implements": "navigator graph term", "core": "word",
}
SKIP_SKILL_PREFIXES = ("jmix-create-", "jmix-configure-", "jmix-extend-", "jmix-spring-", "jmix-composite-")

IDENT = r"[A-Za-z_][A-Za-z0-9_]*"
RE_FQN = re.compile(r"\b(?:[a-z][a-z0-9_]*\.){2,}[A-Z][A-Za-z0-9_]*\b")
RE_ANN = re.compile(r"@(" + IDENT + r"(?:\." + IDENT + r")*)")
RE_QUAL_CONST = re.compile(r"\b([A-Z][A-Za-z0-9_]*)\.([A-Z][A-Z0-9_]{2,})\b")
RE_MEMBER = re.compile(r"\b([A-Z][A-Za-z0-9_]*)#([a-z][A-Za-z0-9_]*)")
RE_HASH_MEMBER = re.compile(r"(?<![\w.])#([a-z][A-Za-z0-9_]*)")
RE_TYPE = re.compile(r"\b([A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*)\b")   # CamelCase with >=2 humps
RE_PROP = re.compile(r"(?<![\w./])(jmix(?:\.[a-z][a-z0-9-]*)+)(?![\w-])(?<!\.)")
RE_PKG = re.compile(r"(?<![\w.])(io\.jmix(?:\.[a-z][a-z0-9_]*)+)(?![\w])(?!\.[A-Z])")
RE_RESFILE = re.compile(r"(?<![\w.-])(module\.properties|rest-services\.xml)\b")
RE_ARTIFACT = re.compile(r"\b(jmix-[a-z]+(?:-[a-z]+)*-starter)\b")
RE_XMLNS = re.compile(r"http://jmix\.io/schema/flowui/view-ext\b")
RE_XMLATTR = re.compile(r"\bext:(index)\b")


def code_spans(md):
    """Return list of (text, is_code). Code = fenced blocks + inline spans."""
    out = []
    parts = re.split(r"(```.*?```)", md, flags=re.S)
    for p in parts:
        if p.startswith("```"):
            out.append((p, True)); continue
        for q in re.split(r"(`[^`\n]+`)", p):
            out.append((q, q.startswith("`")))
    return out


RE_BARE_MEMBER = re.compile(r"(?<![\w.])#([a-z][A-Za-z0-9_]*)")
RE_BARE_CONST = re.compile(r"^`\s*([A-Z][A-Z0-9_]{3,})\s*(?:-\s*\w+\s*)?`")
RE_WILD_SUFFIX = re.compile(r"(?<![\w])\*([A-Z][A-Za-z0-9]+)")
RE_WILD_PREFIX = re.compile(r"(?<![\w.])([A-Z][A-Z0-9]*_?)\*(?![\w])")


def extract_special(skill_dir, found):
    """Bare `#method` / `CONST` inside code spans are attributed to the nearest class named before them
    in the same skill; wildcards `*Suffix` and `PREFIX_*` are matched by suffix/prefix of type/constant names."""
    for name in sorted(os.listdir(skill_dir)):
        f = os.path.join(skill_dir, name, "SKILL.md")
        if not os.path.isfile(f):
            continue
        md = open(f, encoding="utf-8").read()
        md = re.sub(r"https?://(?!jmix\.io/schema)\S+", " ", md)
        last_member_owner = None
        last_const_owner = None
        for text, is_code in code_spans(md):
            if not is_code:
                continue
            events = []
            for m in RE_MEMBER.finditer(text):
                events.append((m.start(), "member_owner", m.group(1)))
            for m in RE_QUAL_CONST.finditer(text):
                events.append((m.start(), "const_owner", m.group(1)))
            for m in RE_BARE_MEMBER.finditer(text):
                events.append((m.start(), "bare_member", m.group(1)))
            for m in RE_BARE_CONST.finditer(text):
                events.append((m.start(), "bare_const", m.group(1)))
            for m in RE_WILD_SUFFIX.finditer(text):
                found.setdefault(("wildcard-suffix", m.group(1)), set()).add(name)
            for m in RE_WILD_PREFIX.finditer(text):
                found.setdefault(("wildcard-prefix", m.group(1)), set()).add(name)
            for _, kind, val in sorted(events):
                if kind == "member_owner":
                    last_member_owner = val
                elif kind == "const_owner":
                    last_const_owner = val
                elif kind == "bare_member" and last_member_owner:
                    found.setdefault(("member", f"{last_member_owner}#{val}"), set()).add(name)
                elif kind == "bare_const" and last_const_owner:
                    found.setdefault(("const", f"{last_const_owner}.{val}"), set()).add(name)


def extract(skill_dir):
    found = {}   # (kind, ident) -> set(skills)
    for name in sorted(os.listdir(skill_dir)):
        f = os.path.join(skill_dir, name, "SKILL.md")
        if not os.path.isfile(f):
            continue
        md = open(f, encoding="utf-8").read()
        md = re.sub(r"https?://(?!jmix\.io/schema)\S+", " ", md)      # drop links (forum.jmix.io/...), keep xmlns URIs
        def add(kind, ident):
            found.setdefault((kind, ident), set()).add(name)
        for text, is_code in code_spans(md):
            for m in RE_PROP.finditer(text):
                k = m.group(1)
                if not k.endswith(".*"):
                    add("property", k)
            for m in RE_PKG.finditer(text):
                add("package", m.group(1))
            for m in RE_FQN.finditer(text):
                s = m.group(0)
                if s.startswith("io.jmix") or s.startswith("com.vaadin") or s.startswith("org.springframework"):
                    add("fqn", s)
            for m in RE_ARTIFACT.finditer(text):
                add("artifact", m.group(1))
            for m in RE_RESFILE.finditer(text):
                add("resource-file", m.group(1))
            if RE_XMLNS.search(text):
                add("xml-namespace", "http://jmix.io/schema/flowui/view-ext")
            for m in RE_XMLATTR.finditer(text):
                add("xml-ext-attr", m.group(1))
            if not is_code:
                # outside code: only @Annotations and CamelCase-with-2-humps are too noisy -> take annotations only
                for m in RE_ANN.finditer(text):
                    add("annotation", m.group(1))
                for m in RE_TYPE.finditer(text):
                    add("type", m.group(1))
                continue
            for m in RE_ANN.finditer(text):
                n = m.group(1)
                if re.match(r"^[A-Z]\w*\.[a-z]\w*$", n):
                    add("ann-attr", n)
                else:
                    add("annotation", n)
            for m in RE_MEMBER.finditer(text):
                add("member", f"{m.group(1)}#{m.group(2)}")
            for m in RE_QUAL_CONST.finditer(text):
                add("const", f"{m.group(1)}.{m.group(2)}")
            for m in RE_TYPE.finditer(text):
                add("type", m.group(1))
    return found


# ---------- index of a jmix source tree ----------
TEXT_EXT = (".java", ".groovy", ".kt", ".properties", ".json", ".xsd", ".gradle", ".kts", ".xml")

class Index:
    def __init__(self, root):
        self.root = root
        self.files = []
        for dp, dns, fns in os.walk(root):
            dns[:] = [d for d in dns if d not in (".git", "build", "node_modules")]
            for fn in fns:
                if fn.endswith(TEXT_EXT):
                    p = os.path.join(dp, fn)
                    rel = os.path.relpath(p, root)
                    tmpl = "/jmix-templates/" in "/" + rel
                    test = "/src/test/" in "/" + rel or "/src/testFixtures/" in "/" + rel
                    self.files.append((rel, p, tmpl, test))
        self.text = {}
        self.types = defaultdict(list)        # simple name -> [(rel, kind, tmpl)]
        self.ann = defaultdict(list)
        self.fqn = defaultdict(list)
        self.pkgs = defaultdict(list)
        self.methods = defaultdict(list)      # class -> set(method names)
        self.consts = defaultdict(list)       # class -> set(constants)
        self.props = defaultdict(list)        # key -> [rel]
        self.ann_attrs = defaultdict(set)    # annotation -> set(attribute names)

    def read(self, p):
        if p not in self.text:
            try:
                self.text[p] = open(p, encoding="utf-8", errors="replace").read()
            except OSError:
                self.text[p] = ""
        return self.text[p]

    def build(self):
        decl = re.compile(r"(?<![\w.])(@interface|class|interface|enum|record)\s+([A-Z][A-Za-z0-9_]*)")
        pkg_re = re.compile(r"^\s*package\s+([\w.]+)\s*;", re.M)
        method_re = re.compile(r"\b(?:public|protected|private|static|default|abstract|synchronized|final|\s)+[\w<>\[\],.?\s]+?\b([a-z]\w*)\s*\(")
        const_re = re.compile(r"^\s*(?:public\s+|static\s+|final\s+)*[A-Za-z_][\w<>\[\],. ]*\s+([A-Z][A-Z0-9_]{1,})\s*=", re.M)
        enum_const_re = re.compile(r"^\s*([A-Z][A-Z0-9_]{1,})\s*(?:\(|,|;|$)", re.M)
        for rel, p, tmpl, test in self.files:
            if test:
                continue
            t = self.read(p)
            if p.endswith((".java", ".groovy", ".kt")):
                pk = pkg_re.search(t)
                pkg = pk.group(1) if pk else ""
                decls = list(decl.finditer(t))
                for m in decls:
                    kind, nm = m.group(1), m.group(2)
                    (self.ann if kind == "@interface" else self.types)[nm].append((rel, kind, tmpl))
                    if pkg:
                        self.fqn[pkg + "." + nm].append(rel)
                if pkg:
                    self.pkgs[pkg].append(rel)
                for m in decls:
                    if m.group(1) == "@interface":
                        body = t[m.end():]
                        self.ann_attrs[m.group(2)] |= set(re.findall(r"\b\w[\w<>\[\],. ]*?\s+([a-z]\w*)\s*\(\s*\)", body))
                # members per declared type (top-level only is enough for our skills)
                if decls:
                    ms = set(m.group(1) for m in method_re.finditer(t))
                    cs = set(m.group(1) for m in const_re.finditer(t)) | set(m.group(1) for m in enum_const_re.finditer(t))
                    for m in decls:
                        self.methods[m.group(2)].append((ms, rel))
                        self.consts[m.group(2)].append((cs, rel))
            # properties
            if p.endswith((".properties", ".json", ".java", ".groovy", ".xml", ".xsd")):
                for m in re.finditer(r"(?<![\w.-])((?:jmix|vaadin)(?:\.[a-z0-9][a-z0-9-]*)+)", t):
                    self.props[m.group(1)].append(rel)
                for m in re.finditer(r"@ConfigurationProperties\(\s*(?:prefix\s*=\s*|value\s*=\s*)?\"([\w.-]+)\"", t):
                    self.props[m.group(1)].append(rel)
            if p.endswith(".xsd"):
                for m in re.finditer(r'targetNamespace="([^"]+)"', t):
                    self.props["xmlns:" + m.group(1)].append(rel)
        return self

    # ---- lookups ----
    def _first(self, lst):
        real = [x for x in lst if not x[-1]]
        return (real or lst)

    def find_annotation(self, n):
        if n in self.ann:
            return self._first(self.ann[n])[0][0]
        return None

    def find_type(self, n):
        for d in (self.types, self.ann):
            if n in d:
                return self._first(d[n])[0][0]
        return None

    def find_fqn(self, n):
        if n in self.fqn:
            return self.fqn[n][0]
        return None

    def find_package(self, n):
        cands = [k for k in self.pkgs if k == n or k.startswith(n + ".")]
        if cands:
            return self.pkgs[sorted(cands)[0]][0]
        return None

    def find_member(self, cls, mem):
        for ms, rel in self.methods.get(cls, []):
            if mem in ms:
                return rel
        return None

    def find_const(self, cls, c):
        for cs, rel in self.consts.get(cls, []):
            if c in cs:
                return rel
        return None

    def find_prop(self, k):
        if k in self.props:
            return self.props[k][0]
        return None

    def find_ann_attr(self, n):
        ann, attr = n.split(".")
        for d in (self.ann,):
            if ann in d and attr in self.ann_attrs.get(ann, ()):
                return self._first(d[ann])[0][0]
        return None

    def find_wildcard_prefix(self, p):
        for cls, lst in self.consts.items():
            for cs, rel in lst:
                if any(c.startswith(p) for c in cs):
                    return rel
        return None

    def find_wildcard_suffix(self, sfx):
        for d in (self.types, self.ann):
            for nm, lst in d.items():
                if nm.endswith(sfx) and nm != sfx:
                    return self._first(lst)[0][0]
        return None

    def find_resource_file(self, n):
        fallback = None
        for rel, p, tmpl, test in self.files:
            if os.path.basename(p) == n:
                if not test and not tmpl:
                    return rel
                fallback = fallback or rel + " (test/template only)"
        return fallback

    def find_artifact(self, a):
        short = a[len("jmix-"):]
        for rel, p, tmpl, test in self.files:
            if tmpl:
                continue
            if p.endswith(".gradle") and re.search(r"archives(?:Base)?Name\s*=\s*['\"]" + re.escape(a) + r"['\"]", self.read(p)):
                return rel
        for dp, dns, fns in os.walk(self.root):
            if os.path.basename(dp) == short and "jmix-templates" not in dp:
                return os.path.relpath(dp, self.root)
        return None

    def find_xml_ns(self, ns):
        return self.find_prop("xmlns:" + ns)

    def find_xml_attr(self, a):
        for rel, p, tmpl, test in self.files:
            if p.endswith("view-ext.xsd") and re.search(r'<xs:attribute name="' + re.escape(a) + '"', self.read(p)):
                return rel
        return None


def lookup(idx, kind, ident):
    if kind == "annotation":
        if "." in ident:
            base = ident.split(".")[-1]
            return idx.find_annotation(base) if not ident.startswith("com.vaadin") else None
        return idx.find_annotation(ident)
    if kind == "type":
        return idx.find_type(ident)
    if kind == "fqn":
        return idx.find_fqn(ident)
    if kind == "package":
        return idx.find_package(ident)
    if kind == "member":
        c, m = ident.split("#")
        return idx.find_member(c, m)
    if kind == "const":
        c, m = ident.split(".")
        return idx.find_const(c, m)
    if kind == "property":
        return idx.find_prop(ident)
    if kind == "ann-attr":
        return idx.find_ann_attr(ident)
    if kind == "wildcard-prefix":
        return idx.find_wildcard_prefix(ident)
    if kind == "wildcard-suffix":
        return idx.find_wildcard_suffix(ident)
    if kind == "resource-file":
        return idx.find_resource_file(ident)
    if kind == "artifact":
        return idx.find_artifact(ident)
    if kind == "xml-namespace":
        return idx.find_xml_ns(ident)
    if kind == "xml-ext-attr":
        return idx.find_xml_attr(ident)
    return None


def is_external(ident):
    if ident in EXTERNAL:
        return EXTERNAL[ident]
    if ident.startswith(("org.springframework", "com.vaadin", "jakarta.", "javax.")):
        return "external"
    return None


def is_ignored(ident):
    if ident in IGNORE:
        return IGNORE[ident]
    if ident.startswith(SKIP_SKILL_PREFIXES):
        return "skill name"
    return None


def main():
    ap = argparse.ArgumentParser(description="Fact-check skills against jmix-framework sources")
    ap.add_argument("--skills-dir", default=None, help="directory with <skill>/SKILL.md (default: <repo>/skills)")
    ap.add_argument("--jmix-src", action="append", required=True, help="jmix source tree; repeat for several refs")
    ap.add_argument("--ref-name", action="append", default=None, help="label for the matching --jmix-src (same order)")
    ap.add_argument("--json", help="also write results as JSON")
    ap.add_argument("--show-skipped", action="store_true", help="also list external/ignored identifiers")
    a = ap.parse_args()
    here = os.path.dirname(os.path.abspath(__file__))
    skills_dir = a.skills_dir or os.path.normpath(os.path.join(here, "..", "..", "skills"))
    names = a.ref_name or []
    refs = []
    for i, src in enumerate(a.jmix_src):
        label = names[i] if i < len(names) else os.path.basename(os.path.normpath(src))
        refs.append((label, Index(src).build()))
    ids = extract(skills_dir)
    extract_special(skills_dir, ids)
    for (kind, ident) in list(ids):
        if kind == "type" and ("wildcard-suffix", ident) in ids:
            ids[("wildcard-suffix", ident)] |= ids.pop((kind, ident))
    # a bare type that is also an annotation is reported once, as annotation
    for (kind, ident) in list(ids):
        if kind == "type" and ("annotation", ident) in ids:
            ids[("annotation", ident)] |= ids.pop((kind, ident))
    rows = []
    fail = False
    for (kind, ident), skills in sorted(ids.items(), key=lambda x: (x[0][0], x[0][1].lower())):
        ext = is_external(ident); ign = is_ignored(ident)
        res = {}
        for label, idx in refs:
            res[label] = lookup(idx, kind, ident)
        row = dict(kind=kind, identifier=ident, skills=sorted(skills), refs={k: v for k, v in res.items()})
        if ext:
            row["status"] = "external"; row["note"] = ext
        elif ign:
            row["status"] = "ignored"; row["note"] = ign
        else:
            hits = [v for v in res.values() if v]
            if len(hits) == len(refs):
                row["status"] = "ok"
            elif hits:
                row["status"] = "version-only"
            else:
                row["status"] = "MISSING"; fail = True
        rows.append(row)
    labels = [l for l, _ in refs]
    hdr = ["identifier", "kind", "skill"] + labels + ["where found", "status"]
    print("| " + " | ".join(hdr) + " |")
    print("|" + "---|" * len(hdr))
    for r in rows:
        if r["status"] in ("external", "ignored") and not a.show_skipped:
            continue
        cells = [f"`{r['identifier']}`", r["kind"], ", ".join(s.replace("jmix-", "", 1) for s in r["skills"])]
        for l in labels:
            cells.append("yes" if r["refs"][l] else ("—" if r["status"] in ("external", "ignored") else "no"))
        where = next((r["refs"][l] for l in labels if r["refs"][l]), "")
        cells += [f"`{where}`" if where else "", r["status"] + (f" ({r['note']})" if r.get("note") else "")]
        print("| " + " | ".join(cells) + " |")
    cnt = defaultdict(int)
    for r in rows:
        cnt[r["status"]] += 1
    print()
    print("summary:", dict(cnt))
    if a.json:
        json.dump(rows, open(a.json, "w"), indent=1, ensure_ascii=False)
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
