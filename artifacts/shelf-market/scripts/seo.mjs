// After a build: one HTML file per public page, with its own title, description and address, plus sitemap.xml.
// The app itself is the same on every page; only the head differs, so search engines and link previews see the right text.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist", "public");
const esbuild = createRequire(createRequire(import.meta.url).resolve("vite"))("esbuild");
const cache = path.join(root, "node_modules", ".cache", "inraf-seo.mjs");
await esbuild.build({ entryPoints: [path.join(root, "src/lib/seo.ts")], outfile: cache, bundle: true, platform: "node", format: "esm", alias: { "@": path.join(root, "src") }, logLevel: "warning" });
const { PAGES, SITE } = await import(pathToFileURL(cache).href);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const base = readFileSync(path.join(out, "index.html"), "utf8");
for (const p of PAGES) {
  const title = esc(`${p.title} · InRaf`), text = esc(p.description), url = `${SITE}${p.path}`;
  const html = base
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta (?:name|property)="(?:og:|twitter:)?title" content=")[^"]*/g, `$1${title}`)
    .replace(/(<meta (?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, `$1${text}`)
    // The home page is also the fallback for every other address, so it must not claim to be the canonical one.
    .replace("</head>", p.path === "/" ? "</head>" : `  <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n  </head>`);
  const dir = path.join(out, p.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.html"), html);
}
writeFileSync(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${SITE}${p.path}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`seo: ${PAGES.length} pages and sitemap.xml`);
