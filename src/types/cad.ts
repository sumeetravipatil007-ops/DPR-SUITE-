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
  | 'DIMENSION';

export interface CadPoint {
  x: number;
  y: number;
  z?: number;
}

export interface CadEntity {
  id: string;
  type: CadEntityType | string;
  sourceType?: string;
  layer: string;
  color?: string;
  lineWeight?: number;
  lineTypeName?: string;
  // Specific geometry
  vertices?: CadPoint[];
  startPoint?: CadPoint;
  endPoint?: CadPoint;
  center?: CadPoint;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  text?: string;
  isClosed?: boolean;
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
  raw?: any;
}

export interface CadLayer {
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
  entityCount: number;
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
}

