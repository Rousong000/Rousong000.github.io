import { cp, mkdir, readdir, rm } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL(".cloudflare-assets/", root);
await rm(output, { recursive: true, force: true });
await mkdir(new URL("images/", output), { recursive: true });
await mkdir(new URL("posts/", output), { recursive: true });

const posts = await readdir(new URL("posts/", root), { withFileTypes: true });
const files = [
  "index.html", "about.html", "feedback.html", "playlists.html",
  "style.css", "theme.js", "brand.js", "menu.js", "app.webmanifest",
  "images/about-photo.jpg", "images/feedback-flowers.png", "images/app-192.png", "images/app-512.png",
  ...posts.filter(file => file.isFile() && /^[A-Za-z0-9_-]+\.html$/.test(file.name))
    .map(file => "posts/" + file.name)
];
for (const file of files) await cp(new URL(file, root), new URL(file, output));
