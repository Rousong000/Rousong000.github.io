# Rousong000.github.io

首頁公開。SQLite 名單中的用戶名可以登入 Rousong 目錄，瀏覽文章、我覺得好聽的、怎麼說與關於。每次請求都會核對伺服器上的登入狀態。用戶名區分大小寫，知道名單內的名稱就能登入。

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

登入版需要可執行 Node.js 的主機、HTTPS 和可持久保存 SQLite 的磁碟。以 `ROUSONG_ORIGIN` 設定訪客使用的完整 HTTPS 網址，以 `ROUSONG_HOST` 和 `ROUSONG_PORT` 設定服務監聽位置。

GitHub Pages 只提供靜態頁面。正式啟用登入版時，也需要處理舊的公開 GitHub Pages 和公開儲存庫中的內容，才能封住原有的公開入口。[GitHub Pages 官方說明](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
