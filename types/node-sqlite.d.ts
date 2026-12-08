// Type declarations for Node.js built-in sqlite module (Node 22+)
// https://nodejs.org/api/sqlite.html

declare module "node:sqlite" {
  class StatementSync {
    all(...params: any[]): Record<string, any>[];
    get(...params: any[]): Record<string, any> | undefined;
    run(...params: any[]): { changes: number; lastInsertRowid: bigint };
  }

  class DatabaseSync {
    constructor(path: string, options?: { readonly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
