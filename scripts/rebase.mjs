// Rewrites a root-relative static build so it can be served from a sub-folder,
// e.g. https://<user>.github.io/lucky-pony-3d/ on GitHub Pages.
//
//   node scripts/rebase.mjs /lucky-pony-3d
//
// The build tool's own basePath option does not export the home page yet, so
// the site is built for "/" and its absolute asset URLs are prefixed here.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^\/[\w.-]+(\/[\w.-]+)*$/.test(base)) {
  console.error("Usage: node scripts/rebase.mjs /sub-folder");
  process.exit(1);
}

const root = "dist/client";
const textFile = /\.(html|js|mjs|css|json|rsc|txt|svg)$/;
// An absolute reference to one of the build's own top-level entries, right
// after a quote, an escaped quote, "(" or "=".
const reference =
  /(["'(=]|\\")\/(_next|audio|favicon\.svg|index\.rsc)(?=[/"'\\)?#])/g;

const preloadHelper = /function\((\w)\)\{return`\/`\+\1\}/g;

let files = 0,
  edits = 0;

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!textFile.test(entry.name)) continue;
    const before = await readFile(path, "utf8");
    let count = 0;
    const after = before
      .replace(reference, (_, lead, name) => {
        count++;
        return `${lead}${base}/${name}`;
      })
      // The bundler's chunk-preload helper joins "/" with a chunk path.
      .replace(preloadHelper, (_, arg) => {
        count++;
        return "function(" + arg + "){return`" + base + "/`+" + arg + "}";
      });
    if (count) {
      await writeFile(path, after);
      files++;
      edits += count;
    }
  }
}

await walk(root);
console.log(`rebased ${edits} URLs in ${files} files to ${base}/`);
