import { test } from "node:test";
import assert from "node:assert/strict";
import { lintRedirects } from "../lib/redirects.js";

const rules = (text) => lintRedirects(text).map((x) => x.rule);
const only = (text) => { const r = lintRedirects(text); return r.length === 1 ? r[0] : r.length === 0 ? undefined : r; };

test("a valid _redirects file is clean", () => {
  const text = [
    "# comment",
    "/home /  301",
    "/proxied /content 200",
    "/old-blog/* /blog/:splat 301",
    "/articles/:id /posts/:id 302",
    "",
  ].join("\n");
  assert.deepEqual(lintRedirects(text), []);
});

test("every line needs a source and a destination", () => {
  assert.equal(only("/lonely").rule, "incomplete");
  assert.equal(only("/a /b /c 301").rule, "too-many-parts");
});

test("sources must be rooted paths, not full URLs", () => {
  assert.equal(only("https://example.com/x /y 301").rule, "domain-source");
  assert.equal(only("old /new 301").rule, "source-not-rooted");
});

test("status codes are limited to the supported set", () => {
  assert.equal(only("/a /b 301"), undefined);        // supported, no finding
  assert.equal(only("/a /b 308"), undefined);
  assert.equal(only("/a /b 404").rule, "status-404");
  assert.equal(only("/a /b 418").rule, "bad-status");
  assert.equal(only("/a /b wat").rule, "bad-status");
});

test("a 200 proxy only works for a path on the same site", () => {
  assert.equal(only("/a https://other.example/x 200").rule, "proxy-external");
  assert.deepEqual(lintRedirects("/a /local 200"), []);
});

test("one splat per source, referenced as :splat", () => {
  assert.equal(only("/a/*/*/b /c 301").rule, "multi-splat");
  assert.equal(only("/a /b/:splat 301").rule, "splat-without-source");
});

test("placeholders must be well formed and used once", () => {
  assert.ok(rules("/a/:1bad /b 301").includes("bad-placeholder"));
  assert.ok(rules("/a/:id /b/:id/:id 301").includes("placeholder-reused"));
  assert.ok(rules("/a/:id /b/:other 301").includes("unknown-placeholder"));
});

test("lines over 1,000 characters are rejected", () => {
  const long = "/a /" + "b".repeat(1000) + " 301";
  assert.ok(rules(long).includes("line-too-long"));
});

test("a duplicate source never runs", () => {
  const r = only("/a /b 301\n/a /c 302");
  assert.equal(r.rule, "duplicate-source");
  assert.match(r.message, /line 1/);
});

test("static redirects should come before dynamic ones", () => {
  const r = lintRedirects("/dyn/* /x/:splat 301\n/static /y 301");
  assert.ok(r.some((x) => x.rule === "static-after-dynamic"));
  // ...and the reverse order is fine
  assert.ok(!lintRedirects("/static /y 301\n/dyn/* /x/:splat 301").some((x) => x.rule === "static-after-dynamic"));
});

test("the dynamic-redirect cap is enforced", () => {
  const many = Array.from({ length: 101 }, (_, i) => `/p${i}/* /q/:splat 301`).join("\n");
  assert.ok(lintRedirects(many).some((x) => x.rule === "too-many-dynamic"));
});
