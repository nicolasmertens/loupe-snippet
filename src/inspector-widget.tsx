'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  HelpCircle,
  Send,
  Github,
  Rocket,
  Loader2,
  Calculator,
  Pencil,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface ElementInfo {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  dataAttributes: Record<string, string>;
  parentPath: string;
  href?: string;
  src?: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

type InspectorState = 'idle' | 'inspecting' | 'selecting' | 'chatting';

interface QuickAction {
  icon: typeof Calculator;
  label: string;
  prompt: string;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    icon: Calculator,
    label: 'How is this calculated?',
    prompt:
      'Explain how this value is calculated. What numbers go into it and what formula or logic produces the result?',
  },
  {
    icon: Pencil,
    label: 'Where can I edit this?',
    prompt:
      'Where in the app can I change or update this value? Walk me through the navigation steps.',
  },
  {
    icon: HelpCircle,
    label: 'What does this mean?',
    prompt:
      'Explain what this element shows and why it matters. What business concept does it represent?',
  },
  {
    icon: AlertTriangle,
    label: 'Something seems wrong',
    prompt:
      'This value looks incorrect or unexpected. What could cause it to be wrong? What should I check?',
  },
];

function captureElementInfo(el: Element): ElementInfo {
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
  for (const attr of el.attributes) {
    if (attr.name.startsWith('data-')) {
      dataAttributes[attr.name] = attr.value;
    }
  }

  return {
    tagName: el.tagName.toLowerCase(),
    id: el.id || '',
    className: typeof el.className === 'string' ? el.className : '',
    textContent: (el.textContent || '').trim().slice(0, 300),
    dataAttributes,
    parentPath: path.join(' > '),
    href: (el as HTMLAnchorElement).href || undefined,
    src: (el as HTMLImageElement).src || undefined,
  };
}

/** Build the full technical context sent to the API (never shown to user) */
function buildElementContext(info: ElementInfo, pageUrl: string): string {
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
  return lines.join('\n');
}

/** Human-readable page path from URL */
function readablePagePath(pageUrl: string): string {
  try {
    const url = new URL(pageUrl);
    const parts = url.pathname
      .split('/')
      .filter(Boolean)
      .map((p) => decodeURIComponent(p));
    if (parts.length === 0) return 'Home';
    return parts
      .map((p) => {
        // Capitalize first letter, replace hyphens with spaces
        const clean = p.replace(/-/g, ' ');
        return clean.charAt(0).toUpperCase() + clean.slice(1);
      })
      .join(' / ');
  } catch {
    return pageUrl;
  }
}

