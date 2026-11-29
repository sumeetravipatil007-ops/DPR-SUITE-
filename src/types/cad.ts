export type CadEntityType =
  | 'LINE'
  | 'LWPOLYLINE'
  | 'POLYLINE'
  | 'ARC'
  | 'CIRCLE'
  | 'ELLIPSE'
  | 'SPLINE'
  | 'TEXT'
  | 'MTEXT'
  | 'SOLID'
  | 'HATCH'
  | 'INSERT'
  | 'DIMENSION'
  | 'LEADER'
  | 'POINT';

export interface CadPoint {
  x: number;
  y: number;
  z?: number;
}

export interface CadHatchPatternLine {
  angle: number;
  origin: CadPoint;
  offset: CadPoint;
  dashes: number[];
}

export interface CadEntity {
  id: string;
  type: CadEntityType | string;
  sourceType?: string;
  layer: string;
  color?: string;
  lineWeight?: number;
  lineTypeName?: string;
  linetypeScale?: number;
  // Specific geometry
  vertices?: CadPoint[];
  startPoint?: CadPoint;
  endPoint?: CadPoint;
  center?: CadPoint;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  text?: string;
  textHeight?: number;
  textRotation?: number;
  textAlign?: string;
  textVerticalAlign?: 'top' | 'middle' | 'bottom' | 'baseline';
  textWidthFactor?: number;
  textObliqueAngle?: number;
  textLineSpacingFactor?: number;
  textFitWidth?: number;
  isClosed?: boolean;
  hatchSolid?: boolean;
  hatchLoops?: CadPoint[][];
  hatchPatternLines?: CadHatchPatternLine[];
  hatchScale?: number;
  hatchAngle?: number;
  hatchStyle?: number;
  hatchPatternName?: string;
  // Calculated geometry
  length?: number; // in drawing units
  area?: number;   // in drawing units²
  perimeter?: number;
  boundingBox?: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
  handle?: string;
  raw?: any;
}

export interface CadLayer {
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
  entityCount: number;
  lineTypeName?: string;
  lineWeight?: number;
}

export type DrawingUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface CadBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/** Simple grid-based spatial index for fast hit-testing and viewport culling */
export interface SpatialIndex {
  cellSize: number;
  cells: Map<string, number[]>; // "col,row" -> entity indices
  bounds: CadBounds;
}

export interface CadLinetype {
  name: string;
  pattern: number[]; // dash-gap pattern in drawing units (positive=dash, negative=gap)
  description?: string;
}

export interface CadDrawingData {
  id: string;
  fileName: string;
  fileType: 'dxf' | 'dwg' | 'sample';
  uploadedAt: string;
  units: DrawingUnit;
  unitScaleFactor: number; // multiplier to convert drawing units to meters
  layers: Record<string, CadLayer>;
  entities: CadEntity[];
  bounds: CadBounds;
  modelBounds?: CadBounds; // Tight building cluster bounds (excludes remote title blocks / layout sheets)
  spatialIndex?: SpatialIndex;
  linetypes?: Record<string, CadLinetype>;
  textStyles?: Record<string, { height?: number; widthFactor?: number; fontFamily?: string }>;
  layouts?: string[]; // available layout names (model + paper space tabs)
}
