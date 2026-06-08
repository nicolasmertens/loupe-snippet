'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, Pencil, ArrowRight, Type, Undo2, Mic, Square, Trash2, Send, Loader2 } from 'lucide-react';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type Step = 'idle' | 'capturing' | 'open' | 'submitting';
type Tool = 'draw' | 'arrow' | 'text';

interface DrawAction {
  type: 'draw' | 'arrow' | 'text';
  points?: { x: number; y: number }[];
  start?: { x: number; y: number };
  end?: { x: number; y: number };
  text?: string;
  position?: { x: number; y: number };
}

export function FeedbackWidget() {
  const [step, setStep] = useState<Step>('idle');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<Tool>('draw');
  const [description, setDescription] = useState('');
  const [actions, setActions] = useState<DrawAction[]>([]);
  const [currentAction, setCurrentAction] = useState<DrawAction | null>(null);
  const [textInputPos, setTextInputPos] = useState<{ x: number; y: number } | null>(null);
  const [textInputValue, setTextInputValue] = useState('');

  // Audio recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);

  // Console errors
  const consoleErrorsRef = useRef<string[]>([]);

  // Capture console errors
  useEffect(() => {
    const originalError = console.error;
    console.error = (...args: unknown[]) => {
      if (consoleErrorsRef.current.length < 10) {
        consoleErrorsRef.current.push(
          args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')
        );
      }
      originalError.apply(console, args);
    };

    const handleError = (e: ErrorEvent) => {
      if (consoleErrorsRef.current.length < 10) {
        consoleErrorsRef.current.push(`${e.message} (${e.filename}:${e.lineno})`);
      }
    };

    const handleRejection = (e: PromiseRejectionEvent) => {
      if (consoleErrorsRef.current.length < 10) {
        consoleErrorsRef.current.push(`Unhandled rejection: ${e.reason}`);
      }
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);

    return () => {
      console.error = originalError;
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  const captureScreenshot = useCallback(async () => {
    setStep('capturing');
    try {
      if (navigator.mediaDevices?.getDisplayMedia) {
        // Desktop: pixel-perfect screenshot via Screen Capture API
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const track = stream.getVideoTracks()[0];
        const canvas = document.createElement('canvas');
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')!.drawImage(video, 0, 0);
        track.stop();
        setScreenshotDataUrl(canvas.toDataURL('image/png'));
      } else {
        // Mobile (iOS Safari): DOM rendering fallback via html-to-image
        const dataUrl = await toPng(document.body, {
          cacheBust: true,
          filter: (node) => node.id !== 'feedback-widget-root',
        });
        setScreenshotDataUrl(dataUrl);
      }
      setStep('open');
    } catch (err) {
      console.error('Screenshot failed:', err);
      if ((err as Error).name !== 'NotAllowedError') {
        toast.error('Screenshot mislukt');
      }
      setStep('idle');
    }
  }, []);

  // Draw canvas whenever actions change
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const bgImage = bgImageRef.current;
    if (!canvas || !bgImage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height);

    const allActions = currentAction ? [...actions, currentAction] : actions;

    for (const action of allActions) {
      ctx.strokeStyle = '#ef4444';
      ctx.fillStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (action.type === 'draw' && action.points && action.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(action.points[0].x, action.points[0].y);
        for (let i = 1; i < action.points.length; i++) {
          ctx.lineTo(action.points[i].x, action.points[i].y);
        }
        ctx.stroke();
      } else if (action.type === 'arrow' && action.start && action.end) {
        const dx = action.end.x - action.start.x;
        const dy = action.end.y - action.start.y;
        const angle = Math.atan2(dy, dx);
        const headLen = 15;

        ctx.beginPath();
        ctx.moveTo(action.start.x, action.start.y);
        ctx.lineTo(action.end.x, action.end.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(action.end.x, action.end.y);
        ctx.lineTo(
          action.end.x - headLen * Math.cos(angle - Math.PI / 6),
          action.end.y - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(action.end.x, action.end.y);
        ctx.lineTo(
          action.end.x - headLen * Math.cos(angle + Math.PI / 6),
          action.end.y - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      } else if (action.type === 'text' && action.text && action.position) {
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(action.text, action.position.x, action.position.y);
      }
    }
  }, [actions, currentAction]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  // Load screenshot into canvas when dialog opens
  useEffect(() => {
    if (step === 'open' && screenshotDataUrl && canvasRef.current) {
      const img = new Image();
      img.onload = () => {
        bgImageRef.current = img;
        const canvas = canvasRef.current!;
        canvas.width = img.width;
        canvas.height = img.height;
        redrawCanvas();
      };
      img.src = screenshotDataUrl;
    }
  }, [step, screenshotDataUrl, redrawCanvas]);

  const getCanvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCanvasPos(e);
    if (activeTool === 'text') {
      // Commit any existing text first
      if (textInputPos && textInputValue.trim()) {
        setActions((prev) => [
          ...prev,
          { type: 'text', text: textInputValue.trim(), position: textInputPos },
        ]);
      }
      setTextInputPos(pos);
      setTextInputValue('');
      return;
    }
    if (activeTool === 'draw') {
      setCurrentAction({ type: 'draw', points: [pos] });
    } else if (activeTool === 'arrow') {
      setCurrentAction({ type: 'arrow', start: pos, end: pos });
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!currentAction) return;
    const pos = getCanvasPos(e);
    if (currentAction.type === 'draw') {
      setCurrentAction({
        ...currentAction,
        points: [...(currentAction.points || []), pos],
      });
    } else if (currentAction.type === 'arrow') {
      setCurrentAction({ ...currentAction, end: pos });
    }
  };

  const handleCanvasMouseUp = () => {
    if (currentAction) {
      setActions((prev) => [...prev, currentAction]);
      setCurrentAction(null);
    }
  };

  const commitText = () => {
    if (textInputPos && textInputValue.trim()) {
      setActions((prev) => [
        ...prev,
        { type: 'text', text: textInputValue.trim(), position: textInputPos },
      ]);
    }
    setTextInputPos(null);
    setTextInputValue('');
  };

  const undo = () => {
    setActions((prev) => prev.slice(0, -1));
  };

  // Audio recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        setAudioBlob(blob);
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingTime(0);

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => {
          if (prev >= 59) {
            stopRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      console.error('Microphone access denied:', err);
      toast.error('Geen toegang tot microfoon');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const removeAudio = () => {
    setAudioBlob(null);
    setRecordingTime(0);
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

  const handleSubmit = async () => {
    if (!canvasRef.current) return;
    setStep('submitting');

    try {
      const screenshotBase64 = canvasRef.current.toDataURL('image/png').split(',')[1];

      let audioBase64: string | undefined;
      if (audioBlob) {
        audioBase64 = await blobToBase64(audioBlob);
      }

      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          screenshot: screenshotBase64,
          audio: audioBase64,
          description: description || undefined,
          url: window.location.href,
          browserInfo: navigator.userAgent,
          consoleErrors: consoleErrorsRef.current.length
            ? consoleErrorsRef.current.join('\n')
            : undefined,
        }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success('Feedback verzonden!', {
          description: (
            <a
              href={result.issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Bekijk GitHub issue
            </a>
          ),
        });
        resetState();
      } else {
        throw new Error(result.error || 'Feedback verzenden mislukt');
      }
    } catch (err) {
      console.error('Feedback submit error:', err);
      toast.error('Feedback verzenden mislukt');
      setStep('open');
    }
  };

  const resetState = () => {
    setStep('idle');
    setScreenshotDataUrl(null);
    setActions([]);
    setCurrentAction(null);
    setDescription('');
    setAudioBlob(null);
    setRecordingTime(0);
    setTextInputPos(null);
    setTextInputValue('');
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  const isOpen = step === 'open' || step === 'submitting';

  return (
    <div id="feedback-widget-root">
      {/* Floating trigger button */}
      {step === 'idle' && (
        <button
          onClick={captureScreenshot}
          className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors"
          aria-label="Feedback geven"
        >
          <MessageSquarePlus className="h-5 w-5" />
        </button>
      )}

      {step === 'capturing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <Loader2 className="h-8 w-8 animate-spin text-white" />
        </div>
      )}

      {/* Single combined dialog */}
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open && step !== 'submitting') resetState();
        }}
      >
        <DialogContent className="max-w-[90vw] w-fit max-h-[95vh] overflow-auto p-6">
          <DialogHeader>
            <DialogTitle>Feedback</DialogTitle>
            <DialogDescription>
              Markeer het probleem op de screenshot en beschrijf het hieronder.
            </DialogDescription>
          </DialogHeader>

          {/* Toolbar */}
          <div className="flex items-center gap-1.5">
            <Button
              variant={activeTool === 'draw' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTool('draw')}
              disabled={step === 'submitting'}
            >
              <Pencil className="h-4 w-4 mr-1" />
              Tekenen
            </Button>
            <Button
              variant={activeTool === 'arrow' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTool('arrow')}
              disabled={step === 'submitting'}
            >
              <ArrowRight className="h-4 w-4 mr-1" />
              Pijl
            </Button>
            <Button
              variant={activeTool === 'text' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTool('text')}
              disabled={step === 'submitting'}
            >
              <Type className="h-4 w-4 mr-1" />
              Tekst
            </Button>
            <div className="w-px h-6 bg-border mx-1" />
            <Button
              variant="outline"
              size="sm"
              onClick={undo}
              disabled={actions.length === 0 || step === 'submitting'}
            >
              <Undo2 className="h-4 w-4 mr-1" />
              Undo
            </Button>
          </div>

          {/* Screenshot canvas */}
          <div ref={canvasContainerRef} className="relative">
            <canvas
              ref={canvasRef}
              className={cn(
                "w-full cursor-crosshair border rounded",
                step === 'submitting' && "pointer-events-none opacity-75"
              )}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
            />
            {textInputPos && canvasRef.current && (
              <input
                type="text"
                autoFocus
                value={textInputValue}
                onChange={(e) => setTextInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitText();
                  if (e.key === 'Escape') {
                    setTextInputPos(null);
                    setTextInputValue('');
                  }
                }}
                onBlur={commitText}
                className="absolute bg-white/80 text-red-500 font-bold text-lg px-1 border border-red-500 rounded outline-none min-w-[120px]"
                style={{
                  left: `${(textInputPos.x / canvasRef.current.width) * 100}%`,
                  top: `${(textInputPos.y / canvasRef.current.height) * 100}%`,
                  transform: 'translateY(-100%)',
                }}
              />
            )}
          </div>

          {/* Description + audio + submit */}
          <div className="flex gap-3 items-start">
            <div className="flex-1">
              <Textarea
                placeholder="Beschrijf het probleem (optioneel)..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                disabled={step === 'submitting'}
              />
            </div>

            {/* Audio */}
            <div className="flex items-center gap-2 pt-1">
              {!audioBlob && !isRecording && (
                <Button
                  variant="outline"
                  size="icon"
                  onClick={startRecording}
                  disabled={step === 'submitting'}
                  title="Audio opnemen"
                >
                  <Mic className="h-4 w-4" />
                </Button>
              )}
              {isRecording && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-sm font-mono tabular-nums">{formatTime(recordingTime)}</span>
                  <Button variant="destructive" size="icon" onClick={stopRecording} className="h-8 w-8">
                    <Square className="h-3 w-3" />
                  </Button>
                </div>
              )}
              {audioBlob && !isRecording && (
                <div className="flex items-center gap-1">
                  <audio
                    src={URL.createObjectURL(audioBlob)}
                    controls
                    className="h-8 max-w-[180px]"
                  />
                  <Button variant="ghost" size="icon" onClick={removeAudio} className="h-8 w-8">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {/* Submit */}
              <Button onClick={handleSubmit} disabled={step === 'submitting'}>
                {step === 'submitting' ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Send className="h-4 w-4 mr-1" />
                )}
                Verzenden
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
