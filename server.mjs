import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { normalizeUsername, openVisitorDatabase } from "./visitors.mjs";

const host = process.env.ROUSONG_HOST ?? "127.0.0.1";
const port = Number(process.env.ROUSONG_PORT ?? 3000);
const origin = new URL(process.env.ROUSONG_ORIGIN ?? `http://127.0.0.1:${port}`).origin;
const secure = origin.startsWith("https://");
if (!secure && !["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error("對外提供服務時，請用 ROUSONG_ORIGIN 設定 HTTPS 網址。");
}

const cookieName = secure ? "__Host-rousong-session" : "rousong-session";
const sessionSeconds = 8 * 60 * 60;
const loginPage = "/index.html?folder=login";
const directoryPage = "/index.html?folder=rousong";
const db = openVisitorDatabase();
const siteRoot = new URL("./", import.meta.url);
const insertSession = db.prepare(`
  INSERT INTO sessions (token_hash, username, expires_at)
  SELECT ?, username, ? FROM visitors WHERE username = ?
`);
const checkSession = db.prepare(`
  SELECT 1 FROM sessions JOIN visitors USING (username)
  WHERE token_hash = ? AND expires_at > ?
`);
const deleteExpired = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");
const attempts = new Map();
const attemptWindow = 60_000;
const maxAttempts = 12;

setInterval(() => {
  const now = Date.now();
  for (const [address, attempt] of attempts) {
    if (attempt.until <= now) attempts.delete(address);
  }
  deleteExpired.run(now);
}, attemptWindow).unref();

const publicAssets = new Map([
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/theme.js", ["theme.js", "text/javascript; charset=utf-8"]],
  ["/brand.js", ["brand.js", "text/javascript; charset=utf-8"]],
  ["/menu.js", ["menu.js", "text/javascript; charset=utf-8"]]
]);
const privateAssets = new Map([
  ["/about.html", ["about.html", "text/html; charset=utf-8"]],
  ["/feedback.html", ["feedback.html", "text/html; charset=utf-8"]],
  ["/playlists.html", ["playlists.html", "text/html; charset=utf-8"]],
  ["/images/about-photo.jpg", ["images/about-photo.jpg", "image/jpeg"]],
  ["/images/feedback-flowers.png", ["images/feedback-flowers.png", "image/png"]],
  ["/posts/", ["posts/index.html", "text/html; charset=utf-8"]]
]);

function sessionHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function signedIn(request) {
  const cookie = request.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1);
  return !!token && /^[A-Za-z0-9_-]{43}$/.test(token) && !!checkSession.get(sessionHash(token), Date.now());
}

function allowAttempt(address) {
  const now = Date.now();
  const attempt = attempts.get(address);
  if (!attempt || attempt.until <= now) {
    attempts.set(address, { count: 1, until: now + attemptWindow });
    return true;
  }
  return ++attempt.count <= maxAttempts;
}

function redirect(response, location) {
  response.writeHead(303, { Location: location }).end();
}

async function showHome(response, view, status = 200, message = "") {
  const template = await readFile(new URL("index.html", siteRoot), "utf8");
  const html = template
    .replace('<body data-view="home">', `<body data-view="${view}" data-visitor-server>`)
    .replace("<!-- login-status -->", message);
  response.writeHead(status, { "Content-Type": "text/html; charset=utf-8" }).end(html);
}

async function login(request, response) {
  if (request.headers.origin !== origin) {
    response.writeHead(403).end();
    return;
  }
  if (request.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") {
    response.writeHead(415).end();
    return;
  }
  if (!allowAttempt(request.socket.remoteAddress)) {
    response.setHeader("Retry-After", String(attemptWindow / 1000));
    await showHome(response, "login", 429, "請稍等一下再試。");
    return;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 2048) {
      response.setHeader("Connection", "close");
      response.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  const username = normalizeUsername(fields.get("username"));
  const token = randomBytes(32).toString("base64url");
  if (!username || !insertSession.run(sessionHash(token), Date.now() + sessionSeconds * 1000, username).changes) {
    await showHome(response, "login", 403, "查無此人");
    return;
  }

  const sessionCookie = `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionSeconds}`;
  response.setHeader("Set-Cookie", secure ? `${sessionCookie}; Secure` : sessionCookie);
  redirect(response, directoryPage);
}

async function sendFile(response, [file, type]) {
  const data = await readFile(new URL(file, siteRoot));
  response.writeHead(200, { "Content-Type": type }).end(data);
}

async function route(request, response) {
  const url = new URL(request.url, origin);
  const path = url.pathname;
  if (request.method === "POST" && path === "/login") {
    await login(request, response);
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end();
    return;
  }
  if (path === "/" || path === "/index.html") {
    const folder = url.searchParams.get("folder");
    if (folder === "rousong" && !signedIn(request)) {
      redirect(response, loginPage);
      return;
    }
    let view = "home";
    if (folder === "rousong") view = "directory";
    if (folder === "login" || folder === "passphrase") view = "login";
    await showHome(response, view);
    return;
  }
  if (publicAssets.has(path)) {
    await sendFile(response, publicAssets.get(path));
    return;
  }

  const post = /^\/posts\/[a-zA-Z0-9_-]+\.html$/.test(path) && [path.slice(1), "text/html; charset=utf-8"];
  const privateFile = privateAssets.get(path) || post;
  if (privateFile || path === "/posts") {
    if (!signedIn(request)) {
      redirect(response, loginPage);
    } else if (path === "/posts") {
      redirect(response, "/posts/");
    } else {
      await sendFile(response, privateFile);
    }
    return;
  }
  response.writeHead(404).end("找不到這個頁面。");
}

const server = createServer({ requestTimeout: 15_000 }, (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  route(request, response).catch(error => {
    if (error.code === "ENOENT") {
      response.writeHead(404).end("找不到這個頁面。");
      return;
    }
    console.error(error);
    if (!response.headersSent) response.writeHead(500).end("目前無法處理，請稍後再試。");
    else response.destroy();
  });
});

server.listen(port, host, () => console.log(`網站已啟動 ${origin}`));
