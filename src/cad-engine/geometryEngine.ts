import { aciToHex, resolveEntityColor } from './aciColors';
import { getAcadVersionLabel, getInsUnitsInfo } from './dxfParser';
import type {
  BoundingBox,
  CADScene,
  ElementCountItem,
  EntityMetadata,
  HatchBoundaryLoop,
  HatchPatternLine,
  HatchPrimitive,
  LayerDefinition,
  Point2D,
  RawBlockDefinition,
  RawDXFDocument,
  RawDXFEntity,
  RawSpatialFilter,
  RenderPrimitive,
  SnapPoint,
  SnapType,
  TextHorizontalAlign,
  TextTransformTraceEntry,
  TextVerticalAnchor,
  Vector3D,
} from './types';

interface Matrix2D {
  a: number; // x' = a*x + c*y + tx
  b: number; // y' = b*x + d*y + ty
  c: number;
  d: number;
  tx: number;
  ty: number;
}

const IDENTITY_MATRIX: Matrix2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
    ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
  };
}

function makeTransformMatrix(
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  rotDeg: number,
  baseX = 0,
  baseY = 0
): Matrix2D {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // T(tx,ty) * R(rot) * S(sx,sy) * T(-baseX,-baseY)
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  return {
    a,
    b,
    c,
    d,
    tx: tx - (a * baseX + c * baseY),
    ty: ty - (b * baseX + d * baseY),
  };
}

function applyTransform(m: Matrix2D, p: Point2D): Point2D {
  return {
    x: m.a * p.x + m.c * p.y + m.tx,
    y: m.b * p.x + m.d * p.y + m.ty,
  };
}

interface Matrix3D {
  m00: number;
  m01: number;
  m02: number;
  m03: number;
  m10: number;
  m11: number;
  m12: number;
  m13: number;
  m20: number;
  m21: number;
  m22: number;
  m23: number;
}

const IDENTITY_MATRIX_3D: Matrix3D = {
  m00: 1, m01: 0, m02: 0, m03: 0,
  m10: 0, m11: 1, m12: 0, m13: 0,
  m20: 0, m21: 0, m22: 1, m23: 0,
};

function multiplyMatrix3D(a: Matrix3D, b: Matrix3D): Matrix3D {
  return {
    m00: a.m00 * b.m00 + a.m01 * b.m10 + a.m02 * b.m20,
    m01: a.m00 * b.m01 + a.m01 * b.m11 + a.m02 * b.m21,
    m02: a.m00 * b.m02 + a.m01 * b.m12 + a.m02 * b.m22,
    m03: a.m00 * b.m03 + a.m01 * b.m13 + a.m02 * b.m23 + a.m03,

    m10: a.m10 * b.m00 + a.m11 * b.m10 + a.m12 * b.m20,
    m11: a.m10 * b.m01 + a.m11 * b.m11 + a.m12 * b.m21,
    m12: a.m10 * b.m02 + a.m11 * b.m12 + a.m12 * b.m22,
    m13: a.m10 * b.m03 + a.m11 * b.m13 + a.m12 * b.m23 + a.m13,

    m20: a.m20 * b.m00 + a.m21 * b.m10 + a.m22 * b.m20,
    m21: a.m20 * b.m01 + a.m21 * b.m11 + a.m22 * b.m21,
    m22: a.m20 * b.m02 + a.m21 * b.m12 + a.m22 * b.m22,
    m23: a.m20 * b.m03 + a.m21 * b.m13 + a.m22 * b.m23 + a.m23,
  };
}

function makeTransformMatrix3D(
  tx: number,
  ty: number,
  tz: number,
  sx: number,
  sy: number,
  sz: number,
  rotDeg: number,
  baseX = 0,
  baseY = 0,
  baseZ = 0
): Matrix3D {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const m00 = cos * sx;
  const m10 = sin * sx;
  const m01 = -sin * sy;
  const m11 = cos * sy;
  const m22 = sz;
  return {
    m00,
    m01,
    m02: 0,
    m03: tx - (m00 * baseX + m01 * baseY),
    m10,
    m11,
    m12: 0,
    m13: ty - (m10 * baseX + m11 * baseY),
    m20: 0,
    m21: 0,
    m22,
    m23: tz - m22 * baseZ,
  };
}

function applyTransform3D(m: Matrix3D, p: Vector3D): Vector3D {
  return {
    x: m.m00 * p.x + m.m01 * p.y + m.m02 * p.z + m.m03,
    y: m.m10 * p.x + m.m11 * p.y + m.m12 * p.z + m.m13,
    z: m.m20 * p.x + m.m21 * p.y + m.m22 * p.z + m.m23,
  };
}

function applyLinearTransform3D(m: Matrix3D, v: Vector3D): Vector3D {
  return {
    x: m.m00 * v.x + m.m01 * v.y + m.m02 * v.z,
    y: m.m10 * v.x + m.m11 * v.y + m.m12 * v.z,
    z: m.m20 * v.x + m.m21 * v.y + m.m22 * v.z,
  };
}

function matrix3DTo2D(m: Matrix3D): Matrix2D {
  return {
    a: m.m00,
    b: m.m10,
    c: m.m01,
    d: m.m11,
    tx: m.m03,
    ty: m.m13,
  };
}

function matrix3DToArray(m: Matrix3D): number[] {
  return [
    m.m00, m.m01, m.m02, m.m03,
    m.m10, m.m11, m.m12, m.m13,
    m.m20, m.m21, m.m22, m.m23,
  ];
}

function decode4x3RowMajor(arr: number[]): Matrix3D {
  return {
    m00: arr[0], m01: arr[1], m02: arr[2], m03: arr[3],
    m10: arr[4], m11: arr[5], m12: arr[6], m13: arr[7],
    m20: arr[8], m21: arr[9], m22: arr[10], m23: arr[11],
  };
}

function decode4x3ColMajor(arr: number[]): Matrix3D {
  return {
    m00: arr[0], m01: arr[3], m02: arr[6], m03: arr[9],
    m10: arr[1], m11: arr[4], m12: arr[7], m13: arr[10],
    m20: arr[2], m21: arr[5], m22: arr[8], m23: arr[11],
  };
}

function invertMatrix3D(m: Matrix3D): Matrix3D | null {
  const a00 = m.m00, a01 = m.m01, a02 = m.m02;
  const a10 = m.m10, a11 = m.m11, a12 = m.m12;
  const a20 = m.m20, a21 = m.m21, a22 = m.m22;

  const c00 = a11 * a22 - a12 * a21;
  const c01 = -(a10 * a22 - a12 * a20);
  const c02 = a10 * a21 - a11 * a20;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;

  const r00 = c00 * invDet;
  const r01 = -(a01 * a22 - a02 * a21) * invDet;
  const r02 = (a01 * a12 - a02 * a11) * invDet;
  const r10 = c01 * invDet;
  const r11 = (a00 * a22 - a02 * a20) * invDet;
  const r12 = -(a00 * a12 - a02 * a10) * invDet;
  const r20 = c02 * invDet;
  const r21 = -(a00 * a21 - a01 * a20) * invDet;
  const r22 = (a00 * a11 - a01 * a10) * invDet;

  return {
    m00: r00, m01: r01, m02: r02,
    m03: -(r00 * m.m03 + r01 * m.m13 + r02 * m.m23),
    m10: r10, m11: r11, m12: r12,
    m13: -(r10 * m.m03 + r11 * m.m13 + r12 * m.m23),
    m20: r20, m21: r21, m22: r22,
    m23: -(r20 * m.m03 + r21 * m.m13 + r22 * m.m23),
  };
}

function matrix3DIdentityError(m: Matrix3D): number {
  return (
    (m.m00 - 1) ** 2 + m.m01 ** 2 + m.m02 ** 2 + m.m03 ** 2 +
    m.m10 ** 2 + (m.m11 - 1) ** 2 + m.m12 ** 2 + m.m13 ** 2 +
    m.m20 ** 2 + m.m21 ** 2 + (m.m22 - 1) ** 2 + m.m23 ** 2
  );
}

function isNearIdentity3D(m: Matrix3D, tol = 1e-6): boolean {
  return matrix3DIdentityError(m) <= tol * tol;
}

function isUniformScale(m: Matrix2D): { uniform: boolean; scale: number; rotationDeg: number; det: number } {
  const sx = Math.hypot(m.a, m.b);
  const sy = Math.hypot(m.c, m.d);
  const det = m.a * m.d - m.b * m.c;
  const uniform = Math.abs(sx - sy) < 1e-4 && det > 0;
  const rotationDeg = (Math.atan2(m.b, m.a) * 180) / Math.PI;
  return { uniform, scale: (sx + sy) / 2, rotationDeg, det };
}

interface OcsBasis3D {
  ax: Vector3D;
  ay: Vector3D;
  az: Vector3D;
}

const STANDARD_OCS_BASIS: OcsBasis3D = {
  ax: { x: 1, y: 0, z: 0 },
  ay: { x: 0, y: 1, z: 0 },
  az: { x: 0, y: 0, z: 1 },
};

function computeOcsBasis(extrusion?: Vector3D): OcsBasis3D {
  if (!extrusion) return STANDARD_OCS_BASIS;
  const len = Math.hypot(extrusion.x, extrusion.y, extrusion.z);
  if (len < 1e-9) return STANDARD_OCS_BASIS;
  const nx = extrusion.x / len;
  const ny = extrusion.y / len;
  const nz = extrusion.z / len;

  if (Math.abs(nx) < 1e-6 && Math.abs(ny) < 1e-6) {
    if (nz >= 0) return STANDARD_OCS_BASIS;
    return {
      ax: { x: -1, y: 0, z: 0 },
      ay: { x: 0, y: 1, z: 0 },
      az: { x: 0, y: 0, z: -1 },
    };
  }

  let axX: number;
  let axY: number;
  let axZ: number;
  if (Math.abs(nx) < 1 / 64 && Math.abs(ny) < 1 / 64) {
    axX = nz;
    axY = 0;
    axZ = -nx;
  } else {
    axX = -ny;
    axY = nx;
    axZ = 0;
  }
  const axLen = Math.hypot(axX, axY, axZ) || 1;
  axX /= axLen;
  axY /= axLen;
  axZ /= axLen;

  const ayX = ny * axZ - nz * axY;
  const ayY = nz * axX - nx * axZ;
  const ayZ = nx * axY - ny * axX;
  const ayLen = Math.hypot(ayX, ayY, ayZ) || 1;

  return {
    ax: { x: axX, y: axY, z: axZ },
    ay: { x: ayX / ayLen, y: ayY / ayLen, z: ayZ / ayLen },
    az: { x: nx, y: ny, z: nz },
  };
}

function ocsPointToWcs(x: number, y: number, z: number, extrusion?: Vector3D): Vector3D {
  const { ax, ay, az } = computeOcsBasis(extrusion);
  return {
    x: x * ax.x + y * ay.x + z * az.x,
    y: x * ax.y + y * ay.y + z * az.y,
    z: x * ax.z + y * ay.z + z * az.z,
  };
}

function ocsToWcsMatrix3D(extrusion?: Vector3D): Matrix3D {
  const { ax, ay, az } = computeOcsBasis(extrusion);
  if (
    ax.x === 1 && ax.y === 0 && ax.z === 0 &&
    ay.x === 0 && ay.y === 1 && ay.z === 0 &&
    az.x === 0 && az.y === 0 && az.z === 1
  ) {
    return IDENTITY_MATRIX_3D;
  }
  return {
    m00: ax.x, m01: ay.x, m02: az.x, m03: 0,
    m10: ax.y, m11: ay.y, m12: az.y, m13: 0,
    m20: ax.z, m21: ay.z, m22: az.z, m23: 0,
  };
}

function isBackwardsVector(u: Point2D): boolean {
  return u.x < -1e-4 || (Math.abs(u.x) <= 1e-4 && u.y < -1e-4);
}

function flipHorizontalAlign(align: TextHorizontalAlign): TextHorizontalAlign {
  if (align === 'left') return 'right';
  if (align === 'right') return 'left';
  return 'center';
}

function flipVerticalAnchor(anchor: TextVerticalAnchor): TextVerticalAnchor {
  if (anchor === 'top') return 'bottom';
  if (anchor === 'bottom' || anchor === 'baseline') return 'top';
  return 'middle';
}

function expandBulgeSegment(
  p1: Point2D,
  p2: Point2D,
  bulge: number,
  segmentsPerQuarter = 10
): Point2D[] {
  if (!bulge || Math.abs(bulge) < 1e-6) {
    return [p2];
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-9) return [p2];

  const theta = 4 * Math.atan(bulge);
  const sinHalf = Math.sin(theta / 2);
  if (Math.abs(sinHalf) < 1e-9) return [p2];
  const radius = chord / (2 * Math.abs(sinHalf));
  const distToCenter = radius * Math.cos(theta / 2);

  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const nx = -dy / chord;
  const ny = dx / chord;
  const sign = bulge >= 0 ? 1 : -1;
  const cx = midX + nx * distToCenter * sign;
  const cy = midY + ny * distToCenter * sign;

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(4, Math.ceil((Math.abs(theta) / (Math.PI / 2)) * segmentsPerQuarter));
  const pts: Point2D[] = [];
  for (let s = 1; s <= steps; s++) {
    const a = startAngle + (theta * s) / steps;
    pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
  }
  return pts;
}

function flattenPolylineVertices(
  vertices: Array<{ x: number; y: number; bulge?: number }>,
  closed: boolean
): Point2D[] {
  if (vertices.length === 0) return [];
  const pts: Point2D[] = [{ x: vertices[0].x, y: vertices[0].y }];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    pts.push(...expandBulgeSegment(a, b, a.bulge ?? 0));
  }
  const hasTwoVertexBulge =
    vertices.length === 2 &&
    vertices.some((v) => v.bulge !== undefined && Math.abs(v.bulge) > 1e-6);
  if (closed && (vertices.length > 2 || hasTwoVertexBulge)) {
    const last = vertices[vertices.length - 1];
    const first = vertices[0];
    pts.push(...expandBulgeSegment(last, first, last.bulge ?? 0));
  }
  return pts;
}

function evaluateBSpline(
  controlPoints: Point2D[],
  degree: number,
  knots?: number[],
  samples = 64
): Point2D[] {
  const n = controlPoints.length - 1;
  if (n < 1) return controlPoints;
  const p = Math.min(degree || 3, n);

  let U = knots && knots.length === n + p + 2 ? knots : null;
  if (!U) {
    // Open uniform knot vector
    U = [];
    const m = n + p + 1;
    for (let i = 0; i <= m; i++) {
      if (i <= p) U.push(0);
      else if (i >= m - p) U.push(1);
      else U.push((i - p) / (m - 2 * p));
    }
  }

  const uMin = U[p];
  const uMax = U[n + 1];
  if (uMax <= uMin) return controlPoints;

  const result: Point2D[] = [];
  for (let s = 0; s <= samples; s++) {
    const u = s === samples ? uMax - 1e-9 : uMin + ((uMax - uMin) * s) / samples;
    // Find knot span k
    let k = p;
    for (let idx = p; idx <= n; idx++) {
      if (u >= U[idx] && u < U[idx + 1]) {
        k = idx;
        break;
      }
    }
    // De Boor algorithm
    const d: Point2D[] = [];
    for (let j = 0; j <= p; j++) {
      const cp = controlPoints[Math.max(0, Math.min(n, k - p + j))];
      d.push({ x: cp.x, y: cp.y });
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const denom = U[j + 1 + k - r] - U[j + k - p];
        const alpha = Math.abs(denom) < 1e-12 ? 0 : (u - U[j + k - p]) / denom;
        d[j] = {
          x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
          y: (1 - alpha) * d[j - 1].y + alpha * d[j].y,
        };
      }
    }
    result.push(d[p]);
  }
  return result;
}

export interface MTextFormattingInfo {
  paraAlign?: TextHorizontalAlign;
  inlineWidthFactor?: number;
}

export function parseMTextFormatting(raw: string): MTextFormattingInfo {
  if (!raw) return {};
  // Inspect only the first paragraph (before any \P line break) and avoid matching escaped \\p literals
  const firstParaBreak = raw.search(/(?<!\\)\\P/);
  const firstPara = firstParaBreak >= 0 ? raw.slice(0, firstParaBreak) : raw;
  let paraAlign: TextHorizontalAlign | undefined;
  const paraMatch = firstPara.match(/(?<!\\)\\p([^;\\]*)q([lcrjdLCRJD])([^;\\]*);/);
  if (paraMatch) {
    const code = paraMatch[2].toLowerCase();
    if (code === 'c') paraAlign = 'center';
    else if (code === 'r') paraAlign = 'right';
    else paraAlign = 'left';
  }

  let inlineWidthFactor: number | undefined;
  const widthMatch = raw.match(/^\s*(?:\{?\s*(?:\\[^;{}]*;)*)?\\W((?:\d+(?:\.\d+)?|\.\d+));/);
  if (widthMatch) {
    const wf = Number.parseFloat(widthMatch[1]);
    if (Number.isFinite(wf) && wf > 0.05 && wf <= 10) {
      inlineWidthFactor = wf;
    }
  }

  return { paraAlign, inlineWidthFactor };
}

export function cleanMTextString(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\P/g, '\n')
    .replace(/\\~/g, ' ')
    .replace(/\\S([^;^]*)\^([^;]*);/g, '$1/$2')
    .replace(/\{\\[^;]+;([^}]*)\}/g, '$1')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/\\[LOloKk]/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

function cleanTextCodes(raw: string): string {
  return raw
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[uUoO]/g, '')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .trim();
}

function wrapMTextLines(text: string, height: number, refWidth?: number): string {
  if (!refWidth || refWidth <= 0) return text;
  const approxCharW = Math.max(height * 0.62, 1e-3);
  const maxChars = Math.max(4, Math.floor(refWidth / approxCharW));
  const outLines: string[] = [];
  for (const para of text.split('\n')) {
    if (para.length <= maxChars) {
      outLines.push(para);
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxChars) {
        current += ' ' + w;
      } else {
        outLines.push(current);
        current = w;
      }
    }
    if (current) outLines.push(current);
  }
  return outLines.join('\n');
}

function sampleArcAngles(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  ccw: boolean,
  steps = 28
): Point2D[] {
  const sRad = (startDeg * Math.PI) / 180;
  const eRad = (endDeg * Math.PI) / 180;
  let sweep: number;
  if (ccw) {
    sweep = eRad - sRad;
    while (sweep <= 1e-6) sweep += Math.PI * 2;
  } else {
    sweep = eRad - sRad;
    while (sweep >= -1e-6) sweep -= Math.PI * 2;
  }
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = sRad + (sweep * i) / steps;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

export function computeLoopClosureTolerance(points: Point2D[]): number {
  if (points.length === 0) return 1e-4;
  const b = bboxFromPoints(points);
  if (!isFiniteBBox(b)) return 1e-4;
  const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
  return Math.max(1e-4, Math.min(0.25, diag * 5e-4));
}

export function isHatchPathClosed(points: Point2D[], tolerance?: number): boolean {
  if (points.length < 3) return false;
  const first = points[0];
  const last = points[points.length - 1];
  if (!Number.isFinite(first.x) || !Number.isFinite(first.y)) return false;
  if (!Number.isFinite(last.x) || !Number.isFinite(last.y)) return false;
  const tol = tolerance ?? computeLoopClosureTolerance(points);
  return Math.hypot(last.x - first.x, last.y - first.y) <= tol;
}

function sanitizeClosedLoopPoints(raw: Point2D[]): Point2D[] {
  const pts: Point2D[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-7) {
      pts.push({ x: p.x, y: p.y });
    }
  }
  if (pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    const tol = computeLoopClosureTolerance(pts);
    if (Math.hypot(first.x - last.x, first.y - last.y) <= tol) {
      pts.pop();
    }
  }
  if (pts.length < 3 || Math.abs(polygonSignedArea(pts)) <= 1e-10) {
    return [];
  }
  return pts;
}

