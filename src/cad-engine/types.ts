export type Point2D = {
  x: number;
  y: number;
};

export type Vector3D = {
  x: number;
  y: number;
  z: number;
};

export type BoundingBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type SnapType = 'END' | 'MID' | 'CEN' | 'QUAD';

export interface SnapPoint {
  x: number;
  y: number;
  type: SnapType;
  layer: string;
  entityId: string;
  frozenAncestorLayers?: string[];
  invisible?: boolean;
  offScreen?: boolean;
}

export interface LayerDefinition {
  name: string;
  colorIndex: number;
  trueColor?: number;
  lineType: string;
  flags: number;
  isFrozen: boolean;
  isOff: boolean;
  resolvedHex: string;
  visible: boolean;
  entityCount: number;
}

export type HatchEdge =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | {
      kind: 'arc';
      cx: number;
      cy: number;
      radius: number;
      startAngle: number;
      endAngle: number;
      ccw: boolean;
    }
  | {
      kind: 'ellipse';
      cx: number;
      cy: number;
      majorX: number;
      majorY: number;
      minorRatio: number;
      startAngle: number;
      endAngle: number;
      ccw: boolean;
    }
  | {
      kind: 'spline';
      degree: number;
      knots: number[];
      controlPoints: Point2D[];
      fitPoints: Point2D[];
    };

export interface HatchBoundaryLoop {
  pathFlags: number;
  isPolyline: boolean;
  closed: boolean;
  vertices: Array<{ x: number; y: number; bulge?: number }>;
  edges: HatchEdge[];
}

export interface HatchPatternLine {
  angleDeg: number;
  baseX: number;
  baseY: number;
  offsetX: number;
  offsetY: number;
  dashes: number[];
}

export interface RawDXFEntity {
  type: string;
  handle: string;
  layer: string;
  colorIndex?: number; // 0 = ByBlock, 256 = ByLayer, 1..255 = ACI
  trueColor?: number; // 24-bit RGB (group 420)
  lineType?: string;
  lineWeight?: number;
  paperSpace?: number; // group 67 (1 = paper space, 0 = model space)
  layoutName?: string;
  xdictHandle?: string;
  invisible?: boolean; // group 60 (1 = invisible, 0 = visible)
  attdefFlags?: number; // ATTDEF group 70 (1 = invisible, 2 = constant)
  extrusion?: Vector3D; // OCS normal (210, 220, 230)
  // Coordinates & geometry fields
  x1?: number;
  y1?: number;
  z1?: number;
  x2?: number;
  y2?: number;
  z2?: number;
  cx?: number;
  cy?: number;
  radius?: number;
  startAngle?: number; // degrees
  endAngle?: number; // degrees
  majorX?: number;
  majorY?: number;
  minorRatio?: number;
  startParam?: number; // radians for ellipse
  endParam?: number; // radians for ellipse
  closed?: boolean;
  vertices?: Array<{ x: number; y: number; bulge?: number }>;
  // Spline
  degree?: number;
  knots?: number[];
  controlPoints?: Point2D[];
  fitPoints?: Point2D[];
  // Text / MText / Attrib
  text?: string;
  height?: number;
  rotation?: number; // degrees
  obliqueAngle?: number; // TEXT group 51 (degrees)
  textGenFlags?: number; // TEXT group 71 (2=backward, 4=upside-down)
  hAlign?: number; // TEXT group 72
  vAlign?: number; // TEXT group 73
  attachmentPoint?: number; // MTEXT group 71 (1..9)
  drawingDirection?: number; // MTEXT group 72 (1=LtoR, 3=TtoB, 5=ByStyle)
  lineSpacingStyle?: number; // MTEXT group 73
  lineSpacingFactor?: number; // MTEXT group 44
  dirX?: number; // MTEXT X-axis direction vector (group 11)
  dirY?: number; // MTEXT X-axis direction vector (group 21)
  dirZ?: number; // MTEXT X-axis direction vector (group 31)
  refWidth?: number; // MTEXT reference width (group 41)
  widthFactor?: number;
  // Insert
  blockName?: string;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  rowCount?: number;
  colCount?: number;
  rowSpacing?: number;
  colSpacing?: number;
  attribs?: RawDXFEntity[];
  // Dimension
  dimBlockName?: string;
  dimMeasurement?: number;
  defPoint1?: Point2D;
  defPoint2?: Point2D;
  defPoint3?: Point2D;
  textMidPoint?: Point2D;
  // Hatch
  hatchPattern?: string;
  hatchSolid?: boolean;
  hatchStyle?: number; // group 75 (0=normal, 1=outer, 2=ignore)
  hatchAngle?: number; // group 52 (degrees)
  hatchScale?: number; // group 41
  hatchLoops?: HatchBoundaryLoop[];
  hatchPatternLines?: HatchPatternLine[];
  // Solid / 3DFace
  corners?: Point2D[];
  // Wipeout / Image
  uVec?: Vector3D;
  vVec?: Vector3D;
  imageSize?: Point2D;
  clipEnabled?: boolean;
  clipType?: number;
  clipVertices?: Point2D[];
}

export interface RawSpatialFilter {
  handle: string;
  points: Point2D[];
  extrusion?: Vector3D;
  origin?: Vector3D;
  clipEnabled: boolean;
  invInsertMatrixRaw?: number[];
  clipTransformMatrixRaw?: number[];
}

export interface RawBlockDefinition {
  name: string;
  flags?: number;
  baseX: number;
  baseY: number;
  baseZ?: number;
  entities: RawDXFEntity[];
}

