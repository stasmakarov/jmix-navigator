import * as vscode from 'vscode';
import type { TableLensThemeName } from '@digitilius/tablelens';

export function vscodeThemeToTableLens(kind: vscode.ColorThemeKind): TableLensThemeName {
  switch (kind) {
    case vscode.ColorThemeKind.Light:
      return 'light';
    case vscode.ColorThemeKind.HighContrast:
      return 'dark';
    case vscode.ColorThemeKind.HighContrastLight:
      return 'minimal';
    default:
      return 'dark';
  }
}