function sampleEllipseEdge(
  cx: number,
  cy: number,
  majorX: number,
  majorY: number,
  minorRatio: number,
  startAngle: number,
  endAngle: number,
  ccw: boolean,
  isSingleEdge: boolean,
  steps = 36
): Point2D[] {
  const rx = Math.hypot(majorX, majorY);
  const ry = rx * minorRatio;
  if (rx <= 1e-9 || !Number.isFinite(rx) || !Number.isFinite(ry)) return [];
  const baseRot = Math.atan2(majorY, majorX);
  let sP = startAngle;
  let eP = endAngle;
  if (Math.abs(sP) > Math.PI * 2 + 0.01 || Math.abs(eP) > Math.PI * 2 + 0.01) {
    sP = (sP * Math.PI) / 180;
    eP = (eP * Math.PI) / 180;
  }
  const diff = Math.abs(eP - sP);
  let sweep: number;
  if (diff >= Math.PI * 2 - 1e-4 || (diff < 1e-4 && isSingleEdge)) {
    sP = 0;
    sweep = ccw ? Math.PI * 2 : -Math.PI * 2;
  } else {
    sweep = eP - sP;
    if (ccw) {
      while (sweep <= 1e-6) sweep += Math.PI * 2;
    } else {
      while (sweep >= -1e-6) sweep -= Math.PI * 2;
    }
  }
  const cosR = Math.cos(baseRot);
  const sinR = Math.sin(baseRot);
  const out: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = sP + (sweep * i) / steps;
    const lx = rx * Math.cos(t);
    const ly = ry * Math.sin(t);
    out.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }
  return out;
}

function pickBestCandidateAgainstNeighbors(
  candA: Point2D[],
  candB: Point2D[],
  otherSegments: Point2D[][]
): Point2D[] {
  if (candA.length < 2) return candB;
  if (candB.length < 2) return candA;
  if (otherSegments.length === 0) return candA;

  const scoreCandidate = (cand: Point2D[]) => {
    const s = cand[0];
    const e = cand[cand.length - 1];
    let minStart = Infinity;
    let minEnd = Infinity;
    for (const seg of otherSegments) {
      if (seg.length === 0) continue;
      const os = seg[0];
      const oe = seg[seg.length - 1];
      minStart = Math.min(minStart, Math.hypot(s.x - os.x, s.y - os.y), Math.hypot(s.x - oe.x, s.y - oe.y));
      minEnd = Math.min(minEnd, Math.hypot(e.x - os.x, e.y - os.y), Math.hypot(e.x - oe.x, e.y - oe.y));
    }
    return minStart + minEnd;
  };

  return scoreCandidate(candB) < scoreCandidate(candA) - 1e-6 ? candB : candA;
}

function chainEdgeSegments(segments: Point2D[][]): { pts: Point2D[]; maxGap: number } {
  if (segments.length === 0) return { pts: [], maxGap: Infinity };
  if (segments.length === 1) {
    const single = segments[0];
    if (single.length < 2) return { pts: single, maxGap: Infinity };
    const gap = Math.hypot(
      single[single.length - 1].x - single[0].x,
      single[single.length - 1].y - single[0].y
    );
    return { pts: single, maxGap: gap };
  }

  const runChain = (startReversed: boolean): { pts: Point2D[]; totalCost: number; maxGap: number } => {
    const used = new Array<boolean>(segments.length).fill(false);
    used[0] = true;
    const firstSeg = startReversed ? [...segments[0]].reverse() : segments[0];
    const chain: Point2D[] = [...firstSeg];
    let totalCost = 0;
    let maxGap = 0;

    for (let step = 1; step < segments.length; step++) {
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestDist = Infinity;
      let bestRev = false;

      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const seg = segments[j];
        const dStart = Math.hypot(seg[0].x - tail.x, seg[0].y - tail.y);
        const dEnd = Math.hypot(seg[seg.length - 1].x - tail.x, seg[seg.length - 1].y - tail.y);
        if (dStart < bestDist) {
          bestDist = dStart;
          bestIdx = j;
          bestRev = false;
        }
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = j;
          bestRev = true;
        }
      }

      if (bestIdx < 0) {
        maxGap = Infinity;
        break;
      }
      used[bestIdx] = true;
      totalCost += bestDist;
      if (bestDist > maxGap) maxGap = bestDist;
      const chosen = bestRev ? [...segments[bestIdx]].reverse() : segments[bestIdx];
      const startOffset = bestDist < 1e-4 ? 1 : 0;
      for (let k = startOffset; k < chosen.length; k++) {
        chain.push(chosen[k]);
      }
    }

    if (chain.length >= 2) {
      const head = chain[0];
      const tail = chain[chain.length - 1];
      const closeGap = Math.hypot(tail.x - head.x, tail.y - head.y);
      totalCost += closeGap;
      if (closeGap > maxGap) maxGap = closeGap;
    } else {
      maxGap = Infinity;
    }
    return { pts: chain, totalCost, maxGap };
  };

  const fwd = runChain(false);
  const rev = runChain(true);
  const chosen = rev.totalCost < fwd.totalCost - 1e-6 ? rev : fwd;
  return { pts: chosen.pts, maxGap: chosen.maxGap };
}

function reconstructHatchLoop(loop: HatchBoundaryLoop): Point2D[] {
  if (loop.isPolyline) {
    const flat = flattenPolylineVertices(loop.vertices, loop.closed);
    if (!isHatchPathClosed(flat)) return [];
    return flat;
  }

  const edgeCount = loop.edges.length;
  if (edgeCount === 0) return [];

  // Sample deterministic edges first so CW arcs/ellipses (including edge #0) can match neighbor endpoints
  const rawSegments: Array<{ pts: Point2D[]; altPts?: Point2D[] }> = [];
  for (const edge of loop.edges) {
    if (edge.kind === 'line') {
      if (
        Number.isFinite(edge.x1) &&
        Number.isFinite(edge.y1) &&
        Number.isFinite(edge.x2) &&
        Number.isFinite(edge.y2)
      ) {
        rawSegments.push({
          pts: [
            { x: edge.x1, y: edge.y1 },
            { x: edge.x2, y: edge.y2 },
          ],
        });
      }
    } else if (edge.kind === 'arc') {
      const r = Math.abs(edge.radius);
      if (r <= 1e-9 || !Number.isFinite(r)) continue;
      const diff = Math.abs(edge.endAngle - edge.startAngle);
      if (diff >= 359.9 || (diff < 1e-4 && edgeCount === 1)) {
        rawSegments.push({ pts: sampleArcAngles(edge.cx, edge.cy, r, 0, 360, true, 48) });
        continue;
      }
      const isCcw = edge.ccw !== false;
      const direct = sampleArcAngles(edge.cx, edge.cy, r, edge.startAngle, edge.endAngle, isCcw, 28);
      if (!isCcw) {
        const reflected = sampleArcAngles(
          edge.cx,
          edge.cy,
          r,
          360 - edge.startAngle,
          360 - edge.endAngle,
          false,
          28
        );
        rawSegments.push({ pts: direct, altPts: reflected });
      } else {
        rawSegments.push({ pts: direct });
      }
    } else if (edge.kind === 'ellipse') {
      const isCcw = edge.ccw !== false;
      const direct = sampleEllipseEdge(
        edge.cx,
        edge.cy,
        edge.majorX,
        edge.majorY,
        edge.minorRatio,
        edge.startAngle,
        edge.endAngle,
        isCcw,
        edgeCount === 1,
        36
      );
      if (direct.length === 0) continue;
      if (!isCcw && edgeCount > 1) {
        const isDeg =
          Math.abs(edge.startAngle) > Math.PI * 2 + 0.01 ||
          Math.abs(edge.endAngle) > Math.PI * 2 + 0.01;
        const full = isDeg ? 360 : Math.PI * 2;
        const reflected = sampleEllipseEdge(
          edge.cx,
          edge.cy,
          edge.majorX,
          edge.majorY,
          edge.minorRatio,
          full - edge.startAngle,
          full - edge.endAngle,
          false,
          false,
          36
        );
        rawSegments.push({ pts: direct, altPts: reflected });
      } else {
        rawSegments.push({ pts: direct });
      }
    } else if (edge.kind === 'spline') {
      const spPts =
        edge.controlPoints.length >= 2
          ? evaluateBSpline(edge.controlPoints, edge.degree, edge.knots, 40)
          : edge.fitPoints;
      if (spPts.length >= 2) {
        rawSegments.push({ pts: spPts });
      }
    }
  }

  if (rawSegments.length === 0) return [];

  const resolvedSegments: Point2D[][] = rawSegments.map((item, idx) => {
    if (!item.altPts) return item.pts;
    const neighbors = rawSegments
      .filter((_, j) => j !== idx)
      .map((n) => n.pts);
    return pickBestCandidateAgainstNeighbors(item.pts, item.altPts, neighbors);
  });

  const { pts: chained, maxGap } = chainEdgeSegments(resolvedSegments);
  const tol = computeLoopClosureTolerance(chained);
  if (maxGap > tol || !isHatchPathClosed(chained, tol)) {
    return [];
  }
  return chained;
}

function buildTextHitPolygon(
  anchorX: number,
  anchorY: number,
  width: number,
  height: number,
  lineCount: number,
  rotationDeg: number,
  textAlign: TextHorizontalAlign,
  vAnchor: TextVerticalAnchor,
  lineSpacingFactor = 1,
  obliqueAngleDeg = 0
): Point2D[] {
  const lineStep = height * 1.28 * lineSpacingFactor;
  const totalH = height + Math.max(0, lineCount - 1) * lineStep;

  let localMinX = 0;
  if (textAlign === 'center') localMinX = -width / 2;
  else if (textAlign === 'right') localMinX = -width;
  const localMaxX = localMinX + width;

  // In Y-up local text space (+Y is upward above baseline)
  let localMaxY = height;
  let localMinY = -(lineCount - 1) * lineStep - height * 0.22;
  if (vAnchor === 'top') {
    localMaxY = 0;
    localMinY = -totalH;
  } else if (vAnchor === 'middle') {
    localMaxY = totalH / 2;
    localMinY = -totalH / 2;
  } else if (vAnchor === 'bottom') {
    localMaxY = totalH;
    localMinY = 0;
  }

  const clampedOblique = Math.max(-85, Math.min(85, obliqueAngleDeg));
  const shear = Math.abs(clampedOblique) > 0.05 ? Math.tan((clampedOblique * Math.PI) / 180) : 0;

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const toWcs = (lx: number, ly: number): Point2D => {
    const sx = lx + ly * shear;
    return {
      x: anchorX + sx * cos - ly * sin,
      y: anchorY + sx * sin + ly * cos,
    };
  };

  return [
    toWcs(localMinX, localMinY),
    toWcs(localMaxX, localMinY),
    toWcs(localMaxX, localMaxY),
    toWcs(localMinX, localMaxY),
  ];
}

function bboxFromPoints(points: Point2D[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: NaN, minY: NaN, maxX: NaN, maxY: NaN };
  }
  return { minX, minY, maxX, maxY };
}

const SENTINEL_COORD_LIMIT = 1e12;

export function isFiniteBBox(bbox: BoundingBox | undefined): bbox is BoundingBox {
  if (!bbox) return false;
  return (
    Number.isFinite(bbox.minX) &&
    Number.isFinite(bbox.minY) &&
    Number.isFinite(bbox.maxX) &&
    Number.isFinite(bbox.maxY) &&
    Math.abs(bbox.minX) < SENTINEL_COORD_LIMIT &&
    Math.abs(bbox.minY) < SENTINEL_COORD_LIMIT &&
    Math.abs(bbox.maxX) < SENTINEL_COORD_LIMIT &&
    Math.abs(bbox.maxY) < SENTINEL_COORD_LIMIT
  );
}

export function isValidDocumentExtents(
  extMin?: Point2D,
  extMax?: Point2D
): BoundingBox | undefined {
  if (!extMin || !extMax) return undefined;
  if (
    !Number.isFinite(extMin.x) ||
    !Number.isFinite(extMin.y) ||
    !Number.isFinite(extMax.x) ||
    !Number.isFinite(extMax.y)
  ) {
    return undefined;
  }
  if (
    Math.abs(extMin.x) >= SENTINEL_COORD_LIMIT ||
    Math.abs(extMin.y) >= SENTINEL_COORD_LIMIT ||
    Math.abs(extMax.x) >= SENTINEL_COORD_LIMIT ||
    Math.abs(extMax.y) >= SENTINEL_COORD_LIMIT
  ) {
    return undefined;
  }
  if (extMax.x < extMin.x || extMax.y < extMin.y) {
    return undefined;
  }
  if (extMax.x - extMin.x <= 1e-9 && extMax.y - extMin.y <= 1e-9) {
    return undefined;
  }
  return {
    minX: extMin.x,
    minY: extMin.y,
    maxX: extMax.x,
    maxY: extMax.y,
  };
}

function padBoundingBox(box: BoundingBox, ratio = 0.05): BoundingBox {
  const spanX = Math.max(0, box.maxX - box.minX);
  const spanY = Math.max(0, box.maxY - box.minY);
  const margin = Math.max(1e-3, Math.max(spanX, spanY) * ratio);
  return {
    minX: box.minX - margin,
    minY: box.minY - margin,
    maxX: box.maxX + margin,
    maxY: box.maxY + margin,
  };
}

function boxesOverlap(a: BoundingBox, b: BoundingBox): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

function pointInBox(x: number, y: number, b: BoundingBox): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(3).replace(/\.?0+$/, '') : '0';
}

export function isPrimitiveLayerVisible(
  prim: RenderPrimitive,
  visibleLayers: Set<string>
): boolean {
  if (!visibleLayers.has(prim.layer)) return false;
  if (prim.frozenAncestorLayers && prim.frozenAncestorLayers.length > 0) {
    for (let i = 0; i < prim.frozenAncestorLayers.length; i++) {
      if (!visibleLayers.has(prim.frozenAncestorLayers[i])) return false;
    }
  }
  return true;
}

export function isSnapPointLayerVisible(
  sp: SnapPoint,
  visibleLayers: Set<string>
): boolean {
  if (!visibleLayers.has(sp.layer)) return false;
  if (sp.frozenAncestorLayers && sp.frozenAncestorLayers.length > 0) {
    for (let i = 0; i < sp.frozenAncestorLayers.length; i++) {
      if (!visibleLayers.has(sp.frozenAncestorLayers[i])) return false;
    }
  }
  return true;
}

function isPointInAllClips(
  pt: Point2D,
  clipLoops: Point2D[][],
  clipBboxes: BoundingBox[]
): boolean {
  for (let i = 0; i < clipLoops.length; i++) {
    if (!pointInPolygon(pt, clipLoops[i], true, clipBboxes[i])) {
      return false;
    }
  }
  return true;
}

function clipSegmentAcrossClips(
  p1: Point2D,
  p2: Point2D,
  clipLoops: Point2D[][],
  clipBboxes: BoundingBox[]
): Array<[Point2D, Point2D]> {
  let current: Array<[Point2D, Point2D]> = [[p1, p2]];
  for (let ci = 0; ci < clipLoops.length; ci++) {
    const loop = clipLoops[ci];
    const lb = clipBboxes[ci];
    const next: Array<[Point2D, Point2D]> = [];
    for (let si = 0; si < current.length; si++) {
      const [a, b] = current[si];
      const clipped = clipSegmentToLoops(a, b, [loop], 0, [lb]);
      for (let k = 0; k < clipped.length; k++) {
        next.push(clipped[k]);
      }
    }
    current = next;
    if (current.length === 0) return [];
  }
  return current;
}

function stitchSegmentsToPolylines(segments: Array<[Point2D, Point2D]>): Point2D[][] {
  if (segments.length === 0) return [];
  const chains: Point2D[][] = [];
  let curChain: Point2D[] = [segments[0][0], segments[0][1]];
  for (let i = 1; i < segments.length; i++) {
    const [a, b] = segments[i];
    const tail = curChain[curChain.length - 1];
    if (Math.hypot(tail.x - a.x, tail.y - a.y) <= 1e-4) {
      curChain.push(b);
    } else {
      chains.push(curChain);
      curChain = [a, b];
    }
  }
  chains.push(curChain);
  return chains;
}

function intersectBBoxes(a: BoundingBox, b: BoundingBox): BoundingBox {
  return {
    minX: Math.max(a.minX, b.minX),
    minY: Math.max(a.minY, b.minY),
    maxX: Math.min(a.maxX, b.maxX),
    maxY: Math.min(a.maxY, b.maxY),
  };
}

function resolveSpatialFilterPolygonWCS(
  sf: RawSpatialFilter,
  parentMatrix3D: Matrix3D,
  currInsertLocal: Matrix3D
): Point2D[] {
  if (!sf.clipEnabled || sf.points.length < 2) return [];

  // Build 2D OCS vertices (2 pts -> axis-aligned rect, >=3 -> polygon)
  let raw2D: Point2D[];
  if (sf.points.length === 2) {
    const [p0, p1] = sf.points;
    if (Math.abs(p1.x - p0.x) < 1e-9 || Math.abs(p1.y - p0.y) < 1e-9) return [];
    raw2D = [
      { x: p0.x, y: p0.y },
      { x: p1.x, y: p0.y },
      { x: p1.x, y: p1.y },
      { x: p0.x, y: p1.y },
    ];
  } else {
    raw2D = sf.points;
  }

  // Resolve invInsertMatrix & clipTransformMatrix handling both row-major and col-major 4x3 DXF writers
  let useColMajor = false;
  let invInsertMat: Matrix3D = IDENTITY_MATRIX_3D;
  let clipTransformMat: Matrix3D | null = null;

  if (sf.invInsertMatrixRaw && sf.invInsertMatrixRaw.length >= 12) {
    const candRow = decode4x3RowMajor(sf.invInsertMatrixRaw);
    const candCol = decode4x3ColMajor(sf.invInsertMatrixRaw);
    const errRow = matrix3DIdentityError(multiplyMatrix3D(currInsertLocal, candRow));
    const errCol = matrix3DIdentityError(multiplyMatrix3D(currInsertLocal, candCol));
    if (errCol + 1e-6 < errRow) {
      useColMajor = true;
      invInsertMat = candCol;
    } else {
      invInsertMat = candRow;
    }

    if (sf.clipTransformMatrixRaw && sf.clipTransformMatrixRaw.length >= 12) {
      const candT2Row = decode4x3RowMajor(sf.clipTransformMatrixRaw);
      const candT2Col = decode4x3ColMajor(sf.clipTransformMatrixRaw);
      const errT2Row = matrix3DIdentityError(multiplyMatrix3D(currInsertLocal, candT2Row));
      const errT2Col = matrix3DIdentityError(multiplyMatrix3D(currInsertLocal, candT2Col));
      const bestErr1 = Math.min(errRow, errCol);
      const bestErr2 = Math.min(errT2Row, errT2Col);
      if (bestErr2 < 1e-4 && bestErr1 > 0.1) {
        // File placed transformMatrix first and invInsertMatrix second
        useColMajor = errT2Col + 1e-6 < errT2Row;
        invInsertMat = useColMajor ? candT2Col : candT2Row;
        clipTransformMat = useColMajor ? candCol : candRow;
      } else {
        clipTransformMat = useColMajor ? candT2Col : candT2Row;
      }
    }
  }

  // If clipTransformMatrix is non-identity & invertible, check if inv(clipTransformMatrix) maps (0,0,0) to origin
  let filterToOrigOwnerPts: Vector3D[] | null = null;
  if (clipTransformMat && !isNearIdentity3D(clipTransformMat, 1e-5)) {
    const invClip = invertMatrix3D(clipTransformMat);
    if (invClip) {
      const oTest = applyTransform3D(invClip, { x: 0, y: 0, z: 0 });
      const orig = sf.origin ?? { x: 0, y: 0, z: 0 };
      const distOrig = Math.hypot(oTest.x - orig.x, oTest.y - orig.y, oTest.z - orig.z);
      if (distOrig < 1e-3 || Math.hypot(orig.x, orig.y, orig.z) < 1e-6) {
        filterToOrigOwnerPts = raw2D.map((p) => applyTransform3D(invClip, { x: p.x, y: p.y, z: 0 }));
      }
    }
  }

  if (!filterToOrigOwnerPts) {
    const ox = sf.origin?.x ?? 0;
    const oy = sf.origin?.y ?? 0;
    const oz = sf.origin?.z ?? 0;
    filterToOrigOwnerPts = raw2D.map((p) => {
      const v = ocsPointToWcs(p.x, p.y, 0, sf.extrusion);
      return { x: ox + v.x, y: oy + v.y, z: oz + v.z };
    });
  }

  const effectiveBoundary3D = sf.invInsertMatrixRaw
    ? multiplyMatrix3D(parentMatrix3D, multiplyMatrix3D(currInsertLocal, invInsertMat))
    : parentMatrix3D;

  const wcsPts = filterToOrigOwnerPts.map((p3) => {
    const w = applyTransform3D(effectiveBoundary3D, p3);
    return { x: w.x, y: w.y };
  });

  return sanitizeClosedLoopPoints(wcsPts);
}

