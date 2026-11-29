import DxfParser from 'dxf-parser';
import {
  CadBounds,
  CadDrawingData,
  CadEntity,
  CadLayer,
  CadLinetype,
  CadPoint,
  DrawingUnit,
  SpatialIndex,
} from '../types/cad';
import {
  arcBoundingBox,
  calculateBoundingBox,
  distanceBetween,
  polygonArea,
  polylineLength,
  arcLength,
  circleArea,
  interpolateBulge,
  buildSpatialIndex,
} from './cadGeometry';
import { getAciColor, suggestLayerColor } from './dxfColors';
import { parseDxfWithCadEngine } from './cadEngineAdapter';

export function getUnitScaleFactor(unit: DrawingUnit): number {
  switch (unit) {
    case 'mm': return 0.001;
    case 'cm': return 0.01;
    case 'm': return 1.0;
    case 'in': return 0.0254;
    case 'ft': return 0.3048;
    default: return 1.0;
  }
}

/**
 * Sanitizes DXF group codes to prevent common parser strictness failures
 */
export function sanitizeDxf(dxf: string): string {
  if (!dxf) return '';

  // 1. Detect AutoCAD Binary DXF sentinel and inform the caller
  if (dxf.startsWith('AutoCAD Binary DXF')) {
    throw new Error('AutoCAD Binary DXF format detected. Please export or convert your CAD drawing to standard ASCII DXF format.');
  }

  // 2. Strip UTF-8 Byte Order Mark (BOM \uFEFF)
  let cleaned = dxf.charCodeAt(0) === 0xFEFF ? dxf.slice(1) : dxf;

  // 3. Normalize all line breaks to \n
  cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 4. Fix LINE entity where point 2 Y-coordinate code was set to 20 instead of 21:
  cleaned = cleaned.replace(/(11\n[^\n]+\n)20(\n)/g, '$121$2');

  // 5. Clean standalone DXF 999 comment lines that break strict table parsers
  cleaned = cleaned.replace(/^999\n[^\n]*\n/gm, '');

  // 6. Ensure file properly terminates with 0\nEOF
  const trimmed = cleaned.trimEnd();
  if (!trimmed.endsWith('0\nEOF') && !trimmed.endsWith('0\n EOF') && !trimmed.endsWith('0 \nEOF')) {
    cleaned = `${trimmed}\n0\nEOF\n`;
  }

  return cleaned;
}

export const STANDARD_CAD_LINETYPES: Record<string, CadLinetype> = {
  CONTINUOUS: { name: 'CONTINUOUS', pattern: [], description: 'Solid line' },
  DASHED: { name: 'DASHED', pattern: [12, -6], description: 'Dashed line' },
  DASHED2: { name: 'DASHED2', pattern: [6, -3], description: 'Dashed (0.5x)' },
  DASHEDX2: { name: 'DASHEDX2', pattern: [24, -12], description: 'Dashed (2x)' },
  HIDDEN: { name: 'HIDDEN', pattern: [6, -3], description: 'Hidden line' },
  HIDDEN2: { name: 'HIDDEN2', pattern: [3, -1.5], description: 'Hidden (0.5x)' },
  HIDDENX2: { name: 'HIDDENX2', pattern: [12, -6], description: 'Hidden (2x)' },
  CENTER: { name: 'CENTER', pattern: [32, -6, 6, -6], description: 'Center line' },
  CENTER2: { name: 'CENTER2', pattern: [16, -3, 3, -3], description: 'Center (0.5x)' },
  CENTERX2: { name: 'CENTERX2', pattern: [64, -12, 12, -12], description: 'Center (2x)' },
  PHANTOM: { name: 'PHANTOM', pattern: [32, -6, 6, -6, 6, -6], description: 'Phantom line' },
  PHANTOM2: { name: 'PHANTOM2', pattern: [16, -3, 3, -3, 3, -3], description: 'Phantom (0.5x)' },
  DOT: { name: 'DOT', pattern: [1, -6], description: 'Dotted line' },
  DOT2: { name: 'DOT2', pattern: [0.5, -3], description: 'Dotted (0.5x)' },
  DASHDOT: { name: 'DASHDOT', pattern: [12, -6, 1, -6], description: 'Dash dot' },
  DASHDOT2: { name: 'DASHDOT2', pattern: [6, -3, 0.5, -3], description: 'Dash dot (0.5x)' },
  BORDER: { name: 'BORDER', pattern: [12, -6, 12, -6, 1, -6], description: 'Border' },
  DIVIDE: { name: 'DIVIDE', pattern: [12, -6, 1, -6, 1, -6], description: 'Divide' },
};

/**
 * Cleans MTEXT formatting control codes (e.g. \P, \X, \f, \H, \W, \C, \U+XXXX, %%c, %%d, %%p)
 */
export function cleanDxfText(raw: string): string {
  if (!raw) return '';
  let s = String(raw);

  // 1. Standard AutoCAD percent escape codes
  s = s.replace(/%%c/gi, 'Ø')
       .replace(/%%d/gi, '°')
       .replace(/%%p/gi, '±')
       .replace(/%%u/gi, '')
       .replace(/%%o/gi, '');

  // 2. AutoCAD Unicode character escapes \U+XXXX or \u+xxxx
  s = s.replace(/\\U\+([0-9A-Fa-f]{4})/gi, (_, hex) => {
    try {
      return String.fromCharCode(parseInt(hex, 16));
    } catch {
      return '';
    }
  });

  // 3. Newline codes (\P = hard break, \X = dimension text break)
  s = s.replace(/\\P/gi, '\n');
  s = s.replace(/\\X/gi, ' ');

  // 4. AutoCAD font, color, tracking, alignment, and formatting overrides:
  // e.g. \fArial|b0|i0|c0|p34;, \H1.5;, \W0.8;, \C3;, \A1;, \Q15;, \T0.1;
  s = s.replace(/\\[A-Za-z][^;]*;/g, '');

  // 5. Text toggles: \L (underline on), \l (underline off), \O (overline), \o, \K (strikeout), \k
  s = s.replace(/\\[LlOoKk]/g, '');

  // 6. Stacked fractions: \S1/2; or \S1^2; or \S+0.05^-0.02;
  s = s.replace(/\\S([^;^/#]+)[\^/#]([^;]*);/g, '$1/$2');

  // 7. Non-breaking spaces, braces, and escaped backslashes
  s = s.replace(/\\~/g, ' ');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\\\\/g, '\\').replace(/\\\{/g, '{').replace(/\\\}/g, '}');

  return s.trim();
}

/**
 * Transforms a point by block insertion offset, scale, and rotation (degrees)
 */
interface BlockTransform {
  position: CadPoint;
  basePoint: CadPoint;
  scale: { x: number; y: number; z: number };
  rotation: number;
}

const transformBlockPoint = (point: CadPoint, transforms: BlockTransform[] = []): CadPoint => {
  let transformed = { ...point };
  for (let index = transforms.length - 1; index >= 0; index--) {
    const transform = transforms[index];
    const x = (transformed.x - transform.basePoint.x) * transform.scale.x;
    const y = (transformed.y - transform.basePoint.y) * transform.scale.y;
    const radians = (transform.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    transformed = {
      x: x * cos - y * sin + transform.position.x,
      y: x * sin + y * cos + transform.position.y,
      z: ((transformed.z || 0) - (transform.basePoint.z || 0)) * transform.scale.z + (transform.position.z || 0),
    };
  }
  return transformed;
};

const trueColorHex = (value: unknown): string | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 0xffffff) return undefined;
  return `#${Math.trunc(value).toString(16).padStart(6, '0').toUpperCase()}`;
};

const sampleEllipse = (entity: any, segments = 96): CadPoint[] => {
  if (!entity.center || !entity.majorAxisEndPoint || !Number.isFinite(entity.axisRatio)) return [];
  const start = Number.isFinite(entity.startAngle) ? entity.startAngle : 0;
  let end = Number.isFinite(entity.endAngle) ? entity.endAngle : Math.PI * 2;
  while (end <= start) end += Math.PI * 2;
  const sweep = end - start;
  const count = Math.max(8, Math.ceil(segments * Math.min(1, sweep / (Math.PI * 2))));
  const ux = entity.majorAxisEndPoint.x;
  const uy = entity.majorAxisEndPoint.y;
  const vx = -uy * entity.axisRatio;
  const vy = ux * entity.axisRatio;
  return Array.from({ length: count + 1 }, (_, index) => {
    const angle = start + sweep * index / count;
    return {
      x: entity.center.x + ux * Math.cos(angle) + vx * Math.sin(angle),
      y: entity.center.y + uy * Math.cos(angle) + vy * Math.sin(angle),
      z: entity.center.z || 0,
    };
  });
};

const sampleSpline = (entity: any, sampleCount = 96): CadPoint[] => {
  const points: CadPoint[] = entity.controlPoints?.length ? entity.controlPoints : entity.fitPoints || [];
  if (points.length < 2) return [];
  const degree = Math.max(1, Math.min(Number(entity.degreeOfSplineCurve) || 3, points.length - 1));
  let knots: number[] = entity.knotValues || [];
  if (knots.length !== points.length + degree + 1) {
    const last = points.length - degree;
    knots = Array.from({ length: points.length + degree + 1 }, (_, index) => {
      if (index <= degree) return 0;
      if (index >= points.length) return last;
      return index - degree;
    });
  }
  const minT = knots[degree];
  const maxT = knots[points.length];
  if (!(maxT > minT)) return points.map((point) => ({ ...point }));

  const evaluate = (t: number): CadPoint => {
    let span = degree;
    while (span < points.length - 1 && t >= knots[span + 1]) span++;
    const work = Array.from({ length: degree + 1 }, (_, index) => ({ ...points[span - degree + index] }));
    for (let level = 1; level <= degree; level++) {
      for (let index = degree; index >= level; index--) {
        const knotIndex = span - degree + index;
        const denominator = knots[knotIndex + degree - level + 1] - knots[knotIndex];
        const alpha = denominator ? (t - knots[knotIndex]) / denominator : 0;
        work[index] = {
          x: (1 - alpha) * work[index - 1].x + alpha * work[index].x,
          y: (1 - alpha) * work[index - 1].y + alpha * work[index].y,
          z: (1 - alpha) * (work[index - 1].z || 0) + alpha * (work[index].z || 0),
        };
      }
    }
    return work[degree];
  };

  return Array.from({ length: sampleCount + 1 }, (_, index) => evaluate(minT + (maxT - minT) * index / sampleCount));
};

export interface DxfGroup {
  code: number;
  value: string;
}

/**
 * Tokenizes a DXF string into (groupCode, value) pairs efficiently in a single pass.
 */
export function tokenizeDxf(dxf: string): DxfGroup[] {
  const lines = dxf.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const groups: DxfGroup[] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = parseInt(lines[index].trim(), 10);
    if (!Number.isNaN(code)) {
      groups.push({ code, value: lines[index + 1].trim() });
    }
  }
  return groups;
}

