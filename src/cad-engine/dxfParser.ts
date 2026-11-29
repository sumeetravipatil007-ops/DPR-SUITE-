import type {
  DwgInspectionInfo,
  HatchBoundaryLoop,
  HatchEdge,
  HatchPatternLine,
  Point2D,
  RawBlockDefinition,
  RawDXFDocument,
  RawDXFEntity,
  RawSpatialFilter,
} from './types';

interface GroupPair {
  code: number;
  value: string;
}

const ACAD_VERSION_LABELS: Record<string, string> = {
  AC1006: 'AutoCAD R10',
  AC1009: 'AutoCAD R11/R12',
  AC1012: 'AutoCAD R13',
  AC1014: 'AutoCAD R14',
  AC1015: 'AutoCAD 2000/2002',
  AC1018: 'AutoCAD 2004/2006',
  AC1021: 'AutoCAD 2007/2009',
  AC1024: 'AutoCAD 2010/2012',
  AC1027: 'AutoCAD 2013/2017',
  AC1032: 'AutoCAD 2018–2025',
};

export function getAcadVersionLabel(code: string): string {
  return ACAD_VERSION_LABELS[code.trim()] ?? (code || 'Unknown DXF');
}

export function getInsUnitsInfo(insUnits: number): { label: string; short: string } {
  const map: Record<number, { label: string; short: string }> = {
    0: { label: 'Unitless', short: 'u' },
    1: { label: 'Inches', short: 'in' },
    2: { label: 'Feet', short: 'ft' },
    3: { label: 'Miles', short: 'mi' },
    4: { label: 'Millimeters', short: 'mm' },
    5: { label: 'Centimeters', short: 'cm' },
    6: { label: 'Meters', short: 'm' },
    7: { label: 'Kilometers', short: 'km' },
    8: { label: 'Microinches', short: 'µin' },
    9: { label: 'Mils', short: 'mil' },
    10: { label: 'Yards', short: 'yd' },
    11: { label: 'Angstroms', short: 'Å' },
    12: { label: 'Nanometers', short: 'nm' },
    13: { label: 'Microns', short: 'µm' },
    14: { label: 'Decimeters', short: 'dm' },
    15: { label: 'Decameters', short: 'dam' },
    16: { label: 'Hectometers', short: 'hm' },
    17: { label: 'Gigameters', short: 'Gm' },
    18: { label: 'Astronomical Units', short: 'AU' },
    19: { label: 'Light Years', short: 'ly' },
    20: { label: 'Parsecs', short: 'pc' },
  };
  return map[insUnits] ?? { label: 'Unitless', short: 'u' };
}

export function inspectDwgHeader(fileName: string, buffer: ArrayBuffer): DwgInspectionInfo {
  const bytes = new Uint8Array(buffer);
  const headerSlice = bytes.slice(0, Math.min(12, bytes.length));
  const versionCode = Array.from(headerSlice.slice(0, 6))
    .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ''))
    .join('');
  const isValidDwgSignature = /^AC10\d\d$/.test(versionCode);

  return {
    fileName,
    fileSizeBytes: buffer.byteLength,
    versionCode: isValidDwgSignature ? versionCode : 'Unknown',
    versionLabel: isValidDwgSignature
      ? getAcadVersionLabel(versionCode)
      : 'Unrecognized DWG Header',
    isValidDwgSignature,
  };
}

function isBinaryDXF(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  const sentinel = 'AutoCAD Binary DXF';
  for (let i = 0; i < sentinel.length; i++) {
    if (bytes[i] !== sentinel.charCodeAt(i)) return false;
  }
  return true;
}

