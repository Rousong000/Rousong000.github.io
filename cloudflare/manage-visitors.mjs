import { execFile } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { normalizeUsername } from "../site-routing.mjs";
import { normalizeVisitorNote, openVisitorDatabase } from "../visitors.mjs";

const run = promisify(execFile);
const project = fileURLToPath(new URL("../", import.meta.url));
const choices = new Map([
  ["1", "list"],
  ["2", "add"],
  ["3", "remove"],
  ["4", "find"],
  ["5", "note"]
]);

async function query(sql) {
  try {
    const { stdout } = await run("npx", [
      "--yes", "--package", "wrangler@4.177.0",
      "wrangler", "d1", "execute", "DB", "--remote", "--json", "--command", sql
    ], {
      cwd: project,
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false" },
      maxBuffer: 8 * 1024 * 1024
    });
    const [result] = JSON.parse(stdout);
    if (result?.success) return result;
  } catch (error) {
    throw new Error("無法連線到線上名單。請確認網路和 Cloudflare 的 Wrangler 登入狀態。", { cause: error });
  }
  throw new Error("Cloudflare 未完成名單操作。");
}

function showRoster(results) {
  if (results.length === 0) return;
  const db = openVisitorDatabase();
  try {
    const onlineNote = db.prepare("SELECT note FROM online_visitor_notes WHERE username = ?");
    const localNote = db.prepare("SELECT note FROM visitors WHERE username = ?");
    console.table(results.map(({ username }) => ({
      username,
      "#": onlineNote.get(username)?.note ?? localNote.get(username)?.note ?? ""
    })));
  } finally {
    db.close();
  }
}

async function manage(command, input, remark) {
  if (command === "list") {
    const { results } = await query("SELECT username FROM visitors ORDER BY username");
    console.log(`線上名單共 ${results.length} 人`);
    showRoster(results);
    return;
  }

  const username = normalizeUsername(input);
  if (!username) throw new Error("請輸入有效的用戶名。");
  const value = `CAST(X'${Buffer.from(username, "utf8").toString("hex")}' AS TEXT)`;

  if (command === "find" || command === "note") {
    const { results } = await query(`SELECT username FROM visitors WHERE username = ${value}`);
    if (!results.length) {
      console.log("查無此人。");
      return;
    }
    if (command === "find") {
      console.log(`在名單內 ${username}`);
      showRoster(results);
      return;
    }

    const note = normalizeVisitorNote(remark);
    if (note === null || note === undefined) throw new Error("請輸入 200 字內的單行備註。");
    const db = openVisitorDatabase();
    try {
      db.prepare(`
        INSERT INTO online_visitor_notes (username, note) VALUES (?, ?)
        ON CONFLICT(username) DO UPDATE SET note = excluded.note
      `).run(username, note);
    } finally {
      db.close();
    }
    console.log(note ? `已儲存 ${username} 的備註。` : `已清除 ${username} 的備註。`);
  } else if (command === "add") {
    const { results } = await query(`INSERT OR IGNORE INTO visitors (username) VALUES (${value}) RETURNING username`);
    console.log(results.length ? `已新增 ${username}` : `名單已有 ${username}`);
  } else if (command === "remove") {
    const { results } = await query(`DELETE FROM visitors WHERE username = ${value} RETURNING username`);
    console.log(results.length ? `已移除 ${username}` : "查無此人。");
  }
}

async function menu() {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const choice = (await terminal.question(
        "\n線上用戶名單\n1 查看全部\n2 新增用戶\n3 移除用戶\n4 查詢特定用戶\n5 編輯 # 備註\n0 離開\n請選擇 "
      )).trim();
      if (choice === "0") return;
      const command = choices.get(choice);
      if (!command) {
        console.log("請輸入 0 至 5。");
        continue;
      }
      const username = command === "list" ? undefined : await terminal.question("請輸入用戶名 ");
      const note = command === "note" ? await terminal.question("備註（直接按 Enter 清除） ") : undefined;
      try {
        await manage(command, username, note);
      } catch (error) {
        console.error(error.message);
      }
    }
  } finally {
    terminal.close();
  }
}

const [command, username, note, ...extra] = process.argv.slice(2);
try {
  if (!command && process.stdin.isTTY) {
    await menu();
  } else if (
    (command === "list" && username === undefined)
    || (["find", "add", "remove"].includes(command) && username !== undefined && note === undefined)
    || (command === "note" && username !== undefined && note !== undefined && extra.length === 0)
  ) {
    await manage(command, username, note);
  } else {
    throw new Error("用法 node cloudflare/manage-visitors.mjs [list | find 用戶名 | add 用戶名 | remove 用戶名 | note 用戶名 備註]");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
