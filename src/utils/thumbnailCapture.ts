/**
 * Captures a compact 320x200 JPEG thumbnail from the active workspace canvas
 * (Three.js 3D viewport or 2D Sketch canvas) for project cards and recent lists.
 */
export function captureActiveWorkspaceThumbnail(bgHex = '#071426'): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const main = document.querySelector('main');
    if (!main) return undefined;
    const canvases = Array.from(main.querySelectorAll('canvas'));
    let bestCanvas: HTMLCanvasElement | null = null;
    let bestArea = 0;

    for (const c of canvases) {
      const rect = c.getBoundingClientRect();
      const area = rect.width * rect.height;
      if (area > bestArea && c.width > 0 && c.height > 0) {
        bestArea = area;
        bestCanvas = c;
      }
    }

    if (!bestCanvas || bestArea < 4000) return undefined;

    const thumbW = 320;
    const thumbH = 200;
    const out = document.createElement('canvas');
    out.width = thumbW;
    out.height = thumbH;
    const ctx = out.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, thumbW, thumbH);

    const srcAspect = bestCanvas.width / bestCanvas.height;
    const dstAspect = thumbW / thumbH;
    let drawW = thumbW;
    let drawH = thumbH;
    let dx = 0;
    let dy = 0;
    if (srcAspect > dstAspect) {
      drawH = thumbW / srcAspect;
      dy = (thumbH - drawH) / 2;
    } else {
      drawW = thumbH * srcAspect;
      dx = (thumbW - drawW) / 2;
    }

    ctx.drawImage(bestCanvas, dx, dy, drawW, drawH);
    const dataUrl = out.toDataURL('image/jpeg', 0.74);
    return dataUrl.startsWith('data:image/jpeg') ? dataUrl : undefined;
  } catch {
    return undefined;
  }
}
