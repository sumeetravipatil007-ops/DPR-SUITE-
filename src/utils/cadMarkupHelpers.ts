import { CadPoint } from '../types/cad';
import { CadMarkup } from '../types/cadMarkup';
import { distanceBetween } from './cadGeometry';

/**
 * Generates points for a rectangular revision cloud with scalloped arcs.
 */
export function generateRevisionCloud(
  start: CadPoint,
  end: CadPoint,
  scallopSize = 0.5
): { cx: number; cy: number; r: number; sAngle: number; eAngle: number }[] {
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);
  const width = maxX - minX;
  const height = maxY - minY;

  if (width <= 0.01 || height <= 0.01) return [];

  const scallops: { cx: number; cy: number; r: number; sAngle: number; eAngle: number }[] = [];
  const arcR = Math.max(0.15, Math.min(width, height) * 0.1, scallopSize);

  // Top edge (minX -> maxX at maxY)
  const countTop = Math.max(2, Math.round(width / (arcR * 1.8)));
  const stepTop = width / countTop;
  for (let i = 0; i < countTop; i++) {
    scallops.push({
      cx: minX + (i + 0.5) * stepTop,
      cy: maxY,
      r: stepTop * 0.65,
      sAngle: Math.PI,
      eAngle: 0,
    });
  }

  // Right edge (maxY -> minY at maxX)
  const countRight = Math.max(2, Math.round(height / (arcR * 1.8)));
  const stepRight = height / countRight;
  for (let i = 0; i < countRight; i++) {
    scallops.push({
      cx: maxX,
      cy: maxY - (i + 0.5) * stepRight,
      r: stepRight * 0.65,
      sAngle: -Math.PI / 2,
      eAngle: Math.PI / 2,
    });
  }

  // Bottom edge (maxX -> minX at minY)
  for (let i = 0; i < countTop; i++) {
    scallops.push({
      cx: maxX - (i + 0.5) * stepTop,
      cy: minY,
      r: stepTop * 0.65,
      sAngle: 0,
      eAngle: Math.PI,
    });
  }

  // Left edge (minY -> maxY at minX)
  for (let i = 0; i < countRight; i++) {
    scallops.push({
      cx: minX,
      cy: minY + (i + 0.5) * stepRight,
      r: stepRight * 0.65,
      sAngle: Math.PI / 2,
      eAngle: (3 * Math.PI) / 2,
    });
  }

  return scallops;
}

/**
 * Draws a CAD markup entity on canvas in screen coordinates.
 */