export interface RawDXFDocument {
  header: {
    acadVersion: string;
    insUnits: number;
    lunits: number;
    pdmode: number;
    pdsize: number;
    xclipFrame?: number;
    wipeoutFrame?: number;
    extMin?: Point2D;
    extMax?: Point2D;
  };
  layers: Map<string, Omit<LayerDefinition, 'visible' | 'entityCount' | 'resolvedHex'>>;
  blocks: Map<string, RawBlockDefinition>;
  entities: RawDXFEntity[];
  spatialFilters?: Map<string, RawSpatialFilter>; // Keyed by owning INSERT's {ACAD_XDICTIONARY handle
  layouts: string[];
  warnings: string[];
  fileFormat: 'ASCII DXF' | 'Binary DXF';
}

export type PrimitiveKind =
  | 'polyline'
  | 'circle'
  | 'arc'
  | 'ellipse'
  | 'text'
  | 'hatch'
  | 'point';

export interface EntityMetadata {
  id: string;
  handle: string;
  rawType: string;
  layer: string;
  colorHex: string;
  colorSource: string;
  lineType: string;
  blockPath: string[];
  layoutName: string;
  properties: Array<{ label: string; value: string }>;
}

export interface BasePrimitive {
  id: string;
  kind: PrimitiveKind;
  layer: string;
  colorHex: string;
  lineType: string;
  layoutName: string;
  frozenAncestorLayers?: string[];
  bbox: BoundingBox;
  meta: EntityMetadata;
  invisible?: boolean;
  offScreen?: boolean;
}

export interface PolylinePrimitive extends BasePrimitive {
  kind: 'polyline';
  points: Point2D[];
  closed: boolean;
  dashed?: boolean;
  wipeoutMask?: boolean;
}

export interface CirclePrimitive extends BasePrimitive {
  kind: 'circle';
  cx: number;
  cy: number;
  radius: number;
}

export interface ArcPrimitive extends BasePrimitive {
  kind: 'arc';
  cx: number;
  cy: number;
  radius: number;
  startAngleDeg: number;
  endAngleDeg: number;
}

export interface EllipsePrimitive extends BasePrimitive {
  kind: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotationRad: number;
  startParam: number;
  endParam: number;
  points: Point2D[];
}

export type TextHorizontalAlign = 'left' | 'center' | 'right';
export type TextVerticalAnchor = 'top' | 'middle' | 'bottom' | 'baseline';

export interface TextPrimitive extends BasePrimitive {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  height: number;
  rotationDeg: number;
  textAlign: TextHorizontalAlign;
  vAnchor: TextVerticalAnchor;
  widthFactor: number;
  obliqueAngleDeg: number;
  lineSpacingFactor: number;
  fitWidth?: number;
  fitMode?: 'fit' | 'aligned';
  isMText: boolean;
  hitPolygon: Point2D[]; // Oriented bounding box corners in WCS
}

export interface HatchPrimitive extends BasePrimitive {
  kind: 'hatch';
  loops: Point2D[][];
  solid: boolean;
  patternName: string;
  hatchStyle: number;
  patternAngleDeg: number;
  patternScale: number;
  patternLines: HatchPatternLine[];
  clipLoops?: Point2D[][];
}

export interface PointPrimitive extends BasePrimitive {
  kind: 'point';
  x: number;
  y: number;
}

export type RenderPrimitive =
  | PolylinePrimitive
  | CirclePrimitive
  | ArcPrimitive
  | EllipsePrimitive
  | TextPrimitive
  | HatchPrimitive
  | PointPrimitive;

export interface ElementCountItem {
  type: string;
  count: number;
}

export interface TextTransformTraceEntry {
  id: string;
  handle: string;
  rawType: string;
  textSnippet: string;
  blockPath: string[];
  depth: number;
  parentTransformCount: number;
  isMText: boolean;
  rawP1: Vector3D;
  rawP2: Vector3D | null;
  extrusion: Vector3D;
  rawRotationDeg: number;
  rawDirVec: Vector3D | null;
  postOcsP1: Vector3D;
  postOcsP2: Vector3D | null;
  postBlockP1: Vector3D;
  postBlockP2: Vector3D | null;
  parentMatrix3D: number[]; // row-major 3x4 [m00..m03, m10..m13, m20..m23]
  ocsMatrix3D: number[];
  entMatrix3D: number[];
  preFlipAlign: { textAlign: TextHorizontalAlign; vAnchor: TextVerticalAnchor; x: number; y: number };
  mirrtextFlipped: { horizontal: boolean; vertical: boolean };
  finalOutput: {
    x: number;
    y: number;
    rotationDeg: number;
    height: number;
    widthFactor: number;
    textAlign: TextHorizontalAlign;
    vAnchor: TextVerticalAnchor;
  };
}

export interface CADScene {
  fileName: string;
  fileSizeBytes: number;
  fileFormat: 'ASCII DXF' | 'Binary DXF';
  acadVersion: string;
  acadVersionLabel: string;
  insUnits: number;
  unitLabel: string;
  unitShort: string;
  pdmode: number;
  pdsize: number;
  layouts: string[];
  activeLayout: string;
  layers: LayerDefinition[];
  primitives: RenderPrimitive[];
  elementCounts: ElementCountItem[];
  snapPoints: SnapPoint[];
  extents: BoundingBox;
  documentExtents?: BoundingBox;
  warnings: string[];
  textTransformTraces?: TextTransformTraceEntry[];
}

export interface MeasurementRecord {
  id: string;
  p1: Point2D;
  p2: Point2D;
  p1Snap?: SnapType;
  p2Snap?: SnapType;
  distance: number;
  dx: number;
  dy: number;
  angleDeg: number;
  unitShort: string;
  createdAt: number;
}

export interface DwgInspectionInfo {
  fileName: string;
  fileSizeBytes: number;
  versionCode: string;
  versionLabel: string;
  isValidDwgSignature: boolean;
}
