import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  addKeyToBundleFiles,
  addProperty,
  applyTextPatches,
  decideCellEdit,
  deleteKeyFromBundleFiles,
  deleteProperty,
  documentPrefersUnicodeEscapes,
  editMessageCell,
  encodePropertyKey,
  encodePropertyValue,
  formatNewMessageProperties,
  parsePropertiesDocument,
  serializePropertiesDocument,
  setPropertyValue,
  siblingKeyPrefix,
} from '../src/properties/index.js';

function roundTrip(source: string): void {
  const doc = parsePropertiesDocument(source);
  expect(serializePropertiesDocument(doc)).toBe(source);
  expect(doc.source).toBe(source);
}

describe('properties document round-trip', () => {
  it('keeps comments, blanks, order, separators, continuations, escapes, and newlines', () => {
    const source = [
      '# comment with café and trailing spaces  ',
      '! bang comment',
      '',
      '  spaced = value',
      'colon:value',
      'ws key',
      'eq\\=key=left',
      'multi=part1\\',
      'part2',
      'uni=\\u041F\\u0440\\u0438\\u0432\\u0435\\u0442',
      'raw=Привет',
      'emoji=😀',
      'lead=\\ leading',
      'hash=\\#not-comment',
      'nl=line1\\nline2',
      'plain=ok',
    ].join('\r\n') + '\r\n';

    roundTrip(source);
    const doc = parsePropertiesDocument(source);
    const byKey = Object.fromEntries(doc.entries.map((entry) => [entry.key, entry.value]));
    expect(byKey.spaced).toBe('value');
    expect(byKey.colon).toBe('value');
    expect(byKey['ws']).toBe('key');
    expect(byKey['eq=key']).toBe('left');
    expect(byKey.multi).toBe('part1part2');
    expect(byKey.uni).toBe('Привет');
    expect(byKey.raw).toBe('Привет');
    expect(byKey.emoji).toBe('😀');
    expect(byKey.lead).toBe(' leading');
    expect(byKey.hash).toBe('#not-comment');
    expect(byKey.nl).toBe('line1\nline2');
    expect(byKey.plain).toBe('ok');
    expect(doc.eol).toBe('\r\n');
  });

  it('preserves a file with no trailing newline and lone CR', () => {
    roundTrip('a=1\r\nb=2');
    roundTrip('a=1\rb=2\r');
    roundTrip('');
    roundTrip('\n');
    roundTrip('# only\n');
    roundTrip('\uFEFFkey=value\n');
  });

  it('treats an even trailing backslash as data, not a continuation', () => {
    const source = 'key=foo\\\\\nnext=1\n';
    roundTrip(source);
    const doc = parsePropertiesDocument(source);
    expect(doc.entries.find((entry) => entry.key === 'key')?.value).toBe('foo\\');
    expect(doc.entries.map((entry) => entry.key)).toEqual(['key', 'next']);
  });

  it('drops continuation backslash and leading whitespace on the next line', () => {
    const source = 'fruits apple, banana, pear, \\\n                                 cantaloupe, watermelon\n';
    roundTrip(source);
    const value = parsePropertiesDocument(source).entries[0]?.value;
    expect(value).toBe('apple, banana, pear, cantaloupe, watermelon');
  });

  it('does not continue comment lines', () => {
    const source = '# comment \\\nkey=value\n';
    roundTrip(source);
    expect(parsePropertiesDocument(source).entries.map((entry) => entry.key)).toEqual(['key']);
  });

  it('keeps a whitespace separator when only the value changes', () => {
    const edited = setPropertyValue('key\tvalue\n', 'key', 'next');
    expect(edited).toMatchObject({ ok: true, source: 'key\tnext\n' });
    const spaced = setPropertyValue('key value\n', 'key', 'next');
    expect(spaced).toMatchObject({ ok: true, source: 'key next\n' });
  });

  it('round-trips fixture properties files byte for byte', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.properties')) {
          files.push(full);
        }
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      roundTrip(fs.readFileSync(file, 'utf8'));
    }
  });

  it('keeps a logical newline distinct from a physical continuation', () => {
    const source = 'continued=hello\\\nworld\nescaped=hello\\nworld\n';
    const doc = parsePropertiesDocument(source);
    expect(doc.entries.find((entry) => entry.key === 'continued')?.value).toBe('helloworld');
    expect(doc.entries.find((entry) => entry.key === 'escaped')?.value).toBe('hello\nworld');
  });

  it('decodes a supplementary-character surrogate pair and leaves the source intact', () => {
    const source = 'emoji=\\uD83D\\uDE00\n';
    roundTrip(source);
    expect(parsePropertiesDocument(source).entries[0]?.value).toBe('😀');
  });

  it('marks malformed unicode escapes and duplicate keys without rewriting', () => {
    const source = 'bad=\\u12\ndup=1\ndup=2\n';
    roundTrip(source);
    const doc = parsePropertiesDocument(source);
    const bad = doc.entries.find((entry) => entry.key === 'bad');
    expect(bad?.invalid).toBe(true);
    expect(doc.entries.filter((entry) => entry.key === 'dup').every((entry) => entry.duplicate)).toBe(true);
  });
});

