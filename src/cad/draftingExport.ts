import type {
  DrawingSheetData,
  ProjectedViewResult,
} from '../types/drafting';
import { getSheetDimensionsMm } from './draftingEngine';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generate a real ASCII DXF (AutoCAD R12/2000 compatible) file with separate CAD layers:
 * VISIBLE, HIDDEN, CENTER, SECTION, HATCH, DIM, TEXT, TITLEBLOCK.
 */
export function buildDxfString(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): string {
  const { width, height } = getSheetDimensionsMm(sheet);
  const lines: string[] = [];
  const push = (...vals: (string | number)[]) => {
    for (const v of vals) lines.push(String(v));
  };
  const dxfLine = (x1: number, y1: number, x2: number, y2: number, layer: string) => {
    // Flip Y from sheet top-down to CAD bottom-up
    push(
      '0', 'LINE',
      '8', layer,
      '10', x1.toFixed(3), '20', (height - y1).toFixed(3), '30', '0',
      '11', x2.toFixed(3), '21', (height - y2).toFixed(3), '31', '0',
    );
  };
  const dxfText = (x: number, y: number, h: number, text: string, layer: string) => {
    push(
      '0', 'TEXT',
      '8', layer,
      '10', x.toFixed(3), '20', (height - y).toFixed(3), '30', '0',
      '40', h.toFixed(2),
      '1', text.replace(/[\r\n]+/g, ' '),
    );
  };

  // Header
  push('0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC');

  // Layer table
  push('0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '7');
  const layerDefs: [string, number, string][] = [
    ['VISIBLE', 7, 'CONTINUOUS'],
    ['HIDDEN', 8, 'DASHED'],
    ['CENTER', 1, 'CENTER'],
    ['SECTION', 3, 'CONTINUOUS'],
    ['HATCH', 9, 'CONTINUOUS'],
    ['DIM', 4, 'CONTINUOUS'],
    ['TITLEBLOCK', 7, 'CONTINUOUS'],
  ];
  for (const [name, color, ltype] of layerDefs) {
    push('0', 'LAYER', '2', name, '70', '0', '62', color, '6', ltype);
  }
  push('0', 'ENDTAB', '0', 'ENDSEC');

  // Entities
  push('0', 'SECTION', '2', 'ENTITIES');

  // Sheet border
  const m = 8;
  dxfLine(m, m, width - m, m, 'TITLEBLOCK');
  dxfLine(width - m, m, width - m, height - m, 'TITLEBLOCK');
  dxfLine(width - m, height - m, m, height - m, 'TITLEBLOCK');
  dxfLine(m, height - m, m, m, 'TITLEBLOCK');

  // Title block
  const tbW = Math.min(165, width * 0.42);
  const tbH = 42;
  const tbX = width - m - tbW;
  const tbY = height - m - tbH;
  dxfLine(tbX, tbY, width - m, tbY, 'TITLEBLOCK');
  dxfLine(tbX, tbY, tbX, height - m, 'TITLEBLOCK');
  dxfLine(tbX, tbY + 14, width - m, tbY + 14, 'TITLEBLOCK');
  dxfLine(tbX, tbY + 28, width - m, tbY + 28, 'TITLEBLOCK');
  dxfText(tbX + 4, tbY + 10, 4.5, sheet.title, 'TITLEBLOCK');
  dxfText(tbX + 4, tbY + 23, 3.2, `DWG: ${sheet.drawingNumber}  REV: ${sheet.revision}`, 'TITLEBLOCK');
  dxfText(tbX + 4, tbY + 36, 3.0, `${sheet.material}  |  SCALE ${sheet.scaleLabel}  |  ${sheet.sheetSize}`, 'TITLEBLOCK');

  // Projected views
  for (const viewInst of sheet.views) {
    const res = projectedViews.find((r) => r.viewId === viewInst.id);
    if (!res) continue;
    const sc = viewInst.scale;
    const bCx = (res.boundsMm.minX + res.boundsMm.maxX) * 0.5;
    const bCy = (res.boundsMm.minY + res.boundsMm.maxY) * 0.5;

    for (const ln of res.lines) {
      const x1 = viewInst.xMm + (ln.x1 - bCx) * sc;
      const y1 = viewInst.yMm - (ln.y1 - bCy) * sc;
      const x2 = viewInst.xMm + (ln.x2 - bCx) * sc;
      const y2 = viewInst.yMm - (ln.y2 - bCy) * sc;
      const layer =
        ln.layer === 'hidden'
          ? 'HIDDEN'
          : ln.layer === 'center'
            ? 'CENTER'
            : ln.layer === 'section'
              ? 'SECTION'
              : ln.layer === 'hatch'
                ? 'HATCH'
                : 'VISIBLE';
      dxfLine(x1, y1, x2, y2, layer);
    }

    const labelY = viewInst.yMm - (res.boundsMm.maxY - bCy) * sc - 5;
    dxfText(viewInst.xMm - 18, Math.max(m + 6, labelY), 3.2, `${viewInst.label} (${sc}:1)`, 'DIM');
  }

  // Annotations & dimensions
  for (const ann of sheet.annotations) {
    if (ann.p2) {
      dxfLine(ann.p1[0], ann.p1[1], ann.p2[0], ann.p2[1], 'DIM');
      const mx = (ann.p1[0] + ann.p2[0]) * 0.5;
      const my = (ann.p1[1] + ann.p2[1]) * 0.5;
      dxfText(mx, my - 2, 3.0, ann.text, 'DIM');
    } else {
      dxfText(ann.p1[0], ann.p1[1], 3.2, ann.text, 'DIM');
    }
  }

  push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\r\n');
}

export function exportDrawingDxf(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): void {
  const content = buildDxfString(sheet, projectedViews);
  downloadBlob(
    new Blob([content], { type: 'application/dxf' }),
    `${sheet.drawingNumber || 'drawing'}.dxf`,
  );
}

/** Build a clean, print-ready standalone SVG string representing the exact engineering sheet in mm. */
export function buildStandaloneSvgString(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): string {
  const { width, height } = getSheetDimensionsMm(sheet);
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const m = 8;
  const tbW = Math.min(165, width * 0.42);
  const tbH = 42;
  const tbX = width - m - tbW;
  const tbY = height - m - tbH;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="JetBrains Mono, monospace">`,
  );
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" />`);
  parts.push(
    `<rect x="${m}" y="${m}" width="${width - m * 2}" height="${height - m * 2}" fill="none" stroke="#111827" stroke-width="0.65" />`,
  );

  // Views
  for (const viewInst of sheet.views) {
    const res = projectedViews.find((r) => r.viewId === viewInst.id);
    if (!res) continue;
    const sc = viewInst.scale;
    const bCx = (res.boundsMm.minX + res.boundsMm.maxX) * 0.5;
    const bCy = (res.boundsMm.minY + res.boundsMm.maxY) * 0.5;

    parts.push(`<g data-view="${esc(viewInst.label)}">`);
    for (const ln of res.lines) {
      const x1 = (viewInst.xMm + (ln.x1 - bCx) * sc).toFixed(2);
      const y1 = (viewInst.yMm - (ln.y1 - bCy) * sc).toFixed(2);
      const x2 = (viewInst.xMm + (ln.x2 - bCx) * sc).toFixed(2);
      const y2 = (viewInst.yMm - (ln.y2 - bCy) * sc).toFixed(2);
      if (ln.layer === 'hidden') {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#64748b" stroke-width="0.28" stroke-dasharray="2.2 1.4" />`);
      } else if (ln.layer === 'center') {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0284c7" stroke-width="0.24" stroke-dasharray="5 1.4 0.8 1.4" />`);
      } else if (ln.layer === 'hatch') {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#475569" stroke-width="0.2" />`);
      } else if (ln.layer === 'section') {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0f172a" stroke-width="0.6" />`);
      } else {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0f172a" stroke-width="0.45" />`);
      }
    }
    if (viewInst.kind === 'detail') {
      const rr = (viewInst.detailRadiusMm ?? 45) * (viewInst.detailZoom ?? 2.2) * sc;
      parts.push(`<circle cx="${viewInst.xMm}" cy="${viewInst.yMm}" r="${rr.toFixed(2)}" fill="none" stroke="#0f172a" stroke-width="0.35" stroke-dasharray="2.5 1.5" />`);
    }
    const labelY = Math.max(m + 6, viewInst.yMm - (res.boundsMm.maxY - bCy) * sc - 4.5);
    parts.push(
      `<text x="${viewInst.xMm}" y="${labelY.toFixed(2)}" text-anchor="middle" font-size="3.4" font-weight="600" fill="#1e293b">${esc(viewInst.label)}</text>`,
    );
    parts.push('</g>');
  }

  // Annotations
  for (const ann of sheet.annotations) {
    const [x1, y1] = ann.p1;
    if (ann.kind === 'balloon') {
      parts.push(`<circle cx="${x1}" cy="${y1}" r="5.5" fill="#ffffff" stroke="#0878D1" stroke-width="0.4" />`);
      parts.push(`<text x="${x1}" y="${(y1 + 1.2).toFixed(2)}" text-anchor="middle" font-size="3.5" font-weight="700" fill="#0878D1">${esc(ann.balloonNumber || ann.text)}</text>`);
      if (ann.p2) {
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${ann.p2[0]}" y2="${ann.p2[1]}" stroke="#0878D1" stroke-width="0.32" />`);
      }
    } else if (ann.kind === 'gdt') {
      const w = 34;
      parts.push(`<rect x="${x1}" y="${y1 - 4.5}" width="${w}" height="7" fill="#ffffff" stroke="#0f172a" stroke-width="0.35" />`);
      parts.push(`<text x="${x1 + 2}" y="${y1 + 0.5}" font-size="3.2" fill="#0f172a">${esc(`${ann.gdtSymbol || '⌖'} | ${ann.tolerance || '0.05'} | ${ann.datumRef || 'A'}`)}</text>`);
    } else if (ann.p2) {
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${ann.p2[0]}" y2="${ann.p2[1]}" stroke="#0878D1" stroke-width="0.35" />`);
      const mx = (x1 + ann.p2[0]) * 0.5;
      const my = (y1 + ann.p2[1]) * 0.5 - 1.5;
      parts.push(`<text x="${mx.toFixed(2)}" y="${my.toFixed(2)}" text-anchor="middle" font-size="3.3" fill="#0878D1">${esc(ann.text)}</text>`);
    } else {
      parts.push(`<text x="${x1}" y="${y1}" font-size="3.4" fill="#0f172a">${esc(ann.text)}</text>`);
    }
  }

  // Title Block
  parts.push(`<rect x="${tbX}" y="${tbY}" width="${tbW}" height="${tbH}" fill="#f8fafc" stroke="#0f172a" stroke-width="0.55" />`);
  parts.push(`<line x1="${tbX}" y1="${tbY + 14}" x2="${width - m}" y2="${tbY + 14}" stroke="#0f172a" stroke-width="0.35" />`);
  parts.push(`<line x1="${tbX}" y1="${tbY + 28}" x2="${width - m}" y2="${tbY + 28}" stroke="#0f172a" stroke-width="0.35" />`);
  parts.push(`<line x1="${tbX + tbW * 0.55}" y1="${tbY + 14}" x2="${tbX + tbW * 0.55}" y2="${height - m}" stroke="#0f172a" stroke-width="0.35" />`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 5.2}" font-size="2.4" fill="#64748b">TUREBNEX ENGINEERING DRAWING</text>`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 11}" font-size="4.4" font-weight="700" fill="#0f172a">${esc(sheet.title)}</text>`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 18.5}" font-size="2.1" fill="#64748b">DWG NO. / REV</text>`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 24.5}" font-size="3.4" fill="#0f172a">${esc(sheet.drawingNumber)} · ${esc(sheet.revision)}</text>`);
  parts.push(`<text x="${tbX + tbW * 0.55 + 3}" y="${tbY + 18.5}" font-size="2.1" fill="#64748b">MATERIAL</text>`);
  parts.push(`<text x="${tbX + tbW * 0.55 + 3}" y="${tbY + 24.5}" font-size="3.1" fill="#0f172a">${esc(sheet.material)}</text>`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 32.5}" font-size="2.1" fill="#64748b">SHEET / SCALE</text>`);
  parts.push(`<text x="${tbX + 4}" y="${tbY + 38.5}" font-size="3.2" fill="#0f172a">${esc(sheet.sheetSize)} · ${esc(sheet.scaleLabel)}</text>`);
  parts.push(`<text x="${tbX + tbW * 0.55 + 3}" y="${tbY + 32.5}" font-size="2.1" fill="#64748b">TOLERANCE / PROJ</text>`);
  parts.push(`<text x="${tbX + tbW * 0.55 + 3}" y="${tbY + 38.5}" font-size="2.9" fill="#0f172a">${esc(sheet.generalTolerance)} (${sheet.projection === 'third-angle' ? '3rd' : '1st'})</text>`);

  // Revision table (top-right corner)
  if (sheet.revisions.length > 0) {
    const rw = Math.min(130, width * 0.34);
    const rx = width - m - rw;
    const ry = m;
    const rh = 6;
    parts.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh * (sheet.revisions.length + 1)}" fill="#ffffff" stroke="#0f172a" stroke-width="0.35" />`);
    parts.push(`<text x="${rx + 2}" y="${ry + 4.1}" font-size="2.3" font-weight="700" fill="#0f172a">REV   DATE        DESCRIPTION</text>`);
    sheet.revisions.forEach((r, idx) => {
      const yy = ry + rh * (idx + 1);
      parts.push(`<line x1="${rx}" y1="${yy}" x2="${rx + rw}" y2="${yy}" stroke="#94a3b8" stroke-width="0.25" />`);
      parts.push(`<text x="${rx + 2}" y="${yy + 4.1}" font-size="2.2" fill="#1e293b">${esc(`${r.rev}     ${r.date}  ${r.description.slice(0, 32)}`)}</text>`);
    });
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function exportDrawingSvg(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): void {
  const svg = buildStandaloneSvgString(sheet, projectedViews);
  downloadBlob(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    `${sheet.drawingNumber || 'drawing'}.svg`,
  );
}

async function renderSvgToCanvas(
  svgString: string,
  widthPx: number,
  heightPx: number,
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = widthPx;
      canvas.height = heightPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, widthPx, heightPx);
      ctx.drawImage(img, 0, 0, widthPx, heightPx);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize SVG drawing.'));
    };
    img.src = url;
  });
}

