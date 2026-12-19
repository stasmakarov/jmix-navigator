import {
  addKeyToBundleFiles,
  buildMessagesTable,
  declaredLocalesFromScan,
  decideCellEdit,
  deleteKeyFromBundleFiles,
  editMessageCell,
  findCrossBundleKeyConflicts,
  formatNewMessageProperties,
  listLogicalMessageBundles,
  loadCursorIgnoreRules,
  messageBundleFilePath,
  messagesFileEditability,
  parsePropertiesDocument,
  toMessagesTableView,
  type LogicalMessageBundle,
  type MessagesTableModel,
  type ProjectScanResult,
  type TextPatch,
} from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';
import { toUriJoinSegments } from '../commands/open-at-location-utils.js';
import type { ScanService } from '../scan/scan-service.js';
import { renderMessagesTableHtml } from './render-messages-table-html.js';

const VIEW_TYPE = 'jmixNavigator.messagesTable';

interface ColumnBinding {
  id: string;
  locale: string;
  label: string;
  fileName: string;
  repoPath: string;
  fileMissing: boolean;
  readOnly: boolean;
  renderedVersion: number;
  document?: vscode.TextDocument;
}

interface PanelSession {
  bundleId: string;
  panel: vscode.WebviewPanel;
  columns: ColumnBinding[];
  model?: MessagesTableModel;
  applying: boolean;
  queue: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  lastEditedUri?: vscode.Uri;
}

