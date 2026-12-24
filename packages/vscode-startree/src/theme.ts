import * as vscode from 'vscode';
import type { StarTreeTheme } from './webview/messages.js';

export function vscodeThemeToStarTree(theme: vscode.ColorThemeKind): StarTreeTheme {
  switch (theme) {
    case vscode.ColorThemeKind.Light:
      return 'light';
    case vscode.ColorThemeKind.HighContrast:
      return 'classic';
    case vscode.ColorThemeKind.HighContrastLight:
      return 'minimal';
    default:
      return 'dark';
  }
}