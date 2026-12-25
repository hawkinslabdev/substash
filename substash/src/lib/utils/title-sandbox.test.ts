// Run: npx tsx src/lib/utils/title-sandbox.test.ts
import assert from "node:assert/strict";
import {
  DEFAULT_TITLE_EXPR,
  evalTitleExpr,
  parseRichTitle,
} from "./media-title";
import { buildSandboxedFn } from "./title-sandbox";

const ctx = {
  title: "memes - It's a `trap` (by Ann)",
  date: "2026-01-02",
  rating: 80,
  studio: null,
  performers: ["Bob"],
  tags: ["a"],
  filename: "file",
  basename: "file.mp4",
  ext: "mp4",
  ...parseRichTitle("memes - It's a `trap` (by Ann)"),
};
const run = (expr: string) => evalTitleExpr(ctx, expr, buildSandboxedFn);

// Same answers as the in-browser preview
for (const expr of [
  DEFAULT_TITLE_EXPR,
  "clean || filename",
  "clean // note",
  "return { title: performers.concat(tags).join(), day: date }",
  "undefined",
  "syntax error (",
  "missing.prop",
])
  assert.deepEqual(run(expr), evalTitleExpr(ctx, expr), expr);

// No way out to the host
for (const name of ["process", "require", "fetch", "setTimeout"])
  assert.equal(run(`typeof ${name}`).title, "undefined");
for (const expr of [
  "performers.constructor.constructor('return process')().version",
  "this.constructor.constructor('return process')().version",
  "import('fs').catch((e) => { globalThis.p = e.constructor.constructor('return process')() }), globalThis.p.version",
])
  assert.equal(run(expr).title, ctx.clean, expr);

// An endless script costs one timeout, not one per item
const start = performance.now();
for (let i = 0; i < 20; i++)
  assert.equal(run("while (true) {}").title, ctx.clean);
assert.ok(performance.now() - start < 1000);
process.exit(0);
