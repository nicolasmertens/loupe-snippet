// Console / JS-error capture buffer.
//
// Installed once at widget init, this patches console.error/console.warn and
// listens for window 'error' + 'unhandledrejection' so that any errors a page
// emits are kept in a small ring buffer. When a feedback report is filed the
// formatted buffer rides along in the request payload (consoleErrors), giving
// the resulting GitHub issue the runtime context a screenshot can't show.
//
// Bounded by design: at most ~30 entries, each message truncated to ~500 chars,
// and the formatted payload capped at ~8KB so we never bloat a request.

import { redact } from './redact.ts';

const MAX_ENTRIES = 30;
const MAX_ENTRY_CHARS = 500;
const MAX_PAYLOAD_CHARS = 8 * 1024;

interface Entry {
  ts: number;
  msg: string;
}

const buffer: Entry[] = [];
let installed = false;

// Render an arbitrary console/error argument list into a single string.
function formatArgs(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return a.stack || `${a.name}: ${a.message}`;
      if (typeof a === 'string') return a;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}

// Append one entry, truncating the message and trimming the ring buffer.
function record(level: string, message: string): void {
  const truncated =
    message.length > MAX_ENTRY_CHARS ? message.slice(0, MAX_ENTRY_CHARS) + '…' : message;
  buffer.push({ ts: Date.now(), msg: `[${level}] ${truncated}` });
  while (buffer.length > MAX_ENTRIES) buffer.shift();
}

// Patch the console + register window listeners. Idempotent: calling more than
// once is a no-op, so it's safe to invoke from widget init unconditionally.
export function installConsoleCapture(): void {
  if (installed) return;
  installed = true;

  if (typeof console !== 'undefined') {
    const origError = console.error?.bind(console);
    const origWarn = console.warn?.bind(console);
    console.error = (...args: unknown[]) => {
      record('error', formatArgs(args));
      origError?.(...args);
    };
    console.warn = (...args: unknown[]) => {
      record('warn', formatArgs(args));
      origWarn?.(...args);
    };
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('error', (e: ErrorEvent) => {
      const msg = e.error instanceof Error ? e.error.stack || e.error.message : e.message;
      record('error', msg || 'Unknown error');
    });
    window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      const msg =
        reason instanceof Error ? reason.stack || reason.message : String(reason);
      record('unhandledrejection', msg || 'Unhandled rejection');
    });
  }
}

// Return the captured errors as a single formatted block (one entry per line,
// oldest first, each prefixed with an ISO timestamp). Returns '' when empty so
// callers can do `getConsoleErrors() || undefined`. The block is capped at
// ~8KB, keeping the most recent output if it would overflow.
export function getConsoleErrors(): string {
  if (buffer.length === 0) return '';
  // Redact secrets / PII from each captured line client-side, BEFORE the
  // formatted block is attached to a (possibly public) GitHub issue body.
  const lines = buffer.map((e) => redact(`${new Date(e.ts).toISOString()} ${e.msg}`));
  let out = lines.join('\n');
  if (out.length > MAX_PAYLOAD_CHARS) {
    out = out.slice(out.length - MAX_PAYLOAD_CHARS);
  }
  return out;
}
