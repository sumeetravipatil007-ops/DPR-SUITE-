import React, { useRef, useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  CadDrawingData,
  CadEntity,
  CadPoint,
  DrawingUnit,
} from '../../types/cad';
import { BlockworkProgress, CadTakeoffDraft, ConstructionActivityType, ConstructionElement, DPRRecord, FINISHING_ACTIVITY_SEQUENCE, Floor, WorkArea, RectificationTicket, WipMarker } from '../../types/project';
import { getBlockworkStageColor } from '../../utils/blockworkProgress';
import {
  angleBetween,
  arcLength,
  closestPointOnSegment,
  distanceBetween,
  isEntityInSelectionBox,
  midpoint,
  pointToSegmentDistance,
  polygonArea,
  polygonCentroid,
  polylineLength,
  queryPoint,
  queryViewport,
  segmentIntersection,
} from '../../utils/cadGeometry';
import { getEffectiveModelBounds, getUnitScaleFactor } from '../../utils/cadParser';
import { parseDxfBufferWithCadEngine } from '../../utils/cadEngineAdapter';
import { convertDwgToDxf } from '../../utils/api';
import {
  generateClippedHatchPatternSegments,
  type ClippableHatchPrimitive,
} from '../../cad-engine/geometryEngine';
import {
  Maximize2,
  ZoomIn,
  ZoomOut,
  MousePointer,
  Hand,
  Ruler,
  Square,
  Upload,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  HelpCircle,
  Eye,
  EyeOff,
  Sparkles,
  Sun,
  Moon,
  Palette,
  Sliders,
  Compass,
  LocateFixed,
  Crosshair,
  AlertTriangle,
  X,
  Check,
  Search,
  FileText,
  Info,
  Copy,
  Download,
  ExternalLink,
  ChevronRight,
  Filter,
  Circle,
  MapPin,
  Calculator,
  CornerDownRight,
  Activity,
  Mic,
  Flag,
  PenTool,
  MessageSquare,
  Cloud,
  Settings,
  Share2,
  FileDown,
  FileUp,
  Image,
  Layout,
  Trash2,
  Minus,
  Plus,
} from 'lucide-react';
import { CadMarkup, CadMarkupType } from '../../types/cadMarkup';
import { drawCadMarkup, exportMarkupsToJson, importMarkupsFromJson } from '../../utils/cadMarkupHelpers';

export type CadTheme = 'dark' | 'blueprint' | 'paper';

export interface CadViewportApi {
  zoomToLayer: (layerName: string) => void;
  zoomToEntity: (entityId: string) => void;
  isolateLayer: (layerName: string) => void;
  handleFitExtents: (target?: 'building' | 'all') => void;
}

interface CadViewportProps {
  drawing: CadDrawingData | null;
  workArea: WorkArea;
  floorId: string;
  floors: Floor[];
  onSelectFloor: (floorId: string) => void;
  isLayersPanelVisible: boolean;
  onToggleLayersPanel: () => void;
  isNavigationPanelVisible: boolean;
  onToggleNavigationPanel: () => void;
  selectedEntity: CadEntity | null;
  selectedEntities?: CadEntity[];
  completedElements?: ConstructionElement[];
  blockedWallEntityIdsByActivity?: Partial<Record<ConstructionActivityType, string[]>>;
  wallBoundaryHighlights?: { entityIds: string[]; status: DPRRecord['status']; activity: ConstructionActivityType; stage?: BlockworkProgress['stage']; thickness?: number; highlightGeometry?: CadPoint[] }[];
  selectedWallBoundary?: CadEntity[];
  pendingTakeoff?: CadTakeoffDraft | null;
  rccTakeoffPreset?: { category: string; elementCategory: ConstructionElement['category']; mode: 'wall' | 'area' } | null;
  onCancelRccTakeoffPreset?: () => void;
  onSelectEntity: (entity: CadEntity | null) => void;
  onSelectMultipleEntities?: (entities: CadEntity[]) => void;
  onUpdateDrawing: (updated: CadDrawingData) => void;
  onDeleteEntity?: (entityId: string) => void;
  onOpenClassifyModal?: () => void;
  onOpenDwgGuide: () => void;
  onLoadSample: (type: 'arch' | 'struct') => void;
  onOpenSmartScan?: () => void;
  onTakeoffReady?: (draft: CadTakeoffDraft) => void;
  onSelectWallBoundary?: (entities: CadEntity[]) => void;
  onMountViewportApi?: (api: CadViewportApi) => void;
  rectificationActivity?: string | null;
  onCancelRectificationMode?: () => void;
  onOpenRaiseTicketModal?: () => void;
  rectificationTickets?: RectificationTicket[];
  /** When set, immediately opens the takeoff activity picker so engineer picks wall points */
  rectificationTakeoffMode?: 'wall_takeoff' | 'area_takeoff' | null;
  onClearRectificationTakeoffMode?: () => void;
  viewportSubMode?: 'completed_takeoff' | 'wip_viewport';
  onSelectViewportSubMode?: (mode: 'completed_takeoff' | 'wip_viewport') => void;
  wipMarkers?: WipMarker[];
  onUpdateWipMarkers?: (markers: WipMarker[]) => void;
  selectedWipActivity?: ConstructionActivityType | string;
  onSelectWipActivity?: (activity: ConstructionActivityType | string) => void;
  isRectificationView?: boolean;
}

export type CadTool =
  | 'select'
  | 'wall_select'
  | 'pan'
  | 'measure_distance'
  | 'measure_continuous'
  | 'measure_area'
  | 'measure_radius'
  | 'measure_angle'
  | 'measure_arc'
  | 'measure_coordinate'
  | 'wall_takeoff'
  | 'area_takeoff';

export type SnapType = 'endpoint' | 'midpoint' | 'center' | 'intersection' | 'nearest';

export interface SnapResult {
  point: CadPoint;
  type: SnapType;
  label?: string;
  distance?: number;
}

function getStoredTextAlignment(ent: CadEntity): {
  horizontal: 'left' | 'center' | 'right';
  vertical: 'top' | 'middle' | 'bottom' | 'baseline';
  widthFactor: number;
} {
  const properties = Array.isArray(ent.raw?.properties) ? ent.raw.properties : [];
  const alignment = String(properties.find((property: any) => property?.label === 'Alignment')?.value || '');
  const widthValue = String(properties.find((property: any) => property?.label === 'Width Factor')?.value || '');
  const alignmentLower = alignment.toLowerCase();

  const horizontal =
    ent.textAlign === 'center' || alignmentLower.includes('center')
      ? 'center'
      : ent.textAlign === 'right' || alignmentLower.includes('right')
      ? 'right'
      : 'left';

  const vertical =
    ent.textVerticalAlign
    || (alignmentLower.includes('top')
      ? 'top'
      : alignmentLower.includes('middle')
      ? 'middle'
      : alignmentLower.includes('bottom')
      ? 'bottom'
      : 'baseline');

  const parsedWidth = Number.parseFloat(widthValue);
  return {
    horizontal,
    vertical,
    widthFactor: ent.textWidthFactor ?? (Number.isFinite(parsedWidth) ? parsedWidth : 1),
  };
}

const wallTakeoffActivities: ConstructionActivityType[] = [
  'Brickwork', 'Internal Wall Plaster', 'Internal Plaster', 'Wall Care Putty', 'Painting', 'Door and Window Fixing', 'External Plaster', 'Skirting',
];
const areaTakeoffActivities: ConstructionActivityType[] = [
  'Ceiling Plaster', 'Floor Tile', 'Corridor Granite', 'Waterproofing', 'Sunken Filling', 'Screed', 'Plumbing', 'Toilet Flooring', 'Dado',
];
const takeoffRibbonActivities: ConstructionActivityType[] = Array.from(
  new Set([...wallTakeoffActivities, ...areaTakeoffActivities])
);

export const WIP_ACTIVITY_OPTIONS: { value: ConstructionActivityType | string; label: string }[] = [
  { value: 'Brickwork', label: 'Block Work' },
  { value: 'Internal Wall Plaster', label: 'Internal Plaster' },
  { value: 'Ceiling Plaster', label: 'Ceiling Plaster' },
  { value: 'Wall Care Putty', label: 'Wall Care Putty' },
  { value: 'Floor Tile', label: 'Floor Tile' },
  { value: 'Corridor Granite', label: 'Corridor Granite' },
  { value: 'Painting', label: 'Painting' },
  { value: 'Waterproofing', label: 'Waterproofing' },
  { value: 'Sunken Filling', label: 'Sunken Filling' },
  { value: 'Screed', label: 'Screed' },
  { value: 'Plumbing', label: 'Plumbing' },
  { value: 'Door and Window Fixing', label: 'Door & Window Fixing' },
  { value: 'External Plaster', label: 'External Plaster' },
];

