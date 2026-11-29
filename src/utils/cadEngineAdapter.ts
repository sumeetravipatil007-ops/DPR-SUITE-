import type {
  CadBounds,
  CadDrawingData,
  CadEntity,
  CadHatchPatternLine,
  CadLayer,
  CadPoint,
  DrawingUnit,
} from '../types/cad';
import { parseDXFBuffer } from '../cad-engine/dxfParser';
import { buildCADScene } from '../cad-engine/geometryEngine';
import type { Point2D, RenderPrimitive } from '../cad-engine/types';
import {
  arcLength,
  buildSpatialIndex,
  calculateBoundingBox,
  circleArea,
  polygonArea,
  polylineLength,
} from './cadGeometry';

function getDrawingUnit(insUnits: number, fallback: DrawingUnit, bounds: CadBounds): DrawingUnit {
  const unitsByCode: Partial<Record<number, DrawingUnit>> = {
    1: 'in',
    2: 'ft',
    4: 'mm',
    5: 'cm',
    6: 'm',
  };
  const detected = unitsByCode[insUnits] ?? fallback;
  if (detected === 'm' && (bounds.width > 500 || bounds.height > 500)) return 'mm';
  return detected;
}

function toCadPoints(points: Point2D[]): CadPoint[] {
  return points.map(({ x, y }) => ({ x, y, z: 0 }));
}

function toCadEntity(primitive: RenderPrimitive): CadEntity {
  const common = {
    id: primitive.meta.handle !== '—' ? `${primitive.id}:${primitive.meta.handle}` : primitive.id,
    layer: primitive.layer,
    color: primitive.colorHex.toUpperCase(),
    lineTypeName: primitive.lineType,
    boundingBox: primitive.bbox,
    handle: primitive.meta.handle,
    raw: {
      type: primitive.meta.rawType,
      handle: primitive.meta.handle,
      layer: primitive.layer,
      blockPath: primitive.meta.blockPath,
      layoutName: primitive.layoutName,
      properties: primitive.meta.properties,
    },
  };

  switch (primitive.kind) {
    case 'polyline': {
      const vertices = toCadPoints(primitive.points);
      const isLine = primitive.meta.rawType === 'LINE' && vertices.length >= 2;
      const length = polylineLength(vertices, primitive.closed);
      return {
        ...common,
        type: isLine ? 'LINE' : 'LWPOLYLINE',
        sourceType: primitive.meta.rawType,
        vertices,
        startPoint: isLine ? vertices[0] : undefined,
        endPoint: isLine ? vertices[vertices.length - 1] : undefined,
        isClosed: primitive.closed,
        length,
        perimeter: length,
        area: primitive.closed ? polygonArea(vertices) : 0,
      };
    }
    case 'circle': {
      const circumference = 2 * Math.PI * primitive.radius;
      return {
        ...common,
        type: 'CIRCLE',
        center: { x: primitive.cx, y: primitive.cy, z: 0 },
        radius: primitive.radius,
        length: circumference,
        perimeter: circumference,
        area: circleArea(primitive.radius),
      };
    }
    case 'arc': {
      const startAngle = (primitive.startAngleDeg * Math.PI) / 180;
      const endAngle = (primitive.endAngleDeg * Math.PI) / 180;
      const length = arcLength(primitive.radius, startAngle, endAngle);
      return {
        ...common,
        type: 'ARC',
        center: { x: primitive.cx, y: primitive.cy, z: 0 },
        radius: primitive.radius,
        startAngle,
        endAngle,
        length,
        perimeter: length,
        area: 0,
      };
    }
    case 'ellipse': {
      const vertices = toCadPoints(primitive.points);
      const isClosed = Math.abs(primitive.endParam - primitive.startParam) >= Math.PI * 2 - 1e-4;
      const length = polylineLength(vertices, isClosed);
      return {
        ...common,
        type: 'LWPOLYLINE',
        sourceType: 'ELLIPSE',
        vertices,
        isClosed,
        length,
        perimeter: length,
        area: isClosed ? polygonArea(vertices) : 0,
      };
    }
    case 'text':
      return {
        ...common,
        type: primitive.meta.rawType === 'MTEXT' ? 'MTEXT' : 'TEXT',
        sourceType: primitive.meta.rawType,
        startPoint: { x: primitive.x, y: primitive.y, z: 0 },
        text: primitive.text,
        textHeight: primitive.height,
        textRotation: primitive.rotationDeg,
        textAlign: primitive.textAlign,
        textVerticalAlign: primitive.vAnchor,
        textWidthFactor: primitive.widthFactor,
        textObliqueAngle: primitive.obliqueAngleDeg,
        textLineSpacingFactor: primitive.lineSpacingFactor,
        textFitWidth: primitive.fitWidth,
        length: 0,
        area: 0,
      };
    case 'hatch': {
      const hatchLoops = primitive.loops.map(toCadPoints);
      const hatchPatternLines: CadHatchPatternLine[] = primitive.patternLines.map((line) => ({
        angle: line.angleDeg,
        origin: { x: line.baseX, y: line.baseY, z: 0 },
        offset: { x: line.offsetX, y: line.offsetY, z: 0 },
        dashes: line.dashes,
      }));
      const vertices = hatchLoops[0] ?? [];
      const perimeter = polylineLength(vertices, true);
      return {
        ...common,
        type: 'HATCH',
        sourceType: 'HATCH',
        vertices,
        hatchLoops,
        hatchSolid: primitive.solid,
        hatchPatternLines,
        hatchScale: primitive.patternScale,
        hatchAngle: primitive.patternAngleDeg,
        hatchStyle: primitive.hatchStyle,
        hatchPatternName: primitive.patternName,
        isClosed: true,
        length: perimeter,
        perimeter,
        area: polygonArea(vertices),
      };
    }
    case 'point':
      return {
        ...common,
        type: 'POINT',
        startPoint: { x: primitive.x, y: primitive.y, z: 0 },
        vertices: [{ x: primitive.x, y: primitive.y, z: 0 }],
        length: 0,
        area: 0,
      };
  }
}

