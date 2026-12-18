import { config } from "../../package.json";
import { guard } from "../utils/guard";

/**
 * Plugin-owned SQLite database (`<Zotero data dir>/zest.sqlite`) opened with
 * Zotero's own `Zotero.DBConnection` (same machinery as zotero.sqlite:
 * mozStorage async connection, EXCLUSIVE lock, cached statements, idle
 * backups to `.bak`). Reading records live here — never in the main
 * library database, never in hidden items or notes.
 *
 * Rules (from db.js 9.0.6 / 10.0):
 * - `closeDatabase(true)` on shutdown and never re-open afterwards (a late
 *   write would open a second, never-closed connection that blocks Zotero's
 *   Sqlite shutdown barrier); the idle-backup observer Zotero registers on
 *   open must be removed too.
 * - `queryAsync` returns rows only for statements whose first token is
 *   select/pragma; upserts return undefined.
 * - Params: no booleans/undefined; use numbers/strings/null.
 * - Zotero 10 turns on WAL for named connections (extra `-wal` file).
 * - A failed open is NOT memoised: the next call retries, and writers throw
 *   so the store keeps its pending deltas instead of dropping them.
 *
 * Schema v2: page_time is keyed per ATTACHMENT (attKey; '' = unattributed,
 * used by legacy imports) so a 12-page article and its 60-page supplement do
 * not share one page map.
 */

const SCHEMA_VERSION = 2;

const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS page_time (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  attKey    TEXT    NOT NULL DEFAULT '',
  pageIndex INTEGER NOT NULL,
  seconds   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey, attKey, pageIndex)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS att_meta (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  attKey    TEXT    NOT NULL DEFAULT '',
  pages     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey, attKey)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS daily_time (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  day       TEXT    NOT NULL,
  seconds   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey, day)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS item_meta (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  firstRead INTEGER NOT NULL DEFAULT 0,
  lastRead  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS daily_time_day ON daily_time (day);
`;

/** v1 → v2: page_time gains attKey (PK change → rebuild); item_meta.pages → att_meta('') */
const MIGRATE_1_TO_2 = `
ALTER TABLE page_time RENAME TO page_time_v1;
CREATE TABLE page_time (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  attKey    TEXT    NOT NULL DEFAULT '',
  pageIndex INTEGER NOT NULL,
  seconds   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey, attKey, pageIndex)
) WITHOUT ROWID;
INSERT INTO page_time (libraryID, itemKey, attKey, pageIndex, seconds)
  SELECT libraryID, itemKey, '', pageIndex, seconds FROM page_time_v1;
DROP TABLE page_time_v1;
CREATE TABLE IF NOT EXISTS att_meta (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  attKey    TEXT    NOT NULL DEFAULT '',
  pages     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey, attKey)
) WITHOUT ROWID;
INSERT OR REPLACE INTO att_meta (libraryID, itemKey, attKey, pages)
  SELECT libraryID, itemKey, '', pages FROM item_meta WHERE pages > 0;
ALTER TABLE item_meta RENAME TO item_meta_v1;
CREATE TABLE item_meta (
  libraryID INTEGER NOT NULL,
  itemKey   TEXT    NOT NULL,
  firstRead INTEGER NOT NULL DEFAULT 0,
  lastRead  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (libraryID, itemKey)
) WITHOUT ROWID;
INSERT INTO item_meta (libraryID, itemKey, firstRead, lastRead)
  SELECT libraryID, itemKey, firstRead, lastRead FROM item_meta_v1;
