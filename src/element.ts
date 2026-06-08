// Framework-agnostic element capture — ported from mrtns-projects inspector-widget.tsx.

import { redact } from './redact.ts';

const MAX_OUTER_HTML = 8 * 1024;

export const COMPUTED_STYLE_KEYS = [
  'display',
  'position',
  'color',
  'backgroundColor',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'width',
  'height',
  'margin',
  'padding',
  'border',
  'borderRadius',
  'overflow',
  'opacity',
  'visibility',
  'zIndex',
] as const;

export interface ElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ElementComputedStyle = Record<(typeof COMPUTED_STYLE_KEYS)[number], string>;

export interface ElementInfo {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  dataAttributes: Record<string, string>;
  parentPath: string;
  href?: string;
  src?: string;
  outerHTML?: string;
  boundingClientRect?: ElementRect;
  computedStyle?: Partial<ElementComputedStyle>;
}

export interface CaptureElementInfoOptions {
  captureDom?: boolean;
}

function cap(text: string, max = MAX_OUTER_HTML): string {
  return text.length > max ? text.slice(0, max) : text;
}

export function sanitizeOuterHTML(outerHTML: string): string {
  const withoutExecutableContent = outerHTML.replace(
    /<(script|style|noscript)\b([^>]*)>[\s\S]*?<\/\1>/gi,
    '<$1$2></$1>',
  );
  const redactedQuotedAttrs = withoutExecutableContent.replace(
    /(\s[^\s"'<>/=]+)(\s*=\s*)(["'])([\s\S]*?)\3/g,
    (_match, name: string, eq: string, quote: string, value: string) =>
      `${name}${eq}${quote}${redact(value)}${quote}`,
  );
  const redactedAttrs = redactedQuotedAttrs.replace(
    /(\s[^\s"'<>/=]+)(\s*=\s*)([^\s"'=<>`]+)/g,
    (_match, name: string, eq: string, value: string) => `${name}${eq}${redact(value)}`,
  );
  return cap(redactedAttrs);
}

function captureRect(el: Element): ElementRect {
  const rect = el.getBoundingClientRect();
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

function captureComputedStyle(el: Element): Partial<ElementComputedStyle> {
  const style = getComputedStyle(el);
  const snapshot: Partial<ElementComputedStyle> = {};
  for (const key of COMPUTED_STYLE_KEYS) {
    snapshot[key] = style[key];
  }
  return snapshot;
}

export function captureElementInfo(
  el: Element,
  opts: CaptureElementInfoOptions = {},
): ElementInfo {
  const path: string[] = [];
  let current: Element | null = el;
  while (current && current !== document.body) {
    const tag = current.tagName.toLowerCase();
    const slot = current.getAttribute('data-slot');
    const cls =
      typeof current.className === 'string'
        ? current.className
            .split(' ')
            .filter((c) => c && !c.startsWith('_') && c.length < 40)
            .slice(0, 2)
            .join('.')
        : '';
    const suffix = slot ? `[${slot}]` : cls ? `.${cls}` : '';
    path.unshift(`${tag}${suffix}`);
    current = current.parentElement;
  }

  const dataAttributes: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.startsWith('data-')) {
      dataAttributes[attr.name] = attr.value;
    }
  }

  const info: ElementInfo = {
    tagName: el.tagName.toLowerCase(),
    id: el.id || '',
    className: typeof el.className === 'string' ? el.className : '',
    textContent: (el.textContent || '').trim().slice(0, 300),
    dataAttributes,
    parentPath: path.join(' > '),
    href: (el as HTMLAnchorElement).href || undefined,
    src: (el as HTMLImageElement).src || undefined,
  };

  if (opts.captureDom !== false) {
    info.outerHTML = sanitizeOuterHTML(el.outerHTML || '');
    info.boundingClientRect = captureRect(el);
    info.computedStyle = captureComputedStyle(el);
  }

  return info;
}

/** Build the full technical context sent to the API (never shown to user). */
export function buildElementContext(info: ElementInfo, pageUrl: string): string {
  const lines = [
    `Inspecting element on: ${pageUrl}`,
    '',
    `Tag: <${info.tagName}${info.id ? ` id="${info.id}"` : ''}>`,
    `Classes: ${info.className || '(none)'}`,
    `Text: "${info.textContent}"`,
    `DOM path: ${info.parentPath}`,
  ];
  if (Object.keys(info.dataAttributes).length > 0) {
    lines.push(`Data attrs: ${JSON.stringify(info.dataAttributes)}`);
  }
  if (info.href) lines.push(`Link: ${info.href}`);
  if (info.src) lines.push(`Image: ${info.src}`);
  if (info.boundingClientRect) lines.push(`Rect: ${JSON.stringify(info.boundingClientRect)}`);
  if (info.computedStyle) lines.push(`Computed styles: ${JSON.stringify(info.computedStyle)}`);
  if (info.outerHTML) lines.push(`HTML: ${info.outerHTML}`);
  return lines.join('\n');
}

/** Human-readable page path from URL. */
export function readablePagePath(pageUrl: string): string {
  try {
    const url = new URL(pageUrl);
    const parts = url.pathname
      .split('/')
      .filter(Boolean)
      .map((p) => decodeURIComponent(p));
    if (parts.length === 0) return 'Home';
    return parts
      .map((p) => {
        const clean = p.replace(/-/g, ' ');
        return clean.charAt(0).toUpperCase() + clean.slice(1);
      })
      .join(' / ');
  } catch {
    return pageUrl;
  }
}
