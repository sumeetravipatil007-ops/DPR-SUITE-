import { CadEntity, CadPoint } from '../types/cad';

export function distanceBetween(p1: CadPoint, p2: CadPoint): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function polylineLength(points: CadPoint[], isClosed = false): number {
  if (!points || points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += distanceBetween(points[i], points[i + 1]);
  }
  if (isClosed && points.length > 2) {
    total += distanceBetween(points[points.length - 1], points[0]);
  }
  return total;
}

/**
 * Calculates area of a closed 2D polygon using the Shoelace formula (Gauss's area formula)
 */
export function polygonArea(points: CadPoint[]): number {
  if (!points || points.length < 3) return 0;
  let area = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area) / 2;
}

/**
 * Calculates 2D centroid of a polygon
 */
export function polygonCentroid(points: CadPoint[]): CadPoint {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  if (points.length === 2) {
    return { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
  }

  let signedArea = 0;
  let cx = 0;
  let cy = 0;
  const n = points.length;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = points[i].x * points[j].y - points[j].x * points[i].y;
    signedArea += a;
    cx += (points[i].x + points[j].x) * a;
    cy += (points[i].y + points[j].y) * a;
  }

  signedArea *= 0.5;
  if (Math.abs(signedArea) < 1e-7) {
    // Fallback to average
    let sumX = 0;
    let sumY = 0;
    for (const p of points) {
      sumX += p.x;
      sumY += p.y;
    }
    return { x: sumX / n, y: sumY / n };
  }

  cx = cx / (6 * signedArea);
  cy = cy / (6 * signedArea);
  return { x: cx, y: cy };
}

export function arcLength(radius: number, startAngle: number, endAngle: number): number {
  let angleDiff = endAngle - startAngle;
  if (angleDiff < 0) {
    angleDiff += 2 * Math.PI;
  }
  return radius * angleDiff;
}

export function circleArea(radius: number): number {
  return Math.PI * radius * radius;
}

/**
 * Interpolates a polyline segment with a DXF bulge (group code 42) into smooth arc points
 * Bulge = tan(includedAngle / 4)
 */
export function interpolateBulge(p1: CadPoint, p2: CadPoint, bulge: number, numSegments = 8): CadPoint[] {
  if (Math.abs(bulge) < 1e-6) {
    return [p1, p2];
  }

  const chord = distanceBetween(p1, p2);
  if (chord < 1e-6) return [p1];

  const theta = 4 * Math.atan(bulge);
  const radius = chord / (2 * Math.sin(Math.abs(theta) / 2));

  // Midpoint of chord
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;

  // Sagitta (height of arc from chord)
  const sagitta = (chord / 2) * Math.abs(bulge);

  // Direction vector along chord
  const dx = (p2.x - p1.x) / chord;
  const dy = (p2.y - p1.y) / chord;

  // Normal vector to chord (pointing to arc center or peak)
  const sign = bulge > 0 ? 1 : -1;
  const nx = -dy * sign;
  const ny = dx * sign;

  // Center of circle: distance from chord midpoint to center is (radius - sagitta)
  const distToCenter = radius - sagitta;
  const cx = mx - nx * distToCenter;
  const cy = my - ny * distToCenter;

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  let endAngle = Math.atan2(p2.y - cy, p2.x - cx);

  if (bulge > 0 && endAngle < startAngle) {
    endAngle += 2 * Math.PI;
  } else if (bulge < 0 && endAngle > startAngle) {
    endAngle -= 2 * Math.PI;
  }

  const points: CadPoint[] = [];
  const step = (endAngle - startAngle) / numSegments;
  for (let i = 0; i <= numSegments; i++) {
    const angle = startAngle + i * step;
    points.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
      z: 0,
    });
  }

  return points;
}

export function calculateBoundingBox(points: CadPoint[]) {
  if (!points || points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = points[0].x;
  let maxX = points[0].x;
  let minY = points[0].y;
  let maxY = points[0].y;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Shortest distance from a point to a line segment
 */
export function pointToSegmentDistance(p: CadPoint, p1: CadPoint, p2: CadPoint): number {
  const l2 = (p2.x - p1.x) ** 2 + (p2.y - p1.y) ** 2;
  if (l2 === 0) return distanceBetween(p, p1);
  let t = ((p.x - p1.x) * (p2.x - p1.x) + (p.y - p1.y) * (p2.y - p1.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = p1.x + t * (p2.x - p1.x);
  const projY = p1.y + t * (p2.y - p1.y);
  return distanceBetween(p, { x: projX, y: projY });
}

/**
 * Checks if a point is inside a closed polygon (Ray casting algorithm)
 */
export function pointInPolygon(point: CadPoint, vs: CadPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i].x, yi = vs[i].y;
    const xj = vs[j].x, yj = vs[j].y;
    const intersect = ((yi > point.y) !== (yj > point.y)) &&
      (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Tests if an entity is inside or intersects a rectangular box
 * crossing = true: any vertex or segment touches box
 * crossing = false (window): all vertices must be strictly inside box
 */
export function isEntityInSelectionBox(
  ent: CadEntity,
  bMinX: number,
  bMinY: number,
  bMaxX: number,
  bMaxY: number,
  crossing: boolean
): boolean {
  const points = ent.vertices || (ent.startPoint && ent.endPoint ? [ent.startPoint, ent.endPoint] : ent.center ? [ent.center] : []);
  if (points.length === 0) return false;

  let allInside = true;
  let anyInside = false;

  for (const p of points) {
    const inside = p.x >= bMinX && p.x <= bMaxX && p.y >= bMinY && p.y <= bMaxY;
    if (inside) anyInside = true;
    else allInside = false;
  }

  if (crossing) {
    // If any vertex is inside, or entity bounding box overlaps selection box
    if (anyInside) return true;
    if (ent.boundingBox) {
      const overlap = !(
        ent.boundingBox.maxX < bMinX ||
        ent.boundingBox.minX > bMaxX ||
        ent.boundingBox.maxY < bMinY ||
        ent.boundingBox.minY > bMaxY
      );
      return overlap;
    }
    return false;
  } else {
    // Window: Must be completely enclosed
    return allInside;
  }
}

export function formatMeasurement(value: number, unit: string, decimals = 2): string {
  if (isNaN(value)) return `0.00 ${unit}`;
  return `${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} ${unit}`;
}
