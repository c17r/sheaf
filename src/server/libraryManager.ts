import fs from 'node:fs';
import path from 'node:path';
import type { LibraryInfo } from '../shared/types.js';
import { clearLastLibrary, loadSettings, recordRecentLibrary } from './config.js';
import { SheafDatabase } from './db.js';

/**
 * Manages open SQLite library database(s).
 * Currently tracks an active library, keyed by resolved path internally
 * so multi-window / multi-library sessions can be added without refactoring the DB layer.
 */
export class LibraryManager {
  private openLibraries = new Map<string, SheafDatabase>();
  private activePath: string | null = null;

  public autoOpenLast(): LibraryInfo | null {
    const settings = loadSettings();
    if (settings.lastLibraryPath && fs.existsSync(settings.lastLibraryPath)) {
      try {
        return this.openLibrary(settings.lastLibraryPath);
      } catch {
        return null;
      }
    }
    return null;
  }

  public getActiveDb(): SheafDatabase | null {
    if (!this.activePath) return null;
    return this.openLibraries.get(this.activePath) ?? null;
  }

  public requireActiveDb(): SheafDatabase {
    const db = this.getActiveDb();
    if (!db) {
      throw new Error('NO_LIBRARY_OPEN');
    }
    return db;
  }

  public getActiveInfo(): LibraryInfo {
    const db = this.getActiveDb();
    if (!db) {
      return {
        isOpen: false,
        path: null,
        name: '',
        schemaVersion: 1,
        pageCount: 0,
        bookCount: 0,
        attachmentCount: 0,
        sizeBytes: 0,
      };
    }
    return db.getLibraryInfo();
  }

  public openLibrary(
    rawPath: string,
    options?: { createIfMissing?: boolean; name?: string; seedSample?: boolean }
  ): LibraryInfo {
    const resolved = rawPath === ':memory:' ? ':memory:' : path.resolve(rawPath);

    if (resolved !== ':memory:' && !options?.createIfMissing && !fs.existsSync(resolved)) {
      throw new Error(`Library file not found: ${resolved}`);
    }

    // If switching libraries in single-library mode, close the previous one cleanly
    if (this.activePath && this.activePath !== resolved) {
      this.closeLibrary(false);
    }

    let db = this.openLibraries.get(resolved);
    if (!db) {
      db = new SheafDatabase(resolved, {
        name: options?.name,
        seedSample: options?.seedSample,
      });
      this.openLibraries.set(resolved, db);
    }

    this.activePath = resolved;
    const info = db.getLibraryInfo();
    if (resolved !== ':memory:') {
      recordRecentLibrary(resolved, info.name);
    }
    return info;
  }

  public createLibrary(rawPath: string, options?: { name?: string; seedSample?: boolean }): LibraryInfo {
    let targetPath = rawPath.trim();
    if (!targetPath) {
      throw new Error('Library path is required');
    }
    if (targetPath !== ':memory:' && !/\.(sheaf|sqlite|sqlite3|db)$/i.test(targetPath)) {
      targetPath += '.sheaf';
    }
    return this.openLibrary(targetPath, {
      createIfMissing: true,
      name: options?.name,
      seedSample: options?.seedSample ?? true,
    });
  }

  public closeLibrary(forgetLast = true): LibraryInfo {
    if (this.activePath) {
      const db = this.openLibraries.get(this.activePath);
      if (db) {
        db.close();
        this.openLibraries.delete(this.activePath);
      }
      this.activePath = null;
    }
    if (forgetLast) {
      clearLastLibrary();
    }
    return this.getActiveInfo();
  }

  public closeAll(): void {
    for (const db of this.openLibraries.values()) {
      db.close();
    }
    this.openLibraries.clear();
    this.activePath = null;
  }
}
