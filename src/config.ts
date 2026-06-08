// Read configuration from the injecting <script> tag's data-* attributes.
//
//   <script src="https://loupe.../loupe.js"
//           data-repo="nicolasmertens/1test"
//           data-project="1test"
//           data-endpoint="https://loupe.vercel.app"  (optional)
//           data-position="bottom-right"               (optional)
//           data-accent="#7c3aed"                      (optional)
//           data-default-type="bug"                    (optional: bug|idea|question)
//           data-capture-console="false"               (optional: default true)
//           data-capture-network="false"               (optional: default true)
//           data-capture-dom="false"                   (optional: default true)
//           data-branding="false"                       (optional: default true)
//           data-launcher="false"                        (optional: default true)
//           data-lang="de"                               (optional: en|de|es|fr|pt, default en)
//           data-strings='{"submitBtn":"Open ticket"}'   (optional: JSON overrides per key)
//           defer></script>
//
// data-default-type pre-selects the feedback category in the widget's
// Bug/Idea/Question selector. One of 'bug' (default), 'idea', or 'question';
// anything else falls back to 'bug'.
//
// data-capture-console toggles auto-capture of console/JS errors. Defaults to
// true; set it to "false" to opt out — Loupe then never patches the console and
// omits consoleErrors from the feedback / inspect payloads entirely.
//
// data-capture-network toggles auto-capture of FAILED network requests
// (fetch/XHR calls that reject or return HTTP >= 400). Defaults to true; set it
// to "false" to opt out — Loupe then never patches fetch/XHR and omits
// failedRequests from the feedback / inspect payloads entirely.
//
// data-capture-dom toggles selected-element DOM/style context. Defaults to
// true; set it to "false" to opt out — Loupe then only sends the older minimal
// element fields and never calls getComputedStyle for the selected element.
//
// data-branding toggles the subtle "Powered by Loupe" footer inside the
// feedback panel. Defaults to true; set it to "false" to hide the footer
// entirely.
//
// data-launcher toggles the default floating launcher button. Defaults to
// true; set it to "false" when an embedding team drives Loupe from their own
// UI via the window.Loupe API — the panel is still built so it can be opened
// programmatically, but no floating button is rendered.
//
// data-lang sets the UI locale. Accepts a BCP 47 tag; the base subtag is used
// (e.g. "de-AT" → "de"). Supported: en (default), de, es, fr, pt. Unknown
// locales fall back to en. When the attribute is absent or blank, the locale
// is auto-detected from the page's <html lang> then the browser's preferred
// languages (navigator.languages / navigator.language), finally falling back
// to en. An explicit, non-blank data-lang always overrides auto-detection.
//
// data-strings is an optional JSON object of per-string overrides merged on
// top of the resolved locale. Keys match the LoupeStrings interface exported
// from src/i18n.ts (e.g. {"submitBtn":"Open ticket","panelTitle":"Feedback"}).
// Overrides take precedence over both the locale table and the en fallback.

import { type LoupeStrings } from './i18n.ts';

export type LoupePosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
export type LoupeFeedbackType = 'bug' | 'idea' | 'question';

export interface LoupeConfig {
  repo: string;
  project: string;
  endpoint: string;
  position: LoupePosition;
  accent: string;
  defaultType: LoupeFeedbackType;
  captureConsole: boolean;
  captureNetwork: boolean;
  captureDom: boolean;
  branding: boolean;
  launcher: boolean;
  lang: string;
  strings?: Partial<LoupeStrings>;
}

const DEFAULT_REPO = 'nicolasmertens/1test';
const DEFAULT_POSITION: LoupePosition = 'bottom-right';
const DEFAULT_ACCENT = '#2563eb';
const DEFAULT_TYPE: LoupeFeedbackType = 'bug';

const VALID_POSITIONS: LoupePosition[] = [
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
];

const VALID_TYPES: LoupeFeedbackType[] = ['bug', 'idea', 'question'];

// Allowlist of short CSS named colors → their hex. Used both to validate
// data-accent and (in loupe.ts) to derive rgba / hover shades from a named
// color. Anything outside this list and the safe-hex pattern is rejected so
// we never inject raw, unvalidated input into the widget's CSS.
export const NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  navy: '#000080',
  teal: '#008080',
  purple: '#800080',
  indigo: '#4b0082',
  violet: '#ee82ee',
  orange: '#ffa500',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  maroon: '#800000',
  olive: '#808000',
  lime: '#00ff00',
  aqua: '#00ffff',
  fuchsia: '#ff00ff',
  yellow: '#ffff00',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  gold: '#ffd700',
};

// Safe hex: #rgb, #rgba, #rrggbb, #rrggbbaa — nothing else.
const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;

function parsePosition(raw?: string): LoupePosition {
  const v = (raw || '').trim().toLowerCase();
  return (VALID_POSITIONS as string[]).includes(v)
    ? (v as LoupePosition)
    : DEFAULT_POSITION;
}

function parseAccent(raw?: string): string {
  const v = (raw || '').trim();
  if (HEX_RE.test(v)) return v;
  if (NAMED_COLORS[v.toLowerCase()]) return v.toLowerCase();
  return DEFAULT_ACCENT;
}

