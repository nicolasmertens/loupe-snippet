// Loupe — embeddable inspector + feedback widget.
// Framework-agnostic vanilla TS. Builds to a single self-contained IIFE
// (dist/loupe.js) injectable on ANY external site via one <script> tag.
//
// The "magic moment": point at an element on the page, leave a note, and a
// GitHub issue is created in the configured repo (optionally AI-drafted, with
// an optional screenshot).

import {
  readConfig,
  NAMED_COLORS,
  type LoupeConfig,
  type LoupePosition,
  type LoupeFeedbackType,
} from './config.ts';
import { t, type LoupeStrings } from './i18n.ts';
import {
  captureElementInfo,
  buildElementContext,
  readablePagePath,
  type ElementInfo,
} from './element.ts';
import { captureScreenshot } from './screenshot.ts';
import { compositeAnnotation, drawRects, normalizeRect, type Rect } from './annotate.ts';
import { installConsoleCapture, getConsoleErrors } from './console-capture.ts';
import { installNetworkCapture, getFailedRequests } from './network-capture.ts';

type State = 'idle' | 'picking' | 'noting';

const Z = 2147483600; // just under max int32 z-index

const INSET = '24px'; // launcher inset from the viewport edge

// ── Theming helpers ────────────────────────────────────────────────
// All accent colors are normalised to hex first so we can always derive an
// rgba() (highlight fill, focus shadow) and a darker hover shade. config.ts
// already validated the accent (safe hex or named-color allowlist), so this
// only ever resolves trusted values.