export function buildCADScene(
  doc: RawDXFDocument,
  fileName: string,
  fileSizeBytes: number,
  requestedLayout = 'Model'
): CADScene {
  const activeLayout = doc.layouts.includes(requestedLayout) ? requestedLayout : doc.layouts[0] || 'Model';
  const unitInfo = getInsUnitsInfo(doc.header.insUnits);
  const primitives: RenderPrimitive[] = [];
  const snapPoints: SnapPoint[] = [];
  const elementCounter = new Map<string, number>();
  const layerEntityCounter = new Map<string, number>();
  const textTransformTraces: TextTransformTraceEntry[] = [];
  const MAX_CONSOLE_TEXT_TRACES = 150;
  let consoleTraceCount = 0;

  const blockByLower = new Map<string, RawBlockDefinition>();
  for (const b of doc.blocks.values()) {
    blockByLower.set(b.name.toLowerCase(), b);
  }
  const findBlock = (name: string) =>
    doc.blocks.get(name) ?? blockByLower.get(name.toLowerCase());

  const layerByLower = new Map<string, Omit<LayerDefinition, 'visible' | 'entityCount' | 'resolvedHex'>>();
  for (const l of doc.layers.values()) {
    layerByLower.set(l.name.toLowerCase(), l);
  }

  const ensureLayer = (name: string) => {
    const clean = name || '0';
    const existing = doc.layers.get(clean) ?? layerByLower.get(clean.toLowerCase());
    if (existing) return existing;
    const created: Omit<LayerDefinition, 'visible' | 'entityCount' | 'resolvedHex'> = {
      name: clean,
      colorIndex: 7,
      lineType: 'Continuous',
      flags: 0,
      isFrozen: false,
      isOff: false,
    };
    doc.layers.set(clean, created);
    layerByLower.set(clean.toLowerCase(), created);
    return created;
  };

  let nextId = 1;
  const pdmode = doc.header.pdmode ?? 0;
  const pointsHiddenByPdmode = (pdmode & 0x0f) === 1 && (pdmode & 0x60) === 0;
  const showXclipFrame = (doc.header.xclipFrame ?? 2) !== 0;

  const addSnap = (
    x: number,
    y: number,
    type: SnapType,
    layer: string,
    entityId: string,
    frozenAncestorLayers?: string[],
    activeClipLoops?: Point2D[][],
    clipBboxes?: BoundingBox[]
  ) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (activeClipLoops && activeClipLoops.length > 0 && clipBboxes) {
      if (!isPointInAllClips({ x, y }, activeClipLoops, clipBboxes)) return;
    }
    snapPoints.push(
      frozenAncestorLayers && frozenAncestorLayers.length > 0
        ? { x, y, type, layer, entityId, frozenAncestorLayers }
        : { x, y, type, layer, entityId }
    );
  };

  const countRawElement = (rawType: string) => {
    elementCounter.set(rawType, (elementCounter.get(rawType) ?? 0) + 1);
  };

  const processEntity = (
    ent: RawDXFEntity,
    matrix3D: Matrix3D,
    inheritedLayer: string | undefined,
    inheritedBlockHex: string | undefined,
    inheritedBlockSource: string | undefined,
    blockPath: string[],
    depth: number,
    inDimensionBlock = false,
    frozenAncestors: string[] = [],
    activeClipLoops: Point2D[][] = [],
    activeClipBboxes: BoundingBox[] = []
  ) => {
    if (depth > 16) return;

    // Group code 60 = 1 marks an entity invisible (e.g. inactive dynamic block visibility states)
    if (ent.invisible) return;

    // AutoCAD stores internal definition POINTs inside *D... DIMENSION anonymous blocks; never render them
    if (inDimensionBlock && ent.type === 'POINT') return;

    // Skip invisible ATTDEFs and non-constant ATTDEF templates inside INSERTed blocks
    if (ent.type === 'ATTDEF') {
      const flags = ent.attdefFlags ?? 0;
      if ((flags & 1) !== 0) return;
      if (depth > 0 && (flags & 2) === 0) return;
    }

    const layerDef = ensureLayer(
      ent.layer === '0' && inheritedLayer ? inheritedLayer : ent.layer || '0'
    );
    const effectiveLayer = layerDef.name;
    const entityFrozenAncestors = frozenAncestors.length > 0 ? frozenAncestors : undefined;

    // Filter by active layout at top level
    if (depth === 0) {
      const entLayout =
        ent.paperSpace === 1
          ? ent.layoutName && ent.layoutName !== 'Model'
            ? ent.layoutName
            : 'Layout1'
          : 'Model';
      if (entLayout !== activeLayout) return;
      countRawElement(ent.type);
    }

    const { hex: colorHex, source: colorSource } = resolveEntityColor({
      entityTrueColor: ent.trueColor,
      entityColorIndex: ent.colorIndex,
      layerColorIndex: layerDef.colorIndex,
      layerTrueColor: layerDef.trueColor,
      inheritedBlockHex,
      inheritedBlockSource,
      darkBackground: true,
    });

    const lineType = ent.lineType && ent.lineType !== 'BYLAYER' ? ent.lineType : layerDef.lineType;

    const matrix = matrix3DTo2D(matrix3D);
    const ocsMat3D = ocsToWcsMatrix3D(ent.extrusion);
    const entMatrix3D = multiplyMatrix3D(matrix3D, ocsMat3D);
    const entMatrix = matrix3DTo2D(entMatrix3D);

    const recordLayerUsage = () => {
      layerEntityCounter.set(effectiveLayer, (layerEntityCounter.get(effectiveLayer) ?? 0) + 1);
    };

    const emitClippedPolyline = (
      baseId: string,
      pts: Point2D[],
      closedPoly: boolean,
      rawType: string,
      makeProps: () => Array<{ label: string; value: string }>,
      options?: { wipeoutMask?: boolean }
    ) => {
      if (pts.length < 2) return;
      if (activeClipLoops.length === 0) {
        recordLayerUsage();
        primitives.push({
          id: baseId,
          kind: 'polyline',
          layer: effectiveLayer,
          colorHex,
          lineType,
          layoutName: activeLayout,
          frozenAncestorLayers: entityFrozenAncestors,
          points: pts,
          closed: closedPoly,
          wipeoutMask: options?.wipeoutMask,
          bbox: bboxFromPoints(pts),
          meta: {
            id: baseId,
            handle: ent.handle || '—',
            rawType,
            layer: effectiveLayer,
            colorHex,
            colorSource,
            lineType,
            blockPath,
            layoutName: activeLayout,
            properties: makeProps(),
          },
        });
        return;
      }

      const rawBbox = bboxFromPoints(pts);
      if (!isFiniteBBox(rawBbox)) return;
      for (let bi = 0; bi < activeClipBboxes.length; bi++) {
        if (!boxesOverlap(rawBbox, activeClipBboxes[bi])) return;
      }

      const n = pts.length;
      const segCount = closedPoly && n > 2 ? n : n - 1;
      const allSegs: Array<[Point2D, Point2D]> = [];
      let untouched = true;

      for (let i = 0; i < segCount; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const clipped = clipSegmentAcrossClips(a, b, activeClipLoops, activeClipBboxes);
        if (
          clipped.length !== 1 ||
          Math.hypot(clipped[0][0].x - a.x, clipped[0][0].y - a.y) > 1e-4 ||
          Math.hypot(clipped[0][1].x - b.x, clipped[0][1].y - b.y) > 1e-4
        ) {
          untouched = false;
        }
        for (let k = 0; k < clipped.length; k++) {
          allSegs.push(clipped[k]);
        }
      }

      if (allSegs.length === 0) return;

      if (untouched) {
        recordLayerUsage();
        primitives.push({
          id: baseId,
          kind: 'polyline',
          layer: effectiveLayer,
          colorHex,
          lineType,
          layoutName: activeLayout,
          frozenAncestorLayers: entityFrozenAncestors,
          points: pts,
          closed: closedPoly,
          wipeoutMask: options?.wipeoutMask,
          bbox: rawBbox,
          meta: {
            id: baseId,
            handle: ent.handle || '—',
            rawType,
            layer: effectiveLayer,
            colorHex,
            colorSource,
            lineType,
            blockPath,
            layoutName: activeLayout,
            properties: makeProps(),
          },
        });
        return;
      }

      const chains = stitchSegmentsToPolylines(allSegs);
      const props = makeProps();
      for (let ci = 0; ci < chains.length; ci++) {
        const chain = chains[ci];
        if (chain.length < 2) continue;
        const pieceId = ci === 0 ? baseId : `${baseId}-clip${ci}`;
        recordLayerUsage();
        primitives.push({
          id: pieceId,
          kind: 'polyline',
          layer: effectiveLayer,
          colorHex,
          lineType,
          layoutName: activeLayout,
          frozenAncestorLayers: entityFrozenAncestors,
          points: chain,
          closed: false,
          bbox: bboxFromPoints(chain),
          meta: {
            id: pieceId,
            handle: ent.handle || '—',
            rawType,
            layer: effectiveLayer,
            colorHex,
            colorSource,
            lineType,
            blockPath,
            layoutName: activeLayout,
            properties: props,
          },
        });
      }
    };

    // 1. Recursive Block Unpacking (INSERT & DIMENSION anonymous blocks)
    if (ent.type === 'INSERT' && ent.blockName) {
      const nextFrozenAncestors =
        layerDef.isFrozen && !frozenAncestors.includes(effectiveLayer)
          ? [...frozenAncestors, effectiveLayer]
          : frozenAncestors;

      const blockDef = findBlock(ent.blockName);
      // Skip nested Xref Overlay blocks (flags bit 3 = 8)
      const isNestedXrefOverlay = depth > 0 && blockDef && ((blockDef.flags ?? 0) & 8) !== 0;

      if (blockDef && !isNestedXrefOverlay) {
        const cols = Math.max(1, ent.colCount ?? 1);
        const rows = Math.max(1, ent.rowCount ?? 1);
        const colSpacing = ent.colSpacing ?? 0;
        const rowSpacing = ent.rowSpacing ?? 0;
        const sx = ent.scaleX ?? 1;
        const sy = ent.scaleY ?? 1;
        const sz = ent.scaleZ ?? 1;
        const rot = ent.rotation ?? 0;
        const ix = ent.x1 ?? 0;
        const iy = ent.y1 ?? 0;
        const iz = ent.z1 ?? 0;

        const spatialFilter =
          ent.xdictHandle && doc.spatialFilters
            ? doc.spatialFilters.get(ent.xdictHandle)
            : undefined;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const rad = (rot * Math.PI) / 180;
            const ox = c * colSpacing * Math.cos(rad) - r * rowSpacing * Math.sin(rad);
            const oy = c * colSpacing * Math.sin(rad) + r * rowSpacing * Math.cos(rad);
            const localMat3D = makeTransformMatrix3D(
              ix + ox,
              iy + oy,
              iz,
              sx,
              sy,
              sz,
              rot,
              blockDef.baseX,
              blockDef.baseY,
              blockDef.baseZ ?? 0
            );
            const combined3D = multiplyMatrix3D(entMatrix3D, localMat3D);

            let childClipLoops = activeClipLoops;
            let childClipBboxes = activeClipBboxes;
            if (spatialFilter && spatialFilter.clipEnabled) {
              const currInsertLocal = multiplyMatrix3D(ocsMat3D, localMat3D);
              const clipPolyWCS = resolveSpatialFilterPolygonWCS(
                spatialFilter,
                matrix3D,
                currInsertLocal
              );
              if (clipPolyWCS.length >= 3) {
                const clipBox = bboxFromPoints(clipPolyWCS);
                if (isFiniteBBox(clipBox)) {
                  if (showXclipFrame) {
                    const frameId = `ent-${nextId++}`;
                    emitClippedPolyline(
                      frameId,
                      clipPolyWCS,
                      true,
                      'XCLIP',
                      () => [
                        { label: 'Block', value: ent.blockName ?? '' },
                        { label: 'Clip Vertices', value: String(clipPolyWCS.length) },
                      ]
                    );
                  }
                  childClipLoops = [...activeClipLoops, clipPolyWCS];
                  childClipBboxes = [...activeClipBboxes, clipBox];
                }
              }
            }

            for (const child of blockDef.entities) {
              processEntity(
                child,
                combined3D,
                effectiveLayer,
                colorHex,
                colorSource,
                [...blockPath, ent.blockName],
                depth + 1,
                inDimensionBlock,
                nextFrozenAncestors,
                childClipLoops,
                childClipBboxes
              );
            }
          }
        }
      }
      if (ent.attribs) {
        for (const attr of ent.attribs) {
          processEntity(
            attr,
            matrix3D,
            effectiveLayer,
            colorHex,
            colorSource,
            blockPath,
            depth + 1,
            inDimensionBlock,
            nextFrozenAncestors,
            activeClipLoops,
            activeClipBboxes
          );
        }
      }
      return;
    }

    if (ent.type === 'DIMENSION') {
      const dimBlock = ent.dimBlockName ? findBlock(ent.dimBlockName) : undefined;
      if (dimBlock) {
        const nextFrozenAncestors =
          layerDef.isFrozen && !frozenAncestors.includes(effectiveLayer)
            ? [...frozenAncestors, effectiveLayer]
            : frozenAncestors;
        const dimMat3D =
          dimBlock.baseX !== 0 || dimBlock.baseY !== 0 || (dimBlock.baseZ ?? 0) !== 0
            ? multiplyMatrix3D(
                matrix3D,
                makeTransformMatrix3D(0, 0, 0, 1, 1, 1, 0, dimBlock.baseX, dimBlock.baseY, dimBlock.baseZ ?? 0)
              )
            : matrix3D;
        for (const child of dimBlock.entities) {
          processEntity(
            child,
            dimMat3D,
            effectiveLayer,
            colorHex,
            colorSource,
            [...blockPath, `DIMENSION(${ent.dimBlockName})`],
            depth + 1,
            true,
            nextFrozenAncestors,
            activeClipLoops,
            activeClipBboxes
          );
        }
        return;
      }
      // Fallback geometry if anonymous block is omitted
      if (ent.defPoint2 && ent.defPoint3 && ent.defPoint1) {
        const p2 = applyTransform(matrix, ent.defPoint2);
        const p3 = applyTransform(matrix, ent.defPoint3);
        const p1 = applyTransform(matrix, ent.defPoint1);
        const id = `ent-${nextId++}`;
        const dimPts = [p2, p1, p3];
        const dist = Math.hypot(p3.x - p2.x, p3.y - p2.y);
        emitClippedPolyline(id, dimPts, false, 'DIMENSION', () => [
          { label: 'Measurement', value: `${fmt(ent.dimMeasurement ?? dist)} ${unitInfo.short}` },
          { label: 'Def Pt 1', value: `(${fmt(p2.x)}, ${fmt(p2.y)})` },
          { label: 'Def Pt 2', value: `(${fmt(p3.x)}, ${fmt(p3.y)})` },
        ]);
        return;
      }
    }

    const id = `ent-${nextId++}`;
    const makeBaseMeta = (rawType: string, props: Array<{ label: string; value: string }>): EntityMetadata => ({
      id,
      handle: ent.handle || '—',
      rawType,
      layer: effectiveLayer,
      colorHex,
      colorSource,
      lineType,
      blockPath,
      layoutName: activeLayout,
      properties: props,
    });

    const emitSnap = (x: number, y: number, type: SnapType) =>
      addSnap(x, y, type, effectiveLayer, id, entityFrozenAncestors, activeClipLoops, activeClipBboxes);

    if (ent.type === 'LINE') {
      const p1 = applyTransform(matrix, { x: ent.x1 ?? 0, y: ent.y1 ?? 0 });
      const p2 = applyTransform(matrix, { x: ent.x2 ?? 0, y: ent.y2 ?? 0 });
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const angle = ((Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI + 360) % 360;
      emitSnap(p1.x, p1.y, 'END');
      emitSnap(p2.x, p2.y, 'END');
      emitSnap((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, 'MID');
      emitClippedPolyline(id, [p1, p2], false, 'LINE', () => [
        { label: 'Start Point', value: `(${fmt(p1.x)}, ${fmt(p1.y)})` },
        { label: 'End Point', value: `(${fmt(p2.x)}, ${fmt(p2.y)})` },
        { label: 'Length', value: `${fmt(len)} ${unitInfo.short}` },
        { label: 'Angle', value: `${fmt(angle)}°` },
      ]);
    } else if (
      ent.type === 'LWPOLYLINE' ||
      ent.type === 'POLYLINE' ||
      ent.type === 'LEADER' ||
      ent.type === 'MLINE'
    ) {
      const polyMatrix = ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE' ? entMatrix : matrix;
      const rawVerts = ent.vertices ?? [];
      if (rawVerts.length < 2) return;
      const closed = Boolean(ent.closed);
      const flattened = flattenPolylineVertices(rawVerts, closed).map((p) => applyTransform(polyMatrix, p));
      if (flattened.length < 2) return;

      // Add END and MID snap points for vertices/segments
      const transformedVerts = rawVerts.map((v) => applyTransform(polyMatrix, { x: v.x, y: v.y }));
      for (let vi = 0; vi < transformedVerts.length; vi++) {
        emitSnap(transformedVerts[vi].x, transformedVerts[vi].y, 'END');
        if (vi < transformedVerts.length - 1) {
          emitSnap(
            (transformedVerts[vi].x + transformedVerts[vi + 1].x) / 2,
            (transformedVerts[vi].y + transformedVerts[vi + 1].y) / 2,
            'MID'
          );
        }
      }
      if (closed && transformedVerts.length > 2) {
        const last = transformedVerts[transformedVerts.length - 1];
        const first = transformedVerts[0];
        emitSnap((last.x + first.x) / 2, (last.y + first.y) / 2, 'MID');
      }

      let totalLength = 0;
      for (let pi = 0; pi < flattened.length - 1; pi++) {
        totalLength += Math.hypot(
          flattened[pi + 1].x - flattened[pi].x,
          flattened[pi + 1].y - flattened[pi].y
        );
      }

      emitClippedPolyline(id, flattened, closed, ent.type, () => [
        { label: 'Vertices', value: String(rawVerts.length) },
        { label: 'Closed', value: closed ? 'Yes' : 'No' },
        { label: 'Total Length', value: `${fmt(totalLength)} ${unitInfo.short}` },
      ]);
    } else if (ent.type === 'CIRCLE') {
      const center = applyTransform(entMatrix, { x: ent.cx ?? 0, y: ent.cy ?? 0 });
      const { uniform, scale } = isUniformScale(entMatrix);
      const r = Math.abs((ent.radius ?? 0) * scale);
      if (r <= 0) return;

      const circleBbox: BoundingBox = {
        minX: center.x - r,
        minY: center.y - r,
        maxX: center.x + r,
        maxY: center.y + r,
      };
      if (activeClipBboxes.some((cb) => !boxesOverlap(circleBbox, cb))) return;

      if (uniform) {
        const keepAsWholeCircle =
          activeClipLoops.length === 0 ||
          (() => {
            if (!isPointInAllClips(center, activeClipLoops, activeClipBboxes)) return false;
            for (let s = 0; s < 32; s++) {
              const a = (s / 32) * Math.PI * 2;
              if (
                !isPointInAllClips(
                  { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) },
                  activeClipLoops,
                  activeClipBboxes
                )
              ) {
                return false;
              }
            }
            for (const clipLoop of activeClipLoops) {
              for (let j = 0; j < clipLoop.length; j++) {
                if (pointToSegmentDist(center, clipLoop[j], clipLoop[(j + 1) % clipLoop.length]) < r) {
                  return false;
                }
              }
            }
            return true;
          })();

        emitSnap(center.x, center.y, 'CEN');
        emitSnap(center.x + r, center.y, 'QUAD');
        emitSnap(center.x - r, center.y, 'QUAD');
        emitSnap(center.x, center.y + r, 'QUAD');
        emitSnap(center.x, center.y - r, 'QUAD');

        if (keepAsWholeCircle) {
          recordLayerUsage();
          primitives.push({
            id,
            kind: 'circle',
            layer: effectiveLayer,
            colorHex,
            lineType,
            layoutName: activeLayout,
            frozenAncestorLayers: entityFrozenAncestors,
            cx: center.x,
            cy: center.y,
            radius: r,
            bbox: circleBbox,
            meta: makeBaseMeta('CIRCLE', [
              { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
              { label: 'Radius', value: `${fmt(r)} ${unitInfo.short}` },
              { label: 'Diameter', value: `${fmt(r * 2)} ${unitInfo.short}` },
              { label: 'Circumference', value: `${fmt(2 * Math.PI * r)} ${unitInfo.short}` },
              { label: 'Area', value: `${fmt(Math.PI * r * r)} ${unitInfo.short}²` },
            ]),
          });
        } else {
          const pts: Point2D[] = [];
          for (let s = 0; s < 48; s++) {
            const a = (s / 48) * Math.PI * 2;
            pts.push({ x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) });
          }
          emitClippedPolyline(id, pts, true, 'CIRCLE', () => [
            { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
            { label: 'Radius', value: `${fmt(r)} ${unitInfo.short}` },
          ]);
        }
      } else {
        // Non-uniform or mirrored block scaling turns a circle into a sampled polyline
        const pts: Point2D[] = [];
        for (let s = 0; s < 48; s++) {
          const a = (s / 48) * Math.PI * 2;
          pts.push(
            applyTransform(entMatrix, {
              x: (ent.cx ?? 0) + (ent.radius ?? 0) * Math.cos(a),
              y: (ent.cy ?? 0) + (ent.radius ?? 0) * Math.sin(a),
            })
          );
        }
        emitSnap(center.x, center.y, 'CEN');
        emitClippedPolyline(id, pts, true, 'CIRCLE', () => [
          { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
          { label: 'Base Radius', value: `${fmt(ent.radius ?? 0)} ${unitInfo.short}` },
        ]);
      }
    } else if (ent.type === 'ARC') {
      const center = applyTransform(entMatrix, { x: ent.cx ?? 0, y: ent.cy ?? 0 });
      const { uniform, scale, rotationDeg } = isUniformScale(entMatrix);
      const baseR = Math.abs(ent.radius ?? 0);
      const r = Math.abs(baseR * scale);
      if (r <= 0) return;

      const localStartDeg = ent.startAngle ?? 0;
      const localEndDeg = ent.endAngle ?? 360;

      if (uniform) {
        const startDeg = localStartDeg + rotationDeg;
        const endDeg = localEndDeg + rotationDeg;
        const sRad = (startDeg * Math.PI) / 180;
        const eRad = (endDeg * Math.PI) / 180;
        let sweep = eRad - sRad;
        while (sweep <= 0) sweep += Math.PI * 2;
        const midRad = sRad + sweep / 2;

        const pStart = { x: center.x + r * Math.cos(sRad), y: center.y + r * Math.sin(sRad) };
        const pEnd = { x: center.x + r * Math.cos(eRad), y: center.y + r * Math.sin(eRad) };
        const pMid = { x: center.x + r * Math.cos(midRad), y: center.y + r * Math.sin(midRad) };

        const samplePts: Point2D[] = [];
        for (let s = 0; s <= 32; s++) {
          const a = sRad + (sweep * s) / 32;
          samplePts.push({ x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) });
        }
        const quadPts: Point2D[] = [];
        for (const qDeg of [0, 90, 180, 270]) {
          const qRad = (qDeg * Math.PI) / 180;
          let rel = (qRad - sRad) % (Math.PI * 2);
          if (rel < 0) rel += Math.PI * 2;
          if (rel <= sweep + 1e-6) {
            const qp = { x: center.x + r * Math.cos(qRad), y: center.y + r * Math.sin(qRad) };
            quadPts.push(qp);
            samplePts.push(qp);
          }
        }
        const arcBbox = bboxFromPoints(samplePts);
        if (activeClipBboxes.some((cb) => !boxesOverlap(arcBbox, cb))) return;

        emitSnap(center.x, center.y, 'CEN');
        emitSnap(pStart.x, pStart.y, 'END');
        emitSnap(pEnd.x, pEnd.y, 'END');
        emitSnap(pMid.x, pMid.y, 'MID');
        for (const qp of quadPts) emitSnap(qp.x, qp.y, 'QUAD');

        const keepAsWholeArc =
          activeClipLoops.length === 0 ||
          (() => {
            for (let s = 0; s <= 32; s++) {
              const a = sRad + (sweep * s) / 32;
              if (
                !isPointInAllClips(
                  { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) },
                  activeClipLoops,
                  activeClipBboxes
                )
              ) {
                return false;
              }
            }
            for (const clipLoop of activeClipLoops) {
              for (let j = 0; j < clipLoop.length; j++) {
                if (pointToSegmentDist(center, clipLoop[j], clipLoop[(j + 1) % clipLoop.length]) < r) {
                  return false;
                }
              }
            }
            return true;
          })();

        if (keepAsWholeArc) {
          recordLayerUsage();
          primitives.push({
            id,
            kind: 'arc',
            layer: effectiveLayer,
            colorHex,
            lineType,
            layoutName: activeLayout,
            frozenAncestorLayers: entityFrozenAncestors,
            cx: center.x,
            cy: center.y,
            radius: r,
            startAngleDeg: startDeg,
            endAngleDeg: endDeg,
            bbox: arcBbox,
            meta: makeBaseMeta('ARC', [
              { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
              { label: 'Radius', value: `${fmt(r)} ${unitInfo.short}` },
              { label: 'Start / End Angle', value: `${fmt(startDeg)}° → ${fmt(endDeg)}°` },
              { label: 'Arc Length', value: `${fmt(r * sweep)} ${unitInfo.short}` },
            ]),
          });
        } else {
          const arcLinePts: Point2D[] = [];
          for (let s = 0; s <= 36; s++) {
            const a = sRad + (sweep * s) / 36;
            arcLinePts.push({ x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) });
          }
          emitClippedPolyline(id, arcLinePts, false, 'ARC', () => [
            { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
            { label: 'Radius', value: `${fmt(r)} ${unitInfo.short}` },
            { label: 'Start / End Angle', value: `${fmt(startDeg)}° → ${fmt(endDeg)}°` },
          ]);
        }
      } else {
        // Mirrored (230 = -1 or negative scale) or non-uniformly scaled ARC -> sample through entMatrix
        const localPts = sampleArcAngles(
          ent.cx ?? 0,
          ent.cy ?? 0,
          baseR,
          localStartDeg,
          localEndDeg,
          true,
          36
        );
        const pts = localPts.map((p) => applyTransform(entMatrix, p));
        emitSnap(center.x, center.y, 'CEN');
        emitSnap(pts[0].x, pts[0].y, 'END');
        emitSnap(pts[pts.length - 1].x, pts[pts.length - 1].y, 'END');
        const mid = pts[Math.floor(pts.length / 2)];
        emitSnap(mid.x, mid.y, 'MID');

        emitClippedPolyline(id, pts, false, 'ARC', () => [
          { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
          { label: 'Base Radius', value: `${fmt(baseR)} ${unitInfo.short}` },
          { label: 'Start / End Angle', value: `${fmt(localStartDeg)}° → ${fmt(localEndDeg)}°` },
        ]);
      }
    } else if (ent.type === 'ELLIPSE') {
      const cx0 = ent.cx ?? 0;
      const cy0 = ent.cy ?? 0;
      const mx = ent.majorX ?? 1;
      const my = ent.majorY ?? 0;
      const ratio = ent.minorRatio ?? 0.5;
      const rx0 = Math.hypot(mx, my);
      const ry0 = rx0 * ratio;
      const baseRot = Math.atan2(my, mx);
      const startP = ent.startParam ?? 0;
      const endP = ent.endParam ?? Math.PI * 2;
      let sweep = endP - startP;
      if (sweep <= 1e-6) sweep += Math.PI * 2;

      const pts: Point2D[] = [];
      const steps = 48;
      for (let s = 0; s <= steps; s++) {
        const t = startP + (sweep * s) / steps;
        const lx = rx0 * Math.cos(t);
        const ly = ry0 * Math.sin(t);
        const wx = cx0 + lx * Math.cos(baseRot) - ly * Math.sin(baseRot);
        const wy = cy0 + lx * Math.sin(baseRot) + ly * Math.cos(baseRot);
        pts.push(applyTransform(matrix, { x: wx, y: wy }));
      }
      const center = applyTransform(matrix, { x: cx0, y: cy0 });
      const ellBbox = bboxFromPoints(pts);
      if (activeClipBboxes.some((cb) => !boxesOverlap(ellBbox, cb))) return;

      emitSnap(center.x, center.y, 'CEN');
      if (Math.abs(sweep - Math.PI * 2) > 1e-3) {
        emitSnap(pts[0].x, pts[0].y, 'END');
        emitSnap(pts[pts.length - 1].x, pts[pts.length - 1].y, 'END');
      } else {
        emitSnap(pts[0].x, pts[0].y, 'QUAD');
        emitSnap(pts[Math.floor(steps / 4)].x, pts[Math.floor(steps / 4)].y, 'QUAD');
        emitSnap(pts[Math.floor(steps / 2)].x, pts[Math.floor(steps / 2)].y, 'QUAD');
        emitSnap(pts[Math.floor((steps * 3) / 4)].x, pts[Math.floor((steps * 3) / 4)].y, 'QUAD');
      }

      if (activeClipLoops.length === 0) {
        recordLayerUsage();
        primitives.push({
          id,
          kind: 'ellipse',
          layer: effectiveLayer,
          colorHex,
          lineType,
          layoutName: activeLayout,
          frozenAncestorLayers: entityFrozenAncestors,
          cx: center.x,
          cy: center.y,
          rx: rx0,
          ry: ry0,
          rotationRad: baseRot,
          startParam: startP,
          endParam: endP,
          points: pts,
          bbox: ellBbox,
          meta: makeBaseMeta('ELLIPSE', [
            { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
            { label: 'Major Radius', value: `${fmt(rx0)} ${unitInfo.short}` },
            { label: 'Minor Ratio', value: fmt(ratio) },
          ]),
        });
      } else {
        emitClippedPolyline(id, pts, false, 'ELLIPSE', () => [
          { label: 'Center', value: `(${fmt(center.x)}, ${fmt(center.y)})` },
          { label: 'Major Radius', value: `${fmt(rx0)} ${unitInfo.short}` },
          { label: 'Minor Ratio', value: fmt(ratio) },
        ]);
      }
    } else if (ent.type === 'SPLINE') {
      const ctrl = ent.controlPoints ?? [];
      const fit = ent.fitPoints ?? [];
      const rawPts =
        ctrl.length >= 2
          ? evaluateBSpline(ctrl, ent.degree ?? 3, ent.knots, 56)
          : fit;
      if (rawPts.length < 2) return;
      const pts = rawPts.map((p) => applyTransform(matrix, p));
      emitSnap(pts[0].x, pts[0].y, 'END');
      emitSnap(pts[pts.length - 1].x, pts[pts.length - 1].y, 'END');
      const mid = pts[Math.floor(pts.length / 2)];
      emitSnap(mid.x, mid.y, 'MID');

      emitClippedPolyline(id, pts, Boolean(ent.closed), 'SPLINE', () => [
        { label: 'Degree', value: String(ent.degree ?? 3) },
        { label: 'Control Points', value: String(ctrl.length || fit.length) },
        { label: 'Closed', value: ent.closed ? 'Yes' : 'No' },
      ]);
    } else if (ent.type === 'TEXT' || ent.type === 'MTEXT' || ent.type === 'ATTRIB' || ent.type === 'ATTDEF') {
      const rawText = ent.text ?? '';
      const isMText = ent.type === 'MTEXT';
      const cleanedRaw = isMText ? cleanMTextString(rawText) : cleanTextCodes(rawText);
      if (!cleanedRaw) return;

      const baseHeight = Math.max(1e-4, ent.height ?? 2.5);
      const baseWidthFactor = ent.widthFactor && ent.widthFactor > 0 ? ent.widthFactor : 1;
      const obliqueAngleDeg = Math.max(-85, Math.min(85, ent.obliqueAngle ?? 0));
      const lineSpacingFactor =
        ent.lineSpacingFactor && ent.lineSpacingFactor > 0.2
          ? Math.min(4.0, ent.lineSpacingFactor)
          : 1.0;

      const rawP1: Vector3D = { x: ent.x1 ?? 0, y: ent.y1 ?? 0, z: ent.z1 ?? 0 };
      const hasRawP2 = !isMText && ent.x2 !== undefined && ent.y2 !== undefined;
      const rawP2: Vector3D | null = hasRawP2
        ? { x: ent.x2!, y: ent.y2!, z: ent.z2 ?? 0 }
        : null;
      const traceExtrusion: Vector3D = ent.extrusion
        ? { x: ent.extrusion.x, y: ent.extrusion.y, z: ent.extrusion.z }
        : { x: 0, y: 0, z: 1 };
      const rawDirVec: Vector3D | null =
        isMText &&
        ent.dirX !== undefined &&
        ent.dirY !== undefined &&
        (Math.abs(ent.dirX) > 1e-9 || Math.abs(ent.dirY) > 1e-9 || Math.abs(ent.dirZ ?? 0) > 1e-9)
          ? { x: ent.dirX, y: ent.dirY, z: ent.dirZ ?? 0 }
          : null;

      let postOcsP1: Vector3D;
      let postOcsP2: Vector3D | null = null;
      let postBlockP1: Vector3D;
      let postBlockP2: Vector3D | null = null;

      let pos: Point2D;
      let uRaw: Point2D;
      let vRaw: Point2D;
      let height: number;
      let widthFactor = baseWidthFactor;
      let textAlign: TextHorizontalAlign = 'left';
      let vAnchor: TextVerticalAnchor = 'baseline';
      let fitWidth: number | undefined;
      let fitMode: 'fit' | 'aligned' | undefined;
      let alignLabel = 'Left / Baseline';
      let cleaned = cleanedRaw;

      if (isMText) {
        // MTEXT 10/20/30 and 11/21/31 live in owner WCS (3D space) and transform once through parent INSERT matrix3D
        postOcsP1 = { ...rawP1 };
        const pos3 = applyTransform3D(matrix3D, rawP1);
        postBlockP1 = pos3;
        pos = { x: pos3.x, y: pos3.y };
        const ocsBasis = computeOcsBasis(ent.extrusion);
        const normal3 = ocsBasis.az;

        let dir3: Vector3D;
        if (rawDirVec) {
          const dLen = Math.hypot(rawDirVec.x, rawDirVec.y, rawDirVec.z) || 1;
          dir3 = {
            x: rawDirVec.x / dLen,
            y: rawDirVec.y / dLen,
            z: rawDirVec.z / dLen,
          };
        } else {
          const rotRad = ((ent.rotation ?? 0) * Math.PI) / 180;
          dir3 = ocsPointToWcs(Math.cos(rotRad), Math.sin(rotRad), 0, ent.extrusion);
        }

        // Local +Y direction in the MTEXT plane: up3 = normalize(normal3 × dir3)
        let up3: Vector3D = {
          x: normal3.y * dir3.z - normal3.z * dir3.y,
          y: normal3.z * dir3.x - normal3.x * dir3.z,
          z: normal3.x * dir3.y - normal3.y * dir3.x,
        };
        const upLen = Math.hypot(up3.x, up3.y, up3.z);
        if (upLen > 1e-6) {
          up3 = { x: up3.x / upLen, y: up3.y / upLen, z: up3.z / upLen };
        } else {
          up3 = { x: -dir3.y, y: dir3.x, z: 0 };
        }

        const uRaw3 = applyLinearTransform3D(matrix3D, dir3);
        const vRaw3 = applyLinearTransform3D(matrix3D, up3);
        uRaw = { x: uRaw3.x, y: uRaw3.y };
        vRaw = { x: vRaw3.x, y: vRaw3.y };

        if (Math.hypot(uRaw.x, uRaw.y) < 1e-6) {
          const fallbackU3 = applyLinearTransform3D(matrix3D, ocsBasis.ax);
          uRaw = { x: fallbackU3.x, y: fallbackU3.y };
        }
        if (Math.hypot(vRaw.x, vRaw.y) < 1e-6) {
          const detM = matrix.a * matrix.d - matrix.b * matrix.c;
          const sgn = detM >= 0 ? 1 : -1;
          vRaw = { x: -uRaw.y * sgn, y: uRaw.x * sgn };
        }

        const mtextFmt = parseMTextFormatting(rawText);
        const xScale = Math.hypot(uRaw.x, uRaw.y) || 1;
        const yScale = Math.hypot(vRaw.x, vRaw.y) || 1;
        height = Math.max(1e-4, baseHeight * yScale);
        widthFactor = (mtextFmt.inlineWidthFactor ?? baseWidthFactor) * (xScale / yScale);

        const worldRefWidth = ent.refWidth && ent.refWidth > 0 ? ent.refWidth * xScale : 0;
        if (worldRefWidth > 0) {
          cleaned = wrapMTextLines(cleaned, height * widthFactor, worldRefWidth);
        }

        const att = ent.attachmentPoint ?? 1;
        const hIdx = (att - 1) % 3; // 0=Left, 1=Center, 2=Right
        const vIdx = Math.floor((att - 1) / 3); // 0=Top, 1=Middle, 2=Bottom
        const attAlign: TextHorizontalAlign = hIdx === 1 ? 'center' : hIdx === 2 ? 'right' : 'left';
        textAlign = mtextFmt.paraAlign ?? attAlign;
        vAnchor = vIdx === 0 ? 'top' : vIdx === 1 ? 'middle' : 'bottom';
        alignLabel = `${vAnchor.charAt(0).toUpperCase() + vAnchor.slice(1)} ${textAlign.charAt(0).toUpperCase() + textAlign.slice(1)}`;

        // When paragraph justification (\pxql/\pxqc/\pxqr) overrides the MTEXT attachment slot,
        // shift anchor along the unflipped MTEXT local +X axis inside the refWidth/content box.
        if (textAlign !== attAlign) {
          const linesForSpan = cleaned.split('\n');
          const maxCharsForSpan = Math.max(1, ...linesForSpan.map((l) => l.length));
          const boxWidth =
            worldRefWidth > 0
              ? worldRefWidth
              : maxCharsForSpan * height * 0.62 * widthFactor;
          const boxLeftOffset = hIdx === 0 ? 0 : hIdx === 1 ? -boxWidth * 0.5 : -boxWidth;
          const targetLocalX =
            textAlign === 'left'
              ? boxLeftOffset
              : textAlign === 'center'
              ? boxLeftOffset + boxWidth * 0.5
              : boxLeftOffset + boxWidth;
          const ux = uRaw.x / xScale;
          const uy = uRaw.y / xScale;
          pos = {
            x: pos.x + ux * targetLocalX,
            y: pos.y + uy * targetLocalX,
          };
        }
      } else {
        // TEXT / ATTRIB / ATTDEF: (10,20,30) and (11,21,31) live in OCS and transform once via entMatrix3D = matrix3D × ocsMat3D
        postOcsP1 = applyTransform3D(ocsMat3D, rawP1);
        postBlockP1 = applyTransform3D(matrix3D, postOcsP1);
        if (rawP2) {
          postOcsP2 = applyTransform3D(ocsMat3D, rawP2);
          postBlockP2 = applyTransform3D(matrix3D, postOcsP2);
        }

        const ocsToWorldPoint = (ox: number, oy: number, oz = 0): Point2D => {
          const p3 = applyTransform3D(entMatrix3D, { x: ox, y: oy, z: oz });
          return { x: p3.x, y: p3.y };
        };

        const rotRad = ((ent.rotation ?? 0) * Math.PI) / 180;
        const uRaw3 = applyLinearTransform3D(entMatrix3D, { x: Math.cos(rotRad), y: Math.sin(rotRad), z: 0 });
        const vRaw3 = applyLinearTransform3D(entMatrix3D, { x: -Math.sin(rotRad), y: Math.cos(rotRad), z: 0 });
        uRaw = { x: uRaw3.x, y: uRaw3.y };
        vRaw = { x: vRaw3.x, y: vRaw3.y };

        // Group 71 text generation flags: bit 2 = backward (flip X), bit 4 = upside-down (flip Y)
        const genFlags = ent.textGenFlags ?? 0;
        if ((genFlags & 2) !== 0) {
          uRaw = { x: -uRaw.x, y: -uRaw.y };
        }
        if ((genFlags & 4) !== 0) {
          vRaw = { x: -vRaw.x, y: -vRaw.y };
        }

        const xScale = Math.hypot(uRaw.x, uRaw.y) || 1;
        const yScale = Math.hypot(vRaw.x, vRaw.y) || 1;
        height = Math.max(1e-4, baseHeight * yScale);
        widthFactor = baseWidthFactor * (xScale / yScale);

        const h = ent.hAlign ?? 0;
        const v = ent.vAlign ?? 0;
        // Ignore uninitialized sentinel (11,21,31) = (0,0,0) when (10,20,30) is placed far away
        const p2IsSentinelOrigin =
          rawP2 !== null &&
          Math.abs(rawP2.x) < 1e-9 &&
          Math.abs(rawP2.y) < 1e-9 &&
          Math.abs(rawP2.z) < 1e-9 &&
          Math.hypot(rawP1.x, rawP1.y) > Math.max(50, baseHeight * 25);
        const hasValidP2 = hasRawP2 && !p2IsSentinelOrigin;
        const p1 = { x: postBlockP1.x, y: postBlockP1.y };

        if ((h === 3 || h === 5) && hasValidP2) {
          // Aligned (3) or Fit (5): spans between OCS (10,20,30) and (11,21,31)
          const p2 = postBlockP2 ? { x: postBlockP2.x, y: postBlockP2.y } : ocsToWorldPoint(ent.x2!, ent.y2!, ent.z2 ?? 0);
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const span = Math.hypot(dx, dy);
          pos = p1;
          textAlign = 'left';
          vAnchor = 'baseline';

          if (span > 1e-6) {
            const uLenSpan = Math.hypot(uRaw.x, uRaw.y) || 1;
            const vLenSpan = Math.hypot(vRaw.x, vRaw.y) || 1;
            const handedness = uRaw.x * vRaw.y - uRaw.y * vRaw.x >= 0 ? 1 : -1;
            const ux = dx / span;
            const uy = dy / span;
            uRaw = { x: ux * uLenSpan, y: uy * uLenSpan };
            vRaw = { x: -uy * handedness * vLenSpan, y: ux * handedness * vLenSpan };
            fitWidth = span;
            fitMode = h === 3 ? 'aligned' : 'fit';
            if (h === 3) {
              const singleLineChars = Math.max(1, cleaned.length);
              const naturalWidth = Math.max(1e-4, singleLineChars * height * 0.62 * widthFactor);
              height = Math.max(1e-4, height * (span / naturalWidth));
            }
          }
          alignLabel = h === 3 ? 'Aligned' : 'Fit';
        } else if (h !== 0 || v !== 0) {
          // Non-default DXF justification uses (11,21,31) when valid, otherwise falls back to (10,20,30)
          pos = hasValidP2 && postBlockP2 ? { x: postBlockP2.x, y: postBlockP2.y } : p1;
          textAlign = h === 1 || h === 4 ? 'center' : h === 2 ? 'right' : 'left';
          vAnchor =
            h === 4
              ? 'middle'
              : v === 1
              ? 'bottom'
              : v === 2
              ? 'middle'
              : v === 3
              ? 'top'
              : 'baseline';
          alignLabel =
            h === 4
              ? 'Middle'
              : `${textAlign.charAt(0).toUpperCase() + textAlign.slice(1)} / ${vAnchor.charAt(0).toUpperCase() + vAnchor.slice(1)}`;
        } else {
          pos = p1;
        }
      }

      const preFlipAlign = { textAlign, vAnchor, x: pos.x, y: pos.y };
      let flippedHorizontal = false;
      let flippedVertical = false;

      // Normalize unit basis vectors and enforce upright readability (MIRRTEXT = 0)
      const uLen = Math.hypot(uRaw.x, uRaw.y) || 1;
      const vLen = Math.hypot(vRaw.x, vRaw.y) || 1;
      let uUnit: Point2D = { x: uRaw.x / uLen, y: uRaw.y / uLen };
      let vUnit: Point2D = { x: vRaw.x / vLen, y: vRaw.y / vLen };

      const cross = uUnit.x * vUnit.y - uUnit.y * vUnit.x;
      if (cross < 0) {
        const negU: Point2D = { x: -uUnit.x, y: -uUnit.y };
        if (!isBackwardsVector(negU)) {
          uUnit = negU;
          textAlign = flipHorizontalAlign(textAlign);
          flippedHorizontal = !flippedHorizontal;
        } else {
          vUnit = { x: -vUnit.x, y: -vUnit.y };
          vAnchor = flipVerticalAnchor(vAnchor);
          flippedVertical = !flippedVertical;
        }
      }

      if (isBackwardsVector(uUnit)) {
        uUnit = { x: -uUnit.x, y: -uUnit.y };
        vUnit = { x: -vUnit.x, y: -vUnit.y };
        textAlign = flipHorizontalAlign(textAlign);
        vAnchor = flipVerticalAnchor(vAnchor);
        flippedHorizontal = !flippedHorizontal;
        flippedVertical = !flippedVertical;
      }

      const postCross = uUnit.x * vUnit.y - uUnit.y * vUnit.x;
      const postDot = uUnit.x * vUnit.x + uUnit.y * vUnit.y;
      const projShearDeg =
        Math.abs(postDot) > 1e-4 && Math.abs(postCross) > 1e-4
          ? (Math.atan2(postDot, Math.abs(postCross)) * 180) / Math.PI
          : 0;
      const effectiveObliqueDeg = Math.max(-85, Math.min(85, obliqueAngleDeg + projShearDeg));

      const totalRot = (Math.atan2(uUnit.y, uUnit.x) * 180) / Math.PI;
      const lines = cleaned.split('\n');
      const maxLineChars = Math.max(1, ...lines.map((l) => l.length));
      const estW =
        fitWidth && fitWidth > 0 && lines.length === 1
          ? fitWidth
          : Math.max(height * 0.5, maxLineChars * height * 0.62 * widthFactor);
      const hitPolygon = buildTextHitPolygon(
        pos.x,
        pos.y,
        estW,
        height,
        lines.length,
        totalRot,
        textAlign,
        vAnchor,
        lineSpacingFactor,
        effectiveObliqueDeg
      );
      const textBbox = bboxFromPoints(hitPolygon);
      if (activeClipLoops.length > 0) {
        const hitCenter = isFiniteBBox(textBbox)
          ? { x: (textBbox.minX + textBbox.maxX) * 0.5, y: (textBbox.minY + textBbox.maxY) * 0.5 }
          : pos;
        if (
          !isPointInAllClips(pos, activeClipLoops, activeClipBboxes) &&
          !isPointInAllClips(hitCenter, activeClipLoops, activeClipBboxes)
        ) {
          return;
        }
      }

      recordLayerUsage();

      const traceEntry: TextTransformTraceEntry = {
        id,
        handle: ent.handle || '—',
        rawType: ent.type,
        textSnippet: cleaned.slice(0, 48),
        blockPath: [...blockPath],
        depth,
        parentTransformCount: 1,
        isMText,
        rawP1,
        rawP2,
        extrusion: traceExtrusion,
        rawRotationDeg: ent.rotation ?? 0,
        rawDirVec,
        postOcsP1,
        postOcsP2,
        postBlockP1,
        postBlockP2,
        parentMatrix3D: matrix3DToArray(matrix3D),
        ocsMatrix3D: matrix3DToArray(ocsMat3D),
        entMatrix3D: matrix3DToArray(entMatrix3D),
        preFlipAlign,
        mirrtextFlipped: { horizontal: flippedHorizontal, vertical: flippedVertical },
        finalOutput: {
          x: pos.x,
          y: pos.y,
          rotationDeg: totalRot,
          height,
          widthFactor,
          textAlign,
          vAnchor,
        },
      };
      textTransformTraces.push(traceEntry);
      if (consoleTraceCount < MAX_CONSOLE_TEXT_TRACES) {
        consoleTraceCount++;
        console.debug('[TextTransformEngine]', {
          id: traceEntry.id,
          handle: traceEntry.handle,
          type: traceEntry.rawType,
          text: traceEntry.textSnippet,
          blockPath: traceEntry.blockPath,
          depth: traceEntry.depth,
          parentTransformCount: traceEntry.parentTransformCount,
          rawP1: traceEntry.rawP1,
          rawP2: traceEntry.rawP2,
          extrusion: traceEntry.extrusion,
          postOcsP1: traceEntry.postOcsP1,
          postOcsP2: traceEntry.postOcsP2,
          postBlockP1: traceEntry.postBlockP1,
          postBlockP2: traceEntry.postBlockP2,
          mirrtextFlipped: traceEntry.mirrtextFlipped,
          finalOutput: traceEntry.finalOutput,
        });
      }

      primitives.push({
        id,
        kind: 'text',
        layer: effectiveLayer,
        colorHex,
        lineType,
        layoutName: activeLayout,
        frozenAncestorLayers: entityFrozenAncestors,
        x: pos.x,
        y: pos.y,
        text: cleaned,
        height,
        rotationDeg: totalRot,
        textAlign,
        vAnchor,
        widthFactor,
        obliqueAngleDeg: effectiveObliqueDeg,
        lineSpacingFactor,
        fitWidth,
        fitMode,
        isMText,
        hitPolygon,
        bbox: textBbox,
        meta: makeBaseMeta(ent.type, [
          { label: 'Text', value: cleaned },
          { label: 'Anchor', value: `(${fmt(pos.x)}, ${fmt(pos.y)})` },
          { label: 'Alignment', value: alignLabel },
          { label: 'Text Height', value: `${fmt(height)} ${unitInfo.short}` },
          { label: 'Width Factor', value: fmt(widthFactor) },
          { label: 'Rotation', value: `${fmt(totalRot)}°` },
        ]),
      });
    } else if (ent.type === 'HATCH') {
      const rawLoops = ent.hatchLoops ?? [];
      if (rawLoops.length === 0) return;

      const validatedLoops: Array<{ pts: Point2D[]; pathFlags: number }> = [];
      for (const loop of rawLoops) {
        const localPath = reconstructHatchLoop(loop);
        if (localPath.length < 3) continue;

        const worldPath = localPath.map((p) => applyTransform(entMatrix, p));
        // Explicitly validate closure in world space via start/end vertex proximity
        if (!isHatchPathClosed(worldPath)) continue;

        const closedRing = sanitizeClosedLoopPoints(worldPath);
        if (closedRing.length >= 3) {
          validatedLoops.push({ pts: closedRing, pathFlags: loop.pathFlags ?? 0 });
        }
      }
      if (validatedLoops.length === 0) return;

      const hatchStyle = ent.hatchStyle ?? 0;
      const resolvedLoops = resolveHatchLoopsByContainment(validatedLoops, hatchStyle);
      if (resolvedLoops.length === 0) return;

      // For hatchStyle === 2 (Ignore islands), normalize winding to CCW so Canvas nonzero matches ray-casting (count > 0)
      const loops =
        hatchStyle === 2
          ? resolvedLoops.map((loop) =>
              polygonSignedArea(loop) < 0 ? [...loop].reverse() : loop
            )
          : resolvedLoops;

      const allPts = loops.flat();
      let hatchBbox = bboxFromPoints(allPts);
      if (!isFiniteBBox(hatchBbox)) return;

      let attachClipLoops: Point2D[][] | undefined;
      if (activeClipLoops.length > 0) {
        for (const cb of activeClipBboxes) {
          if (!boxesOverlap(hatchBbox, cb)) return;
          hatchBbox = intersectBBoxes(hatchBbox, cb);
        }
        if (hatchBbox.maxX <= hatchBbox.minX + 1e-9 || hatchBbox.maxY <= hatchBbox.minY + 1e-9) return;
        const allInside = allPts.every((p) => isPointInAllClips(p, activeClipLoops, activeClipBboxes));
        if (!allInside) {
          attachClipLoops = activeClipLoops;
        }
      }

      recordLayerUsage();

      const { scale: matScale, rotationDeg: matRot } = isUniformScale(entMatrix);
      // Transform DXF pattern lines (already scaled/rotated by entity hatchScale/hatchAngle in OCS)
      // through entMatrix (INSERT / extrusion transform) into world coordinates without double-scaling.
      const transformedPatternLines = (ent.hatchPatternLines ?? [])
        .map((pl) => {
          const baseW = applyTransform(entMatrix, { x: pl.baseX, y: pl.baseY });
          const offWX = entMatrix.a * pl.offsetX + entMatrix.c * pl.offsetY;
          const offWY = entMatrix.b * pl.offsetX + entMatrix.d * pl.offsetY;
          const rad = (pl.angleDeg * Math.PI) / 180;
          const cosA = Math.cos(rad);
          const sinA = Math.sin(rad);
          const dux = entMatrix.a * cosA + entMatrix.c * sinA;
          const duy = entMatrix.b * cosA + entMatrix.d * sinA;
          const dirScale = Math.hypot(dux, duy) || 1;
          const angleDegW = (Math.atan2(duy, dux) * 180) / Math.PI;
          return {
            angleDeg: angleDegW,
            baseX: baseW.x,
            baseY: baseW.y,
            offsetX: offWX,
            offsetY: offWY,
            dashes: pl.dashes.map((d) => d * dirScale),
          };
        })
        .filter(
          (pl) =>
            Number.isFinite(pl.angleDeg) &&
            Number.isFinite(pl.baseX) &&
            Number.isFinite(pl.baseY) &&
            Number.isFinite(pl.offsetX) &&
            Number.isFinite(pl.offsetY) &&
            pl.dashes.every((d) => Number.isFinite(d))
        );
      primitives.push({
        id,
        kind: 'hatch',
        layer: effectiveLayer,
        colorHex,
        lineType,
        layoutName: activeLayout,
        frozenAncestorLayers: entityFrozenAncestors,
        loops,
        clipLoops: attachClipLoops,
        solid: Boolean(ent.hatchSolid),
        patternName: ent.hatchPattern || 'SOLID',
        hatchStyle,
        patternAngleDeg: (ent.hatchAngle ?? 0) + matRot,
        patternScale: Math.max(0.01, (ent.hatchScale ?? 1) * Math.abs(matScale)),
        patternLines: transformedPatternLines,
        bbox: hatchBbox,
        meta: makeBaseMeta('HATCH', [
          { label: 'Pattern', value: ent.hatchPattern || 'SOLID' },
          { label: 'Fill Mode', value: ent.hatchSolid ? 'Solid Fill' : 'Pattern' },
          { label: 'Boundary Loops', value: String(loops.length) },
          { label: 'Pattern Scale', value: fmt(ent.hatchScale ?? 1) },
          { label: 'Pattern Angle', value: `${fmt((ent.hatchAngle ?? 0) + matRot)}°` },
        ]),
      });
    } else if (ent.type === 'SOLID' || ent.type === 'TRACE' || ent.type === '3DFACE') {
      const solidMat = ent.type === '3DFACE' ? matrix : entMatrix;
      const corners = ent.corners;
      if (!corners || corners.length < 3) return;
      const pts = corners.map((c) => applyTransform(solidMat, c));

      if (ent.type === '3DFACE') {
        emitClippedPolyline(id, pts, true, '3DFACE', () => [
          { label: 'Vertices', value: String(pts.length) },
        ]);
      } else {
        let solidBbox = bboxFromPoints(pts);
        if (!isFiniteBBox(solidBbox)) return;
        let attachClipLoops: Point2D[][] | undefined;
        if (activeClipLoops.length > 0) {
          for (const cb of activeClipBboxes) {
            if (!boxesOverlap(solidBbox, cb)) return;
            solidBbox = intersectBBoxes(solidBbox, cb);
          }
          if (solidBbox.maxX <= solidBbox.minX + 1e-9 || solidBbox.maxY <= solidBbox.minY + 1e-9) return;
          if (!pts.every((p) => isPointInAllClips(p, activeClipLoops, activeClipBboxes))) {
            attachClipLoops = activeClipLoops;
          }
        }
        recordLayerUsage();
        primitives.push({
          id,
          kind: 'hatch',
          layer: effectiveLayer,
          colorHex,
          lineType,
          layoutName: activeLayout,
          frozenAncestorLayers: entityFrozenAncestors,
          loops: [pts],
          clipLoops: attachClipLoops,
          solid: true,
          patternName: ent.type,
          hatchStyle: 0,
          patternAngleDeg: 0,
          patternScale: 1,
          patternLines: [],
          bbox: solidBbox,
          meta: makeBaseMeta(ent.type, [
            { label: 'Vertices', value: String(pts.length) },
          ]),
        });
      }
    } else if (ent.type === 'WIPEOUT') {
      const p0x = ent.x1 ?? 0;
      const p0y = ent.y1 ?? 0;
      const uVec = ent.uVec ?? { x: 1, y: 0, z: 0 };
      const vVec = ent.vVec ?? { x: 0, y: 1, z: 0 };
      const sx = ent.imageSize?.x && Math.abs(ent.imageSize.x) > 1e-9 ? ent.imageSize.x : 1;
      const sy = ent.imageSize?.y && Math.abs(ent.imageSize.y) > 1e-9 ? ent.imageSize.y : 1;

      let pixVerts: Point2D[];
      if (ent.clipEnabled && ent.clipVertices && ent.clipVertices.length >= 2) {
        if (ent.clipType === 1 || ent.clipVertices.length === 2) {
          const [a, b] = ent.clipVertices;
          pixVerts = [
            { x: a.x, y: a.y },
            { x: b.x, y: a.y },
            { x: b.x, y: b.y },
            { x: a.x, y: b.y },
          ];
        } else {
          pixVerts = ent.clipVertices;
        }
      } else {
        pixVerts = [
          { x: -0.5, y: -0.5 },
          { x: sx - 0.5, y: -0.5 },
          { x: sx - 0.5, y: sy - 0.5 },
          { x: -0.5, y: sy - 0.5 },
        ];
      }

      const wcsPts = pixVerts.map((pv) => {
        const uCoeff = pv.x + 0.5;
        const vCoeff = sy - 0.5 - pv.y;
        return applyTransform(matrix, {
          x: p0x + uCoeff * uVec.x + vCoeff * vVec.x,
          y: p0y + uCoeff * uVec.y + vCoeff * vVec.y,
        });
      });

      const showWipeoutFrame = (doc.header.wipeoutFrame ?? 1) !== 0;
      if (showWipeoutFrame && wcsPts.length >= 3) {
        emitClippedPolyline(
          id,
          wcsPts,
          true,
          'WIPEOUT',
          () => [{ label: 'Boundary Vertices', value: String(wcsPts.length) }],
          { wipeoutMask: true }
        );
      }
    } else if (ent.type === 'POINT') {
      if (pointsHiddenByPdmode) return;
      const pos = applyTransform(matrix, { x: ent.x1 ?? 0, y: ent.y1 ?? 0 });
      if (activeClipLoops.length > 0 && !isPointInAllClips(pos, activeClipLoops, activeClipBboxes)) {
        return;
      }
      recordLayerUsage();
      emitSnap(pos.x, pos.y, 'END');
      primitives.push({
        id,
        kind: 'point',
        layer: effectiveLayer,
        colorHex,
        lineType,
        layoutName: activeLayout,
        frozenAncestorLayers: entityFrozenAncestors,
        x: pos.x,
        y: pos.y,
        bbox: { minX: pos.x, minY: pos.y, maxX: pos.x, maxY: pos.y },
        meta: makeBaseMeta('POINT', [
          { label: 'Coordinates', value: `(${fmt(pos.x)}, ${fmt(pos.y)})` },
        ]),
      });
    }
  };

  for (const entity of doc.entities) {
    processEntity(entity, IDENTITY_MATRIX_3D, undefined, undefined, undefined, [], 0, false);
  }

  // Flag entities strictly outside authoritative header document extents or with invalid/sentinel coordinates
  let documentExtents: BoundingBox | undefined;
  const candidateDocExtents = isValidDocumentExtents(doc.header.extMin, doc.header.extMax);
  const offScreenEntityIds = new Set<string>();

  if (candidateDocExtents && primitives.length > 0) {
    const paddedDoc = padBoundingBox(candidateDocExtents, 0.05);
    let insideCount = 0;
    for (const prim of primitives) {
      if (isFiniteBBox(prim.bbox) && boxesOverlap(prim.bbox, paddedDoc)) {
        insideCount++;
      }
    }
    if (insideCount >= Math.ceil(primitives.length * 0.75)) {
      documentExtents = candidateDocExtents;
      for (const prim of primitives) {
        if (!isFiniteBBox(prim.bbox) || !boxesOverlap(prim.bbox, paddedDoc)) {
          prim.offScreen = true;
          offScreenEntityIds.add(prim.id);
        }
      }
      for (const sp of snapPoints) {
        if (
          !Number.isFinite(sp.x) ||
          !Number.isFinite(sp.y) ||
          Math.abs(sp.x) >= SENTINEL_COORD_LIMIT ||
          Math.abs(sp.y) >= SENTINEL_COORD_LIMIT ||
          offScreenEntityIds.has(sp.entityId) ||
          !pointInBox(sp.x, sp.y, paddedDoc)
        ) {
          sp.offScreen = true;
        }
      }
    }
  }

  if (!documentExtents) {
    for (const prim of primitives) {
      if (!isFiniteBBox(prim.bbox)) {
        prim.offScreen = true;
        offScreenEntityIds.add(prim.id);
      }
    }
    for (const sp of snapPoints) {
      if (
        !Number.isFinite(sp.x) ||
        !Number.isFinite(sp.y) ||
        Math.abs(sp.x) >= SENTINEL_COORD_LIMIT ||
        Math.abs(sp.y) >= SENTINEL_COORD_LIMIT ||
        offScreenEntityIds.has(sp.entityId)
      ) {
        sp.offScreen = true;
      }
    }
  }

  // Build final layer definitions with resolved colors & counts
  const layers: LayerDefinition[] = Array.from(doc.layers.values())
    .map((l) => ({
      ...l,
      resolvedHex: l.trueColor
        ? resolveEntityColor({ layerTrueColor: l.trueColor, layerColorIndex: l.colorIndex }).hex
        : aciToHex(l.colorIndex || 7, true),
      visible: !l.isOff && !l.isFrozen,
      entityCount: layerEntityCounter.get(l.name) ?? 0,
    }))
    .sort((a, b) => {
      if (a.name === '0') return -1;
      if (b.name === '0') return 1;
      return a.name.localeCompare(b.name);
    });

  const visibleLayerNames = new Set(layers.filter((l) => l.visible).map((l) => l.name));

  // Compute global scene extents from visible, non-invisible, in-bounds primitives
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const prim of primitives) {
    if (prim.invisible || prim.offScreen || !isFiniteBBox(prim.bbox)) continue;
    if (!isPrimitiveLayerVisible(prim, visibleLayerNames)) continue;
    if (prim.bbox.minX < minX) minX = prim.bbox.minX;
    if (prim.bbox.minY < minY) minY = prim.bbox.minY;
    if (prim.bbox.maxX > maxX) maxX = prim.bbox.maxX;
    if (prim.bbox.maxY > maxY) maxY = prim.bbox.maxY;
  }
  if (!Number.isFinite(minX)) {
    for (const prim of primitives) {
      if (prim.invisible || prim.offScreen || !isFiniteBBox(prim.bbox)) continue;
      if (prim.bbox.minX < minX) minX = prim.bbox.minX;
      if (prim.bbox.minY < minY) minY = prim.bbox.minY;
      if (prim.bbox.maxX > maxX) maxX = prim.bbox.maxX;
      if (prim.bbox.maxY > maxY) maxY = prim.bbox.maxY;
    }
  }
  if (!Number.isFinite(minX)) {
    if (documentExtents) {
      minX = documentExtents.minX;
      minY = documentExtents.minY;
      maxX = documentExtents.maxX;
      maxY = documentExtents.maxY;
    } else {
      minX = 0;
      minY = 0;
      maxX = 100;
      maxY = 100;
    }
  }

  const elementCounts: ElementCountItem[] = Array.from(elementCounter.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);

  return {
    fileName,
    fileSizeBytes,
    fileFormat: doc.fileFormat,
    acadVersion: doc.header.acadVersion,
    acadVersionLabel: getAcadVersionLabel(doc.header.acadVersion),
    insUnits: doc.header.insUnits,
    unitLabel: unitInfo.label,
    unitShort: unitInfo.short,
    pdmode,
    pdsize: doc.header.pdsize ?? 0,
    layouts: doc.layouts,
    activeLayout,
    layers,
    primitives,
    elementCounts,
    snapPoints,
    extents: { minX, minY, maxX, maxY },
    documentExtents,
    warnings: doc.warnings,
    textTransformTraces,
  };
}

export interface ScreenViewport {
  cameraX: number;
  cameraY: number;
  zoom: number;
  width: number;
  height: number;
  marginPx?: number;
}

/**
 * Layer 3: Spatial Index & Object Snap (OSNAP) Engine
 * Uses typed Float64Arrays/Uint8Arrays for fast vectorized frustum, document-extents, visibility, and OSNAP filtering.
 */
export class SpatialSnapIndex {
  private xs: Float64Array;
  private ys: Float64Array;
  private snapFlags: Uint8Array; // bit 1 = invisible, bit 2 = offScreen
  private points: SnapPoint[];
  private primitives: RenderPrimitive[];
  private primBounds: Float64Array; // [minX, minY, maxX, maxY] * N
  private primFlags: Uint8Array; // bit 1 = invisible, bit 2 = offScreen
  private primIndexById: Map<string, number>;
  private hiddenEntityIds: Set<string>;
  private paddedDocExtents?: BoundingBox;

  // 2D uniform spatial grid for fast viewport frustum culling
  private hasGrid = false;
  private gridMinX = 0;
  private gridMinY = 0;
  private gridMaxX = 0;
  private gridMaxY = 0;
  private gridCellW = 1;
  private gridCellH = 1;
  private gridCols = 0;
  private gridRows = 0;
  private gridCells: number[][] = [];
  private largePrimIndices: number[] = [];
  private visitStamp: Uint32Array;
  private stampCounter = 0;

  constructor(
    snapPoints: SnapPoint[],
    primitives: RenderPrimitive[] = [],
    documentExtents?: BoundingBox
  ) {
    this.points = snapPoints;
    this.primitives = primitives;
    this.primIndexById = new Map<string, number>();
    this.hiddenEntityIds = new Set<string>();
    this.paddedDocExtents = isFiniteBBox(documentExtents)
      ? padBoundingBox(documentExtents, 0.05)
      : undefined;

    this.primBounds = new Float64Array(primitives.length * 4);
    this.primFlags = new Uint8Array(primitives.length);
    this.visitStamp = new Uint32Array(primitives.length);

    let activeCount = 0;
    let gMinX = Infinity;
    let gMinY = Infinity;
    let gMaxX = -Infinity;
    let gMaxY = -Infinity;

    for (let i = 0; i < primitives.length; i++) {
      const p = primitives[i];
      this.primIndexById.set(p.id, i);
      const inv = Boolean(p.invisible);
      const validBBox = isFiniteBBox(p.bbox);
      const outOfExtents = Boolean(
        this.paddedDocExtents && validBBox && !boxesOverlap(p.bbox, this.paddedDocExtents)
      );
      const off = Boolean(p.offScreen) || !validBBox || outOfExtents;
      this.primFlags[i] = (inv ? 1 : 0) | (off ? 2 : 0);
      if (validBBox) {
        const base = i * 4;
        this.primBounds[base] = p.bbox.minX;
        this.primBounds[base + 1] = p.bbox.minY;
        this.primBounds[base + 2] = p.bbox.maxX;
        this.primBounds[base + 3] = p.bbox.maxY;
        if (!inv && !off) {
          activeCount++;
          if (p.bbox.minX < gMinX) gMinX = p.bbox.minX;
          if (p.bbox.minY < gMinY) gMinY = p.bbox.minY;
          if (p.bbox.maxX > gMaxX) gMaxX = p.bbox.maxX;
          if (p.bbox.maxY > gMaxY) gMaxY = p.bbox.maxY;
        }
      }
      if (inv || off) {
        this.hiddenEntityIds.add(p.id);
      }
    }

    // Build uniform spatial grid when scene has enough active entities to benefit
    if (
      activeCount > 32 &&
      Number.isFinite(gMinX) &&
      gMaxX - gMinX > 1e-9 &&
      gMaxY - gMinY > 1e-9
    ) {
      const dim = Math.min(64, Math.max(8, Math.ceil(Math.sqrt(activeCount / 4))));
      this.hasGrid = true;
      this.gridMinX = gMinX;
      this.gridMinY = gMinY;
      this.gridMaxX = gMaxX;
      this.gridMaxY = gMaxY;
      this.gridCols = dim;
      this.gridRows = dim;
      this.gridCellW = (gMaxX - gMinX) / dim;
      this.gridCellH = (gMaxY - gMinY) / dim;
      this.gridCells = Array.from({ length: dim * dim }, () => []);

      const maxSpanCells = Math.max(16, Math.floor(dim * dim * 0.25));
      for (let i = 0; i < primitives.length; i++) {
        if (this.primFlags[i] !== 0) continue;
        const base = i * 4;
        const minX = this.primBounds[base];
        const minY = this.primBounds[base + 1];
        const maxX = this.primBounds[base + 2];
        const maxY = this.primBounds[base + 3];

        const c0 = Math.max(0, Math.min(dim - 1, Math.floor((minX - gMinX) / this.gridCellW)));
        const c1 = Math.max(0, Math.min(dim - 1, Math.floor((maxX - gMinX) / this.gridCellW)));
        const r0 = Math.max(0, Math.min(dim - 1, Math.floor((minY - gMinY) / this.gridCellH)));
        const r1 = Math.max(0, Math.min(dim - 1, Math.floor((maxY - gMinY) / this.gridCellH)));

        const cellCount = (c1 - c0 + 1) * (r1 - r0 + 1);
        if (cellCount > maxSpanCells) {
          this.largePrimIndices.push(i);
        } else {
          for (let r = r0; r <= r1; r++) {
            const rowOffset = r * dim;
            for (let c = c0; c <= c1; c++) {
              this.gridCells[rowOffset + c].push(i);
            }
          }
        }
      }
    }

    this.xs = new Float64Array(snapPoints.length);
    this.ys = new Float64Array(snapPoints.length);
    this.snapFlags = new Uint8Array(snapPoints.length);
    for (let i = 0; i < snapPoints.length; i++) {
      const sp = snapPoints[i];
      this.xs[i] = sp.x;
      this.ys[i] = sp.y;
      const validCoord =
        Number.isFinite(sp.x) &&
        Number.isFinite(sp.y) &&
        Math.abs(sp.x) < SENTINEL_COORD_LIMIT &&
        Math.abs(sp.y) < SENTINEL_COORD_LIMIT;
      const outOfExtents = Boolean(
        this.paddedDocExtents && validCoord && !pointInBox(sp.x, sp.y, this.paddedDocExtents)
      );
      const inv = Boolean(sp.invisible);
      const off = Boolean(sp.offScreen) || !validCoord || outOfExtents;
      const entityIgnored = this.hiddenEntityIds.has(sp.entityId);
      if (inv || off) {
        this.hiddenEntityIds.add(sp.entityId);
      }
      this.snapFlags[i] = (inv ? 1 : 0) | (off || entityIgnored ? 2 : 0);
    }
  }

  isEntityIgnored(entityId: string): boolean {
    return this.hiddenEntityIds.has(entityId);
  }

  isPrimitiveIgnored(prim: RenderPrimitive): boolean {
    return Boolean(prim.invisible || prim.offScreen || this.hiddenEntityIds.has(prim.id));
  }

  getEntityBounds(entityId: string): BoundingBox | null {
    const idx = this.primIndexById.get(entityId);
    if (idx === undefined || this.primFlags[idx] !== 0) return null;
    const base = idx * 4;
    return {
      minX: this.primBounds[base],
      minY: this.primBounds[base + 1],
      maxX: this.primBounds[base + 2],
      maxY: this.primBounds[base + 3],
    };
  }

  isEntityInFrustum(entityId: string, frustum: BoundingBox): boolean {
    if (
      !Number.isFinite(frustum.minX) ||
      !Number.isFinite(frustum.minY) ||
      !Number.isFinite(frustum.maxX) ||
      !Number.isFinite(frustum.maxY) ||
      frustum.maxX < frustum.minX ||
      frustum.maxY < frustum.minY
    ) {
      return false;
    }
    const idx = this.primIndexById.get(entityId);
    if (idx === undefined) return !this.hiddenEntityIds.has(entityId);
    if (this.primFlags[idx] !== 0) return false;
    const base = idx * 4;
    return !(
      this.primBounds[base + 2] < frustum.minX ||
      this.primBounds[base] > frustum.maxX ||
      this.primBounds[base + 3] < frustum.minY ||
      this.primBounds[base + 1] > frustum.maxY
    );
  }

  private isValidScreenViewport(viewport: ScreenViewport): boolean {
    return (
      Number.isFinite(viewport.cameraX) &&
      Number.isFinite(viewport.cameraY) &&
      Number.isFinite(viewport.zoom) &&
      viewport.zoom > 0 &&
      Number.isFinite(viewport.width) &&
      viewport.width > 0 &&
      Number.isFinite(viewport.height) &&
      viewport.height > 0
    );
  }

  getScreenBounds(entityId: string, viewport: ScreenViewport): BoundingBox | null {
    if (!this.isValidScreenViewport(viewport)) return null;
    const idx = this.primIndexById.get(entityId);
    if (idx === undefined || this.primFlags[idx] !== 0) return null;
    const base = idx * 4;
    const halfW = viewport.width * 0.5;
    const halfH = viewport.height * 0.5;
    const z = viewport.zoom;
    return {
      minX: halfW + (this.primBounds[base] - viewport.cameraX) * z,
      maxX: halfW + (this.primBounds[base + 2] - viewport.cameraX) * z,
      minY: halfH - (this.primBounds[base + 3] - viewport.cameraY) * z,
      maxY: halfH - (this.primBounds[base + 1] - viewport.cameraY) * z,
    };
  }

  isEntityInScreenBounds(entityId: string, viewport: ScreenViewport): boolean {
    if (!this.isValidScreenViewport(viewport)) return false;
    const idx = this.primIndexById.get(entityId);
    if (idx === undefined) return !this.hiddenEntityIds.has(entityId);
    if (this.primFlags[idx] !== 0) return false;
    const base = idx * 4;
    const halfW = viewport.width * 0.5;
    const halfH = viewport.height * 0.5;
    const z = viewport.zoom;
    const margin = Math.max(0, viewport.marginPx ?? 2);

    const sMinX = halfW + (this.primBounds[base] - viewport.cameraX) * z;
    const sMaxX = halfW + (this.primBounds[base + 2] - viewport.cameraX) * z;
    if (sMaxX < -margin || sMinX > viewport.width + margin) return false;

    const sMinY = halfH - (this.primBounds[base + 3] - viewport.cameraY) * z;
    const sMaxY = halfH - (this.primBounds[base + 1] - viewport.cameraY) * z;
    return !(sMaxY < -margin || sMinY > viewport.height + margin);
  }

  queryScreenVisiblePrimitives(
    viewport: ScreenViewport,
    visibleLayers: Set<string>
  ): RenderPrimitive[] {
    if (!this.isValidScreenViewport(viewport)) return [];
    const margin = Math.max(0, viewport.marginPx ?? 2);
    const padW = margin / viewport.zoom;
    const worldHalfW = viewport.width / (2 * viewport.zoom) + padW;
    const worldHalfH = viewport.height / (2 * viewport.zoom) + padW;
    const worldFrustum: BoundingBox = {
      minX: viewport.cameraX - worldHalfW,
      minY: viewport.cameraY - worldHalfH,
      maxX: viewport.cameraX + worldHalfW,
      maxY: viewport.cameraY + worldHalfH,
    };
    const candidates = this.queryVisiblePrimitives(worldFrustum, visibleLayers);
    const halfW = viewport.width * 0.5;
    const halfH = viewport.height * 0.5;
    const z = viewport.zoom;
    const filtered: RenderPrimitive[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const prim = candidates[i];
      const idx = this.primIndexById.get(prim.id);
      if (idx === undefined || this.primFlags[idx] !== 0) continue;
      const base = idx * 4;
      const sMinX = halfW + (this.primBounds[base] - viewport.cameraX) * z;
      const sMaxX = halfW + (this.primBounds[base + 2] - viewport.cameraX) * z;
      if (sMaxX < -margin || sMinX > viewport.width + margin) continue;
      const sMinY = halfH - (this.primBounds[base + 3] - viewport.cameraY) * z;
      const sMaxY = halfH - (this.primBounds[base + 1] - viewport.cameraY) * z;
      if (sMaxY < -margin || sMinY > viewport.height + margin) continue;
      filtered.push(prim);
    }
    return filtered;
  }

  queryVisiblePrimitives(viewport: BoundingBox, visibleLayers: Set<string>): RenderPrimitive[] {
    if (
      !Number.isFinite(viewport.minX) ||
      !Number.isFinite(viewport.minY) ||
      !Number.isFinite(viewport.maxX) ||
      !Number.isFinite(viewport.maxY) ||
      viewport.maxX < viewport.minX ||
      viewport.maxY < viewport.minY
    ) {
      return [];
    }

    if (this.hasGrid) {
      if (
        viewport.maxX < this.gridMinX ||
        viewport.minX > this.gridMaxX ||
        viewport.maxY < this.gridMinY ||
        viewport.minY > this.gridMaxY
      ) {
        return [];
      }

      if (this.stampCounter === 0xffffffff) {
        this.visitStamp.fill(0);
        this.stampCounter = 0;
      }
      const stamp = ++this.stampCounter;
      const matchedIndices: number[] = [];

      const tryCandidate = (idx: number) => {
        if (this.visitStamp[idx] === stamp) return;
        this.visitStamp[idx] = stamp;
        if (this.primFlags[idx] !== 0) return;
        const base = idx * 4;
        if (
          this.primBounds[base + 2] < viewport.minX ||
          this.primBounds[base] > viewport.maxX ||
          this.primBounds[base + 3] < viewport.minY ||
          this.primBounds[base + 1] > viewport.maxY
        ) {
          return;
        }
        const prim = this.primitives[idx];
        if (prim.invisible || prim.offScreen || this.hiddenEntityIds.has(prim.id)) return;
        if (!isPrimitiveLayerVisible(prim, visibleLayers)) return;
        matchedIndices.push(idx);
      };

      for (let i = 0; i < this.largePrimIndices.length; i++) {
        tryCandidate(this.largePrimIndices[i]);
      }

      const c0 = Math.max(
        0,
        Math.min(this.gridCols - 1, Math.floor((viewport.minX - this.gridMinX) / this.gridCellW))
      );
      const c1 = Math.max(
        0,
        Math.min(this.gridCols - 1, Math.floor((viewport.maxX - this.gridMinX) / this.gridCellW))
      );
      const r0 = Math.max(
        0,
        Math.min(this.gridRows - 1, Math.floor((viewport.minY - this.gridMinY) / this.gridCellH))
      );
      const r1 = Math.max(
        0,
        Math.min(this.gridRows - 1, Math.floor((viewport.maxY - this.gridMinY) / this.gridCellH))
      );

      for (let r = r0; r <= r1; r++) {
        const rowOffset = r * this.gridCols;
        for (let c = c0; c <= c1; c++) {
          const bucket = this.gridCells[rowOffset + c];
          for (let k = 0; k < bucket.length; k++) {
            tryCandidate(bucket[k]);
          }
        }
      }

      matchedIndices.sort((a, b) => a - b);
      const out = new Array<RenderPrimitive>(matchedIndices.length);
      for (let i = 0; i < matchedIndices.length; i++) {
        out[i] = this.primitives[matchedIndices[i]];
      }
      return out;
    }

    const out: RenderPrimitive[] = [];
    for (let i = 0; i < this.primitives.length; i++) {
      if (this.primFlags[i] !== 0) continue;
      const base = i * 4;
      const minX = this.primBounds[base];
      const minY = this.primBounds[base + 1];
      const maxX = this.primBounds[base + 2];
      const maxY = this.primBounds[base + 3];
      if (
        maxX < viewport.minX ||
        minX > viewport.maxX ||
        maxY < viewport.minY ||
        minY > viewport.maxY
      ) {
        continue;
      }
      const prim = this.primitives[i];
      if (prim.invisible || prim.offScreen || this.hiddenEntityIds.has(prim.id)) continue;
      if (!isPrimitiveLayerVisible(prim, visibleLayers)) continue;
      out.push(prim);
    }
    return out;
  }

  findSnapPoint(
    worldX: number,
    worldY: number,
    zoomPixelsPerUnit: number,
    visibleLayers: Set<string>,
    enabledTypes: Set<SnapType>,
    pixelRadius = 14
  ): SnapPoint | null {
    if (this.points.length === 0 || enabledTypes.size === 0 || zoomPixelsPerUnit <= 0) {
      return null;
    }
    const worldRadius = pixelRadius / zoomPixelsPerUnit;
    const minX = worldX - worldRadius;
    const maxX = worldX + worldRadius;
    const minY = worldY - worldRadius;
    const maxY = worldY + worldRadius;
    const maxDistSq = worldRadius * worldRadius;

    // Priority weighting: END slightly preferred over MID/CEN/QUAD on exact ties
    const priority: Record<SnapType, number> = { END: 0, CEN: 1, MID: 2, QUAD: 3 };

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < this.points.length; i++) {
      if (this.snapFlags[i] !== 0) continue;
      const px = this.xs[i];
      if (px < minX || px > maxX) continue;
      const py = this.ys[i];
      if (py < minY || py > maxY) continue;

      const sp = this.points[i];
      if (sp.invisible || sp.offScreen || this.hiddenEntityIds.has(sp.entityId)) continue;
      if (!isSnapPointLayerVisible(sp, visibleLayers) || !enabledTypes.has(sp.type)) continue;

      const dx = px - worldX;
      const dy = py - worldY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= maxDistSq) {
        const score = distSq + priority[sp.type] * (maxDistSq * 0.02);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }

    return bestIdx >= 0 ? this.points[bestIdx] : null;
  }
}