function previewValue(value: string | undefined): string {
  if (value === undefined) {
    return '(missing)';
  }
  if (value === '') {
    return '(empty)';
  }
  const flat = value.replace(/\r?\n/g, '\\n');
  return flat.length > 180 ? `${flat.slice(0, 180)}…` : flat;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

export class MessagesTablePanelManager implements vscode.Disposable {
  private readonly sessions = new Map<string, PanelSession>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        this.onDocumentEvent(event.document, false);
      }),
      vscode.workspace.onDidSaveTextDocument((document) => {
        this.onDocumentEvent(document, true);
      }),
    );
  }

  async reveal(preferredBundleId?: string): Promise<void> {
    const snap = this.scanService.getSnapshot();
    if (!snap.result || !snap.workspaceRoot) {
      void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
      return;
    }
    const bundles = listLogicalMessageBundles(snap.result.messageBundles, snap.result.modules);
    if (bundles.length === 0) {
      void vscode.window.showInformationMessage('Jmix Navigator: no message bundles found.');
      return;
    }
    let bundleId = preferredBundleId;
    if (bundleId && !bundles.some((bundle) => bundle.id === bundleId)) {
      void vscode.window.showWarningMessage('Jmix Navigator: that message bundle is not in the current scan.');
      bundleId = undefined;
    }
    if (!bundleId) {
      bundleId = bundles.length === 1 ? bundles[0]!.id : await this.pickBundle(bundles);
    }
    if (!bundleId) {
      return;
    }
    const existing = this.sessions.get(bundleId);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      this.enqueue(existing, () => this.reload(existing));
      return;
    }
    this.openSession(bundleId, bundles.find((bundle) => bundle.id === bundleId)?.label ?? 'Messages');
  }

  dispose(): void {
    for (const session of this.sessions.values()) {
      if (session.timer) {
        clearTimeout(session.timer);
      }
      session.panel.dispose();
    }
    this.sessions.clear();
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }

  private async pickBundle(bundles: LogicalMessageBundle[]): Promise<string | undefined> {
    const picked = await vscode.window.showQuickPick(
      bundles.map((bundle) => ({
        label: bundle.label,
        description: bundle.moduleName,
        detail: bundle.files.map((file) => (file.locale ? file.locale : 'default')).join(', '),
        bundleId: bundle.id,
      })),
      { placeHolder: 'Message bundle to edit' },
    );
    return picked?.bundleId;
  }

  private openSession(bundleId: string, label: string): void {
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, `Messages: ${label}`, vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [this.extensionUri],
    });
    const session: PanelSession = {
      bundleId,
      panel,
      columns: [],
      applying: false,
      queue: Promise.resolve(),
    };
    this.sessions.set(bundleId, session);
    panel.onDidDispose(() => {
      if (session.timer) {
        clearTimeout(session.timer);
      }
      this.sessions.delete(bundleId);
    });
    panel.webview.onDidReceiveMessage((message: unknown) => {
      this.enqueue(session, () => this.handleMessage(session, message));
    });
    this.enqueue(session, () => this.reload(session));
  }

  private enqueue(session: PanelSession, job: () => Promise<void>): void {
    session.queue = session.queue.then(job, job);
  }

  private onDocumentEvent(document: vscode.TextDocument, saved: boolean): void {
    const key = document.uri.toString();
    for (const session of this.sessions.values()) {
      const tracked = session.columns.some((column) => column.document?.uri.toString() === key);
      if (!tracked || session.applying) {
        continue;
      }
      if (saved) {
        void this.refreshScan([document.uri]);
      }
      this.scheduleReload(session);
    }
  }

  private scheduleReload(session: PanelSession): void {
    if (session.timer) {
      clearTimeout(session.timer);
    }
    session.timer = setTimeout(() => {
      session.timer = undefined;
      this.enqueue(session, () => this.reload(session));
    }, 80);
  }

  private folder(): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.[0];
  }

  private uriForRepoPath(repoPath: string): vscode.Uri | undefined {
    const folder = this.folder();
    if (!folder) {
      return undefined;
    }
    const segments = toUriJoinSegments(repoPath);
    if (segments.length === 0) {
      return undefined;
    }
    return vscode.Uri.joinPath(folder.uri, ...segments);
  }

  private async openDocument(repoPath: string): Promise<vscode.TextDocument | undefined> {
    const uri = this.uriForRepoPath(repoPath);
    if (!uri) {
      return undefined;
    }
    try {
      return await vscode.workspace.openTextDocument(uri);
    } catch {
      return undefined;
    }
  }

  private currentScan(): ProjectScanResult | undefined {
    return this.scanService.getSnapshot().result;
  }

  private async reload(session: PanelSession, notice?: string): Promise<void> {
    const scan = this.currentScan();
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    if (!scan || !root) {
      session.panel.webview.html = renderMessagesTableHtml(
        {
          title: 'Messages',
          columns: [],
          rows: [],
          dirtyFiles: [],
          conflicts: [],
          notice: 'Scan not ready.',
        },
        crypto.randomBytes(16).toString('base64'),
      );
      return;
    }
    const bundle = listLogicalMessageBundles(scan.messageBundles, scan.modules).find(
      (item) => item.id === session.bundleId,
    );
    if (!bundle) {
      session.panel.title = 'Messages';
      session.columns = [];
      session.model = undefined;
      session.panel.webview.html = renderMessagesTableHtml(
        {
          title: 'Messages',
          columns: [],
          rows: [],
          dirtyFiles: [],
          conflicts: [],
          notice: 'This message bundle is no longer in the scan.',
        },
        crypto.randomBytes(16).toString('base64'),
      );
      return;
    }

    const rules = loadCursorIgnoreRules(root);
    const declared = declaredLocalesFromScan(scan.projectProperties?.locales);
    const present = new Set(bundle.files.map((file) => file.locale));
    const sources: {
      locale: string;
      file: string;
      source?: string;
      document?: vscode.TextDocument;
      readOnly: boolean;
      readOnlyReason?: string;
    }[] = [];

    for (const file of bundle.files) {
      const document = await this.openDocument(file.file);
      const editability = messagesFileEditability(file.file, rules);
      sources.push({
        locale: file.locale,
        file: file.file,
        source: document ? document.getText() : undefined,
        document,
        readOnly: editability.readOnly,
        readOnlyReason: editability.reason,
      });
    }
    const sibling = bundle.files[0]?.file;
    if (sibling) {
      for (const locale of declared) {
        if (present.has(locale)) {
          continue;
        }
        const prospective = messageBundleFilePath(sibling, locale);
        if (!prospective) {
          continue;
        }
        const document = await this.openDocument(prospective);
        const editability = messagesFileEditability(prospective, rules);
        sources.push({
          locale,
          file: prospective,
          source: document ? document.getText() : undefined,
          document,
          readOnly: editability.readOnly,
          readOnlyReason: editability.reason,
        });
      }
    }

    const model = buildMessagesTable({
      id: bundle.id,
      title: `${bundle.label} (${bundle.moduleName})`,
      declaredLocales: declared,
      files: sources.map((source) => ({
        locale: source.locale,
        file: source.file,
        source: source.source,
        readOnly: source.readOnly,
        readOnlyReason: source.readOnlyReason,
      })),
    });
    const byFile = new Map(sources.map((source) => [source.file, source]));
    const columns: ColumnBinding[] = model.columns.map((column) => {
      const loaded = byFile.get(column.file);
      return {
        id: column.id,
        locale: column.locale,
        label: column.label,
        fileName: column.fileName,
        repoPath: column.file,
        fileMissing: column.fileMissing,
        readOnly: column.readOnly,
        renderedVersion: loaded?.document?.version ?? 0,
        document: loaded?.document,
      };
    });
    const versions: Record<string, number> = {};
    const dirty: string[] = [];
    for (const column of columns) {
      versions[column.id] = column.renderedVersion;
      if (column.document?.isDirty) {
        dirty.push(column.fileName);
      }
    }
    session.columns = columns;
    session.model = model;
    session.panel.title = `Messages: ${bundle.label}`;
    const view = toMessagesTableView(model, {
      versions,
      dirtyFiles: dirty,
      conflicts: findCrossBundleKeyConflicts(scan.messageBundles, scan.messageEntries, bundle.id),
      notice,
    });
    const nonce = crypto.randomBytes(16).toString('base64');
    session.panel.webview.html = renderMessagesTableHtml(view, nonce);
  }

  private async handleMessage(session: PanelSession, message: unknown): Promise<void> {
    if (!isRecord(message) || typeof message.type !== 'string') {
      return;
    }
    try {
      switch (message.type) {
        case 'setValue':
          await this.setValue(session, message);
          break;
        case 'addKey':
          await this.addKey(session, message);
          break;
        case 'deleteKey':
          await this.deleteKey(session, message);
          break;
        case 'undo':
          await this.undo(session);
          break;
        case 'save':
          await this.save(session);
          break;
        case 'open':
          await this.openSource(session, message);
          break;
        default:
          break;
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      void vscode.window.showErrorMessage(`Jmix Navigator: messages edit failed: ${text}`);
      await this.reload(session);
    }
  }

  private column(session: PanelSession, columnId: string): ColumnBinding | undefined {
    return session.columns.find((item) => item.id === columnId);
  }

  private async setValue(session: PanelSession, message: Record<string, unknown>): Promise<void> {
    const columnId = typeof message.columnId === 'string' ? message.columnId : '';
    const key = typeof message.key === 'string' ? message.key : '';
    const previousValue = typeof message.previousValue === 'string' ? message.previousValue : undefined;
    const nextValue = typeof message.nextValue === 'string' ? message.nextValue : undefined;
    if (!columnId || !key || previousValue === undefined || nextValue === undefined) {
      return;
    }
    const column = this.column(session, columnId);
    if (!column || column.fileMissing || !column.document) {
      await this.reload(session, 'That locale file is not open for editing.');
      return;
    }
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    if (root) {
      const editability = messagesFileEditability(column.repoPath, loadCursorIgnoreRules(root));
      if (editability.readOnly) {
        await this.reload(session, editability.reason);
        return;
      }
    }
    if (column.readOnly) {
      await this.reload(session, column.label + ' is read-only.');
      return;
    }

    const document = await vscode.workspace.openTextDocument(column.document.uri);
    const parsed = parsePropertiesDocument(document.getText());
    const matches = parsed.entries.filter((entry) => entry.key === key);
    const blocked = matches.length > 1 || matches.some((entry) => entry.invalid);
    const currentValue = matches.length === 0 ? undefined : matches[matches.length - 1]!.value;
    const decision = decideCellEdit({
      baseVersion: column.renderedVersion,
      currentVersion: document.version,
      previousValue,
      currentValue,
      blocked,
    });
    if (decision === 'blocked') {
      const reason = matches.length > 1
        ? `“${key}” is duplicated in ${column.fileName}. The table was reloaded and nothing was written.`
        : `“${key}” has an invalid escape in ${column.fileName}. The table was reloaded and nothing was written.`;
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    if (decision === 'conflict') {
      const reason = `${column.fileName} changed. Current value of “${key}” is ${previewValue(currentValue)}. Your edit ${previewValue(nextValue)} was not written.`;
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }

    const edited = editMessageCell({
      source: document.getText(),
      key,
      previousValue,
      nextValue,
    });
    if (!edited.ok) {
      const reason = edited.code === 'conflict'
        ? `${column.fileName} changed. Current value of “${key}” is ${previewValue(edited.currentValue)}. Your edit ${previewValue(nextValue)} was not written.`
        : edited.message;
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    if (!edited.changed) {
      await this.reload(session);
      return;
    }
    const latest = await vscode.workspace.openTextDocument(document.uri);
    if (latest.version !== document.version) {
      const reason = `${column.fileName} changed again before the edit was applied. The table was reloaded.`;
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    const applied = await this.applyPatches(latest, edited.patches);
    if (!applied) {
      const reason = `Could not apply the edit to ${column.fileName}.`;
      void vscode.window.showErrorMessage(reason);
      await this.reload(session, reason);
      return;
    }
    session.lastEditedUri = latest.uri;
    await this.reload(session);
  }

  private async addKey(session: PanelSession, message: Record<string, unknown>): Promise<void> {
    const key = typeof message.key === 'string' ? message.key.trim() : '';
    if (!key) {
      void vscode.window.showWarningMessage('Enter a message key.');
      return;
    }
    if (/[\r\n]/.test(key)) {
      void vscode.window.showWarningMessage('A message key cannot contain a newline.');
      return;
    }
    if (this.versionsDrifted(session)) {
      const reason = 'A locale file changed. The table was reloaded and the key was not added.';
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    this.refreshReadOnly(session);

    const rawValues = isRecord(message.values) ? message.values : {};
    const values: Record<string, string> = {};
    for (const column of session.columns) {
      const value = rawValues[column.id];
      if (typeof value === 'string') {
        values[column.id] = value;
      }
    }
    const createIds = Array.isArray(message.createLocales)
      ? [...new Set(message.createLocales.filter((item): item is string => typeof item === 'string'))]
      : [];

    const slots = session.columns
      .filter((column) => column.document && !column.fileMissing)
      .map((column) => ({
        id: column.id,
        label: column.fileName,
        source: column.document!.getText(),
        writable: !column.readOnly,
      }));
    const plan = slots.length
      ? addKeyToBundleFiles(slots, key, values)
      : { ok: true as const, files: [] };
    const creating = createIds.some((id) => {
      const column = this.column(session, id);
      return !!column && column.fileMissing && !column.readOnly;
    });
    if (!plan.ok) {
      const onlyReadOnly = plan.code === 'read-only' && !slots.some((slot) => slot.writable) && creating;
      if (!onlyReadOnly) {
        void vscode.window.showErrorMessage(plan.message);
        await this.reload(session, plan.message);
        return;
      }
    }

    const edit = new vscode.WorkspaceEdit();
    let touched: vscode.Uri | undefined;
    const createdUris: vscode.Uri[] = [];
    if (plan.ok) {
      for (const fileEdit of plan.files) {
        if (!fileEdit.changed) {
          continue;
        }
        const column = this.column(session, fileEdit.id);
        const document = column?.document;
        if (!document || column.readOnly) {
          continue;
        }
        this.pushPatches(edit, document, fileEdit.patches);
        touched = document.uri;
      }
    }
    for (const columnId of createIds) {
      const column = this.column(session, columnId);
      if (!column || !column.fileMissing || column.readOnly) {
        continue;
      }
      const uri = this.uriForRepoPath(column.repoPath);
      if (!uri) {
        continue;
      }
      edit.createFile(uri, { overwrite: false, ignoreIfExists: false });
      edit.insert(uri, new vscode.Position(0, 0), formatNewMessageProperties(key, values[columnId] ?? '', '\n'));
      createdUris.push(uri);
      touched ??= uri;
    }
    if (!touched) {
      void vscode.window.showWarningMessage('Nothing to write for this key.');
      return;
    }
    if (this.versionsDrifted(session)) {
      const reason = 'A locale file changed. The table was reloaded and the key was not added.';
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    session.applying = true;
    try {
      const applied = await vscode.workspace.applyEdit(edit);
      if (!applied) {
        const reason = 'Could not apply the new key. Nothing was written.';
        void vscode.window.showErrorMessage(reason);
        await this.reload(session, reason);
        return;
      }
      session.lastEditedUri = touched;
    } finally {
      session.applying = false;
    }
    if (createdUris.length > 0) {
      await this.refreshScan(createdUris);
    }
    await this.reload(session);
  }

  private async deleteKey(session: PanelSession, message: Record<string, unknown>): Promise<void> {
    const key = typeof message.key === 'string' ? message.key : '';
    if (!key) {
      return;
    }
    if (this.versionsDrifted(session)) {
      const reason = 'A locale file changed. The table was reloaded and the key was not deleted.';
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    this.refreshReadOnly(session);
    const slots = session.columns
      .filter((column) => column.document && !column.fileMissing)
      .map((column) => ({
        id: column.id,
        label: column.fileName,
        source: column.document!.getText(),
        writable: !column.readOnly,
      }));
    const holders = slots.filter((slot) =>
      parsePropertiesDocument(slot.source).entries.some((entry) => entry.key === key),
    );
    if (holders.length === 0) {
      void vscode.window.showInformationMessage(`“${key}” is not in this bundle.`);
      return;
    }
    const locked = holders.filter((slot) => !slot.writable);
    if (locked.length > 0) {
      const reason = `Cannot delete “${key}”: ${locked.map((slot) => slot.label).join(', ')} is read-only.`;
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Delete “${key}” from ${holders.map((slot) => slot.label).join(', ')}?`,
      { modal: true },
      'Delete',
    );
    if (confirm !== 'Delete') {
      return;
    }
    if (this.versionsDrifted(session)) {
      const reason = 'A locale file changed. The table was reloaded and the key was not deleted.';
      void vscode.window.showWarningMessage(reason);
      await this.reload(session, reason);
      return;
    }
    const plan = deleteKeyFromBundleFiles(slots, key);
    if (!plan.ok) {
      void vscode.window.showErrorMessage(plan.message);
      await this.reload(session, plan.message);
      return;
    }
    const edit = new vscode.WorkspaceEdit();
    let touched: vscode.Uri | undefined;
    for (const fileEdit of plan.files) {
      if (!fileEdit.changed) {
        continue;
      }
      const column = this.column(session, fileEdit.id);
      if (!column?.document) {
        continue;
      }
      this.pushPatches(edit, column.document, fileEdit.patches);
      touched = column.document.uri;
    }
    if (!touched) {
      return;
    }
    session.applying = true;
    try {
      const applied = await vscode.workspace.applyEdit(edit);
      if (!applied) {
        const reason = 'Could not delete the key.';
        void vscode.window.showErrorMessage(reason);
        await this.reload(session, reason);
        return;
      }
      session.lastEditedUri = touched;
    } finally {
      session.applying = false;
    }
    await this.reload(session);
  }

  private refreshReadOnly(session: PanelSession): void {
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    if (!root) {
      return;
    }
    const rules = loadCursorIgnoreRules(root);
    for (const column of session.columns) {
      const editability = messagesFileEditability(column.repoPath, rules);
      column.readOnly = editability.readOnly;
    }
  }

  private versionsDrifted(session: PanelSession): boolean {
    return session.columns.some(
      (column) => column.document && column.document.version !== column.renderedVersion,
    );
  }

  private pushPatches(edit: vscode.WorkspaceEdit, document: vscode.TextDocument, patches: TextPatch[]): void {
    for (const patch of patches) {
      edit.replace(
        document.uri,
        new vscode.Range(document.positionAt(patch.start), document.positionAt(patch.end)),
        patch.text,
      );
    }
  }

  private async applyPatches(document: vscode.TextDocument, patches: TextPatch[]): Promise<boolean> {
    const edit = new vscode.WorkspaceEdit();
    this.pushPatches(edit, document, patches);
    let applied = false;
    this.sessions.forEach((session) => {
      if (session.columns.some((column) => column.document?.uri.toString() === document.uri.toString())) {
        session.applying = true;
      }
    });
    try {
      applied = await vscode.workspace.applyEdit(edit);
    } finally {
      this.sessions.forEach((session) => {
        if (session.columns.some((column) => column.document?.uri.toString() === document.uri.toString())) {
          session.applying = false;
        }
      });
    }
    return applied;
  }

  private async undo(session: PanelSession): Promise<void> {
    if (!session.lastEditedUri) {
      void vscode.window.showInformationMessage('Nothing to undo yet in this table.');
      return;
    }
    const document = await vscode.workspace.openTextDocument(session.lastEditedUri);
    await vscode.window.showTextDocument(document, { preview: true, preserveFocus: false });
    await vscode.commands.executeCommand('undo');
    session.panel.reveal();
  }

  private async save(session: PanelSession): Promise<void> {
    const dirty = session.columns
      .map((column) => column.document)
      .filter((document): document is vscode.TextDocument => !!document && document.isDirty);
    if (dirty.length === 0) {
      void vscode.window.showInformationMessage('No unsaved message files in this bundle.');
      return;
    }
    for (const document of dirty) {
      const saved = await document.save();
      if (!saved) {
        void vscode.window.showErrorMessage(`Could not save ${document.uri.path.split('/').pop() ?? 'file'}.`);
        return;
      }
    }
    await this.refreshScan(dirty.map((document) => document.uri));
    await this.reload(session);
  }

  private async openSource(session: PanelSession, message: Record<string, unknown>): Promise<void> {
    const key = typeof message.key === 'string' ? message.key : '';
    const model = session.model;
    if (!key || !model) {
      return;
    }
    const row = model.rows.find((item) => item.key === key);
    if (!row) {
      return;
    }
    for (const column of model.columns) {
      const line = row.cells[column.id]?.line;
      if (!line || column.fileMissing) {
        continue;
      }
      await openAtLocation({ file: column.file, line });
      return;
    }
  }

  private async refreshScan(uris: vscode.Uri[]): Promise<void> {
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    if (!root || uris.length === 0) {
      return;
    }
    await this.scanService.applyPathOperations(
      root,
      uris.map((uri) => ({ type: 'update' as const, path: uri.fsPath })),
    );
  }
}
