import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { openVisitorDatabase } from "./visitors.mjs";
import {
  attemptWindow, checkSessionSQL, directoryPage, insertSessionSQL, loginPage,
  maxAttempts, normalizeUsername, renderHome, resolveSitePage, sessionSeconds
} from "./site-routing.mjs";

const host = process.env.ROUSONG_HOST ?? "127.0.0.1";
const port = Number(process.env.ROUSONG_PORT ?? 3000);
const origin = new URL(process.env.ROUSONG_ORIGIN ?? `http://127.0.0.1:${port}`).origin;
const secure = origin.startsWith("https://");
if (!secure && !["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error("對外提供服務時，請用 ROUSONG_ORIGIN 設定 HTTPS 網址。");
}

const cookieName = secure ? "__Host-rousong-session" : "rousong-session";
const db = openVisitorDatabase();
const siteRoot = new URL("./", import.meta.url);
const insertSession = db.prepare(insertSessionSQL);
const checkSession = db.prepare(checkSessionSQL);
const deleteExpired = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");
const attempts = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [address, attempt] of attempts) {
    if (attempt.until <= now) attempts.delete(address);
  }
  deleteExpired.run(now);
}, attemptWindow).unref();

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
  const html = renderHome(template, view, message);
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

async function sendFile(response, { file, type }) {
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
  const page = resolveSitePage(url);
  if (!page) response.writeHead(404).end("找不到這個頁面。");
  else if (page.restricted && !signedIn(request)) redirect(response, loginPage);
  else if (page.redirect) redirect(response, page.redirect);
  else if (page.view) await showHome(response, page.view);
  else await sendFile(response, page);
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
