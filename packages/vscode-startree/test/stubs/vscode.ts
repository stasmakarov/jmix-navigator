export enum ColorThemeKind {
  Dark = 1,
  Light = 2,
  HighContrast = 3,
  HighContrastLight = 4,
}

export class Uri {
  static file(p: string): Uri {
    return new Uri('file', p);
  }

  static joinPath(base: Uri, ...parts: string[]): Uri {
    const basePath = base.fsPath ?? base.path;
    return Uri.file([basePath, ...parts].join('/').replace(/\/+/g, '/'));
  }

  constructor(
    readonly scheme: string,
    readonly fsPath: string,
  ) {}

  readonly path = this.fsPath;

  toString(): string {
    return `https://vscode.local${this.fsPath}`;
  }
}

export class Disposable {
  constructor(private readonly call?: () => void) {}
  dispose(): void {
    this.call?.();
  }
}

class EventEmitter<T> {
  private listeners = new Set<(e: T) => void>();
  readonly event = (listener: (e: T) => void) => {
    this.listeners.add(listener);
    return new Disposable(() => this.listeners.delete(listener));
  };
  fire(data: T): void {
    for (const l of this.listeners) {
      l(data);
    }
  }
}

const refreshEmitter = new EventEmitter<void>();

export const window = {
  activeColorTheme: { kind: ColorThemeKind.Dark },
  showErrorMessage: async () => undefined,
  showWarningMessage: async () => undefined,
  showInformationMessage: async () => undefined,
  showQuickPick: async () => undefined,
  createWebviewPanel: () => ({
    webview: {
      html: '',
      cspSource: 'https://vscode-cdn.net',
      asWebviewUri: (uri: Uri) => uri,
      postMessage: async () => undefined,
      onDidReceiveMessage: () => new Disposable(),
    },
    reveal: () => undefined,
    onDidDispose: () => new Disposable(),
    dispose: () => undefined,
  }),
  onDidChangeActiveColorTheme: () => new Disposable(),
};

export const commands = {
  registerCommand: () => new Disposable(),
};

export const extensions = {
  getExtension: () => undefined,
};

export const workspace = {};

export function createMockNavigatorExtension(api: unknown, isActive = true) {
  return {
    id: 'stasmakarov.jmix-navigator',
    isActive,
    activate: async () => undefined,
    exports: api,
  };
}

export function fireNavigatorRefresh(): void {
  refreshEmitter.fire(undefined);
}

export function mockApiOnRefresh(cb: () => void): { onDidRefreshModel: ReturnType<EventEmitter<void>['event']> } {
  return { onDidRefreshModel: refreshEmitter.event(cb) };
}