export function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function polygonSignedArea(poly: Point2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return sum * 0.5;
}

export function pointInPolygon(
  pt: Point2D,
  poly: Point2D[],
  includeBoundary = true,
  polyBbox?: BoundingBox
): boolean {
  if (poly.length < 3) return false;
  if (polyBbox) {
    const pad = includeBoundary ? 1e-8 : 0;
    if (
      pt.x < polyBbox.minX - pad ||
      pt.x > polyBbox.maxX + pad ||
      pt.y < polyBbox.minY - pad ||
      pt.y > polyBbox.maxY + pad
    ) {
      return false;
    }
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    if (pointToSegmentDist(pt, a, b) <= 1e-9) {
      return includeBoundary;
    }
    const ay = a.y;
    const by = b.y;
    if ((ay > pt.y) !== (by > pt.y)) {
      const denom = by - ay;
      if (Math.abs(denom) > 1e-15) {
        const xIntersect = ((b.x - a.x) * (pt.y - ay)) / denom + a.x;
        if (pt.x < xIntersect) {
          inside = !inside;
        }
      }
    }
  }
  return inside;
}

export function getPolygonInteriorPoint(poly: Point2D[]): Point2D {
  if (poly.length === 0) return { x: 0, y: 0 };
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x;
    cy += p.y;
  }
  const centroid = { x: cx / poly.length, y: cy / poly.length };
  if (pointInPolygon(centroid, poly, false)) {
    return centroid;
  }

  // Horizontal scanline bisect guaranteed to avoid vertex degeneracies
  const ys = Array.from(new Set(poly.map((p) => p.y))).sort((a, b) => a - b);
  if (ys.length >= 2) {
    const midTarget = (ys[0] + ys[ys.length - 1]) / 2;
    let bestY = (ys[0] + ys[1]) / 2;
    let bestScore = Infinity;
    for (let k = 0; k < ys.length - 1; k++) {
      const span = ys[k + 1] - ys[k];
      if (span <= 1e-9) continue;
      const yMid = (ys[k] + ys[k + 1]) / 2;
      const score = Math.abs(yMid - midTarget) - span * 0.05;
      if (score < bestScore) {
        bestScore = score;
        bestY = yMid;
      }
    }

    const xs: number[] = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j];
      const b = poly[i];
      if ((a.y > bestY) !== (b.y > bestY)) {
        const denom = b.y - a.y;
        if (Math.abs(denom) > 1e-15) {
          xs.push(((b.x - a.x) * (bestY - a.y)) / denom + a.x);
        }
      }
    }
    xs.sort((a, b) => a - b);
    if (xs.length >= 2) {
      const candidate = { x: (xs[0] + xs[1]) / 2, y: bestY };
      if (pointInPolygon(candidate, poly, false)) {
        return candidate;
      }
    }
  }

  return centroid;
}