DROP TABLE item_meta_v1;
`;

async function runScript(conn: any, sql: string) {
  // executeCached rejects multi-statement SQL.
  for (const stmt of sql.split(";")) {
    const s = stmt.trim();
    if (s) await conn.queryAsync(s);
  }
}

/** Only recognise layouts whose columns and primary keys we understand. */
async function hasLayout(conn: any, version: 1 | 2): Promise<boolean> {
  const tables: Record<string, Array<[string, number]>> = {
    page_time: [
      ["libraryID", 1],
      ["itemKey", 2],
      ...(version === 2 ? ([["attKey", 3]] as Array<[string, number]>) : []),
      ["pageIndex", version === 2 ? 4 : 3],
      ["seconds", 0],
    ],
    daily_time: [
      ["libraryID", 1],
      ["itemKey", 2],
      ["day", 3],
      ["seconds", 0],
    ],
    item_meta: [
      ["libraryID", 1],
      ["itemKey", 2],
      ...(version === 1 ? ([["pages", 0]] as Array<[string, number]>) : []),
      ["firstRead", 0],
      ["lastRead", 0],
    ],
  };
  if (version === 2) {
    tables.att_meta = [
      ["libraryID", 1],
      ["itemKey", 2],
      ["attKey", 3],
      ["pages", 0],
    ];
  } else if (await conn.tableExists("att_meta")) {
    return false;
  }
  for (const [table, expected] of Object.entries(tables)) {
    const rows = await conn.queryAsync(`PRAGMA table_info(${table})`);
    if (
      rows.length !== expected.length ||
      expected.some(
        ([name, pk]) =>
          !rows.some((r: any) => r.name === name && Number(r.pk) === pk),
      )
    )
      return false;
  }
  return true;
}

// Zotero opens named databases lazily. Its startup WAL check shows a pane
// meter and expects the application's startup unlock to clear it. Zest opens
// *after* that unlock. Observe only this private connection's first read,
// preserving the native check, its return value and any recovery UI.
const watchOpeningCheck = guard("db.watchOpeningCheck", (conn: any) => {
  const host = Zotero as any;
  const show = conn._showProgressText;
  if (
    typeof show !== "function" ||
    typeof host.restoreZoteroPaneProgressMeter !== "function"
  )
    return;

  const own = Object.hasOwn(conn, "_showProgressText");
  const tokens: unknown[] = [];
  const track = guard("db.showProgress", (id: string, ...args: unknown[]) => {
    const token = show.call(conn, id, ...args);
    if (id === "db-checking-integrity" && token) tokens.push(token);
    return token;
  });
  conn._showProgressText = track;
  return guard("db.restoreProgress", () => {
    if (conn._showProgressText === track) {
      if (own) conn._showProgressText = show;
      else delete conn._showProgressText;
    }
    if (conn._dbIsCorrupt || conn._handlingCorruption) return;
    // Zotero checks ownership, so newer operations keep their own overlays.
    for (const token of tokens.reverse())
      host.restoreZoteroPaneProgressMeter(token);
  });
});

/** Atomic schema upgrade, also used by the isolated SQLite regression probe. */
export async function initializeReadingSchema(conn: any): Promise<void> {
  const finishCheck = watchOpeningCheck(conn);
  let hasMeta: boolean;
  try {
    hasMeta = await conn.tableExists("meta");
  } finally {
    finishCheck?.();
  }
  const raw = hasMeta
    ? await conn.valueQueryAsync("SELECT value FROM meta WHERE key='schema'")
    : false;
  const hasPages = await conn.tableExists("page_time");
  const version = raw ? Number(raw) : hasPages ? 1 : 0;
  if (!Number.isInteger(version) || version < 0 || version > SCHEMA_VERSION) {
    throw new Error(`Unsupported reading schema: ${String(raw)}`);
  }
  // An interrupted transaction rolls back these tables. Leftovers instead
  // indicate an unknown/manual partial repair: retain them and stop writing.
  for (const table of ["page_time_v1", "item_meta_v1"]) {
    if (await conn.tableExists(table))
      throw new Error(`Unrecognised reading schema: ${table} remains`);
  }
  let migrate = false;
  if (version === 1) {
    if (await hasLayout(conn, 1)) migrate = true;
    else if (!(await hasLayout(conn, 2)))
      throw new Error("Unrecognised reading schema 1 layout");
    // Old builds committed the v2 tables before updating the v1 marker. A
    // complete v2 layout needs only its marker repaired; never rerun the copy.
    // Keep a distinct native SQLite backup (including WAL) before either path.
    const suffix = `pre-schema-2-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    if (!(await conn.backupDatabase(suffix, true)))
      throw new Error("Reading schema backup failed; upgrade deferred");
  } else if (version === 2) {
    if (!(await hasLayout(conn, 2)))
      throw new Error("Unrecognised reading schema 2 layout");
    // Replacing even an unchanged marker writes WAL frames on every startup.
    // Retain the original index repair path for an incomplete v2 install.
    if (
      await conn.valueQueryAsync(
        "SELECT 1 FROM sqlite_master WHERE type='index' AND tbl_name='daily_time' AND name='daily_time_day'",
      )
    )
      return;
  } else {
    for (const table of ["att_meta", "daily_time", "item_meta"]) {
      if (await conn.tableExists(table))
        throw new Error(`Unversioned partial reading schema: ${table}`);
    }
  }
  await conn.executeTransaction(async () => {
    if (migrate) await runScript(conn, MIGRATE_1_TO_2);
    await runScript(conn, SCHEMA_V2);
    await conn.queryAsync(
      "INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)",
      [String(SCHEMA_VERSION)],
    );
  });
  if (version === 1)
    ztoolkit.log(
      migrate ? "[db] migrated schema 1 → 2" : "[db] repaired schema 2 marker",
    );
}

