import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
// Run after `npm run build`.
test("static export renders the game and host controls", async () => {
  const html = await readFile(
    new URL("../dist/client/index.html", import.meta.url),
    "utf8",
  );
  assert.match(html, /Lucky Pony 3D/);
  assert.match(html, /WHO RUNS/);
  assert.match(html, /Settings/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
});