export function drawWipMarker(
  ctx: CanvasRenderingContext2D,
  marker: WipMarker,
  screenPos: { x: number; y: number },
  scale: number,
  unitScaleFactor: number,
  isWipMode: boolean
): void {
  if (marker.status === 'turned_off') return;

  const { x, y } = screenPos;

  // 1. Draw 5000mm cutoff zone radius ring
  // 5000 mm = 5.0 meters in world units
  const radiusInWorld = 5.0 / (unitScaleFactor || 1.0); // in CAD drawing units
  const radiusInScreen = radiusInWorld * scale;

  ctx.save();
  // 5000mm radius dashed circle
  ctx.beginPath();
  ctx.arc(x, y, radiusInScreen, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
  ctx.fillStyle = 'rgba(239, 68, 68, 0.04)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Radius label on the perimeter
  if (radiusInScreen > 25) {
    ctx.font = '10px monospace';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('5000mm Takeoff Auto-Off Zone', x, y - radiusInScreen - 2);
  }

  // 2. Google Maps Red Pin
  // Pin geometry: Tip at (x, y), pin head center at (x, y - 32)
  const headY = y - 32;
  const headR = 13;

  // Shadow under pin tip
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 7, 3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fill();

  // Pin outer path (classic Google Maps teardrop)
  ctx.beginPath();
  ctx.arc(x, headY, headR, 0.22 * Math.PI, 0.78 * Math.PI, true);
  ctx.lineTo(x, y);
  ctx.closePath();

  // Pin gradient fill
  const grad = ctx.createLinearGradient(x - headR, headY - headR, x + headR, headY + headR);
  grad.addColorStop(0, '#f43f5e'); // rose-500
  grad.addColorStop(1, '#be123c'); // rose-700
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // White inner circle dot in the pin head
  ctx.beginPath();
  ctx.arc(x, headY, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 3. Activity Name Callout Badge floating above pin
  const activityText = marker.label || 'Block work';
  ctx.font = 'bold 11px sans-serif';
  const textWidth = ctx.measureText(activityText).width;
  const badgeW = Math.max(76, textWidth + 24);
  const badgeH = 22;
  const badgeX = x - badgeW / 2;
  const badgeY = headY - headR - badgeH - 5;

  // Rounded rectangle for badge
  const radius = 5;
  ctx.beginPath();
  ctx.moveTo(badgeX + radius, badgeY);
  ctx.lineTo(badgeX + badgeW - radius, badgeY);
  ctx.quadraticCurveTo(badgeX + badgeW, badgeY, badgeX + badgeW, badgeY + radius);
  ctx.lineTo(badgeX + badgeW, badgeY + badgeH - radius);
  ctx.quadraticCurveTo(badgeX + badgeW, badgeY + badgeH, badgeX + badgeW - radius, badgeY + badgeH);
  // Pointer down arrow towards pin head
  ctx.lineTo(x + 5, badgeY + badgeH);
  ctx.lineTo(x, badgeY + badgeH + 5);
  ctx.lineTo(x - 5, badgeY + badgeH);
  ctx.lineTo(badgeX + radius, badgeY + badgeH);
  ctx.quadraticCurveTo(badgeX, badgeY + badgeH, badgeX, badgeY + badgeH - radius);
  ctx.lineTo(badgeX, badgeY + radius);
  ctx.quadraticCurveTo(badgeX, badgeY, badgeX + radius, badgeY);
  ctx.closePath();

  ctx.fillStyle = '#0f172a'; // dark slate
  ctx.fill();
  ctx.strokeStyle = '#f43f5e'; // red border
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Draw small red circle indicator inside badge
  ctx.beginPath();
  ctx.arc(badgeX + 10, badgeY + badgeH / 2, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#f43f5e';
  ctx.fill();

  // Activity text
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(activityText, badgeX + 18, badgeY + badgeH / 2);

  ctx.restore();
}
const mapRectificationToActivity = (activity?: string | null): ConstructionActivityType => {
  if (!activity) return 'Brickwork';
  if (activity === 'Block work') return 'Brickwork';
  if (activity === 'Internal Plaster') return 'Internal Plaster';
  if (activity === 'External Plaster') return 'External Plaster';
  if (activity === 'Ceiling Plaster') return 'Ceiling Plaster';
  if (activity === 'Wall Care Putty') return 'Wall Care Putty';
  if (activity === 'Painting') return 'Painting';
  if (activity === 'Floor Tile') return 'Floor Tile';
  if (activity === 'Corridor Granite') return 'Corridor Granite';
  if (activity === 'Waterproofing') return 'Waterproofing';
  if (activity === 'Concrete') return 'Concrete';
  if (activity === 'Plumbing') return 'Plumbing';
  if (activity === 'Door and Window Fixing') return 'Door and Window Fixing';
  return 'Brickwork';
};
const SHOW_HATCH_PATTERNS = true;
const SHOW_HATCH_FILLS = true;
const continuousWallTakeoffActivities: ConstructionActivityType[] = [
  'Internal Wall Plaster', 'Internal Plaster', 'Wall Care Putty', 'Painting', 'External Plaster', 'Skirting',
];
const lineOnlyFinishActivities: ConstructionActivityType[] = continuousWallTakeoffActivities;

const entitySegments = (entity: CadEntity): [CadPoint, CadPoint][] => {
  if (entity.startPoint && entity.endPoint) return [[entity.startPoint, entity.endPoint]];
  if (!entity.vertices || entity.vertices.length < 2) return [];
  const segments: [CadPoint, CadPoint][] = [];
  for (let index = 0; index < entity.vertices.length - 1; index++) {
    segments.push([entity.vertices[index], entity.vertices[index + 1]]);
  }
  if (entity.isClosed) segments.push([entity.vertices[entity.vertices.length - 1], entity.vertices[0]]);
  return segments;
};

const projectPointToWallLine = (
  drawing: CadDrawingData,
  point: CadPoint,
  tolerance: number,
  preferredEntityId?: string,
  excludedEntityIds?: ReadonlySet<string>
): { point: CadPoint; entityId: string } | null => {
  const matches: { point: CadPoint; entityId: string; distance: number }[] = [];
  for (const entity of drawing.entities) {
    if (!isWallLayer(entity.layer)) continue;
    if (!['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(entity.type) || !drawing.layers[entity.layer]?.visible) continue;
    if (excludedEntityIds?.has(entity.id)) continue;

    for (const [start, end] of entitySegments(entity)) {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) continue;
      const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
      const projected = { x: start.x + ratio * dx, y: start.y + ratio * dy };
      const distance = distanceBetween(point, projected);
      if (distance <= tolerance) {
        matches.push({ point: projected, entityId: entity.id, distance });
      }
    }
  }

  const closest = matches.reduce<typeof matches[number] | null>(
    (best, match) => !best || match.distance < best.distance ? match : best,
    null
  );
  const preferredMatch = preferredEntityId
    ? matches
        .filter((match) => match.entityId === preferredEntityId)
        .reduce<typeof matches[number] | null>(
          (best, match) => !best || match.distance < best.distance ? match : best,
          null
        )
    : null;

  const preferredTieTolerance = tolerance * 0.05;
  const selected = preferredMatch && closest &&
    preferredMatch.distance <= closest.distance + preferredTieTolerance
    ? preferredMatch
    : closest;
  return selected ? { point: selected.point, entityId: selected.entityId } : null;
};

const createWallFootprint = (start: CadPoint, end: CadPoint, thickness: number): CadPoint[] => {
  const length = distanceBetween(start, end);
  if (!length || !thickness) return [];
  const normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
  const halfThickness = thickness / 2;
  return [
    { x: start.x + normal.x * halfThickness, y: start.y + normal.y * halfThickness },
    { x: end.x + normal.x * halfThickness, y: end.y + normal.y * halfThickness },
    { x: end.x - normal.x * halfThickness, y: end.y - normal.y * halfThickness },
    { x: start.x - normal.x * halfThickness, y: start.y - normal.y * halfThickness },
  ];
};

const createWallRectangle = (start: CadPoint, end: CadPoint, firstOffset: number, secondOffset: number): CadPoint[] => {
  const length = distanceBetween(start, end);
  if (!length) return [];
  const normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
  const pointAtOffset = (point: CadPoint, offset: number) => ({
    x: point.x + normal.x * offset,
    y: point.y + normal.y * offset,
  });
  return [
    pointAtOffset(start, firstOffset),
    pointAtOffset(end, firstOffset),
    pointAtOffset(end, secondOffset),
    pointAtOffset(start, secondOffset),
  ];
};
const isWallLayer = (layer: string): boolean =>
  !/(door|window|furn|hatch|text)/i.test(layer) &&
  /(^|[^a-z])(walls?|partition|masonry|brickwork|blockwork)([^a-z]|$)/i.test(layer);

const getConnectedWallBoundary = (drawing: CadDrawingData, seed: CadEntity, pickedPoint: CadPoint): CadEntity[] => {
  if (!isWallLayer(seed.layer)) return [];
  if ((seed.type === 'LWPOLYLINE' || seed.type === 'POLYLINE') && seed.isClosed) return [seed];
  if (seed.type !== 'LINE' || !seed.startPoint || !seed.endPoint) return [seed];

  const unitFactor = getUnitScaleFactor(drawing.units);
  const tolerance = Math.max(0.005 / unitFactor, 0.01);
  const edges: { entity: CadEntity; start: CadPoint; end: CadPoint; length: number; startNode: number; endNode: number }[] = [];
  const nodes: CadPoint[] = [];
  const buckets = new Map<string, number[]>();
  const bucketKey = (x: number, y: number) => `${x},${y}`;

  const getNode = (point: CadPoint): number => {
    const cellX = Math.floor(point.x / tolerance);
    const cellY = Math.floor(point.y / tolerance);
    for (let x = cellX - 1; x <= cellX + 1; x++) {
      for (let y = cellY - 1; y <= cellY + 1; y++) {
        for (const index of buckets.get(bucketKey(x, y)) || []) {
          if (distanceBetween(nodes[index], point) <= tolerance) return index;
        }
      }
    }
    const index = nodes.push(point) - 1;
    const key = bucketKey(cellX, cellY);
    buckets.set(key, [...(buckets.get(key) || []), index]);
    return index;
  };

  drawing.entities.forEach((entity) => {
    if (entity.layer !== seed.layer || !drawing.layers[entity.layer]?.visible) return;
    if (!['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(entity.type) || entity.isClosed) return;
    entitySegments(entity).forEach(([start, end]) => {
      const length = distanceBetween(start, end);
      if (!length) return;
      edges.push({ entity, start, end, length, startNode: getNode(start), endNode: getNode(end) });
    });
  });

  const seedIndex = edges
    .map((edge, index) => ({ index, distance: pointToSegmentDistance(pickedPoint, edge.start, edge.end) }))
    .filter(({ index }) => edges[index].entity.id === seed.id)
    .sort((a, b) => a.distance - b.distance)[0]?.index;
  if (seedIndex === undefined) return [seed];

  const seedEdge = edges[seedIndex];
  const adjacency = new Map<number, number[]>();
  edges.forEach((edge, index) => {
    adjacency.set(edge.startNode, [...(adjacency.get(edge.startNode) || []), index]);
    adjacency.set(edge.endNode, [...(adjacency.get(edge.endNode) || []), index]);
  });

  const distances = new Map<number, number>([[seedEdge.startNode, 0]]);
  const previous = new Map<number, { node: number; edge: number }>();
  const queue = [{ node: seedEdge.startNode, distance: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.distance - b.distance);
    const current = queue.shift()!;
    if (current.distance !== distances.get(current.node)) continue;
    if (current.node === seedEdge.endNode) break;
    for (const edgeIndex of adjacency.get(current.node) || []) {
      if (edgeIndex === seedIndex) continue;
      const edge = edges[edgeIndex];
      const nextNode = edge.startNode === current.node ? edge.endNode : edge.startNode;
      const nextDistance = current.distance + edge.length;
      if (nextDistance < (distances.get(nextNode) ?? Infinity)) {
        distances.set(nextNode, nextDistance);
        previous.set(nextNode, { node: current.node, edge: edgeIndex });
        queue.push({ node: nextNode, distance: nextDistance });
      }
    }
  }

  const seedDx = seedEdge.end.x - seedEdge.start.x;
  const seedDy = seedEdge.end.y - seedEdge.start.y;
  const maxFaceOffset = Math.min(Math.max(0.5, seedEdge.length * 0.08), 0.5 / getUnitScaleFactor(drawing.units));
  const offsetBand = Math.max(tolerance * 10, maxFaceOffset * 0.04);
  const parallelGroups = new Map<number, { offset: number; intervals: [number, number][]; faceRanges: [number, number][]; edgeIndices: number[] }>();

  edges.forEach((edge, index) => {
    if (index === seedIndex) return;
    const dx = edge.end.x - edge.start.x;
    const dy = edge.end.y - edge.start.y;
    if (Math.abs(seedDx * dy - seedDy * dx) / (seedEdge.length * edge.length) > 0.025) return;
    const midpoint = { x: (edge.start.x + edge.end.x) / 2, y: (edge.start.y + edge.end.y) / 2 };
    const signedOffset = (seedDx * (midpoint.y - seedEdge.start.y) - seedDy * (midpoint.x - seedEdge.start.x)) / seedEdge.length;
    if (Math.abs(signedOffset) <= tolerance * 10 || Math.abs(signedOffset) > maxFaceOffset) return;

    const projections = [edge.start, edge.end].map((point) =>
      ((point.x - seedEdge.start.x) * seedDx + (point.y - seedEdge.start.y) * seedDy) / seedEdge.length
    );
    const faceRange: [number, number] = [Math.min(...projections), Math.max(...projections)];
    const intervalStart = Math.max(0, Math.min(...projections));
    const intervalEnd = Math.min(seedEdge.length, Math.max(...projections));
    if (intervalEnd - intervalStart < Math.min(seedEdge.length * 0.15, 0.05 / getUnitScaleFactor(drawing.units))) return;

    const offsetKey = Math.round(signedOffset / offsetBand);
    const group = parallelGroups.get(offsetKey) || { offset: signedOffset, intervals: [], faceRanges: [], edgeIndices: [] };
    group.intervals.push([intervalStart, intervalEnd]);
    group.faceRanges.push(faceRange);
    group.edgeIndices.push(index);
    parallelGroups.set(offsetKey, group);
  });

  const scoredFaces = Array.from(parallelGroups.values()).map((group) => {
    const intervals = group.intervals.sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let rangeStart: number | undefined;
    let rangeEnd: number | undefined;
    intervals.forEach(([start, end]) => {
      if (rangeStart === undefined || rangeEnd === undefined) {
        rangeStart = start;
        rangeEnd = end;
      } else if (start > rangeEnd) {
        covered += rangeEnd - rangeStart;
        rangeStart = start;
        rangeEnd = end;
      } else {
        rangeEnd = Math.max(rangeEnd, end);
      }
    });
    if (rangeStart !== undefined && rangeEnd !== undefined) covered += rangeEnd - rangeStart;
    return { ...group, coverage: covered / seedEdge.length };
  }).filter((group) => group.coverage >= 0.55)
    .sort((a, b) =>
      Math.abs(Math.abs(a.offset) - 0.23 / getUnitScaleFactor(drawing.units)) -
        Math.abs(Math.abs(b.offset) - 0.23 / getUnitScaleFactor(drawing.units)) ||
      b.coverage - a.coverage
    );

  const expectedThickness = 0.23 / getUnitScaleFactor(drawing.units);
  const availableFaces = [
    { offset: 0, edgeIndices: [] as number[], faceRanges: [[0, seedEdge.length] as [number, number]], intervals: [[0, seedEdge.length] as [number, number]], coverage: 1 },
    ...scoredFaces,
  ];
  const facePair = availableFaces.flatMap((first, index) => availableFaces.slice(index + 1).map((second) => ({
    first,
    second,
    width: Math.abs(first.offset - second.offset),
  }))).filter(({ width }) => width >= 0.08 / getUnitScaleFactor(drawing.units) && width <= 0.5 / getUnitScaleFactor(drawing.units))
    .sort((a, b) =>
      Math.abs(a.width - expectedThickness) - Math.abs(b.width - expectedThickness) ||
      Math.min(b.first.coverage, b.second.coverage) - Math.min(a.first.coverage, a.second.coverage)
    )[0];
  const selectedFaces = facePair ? [facePair.first, facePair.second] : scoredFaces.slice(0, 1);
  if (selectedFaces.length) {
    const boundary = new Map<string, CadEntity>([[seed.id, seed]]);
    selectedFaces.forEach((face) => face.edgeIndices.forEach((index) => boundary.set(edges[index].entity.id, edges[index].entity)));
    const faceOffsets = selectedFaces.map((face) => face.offset);
    const junctionTol = Math.min(tolerance * 10, 0.05 / getUnitScaleFactor(drawing.units));
    const rawFaceStart = Math.min(0, ...selectedFaces.flatMap((face) => face.intervals.map(([start]) => start)));
    const rawFaceEnd = Math.max(seedEdge.length, ...selectedFaces.flatMap((face) => face.intervals.map(([, end]) => end)));
    const faceStart = Math.max(-junctionTol, rawFaceStart);
    const faceEnd = Math.min(seedEdge.length + junctionTol, rawFaceEnd);
    edges.forEach((edge) => {
      if (boundary.has(edge.entity.id)) return;
      const dx = edge.end.x - edge.start.x;
      const dy = edge.end.y - edge.start.y;
      if (Math.abs(seedDx * dy - seedDy * dx) / (seedEdge.length * edge.length) > 0.025) return;
      const midpoint = { x: (edge.start.x + edge.end.x) / 2, y: (edge.start.y + edge.end.y) / 2 };
      const signedOffset = (seedDx * (midpoint.y - seedEdge.start.y) - seedDy * (midpoint.x - seedEdge.start.x)) / seedEdge.length;
      if (!faceOffsets.some((offset) => Math.abs(signedOffset - offset) <= offsetBand * 0.75)) return;
      const projections = [edge.start, edge.end].map((point) =>
        ((point.x - seedEdge.start.x) * seedDx + (point.y - seedEdge.start.y) * seedDy) / seedEdge.length
      );
      const overlap = Math.min(faceEnd, Math.max(...projections)) - Math.max(faceStart, Math.min(...projections));
      if (overlap > tolerance * 10) boundary.set(edge.entity.id, edge.entity);
    });
    const collinearTolerance = Math.max(tolerance * 10, offsetBand * 0.5);
    edges.forEach((edge) => {
      if (boundary.has(edge.entity.id)) return;
      const dx = edge.end.x - edge.start.x;
      const dy = edge.end.y - edge.start.y;
      if (Math.abs(seedDx * dy - seedDy * dx) / (seedEdge.length * edge.length) > 0.015) return;
      const midpoint = { x: (edge.start.x + edge.end.x) / 2, y: (edge.start.y + edge.end.y) / 2 };
      const signedOffset = (seedDx * (midpoint.y - seedEdge.start.y) - seedDy * (midpoint.x - seedEdge.start.x)) / seedEdge.length;
      if (Math.abs(signedOffset) > collinearTolerance) return;
      const projections = [edge.start, edge.end].map((point) =>
        ((point.x - seedEdge.start.x) * seedDx + (point.y - seedEdge.start.y) * seedDy) / seedEdge.length
      );
      const segMin = Math.min(...projections);
      const segMax = Math.max(...projections);
      const overlap = Math.min(faceEnd, segMax) - Math.max(faceStart, segMin);
      if (overlap > tolerance * 10 && segMin >= -junctionTol && segMax <= seedEdge.length + junctionTol) {
        boundary.set(edge.entity.id, edge.entity);
      }
    });

    const pointAt = (station: number, offset: number) => ({
      x: seedEdge.start.x + (seedDx / seedEdge.length) * station - (seedDy / seedEdge.length) * offset,
      y: seedEdge.start.y + (seedDy / seedEdge.length) * station + (seedDx / seedEdge.length) * offset,
    });
    const lowOffset = Math.min(...faceOffsets);
    const highOffset = Math.max(...faceOffsets);
    const endTolerance = Math.max(tolerance * 10, (highOffset - lowOffset) * 0.25);
    edges.forEach((edge, index) => {
      if (boundary.has(edge.entity.id)) return;
      const dx = edge.end.x - edge.start.x;
      const dy = edge.end.y - edge.start.y;
      if (Math.abs(seedDx * dy - seedDy * dx) / (seedEdge.length * edge.length) < 0.85) return;
      if (edge.length > (highOffset - lowOffset) * 2.5 + endTolerance) return;
      const joinsAtWallEnd = [faceStart, faceEnd].some((station) => {
        const facePoints = [pointAt(station, lowOffset), pointAt(station, highOffset)];
        const endpoints = [edge.start, edge.end];
        return facePoints.every((facePoint) =>
          endpoints.some((point) => distanceBetween(point, facePoint) <= endTolerance)
        );
      });
      if (joinsAtWallEnd) boundary.set(edge.entity.id, edge.entity);
    });

    return Array.from(boundary.values());
  }

  const connected = new Set<number>([seedIndex]);
  const chainQueue = [seedIndex];
  while (chainQueue.length) {
    const edgeIndex = chainQueue.shift()!;
    const edge = edges[edgeIndex];
    for (const candidateIndex of [...(adjacency.get(edge.startNode) || []), ...(adjacency.get(edge.endNode) || [])]) {
      if (connected.has(candidateIndex)) continue;
      const candidate = edges[candidateIndex];
      const dx = candidate.end.x - candidate.start.x;
      const dy = candidate.end.y - candidate.start.y;
      if (Math.abs(seedDx * dy - seedDy * dx) / (seedEdge.length * candidate.length) > 0.015) continue;
      connected.add(candidateIndex);
      chainQueue.push(candidateIndex);
    }
  }
  return Array.from(new Map(Array.from(connected, (index) => [edges[index].entity.id, edges[index].entity])).values());
};

const findNearestParallelWallOffset = (
  drawing: CadDrawingData,
  start: CadPoint,
  end: CadPoint,
  wallLayer?: string,
  candidateEntityIds?: Set<string>
): number => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (!length || !wallLayer || !isWallLayer(wallLayer)) return 0;
  const unitFactor = getUnitScaleFactor(drawing.units);
  const maxSearchDistance = 0.6 / unitFactor;
  const offsetBand = Math.max(0.001 / unitFactor, 0.001);
  const minimumOffset = Math.max(0.005 / unitFactor, 0.005);
  const parallelFaces = new Map<number, { offset: number; intervals: [number, number][] }>();

  drawing.entities.forEach((entity) => {
    if (entity.layer !== wallLayer || !drawing.layers[entity.layer]?.visible) return;
    if (candidateEntityIds && !candidateEntityIds.has(entity.id)) return;
    if (!['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(entity.type)) return;
    entitySegments(entity).forEach(([a, b]) => {
      const sx = b.x - a.x;
      const sy = b.y - a.y;
      const segmentLength = Math.hypot(sx, sy);
      if (!segmentLength || Math.abs((dx * sy - dy * sx) / (length * segmentLength)) > 0.025) return;
      const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const signedOffset = (dx * (midpoint.y - start.y) - dy * (midpoint.x - start.x)) / length;
      if (Math.abs(signedOffset) < minimumOffset || Math.abs(signedOffset) > maxSearchDistance) return;
      const projections = [a, b].map((point) =>
        ((point.x - start.x) * dx + (point.y - start.y) * dy) / length
      );
      const intervalStart = Math.max(0, Math.min(...projections));
      const intervalEnd = Math.min(length, Math.max(...projections));
      if (intervalEnd <= intervalStart) return;

      const offsetKey = Math.round(signedOffset / offsetBand);
      const face = parallelFaces.get(offsetKey) || { offset: signedOffset, intervals: [] };
      face.intervals.push([intervalStart, intervalEnd]);
      parallelFaces.set(offsetKey, face);
    });
  });

  const nearestFace = Array.from(parallelFaces.values())
    .map((face) => {
      const intervals = face.intervals.sort((a, b) => a[0] - b[0]);
      let covered = 0;
      let rangeStart: number | undefined;
      let rangeEnd: number | undefined;
      intervals.forEach(([intervalStart, intervalEnd]) => {
        if (rangeStart === undefined || rangeEnd === undefined) {
          rangeStart = intervalStart;
          rangeEnd = intervalEnd;
        } else if (intervalStart > rangeEnd) {
          covered += rangeEnd - rangeStart;
          rangeStart = intervalStart;
          rangeEnd = intervalEnd;
        } else {
          rangeEnd = Math.max(rangeEnd, intervalEnd);
        }
      });
      if (rangeStart !== undefined && rangeEnd !== undefined) covered += rangeEnd - rangeStart;
      return { ...face, coverage: covered / length };
    })
    .filter((face) => face.coverage >= 0.55)
    .sort((a, b) =>
      Math.abs(Math.abs(a.offset) - 0.23 / unitFactor) - Math.abs(Math.abs(b.offset) - 0.23 / unitFactor) ||
      b.coverage - a.coverage
    )[0];

  return nearestFace?.offset || 0;
};

const getWallBoundaryFootprint = (drawing: CadDrawingData, entityIds: Set<string>, fallbackThickness = 0.23): CadPoint[] => {
  const boundaryEntities = drawing.entities.filter((entity) => entityIds.has(entity.id));
  const baseline = boundaryEntities
    .filter((entity) => drawing.layers[entity.layer]?.visible && isWallLayer(entity.layer))
    .flatMap((entity) => entitySegments(entity).map(([start, end]) => ({ entity, start, end, length: distanceBetween(start, end) })))
    .sort((a, b) => b.length - a.length)[0];
  if (!baseline?.length) return [];

  const unitFactor = getUnitScaleFactor(drawing.units);
  const axis = {
    x: (baseline.end.x - baseline.start.x) / baseline.length,
    y: (baseline.end.y - baseline.start.y) / baseline.length,
  };
  const normal = { x: -axis.y, y: axis.x };
  const offsetBand = Math.max(0.001 / unitFactor, 0.001);
  const faceGroups = new Map<number, { offset: number; intervals: [number, number][] }>();

  boundaryEntities.forEach((entity) => {
    if (entity.layer !== baseline.entity.layer || !drawing.layers[entity.layer]?.visible) return;
    if (!['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(entity.type)) return;
    entitySegments(entity).forEach(([start, end]) => {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = distanceBetween(start, end);
      if (!length || Math.abs(axis.x * dy - axis.y * dx) / length > 0.025) return;
      const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      const offset = (midpoint.x - baseline.start.x) * normal.x + (midpoint.y - baseline.start.y) * normal.y;
      const stations = [start, end].map((point) =>
        (point.x - baseline.start.x) * axis.x + (point.y - baseline.start.y) * axis.y
      );
      const key = Math.round(offset / offsetBand);
      const group = faceGroups.get(key) || { offset, intervals: [] };
      group.intervals.push([Math.min(...stations), Math.max(...stations)]);
      faceGroups.set(key, group);
    });
  });

  const faces = Array.from(faceGroups.values()).map((group) => {
    const intervals = group.intervals.sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let rangeStart: number | undefined;
    let rangeEnd: number | undefined;
    intervals.forEach(([start, end]) => {
      if (rangeStart === undefined || rangeEnd === undefined) {
        rangeStart = start;
        rangeEnd = end;
      } else if (start > rangeEnd) {
        covered += rangeEnd - rangeStart;
        rangeStart = start;
        rangeEnd = end;
      } else {
        rangeEnd = Math.max(rangeEnd, end);
      }
    });
    if (rangeStart !== undefined && rangeEnd !== undefined) covered += rangeEnd - rangeStart;
    return {
      ...group,
      coverage: covered / baseline.length,
      start: Math.min(...group.intervals.map(([start]) => start)),
      end: Math.max(...group.intervals.map(([, end]) => end)),
    };
  }).filter((face) => face.coverage >= 0.55);

  const expectedThickness = 0.23 / unitFactor;
  const facePairs = faces.flatMap((first, index) => faces.slice(index + 1).map((second) => ({
    first,
    second,
    width: Math.abs(first.offset - second.offset),
    score: Math.abs(Math.abs(first.offset - second.offset) - expectedThickness) +
      (1 - Math.min(first.coverage, second.coverage)) * expectedThickness * 0.25,
  }))).filter(({ width }) => width >= 0.08 / unitFactor && width <= 0.5 / unitFactor)
    .sort((a, b) => a.score - b.score)[0];

  const fallbackFace = faces.sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
  const firstOffset = facePairs?.first.offset ?? fallbackFace?.offset ?? 0;
  const secondOffset = facePairs?.second.offset ?? firstOffset + fallbackThickness / unitFactor;
  let startStation = facePairs
    ? Math.max(0, Math.min(facePairs.first.start, facePairs.second.start))
    : Math.max(0, fallbackFace?.start ?? 0);
  let endStation = facePairs
    ? Math.min(baseline.length, Math.min(facePairs.first.end, facePairs.second.end))
    : Math.min(baseline.length, fallbackFace?.end ?? baseline.length);
  if (endStation <= startStation) {
    startStation = facePairs ? Math.max(0, facePairs.first.start) : Math.max(0, fallbackFace?.start ?? 0);
    endStation = facePairs ? Math.min(baseline.length, facePairs.first.end) : Math.min(baseline.length, fallbackFace?.end ?? baseline.length);
  }
  const pointAt = (station: number, offset: number): CadPoint => ({
    x: baseline.start.x + axis.x * station + normal.x * offset,
    y: baseline.start.y + axis.y * station + normal.y * offset,
  });

  return [
    pointAt(startStation, firstOffset),
    pointAt(endStation, firstOffset),
    pointAt(endStation, secondOffset),
    pointAt(startStation, secondOffset),
  ];
};

export const CadViewport: React.FC<CadViewportProps> = ({
  drawing,
  workArea,
  floorId,
  floors,
  onSelectFloor,
  isLayersPanelVisible,
  onToggleLayersPanel,
  isNavigationPanelVisible,
  onToggleNavigationPanel,
  selectedEntity,
  selectedEntities = [],
  completedElements = [],
  blockedWallEntityIdsByActivity = {},
  wallBoundaryHighlights = [],
  selectedWallBoundary = [],
  pendingTakeoff = null,
  rccTakeoffPreset = null,
  onCancelRccTakeoffPreset,
  onSelectEntity,
  onSelectMultipleEntities,
  onUpdateDrawing,
  onDeleteEntity,
  onOpenClassifyModal,
  onOpenDwgGuide,
  onLoadSample,
  onOpenSmartScan,
  onTakeoffReady,
  onSelectWallBoundary,
  onMountViewportApi,
  rectificationActivity = null,
  onCancelRectificationMode,
  onOpenRaiseTicketModal,
  rectificationTickets = [],
  rectificationTakeoffMode = null,
  onClearRectificationTakeoffMode,
  viewportSubMode = 'completed_takeoff',
  onSelectViewportSubMode,
  wipMarkers = [],
  onUpdateWipMarkers,
  selectedWipActivity = 'Brickwork',
  onSelectWipActivity,
  isRectificationView = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasMeasuredViewportRef = useRef(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  const handleTurnOffWipMarkers = useCallback((markerIds: string[]) => {
    if (!markerIds.length || !onUpdateWipMarkers) return;
    const toTurnOff = new Set(markerIds);
    const updated = wipMarkers.map((m) =>
      toTurnOff.has(m.id) ? { ...m, status: 'turned_off' as const } : m
    );
    onUpdateWipMarkers(updated);
  }, [wipMarkers, onUpdateWipMarkers]);

  // Viewport Transform State
  const [scale, setScale] = useState<number>(30); // pixels per drawing unit
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Box Selection State (AutoCAD Window vs Crossing)
  const [isBoxSelecting, setIsBoxSelecting] = useState<boolean>(false);
  const [boxStart, setBoxStart] = useState<CadPoint | null>(null);
  const [boxCurrent, setBoxCurrent] = useState<CadPoint | null>(null);

  // Tools & Measurement State
  const [activeTool, setActiveTool] = useState<CadTool>('select');
  const [pendingTakeoffMode, setPendingTakeoffMode] = useState<'wall_takeoff' | 'area_takeoff' | null>(
    rccTakeoffPreset ? `${rccTakeoffPreset.mode}_takeoff` : null
  );
  const [activeActivityLayer, setActiveActivityLayer] = useState<ConstructionActivityType>(rccTakeoffPreset ? 'Concrete' : 'Brickwork');
  const [activeRccRibbonGroup, setActiveRccRibbonGroup] = useState<'BBS' | 'Shuttering' | 'Concrete Casting'>('Concrete Casting');
  const [activeRccRibbonElement, setActiveRccRibbonElement] = useState('Footing');
  const [rccRibbonTakeoffSelection, setRccRibbonTakeoffSelection] = useState<{
    element: string;
    category: ConstructionElement['category'];
  } | null>(null);
  const [hoverEntity, setHoverEntity] = useState<CadEntity | null>(null);
  const [wallSelectionMessage, setWallSelectionMessage] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<CadPoint>({ x: 0, y: 0 });
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);
  const snapPoint = snapResult?.point || null;
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [gridEnabled, setGridEnabled] = useState<boolean>(true);

  // Additional Phase 4 Measuring State
  const [continuousPoints, setContinuousPoints] = useState<CadPoint[]>([]);
  const [anglePoints, setAnglePoints] = useState<CadPoint[]>([]);
  const [activeCircleOrArc, setActiveCircleOrArc] = useState<CadEntity | null>(null);
  const [pickedCoordinates, setPickedCoordinates] = useState<{ point: CadPoint; label: string }[]>([]);
  const [areaWallHeight, setAreaWallHeight] = useState<number>(3.0);
  const [activeAreaSummary, setActiveAreaSummary] = useState<{ area: number; perimeter: number } | null>(null);
  const [showMagnifier, setShowMagnifier] = useState<boolean>(true);
  const [mouseScreenPos, setMouseScreenPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Layout Space (Model vs Paper Space)
  const [activeLayout, setActiveLayout] = useState<string>('Model');
  const availableLayouts = drawing?.layouts && drawing.layouts.length > 0 ? drawing.layouts : ['Model'];

  // Text Search State
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Rich Entity Properties Modal/Drawer
  const [isPropertiesOpen, setIsPropertiesOpen] = useState<boolean>(false);
  const [copiedProperty, setCopiedProperty] = useState<string | null>(null);

  // Markups State (Kept completely separate from the CAD drawing geometry)
  const [markups, setMarkups] = useState<CadMarkup[]>([]);
  const [activeMarkupTool, setActiveMarkupTool] = useState<CadMarkupType | null>(null);
  const [markupDraftPoints, setMarkupDraftPoints] = useState<CadPoint[]>([]);
  const [markupColor, setMarkupColor] = useState<string>('#ef4444');
  const [selectedMarkup, setSelectedMarkup] = useState<CadMarkup | null>(null);
  const [pendingMarkupLocation, setPendingMarkupLocation] = useState<CadPoint | null>(null);
  const [textInputDialog, setTextInputDialog] = useState<{
    open: boolean;
    title: string;
    placeholder: string;
    value: string;
    onConfirm: (val: string) => void;
  } | null>(null);

  // Hidden File Inputs for Photo Attachment & Markups JSON Import
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const markupsJsonInputRef = useRef<HTMLInputElement | null>(null);

  // Mobile Bottom Toolbar Tab State
  const [mobileBottomTab, setMobileBottomTab] = useState<'none' | 'draw' | 'measure' | 'layout' | 'toolbox' | 'settings' | 'block_work' | 'wall_care_putty' | 'external_plaster'>('none');
  const [selectedBlockWorkOption, setSelectedBlockWorkOption] = useState<'AAC' | 'BBM' | 'OTHER'>('AAC');
  const [selectedPuttyCoats, setSelectedPuttyCoats] = useState<'1 Coat' | '2 Coat' | '3rd Coat'>('2 Coat');
  const [selectedExternalPlasteringStage, setSelectedExternalPlasteringStage] = useState<'Rough Plastering' | 'Finishing Plastering'>('Rough Plastering');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Drawing Reading Modes
  const [theme, setTheme] = useState<CadTheme>('dark');
  const [lineWeightMultiplier, setLineWeightMultiplier] = useState<number>(1);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const [showCadText, setShowCadText] = useState<boolean>(true);
  const [showMinimap, setShowMinimap] = useState<boolean>(true);
  const [isLayersDropdownOpen, setIsLayersDropdownOpen] = useState<boolean>(false);
  const [isToolsDropdownOpen, setIsToolsDropdownOpen] = useState<boolean>(false);
  const toolsButtonRef = useRef<HTMLButtonElement | null>(null);
  const [toolsDropdownPosition, setToolsDropdownPosition] = useState<{ top: number; left: number } | null>(null);

  const toggleToolsDropdown = () => {
    if (isToolsDropdownOpen) {
      setIsToolsDropdownOpen(false);
      return;
    }

    const bounds = toolsButtonRef.current?.getBoundingClientRect();
    if (!bounds) return;

    setToolsDropdownPosition({
      top: bounds.bottom + 8,
      left: Math.max(8, Math.min(bounds.left, window.innerWidth - 360)),
    });
    setIsToolsDropdownOpen(true);
  };

  // Interactive Measurement Points
  const [distancePoints, setDistancePoints] = useState<CadPoint[]>([]);
  const [areaPoints, setAreaPoints] = useState<CadPoint[]>([]);
  const [takeoffPoints, setTakeoffPoints] = useState<CadPoint[]>([]);
  const [wallTakeoffEntityId, setWallTakeoffEntityId] = useState<string | undefined>(undefined);
  const [wallThicknessEstimate, setWallThicknessEstimate] = useState(0);
  const [lastMeasurement, setLastMeasurement] = useState<string | null>(null);

  // Drawing Units
  const [currentUnit, setCurrentUnit] = useState<DrawingUnit>(drawing?.units || 'm');

  useEffect(() => {
    if (drawing) {
      setCurrentUnit(drawing.units);
    }
  }, [drawing]);

  // World to Screen Transform
  const worldToScreen = useCallback(
    (point: CadPoint, canvasHeight: number): { x: number; y: number } => {
      return {
        x: point.x * scale + offset.x,
        y: canvasHeight - (point.y * scale + offset.y),
      };
    },
    [scale, offset]
  );

  // Screen to World Transform
  const screenToWorld = useCallback(
    (screenX: number, screenY: number, canvasHeight: number): CadPoint => {
      return {
        x: (screenX - offset.x) / scale,
        y: (canvasHeight - screenY - offset.y) / scale,
      };
    },
    [scale, offset]
  );

  // Fit to Screen: Building (Model Cluster) or Full Drawing Extents
  const handleFitExtents = useCallback(
    (target: 'building' | 'all' = 'building') => {
      if (!drawing || !containerRef.current) return;
      const { width: containerWidth, height: containerHeight } = containerRef.current.getBoundingClientRect();
      const bounds = target === 'building' ? getEffectiveModelBounds(drawing) : drawing.bounds;
      const { minX, minY, maxX, maxY, width: docWidth, height: docHeight } = bounds;

      if (docWidth <= 0 || docHeight <= 0) return;

      const padding = 60;
      const availableWidth = Math.max(100, containerWidth - padding * 2);
      const availableHeight = Math.max(100, containerHeight - padding * 2);

      const scaleX = availableWidth / docWidth;
      const scaleY = availableHeight / docHeight;
      const newScale = Math.min(scaleX, scaleY);

      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;

      const newOffsetX = containerWidth / 2 - midX * newScale;
      const newOffsetY = containerHeight / 2 - midY * newScale;

      setScale(newScale);
      setOffset({ x: newOffsetX, y: newOffsetY });
    },
    [drawing]
  );

  // Center Drawing directly at current zoom scale
  const handleCenterDrawing = useCallback(() => {
    if (!drawing || !containerRef.current) return;
    const { width: containerWidth, height: containerHeight } = containerRef.current.getBoundingClientRect();
    const bounds = getEffectiveModelBounds(drawing);
    const { minX, minY, maxX, maxY, width: docWidth, height: docHeight } = bounds;

    if (docWidth <= 0 || docHeight <= 0) return;

    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const newOffsetX = containerWidth / 2 - midX * scale;
    const newOffsetY = containerHeight / 2 - midY * scale;

    setOffset({ x: newOffsetX, y: newOffsetY });
  }, [drawing, scale]);

  // Zoom to arbitrary bounding box with padding
  const zoomToBounds = useCallback(
    (targetBounds: { minX: number; minY: number; maxX: number; maxY: number }) => {
      if (!containerRef.current) return;
      const { width: containerWidth, height: containerHeight } = containerRef.current.getBoundingClientRect();
      const bWidth = Math.max(0.001, targetBounds.maxX - targetBounds.minX);
      const bHeight = Math.max(0.001, targetBounds.maxY - targetBounds.minY);
      const padding = 80;
      const availW = Math.max(100, containerWidth - padding * 2);
      const availH = Math.max(100, containerHeight - padding * 2);
      const newScale = Math.min(availW / bWidth, availH / bHeight);
      const midX = (targetBounds.minX + targetBounds.maxX) / 2;
      const midY = (targetBounds.minY + targetBounds.maxY) / 2;
      const newOffsetX = containerWidth / 2 - midX * newScale;
      const newOffsetY = containerHeight / 2 - midY * newScale;
      setScale(Math.max(0.0001, Math.min(newScale, 50000)));
      setOffset({ x: newOffsetX, y: newOffsetY });
    },
    []
  );

  const zoomToEntity = useCallback(
    (entityId: string) => {
      if (!drawing) return;
      const ent = drawing.entities.find((e) => e.id === entityId);
      if (!ent) return;
      onSelectEntity(ent);
      if (ent.boundingBox) {
        const bw = ent.boundingBox.maxX - ent.boundingBox.minX;
        const bh = ent.boundingBox.maxY - ent.boundingBox.minY;
        const span = Math.hypot(bw, bh);
        const margin = Math.max(0.5, span * 0.5);
        zoomToBounds({
          minX: ent.boundingBox.minX - margin,
          minY: ent.boundingBox.minY - margin,
          maxX: ent.boundingBox.maxX + margin,
          maxY: ent.boundingBox.maxY + margin,
        });
      }
    },
    [drawing, onSelectEntity, zoomToBounds]
  );

  const zoomToLayer = useCallback(
    (layerName: string) => {
      if (!drawing) return;
      const ents = drawing.entities.filter((e) => e.layer === layerName);
      if (ents.length === 0) return;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const e of ents) {
        if (e.boundingBox) {
          minX = Math.min(minX, e.boundingBox.minX);
          minY = Math.min(minY, e.boundingBox.minY);
          maxX = Math.max(maxX, e.boundingBox.maxX);
          maxY = Math.max(maxY, e.boundingBox.maxY);
        }
      }
      if (minX !== Infinity) {
        const margin = Math.max(0.5, Math.hypot(maxX - minX, maxY - minY) * 0.1);
        zoomToBounds({
          minX: minX - margin,
          minY: minY - margin,
          maxX: maxX + margin,
          maxY: maxY + margin,
        });
      }
    },
    [drawing, zoomToBounds]
  );

  const isolateLayer = useCallback(
    (layerName: string) => {
      if (!drawing) return;
      const currentLayers = drawing.layers;
      const otherVisibleCount = Object.entries(currentLayers).filter(([k, v]) => k !== layerName && v.visible).length;
      const isolate = otherVisibleCount > 0;
      const updatedLayers = { ...currentLayers };
      for (const [k, v] of Object.entries(currentLayers)) {
        updatedLayers[k] = { ...v, visible: isolate ? k === layerName : true };
      }
      onUpdateDrawing({ ...drawing, layers: updatedLayers });
    },
    [drawing, onUpdateDrawing]
  );

  useEffect(() => {
    if (onMountViewportApi) {
      onMountViewportApi({
        zoomToLayer,
        zoomToEntity,
        isolateLayer,
        handleFitExtents,
      });
    }
  }, [onMountViewportApi, zoomToLayer, zoomToEntity, isolateLayer, handleFitExtents]);

  const isEntityInActiveLayout = useCallback(
    (ent: CadEntity): boolean => {
      const isPaper = Boolean(ent.raw && (ent.raw.inPaperSpace || ent.raw.paperSpace === 1));
      if (activeLayout === 'Model') {
        return !isPaper;
      }
      if (ent.raw?.layout) {
        return ent.raw.layout.toLowerCase() === activeLayout.toLowerCase();
      }
      return isPaper;
    },
    [activeLayout]
  );

  // Text entities and search results
  const textEntities = React.useMemo(() => {
    if (!drawing) return [];
    return drawing.entities.filter((e) => {
      const txt = e.text || e.raw?.text || '';
      return txt.trim().length > 0;
    });
  }, [drawing]);

  const searchResults = React.useMemo(() => {
    if (!searchQuery.trim()) return textEntities;
    const q = searchQuery.toLowerCase();
    return textEntities.filter((e) => {
      const t = (e.text || e.raw?.text || '').toLowerCase();
      const l = (e.layer || '').toLowerCase();
      const h = (e.handle || '').toLowerCase();
      return t.includes(q) || l.includes(q) || h.includes(q);
    });
  }, [textEntities, searchQuery]);

  const handleExportAllText = useCallback(() => {
    if (!drawing || textEntities.length === 0) return;
    const lines = [
      `=== CAD DRAWING TEXT EXTRACTION ===`,
      `File: ${drawing.fileName}`,
      `Total Text Entities: ${textEntities.length}`,
      `Date: ${new Date().toLocaleString()}`,
      `----------------------------------------`,
      `HANDLE\tLAYER\tTYPE\tX\tY\tTEXT`,
    ];
    for (const ent of textEntities) {
      const x = ent.startPoint?.x ?? 0;
      const y = ent.startPoint?.y ?? 0;
      const txt = (ent.text || ent.raw?.text || '').replace(/\r?\n/g, ' ');
      lines.push(`${ent.handle || 'N/A'}\t${ent.layer}\t${ent.type}\t${x.toFixed(3)}\t${y.toFixed(3)}\t${txt}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${drawing.fileName.replace(/\.[^/.]+$/, '')}_extracted_text.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [drawing, textEntities]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsPropertiesOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (drawing) {
      handleFitExtents('building');
    }
  }, [drawing?.id, handleFitExtents]);


  // Snapping logic with Endpoint, Midpoint, Center, Intersection, and Nearest snapping
  const findSnapPoint = useCallback(
    (worldP: CadPoint): SnapResult | null => {
      if (!drawing || !snapEnabled) return null;
      const snapThresholdWorld = 14 / scale;
      let closest: SnapResult | null = null;
      let minDistance = snapThresholdWorld;

      // Candidate entities from spatial index if available
      const candidates: CadEntity[] = drawing.spatialIndex
        ? Array.from(queryPoint(drawing.spatialIndex, worldP.x, worldP.y, snapThresholdWorld * 2))
            .map((idx) => drawing.entities[idx])
            .filter(Boolean)
        : drawing.entities;

      const activeCandidates = candidates.filter(
        (ent) => drawing.layers[ent.layer]?.visible && isEntityInActiveLayout(ent)
      );

      const segments: [CadPoint, CadPoint][] = [];

      for (const ent of activeCandidates) {
        // Endpoints & vertices
        if (ent.vertices) {
          for (const v of ent.vertices) {
            const d = distanceBetween(worldP, v);
            if (d < minDistance) {
              minDistance = d;
              closest = { point: v, type: 'endpoint', label: 'Endpoint', distance: d };
            }
          }
          // Midpoints along polyline segments
          const count = ent.vertices.length;
          for (let j = 0; j < (ent.isClosed ? count : count - 1); j++) {
            const p1 = ent.vertices[j];
            const p2 = ent.vertices[(j + 1) % count];
            segments.push([p1, p2]);
            const mid = midpoint(p1, p2);
            const d = distanceBetween(worldP, mid);
            if (d < minDistance) {
              minDistance = d;
              closest = { point: mid, type: 'midpoint', label: 'Midpoint', distance: d };
            }
          }
        } else if (ent.startPoint && ent.endPoint) {
          segments.push([ent.startPoint, ent.endPoint]);
          const d1 = distanceBetween(worldP, ent.startPoint);
          if (d1 < minDistance) {
            minDistance = d1;
            closest = { point: ent.startPoint, type: 'endpoint', label: 'Endpoint', distance: d1 };
          }
          const d2 = distanceBetween(worldP, ent.endPoint);
          if (d2 < minDistance) {
            minDistance = d2;
            closest = { point: ent.endPoint, type: 'endpoint', label: 'Endpoint', distance: d2 };
          }
          const mid = midpoint(ent.startPoint, ent.endPoint);
          const dm = distanceBetween(worldP, mid);
          if (dm < minDistance) {
            minDistance = dm;
            closest = { point: mid, type: 'midpoint', label: 'Midpoint', distance: dm };
          }
        }

        // Centers for CIRCLE and ARC
        if (ent.center) {
          const d = distanceBetween(worldP, ent.center);
          if (d < minDistance) {
            minDistance = d;
            closest = { point: ent.center, type: 'center', label: 'Center', distance: d };
          }
        }
      }

      // Check Intersections between candidate segments
      if (segments.length >= 2) {
        for (let i = 0; i < Math.min(segments.length, 30); i++) {
          for (let j = i + 1; j < Math.min(segments.length, 30); j++) {
            const inter = segmentIntersection(segments[i][0], segments[i][1], segments[j][0], segments[j][1]);
            if (inter) {
              const d = distanceBetween(worldP, inter);
              if (d < minDistance) {
                minDistance = d;
                closest = { point: inter, type: 'intersection', label: 'Intersection', distance: d };
              }
            }
          }
        }
      }

      // Nearest point on candidate segments if within nearest threshold
      if (!closest || closest.type === 'nearest') {
        const nearestThreshold = 8 / scale;
        for (const [s1, s2] of segments) {
          const res = closestPointOnSegment(worldP, s1, s2);
          if (res.dist < nearestThreshold && (!closest || res.dist < (closest.distance || Infinity))) {
            closest = { point: res.point, type: 'nearest', label: 'Nearest', distance: res.dist };
          }
        }
      }

      return closest;
    },
    [drawing, snapEnabled, scale, isEntityInActiveLayout]
  );

  // Hit-testing single entity (accelerated with spatial index)
  const getEntityAt = useCallback(
    (worldP: CadPoint, isEligible: (entity: CadEntity) => boolean = () => true): CadEntity | null => {
      if (!drawing) return null;
      const threshold = 10 / scale;

      const candidates: CadEntity[] = drawing.spatialIndex
        ? Array.from(queryPoint(drawing.spatialIndex, worldP.x, worldP.y, threshold))
            .map((idx) => drawing.entities[idx])
            .filter(Boolean)
        : drawing.entities;

      for (let i = candidates.length - 1; i >= 0; i--) {
        const ent = candidates[i];
        if (!drawing.layers[ent.layer]?.visible) continue;
        if (!isEntityInActiveLayout(ent)) continue;
        if (!isEligible(ent)) continue;

        if (ent.type === 'POINT' && ent.startPoint) {
          const dist = distanceBetween(worldP, ent.startPoint);
          if (dist <= threshold * 1.5) return ent;
        } else if (ent.type === 'LINE' && ent.startPoint && ent.endPoint) {
          const dist = pointToSegmentDistance(worldP, ent.startPoint, ent.endPoint);
          if (dist <= threshold) return ent;
        } else if ((ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') && ent.vertices) {
          const count = ent.vertices.length;
          for (let j = 0; j < (ent.isClosed ? count : count - 1); j++) {
            const p1 = ent.vertices[j];
            const p2 = ent.vertices[(j + 1) % count];
            const dist = pointToSegmentDistance(worldP, p1, p2);
            if (dist <= threshold) return ent;
          }
        } else if (ent.type === 'CIRCLE' && ent.center && ent.radius !== undefined) {
          const d = distanceBetween(worldP, ent.center);
          if (Math.abs(d - ent.radius) <= threshold || d <= ent.radius) return ent;
        } else if (ent.type === 'ARC' && ent.center && ent.radius !== undefined) {
          const d = distanceBetween(worldP, ent.center);
          if (Math.abs(d - ent.radius) <= threshold) return ent;
        } else if ((ent.type === 'SOLID' || ent.type === 'HATCH') && ent.vertices) {
          const count = ent.vertices.length;
          for (let j = 0; j < count; j++) {
            const p1 = ent.vertices[j];
            const p2 = ent.vertices[(j + 1) % count];
            const dist = pointToSegmentDistance(worldP, p1, p2);
            if (dist <= threshold) return ent;
          }
        } else if ((ent.type === 'TEXT' || ent.type === 'MTEXT') && ent.startPoint) {
          const d = distanceBetween(worldP, ent.startPoint);
          if (d <= threshold * 3) return ent;
        }
      }
      return null;
    },
    [drawing, scale]
  );

  // Color theme palettes
  const themeColors = {
    dark: {
      bg: '#030405',
      grid: '#1e293b40',
      axis: '#334155',
      defaultLine: '#94a3b8',
      text: '#e2e8f0',
      selection: '#22d3ee',
      hover: '#f59e0b',
    },
    blueprint: {
      bg: '#081b29',
      grid: '#10375460',
      axis: '#134e78',
      defaultLine: '#38bdf8',
      text: '#e0f2fe',
      selection: '#facc15',
      hover: '#4ade80',
    },
    paper: {
      bg: '#ffffff',
      grid: '#e2e8f080',
      axis: '#cbd5e1',
      defaultLine: '#0f172a',
      text: '#0f172a',
      selection: '#0284c7',
      hover: '#d97706',
    },
  }[theme];

  // Main Render Loop
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.font = '500 100px "JetBrains Mono", monospace';
    const capSampleAscent = ctx.measureText('H').actualBoundingBoxAscent;
    const textCapRatio =
      Number.isFinite(capSampleAscent) && capSampleAscent > 30 && capSampleAscent <= 100
        ? capSampleAscent / 100
        : 0.73;

    // Clear Canvas with selected theme background
    ctx.fillStyle = themeColors.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle CAD Grid (scale-adaptive to guarantee high performance and clean spacing)
    if (gridEnabled) {
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = themeColors.grid;

      const targetPixels = 50;
      const rawWorldStep = targetPixels / Math.max(1e-9, scale);
      const power = Math.pow(10, Math.floor(Math.log10(Math.max(1e-8, rawWorldStep))));
      const normalized = rawWorldStep / power;
      let stepMultiplier = 1;
      if (normalized > 5) stepMultiplier = 10;
      else if (normalized > 2) stepMultiplier = 5;
      else if (normalized > 1) stepMultiplier = 2;
      const gridStepWorld = stepMultiplier * power;
      const gridStepScreen = gridStepWorld * scale;

      if (gridStepScreen >= 20) {
        const startX = ((offset.x % gridStepScreen) + gridStepScreen) % gridStepScreen;
        for (let x = startX; x < width; x += gridStepScreen) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }

        const startY = (((height - offset.y) % gridStepScreen) + gridStepScreen) % gridStepScreen;
        for (let y = startY; y < height; y += gridStepScreen) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (!drawing) {
      ctx.fillStyle = theme === 'paper' ? '#64748b' : '#94a3b8';
      ctx.font = '14px Plus Jakarta Sans, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No CAD drawing loaded. Upload a DXF file or load sample floor plan.', width / 2, height / 2);
      return;
    }

    const completedCadEntityIds = new Set<string>();
    const completedFootprints: CadPoint[][] = [];
    const completedLinePaths: CadPoint[][] = [];
    const isLineOnlyFinishActivity = lineOnlyFinishActivities.includes(activeActivityLayer);
    const savedWallStatusByEntity = new Map<string, DPRRecord['status']>();

    if (viewportSubMode !== 'wip_viewport') {
      wallBoundaryHighlights.filter((highlight) => highlight.activity === activeActivityLayer).forEach(({ entityIds, status }) => {
        entityIds.forEach((entityId) => savedWallStatusByEntity.set(entityId, status));
      });

      completedElements.forEach((element) => {
        if (!element.completedActivities?.includes(activeActivityLayer)) return;
        if (isLineOnlyFinishActivity) {
          if (element.cadHighlightGeometry && element.cadHighlightGeometry.length >= 2) {
            completedLinePaths.push(element.cadHighlightGeometry);
          } else if (element.cadEntityId) {
            completedCadEntityIds.add(element.cadEntityId);
          }
          return;
        }
        if (element.cadHighlightGeometry && element.cadHighlightGeometry.length >= 3) {
          completedFootprints.push(element.cadHighlightGeometry);
          return;
        }

        if (element.category === 'Wall' && element.cadBoundaryEntityIds?.length) return;

        if (element.category === 'Wall' && element.cadEntityId) {
          const sourceEntity = drawing.entities.find((entity) => entity.id === element.cadEntityId);
          const thickness = (element.siteWidth || element.siteThickness || 0.23) / getUnitScaleFactor(drawing.units);
          const footprints = sourceEntity
            ? entitySegments(sourceEntity).map(([start, end]) => createWallFootprint(start, end, thickness)).filter((points) => points.length === 4)
            : [];
          if (footprints.length) {
            completedFootprints.push(...footprints);
            return;
          }
        }

        if (element.cadEntityId) completedCadEntityIds.add(element.cadEntityId);
      });

      completedFootprints.forEach((footprint) => {
        ctx.save();
        ctx.beginPath();
        footprint.forEach((point, index) => {
          const screenPoint = worldToScreen(point, height);
          if (index === 0) ctx.moveTo(screenPoint.x, screenPoint.y);
          else ctx.lineTo(screenPoint.x, screenPoint.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      completedLinePaths.forEach((path) => {
        ctx.save();
        ctx.beginPath();
        path.forEach((point, index) => {
          const screenPoint = worldToScreen(point, height);
          if (index === 0) ctx.moveTo(screenPoint.x, screenPoint.y);
          else ctx.lineTo(screenPoint.x, screenPoint.y);
        });
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.shadowColor = '#4ade80';
        ctx.shadowBlur = 4;
        ctx.stroke();
        ctx.restore();
      });

      if (pendingTakeoff?.highlightGeometry && pendingTakeoff.highlightGeometry.length >= 2) {
        ctx.save();
        ctx.beginPath();
        pendingTakeoff.highlightGeometry.forEach((point, index) => {
          const screenPoint = worldToScreen(point, height);
          if (index === 0) ctx.moveTo(screenPoint.x, screenPoint.y);
          else ctx.lineTo(screenPoint.x, screenPoint.y);
        });
        ctx.strokeStyle = pendingTakeoff.mode === 'wall' ? '#22d3ee' : '#34d399';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (!pendingTakeoff.isContinuousPath) {
          ctx.closePath();
          ctx.fillStyle = pendingTakeoff.mode === 'wall' ? 'rgba(34, 211, 238, 0.24)' : 'rgba(52, 211, 153, 0.18)';
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Viewport Frustum Culling via Spatial Index
    const vMin = screenToWorld(-50, height + 50, height);
    const vMax = screenToWorld(width + 50, -50, height);
    const vMinX = Math.min(vMin.x, vMax.x);
    const vMaxX = Math.max(vMin.x, vMax.x);
    const vMinY = Math.min(vMin.y, vMax.y);
    const vMaxY = Math.max(vMin.y, vMax.y);

    const visibleEntities: CadEntity[] = (drawing.spatialIndex && drawing.entities.length > 250)
      ? Array.from(queryViewport(drawing.spatialIndex, vMinX, vMinY, vMaxX, vMaxY))
          .map((i) => drawing.entities[i])
          .filter(Boolean)
      : drawing.entities;

    // Render CAD Entities
    visibleEntities.forEach((ent) => {
      const layer = drawing.layers[ent.layer];
      if (layer && !layer.visible) return;
      if (!isEntityInActiveLayout(ent)) return;

      const isSelected = selectedEntity?.id === ent.id || selectedEntities.some((e) => e.id === ent.id);
      const isHovered = hoverEntity?.id === ent.id;
      const isCompleted = completedCadEntityIds.has(ent.id);

      ctx.save();

      const baseWeight = (ent.lineWeight || 1.2) * lineWeightMultiplier;

      if (isSelected) {
        ctx.strokeStyle = themeColors.selection;
        ctx.lineWidth = Math.max(3, baseWeight * 2);
        ctx.shadowColor = themeColors.selection;
        ctx.shadowBlur = 6;
      } else if (isHovered) {
        ctx.strokeStyle = themeColors.hover;
        ctx.lineWidth = Math.max(2.2, baseWeight * 1.5);
      } else if (isCompleted) {
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = Math.max(2.5, baseWeight * 1.8);
        ctx.shadowColor = '#4ade80';
        ctx.shadowBlur = 4;
      } else {
        // Priority: Layer live color -> Entity override color -> Theme default
        let strokeColor = layer?.color || ent.color || themeColors.defaultLine;
        if (theme === 'paper') {
          if (strokeColor === '#F8FAFC' || strokeColor === '#FFFFFF' || strokeColor.toLowerCase() === '#ffffff') {
            strokeColor = '#1e293b';
          }
        } else if (theme === 'dark' || theme === 'blueprint') {
          if (strokeColor === '#000000' || strokeColor === '#0f172a' || strokeColor.toLowerCase() === '#000000') {
            strokeColor = '#f8fafc';
          }
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(0.8, baseWeight);
      }

      // Linetype dash pattern support
      const ltName = (ent.lineTypeName || layer?.lineTypeName || 'CONTINUOUS').toUpperCase();
      const lt = drawing.linetypes?.[ltName];
      if (lt && lt.pattern && lt.pattern.length > 0) {
        const dashScreen = lt.pattern.map((p) => Math.max(1, Math.abs(p) * scale * 0.05));
        ctx.setLineDash(dashScreen);
      } else {
        ctx.setLineDash([]);
      }

      switch (ent.type) {
        case 'POINT': {
          if (ent.startPoint) {
            const p = worldToScreen(ent.startPoint, height);
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = ctx.strokeStyle;
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x + 4, p.y);
            ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y + 4);
            ctx.stroke();
          }
          break;
        }

        case 'LINE': {
          if (ent.startPoint && ent.endPoint) {
            const p1 = worldToScreen(ent.startPoint, height);
            const p2 = worldToScreen(ent.endPoint, height);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();

            // Dimension Annotation Overlay
            if (showDimensions && ent.length && ent.length > 1.2 && scale > 18) {
              const midX = (p1.x + p2.x) / 2;
              const midY = (p1.y + p2.y) / 2;
              ctx.save();
              ctx.setLineDash([]);
              ctx.fillStyle = theme === 'paper' ? '#475569' : '#38bdf8';
              ctx.font = '10px JetBrains Mono, monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.fillText(`${ent.length.toFixed(2)}${currentUnit}`, midX, midY - 2);
              ctx.restore();
            }
          }
          break;
        }

        case 'HATCH': {
          const hatchLoops = ent.hatchLoops?.length ? ent.hatchLoops : ent.vertices ? [ent.vertices] : [];
          if (hatchLoops.length && hatchLoops.every((loop) => loop.length >= 3)) {
            const screenLoops = hatchLoops.map((loop) => loop.map((point) => worldToScreen(point, height)));
            ctx.beginPath();
            for (const loop of screenLoops) {
              ctx.moveTo(loop[0].x, loop[0].y);
              for (let i = 1; i < loop.length; i++) ctx.lineTo(loop[i].x, loop[i].y);
              ctx.closePath();
            }
            const hatchFill = layer?.color || ent.color || '#64748B';
            const fillColor = hatchFill.startsWith('#') && hatchFill.length === 7 ? hatchFill : '#64748B';
            ctx.save();
            ctx.globalAlpha = ent.hatchSolid ? 0.48 : 0.16;
            ctx.fillStyle = fillColor;
            if (SHOW_HATCH_FILLS) ctx.fill('evenodd');

            ctx.clip('evenodd');
            if (SHOW_HATCH_PATTERNS) {
              const hatchLoopsWorld = hatchLoops.map((loop) => loop.map((point) => ({ x: point.x, y: point.y })));
              const bbox = ent.boundingBox;
              const hatchPrimitive: ClippableHatchPrimitive = {
                solid: Boolean(ent.hatchSolid),
                loops: hatchLoopsWorld,
                bbox: bbox ? {
                  minX: bbox.minX,
                  minY: bbox.minY,
                  maxX: bbox.maxX,
                  maxY: bbox.maxY,
                } : {
                  minX: Math.min(...hatchLoopsWorld.flat().map((point) => point.x)),
                  minY: Math.min(...hatchLoopsWorld.flat().map((point) => point.y)),
                  maxX: Math.max(...hatchLoopsWorld.flat().map((point) => point.x)),
                  maxY: Math.max(...hatchLoopsWorld.flat().map((point) => point.y)),
                },
                hatchStyle: ent.hatchStyle ?? 0,
                patternName: ent.hatchPatternName ?? 'SOLID',
                patternScale: ent.hatchScale ?? 1,
                patternAngleDeg: ent.hatchAngle ?? 0,
                patternLines: (ent.hatchPatternLines || []).map((line) => ({
                  angleDeg: line.angle,
                  baseX: line.origin.x,
                  baseY: line.origin.y,
                  offsetX: line.offset.x,
                  offsetY: line.offset.y,
                  dashes: line.dashes,
                })),
              };
              ctx.globalAlpha = theme === 'paper' ? 0.72 : 0.9;
              ctx.strokeStyle = hatchFill;
              ctx.lineWidth = Math.max(0.7, Math.min(1.4, scale * 0.018));
              const worldLeft = screenToWorld(0, height, height).x;
              const worldRight = screenToWorld(width, height, height).x;
              const worldBottom = screenToWorld(0, height, height).y;
              const worldTop = screenToWorld(0, 0, height).y;
              const segments = generateClippedHatchPatternSegments(
                hatchPrimitive,
                { minX: worldLeft, minY: worldBottom, maxX: worldRight, maxY: worldTop },
                scale,
                5
              );
              ctx.setLineDash([]);
              ctx.beginPath();
              for (const [a, b] of segments) {
                const screenA = worldToScreen(a, height);
                const screenB = worldToScreen(b, height);
                ctx.moveTo(screenA.x, screenA.y);
                ctx.lineTo(screenB.x, screenB.y);
              }
              ctx.stroke();
            }

            ctx.restore();
            ctx.beginPath();
            for (const loop of screenLoops) {
              ctx.moveTo(loop[0].x, loop[0].y);
              for (let i = 1; i < loop.length; i++) ctx.lineTo(loop[i].x, loop[i].y);
              ctx.closePath();
            }
            ctx.stroke();
          }
          break;
        }

        case 'LWPOLYLINE':
        case 'POLYLINE': {
          if (ent.vertices && ent.vertices.length > 0) {
            const screenVertices = ent.vertices.map((vertex) => worldToScreen(vertex, height));
            ctx.beginPath();
            const first = screenVertices[0];
            ctx.moveTo(first.x, first.y);
            for (let i = 1; i < screenVertices.length; i++) {
              const p = screenVertices[i];
              ctx.lineTo(p.x, p.y);
            }
            if (ent.isClosed) {
              ctx.closePath();
              if (isSelected || isCompleted) {
                ctx.fillStyle = isCompleted ? 'rgba(74, 222, 128, 0.2)' : theme === 'paper' ? '#0284c720' : '#06b6d415';
                ctx.fill();
              }
            }
            ctx.beginPath();
            ctx.moveTo(first.x, first.y);
            for (let i = 1; i < screenVertices.length; i++) {
              ctx.lineTo(screenVertices[i].x, screenVertices[i].y);
            }
            if (ent.isClosed) ctx.closePath();
            ctx.stroke();

            // Dimension Area Tag in Centroid
            if (showDimensions && ent.isClosed && ent.area && ent.area > 2.0 && scale > 16) {
              const c = polygonCentroid(ent.vertices);
              const cs = worldToScreen(c, height);
              ctx.save();
              ctx.setLineDash([]);
              ctx.fillStyle = theme === 'paper' ? '#0f766e' : '#34d399';
              ctx.font = 'bold 10px JetBrains Mono, monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(`${ent.area.toFixed(1)}${currentUnit}²`, cs.x, cs.y);
              ctx.restore();
            }
          }
          break;
        }

        case 'CIRCLE': {
          if (ent.center && ent.radius !== undefined) {
            const c = worldToScreen(ent.center, height);
            const r = ent.radius * scale;
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
            if (isSelected) {
              ctx.fillStyle = '#06b6d415';
              ctx.fill();
            }
            ctx.stroke();
          }
          break;
        }

        case 'ARC': {
          if (ent.center && ent.radius !== undefined && ent.startAngle !== undefined && ent.endAngle !== undefined) {
            const c = worldToScreen(ent.center, height);
            const r = ent.radius * scale;
            const canvasStartAngle = -ent.endAngle;
            const canvasEndAngle = -ent.startAngle;
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, canvasStartAngle, canvasEndAngle);
            ctx.stroke();
          }
          break;
        }

        case 'SOLID':
        case 'TRACE': {
          if (ent.vertices && ent.vertices.length >= 3) {
            ctx.beginPath();
            const first = worldToScreen(ent.vertices[0], height);
            ctx.moveTo(first.x, first.y);
            for (let i = 1; i < ent.vertices.length; i++) {
              const p = worldToScreen(ent.vertices[i], height);
              ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            const solidFillColor = layer?.color || ent.color || '#f59e0b';
            ctx.fillStyle = solidFillColor.startsWith('#') && solidFillColor.length === 7 ? `${solidFillColor}40` : solidFillColor;
            ctx.fill();
            ctx.stroke();
          }
          break;
        }

        case 'TEXT':
        case 'MTEXT': {
          if (ent.startPoint && ent.text && (showCadText || isSelected)) {
            const textAlignment = getStoredTextAlignment(ent);
            const pxSize = (ent.textHeight || 1.0) * scale;
            if (pxSize < 1.1 && !isSelected) {
              break;
            }
            const p = worldToScreen(ent.startPoint, height);
            const textFillColor = theme === 'paper' ? '#0f172a' : (layer?.color || ent.color || themeColors.text);
            const capPx = Math.min(pxSize, 200);
            const emPx = capPx / textCapRatio;

            ctx.save();
            ctx.setLineDash([]);
            ctx.translate(p.x, p.y);
            if (ent.textRotation) {
              ctx.rotate((-ent.textRotation * Math.PI) / 180);
            }
            ctx.fillStyle = textFillColor;
            ctx.font = `500 ${emPx}px "JetBrains Mono", monospace`;
            ctx.textBaseline = 'alphabetic';
            ctx.textAlign = textAlignment.horizontal;

            const lines = ent.text.split('\n');
            const lineStep = capPx * 1.28 * (ent.textLineSpacingFactor || 1);
            let startY = 0;
            if (textAlignment.vertical === 'top') {
              startY = capPx;
            } else if (textAlignment.vertical === 'middle') {
              startY = capPx * 0.5 - ((lines.length - 1) * lineStep) * 0.5;
            } else if (textAlignment.vertical === 'bottom') {
              startY = -((lines.length - 1) * lineStep);
            }

            if (Math.abs(ent.textObliqueAngle || 0) > 0.05) {
              const obliqueRad = (ent.textObliqueAngle || 0) * Math.PI / 180;
              ctx.transform(1, 0, -Math.tan(obliqueRad), 1, 0, 0);
            }

            if (ent.textFitWidth && ent.textFitWidth > 0 && lines.length === 1) {
              const targetPx = ent.textFitWidth * scale;
              const measured = ctx.measureText(lines[0]).width;
              if (measured > 0.5) {
                ctx.scale(targetPx / measured, 1);
              }
            } else {
              const cadWidthScale = textCapRatio * (0.62 / 0.6) * textAlignment.widthFactor;
              if (Math.abs(cadWidthScale - 1) > 1e-3) {
                ctx.scale(cadWidthScale, 1);
              }
            }

            lines.forEach((line, lineIdx) => {
              ctx.fillText(line, 0, startY + lineIdx * lineStep);
            });
            ctx.restore();
          }
          break;
        }

        case 'DIMENSION': {
          if (ent.startPoint && ent.endPoint) {
            const p1 = worldToScreen(ent.startPoint, height);
            const p2 = worldToScreen(ent.endPoint, height);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            if (ent.text) {
              ctx.fillStyle = '#38bdf8';
              ctx.font = '10px JetBrains Mono, monospace';
              ctx.fillText(ent.text, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 4);
            }
          }
          break;
        }
      }

      ctx.restore();
    });

    const drawHatchedPolygon = (
      points: { x: number; y: number }[],
      fillColor: string,
      hatchColor: string,
      outlineColor: string,
      lineWidth: number
    ) => {
      if (points.length < 3) return;
      const minX = Math.min(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y));
      const maxX = Math.max(...points.map((point) => point.x));
      const maxY = Math.max(...points.map((point) => point.y));

      ctx.save();
      ctx.beginPath();
      points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.clip();

      if (SHOW_HATCH_PATTERNS) {
        ctx.beginPath();
        const hatchSpacing = 9;
        for (let x = minX - (maxY - minY); x <= maxX; x += hatchSpacing) {
          ctx.moveTo(x, maxY);
          ctx.lineTo(x + (maxY - minY), minY);
        }
        ctx.strokeStyle = hatchColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
      ctx.closePath();
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.restore();
    };

    const drawBoundaryOverlay = (entityIds: Set<string>, color: string, lineWidth: number, fillColor?: string, fallbackThickness?: number) => {
      if (fillColor) {
        const footprint = getWallBoundaryFootprint(drawing, entityIds, fallbackThickness);
        if (footprint.length) {
          drawHatchedPolygon(footprint.map((point) => worldToScreen(point, height)), fillColor, color, color, lineWidth);
          return;
        }
      }

      drawing.entities.forEach((entity) => {
        if (!entityIds.has(entity.id) || !drawing.layers[entity.layer]?.visible) return;
        ctx.save();
        ctx.beginPath();
        if (entity.startPoint && entity.endPoint) {
          const start = worldToScreen(entity.startPoint, height);
          const end = worldToScreen(entity.endPoint, height);
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
        } else if (entity.vertices?.length) {
          entity.vertices.forEach((vertex, index) => {
            const point = worldToScreen(vertex, height);
            if (index === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
          });
          if (entity.isClosed) ctx.closePath();
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      });
    };

    if (viewportSubMode !== 'wip_viewport') {
      const blockworkStageByWall = new Map<string, { entityIds: string[]; stage: BlockworkProgress['stage']; thickness?: number; highlightGeometry?: CadPoint[] }>();
      wallBoundaryHighlights
        .filter((highlight) => highlight.activity === 'Brickwork' && highlight.stage)
        .forEach((highlight) => {
          const key = [...highlight.entityIds].sort().join('|');
          const previous = blockworkStageByWall.get(key);
          const stageRank = { lower: 0, sill_band: 1, upper: 2 };
          if (!previous || stageRank[highlight.stage!] > stageRank[previous.stage]) {
            blockworkStageByWall.set(key, {
              entityIds: highlight.entityIds,
              stage: highlight.stage!,
              thickness: highlight.thickness,
              highlightGeometry: highlight.highlightGeometry || previous?.highlightGeometry,
            });
          }
        });

      wallBoundaryHighlights.filter((highlight) =>
        highlight.activity === activeActivityLayer && !(highlight.activity === 'Brickwork' && highlight.stage)
      ).forEach(({ entityIds, status, thickness, highlightGeometry }) => {
        const ids = new Set(entityIds);
        const isLineOnly = isLineOnlyFinishActivity;
        const strokeColor = status === 'Not Started' ? '#60a5fa' : status === 'In Progress' ? '#f59e0b' : '#22c55e';
        const fillColor = isLineOnly ? undefined : (status === 'Not Started' ? 'rgba(96, 165, 250, 0.55)' : status === 'In Progress' ? 'rgba(245, 158, 11, 0.58)' : 'rgba(34, 197, 94, 0.6)');

        if (highlightGeometry && highlightGeometry.length >= 3) {
          drawHatchedPolygon(highlightGeometry.map((point) => worldToScreen(point, height)), fillColor || 'rgba(96, 165, 250, 0.55)', strokeColor, strokeColor, 3.2);
          return;
        }
        if (highlightGeometry && highlightGeometry.length === 2) {
          const wallRect = createWallRectangle(highlightGeometry[0], highlightGeometry[1], 0, thickness || 0.23);
          drawHatchedPolygon(wallRect.map((point) => worldToScreen(point, height)), fillColor || 'rgba(96, 165, 250, 0.55)', strokeColor, strokeColor, 3.2);
          return;
        }

        drawBoundaryOverlay(ids, strokeColor, 3, fillColor, thickness);
      });
      if (activeActivityLayer === 'Brickwork') {
        blockworkStageByWall.forEach(({ entityIds, stage, thickness, highlightGeometry }) => {
          const color = getBlockworkStageColor(stage);
          const fill = stage === 'lower' ? 'rgba(245, 158, 11, 0.34)' : stage === 'sill_band' ? 'rgba(56, 189, 248, 0.34)' : 'rgba(34, 197, 94, 0.34)';
          if (highlightGeometry && highlightGeometry.length >= 3) {
            drawHatchedPolygon(highlightGeometry.map((point) => worldToScreen(point, height)), fill, color, color, 3.5);
            return;
          }
          if (highlightGeometry && highlightGeometry.length === 2) {
            const wallRect = createWallRectangle(highlightGeometry[0], highlightGeometry[1], 0, thickness || 0.23);
            drawHatchedPolygon(wallRect.map((point) => worldToScreen(point, height)), fill, color, color, 3.5);
            return;
          }
          drawBoundaryOverlay(new Set(entityIds), color, 3.5, fill, thickness);
        });
      }
      drawBoundaryOverlay(
        new Set(selectedWallBoundary.map((entity) => entity.id).filter((id) => !savedWallStatusByEntity.has(id))),
        '#22d3ee',
        3.5,
        'rgba(34, 211, 238, 0.55)'
      );
    }

    // Draw visual CAD highlights for Rectification Tickets (Red for Open, Green for Completed)
    // Kept separate: Only shown in rectification mode/view, not polluting regular takeoff or WIP drawings
    const showRectificationHighlights = Boolean(rectificationActivity) || Boolean(isRectificationView);
    if (showRectificationHighlights) {
      (rectificationTickets || [])
        .filter((ticket) => ticket.floorId === floorId)
        .forEach((ticket) => {
          const isTicketOpen = ticket.status === 'Open';
          const strokeColor = isTicketOpen ? '#f43f5e' : '#10b981';
          const fillColor = isTicketOpen ? 'rgba(244, 63, 94, 0.40)' : 'rgba(16, 185, 129, 0.40)';

          if (ticket.cadHighlightGeometry && ticket.cadHighlightGeometry.length >= 3) {
            drawHatchedPolygon(
              ticket.cadHighlightGeometry.map((point) => worldToScreen(point, height)),
              fillColor,
              strokeColor,
              strokeColor,
              3.5
            );
          } else if (ticket.wallBoundaryEntityIds && ticket.wallBoundaryEntityIds.length > 0) {
            drawBoundaryOverlay(new Set(ticket.wallBoundaryEntityIds), strokeColor, 3.5, fillColor);
          } else if (ticket.cadEntityId) {
            drawBoundaryOverlay(new Set([ticket.cadEntityId]), strokeColor, 3.5, fillColor);
          }
        });
    }

    // Draw Work in Progress (WIP) Google Maps Red Pins with activity label and 5000mm cutoff zone
    const activeFloorWipMarkers = (wipMarkers || []).filter(
      (marker) => marker.floorId === floorId && marker.status !== 'turned_off'
    );
    activeFloorWipMarkers.forEach((marker) => {
      const screenPos = worldToScreen(marker.position, height);
      drawWipMarker(
        ctx,
        marker,
        screenPos,
        scale,
        getUnitScaleFactor(currentUnit),
        viewportSubMode === 'wip_viewport'
      );
    });

    const isContinuousWallPath = activeTool === 'wall_takeoff' && continuousWallTakeoffActivities.includes(activeActivityLayer);
    if (isContinuousWallPath && takeoffPoints.length > 0) {
      const excludedWallEntityIds = new Set(blockedWallEntityIdsByActivity[activeActivityLayer] || []);
      const cursorWallPoint = projectPointToWallLine(drawing, snapPoint || cursorPos, 12 / scale, undefined, excludedWallEntityIds)?.point || snapPoint || cursorPos;
      const previewPoints = [...takeoffPoints, cursorWallPoint];
      ctx.save();
      ctx.beginPath();
      previewPoints.forEach((point, index) => {
        const screenPoint = worldToScreen(point, height);
        if (index === 0) ctx.moveTo(screenPoint.x, screenPoint.y);
        else ctx.lineTo(screenPoint.x, screenPoint.y);
      });
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      takeoffPoints.forEach((point) => {
        const screenPoint = worldToScreen(point, height);
        ctx.beginPath();
        ctx.arc(screenPoint.x, screenPoint.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#67e8f9';
        ctx.fill();
      });
      ctx.restore();
    }

    if (takeoffPoints.length >= 2 && !isContinuousWallPath) {
      const start = takeoffPoints[0];
      const end = takeoffPoints[1];
      const segmentLength = distanceBetween(start, end);
      const thickness = wallThicknessEstimate || 0.23 / getUnitScaleFactor(currentUnit);
      const normal = { x: -(end.y - start.y) / segmentLength, y: (end.x - start.x) / segmentLength };
      const half = thickness / 2;
      const corners = [
        { x: start.x + normal.x * half, y: start.y + normal.y * half },
        { x: end.x + normal.x * half, y: end.y + normal.y * half },
        { x: end.x - normal.x * half, y: end.y - normal.y * half },
        { x: start.x - normal.x * half, y: start.y - normal.y * half },
      ].map((point) => worldToScreen(point, height));
      drawHatchedPolygon(corners, 'rgba(34, 211, 238, 0.5)', 'rgba(103, 232, 249, 0.78)', '#22d3ee', 2);
    }

    if (activeTool === 'area_takeoff' && takeoffPoints.length >= 3) {
      ctx.save();
      ctx.beginPath();
      takeoffPoints.forEach((point, index) => {
        const screenPoint = worldToScreen(point, height);
        if (index === 0) ctx.moveTo(screenPoint.x, screenPoint.y);
        else ctx.lineTo(screenPoint.x, screenPoint.y);
      });
      if (activeTool === 'area_takeoff') {
        const cursor = worldToScreen(snapPoint || cursorPos, height);
        ctx.lineTo(cursor.x, cursor.y);
      } else {
        ctx.closePath();
      }
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Draw AutoCAD-style Selection Box (Window vs Crossing)
    if (isBoxSelecting && boxStart && boxCurrent) {
      ctx.save();
      const pStartScreen = worldToScreen(boxStart, height);
      const pCurrScreen = worldToScreen(boxCurrent, height);

      const minX = Math.min(pStartScreen.x, pCurrScreen.x);
      const minY = Math.min(pStartScreen.y, pCurrScreen.y);
      const boxW = Math.abs(pCurrScreen.x - pStartScreen.x);
      const boxH = Math.abs(pCurrScreen.y - pStartScreen.y);

      // Drag right = Window Selection (Blue), Drag left = Crossing Selection (Green)
      const isWindowSelection = pCurrScreen.x >= pStartScreen.x;

      if (isWindowSelection) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.15)';
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
      }

      ctx.fillRect(minX, minY, boxW, boxH);
      ctx.strokeRect(minX, minY, boxW, boxH);
      ctx.restore();
    }

    // Distance Measurement Tool preview
    if (activeTool === 'measure_distance' && distancePoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);

      const p1Screen = worldToScreen(distancePoints[0], height);
      const p2World = snapPoint || cursorPos;
      const p2Screen = worldToScreen(p2World, height);

      ctx.beginPath();
      ctx.moveTo(p1Screen.x, p1Screen.y);
      ctx.lineTo(p2Screen.x, p2Screen.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(p1Screen.x, p1Screen.y, 4, 0, Math.PI * 2);
      ctx.arc(p2Screen.x, p2Screen.y, 4, 0, Math.PI * 2);
      ctx.fill();

      const dist = distanceBetween(distancePoints[0], p2World);
      const midX = (p1Screen.x + p2Screen.x) / 2;
      const midY = (p1Screen.y + p2Screen.y) / 2 - 10;

      ctx.fillStyle = theme === 'paper' ? '#ffffff' : '#0f172a';
      ctx.fillRect(midX - 35, midY - 10, 70, 20);
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(midX - 35, midY - 10, 70, 20);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${dist.toFixed(3)} ${currentUnit}`, midX, midY);

      ctx.restore();
    }

    // Area Measurement Tool preview
    if (activeTool === 'measure_area' && areaPoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = '#34d39920';
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      const first = worldToScreen(areaPoints[0], height);
      ctx.moveTo(first.x, first.y);

      for (let i = 1; i < areaPoints.length; i++) {
        const p = worldToScreen(areaPoints[i], height);
        ctx.lineTo(p.x, p.y);
      }

      const currWorld = snapPoint || cursorPos;
      const currScreen = worldToScreen(currWorld, height);
      ctx.lineTo(currScreen.x, currScreen.y);

      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#34d399';
      areaPoints.forEach((pt) => {
        const sc = worldToScreen(pt, height);
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 4, 0, Math.PI * 2);
        ctx.fill();
      });

      const tempPolygon = [...areaPoints, currWorld];
      const calcArea = polygonArea(tempPolygon);
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(currScreen.x + 10, currScreen.y - 25, 110, 24);
      ctx.strokeStyle = '#34d399';
      ctx.strokeRect(currScreen.x + 10, currScreen.y - 25, 110, 24);

      ctx.fillStyle = '#a7f3d0';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Area: ${calcArea.toFixed(2)} ${currentUnit}²`, currScreen.x + 16, currScreen.y - 13);

      ctx.restore();
    }

    // Continuous Distance Measurement Tool preview
    if (activeTool === 'measure_continuous' && continuousPoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);

      const currWorld = snapPoint || cursorPos;
      const allPts = [...continuousPoints, currWorld];

      ctx.beginPath();
      const firstSc = worldToScreen(allPts[0], height);
      ctx.moveTo(firstSc.x, firstSc.y);
      for (let i = 1; i < allPts.length; i++) {
        const sc = worldToScreen(allPts[i], height);
        ctx.lineTo(sc.x, sc.y);
      }
      ctx.stroke();

      ctx.setLineDash([]);
      // Draw vertex dots and segment tags
      let totalDist = 0;
      for (let i = 0; i < allPts.length; i++) {
        const sc = worldToScreen(allPts[i], height);
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 4, 0, Math.PI * 2);
        ctx.fill();

        if (i > 0) {
          const segDist = distanceBetween(allPts[i - 1], allPts[i]);
          totalDist += segDist;
          const prevSc = worldToScreen(allPts[i - 1], height);
          const midScX = (prevSc.x + sc.x) / 2;
          const midScY = (prevSc.y + sc.y) / 2 - 8;

          ctx.fillStyle = theme === 'paper' ? '#ffffff' : '#0f172a';
          ctx.fillRect(midScX - 32, midScY - 8, 64, 16);
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = 1;
          ctx.strokeRect(midScX - 32, midScY - 8, 64, 16);

          ctx.fillStyle = '#c084fc';
          ctx.font = '10px JetBrains Mono, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${segDist.toFixed(2)} ${currentUnit}`, midScX, midScY);
        }
      }

      // Total floating HUD near cursor
      const lastSc = worldToScreen(currWorld, height);
      ctx.fillStyle = '#581c87';
      ctx.fillRect(lastSc.x + 12, lastSc.y - 28, 120, 22);
      ctx.strokeStyle = '#a855f7';
      ctx.strokeRect(lastSc.x + 12, lastSc.y - 28, 120, 22);
      ctx.fillStyle = '#f3e8ff';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Total: ${totalDist.toFixed(2)} ${currentUnit}`, lastSc.x + 18, lastSc.y - 17);

      ctx.restore();
    }

    // Angle Measurement Tool preview
    if (activeTool === 'measure_angle' && anglePoints.length > 0) {
      ctx.save();
      const currWorld = snapPoint || cursorPos;
      const vertexSc = worldToScreen(anglePoints[0], height);

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);

      // Draw vertex circle
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(vertexSc.x, vertexSc.y, 5, 0, Math.PI * 2);
      ctx.fill();

      if (anglePoints.length === 1) {
        const p1Sc = worldToScreen(currWorld, height);
        ctx.beginPath();
        ctx.moveTo(vertexSc.x, vertexSc.y);
        ctx.lineTo(p1Sc.x, p1Sc.y);
        ctx.stroke();
      } else if (anglePoints.length >= 2) {
        const p1Sc = worldToScreen(anglePoints[1], height);
        ctx.beginPath();
        ctx.moveTo(vertexSc.x, vertexSc.y);
        ctx.lineTo(p1Sc.x, p1Sc.y);
        ctx.stroke();

        const p2Sc = worldToScreen(currWorld, height);
        ctx.beginPath();
        ctx.moveTo(vertexSc.x, vertexSc.y);
        ctx.lineTo(p2Sc.x, p2Sc.y);
        ctx.stroke();

        const rad = angleBetween(anglePoints[1], anglePoints[0], currWorld);
        const deg = (rad * 180) / Math.PI;

        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.beginPath();
        ctx.moveTo(vertexSc.x, vertexSc.y);
        const a1 = Math.atan2(vertexSc.y - p1Sc.y, p1Sc.x - vertexSc.x);
        const a2 = Math.atan2(vertexSc.y - p2Sc.y, p2Sc.x - vertexSc.x);
        ctx.arc(vertexSc.x, vertexSc.y, 35, -a1, -a2, a1 > a2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg.toFixed(1)}°`, vertexSc.x + 45, vertexSc.y - 12);
      }
      ctx.restore();
    }

    // Active Circle or Arc Radius/Length Overlay
    if (activeCircleOrArc && (activeTool === 'measure_radius' || activeTool === 'measure_arc')) {
      const ent = activeCircleOrArc;
      if (ent.center && ent.radius !== undefined) {
        ctx.save();
        const centerSc = worldToScreen(ent.center, height);
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(centerSc.x - 6, centerSc.y);
        ctx.lineTo(centerSc.x + 6, centerSc.y);
        ctx.moveTo(centerSc.x, centerSc.y - 6);
        ctx.lineTo(centerSc.x, centerSc.y + 6);
        ctx.stroke();

        const rimAngle = ent.startAngle !== undefined ? ent.startAngle : 0;
        const rimX = ent.center.x + ent.radius * Math.cos(rimAngle);
        const rimY = ent.center.y + ent.radius * Math.sin(rimAngle);
        const rimSc = worldToScreen({ x: rimX, y: rimY }, height);

        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(centerSc.x, centerSc.y);
        ctx.lineTo(rimSc.x, rimSc.y);
        ctx.stroke();

        ctx.fillStyle = '#0891b2';
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.fillText(`R: ${ent.radius.toFixed(3)} ${currentUnit}`, (centerSc.x + rimSc.x) / 2 + 5, (centerSc.y + rimSc.y) / 2 - 5);
        ctx.restore();
      }
    }

    // Picked Coordinate Markers
    if (pickedCoordinates.length > 0) {
      ctx.save();
      pickedCoordinates.forEach((c) => {
        const sc = worldToScreen(c.point, height);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sc.x, sc.y);
        ctx.lineTo(sc.x + 15, sc.y - 15);
        ctx.lineTo(sc.x + 95, sc.y - 15);
        ctx.stroke();

        ctx.fillStyle = theme === 'paper' ? '#ffffff' : '#0f172a';
        ctx.fillRect(sc.x + 15, sc.y - 25, 95, 18);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1;
        ctx.strokeRect(sc.x + 15, sc.y - 25, 95, 18);

        ctx.fillStyle = '#f87171';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.label, sc.x + 18, sc.y - 16);
      });
      ctx.restore();
    }

    // Enhanced Snap Cursor Marker
    if (snapResult) {
      const spScreen = worldToScreen(snapResult.point, height);
      ctx.save();
      const sz = 7;
      if (snapResult.type === 'endpoint') {
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        ctx.strokeRect(spScreen.x - sz, spScreen.y - sz, sz * 2, sz * 2);
      } else if (snapResult.type === 'midpoint') {
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(spScreen.x, spScreen.y - sz - 1);
        ctx.lineTo(spScreen.x - sz - 1, spScreen.y + sz);
        ctx.lineTo(spScreen.x + sz + 1, spScreen.y + sz);
        ctx.closePath();
        ctx.stroke();
      } else if (snapResult.type === 'center') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(spScreen.x, spScreen.y, sz, 0, Math.PI * 2);
        ctx.moveTo(spScreen.x - sz - 2, spScreen.y);
        ctx.lineTo(spScreen.x + sz + 2, spScreen.y);
        ctx.moveTo(spScreen.x, spScreen.y - sz - 2);
        ctx.lineTo(spScreen.x, spScreen.y + sz + 2);
        ctx.stroke();
      } else if (snapResult.type === 'intersection') {
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(spScreen.x - sz, spScreen.y - sz);
        ctx.lineTo(spScreen.x + sz, spScreen.y + sz);
        ctx.moveTo(spScreen.x - sz, spScreen.y + sz);
        ctx.lineTo(spScreen.x + sz, spScreen.y - sz);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(spScreen.x - sz, spScreen.y - sz);
        ctx.lineTo(spScreen.x + sz, spScreen.y - sz);
        ctx.lineTo(spScreen.x - sz, spScreen.y + sz);
        ctx.lineTo(spScreen.x + sz, spScreen.y + sz);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.fillStyle = theme === 'paper' ? '#0f172a' : '#1e293bcc';
      ctx.fillRect(spScreen.x + sz + 4, spScreen.y - 8, 54, 16);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(spScreen.x + sz + 4, spScreen.y - 8, 54, 16);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(snapResult.label || 'Snap', spScreen.x + sz + 8, spScreen.y);
      ctx.restore();
    }

    // CAD Markups Layer (Rendered in world coordinates, completely separate from drawing)
    markups.forEach((m) => {
      drawCadMarkup(ctx, m, (p) => worldToScreen(p, height), scale);
    });

    // Active Markup Draft Preview
    if (activeMarkupTool && markupDraftPoints.length > 0) {
      const currWorld = snapPoint || cursorPos;
      const draftMarkup: CadMarkup = {
        id: 'draft',
        type: activeMarkupTool,
        createdAt: '',
        color: markupColor,
        points: [...markupDraftPoints, currWorld],
        radius: activeMarkupTool === 'circle' ? distanceBetween(markupDraftPoints[0], currWorld) : undefined,
      };
      drawCadMarkup(ctx, draftMarkup, (p) => worldToScreen(p, height), scale);
    }

    // Mini-Map Radar in bottom right corner
    const mapBounds = getEffectiveModelBounds(drawing);
    if (showMinimap && mapBounds.width > 0 && mapBounds.height > 0) {
      ctx.save();
      const mapWidth = 130;
      const mapHeight = 90;
      const mapX = width - mapWidth - 12;
      const mapY = height - mapHeight - 34;

      ctx.fillStyle = theme === 'paper' ? '#f1f5f9' : '#090d16cc';
      ctx.fillRect(mapX, mapY, mapWidth, mapHeight);
      ctx.strokeStyle = theme === 'paper' ? '#cbd5e1' : '#1e293b';
      ctx.lineWidth = 1;
      ctx.strokeRect(mapX, mapY, mapWidth, mapHeight);

      // Scale drawing into minimap
      const scaleMapX = (mapWidth - 16) / mapBounds.width;
      const scaleMapY = (mapHeight - 16) / mapBounds.height;
      const mapScale = Math.min(scaleMapX, scaleMapY);

      const mapOriginX = mapX + 8 + (mapWidth - 16 - mapBounds.width * mapScale) / 2;
      const mapOriginY = mapY + 8 + (mapHeight - 16 - mapBounds.height * mapScale) / 2;

      // Draw thumbnail lines
      ctx.strokeStyle = theme === 'paper' ? '#94a3b8' : '#38bdf860';
      ctx.lineWidth = 0.8;
      drawing.entities.slice(0, 150).forEach((ent) => {
        if (!isEntityInActiveLayout(ent)) return;
        if (ent.startPoint && ent.endPoint) {
          const x1 = mapOriginX + (ent.startPoint.x - mapBounds.minX) * mapScale;
          const y1 = mapOriginY + (mapBounds.maxY - ent.startPoint.y) * mapScale;
          const x2 = mapOriginX + (ent.endPoint.x - mapBounds.minX) * mapScale;
          const y2 = mapOriginY + (mapBounds.maxY - ent.endPoint.y) * mapScale;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      });

      // Viewport frustum rectangle
      const vMinWorld = screenToWorld(0, height, height);
      const vMaxWorld = screenToWorld(width, 0, height);

      const vX = mapOriginX + (vMinWorld.x - mapBounds.minX) * mapScale;
      const vY = mapOriginY + (mapBounds.maxY - vMaxWorld.y) * mapScale;
      const vW = (vMaxWorld.x - vMinWorld.x) * mapScale;
      const vH = (vMaxWorld.y - vMinWorld.y) * mapScale;

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(vX, vY, vW, vH);

      ctx.restore();
    }

    // Magnifier Virtual Cursor Lens for Precision Snapping
    if (
      showMagnifier &&
      canvasRef.current &&
      activeTool.startsWith('measure') &&
      mouseScreenPos.x > 0 &&
      mouseScreenPos.y > 0 &&
      mouseScreenPos.x < width &&
      mouseScreenPos.y < height
    ) {
      const lensR = 46;
      const magZoom = 2.4;
      let lensX = mouseScreenPos.x + 60;
      let lensY = mouseScreenPos.y - 60;
      if (lensX + lensR > width - 10) lensX = mouseScreenPos.x - 60;
      if (lensY - lensR < 10) lensY = mouseScreenPos.y + 60;

      const targetScreen = snapResult ? worldToScreen(snapResult.point, height) : mouseScreenPos;

      ctx.save();
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
      ctx.clip();

      const sW = (lensR * 2) / magZoom;
      const sH = (lensR * 2) / magZoom;
      const sX = targetScreen.x - sW / 2;
      const sY = targetScreen.y - sH / 2;

      ctx.fillStyle = theme === 'paper' ? '#ffffff' : '#0b0f19';
      ctx.fillRect(lensX - lensR, lensY - lensR, lensR * 2, lensR * 2);

      try {
        ctx.drawImage(canvasRef.current, sX, sY, sW, sH, lensX - lensR, lensY - lensR, lensR * 2, lensR * 2);
      } catch {
        // ignore cross-origin if any
      }

      ctx.strokeStyle = snapResult ? '#38bdf8' : '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lensX - 12, lensY);
      ctx.lineTo(lensX + 12, lensY);
      ctx.moveTo(lensX, lensY - 12);
      ctx.lineTo(lensX, lensY + 12);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
      ctx.strokeStyle = snapResult ? '#38bdf8' : '#64748b';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const labelText = snapResult ? `${snapResult.label}` : 'Crosshair';
      ctx.fillStyle = '#0f172ae6';
      ctx.fillRect(lensX - 30, lensY + lensR + 3, 60, 15);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(lensX - 30, lensY + lensR + 3, 60, 15);
      ctx.fillStyle = snapResult ? '#38bdf8' : '#94a3b8';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lensX, lensY + lensR + 11);
      ctx.restore();
    }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    drawing,
    scale,
    offset,
    gridEnabled,
    completedElements,
    wallBoundaryHighlights,
    blockedWallEntityIdsByActivity,
    selectedWallBoundary,
    pendingTakeoff,
    activeActivityLayer,
    selectedEntity,
    selectedEntities,
    hoverEntity,
    activeTool,
    distancePoints,
    continuousPoints,
    areaPoints,
    anglePoints,
    activeCircleOrArc,
    pickedCoordinates,
    cursorPos,
    snapPoint,
    snapResult,
    showMagnifier,
    mouseScreenPos,
    markups,
    activeMarkupTool,
    markupDraftPoints,
    markupColor,
    currentUnit,
    theme,
    lineWeightMultiplier,
    showDimensions,
    showCadText,
    showMinimap,
    isBoxSelecting,
    boxStart,
    boxCurrent,
    takeoffPoints,
    wallThicknessEstimate,
    worldToScreen,
    screenToWorld,
    themeColors,
    canvasSize.width,
    canvasSize.height,
    viewportSubMode,
    wipMarkers,
    isRectificationView,
  ]);

  // Keep the drawing buffer and view transform aligned with the viewport container.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resizeObserver = new ResizeObserver(() => {
      const rect = container.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (!width || !height || (canvas.width === width && canvas.height === height)) return;

      const previousWidth = canvas.width;
      const previousHeight = canvas.height;
      canvas.width = width;
      canvas.height = height;
      setCanvasSize({ width, height });
      if (hasMeasuredViewportRef.current) {
        setOffset((currentOffset) => ({
          x: currentOffset.x + (width - previousWidth) / 2,
          y: currentOffset.y + (height - previousHeight) / 2,
        }));
      } else {
        hasMeasuredViewportRef.current = true;
      }
    });

    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [handleFitExtents]);

  // Mouse Wheel Zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!canvasRef.current) return;
    const canvasHeight = canvasRef.current.height;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
    const minScale = 0.000005;
    const maxScale = 50000;
    const newScale = Math.min(Math.max(scale * zoomFactor, minScale), maxScale);

    const worldBefore = screenToWorld(mouseX, mouseY, canvasHeight);
    const newOffsetX = mouseX - worldBefore.x * newScale;
    const newOffsetY = canvasHeight - mouseY - worldBefore.y * newScale;

    setScale(newScale);
    setOffset({ x: newOffsetX, y: newOffsetY });
  };

  const finishWallTakeoff = (points: CadPoint[] = takeoffPoints) => {
    if (!drawing || points.length < 2) return;
    points.forEach((pt) => checkAndTurnOffWipNearPoint(pt));
    const unitFactor = getUnitScaleFactor(currentUnit);
    const measuredLength = polylineLength(points, false);
    const firstSegmentLength = distanceBetween(points[0], points[1]);
    const firstWallPick = projectPointToWallLine(drawing, points[0], 12 / scale, wallTakeoffEntityId);
    const hit = drawing.entities.find((entity) => entity.id === wallTakeoffEntityId)
      || drawing.entities.find((entity) => entity.id === firstWallPick?.entityId);
    const wallBoundaryEntityIds = hit && activeActivityLayer === 'Brickwork'
      ? getConnectedWallBoundary(drawing, hit, points[0]).map((entity) => entity.id).sort()
      : hit ? [hit.id] : [];
    const wallOffset = findNearestParallelWallOffset(drawing, points[0], points[1], hit?.layer);
    const thickness = Math.abs(wallOffset);
    const estimatedThickness = Number((thickness * unitFactor).toFixed(4));
    const isContinuousPath = continuousWallTakeoffActivities.includes(activeActivityLayer);
    const highlightGeometry = isContinuousPath
      ? points
      : createWallRectangle(points[0], points[1], 0, wallOffset || 0.23 / unitFactor);
    const pathLengthMeters = measuredLength * unitFactor;
    setActiveTool('select');
    setTakeoffPoints([]);
    setWallTakeoffEntityId(undefined);
    setWallThicknessEstimate(0);
    setLastMeasurement(`Wall takeoff path: ${pathLengthMeters.toFixed(3)} m`);
    handleTakeoffReady({
      mode: 'wall',
      floorId,
      isContinuousPath,
      activity: activeActivityLayer,
      highlightGeometry,
      cadEntityId: wallTakeoffEntityId || hit?.id,
      wallBoundaryEntityIds,
      length: pathLengthMeters,
      area: 0,
      perimeter: isContinuousPath ? pathLengthMeters : (firstSegmentLength + (thickness || 0.23 / unitFactor)) * 2 * unitFactor,
      estimatedThickness,
      cadLayer: hit?.layer || 'CAD',
    });
  };

  const checkAndTurnOffWipNearPoint = useCallback(
    (point: CadPoint) => {
      const unitFactor = getUnitScaleFactor(currentUnit);
      const nearMarkers = (wipMarkers || []).filter(
        (m) =>
          m.floorId === floorId &&
          m.status !== 'turned_off' &&
          distanceBetween(m.position, point) * unitFactor <= 5.0
      );
      if (nearMarkers.length > 0) {
        handleTurnOffWipMarkers(nearMarkers.map((m) => m.id));
        setLastMeasurement(`Turned off ${nearMarkers.length} WIP marker(s) within 5000mm takeoff zone.`);
      }
    },
    [currentUnit, floorId, wipMarkers, handleTurnOffWipMarkers]
  );

  // Mouse Down
  const handleMouseDown = (e: React.MouseEvent) => {
    if (Date.now() < suppressMouseUntilRef.current && e.nativeEvent) return;
    const isTouchPick = isTouchPickRef.current && !e.nativeEvent;
    if (isTouchPick) isTouchPickRef.current = false;
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const canvasHeight = canvasRef.current.height;
    const pointerWorld = screenToWorld(mouseX, mouseY, canvasHeight);

    if (e.button === 1 || activeTool === 'pan' || e.shiftKey) {
      setIsPanning(true);
      setPanStart({ x: mouseX - offset.x, y: canvasHeight - mouseY - offset.y });
      return;
    }

    if (e.button === 0) {
      const worldP = snapPoint || findSnapPoint(pointerWorld)?.point || pointerWorld;

      // Work in Progress (WIP) Viewport marker placement and toggle
      if (viewportSubMode === 'wip_viewport') {
        const clickToleranceScreen = 24;
        const clickedMarker = (wipMarkers || []).find((m) => {
          if (m.floorId !== floorId || m.status === 'turned_off') return false;
          const sPos = worldToScreen(m.position, canvasHeight);
          const distScreen = Math.hypot(sPos.x - mouseX, sPos.y - mouseY);
          return distScreen <= clickToleranceScreen;
        });

        if (clickedMarker) {
          handleTurnOffWipMarkers([clickedMarker.id]);
          setLastMeasurement(`Turned off "${clickedMarker.label}" reminder marker.`);
          return;
        }

        const activityLabel = selectedWipActivity === 'Brickwork'
          ? 'Block work'
          : (WIP_ACTIVITY_OPTIONS.find((a) => a.value === selectedWipActivity)?.label || selectedWipActivity);

        const newMarker: WipMarker = {
          id: `wip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          floorId,
          position: worldP,
          activity: selectedWipActivity,
          label: activityLabel,
          status: 'active',
          createdAt: new Date().toISOString(),
        };

        onUpdateWipMarkers?.([...(wipMarkers || []), newMarker]);
        setLastMeasurement(`📍 Dropped "${activityLabel}" reminder pointer.`);
        return;
      }

      if (activeMarkupTool) {
        if (activeMarkupTool === 'line') {
          if (markupDraftPoints.length === 0) {
            setMarkupDraftPoints([worldP]);
            setLastMeasurement('Markup Line: Click end point.');
          } else {
            const m: CadMarkup = {
              id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'line',
              createdAt: new Date().toISOString(),
              color: markupColor,
              points: [markupDraftPoints[0], worldP],
            };
            setMarkups((prev) => [...prev, m]);
            setMarkupDraftPoints([]);
            setLastMeasurement('Markup Line created.');
          }
        } else if (activeMarkupTool === 'rect') {
          if (markupDraftPoints.length === 0) {
            setMarkupDraftPoints([worldP]);
            setLastMeasurement('Markup Rectangle: Click opposite corner.');
          } else {
            const m: CadMarkup = {
              id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'rect',
              createdAt: new Date().toISOString(),
              color: markupColor,
              points: [markupDraftPoints[0], worldP],
            };
            setMarkups((prev) => [...prev, m]);
            setMarkupDraftPoints([]);
            setLastMeasurement('Markup Rectangle created.');
          }
        } else if (activeMarkupTool === 'circle') {
          if (markupDraftPoints.length === 0) {
            setMarkupDraftPoints([worldP]);
            setLastMeasurement('Markup Circle: Click edge point.');
          } else {
            const r = distanceBetween(markupDraftPoints[0], worldP);
            const m: CadMarkup = {
              id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'circle',
              createdAt: new Date().toISOString(),
              color: markupColor,
              points: [markupDraftPoints[0], worldP],
              radius: r,
            };
            setMarkups((prev) => [...prev, m]);
            setMarkupDraftPoints([]);
            setLastMeasurement(`Markup Circle created (R = ${r.toFixed(2)} ${currentUnit}).`);
          }
        } else if (activeMarkupTool === 'cloud') {
          if (markupDraftPoints.length === 0) {
            setMarkupDraftPoints([worldP]);
            setLastMeasurement('Revision Cloud: Click opposite corner.');
          } else {
            const m: CadMarkup = {
              id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'cloud',
              createdAt: new Date().toISOString(),
              color: markupColor,
              points: [markupDraftPoints[0], worldP],
            };
            setMarkups((prev) => [...prev, m]);
            setMarkupDraftPoints([]);
            setLastMeasurement('Revision Cloud created.');
          }
        } else if (activeMarkupTool === 'leader') {
          if (markupDraftPoints.length === 0) {
            setMarkupDraftPoints([worldP]);
            setLastMeasurement('Leader Arrow: Click text elbow point.');
          } else {
            const tip = markupDraftPoints[0];
            setTextInputDialog({
              open: true,
              title: 'Leader Callout Text',
              placeholder: 'Enter note or instruction...',
              value: '',
              onConfirm: (val) => {
                const m: CadMarkup = {
                  id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  type: 'leader',
                  createdAt: new Date().toISOString(),
                  color: markupColor,
                  points: [tip, worldP],
                  text: val,
                };
                setMarkups((prev) => [...prev, m]);
                setMarkupDraftPoints([]);
                setTextInputDialog(null);
                setLastMeasurement('Leader Callout created.');
              },
            });
          }
        } else if (activeMarkupTool === 'text') {
          setTextInputDialog({
            open: true,
            title: 'Add Text Markup',
            placeholder: 'Type text annotation...',
            value: '',
            onConfirm: (val) => {
              const m: CadMarkup = {
                id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                type: 'text',
                createdAt: new Date().toISOString(),
                color: markupColor,
                points: [worldP],
                text: val,
              };
              setMarkups((prev) => [...prev, m]);
              setTextInputDialog(null);
              setLastMeasurement('Text Markup added.');
            },
          });
        } else if (activeMarkupTool === 'flag') {
          setTextInputDialog({
            open: true,
            title: 'Red-Flag Locator (Issue Pin)',
            placeholder: 'Describe issue or defect...',
            value: '',
            onConfirm: (val) => {
              const m: CadMarkup = {
                id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                type: 'flag',
                createdAt: new Date().toISOString(),
                color: '#ef4444',
                flagStatus: 'critical',
                points: [worldP],
                text: val,
              };
              setMarkups((prev) => [...prev, m]);
              setTextInputDialog(null);
              setLastMeasurement('Red-Flag Locator pinned.');
            },
          });
        } else if (activeMarkupTool === 'photo') {
          setPendingMarkupLocation(worldP);
          photoInputRef.current?.click();
        } else if (activeMarkupTool === 'voice') {
          setTextInputDialog({
            open: true,
            title: 'Record Voice Note',
            placeholder: 'Voice note transcription / description...',
            value: 'Site inspection voice note',
            onConfirm: (val) => {
              const m: CadMarkup = {
                id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                type: 'voice',
                createdAt: new Date().toISOString(),
                color: '#a855f7',
                audioDurationSec: 12,
                points: [worldP],
                text: val,
              };
              setMarkups((prev) => [...prev, m]);
              setTextInputDialog(null);
              setLastMeasurement('Voice Note pin attached.');
            },
          });
        }
        return;
      }

      if (activeTool === 'wall_takeoff') {
        const isContinuousPath = continuousWallTakeoffActivities.includes(activeActivityLayer);
        const preferredWallEntityId = !isContinuousPath && takeoffPoints.length === 1 ? wallTakeoffEntityId : undefined;
        const excludedWallEntityIds = activeActivityLayer === 'Brickwork'
          ? new Set<string>()
          : new Set(blockedWallEntityIdsByActivity[activeActivityLayer] || []);
        const snapTolerance = (isTouchPick ? 36 : 20) / scale;
        const wallPick = drawing
          ? projectPointToWallLine(drawing, pointerWorld, snapTolerance, preferredWallEntityId, excludedWallEntityIds)
          : null;
        if (!wallPick) {
          const blockedPick = drawing && excludedWallEntityIds
            ? projectPointToWallLine(drawing, pointerWorld, snapTolerance, preferredWallEntityId)
            : null;
          if (blockedPick && excludedWallEntityIds?.has(blockedPick.entityId)) {
            const activityLabel = FINISHING_ACTIVITY_SEQUENCE.find((item) => item.value === activeActivityLayer)?.label || activeActivityLayer;
            setLastMeasurement(`This wall already has a ${activityLabel} entry and cannot be selected again.`);
            return;
          }
          setLastMeasurement(takeoffPoints.length === 1
            ? isContinuousPath ? 'Select the next point on a visible wall line, or press Enter to finish.' : 'Select the next point on the wall line to complete takeoff.'
            : isTouchPick
              ? 'Tap closer to a visible wall line or its column junction to set the starting point.'
              : 'Select a point directly on a visible wall line.');
          return;
        }
        const wallPoint = wallPick.point;
        checkAndTurnOffWipNearPoint(wallPoint);
        if (isContinuousPath) {
          let nextPoints = takeoffPoints;
          if (takeoffPoints.length === 0) {
            setWallTakeoffEntityId(wallPick.entityId);
            nextPoints = [wallPoint];
          } else if (distanceBetween(takeoffPoints[takeoffPoints.length - 1], wallPoint) > 1e-8) {
            nextPoints = [...takeoffPoints, wallPoint];
          }
          setTakeoffPoints(nextPoints);
          const pathLength = polylineLength(nextPoints, false) * getUnitScaleFactor(currentUnit);
          setLastMeasurement(`Wall path: ${nextPoints.length} points · ${pathLength.toFixed(3)} m · press Enter to finish`);
        } else if (takeoffPoints.length === 0 || takeoffPoints.length >= 2) {
          setTakeoffPoints([wallPoint]);
          setWallTakeoffEntityId(wallPick.entityId);
          setWallThicknessEstimate(0);
        } else if (drawing) {
          finishWallTakeoff([...takeoffPoints, wallPoint]);
        }
      } else if (activeTool === 'area_takeoff') {
        const closeTolerance = 8 / scale;
        if (takeoffPoints.length >= 3 && distanceBetween(takeoffPoints[0], worldP) <= closeTolerance && drawing) {
          const unitFactor = getUnitScaleFactor(currentUnit);
          const measuredArea = polygonArea(takeoffPoints) * unitFactor * unitFactor;
          const measuredPerimeter = polylineLength(takeoffPoints, true) * unitFactor;
          const hit = getEntityAt(takeoffPoints[0]);
          setActiveTool('select');
          handleTakeoffReady({ mode: 'area', floorId, activity: activeActivityLayer, highlightGeometry: takeoffPoints, length: 0, area: measuredArea, perimeter: measuredPerimeter, estimatedThickness: 0, cadLayer: hit?.layer || 'CAD' });
          setTakeoffPoints([]);
        } else {
          checkAndTurnOffWipNearPoint(worldP);
          setTakeoffPoints((points) => [...points, worldP]);
        }
      } else if (activeTool === 'select') {
        setWallSelectionMessage(null);
        onSelectWallBoundary?.([]);
        const hit = getEntityAt(worldP);
        if (hit) {
          onSelectEntity(hit);
        } else {
          // Click on empty space: start box selection
          setIsBoxSelecting(true);
          setBoxStart(worldP);
          setBoxCurrent(worldP);
          onSelectEntity(null);
        }
      } else if (activeTool === 'wall_select') {
        checkAndTurnOffWipNearPoint(worldP);
        const hit = getEntityAt(worldP, (entity) =>
          isWallLayer(entity.layer) && ['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(entity.type)
        );
        if (hit && drawing && ['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(hit.type)) {
          const boundary = getConnectedWallBoundary(drawing, hit, worldP);
          if (boundary.length) {
            setWallSelectionMessage(null);
            onSelectWallBoundary?.(boundary);
            onSelectEntity(hit);
          } else {
            setWallSelectionMessage(`Layer "${hit.layer}" is not identified as a wall layer.`);
            onSelectWallBoundary?.([]);
            onSelectEntity(null);
          }
        } else {
          setWallSelectionMessage('Select a LINE or polyline on a wall layer.');
          onSelectWallBoundary?.([]);
          onSelectEntity(null);
        }
      } else if (activeTool === 'measure_distance') {
        if (distancePoints.length === 0) {
          setDistancePoints([worldP]);
        } else {
          const p1 = distancePoints[0];
          const dist = distanceBetween(p1, worldP);
          setLastMeasurement(`Linear Distance: ${dist.toFixed(3)} ${currentUnit}`);
          setDistancePoints([]);
        }
      } else if (activeTool === 'measure_continuous') {
        setContinuousPoints((prev) => [...prev, worldP]);
        if (continuousPoints.length >= 1) {
          const tempPts = [...continuousPoints, worldP];
          const total = polylineLength(tempPts, false);
          setLastMeasurement(`Continuous Length: ${total.toFixed(3)} ${currentUnit} (${tempPts.length} points)`);
        }
      } else if (activeTool === 'measure_area') {
        if (areaPoints.length >= 3 && distanceBetween(areaPoints[0], worldP) <= 12 / scale) {
          const finalArea = polygonArea(areaPoints);
          const perim = polylineLength(areaPoints, true);
          setActiveAreaSummary({ area: finalArea, perimeter: perim });
          setLastMeasurement(`Area: ${finalArea.toFixed(3)} ${currentUnit}² · Perimeter: ${perim.toFixed(3)} ${currentUnit}`);
          setAreaPoints([]);
        } else {
          setAreaPoints((prev) => [...prev, worldP]);
        }
      } else if (activeTool === 'measure_radius') {
        const hit = getEntityAt(worldP, (e) => e.type === 'CIRCLE' || e.type === 'ARC');
        if (hit && hit.radius !== undefined) {
          setActiveCircleOrArc(hit);
          const r = hit.radius;
          const dia = r * 2;
          const circ = 2 * Math.PI * r;
          setLastMeasurement(`Circle/Arc: Radius = ${r.toFixed(3)} ${currentUnit} · Diameter = ${dia.toFixed(3)} ${currentUnit} · Circumference = ${circ.toFixed(3)} ${currentUnit}`);
        } else {
          setLastMeasurement('Select a CIRCLE or ARC entity to inspect radius');
        }
      } else if (activeTool === 'measure_arc') {
        const hit = getEntityAt(worldP, (e) => e.type === 'ARC');
        if (hit && hit.radius !== undefined) {
          setActiveCircleOrArc(hit);
          const r = hit.radius;
          const sA = hit.startAngle || 0;
          const eA = hit.endAngle || 0;
          const aLen = arcLength(r, sA, eA);
          let deg = ((eA - sA) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          const chord = 2 * r * Math.sin((deg * Math.PI) / 360);
          setLastMeasurement(`Arc: Length = ${aLen.toFixed(3)} ${currentUnit} · Radius = ${r.toFixed(3)} ${currentUnit} · Angle = ${deg.toFixed(1)}° · Chord = ${chord.toFixed(3)} ${currentUnit}`);
        } else {
          setLastMeasurement('Select an ARC entity to inspect arc length and central angle');
        }
      } else if (activeTool === 'measure_angle') {
        if (anglePoints.length === 0) {
          setAnglePoints([worldP]);
          setLastMeasurement('Angle Vertex set. Pick first ray point.');
        } else if (anglePoints.length === 1) {
          setAnglePoints([anglePoints[0], worldP]);
          setLastMeasurement('First ray set. Pick second ray point.');
        } else {
          const v = anglePoints[0];
          const p1 = anglePoints[1];
          const p2 = worldP;
          const rad = angleBetween(p1, v, p2);
          const deg = (rad * 180) / Math.PI;
          setLastMeasurement(`Interior Angle: ${deg.toFixed(2)}° · Complementary: ${(360 - deg).toFixed(2)}°`);
          setAnglePoints([]);
        }
      } else if (activeTool === 'measure_coordinate') {
        const coordLabel = `X: ${worldP.x.toFixed(4)}, Y: ${worldP.y.toFixed(4)}`;
        setPickedCoordinates((prev) => [...prev, { point: worldP, label: coordLabel }]);
        navigator.clipboard.writeText(coordLabel);
        setLastMeasurement(`Picked Point: ${coordLabel} (Copied to clipboard)`);
      }
    }
  };

  // Mouse Move
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const canvasHeight = canvasRef.current.height;

    if (isPanning) {
      setOffset({
        x: mouseX - panStart.x,
        y: canvasHeight - mouseY - panStart.y,
      });
      return;
    }

    const worldP = screenToWorld(mouseX, mouseY, canvasHeight);
    setCursorPos(worldP);

    if (isBoxSelecting) {
      setBoxCurrent(worldP);
      return;
    }

    const snap = findSnapPoint(worldP);
    setSnapResult(snap);
    setMouseScreenPos({ x: mouseX, y: mouseY });

    if (activeTool === 'select') {
      const hit = getEntityAt(worldP);
      setHoverEntity(hit);
    } else if (activeTool === 'measure_radius') {
      const hit = getEntityAt(worldP, (e) => e.type === 'CIRCLE' || e.type === 'ARC');
      setHoverEntity(hit);
    } else if (activeTool === 'measure_arc') {
      const hit = getEntityAt(worldP, (e) => e.type === 'ARC');
      setHoverEntity(hit);
    } else {
      setHoverEntity(null);
    }
  };

  // Mouse Up
  const handleMouseUp = () => {
    setIsPanning(false);

    if (isBoxSelecting && boxStart && boxCurrent && drawing) {
      const bMinX = Math.min(boxStart.x, boxCurrent.x);
      const bMaxX = Math.max(boxStart.x, boxCurrent.x);
      const bMinY = Math.min(boxStart.y, boxCurrent.y);
      const bMaxY = Math.max(boxStart.y, boxCurrent.y);

      // Drag right = Window selection, Drag left = Crossing selection
      const crossing = boxCurrent.x < boxStart.x;

      const selectedInBox: CadEntity[] = [];
      drawing.entities.forEach((ent) => {
        if (isEntityInSelectionBox(ent, bMinX, bMinY, bMaxX, bMaxY, crossing)) {
          selectedInBox.push(ent);
        }
      });

      if (selectedInBox.length === 1) {
        onSelectEntity(selectedInBox[0]);
      } else if (selectedInBox.length > 1) {
        onSelectEntity(selectedInBox[0]);
        if (onSelectMultipleEntities) onSelectMultipleEntities(selectedInBox);
      }

      setIsBoxSelecting(false);
      setBoxStart(null);
      setBoxCurrent(null);
    }
  };

  const handleDoubleClick = () => {
    if (activeTool === 'area_takeoff' && takeoffPoints.length >= 3 && drawing) {
      const unitFactor = getUnitScaleFactor(currentUnit);
      const hit = getEntityAt(takeoffPoints[0]);
      handleTakeoffReady({
        mode: 'area',
        floorId,
        activity: activeActivityLayer,
        highlightGeometry: takeoffPoints,
        length: 0,
        area: polygonArea(takeoffPoints) * unitFactor * unitFactor,
        perimeter: polylineLength(takeoffPoints, true) * unitFactor,
        estimatedThickness: 0,
        cadLayer: hit?.layer || 'CAD',
      });
      setActiveTool('select');
      setTakeoffPoints([]);
      return;
    }

    if (activeTool === 'measure_continuous' && continuousPoints.length >= 2) {
      const total = polylineLength(continuousPoints, false);
      setLastMeasurement(`Continuous Length: ${total.toFixed(3)} ${currentUnit} (${continuousPoints.length} vertices)`);
      setContinuousPoints([]);
      return;
    }

    if (activeTool === 'measure_area' && areaPoints.length >= 3) {
      const finalArea = polygonArea(areaPoints);
      const perim = polylineLength(areaPoints, true);
      setActiveAreaSummary({ area: finalArea, perimeter: perim });
      setLastMeasurement(`Polygon Area: ${finalArea.toFixed(3)} ${currentUnit}² · Perimeter: ${perim.toFixed(3)} ${currentUnit}`);
      setAreaPoints([]);
      return;
    }
  };

  // Touch Gestures for Mobile & Tablets (1-finger pan, 2-finger pinch-to-zoom, tap-to-select)
  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    mode: 'none' | 'pan' | 'pinch';
    initialPinchDist: number;
    initialPinchScale: number;
    initialMidWorld: CadPoint | null;
    startTime: number;
    hasMoved: boolean;
  }>({
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    mode: 'none',
    initialPinchDist: 0,
    initialPinchScale: 1,
    initialMidWorld: null,
    startTime: 0,
    hasMoved: false,
  });
  const suppressMouseUntilRef = useRef(0);
  const isTouchPickRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const canvasHeight = canvasRef.current.height;

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const touchX = touch.clientX - rect.left;
      const touchY = touch.clientY - rect.top;
      touchStateRef.current = {
        startX: touchX,
        startY: touchY,
        startOffsetX: offset.x,
        startOffsetY: offset.y,
        mode: 'pan',
        initialPinchDist: 0,
        initialPinchScale: scale,
        initialMidWorld: null,
        startTime: Date.now(),
        hasMoved: false,
      };
    } else if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
      const midWorld = screenToWorld(midX, midY, canvasHeight);

      touchStateRef.current = {
        startX: midX,
        startY: midY,
        startOffsetX: offset.x,
        startOffsetY: offset.y,
        mode: 'pinch',
        initialPinchDist: dist,
        initialPinchScale: scale,
        initialMidWorld: midWorld,
        startTime: Date.now(),
        hasMoved: true,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const canvasHeight = canvasRef.current.height;
    const state = touchStateRef.current;

    if (state.mode === 'pan' && e.touches.length === 1) {
      const touch = e.touches[0];
      const touchX = touch.clientX - rect.left;
      const touchY = touch.clientY - rect.top;
      const dx = touchX - state.startX;
      const dy = touchY - state.startY;

      if (Math.hypot(dx, dy) > 14) {
        state.hasMoved = true;
      }

      if (state.hasMoved) {
        setOffset({
          x: state.startOffsetX + dx,
          y: state.startOffsetY - dy,
        });
      }
    } else if (state.mode === 'pinch' && e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      if (state.initialPinchDist > 0 && state.initialMidWorld) {
        const ratio = dist / state.initialPinchDist;
        const newScale = Math.max(0.000005, Math.min(50000, state.initialPinchScale * ratio));

        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

        setScale(newScale);
        setOffset({
          x: midX - state.initialMidWorld.x * newScale,
          y: (canvasHeight - midY) - state.initialMidWorld.y * newScale,
        });
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const state = touchStateRef.current;
    if (state.mode === 'pan' && !state.hasMoved) {
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const touch = e.changedTouches[0];
        suppressMouseUntilRef.current = Date.now() + 800;
        isTouchPickRef.current = true;
        handleMouseDown({
          button: 0,
          clientX: touch?.clientX ?? state.startX + rect.left,
          clientY: touch?.clientY ?? state.startY + rect.top,
          shiftKey: false,
        } as unknown as React.MouseEvent);
      }
    }
    if (e.touches.length === 0) {
      touchStateRef.current.mode = 'none';
      touchStateRef.current.hasMoved = false;
    }
  };

  const handleTouchCancel = () => {
    touchStateRef.current.mode = 'none';
    touchStateRef.current.hasMoved = false;
  };

  const cancelTakeoffSelection = () => {
    setTakeoffPoints([]);
    setWallTakeoffEntityId(undefined);
    setWallThicknessEstimate(0);
    setActiveTool('select');
    setPendingTakeoffMode(null);
    if (rccTakeoffPreset) onCancelRccTakeoffPreset?.();
  };

  const beginTakeoff = (mode: 'wall_takeoff' | 'area_takeoff', activity: ConstructionActivityType) => {
    setActiveActivityLayer(activity);
    setActiveTool(mode);
    setPendingTakeoffMode(null);
    setDistancePoints([]);
    setAreaPoints([]);
    setTakeoffPoints([]);
    setWallTakeoffEntityId(undefined);
  };

  const handleTakeoffReady = (draft: CadTakeoffDraft) => {
    if (draft.highlightGeometry) {
      draft.highlightGeometry.forEach((pt) => checkAndTurnOffWipNearPoint(pt));
    }
    onTakeoffReady?.(rccRibbonTakeoffSelection
      ? { ...draft, rccCategory: rccRibbonTakeoffSelection.category, rccLabel: rccRibbonTakeoffSelection.element }
      : draft);
    setRccRibbonTakeoffSelection(null);
  };

  useEffect(() => {
    if (!['wall_takeoff', 'area_takeoff'].includes(activeTool) || takeoffPoints.length === 0) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelTakeoffSelection();
      if (
        event.key === 'Enter' &&
        activeTool === 'wall_takeoff' &&
        continuousWallTakeoffActivities.includes(activeActivityLayer) &&
        takeoffPoints.length >= 2
      ) {
        event.preventDefault();
        finishWallTakeoff();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTool, activeActivityLayer, takeoffPoints.length, finishWallTakeoff]);

  useEffect(() => {
    if (rectificationActivity) {
      const isArea = areaTakeoffActivities.includes(mapRectificationToActivity(rectificationActivity));
      const mode = rectificationTakeoffMode || (isArea ? 'area_takeoff' : 'wall_takeoff');
      const act = mapRectificationToActivity(rectificationActivity);
      beginTakeoff(mode, act);
      onClearRectificationTakeoffMode?.();
    }
  }, [rectificationActivity, rectificationTakeoffMode]);

  // Photo Upload Handler for Photo Markups
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingMarkupLocation) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      const m: CadMarkup = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'photo',
        createdAt: new Date().toISOString(),
        color: '#38bdf8',
        points: [pendingMarkupLocation],
        attachmentUrl: dataUrl,
        attachmentName: file.name,
        text: file.name,
      };
      setMarkups((prev) => [...prev, m]);
      setPendingMarkupLocation(null);
      setLastMeasurement(`Photo "${file.name}" attached to CAD drawing.`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Markups JSON Import Handler
  const handleImportMarkupsJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const imported = importMarkupsFromJson(content);
      if (imported.length > 0) {
        setMarkups((prev) => [...prev, ...imported]);
        setLastMeasurement(`Imported ${imported.length} markups successfully.`);
      } else {
        alert('Invalid or empty markups JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  // File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const loadDxf = async (content: string, fileName: string) => {
      try {
        const { parseDxfString } = await import('../../utils/cadParser');
        const parsed = parseDxfString(content, fileName, currentUnit);
        onUpdateDrawing(parsed);
        setTimeout(() => handleFitExtents(), 50);
      } catch (error: any) {
        alert(`Error reading DXF: ${error.message || 'Invalid format'}`);
      }
    };

    if (file.name.toLowerCase().endsWith('.dwg')) {
      convertDwgToDxf(file)
        .then(({ dxfString, fileName }) => loadDxf(dxfString, fileName))
        .catch((error: Error) => alert(`DWG conversion failed: ${error.message}`));
      e.target.value = '';
      return;
    }

    if (file.name.toLowerCase().endsWith('.dxf')) {
      void (async () => {
        try {
          const buffer = await file.arrayBuffer();
          const signature = new TextDecoder().decode(buffer.slice(0, 22));
          if (signature.startsWith('AutoCAD Binary DXF')) {
            const parsed = parseDxfBufferWithCadEngine(buffer, file.name, currentUnit);
            if (!parsed) throw new Error('No supported CAD entities were found.');
            onUpdateDrawing(parsed);
            setTimeout(() => handleFitExtents(), 50);
          } else {
            await loadDxf(new TextDecoder().decode(buffer), file.name);
          }
        } catch (error: any) {
          alert(`Error reading DXF: ${error.message || 'Invalid format'}`);
        }
      })();
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-hidden select-none">
      {/* Top CAD Reading & Viewport Toolbar */}
      <div className="h-11 px-3 border-b border-neutral-800/80 bg-neutral-900/70 backdrop-blur-md flex items-center justify-between gap-2 z-10 text-xs min-w-0 overflow-hidden">
        {/* Left Interactive CAD Tools */}
        <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div className="flex w-max items-center gap-1">
            <div className="relative">
              <button
                type="button"
                ref={toolsButtonRef}
                onClick={toggleToolsDropdown}
                aria-expanded={isToolsDropdownOpen}
                className="flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 transition-colors hover:bg-cyan-500/25"
              >
                TOOLS
              </button>

              {isToolsDropdownOpen && toolsDropdownPosition && createPortal(
                <div
                  style={toolsDropdownPosition}
                  className="fixed z-[100] w-[22rem] max-h-[75vh] overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900/98 p-2 shadow-2xl backdrop-blur-md"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex w-full items-center justify-between rounded-md border border-neutral-700 bg-neutral-950/60 px-2 py-1.5">
                      <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">Unit</span>
                      <select
                        value={currentUnit}
                        onChange={(e) => {
                          const u = e.target.value as DrawingUnit;
                          setCurrentUnit(u);
                          if (drawing) {
                            import('../../utils/cadParser').then(({ getUnitScaleFactor }) => {
                              onUpdateDrawing({
                                ...drawing,
                                units: u,
                                unitScaleFactor: getUnitScaleFactor(u),
                              });
                            });
                          }
                        }}
                        className="bg-transparent text-neutral-200 font-mono text-xs focus:outline-hidden cursor-pointer"
                      >
                        <option value="m">m</option>
                        <option value="mm">mm</option>
                        <option value="cm">cm</option>
                        <option value="in">in</option>
                        <option value="ft">ft</option>
                      </select>
                    </div>

                    <button
                      onClick={() => {
                        setActiveTool('select');
                        setWallSelectionMessage(null);
                        setDistancePoints([]);
                        setAreaPoints([]);
                        onSelectWallBoundary?.([]);
                      }}
                      title="Entity Inspection & Box Selection"
                      className={`p-1.5 rounded-md transition-colors ${
                        activeTool === 'select'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <MousePointer className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool('wall_select');
                        setWallSelectionMessage(null);
                        setDistancePoints([]);
                        setAreaPoints([]);
                        setTakeoffPoints([]);
                        onSelectWallBoundary?.([]);
                      }}
                      title="Select a complete wall boundary from connected entities"
                      className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] transition-colors ${activeTool === 'wall_select' ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300' : 'border-transparent text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200'}`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Wall Boundary
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('pan');
                        setDistancePoints([]);
                        setAreaPoints([]);
                      }}
                      title="Pan CAD Viewport"
                      className={`p-1.5 rounded-md transition-colors ${
                        activeTool === 'pan'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Hand className="w-4 h-4" />
                    </button>

                    <div className="h-4 w-px bg-neutral-800 mx-1" />

                    <button
                      onClick={() => {
                        setActiveTool('measure_distance');
                        setDistancePoints([]);
                        setAreaPoints([]);
                      }}
                      title="Linear Distance Measurement Tool"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_distance'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Ruler className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Ruler</span>
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('measure_area');
                        setDistancePoints([]);
                        setContinuousPoints([]);
                        setAreaPoints([]);
                        setTakeoffPoints([]);
                      }}
                      title="Polygon Area Measurement Tool"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_area'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Square className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Area</span>
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('measure_continuous');
                        setDistancePoints([]);
                        setContinuousPoints([]);
                        setAreaPoints([]);
                      }}
                      title="Continuous Multi-Point Distance Measurement (Double-click to finish)"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_continuous'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Activity className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Continuous</span>
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('measure_radius');
                        setActiveCircleOrArc(null);
                      }}
                      title="Measure Circle/Arc Radius, Diameter & Arc Length"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_radius' || activeTool === 'measure_arc'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Circle className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Radius/Arc</span>
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('measure_angle');
                        setAnglePoints([]);
                      }}
                      title="Measure Angle Between 3 Points"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_angle'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Compass className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Angle</span>
                    </button>

                    <button
                      onClick={() => {
                        setActiveTool('measure_coordinate');
                      }}
                      title="Pick Point Coordinate (X, Y)"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        activeTool === 'measure_coordinate'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <MapPin className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Coord</span>
                    </button>

                    <button
                      onClick={() => {
                        setPendingTakeoffMode('wall_takeoff');
                        setActiveTool('select');
                        setDistancePoints([]);
                        setAreaPoints([]);
                        setTakeoffPoints([]);
                        setWallTakeoffEntityId(undefined);
                      }}
                      title="Select wall start and end points for a finishing takeoff"
                      className={`p-1.5 rounded-md transition-colors text-[11px] ${activeTool === 'wall_takeoff' || pendingTakeoffMode === 'wall_takeoff' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'}`}
                    >
                      Wall Takeoff
                    </button>

                    <button
                      onClick={() => {
                        setPendingTakeoffMode('area_takeoff');
                        setActiveTool('select');
                        setDistancePoints([]);
                        setAreaPoints([]);
                        setTakeoffPoints([]);
                        setWallTakeoffEntityId(undefined);
                      }}
                      title="Select area vertices and return to the first point to finish the takeoff"
                      className={`p-1.5 rounded-md transition-colors text-[11px] ${activeTool === 'area_takeoff' || pendingTakeoffMode === 'area_takeoff' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'}`}
                    >
                      Area Takeoff
                    </button>

                    <div className="h-4 w-px bg-neutral-800 mx-1" />

                    <button
                      onClick={() => handleFitExtents('building')}
                      title="Focus & Fit Building Model to Screen"
                      className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-cyan-300 bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/40 rounded transition-colors shadow-xs cursor-pointer"
                    >
                      <LocateFixed className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Focus Building</span>
                    </button>

                    <label
                      className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-neutral-950 bg-cyan-400 hover:bg-cyan-300 border border-cyan-300 rounded transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Upload</span>
                      <input
                        type="file"
                        accept=".dxf,.dwg"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>

                    <button
                      onClick={() => handleFitExtents('all')}
                      title="Fit Entire Drawing Extents (Including Title Blocks & Outliers)"
                      className="p-1.5 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setScale((s) => Math.min(s * 1.3, 50000))}
                      title="Zoom In"
                      className="p-1.5 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setScale((s) => Math.max(s * 0.75, 0.000005))}
                      title="Zoom Out"
                      className="p-1.5 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>

                    <div className="h-4 w-px bg-neutral-800 mx-1" />

                    <button
                      onClick={() => setShowDimensions(!showDimensions)}
                      title="Toggle Live Dimension Tags on Drawing"
                      className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                        showDimensions
                          ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                          : 'text-neutral-500 border-transparent hover:bg-neutral-800'
                      }`}
                    >
                      DIM
                    </button>

                    <button
                      onClick={() => setShowCadText(!showCadText)}
                      title="Toggle CAD drawing annotations"
                      className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                        showCadText
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'text-neutral-500 border-transparent hover:bg-neutral-800'
                      }`}
                    >
                      TEXT
                    </button>

                    <button
                      onClick={() => setIsSearchOpen(!isSearchOpen)}
                      title="Search drawing text (Ctrl+F)"
                      className={`p-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                        isSearchOpen
                          ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                          : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      <Search className="w-4 h-4" />
                      <span className="hidden sm:inline text-[11px]">Search</span>
                    </button>

                    {availableLayouts.length > 1 && (
                      <div className="flex items-center bg-neutral-950 rounded p-0.5 border border-neutral-800 ml-0.5">
                        {availableLayouts.map((layout) => (
                          <button
                            key={layout}
                            onClick={() => setActiveLayout(layout)}
                            title={`Switch to ${layout}`}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                              activeLayout === layout
                                ? 'bg-neutral-700 text-cyan-300'
                                : 'text-neutral-500 hover:text-neutral-300'
                            }`}
                          >
                            {layout === 'Model' ? 'Model' : layout.length > 10 ? layout.slice(0, 10) + '…' : layout}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      onClick={() => setSnapEnabled(!snapEnabled)}
                      title="Toggle Magnetic Snap (Endpoints, Midpoints, Centers, Intersections)"
                      className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                        snapEnabled
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'text-neutral-500 border-transparent hover:bg-neutral-800'
                      }`}
                    >
                      SNAP
                    </button>

                    <button
                      onClick={() => setShowMagnifier(!showMagnifier)}
                      title="Toggle Virtual Cursor Precision Magnifier Lens"
                      className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                        showMagnifier
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'text-neutral-500 border-transparent hover:bg-neutral-800'
                      }`}
                    >
                      MAG
                    </button>

                    <button
                      onClick={() => setGridEnabled(!gridEnabled)}
                      title="Toggle Grid Lines"
                      className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                        gridEnabled
                          ? 'bg-neutral-800 text-neutral-200 border-neutral-700'
                          : 'text-neutral-500 border-transparent hover:bg-neutral-800'
                      }`}
                    >
                      GRID
                    </button>

                    <button
                      onClick={() => setLineWeightMultiplier((w) => (w === 1 ? 1.8 : w === 1.8 ? 2.5 : 1))}
                      title={`Line Stroke Weight: ${lineWeightMultiplier}x`}
                      className="px-2 py-1 text-[11px] font-mono text-neutral-300 bg-neutral-800 hover:bg-neutral-700 rounded border border-neutral-700 cursor-pointer"
                    >
                      {lineWeightMultiplier}X
                    </button>

                    <div className="flex items-center bg-neutral-950 rounded p-0.5 border border-neutral-800 ml-1">
                      <button
                        onClick={() => setTheme('dark')}
                        title="AutoCAD Classic Dark Theme"
                        className={`p-1 rounded text-[10px] font-medium transition-colors ${
                          theme === 'dark' ? 'bg-neutral-800 text-cyan-300' : 'text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        Dark
                      </button>
                      <button
                        onClick={() => setTheme('blueprint')}
                        title="Architectural Blueprint Theme"
                        className={`p-1 rounded text-[10px] font-medium transition-colors ${
                          theme === 'blueprint' ? 'bg-neutral-800 text-sky-300' : 'text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        Blueprint
                      </button>
                      <button
                        onClick={() => setTheme('paper')}
                        title="High-Contrast Paper White (Site Tablet Reading)"
                        className={`p-1 rounded text-[10px] font-medium transition-colors ${
                          theme === 'paper' ? 'bg-white text-slate-900 font-bold' : 'text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        Paper
                      </button>
                    </div>
                  </div>
                </div>,
                document.body
              )}
            </div>
          </div>
        </div>

        {/* Right Tools: Smart Takeoff Scan, Unit, Upload, Help */}
        <div className="flex shrink-0 items-center gap-2">
          {takeoffPoints.length > 0 && (activeTool === 'wall_takeoff' || activeTool === 'area_takeoff') && (
            <>
              {activeTool === 'wall_takeoff' && takeoffPoints.length >= 2 && (
                <button
                  type="button"
                  onClick={() => finishWallTakeoff()}
                  className="flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/30"
                >
                  <Check className="h-3.5 w-3.5" />
                  {rectificationActivity ? 'Finish & Raise Ticket' : 'Finish Takeoff (Enter)'}
                </button>
              )}
              {activeTool === 'area_takeoff' && takeoffPoints.length >= 3 && (
                <button
                  type="button"
                  onClick={() => {
                    const unitFactor = getUnitScaleFactor(currentUnit);
                    const measuredArea = polygonArea(takeoffPoints) * unitFactor * unitFactor;
                    const perim = polylineLength(takeoffPoints, true) * unitFactor;
                    setActiveTool('select');
                    setTakeoffPoints([]);
                    handleTakeoffReady({
                      mode: 'area',
                      floorId,
                      activity: activeActivityLayer,
                      highlightGeometry: takeoffPoints,
                      cadEntityId: undefined,
                      wallBoundaryEntityIds: [],
                      length: 0,
                      area: measuredArea,
                      perimeter: perim,
                      estimatedThickness: 0,
                      cadLayer: 'CAD',
                    });
                  }}
                  className="flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/30"
                >
                  <Check className="h-3.5 w-3.5" />
                  {rectificationActivity ? 'Finish & Raise Ticket' : 'Finish Area Takeoff'}
                </button>
              )}
              <button
                type="button"
                onClick={cancelTakeoffSelection}
                title="Cancel takeoff selection (Esc)"
                className="flex shrink-0 items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            </>
          )}

          {/* Smart Auto-Takeoff Scan button */}
          {onOpenSmartScan && (
            <button
              onClick={onOpenSmartScan}
              title="Intelligent Drawing Scanner: Auto-detect walls, columns, slabs, and openings"
              className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-amber-950 bg-amber-400 hover:bg-amber-300 rounded transition-colors shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-950" />
              <span className="hidden 2xl:inline">Smart Takeoff Scan</span>
            </button>
          )}

          {/* DWG Workflow Guidance */}
          <button
            onClick={onOpenDwgGuide}
            title="DWG conversion guidance"
            className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 rounded transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Viewport Workspace */}
      <div
        ref={containerRef}
        className="flex-1 relative cursor-crosshair overflow-hidden touch-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full touch-none" />

        {/* Mobile Floating Quick-Action Buttons */}
        <div className="absolute right-3.5 bottom-12 lg:hidden z-30 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(s * 1.35, 50000))}
            className="w-10 h-10 rounded-full bg-neutral-900/95 border border-cyan-500/40 text-cyan-300 flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <Plus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(s * 0.75, 0.000005))}
            className="w-10 h-10 rounded-full bg-neutral-900/95 border border-neutral-700 text-neutral-300 flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <Minus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleFitExtents('building')}
            className="w-10 h-10 rounded-full bg-cyan-950/95 border border-cyan-400 text-cyan-300 flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
            title="Fit Building to Screen"
            aria-label="Fit Building to Screen"
          >
            <LocateFixed className="w-5 h-5 text-cyan-400" />
          </button>
          <button
            type="button"
            onClick={() => handleFitExtents('all')}
            className="w-10 h-10 rounded-full bg-neutral-900/95 border border-neutral-700 text-neutral-300 flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
            title="Fit Entire Drawing Extents"
            aria-label="Fit Entire Drawing Extents"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {wallSelectionMessage && activeTool === 'wall_select' && (
          <div role="status" className="absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded border border-amber-500/40 bg-neutral-900/95 px-3 py-2 text-xs text-amber-200 shadow-lg">
            {wallSelectionMessage}
          </div>
        )}

        {rectificationActivity && (
          <div className="absolute left-1/2 top-3 z-30 -translate-x-1/2 flex flex-wrap max-w-[95vw] sm:max-w-none items-center justify-center gap-2 rounded-lg border border-rose-500/60 bg-neutral-900/98 px-3 py-1.5 sm:px-4 sm:py-2 text-xs text-rose-200 shadow-2xl backdrop-blur-md">
            <span className="flex h-2 w-2 rounded-full bg-rose-500 animate-ping" />
            <span>
              Rectification: <strong className="text-white font-semibold">{rectificationActivity}</strong>.
              {activeTool === 'wall_takeoff' ? (
                <span className="text-rose-300"> Click wall start & end points (same as quantity takeoff).</span>
              ) : activeTool === 'area_takeoff' ? (
                <span className="text-rose-300"> Pick boundary points to enclose defective area.</span>
              ) : (
                <span className="text-rose-300"> Pick wall points or select an element to raise a ticket.</span>
              )}
            </span>
            <div className="flex items-center gap-1.5 ml-2 border-l border-rose-500/30 pl-2">
              <button
                type="button"
                onClick={() => {
                  const mapped = mapRectificationToActivity(rectificationActivity);
                  beginTakeoff('wall_takeoff', mapped);
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  activeTool === 'wall_takeoff'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-neutral-800 text-rose-200 hover:bg-neutral-700'
                }`}
              >
                Wall Takeoff
              </button>
              <button
                type="button"
                onClick={() => {
                  const mapped = mapRectificationToActivity(rectificationActivity);
                  beginTakeoff('area_takeoff', mapped);
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  activeTool === 'area_takeoff'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-neutral-800 text-rose-200 hover:bg-neutral-700'
                }`}
              >
                Area Takeoff
              </button>
              {onOpenRaiseTicketModal && (
                <button
                  type="button"
                  onClick={onOpenRaiseTicketModal}
                  className="rounded bg-rose-700 hover:bg-rose-600 text-white font-semibold px-2 py-0.5 text-[11px] transition-colors"
                >
                  Raise Ticket
                </button>
              )}
              {onCancelRectificationMode && (
                <button
                  type="button"
                  onClick={onCancelRectificationMode}
                  className="ml-1 rounded px-2 py-0.5 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white"
                >
                  Exit
                </button>
              )}
            </div>
          </div>
        )}

        {pendingTakeoffMode && (
          <div
            className="absolute left-3 top-3 z-30 w-64 rounded-md border border-neutral-700 bg-neutral-900/98 p-3 shadow-xl"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-neutral-100">{rccTakeoffPreset ? `RCC Concrete · ${rccTakeoffPreset.category}` : 'Choose activity'}</h3>
                <p className="mt-0.5 text-[10px] text-neutral-500">Then select geometry on the drawing</p>
              </div>
              <button type="button" title="Cancel takeoff" onClick={cancelTakeoffSelection} className="rounded p-1 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {rccTakeoffPreset ? (
                <button
                  type="button"
                  onClick={() => beginTakeoff(pendingTakeoffMode, 'Concrete')}
                  className="block w-full rounded bg-cyan-500/10 px-2.5 py-2 text-left text-xs text-cyan-200 transition-colors hover:bg-cyan-500/20"
                >
                  Select {rccTakeoffPreset.mode === 'wall' ? 'beam path' : 'element area'} on drawing
                </button>
              ) : FINISHING_ACTIVITY_SEQUENCE
                .filter(({ value }) => (pendingTakeoffMode === 'wall_takeoff' ? wallTakeoffActivities : areaTakeoffActivities).includes(value))
                .map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => beginTakeoff(pendingTakeoffMode, item.value)}
                    className="block w-full rounded px-2.5 py-2 text-left text-xs text-neutral-300 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200"
                  >
                    {item.label}
                  </button>
                ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleNavigationPanel}
          title={isNavigationPanelVisible ? 'Hide navigation panel' : 'Show navigation panel'}
          aria-label={isNavigationPanelVisible ? 'Hide navigation panel' : 'Show navigation panel'}
          aria-expanded={isNavigationPanelVisible}
          className={`absolute top-3 z-50 flex h-9 w-9 items-center justify-center rounded border border-neutral-700 bg-neutral-900/95 text-neutral-300 shadow-lg transition-all duration-200 hover:border-cyan-500/50 hover:text-cyan-300 ${isNavigationPanelVisible ? 'left-[17rem]' : 'left-3'}`}
        >
          {isNavigationPanelVisible ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleLayersPanel}
          title={isLayersPanelVisible ? 'Hide CAD layers' : 'Show CAD layers'}
          aria-label={isLayersPanelVisible ? 'Hide CAD layers' : 'Show CAD layers'}
          className={`absolute top-14 z-20 flex h-9 w-9 items-center justify-center rounded border border-neutral-700 bg-neutral-900/95 text-neutral-300 shadow-lg transition-all duration-200 hover:border-cyan-500/50 hover:text-cyan-300 ${isNavigationPanelVisible ? 'left-[17rem]' : 'left-3'}`}
        >
          <Layers className="h-4 w-4" />
        </button>

        {/* Floating HUD Tooltip for Hovered CAD Entity */}
        {hoverEntity && !selectedEntity && (
          <div className="absolute top-3 left-3 bg-neutral-900/90 border border-neutral-700 backdrop-blur-md px-3 py-2 rounded shadow-lg text-xs font-mono pointer-events-none z-10 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-bold text-amber-400">{hoverEntity.type}</span>
              <span className="text-neutral-500">·</span>
              <span className="text-neutral-300">{hoverEntity.layer}</span>
            </div>
            {hoverEntity.length !== undefined && hoverEntity.length > 0 && (
              <div className="text-neutral-400 text-[11px]">
                Length: <span className="text-cyan-300">{hoverEntity.length.toFixed(2)} {currentUnit}</span>
              </div>
            )}
            {hoverEntity.area !== undefined && hoverEntity.area > 0 && (
              <div className="text-neutral-400 text-[11px]">
                Area: <span className="text-emerald-300">{hoverEntity.area.toFixed(2)} {currentUnit}²</span>
              </div>
            )}
          </div>
        )}

        {/* Selected Entity Float Banner */}
        {selectedEntity && (
          <div className="absolute top-3 left-3 bg-neutral-900/95 border border-cyan-500/50 backdrop-blur-md px-3.5 py-2.5 rounded-lg shadow-xl text-xs flex items-center gap-3 z-10">
            <div>
              <span className="text-[10px] uppercase font-semibold text-cyan-400 block tracking-wider">
                Selected CAD Entity
              </span>
              <div className="flex items-center gap-2 mt-0.5 text-neutral-200">
                <span className="font-mono font-semibold">{selectedEntity.type}</span>
                <span className="text-neutral-500">·</span>
                <span className="font-mono text-neutral-400">{selectedEntity.layer}</span>
                {selectedEntity.length !== undefined && selectedEntity.length > 0 && (
                  <>
                    <span className="text-neutral-500">·</span>
                    <span className="font-mono text-cyan-300">
                      {selectedEntity.length.toFixed(2)} {currentUnit}
                    </span>
                  </>
                )}
                {selectedEntity.area !== undefined && selectedEntity.area > 0 && (
                  <>
                    <span className="text-neutral-500">·</span>
                    <span className="font-mono text-cyan-300">
                      {selectedEntity.area.toFixed(2)} {currentUnit}²
                    </span>
                  </>
                )}
              </div>
            </div>

            {onOpenClassifyModal && (
              <button
                onClick={onOpenClassifyModal}
                className="px-3 py-1.5 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded text-xs transition-colors whitespace-nowrap"
              >
                Classify Element
              </button>
            )}

            {onOpenRaiseTicketModal && (
              <button
                type="button"
                onClick={onOpenRaiseTicketModal}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded text-xs transition-colors whitespace-nowrap flex items-center gap-1.5 shadow-md shadow-rose-950"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Raise a Ticket</span>
              </button>
            )}
            <button
              onClick={() => setIsPropertiesOpen(true)}
              title="View full entity properties"
              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded text-xs transition-colors whitespace-nowrap flex items-center gap-1"
            >
              <Info className="w-3 h-3 text-cyan-400" />
              Properties
            </button>
            {onDeleteEntity && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete CAD entity ${selectedEntity.id}?`)) {
                    onDeleteEntity(selectedEntity.id);
                    setIsPropertiesOpen(false);
                  }
                }}
                title="Delete selected CAD entity"
                className="px-2.5 py-1.5 bg-rose-600/15 hover:bg-rose-600/25 text-rose-300 border border-rose-500/40 rounded text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
          </div>
        )}

        {/* Floating Quick Action: Focus Building & Upload Drawing Buttons */}
        {drawing && (
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            <button
              onClick={() => handleFitExtents('building')}
              title="Focus and frame building floor plan"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900/90 hover:bg-neutral-800 text-cyan-300 border border-cyan-500/40 backdrop-blur-md rounded-md shadow-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5 text-cyan-400" />
              <span>Focus Building</span>
            </button>
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-900/90 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 backdrop-blur-md rounded-md shadow-lg text-xs font-medium transition-colors cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>Upload</span>
              <input
                type="file"
                accept=".dxf,.dwg"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <button
              onClick={() => handleFitExtents('all')}
              title="Fit entire drawing extents (including title blocks)"
              className="p-1.5 bg-neutral-900/90 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 backdrop-blur-md rounded-md shadow-lg transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Continuous Length Measurement Active Banner */}
        {activeTool === 'measure_continuous' && continuousPoints.length > 0 && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 bg-neutral-900/95 border border-purple-500/50 rounded-lg shadow-xl px-3 py-2 flex items-center gap-3 backdrop-blur-md text-xs">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-purple-400" />
              <span className="text-neutral-200">
                <span className="font-semibold text-purple-300">{continuousPoints.length}</span> points placed
              </span>
            </div>
            <button
              onClick={() => {
                if (continuousPoints.length >= 2) {
                  const total = polylineLength(continuousPoints, false);
                  setLastMeasurement(`Continuous Length: ${total.toFixed(3)} ${currentUnit} (${continuousPoints.length} vertices)`);
                }
                setContinuousPoints([]);
              }}
              className="px-2 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded font-medium text-[11px] transition-colors"
            >
              Finish
            </button>
            <button
              onClick={() => setContinuousPoints([])}
              className="p-1 text-neutral-400 hover:text-neutral-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Floating Area Helper: Perimeter x Height */}
        {activeAreaSummary && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 bg-neutral-900/98 border border-emerald-500/50 rounded-xl shadow-2xl p-3.5 backdrop-blur-md text-xs w-80 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-neutral-800">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <Calculator className="w-4 h-4" />
                <span>Area & Surface Helper</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveAreaSummary(null)}
                className="p-0.5 text-neutral-400 hover:text-neutral-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-neutral-400">Enclosed Area:</span>
                <span className="text-neutral-100 font-bold tabular-nums">
                  {activeAreaSummary.area.toFixed(3)} {currentUnit}²
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Perimeter:</span>
                <span className="text-neutral-100 font-bold tabular-nums">
                  {activeAreaSummary.perimeter.toFixed(3)} {currentUnit}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-neutral-800">
                <span className="text-neutral-400">Height:</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={areaWallHeight}
                    onChange={(e) => setAreaWallHeight(Math.max(0.1, parseFloat(e.target.value) || 3.0))}
                    className="w-16 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-right text-emerald-300 font-bold text-xs outline-none"
                  />
                  <span className="text-neutral-400">{currentUnit}</span>
                </div>
              </div>

              <div className="flex justify-between bg-emerald-950/40 p-2 rounded border border-emerald-800/60 mt-1">
                <div>
                  <div className="text-[10px] text-emerald-400 font-sans">Wall Surface (Perimeter × Height)</div>
                  <div className="text-sm font-bold text-emerald-300 tabular-nums">
                    {(activeAreaSummary.perimeter * areaWallHeight).toFixed(3)} {currentUnit}²
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-emerald-400 font-sans">Volume (Area × Height)</div>
                  <div className="text-sm font-bold text-emerald-300 tabular-nums">
                    {(activeAreaSummary.area * areaWallHeight).toFixed(3)} {currentUnit}³
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Measurement Live Readout Toast */}
        {lastMeasurement && (
          <div className="absolute bottom-10 left-3 bg-neutral-900/90 border border-sky-500/40 px-3 py-1.5 rounded text-xs font-mono text-sky-300 shadow-lg z-10">
            {lastMeasurement}
          </div>
        )}

        {/* ========== TEXT SEARCH PANEL ========== */}
        {isSearchOpen && drawing && (
          <div className="absolute top-14 right-3 z-30 w-80 max-h-[70vh] bg-neutral-900/98 border border-neutral-700 rounded-lg shadow-2xl backdrop-blur-md flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3 py-2.5 border-b border-neutral-800 flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="Search drawing text, layers, handles…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent text-xs text-neutral-100 placeholder-neutral-500 outline-none"
              />
              <span className="text-[10px] text-neutral-500 shrink-0 tabular-nums">{searchResults.length}</span>
              <button onClick={handleExportAllText} title="Export all text to .txt file" className="p-1 text-neutral-500 hover:text-cyan-300 transition-colors">
                <Download className="w-3 h-3" />
              </button>
              <button onClick={() => setIsSearchOpen(false)} className="p-1 text-neutral-500 hover:text-neutral-200 transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto max-h-[55vh]">
              {searchResults.length === 0 ? (
                <div className="px-4 py-8 text-center text-neutral-500 text-xs">No text entities found</div>
              ) : (
                searchResults.slice(0, 200).map((ent) => {
                  const txt = (ent.text || ent.raw?.text || '').replace(/\r?\n/g, ' ');
                  return (
                    <button
                      key={ent.id}
                      onClick={() => {
                        zoomToEntity(ent.id);
                        setIsSearchOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 border-b border-neutral-800/50 hover:bg-cyan-500/10 transition-colors group"
                    >
                      <div className="text-[11px] text-neutral-200 truncate">{txt || '(empty)'}</div>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-neutral-500">
                        <span>{ent.type}</span>
                        <span>·</span>
                        <span>{ent.layer}</span>
                        {ent.handle && <><span>·</span><span className="font-mono">{ent.handle}</span></>}
                        <ChevronRight className="w-3 h-3 ml-auto opacity-0 group-hover:opacity-100 text-cyan-400 transition-opacity" />
                      </div>
                    </button>
                  );
                })
              )}
              {searchResults.length > 200 && (
                <div className="px-3 py-2 text-center text-[10px] text-neutral-500">
                  Showing 200 of {searchResults.length} results. Narrow your search.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========== ENTITY PROPERTIES DRAWER ========== */}
        {isPropertiesOpen && selectedEntity && (() => {
          const ent = selectedEntity;
          const copyToClipboard = (label: string, value: string) => {
            navigator.clipboard.writeText(value).then(() => {
              setCopiedProperty(label);
              setTimeout(() => setCopiedProperty(null), 1200);
            });
          };
          const PropertyRow = ({ label, value, mono = true }: { label: string; value: string | number | undefined | null; mono?: boolean }) => {
            if (value === undefined || value === null || value === '') return null;
            const displayValue = typeof value === 'number' ? value.toFixed(4) : String(value);
            return (
              <div className="flex items-start justify-between gap-2 px-3 py-1.5 hover:bg-neutral-800/50 group">
                <span className="text-[10px] text-neutral-500 shrink-0 pt-0.5 uppercase tracking-wide">{label}</span>
                <div className="flex items-center gap-1 min-w-0">
                  <span className={`text-[11px] text-neutral-200 text-right truncate ${mono ? 'font-mono' : ''}`} title={displayValue}>
                    {displayValue}
                  </span>
                  <button
                    onClick={() => copyToClipboard(label, displayValue)}
                    className="p-0.5 opacity-0 group-hover:opacity-100 text-neutral-500 hover:text-cyan-300 transition-opacity shrink-0"
                    title={`Copy ${label}`}
                  >
                    {copiedProperty === label ? <span className="text-[9px] text-emerald-400">✓</span> : <Copy className="w-2.5 h-2.5" />}
                  </button>
                </div>
              </div>
            );
          };
          const bbox = ent.boundingBox;
          const allProps: { label: string; value: string | number | undefined | null; mono?: boolean }[] = [
            { label: 'ID', value: ent.id },
            { label: 'Handle', value: ent.handle },
            { label: 'Type', value: ent.type },
            { label: 'Layer', value: ent.layer },
            { label: 'Color', value: ent.color },
            { label: 'Linetype', value: ent.lineTypeName || 'Continuous' },
            { label: 'Lineweight', value: ent.lineWeight },
          ];
          if (ent.startPoint) {
            allProps.push({ label: 'Start X', value: ent.startPoint.x });
            allProps.push({ label: 'Start Y', value: ent.startPoint.y });
          }
          if (ent.endPoint) {
            allProps.push({ label: 'End X', value: ent.endPoint.x });
            allProps.push({ label: 'End Y', value: ent.endPoint.y });
          }
          if (ent.center) {
            allProps.push({ label: 'Center X', value: ent.center.x });
            allProps.push({ label: 'Center Y', value: ent.center.y });
          }
          if (ent.radius !== undefined) allProps.push({ label: 'Radius', value: ent.radius });
          if (ent.length !== undefined && ent.length > 0) allProps.push({ label: 'Length', value: `${ent.length.toFixed(4)} ${currentUnit}` });
          if (ent.area !== undefined && ent.area > 0) allProps.push({ label: 'Area', value: `${ent.area.toFixed(4)} ${currentUnit}²` });
          if (ent.vertices) allProps.push({ label: 'Vertices', value: ent.vertices.length });
          if (ent.isClosed) allProps.push({ label: 'Closed', value: 'Yes' });
          if (ent.textHeight) allProps.push({ label: 'Text Height', value: ent.textHeight });
          if (ent.text) allProps.push({ label: 'Text', value: ent.text, mono: false });
          if (bbox) {
            allProps.push({ label: 'BBox Min', value: `(${bbox.minX.toFixed(3)}, ${bbox.minY.toFixed(3)})` });
            allProps.push({ label: 'BBox Max', value: `(${bbox.maxX.toFixed(3)}, ${bbox.maxY.toFixed(3)})` });
            allProps.push({ label: 'BBox Size', value: `${(bbox.maxX - bbox.minX).toFixed(3)} × ${(bbox.maxY - bbox.minY).toFixed(3)}` });
          }

          return (
            <div className="absolute top-14 left-3 z-30 w-72 max-h-[70vh] bg-neutral-900/98 border border-cyan-500/30 rounded-lg shadow-2xl backdrop-blur-md flex flex-col overflow-hidden animate-in fade-in slide-in-from-left-2 duration-150">
              <div className="px-3 py-2.5 border-b border-neutral-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="text-xs font-semibold text-neutral-200">Entity Properties</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      const json = JSON.stringify({
                        id: ent.id, handle: ent.handle, type: ent.type, layer: ent.layer,
                        color: ent.color, lineTypeName: ent.lineTypeName, lineWeight: ent.lineWeight,
                        startPoint: ent.startPoint, endPoint: ent.endPoint, center: ent.center,
                        radius: ent.radius, length: ent.length, area: ent.area,
                        vertices: ent.vertices?.length, isClosed: ent.isClosed,
                        text: ent.text, textHeight: ent.textHeight,
                        boundingBox: ent.boundingBox,
                      }, null, 2);
                      navigator.clipboard.writeText(json);
                      setCopiedProperty('JSON');
                      setTimeout(() => setCopiedProperty(null), 1200);
                    }}
                    title="Copy entity properties as JSON"
                    className="p-1 text-neutral-500 hover:text-cyan-300 transition-colors text-[10px]"
                  >
                    {copiedProperty === 'JSON' ? '✓ Copied' : 'Copy JSON'}
                  </button>
                  <button onClick={() => setIsPropertiesOpen(false)} className="p-1 text-neutral-500 hover:text-neutral-200 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-neutral-800/50">
                {allProps.map((p) => (
                  <PropertyRow key={p.label} label={p.label} value={p.value} mono={p.mono !== false} />
                ))}
              </div>
            </div>
          );
        })()}

        {floors.length > 0 && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-30">
            <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-md border border-cyan-500/40 bg-neutral-900/75 px-1.5 py-1 shadow-lg backdrop-blur-sm">
              <button
                type="button"
                aria-label="Go to previous floor"
                title="Previous floor"
                disabled={floors.findIndex((floor) => floor.id === floorId) <= 0}
                onClick={() => {
                  const floorIndex = floors.findIndex((floor) => floor.id === floorId);
                  if (floorIndex > 0) onSelectFloor(floors[floorIndex - 1].id);
                }}
                className="flex h-7 w-8 shrink-0 items-center justify-center rounded text-cyan-300 transition-colors hover:bg-cyan-900/40 disabled:cursor-not-allowed disabled:text-neutral-600"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="max-w-56 truncate px-2 text-center text-xs font-semibold text-cyan-300" title={floors.find((floor) => floor.id === floorId)?.name || 'Select floor'}>
                {floors.find((floor) => floor.id === floorId)?.name || 'Select floor'}
              </span>
              <button
                type="button"
                aria-label="Go to next floor"
                title="Next floor"
                disabled={floors.findIndex((floor) => floor.id === floorId) < 0 || floors.findIndex((floor) => floor.id === floorId) >= floors.length - 1}
                onClick={() => {
                  const floorIndex = floors.findIndex((floor) => floor.id === floorId);
                  if (floorIndex >= 0 && floorIndex < floors.length - 1) onSelectFloor(floors[floorIndex + 1].id);
                }}
                className="flex h-7 w-8 shrink-0 items-center justify-center rounded text-cyan-300 transition-colors hover:bg-cyan-900/40 disabled:cursor-not-allowed disabled:text-neutral-600"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Hidden File Inputs for Photo & Markups JSON */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />
      <input
        ref={markupsJsonInputRef}
        type="file"
        accept=".json"
        onChange={handleImportMarkupsJson}
        className="hidden"
      />

      {/* Text / Label Input Dialog for Markups */}
      {textInputDialog && textInputDialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-100">
          <div className="bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl p-4 w-full max-w-sm text-xs">
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-neutral-800">
              <span className="font-semibold text-neutral-100 text-sm">{textInputDialog.title}</span>
              <button
                type="button"
                onClick={() => setTextInputDialog(null)}
                className="p-1 text-neutral-400 hover:text-neutral-100 rounded hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              defaultValue={textInputDialog.value}
              placeholder={textInputDialog.placeholder}
              id="markup-dialog-input"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const val = (document.getElementById('markup-dialog-input') as HTMLInputElement)?.value;
                  textInputDialog.onConfirm(val || '');
                }
                if (e.key === 'Escape') setTextInputDialog(null);
              }}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-cyan-500 mb-3"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTextInputDialog(null)}
                className="px-3 py-1.5 rounded text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const val = (document.getElementById('markup-dialog-input') as HTMLInputElement)?.value;
                  textInputDialog.onConfirm(val || '');
                }}
                className="px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-semibold transition-colors"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Drawers for Mobile Bottom Toolbar */}
      {mobileBottomTab === 'draw' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-rose-400" />
              <span>Markup & Draw Tools</span>
            </span>
            <div className="flex items-center gap-2">
              {markups.length > 0 && (
                <>
                  <button
                    onClick={() => drawing && exportMarkupsToJson(markups, drawing.fileName)}
                    className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 text-[10px]"
                    title="Export markups as JSON"
                  >
                    <FileDown className="w-3 h-3" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    onClick={() => setMarkups([])}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-1 text-[10px]"
                    title="Clear all markups"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </>
              )}
              <button
                onClick={() => markupsJsonInputRef.current?.click()}
                className="text-neutral-400 hover:text-neutral-200 flex items-center gap-1 text-[10px]"
                title="Import markups from JSON"
              >
                <FileUp className="w-3 h-3" />
                <span>Import</span>
              </button>
              <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 mb-2.5">
            {[
              { type: 'line', label: 'Line' },
              { type: 'leader', label: 'Arrow' },
              { type: 'rect', label: 'Rect' },
              { type: 'circle', label: 'Circle' },
              { type: 'cloud', label: 'Cloud' },
              { type: 'text', label: 'Text' },
              { type: 'flag', label: 'Red-Flag' },
              { type: 'voice', label: 'Voice' },
            ].map((tool) => (
              <button
                key={tool.type}
                onClick={() => {
                  setActiveMarkupTool((t) => (t === tool.type ? null : (tool.type as CadMarkupType)));
                  setMarkupDraftPoints([]);
                }}
                className={`py-1.5 px-2 rounded flex flex-col items-center gap-1 text-[11px] font-medium border transition-colors ${
                  activeMarkupTool === tool.type
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:bg-neutral-800'
                }`}
              >
                <span>{tool.label}</span>
              </button>
            ))}
          </div>

          {/* Color Palette Swatches */}
          <div className="flex items-center gap-2 pt-1 border-t border-neutral-800/80">
            <span className="text-[10px] text-neutral-500 uppercase tracking-wide">Color:</span>
            {['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#a855f7', '#ffffff'].map((c) => (
              <button
                key={c}
                onClick={() => setMarkupColor(c)}
                className={`w-4 h-4 rounded-full border transition-transform ${
                  markupColor === c ? 'scale-125 border-white shadow-xs' : 'border-neutral-700 opacity-70 hover:opacity-100'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            {markups.length > 0 && (
              <span className="text-[10px] text-neutral-500 ml-auto font-mono">
                {markups.length} {markups.length === 1 ? 'markup' : 'markups'} on drawing
              </span>
            )}
          </div>
        </div>
      )}

      {mobileBottomTab === 'measure' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5 text-sky-400" />
              <span>CAD Measure Suite</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {[
              { tool: 'measure_distance', label: 'Distance', icon: Ruler },
              { tool: 'measure_continuous', label: 'Continuous', icon: Activity },
              { tool: 'measure_area', label: 'Area', icon: Square },
              { tool: 'measure_radius', label: 'Radius', icon: Circle },
              { tool: 'measure_angle', label: 'Angle', icon: Compass },
              { tool: 'measure_coordinate', label: 'Point XY', icon: MapPin },
            ].map(({ tool, label, icon: Icon }) => (
              <button
                key={tool}
                onClick={() => {
                  setActiveTool(tool as CadTool);
                  setDistancePoints([]);
                  setContinuousPoints([]);
                  setAreaPoints([]);
                  setAnglePoints([]);
                }}
                className={`py-2 px-2 rounded flex flex-col items-center gap-1 text-[11px] font-medium border transition-colors ${
                  activeTool === tool
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:bg-neutral-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {mobileBottomTab === 'layout' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Layout className="w-3.5 h-3.5 text-cyan-400" />
              <span>Model & Paper Space Layouts</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableLayouts.map((lName) => (
              <button
                key={lName}
                onClick={() => {
                  setActiveLayout(lName);
                  handleFitExtents(lName === 'Model' ? 'building' : 'all');
                }}
                className={`px-3 py-1.5 rounded-lg border font-mono text-xs transition-colors ${
                  activeLayout === lName
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 font-bold'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:bg-neutral-800'
                }`}
              >
                {lName}
              </button>
            ))}
          </div>
        </div>
      )}

      {mobileBottomTab === 'toolbox' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-emerald-400" />
              <span>Toolbox & Navigation</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={() => {
                setIsSearchOpen(true);
                setMobileBottomTab('none');
              }}
              className="p-2 rounded bg-neutral-950 border border-neutral-800 text-left text-neutral-300 hover:text-cyan-300 hover:bg-neutral-800 flex items-center gap-2"
            >
              <Search className="w-3.5 h-3.5 text-cyan-400" />
              <span>Text Search (Ctrl+F)</span>
            </button>
            <button
              onClick={handleExportAllText}
              className="p-2 rounded bg-neutral-950 border border-neutral-800 text-left text-neutral-300 hover:text-cyan-300 hover:bg-neutral-800 flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Extract All Text</span>
            </button>
            <button
              onClick={() => handleFitExtents('building')}
              className="p-2 rounded bg-neutral-950 border border-neutral-800 text-left text-neutral-300 hover:text-cyan-300 hover:bg-neutral-800 flex items-center gap-2"
            >
              <LocateFixed className="w-3.5 h-3.5 text-cyan-400" />
              <span>Focus Building</span>
            </button>
            <button
              onClick={handleToggleFullscreen}
              className="p-2 rounded bg-neutral-950 border border-neutral-800 text-left text-neutral-300 hover:text-cyan-300 hover:bg-neutral-800 flex items-center gap-2"
            >
              <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>
        </div>
      )}

      {mobileBottomTab === 'block_work' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>Block Work</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200" aria-label="Close Block Work options">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {(['AAC', 'BBM', 'OTHER'] as const).map((option) => (
              <button
                key={option}
                onClick={() => setSelectedBlockWorkOption(option)}
                aria-pressed={selectedBlockWorkOption === option}
                className={`px-3 py-1 rounded border text-[10px] font-medium ${
                  selectedBlockWorkOption === option
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {mobileBottomTab === 'wall_care_putty' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>Wall Care Putty</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200" aria-label="Close Wall Care Putty options">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {(['1 Coat', '2 Coat', '3rd Coat'] as const).map((coats) => (
              <button
                key={coats}
                onClick={() => setSelectedPuttyCoats(coats)}
                aria-pressed={selectedPuttyCoats === coats}
                className={`px-3 py-1 rounded border text-[10px] font-medium ${
                  selectedPuttyCoats === coats
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                {coats}
              </button>
            ))}
          </div>
        </div>
      )}

      {mobileBottomTab === 'external_plaster' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>External Plastering</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200" aria-label="Close External Plastering options">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {(['Rough Plastering', 'Finishing Plastering'] as const).map((stage) => (
              <button
                key={stage}
                onClick={() => setSelectedExternalPlasteringStage(stage)}
                aria-pressed={selectedExternalPlasteringStage === stage}
                className={`px-3 py-1 rounded border text-[10px] font-medium ${
                  selectedExternalPlasteringStage === stage
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                    : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                }`}
              >
                {stage}
              </button>
            ))}
          </div>
        </div>
      )}

      {mobileBottomTab === 'settings' && (
        <div className="bg-neutral-900 border-t border-neutral-800 p-2.5 z-20 text-xs animate-in slide-in-from-bottom duration-150">
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-800 text-[11px]">
            <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-purple-400" />
              <span>Viewport Settings</span>
            </span>
            <button onClick={() => setMobileBottomTab('none')} className="text-neutral-500 hover:text-neutral-200">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-neutral-500">Theme:</span>
              <div className="flex bg-neutral-950 rounded border border-neutral-800 p-0.5">
                {(['dark', 'blueprint', 'paper'] as CadTheme[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTheme(t)}
                    className={`px-2 py-0.5 rounded text-[10px] capitalize ${
                      theme === t ? 'bg-neutral-800 text-cyan-300 font-bold' : 'text-neutral-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-neutral-500">Lineweight:</span>
              <button
                onClick={() => setLineWeightMultiplier((w) => (w === 1 ? 1.8 : w === 1.8 ? 2.5 : 1))}
                className="px-2 py-0.5 rounded bg-neutral-950 border border-neutral-800 font-mono text-[10px] text-cyan-300"
              >
                {lineWeightMultiplier}X
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setSnapEnabled(!snapEnabled)}
                className={`px-2 py-0.5 rounded text-[10px] border font-mono ${
                  snapEnabled ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'text-neutral-500 border-transparent'
                }`}
              >
                SNAP
              </button>
              <button
                onClick={() => setGridEnabled(!gridEnabled)}
                className={`px-2 py-0.5 rounded text-[10px] border font-mono ${
                  gridEnabled ? 'bg-neutral-800 text-neutral-200 border-neutral-700' : 'text-neutral-500 border-transparent'
                }`}
              >
                GRID
              </button>
              <button
                onClick={() => setShowMagnifier(!showMagnifier)}
                className={`px-2 py-0.5 rounded text-[10px] border font-mono ${
                  showMagnifier ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' : 'text-neutral-500 border-transparent'
                }`}
              >
                MAG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile-Optimized Bottom Command Toolbar */}
      <div className="border-t border-neutral-800 bg-neutral-900 z-20 select-none">
        {workArea === 'rcc' ? (
          <div className="overflow-x-auto px-2 py-2">
            <div className="flex min-w-max flex-col gap-2">
              <div className="flex items-center gap-1 border-b border-neutral-800 pb-2">
                {(['BBS', 'Shuttering', 'Concrete Casting'] as const).map((group) => (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={activeRccRibbonGroup === group}
                    onClick={() => {
                      setActiveRccRibbonGroup(group);
                      setRccRibbonTakeoffSelection(null);
                      if (group === 'Shuttering') setActiveActivityLayer('Shuttering');
                      if (group === 'Concrete Casting') {
                        setActiveActivityLayer(activeRccRibbonElement === 'Slab' ? 'Slab Concrete' : 'Concrete');
                      }
                      if (group === 'BBS') {
                        setActiveTool('select');
                        setPendingTakeoffMode(null);
                      }
                    }}
                    className={`rounded px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      activeRccRibbonGroup === group
                        ? 'bg-cyan-500/15 text-cyan-200'
                        : 'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {['Footing', 'Plinth', 'Columns', 'Beams', 'Slab'].map((element) => {
                  const isSelected = activeRccRibbonElement === element;
                  return (
                    <button
                      key={element}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setActiveRccRibbonElement(element);
                        const elementCategories: Record<string, ConstructionElement['category']> = {
                          Footing: 'Other',
                          Plinth: 'Other',
                          Columns: 'Column',
                          Beams: 'Beam',
                          Slab: 'Slab',
                        };
                        const elementCategory = elementCategories[element];
                        if (activeRccRibbonGroup === 'Shuttering' || activeRccRibbonGroup === 'Concrete Casting') {
                          setRccRibbonTakeoffSelection({ element, category: elementCategory });
                          const activity = activeRccRibbonGroup === 'Shuttering'
                            ? 'Shuttering'
                            : element === 'Slab' ? 'Slab Concrete' : 'Concrete';
                          const mode = element === 'Beams' ? 'wall_takeoff' : 'area_takeoff';
                          beginTakeoff(mode, activity);
                        } else {
                          setRccRibbonTakeoffSelection({ element, category: elementCategory });
                          setActiveTool('select');
                        }
                      }}
                      className={`min-w-24 rounded border px-3 py-2 text-xs font-medium transition-colors ${
                        isSelected
                          ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                          : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                      }`}
                    >
                      {element}
                    </button>
                  );
                })}
                <span className="ml-1 border-l border-neutral-700 pl-3 text-[10px] uppercase text-neutral-500">
                  {activeRccRibbonGroup} · {activeRccRibbonElement}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-hidden scrollbar-thin scrollbar-thumb-neutral-700 scrollbar-track-neutral-950">
            <div className="flex min-w-max items-stretch gap-2 px-2 py-2">
              {takeoffRibbonActivities.map((activity) => (
                <button
                  key={activity}
                  onClick={() => {
                    if (viewportSubMode === 'wip_viewport') {
                      onSelectWipActivity?.(activity);
                      return;
                    }

                    const takeoffMode = wallTakeoffActivities.includes(activity)
                      ? 'wall_takeoff'
                      : areaTakeoffActivities.includes(activity)
                        ? 'area_takeoff'
                        : null;

                    if (takeoffMode) {
                      beginTakeoff(takeoffMode, activity);
                    } else {
                      setActiveActivityLayer(activity);
                      setActiveTool('select');
                    }

                    setMobileBottomTab((tab) => {
                      const targetTab = activity === 'Brickwork'
                        ? 'block_work'
                        : activity === 'Wall Care Putty'
                          ? 'wall_care_putty'
                          : activity === 'External Plaster'
                            ? 'external_plaster'
                          : 'none';
                      return tab === targetTab ? 'none' : targetTab;
                    });
                  }}
                  title={activity}
                  className={`min-w-[88px] rounded-xl border px-2 py-1.5 transition-all duration-150 ${
                    viewportSubMode === 'wip_viewport'
                      ? selectedWipActivity === activity
                        ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-sm'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                      : activeActivityLayer === activity
                        ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 shadow-sm'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                  }`}
                >
                  <div className="flex flex-col items-center justify-center gap-0.5">
                    <Activity className={`w-4 h-4 ${viewportSubMode === 'wip_viewport' ? (selectedWipActivity === activity ? 'text-rose-400' : '') : (activeActivityLayer === activity ? 'text-cyan-400' : '')}`} />
                    <span className="text-[10px] font-medium tracking-wide">
                      {activity === 'Brickwork'
                        ? 'Block Work'
                        : activity === 'Wall Care Putty'
                          ? 'Wall Care Putty'
                        : activity === 'External Plaster'
                          ? 'External Plastering'
                        : FINISHING_ACTIVITY_SEQUENCE.find((item) => item.value === activity)?.label || activity}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
