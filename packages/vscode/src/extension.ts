import { PACKAGE_NAME } from '@jmix-navigator/core';
import * as vscode from 'vscode';

export function activate(_context: vscode.ExtensionContext): void {
  console.log(`Jmix Navigator extension activated (${PACKAGE_NAME})`);
}

export function deactivate(): void {
  // Reserved for disposables and workers in later phases.
}