export interface PageRow {
  libraryID: number;
  itemKey: string;
  attKey: string;
  /** -1 = page-less time (snapshots, readers without a page notion) */
  pageIndex: number;
  seconds: number;
}
export interface AttRow {
  libraryID: number;
  itemKey: string;
  attKey: string;
  pages: number;
}
export interface DayRow {
  libraryID: number;
  itemKey: string;
  day: string;
  seconds: number;
}
export interface MetaRow {
  libraryID: number;
  itemKey: string;
  firstRead: number;
  lastRead: number;
}

export class DBUnavailableError extends Error {
  constructor() {
    super("zest.sqlite unavailable");
    this.name = "DBUnavailableError";
  }
}

async function closeReadingConnection(conn: any): Promise<void> {
  try {
    await conn.closeDatabase(true);
  } catch (e) {
    ztoolkit.log("[db] close failed", e);
  }
  // Current Zotero removes its own backup observer on permanent close.
  // Older builds need manual cleanup, but removing it twice throws.
  if (conn._idleObserverRegistered === false) return;
  try {
    const idleService = (Components.classes as any)[
      "@mozilla.org/widget/useridleservice;1"
    ].getService(Components.interfaces.nsIUserIdleService);
    idleService.removeIdleObserver(conn, conn.IDLE_OBSERVER_SECONDS ?? 300);
  } catch {
    // No observer was installed, e.g. the database never opened.
  }
}

class ZestDB {
  private conn: any = null;
  private initPromise?: Promise<boolean>;
  /** permanent: after close() nothing may re-open (a new plugin instance gets a new singleton) */
  private closed = false;
  private lastErrorLog = 0;
  /** true once the schema is verified */
  ok = false;

  /** Idempotent while it succeeds; a failure is retried on the next call. */
  init(): Promise<boolean> {
    if (this.closed) return Promise.resolve(false);
    if (!this.initPromise) {
      this.initPromise = this._init().then((ok) => {
        if (!ok) this.initPromise = undefined;
        return ok;
      });
    }
    return this.initPromise;
  }

  private async _init(): Promise<boolean> {
    let conn;
    try {
      conn = new (Zotero as any).DBConnection(config.addonRef);
      await initializeReadingSchema(conn);
      // Shutdown's bounded startup wait may have expired mid-check. The
      // opener owns the handle until it can hand off a usable connection.
      if (this.closed) {
        await closeReadingConnection(conn);
        return false;
      }
      this.conn = conn;
      this.ok = true;
    } catch (e) {
      const now = Date.now();
      if (now - this.lastErrorLog > 60_000) {
        this.lastErrorLog = now;
        ztoolkit.log("[db] init failed", e);
        Zotero.logError(e as any);
      }
      if (conn) await closeReadingConnection(conn);
      return false;
    }
    return this.ok;
  }

  get path(): string {
    try {
      return (
        this.conn?._dbPath ||
        (Zotero.DataDirectory as any).getDatabase(config.addonRef)
      );
    } catch {
      return "";
    }
  }

  private async require() {
    if (!(await this.init())) throw new DBUnavailableError();
  }

  async loadAll(): Promise<{
    pages: PageRow[];
    atts: AttRow[];
    days: DayRow[];
    meta: MetaRow[];
  }> {
    await this.require();
    const pages: PageRow[] = [];
    const atts: AttRow[] = [];
    const days: DayRow[] = [];
    const meta: MetaRow[] = [];
    // onRow avoids materialising proxy objects for large tables
    await this.conn.queryAsync(
      "SELECT libraryID, itemKey, attKey, pageIndex, seconds FROM page_time",
      [],
      {
        onRow: (row: any) =>
          pages.push({
            libraryID: row.getResultByIndex(0),
            itemKey: row.getResultByIndex(1),
            attKey: row.getResultByIndex(2),
            pageIndex: row.getResultByIndex(3),
            seconds: row.getResultByIndex(4),
          }),
      },
    );
    await this.conn.queryAsync(
      "SELECT libraryID, itemKey, attKey, pages FROM att_meta",
      [],
      {
        onRow: (row: any) =>
          atts.push({
            libraryID: row.getResultByIndex(0),
            itemKey: row.getResultByIndex(1),
            attKey: row.getResultByIndex(2),
            pages: row.getResultByIndex(3),
          }),
      },
    );
    await this.conn.queryAsync(
      "SELECT libraryID, itemKey, day, seconds FROM daily_time",
      [],
      {
        onRow: (row: any) =>
          days.push({
            libraryID: row.getResultByIndex(0),
            itemKey: row.getResultByIndex(1),
            day: row.getResultByIndex(2),
            seconds: row.getResultByIndex(3),
          }),
      },
    );
    await this.conn.queryAsync(
      "SELECT libraryID, itemKey, firstRead, lastRead FROM item_meta",
      [],
      {
        onRow: (row: any) =>
          meta.push({
            libraryID: row.getResultByIndex(0),
            itemKey: row.getResultByIndex(1),
            firstRead: row.getResultByIndex(2),
            lastRead: row.getResultByIndex(3),
          }),
      },
    );
    return { pages, atts, days, meta };
  }