export async function exportDrawingPng(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): Promise<void> {
  const { width, height } = getSheetDimensionsMm(sheet);
  const pxPerMm = 6; // high-DPI readable export
  const wPx = Math.min(3600, Math.round(width * pxPerMm));
  const hPx = Math.min(2600, Math.round(height * pxPerMm));
  const svg = buildStandaloneSvgString(sheet, projectedViews);
  const canvas = await renderSvgToCanvas(svg, wPx, hPx);
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `${sheet.drawingNumber || 'drawing'}.png`);
  }, 'image/png');
}

/**
 * Minimal zero-dependency valid PDF 1.4 generator embedding a crisp JPEG canvas render
 * on an exact ISO-sized page (1 mm = 2.83464567 pt).
 */
export async function exportDrawingPdf(
  sheet: DrawingSheetData,
  projectedViews: ProjectedViewResult[],
): Promise<void> {
  const { width, height } = getSheetDimensionsMm(sheet);
  const pxPerMm = 5;
  const wPx = Math.min(3200, Math.round(width * pxPerMm));
  const hPx = Math.min(2400, Math.round(height * pxPerMm));
  const svg = buildStandaloneSvgString(sheet, projectedViews);
  const canvas = await renderSvgToCanvas(svg, wPx, hPx);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = dataUrl.split(',')[1] ?? '';
  const binStr = atob(base64);
  const jpgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) jpgBytes[i] = binStr.charCodeAt(i);

  const wPt = (width * 2.83464567).toFixed(2);
  const hPt = (height * 2.83464567).toFixed(2);

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;
  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );

  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`,
  );
  pushBytes(jpgBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(cursor);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefPos = cursor;
  pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`,
  );

  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  downloadBlob(new Blob([out], { type: 'application/pdf' }), `${sheet.drawingNumber || 'drawing'}.pdf`);
}