function accentHex(accent: string): string {
  if (/^#[0-9a-fA-F]{3,8}$/.test(accent)) return accent;
  return NAMED_COLORS[accent.toLowerCase()] || '#2563eb';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const int = parseInt(h.slice(0, 6), 16);
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
}

// Slightly-darker shade for hover states.
function darken(hex: string, amount = 0.13): string {
  const { r, g, b } = hexToRgb(hex);
  const d = (n: number) =>
    Math.max(0, Math.round(n * (1 - amount)))
      .toString(16)
      .padStart(2, '0');
  return `#${d(r)}${d(g)}${d(b)}`;
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// Map a corner to the CSS edge offsets, keeping the 24px inset.
function positionOffsets(pos: LoupePosition): string {
  const vert = pos.startsWith('top') ? `top: ${INSET};` : `bottom: ${INSET};`;
  const horiz = pos.endsWith('left') ? `left: ${INSET};` : `right: ${INSET};`;
  return `${vert} ${horiz}`;
}

// Resolve the broaden-to-parent target for picker refinement (ArrowUp).
// Returns the element's parent, unless that parent is <body>, <html>, or part
// of the widget's own host — in those cases there is nothing safe to broaden
// to, so we return null and the selection stays put. Kept as a pure, DOM-light
// function so the refinement boundary rule is unit-testable without a real DOM.
export function refineParentTarget(
  current: Element,
  body: Element | null,
  docEl: Element | null,
  host: Element | null
): Element | null {
  const parent = current.parentElement;
  if (!parent) return null;
  if (parent === body || parent === docEl) return null;
  if (host && (parent === host || host.contains(parent))) return null;
  return parent;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (css) node.style.cssText = css;
  if (text != null) node.textContent = text;
  return node;
}

// The widget's scoped stylesheet, extracted as a pure function so the panel's
// layout guarantees (viewport-height cap + header-pinned / scrollable body) are
// unit-testable without a DOM. `accent` themes the controls; `pos` is the
// corner-anchor offsets produced by positionOffsets().
export function panelStyleSheet(accent: string, pos: string): string {
  const accentHover = darken(accent);
  return `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
      .trigger {
        position: fixed; ${pos} z-index: ${Z};
        width: 48px; height: 48px; border-radius: 9999px; border: none;
        background: ${accent}; color: #fff; cursor: pointer;
        box-shadow: 0 4px 14px rgba(0,0,0,.25);
        display: flex; align-items: center; justify-content: center;
        transition: background .15s, transform .15s;
      }
      .trigger:hover { background: ${accentHover}; transform: translateY(-1px); }
      .trigger svg { width: 22px; height: 22px; }
      .panel {
        position: fixed; ${pos} z-index: ${Z};
        width: 360px; max-width: calc(100vw - 32px);
        max-height: calc(100vh - 32px);
        background: #fff; color: #0f172a; border-radius: 12px;
        box-shadow: 0 12px 40px rgba(0,0,0,.28); overflow: hidden;
        flex-direction: column;
        display: none;
      }
      .panel.open { display: flex; }
      .hdr { display: flex; align-items: center; justify-content: space-between;
        padding: 14px 16px; border-bottom: 1px solid #e2e8f0; flex: 0 0 auto; }
      .hdr-title { font-size: 14px; font-weight: 600; }
      .x { background: none; border: none; cursor: pointer; color: #64748b;
        font-size: 18px; line-height: 1; padding: 2px 6px; border-radius: 6px; }
      .x:hover { background: #f1f5f9; }
      .body { padding: 16px; overflow-y: auto; -webkit-overflow-scrolling: touch;
        flex: 1 1 auto; min-height: 0; }
      .preview-label { font-size: 12px; color: #64748b; margin: 0 0 4px; }
      .preview-text { font-size: 14px; font-weight: 500; margin: 0 0 2px;
        word-break: break-word; }
      .preview-path { font-size: 12px; color: #94a3b8; margin: 0 0 14px; }
      .types { display: flex; gap: 6px; margin: 0 0 10px; }
      .type-pill {
        flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        padding: 7px 8px; font-size: 13px; font-weight: 500; border-radius: 8px;
        cursor: pointer; border: 1px solid #cbd5e1; background: #fff; color: #475569;
        transition: background .12s, border-color .12s, color .12s;
      }
      .type-pill:hover:not(.selected) { background: #f8fafc; }
      .type-pill.selected { background: ${accent}; border-color: ${accent}; color: #fff; }
      textarea {
        width: 100%; resize: vertical; min-height: 78px; padding: 10px 12px;
        font-size: 14px; border: 1px solid #cbd5e1; border-radius: 8px;
        outline: none; color: #0f172a; background: #fff;
      }
      textarea:focus { border-color: ${accent}; box-shadow: 0 0 0 2px ${rgba(accent, 0.2)}; }
      .row { display: flex; gap: 8px; margin-top: 12px; }
      .btn {
        flex: 1; display: inline-flex; align-items: center; justify-content: center;
        gap: 6px; padding: 9px 12px; font-size: 13px; font-weight: 500;
        border-radius: 8px; cursor: pointer; border: 1px solid #cbd5e1;
        background: #fff; color: #0f172a; transition: background .12s;
      }
      .btn:hover:not(:disabled) { background: #f8fafc; }
      .btn:disabled { opacity: .5; cursor: not-allowed; }
      .btn.primary { background: ${accent}; border-color: ${accent}; color: #fff; }
      .btn.primary:hover:not(:disabled) { background: ${accentHover}; }
      .btn.active { border-color: #16a34a; color: #16a34a; }
      .status { font-size: 12px; margin-top: 12px; min-height: 16px; color: #64748b; }
      .status a { color: ${accent}; }
      .status.err { color: #dc2626; }
      .status.ok { color: #16a34a; }
      /* "Powered by Loupe" attribution — deliberately subtle so it never
         competes with the submit button. Sits flush at the panel bottom. */
      .branding {
        margin-top: 14px; padding-top: 10px; border-top: 1px solid #f1f5f9;
        font-size: 11px; text-align: right; color: #94a3b8; opacity: 0.6;
      }
      .branding a { color: inherit; text-decoration: none; font-weight: 500; }
      .branding a:hover { color: ${accent}; text-decoration: underline; }
      /* Honeypot: kept off-screen, transparent and unfocusable so it never
         reaches a real (or screen-reader) user; only bots fill it. */
      .hp {
        position: absolute; left: -9999px; top: auto; width: 1px; height: 1px;
        overflow: hidden; opacity: 0; pointer-events: none;
      }
      /* Screenshot preview + annotation overlay ── */
      .shot-preview { margin-top: 10px; display: none; }
      .shot-preview.visible { display: block; }
      .shot-wrap { position: relative; display: inline-block; width: 100%; max-width: 280px; }
      .shot-img { display: block; width: 100%; height: auto; border-radius: 6px; border: 1px solid #e2e8f0; }
      .shot-canvas { position: absolute; inset: 0; cursor: crosshair; border-radius: 6px; touch-action: none; }
      .shot-bar { display: flex; align-items: center; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
      .shot-hint { flex: 1; font-size: 11px; color: #94a3b8; font-style: italic; min-width: 60px; }
      .btn.xs { flex: 0 0 auto; padding: 5px 10px; font-size: 12px; }
    `;
}

class Loupe {
  private cfg: LoupeConfig;
  private accent: string; // resolved hex accent (from cfg.accent)
  private state: State = 'idle';

  private host: HTMLDivElement;
  private root: ShadowRoot;
  private trigger!: HTMLButtonElement;
  private panel!: HTMLDivElement;

  // picker overlay (lives in the light DOM so it tracks page elements)
  private highlight: HTMLDivElement | null = null;
  private label: HTMLDivElement | null = null;
  private banner: HTMLDivElement | null = null;
  private hoveredEl: Element | null = null;
  // The element the pointer is actually over (elementFromPoint leaf). Stays
  // fixed while ArrowUp/ArrowDown refine `hoveredEl` up/down the DOM tree, and
  // is reset on every real pointer move so refinement is per-hover, not sticky.
  private pointerEl: Element | null = null;
  // How many parent hops above `pointerEl` the current selection sits. ArrowUp
  // increments (broaden), ArrowDown decrements (narrow back toward pointerEl).
  private refineLevel = 0;

  // current selection
  private elementInfo: ElementInfo | null = null;
  private pageUrl = '';
  private screenshot: string | null = null;

  // selected feedback category (Bug / Idea / Question)
  private selectedType: LoupeFeedbackType;
  private typeButtons = new Map<LoupeFeedbackType, HTMLButtonElement>();

  // panel fields
  private noteInput!: HTMLTextAreaElement;
  private statusLine!: HTMLDivElement;
  private shotBtn!: HTMLButtonElement;
  private actionRow!: HTMLDivElement;
  private aiBtn: HTMLButtonElement | null = null;
  private submitBtn!: HTMLButtonElement;
  private aiDraft = '';

  // Anti-spam: a hidden honeypot input bots tend to fill, and the ms-epoch when
  // the feedback panel last opened. Both ride along in the submit payload (as
  // `hp` / `ts`) and are validated server-side by the abuse guard.
  private hpInput!: HTMLInputElement;
  private formOpenedAt = 0;

  // Screenshot preview + annotation state
  private shotPreview: HTMLDivElement | null = null;
  private previewImg: HTMLImageElement | null = null;
  private annotateCanvas: HTMLCanvasElement | null = null;
  private rects: Rect[] = [];
  private drawing = false;
  private dragStart: { x: number; y: number } | null = null;

  constructor(cfg: LoupeConfig) {
    this.cfg = cfg;
    this.accent = accentHex(cfg.accent);
    this.selectedType = cfg.defaultType;
    this.host = el('div');
    this.host.setAttribute('data-loupe-widget', '');
    this.host.style.cssText = 'all:initial';
    this.root = this.host.attachShadow({ mode: 'open' });
    document.body.appendChild(this.host);
    this.buildStyles();
    this.buildTrigger();
    this.buildPanel();
    // The AI-draft button is only rendered if the endpoint reports the
    // capability is enabled (i.e. ANTHROPIC_API_KEY is configured).
    this.probeAiCapability();
  }

  // Resolve a localised string: apply any per-key data-strings override first,
  // then fall back to the locale table, then to 'en'.
  private s(key: keyof LoupeStrings): string {
    return this.cfg.strings?.[key] ?? t(this.cfg.lang, key);
  }

  // ── UI construction ──────────────────────────────────────────────

  private buildStyles() {
    const style = document.createElement('style');
    style.textContent = panelStyleSheet(this.accent, positionOffsets(this.cfg.position));
    this.root.appendChild(style);
  }

  // Probe the endpoint for AI-draft capability and only render the button when
  // it is enabled. Fail safe: on any error/timeout the button stays hidden so
  // we never present a dead-end control.
  private async probeAiCapability() {
    try {
      const res = await fetch(`${this.cfg.endpoint}/api/inspect`, {
        method: 'GET',
        signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.enabled === true) this.addAiButton();
    } catch {
      // Hidden by default — leave the AI button unrendered.
    }
  }

  private addAiButton() {
    if (this.aiBtn) return;
    const btn = el('button', '', this.s('aiDraftBtn')) as HTMLButtonElement;
    btn.className = 'btn';
    btn.addEventListener('click', () => this.onAiDraft());
    this.actionRow.appendChild(btn);
    this.aiBtn = btn;
  }

  private buildTrigger() {
    this.trigger = el('button') as HTMLButtonElement;
    this.trigger.className = 'trigger';
    this.trigger.setAttribute('aria-label', this.s('triggerLabel'));
    this.trigger.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;
    this.trigger.addEventListener('click', () => this.startPicking());
    // When the launcher is suppressed (data-launcher="false") the embedding
    // team drives Loupe via window.Loupe instead. We still construct the
    // button element — so reset()/startPicking() can toggle its display
    // harmlessly — but never attach it to the DOM, so nothing floats.
    if (this.cfg.launcher) this.root.appendChild(this.trigger);
  }

  private buildPanel() {
    this.panel = el('div') as HTMLDivElement;
    this.panel.className = 'panel';

    const hdr = el('div');
    hdr.className = 'hdr';
    hdr.appendChild(el('div', '', this.s('panelTitle'))).className = 'hdr-title';
    const x = el('button', '', '×') as HTMLButtonElement;
    x.className = 'x';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => this.reset());
    hdr.appendChild(x);
    this.panel.appendChild(hdr);

    const body = el('div');
    body.className = 'body';

    const pl = el('p', '', this.s('youPointedAt'));
    pl.className = 'preview-label';
    this.previewText = el('p') as HTMLParagraphElement;
    this.previewText.className = 'preview-text';
    this.previewPath = el('p') as HTMLParagraphElement;
    this.previewPath.className = 'preview-path';
    body.append(pl, this.previewText, this.previewPath);

    // Feedback-type selector: a compact single row of three pills. The selected
    // one is painted with the accent (mirroring .btn.primary) so it respects
    // data-accent. The choice rides along in the submit payload as `type`.
    const types = el('div');
    types.className = 'types';
    types.setAttribute('role', 'group');
    types.setAttribute('aria-label', this.s('feedbackType'));
    const TYPE_OPTIONS: Array<{ type: LoupeFeedbackType; label: string }> = [
      { type: 'bug', label: this.s('typeBug') },
      { type: 'idea', label: this.s('typeIdea') },
      { type: 'question', label: this.s('typeQuestion') },
    ];
    for (const opt of TYPE_OPTIONS) {
      const pill = el('button', '', opt.label) as HTMLButtonElement;
      pill.type = 'button';
      pill.className = 'type-pill';
      pill.setAttribute('aria-pressed', 'false');
      pill.addEventListener('click', () => this.selectType(opt.type));
      this.typeButtons.set(opt.type, pill);
      types.appendChild(pill);
    }
    body.appendChild(types);

    this.noteInput = el('textarea') as HTMLTextAreaElement;
    this.noteInput.placeholder = this.s('placeholder');
    body.appendChild(this.noteInput);

    // Screenshot preview + annotation canvas — hidden until a shot is captured.
    const shotPreview = el('div') as HTMLDivElement;
    shotPreview.className = 'shot-preview';
    const shotWrap = el('div');
    shotWrap.className = 'shot-wrap';
    const shotImg = el('img');
    shotImg.className = 'shot-img';
    shotImg.alt = 'Screenshot preview';
    const shotCanvas = el('canvas');
    shotCanvas.className = 'shot-canvas';
    shotWrap.append(shotImg, shotCanvas);
    const shotBar = el('div');
    shotBar.className = 'shot-bar';
    const removeBtn = el('button', '', this.s('screenshotRemove')) as HTMLButtonElement;
    removeBtn.className = 'btn xs';
    removeBtn.addEventListener('click', () => this.onRemoveScreenshot());
    const retakeBtn = el('button', '', this.s('screenshotRetake')) as HTMLButtonElement;
    retakeBtn.className = 'btn xs';
    retakeBtn.addEventListener('click', () => this.onRetakeScreenshot());
    const shotHint = el('span', '', this.s('annotationHint'));
    shotHint.className = 'shot-hint';
    const clearBtn = el('button', '', this.s('annotationClear')) as HTMLButtonElement;
    clearBtn.className = 'btn xs';
    clearBtn.addEventListener('click', () => this.onClearMarks());
    shotBar.append(removeBtn, retakeBtn, shotHint, clearBtn);
    shotPreview.append(shotWrap, shotBar);
    body.appendChild(shotPreview);
    this.shotPreview = shotPreview;
    this.previewImg = shotImg;
    this.annotateCanvas = shotCanvas;
    shotCanvas.addEventListener('pointerdown', this.onAnnotateDown);
    shotCanvas.addEventListener('pointermove', this.onAnnotateMove);
    shotCanvas.addEventListener('pointerup', this.onAnnotateUp);
    shotCanvas.addEventListener('pointercancel', this.onAnnotateUp);

    // Honeypot — a decoy field a human never sees or focuses. Visually
    // off-screen, aria-hidden and removed from the tab order; bots that fill
    // every input trip the server-side abuse guard.
    this.hpInput = el('input') as HTMLInputElement;
    this.hpInput.type = 'text';
    this.hpInput.name = 'website';
    this.hpInput.className = 'hp';
    this.hpInput.tabIndex = -1;
    this.hpInput.autocomplete = 'off';
    this.hpInput.setAttribute('aria-hidden', 'true');
    body.appendChild(this.hpInput);

    const row1 = el('div');
    row1.className = 'row';
    this.shotBtn = el('button', '', this.s('screenshotBtn')) as HTMLButtonElement;
    this.shotBtn.className = 'btn';
    this.shotBtn.addEventListener('click', () => this.onScreenshot());
    // The AI-draft button is appended later by probeAiCapability(), only when
    // the endpoint reports AI drafting is enabled.
    row1.append(this.shotBtn);
    this.actionRow = row1;
    body.appendChild(row1);

    const row2 = el('div');
    row2.className = 'row';
    this.submitBtn = el('button', '', this.s('submitBtn')) as HTMLButtonElement;
    this.submitBtn.className = 'btn primary';
    this.submitBtn.addEventListener('click', () => this.onSubmit());
    row2.appendChild(this.submitBtn);
    body.appendChild(row2);

    this.statusLine = el('div') as HTMLDivElement;
    this.statusLine.className = 'status';
    body.appendChild(this.statusLine);

    // Subtle growth-loop attribution. Rendered only when data-branding isn't
    // explicitly disabled. Links back to Loupe with a UTM tag so referrals are
    // attributable.
    if (this.cfg.branding) {
      const branding = el('div');
      branding.className = 'branding';
      branding.appendChild(document.createTextNode(this.s('poweredBy') + ' '));
      const link = el('a', '', 'Loupe') as HTMLAnchorElement;
      link.href =
        'https://loupe-omega.vercel.app/?utm_source=widget&utm_medium=powered-by';
      link.target = '_blank';
      link.rel = 'noopener';
      branding.appendChild(link);
      body.appendChild(branding);
    }

    this.panel.appendChild(body);
    this.root.appendChild(this.panel);
  }

  private previewText!: HTMLParagraphElement;
  private previewPath!: HTMLParagraphElement;

  // ── Element picker ───────────────────────────────────────────────

  private startPicking() {
    if (this.state !== 'idle') return;
    this.state = 'picking';
    this.trigger.style.display = 'none';

    this.highlight = el(
      'div',
      `position:fixed;pointer-events:none;z-index:${Z - 2};border:2px solid ${this.accent};background:${rgba(this.accent, 0.08)};border-radius:4px;transition:all 50ms ease-out;display:none`
    );
    this.label = el(
      'div',
      `position:fixed;pointer-events:none;z-index:${Z - 1};background:${this.accent};color:#fff;font-size:11px;padding:2px 8px;border-radius:4px;font-family:ui-monospace,monospace;display:none;white-space:nowrap`
    );
    // On devices with a keyboard (fine pointer, no coarse touch) advertise the
    // ↑/↓ refine shortcut; keep the touch banner short.
    const hasKeyboard =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
    const bannerText = hasKeyboard
      ? this.s('bannerKeyboard')
      : this.s('bannerDefault');
    this.banner = el(
      'div',
      `position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:${Z - 1};background:#0f172a;color:#fff;font-size:14px;padding:8px 24px;border-radius:8px;font-family:system-ui;box-shadow:0 4px 12px rgba(0,0,0,.3)`,
      bannerText
    );
    document.body.append(this.highlight, this.label, this.banner);
    document.body.style.cursor = 'crosshair';

    document.addEventListener('mousemove', this.onMouseMove, true);
    document.addEventListener('click', this.onPickClick, true);
    document.addEventListener('mousedown', this.prevent, true);
    document.addEventListener('mouseup', this.prevent, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    // Touch devices never fire mousemove, so the pointer-tracking highlight
    // would never update. Mirror the mouse flow with touch handlers. passive:
    // false is REQUIRED so preventDefault() can stop page scroll on touchmove
    // and suppress the synthetic 'click' on touchend.
    document.addEventListener('touchstart', this.onTouchStart, { capture: true, passive: false });
    document.addEventListener('touchmove', this.onTouchMove, { capture: true, passive: false });
    document.addEventListener('touchend', this.onTouchEnd, { capture: true, passive: false });
  }

  private stopPicking() {
    document.removeEventListener('mousemove', this.onMouseMove, true);
    document.removeEventListener('click', this.onPickClick, true);
    document.removeEventListener('mousedown', this.prevent, true);
    document.removeEventListener('mouseup', this.prevent, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('touchstart', this.onTouchStart, { capture: true });
    document.removeEventListener('touchmove', this.onTouchMove, { capture: true });
    document.removeEventListener('touchend', this.onTouchEnd, { capture: true });
    document.body.style.cursor = '';
    this.highlight?.remove();
    this.label?.remove();
    this.banner?.remove();
    this.highlight = this.label = this.banner = null;
  }

  // Shared highlight body for both mouse and touch tracking: resolve the
  // element under the given viewport point, skip the picker's own chrome, and
  // position the highlight box + label over it. A real pointer move also resets
  // any keyboard refinement (records the new base pointer element and clears the
  // ArrowUp/ArrowDown breadcrumb), so refine is per-hover, not sticky.
  private highlightAt(clientX: number, clientY: number) {
    const target = document.elementFromPoint(clientX, clientY);
    if (!target) return;
    if (target === this.host || this.host.contains(target)) return;
    if (target === this.highlight || target === this.label || target === this.banner) return;
    this.pointerEl = target;
    this.refineLevel = 0;
    this.highlightElement(target);
  }

  // Position the highlight box + label over an explicit element and record it as
  // the current selection. Shared by pointer tracking (highlightAt) and keyboard
  // refinement (onKeyDown) so refining never needs pointer movement.
  private highlightElement(target: Element) {
    this.hoveredEl = target;

    const rect = target.getBoundingClientRect();
    const hl = this.highlight!;
    hl.style.display = 'block';
    hl.style.top = `${rect.top - 2}px`;
    hl.style.left = `${rect.left - 2}px`;
    hl.style.width = `${rect.width + 4}px`;
    hl.style.height = `${rect.height + 4}px`;

    const tag = target.tagName.toLowerCase();
    const slot = target.getAttribute('data-slot');
    const lb = this.label!;
    lb.textContent = slot ? `${tag} [${slot}]` : tag;
    lb.style.display = 'block';
    lb.style.top = `${Math.max(0, rect.top - 24)}px`;
    lb.style.left = `${rect.left}px`;
  }

  private onMouseMove = (e: MouseEvent) => {
    this.highlightAt(e.clientX, e.clientY);
  };

  // First finger-down: show the highlight immediately, before any move.
  private onTouchStart = (e: TouchEvent) => {
    if (e.touches[0]) this.highlightAt(e.touches[0].clientX, e.touches[0].clientY);
  };

  private onTouchMove = (e: TouchEvent) => {
    if (!e.touches[0]) return;
    e.preventDefault(); // stop the page scrolling while picking
    const t = e.touches[0];
    this.highlightAt(t.clientX, t.clientY);
  };

  // Mirrors onPickClick. preventDefault also suppresses the synthetic mouse
  // 'click' that would otherwise double-fire after the touch.
  private onTouchEnd = (e: TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (this.hoveredEl) {
      const info = captureElementInfo(this.hoveredEl, { captureDom: this.cfg.captureDom });
      this.openNote(info);
    }
  };

  private onPickClick = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (this.hoveredEl) {
      const info = captureElementInfo(this.hoveredEl, { captureDom: this.cfg.captureDom });
      this.openNote(info);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      this.reset();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault(); // don't scroll the page
      this.refineUp();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.refineDown();
      return;
    }
  };

  // Walk `pointerEl` up `levels` parent hops, applying the boundary rule at each
  // step. Returns the resolved element, or null if the climb is blocked (e.g. it
  // would reach <body>/<html>/the host) before reaching `levels`.
  private elementAtRefineLevel(levels: number): Element | null {
    let node = this.pointerEl;
    if (!node) return null;
    for (let i = 0; i < levels; i++) {
      const parent = refineParentTarget(node, document.body, document.documentElement, this.host);
      if (!parent) return null;
      node = parent;
    }
    return node;
  }

  // Broaden the selection one parent up from the current refine level. Never
  // climbs past <body> — refineParentTarget stops before body/html/the host.
  private refineUp() {
    const next = this.elementAtRefineLevel(this.refineLevel + 1);
    if (!next) return;
    this.refineLevel += 1;
    this.highlightElement(next);
  }

  // Narrow the selection back down one level toward the original pointer
  // element, reversing the most recent ArrowUp step.
  private refineDown() {
    if (this.refineLevel === 0) return;
    const next = this.elementAtRefineLevel(this.refineLevel - 1);
    if (!next) return;
    this.refineLevel -= 1;
    this.highlightElement(next);
  }

  private prevent = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  // ── Note panel ───────────────────────────────────────────────────

  // Set the active feedback type and repaint the pill row to match.
  private selectType(type: LoupeFeedbackType) {
    this.selectedType = type;
    for (const [t, btn] of this.typeButtons) {
      const on = t === type;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  private openNote(info: ElementInfo) {
    this.stopPicking();
    this.state = 'noting';
    this.elementInfo = info;
    this.pageUrl = window.location.href;
    this.screenshot = null;
    this.aiDraft = '';
    this.rects = [];
    this.drawing = false;
    this.dragStart = null;
    this.hideShotPreview();

    const text = info.textContent
      ? info.textContent.length > 120
        ? info.textContent.slice(0, 120) + '…'
        : info.textContent
      : this.s('emptyElement');
    this.previewText.textContent = `“${text}”`;
    this.previewPath.textContent = readablePagePath(this.pageUrl);

    this.noteInput.value = '';
    // Reset the anti-spam state each time the panel opens: clear the honeypot
    // and stamp a fresh form-open time so the min-submit-time check is honest.
    this.hpInput.value = '';
    this.formOpenedAt = Date.now();
    this.selectType(this.cfg.defaultType);
    this.setStatus('');
    this.shotBtn.classList.remove('active');
    this.shotBtn.textContent = this.s('screenshotBtn');
    this.submitBtn.disabled = false;
    this.panel.classList.add('open');
    this.noteInput.focus();
  }

  private async onScreenshot() {
    this.setStatus(this.s('requesting'));
    this.shotBtn.disabled = true;
    const shot = await captureScreenshot();
    this.shotBtn.disabled = false;
    if (shot) {
      this.screenshot = shot;
      this.rects = [];
      this.shotBtn.classList.add('active');
      this.shotBtn.textContent = this.s('screenshotCaptured');
      this.setStatus(this.s('screenshotOk'), 'ok');
      this.showShotPreview(shot);
    } else {
      this.setStatus(this.s('screenshotErr'), 'err');
    }
  }

  private showShotPreview(base64: string) {
    const img = this.previewImg!;
    const canvas = this.annotateCanvas!;
    img.onload = () => {
      const w = img.clientWidth;
      const h = img.clientHeight;
      if (w > 0 && h > 0) {
        canvas.width = w;
        canvas.height = h;
      }
      this.redrawAnnotation(null);
    };
    img.src = `data:image/png;base64,${base64}`;
    this.shotPreview!.classList.add('visible');
  }

  private hideShotPreview() {
    this.shotPreview?.classList.remove('visible');
    if (this.previewImg) this.previewImg.src = '';
    if (this.annotateCanvas) {
      const ctx = this.annotateCanvas.getContext('2d');
      ctx?.clearRect(0, 0, this.annotateCanvas.width, this.annotateCanvas.height);
    }
  }

  private redrawAnnotation(live: Rect | null) {
    const canvas = this.annotateCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawRects(ctx, this.rects, this.accent);
    if (live) drawRects(ctx, [live], this.accent);
  }

  private onAnnotateDown = (e: PointerEvent) => {
    if (!this.screenshot) return;
    const canvas = this.annotateCanvas!;
    const r = canvas.getBoundingClientRect();
    this.drawing = true;
    this.dragStart = { x: e.clientX - r.left, y: e.clientY - r.top };
    canvas.setPointerCapture(e.pointerId);
  };

  private onAnnotateMove = (e: PointerEvent) => {
    if (!this.drawing || !this.dragStart) return;
    const canvas = this.annotateCanvas!;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    this.redrawAnnotation({ x: this.dragStart.x, y: this.dragStart.y, w: x - this.dragStart.x, h: y - this.dragStart.y });
  };

  private onAnnotateUp = (e: PointerEvent) => {
    if (!this.drawing || !this.dragStart) return;
    this.drawing = false;
    const canvas = this.annotateCanvas!;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const raw = { x: this.dragStart.x, y: this.dragStart.y, w: x - this.dragStart.x, h: y - this.dragStart.y };
    if (Math.abs(raw.w) > 3 && Math.abs(raw.h) > 3) {
      this.rects.push(normalizeRect(raw));
    }
    this.dragStart = null;
    this.redrawAnnotation(null);
  };

  private onRemoveScreenshot() {
    this.screenshot = null;
    this.rects = [];
    this.drawing = false;
    this.dragStart = null;
    this.hideShotPreview();
    this.shotBtn.classList.remove('active');
    this.shotBtn.textContent = this.s('screenshotBtn');
    this.setStatus('');
  }

  private onRetakeScreenshot() {
    this.onRemoveScreenshot();
    void this.onScreenshot();
  }

  private onClearMarks() {
    this.rects = [];
    this.drawing = false;
    this.dragStart = null;
    this.redrawAnnotation(null);
  }

  private async onAiDraft() {
    if (!this.elementInfo || !this.aiBtn) return;
    const aiBtn = this.aiBtn;
    aiBtn.disabled = true;
    this.setStatus(this.s('drafting'));
    try {
      const context = buildElementContext(this.elementInfo, this.pageUrl);
      const res = await fetch(`${this.cfg.endpoint}/api/inspect`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          repo: this.cfg.repo,
          project: this.cfg.project,
          elementInfo: this.elementInfo,
          context,
          note: this.noteInput.value.trim() || undefined,
          pageUrl: this.pageUrl,
        }),
      });
      const data = await res.json();
      if (data.skipped) {
        this.setStatus(this.s('aiNotEnabled'), 'err');
      } else if (data.draft) {
        this.aiDraft = data.draft;
        if (!this.noteInput.value.trim()) this.noteInput.value = data.draft;
        this.setStatus(this.s('aiDraftAdded'), 'ok');
      } else {
        this.setStatus(data.error || this.s('noDraft'), 'err');
      }
    } catch (err) {
      this.setStatus(err instanceof Error ? err.message : 'AI draft failed.', 'err');
    } finally {
      aiBtn.disabled = false;
    }
  }

  private async onSubmit() {
    if (!this.elementInfo) return;
    const note = this.noteInput.value.trim();
    if (!note && !this.aiDraft) {
      this.setStatus(this.s('noteRequired'), 'err');
      return;
    }
    this.submitBtn.disabled = true;
    this.setStatus(this.s('creating'));

    // Composite any drawn annotation rects onto the screenshot before sending.
    let screenshot = this.screenshot;
    if (screenshot && this.rects.length > 0 && this.annotateCanvas) {
      screenshot = await compositeAnnotation(
        screenshot,
        this.annotateCanvas.width,
        this.annotateCanvas.height,
        this.rects,
        this.accent,
      );
    }

    // Standalone snippet path: POST all feedback/inspection payloads through
    // one hosted collector endpoint. The loupe backend normalizes the payload
    // and creates the configured GitHub issue.
    const usesFeedback = !!screenshot;
    const path = '/api/collect';
    // Omit console errors entirely when capture is disabled via config.
    const consoleErrors = this.cfg.captureConsole ? getConsoleErrors() || undefined : undefined;
    // Omit failed network requests entirely when capture is disabled via
    // config, and send undefined (not an empty array) when none were captured.
    const capturedRequests = this.cfg.captureNetwork ? getFailedRequests() : [];
    const failedRequests = capturedRequests.length ? capturedRequests : undefined;
    const payload = usesFeedback
      ? {
          repo: this.cfg.repo,
          project: this.cfg.project,
          type: this.selectedType,
          screenshot: screenshot,
          description: note || this.aiDraft,
          url: this.pageUrl,
          browserInfo: navigator.userAgent,
          consoleErrors,
          failedRequests,
          elementInfo: this.elementInfo,
          pageUrl: this.pageUrl,
          userInstructions: note || this.aiDraft,
          hp: this.hpInput.value,
          ts: this.formOpenedAt,
        }
      : {
          repo: this.cfg.repo,
          project: this.cfg.project,
          type: this.selectedType,
          elementInfo: this.elementInfo,
          description: note || this.aiDraft,
          url: this.pageUrl,
          userInstructions: note || this.aiDraft,
          aiDraft: this.aiDraft || undefined,
          consoleErrors,
          failedRequests,
          pageUrl: this.pageUrl,
          hp: this.hpInput.value,
          ts: this.formOpenedAt,
        };

    try {
      const res = await fetch(`${this.cfg.endpoint}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success && data.issueUrl) {
        this.statusLine.className = 'status ok';
        this.statusLine.innerHTML = `Issue created — <a href="${data.issueUrl}" target="_blank" rel="noopener">#${data.issueNumber ?? 'view'}</a>`;
        this.submitBtn.textContent = this.s('doneBtn');
        setTimeout(() => this.reset(), 4000);
      } else if (data && data.code === 'repo_unwritable') {
        // The shared hosted endpoint can't write this repo (it only has a token
        // for its own demo repos). Show the helpful self-host guidance with a
        // README link, rather than a cryptic generic failure.
        this.showRepoUnwritable(data.error as string | undefined);
        this.submitBtn.disabled = false;
      } else {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
    } catch (err) {
      this.setStatus(err instanceof Error ? err.message : this.s('failed'), 'err');
      this.submitBtn.disabled = false;
    }
  }

  private setStatus(msg: string, kind?: 'ok' | 'err') {
    this.statusLine.className = `status${kind ? ' ' + kind : ''}`;
    this.statusLine.textContent = msg;
  }

  // Render the "this shared endpoint can't write your repo" guidance as a
  // multi-line, readable message with a link to the self-host docs.
  private showRepoUnwritable(serverMsg?: string) {
    const msg =
      serverMsg ||
      "Loupe's hosted endpoint can't create issues on this repo. This shared endpoint can only write to its own demo repos. Self-host Loupe with your own GITHUB_TOKEN, or use the dashboard for any public repo. Hosted multi-repo sign-in is coming soon.";
    this.statusLine.className = 'status err';
    // textContent first to neutralise the server string, then append a link.
    this.statusLine.textContent = '';
    const p = el('div');
    p.style.whiteSpace = 'pre-line';
    p.textContent = msg;
    this.statusLine.appendChild(p);
    const link = el('a');
    link.href = 'https://github.com/nicolasmertens/loupe#self-host';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = this.s('selfHostLink');
    this.statusLine.appendChild(link);
  }

  private reset() {
    this.stopPicking();
    this.state = 'idle';
    this.elementInfo = null;
    this.screenshot = null;
    this.aiDraft = '';
    this.hoveredEl = null;
    this.pointerEl = null;
    this.refineLevel = 0;
    this.rects = [];
    this.drawing = false;
    this.dragStart = null;
    this.hideShotPreview();
    this.panel.classList.remove('open');
    this.submitBtn.textContent = this.s('submitBtn');
    this.submitBtn.disabled = false;
    this.trigger.style.display = 'flex';
  }

  // ── Public programmatic API ──────────────────────────────────────
  // Exposed on window.Loupe so an embedding team can drive Loupe from their
  // own UI (e.g. a "Report a bug" button), typically with the floating
  // launcher suppressed via data-launcher="false". These reuse the exact
  // methods the launcher's click and the panel's close button call — no
  // duplicated logic.

  // Open Loupe: start the element-picker flow, just like clicking the
  // floating launcher. No-op if a flow is already in progress.
  open() {
    this.startPicking();
  }

  // Close Loupe: tear down the picker / panel and return to idle.
  close() {
    this.reset();
  }

  // Toggle Loupe open/closed based on the current state.
  toggle() {
    if (this.state === 'idle') this.startPicking();
    else this.reset();
  }
}

// ── Global JS API (window.Loupe) ───────────────────────────────────
// A stable open/close/toggle surface for embedding teams. A pre-init stub is
// installed the moment this script runs so calls made before the widget boots
// are queued (not thrown) and flushed once the single shared instance exists.

interface LoupeApi {
  open(): void;
  close(): void;
  toggle(): void;
}

type LoupeWindow = Window & { Loupe?: LoupeApi };

const pendingApiCalls: Array<keyof LoupeApi> = [];

function installApiStub() {
  const w = window as LoupeWindow;
  if (w.Loupe) return;
  w.Loupe = {
    open: () => void pendingApiCalls.push('open'),
    close: () => void pendingApiCalls.push('close'),
    toggle: () => void pendingApiCalls.push('toggle'),
  };
}

function installApi(instance: Loupe) {
  const w = window as LoupeWindow;
  const api: LoupeApi = {
    open: () => instance.open(),
    close: () => instance.close(),
    toggle: () => instance.toggle(),
  };
  w.Loupe = api;
  // Flush any calls queued against the pre-init stub, in order.
  for (const call of pendingApiCalls) api[call]();
  pendingApiCalls.length = 0;
}

function boot() {
  if ((window as unknown as { __loupe?: boolean }).__loupe) return;
  (window as unknown as { __loupe?: boolean }).__loupe = true;
  const cfg = readConfig();
  // Begin buffering console / JS errors before the launcher renders, so any
  // errors a page emits are available to attach to a feedback report. Skipped
  // entirely when data-capture-console="false" so the console is never patched.
  if (cfg.captureConsole) installConsoleCapture();
  // Begin observing failed fetch/XHR calls before the page makes them, so a
  // "dead button" (silent 500/403/CORS) is captured for the report. Skipped
  // entirely when data-capture-network="false" so fetch/XHR are never patched.
  if (cfg.captureNetwork) installNetworkCapture();
  const instance = new Loupe(cfg);
  // Replace the pre-init stub with the live API, flushing any queued calls.
  installApi(instance);
}

// Install the queuing stub immediately so window.Loupe.open()/close()/toggle()
// never throw, even when an embedding UI calls them before the widget boots.
installApiStub();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
