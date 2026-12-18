import type {
  DiagnosticFinding,
  GradleModuleInfo,
  MenuItemFact,
  MessageEntryFact,
  ProjectPropertiesFact,
} from '../model/index.js';
import { messagesByExactKey } from '../resolver/message-index.js';
import {
  isFrameworkMessageKey,
  packageFromJavaResourcePath,
  resolveMessageDictionaryKey,
} from '../resolver/msg-key-resolve.js';
import type { ParsedViewDescriptor } from '../scanner/xml/parse-view-descriptor.js';
import { stableDiagnosticId } from './diagnostic-id.js';

export interface MessageDiagnosticContext {
  modules: GradleModuleInfo[];
  messageEntries: MessageEntryFact[];
  projectProperties?: ProjectPropertiesFact;
  viewParseByPath: Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>;
  menuItems: MenuItemFact[];
}

export function runMissingMessageKeyDiagnostics(
  ctx: MessageDiagnosticContext,
): DiagnosticFinding[] {
  const findings: DiagnosticFinding[] = [];
  const projectHasBundles =
    ctx.messageEntries.length > 0 ||
    ctx.modules.some((m) => m.discoveredFiles.messageBundles.length > 0);

  const declaredLocales = ctx.projectProperties?.locales.map((l) => l.value) ?? [];

  const refs: {
    moduleId: string;
    rawKey: string;
    messagesGroup?: string;
    defaultPackage: string;
    provenance: import('../model/index.js').Provenance;
  }[] = [];

  for (const mod of ctx.modules) {
    for (const xmlPath of mod.discoveredFiles.viewXmlFiles) {
      const parsed = ctx.viewParseByPath.get(xmlPath);
      if (!parsed || parsed === 'parse-error' || parsed === 'fragment') {
        continue;
      }
      const defaultPackage = packageFromJavaResourcePath(xmlPath);
      for (const ref of parsed.messageRefs) {
        refs.push({
          moduleId: mod.id,
          rawKey: ref.messageKey,
          messagesGroup: parsed.messagesGroup,
          defaultPackage,
          provenance: ref.provenance,
        });
      }
    }
  }

  for (const item of ctx.menuItems) {
    if (!item.messageKey) {
      continue;
    }
    const mod = ctx.modules.find((m) =>
      m.discoveredFiles.menuXmlFiles.includes(item.provenance.file),
    );
    if (!mod) {
      continue;
    }
    refs.push({
      moduleId: mod.id,
      rawKey: item.messageKey,
      defaultPackage: packageFromJavaResourcePath(item.provenance.file),
      provenance: item.provenance,
    });
  }

  for (const ref of refs) {
    if (!projectHasBundles) {
      continue;
    }

    const resolved = resolveMessageDictionaryKey(ref.rawKey, {
      defaultPackage: ref.defaultPackage,
      messagesGroup: ref.messagesGroup,
    });
    if (resolved.dynamic) {
      continue;
    }
    if (!resolved.key) {
      continue;
    }
    if (isFrameworkMessageKey(resolved.key)) {
      const localHits = messagesByExactKey(ctx.messageEntries, resolved.key, {
        packagePrefix: ref.defaultPackage.replace(/\./g, '/'),
      });
      if (localHits.length === 0) {
        continue;
      }
    }

    const key = resolved.key;
    const defaultHits = messagesByExactKey(ctx.messageEntries, key, { locale: '' });
    const anyHits = messagesByExactKey(ctx.messageEntries, key);

    if (defaultHits.length === 0 && anyHits.length === 0) {
      const subject = key;
      findings.push({
        id: stableDiagnosticId('missing-message-key', subject, ref.provenance),
        ruleId: 'missing-message-key',
        severity: 'warning',
        status: 'violation',
        subject,
        message: `Message key not found in project bundles: ${key}`,
        provenance: ref.provenance,
      });
      continue;
    }

    if (declaredLocales.length > 0 && anyHits.length > 0) {
      const presentLocales = new Set(anyHits.map((h) => h.locale));
      for (const locale of declaredLocales) {
        if (presentLocales.has(locale)) {
          continue;
        }
        const subject = `${key}@${locale}`;
        findings.push({
          id: stableDiagnosticId('missing-message-key', subject, ref.provenance),
          ruleId: 'missing-message-key',
          severity: 'warning',
          status: 'violation',
          subject,
          message: `Message key "${key}" is missing for declared locale "${locale}"`,
          provenance: ref.provenance,
          details: { locale, key },
        });
      }
    }
  }

  if (!projectHasBundles && refs.length > 0) {
    const prov = {
      file: ctx.modules[0]?.directory ?? '.',
      line: 1,
      confidence: 'explicit' as const,
    };
    findings.push({
      id: stableDiagnosticId('missing-message-key', 'project:no-bundles', prov),
      ruleId: 'missing-message-key',
      severity: 'info',
      status: 'unknown',
      subject: 'project',
      message: 'No message bundles found in project; literal msg:// checks skipped',
      provenance: prov,
    });
  }

  findings.sort(compareFindings);
  return findings;
}

function compareFindings(a: DiagnosticFinding, b: DiagnosticFinding): number {
  return (
    a.ruleId.localeCompare(b.ruleId) ||
    (a.provenance.file ?? '').localeCompare(b.provenance.file ?? '') ||
    (a.provenance.line ?? 0) - (b.provenance.line ?? 0) ||
    a.subject.localeCompare(b.subject)
  );
}