describe('properties edits', () => {
  it('replaces only the value span and keeps separator, key, and CRLF', () => {
    const source = '# keep\r\nkey = old\r\nother:1\r\n';
    const edited = setPropertyValue(source, 'key', 'new');
    expect(edited.ok).toBe(true);
    if (!edited.ok) {
      return;
    }
    expect(edited.changed).toBe(true);
    expect(edited.source).toBe('# keep\r\nkey = new\r\nother:1\r\n');
    expect(applyTextPatches(source, edited.patches)).toBe(edited.source);
    expect(edited.patches).toHaveLength(1);
    expect(source.slice(edited.patches[0]!.start, edited.patches[0]!.end)).toBe('old');
  });

  it('does not rewrite a value when the logical value is unchanged', () => {
    const source = 'key=hello \\\r\n    world\r\n';
    const edited = setPropertyValue(source, 'key', 'hello world');
    expect(edited).toMatchObject({ ok: true, changed: false, source });
  });

  it('reflows only a changed continuation and preserves the surrounding bytes', () => {
    const source = '# c\r\nkey = hello \\\r\n    world\r\nother=1\r\n';
    const edited = setPropertyValue(source, 'key', 'bye');
    expect(edited.ok).toBe(true);
    if (!edited.ok) {
      return;
    }
    expect(edited.source).toBe('# c\r\nkey = bye\r\nother=1\r\n');
    expect(parsePropertiesDocument(edited.source).entries.find((entry) => entry.key === 'key')?.value).toBe('bye');
  });

  it('encodes leading spaces, backslashes, starting #/!, newlines, and =/: in keys', () => {
    expect(encodePropertyValue('  x', false)).toBe('\\ \\ x');
    expect(encodePropertyValue('\\', false)).toBe('\\\\');
    expect(encodePropertyValue('#hi', false)).toBe('\\#hi');
    expect(encodePropertyValue('!hi', false)).toBe('\\!hi');
    expect(encodePropertyValue('a#b', false)).toBe('a#b');
    expect(encodePropertyValue('a=b', false)).toBe('a=b');
    expect(encodePropertyValue('a\nb', false)).toBe('a\\nb');
    expect(encodePropertyValue('\\u0041', false)).toBe('\\\\u0041');
    expect(encodePropertyKey('a=b:c d', false)).toBe('a\\=b\\:c\\ d');
    expect(encodePropertyValue('😀', true)).toBe('\\uD83D\\uDE00');
    expect(encodePropertyValue('😀', false)).toBe('😀');

    const source = 'ascii=1\n';
    const edited = setPropertyValue(source, 'ascii', ' x\\#\n!');
    expect(edited.ok).toBe(true);
    if (!edited.ok) {
      return;
    }
    expect(edited.source).toBe('ascii=\\ x\\\\#\\n!\n');
    expect(parsePropertiesDocument(edited.source).entries[0]?.value).toBe(' x\\#\n!');
  });

  it('keeps unicode escapes on a unicode-escaped line and raw UTF-8 on a UTF-8 line', () => {
    const unicode = 'name=\\u041F\n';
    expect(documentPrefersUnicodeEscapes(unicode)).toBe(true);
    const uniEdit = setPropertyValue(unicode, 'name', 'Мир');
    expect(uniEdit.ok).toBe(true);
    if (uniEdit.ok) {
      expect(uniEdit.source).toBe('name=\\u041C\\u0438\\u0440\n');
    }

    const utf8 = 'name=Привет\n';
    expect(documentPrefersUnicodeEscapes(utf8)).toBe(false);
    const utfEdit = setPropertyValue(utf8, 'name', 'Мир');
    expect(utfEdit.ok).toBe(true);
    if (utfEdit.ok) {
      expect(utfEdit.source).toBe('name=Мир\n');
    }
  });

  it('uses the file unicode convention for an ascii line in a unicode-escaped file', () => {
    const source = 'plain=Hi\nname=\\u041F\n';
    const edited = setPropertyValue(source, 'plain', 'Мир');
    expect(edited.ok).toBe(true);
    if (edited.ok) {
      expect(edited.source).toBe('plain=\\u041C\\u0438\\u0440\nname=\\u041F\n');
    }
  });

  it('blocks set on duplicate and malformed entries and still deletes a broken entry', () => {
    const dup = 'k=1\nk=2\n';
    expect(setPropertyValue(dup, 'k', '3')).toMatchObject({ ok: false, code: 'duplicate-key' });
    expect(deleteProperty(dup, 'k')).toMatchObject({ ok: false, code: 'duplicate-key' });

    const bad = 'ok=1\nbad=\\u12\n';
    expect(setPropertyValue(bad, 'bad', 'x')).toMatchObject({ ok: false, code: 'invalid-entry' });
    const removed = deleteProperty(bad, 'bad');
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.source).toBe('ok=1\n');
    }
  });

  it('deletes the entry and its continuation without neighboring comments or blank lines', () => {
    const source = '# comment\n\nkey=hello \\\nworld\n\n# next\nother=1\n';
    const edited = deleteProperty(source, 'key');
    expect(edited.ok).toBe(true);
    if (edited.ok) {
      expect(edited.source).toBe('# comment\n\n\n# next\nother=1\n');
    }
  });

  it('inserts a new key after the last sibling prefix and otherwise at the end', () => {
    expect(siblingKeyPrefix('com.foo/User.name')).toBe('com.foo/User.');
    expect(siblingKeyPrefix('simple')).toBe('');
    const source = '# head\ncom.foo/User.name=Name\ncom.foo/User.title=Title\n\nother=X\n';
    const added = addProperty(source, 'com.foo/User.email', 'E');
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.source).toBe(
        '# head\ncom.foo/User.name=Name\ncom.foo/User.title=Title\ncom.foo/User.email=E\n\nother=X\n',
      );
    }
    const end = addProperty(source, 'zzz', '1');
    expect(end.ok).toBe(true);
    if (end.ok) {
      expect(end.source.endsWith('other=X\nzzz=1\n')).toBe(true);
    }
  });

  it('copies =/: separator style and uses = when the sibling separator is only whitespace', () => {
    const spaced = 'com.foo/User.name = Name\n';
    const added = addProperty(spaced, 'com.foo/User.email', 'E');
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.source).toBe('com.foo/User.name = Name\ncom.foo/User.email = E\n');
    }
    const ws = 'group/A.name Name\n';
    const wsAdd = addProperty(ws, 'group/A.email', 'E');
    expect(wsAdd.ok).toBe(true);
    if (wsAdd.ok) {
      expect(wsAdd.source).toBe('group/A.name Name\ngroup/A.email=E\n');
    }
  });

  it('refuses to add a key that already exists and preserves CRLF on insert', () => {
    const source = 'a=1\r\n';
    expect(addProperty(source, 'a', '2')).toMatchObject({ ok: false, code: 'key-exists' });
    const added = addProperty(source, 'b', '2');
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.source).toBe('a=1\r\nb=2\r\n');
    }
  });

  it('adds a missing cell, no-ops an empty missing edit, and conflicts when the value moved', () => {
    expect(editMessageCell({ source: 'a=1\n', key: 'b', previousValue: '', nextValue: '2' })).toMatchObject({
      ok: true,
      changed: true,
      source: 'a=1\nb=2\n',
    });
    expect(editMessageCell({ source: 'a=1\n', key: 'b', previousValue: '', nextValue: '' })).toMatchObject({
      ok: true,
      changed: false,
    });
    expect(editMessageCell({ source: 'a=1\n', key: 'a', previousValue: 'old', nextValue: '2' })).toMatchObject({
      ok: false,
      code: 'conflict',
      currentValue: '1',
    });
  });

  it('writes a placeholder to every writable locale and cancels when any file already has the key', () => {
    const created = addKeyToBundleFiles(
      [
        { id: 'default', label: 'default', source: 'keep=1\n', writable: true },
        { id: 'l:ru', label: 'ru', source: 'keep=1\n', writable: true },
        { id: 'l:en', label: 'en', source: '', writable: false },
      ],
      'com.foo/User.email',
      { default: 'Email', 'l:ru': '' },
    );
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.files.find((file) => file.id === 'default')?.source).toBe('keep=1\ncom.foo/User.email=Email\n');
      expect(created.files.find((file) => file.id === 'l:ru')?.source).toBe('keep=1\ncom.foo/User.email=\n');
      expect(created.files.some((file) => file.id === 'l:en')).toBe(false);
    }

    const clash = addKeyToBundleFiles(
      [
        { id: 'default', label: 'default', source: 'k=1\n', writable: true },
        { id: 'l:ru', label: 'ru', source: 'k=2\n', writable: true },
      ],
      'k',
      { default: 'x', 'l:ru': 'y' },
    );
    expect(clash).toMatchObject({ ok: false, code: 'key-exists' });

    const denied = addKeyToBundleFiles(
      [{ id: 'l:ru', label: 'ru', source: 'a=1\n', writable: false }],
      'b',
      { 'l:ru': 'value' },
    );
    expect(denied).toMatchObject({ ok: false, code: 'read-only' });
  });

  it('deletes a key from every writable file or cancels when one file is read-only', () => {
    const removed = deleteKeyFromBundleFiles(
      [
        { id: 'default', label: 'default', source: '# c\nk=1\nother=2\n', writable: true },
        { id: 'l:ru', label: 'ru', source: 'k=1\n', writable: true },
        { id: 'l:en', label: 'en', source: 'other=1\n', writable: true },
      ],
      'k',
    );
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.files.find((file) => file.id === 'default')?.source).toBe('# c\nother=2\n');
      expect(removed.files.find((file) => file.id === 'l:ru')?.source).toBe('');
      expect(removed.files.some((file) => file.id === 'l:en')).toBe(false);
    }

    const blocked = deleteKeyFromBundleFiles(
      [
        { id: 'default', label: 'default', source: 'k=1\n', writable: true },
        { id: 'l:ru', label: 'ru', source: 'k=1\n', writable: false },
      ],
      'k',
    );
    expect(blocked).toMatchObject({ ok: false, code: 'read-only' });
  });

  it('formats a new locale file as UTF-8 with a trailing newline', () => {
    expect(formatNewMessageProperties('a=b', ' #x', '\r\n')).toBe('a\\=b=\\ #x\r\n');
  });
});

