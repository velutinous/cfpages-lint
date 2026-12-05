/**
 * Lint a Cloudflare Pages `_headers` file.
 *
 * Rules are grounded in Cloudflare's own documentation
 * (developers.cloudflare.com/pages/configuration/headers), read Dec 2026:
 *   - a rule is an unindented path line, then indented `Name: value` lines
 *   - remove a header with `! Header-Name`
 *   - one splat (*) per path; placeholders :name start with a letter
 *   - absolute URLs must begin with https and cannot name a port
 *   - limits: 100 rules, 2,000 characters per line
 *   - setting the same header twice joins the values with a comma
 *
 * Each finding is { level: "error" | "warning" | "info", rule, line, message }.
 */

const MAX_LINE = 2000;
const MAX_RULES = 100;
// A valid HTTP header field-name token (RFC 7230).
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// Joining these across rules produces conflicting directives, so a repeat is almost always a bug.
const JOIN_UNSAFE = new Set(["cache-control", "content-security-policy", "content-type", "location"]);

const f = (level, rule, line, message) => ({ level, rule, line, message });
const splats = (s) => (s.match(/\*/g) || []).length;
// The path, with any leading scheme://host[:port] removed, so a `://` or a port is not mistaken for a placeholder.
const pathOf = (s) => s.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
const malformedPlaceholder = (s) => /:(?![A-Za-z])/.test(pathOf(s));

export function lintHeaders(text) {
  const out = [];
  const lines = String(text).split(/\r?\n/);
  let ruleCount = 0;
  let open = null; // { line, headers: Map<lowerName, firstLine> }

  const closeBlock = () => {
    if (open && !open.hasContent) out.push(f("warning", "empty-rule", open.line, "This path sets no headers."));
    open = null;
  };

  lines.forEach((raw, i) => {
    const n = i + 1;
    if (raw.trim() === "" || raw.trim().startsWith("#")) return;
    if (raw.length > MAX_LINE) out.push(f("error", "line-too-long", n, `This line is ${raw.length} characters. Cloudflare allows at most ${MAX_LINE}.`));

    const indented = /^\s/.test(raw);
    if (!indented) {
      // A new path/rule block.
      closeBlock();
      ruleCount++;
      const path = raw.trim();
      open = { line: n, headers: new Map(), hasContent: false };
      if (splats(path) > 1) out.push(f("error", "multi-splat", n, "Only one splat (`*`) is allowed per path."));
      if (malformedPlaceholder(path)) out.push(f("error", "bad-placeholder", n, "A placeholder is `:name` and must start with a letter."));
      if (/^https?:\/\//i.test(path)) {
        if (/^http:\/\//i.test(path)) out.push(f("warning", "insecure-url", n, "An absolute path must begin with `https`."));
        const host = path.replace(/^https?:\/\//i, "").split("/")[0];
        if (/:\d+$/.test(host)) out.push(f("warning", "url-port", n, "A port is not supported in a `_headers` path; Cloudflare ignores it."));
      }
      return;
    }

    // An indented header line.
    const body = raw.trim();
    if (!open) {
      out.push(f("error", "orphan-header", n, "This header line has no path above it. Start the rule with an unindented path, such as `/*`."));
      return;
    }
    open.hasContent = true;
    if (body.startsWith("!")) {
      const name = body.slice(1).trim();
      if (!body.startsWith("! ")) out.push(f("warning", "detach-syntax", n, "To remove a header, write `! Header-Name` with a space after the `!`."));
      if (!name) out.push(f("error", "detach-noname", n, "`!` needs a header name to remove."));
      else if (!TOKEN.test(name)) out.push(f("error", "bad-header-name", n, `\`${name}\` is not a valid header name.`));
      return;
    }
    const colon = body.indexOf(":");
    if (colon === -1) {
      out.push(f("error", "not-a-header", n, "A header line must be `Name: value`."));
      return;
    }
    const name = body.slice(0, colon).trim();
    const value = body.slice(colon + 1).trim();
    if (!TOKEN.test(name)) {
      out.push(f("error", "bad-header-name", n, `\`${name}\` is not a valid header name. Header names cannot contain spaces.`));
      return;
    }
    if (value === "") out.push(f("warning", "empty-value", n, `\`${name}\` has no value.`));
    const lower = name.toLowerCase();
    if (open.headers.has(lower)) {
      const level = JOIN_UNSAFE.has(lower) ? "warning" : "info";
      out.push(f(level, "repeated-header", n, `\`${name}\` is already set on line ${open.headers.get(lower)} in this rule. Cloudflare joins the two values with a comma${JOIN_UNSAFE.has(lower) ? ", which makes this header conflict with itself" : ""}.`));
    } else {
      open.headers.set(lower, n);
    }
  });
  closeBlock();

  if (ruleCount > MAX_RULES) out.push(f("error", "too-many-rules", 0, `${ruleCount} rules. Cloudflare keeps at most ${MAX_RULES}; the rest are dropped.`));
  return out;
}
