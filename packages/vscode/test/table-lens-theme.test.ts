import { describe, expect, it } from 'vitest';
import * as vscode from 'vscode';

import { vscodeThemeToTableLens } from '../src/phase4/table-lens/theme.js';

describe('vscodeThemeToTableLens', () => {
  it('maps VS Code color theme kinds to TableLens themes', () => {
    expect(vscodeThemeToTableLens(vscode.ColorThemeKind.Light)).toBe('light');
    expect(vscodeThemeToTableLens(vscode.ColorThemeKind.Dark)).toBe('dark');
    expect(vscodeThemeToTableLens(vscode.ColorThemeKind.HighContrast)).toBe('dark');
    expect(vscodeThemeToTableLens(vscode.ColorThemeKind.HighContrastLight)).toBe('minimal');
  });
});