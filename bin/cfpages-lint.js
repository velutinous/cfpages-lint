#!/usr/bin/env node
// cfpages-lint — check a Cloudflare Pages `_redirects` and `_headers` for mistakes.
//
//   cfpages-lint [dir]                 Lint _redirects, _headers and _routes.json in <dir> (default: .)
//   cfpages-lint --redirects <file>    Lint one file as a _redirects
//   cfpages-lint --headers <file>      Lint one file as a _headers
//   cfpages-lint --routes <file>       Lint one file as a _routes.json
//   cfpages-lint --json                Print findings as JSON
//
// Exit code is 1 if there is any error, else 0. Warnings and info do not fail.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { lint } from "../lib/lint.js";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const val = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

if (has("-h") || has("--help")) {
  console.log(`cfpages-lint — check a Cloudflare Pages _redirects and _headers for mistakes.

  cfpages-lint [dir]                 Lint _redirects, _headers and _routes.json in <dir> (default: .)
  cfpages-lint --redirects <file>    Lint one file as a _redirects
  cfpages-lint --headers <file>      Lint one file as a _headers
  cfpages-lint --routes <file>       Lint one file as a _routes.json
  cfpages-lint --json                Print findings as JSON

Exit code is 1 if there is any error.`);
  process.exit(0);
}

const read = async (path) => {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
};

const redirectsPath = val("--redirects");
const headersPath = val("--headers");
const routesPath = val("--routes");
let input;

if (redirectsPath || headersPath || routesPath) {
  input = {
    redirects: redirectsPath ? await read(redirectsPath) : undefined,
    headers: headersPath ? await read(headersPath) : undefined,
    routes: routesPath ? await read(routesPath) : undefined,
  };
} else {
  const dir = args.find((a) => !a.startsWith("-")) || ".";
  input = { redirects: await read(join(dir, "_redirects")), headers: await read(join(dir, "_headers")), routes: await read(join(dir, "_routes.json")) };
  if (input.redirects === undefined && input.headers === undefined && input.routes === undefined) {
    console.error(`No _redirects, _headers or _routes.json found in ${dir}.`);
    process.exit(2);
  }
}

const { findings, summary } = lint(input);

if (has("--json")) {
  console.log(JSON.stringify({ findings, summary }, null, 2));
  process.exit(summary.ok ? 0 : 1);
}

const paint = (code, s) => (process.env.NO_COLOR ? s : `\u001b[${code}m${s}\u001b[0m`);
const STYLE = { error: (s) => paint("1;31", s), warning: (s) => paint("33", s), info: (s) => paint("2", s) };

if (!findings.length) {
  console.log(paint("1;32", "✓ No problems found."));
} else {
  for (const x of findings) {
    const loc = x.line ? `${x.file}:${x.line}` : x.file;
    console.log(`  ${STYLE[x.level](x.level.toUpperCase().padEnd(7))} ${loc.padEnd(16)} ${x.message}  ${paint("2", `[${x.rule}]`)}`);
  }
  console.log(`\n  ${summary.errors} error${summary.errors === 1 ? "" : "s"}, ${summary.warnings} warning${summary.warnings === 1 ? "" : "s"}, ${summary.info} info — ${summary.verdict}.`);
}

process.exit(summary.ok ? 0 : 1);