function parseDefaultType(raw?: string): LoupeFeedbackType {
  const v = (raw || '').trim().toLowerCase();
  return (VALID_TYPES as string[]).includes(v) ? (v as LoupeFeedbackType) : DEFAULT_TYPE;
}

// Console capture is opt-out: any value other than an explicit "false"
// (case-insensitive) keeps the default-on behaviour.
function parseCaptureConsole(raw?: string): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

// Network capture is opt-out: any value other than an explicit "false"
// (case-insensitive) keeps the default-on behaviour.
function parseCaptureNetwork(raw?: string): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

// DOM/style capture is opt-out: any value other than an explicit "false"
// (case-insensitive) keeps the default-on behaviour.
function parseCaptureDom(raw?: string): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

// Branding is opt-out: any value other than an explicit "false"
// (case-insensitive) keeps the "Powered by Loupe" footer visible.
function parseBranding(raw?: string): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

// The launcher is opt-out: any value other than an explicit "false"
// (case-insensitive) keeps the default floating launcher button rendered.
function parseLauncher(raw?: string): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

const VALID_LOCALES = ['en', 'de', 'es', 'fr', 'pt'] as const;

// Takes the base subtag of a BCP 47 tag (e.g. "de-AT" → "de"), normalises
// case, and validates against the supported locales. Returns the matched
// locale, or null when the candidate is missing / unsupported.
function matchLocale(raw?: string | null): string | null {
  const base = (raw || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return (VALID_LOCALES as readonly string[]).includes(base) ? base : null;
}

// Takes the base subtag of a BCP 47 tag (e.g. "de-AT" → "de"), normalises
// case, and validates against the supported locales. Unknown values → "en".
export function parseLang(raw?: string): string {
  return matchLocale(raw) ?? 'en';
}

// Resolves the UI locale. An explicit, non-blank data-lang attribute always
// wins (embedder override). When it's absent or blank, auto-detect by trying,
// in order: the page's declared language (<html lang>), the browser's
// preferred languages (navigator.languages / navigator.language), then 'en'.
// Each candidate is run through the same base-subtag+validate logic as
// parseLang; the first that resolves to a supported locale wins. Pure and
// dependency-injectable so it can be unit-tested without a real DOM — pass
// undefined for doc / nav to simulate SSR / old browsers.
export function resolveLocale(
  rawDataLang?: string,
  doc?: { documentElement?: { getAttribute(name: string): string | null } | null } | null,
  nav?: { languages?: readonly string[]; language?: string } | null,
): string {
  // Explicit override wins.
  const explicit = matchLocale(rawDataLang);
  if ((rawDataLang || '').trim() !== '') return explicit ?? 'en';

  const candidates: (string | null | undefined)[] = [];

  // (1) The page's declared language.
  candidates.push(doc?.documentElement?.getAttribute('lang'));

  // (2) The browser's preferred languages.
  candidates.push(nav?.languages?.[0]);
  candidates.push(nav?.language);

  for (const candidate of candidates) {
    const matched = matchLocale(candidate);
    if (matched) return matched;
  }

  // (3) Fall back to English.
  return 'en';
}

// Parses the optional data-strings JSON attribute. Invalid JSON or non-object
// values are silently ignored and return undefined.
function parseStrings(raw?: string): Partial<LoupeStrings> | undefined {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Partial<LoupeStrings>;
    }
  } catch {
    // ignore malformed JSON
  }
  return undefined;
}

function findScript(): HTMLScriptElement | null {
  const current = document.currentScript as HTMLScriptElement | null;
  if (current && current.src) return current;
  // Fallback: locate by filename (handles async/edge cases where
  // document.currentScript is unavailable).
  const scripts = Array.from(document.getElementsByTagName('script'));
  return scripts.find((s) => /\/loupe(\.min)?\.js(\?|$)/.test(s.src)) || null;
}

export function readConfig(): LoupeConfig {
  const script = findScript();
  const ds = script?.dataset ?? {};

  const repo = (ds.repo || DEFAULT_REPO).trim();
  const project = (ds.project || repo.split('/').pop() || 'project').trim();

  let endpoint = (ds.endpoint || '').trim().replace(/\/$/, '');
  if (!endpoint && script?.src) {
    try {
      endpoint = new URL(script.src).origin;
    } catch {
      endpoint = '';
    }
  }

  const position = parsePosition(ds.position);
  const accent = parseAccent(ds.accent);
  const defaultType = parseDefaultType(ds.defaultType);
  const captureConsole = parseCaptureConsole(ds.captureConsole);
  const captureNetwork = parseCaptureNetwork(ds.captureNetwork);
  const captureDom = parseCaptureDom(ds.captureDom);
  const branding = parseBranding(ds.branding);
  const launcher = parseLauncher(ds.launcher);
  const lang = resolveLocale(
    ds.lang,
    typeof document !== 'undefined' ? document : undefined,
    typeof navigator !== 'undefined' ? navigator : undefined,
  );
  const strings = parseStrings(ds.strings);

  return { repo, project, endpoint, position, accent, defaultType, captureConsole, captureNetwork, captureDom, branding, launcher, lang, strings };
}