function parseBinaryDXFPairs(bytes: Uint8Array, warnings: string[]): GroupPair[] {
  const pairs: GroupPair[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  // Sentinel is "AutoCAD Binary DXF\r\n\x1a\x00" (22 bytes)
  let offset = 22;

  // Detect 1-byte vs 2-byte group codes (R14+ uses 2-byte group codes)
  const useTwoByteCode = offset + 2 <= bytes.length && view.getUint16(offset, true) === 0;

  while (offset < bytes.length) {
    let code: number;
    if (useTwoByteCode) {
      if (offset + 2 > bytes.length) break;
      code = view.getInt16(offset, true);
      offset += 2;
    } else {
      const b = bytes[offset++];
      if (b === 255) {
        if (offset + 2 > bytes.length) break;
        code = view.getInt16(offset, true);
        offset += 2;
      } else {
        code = b;
      }
    }

    let value = '';
    if (
      (code >= 0 && code <= 9) ||
      code === 100 ||
      code === 102 ||
      code === 105 ||
      (code >= 300 && code <= 369) ||
      (code >= 390 && code <= 399) ||
      (code >= 410 && code <= 419) ||
      (code >= 430 && code <= 439) ||
      (code >= 470 && code <= 479) ||
      code === 999 ||
      (code >= 1000 && code <= 1009)
    ) {
      // Null-terminated string
      const start = offset;
      while (offset < bytes.length && bytes[offset] !== 0) offset++;
      value = decoder.decode(bytes.subarray(start, offset));
      if (offset < bytes.length) offset++; // skip null
    } else if (
      (code >= 10 && code <= 59) ||
      (code >= 110 && code <= 149) ||
      (code >= 210 && code <= 239) ||
      (code >= 460 && code <= 469) ||
      (code >= 1010 && code <= 1059)
    ) {
      if (offset + 8 > bytes.length) break;
      value = String(view.getFloat64(offset, true));
      offset += 8;
    } else if (
      (code >= 60 && code <= 79) ||
      (code >= 170 && code <= 179) ||
      (code >= 270 && code <= 289) ||
      (code >= 370 && code <= 389) ||
      (code >= 400 && code <= 409) ||
      (code >= 1060 && code <= 1070)
    ) {
      if (offset + 2 > bytes.length) break;
      value = String(view.getInt16(offset, true));
      offset += 2;
    } else if (
      (code >= 90 && code <= 99) ||
      (code >= 420 && code <= 429) ||
      (code >= 440 && code <= 459) ||
      code === 1071
    ) {
      if (offset + 4 > bytes.length) break;
      value = String(view.getInt32(offset, true));
      offset += 4;
    } else if (code >= 290 && code <= 299) {
      if (offset + 1 > bytes.length) break;
      value = String(bytes[offset] !== 0 ? 1 : 0);
      offset += 1;
    } else if (code >= 310 && code <= 319) {
      if (offset + 1 > bytes.length) break;
      const len = bytes[offset++];
      offset = Math.min(bytes.length, offset + len);
      value = '';
    } else {
      warnings.push(`Stopped binary DXF scan at unsupported group code ${code}`);
      break;
    }

    pairs.push({ code, value });
  }

  return pairs;
}

function parseAsciiDXFPairs(text: string, warnings: string[]): GroupPair[] {
  const lines = text.split(/\r\n|\r|\n/);
  const pairs: GroupPair[] = [];
  let i = 0;

  while (i + 1 < lines.length) {
    const rawCode = lines[i].trim();
    if (rawCode === '') {
      i++;
      continue;
    }
    const code = Number.parseInt(rawCode, 10);
    if (Number.isNaN(code)) {
      // Error-recovery scan: skip malformed line and keep searching for valid group code
      if (warnings.length < 15) {
        warnings.push(`Recovered from malformed DXF group code at line ${i + 1}: "${rawCode}"`);
      }
      i++;
      continue;
    }
    const value = lines[i + 1] ?? '';
    pairs.push({ code, value: value.trimEnd() });
    i += 2;
  }

  return pairs;
}

function num(v: string): number {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

function intVal(v: string): number {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

function parseEntityPairs(pairs: GroupPair[], startIdx: number): { entity: RawDXFEntity; nextIdx: number } {
  const type = pairs[startIdx].value.trim().toUpperCase();
  const entity: RawDXFEntity = {
    type,
    handle: '',
    layer: '0',
  };

  let i = startIdx + 1;

  // Entity-specific accumulators
  const vertices: Array<{ x: number; y: number; bulge?: number }> = [];
  let currentVertex: { x: number; y: number; bulge?: number } | null = null;
  const knots: number[] = [];
  const controlPoints: Point2D[] = [];
  const fitPoints: Point2D[] = [];
  let currentCtrlPt: Partial<Point2D> = {};
  let currentFitPt: Partial<Point2D> = {};
  const textChunks: string[] = [];
  const wipeoutVertices: Point2D[] = [];
  let currentWipeoutVert: Point2D | null = null;

  // HATCH state machine accumulators
  const hatchLoops: HatchBoundaryLoop[] = [];
  const hatchPatternLines: HatchPatternLine[] = [];
  let hatchMode: 'header' | 'boundary_poly' | 'boundary_edge' | 'pattern_lines' | 'seeds' = 'header';
  let currentHatchLoop: HatchBoundaryLoop | null = null;
  let currentPolyPt: { x: number; y: number; bulge?: number } | null = null;
  let currentEdgeType = 0;
  let currentEdge: Record<string, unknown> | null = null;
  let currentSplineCtrlPt: Partial<Point2D> = {};
  let currentSplineFitPt: Partial<Point2D> = {};
  let expectedEdgeCount = 0;
  let currentPatternLine: HatchPatternLine | null = null;

  const flushPolyPt = () => {
    if (currentPolyPt && currentHatchLoop) {
      currentHatchLoop.vertices.push(currentPolyPt);
      currentPolyPt = null;
    }
  };

  const flushEdge = () => {
    if (!currentEdge || !currentHatchLoop) return;
    if (currentEdgeType === 1) {
      currentHatchLoop.edges.push({
        kind: 'line',
        x1: (currentEdge.x1 as number) ?? 0,
        y1: (currentEdge.y1 as number) ?? 0,
        x2: (currentEdge.x2 as number) ?? 0,
        y2: (currentEdge.y2 as number) ?? 0,
      });
    } else if (currentEdgeType === 2) {
      currentHatchLoop.edges.push({
        kind: 'arc',
        cx: (currentEdge.cx as number) ?? 0,
        cy: (currentEdge.cy as number) ?? 0,
        radius: (currentEdge.radius as number) ?? 0,
        startAngle: (currentEdge.startAngle as number) ?? 0,
        endAngle: (currentEdge.endAngle as number) ?? 360,
        ccw: currentEdge.ccw !== false,
      });
    } else if (currentEdgeType === 3) {
      currentHatchLoop.edges.push({
        kind: 'ellipse',
        cx: (currentEdge.cx as number) ?? 0,
        cy: (currentEdge.cy as number) ?? 0,
        majorX: (currentEdge.majorX as number) ?? 1,
        majorY: (currentEdge.majorY as number) ?? 0,
        minorRatio: (currentEdge.minorRatio as number) ?? 0.5,
        startAngle: (currentEdge.startAngle as number) ?? 0,
        endAngle: (currentEdge.endAngle as number) ?? Math.PI * 2,
        ccw: currentEdge.ccw !== false,
      });
    } else if (currentEdgeType === 4) {
      const spEdge: HatchEdge = {
        kind: 'spline',
        degree: (currentEdge.degree as number) ?? 3,
        knots: (currentEdge.knots as number[]) ?? [],
        controlPoints: (currentEdge.controlPoints as Point2D[]) ?? [],
        fitPoints: (currentEdge.fitPoints as Point2D[]) ?? [],
      };
      if (spEdge.controlPoints.length >= 2 || spEdge.fitPoints.length >= 2) {
        currentHatchLoop.edges.push(spEdge);
      }
    }
    currentEdge = null;
    currentSplineCtrlPt = {};
    currentSplineFitPt = {};
  };

  const flushHatchLoop = () => {
    flushPolyPt();
    flushEdge();
    if (currentHatchLoop) {
      if (currentHatchLoop.vertices.length > 0 || currentHatchLoop.edges.length > 0) {
        hatchLoops.push(currentHatchLoop);
      }
      currentHatchLoop = null;
    }
    currentEdgeType = 0;
    expectedEdgeCount = 0;
  };

  const flushPatternLine = () => {
    if (currentPatternLine) {
      hatchPatternLines.push(currentPatternLine);
      currentPatternLine = null;
    }
  };

  // SOLID / 3DFACE corners
  const corners: Array<Partial<Point2D>> = [{}, {}, {}, {}];

  const group102Stack: string[] = [];
  let embeddedDepth = 0;

  while (i < pairs.length && pairs[i].code !== 0) {
    const { code, value } = pairs[i];
    const trimmed = value.trim();

    // Skip XDATA (1000+), Embedded Objects (101), and ACAD_REACTORS / dictionary groups ({ ... })
    if (code >= 1000) {
      i++;
      continue;
    }
    if (code === 101) {
      embeddedDepth++;
      i++;
      continue;
    }
    if (embeddedDepth > 0) {
      i++;
      continue;
    }
    if (code === 102) {
      if (trimmed.startsWith('{')) {
        group102Stack.push(trimmed.toUpperCase());
      } else if (trimmed.startsWith('}') && group102Stack.length > 0) {
        group102Stack.pop();
      }
      i++;
      continue;
    }
    if (group102Stack.length > 0) {
      const topGroup = group102Stack[group102Stack.length - 1];
      if (topGroup === '{ACAD_XDICTIONARY' && code === 360 && trimmed) {
        entity.xdictHandle = trimmed.toUpperCase();
      }
      i++;
      continue;
    }

    // Common DXF entity group codes
    if (code === 5) entity.handle = trimmed;
    else if (code === 8) entity.layer = trimmed || '0';
    else if (code === 62) entity.colorIndex = intVal(trimmed);
    else if (code === 420) entity.trueColor = intVal(trimmed);
    else if (code === 6) entity.lineType = trimmed;
    else if (code === 370) entity.lineWeight = intVal(trimmed);
    else if (code === 67) entity.paperSpace = intVal(trimmed);
    else if (code === 60) entity.invisible = intVal(trimmed) !== 0;
    else if (code === 410) entity.layoutName = trimmed;
    else if (code === 210) entity.extrusion = { ...(entity.extrusion ?? { x: 0, y: 0, z: 1 }), x: num(trimmed) };
    else if (code === 220) entity.extrusion = { ...(entity.extrusion ?? { x: 0, y: 0, z: 1 }), y: num(trimmed) };
    else if (code === 230) entity.extrusion = { ...(entity.extrusion ?? { x: 0, y: 0, z: 1 }), z: num(trimmed) };

    if (type === 'LINE') {
      if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
      else if (code === 11) entity.x2 = num(trimmed);
      else if (code === 21) entity.y2 = num(trimmed);
    } else if (type === 'LWPOLYLINE') {
      if (code === 70) entity.closed = (intVal(trimmed) & 1) === 1;
      else if (code === 10) {
        if (currentVertex) vertices.push(currentVertex);
        currentVertex = { x: num(trimmed), y: 0 };
      } else if (code === 20 && currentVertex) {
        currentVertex.y = num(trimmed);
      } else if (code === 42 && currentVertex) {
        currentVertex.bulge = num(trimmed);
      }
    } else if (type === 'POLYLINE') {
      if (code === 70) entity.closed = (intVal(trimmed) & 1) === 1;
    } else if (type === 'CIRCLE') {
      if (code === 10) entity.cx = num(trimmed);
      else if (code === 20) entity.cy = num(trimmed);
      else if (code === 40) entity.radius = num(trimmed);
    } else if (type === 'ARC') {
      if (code === 10) entity.cx = num(trimmed);
      else if (code === 20) entity.cy = num(trimmed);
      else if (code === 40) entity.radius = num(trimmed);
      else if (code === 50) entity.startAngle = num(trimmed);
      else if (code === 51) entity.endAngle = num(trimmed);
    } else if (type === 'ELLIPSE') {
      if (code === 10) entity.cx = num(trimmed);
      else if (code === 20) entity.cy = num(trimmed);
      else if (code === 11) entity.majorX = num(trimmed);
      else if (code === 21) entity.majorY = num(trimmed);
      else if (code === 40) entity.minorRatio = num(trimmed);
      else if (code === 41) entity.startParam = num(trimmed);
      else if (code === 42) entity.endParam = num(trimmed);
    } else if (type === 'SPLINE') {
      if (code === 70) entity.closed = (intVal(trimmed) & 1) === 1;
      else if (code === 71) entity.degree = intVal(trimmed);
      else if (code === 40) knots.push(num(trimmed));
      else if (code === 10) {
        currentCtrlPt = { x: num(trimmed) };
      } else if (code === 20) {
        currentCtrlPt.y = num(trimmed);
        if (currentCtrlPt.x !== undefined) {
          controlPoints.push({ x: currentCtrlPt.x, y: currentCtrlPt.y });
          currentCtrlPt = {};
        }
      } else if (code === 11) {
        currentFitPt = { x: num(trimmed) };
      } else if (code === 21) {
        currentFitPt.y = num(trimmed);
        if (currentFitPt.x !== undefined) {
          fitPoints.push({ x: currentFitPt.x, y: currentFitPt.y });
          currentFitPt = {};
        }
      }
    } else if (type === 'TEXT' || type === 'ATTRIB' || type === 'ATTDEF') {
      if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
      else if (code === 30) entity.z1 = num(trimmed);
      else if (code === 11) entity.x2 = num(trimmed);
      else if (code === 21) entity.y2 = num(trimmed);
      else if (code === 31) entity.z2 = num(trimmed);
      else if (code === 40) entity.height = num(trimmed);
      else if (code === 41) entity.widthFactor = num(trimmed);
      else if (code === 50) entity.rotation = num(trimmed);
      else if (code === 51) entity.obliqueAngle = num(trimmed);
      else if (code === 70 && type === 'ATTDEF') entity.attdefFlags = intVal(trimmed);
      else if (code === 71) entity.textGenFlags = intVal(trimmed);
      else if (code === 72) entity.hAlign = intVal(trimmed);
      else if (code === 73 && type === 'TEXT') entity.vAlign = intVal(trimmed);
      else if (code === 74 && (type === 'ATTRIB' || type === 'ATTDEF')) entity.vAlign = intVal(trimmed);
      else if (code === 1) entity.text = value;
    } else if (type === 'MTEXT') {
      if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
      else if (code === 30) entity.z1 = num(trimmed);
      else if (code === 11) entity.dirX = num(trimmed);
      else if (code === 21) entity.dirY = num(trimmed);
      else if (code === 31) entity.dirZ = num(trimmed);
      else if (code === 40) entity.height = num(trimmed);
      else if (code === 41) entity.refWidth = num(trimmed);
      else if (code === 44) entity.lineSpacingFactor = num(trimmed);
      else if (code === 50) entity.rotation = num(trimmed);
      else if (code === 71) entity.attachmentPoint = intVal(trimmed);
      else if (code === 72) entity.drawingDirection = intVal(trimmed);
      else if (code === 73) entity.lineSpacingStyle = intVal(trimmed);
      else if (code === 3) textChunks.push(value);
      else if (code === 1) textChunks.push(value);
    } else if (type === 'INSERT') {
      if (code === 2) entity.blockName = trimmed;
      else if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
      else if (code === 30) entity.z1 = num(trimmed);
      else if (code === 41) entity.scaleX = num(trimmed);
      else if (code === 42) entity.scaleY = num(trimmed);
      else if (code === 43) entity.scaleZ = num(trimmed);
      else if (code === 50) entity.rotation = num(trimmed);
      else if (code === 70) entity.colCount = intVal(trimmed);
      else if (code === 71) entity.rowCount = intVal(trimmed);
      else if (code === 44) entity.colSpacing = num(trimmed);
      else if (code === 45) entity.rowSpacing = num(trimmed);
    } else if (type === 'DIMENSION') {
      if (code === 2) entity.dimBlockName = trimmed;
      else if (code === 1) entity.text = value;
      else if (code === 42) entity.dimMeasurement = num(trimmed);
      else if (code === 10) entity.defPoint1 = { ...(entity.defPoint1 ?? { x: 0, y: 0 }), x: num(trimmed) };
      else if (code === 20) entity.defPoint1 = { ...(entity.defPoint1 ?? { x: 0, y: 0 }), y: num(trimmed) };
      else if (code === 11) entity.textMidPoint = { ...(entity.textMidPoint ?? { x: 0, y: 0 }), x: num(trimmed) };
      else if (code === 21) entity.textMidPoint = { ...(entity.textMidPoint ?? { x: 0, y: 0 }), y: num(trimmed) };
      else if (code === 13) entity.defPoint2 = { ...(entity.defPoint2 ?? { x: 0, y: 0 }), x: num(trimmed) };
      else if (code === 23) entity.defPoint2 = { ...(entity.defPoint2 ?? { x: 0, y: 0 }), y: num(trimmed) };
      else if (code === 14) entity.defPoint3 = { ...(entity.defPoint3 ?? { x: 0, y: 0 }), x: num(trimmed) };
      else if (code === 24) entity.defPoint3 = { ...(entity.defPoint3 ?? { x: 0, y: 0 }), y: num(trimmed) };
    } else if (type === 'LEADER' || type === 'MLINE') {
      if (code === 10 || code === 11) {
        if (currentVertex) vertices.push(currentVertex);
        currentVertex = { x: num(trimmed), y: 0 };
      } else if ((code === 20 || code === 21) && currentVertex) {
        currentVertex.y = num(trimmed);
      }
    } else if (type === 'POINT') {
      if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
    } else if (type === 'SOLID' || type === 'TRACE' || type === '3DFACE') {
      if (code === 10) corners[0].x = num(trimmed);
      else if (code === 20) corners[0].y = num(trimmed);
      else if (code === 11) corners[1].x = num(trimmed);
      else if (code === 21) corners[1].y = num(trimmed);
      else if (code === 12) corners[2].x = num(trimmed);
      else if (code === 22) corners[2].y = num(trimmed);
      else if (code === 13) corners[3].x = num(trimmed);
      else if (code === 23) corners[3].y = num(trimmed);
    } else if (type === 'WIPEOUT') {
      if (code === 10) entity.x1 = num(trimmed);
      else if (code === 20) entity.y1 = num(trimmed);
      else if (code === 30) entity.z1 = num(trimmed);
      else if (code === 11) entity.uVec = { ...(entity.uVec ?? { x: 1, y: 0, z: 0 }), x: num(trimmed) };
      else if (code === 21) entity.uVec = { ...(entity.uVec ?? { x: 1, y: 0, z: 0 }), y: num(trimmed) };
      else if (code === 31) entity.uVec = { ...(entity.uVec ?? { x: 1, y: 0, z: 0 }), z: num(trimmed) };
      else if (code === 12) entity.vVec = { ...(entity.vVec ?? { x: 0, y: 1, z: 0 }), x: num(trimmed) };
      else if (code === 22) entity.vVec = { ...(entity.vVec ?? { x: 0, y: 1, z: 0 }), y: num(trimmed) };
      else if (code === 32) entity.vVec = { ...(entity.vVec ?? { x: 0, y: 1, z: 0 }), z: num(trimmed) };
      else if (code === 13) entity.imageSize = { ...(entity.imageSize ?? { x: 1, y: 1 }), x: num(trimmed) };
      else if (code === 23) entity.imageSize = { ...(entity.imageSize ?? { x: 1, y: 1 }), y: num(trimmed) };
      else if (code === 71) entity.clipType = intVal(trimmed);
      else if (code === 280) entity.clipEnabled = intVal(trimmed) !== 0;
      else if (code === 14) {
        if (currentWipeoutVert) wipeoutVertices.push(currentWipeoutVert);
        currentWipeoutVert = { x: num(trimmed), y: 0 };
      } else if (code === 24 && currentWipeoutVert) {
        currentWipeoutVert.y = num(trimmed);
      }
    } else if (type === 'HATCH') {
      if (code === 2) {
        entity.hatchPattern = trimmed;
      } else if (code === 70 && hatchMode === 'header') {
        entity.hatchSolid = intVal(trimmed) === 1;
      } else if (code === 92) {
        // Starts a new boundary loop
        flushHatchLoop();
        const pathFlags = intVal(trimmed);
        const isPolyline = (pathFlags & 2) !== 0;
        currentHatchLoop = {
          pathFlags,
          isPolyline,
          closed: true,
          vertices: [],
          edges: [],
        };
        hatchMode = isPolyline ? 'boundary_poly' : 'boundary_edge';
      } else if (hatchMode === 'boundary_poly' && currentHatchLoop) {
        if (code === 72) {
          // hasBulge flag (ignored safely, bulge 42 still parsed)
        } else if (code === 73) {
          currentHatchLoop.closed = intVal(trimmed) !== 0;
        } else if (code === 93) {
          expectedEdgeCount = intVal(trimmed);
        } else if (code === 10) {
          flushPolyPt();
          const vx = num(trimmed);
          if (Number.isFinite(vx)) {
            currentPolyPt = { x: vx, y: 0 };
          }
        } else if (code === 20 && currentPolyPt) {
          const vy = num(trimmed);
          if (Number.isFinite(vy)) {
            currentPolyPt.y = vy;
          } else {
            currentPolyPt = null;
          }
        } else if (code === 42 && currentPolyPt) {
          const b = num(trimmed);
          if (Number.isFinite(b)) currentPolyPt.bulge = b;
        } else if (code === 97 || code === 75 || code === 76 || code === 78 || code === 98) {
          flushHatchLoop();
          hatchMode = code === 78 ? 'pattern_lines' : code === 98 ? 'seeds' : 'header';
          if (code === 75) entity.hatchStyle = intVal(trimmed);
        }
      } else if (hatchMode === 'boundary_edge' && currentHatchLoop) {
        const nextCode = pairs[i + 1]?.code;
        if (code === 93 && currentEdgeType === 0) {
          expectedEdgeCount = intVal(trimmed);
        } else if (code === 72) {
          flushEdge();
          currentEdgeType = intVal(trimmed);
          currentEdge =
            currentEdgeType === 4
              ? { degree: 3, knots: [], controlPoints: [], fitPoints: [] }
              : currentEdgeType === 2 || currentEdgeType === 3
              ? { ccw: true }
              : {};
        } else if (
          code === 97 &&
          !(currentEdgeType === 4 && (currentHatchLoop.edges.length + 1 < expectedEdgeCount || nextCode === 11))
        ) {
          // End of boundary loop (source boundary object count)
          flushHatchLoop();
          hatchMode = 'header';
        } else if (code === 75 || code === 76 || code === 78 || code === 98) {
          flushHatchLoop();
          hatchMode = code === 78 ? 'pattern_lines' : code === 98 ? 'seeds' : 'header';
          if (code === 75) entity.hatchStyle = intVal(trimmed);
        } else if (currentEdge) {
          if (currentEdgeType === 1) {
            if (code === 10) currentEdge.x1 = num(trimmed);
            else if (code === 20) currentEdge.y1 = num(trimmed);
            else if (code === 11) currentEdge.x2 = num(trimmed);
            else if (code === 21) currentEdge.y2 = num(trimmed);
          } else if (currentEdgeType === 2) {
            if (code === 10) currentEdge.cx = num(trimmed);
            else if (code === 20) currentEdge.cy = num(trimmed);
            else if (code === 40) currentEdge.radius = num(trimmed);
            else if (code === 50) currentEdge.startAngle = num(trimmed);
            else if (code === 51) currentEdge.endAngle = num(trimmed);
            else if (code === 73) currentEdge.ccw = intVal(trimmed) !== 0;
          } else if (currentEdgeType === 3) {
            if (code === 10) currentEdge.cx = num(trimmed);
            else if (code === 20) currentEdge.cy = num(trimmed);
            else if (code === 11) currentEdge.majorX = num(trimmed);
            else if (code === 21) currentEdge.majorY = num(trimmed);
            else if (code === 40) currentEdge.minorRatio = num(trimmed);
            else if (code === 50) currentEdge.startAngle = num(trimmed);
            else if (code === 51) currentEdge.endAngle = num(trimmed);
            else if (code === 73) currentEdge.ccw = intVal(trimmed) !== 0;
          } else if (currentEdgeType === 4) {
            if (code === 94) currentEdge.degree = intVal(trimmed);
            else if (code === 40) (currentEdge.knots as number[]).push(num(trimmed));
            else if (code === 10) currentSplineCtrlPt = { x: num(trimmed) };
            else if (code === 20) {
              currentSplineCtrlPt.y = num(trimmed);
              if (currentSplineCtrlPt.x !== undefined) {
                (currentEdge.controlPoints as Point2D[]).push({
                  x: currentSplineCtrlPt.x,
                  y: currentSplineCtrlPt.y,
                });
                currentSplineCtrlPt = {};
              }
            } else if (code === 11) currentSplineFitPt = { x: num(trimmed) };
            else if (code === 21) {
              currentSplineFitPt.y = num(trimmed);
              if (currentSplineFitPt.x !== undefined) {
                (currentEdge.fitPoints as Point2D[]).push({
                  x: currentSplineFitPt.x,
                  y: currentSplineFitPt.y,
                });
                currentSplineFitPt = {};
              }
            }
          }
        }
      } else if (hatchMode === 'pattern_lines') {
        if (code === 53) {
          flushPatternLine();
          currentPatternLine = {
            angleDeg: num(trimmed),
            baseX: 0,
            baseY: 0,
            offsetX: 0,
            offsetY: 1,
            dashes: [],
          };
        } else if (code === 47 || code === 98 || code === 75 || code === 52 || code === 41) {
          flushPatternLine();
          hatchMode = code === 98 ? 'seeds' : 'header';
          if (code === 75) entity.hatchStyle = intVal(trimmed);
          else if (code === 52) entity.hatchAngle = num(trimmed);
          else if (code === 41) entity.hatchScale = num(trimmed);
        } else if (currentPatternLine) {
          if (code === 43) currentPatternLine.baseX = num(trimmed);
          else if (code === 44) currentPatternLine.baseY = num(trimmed);
          else if (code === 45) currentPatternLine.offsetX = num(trimmed);
          else if (code === 46) currentPatternLine.offsetY = num(trimmed);
          else if (code === 49) currentPatternLine.dashes.push(num(trimmed));
        }
      } else {
        // Header or seeds mode (seed 10/20 points intentionally ignored)
        if (code === 75) entity.hatchStyle = intVal(trimmed);
        else if (code === 52) entity.hatchAngle = num(trimmed);
        else if (code === 41) entity.hatchScale = num(trimmed);
        else if (code === 78) hatchMode = 'pattern_lines';
        else if (code === 98) hatchMode = 'seeds';
      }
    }

    i++;
  }

  if (currentVertex) vertices.push(currentVertex);
  if (vertices.length > 0) entity.vertices = vertices;
  if (currentWipeoutVert) wipeoutVertices.push(currentWipeoutVert);
  if (wipeoutVertices.length > 0) entity.clipVertices = wipeoutVertices;
  if (knots.length > 0) entity.knots = knots;
  if (controlPoints.length > 0) entity.controlPoints = controlPoints;
  if (fitPoints.length > 0) entity.fitPoints = fitPoints;
  if (textChunks.length > 0) entity.text = textChunks.join('');

  if (type === 'HATCH') {
    flushHatchLoop();
    flushPatternLine();
    if (hatchLoops.length > 0) entity.hatchLoops = hatchLoops;
    if (hatchPatternLines.length > 0) entity.hatchPatternLines = hatchPatternLines;
  }

  if (type === 'SOLID' || type === 'TRACE' || type === '3DFACE') {
    const valid = corners.filter((c): c is Point2D => c.x !== undefined && c.y !== undefined);
    if (valid.length >= 3) {
      // DXF SOLID stores corners in bowtie order (0, 1, 3, 2) -> reorder to perimeter
      entity.corners =
        valid.length === 4 ? [valid[0], valid[1], valid[3], valid[2]] : valid;
    }
  }

  return { entity, nextIdx: i };
}

function collectCompositeEntities(
  pairs: GroupPair[],
  startIdx: number,
  endPredicate: (code: number, val: string) => boolean
): { entities: RawDXFEntity[]; nextIdx: number } {
  const entities: RawDXFEntity[] = [];
  let i = startIdx;

  while (i < pairs.length) {
    const { code, value } = pairs[i];
    const upper = value.trim().toUpperCase();

    if (code === 0 && endPredicate(code, upper)) {
      break;
    }

    if (code === 0) {
      const { entity, nextIdx } = parseEntityPairs(pairs, i);
      i = nextIdx;

      if (entity.type === 'POLYLINE') {
        const polyVertices: Array<{ x: number; y: number; bulge?: number }> = [];
        while (i < pairs.length) {
          if (pairs[i].code === 0) {
            const subType = pairs[i].value.trim().toUpperCase();
            if (subType === 'VERTEX') {
              let vx = 0;
              let vy = 0;
              let bulge = 0;
              let vFlags = 0;
              i++;
              while (i < pairs.length && pairs[i].code !== 0) {
                if (pairs[i].code === 10) vx = num(pairs[i].value);
                else if (pairs[i].code === 20) vy = num(pairs[i].value);
                else if (pairs[i].code === 42) bulge = num(pairs[i].value);
                else if (pairs[i].code === 70) vFlags = intVal(pairs[i].value);
                i++;
              }
              const isSplineControlFrame = (vFlags & 16) !== 0;
              const isPolyfaceFaceRecord = (vFlags & 128) !== 0 && (vFlags & 64) === 0;
              if (!isSplineControlFrame && !isPolyfaceFaceRecord) {
                polyVertices.push({ x: vx, y: vy, bulge });
              }
              continue;
            }
            if (subType === 'SEQEND') {
              i++;
              while (i < pairs.length && pairs[i].code !== 0) i++;
              break;
            }
            break;
          }
          i++;
        }
        entity.vertices = polyVertices;
        entities.push(entity);
      } else if (entity.type === 'INSERT') {
        // Check for trailing ATTRIBs until SEQEND
        const attribs: RawDXFEntity[] = [];
        if (i < pairs.length && pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ATTRIB') {
          while (i < pairs.length) {
            if (pairs[i].code === 0) {
              const subType = pairs[i].value.trim().toUpperCase();
              if (subType === 'ATTRIB') {
                const res = parseEntityPairs(pairs, i);
                attribs.push(res.entity);
                i = res.nextIdx;
                continue;
              }
              if (subType === 'SEQEND') {
                i++;
                while (i < pairs.length && pairs[i].code !== 0) i++;
                break;
              }
              break;
            }
            i++;
          }
        }
        if (attribs.length > 0) entity.attribs = attribs;
        entities.push(entity);
      } else if (entity.type !== 'SEQEND' && entity.type !== 'VERTEX') {
        entities.push(entity);
      }
    } else {
      i++;
    }
  }

  return { entities, nextIdx: i };
}

export function parseDXFBuffer(buffer: ArrayBuffer): RawDXFDocument {
  const bytes = new Uint8Array(buffer);
  const warnings: string[] = [];
  const isBin = isBinaryDXF(bytes);
  const pairs = isBin
    ? parseBinaryDXFPairs(bytes, warnings)
    : parseAsciiDXFPairs(new TextDecoder('utf-8', { fatal: false }).decode(bytes), warnings);

  const doc: RawDXFDocument = {
    header: {
      acadVersion: 'AC1027',
      insUnits: 4, // Default mm if unspecified
      lunits: 2,
      pdmode: 0,
      pdsize: 0,
    },
    layers: new Map(),
    blocks: new Map(),
    entities: [],
    layouts: ['Model'],
    warnings,
    fileFormat: isBin ? 'Binary DXF' : 'ASCII DXF',
  };

  // Ensure layer 0 always exists
  doc.layers.set('0', {
    name: '0',
    colorIndex: 7,
    lineType: 'Continuous',
    flags: 0,
    isFrozen: false,
    isOff: false,
  });

  const layoutSet = new Set<string>(['Model']);
  const dictionaries = new Map<string, Map<string, string>>();
  const rawSpatialFilters = new Map<string, RawSpatialFilter>();
  let i = 0;

  while (i < pairs.length) {
    if (pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'SECTION') {
      i++;
      if (i >= pairs.length) break;
      const sectionName = pairs[i].code === 2 ? pairs[i].value.trim().toUpperCase() : '';
      i++;

      if (sectionName === 'HEADER') {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDSEC')) {
          if (pairs[i].code === 9) {
            const varName = pairs[i].value.trim().toUpperCase();
            i++;
            if (varName === '$ACADVER' && i < pairs.length && pairs[i].code === 1) {
              doc.header.acadVersion = pairs[i].value.trim();
            } else if (varName === '$INSUNITS' && i < pairs.length && pairs[i].code === 70) {
              doc.header.insUnits = intVal(pairs[i].value);
            } else if (varName === '$LUNITS' && i < pairs.length && pairs[i].code === 70) {
              doc.header.lunits = intVal(pairs[i].value);
            } else if (varName === '$PDMODE' && i < pairs.length && pairs[i].code === 70) {
              doc.header.pdmode = intVal(pairs[i].value);
            } else if (varName === '$PDSIZE' && i < pairs.length && pairs[i].code === 40) {
              doc.header.pdsize = num(pairs[i].value);
            } else if (
              varName === '$XCLIPFRAME' &&
              i < pairs.length &&
              (pairs[i].code === 290 || pairs[i].code === 70)
            ) {
              doc.header.xclipFrame = intVal(pairs[i].value);
            } else if (varName === '$EXTMIN') {
              const ext: Partial<Point2D> = {};
              while (i < pairs.length && pairs[i].code !== 9 && pairs[i].code !== 0) {
                if (pairs[i].code === 10) ext.x = num(pairs[i].value);
                if (pairs[i].code === 20) ext.y = num(pairs[i].value);
                i++;
              }
              if (ext.x !== undefined && ext.y !== undefined) {
                doc.header.extMin = { x: ext.x, y: ext.y };
              }
              continue;
            } else if (varName === '$EXTMAX') {
              const ext: Partial<Point2D> = {};
              while (i < pairs.length && pairs[i].code !== 9 && pairs[i].code !== 0) {
                if (pairs[i].code === 10) ext.x = num(pairs[i].value);
                if (pairs[i].code === 20) ext.y = num(pairs[i].value);
                i++;
              }
              if (ext.x !== undefined && ext.y !== undefined) {
                doc.header.extMax = { x: ext.x, y: ext.y };
              }
              continue;
            }
          }
          i++;
        }
      } else if (sectionName === 'TABLES') {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDSEC')) {
          if (pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'TABLE') {
            i++;
            const tableType = i < pairs.length && pairs[i].code === 2 ? pairs[i].value.trim().toUpperCase() : '';
            i++;
            if (tableType === 'LAYER') {
              while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDTAB')) {
                if (pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'LAYER') {
                  i++;
                  let name = '0';
                  let colorIndex = 7;
                  let trueColor: number | undefined;
                  let lineType = 'Continuous';
                  let flags = 0;
                  while (i < pairs.length && pairs[i].code !== 0) {
                    const { code, value } = pairs[i];
                    if (code === 2) name = value.trim() || '0';
                    else if (code === 62) colorIndex = intVal(value);
                    else if (code === 420) trueColor = intVal(value);
                    else if (code === 6) lineType = value.trim() || 'Continuous';
                    else if (code === 70) flags = intVal(value);
                    i++;
                  }
                  const isOff = colorIndex < 0;
                  const isFrozen = (flags & 1) === 1;
                  doc.layers.set(name, {
                    name,
                    colorIndex: Math.abs(colorIndex) || 7,
                    trueColor,
                    lineType,
                    flags,
                    isFrozen,
                    isOff,
                  });
                  continue;
                }
                i++;
              }
            } else {
              while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDTAB')) {
                i++;
              }
            }
          }
          i++;
        }
      } else if (sectionName === 'BLOCKS') {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDSEC')) {
          if (pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'BLOCK') {
            i++;
            let blockName = '';
            let blockFlags = 0;
            let baseX = 0;
            let baseY = 0;
            let baseZ = 0;
            let block102Depth = 0;
            while (i < pairs.length && pairs[i].code !== 0) {
              const { code, value } = pairs[i];
              const trimmed = value.trim();
              if (code >= 1000) {
                i++;
                continue;
              }
              if (code === 102) {
                if (trimmed.startsWith('{')) block102Depth++;
                else if (trimmed.startsWith('}') && block102Depth > 0) block102Depth--;
                i++;
                continue;
              }
              if (block102Depth > 0) {
                i++;
                continue;
              }
              if (code === 2) blockName = trimmed;
              else if (code === 70) blockFlags = intVal(value);
              else if (code === 10) baseX = num(value);
              else if (code === 20) baseY = num(value);
              else if (code === 30) baseZ = num(value);
              i++;
            }
            const res = collectCompositeEntities(
              pairs,
              i,
              (_code, val) => val === 'ENDBLK' || val === 'ENDSEC'
            );
            i = res.nextIdx;
            if (blockName) {
              doc.blocks.set(blockName, {
                name: blockName,
                flags: blockFlags,
                baseX,
                baseY,
                baseZ,
                entities: res.entities,
              });
            }
            // Skip ENDBLK body
            if (i < pairs.length && pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDBLK') {
              i++;
              while (i < pairs.length && pairs[i].code !== 0) i++;
            }
            continue;
          }
          i++;
        }
      } else if (sectionName === 'ENTITIES') {
        const res = collectCompositeEntities(
          pairs,
          i,
          (_code, val) => val === 'ENDSEC'
        );
        doc.entities = res.entities;
        for (const ent of doc.entities) {
          if (ent.paperSpace === 1) {
            const layout = ent.layoutName && ent.layoutName !== 'Model' ? ent.layoutName : 'Layout1';
            layoutSet.add(layout);
          }
        }
        i = res.nextIdx;
      } else if (sectionName === 'OBJECTS') {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDSEC')) {
          if (pairs[i].code === 0) {
            const objType = pairs[i].value.trim().toUpperCase();
            if (objType === 'LAYOUT') {
              i++;
              while (i < pairs.length && pairs[i].code !== 0) {
                if (pairs[i].code === 1 && pairs[i].value.trim()) {
                  layoutSet.add(pairs[i].value.trim());
                }
                i++;
              }
              continue;
            }
            if (objType === 'DICTIONARY') {
              i++;
              let dictHandle = '';
              const entries = new Map<string, string>();
              let pendingKey: string | null = null;
              let obj102Depth = 0;
              while (i < pairs.length && pairs[i].code !== 0) {
                const { code, value } = pairs[i];
                const trimmed = value.trim();
                if (code === 102) {
                  if (trimmed.startsWith('{')) obj102Depth++;
                  else if (trimmed.startsWith('}') && obj102Depth > 0) obj102Depth--;
                  i++;
                  continue;
                }
                if (obj102Depth > 0) {
                  i++;
                  continue;
                }
                if (code === 5) dictHandle = trimmed.toUpperCase();
                else if (code === 3) pendingKey = trimmed.toUpperCase();
                else if ((code === 350 || code === 360) && pendingKey !== null) {
                  entries.set(pendingKey, trimmed.toUpperCase());
                  pendingKey = null;
                }
                i++;
              }
              if (dictHandle) {
                dictionaries.set(dictHandle, entries);
              }
              continue;
            }
            if (objType === 'SPATIAL_FILTER') {
              i++;
              let sfHandle = '';
              const sfPoints: Point2D[] = [];
              let curPt: Point2D | null = null;
              let extrusion: { x: number; y: number; z: number } | undefined;
              let origin: { x: number; y: number; z: number } | undefined;
              let clipEnabled = true;
              let expectFrontDist = false;
              let expectBackDist = false;
              const matrix40s: number[] = [];
              let obj102Depth = 0;

              while (i < pairs.length && pairs[i].code !== 0) {
                const { code, value } = pairs[i];
                const trimmed = value.trim();
                if (code === 102) {
                  if (trimmed.startsWith('{')) obj102Depth++;
                  else if (trimmed.startsWith('}') && obj102Depth > 0) obj102Depth--;
                  i++;
                  continue;
                }
                if (obj102Depth > 0) {
                  i++;
                  continue;
                }
                if (code === 5) sfHandle = trimmed.toUpperCase();
                else if (code === 10) {
                  if (curPt) sfPoints.push(curPt);
                  curPt = { x: num(trimmed), y: 0 };
                } else if (code === 20 && curPt) {
                  curPt.y = num(trimmed);
                } else if (code === 210) {
                  extrusion = { ...(extrusion ?? { x: 0, y: 0, z: 1 }), x: num(trimmed) };
                } else if (code === 220) {
                  extrusion = { ...(extrusion ?? { x: 0, y: 0, z: 1 }), y: num(trimmed) };
                } else if (code === 230) {
                  extrusion = { ...(extrusion ?? { x: 0, y: 0, z: 1 }), z: num(trimmed) };
                } else if (code === 11) {
                  origin = { ...(origin ?? { x: 0, y: 0, z: 0 }), x: num(trimmed) };
                } else if (code === 21) {
                  origin = { ...(origin ?? { x: 0, y: 0, z: 0 }), y: num(trimmed) };
                } else if (code === 31) {
                  origin = { ...(origin ?? { x: 0, y: 0, z: 0 }), z: num(trimmed) };
                } else if (code === 71) {
                  clipEnabled = intVal(trimmed) !== 0;
                } else if (code === 72) {
                  expectFrontDist = intVal(trimmed) !== 0;
                } else if (code === 73) {
                  expectFrontDist = false;
                  expectBackDist = intVal(trimmed) !== 0;
                } else if (code === 41 && expectBackDist) {
                  expectBackDist = false;
                } else if (code === 40) {
                  if (expectFrontDist) {
                    expectFrontDist = false;
                  } else if (expectBackDist) {
                    expectBackDist = false;
                  } else {
                    matrix40s.push(num(trimmed));
                  }
                }
                i++;
              }
              if (curPt) sfPoints.push(curPt);
              if (sfHandle && sfPoints.length >= 2) {
                rawSpatialFilters.set(sfHandle, {
                  handle: sfHandle,
                  points: sfPoints,
                  extrusion,
                  origin,
                  clipEnabled,
                  invInsertMatrixRaw: matrix40s.length >= 12 ? matrix40s.slice(0, 12) : undefined,
                  clipTransformMatrixRaw: matrix40s.length >= 24 ? matrix40s.slice(12, 24) : undefined,
                });
              }
              continue;
            }
            if (objType === 'WIPEOUTVARIABLES') {
              i++;
              while (i < pairs.length && pairs[i].code !== 0) {
                if (pairs[i].code === 70) {
                  doc.header.wipeoutFrame = intVal(pairs[i].value);
                }
                i++;
              }
              continue;
            }
          }
          i++;
        }
      } else {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.trim().toUpperCase() === 'ENDSEC')) {
          i++;
        }
      }
    }
    i++;
  }

  // Link INSERT {ACAD_XDICTIONARY handles -> ACAD_FILTER -> SPATIAL -> SPATIAL_FILTER
  if (rawSpatialFilters.size > 0 && dictionaries.size > 0) {
    const resolvedFilters = new Map<string, RawSpatialFilter>();
    for (const [xdictHandle, entries] of dictionaries.entries()) {
      const filterDictHandle = entries.get('ACAD_FILTER');
      const spatialHandle =
        (filterDictHandle ? dictionaries.get(filterDictHandle)?.get('SPATIAL') : undefined) ??
        entries.get('SPATIAL');
      if (spatialHandle) {
        const sf = rawSpatialFilters.get(spatialHandle);
        if (sf) {
          resolvedFilters.set(xdictHandle, sf);
        }
      }
    }
    if (resolvedFilters.size > 0) {
      doc.spatialFilters = resolvedFilters;
    }
  }

  doc.layouts = Array.from(layoutSet);
  return doc;
}