export function InspectorWidget() {
  const [state, setState] = useState<InspectorState>('idle');
  const [elementInfo, setElementInfo] = useState<ElementInfo | null>(null);
  const [elementContext, setElementContext] = useState<string>('');
  const [pageUrl, setPageUrl] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isCreatingIssue, setIsCreatingIssue] = useState(false);
  const [issueInstructions, setIssueInstructions] = useState('');
  const [showIssueSection, setShowIssueSection] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inspectFnRef = useRef<((info: ElementInfo) => void) | null>(null);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Stream AI response
  const streamAI = useCallback(
    async (contextMsg: string, userQuestion: string, prevMessages: Message[]) => {
      setIsStreaming(true);
      abortRef.current = new AbortController();

      try {
        // Build API messages: context (hidden) + visible conversation
        const apiMessages = [
          { role: 'user' as const, content: contextMsg },
          {
            role: 'assistant' as const,
            content:
              'I understand the element context. What would you like to know?',
          },
          ...prevMessages.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user' as const, content: userQuestion },
        ];

        const response = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            elementInfo,
            messages: apiMessages,
            pageUrl,
          }),
          signal: abortRef.current.signal,
        });

        if (!response.ok) {
          throw new Error((await response.text()) || 'AI request failed');
        }

        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let text = '';

        // Add user question + empty assistant message to visible chat
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: userQuestion },
          { role: 'assistant', content: '' },
        ]);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          text += decoder.decode(value, { stream: true });
          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = { role: 'assistant', content: text };
            return updated;
          });
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          toast.error(err.message || 'Failed to get AI response');
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [elementInfo, pageUrl]
  );

  // When element is clicked, go to selecting (not chatting)
  const inspectElement = useCallback((info: ElementInfo) => {
    const url = window.location.href;
    setElementInfo(info);
    setElementContext(buildElementContext(info, url));
    setPageUrl(url);
    setMessages([]);
    setInput('');
    setIssueInstructions('');
    setShowIssueSection(false);
    setState('selecting');
  }, []);

  // Handle quick action button click
  const handleQuickAction = useCallback(
    async (action: QuickAction) => {
      setState('chatting');
      await streamAI(elementContext, action.prompt, []);
    },
    [elementContext, streamAI]
  );

  // Handle custom question from selecting state
  const handleCustomQuestion = useCallback(async () => {
    if (!input.trim()) return;
    const question = input;
    setInput('');
    setState('chatting');
    await streamAI(elementContext, question, []);
  }, [input, elementContext, streamAI]);

  // Keep ref in sync
  inspectFnRef.current = inspectElement;

  // Inspector mode: event listeners + highlight elements
  useEffect(() => {
    if (state !== 'inspecting') return;

    const highlight = document.createElement('div');
    highlight.style.cssText =
      'position:fixed;pointer-events:none;z-index:99998;border:2px solid #3b82f6;background:rgba(59,130,246,0.08);border-radius:4px;transition:all 50ms ease-out;display:none';
    document.body.appendChild(highlight);

    const label = document.createElement('div');
    label.style.cssText =
      'position:fixed;pointer-events:none;z-index:99999;background:#3b82f6;color:white;font-size:11px;padding:2px 8px;border-radius:4px;font-family:ui-monospace,monospace;display:none;white-space:nowrap';
    document.body.appendChild(label);

    const banner = document.createElement('div');
    banner.style.cssText =
      'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:99999;background:#1e293b;color:white;font-size:14px;padding:8px 24px;border-radius:8px;font-family:system-ui;box-shadow:0 4px 12px rgba(0,0,0,0.3)';
    banner.textContent = 'Click any element to inspect \u00b7 Esc to cancel';
    document.body.appendChild(banner);

    document.body.style.cursor = 'crosshair';

    let hoveredEl: Element | null = null;

    const onMouseMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === highlight || el === label || el === banner) return;
      if (el.closest('[data-inspector-widget]')) return;
      hoveredEl = el;

      const rect = el.getBoundingClientRect();
      highlight.style.display = 'block';
      highlight.style.top = `${rect.top - 2}px`;
      highlight.style.left = `${rect.left - 2}px`;
      highlight.style.width = `${rect.width + 4}px`;
      highlight.style.height = `${rect.height + 4}px`;

      const tag = el.tagName.toLowerCase();
      const slot = el.getAttribute('data-slot');
      label.textContent = slot ? `${tag} [${slot}]` : tag;
      label.style.display = 'block';
      label.style.top = `${Math.max(0, rect.top - 24)}px`;
      label.style.left = `${rect.left}px`;
    };

    const handleClick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (hoveredEl) {
        const info = captureElementInfo(hoveredEl);
        inspectFnRef.current?.(info);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setState('idle');
      }
    };

    const prevent = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('mousedown', prevent, true);
    document.addEventListener('mouseup', prevent, true);
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('mousedown', prevent, true);
      document.removeEventListener('mouseup', prevent, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.cursor = '';
      highlight.remove();
      label.remove();
      banner.remove();
    };
  }, [state]);

  // Follow-up message in chat
  const sendMessage = async () => {
    if (!input.trim() || isStreaming || !elementContext) return;
    const question = input;
    setInput('');
    await streamAI(elementContext, question, messages);
  };

  const createIssue = async (andStart = false) => {
    setIsCreatingIssue(true);
    try {
      const response = await fetch('/api/inspect/issue', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          elementInfo,
          messages,
          pageUrl,
          userInstructions: issueInstructions.trim() || undefined,
          andStart,
        }),
      });
      const data = await response.json();

      if (data.success && data.issueUrl) {
        if (andStart) {
          toast.success('Issue created — session starting shortly', {
            description: `#${data.issueNumber} — Claude will pick this up automatically`,
            action: {
              label: 'Open issue',
              onClick: () => window.open(data.issueUrl, '_blank'),
            },
          });
        } else {
          toast.success('Issue created', {
            description: data.issueUrl,
            action: {
              label: 'Open',
              onClick: () => window.open(data.issueUrl, '_blank'),
            },
          });
        }
        handleClose();
      } else {
        throw new Error(data.error || 'Failed to create issue');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create issue');
      setIsCreatingIssue(false);
    }
  };

  const handleClose = () => {
    if (abortRef.current) abortRef.current.abort();
    setState('idle');
    setElementInfo(null);
    setElementContext('');
    setPageUrl('');
    setMessages([]);
    setInput('');
    setIssueInstructions('');
    setShowIssueSection(false);
    setIsStreaming(false);
  };

  const handleBack = () => {
    if (abortRef.current) abortRef.current.abort();
    setMessages([]);
    setInput('');
    setIsStreaming(false);
    setState('selecting');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (state === 'selecting') {
        handleCustomQuestion();
      } else {
        sendMessage();
      }
    }
  };

  const truncatedText = elementInfo?.textContent
    ? elementInfo.textContent.length > 120
      ? elementInfo.textContent.slice(0, 120) + '...'
      : elementInfo.textContent
    : null;

  return (
    <div data-inspector-widget>
      {/* "?" trigger button */}
      {state === 'idle' && (
        <button
          onClick={() => setState('inspecting')}
          className="fixed bottom-6 right-20 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors"
          aria-label="Inspect element"
        >
          <HelpCircle className="h-5 w-5" />
        </button>
      )}

      {/* Selecting dialog — quick actions after clicking an element */}
      <Dialog
        open={state === 'selecting'}
        onOpenChange={(open) => {
          if (!open) handleClose();
        }}
      >
        <DialogContent className="max-w-md p-0 gap-0">
          <DialogHeader className="px-6 py-4 border-b">
            <DialogTitle className="text-sm font-medium">
              Element Inspector
            </DialogTitle>
          </DialogHeader>

          <div className="px-6 py-4 space-y-4">
            {/* Zone 1: Element Preview */}
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">You clicked on:</p>
              {truncatedText ? (
                <p className="text-sm font-medium">
                  &ldquo;{truncatedText}&rdquo;
                </p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  (empty element)
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {readablePagePath(pageUrl)}
              </p>
            </div>

            {/* Zone 2: Quick Actions */}
            <div className="grid grid-cols-2 gap-2">
              {QUICK_ACTIONS.map((action) => (
                <Button
                  key={action.label}
                  variant="outline"
                  size="sm"
                  className="h-auto py-2.5 px-3 justify-start text-left text-xs"
                  onClick={() => handleQuickAction(action)}
                >
                  <action.icon className="h-3.5 w-3.5 mr-2 shrink-0" />
                  {action.label}
                </Button>
              ))}
            </div>

            {/* Custom question */}
            <div className="flex gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Or ask your own question..."
                rows={1}
                className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <Button
                size="icon"
                onClick={handleCustomQuestion}
                disabled={!input.trim()}
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>

            {/* Zone 3: Quick Issue */}
            <div className="border-t pt-3 space-y-3">
              <button
                onClick={() => setShowIssueSection((v) => !v)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                {showIssueSection ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
                Or request a change directly
              </button>

              {showIssueSection && (
                <div className="space-y-2">
                  <textarea
                    value={issueInstructions}
                    onChange={(e) => setIssueInstructions(e.target.value)}
                    placeholder="Describe what you want changed..."
                    rows={3}
                    className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => createIssue(false)}
                      disabled={isCreatingIssue}
                      className="flex-1"
                    >
                      <Github className="h-3.5 w-3.5 mr-1.5" />
                      Create Issue
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => createIssue(true)}
                      disabled={isCreatingIssue}
                      className="flex-1"
                    >
                      <Rocket className="h-3.5 w-3.5 mr-1.5" />
                      Create & Start
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Chat dialog */}
      <Dialog
        open={state === 'chatting'}
        onOpenChange={(open) => {
          if (!open) handleClose();
        }}
      >
        <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0 gap-0">
          <DialogHeader className="px-6 py-4 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <button
                onClick={handleBack}
                className="p-1 -ml-1 rounded hover:bg-muted transition-colors"
                aria-label="Back to actions"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              Element Inspector
              {truncatedText && (
                <span className="text-xs text-muted-foreground font-normal truncate max-w-[300px]">
                  &mdash; &ldquo;{truncatedText.slice(0, 60)}
                  {truncatedText.length > 60 ? '...' : ''}&rdquo;
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 min-h-0">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={cn(
                  'flex',
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                )}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-lg px-4 py-2.5 text-sm',
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted'
                  )}
                >
                  <div className="whitespace-pre-wrap break-words">
                    {msg.content}
                  </div>
                  {msg.role === 'assistant' &&
                    i === messages.length - 1 &&
                    isStreaming && (
                      <span className="inline-block w-1.5 h-4 bg-current animate-pulse ml-0.5 align-text-bottom" />
                    )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Input + Actions */}
          <div className="border-t px-6 py-3 shrink-0 space-y-3">
            <div className="flex gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a follow-up question..."
                disabled={isStreaming}
                rows={1}
                className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
              />
              <Button
                size="icon"
                onClick={sendMessage}
                disabled={isStreaming || !input.trim()}
              >
                {isStreaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Issue creation in chat view */}
            <div className="space-y-2">
              <textarea
                value={issueInstructions}
                onChange={(e) => setIssueInstructions(e.target.value)}
                placeholder="Instructions for the issue (optional)..."
                rows={2}
                className="w-full resize-none rounded-md border bg-background px-3 py-2 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => createIssue(false)}
                  disabled={isCreatingIssue || isStreaming}
                  className="flex-1"
                >
                  <Github className="h-3.5 w-3.5 mr-1.5" />
                  Create Issue
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => createIssue(true)}
                  disabled={isCreatingIssue || isStreaming}
                  className="flex-1"
                >
                  <Rocket className="h-3.5 w-3.5 mr-1.5" />
                  Create & Start
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