describe('decideCellEdit', () => {
  it('rebases when another row changed and conflicts when this cell changed', () => {
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 1,
      previousValue: 'a',
      currentValue: 'a',
      blocked: false,
    })).toBe('apply');
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 4,
      previousValue: 'a',
      currentValue: 'a',
      blocked: false,
    })).toBe('rebase');
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 4,
      previousValue: 'a',
      currentValue: 'b',
      blocked: false,
    })).toBe('conflict');
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 1,
      previousValue: 'a',
      currentValue: 'b',
      blocked: false,
    })).toBe('conflict');
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 2,
      previousValue: '',
      currentValue: undefined,
      blocked: false,
    })).toBe('rebase');
    expect(decideCellEdit({
      baseVersion: 1,
      currentVersion: 1,
      previousValue: '',
      currentValue: '',
      blocked: true,
    })).toBe('blocked');
  });
});

describe('properties fuzz round-trip', () => {
  it('round-trips generated files and random edits without touching a sentinel comment', () => {
    const rand = mulberry32(0x5eed);
    for (let i = 0; i < 60; i++) {
      const source = randomPropertiesFile(rand);
      roundTrip(source);
      const doc = parsePropertiesDocument(source);
      expect(doc.source.includes('# sentinel')).toBe(true);
      const editable = doc.entries.filter((entry) => entry.key && !entry.duplicate && !entry.invalid);
      if (editable.length === 0) {
        continue;
      }
      const target = editable[Math.floor(rand() * editable.length)]!;
      const next = randomLogical(rand);
      const edited = setPropertyValue(source, target.key, next);
      expect(edited.ok).toBe(true);
      if (!edited.ok) {
        continue;
      }
      expect(edited.source.includes('# sentinel')).toBe(true);
      roundTrip(edited.source);
      const again = parsePropertiesDocument(edited.source);
      expect(again.entries.find((entry) => entry.key === target.key)?.value).toBe(next);
      if (rand() < 0.5) {
        const removed = deleteProperty(edited.source, target.key);
        expect(removed.ok).toBe(true);
        if (removed.ok) {
          expect(removed.source.includes('# sentinel')).toBe(true);
          roundTrip(removed.source);
          expect(parsePropertiesDocument(removed.source).entries.some((entry) => entry.key === target.key)).toBe(false);
        }
      } else {
        const addedKey = `fuzz.added.${i}`;
        const added = addProperty(edited.source, addedKey, randomLogical(rand));
        expect(added.ok).toBe(true);
        if (added.ok) {
          expect(added.source.includes('# sentinel')).toBe(true);
          roundTrip(added.source);
        }
      }
    }
  });

  it('round-trips arbitrary strings without throwing', () => {
    const rand = mulberry32(0xc0ffee);
    const alphabet = ['a', 'b', '=', ':', ' ', '#', '!', '\\', '\n', '\r', '\t', 'П', '😀', 'u', '0', '\f'];
    for (let i = 0; i < 80; i++) {
      const length = Math.floor(rand() * 240);
      let source = '';
      for (let n = 0; n < length; n++) {
        source += alphabet[Math.floor(rand() * alphabet.length)]!;
      }
      expect(() => parsePropertiesDocument(source)).not.toThrow();
      roundTrip(source);
    }
  });
});

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomLogical(rand: () => number): string {
  const choices = ['', ' ', '  x', '#hi', '!no', 'a=b', 'a\\b', 'line\nnext', 'Привет', '😀', 'plain', '\\u0041'];
  return choices[Math.floor(rand() * choices.length)]!;
}

