import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { normalizeUsername } from "./site-routing.mjs";

export { normalizeUsername };

export function normalizeVisitorNote(value) {
  if (value === undefined) return undefined;
  const note = value.trim();
  return note.length <= 200 && !/[\p{Cc}]/u.test(note) ? note : null;
}

export function openVisitorDatabase() {
  const file = process.env.ROUSONG_DB_PATH ?? fileURLToPath(new URL("./data/visitors.sqlite", import.meta.url));
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS visitors (
        username TEXT PRIMARY KEY,
        note TEXT NOT NULL DEFAULT ''
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        username TEXT NOT NULL REFERENCES visitors(username) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS online_visitor_notes (
        username TEXT PRIMARY KEY,
        note TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_by_visitor ON sessions(username);
      CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions(expires_at);
    `);
    const columns = db.prepare("PRAGMA table_info(visitors)").all();
    if (!columns.some(column => column.name === "note")) {
      db.exec("ALTER TABLE visitors ADD COLUMN note TEXT NOT NULL DEFAULT ''");
    }
    db.exec("COMMIT");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , command, input, remark, ...extra] = process.argv;
  const username = normalizeUsername(input);
  const note = normalizeVisitorNote(remark);

  if (command === "list" && (input === undefined || input === "--notes") && remark === undefined) {
    const db = openVisitorDatabase();
    if (input === "--notes") {
      const rows = db.prepare("SELECT username AS 用戶名, note AS 備註 FROM visitors ORDER BY username").all();
      console.table(rows);
    } else {
      for (const row of db.prepare("SELECT username FROM visitors ORDER BY username").all()) {
        console.log(row.username);
      }
    }
    db.close();
  } else if (command === "add" && username && note !== null && extra.length === 0) {
    const db = openVisitorDatabase();
    if (note === undefined) {
      const result = db.prepare("INSERT OR IGNORE INTO visitors (username) VALUES (?)").run(username);
      console.log(result.changes ? "已加入用戶。" : "名單沒有變動。");
    } else {
      db.prepare(`
        INSERT INTO visitors (username, note) VALUES (?, ?)
        ON CONFLICT(username) DO UPDATE SET note = excluded.note
      `).run(username, note);
      console.log("已儲存用戶及備註。");
    }
    db.close();
  } else if (command === "remove" && username && remark === undefined) {
    const db = openVisitorDatabase();
    const result = db.prepare("DELETE FROM visitors WHERE username = ?").run(username);
    console.log(result.changes ? "已移除用戶。" : "名單沒有變動。");
    db.close();
  } else {
    console.error("用法 node visitors.mjs list [--notes]、add <用戶名> [備註] 或 remove <用戶名>");
    process.exitCode = 1;
  }
}
