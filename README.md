# Rousong000.github.io

首頁與首頁連出的「關於」公開。SQLite 名單中的用戶名可以登入 Rousong 目錄，瀏覽文章、我覺得好聽的、怎麼說與站內版的「關於」。伺服器會在每次開啟受限頁面時核對登入狀態。用戶名區分大小寫，知道名單內的名稱就能登入。

## 本機啟動

使用 Node.js 22.16 以上。第一次啟動時，系統會建立空白的訪客名單。用下列指令加入用戶並開啟網站，將範例名稱換成要發給訪客的用戶名。

```sh
node visitors.mjs add '範例用戶名'
node server.mjs
```

伺服器啟動後，開啟 [本機網站](http://127.0.0.1:3000/)，從「了解更多」輸入用戶名。直接從 Finder 打開 `index.html` 時，「了解更多」也會連到這個本機伺服器。

```sh
node visitors.mjs list
node visitors.mjs list --notes
node visitors.mjs add '範例用戶名' '備註內容'
node visitors.mjs remove '範例用戶名'
```

為已存在的用戶再次執行 `add` 並提供備註，即可更新備註。

移除用戶後，其現有登入狀態會失效。資料庫預設存放於 `data/visitors.sqlite`，也可以用 `ROUSONG_DB_PATH` 指定檔案。

## 發布

登入版可使用支援 Node.js 與持久化 SQLite 的 HTTPS 主機，也可以使用 Cloudflare Workers 和 D1 的免費方案。[Cloudflare D1 費用與限額](https://developers.cloudflare.com/d1/platform/pricing/)

### Cloudflare Workers 和 D1

登入 Cloudflare 後建立 D1 資料庫，將建立時回傳的 UUID 填入 `wrangler.toml` 的 `database_id`。

```sh
npx wrangler@4 login
npx wrangler@4 d1 create rousong-visitors
```

將用戶名產生為本機的匯入檔、建立 D1 資料表，再部署後端。匯入會新增用戶名，備註留在本機資料庫。

```sh
sqlite3 -readonly data/visitors.sqlite \
  "SELECT 'INSERT OR IGNORE INTO visitors (username) VALUES (' || quote(username) || ');' FROM visitors;" \
  > data/cloudflare-visitors.sql
npx wrangler@4 d1 execute rousong-visitors --remote --file=cloudflare/schema.sql
npx wrangler@4 d1 execute rousong-visitors --remote --file=data/cloudflare-visitors.sql
node cloudflare/prepare-assets.mjs
npx wrangler@4 deploy
```

### 管理線上名單

在終端機進入網站資料夾並執行 `node cloudflare/manage-visitors.mjs`，即可選擇查看全部、新增、移除或查詢特定用戶。選 `5` 後輸入用戶名，就能編輯該列的 `#` 備註，留空可清除。這個工具使用 Wrangler 已登入的 Cloudflare 帳戶。

```sh
node cloudflare/manage-visitors.mjs list
node cloudflare/manage-visitors.mjs find '用戶名'
node cloudflare/manage-visitors.mjs add '新用戶名'
node cloudflare/manage-visitors.mjs remove '用戶名'
node cloudflare/manage-visitors.mjs note '用戶名' '備註內容'
```

也可以在 Cloudflare 控制台開啟 **D1 SQL Database → rousong-visitors → Console**。

```sql
SELECT username FROM visitors ORDER BY username;
SELECT username FROM visitors WHERE username = '用戶名';
INSERT OR IGNORE INTO visitors (username) VALUES ('新用戶名');
DELETE FROM visitors WHERE username = '新用戶名';
```

線上登入只核對 D1 名單中的 username。管理選單的 `#` 備註存放在這台電腦的 `data/visitors.sqlite`。同一個 username 原有的本機備註也會顯示在名單裡。移除線上用戶後，該用戶下次開啟受限頁面時會回到登入頁。[Cloudflare D1 查詢說明](https://developers.cloudflare.com/d1/best-practices/query-d1/)

### GitHub Pages 入口

使用分支發布的 GitHub Pages 由 `_config.yml` 排除受限頁面和伺服器檔案。首頁的 `visitor-origin` 指向線上的登入服務。

後端網址部署完成後，產生 GitHub Pages 的公開入口。將範例網址換成部署回傳的 HTTPS 網址，並使用 GitHub Pages 的發布流程上傳 `.github-pages/` 產物。

```sh
node cloudflare/prepare-pages.mjs 'https://rousong.example.workers.dev'
```

產物只包含首頁、公開的「關於」和必要的圖片及樣式。原本已公開的文章和歌單檔案也需要從公開的 GitHub Pages 與儲存庫入口收回，線上名單限制才能涵蓋這些內容。[GitHub Pages 官方說明](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