const extractLeaderEntities = (groups: DxfGroup[]): any[] => {
  const leaders: any[] = [];
  let section = '';
  for (let index = 0; index < groups.length;) {
    const group = groups[index];
    if (group.code === 0 && group.value.toUpperCase() === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value.toUpperCase();
      index += 2;
      continue;
    }
    if (group.code === 0 && group.value.toUpperCase() === 'ENDSEC') {
      section = '';
      index++;
      continue;
    }
    if (section !== 'ENTITIES' || group.code !== 0) {
      index++;
      continue;
    }

    const typeUpper = group.value.toUpperCase();
    if (typeUpper !== 'LEADER' && typeUpper !== 'MULTILEADER' && typeUpper !== 'MLEADER') {
      index++;
      continue;
    }

    const leader: any = { type: typeUpper === 'LEADER' ? 'LEADER' : 'MULTILEADER', vertices: [] };
    const entityGroups: DxfGroup[] = [];
    index++;
    while (index < groups.length && groups[index].code !== 0) entityGroups.push(groups[index++]);

    const xs = entityGroups.filter((item) => item.code === 10).map((item) => Number(item.value));
    const ys = entityGroups.filter((item) => item.code === 20).map((item) => Number(item.value));
    const zs = entityGroups.filter((item) => item.code === 30).map((item) => Number(item.value));
    leader.vertices = xs.map((x, pointIndex) => ({ x, y: ys[pointIndex] || 0, z: zs[pointIndex] || 0 }));

    let mtextContent = '';
    for (const item of entityGroups) {
      if (item.code === 5) leader.handle = item.value;
      if (item.code === 8) leader.layer = item.value;
      if (item.code === 62) leader.colorIndex = Number(item.value);
      if (item.code === 420) leader.trueColor = Number(item.value);
      if (item.code === 60) leader.visible = Number(item.value) === 0;
      if (item.code === 304 || item.code === 1) mtextContent += item.value;
    }
    if (mtextContent) leader.text = cleanDxfText(mtextContent);

    if (leader.vertices.length >= 2) leaders.push(leader);
  }
  return leaders;
};

const extractHatchBoundaries = (groups: DxfGroup[]): any[] => {
  const boundaries: any[] = [];
  let section = '';
  for (let index = 0; index < groups.length;) {
    const group = groups[index];
    if (group.code === 0 && group.value.toUpperCase() === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value.toUpperCase();
      index += 2;
      continue;
    }
    if (group.code === 0 && group.value.toUpperCase() === 'ENDSEC') {
      section = '';
      index++;
      continue;
    }
    if ((section !== 'ENTITIES' && section !== 'BLOCKS') || group.code !== 0 || group.value.toUpperCase() !== 'HATCH') {
      index++;
      continue;
    }

    const entityGroups: DxfGroup[] = [];
    index++;
    while (index < groups.length && groups[index].code !== 0) entityGroups.push(groups[index++]);
    const getValue = (code: number, fallback = '') => entityGroups.find((g) => g.code === code)?.value ?? fallback;
    const layer = getValue(8, '0');
    const handle = getValue(5, `hatch_${boundaries.length}`);
    const loops: any[][] = [];
    const patternLines: { angle: number; origin: { x: number; y: number }; offset: { x: number; y: number }; dashes: number[] }[] = [];
    const loopStarts = entityGroups.flatMap((g, gIdx) => g.code === 92 ? [gIdx] : []);

    for (let loopNumber = 0; loopNumber < loopStarts.length; loopNumber++) {
      const start = loopStarts[loopNumber];
      const end = loopStarts[loopNumber + 1] ?? entityGroups.length;
      const loopGroups = entityGroups.slice(start, end);
      const pathFlags = Number(loopGroups[0].value);
      const countIndex = loopGroups.findIndex((g) => g.code === 93);
      if (countIndex < 0) continue;
      const edgeCount = Number(loopGroups[countIndex].value);
      if (!Number.isFinite(edgeCount) || edgeCount <= 0) continue;

      if ((pathFlags & 2) !== 0) {
        // Polyline boundary path
        const vertexGroups = loopGroups.slice(countIndex + 1);
        const vertices: any[] = [];
        for (let vIdx = 0; vIdx < vertexGroups.length;) {
          if (vertexGroups[vIdx].code !== 10) { vIdx++; continue; }
          const x = Number(vertexGroups[vIdx++].value);
          let y: number | undefined;
          let bulge = 0;
          while (vIdx < vertexGroups.length && vertexGroups[vIdx].code !== 10) {
            const item = vertexGroups[vIdx++];
            if (item.code === 20) y = Number(item.value);
            if (item.code === 42) bulge = Number(item.value);
          }
          if (y !== undefined) vertices.push({ x, y, bulge });
          if (vertices.length >= edgeCount) break;
        }
        if (vertices.length >= 2) loops.push(vertices);
        continue;
      }

      // Non-polyline boundary edges
      const edges: DxfGroup[][] = [];
      for (let edgeIndex = countIndex + 1; edgeIndex < loopGroups.length;) {
        if (loopGroups[edgeIndex].code !== 72) { edgeIndex++; continue; }
        const edgeStart = edgeIndex++;
        while (edgeIndex < loopGroups.length && loopGroups[edgeIndex].code !== 72) edgeIndex++;
        edges.push(loopGroups.slice(edgeStart, edgeIndex));
        if (edges.length >= edgeCount) break;
      }
      const vertices: any[] = [];
      for (const edge of edges) {
        const edgeType = Number(edge[0].value);
        const values = new Map<number, number[]>();
        edge.slice(1).forEach((g) => values.set(g.code, [...(values.get(g.code) || []), Number(g.value)]));
        const value = (code: number, idx = 0) => values.get(code)?.[idx];
        if (edgeType === 1) {
          // Line edge
          const startPoint = { x: value(10), y: value(20) };
          const endPoint = { x: value(11), y: value(21) };
          if (Number.isFinite(startPoint.x) && Number.isFinite(startPoint.y) && Number.isFinite(endPoint.x) && Number.isFinite(endPoint.y)) {
            if (!vertices.length) vertices.push(startPoint);
            vertices.push(endPoint);
          }
        } else if (edgeType === 2) {
          // Circular Arc edge
          const centerX = value(10);
          const centerY = value(20);
          const radius = value(40);
          if (centerX === undefined || centerY === undefined || radius === undefined || !Number.isFinite(radius)) continue;
          const center = { x: centerX, y: centerY };
          const startAngle = (value(50) || 0) * Math.PI / 180;
          let endAngle = (value(51) || 0) * Math.PI / 180;
          const counterClockwise = value(73) === 0;
          if (counterClockwise) while (endAngle >= startAngle) endAngle -= Math.PI * 2;
          else while (endAngle <= startAngle) endAngle += Math.PI * 2;
          const sweep = endAngle - startAngle;
          const segmentCount = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
          for (let pointIndex = 0; pointIndex <= segmentCount; pointIndex++) {
            const angle = startAngle + sweep * pointIndex / segmentCount;
            const point = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
            if (!vertices.length || pointIndex > 0) vertices.push(point);
          }
        }
      }
      if (vertices.length >= 3) loops.push(vertices);
    }

    let patternLineIndex = entityGroups.findIndex((g) => g.code === 78);
    const patternLineCount = Number(entityGroups[patternLineIndex]?.value || 0);
    if (patternLineIndex >= 0) {
      patternLineIndex++;
      for (let lineIndex = 0; lineIndex < patternLineCount && patternLineIndex < entityGroups.length; lineIndex++) {
        while (patternLineIndex < entityGroups.length && entityGroups[patternLineIndex].code !== 53) patternLineIndex++;
        if (patternLineIndex >= entityGroups.length) break;
        const angle = Number(entityGroups[patternLineIndex++].value);
        const lineValues = new Map<number, number[]>();
        while (patternLineIndex < entityGroups.length && entityGroups[patternLineIndex].code !== 53) {
          const item = entityGroups[patternLineIndex++];
          lineValues.set(item.code, [...(lineValues.get(item.code) || []), Number(item.value)]);
        }
        const getLineValue = (code: number, itemIndex = 0) => lineValues.get(code)?.[itemIndex] || 0;
        const dashCount = Number(lineValues.get(79)?.[0] || 0);
        patternLines.push({
          angle,
          origin: { x: getLineValue(43), y: getLineValue(44) },
          offset: { x: getLineValue(45), y: getLineValue(46) },
          dashes: (lineValues.get(49) || []).slice(0, dashCount),
        });
      }
    }

    if (loops.length) {
      boundaries.push({
        type: 'HATCH',
        handle,
        layer,
        colorIndex: Number(getValue(62, '256')),
        trueColor: Number(getValue(420, '0')) || undefined,
        hatchSolid: Number(getValue(70, '0')) === 1,
        hatchAngle: Number(getValue(52, '0')) || 0,
        hatchScale: Number(getValue(41, '1')) || 1,
        hatchPatternLines: patternLines,
        hatchLoops: loops,
        sourceType: 'HATCH',
      });
    }
  }
  return boundaries;
};

