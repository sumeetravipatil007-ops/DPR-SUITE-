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
function transformBlockPoint(
  p: CadPoint,
  pos: CadPoint,
  scale: { x: number; y: number },
  rotationDeg: number
): CadPoint {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const sx = p.x * scale.x;
  const sy = p.y * scale.y;

  const rx = sx * cos - sy * sin;
  const ry = sx * sin + sy * cos;

  return {
    x: rx + pos.x,
    y: ry + pos.y,
    z: (p.z || 0) + (pos.z || 0),
  };
}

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
  let layerIndex = 0;
  if (parsed?.tables?.layer?.layers) {
    for (const [layerName, layerData] of Object.entries<any>(parsed.tables.layer.layers)) {
      const parsedColor = layerData.color !== undefined ? getAciColor(layerData.color, '') : '';
      const color =
        parsedColor && parsedColor !== '#94A3B8' && parsedColor !== '#F8FAFC' && parsedColor !== '#64748B'
          ? parsedColor
          : suggestLayerColor(layerName, layerIndex++);

      layers[layerName] = {
        name: layerName,
        color,
        visible: layerData.visible !== false && (layerData.flags ? (layerData.flags & 1) === 0 : true),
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
  const rawEntities = parsed?.entities || [];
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

  function processSingleEntity(ent: any, parentLayer?: string, parentColor?: string, blockTransform?: { pos: CadPoint; scale: { x: number; y: number }; rotation: number }) {
    const layerName = ent.layer || parentLayer || '0';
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

    // In CAD standard, entities with color 256 or undefined inherit BYLAYER color:
    const hasExplicitColor = ent.color !== undefined && ent.color !== null && ent.color !== 256 && ent.color !== 0;
    const entColor = parentColor || (hasExplicitColor ? getAciColor(ent.color, layers[layerName].color) : undefined);
    entityCounter++;
    const id = ent.handle || `ent_${entityCounter}_${ent.type}`;

    let entityObj: CadEntity | null = null;

    switch (ent.type) {
      case 'LINE': {
        if (ent.vertices && ent.vertices.length >= 2) {
          let p1: CadPoint = { x: ent.vertices[0].x, y: ent.vertices[0].y, z: ent.vertices[0].z || 0 };
          let p2: CadPoint = { x: ent.vertices[1].x, y: ent.vertices[1].y, z: ent.vertices[1].z || 0 };

          if (blockTransform) {
            p1 = transformBlockPoint(p1, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
            p2 = transformBlockPoint(p2, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
          }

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
            let pCurrent: CadPoint = { x: rawVerts[i].x, y: rawVerts[i].y, z: rawVerts[i].z || 0 };
            if (blockTransform) {
              pCurrent = transformBlockPoint(pCurrent, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
            }

            const bulge = rawVerts[i].bulge;
            const hasNext = i < rawVerts.length - 1 || isClosed;

            if (bulge && Math.abs(bulge) > 1e-4 && hasNext) {
              const nextIndex = (i + 1) % rawVerts.length;
              let pNext: CadPoint = { x: rawVerts[nextIndex].x, y: rawVerts[nextIndex].y, z: rawVerts[nextIndex].z || 0 };
              if (blockTransform) {
                pNext = transformBlockPoint(pNext, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
              }
              const arcPoints = interpolateBulge(pCurrent, pNext, bulge, 6);
              // Avoid duplicate start point
              expandedVertices.push(...arcPoints.slice(0, -1));
            } else {
              expandedVertices.push(pCurrent);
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

      case 'CIRCLE': {
        if (ent.center && ent.radius !== undefined) {
          let center: CadPoint = { x: ent.center.x, y: ent.center.y, z: ent.center.z || 0 };
          let r = ent.radius;

          if (blockTransform) {
            center = transformBlockPoint(center, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
            r = r * Math.abs(blockTransform.scale.x);
          }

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
          let center: CadPoint = { x: ent.center.x, y: ent.center.y, z: ent.center.z || 0 };
          let r = ent.radius;
          let startAngle = ent.startAngle !== undefined ? ent.startAngle : 0;
          let endAngle = ent.endAngle !== undefined ? ent.endAngle : Math.PI * 2;

          if (startAngle > 2 * Math.PI || endAngle > 2 * Math.PI) {
            startAngle = (startAngle * Math.PI) / 180;
            endAngle = (endAngle * Math.PI) / 180;
          }

          if (blockTransform) {
            center = transformBlockPoint(center, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
            r = r * Math.abs(blockTransform.scale.x);
            const rotRad = (blockTransform.rotation * Math.PI) / 180;
            startAngle += rotRad;
            endAngle += rotRad;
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
            let pt: CadPoint = { x: p.x, y: p.y, z: p.z || 0 };
            if (blockTransform) {
              pt = transformBlockPoint(pt, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
            }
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
                processSingleEntity(subEnt, layerName, entColor, blockTransform);
              });
            }
          }
        }
        break;
      }

      case 'INSERT': {
        // Block Reference Explosion & Resolution
        const blockName = ent.name || ent.block;
        const block = blocksMap[blockName];

        const pos: CadPoint = {
          x: ent.position ? ent.position.x : ent.x || 0,
          y: ent.position ? ent.position.y : ent.y || 0,
          z: ent.position ? ent.position.z || 0 : 0,
        };

        const scale = {
          x: ent.xscale !== undefined ? ent.xscale : (ent.scale?.x ?? 1),
          y: ent.yscale !== undefined ? ent.yscale : (ent.scale?.y ?? 1),
        };
        const rotation = ent.rotation !== undefined ? ent.rotation : 0;

        if (block && block.entities && Array.isArray(block.entities)) {
          // Explode block child entities into world space
          for (const childEnt of block.entities) {
            processSingleEntity(childEnt, layerName, entColor, { pos, scale, rotation });
          }
        } else {
          // If block definition not found, create anchor marker
          updateGlobalBounds([pos]);
          entityObj = {
            id,
            type: 'INSERT',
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
        let p: CadPoint = {
          x: ent.startPoint ? ent.startPoint.x : ent.position ? ent.position.x : 0,
          y: ent.startPoint ? ent.startPoint.y : ent.position ? ent.position.y : 0,
          z: 0,
        };
        if (blockTransform) {
          p = transformBlockPoint(p, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
        }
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
        // Dimension entity
        let p1: CadPoint = { x: ent.start ? ent.start.x : 0, y: ent.start ? ent.start.y : 0 };
        let p2: CadPoint = { x: ent.end ? ent.end.x : 0, y: ent.end ? ent.end.y : 0 };
        if (blockTransform) {
          p1 = transformBlockPoint(p1, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
          p2 = transformBlockPoint(p2, blockTransform.pos, blockTransform.scale, blockTransform.rotation);
        }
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
          text: ent.text || `${len.toFixed(2)}`,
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
          let vertices: CadPoint[] = ent.vertices.map((v: any) => ({ x: v.x, y: v.y, z: v.z || 0 }));
          if (blockTransform) {
            vertices = vertices.map((v) => transformBlockPoint(v, blockTransform.pos, blockTransform.scale, blockTransform.rotation));
          }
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

