import assert from "node:assert/strict";
import { copyFile, readFile, writeFile } from "node:fs/promises";

const outputDir = "dist/client";
const read = (path) => readFile(`${outputDir}/${path}`, "utf8");

const notFoundHtml = await read("404/index.html");
assert.match(notFoundHtml, /<meta name="robots" content="noindex, nofollow"/);
assert.match(notFoundHtml, /Page not found\./);
await copyFile(`${outputDir}/404/index.html`, `${outputDir}/404.html`);

const homeHtml = await read("index.html");
assert.match(homeHtml, /<meta name="robots" content="index, follow"/);
const canonical = homeHtml.match(/<link rel="canonical" href="([^"]+)"/);
assert.ok(canonical, "Home page is missing a canonical link");
const siteUrl = canonical[1].replace(/\/+$/, "");

await writeFile(
	`${outputDir}/robots.txt`,
	`User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
);
await writeFile(
	`${outputDir}/sitemap.xml`,
	`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n\t<url>\n\t\t<loc>${siteUrl}/</loc>\n\t</url>\n</urlset>\n`,
);

console.log(`[seo] wrote 404.html, robots.txt and sitemap.xml for ${siteUrl}`);
