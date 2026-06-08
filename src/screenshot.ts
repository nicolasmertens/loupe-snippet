// Lean, dependency-free screenshot capture.
// Primary path: DOM serialization → SVG foreignObject → canvas (no permission
// prompt, no html2canvas). Falls back to getDisplayMedia (Screen Capture API)
// only when the primary path fails (e.g. tainted canvas from cross-origin content).
// Returns a base64 PNG (no data: prefix) or null if capture is unavailable.

// The Loupe widget host mounts in a shadow-DOM host with this attribute.
const LOUPE_HOST_SELECTOR = '[data-loupe-widget]';

// Prompt-free path: serializes the live DOM into an SVG <foreignObject>,
// renders it to a canvas, and returns a base64 PNG. Returns null if the
// canvas is tainted by cross-origin content (SecurityError from toDataURL)
// or if any step throws.
export async function captureViaDomSnapshot(
  excludeSelector = LOUPE_HOST_SELECTOR
): Promise<string | null> {
  try {
    const clone = document.documentElement.cloneNode(true) as Element;
    // Strip the Loupe widget host so the widget UI is absent from the shot.
    if (excludeSelector) {
      clone.querySelectorAll(excludeSelector).forEach((el) => el.remove());
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const svgStr = [
      `<svg xmlns="http://www.w3.org/2000/svg"`,
      ` xmlns:xhtml="http://www.w3.org/1999/xhtml"`,
      ` width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
      `<foreignObject width="${w}" height="${h}">`,
      new XMLSerializer().serializeToString(clone),
      `</foreignObject>`,
      `</svg>`,
    ].join('');

    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.scale(dpr, dpr);
          ctx.drawImage(img, 0, 0);
          // toDataURL throws SecurityError if the canvas is tainted.
          const b64 = canvas.toDataURL('image/png').split(',')[1] || null;
          resolve(b64);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  } catch {
    return null;
  }
}

export async function captureScreenshot(): Promise<string | null> {
  // Try the silent DOM-snapshot path first — no OS permission dialog.
  const snapshot = await captureViaDomSnapshot();
  if (snapshot !== null) return snapshot;

  // Fallback: prompt-based Screen Capture API (original behavior, kept intact).
  const md = navigator.mediaDevices;
  if (!md || typeof md.getDisplayMedia !== 'function') {
    return null;
  }
  let stream: MediaStream | null = null;
  try {
    stream = await md.getDisplayMedia({ video: true });
    const track = stream.getVideoTracks()[0];
    const video = document.createElement('video');
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0);
    track.stop();
    return canvas.toDataURL('image/png').split(',')[1] || null;
  } catch {
    // User cancelled the picker or capture failed — degrade gracefully.
    return null;
  } finally {
    if (stream) stream.getTracks().forEach((t) => t.stop());
  }
}