function segmentsProperlyIntersect(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): boolean {
  const minAx = Math.min(a1.x, a2.x);
  const maxAx = Math.max(a1.x, a2.x);
  const minAy = Math.min(a1.y, a2.y);
  const maxAy = Math.max(a1.y, a2.y);
  const minBx = Math.min(b1.x, b2.x);
  const maxBx = Math.max(b1.x, b2.x);
  const minBy = Math.min(b1.y, b2.y);
  const maxBy = Math.max(b1.y, b2.y);
  if (
    maxAx < minBx - 1e-9 ||
    minAx > maxBx + 1e-9 ||
    maxAy < minBy - 1e-9 ||
    minAy > maxBy + 1e-9
  ) {
    return false;
  }

  const dxA = a2.x - a1.x;
  const dyA = a2.y - a1.y;
  const dxB = b2.x - b1.x;
  const dyB = b2.y - b1.y;
  const denom = dxA * dyB - dyA * dxB;
  const scale = Math.hypot(dxA, dyA) * Math.hypot(dxB, dyB);
  if (scale <= 1e-18 || Math.abs(denom) <= 1e-12 * scale) {
    return false;
  }
  const qx = b1.x - a1.x;
  const qy = b1.y - a1.y;
  const t = (qx * dyB - qy * dxB) / denom;
  const u = (qx * dyA - qy * dxA) / denom;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

function loopsProperlyIntersect(
  loopA: Point2D[],
  loopB: Point2D[],
  bboxA?: BoundingBox,
  bboxB?: BoundingBox
): boolean {
  const bA = bboxA ?? bboxFromPoints(loopA);
  const bB = bboxB ?? bboxFromPoints(loopB);
  if (
    bA.maxX < bB.minX - 1e-7 ||
    bA.minX > bB.maxX + 1e-7 ||
    bA.maxY < bB.minY - 1e-7 ||
    bA.minY > bB.maxY + 1e-7
  ) {
    return false;
  }
  for (let i = 0, ia = loopA.length - 1; i < loopA.length; ia = i++) {
    const a1 = loopA[ia];
    const a2 = loopA[i];
    for (let j = 0, jb = loopB.length - 1; j < loopB.length; jb = j++) {
      if (segmentsProperlyIntersect(a1, a2, loopB[jb], loopB[j])) {
        return true;
      }
    }
  }
  return false;
}

function isPolygonConvex(poly: Point2D[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const c = poly[(i + 2) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) <= 1e-10) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return sign !== 0;
}

function clipPolygonToConvexBoundary(subject: Point2D[], clipPoly: Point2D[]): Point2D[] {
  if (subject.length < 3 || clipPoly.length < 3) return [];
  const ccwClip = polygonSignedArea(clipPoly) >= 0 ? clipPoly : [...clipPoly].reverse();
  let output = [...subject];

  for (let i = 0, j = ccwClip.length - 1; i < ccwClip.length; j = i++) {
    if (output.length < 3) return [];
    const clipA = ccwClip[j];
    const clipB = ccwClip[i];
    const edgeX = clipB.x - clipA.x;
    const edgeY = clipB.y - clipA.y;
    const edgeLen = Math.hypot(edgeX, edgeY);
    if (edgeLen <= 1e-12) continue;

    const isInside = (p: Point2D) =>
      edgeX * (p.y - clipA.y) - edgeY * (p.x - clipA.x) >= -1e-7 * edgeLen;

    const intersectEdge = (s: Point2D, e: Point2D): Point2D => {
      const c1 = edgeX * (s.y - clipA.y) - edgeY * (s.x - clipA.x);
      const c2 = edgeX * (e.y - clipA.y) - edgeY * (e.x - clipA.x);
      const denom = c1 - c2;
      if (Math.abs(denom) <= 1e-14) return e;
      const t = Math.max(0, Math.min(1, c1 / denom));
      return { x: s.x + t * (e.x - s.x), y: s.y + t * (e.y - s.y) };
    };

    const next: Point2D[] = [];
    let s = output[output.length - 1];
    let sIn = isInside(s);
    for (const e of output) {
      const eIn = isInside(e);
      if (eIn) {
        if (!sIn) next.push(intersectEdge(s, e));
        next.push(e);
      } else if (sIn) {
        next.push(intersectEdge(s, e));
      }
      s = e;
      sIn = eIn;
    }
    output = next;
  }

  return sanitizeClosedLoopPoints(output);
}

function clipLoopSegmentsToBoundary(candidate: Point2D[], outer: Point2D[]): Point2D[] {
  if (candidate.length < 3 || outer.length < 3) return [];
  if (isPolygonContainedIn(candidate, outer)) return candidate;

  if (isPolygonConvex(outer)) {
    return clipPolygonToConvexBoundary(candidate, outer);
  }

  // Concave outer boundary: run segment intersection tests to discard any segments outside outer
  const retainedSegments: Array<[Point2D, Point2D]> = [];
  let hadOutsidePortion = false;
  for (let i = 0, j = candidate.length - 1; i < candidate.length; j = i++) {
    const segStart = candidate[j];
    const segEnd = candidate[i];
    const segLen = Math.hypot(segEnd.x - segStart.x, segEnd.y - segStart.y);
    if (segLen <= 1e-9) continue;
    const clipped = clipSegmentToLoops(segStart, segEnd, [outer], 2);
    if (clipped.length === 0) {
      if (!pointInPolygon(segStart, outer, true) || !pointInPolygon(segEnd, outer, true)) {
        hadOutsidePortion = true;
      }
      continue;
    }
    for (const seg of clipped) {
      retainedSegments.push(seg);
    }
    const coveredLen = clipped.reduce(
      (acc, [a, b]) => acc + Math.hypot(b.x - a.x, b.y - a.y),
      0
    );
    if (coveredLen < segLen - 1e-5) {
      hadOutsidePortion = true;
    }
  }

  if (retainedSegments.length < 3 || hadOutsidePortion) {
    // Discard incomplete crossing loops so unclipped boundary segments cannot overflow outside outer
    return [];
  }
  return candidate;
}

export function isPolygonContainedIn(
  inner: Point2D[],
  outer: Point2D[],
  innerBbox?: BoundingBox,
  outerBbox?: BoundingBox
): boolean {
  const areaInner = Math.abs(polygonSignedArea(inner));
  const areaOuter = Math.abs(polygonSignedArea(outer));
  if (areaInner <= 1e-10 || areaOuter <= 1e-10 || areaInner >= areaOuter - 1e-8) {
    return false;
  }

  const bIn = innerBbox ?? bboxFromPoints(inner);
  const bOut = outerBbox ?? bboxFromPoints(outer);
  if (
    bIn.minX < bOut.minX - 1e-5 ||
    bIn.maxX > bOut.maxX + 1e-5 ||
    bIn.minY < bOut.minY - 1e-5 ||
    bIn.maxY > bOut.maxY + 1e-5
  ) {
    return false;
  }

  const interior = getPolygonInteriorPoint(inner);
  if (!pointInPolygon(interior, outer, false)) {
    return false;
  }

  // Ensure every vertex and edge midpoint of inner lies inside or on outer, with zero proper edge crossings
  for (let i = 0, j = inner.length - 1; i < inner.length; j = i++) {
    const p = inner[i];
    if (!pointInPolygon(p, outer, true)) {
      return false;
    }
    const mid: Point2D = {
      x: (inner[j].x + p.x) * 0.5,
      y: (inner[j].y + p.y) * 0.5,
    };
    if (!pointInPolygon(mid, outer, true)) {
      return false;
    }
  }

  if (loopsProperlyIntersect(inner, outer, bIn, bOut)) {
    return false;
  }

  return true;
}

function resolveHatchLoopsByContainment(
  rawEntries: Array<{ pts: Point2D[]; pathFlags: number }>,
  hatchStyle: number
): Point2D[][] {
  if (rawEntries.length === 0) return [];

  const bboxes = rawEntries.map((e) => bboxFromPoints(e.pts));
  const areas = rawEntries.map((e) => Math.abs(polygonSignedArea(e.pts)));
  const interiors = rawEntries.map((e) => getPolygonInteriorPoint(e.pts));

  // Remove coincident duplicate loops (which would cancel each other out under evenodd clipping)
  const uniqueIndices: number[] = [];
  for (let i = 0; i < rawEntries.length; i++) {
    let isDuplicate = false;
    for (const k of uniqueIndices) {
      const bi = bboxes[i];
      const bk = bboxes[k];
      const maxSpan = Math.max(1, bk.maxX - bk.minX, bk.maxY - bk.minY);
      const tol = maxSpan * 1e-4;
      const sameBox =
        Math.abs(bi.minX - bk.minX) <= tol &&
        Math.abs(bi.maxX - bk.maxX) <= tol &&
        Math.abs(bi.minY - bk.minY) <= tol &&
        Math.abs(bi.maxY - bk.maxY) <= tol;
      const areaRatio = areas[i] / Math.max(areas[k], 1e-12);
      if (sameBox && areaRatio >= 0.995 && areaRatio <= 1.005) {
        if (pointInPolygon(interiors[i], rawEntries[k].pts, true)) {
          isDuplicate = true;
          break;
        }
      }
    }
    if (!isDuplicate) {
      uniqueIndices.push(i);
    }
  }

  let deduped = uniqueIndices.map((idx) => ({
    pts: rawEntries[idx].pts,
    pathFlags: rawEntries[idx].pathFlags,
    bbox: bboxes[idx],
    area: areas[idx],
  }));

  if (deduped.length <= 1) {
    return deduped.map((d) => d.pts);
  }

  // Enforce strict outer bounding loop containment & intersection clipping when external loops exist
  // DXF group 92 bits: bit 1 = External, bit 16 = Outermost
  const isExternalFlag = (flags: number) => (flags & 1) !== 0 || (flags & 16) !== 0;
  const externalEntries = deduped.filter((d) => isExternalFlag(d.pathFlags));
  const boundingEntries =
    externalEntries.length > 0
      ? externalEntries
      : deduped.filter((item, i) => {
          for (let j = 0; j < deduped.length; j++) {
            if (i === j || deduped[j].area <= item.area) continue;
            if (
              isPolygonContainedIn(item.pts, deduped[j].pts, item.bbox, deduped[j].bbox) ||
              loopsProperlyIntersect(item.pts, deduped[j].pts, item.bbox, deduped[j].bbox)
            ) {
              return false;
            }
          }
          return true;
        });

  const enforced: typeof deduped = [];
  for (const item of deduped) {
    if (boundingEntries.includes(item)) {
      enforced.push(item);
      continue;
    }

    // Find enclosing bounding loop or clip crossing segments against overlapping bounding loop
    let containedInOuter = false;
    let clippedReplacement: Point2D[] | null = null;
    for (const outer of boundingEntries) {
      if (isPolygonContainedIn(item.pts, outer.pts, item.bbox, outer.bbox)) {
        containedInOuter = true;
        break;
      }
      if (
        !clippedReplacement &&
        boxesOverlap(item.bbox, outer.bbox) &&
        (pointInPolygon(getPolygonInteriorPoint(item.pts), outer.pts, true) ||
          loopsProperlyIntersect(item.pts, outer.pts, item.bbox, outer.bbox))
      ) {
        const clipped = clipLoopSegmentsToBoundary(item.pts, outer.pts);
        if (clipped.length >= 3) {
          clippedReplacement = clipped;
        }
      }
    }

    if (containedInOuter) {
      enforced.push(item);
    } else if (clippedReplacement) {
      enforced.push({
        pts: clippedReplacement,
        pathFlags: item.pathFlags,
        bbox: bboxFromPoints(clippedReplacement),
        area: Math.abs(polygonSignedArea(clippedReplacement)),
      });
    } else if (externalEntries.length === 0) {
      // No explicit external flag: allow disjoint top-level loops only if they do not cross outer loops
      const crossesAny = boundingEntries.some((outer) =>
        loopsProperlyIntersect(item.pts, outer.pts, item.bbox, outer.bbox)
      );
      if (!crossesAny) {
        enforced.push(item);
      }
    }
  }

  deduped = enforced;
  if (deduped.length <= 1 || hatchStyle === 0) {
    return deduped.map((d) => d.pts);
  }

  // Compute strict containment depth for each validated loop
  const depths = deduped.map((item, i) => {
    let depth = 0;
    for (let j = 0; j < deduped.length; j++) {
      if (i === j || deduped[j].area <= item.area) continue;
      if (isPolygonContainedIn(item.pts, deduped[j].pts, item.bbox, deduped[j].bbox)) {
        depth++;
      }
    }
    return depth;
  });

  // hatchStyle: 0 = Normal (evenodd), 1 = Outer (outer + direct islands only), 2 = Ignore (outer only)
  const filtered = deduped.filter((_, i) =>
    hatchStyle === 2 ? depths[i] === 0 : hatchStyle === 1 ? depths[i] <= 1 : true
  );
  if (filtered.length > 0) {
    return filtered.map((d) => d.pts);
  }
  return deduped.map((d) => d.pts);
}

export function isPointInHatchLoops(
  pt: Point2D,
  loops: Point2D[][],
  hatchStyle = 0,
  loopBboxes?: BoundingBox[]
): boolean {
  let count = 0;
  for (let i = 0; i < loops.length; i++) {
    const loop = loops[i];
    if (loop.length >= 3 && pointInPolygon(pt, loop, false, loopBboxes?.[i])) {
      count++;
    }
  }
  if (hatchStyle === 2) return count > 0;
  if (hatchStyle === 1) return count === 1;
  return (count & 1) === 1;
}

export function clipLineToBoundingBox(
  ox: number,
  oy: number,
  dirX: number,
  dirY: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): [number, number] | null {
  let tMin = -Infinity;
  let tMax = Infinity;

  if (Math.abs(dirX) < 1e-12) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const invX = 1 / dirX;
    const t1 = (minX - ox) * invX;
    const t2 = (maxX - ox) * invX;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }

  if (Math.abs(dirY) < 1e-12) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const invY = 1 / dirY;
    const t1 = (minY - oy) * invY;
    const t2 = (maxY - oy) * invY;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }

  if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax <= tMin + 1e-9) {
    return null;
  }
  return [tMin, tMax];
}