export function parseDxfBufferWithCadEngine(
  buffer: ArrayBuffer,
  fileName: string,
  fallbackUnits: DrawingUnit
): CadDrawingData | null {
  const document = parseDXFBuffer(buffer);
  const scene = buildCADScene(document, fileName, buffer.byteLength);
  if (scene.primitives.length === 0) return null;

  const bounds: CadBounds = {
    ...scene.extents,
    width: Math.max(0.1, scene.extents.maxX - scene.extents.minX),
    height: Math.max(0.1, scene.extents.maxY - scene.extents.minY),
  };
  const entities = scene.primitives.map(toCadEntity);
  const layers: Record<string, CadLayer> = Object.fromEntries(
    scene.layers.map((layer) => [layer.name, {
      name: layer.name,
      color: layer.resolvedHex.toUpperCase(),
      visible: layer.visible,
      locked: (layer.flags & 4) !== 0,
      entityCount: layer.entityCount,
      lineTypeName: layer.lineType,
    }])
  );
  if (!layers['0']) {
    layers['0'] = { name: '0', color: '#E6EDF6', visible: true, locked: false, entityCount: 0 };
  }

  const units = getDrawingUnit(document.header.insUnits, fallbackUnits, bounds);
  const modelBounds = scene.documentExtents
    ? {
        ...scene.documentExtents,
        width: Math.max(0.1, scene.documentExtents.maxX - scene.documentExtents.minX),
        height: Math.max(0.1, scene.documentExtents.maxY - scene.documentExtents.minY),
      }
    : bounds;

  return {
    id: `drawing_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    fileName,
    fileType: 'dxf',
    uploadedAt: new Date().toISOString(),
    units,
    unitScaleFactor: units === 'mm' ? 0.001 : units === 'cm' ? 0.01 : units === 'in' ? 0.0254 : units === 'ft' ? 0.3048 : 1,
    layers,
    entities,
    bounds,
    modelBounds,
    spatialIndex: buildSpatialIndex(entities, bounds),
    layouts: scene.layouts,
  };
}

export function parseDxfWithCadEngine(
  dxfString: string,
  fileName: string,
  fallbackUnits: DrawingUnit
): CadDrawingData | null {
  if (!dxfString.trim()) return null;
  const encoded = new TextEncoder().encode(dxfString);
  const buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
  return parseDxfBufferWithCadEngine(buffer, fileName, fallbackUnits);
}