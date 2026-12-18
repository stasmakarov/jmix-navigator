import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  filterGraphNodesAndEdges,
  filterGraphPathsForExport,
  type GraphEdge,
  type GraphNode,
} from '../src/graph/index.js';

describe('graph export hygiene', () => {
  const nodes: GraphNode[] = [
    {
      id: 'entity:a',
      kind: 'entity',
      label: 'a.A',
      provenance: {
        source: { file: 'keep/A.java', range: { line: 1 } },
        extractor: 'scanner/java-entity',
        confidence: 'explicit',
      },
    },
    {
      id: 'entity:b',
      kind: 'entity',
      label: 'a.B',
      provenance: {
        source: { file: 'secret/B.java', range: { line: 2 } },
        extractor: 'scanner/java-entity',
        confidence: 'explicit',
      },
    },
  ];

  const edges: GraphEdge[] = [
    {
      id: 'relatesTo:1',
      kind: 'relatesTo',
      from: 'entity:a',
      to: 'entity:b',
      provenance: {
        source: { file: 'keep/A.java', range: { line: 5 } },
        extractor: 'scanner/java-entity-relation',
        confidence: 'explicit',
      },
    },
  ];

  it('keeps zero-edge same-node paths but drops paths that lost all edges to filtering', () => {
    const a: GraphNode = nodes[0]!;
    const same = filterGraphPathsForExport(
      [{ edges: [] }],
      [a],
      undefined,
      { fromId: 'entity:a', toId: 'entity:a' },
    );
    expect(same).toEqual([{ edges: [] }]);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-hygiene-paths-'));
    try {
      fs.writeFileSync(path.join(tmp, '.cursorignore'), 'secret/**\n');
      const lost = filterGraphPathsForExport(
        [{ edges }],
        nodes,
        tmp,
        { fromId: 'entity:a', toId: 'entity:b' },
      );
      expect(lost).toEqual([]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('drops ignored nodes and edges without both endpoints', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-hygiene-'));
    try {
      fs.writeFileSync(path.join(tmp, '.cursorignore'), 'secret/**\n');
      const out = filterGraphNodesAndEdges(nodes, edges, tmp);
      expect(out.nodes.map((n) => n.id)).toEqual(['entity:a']);
      expect(out.edges).toHaveLength(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});