import DxfParser from 'dxf-parser';
import {
  CadBounds,
  CadDrawingData,
  CadEntity,
  CadLayer,
  CadPoint,
  DrawingUnit,
} from '../types/cad';
import {

  calculateBoundingBox,
  distanceBetween,
  polygonArea,
  polylineLength,
  arcLength,
  circleArea,
  interpolateBulge,
} from './cadGeometry';
import { getAciColor, suggestLayerColor } from './dxfColors';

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
function sanitizeDxf(dxf: string): string {
  if (!dxf) return '';
  let cleaned = dxf.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Fix LINE entity where point 2 Y-coordinate code was set to 20 instead of 21:
  cleaned = cleaned.replace(/(11\n[^\n]+\n)20(\n)/g, '$121$2');
  return cleaned;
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

const extractLeaderEntities = (dxf: string): any[] => {
  const lines = dxf.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const groups: { code: number; value: string }[] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (Number.isFinite(code)) groups.push({ code, value: lines[index + 1].trim() });
  }
  const leaders: any[] = [];
  let section = '';
  for (let index = 0; index < groups.length;) {
    const group = groups[index];
    if (group.code === 0 && group.value === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value;
      index += 2;
      continue;
    }
    if (group.code === 0 && group.value === 'ENDSEC') {
      section = '';
      index++;
      continue;
    }
    if (section !== 'ENTITIES' || group.code !== 0 || group.value !== 'LEADER') {
      index++;
      continue;
    }
    const leader: any = { type: 'LEADER', vertices: [] };
    const entityGroups: typeof groups = [];
    index++;
    while (index < groups.length && groups[index].code !== 0) entityGroups.push(groups[index++]);
    const xs = entityGroups.filter((item) => item.code === 10).map((item) => Number(item.value));
    const ys = entityGroups.filter((item) => item.code === 20).map((item) => Number(item.value));
    const zs = entityGroups.filter((item) => item.code === 30).map((item) => Number(item.value));
    leader.vertices = xs.map((x, pointIndex) => ({ x, y: ys[pointIndex] || 0, z: zs[pointIndex] || 0 }));
    for (const item of entityGroups) {
      if (item.code === 5) leader.handle = item.value;
      if (item.code === 8) leader.layer = item.value;
      if (item.code === 62) leader.colorIndex = Number(item.value);
      if (item.code === 420) leader.trueColor = Number(item.value);
      if (item.code === 60) leader.visible = Number(item.value) === 0;
    }
    if (leader.vertices.length >= 2) leaders.push(leader);
  }
  return leaders;
};

const extractHatchBoundaries = (dxf: string): any[] => {
  const lines = dxf.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const groups: { code: number; value: string }[] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (Number.isFinite(code)) groups.push({ code, value: lines[index + 1].trim() });
  }
  const boundaries: any[] = [];
  let section = '';
  for (let index = 0; index < groups.length;) {
    if (groups[index].code === 0 && groups[index].value === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value;
      index += 2;
      continue;
    }
    if (groups[index].code === 0 && groups[index].value === 'ENDSEC') {
      section = '';
      index++;
      continue;
    }
    if (section !== 'ENTITIES' || groups[index].code !== 0 || groups[index].value !== 'HATCH') {
      index++;
      continue;
    }

    const entityGroups: typeof groups = [];
    index++;
    while (index < groups.length && groups[index].code !== 0) entityGroups.push(groups[index++]);
    const layer = entityGroups.find((group) => group.code === 8)?.value || '0';
    const handle = entityGroups.find((group) => group.code === 5)?.value || `hatch_${boundaries.length}`;
    let loopIndex = 0;

    for (let groupIndex = 0; groupIndex < entityGroups.length; groupIndex++) {
      if (entityGroups[groupIndex].code !== 92) continue;
      const pathFlags = Number(entityGroups[groupIndex].value);
      const vertexCountIndex = entityGroups.findIndex((group, candidateIndex) => candidateIndex > groupIndex && group.code === 93);
      if (vertexCountIndex < 0) continue;
      const vertexCount = Number(entityGroups[vertexCountIndex].value);
      if (!Number.isFinite(vertexCount) || vertexCount <= 0) continue;

      if ((pathFlags & 2) !== 0) {
        const vertices: any[] = [];
        let current: any = null;
        for (let vertexIndex = vertexCountIndex + 1; vertexIndex < entityGroups.length && vertices.length < vertexCount; vertexIndex++) {
          const item = entityGroups[vertexIndex];
          if (item.code === 10) {
            if (current?.y !== undefined) vertices.push(current);
            current = { x: Number(item.value), bulge: 0 };
          } else if (current && item.code === 20) {
            current.y = Number(item.value);
          } else if (current && item.code === 42) {
            current.bulge = Number(item.value);
          } else if (item.code === 92) {
            break;
          }
        }
        if (current?.y !== undefined && vertices.length < vertexCount) vertices.push(current);
        if (vertices.length >= 2) {
          const flags = Number(entityGroups.slice(vertexCountIndex + 1).find((item) => item.code === 73)?.value || 1);
          boundaries.push({ type: 'LWPOLYLINE', handle: `${handle}_loop_${loopIndex++}`, layer, vertices, shape: flags !== 0, closed: flags !== 0, sourceType: 'HATCH' });
        }
      } else {
        let edgesRead = 0;
        for (let edgeIndex = vertexCountIndex + 1; edgeIndex < entityGroups.length && edgesRead < vertexCount; edgeIndex++) {
          if (entityGroups[edgeIndex].code !== 72) continue;
          const edgeType = Number(entityGroups[edgeIndex].value);
          edgesRead++;
          if (edgeType !== 1) continue;
          const edgeGroups = entityGroups.slice(edgeIndex + 1).slice(0, 4);
          const coordinates = new Map<number, number>();
          edgeGroups.forEach((item) => coordinates.set(item.code, Number(item.value)));
          if (![10, 20, 11, 21].every((code) => coordinates.has(code))) continue;
          boundaries.push({
            type: 'LINE',
            handle: `${handle}_edge_${loopIndex++}`,
            layer,
            vertices: [
              { x: coordinates.get(10), y: coordinates.get(20) },
              { x: coordinates.get(11), y: coordinates.get(21) },
            ],
            sourceType: 'HATCH',
          });
        }
      }
    }
  }
  return boundaries;
};