const extractLayerMetadata = (groups: DxfGroup[]): {
  trueColors: Record<string, string>;
  linetypes: Record<string, string>;
  lineweights: Record<string, number>;
  visibility: Record<string, boolean>;
} => {
  const trueColors: Record<string, string> = {};
  const linetypes: Record<string, string> = {};
  const lineweights: Record<string, number> = {};
  const visibility: Record<string, boolean> = {};

  let section = '';
  let inLayerTable = false;
  let layerName = '';
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index];
    if (group.code === 0 && group.value.toUpperCase() === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value.toUpperCase();
      index++;
      continue;
    }
    if (group.code === 0 && group.value.toUpperCase() === 'ENDSEC') {
      section = '';
      inLayerTable = false;
      continue;
    }
    if (section !== 'TABLES') continue;
    if (group.code === 0 && group.value.toUpperCase() === 'TABLE' && groups[index + 1]?.value?.toUpperCase() === 'LAYER') {
      inLayerTable = true;
      index++;
      continue;
    }
    if (!inLayerTable) continue;
    if (group.code === 0 && group.value.toUpperCase() === 'ENDTAB') {
      inLayerTable = false;
      continue;
    }
    if (group.code === 0 && group.value.toUpperCase() === 'LAYER') {
      layerName = '';
      continue;
    }
    if (group.code === 2) layerName = group.value;
    if (layerName) {
      if (group.code === 420) {
        const color = trueColorHex(Number(group.value));
        if (color) trueColors[layerName] = color;
      }
      if (group.code === 62) {
        const c = Number(group.value);
        if (c < 0) visibility[layerName] = false; // Negative = turned off in AutoCAD
      }
      if (group.code === 6) linetypes[layerName] = group.value;
      if (group.code === 370) lineweights[layerName] = Number(group.value) / 100;
    }
  }
  return { trueColors, linetypes, lineweights, visibility };
};

/**
 * Resilient Native DXF Fallback Parser: parses raw group code stream directly
 * when standard parser fails on corrupt headers, proprietary proxies, or unknown objects.
 */
export function parseDxfNative(groups: DxfGroup[]): any {
  const result: any = {
    header: {},
    tables: {
      layer: { layers: {} },
      lineType: { lineTypes: {} },
      style: { styles: {} },
    },
    blocks: {},
    entities: [],
  };

  let section = '';
  let inTable = '';
  let currentLayer: any = null;
  let inBlock = false;
  let currentBlock: any = null;

  for (let i = 0; i < groups.length; ) {
    const g = groups[i];

    if (g.code === 0 && g.value.toUpperCase() === 'SECTION') {
      section = groups[i + 1]?.code === 2 ? groups[i + 1].value.toUpperCase() : '';
      i += 2;
      continue;
    }
    if (g.code === 0 && g.value.toUpperCase() === 'ENDSEC') {
      section = '';
      inTable = '';
      inBlock = false;
      i++;
      continue;
    }

    // --- HEADER SECTION ---
    if (section === 'HEADER') {
      if (g.code === 9) {
        const varName = g.value;
        const valGroup = groups[i + 1];
        if (valGroup) {
          const num = Number(valGroup.value);
          result.header[varName] = Number.isFinite(num) ? num : valGroup.value;
        }
      }
      i++;
      continue;
    }

    // --- TABLES SECTION ---
    if (section === 'TABLES') {
      if (g.code === 0 && g.value.toUpperCase() === 'TABLE') {
        inTable = groups[i + 1]?.value?.toUpperCase() || '';
        i += 2;
        continue;
      }
      if (g.code === 0 && g.value.toUpperCase() === 'ENDTAB') {
        inTable = '';
        i++;
        continue;
      }
      if (inTable === 'LAYER' && g.code === 0 && g.value.toUpperCase() === 'LAYER') {
        currentLayer = { name: '', color: 7, flags: 0, visible: true };
        i++;
        while (i < groups.length && groups[i].code !== 0) {
          const item = groups[i++];
          if (item.code === 2) currentLayer.name = item.value;
          if (item.code === 62) {
            const col = Number(item.value);
            currentLayer.color = Math.abs(col);
            if (col < 0) currentLayer.visible = false;
          }
          if (item.code === 70) currentLayer.flags = Number(item.value);
          if (item.code === 420) currentLayer.trueColor = Number(item.value);
          if (item.code === 6) currentLayer.lineTypeName = item.value;
        }
        if (currentLayer.name) {
          result.tables.layer.layers[currentLayer.name] = currentLayer;
        }
        continue;
      }
      i++;
      continue;
    }

    // --- BLOCKS SECTION ---
    if (section === 'BLOCKS') {
      if (g.code === 0 && g.value.toUpperCase() === 'BLOCK') {
        inBlock = true;
        currentBlock = { name: '', position: { x: 0, y: 0, z: 0 }, entities: [] };
        i++;
        while (i < groups.length && groups[i].code !== 0) {
          const item = groups[i++];
          if (item.code === 2) currentBlock.name = item.value;
          if (item.code === 10) currentBlock.position.x = Number(item.value) || 0;
          if (item.code === 20) currentBlock.position.y = Number(item.value) || 0;
          if (item.code === 30) currentBlock.position.z = Number(item.value) || 0;
        }
        continue;
      }
      if (g.code === 0 && g.value.toUpperCase() === 'ENDBLK') {
        if (currentBlock && currentBlock.name) {
          result.blocks[currentBlock.name] = currentBlock;
        }
        inBlock = false;
        currentBlock = null;
        i++;
        continue;
      }
      if (inBlock && currentBlock && g.code === 0) {
        const entType = g.value.toUpperCase();
        const entGroups: DxfGroup[] = [];
        i++;
        while (i < groups.length && groups[i].code !== 0) entGroups.push(groups[i++]);
        const parsedEnt = parseSingleEntityFromGroups(entType, entGroups);
        if (parsedEnt) currentBlock.entities.push(parsedEnt);
        continue;
      }
      i++;
      continue;
    }

    // --- ENTITIES SECTION ---
    if (section === 'ENTITIES' && g.code === 0) {
      const entType = g.value.toUpperCase();
      const entGroups: DxfGroup[] = [];
      i++;
      while (i < groups.length && groups[i].code !== 0) entGroups.push(groups[i++]);
      const parsedEnt = parseSingleEntityFromGroups(entType, entGroups);
      if (parsedEnt) result.entities.push(parsedEnt);
      continue;
    }

    i++;
  }

  return result;
}

