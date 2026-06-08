// Annotation helpers for the screenshot preview: coordinate scaling, rect
// drawing, and compositing highlight rectangles onto the full-resolution image.

export interface Rect { x: number; y: number; w: number; h: number; }

// 5 MB character cap — base64 chars are roughly bytes, keeping payloads sane.
export const MAX_SCREENSHOT_B64 = 5 * 1024 * 1024;

// Normalise a rect so that width and height are always positive. Needed when
// the user drags right-to-left or bottom-to-top (negative deltas).
export function normalizeRect(r: Rect): Rect {
  return {
    x: r.w >= 0 ? r.x : r.x + r.w,
    y: r.h >= 0 ? r.y : r.y + r.h,
    w: Math.abs(r.w),
    h: Math.abs(r.h),
  };
}

// Scale rects from preview-display coordinates to the image's natural pixel
// coordinates. Each axis scales independently so non-square previews work.
export function scaleRects(
  rects: Rect[],
  displayW: number,
  displayH: number,
  naturalW: number,
  naturalH: number,
): Rect[] {
  if (!displayW || !displayH) return rects;
  const sx = naturalW / displayW;
  const sy = naturalH / displayH;
  return rects.map(({ x, y, w, h }) => ({
    x: Math.round(x * sx),
    y: Math.round(y * sy),
    w: Math.round(w * sx),
    h: Math.round(h * sy),
  }));
}

function hexToRgba(hex: string, alpha: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function drawRects(ctx: CanvasRenderingContext2D, rects: Rect[], accent: string): void {
  for (const { x, y, w, h } of rects) {
    if (!w || !h) continue;
    ctx.fillStyle = hexToRgba(accent, 0.25);
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
  }
}

// Composite the base64 screenshot with the highlight rects drawn on top at
// natural resolution. Falls back to JPEG q=0.85 if the PNG exceeds the cap,
// and falls back to the un-annotated original if both exceed it.
export function compositeAnnotation(
  base64: string,
  displayW: number,
  displayH: number,
  rects: Rect[],
  accent: string,
): Promise<string> {
  if (!rects.length) return Promise.resolve(base64);
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) { resolve(base64); return; }
      ctx.drawImage(img, 0, 0);
      drawRects(ctx, scaleRects(rects, displayW, displayH, img.naturalWidth, img.naturalHeight), accent);
      let out = c.toDataURL('image/png').split(',')[1] || '';
      if (out.length <= MAX_SCREENSHOT_B64) { resolve(out); return; }
      out = c.toDataURL('image/jpeg', 0.85).split(',')[1] || '';
      if (out.length <= MAX_SCREENSHOT_B64) { resolve(out); return; }
      resolve(base64);
    };
    img.onerror = () => resolve(base64);
    img.src = `data:image/png;base64,${base64}`;
  });
}