export function clipSegmentToLoops(
  p1: Point2D,
  p2: Point2D,
  loops: Point2D[][],
  hatchStyle = 0,
  precomputedLoopBboxes?: BoundingBox[]
): Array<[Point2D, Point2D]> {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const segLen = Math.hypot(dx, dy);
  if (segLen < 1e-9 || loops.length === 0) return [];

  const loopBboxes = precomputedLoopBboxes ?? loops.map((l) => bboxFromPoints(l));
  const segMinX = Math.min(p1.x, p2.x);
  const segMaxX = Math.max(p1.x, p2.x);
  const segMinY = Math.min(p1.y, p2.y);
  const segMaxY = Math.max(p1.y, p2.y);
  const invSegLenSq = 1 / (segLen * segLen);
  const ux = dx / segLen;
  const uy = dy / segLen;

  const tValues: number[] = [0, 1];
  for (let li = 0; li < loops.length; li++) {
    const loop = loops[li];
    const n = loop.length;
    if (n < 3) continue;
    const lb = loopBboxes[li];
    if (
      !isFiniteBBox(lb) ||
      segMaxX < lb.minX - 1e-7 ||
      segMinX > lb.maxX + 1e-7 ||
      segMaxY < lb.minY - 1e-7 ||
      segMinY > lb.maxY + 1e-7
    ) {
      continue;
    }

    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = loop[j];
      const b = loop[i];
      const minEx = a.x < b.x ? a.x : b.x;
      const maxEx = a.x > b.x ? a.x : b.x;
      if (maxEx < segMinX - 1e-7 || minEx > segMaxX + 1e-7) continue;
      const minEy = a.y < b.y ? a.y : b.y;
      const maxEy = a.y > b.y ? a.y : b.y;
      if (maxEy < segMinY - 1e-7 || minEy > segMaxY + 1e-7) continue;

      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const edgeLen = Math.hypot(ex, ey);
      if (edgeLen <= 1e-12) continue;

      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) <= 1e-12 * segLen * edgeLen) {
        // Collinear/grazing edge: project endpoints onto segment so transitions along boundary edges split cleanly
        const perpDist = Math.abs((a.x - p1.x) * uy - (a.y - p1.y) * ux);
        if (perpDist <= 1e-7) {
          const ta = ((a.x - p1.x) * dx + (a.y - p1.y) * dy) * invSegLenSq;
          const tb = ((b.x - p1.x) * dx + (b.y - p1.y) * dy) * invSegLenSq;
          if (ta > 1e-8 && ta < 1 - 1e-8) tValues.push(ta);
          if (tb > 1e-8 && tb < 1 - 1e-8) tValues.push(tb);
        }
        continue;
      }

      const qx = a.x - p1.x;
      const qy = a.y - p1.y;
      const t = (qx * ey - qy * ex) / denom;
      const u = (qx * dy - qy * dx) / denom;
      if (t > 1e-8 && t < 1 - 1e-8 && u >= -1e-7 && u <= 1 + 1e-7) {
        tValues.push(t);
      }
    }
  }

  tValues.sort((a, b) => a - b);
  const uniqueT: number[] = [tValues[0]];
  for (let i = 1; i < tValues.length; i++) {
    if (tValues[i] - uniqueT[uniqueT.length - 1] > 1e-7) {
      uniqueT.push(tValues[i]);
    }
  }

  const segments: Array<[Point2D, Point2D]> = [];
  for (let i = 0; i < uniqueT.length - 1; i++) {
    const tA = uniqueT[i];
    const tB = uniqueT[i + 1];
    if (tB - tA <= 1e-7) continue;
    const tMid = (tA + tB) * 0.5;
    const mid: Point2D = { x: p1.x + dx * tMid, y: p1.y + dy * tMid };
    if (isPointInHatchLoops(mid, loops, hatchStyle, loopBboxes)) {
      const startPt: Point2D = { x: p1.x + dx * tA, y: p1.y + dy * tA };
      const endPt: Point2D = { x: p1.x + dx * tB, y: p1.y + dy * tB };
      const prev = segments[segments.length - 1];
      if (prev && Math.hypot(prev[1].x - startPt.x, prev[1].y - startPt.y) <= 1e-6) {
        prev[1] = endPt;
      } else {
        segments.push([startPt, endPt]);
      }
    }
  }
  return segments;
}

