import { describe, expect, it } from 'vitest';

import {
  NavigationHistory,
  type NavigationEntry,
  navigationEntriesEqual,
} from '../src/navigation-history.js';

function entry(id: string, label = id): NavigationEntry {
  return {
    id,
    kind: 'entity',
    label,
    target: { kind: 'entityCard', entityId: id },
  };
}

describe('NavigationHistory', () => {
  it('pushes entries and tracks current', () => {
    const h = new NavigationHistory();
    expect(h.current()).toBeUndefined();
    h.push(entry('a'));
    expect(h.current()?.id).toBe('a');
    h.push(entry('b'));
    expect(h.current()?.id).toBe('b');
    expect(h.getTrail().entries.map((e) => e.id)).toEqual(['a', 'b']);
    expect(h.getTrail().currentIndex).toBe(1);
  });

  it('deduplicates consecutive identical id+target', () => {
    const h = new NavigationHistory();
    expect(h.push(entry('a'))).toBe(true);
    expect(h.push(entry('a'))).toBe(false);
    expect(h.getTrail().entries).toHaveLength(1);
  });

  it('navigates back and forward', () => {
    const h = new NavigationHistory();
    h.push(entry('a'));
    h.push(entry('b'));
    h.push(entry('c'));
    expect(h.back()?.id).toBe('b');
    expect(h.forward()?.id).toBe('c');
    expect(h.canGoBack()).toBe(true);
    expect(h.canGoForward()).toBe(false);
  });

  it('clears forward stack on new navigation after back', () => {
    const h = new NavigationHistory();
    h.push(entry('a'));
    h.push(entry('b'));
    h.back();
    h.push(entry('c'));
    expect(h.canGoForward()).toBe(false);
    expect(h.getTrail().entries.map((e) => e.id)).toEqual(['a', 'c']);
  });

  it('enforces max capacity', () => {
    const h = new NavigationHistory(3);
    h.push(entry('1'));
    h.push(entry('2'));
    h.push(entry('3'));
    h.push(entry('4'));
    const trail = h.getTrail();
    expect(trail.entries.map((e) => e.id)).toEqual(['2', '3', '4']);
    expect(trail.currentIndex).toBe(2);
  });

  it('suppresses push while runWithoutRecording is active', () => {
    const h = new NavigationHistory();
    h.push(entry('a'));
    h.runWithoutRecording(() => {
      expect(h.push(entry('b'))).toBe(false);
    });
    expect(h.getTrail().entries).toHaveLength(1);
  });

  it('suppresses push while async restoring navigation', async () => {
    const h = new NavigationHistory();
    h.push(entry('a'));
    h.push(entry('b'));
    await h.runWithoutRecordingAsync(async () => {
      h.push(entry('c'));
    });
    expect(h.getTrail().entries.map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('clear resets stacks', () => {
    const h = new NavigationHistory();
    h.push(entry('a'));
    h.clear();
    expect(h.current()).toBeUndefined();
    expect(h.canGoBack()).toBe(false);
    expect(h.getTrail().entries).toHaveLength(0);
  });

  it('navigationEntriesEqual compares target kinds', () => {
    const a: NavigationEntry = {
      id: 'entity:x',
      kind: 'entity',
      label: 'X',
      target: { kind: 'entityCard', entityId: 'x' },
    };
    const b: NavigationEntry = {
      id: 'entity:x',
      kind: 'entity',
      label: 'X',
      target: { kind: 'location', file: 'a.java', line: 1 },
    };
    expect(navigationEntriesEqual(a, b)).toBe(false);
  });
});