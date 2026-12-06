import { test } from "node:test";
import assert from "node:assert/strict";
import { lintRoutes } from "../lib/routes.js";
import { lint } from "../lib/lint.js";

const rules = (text) => lintRoutes(text).map((x) => x.rule);
const only = (text) => { const r = lintRoutes(text); return r.length === 1 ? r[0] : r.length === 0 ? undefined : r; };

test("a valid _routes.json is clean", () => {
  assert.deepEqual(lintRoutes('{ "version": 1, "include": ["/*"], "exclude": ["/build/*", "/static/*"] }'), []);
  assert.deepEqual(lintRoutes('{"version":1,"include":["/api/*"]}'), []);
});

test("it must be valid JSON describing an object", () => {
  assert.equal(only("{not json").rule, "invalid-json");
  assert.equal(only("[1,2,3]").rule, "not-object");
});

test("version must be the number 1", () => {
  assert.equal(only('{"include":["/*"]}').rule, "no-version");
  assert.equal(only('{"version":2,"include":["/*"]}').rule, "bad-version");
  assert.equal(only('{"version":"1","include":["/*"]}').rule, "bad-version");
});

test("include is required and must have at least one rule", () => {
  assert.ok(rules('{"version":1}').includes("no-include"));
  assert.ok(rules('{"version":1,"include":"/*"}').includes("include-not-array"));
  assert.ok(rules('{"version":1,"include":[]}').includes("empty-include"));
});

test("exclude, when present, must be an array", () => {
  assert.ok(rules('{"version":1,"include":["/*"],"exclude":"/x"}').includes("exclude-not-array"));
});

test("rules must be strings, rooted, and within 100 characters", () => {
  assert.ok(rules('{"version":1,"include":[123]}').includes("rule-not-string"));
  assert.ok(rules('{"version":1,"include":["api/*"]}').includes("rule-not-rooted"));
  const long = "/" + "a".repeat(100);
  assert.ok(rules(`{"version":1,"include":["${long}"]}`).includes("rule-too-long"));
});

test("wildcards: one, trailing", () => {
  assert.ok(rules('{"version":1,"include":["/a/*/b/*"]}').includes("multi-wildcard"));
  assert.ok(rules('{"version":1,"include":["/a/*/b"]}').includes("wildcard-not-trailing"));
  assert.deepEqual(lintRoutes('{"version":1,"include":["/users/*"]}'), []);
});

test("unknown keys and duplicate rules are flagged", () => {
  assert.ok(rules('{"version":1,"include":["/*"],"excludes":["/x"]}').includes("unknown-key"));
  assert.ok(rules('{"version":1,"include":["/a/*","/a/*"]}').includes("duplicate-rule"));
});

test("the combined 100-rule cap is enforced", () => {
  const inc = Array.from({ length: 80 }, (_, i) => `"/a${i}/*"`).join(",");
  const exc = Array.from({ length: 30 }, (_, i) => `"/b${i}/*"`).join(",");
  assert.ok(rules(`{"version":1,"include":[${inc}],"exclude":[${exc}]}`).includes("too-many-rules"));
});

test("findings carry a line number from the source", () => {
  const text = '{\n  "version": 2,\n  "include": ["/*"]\n}';
  const bad = lintRoutes(text).find((x) => x.rule === "bad-version");
  assert.equal(bad.line, 2);
});

test("lint() includes _routes.json findings", () => {
  const { findings, summary } = lint({ routes: '{"version":2,"include":["/*"]}' });
  assert.ok(findings.some((x) => x.file === "_routes.json" && x.rule === "bad-version"));
  assert.equal(summary.ok, false);
});
