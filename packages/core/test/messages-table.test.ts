import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseCursorIgnoreContent } from '../src/context/cursorignore.js';
import type { MessageBundleFact, MessageEntryFact } from '../src/model/facts.js';
import { messageBundleNodeId, messageEntryNodeId } from '../src/model/ids.js';
import { scanProject } from '../src/discovery/scan-project.js';
import {
  buildMessagesTable,
  columnIdForLocale,
  declaredLocalesFromScan,
  findCrossBundleKeyConflicts,
  listLogicalMessageBundles,
  logicalMessageBundleId,
  messageBundleFilePath,
  messagesFileEditability,
  toMessagesTableView,
} from '../src/properties/index.js';

const FIXTURE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures/jmix-composite-e2e',
);

function bundle(
  moduleId: string,
  locale: string,
  file: string,
  packagePrefix?: string,
): MessageBundleFact {
  return {
    id: messageBundleNodeId(moduleId, 'messages', locale),
    moduleId,
    file,
    locale,
    logicalName: 'messages',
    packagePrefix,
    provenance: { file, line: 1, confidence: 'explicit' },
  };
}

function entry(
  bundleFact: MessageBundleFact,
  key: string,
  value: string,
): MessageEntryFact {
  return {
    id: messageEntryNodeId(bundleFact.id, key),
    bundleId: bundleFact.id,
    locale: bundleFact.locale,
    key,
    value,
    file: bundleFact.file,
    line: 1,
    moduleId: bundleFact.moduleId,
    packagePrefix: bundleFact.packagePrefix,
    provenance: { file: bundleFact.file, line: 1, confidence: 'explicit' },
  };
}

describe('logical message bundles', () => {
  it('groups locale files the same way as the messages scanner', async () => {
    const scan = await scanProject(FIXTURE);
    const groups = listLogicalMessageBundles(scan.messageBundles, scan.modules);
    const common = groups.find((group) => group.packagePrefix === 'com.e2e.common');
    expect(common).toBeDefined();
    expect(common?.files.map((file) => file.locale).sort()).toEqual(['', 'ru']);
    expect(common?.id).toBe(logicalMessageBundleId(common!));
    const samePackage = scan.messageBundles.filter((item) => item.packagePrefix === 'com.e2e.common');
    expect(new Set(samePackage.map((item) => logicalMessageBundleId(item))).size).toBe(1);
  });

  it('does not merge bundles that only share a key prefix across packages', () => {
    const moduleId = 'module:app';
    const a = bundle(moduleId, 'en', 'src/main/resources/com/a/messages_en.properties', 'com.a');
    const b = bundle(moduleId, 'en', 'src/main/resources/com/b/messages_en.properties', 'com.b');
    const groups = listLogicalMessageBundles([a, b], [{ id: moduleId, name: 'app' }]);
    expect(groups).toHaveLength(2);
  });

  it('reports the same key in another bundle of the module', () => {
    const moduleId = 'module:app';
    const en = bundle(moduleId, 'en', 'src/main/resources/com/a/messages_en.properties', 'com.a');
    const ru = bundle(moduleId, 'ru', 'src/main/resources/com/a/messages_ru.properties', 'com.a');
    const other = bundle(moduleId, '', 'src/main/resources/com/b/messages.properties', 'com.b');
    const rows = [
      entry(en, 'shared', 'en'),
      entry(ru, 'shared', 'ru'),
      entry(en, 'only', 'x'),
      entry(other, 'shared', 'other'),
    ];
    const conflicts = findCrossBundleKeyConflicts([en, ru, other], rows, logicalMessageBundleId(en));
    expect(conflicts).toEqual([{ key: 'shared', otherBundle: 'com.b/messages' }]);
  });
});