const extractLayerTrueColors = (dxf: string): Record<string, string> => {
  const lines = dxf.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const groups: { code: number; value: string }[] = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (Number.isFinite(code)) groups.push({ code, value: lines[index + 1].trim() });
  }
  const colors: Record<string, string> = {};
  let section = '';
  let inLayerTable = false;
  let layerName = '';
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index];
    if (group.code === 0 && group.value === 'SECTION' && groups[index + 1]?.code === 2) {
      section = groups[index + 1].value;
      index++;
      continue;
    }
    if (group.code === 0 && group.value === 'ENDSEC') {
      section = '';
      inLayerTable = false;
      continue;
    }
    if (section !== 'TABLES') continue;
    if (group.code === 0 && group.value === 'TABLE' && groups[index + 1]?.value === 'LAYER') {
      inLayerTable = true;
      index++;
      continue;
    }
    if (!inLayerTable) continue;
    if (group.code === 0 && group.value === 'ENDTAB') {
      inLayerTable = false;
      continue;
    }
    if (group.code === 0 && group.value === 'LAYER') {
      layerName = '';
      continue;
    }
    if (group.code === 2) layerName = group.value;
    if (group.code === 420 && layerName) {
      const color = trueColorHex(Number(group.value));
      if (color) colors[layerName] = color;
    }
  }
  return colors;
};

