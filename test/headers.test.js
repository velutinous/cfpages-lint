import { test } from "node:test";
import assert from "node:assert/strict";
import { lintHeaders } from "../lib/headers.js";
import { lint } from "../lib/lint.js";

const rules = (text) => lintHeaders(text).map((x) => x.rule);
const only = (text) => { const r = lintHeaders(text); return r.length === 1 ? r[0] : r.length === 0 ? undefined : r; };

test("a valid _headers file is clean", () => {
  const text = [
    "# security headers",
    "/*",
    "  X-Frame-Options: DENY",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "",
    "/movies/:title",
    "  X-Movie: :title",
    "",
    "/old",
    "  ! X-Powered-By",
  ].join("\n");
  assert.deepEqual(lintHeaders(text), []);
});

test("a header line needs a path above it", () => {
  assert.equal(only("  X-Frame-Options: DENY").rule, "orphan-header");
});

test("header lines must be Name: value", () => {
  assert.equal(only("/*\n  just some text").rule, "not-a-header");
  assert.equal(only("/*\n  Bad Header: x").rule, "bad-header-name");
});

test("an empty value and an empty rule are flagged", () => {
  assert.ok(rules("/*\n  X-Thing:").includes("empty-value"));
  assert.ok(rules("/*\n/next\n  X-A: 1").includes("empty-rule"));
});

test("one splat per path, placeholders well formed", () => {
  assert.ok(rules("/*/*\n  X-A: 1").includes("multi-splat"));
  assert.ok(rules("/:9bad\n  X-A: 1").includes("bad-placeholder"));
});

test("absolute paths must be https and portless", () => {
  assert.ok(rules("http://example.com/*\n  X-A: 1").includes("insecure-url"));
  assert.ok(rules("https://example.com:8080/*\n  X-A: 1").includes("url-port"));
});

test("the detach syntax is ! Name with a space", () => {
  assert.ok(rules("/*\n  !X-Powered-By").includes("detach-syntax"));
  assert.deepEqual(lintHeaders("/*\n  ! X-Powered-By"), []);
});

test("repeating a header warns, and conflict-prone ones warn louder", () => {
  const dup = lintHeaders("/*\n  X-A: 1\n  X-A: 2");
  assert.equal(dup[0].rule, "repeated-header");
  assert.equal(dup[0].level, "info");
  const cc = lintHeaders("/*\n  Cache-Control: no-store\n  Cache-Control: max-age=60");
  assert.equal(cc[0].level, "warning", "Cache-Control joined with a comma is a real bug");
});

test("the 100-rule cap is enforced", () => {
  const many = Array.from({ length: 101 }, (_, i) => `/p${i}\n  X-A: 1`).join("\n");
  assert.ok(lintHeaders(many).some((x) => x.rule === "too-many-rules"));
});

test("lint() combines both files, tags each finding, and summarizes", () => {
  const { findings, summary } = lint({
    redirects: "/a /b 404",
    headers: "/*\n  X-Frame-Options: DENY",
  });
  assert.ok(findings.every((x) => x.file));
  assert.ok(findings.some((x) => x.file === "_redirects" && x.rule === "status-404"));
  assert.equal(summary.ok, false);
  assert.equal(summary.errors, 1);
  assert.equal(summary.verdict, "Will not work as written");

  const clean = lint({ redirects: "/a /b 301", headers: "/*\n  X-Frame-Options: DENY" });
  assert.deepEqual(clean.summary, { errors: 0, warnings: 0, info: 0, ok: true, verdict: "Looks good" });
});
