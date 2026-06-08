// Failed-network-request capture buffer.
//
// Installed once at widget init, this monkey-patches window.fetch and
// XMLHttpRequest (open/send) so that any FAILED HTTP call a page makes is kept
// in a small ring buffer. A request is "failed" when it throws/rejects (network
// error / CORS / DNS) OR resolves with an HTTP status >= 400. When a feedback
// report is filed the buffer rides along in the request payload
// (failedRequests), giving the resulting GitHub issue the single most useful
// repro signal a "dead button" (silent 500/403/CORS) can leave behind — one
// that produces NO console error today.
//
// Mirrors the console-capture architecture: bounded ring buffer, client-side
// redaction of each URL before it leaves the browser, idempotent install, and a
// getter that returns the snapshot for the payload.
//
// Defensive by design: the patches never throw into the host page, preserve the
// original fetch/XHR return values and resolve/reject behaviour exactly (they
// only OBSERVE, never swallow), and a double install is a no-op.

import { redact } from './redact.ts';

const MAX_ENTRIES = 20;

export interface FailedRequest {
  method: string;
  url: string;
  // Numeric HTTP status for a >= 400 response, or the string 'network error'
  // when the request threw / rejected (CORS, DNS, connection refused, abort).
  status: number | 'network error';
  ts: number;
}

const buffer: FailedRequest[] = [];
let installed = false;

// Append one failed request, redacting its URL (URLs carry tokens / query
// secrets) BEFORE it is stored, and trimming the ring buffer to its cap.
function record(method: string, url: string, status: number | 'network error'): void {
  try {
    buffer.push({
      method: (method || 'GET').toUpperCase(),
      url: redact(String(url || '')),
      status,
      ts: Date.now(),
    });
    while (buffer.length > MAX_ENTRIES) buffer.shift();
  } catch {
    // Never let capture bookkeeping throw into the host page.
  }
}

// Pull the method + URL out of the polymorphic fetch() arguments. fetch accepts
// a string, a URL, or a Request object; the method may live on the Request or
// the init bag and defaults to GET.
function describeFetch(input: unknown, init?: { method?: string }): { method: string; url: string } {
  let method = 'GET';
  let url = '';
  try {
    if (typeof input === 'string') url = input;
    else if (input instanceof URL) url = input.href;
    else if (input && typeof input === 'object' && 'url' in input) {
      url = String((input as { url: unknown }).url ?? '');
      const m = (input as { method?: unknown }).method;
      if (typeof m === 'string' && m) method = m;
    }
    if (init && typeof init === 'object' && typeof init.method === 'string' && init.method) {
      method = init.method;
    }
  } catch {
    // fall back to the defaults
  }
  return { method, url };
}

// Patch window.fetch + XMLHttpRequest. Idempotent: calling more than once is a
// no-op, so it's safe to invoke from widget init.
export function installNetworkCapture(): void {
  if (installed) return;
  installed = true;

  // ── fetch ────────────────────────────────────────────────────────────
  try {
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const origFetch = window.fetch.bind(window);
      window.fetch = function patchedFetch(
        this: unknown,
        ...args: Parameters<typeof fetch>
      ): ReturnType<typeof fetch> {
        const { method, url } = describeFetch(args[0], args[1] as { method?: string } | undefined);
        // Call through to the real fetch and return ITS promise untouched, so
        // the caller sees the exact same resolve/reject. We attach an observer
        // on a separate `.then` chain (it does not swallow rejections from the
        // returned promise).
        const promise = origFetch(...args);
        try {
          promise.then(
            (resp) => {
              try {
                if (resp && typeof resp.status === 'number' && resp.status >= 400) {
                  record(method, url, resp.status);
                }
              } catch {
                /* ignore */
              }
            },
            () => {
              record(method, url, 'network error');
            },
          );
        } catch {
          /* ignore */
        }
        return promise;
      } as typeof fetch;
    }
  } catch {
    /* leave fetch unpatched on any unexpected failure */
  }

  // ── XMLHttpRequest ─────────────────────────────────────────────────────
  try {
    if (
      typeof XMLHttpRequest !== 'undefined' &&
      XMLHttpRequest.prototype &&
      typeof XMLHttpRequest.prototype.open === 'function' &&
      typeof XMLHttpRequest.prototype.send === 'function'
    ) {
      const proto = XMLHttpRequest.prototype;
      const origOpen = proto.open;
      const origSend = proto.send;

      proto.open = function patchedOpen(
        this: XMLHttpRequest & { __loupeMethod?: string; __loupeUrl?: string },
        method: string,
        url: string | URL,
        ...rest: unknown[]
      ) {
        try {
          this.__loupeMethod = method;
          this.__loupeUrl = typeof url === 'string' ? url : (url && url.href) || '';
        } catch {
          /* ignore */
        }
        return (origOpen as (...a: unknown[]) => unknown).apply(this, [method, url, ...rest]);
      } as typeof proto.open;

      proto.send = function patchedSend(
        this: XMLHttpRequest & { __loupeMethod?: string; __loupeUrl?: string },
        ...args: unknown[]
      ) {
        try {
          this.addEventListener('loadend', () => {
            try {
              const status = this.status;
              // status 0 on loadend means the request never completed at the
              // HTTP level: network error / CORS / DNS / abort.
              if (status === 0) {
                record(this.__loupeMethod || 'GET', this.__loupeUrl || '', 'network error');
              } else if (status >= 400) {
                record(this.__loupeMethod || 'GET', this.__loupeUrl || '', status);
              }
            } catch {
              /* ignore */
            }
          });
        } catch {
          /* ignore */
        }
        return (origSend as (...a: unknown[]) => unknown).apply(this, args);
      } as typeof proto.send;
    }
  } catch {
    /* leave XHR unpatched on any unexpected failure */
  }
}

// Return a snapshot of the captured failed requests (oldest first). URLs are
// already redacted at record time. Returns a fresh array (empty when nothing
// was captured) so callers can do `getFailedRequests().length ? … : undefined`.
export function getFailedRequests(): FailedRequest[] {
  return buffer.slice();
}