export function parseDxfString(
  dxfString: string,
  fileName: string,
  units: DrawingUnit = 'm'
): CadDrawingData {
  const sanitized = sanitizeDxf(dxfString);
  const parser = new DxfParser();
  let parsed: any = null;

  try {
    parsed = parser.parseSync(sanitized);
  } catch (err: any) {
    console.warn('dxf-parser initial parse warning, retrying with raw:', err);
    try {
      parsed = parser.parseSync(dxfString);
    } catch (fallbackErr: any) {
      console.error('dxf-parser failed:', fallbackErr);
    }
  }

  const layers: Record<string, CadLayer> = {};
  const layerTrueColors = extractLayerTrueColors(dxfString);
  let layerIndex = 0;
  if (parsed?.tables?.layer?.layers) {
    for (const [layerName, layerData] of Object.entries<any>(parsed.tables.layer.layers)) {
      const parsedColor = layerData.color !== undefined ? getAciColor(layerData.color, '') : '';
      const color = layerTrueColors[layerName] || (
        parsedColor && parsedColor !== '#94A3B8' && parsedColor !== '#F8FAFC' && parsedColor !== '#64748B'
          ? parsedColor
          : suggestLayerColor(layerName, layerIndex++)
      );

      layers[layerName] = {
        name: layerName,
        color,
        visible: layerData.visible !== false && !layerData.frozen && (layerData.flags ? (layerData.flags & 3) === 0 : true),
        locked: false,
        entityCount: 0,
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
  const rawEntities = [...(parsed?.entities || []), ...extractLeaderEntities(dxfString), ...extractHatchBoundaries(dxfString)];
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

    let entityObj: CadEntity | null = null;

    switch (ent.type) {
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
            entityObj = { id, type: 'LWPOLYLINE', sourceType: 'CIRCLE', layer: layerName, color: entColor, vertices, isClosed: true, length, perimeter: length, area: polygonArea(vertices), boundingBox: calculateBoundingBox(vertices), raw: ent };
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
            raw: ent,
          };
        }
        break;
      }

      case 'ARC': {
        if (ent.center && ent.radius !== undefined) {
          if (blockTransforms.length) {
            const startAngle = Number(ent.startAngle) || 0;
            let endAngle = Number(ent.endAngle) || 0;
            while (endAngle <= startAngle) endAngle += Math.PI * 2;
            const count = Math.max(12, Math.ceil(64 * (endAngle - startAngle) / (Math.PI * 2)));
            const vertices = Array.from({ length: count + 1 }, (_, index) => {
              const angle = startAngle + (endAngle - startAngle) * index / count;
              return transformBlockPoint({ x: ent.center.x + Math.cos(angle) * ent.radius, y: ent.center.y + Math.sin(angle) * ent.radius, z: ent.center.z || 0 }, blockTransforms);
            });
            const length = polylineLength(vertices, false);
            updateGlobalBounds(vertices);
            entityObj = { id, type: 'LWPOLYLINE', sourceType: 'ARC', layer: layerName, color: entColor, vertices, isClosed: false, length, perimeter: length, area: 0, boundingBox: calculateBoundingBox(vertices), raw: ent };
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
          const bboxPoints = [
            { x: center.x - r, y: center.y - r },
            { x: center.x + r, y: center.y + r },
          ];
          updateGlobalBounds(bboxPoints);
          const bbox = calculateBoundingBox(bboxPoints);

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
            raw: ent,
          };
        }
        break;
      }

      case 'SOLID':
      case 'TRACE': {
        // Solids (e.g. column fill, hatching) usually have 4 vertices (10, 11, 12, 13)
        const pts: CadPoint[] = [];
        if (ent.points && Array.isArray(ent.points)) {
          ent.points.forEach((p: any) => {
            const pt = transformBlockPoint({ x: p.x, y: p.y, z: p.z || 0 }, blockTransforms);
            pts.push(pt);
          });
        }
        if (pts.length >= 3) {
          updateGlobalBounds(pts);
          const bbox = calculateBoundingBox(pts);
          const area = polygonArea(pts);
          const perim = polylineLength(pts, true);
          entityObj = {
            id,
            type: 'SOLID',
            layer: layerName,
            color: entColor,
            vertices: pts,
            isClosed: true,
            length: perim,
            perimeter: perim,
            area,
            boundingBox: bbox,
            raw: ent,
          };
        }
        break;
      }

      case 'HATCH': {
        // Boundary loops of hatch
        if (ent.boundaryLoops && Array.isArray(ent.boundaryLoops)) {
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
              const nestedPrefix = `${instancePrefix ? `${instancePrefix}/` : ''}${id}[${row},${column}]`;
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
            raw: ent,
          };
        }
        break;
      }

      case 'TEXT':
      case 'MTEXT': {
        const p = transformBlockPoint({
          x: ent.startPoint ? ent.startPoint.x : ent.position ? ent.position.x : 0,
          y: ent.startPoint ? ent.startPoint.y : ent.position ? ent.position.y : 0,
          z: 0,
        }, blockTransforms);
        updateGlobalBounds([p]);
        entityObj = {
          id,
          type: ent.type,
          layer: layerName,
          color: entColor,
          startPoint: p,
          text: ent.text || ent.string || '',
          length: 0,
          area: 0,
          boundingBox: { minX: p.x, minY: p.y, maxX: p.x + 1.5, maxY: p.y + 0.6 },
          raw: ent,
        };
        break;
      }

      case 'DIMENSION': {
        const rawStart = ent.linearOrAngularPoint1 || ent.start || ent.anchorPoint || ent.insertionPoint || { x: 0, y: 0 };
        const rawEnd = ent.linearOrAngularPoint2 || ent.end || ent.middleOfText || rawStart;
        const p1 = transformBlockPoint({ x: rawStart.x, y: rawStart.y, z: rawStart.z || 0 }, blockTransforms);
        const p2 = transformBlockPoint({ x: rawEnd.x, y: rawEnd.y, z: rawEnd.z || 0 }, blockTransforms);
        const len = distanceBetween(p1, p2);
        updateGlobalBounds([p1, p2]);
        entityObj = {
          id,
          type: 'DIMENSION',
          layer: layerName,
          color: entColor,
          startPoint: p1,
          endPoint: p2,
          vertices: [p1, p2],
          text: ent.text || (Number.isFinite(ent.actualMeasurement) ? String(ent.actualMeasurement) : `${len.toFixed(2)}`),
          length: len,
          area: 0,
          perimeter: len,
          boundingBox: calculateBoundingBox([p1, p2]),
          raw: ent,
        };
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

  // Auto-detect units: from DXF header $INSUNITS or coordinate magnitude
  let detectedUnits: DrawingUnit = units;
  if (parsed?.header?.$INSUNITS !== undefined) {
    const code = Number(parsed.header.$INSUNITS);
    if (code === 4) detectedUnits = 'mm';
    else if (code === 5) detectedUnits = 'cm';
    else if (code === 6) detectedUnits = 'm';
    else if (code === 1) detectedUnits = 'in';
    else if (code === 2) detectedUnits = 'ft';
  } else if (units === 'm') {
    // If user passed default 'm', but building dimensions are in the hundreds or thousands (e.g. > 500),
    // it is civil/architectural mm drafting (e.g. 60,000 mm is a 60m building, not 60km)
    if (modelBounds.width > 500 || modelBounds.height > 500) {
      detectedUnits = 'mm';
    }
  }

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

