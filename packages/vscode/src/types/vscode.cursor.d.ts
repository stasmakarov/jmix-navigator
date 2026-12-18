/**
 * Cursor extension API types (not in @types/vscode).
 * @see https://cursor.com/docs/context/mcp-extension-api
 */
export interface CursorMcpExtensionApi {
  registerServer: (config: CursorExtMcpServerConfig) => void;
  unregisterServer: (serverName: string) => void;
}

export interface CursorStdioServerConfig {
  name: string;
  server: {
    command: string;
    args: string[];
    env: Record<string, string>;
  };
}

export interface CursorRemoteServerConfig {
  name: string;
  server: {
    url: string;
    headers?: Record<string, string>;
  };
}

export type CursorExtMcpServerConfig = CursorStdioServerConfig | CursorRemoteServerConfig;

declare module 'vscode' {
  export namespace cursor {
    export namespace mcp {
      export interface StdioServerConfig {
        name: string;
        server: {
          command: string;
          args: string[];
          env: Record<string, string>;
        };
      }

      export interface RemoteServerConfig {
        name: string;
        server: {
          url: string;
          headers?: Record<string, string>;
        };
      }

      export type ExtMCPServerConfig = StdioServerConfig | RemoteServerConfig;

      export const registerServer: (config: ExtMCPServerConfig) => void;
      export const unregisterServer: (serverName: string) => void;
    }
  }
}

export {};