  /**
   * Apply a batch atomically. `mode`:
   *  - "add": seconds += delta (live tracking)
   *  - "max": seconds = max(seconds, value) (imports / migration, idempotent)
   * Throws DBUnavailableError when the DB cannot be opened (caller keeps its data).
   */
  async writeBatch(
    batch: {
      pages: PageRow[];
      atts: AttRow[];
      days: DayRow[];
      meta: MetaRow[];
    },
    mode: "add" | "max",
  ): Promise<void> {
    if (
      !batch.pages.length &&
      !batch.atts.length &&
      !batch.days.length &&
      !batch.meta.length
    ) {
      return;
    }
    await this.require();
    const op =
      mode === "add"
        ? "seconds = seconds + excluded.seconds"
        : "seconds = max(seconds, excluded.seconds)";
    await this.conn.executeTransaction(async () => {
      for (const r of batch.pages) {
        await this.conn.queryAsync(
          `INSERT INTO page_time (libraryID, itemKey, attKey, pageIndex, seconds) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(libraryID, itemKey, attKey, pageIndex) DO UPDATE SET ${op}`,
          [
            r.libraryID,
            r.itemKey,
            r.attKey || "",
            r.pageIndex,
            Math.round(r.seconds),
          ],
        );
      }
      for (const r of batch.atts) {
        if (!(r.pages > 0)) continue;
        await this.conn.queryAsync(
          `INSERT INTO att_meta (libraryID, itemKey, attKey, pages) VALUES (?, ?, ?, ?)
           ON CONFLICT(libraryID, itemKey, attKey) DO UPDATE SET pages = excluded.pages`,
          [r.libraryID, r.itemKey, r.attKey || "", r.pages | 0],
        );
      }
      for (const r of batch.days) {
        await this.conn.queryAsync(
          `INSERT INTO daily_time (libraryID, itemKey, day, seconds) VALUES (?, ?, ?, ?)
           ON CONFLICT(libraryID, itemKey, day) DO UPDATE SET ${op}`,
          [r.libraryID, r.itemKey, r.day, Math.round(r.seconds)],
        );
      }
      for (const r of batch.meta) {
        await this.conn.queryAsync(
          `INSERT INTO item_meta (libraryID, itemKey, firstRead, lastRead) VALUES (?, ?, ?, ?)
           ON CONFLICT(libraryID, itemKey) DO UPDATE SET
             firstRead = CASE WHEN firstRead = 0 THEN excluded.firstRead
                              WHEN excluded.firstRead = 0 THEN firstRead
                              ELSE min(firstRead, excluded.firstRead) END,
             lastRead = max(lastRead, excluded.lastRead)`,
          [r.libraryID, r.itemKey, r.firstRead | 0, r.lastRead | 0],
        );
      }
    });
  }

  async deleteItem(libraryID: number, itemKey: string): Promise<void> {
    await this.require();
    await this.conn.executeTransaction(async () => {
      for (const t of ["page_time", "att_meta", "daily_time", "item_meta"]) {
        await this.conn.queryAsync(
          `DELETE FROM ${t} WHERE libraryID=? AND itemKey=?`,
          [libraryID, itemKey],
        );
      }
    });
  }

  async deleteAll(): Promise<void> {
    await this.require();
    await this.conn.executeTransaction(async () => {
      for (const t of ["page_time", "att_meta", "daily_time", "item_meta"]) {
        await this.conn.queryAsync(`DELETE FROM ${t}`);
      }
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    const conn = this.conn;
    this.conn = null;
    this.ok = false;
    // keep initPromise as-is: init() short-circuits on `closed` before it
    if (conn) await closeReadingConnection(conn);
  }
}

export const zestDB = new ZestDB();
