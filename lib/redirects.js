/**
 * Lint a Cloudflare Pages `_redirects` file.
 *
 * Rules are grounded in Cloudflare's own documentation
 * (developers.cloudflare.com/pages/configuration/redirects), read Dec 2026:
 *   - one redirect per line: `source destination [status]`
 *   - status defaults to 302; supported: 301, 302, 303, 307, 308 (200 proxies/rewrites)
 *   - one splat (*) per source; placeholders :name start with a letter
 *   - a placeholder may be referenced once in the destination
 *   - limits: 2,000 static, 100 dynamic, 2,100 total; 1,000 chars per line
 *   - if two rules share a source, the top-most wins; static should precede dynamic
 *
 * Each finding is { level: "error" | "warning" | "info", rule, line, message }.
 * "error" means Cloudflare will reject or silently ignore the line; "warning"
 * means it is probably not what you meant.
 */

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);
const MAX_LINE = 1000;
const MAX_STATIC = 2000;
const MAX_DYNAMIC = 100;

const f = (level, rule, line, message) => ({ level, rule, line, message });
const splats = (s) => (s.match(/\*/g) || []).length;
// The path, with any leading scheme://host[:port] removed, so a `://` or a port is not mistaken for a placeholder.
const pathOf = (s) => s.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
const placeholders = (s) => [...pathOf(s).matchAll(/:([A-Za-z]\w*)/g)].map((m) => m[1]).filter((n) => n !== "splat");
const malformedPlaceholder = (s) => /:(?![A-Za-z])/.test(pathOf(s));
const isDynamic = (source) => source.includes("*") || placeholders(source).length > 0;

export function lintRedirects(text) {
  const out = [];
  const seen = new Map(); // source -> first line number
  let firstDynamicLine = 0;
  let orderWarned = false;
  let staticCount = 0;
  let dynamicCount = 0;

  const lines = String(text).split(/\r?\n/);
  lines.forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;

    if (raw.length > MAX_LINE) out.push(f("error", "line-too-long", n, `This line is ${raw.length} characters. Cloudflare allows at most ${MAX_LINE} per redirect.`));

    const parts = line.split(/\s+/);
    if (parts.length < 2) {
      out.push(f("error", "incomplete", n, "A redirect needs a source and a destination, such as `/old /new 301`. Cloudflare ignores this line."));
      return;
    }
    if (parts.length > 3) {
      out.push(f("error", "too-many-parts", n, "A redirect is `source destination [status]`. Extra words (an unquoted space in a path?) make Cloudflare ignore the line."));
      return;
    }
    const [source, destination, statusRaw] = parts;

    // Source
    if (/^https?:\/\//i.test(source)) {
      out.push(f("error", "domain-source", n, "The source is a full URL. Cloudflare Pages matches on the path only; start the source with `/`. Domain-level redirects are not supported here."));
    } else if (!source.startsWith("/")) {
      out.push(f("error", "source-not-rooted", n, `The source \`${source}\` must start with \`/\`.`));
    }
    if (splats(source) > 1) out.push(f("error", "multi-splat", n, "Only one splat (`*`) is allowed per source."));
    if (malformedPlaceholder(source) || malformedPlaceholder(destination)) out.push(f("error", "bad-placeholder", n, "A placeholder is `:name` and must start with a letter."));

    // Status
    if (statusRaw !== undefined) {
      if (!/^\d+$/.test(statusRaw)) {
        out.push(f("error", "bad-status", n, `\`${statusRaw}\` is not a status code.`));
      } else {
        const status = Number(statusRaw);
        if (status === 200) {
          if (/^https?:\/\//i.test(destination)) out.push(f("warning", "proxy-external", n, "A 200 (proxy) only works for a relative path on your own site, not an external URL."));
        } else if (status === 404) {
          out.push(f("error", "status-404", n, "A 404 rewrite is not supported in `_redirects`. Use a custom 404.html, or a Pages Function."));
        } else if (!REDIRECT_STATUS.has(status)) {
          out.push(f("error", "bad-status", n, `Status ${status} is not supported. Use 301, 302, 303, 307 or 308 (or 200 to proxy).`));
        }
      }
    }

    // Destination placeholders
    const srcPlaceholders = new Set(placeholders(source));
    const destPlaceholders = placeholders(destination);
    const counts = {};
    for (const name of destPlaceholders) counts[name] = (counts[name] || 0) + 1;
    for (const [name, c] of Object.entries(counts)) {
      if (!srcPlaceholders.has(name)) out.push(f("warning", "unknown-placeholder", n, `The destination uses \`:${name}\`, but the source does not capture it.`));
      else if (c > 1) out.push(f("error", "placeholder-reused", n, `\`:${name}\` is referenced ${c} times in the destination. Each placeholder may be used only once.`));
    }
    if (/:splat\b/.test(destination) && !source.includes("*")) out.push(f("warning", "splat-without-source", n, "The destination uses `:splat`, but the source has no `*`."));

    // Counting, ordering, duplicates
    const dyn = isDynamic(source);
    if (dyn) {
      dynamicCount++;
      if (!firstDynamicLine) firstDynamicLine = n;
    } else {
      staticCount++;
      if (firstDynamicLine && !orderWarned) {
        out.push(f("info", "static-after-dynamic", n, "Static redirects should come before dynamic (splat/placeholder) ones, so they match first."));
        orderWarned = true;
      }
    }
    if (seen.has(source)) out.push(f("warning", "duplicate-source", n, `The source \`${source}\` is already redirected on line ${seen.get(source)}. The first match wins, so this line never runs.`));
    else seen.set(source, n);
  });

  if (staticCount > MAX_STATIC) out.push(f("error", "too-many-static", 0, `${staticCount} static redirects. Cloudflare keeps at most ${MAX_STATIC}; the rest are dropped. Consider Bulk Redirects.`));
  if (dynamicCount > MAX_DYNAMIC) out.push(f("error", "too-many-dynamic", 0, `${dynamicCount} dynamic redirects. Cloudflare keeps at most ${MAX_DYNAMIC}; the rest are dropped.`));
  return out;
}
