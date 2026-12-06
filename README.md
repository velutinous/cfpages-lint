<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:7F5AF0,100:2CB67D&height=170&section=header&text=cfpages-lint&fontSize=46&fontColor=ffffff&fontAlignY=38" alt="cfpages-lint" width="100%" />
</p>

<p align="center">
  <b>Catch mistakes in your Cloudflare Pages <code>_redirects</code>, <code>_headers</code> and <code>_routes.json</code> before you deploy.</b><br>
  Cloudflare drops a malformed rule silently at build time — this tells you which line, and why. Zero dependencies.
</p>

<p align="center">
  <a href="https://velutinous.github.io/cfpages-lint/demo/"><b>Try the live demo →</b></a> — paste your config and see the problems live.
</p>

<p align="center">
  <a href="https://github.com/velutinous/cfpages-lint/actions/workflows/test.yml"><img src="https://github.com/velutinous/cfpages-lint/actions/workflows/test.yml/badge.svg" alt="Tests" /></a>
  <img src="https://img.shields.io/badge/dependencies-0-2CB67D" alt="Zero dependencies" />
  <img src="https://img.shields.io/badge/license-MIT-7F5AF0" alt="MIT license" />
</p>

---

## Why

Cloudflare Pages configures a site through three plain-text files: [`_redirects`](https://developers.cloudflare.com/pages/configuration/redirects/), [`_headers`](https://developers.cloudflare.com/pages/configuration/headers/), and [`_routes.json`](https://developers.cloudflare.com/pages/functions/routing/) (which decides what invokes Functions). They have exact rules — a limited set of status codes, one splat per line, a cap on how many rules it will read — and when a line breaks one, Cloudflare doesn't error. It just skips it. The redirect you needed quietly never happens.

`cfpages-lint` reads those files the way Cloudflare does and tells you what will be dropped or misread, with the line number and a plain-language fix, so you find out at your desk instead of in production.

## Install

```sh
npm install -g cfpages-lint   # or: npx cfpages-lint
```

Node ≥ 20. No dependencies.

## Use it

```sh
cfpages-lint ./dist            # lint _redirects, _headers and _routes.json in a build folder
cfpages-lint --redirects _redirects
cfpages-lint --headers _headers
cfpages-lint --routes _routes.json
cfpages-lint ./dist --json     # machine-readable
```

```
  ERROR   _redirects:7     A 404 rewrite is not supported in _redirects. Use a custom 404.html, or a Pages Function.  [status-404]
  WARNING _headers:5       Cache-Control is already set on line 4 in this rule. Cloudflare joins the two values with a comma…  [repeated-header]
  INFO    _redirects:3     Static redirects should come before dynamic (splat/placeholder) ones, so they match first.  [static-after-dynamic]

  1 error, 1 warning, 1 info — Will not work as written.
```

It exits `1` if there is any **error**, so it fits a pre-deploy check. Warnings and info do not fail the build.

## In CI (GitHub Action)

```yaml
- uses: velutinous/cfpages-lint@v1
  with:
    path: dist          # folder with _redirects / _headers (default ".")
    fail-on: error      # error (default) | warning | never
```

## As a library

```js
import { lint } from "cfpages-lint";

const { findings, summary } = lint({
  redirects: "/old/* /new/:splat 301",
  headers: "/*\n  X-Frame-Options: DENY",
});
// summary.ok === true when there are no errors
```

## What it checks

Grounded in Cloudflare's own documentation (read December 2026).

**`_redirects`**
- Lines that are not `source destination [status]` (Cloudflare ignores them)
- Status codes outside `301 302 303 307 308` (and `200` to proxy); `404` is called out specially
- Sources that are full URLs instead of rooted paths
- More than one splat (`*`) per source, and malformed `:placeholder` names
- A placeholder referenced more than once, or a destination placeholder the source never captures
- A 200 proxy pointing at an external URL
- Duplicate sources (only the first is ever reached)
- Static redirects listed after dynamic ones
- Lines over 1,000 characters; more than 2,000 static or 100 dynamic redirects

**`_headers`**
- Header lines with no path above them, and lines that are not `Name: value`
- Invalid header names, empty values, and rules that set no headers
- The same header set twice in one rule (Cloudflare comma-joins them — a real bug for `Cache-Control` and `Content-Security-Policy`)
- `! Header` detach written without the required space
- More than one splat per path, malformed placeholders, non-`https` or port-bearing absolute URLs
- Lines over 2,000 characters; more than 100 rules

**`_routes.json`**
- Invalid JSON, or a top level that is not an object
- A `version` that is missing or not the number `1`
- A missing, non-array, or empty `include` (at least one rule is required)
- An `exclude` that is not an array; rules that are not strings
- Rules over 100 characters, rules that do not start with `/`, more than one wildcard, or a wildcard that is not trailing
- Unrecognised top-level keys, duplicate rules, and more than 100 rules across `include` and `exclude`

## What it is not

- It does **not** fetch your live site or test that a redirect actually fires — it reads the files statically. Pair it with a real HTTP check for that.
- It checks the shape of `_routes.json`, not your Functions themselves — it can't tell whether a route *should* invoke a Function, only that the file is valid.
- It does not cover Bulk Redirects or the Dashboard's redirect rules, which follow different rules.

## Develop

```sh
node --test      # zero dependencies
```

## License

MIT
