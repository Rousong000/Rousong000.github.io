import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const address = process.argv[2] ?? "";
const backend = URL.canParse(address) ? new URL(address) : null;
if (backend?.protocol !== "https:" || backend.hostname.endsWith(".github.io")) {
  throw new Error("請提供已運行登入服務的 HTTPS 網址。");
}

const root = new URL("../", import.meta.url);
const output = new URL(".github-pages/", root);
await rm(output, { recursive: true, force: true });
await mkdir(new URL("images/", output), { recursive: true });
for (const file of ["about.html", "style.css", "theme.js", "brand.js", "menu.js", "images/about-photo.jpg"]) {
  await cp(new URL(file, root), new URL(file, output));
}
const home = await readFile(new URL("index.html", root), "utf8");
await writeFile(new URL("index.html", output), home.replace(
  '<meta name="visitor-origin" content="">',
  `<meta name="visitor-origin" content="${backend.origin}">`
));
