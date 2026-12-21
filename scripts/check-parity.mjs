#!/usr/bin/env node
// EN <-> KO parity check for the Mintlify docs.
//
// Checks, relative to the repo root (or the dir given as argv[2]):
//   1. Page files: every en/**/*.mdx has a ko/**/*.mdx twin at the same relative path, and vice versa.
//   2. docs.json nav: every page listed under the "en" language has a matching "ko" entry, and vice versa.
//   3. Nav <-> files: every nav entry resolves to an existing .mdx/.md file, and every page file is in the nav.
//   4. Routes and languages are unique; translated pages keep the same navigation positions.
//   5. Local document links resolve to pages, without requiring a network connection.
//   6. Check heading levels, explicit anchor IDs and literal image alternatives.
//   7. Compare explicit uppercase placeholders in translated fenced examples.
//
// Exits 1 and lists every mismatch if anything is out of sync; exits 0 otherwise.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep, posix } from "node:path";

const args = process.argv.slice(2);
const json = args.includes("--json");
const positional = args.filter((arg) => arg !== "--json");
const root = positional[0] ?? process.cwd();
const LANGS = ["en", "ko"];
const PAGE_EXT = /\.(mdx|md)$/;

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (PAGE_EXT.test(name)) out.push(p);
  }
  return out;
}

// "en/foo/bar.mdx" -> "foo/bar"
const problems = [];
const filePages = {};
const files = {};
for (const lang of LANGS) {
  const dir = join(root, lang);
  const routes = new Set();
  files[lang] = walk(dir);
  for (const file of files[lang]) {
    const route = relative(dir, file).split(sep).join("/").replace(PAGE_EXT, "");
    if (routes.has(route)) problems.push(`file: duplicate route ${lang}/${route} (.md and .mdx)`);
    routes.add(route);
  }
  filePages[lang] = routes;
}

// Collect page slugs from the docs.json navigation for each language.
function collectPages(node, lang, routes, position = "") {
  if (typeof node === "string") {
    const route = node.startsWith("/") ? node.slice(1) : node;
    if (!route.startsWith(`${lang}/`)) {
      problems.push(`nav: expected ${lang}/ prefix at ${lang}${position}, found ${node}`);
      return;
    }
    const slug = route.slice(lang.length + 1);
    if (routes.has(slug)) problems.push(`nav: duplicate route ${route}`);
    routes.set(slug, position);
  } else if (Array.isArray(node)) {
    node.forEach((item, i) => collectPages(item, lang, routes, `${position}[${i}]`));
  } else if (node && typeof node === "object") {
    for (const key of ["pages", "groups", "tabs", "anchors", "dropdowns", "versions", "menu"]) {
      if (node[key]) collectPages(node[key], lang, routes, `${position}.${key}`);
    }
  }
}

let docs;
try {
  docs = JSON.parse(readFileSync(join(root, "docs.json"), "utf8"));
} catch (error) {
  problems.push(`docs.json: cannot read or parse configuration: ${error.message}`);
}
const navLangs = Array.isArray(docs?.navigation?.languages) ? docs.navigation.languages : [];
if (navLangs.some((entry) => typeof entry?.language !== "string" || !entry.language.trim())) {
  problems.push("docs.json: invalid navigation language entry");
}
const navPages = {};
for (const lang of LANGS) {
  const entries = navLangs.filter((l) => l?.language === lang);
  if (entries.length !== 1) problems.push(`docs.json: expected one "${lang}" navigation entry, found ${entries.length}`);
  const routes = new Map();
  collectPages(entries[0], lang, routes);
  if (!routes.size) problems.push(`nav: no pages for ${lang}`);
  navPages[lang] = routes;
}

const diff = (a, b) => [...a.keys()].filter((x) => !b.has(x)).sort();

const [A, B] = LANGS;
for (const [slug, position] of navPages[A]) {
  const twin = navPages[B].get(slug);
  if (twin !== undefined && twin !== position) {
    problems.push(`nav: ${slug} is at ${A}${position} but ${B}${twin}`);
  }
}
for (const [x, y] of [[A, B], [B, A]]) {
  for (const p of diff(filePages[x], filePages[y])) problems.push(`file: ${x}/${p} exists but ${y}/${p} is missing`);
  for (const p of diff(navPages[x], navPages[y])) problems.push(`nav:  ${x}/${p} is in docs.json but ${y}/${p} is not`);
}
for (const lang of LANGS) {
  for (const p of diff(navPages[lang], filePages[lang])) problems.push(`nav->file: ${lang}/${p} is in docs.json but has no .mdx/.md file`);
  for (const p of diff(filePages[lang], navPages[lang])) problems.push(`file->nav: ${lang}/${p} exists but is not in docs.json navigation`);
}

// Ignore frontmatter, comments and fenced examples in structural checks.
function documentBody(source) {
  return source.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*\r?$/gm, "");
}