export interface ClippableHatchPrimitive {
  solid: boolean;
  loops: Point2D[][];
  bbox: BoundingBox;
  hatchStyle: number;
  patternName: string;
  patternScale: number;
  patternAngleDeg: number;
  patternLines: HatchPatternLine[];
  clipLoops?: Point2D[][];
}

export function generateClippedHatchPatternSegments(
  prim: ClippableHatchPrimitive,
  visBounds: BoundingBox,
  zoom: number,
  minSpacingPx: number,
  precomputedLoopBboxes?: BoundingBox[]
): Array<[Point2D, Point2D]> {
  if (prim.solid || prim.loops.length === 0 || !isFiniteBBox(prim.bbox) || zoom <= 0) {
    return [];
  }

  const visMinWX = Math.max(visBounds.minX, prim.bbox.minX);
  const visMaxWX = Math.min(visBounds.maxX, prim.bbox.maxX);
  const visMinWY = Math.max(visBounds.minY, prim.bbox.minY);
  const visMaxWY = Math.min(visBounds.maxY, prim.bbox.maxY);
  if (visMaxWX <= visMinWX || visMaxWY <= visMinWY) {
    return [];
  }

  interface WorldPatternSpec {
    angleDeg: number;
    baseX: number;
    baseY: number;
    offX: number;
    offY: number;
    perpStep: number;
    dashes: number[];
  }

  const buildFallbackSpec = (angleDeg: number, stepW: number): WorldPatternSpec => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      angleDeg,
      baseX: 0,
      baseY: 0,
      offX: -Math.sin(rad) * stepW,
      offY: Math.cos(rad) * stepW,
      perpStep: stepW,
      dashes: [],
    };
  };

  const pName = prim.patternName.toUpperCase();
  const lineSpecs: WorldPatternSpec[] = [];
  if (prim.patternLines.length > 0) {
    for (const pl of prim.patternLines) {
      const rad = (pl.angleDeg * Math.PI) / 180;
      const dirX = Math.cos(rad);
      const dirY = Math.sin(rad);
      const nrmX = -dirY;
      const nrmY = dirX;
      const offMag = Math.hypot(pl.offsetX, pl.offsetY);
      const signedPerp = pl.offsetX * nrmX + pl.offsetY * nrmY;
      let perpStep = Math.abs(signedPerp);
      let offX = pl.offsetX;
      let offY = pl.offsetY;

      if (perpStep <= 1e-7 * Math.max(1, offMag)) {
        perpStep = offMag > 1e-6 ? offMag : Math.max(1e-3, prim.patternScale);
        offX = nrmX * perpStep;
        offY = nrmY * perpStep;
      } else if (signedPerp < 0) {
        offX = -offX;
        offY = -offY;
      }

      lineSpecs.push({
        angleDeg: pl.angleDeg,
        baseX: pl.baseX,
        baseY: pl.baseY,
        offX,
        offY,
        perpStep,
        dashes: pl.dashes,
      });
    }
  } else {
    const bboxDiag = Math.hypot(prim.bbox.maxX - prim.bbox.minX, prim.bbox.maxY - prim.bbox.minY);
    const fallbackStep = Math.max(
      1e-3,
      Math.min(bboxDiag * 0.25, Math.max(prim.patternScale * 6, bboxDiag / 48))
    );
    lineSpecs.push(buildFallbackSpec(45 + prim.patternAngleDeg, fallbackStep));
    if (pName.includes('ANSI37') || pName.includes('NET') || pName.includes('CROSS')) {
      lineSpecs.push(buildFallbackSpec(135 + prim.patternAngleDeg, fallbackStep));
    }
  }

  const loopBboxes = precomputedLoopBboxes ?? prim.loops.map((l) => bboxFromPoints(l));
  const clipBboxes = prim.clipLoops?.map((c) => bboxFromPoints(c));
  const visCorners = [
    { x: visMinWX, y: visMinWY },
    { x: visMaxWX, y: visMinWY },
    { x: visMaxWX, y: visMaxWY },
    { x: visMinWX, y: visMaxWY },
  ];

  const out: Array<[Point2D, Point2D]> = [];
  const pushClipped = (wp1: Point2D, wp2: Point2D) => {
    const clipped = clipSegmentToLoops(wp1, wp2, prim.loops, prim.hatchStyle, loopBboxes);
    if (!prim.clipLoops || !clipBboxes || prim.clipLoops.length === 0) {
      for (let ci = 0; ci < clipped.length; ci++) {
        out.push(clipped[ci]);
      }
      return;
    }
    for (let ci = 0; ci < clipped.length; ci++) {
      const xClipped = clipSegmentAcrossClips(
        clipped[ci][0],
        clipped[ci][1],
        prim.clipLoops,
        clipBboxes
      );
      for (let xi = 0; xi < xClipped.length; xi++) {
        out.push(xClipped[xi]);
      }
    }
  };

  for (const spec of lineSpecs) {
    const rad = (spec.angleDeg * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const nrmX = -dirY;
    const nrmY = dirX;

    const pxPerStep = spec.perpStep * zoom;
    let stride = 1;
    if (pxPerStep > 0 && pxPerStep < minSpacingPx) {
      stride = Math.pow(2, Math.ceil(Math.log2(minSpacingPx / pxPerStep)));
    }
    let effectiveStep = spec.perpStep * stride;
    if (!Number.isFinite(effectiveStep) || effectiveStep <= 1e-12) continue;

    const baseProj = spec.baseX * nrmX + spec.baseY * nrmY;
    let minN = Infinity;
    let maxN = -Infinity;
    for (let ci = 0; ci < 4; ci++) {
      const pn = visCorners[ci].x * nrmX + visCorners[ci].y * nrmY;
      if (pn < minN) minN = pn;
      if (pn > maxN) maxN = pn;
    }

    let rowStart = Math.floor((minN - baseProj) / effectiveStep) * stride;
    let rowEnd = Math.ceil((maxN - baseProj) / effectiveStep) * stride;
    const estRows = Math.ceil((rowEnd - rowStart) / stride) + 1;
    if (estRows > 512) {
      const mult = Math.pow(2, Math.ceil(Math.log2(estRows / 512)));
      stride *= mult;
      effectiveStep = spec.perpStep * stride;
      rowStart = Math.floor((minN - baseProj) / effectiveStep) * stride;
      rowEnd = Math.ceil((maxN - baseProj) / effectiveStep) * stride;
    }

    const cycleLen = spec.dashes.reduce((acc, d) => acc + Math.abs(d), 0);
    const useDashes =
      spec.dashes.length > 0 &&
      cycleLen > 1e-7 &&
      cycleLen * zoom >= 4.0;

    for (let row = rowStart; row <= rowEnd; row += stride) {
      const ax = spec.baseX + row * spec.offX;
      const ay = spec.baseY + row * spec.offY;
      const tSpan = clipLineToBoundingBox(
        ax,
        ay,
        dirX,
        dirY,
        visMinWX,
        visMinWY,
        visMaxWX,
        visMaxWY
      );
      if (!tSpan) continue;
      const [tMin, tMax] = tSpan;

      if (!useDashes) {
        pushClipped(
          { x: ax + dirX * tMin, y: ay + dirY * tMin },
          { x: ax + dirX * tMax, y: ay + dirY * tMax }
        );
      } else {
        const kStart = Math.floor(tMin / cycleLen);
        const kEnd = Math.ceil(tMax / cycleLen);
        if ((kEnd - kStart + 1) * spec.dashes.length > 140) {
          pushClipped(
            { x: ax + dirX * tMin, y: ay + dirY * tMin },
            { x: ax + dirX * tMax, y: ay + dirY * tMax }
          );
        } else {
          for (let k = kStart; k <= kEnd; k++) {
            let curT = k * cycleLen;
            for (let di = 0; di < spec.dashes.length; di++) {
              const dVal = spec.dashes[di];
              if (dVal > 0) {
                const segA = Math.max(tMin, curT);
                const segB = Math.min(tMax, curT + dVal);
                if (segB > segA + 1e-9) {
                  pushClipped(
                    { x: ax + dirX * segA, y: ay + dirY * segA },
                    { x: ax + dirX * segB, y: ay + dirY * segB }
                  );
                }
                curT += dVal;
              } else if (dVal === 0) {
                if (curT >= tMin && curT <= tMax) {
                  const dotHalf = Math.max(0.5 / zoom, cycleLen * 0.01);
                  pushClipped(
                    { x: ax + dirX * (curT - dotHalf), y: ay + dirY * (curT - dotHalf) },
                    { x: ax + dirX * (curT + dotHalf), y: ay + dirY * (curT + dotHalf) }
                  );
                }
              } else {
                curT += -dVal;
              }
            }
          }
        }
      }
    }
  }

  return out;
}

