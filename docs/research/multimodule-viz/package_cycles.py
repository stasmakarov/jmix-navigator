#!/usr/bin/env python3
"""Package-level import cycles (SCC>1) over main sources -> package_cycles.json. Needs model.json with refEdges."""
import json, collections, sys
sys.setrecursionlimit(100000)
INP = sys.argv[1] if len(sys.argv) > 1 else 'model.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'package_cycles.json'
M = json.load(open(INP)); cl = M['classes']
edges = set()
for a, b in M['refEdges']:
    ca, cb = cl[a], cl[b]
    if ca['sourceSet'] != 'main' or cb['sourceSet'] != 'main': continue
    if ca['pkg'] != cb['pkg']: edges.add((ca['pkg'], cb['pkg']))
nodes = {x for e in edges for x in e}
adj = collections.defaultdict(set)
for a, b in edges: adj[a].add(b)
idx, low, st, on, res, c = {}, {}, [], set(), [], [0]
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
        if len(comp) > 1: res.append(sorted(comp))
for v in nodes:
    if v not in idx: sc(v)
mod_of = {}
for f, x in cl.items(): mod_of.setdefault(x['pkg'], set()).add(x['module'])
out = [{'packages': r, 'modules': sorted({m for p in r for m in mod_of[p]})} for r in res]
json.dump(out, open(OUT, 'w'), indent=1)
print('packages', len(nodes), 'edges', len(edges), 'cycles', len(res), 'cross-module cycles', sum(1 for o in out if len(o['modules']) > 1))
