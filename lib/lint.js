/**
 * Lint a Cloudflare Pages project's `_redirects` and/or `_headers` files.
 *
 *   lint({ redirects: "<text>", headers: "<text>" })
 *
 * Returns { findings, summary }. Each finding carries the file it came from.
 * summary.ok is true when there are no errors.
 */
import { lintRedirects } from "./redirects.js";
import { lintHeaders } from "./headers.js";

const ORDER = { error: 0, warning: 1, info: 2 };

export function lint({ redirects, headers } = {}) {
  const findings = [];
  if (redirects != null) for (const x of lintRedirects(redirects)) findings.push({ file: "_redirects", ...x });
  if (headers != null) for (const x of lintHeaders(headers)) findings.push({ file: "_headers", ...x });
  findings.sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.file.localeCompare(b.file) || a.line - b.line);
  return { findings, summary: summarize(findings) };
}

export function summarize(findings) {
  const count = (level) => findings.filter((x) => x.level === level).length;
  const errors = count("error");
  const warnings = count("warning");
  const info = count("info");
  return { errors, warnings, info, ok: errors === 0, verdict: errors ? "Will not work as written" : warnings ? "Works, with likely mistakes" : "Looks good" };
}

export { lintRedirects, lintHeaders };