export function hitTestPrimitives(
  primitives: RenderPrimitive[],
  worldX: number,
  worldY: number,
  zoomPixelsPerUnit: number,
  visibleLayers: Set<string>,
  pixelTolerance = 8,
  documentExtents?: BoundingBox
): RenderPrimitive | null {
  const tol = pixelTolerance / Math.max(zoomPixelsPerUnit, 1e-6);
  const pt = { x: worldX, y: worldY };
  const paddedExtents = isFiniteBBox(documentExtents)
    ? padBoundingBox(documentExtents, 0.05)
    : undefined;
  let best: RenderPrimitive | null = null;
  let bestDist = tol;

  // Iterate reverse so top-rendered entities win
  for (let i = primitives.length - 1; i >= 0; i--) {
    const prim = primitives[i];
    if (prim.invisible || prim.offScreen || !isPrimitiveLayerVisible(prim, visibleLayers)) continue;
    const b = prim.bbox;
    if (!isFiniteBBox(b)) continue;
    if (paddedExtents && !boxesOverlap(b, paddedExtents)) continue;
    if (
      worldX < b.minX - tol ||
      worldX > b.maxX + tol ||
      worldY < b.minY - tol ||
      worldY > b.maxY + tol
    ) {
      continue;
    }

    let dist = Infinity;
    if (prim.kind === 'polyline') {
      for (let j = 0; j < prim.points.length - 1; j++) {
        const d = pointToSegmentDist(pt, prim.points[j], prim.points[j + 1]);
        if (d < dist) dist = d;
      }
      if (prim.closed && prim.points.length > 2) {
        const dClose = pointToSegmentDist(
          pt,
          prim.points[prim.points.length - 1],
          prim.points[0]
        );
        if (dClose < dist) dist = dClose;
      }
    } else if (prim.kind === 'circle') {
      dist = Math.abs(Math.hypot(worldX - prim.cx, worldY - prim.cy) - prim.radius);
    } else if (prim.kind === 'arc') {
      const dCenter = Math.hypot(worldX - prim.cx, worldY - prim.cy);
      const radialDist = Math.abs(dCenter - prim.radius);
      if (radialDist <= tol) {
        let ang = (Math.atan2(worldY - prim.cy, worldX - prim.cx) * 180) / Math.PI;
        let s = ((prim.startAngleDeg % 360) + 360) % 360;
        let e = ((prim.endAngleDeg % 360) + 360) % 360;
        ang = ((ang % 360) + 360) % 360;
        const inSweep = s <= e ? ang >= s && ang <= e : ang >= s || ang <= e;
        if (inSweep) dist = radialDist;
      }
    } else if (prim.kind === 'ellipse') {
      for (let j = 0; j < prim.points.length - 1; j++) {
        const d = pointToSegmentDist(pt, prim.points[j], prim.points[j + 1]);
        if (d < dist) dist = d;
      }
    } else if (prim.kind === 'text') {
      if (prim.hitPolygon.length >= 3 && pointInPolygon(pt, prim.hitPolygon)) {
        dist = tol * 0.25;
      }
    } else if (prim.kind === 'hatch') {
      for (const loop of prim.loops) {
        for (let j = 0; j < loop.length; j++) {
          const d = pointToSegmentDist(pt, loop[j], loop[(j + 1) % loop.length]);
          if (d < dist) dist = d;
        }
      }
      if (dist > tol * 0.65 && isPointInHatchLoops(pt, prim.loops, prim.hatchStyle)) {
        dist = tol * 0.65; // Prefer exact line/outline hits over interior hatch fill
      }
    } else if (prim.kind === 'point') {
      dist = Math.hypot(worldX - prim.x, worldY - prim.y);
    }

    if (dist < bestDist) {
      bestDist = dist;
      best = prim;
    }
  }

  return best;
}
