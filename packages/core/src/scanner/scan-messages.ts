import path from 'node:path';

import type { GradleModuleInfo } from '../model/index.js';
import type { MessageBundleFact, MessageEntryFact, ScanGap } from '../model/index.js';
import { messageBundleNodeId } from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import {
  messageBundleMetadataFromPath,
  parseMessagePropertiesFile,
} from './properties/parse-messages.js';

export interface MessageScanAccum {
  messageBundles: MessageBundleFact[];
  messageEntries: MessageEntryFact[];
  gaps: ScanGap[];
}

export async function scanMessages(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<MessageScanAccum> {
  const accum: MessageScanAccum = {
    messageBundles: [],
    messageEntries: [],
    gaps: [],
  };

  for (const mod of modules) {
    for (const propsRel of mod.discoveredFiles.messageBundles) {
      const abs = path.join(workspaceRoot, propsRel);
      const text = await readTextFileOrNull(abs);
      if (text === null) {
        accum.gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read message bundle',
          path: propsRel,
        });
        continue;
      }
      const meta = messageBundleMetadataFromPath(propsRel);
      const bundleId = messageBundleNodeId(mod.id, meta.logicalName, meta.locale);
      accum.messageBundles.push({
        id: bundleId,
        moduleId: mod.id,
        file: propsRel,
        locale: meta.locale,
        logicalName: meta.logicalName,
        packagePrefix: meta.packagePrefix,
        provenance: { file: propsRel, line: 1, confidence: 'explicit' },
      });
      const parsed = parseMessagePropertiesFile(
        text,
        propsRel,
        mod.id,
        bundleId,
        meta.locale,
        meta.packagePrefix,
      );
      accum.gaps.push(...parsed.gaps);
      accum.messageEntries.push(...parsed.entries);
    }
  }

  accum.messageBundles.sort((a, b) => a.id.localeCompare(b.id));
  accum.messageEntries.sort((a, b) => a.id.localeCompare(b.id));

  return accum;
}