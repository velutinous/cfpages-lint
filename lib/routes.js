/**
 * Lint a Cloudflare Pages `_routes.json` file — it decides which paths invoke
 * Pages Functions (and which skip them, to avoid invocation charges).
 *
 * Rules are grounded in Cloudflare's own documentation
 * (developers.cloudflare.com/pages/functions/routing), read Dec 2026:
 *   - JSON object with `version`, `include`, `exclude`
 *   - `version` must be the number 1
 *   - `include` is required and needs at least one rule; `exclude` takes priority
 *   - at most 100 rules across include and exclude; each rule at most 100 characters
 *   - a wildcard matches any number of segments; the documented form is a single trailing `*`
 *
 * Each finding is { level: "error" | "warning" | "info", rule, line, message }.
 */

const f = (level, rule, line, message) => ({ level, rule, line, message });
const MAX_RULES = 100;
const MAX_RULE_LEN = 100;
const KNOWN = ["version", "include", "exclude"];

export function lintRoutes(text) {
  const out = [];
  const raw = String(text);
  const lineOf = (needle) => {
    if (!needle) return 0;
    const idx = raw.indexOf(needle);
    return idx === -1 ? 0 : raw.slice(0, idx).split(/\r?\n/).length;
  };

  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return [f("error", "invalid-json", 0, `This is not valid JSON: ${e.message}`)];
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return [f("error", "not-object", 0, "The file must be a JSON object with `version`, `include` and `exclude`.")];
  }

  if (!("version" in data)) out.push(f("error", "no-version", 0, "`version` is required and must be the number 1."));
  else if (data.version !== 1) out.push(f("error", "bad-version", lineOf('"version"'), "`version` must be the number 1."));

  for (const k of Object.keys(data)) {
    if (!KNOWN.includes(k)) out.push(f("warning", "unknown-key", lineOf(`"${k}"`), `\`${k}\` is not a recognised key. Cloudflare reads only version, include and exclude.`));
  }

  const checkRules = (arr, where) => {
    if (!Array.isArray(arr)) return;
    const seen = new Set();
    for (const rule of arr) {
      if (typeof rule !== "string") {
        out.push(f("error", "rule-not-string", 0, `Every ${where} rule must be a string.`));
        continue;
      }
      const ln = lineOf(`"${rule}"`);
      if (rule.length > MAX_RULE_LEN) out.push(f("error", "rule-too-long", ln, `A route rule may be at most ${MAX_RULE_LEN} characters (\`${rule.slice(0, 20)}…\` is ${rule.length}).`));
      if (!rule.startsWith("/")) out.push(f("warning", "rule-not-rooted", ln, `\`${rule}\` should start with \`/\`.`));
      const stars = (rule.match(/\*/g) || []).length;
      if (stars > 1) out.push(f("warning", "multi-wildcard", ln, `\`${rule}\` has more than one \`*\`. Cloudflare's examples use a single trailing \`*\`.`));
      else if (stars === 1 && !rule.endsWith("*")) out.push(f("warning", "wildcard-not-trailing", ln, `In \`${rule}\` the \`*\` is not at the end. Cloudflare's examples put \`*\` last, as in \`/users/*\`.`));
      if (seen.has(rule)) out.push(f("warning", "duplicate-rule", ln, `\`${rule}\` is listed twice in ${where}.`));
      else seen.add(rule);
    }
  };

  if (!("include" in data)) out.push(f("error", "no-include", 0, "`include` is required. At least one include rule is needed, such as `/*`."));
  else if (!Array.isArray(data.include)) out.push(f("error", "include-not-array", lineOf('"include"'), "`include` must be an array of route patterns."));
  else if (data.include.length === 0) out.push(f("error", "empty-include", lineOf('"include"'), "`include` has no rules. At least one is required, such as `/*`."));
  else checkRules(data.include, "include");

  if ("exclude" in data) {
    if (!Array.isArray(data.exclude)) out.push(f("error", "exclude-not-array", lineOf('"exclude"'), "`exclude` must be an array of route patterns."));
    else checkRules(data.exclude, "exclude");
  }

  const total = (Array.isArray(data.include) ? data.include.length : 0) + (Array.isArray(data.exclude) ? data.exclude.length : 0);
  if (total > MAX_RULES) out.push(f("error", "too-many-rules", 0, `${total} rules across include and exclude. Cloudflare allows at most ${MAX_RULES}.`));

  return out;
}