// Check literal Markdown links and quoted MDX hrefs, excluding examples in code
// fences, inline code, comments, and images. Fragments are not validated here.
for (const lang of LANGS) {
  for (const file of files[lang]) {
    const body = documentBody(readFileSync(file, "utf8"));
    const source = body.replace(/(`+)[^\n]*?\1/g, "code");
    const from = relative(root, file).split(sep).join("/");
    let level = 1; // The page title supplies the top-level heading.
    for (const match of source.matchAll(/^[ \t]{0,3}(#{1,6})[ \t]+.+$/gm)) {
      const next = match[1].length;
      if (next > level + 1) problems.push(`heading: ${from} skips from h${level} to h${next}`);
      level = next;
    }

    const ids = new Set();
    const anchors = [
      ...source.matchAll(/<[\w.:-]+\b[^>]*?\sid\s*=\s*["']([^"']+)["'][^>]*>/g),
      ...source.matchAll(/^[ \t]{0,3}#{1,6}[ \t]+[^\n]*\{#([^}\s]+)\}/gm),
    ];
    for (const match of anchors) {
      const id = match[1];
      if (ids.has(id)) problems.push(`anchor: ${from} duplicates id "${id}"`);
      ids.add(id);
    }

    const genericAlt = /^(?:image|img|photo|picture|screenshot|이미지|사진|스크린샷)[.! ]*$/i;
    for (const match of source.matchAll(/!\[([^\]\n]*)\]\([^)\n]*\)/g)) {
      // An empty Markdown alt explicitly marks a decorative image.
      if (genericAlt.test(match[1].trim())) problems.push(`image: ${from} has non-descriptive alt "${match[1]}"`);
    }
    for (const match of source.matchAll(/<img\b[^>]*>/gi)) {
      const tag = match[0];
      const alt = tag.match(/\salt\s*=\s*(?:"([^"]*)"|'([^']*)'|\{[^}]*\})/i);
      const decorative = /\s(?:aria-hidden\s*=\s*(?:["']true["']|\{true\})|role\s*=\s*["'](?:presentation|none)["'])/i.test(tag);
      if (!alt && !decorative) problems.push(`image: ${from} has an img without alt`);
      else if (alt && genericAlt.test((alt[1] ?? alt[2] ?? "").trim())) {
        problems.push(`image: ${from} has non-descriptive alt "${alt[1] ?? alt[2]}"`);
      }
    }
    const links = /(?<!!)\[[^\]\n]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)|\bhref\s*=\s*["']([^"']+)["']/g;
    for (const match of source.matchAll(links)) {
      const target = match[1] ?? match[2];
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(target)) continue;
      const path = target.split(/[?#]/, 1)[0];
      if (!path || (/\.[^/]+$/.test(path) && !PAGE_EXT.test(path))) continue;
      const route = posix.normalize(path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(from), path))
        .replace(PAGE_EXT, "").replace(/\/$/, "");
      const [targetLang, ...parts] = route.split("/");
      // Absolute non-locale paths may be assets or site routes outside these docs.
      if (!LANGS.includes(targetLang)) continue;
      const slug = parts.join("/");
      if (!filePages[targetLang].has(slug)) problems.push(`link: ${from} -> ${target} has no document`);
    }
  }
}

// Compare only explicitly delimited, uppercase placeholders in fenced examples;
// translated comments and prose need not be identical.
function placeholders(file) {
  const source = readFileSync(file, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const counts = new Map();
  for (const fence of source.matchAll(/^[ \t]*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*\r?$/gm)) {
    for (const match of fence[2].matchAll(/\$\{[A-Z_][A-Z0-9_]*\}|\{\{[A-Z_][A-Z0-9_]*\}\}/g)) {
      counts.set(match[0], (counts.get(match[0]) ?? 0) + 1);
    }
  }
  return counts;
}
const byRoute = Object.fromEntries(LANGS.map(lang => [lang, new Map(files[lang].map(file => [
  relative(join(root, lang), file).split(sep).join("/").replace(PAGE_EXT, ""), file,
]))]));
for (const [route, file] of byRoute.en) {
  const twin = byRoute.ko.get(route);
  if (!twin) continue;
  const en = placeholders(file);
  const ko = placeholders(twin);
  for (const token of new Set([...en.keys(), ...ko.keys()])) {
    if ((en.get(token) ?? 0) !== (ko.get(token) ?? 0)) {
      problems.push(`placeholder: ${route} ${token} occurs ${en.get(token) ?? 0} times in en and ${ko.get(token) ?? 0} times in ko`);
    }
  }
}

const counts = LANGS.map((l) => `${l}: ${filePages[l].size} files / ${navPages[l].size} nav`).join(", ");
if (json) {
  console.log(JSON.stringify({ schema_version: 1, status: problems.length ? "fail" : "pass", errors: problems.length }));
  process.exitCode = problems.length ? 1 : 0;
} else if (problems.length) {
  console.error(`parity: FAILED (${counts})`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exitCode = 1;
} else {
  console.log(`parity: OK (${counts})`);
}
