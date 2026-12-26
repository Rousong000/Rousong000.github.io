export const loginPage = "/index.html?folder=login";
export const directoryPage = "/index.html?folder=rousong";
export const sessionSeconds = 8 * 60 * 60;
export const attemptWindow = 60_000;
export const maxAttempts = 12;

export const insertSessionSQL = `
  INSERT INTO sessions (token_hash, username, expires_at)
  SELECT ?, username, ? FROM visitors WHERE username = ?
`;
export const checkSessionSQL = `
  SELECT 1 FROM sessions JOIN visitors USING (username)
  WHERE token_hash = ? AND expires_at > ?
`;

export function normalizeUsername(value) {
  const username = value?.trim().normalize("NFC") ?? "";
  return username.length <= 64 && !/[\p{Cc}\p{Cf}]/u.test(username) ? username : "";
}

export function renderHome(template, view, message = "") {
  return template
    .replace("</head>", '  <link rel="manifest" href="/app.webmanifest">\n</head>')
    .replace('<body data-view="home">', `<body data-view="${view}" data-visitor-server>`)
    .replace("<!-- login-status -->", message);
}

const html = "text/html; charset=utf-8";
const javascript = "text/javascript; charset=utf-8";
const pages = new Map([
  ["/style.css", { file: "style.css", type: "text/css; charset=utf-8" }],
  ["/theme.js", { file: "theme.js", type: javascript }],
  ["/brand.js", { file: "brand.js", type: javascript }],
  ["/menu.js", { file: "menu.js", type: javascript }],
  ["/app.webmanifest", { file: "app.webmanifest", type: "application/manifest+json; charset=utf-8" }],
  ["/images/app-192.png", { file: "images/app-192.png", type: "image/png" }],
  ["/images/app-512.png", { file: "images/app-512.png", type: "image/png" }],
  ["/images/about-photo.jpg", { file: "images/about-photo.jpg", type: "image/jpeg" }],
  ["/images/feedback-flowers.png", { file: "images/feedback-flowers.png", type: "image/png", restricted: true }],
  ["/feedback.html", { file: "feedback.html", type: html, restricted: true }],
  ["/playlists.html", { file: "playlists.html", type: html, restricted: true }],
  ["/posts/", { file: "posts/index.html", type: html, restricted: true }]
]);

export function resolveSitePage(url) {
  const path = url.pathname;
  if (path === "/" || path === "/index.html") {
    const folder = url.searchParams.get("folder");
    let view = "home";
    if (folder === "rousong") view = "directory";
    if (folder === "login" || folder === "passphrase") view = "login";
    return { file: "index.html", type: html, view, restricted: view === "directory" };
  }
  if (path === "/about.html") {
    return { file: "about.html", type: html, restricted: url.searchParams.get("menu") === "inside" };
  }
  if (path === "/posts") return { redirect: "/posts/", restricted: true };
  if (/^\/posts\/[a-zA-Z0-9_-]+\.html$/.test(path)) {
    return { file: path.slice(1), type: html, restricted: true };
  }
  return pages.get(path);
}