describe('buildMessagesTable', () => {
  const en = 'src/main/resources/com/foo/messages_en.properties';
  const ru = 'src/main/resources/com/foo/messages_ru.properties';
  const def = 'src/main/resources/com/foo/messages.properties';

  it('orders keys from the default file, distinguishes missing/empty/whitespace, and keeps fallback out of the cell', () => {
    const model = buildMessagesTable({
      id: 'g',
      title: 'com.foo/messages',
      declaredLocales: ['en', 'ru'],
      files: [
        {
          locale: '',
          file: def,
          source: 'com.foo/User.name=Name\ncom.foo/User.title=Title\nblank=\nspaces=\\ \\ \nonlyDefault=Yes\n',
        },
        {
          locale: 'en',
          file: en,
          source: 'com.foo/User.title=Title\nblank=\n',
        },
        {
          locale: 'ru',
          file: ru,
          source: 'com.foo/User.name=Имя\n',
        },
      ],
    });

    expect(model.columns.map((column) => column.locale)).toEqual(['', 'en', 'ru']);
    expect(model.rows.map((row) => row.key)).toEqual([
      'com.foo/User.name',
      'com.foo/User.title',
      'blank',
      'spaces',
      'onlyDefault',
    ]);
    const name = model.rows[0]!;
    expect(name.group).toBe('com.foo');
    expect(name.cells[columnIdForLocale('en')]?.status).toBe('missing');
    expect(name.cells[columnIdForLocale('en')]?.value).toBe('');
    expect(name.cells[columnIdForLocale('en')]?.fallback).toEqual({ label: 'default', value: 'Name' });
    expect(name.cells.default?.status).toBe('value');
    expect(name.missing).toBe(true);

    const blank = model.rows.find((row) => row.key === 'blank')!;
    expect(blank.cells.default?.status).toBe('empty');
    expect(blank.missing).toBe(true);
    const spaces = model.rows.find((row) => row.key === 'spaces')!;
    expect(spaces.cells.default?.status).toBe('whitespace');
    expect(spaces.cells[columnIdForLocale('ru')]?.status).toBe('missing');
  });

  it('marks a declared locale without a file, and a file locale that was not declared', () => {
    const model = buildMessagesTable({
      id: 'g',
      title: 'messages',
      declaredLocales: ['en', 'de'],
      files: [
        { locale: 'en', file: en, source: 'k=v\n' },
        {
          locale: 'de',
          file: 'src/main/resources/com/foo/messages_de.properties',
          source: undefined,
        },
        {
          locale: 'en_US',
          file: 'src/main/resources/com/foo/messages_en_US.properties',
          source: 'k=US\n',
        },
      ],
    });
    const de = model.columns.find((column) => column.locale === 'de')!;
    expect(de.fileMissing).toBe(true);
    expect(de.undeclared).toBe(false);
    expect(de.fileName).toBe('messages_de.properties');
    const region = model.columns.find((column) => column.locale === 'en_US')!;
    expect(region.undeclared).toBe(true);
    expect(region.label).toContain('not in available-locales');
    expect(region.locale).toBe('en_US');
    expect(model.rows[0]?.cells[de.id]?.status).toBe('file-missing');
    expect(model.rows[0]?.missing).toBe(false);
  });

  it('does not mark file locales undeclared when available-locales is not configured', () => {
    const model = buildMessagesTable({
      id: 'g',
      title: 'messages',
      declaredLocales: [],
      files: [{ locale: 'ru', file: ru, source: 'k=v\n' }],
    });
    expect(model.columns[0]?.undeclared).toBe(false);
    expect(declaredLocalesFromScan([{ value: 'ru' }, { value: 'en', provenance: { file: 'a', line: 1 } }])).toEqual(['en']);
  });

  it('blocks duplicate and invalid cells and keeps a read-only column', () => {
    const rules = parseCursorIgnoreContent('**/messages_ru.properties\n');
    const editability = messagesFileEditability(ru, rules);
    expect(editability.readOnly).toBe(true);
    const model = buildMessagesTable({
      id: 'g',
      title: 'messages',
      declaredLocales: ['en', 'ru'],
      files: [
        { locale: 'en', file: en, source: 'k=one\nk=two\nbad=\\u12\n' },
        { locale: 'ru', file: ru, source: 'k=да\n', readOnly: true, readOnlyReason: editability.reason },
      ],
    });
    expect(model.rows.find((row) => row.key === 'k')?.cells[columnIdForLocale('en')]?.status).toBe('blocked');
    expect(model.rows.find((row) => row.key === 'bad')?.cells[columnIdForLocale('en')]?.status).toBe('blocked');
    expect(model.columns.find((column) => column.locale === 'ru')?.readOnlyReason).toContain('.cursorignore');

    const view = toMessagesTableView(model, {
      dirtyFiles: ['messages_en.properties'],
      notice: 'reloaded',
    });
    expect(JSON.stringify(view)).not.toContain('src/main');
    expect(view.columns.map((column) => column.fileName)).toEqual([
      'messages_en.properties',
      'messages_ru.properties',
    ]);
    expect(view.dirtyFiles).toEqual(['messages_en.properties']);
    expect(view.columns.find((column) => column.fileName.endsWith('_ru.properties'))?.readOnly).toBe(true);
    expect(view.columns.find((column) => column.fileName.endsWith('_de.properties'))).toBeUndefined();
  });

  it('builds a sibling locale path and rejects path tricks', () => {
    expect(messageBundleFilePath(en, 'de')).toBe('src/main/resources/com/foo/messages_de.properties');
    expect(messageBundleFilePath(en, '')).toBe('src/main/resources/com/foo/messages.properties');
    expect(messageBundleFilePath(en, '../x')).toBeUndefined();
    expect(messageBundleFilePath('notes.txt', 'en')).toBeUndefined();
    expect(messagesFileEditability(en, undefined)).toEqual({ readOnly: false });
  });
});