export function drawCadMarkup(
  ctx: CanvasRenderingContext2D,
  markup: CadMarkup,
  worldToScreen: (p: CadPoint) => { x: number; y: number },
  scale: number
): void {
  ctx.save();
  const color = markup.color || '#ef4444';
  const lineWidth = (markup.lineWidth || 2.5);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;

  switch (markup.type) {
    case 'line': {
      if (markup.points.length >= 2) {
        const p1 = worldToScreen(markup.points[0]);
        const p2 = worldToScreen(markup.points[1]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p1.x, p1.y, 3, 0, Math.PI * 2);
        ctx.arc(p2.x, p2.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'leader': {
      if (markup.points.length >= 2) {
        const arrowTip = worldToScreen(markup.points[0]);
        const elbow = worldToScreen(markup.points[1]);
        const shelfX = elbow.x + (elbow.x >= arrowTip.x ? 25 : -25);

        ctx.beginPath();
        ctx.moveTo(arrowTip.x, arrowTip.y);
        ctx.lineTo(elbow.x, elbow.y);
        ctx.lineTo(shelfX, elbow.y);
        ctx.stroke();

        // Arrow head at tip
        const angle = Math.atan2(elbow.y - arrowTip.y, elbow.x - arrowTip.x);
        const arrowLen = 10;
        ctx.beginPath();
        ctx.moveTo(arrowTip.x, arrowTip.y);
        ctx.lineTo(
          arrowTip.x + arrowLen * Math.cos(angle - Math.PI / 6),
          arrowTip.y + arrowLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          arrowTip.x + arrowLen * Math.cos(angle + Math.PI / 6),
          arrowTip.y + arrowLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();

        // Leader text
        if (markup.text) {
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = elbow.x >= arrowTip.x ? 'left' : 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText(markup.text, shelfX + (elbow.x >= arrowTip.x ? 4 : -4), elbow.y - 3);
        }
      }
      break;
    }

    case 'rect': {
      if (markup.points.length >= 2) {
        const p1 = worldToScreen(markup.points[0]);
        const p2 = worldToScreen(markup.points[1]);
        const minX = Math.min(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);

        ctx.fillStyle = `${color}25`;
        ctx.fillRect(minX, minY, w, h);
        ctx.strokeRect(minX, minY, w, h);
      }
      break;
    }

    case 'circle': {
      if (markup.points.length >= 1) {
        const center = worldToScreen(markup.points[0]);
        let rPixels = (markup.radius || 1) * scale;
        if (markup.points.length >= 2) {
          const rim = worldToScreen(markup.points[1]);
          rPixels = Math.hypot(rim.x - center.x, rim.y - center.y);
        }
        ctx.fillStyle = `${color}20`;
        ctx.beginPath();
        ctx.arc(center.x, center.y, rPixels, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'cloud': {
      if (markup.points.length >= 2) {
        const scallops = generateRevisionCloud(markup.points[0], markup.points[1]);
        ctx.lineWidth = Math.max(2, lineWidth);
        scallops.forEach(({ cx, cy, r }) => {
          const center = worldToScreen({ x: cx, y: cy });
          const rPx = r * scale;
          ctx.beginPath();
          ctx.arc(center.x, center.y, Math.max(6, rPx), 0, Math.PI * 2);
          ctx.stroke();
        });
      }
      break;
    }

    case 'text': {
      if (markup.points.length >= 1 && markup.text) {
        const pos = worldToScreen(markup.points[0]);
        ctx.font = 'bold 12px sans-serif';
        const metrics = ctx.measureText(markup.text);
        const padX = 6;
        const padY = 4;
        const textH = 14;

        ctx.fillStyle = '#0f172aee';
        ctx.fillRect(pos.x, pos.y - textH, metrics.width + padX * 2, textH + padY * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pos.x, pos.y - textH, metrics.width + padX * 2, textH + padY * 2);

        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(markup.text, pos.x + padX, pos.y - textH + padY);
      }
      break;
    }

    case 'flag': {
      if (markup.points.length >= 1) {
        const pos = worldToScreen(markup.points[0]);
        const flagColor = markup.flagStatus === 'critical' ? '#ef4444' : markup.flagStatus === 'resolved' ? '#22c55e' : '#f59e0b';
        // Base pin circle
        ctx.fillStyle = flagColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // Flag pole
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        ctx.lineTo(pos.x, pos.y - 24);
        ctx.stroke();

        // Flag pennant triangle
        ctx.fillStyle = flagColor;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y - 24);
        ctx.lineTo(pos.x + 14, pos.y - 18);
        ctx.lineTo(pos.x, pos.y - 12);
        ctx.closePath();
        ctx.fill();

        if (markup.text) {
          ctx.font = 'bold 10px sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.fillText(markup.text, pos.x + 18, pos.y - 14);
        }
      }
      break;
    }

    case 'photo': {
      if (markup.points.length >= 1) {
        const pos = worldToScreen(markup.points[0]);
        // Photo pin badge
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 12, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Pin pointer tip
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(pos.x - 5, pos.y - 6);
        ctx.lineTo(pos.x, pos.y);
        ctx.lineTo(pos.x + 5, pos.y - 6);
        ctx.closePath();
        ctx.fill();

        // Camera lens glyph inside
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pos.x - 5, pos.y - 16, 10, 7);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 12.5, 2, 0, Math.PI * 2);
        ctx.stroke();

        if (markup.text) {
          ctx.font = '10px sans-serif';
          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'left';
          ctx.fillText(markup.text, pos.x + 14, pos.y - 8);
        }
      }
      break;
    }

    case 'voice': {
      if (markup.points.length >= 1) {
        const pos = worldToScreen(markup.points[0]);
        // Audio note badge
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 12, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Pin tip
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.moveTo(pos.x - 5, pos.y - 6);
        ctx.lineTo(pos.x, pos.y);
        ctx.lineTo(pos.x + 5, pos.y - 6);
        ctx.closePath();
        ctx.fill();

        // Mic glyph
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pos.x - 2, pos.y - 16, 4, 6);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 13, 3, 0, Math.PI);
        ctx.stroke();

        if (markup.text || markup.audioDurationSec) {
          ctx.font = '10px sans-serif';
          ctx.fillStyle = '#c084fc';
          ctx.textAlign = 'left';
          const dur = markup.audioDurationSec ? ` (${markup.audioDurationSec}s)` : '';
          ctx.fillText((markup.text || 'Voice Note') + dur, pos.x + 14, pos.y - 8);
        }
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Exports CAD markups to a formatted JSON file and triggers download.
 */
export function exportMarkupsToJson(markups: CadMarkup[], drawingFileName: string): void {
  const data = {
    drawingFile: drawingFileName,
    exportedAt: new Date().toISOString(),
    version: '1.0',
    markupCount: markups.length,
    markups,
  };
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${drawingFileName.replace(/\.[^/.]+$/, '')}_markups.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parses and validates an imported JSON string into CadMarkup array.
 */
export function importMarkupsFromJson(jsonString: string): CadMarkup[] {
  try {
    const parsed = JSON.parse(jsonString);
    const list = Array.isArray(parsed) ? parsed : parsed.markups;
    if (!Array.isArray(list)) return [];
    return list.filter((m: any) => m && m.id && m.type && Array.isArray(m.points));
  } catch {
    return [];
  }
}
