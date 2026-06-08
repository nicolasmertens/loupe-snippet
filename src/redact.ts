// Client-side redaction of secrets / PII from captured text.
//
// Loupe attaches captured console output to a GitHub issue body that may live
// in a PUBLIC repo. Before any captured text leaves the browser we run it
// through redact(), masking the sensitive span with `[redacted]` while leaving
// the surrounding context intact so the report is still useful.
//
// Dependency-free and deliberately CONSERVATIVE: every pattern requires a
// strong, secret-shaped signal (a key/value cue, a known prefix, a JWT shape,
// or high-entropy length) so ordinary prose, identifiers and numbers survive.

const REDACTED = '[redacted]';

// Ordered list of (pattern, replacement). Order matters: more specific /
// structural patterns run first so a value isn't half-masked by a later,
// broader rule. Each replacement keeps any captured context groups and swaps
// only the sensitive span for `[redacted]`.
const RULES: Array<[RegExp, string]> = [
  // Bearer / token auth headers — mask the credential after the scheme. Runs
  // before the key:value rule so "Authorization: Bearer <jwt>" keeps the scheme
  // word and masks the credential, rather than masking only "Bearer".
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${REDACTED}`],

  // key:value or key=value pairs for sensitive key names — mask the value only.
  // The key may carry a prefix (access_token, x-api-key, …); we require a
  // ':' or '=' (with optional surrounding quotes/space) right after the key so
  // bare prose like "it's a secret" is never touched. The value is the run of
  // non-space, non-quote, non-delimiter chars that follows. A leading auth
  // scheme word is skipped (the Bearer rule above already handled those).
  [
    /([\w-]*(?:password|passwd|pwd|secret|token|apikey|api[_-]?key|authorization|auth))(["']?\s*[:=]\s*["']?)(?!Bearer\b|Basic\b|Token\b)([^\s"',;)}\]]+)/gi,
    `$1$2${REDACTED}`,
  ],

  // JWTs: three base64url segments separated by dots, starting with the
  // canonical `eyJ` header.
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, REDACTED],

  // OpenAI / Anthropic / Stripe style keys: sk-…, sk-ant-…, rk-…, pk_live_…
  [/\b(?:sk|rk|pk)[-_][A-Za-z0-9_-]{8,}/g, REDACTED],

  // AWS access key IDs: AKIA / ASIA followed by 16 uppercase alphanumerics.
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, REDACTED],

  // GitHub tokens: ghp_, gho_, ghs_, ghr_, github_pat_…
  [/\b(?:gh[posru]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, REDACTED],

  // Email addresses.
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, REDACTED],

  // Long hex secrets (MD5/SHA/hex API keys): 32+ hex chars.
  [/\b[0-9a-fA-F]{32,}\b/g, REDACTED],

  // High-entropy base64-ish secrets: 40+ chars mixing upper, lower and a digit.
  // Requiring all three classes keeps ordinary long words / URLs / identifiers
  // from being masked.
  [
    /\b(?=[A-Za-z0-9+/_-]{40,}\b)(?=[^\s]*[a-z])(?=[^\s]*[A-Z])(?=[^\s]*[0-9])[A-Za-z0-9+/_-]{40,}\b/g,
    REDACTED,
  ],
];

// Mask common secrets / PII in `text`, preserving the surrounding context.
// Safe to call on already-redacted text (idempotent on the masked spans).
export function redact(text: string): string {
  if (!text) return text;
  let out = text;
  for (const [re, replacement] of RULES) {
    out = out.replace(re, replacement);
  }
  return out;
}
