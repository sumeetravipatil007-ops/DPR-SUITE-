import { CadBounds, CadDrawingData, CadEntity, CadPoint, SpatialIndex } from '../types/cad';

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

/**
 * Computes a tight bounding box for an arc (not the full circle).
 */
export function arcBoundingBox(
  cx: number, cy: number, r: number,
  startAngle: number, endAngle: number
): { minX: number; minY: number; maxX: number; maxY: number } {
  // Normalize angles to [0, 2π)
  let a0 = ((startAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let a1 = ((endAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  if (a1 <= a0) a1 += 2 * Math.PI;

  // Start with the arc endpoints
  let minX = cx + r * Math.cos(a0);
  let maxX = minX;
  let minY = cy + r * Math.sin(a0);
  let maxY = minY;

  const ex = cx + r * Math.cos(a1);
  const ey = cy + r * Math.sin(a1);
  minX = Math.min(minX, ex); maxX = Math.max(maxX, ex);
  minY = Math.min(minY, ey); maxY = Math.max(maxY, ey);

  // Check the four cardinal directions
  const cardinals = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2, 2 * Math.PI, 5 * Math.PI / 2, 3 * Math.PI, 7 * Math.PI / 2];
  for (const angle of cardinals) {
    if (angle > a0 && angle < a1) {
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }

  return { minX, minY, maxX, maxY };
}

/**
 * Angle between two vectors (from p1 to vertex and from p3 to vertex), in radians.
 */
export function angleBetween(p1: CadPoint, vertex: CadPoint, p3: CadPoint): number {
  const v1x = p1.x - vertex.x;
  const v1y = p1.y - vertex.y;
  const v2x = p3.x - vertex.x;
  const v2y = p3.y - vertex.y;
  const dot = v1x * v2x + v1y * v2y;
  const cross = v1x * v2y - v1y * v2x;
  return Math.atan2(Math.abs(cross), dot);
}

/**
 * Returns midpoint of a segment.
 */
export function midpoint(p1: CadPoint, p2: CadPoint): CadPoint {
  return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
}

/**
 * Finds the closest point on a segment to the given point, and returns it with its parameter t.
 */
export function closestPointOnSegment(p: CadPoint, a: CadPoint, b: CadPoint): { point: CadPoint; t: number; dist: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return { point: { x: a.x, y: a.y }, t: 0, dist: distanceBetween(p, a) };
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2;
  t = Math.max(0, Math.min(1, t));
  const point = { x: a.x + t * abx, y: a.y + t * aby };
  return { point, t, dist: distanceBetween(p, point) };
}

/**
 * Tests if two line segments intersect. Returns intersection point or null.
 */
export function segmentIntersection(
  a1: CadPoint, a2: CadPoint, b1: CadPoint, b2: CadPoint
): CadPoint | null {
  const d1x = a2.x - a1.x, d1y = a2.y - a1.y;
  const d2x = b2.x - b1.x, d2y = b2.y - b1.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-12) return null; // parallel

  const t = ((b1.x - a1.x) * d2y - (b1.y - a1.y) * d2x) / denom;
  const u = ((b1.x - a1.x) * d1y - (b1.y - a1.y) * d1x) / denom;

  if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) {
    return { x: a1.x + t * d1x, y: a1.y + t * d1y };
  }
  return null;
}

// ── Spatial Index ────────────────────────────────────────────────────────────

/**
 * Builds a grid-based spatial index over entity bounding boxes.
 * @param entities Array of entities (must have boundingBox set)
 * @param bounds Global drawing bounds
 * @param targetCells Approximate grid resolution per axis (default 64)
 */
export function buildSpatialIndex(
  entities: CadEntity[],
  bounds: CadBounds,
  targetCells = 64,
): SpatialIndex {
  const w = Math.max(bounds.width, 1e-6);
  const h = Math.max(bounds.height, 1e-6);
  const cellSize = Math.max(w, h) / targetCells;
  const cells = new Map<string, number[]>();

  for (let i = 0; i < entities.length; i++) {
    const bb = entities[i].boundingBox;
    if (!bb) continue;
    const c0 = Math.floor((bb.minX - bounds.minX) / cellSize);
    const c1 = Math.floor((bb.maxX - bounds.minX) / cellSize);
    const r0 = Math.floor((bb.minY - bounds.minY) / cellSize);
    const r1 = Math.floor((bb.maxY - bounds.minY) / cellSize);
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const key = `${c},${r}`;
        let list = cells.get(key);
        if (!list) { list = []; cells.set(key, list); }
        list.push(i);
      }
    }
  }

  return { cellSize, cells, bounds };
}

export function ensureDrawingSpatialIndex(drawing: CadDrawingData): CadDrawingData {
  const cells = drawing.spatialIndex?.cells;
  if (cells instanceof Map && cells.size > 0) return drawing;
  return {
    ...drawing,
    spatialIndex: buildSpatialIndex(drawing.entities, drawing.bounds),
  };
}

/**
 * Query entities whose bounding boxes overlap a viewport rectangle.
 * Returns a Set of entity indices.
 */
export function queryViewport(
  index: SpatialIndex,
  vMinX: number, vMinY: number, vMaxX: number, vMaxY: number,
): Set<number> {
  const result = new Set<number>();
  const c0 = Math.floor((vMinX - index.bounds.minX) / index.cellSize);
  const c1 = Math.floor((vMaxX - index.bounds.minX) / index.cellSize);
  const r0 = Math.floor((vMinY - index.bounds.minY) / index.cellSize);
  const r1 = Math.floor((vMaxY - index.bounds.minY) / index.cellSize);
  for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      const list = index.cells.get(`${c},${r}`);
      if (list) for (const idx of list) result.add(idx);
    }
  }
  return result;
}

/**
 * Query entities near a world point (for hit-testing).
 * Returns entity indices in the cell(s) surrounding the point.
 */
export function queryPoint(
  index: SpatialIndex,
  x: number, y: number,
  radius: number,
): Set<number> {
  return queryViewport(index, x - radius, y - radius, x + radius, y + radius);
}