function parseSingleEntityFromGroups(type: string, groups: DxfGroup[]): any {
  const getVal = (c: number, fb: any = undefined) => {
    const found = groups.find((g) => g.code === c);
    return found ? (Number.isFinite(Number(found.value)) ? Number(found.value) : found.value) : fb;
  };
  const getStr = (c: number, fb = '') => groups.find((g) => g.code === c)?.value ?? fb;
  const layer = getStr(8, '0');
  const handle = getStr(5, `nat_${Math.random().toString(36).substring(2, 8)}`);
  const colorIndex = getVal(62, 256);
  const trueColor = getVal(420, undefined);
  const lineType = getStr(6, '');

  switch (type) {
    case 'LINE': {
      return {
        type: 'LINE',
        handle,
        layer,
        colorIndex,
        trueColor,
        lineType,
        vertices: [
          { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
          { x: getVal(11, 0), y: getVal(21, 0), z: getVal(31, 0) },
        ],
      };
    }

    case 'POINT': {
      return {
        type: 'POINT',
        handle,
        layer,
        colorIndex,
        trueColor,
        position: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
      };
    }

    case 'CIRCLE': {
      return {
        type: 'CIRCLE',
        handle,
        layer,
        colorIndex,
        trueColor,
        center: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
        radius: getVal(40, 0),
      };
    }

    case 'ARC': {
      const sDeg = getVal(50, 0);
      const eDeg = getVal(51, 360);
      return {
        type: 'ARC',
        handle,
        layer,
        colorIndex,
        trueColor,
        center: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
        radius: getVal(40, 0),
        startAngle: (sDeg * Math.PI) / 180,
        endAngle: (eDeg * Math.PI) / 180,
      };
    }

    case 'LWPOLYLINE': {
      const closed = (getVal(70, 0) & 1) !== 0;
      const vertices: any[] = [];
      for (let i = 0; i < groups.length; ) {
        if (groups[i].code === 10) {
          const x = Number(groups[i++].value);
          let y = 0;
          let bulge = 0;
          while (i < groups.length && groups[i].code !== 10) {
            if (groups[i].code === 20) y = Number(groups[i].value);
            if (groups[i].code === 42) bulge = Number(groups[i].value);
            i++;
          }
          vertices.push({ x, y, bulge });
        } else {
          i++;
        }
      }
      return {
        type: 'LWPOLYLINE',
        handle,
        layer,
        colorIndex,
        trueColor,
        lineType,
        closed,
        vertices,
      };
    }

    case '3DFACE':
    case 'SOLID':
    case 'TRACE': {
      return {
        type,
        handle,
        layer,
        colorIndex,
        trueColor,
        vertices: [
          { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
          { x: getVal(11, 0), y: getVal(21, 0), z: getVal(31, 0) },
          { x: getVal(12, 0), y: getVal(22, 0), z: getVal(32, 0) },
          { x: getVal(13, getVal(12, 0)), y: getVal(23, getVal(22, 0)), z: getVal(33, getVal(32, 0)) },
        ],
      };
    }

    case 'TEXT':
    case 'MTEXT': {
      let rawText = '';
      groups.forEach((g) => {
        if (g.code === 1 || g.code === 3) rawText += g.value;
      });
      return {
        type,
        handle,
        layer,
        colorIndex,
        trueColor,
        text: rawText,
        position: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
        textHeight: getVal(40, 1),
        rotation: getVal(50, 0),
      };
    }

    case 'INSERT': {
      return {
        type: 'INSERT',
        handle,
        layer,
        colorIndex,
        trueColor,
        name: getStr(2),
        position: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
        xScale: getVal(41, 1),
        yScale: getVal(42, 1),
        zScale: getVal(43, 1),
        rotation: getVal(50, 0),
      };
    }

    case 'DIMENSION': {
      return {
        type: 'DIMENSION',
        handle,
        layer,
        colorIndex,
        trueColor,
        block: getStr(2),
        text: getStr(1),
        actualMeasurement: getVal(42),
        definitionPoint: { x: getVal(10, 0), y: getVal(20, 0) },
        linearOrAngularPoint1: { x: getVal(13, 0), y: getVal(23, 0) },
        linearOrAngularPoint2: { x: getVal(14, 0), y: getVal(24, 0) },
      };
    }

    case 'RAY':
    case 'XLINE': {
      return {
        type,
        handle,
        layer,
        colorIndex,
        trueColor,
        basePoint: { x: getVal(10, 0), y: getVal(20, 0), z: getVal(30, 0) },
        directionVector: { x: getVal(11, 1), y: getVal(21, 0), z: getVal(31, 0) },
      };
    }

    default:
      return null;
  }
}

export function parseDxfString(
  dxfString: string,
  fileName: string,
  units: DrawingUnit = 'm'
): CadDrawingData {
  try {
    const optimizedDrawing = parseDxfWithCadEngine(dxfString, fileName, units);
    if (optimizedDrawing) return optimizedDrawing;
  } catch (error) {
    console.warn('Optimized CAD engine could not parse DXF; using compatibility parser:', error);
  }

  let sanitized = '';
  try {
    sanitized = sanitizeDxf(dxfString);
  } catch (err: any) {
    console.error('DXF Sanitization warning:', err);
    sanitized = dxfString;
  }

  const tokenizedGroups = tokenizeDxf(sanitized || dxfString);
  const layerMeta = extractLayerMetadata(tokenizedGroups);
  const parser = new DxfParser();
  let parsed: any = null;

  try {
    parsed = parser.parseSync(sanitized);
  } catch (err: any) {
    console.warn('dxf-parser initial parse warning, retrying with raw:', err);
    try {
      parsed = parser.parseSync(dxfString);
    } catch (fallbackErr: any) {
      console.warn('dxf-parser failed, engaging native resilient parser:', fallbackErr);
      try {
        parsed = parseDxfNative(tokenizedGroups);
      } catch (nativeErr: any) {
        console.error('All DXF parsers failed:', nativeErr);
      }
    }
  }

  // If parsed is still null or has 0 entities while DXF string contains ENTITIES, rescue with native parser!
  if (!parsed || (!parsed.entities?.length && dxfString.includes('ENTITIES'))) {
    try {
      const nativeRescue = parseDxfNative(tokenizedGroups);
      if (nativeRescue && nativeRescue.entities?.length > 0) {
        parsed = nativeRescue;
      }
    } catch (e) {
      console.warn('Native parser rescue failed:', e);
    }
  }

  const layers: Record<string, CadLayer> = {};
  let layerIndex = 0;
  if (parsed?.tables?.layer?.layers) {
    for (const [layerName, layerData] of Object.entries<any>(parsed.tables.layer.layers)) {
      const parsedColor = layerData.color !== undefined ? getAciColor(layerData.color, '') : '';
      const color = layerMeta.trueColors[layerName] || (
        parsedColor && parsedColor !== '#94A3B8' && parsedColor !== '#F8FAFC' && parsedColor !== '#64748B'
          ? parsedColor
          : suggestLayerColor(layerName, layerIndex++)
      );

      const isExplicitlyHidden = layerMeta.visibility[layerName] === false;
      const isVisible = !isExplicitlyHidden && layerData.visible !== false && !layerData.frozen && (layerData.flags ? (layerData.flags & 3) === 0 : true);

      layers[layerName] = {
        name: layerName,
        color,
        visible: isVisible,
        locked: Boolean(layerData.flags && (layerData.flags & 4) !== 0),
        entityCount: 0,
        lineTypeName: layerMeta.linetypes[layerName] || layerData.lineTypeName,
        lineWeight: layerMeta.lineweights[layerName] ?? layerData.lineWeight,
      };
    }
  }

  // Ensure default layer 0 exists
  if (!layers['0']) {
    layers['0'] = {
      name: '0',
      color: '#F8FAFC',
      visible: true,
      locked: false,
      entityCount: 0,
    };
  }

  const entities: CadEntity[] = [];
  const extractedHatches = extractHatchBoundaries(tokenizedGroups);
  const extractedHatchesByHandle = new Map(extractedHatches.map((hatch) => [String(hatch.handle), hatch]));
  const parsedEntities = (parsed?.entities || []).flatMap((entity: any) => {
    if (entity.type !== 'HATCH') return [entity];
    const extracted = entity.handle ? extractedHatchesByHandle.get(String(entity.handle)) : undefined;
    return extracted ? [extracted] : [];
  });
  const parsedHatchHandles = new Set((parsed?.entities || [])
    .filter((entity: any) => entity.type === 'HATCH' && entity.handle)
    .map((entity: any) => String(entity.handle)));
  const rawEntities = [
    ...parsedEntities,
    ...extractLeaderEntities(tokenizedGroups),
    ...extractedHatches.filter((hatch) => !parsedHatchHandles.has(String(hatch.handle))),
  ];
  const blocksMap = parsed?.blocks || parsed?.tables?.block?.blocks || {};

  let globalMinX = Infinity;
  let globalMinY = Infinity;
  let globalMaxX = -Infinity;
  let globalMaxY = -Infinity;

  function updateGlobalBounds(points: CadPoint[]) {
    for (const p of points) {
      if (p.x < globalMinX) globalMinX = p.x;
      if (p.x > globalMaxX) globalMaxX = p.x;
      if (p.y < globalMinY) globalMinY = p.y;
      if (p.y > globalMaxY) globalMaxY = p.y;
    }
  }

  let entityCounter = 0;

  function processSingleEntity(ent: any, parentLayer?: string, parentColor?: string, blockTransforms: BlockTransform[] = [], instancePrefix = '') {
    if (ent.visible === false) return;
    const layerName = ent.layer && ent.layer !== '0' ? ent.layer : parentLayer || ent.layer || '0';
    if (!layers[layerName]) {
      layers[layerName] = {
        name: layerName,
        color: suggestLayerColor(layerName, Object.keys(layers).length),
        visible: true,
        locked: false,
        entityCount: 0,
      };
    }
    layers[layerName].entityCount++;

    const colorIndex = Number(ent.colorIndex);
    const explicitTrueColor = trueColorHex(ent.trueColor ?? (typeof ent.color === 'number' && ent.color > 255 ? ent.color : undefined));
    const entColor = explicitTrueColor || (colorIndex === 0
      ? parentColor || layers[layerName].color
      : colorIndex !== 256 && Number.isFinite(colorIndex)
        ? getAciColor(colorIndex, layers[layerName].color)
        : typeof ent.color === 'string'
          ? ent.color
          : layers[layerName].color);
    entityCounter++;
    const sourceId = String(ent.handle ?? `ent_${entityCounter}_${ent.type}`);
    const id = instancePrefix ? `${instancePrefix}/${sourceId}` : sourceId;
    const entHandle = ent.handle || sourceId;
    const entLinetype = ent.lineType || ent.lineTypeName || layers[layerName]?.lineTypeName || 'CONTINUOUS';
    const entLineweight = Number.isFinite(ent.lineweight) && ent.lineweight >= 0
      ? ent.lineweight / 100
      : (Number.isFinite(ent.lineWeight) ? ent.lineWeight : layers[layerName]?.lineWeight || 1.2);

    let entityObj: CadEntity | null = null;

    switch (ent.type) {
      case 'POINT': {
        const rawPt = ent.position || (ent.x !== undefined ? { x: ent.x, y: ent.y, z: ent.z || 0 } : ent.vertices?.[0]);
        if (rawPt) {
          const pt = transformBlockPoint(rawPt, blockTransforms);
          updateGlobalBounds([pt]);
          entityObj = {
            id,
            type: 'POINT',
            layer: layerName,
            color: entColor,
            startPoint: pt,
            vertices: [pt],
            length: 0,
            area: 0,
            perimeter: 0,
            boundingBox: { minX: pt.x - 0.1, minY: pt.y - 0.1, maxX: pt.x + 0.1, maxY: pt.y + 0.1 },
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case 'LINE': {
        if (ent.vertices && ent.vertices.length >= 2) {
          let p1: CadPoint = { x: ent.vertices[0].x, y: ent.vertices[0].y, z: ent.vertices[0].z || 0 };
          let p2: CadPoint = { x: ent.vertices[1].x, y: ent.vertices[1].y, z: ent.vertices[1].z || 0 };

          p1 = transformBlockPoint(p1, blockTransforms);
          p2 = transformBlockPoint(p2, blockTransforms);

          const len = distanceBetween(p1, p2);
          updateGlobalBounds([p1, p2]);
          const bbox = calculateBoundingBox([p1, p2]);
          entityObj = {
            id,
            type: 'LINE',
            layer: layerName,
            color: entColor,
            startPoint: p1,
            endPoint: p2,
            vertices: [p1, p2],
            length: len,
            area: 0,
            perimeter: len,
            boundingBox: bbox,
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case 'LWPOLYLINE':
      case 'POLYLINE': {
        if (ent.vertices && ent.vertices.length > 0) {
          const rawVerts = ent.vertices;
          const isClosed = Boolean(ent.shape || ent.closed || ent.isClosed);
          let expandedVertices: CadPoint[] = [];

          // Process Bulge arcs between vertices
          for (let i = 0; i < rawVerts.length; i++) {
            const rawCurrent: CadPoint = { x: rawVerts[i].x, y: rawVerts[i].y, z: rawVerts[i].z || 0 };

            const bulge = rawVerts[i].bulge;
            const hasNext = i < rawVerts.length - 1 || isClosed;

            if (bulge && Math.abs(bulge) > 1e-4 && hasNext) {
              const nextIndex = (i + 1) % rawVerts.length;
              const rawNext: CadPoint = { x: rawVerts[nextIndex].x, y: rawVerts[nextIndex].y, z: rawVerts[nextIndex].z || 0 };
              const arcPoints = interpolateBulge(rawCurrent, rawNext, bulge, 12);
              expandedVertices.push(...arcPoints.slice(0, -1).map((point) => transformBlockPoint(point, blockTransforms)));
            } else {
              expandedVertices.push(transformBlockPoint(rawCurrent, blockTransforms));
            }
          }

          if (expandedVertices.length > 0) {
            const len = polylineLength(expandedVertices, isClosed);
            const area = isClosed ? polygonArea(expandedVertices) : 0;
            updateGlobalBounds(expandedVertices);
            const bbox = calculateBoundingBox(expandedVertices);

            entityObj = {
              id,
              type: ent.type,
              sourceType: ent.sourceType || ent.type,
              layer: layerName,
              color: entColor,
              vertices: expandedVertices,
              isClosed,
              length: len,
              area,
              perimeter: len,
              boundingBox: bbox,
              lineTypeName: entLinetype,
              lineWeight: entLineweight,
              handle: entHandle,
              raw: ent,
            };
          }
        }
        break;
      }

      case 'ELLIPSE':
      case 'SPLINE':
      case 'LEADER': {
        const sourcePoints: CadPoint[] = ent.type === 'ELLIPSE'
          ? sampleEllipse(ent)
          : ent.type === 'SPLINE'
            ? sampleSpline(ent)
            : ent.vertices || [];
        const vertices = sourcePoints.map((point) => transformBlockPoint(point, blockTransforms));
        if (vertices.length >= 2) {
          const isClosed = ent.type === 'SPLINE' ? Boolean(ent.closed) :
            ent.type === 'ELLIPSE' ? Math.abs((ent.endAngle ?? Math.PI * 2) - (ent.startAngle ?? 0)) >= Math.PI * 2 - 1e-4 : false;
          const length = polylineLength(vertices, isClosed);
          updateGlobalBounds(vertices);
          entityObj = {
            id,
            type: 'LWPOLYLINE',
            sourceType: ent.sourceType || ent.type,
            layer: layerName,
            color: entColor,
            vertices,
            isClosed,
            length,
            perimeter: length,
            area: isClosed ? polygonArea(vertices) : 0,
            boundingBox: calculateBoundingBox(vertices),
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case 'CIRCLE': {
        if (ent.center && ent.radius !== undefined) {
          const center = transformBlockPoint({ x: ent.center.x, y: ent.center.y, z: ent.center.z || 0 }, blockTransforms);
          const nonUniformScale = blockTransforms.some((transform) => Math.abs(Math.abs(transform.scale.x) - Math.abs(transform.scale.y)) > 1e-9);
          if (nonUniformScale) {
            const vertices = Array.from({ length: 65 }, (_, index) => {
              const angle = Math.PI * 2 * index / 64;
              return transformBlockPoint({ x: ent.center.x + Math.cos(angle) * ent.radius, y: ent.center.y + Math.sin(angle) * ent.radius, z: ent.center.z || 0 }, blockTransforms);
            });
            const length = polylineLength(vertices, true);
            updateGlobalBounds(vertices);
            entityObj = { id, type: 'LWPOLYLINE', sourceType: 'CIRCLE', layer: layerName, color: entColor, vertices, isClosed: true, length, perimeter: length, area: polygonArea(vertices), boundingBox: calculateBoundingBox(vertices), lineTypeName: entLinetype, lineWeight: entLineweight, handle: entHandle, raw: ent };
            break;
          }
          const r = ent.radius * blockTransforms.reduce((value, transform) => value * Math.abs(transform.scale.x), 1);

          const bboxPoints = [
            { x: center.x - r, y: center.y - r },
            { x: center.x + r, y: center.y + r },
          ];
          updateGlobalBounds(bboxPoints);
          const bbox = calculateBoundingBox(bboxPoints);
          const circum = 2 * Math.PI * r;
          const area = circleArea(r);

          entityObj = {
            id,
            type: 'CIRCLE',
            layer: layerName,
            color: entColor,
            center,
            radius: r,
            length: circum,
            perimeter: circum,
            area,
            boundingBox: bbox,
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case 'ARC': {
        if (ent.center && ent.radius !== undefined) {
          if (blockTransforms.length) {
            const isMirrored = blockTransforms.reduce(
              (acc, t) => acc * (t.scale.x * t.scale.y < 0 ? -1 : 1),
              1
            ) < 0;

            let startAngle = Number(ent.startAngle) || 0;
            let endAngle = Number(ent.endAngle) || 0;
            if (startAngle > 2 * Math.PI || endAngle > 2 * Math.PI) {
              startAngle = (startAngle * Math.PI) / 180;
              endAngle = (endAngle * Math.PI) / 180;
            }
            if (isMirrored) {
              const temp = Math.PI - startAngle;
              startAngle = Math.PI - endAngle;
              endAngle = temp;
            }
            while (endAngle <= startAngle) endAngle += Math.PI * 2;
            const count = Math.max(12, Math.ceil(64 * (endAngle - startAngle) / (Math.PI * 2)));
            const vertices = Array.from({ length: count + 1 }, (_, index) => {
              const angle = startAngle + (endAngle - startAngle) * index / count;
              return transformBlockPoint({ x: ent.center.x + Math.cos(angle) * ent.radius, y: ent.center.y + Math.sin(angle) * ent.radius, z: ent.center.z || 0 }, blockTransforms);
            });
            const length = polylineLength(vertices, false);
            updateGlobalBounds(vertices);
            entityObj = { id, type: 'LWPOLYLINE', sourceType: 'ARC', layer: layerName, color: entColor, vertices, isClosed: false, length, perimeter: length, area: 0, boundingBox: calculateBoundingBox(vertices), lineTypeName: entLinetype, lineWeight: entLineweight, handle: entHandle, raw: ent };
            break;
          }
          let center: CadPoint = { x: ent.center.x, y: ent.center.y, z: ent.center.z || 0 };
          let r = ent.radius;
          let startAngle = ent.startAngle !== undefined ? ent.startAngle : 0;
          let endAngle = ent.endAngle !== undefined ? ent.endAngle : Math.PI * 2;

          if (startAngle > 2 * Math.PI || endAngle > 2 * Math.PI) {
            startAngle = (startAngle * Math.PI) / 180;
            endAngle = (endAngle * Math.PI) / 180;
          }

          const arcLen = arcLength(r, startAngle, endAngle);
          const arcBox = arcBoundingBox(center.x, center.y, r, startAngle, endAngle);
          const bbox = {
            minX: arcBox.minX,
            minY: arcBox.minY,
            maxX: arcBox.maxX,
            maxY: arcBox.maxY,
            width: arcBox.maxX - arcBox.minX,
            height: arcBox.maxY - arcBox.minY,
          };
          updateGlobalBounds([{ x: bbox.minX, y: bbox.minY }, { x: bbox.maxX, y: bbox.maxY }]);

          entityObj = {
            id,
            type: 'ARC',
            layer: layerName,
            color: entColor,
            center,
            radius: r,
            startAngle,
            endAngle,
            length: arcLen,
            perimeter: arcLen,
            area: 0,
            boundingBox: bbox,
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case '3DFACE':
      case 'SOLID':
      case 'TRACE': {
        const rawPts: CadPoint[] = ent.vertices || ent.points || [
          { x: ent.x1 ?? ent.x ?? 0, y: ent.y1 ?? ent.y ?? 0, z: ent.z1 ?? ent.z ?? 0 },
          { x: ent.x2 ?? 0, y: ent.y2 ?? 0, z: ent.z2 ?? 0 },
          { x: ent.x3 ?? 0, y: ent.y3 ?? 0, z: ent.z3 ?? 0 },
          { x: ent.x4 ?? ent.x3 ?? 0, y: ent.y4 ?? ent.y3 ?? 0, z: ent.z4 ?? ent.z3 ?? 0 },
        ];
        const pts: CadPoint[] = rawPts
          .filter((p: any) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
          .map((p: any) => transformBlockPoint({ x: p.x, y: p.y, z: p.z || 0 }, blockTransforms));

        if (pts.length === 4 && Math.abs(pts[2].x - pts[3].x) < 1e-4 && Math.abs(pts[2].y - pts[3].y) < 1e-4) {
          pts.pop();
        }
        if (pts.length >= 3) {
          updateGlobalBounds(pts);
          const bbox = calculateBoundingBox(pts);
          const area = polygonArea(pts);
          const perim = polylineLength(pts, true);
          entityObj = {
            id,
            type: 'SOLID',
            sourceType: ent.type,
            layer: layerName,
            color: entColor,
            vertices: pts,
            isClosed: true,
            length: perim,
            perimeter: perim,
            area,
            boundingBox: bbox,
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      case 'HATCH': {
        if (Array.isArray(ent.hatchLoops) && ent.hatchLoops.length) {
          const hatchLoops = ent.hatchLoops.map((loop: any[]) => {
            const vertices: CadPoint[] = [];
            for (let pointIndex = 0; pointIndex < loop.length; pointIndex++) {
              const current = loop[pointIndex];
              const next = loop[(pointIndex + 1) % loop.length];
              if (current.bulge && Math.abs(current.bulge) > 1e-4) {
                vertices.push(...interpolateBulge(current, next, current.bulge, 12).slice(0, -1).map((point) => transformBlockPoint(point, blockTransforms)));
              } else {
                vertices.push(transformBlockPoint(current, blockTransforms));
              }
            }
            return vertices;
          }).filter((loop: CadPoint[]) => loop.length >= 3);
          const vertices = hatchLoops[0] || [];
          const allPoints = hatchLoops.flat();
          if (vertices.length >= 3) {
            const perimeter = polylineLength(vertices, true);
            updateGlobalBounds(allPoints);
            entityObj = {
              id,
              type: 'HATCH',
              sourceType: 'HATCH',
              layer: layerName,
              color: entColor,
              vertices,
              hatchLoops,
              hatchSolid: Boolean(ent.hatchSolid),
              hatchPatternLines: ent.hatchPatternLines || [],
              hatchScale: Number(ent.hatchScale) || 1,
              hatchAngle: Number(ent.hatchAngle) || 0,
              isClosed: true,
              length: perimeter,
              perimeter,
              area: polygonArea(vertices),
              boundingBox: calculateBoundingBox(allPoints),
              lineTypeName: entLinetype,
              lineWeight: entLineweight,
              handle: entHandle,
              raw: ent,
            };
          }
        } else if (ent.boundaryLoops && Array.isArray(ent.boundaryLoops)) {
          for (const loop of ent.boundaryLoops) {
            if (loop.entities && Array.isArray(loop.entities)) {
              loop.entities.forEach((subEnt: any) => {
                processSingleEntity(subEnt, layerName, entColor, blockTransforms, instancePrefix);
              });
            }
          }
        }
        break;
      }

      case 'INSERT': {
        const blockName = ent.name || ent.block;
        const block = blocksMap[blockName];
        const basePosition: CadPoint = ent.position || { x: ent.x || 0, y: ent.y || 0, z: ent.z || 0 };
        const scale = {
          x: ent.xScale ?? ent.xscale ?? ent.scale?.x ?? 1,
          y: ent.yScale ?? ent.yscale ?? ent.scale?.y ?? 1,
          z: ent.zScale ?? ent.zscale ?? ent.scale?.z ?? 1,
        };
        const rotation = ent.rotation || 0;

        if (block && block.entities && Array.isArray(block.entities)) {
          const columns = Math.max(1, Number(ent.columnCount) || 1);
          const rows = Math.max(1, Number(ent.rowCount) || 1);
          const rotationRadians = rotation * Math.PI / 180;
          for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
              const localOffsetX = column * (Number(ent.columnSpacing) || 0);
              const localOffsetY = row * (Number(ent.rowSpacing) || 0);
              const scaledOffsetX = localOffsetX * scale.x;
              const scaledOffsetY = localOffsetY * scale.y;
              const position: CadPoint = {
                x: basePosition.x + scaledOffsetX * Math.cos(rotationRadians) - scaledOffsetY * Math.sin(rotationRadians),
                y: basePosition.y + scaledOffsetX * Math.sin(rotationRadians) + scaledOffsetY * Math.cos(rotationRadians),
                z: basePosition.z || 0,
              };
              const transform: BlockTransform = {
                position,
                basePoint: block.position || { x: 0, y: 0, z: 0 },
                scale,
                rotation,
              };
              const nestedTransforms = [...blockTransforms, transform];
              const nestedPrefix = `${id}[${row},${column}]`;
              for (const childEnt of block.entities) {
                processSingleEntity(childEnt, layerName, entColor, nestedTransforms, nestedPrefix);
              }
            }
          }
        } else {
          const pos = transformBlockPoint(basePosition, blockTransforms);
          updateGlobalBounds([pos]);
          entityObj = {
            id,
            type: 'INSERT',
            sourceType: 'INSERT',
            layer: layerName,
            color: entColor,
            startPoint: pos,
            vertices: [pos],
            text: blockName,
            length: 0,
            area: 0,
            boundingBox: { minX: pos.x - 0.2, minY: pos.y - 0.2, maxX: pos.x + 0.2, maxY: pos.y + 0.2 },
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }

        // Extract and display attached block attributes (ATTRIB)
        const rawAttribs = ent.attributes || ent.attribs;
        if (Array.isArray(rawAttribs) && rawAttribs.length > 0) {
          rawAttribs.forEach((attr: any, aIdx: number) => {
            const rawVal = attr.text || attr.value || '';
            const cleaned = cleanDxfText(rawVal);
            if (!cleaned) return;
            if (attr.invisible || (attr.flags && (attr.flags & 1) !== 0)) return;

            const attrPos = transformBlockPoint(
              attr.position || attr.startPoint || basePosition,
              blockTransforms
            );
            const attrH = Number(attr.textHeight || attr.height) || 0.8;
            const attrRot = (Number(attr.rotation) || 0) + rotation;

            processSingleEntity(
              {
                type: 'TEXT',
                sourceType: 'ATTRIB',
                handle: attr.handle || `${entHandle}_attr_${aIdx}`,
                layer: attr.layer || layerName,
                text: cleaned,
                position: attrPos,
                height: attrH,
                rotation: attrRot,
                color: entColor,
              },
              layerName,
              entColor,
              blockTransforms,
              `${id}[attr_${aIdx}]`
            );
          });
        }
        break;
      }

      case 'TEXT':
      case 'MTEXT': {
        const rawText = ent.text || ent.string || '';
        const cleanedText = cleanDxfText(rawText);
        const textH = Number(ent.textHeight || ent.height) || 1.0;
        const textRot = Number(ent.rotation) || 0;
        const p = transformBlockPoint({
          x: ent.startPoint ? ent.startPoint.x : ent.position ? ent.position.x : 0,
          y: ent.startPoint ? ent.startPoint.y : ent.position ? ent.position.y : 0,
          z: 0,
        }, blockTransforms);

        const lines = (cleanedText || ' ').split('\n');
        const maxLen = Math.max(...lines.map((l) => l.length), 1);
        const approxWidth = maxLen * textH * 0.65;
        const approxHeight = lines.length * textH * 1.25;
        const rad = (textRot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const corners = [
          p,
          { x: p.x + approxWidth * cos, y: p.y + approxWidth * sin },
          { x: p.x - approxHeight * sin, y: p.y + approxHeight * cos },
          { x: p.x + approxWidth * cos - approxHeight * sin, y: p.y + approxWidth * sin + approxHeight * cos },
        ];
        updateGlobalBounds(corners);
        const bbox = calculateBoundingBox(corners);

        entityObj = {
          id,
          type: ent.type,
          layer: layerName,
          color: entColor,
          startPoint: p,
          text: cleanedText,
          textHeight: textH,
          textRotation: textRot,
          textAlign: ent.halign || ent.alignment || 'left',
          length: 0,
          area: 0,
          perimeter: 0,
          boundingBox: bbox,
          lineTypeName: entLinetype,
          lineWeight: entLineweight,
          handle: entHandle,
          raw: ent,
        };
        break;
      }

      case 'DIMENSION': {
        const dimBlockName = ent.block || ent.name || ent.anonymousBlock;
        const dimBlock = dimBlockName ? blocksMap[dimBlockName] : undefined;

        if (dimBlock && Array.isArray(dimBlock.entities) && dimBlock.entities.length > 0) {
          // Explode the anonymous block that CAD generated for this dimension
          const nestedPrefix = `${id}[dim]`;
          for (const childEnt of dimBlock.entities) {
            processSingleEntity(childEnt, layerName, entColor, blockTransforms, nestedPrefix);
          }
          break;
        }

        // Draw dimension line from definition points (13/23 and 14/24 or definitionPoint)
        const rawStart = ent.linearOrAngularPoint1 || ent.definitionPoint2 || ent.definitionPoint || ent.start;
        const rawEnd = ent.linearOrAngularPoint2 || ent.definitionPoint3 || ent.end;
        if (!rawStart || !rawEnd || (rawStart.x === 0 && rawStart.y === 0 && rawEnd.x === 0 && rawEnd.y === 0)) {
          break;
        }

        const p1 = transformBlockPoint({ x: rawStart.x, y: rawStart.y, z: rawStart.z || 0 }, blockTransforms);
        const p2 = transformBlockPoint({ x: rawEnd.x, y: rawEnd.y, z: rawEnd.z || 0 }, blockTransforms);
        const len = distanceBetween(p1, p2);
        updateGlobalBounds([p1, p2]);

        const rawDimText = (ent.text || '').trim();
        const actualVal = Number.isFinite(ent.actualMeasurement) && ent.actualMeasurement > 0
          ? ent.actualMeasurement
          : len;

        const formattedValStr = Math.abs(actualVal - Math.round(actualVal)) < 0.001
          ? String(Math.round(actualVal))
          : actualVal.toFixed(2);

        let resolvedDimText = '';
        if (!rawDimText || rawDimText === '<>' || rawDimText === ' ') {
          resolvedDimText = formattedValStr;
        } else if (rawDimText.includes('<>')) {
          resolvedDimText = cleanDxfText(rawDimText.replace(/<>/g, formattedValStr));
        } else {
          resolvedDimText = cleanDxfText(rawDimText);
        }

        entityObj = {
          id,
          type: 'DIMENSION',
          layer: layerName,
          color: entColor,
          startPoint: p1,
          endPoint: p2,
          vertices: [p1, p2],
          text: resolvedDimText,
          length: len,
          area: 0,
          perimeter: len,
          boundingBox: calculateBoundingBox([p1, p2]),
          lineTypeName: entLinetype,
          lineWeight: entLineweight,
          handle: entHandle,
          raw: ent,
        };
        break;
      }

      case 'RAY':
      case 'XLINE': {
        const basePt = ent.basePoint || ent.position || { x: ent.x || 0, y: ent.y || 0, z: 0 };
        const dirVec = ent.directionVector || ent.unitVector || { x: ent.dx ?? 1, y: ent.dy ?? 0, z: 0 };
        const dirLen = Math.hypot(dirVec.x, dirVec.y);
        if (dirLen > 1e-6) {
          const ux = dirVec.x / dirLen;
          const uy = dirVec.y / dirLen;
          const span = 500;
          const p1 = transformBlockPoint(
            ent.type === 'RAY' ? basePt : { x: basePt.x - ux * span, y: basePt.y - uy * span, z: basePt.z || 0 },
            blockTransforms
          );
          const p2 = transformBlockPoint(
            { x: basePt.x + ux * span, y: basePt.y + uy * span, z: basePt.z || 0 },
            blockTransforms
          );
          const len = distanceBetween(p1, p2);
          updateGlobalBounds([p1, p2]);
          entityObj = {
            id,
            type: 'LINE',
            sourceType: ent.type,
            layer: layerName,
            color: entColor,
            startPoint: p1,
            endPoint: p2,
            vertices: [p1, p2],
            length: len,
            area: 0,
            perimeter: len,
            boundingBox: calculateBoundingBox([p1, p2]),
            lineTypeName: entLinetype || 'CENTER',
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
        break;
      }

      default: {
        if (ent.vertices && ent.vertices.length > 0) {
          const vertices: CadPoint[] = ent.vertices.map((v: any) => transformBlockPoint({ x: v.x, y: v.y, z: v.z || 0 }, blockTransforms));
          updateGlobalBounds(vertices);
          entityObj = {
            id,
            type: ent.type,
            layer: layerName,
            color: entColor,
            vertices,
            boundingBox: calculateBoundingBox(vertices),
            lineTypeName: entLinetype,
            lineWeight: entLineweight,
            handle: entHandle,
            raw: ent,
          };
        }
      }
    }

    if (entityObj) {
      entities.push(entityObj);
    }
  }

  // Process all root entities
  rawEntities.forEach((ent: any) => {
    processSingleEntity(ent);
  });

  if (globalMinX === Infinity) {
    globalMinX = 0;
    globalMinY = 0;
    globalMaxX = 20;
    globalMaxY = 15;
  }

  const width = Math.max(0.1, globalMaxX - globalMinX);
  const height = Math.max(0.1, globalMaxY - globalMinY);

  const globalBounds: CadBounds = {
    minX: globalMinX,
    minY: globalMinY,
    maxX: globalMaxX,
    maxY: globalMaxY,
    width,
    height,
  };

  const modelBounds = computeModelBounds(entities, globalBounds);

  // Auto-detect units: from DXF header $INSUNITS, $MEASUREMENT or coordinate magnitude
  let detectedUnits: DrawingUnit = units;
  if (parsed?.header?.$INSUNITS !== undefined) {
    const code = Number(parsed.header.$INSUNITS);
    if (code === 4) detectedUnits = 'mm';
    else if (code === 5) detectedUnits = 'cm';
    else if (code === 6) detectedUnits = 'm';
    else if (code === 1) detectedUnits = 'in';
    else if (code === 2) detectedUnits = 'ft';
  } else if (parsed?.header?.$MEASUREMENT !== undefined && Number(parsed.header.$MEASUREMENT) === 0 && (units === 'm' || units === 'mm')) {
    detectedUnits = 'in';
  } else if (units === 'm') {
    // If user passed default 'm', but building dimensions are in the hundreds or thousands (e.g. > 500),
    // it is civil/architectural mm drafting (e.g. 60,000 mm is a 60m building, not 60km)
    if (modelBounds.width > 500 || modelBounds.height > 500) {
      detectedUnits = 'mm';
    }
  }

  // Extract custom or standard linetypes
  const linetypes: Record<string, CadLinetype> = { ...STANDARD_CAD_LINETYPES };
  if (parsed?.tables?.lineType?.lineTypes) {
    for (const [name, ltData] of Object.entries<any>(parsed.tables.lineType.lineTypes)) {
      const upperName = name.toUpperCase();
      if (ltData && ltData.pattern && Array.isArray(ltData.pattern)) {
        linetypes[upperName] = {
          name: upperName,
          pattern: ltData.pattern,
          description: ltData.description || '',
        };
      }
    }
  }

  // Extract text styles
  const textStyles: Record<string, { height?: number; widthFactor?: number; fontFamily?: string }> = {};
  if (parsed?.tables?.style?.styles) {
    for (const [name, styleData] of Object.entries<any>(parsed.tables.style.styles)) {
      textStyles[name] = {
        height: styleData.fixedTextHeight,
        widthFactor: styleData.widthFactor,
        fontFamily: styleData.fontFamily || styleData.primaryFontFileName,
      };
    }
  }

  // Extract layouts
  const layoutSet = new Set<string>(['Model']);
  if (parsed?.tables?.layout?.layouts) {
    for (const lName of Object.keys(parsed.tables.layout.layouts)) {
      if (lName) layoutSet.add(lName);
    }
  }
  for (const ent of entities) {
    if (ent.raw?.layout) {
      layoutSet.add(ent.raw.layout);
    } else if (ent.raw?.inPaperSpace || ent.raw?.paperSpace === 1) {
      layoutSet.add('Layout1');
    }
  }
  const layouts = Array.from(layoutSet);

  // Spatial Index for O(1)/O(K) hit-testing and fast viewport culling
  const spatialIndex = buildSpatialIndex(entities, globalBounds);

  return {
    id: `drawing_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    fileName,
    fileType: 'dxf',
    uploadedAt: new Date().toISOString(),
    units: detectedUnits,
    unitScaleFactor: getUnitScaleFactor(detectedUnits),
    layers,
    entities,
    bounds: globalBounds,
    modelBounds,
    spatialIndex,
    linetypes,
    textStyles,
    layouts,
  };
}

/**
 * Robustly calculates the tight bounding box of the building model cluster.
 * Rejects remote layout sheets, isolated title blocks, and distant detail callouts.
 */
export function computeModelBounds(entities: CadEntity[], globalBounds: CadBounds): CadBounds {
  if (!entities || entities.length === 0) return globalBounds;

  const xs: number[] = [];
  const ys: number[] = [];

  let wallColCount = 0;
  for (const ent of entities) {
    const l = (ent.layer || '').toLowerCase();
    if (l.includes('wall') || l.includes('col') || l.includes('beam') || l.includes('slab')) {
      wallColCount++;
    }
  }

  const filterByCore = wallColCount > 15;

  for (const ent of entities) {
    if (ent.raw && (ent.raw.inPaperSpace || ent.raw.paperSpace === 1)) continue;
    const l = (ent.layer || '').toLowerCase();
    // Exclude title blocks, layout margins, schedules
    if (/ttlb|title|defpoint|paper|layout|sched/i.test(l)) continue;
    if (filterByCore && !/wall|col|beam|slab|glaz|door|win|flor|arch|struct/i.test(l)) {
      continue;
    }

    const pts: CadPoint[] = [];
    if (ent.startPoint) pts.push(ent.startPoint);
    if (ent.endPoint) pts.push(ent.endPoint);
    if (ent.center) pts.push(ent.center);
    if (ent.vertices) pts.push(...ent.vertices);

    for (const p of pts) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }

  // Fallback to all entities if filtered collection is too small
  if (xs.length < 10) {
    for (const ent of entities) {
      if (ent.raw && (ent.raw.inPaperSpace || ent.raw.paperSpace === 1)) continue;
      const pts: CadPoint[] = [];
      if (ent.startPoint) pts.push(ent.startPoint);
      if (ent.endPoint) pts.push(ent.endPoint);
      if (ent.center) pts.push(ent.center);
      if (ent.vertices) pts.push(...ent.vertices);
      for (const p of pts) {
        xs.push(p.x);
        ys.push(p.y);
      }
    }
  }

  if (xs.length === 0) return globalBounds;

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  // 2nd percentile to 98th percentile rejects isolated far-away title block frames & detail blocks
  const pLow = xs.length > 50 ? 0.02 : 0;
  const pHigh = xs.length > 50 ? 0.98 : 1.0;

  const minX = xs[Math.floor(xs.length * pLow)];
  const maxX = xs[Math.min(xs.length - 1, Math.floor(xs.length * pHigh))];
  const minY = ys[Math.floor(ys.length * pLow)];
  const maxY = ys[Math.min(ys.length - 1, Math.floor(ys.length * pHigh))];

  const rawW = maxX - minX;
  const rawH = maxY - minY;

  if (rawW <= 0 || rawH <= 0) return globalBounds;

  // Add 5% padding around the building
  const padX = rawW * 0.05;
  const padY = rawH * 0.05;

  return {
    minX: minX - padX,
    minY: minY - padY,
    maxX: maxX + padX,
    maxY: maxY + padY,
    width: rawW + padX * 2,
    height: rawH + padY * 2,
  };
}

/**
 * Retrieves the effective model bounds for rendering, fitting, and centering.
 * If drawing.modelBounds is missing or outdated, computes it on the fly.
 */
export function getEffectiveModelBounds(drawing: CadDrawingData): CadBounds {
  if (drawing.modelBounds && drawing.modelBounds.width > 0 && drawing.modelBounds.height > 0) {
    return drawing.modelBounds;
  }
  return computeModelBounds(drawing.entities, drawing.bounds);
}
