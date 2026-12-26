import {
  attemptWindow, checkSessionSQL, directoryPage, insertSessionSQL, loginPage,
  maxAttempts, normalizeUsername, renderHome, resolveSitePage, sessionSeconds
} from "../site-routing.mjs";

function respond(body, status, headers = {}) {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}

function redirect(location, headers) {
  return respond(null, 303, { Location: location, ...headers });
}

async function hash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function signedIn(request, db, cookieName) {
  const cookie = request.headers.get("Cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  return !!await db.prepare(checkSessionSQL).bind(await hash(token), Date.now()).first();
}

async function showHome(url, env, view, { status = 200, message = "", head = false, headers } = {}) {
  const asset = await env.ASSETS.fetch(new URL("/index.html", url));
  if (!asset.ok) return respond(null, 500);
  const html = renderHome(await asset.text(), view, message);
  return respond(head ? null : html, status, { "Content-Type": "text/html; charset=utf-8", ...headers });
}

async function readUsername(request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return normalizeUsername(new URLSearchParams(text + decoder.decode()).get("username"));
}

async function login(request, env, url, cookieName) {
  if (request.headers.get("Origin") !== url.origin) return respond(null, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return respond(null, 415);
  }

  const address = await hash(request.headers.get("CF-Connecting-IP") || "local");
  const bucket = Math.floor(Date.now() / attemptWindow);
  const attempt = await env.DB.prepare(`
    INSERT INTO login_attempts (address, bucket, attempts) VALUES (?, ?, 1)
    ON CONFLICT(address) DO UPDATE SET
      attempts = CASE WHEN login_attempts.bucket = excluded.bucket THEN attempts + 1 ELSE 1 END,
      bucket = excluded.bucket
    RETURNING attempts
  `).bind(address, bucket).first("attempts");
  if (attempt > maxAttempts) {
    return showHome(url, env, "login", {
      status: 429,
      message: "請稍等一下再試。",
      headers: { "Retry-After": String(attemptWindow / 1000) }
    });
  }

  const username = await readUsername(request);
  if (username === null) return respond(null, 413);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const session = username && await env.DB.prepare(insertSessionSQL)
    .bind(await hash(token), Date.now() + sessionSeconds * 1000, username).run();
  if (!session || !session.meta.changes) {
    return showHome(url, env, "login", { status: 403, message: "查無此人" });
  }

  let cookie = `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionSeconds}`;
  if (url.protocol === "https:") cookie += "; Secure";
  return redirect(directoryPage, { "Set-Cookie": cookie });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const cookieName = url.protocol === "https:" ? "__Host-rousong-session" : "rousong-session";
      if (url.pathname === "/login" && request.method === "POST") return await login(request, env, url, cookieName);
      const head = request.method === "HEAD";
      if (!head && request.method !== "GET") return respond(null, 405);

      const page = resolveSitePage(url);
      if (!page) return respond(null, 404);
      if (page.restricted && !await signedIn(request, env.DB, cookieName)) return redirect(loginPage);
      if (page.redirect) return redirect(page.redirect);
      if (page.view) return await showHome(url, env, page.view, { head });

      const response = await env.ASSETS.fetch(new Request(new URL("/" + page.file, url), { method: request.method }));
      return respond(response.body, response.status, { "Content-Type": page.type });
    } catch (error) {
      console.error("Request failed", error);
      return respond("目前無法處理，請稍後再試。", 500);
    }
  },

  async scheduled(_controller, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
      env.DB.prepare("DELETE FROM login_attempts WHERE bucket < ?").bind(Math.floor(now / attemptWindow))
    ]);
  }
};