function randomPropertiesFile(rand: () => number): string {
  const eol = rand() < 0.5 ? '\n' : '\r\n';
  const lines = ['# sentinel'];
  const count = 1 + Math.floor(rand() * 12);
  for (let i = 0; i < count; i++) {
    const kind = rand();
    if (kind < 0.15) {
      lines.push(`# note ${i}`);
    } else if (kind < 0.25) {
      lines.push('');
    } else if (kind < 0.4) {
      lines.push(`! bang ${i}`);
    } else if (kind < 0.55) {
      const key = encodePropertyKey(`group/Item.field${i}`, false);
      const value = encodePropertyValue(randomLogical(rand), false);
      const sep = rand() < 0.5 ? '=' : rand() < 0.5 ? ' = ' : ':';
      lines.push(`${key}${sep}${value}`);
    } else if (kind < 0.75) {
      lines.push(`cont${i}=hello \\`);
      lines.push('    world');
    } else if (kind < 0.9) {
      lines.push(`uni${i}=\\u041F${i}`);
    } else {
      lines.push(`raw${i}=Мир${i}`);
    }
  }
  let source = lines.join(eol);
  if (rand() < 0.7) {
    source += eol;
  }
  return source;
}

describe('BOM and whitespace-separator edge cases', () => {
  it('parses UTF-8 BOM files cleanly, round-trips byte-exact, and preserves BOM on edit/delete/add', () => {
    const withComment = '\uFEFF# header\nfirst=one\n';
    const doc1 = parsePropertiesDocument(withComment);
    expect(serializePropertiesDocument(doc1)).toBe(withComment);
    expect(doc1.entries).toHaveLength(1);
    expect(doc1.entries[0]?.key).toBe('first');
    expect(doc1.entries[0]?.line).toBe(2);

    const withKey = '\uFEFFfirst=one\nsecond=two\n';
    const doc2 = parsePropertiesDocument(withKey);
    expect(serializePropertiesDocument(doc2)).toBe(withKey);
    expect(doc2.entries[0]?.key).toBe('first');
    expect(doc2.entries[0]?.line).toBe(1);

    const del = deleteProperty(withKey, 'first');
    expect(del.ok).toBe(true);
    if (del.ok) {
      expect(del.source).toBe('\uFEFFsecond=two\n');
      expect(parsePropertiesDocument(del.source).entries[0]?.key).toBe('second');
    }

    const bomOnlyAdd = addProperty('\uFEFF', 'a', '1');
    expect(bomOnlyAdd.ok).toBe(true);
    if (bomOnlyAdd.ok) {
      expect(bomOnlyAdd.source).toBe('\uFEFFa=1\n');
      expect(parsePropertiesDocument(bomOnlyAdd.source).entries[0]?.key).toBe('a');
    }
  });

  it('escapes leading = or : when editing a whitespace-separated entry', () => {
    const src = 'foo bar\n';
    for (const next of ['=baz', ':qux']) {
      const res = setPropertyValue(src, 'foo', next);
      expect(res.ok).toBe(true);
      if (res.ok) {
        const reparsed = parsePropertiesDocument(res.source);
        expect(reparsed.entries).toHaveLength(1);
        expect(reparsed.entries[0]?.key).toBe('foo');
        expect(reparsed.entries[0]?.value).toBe(next);
      }
    }
  });
});
