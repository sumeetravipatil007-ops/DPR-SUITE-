import { CadDrawingData, CadPoint, DrawingUnit } from './cad';

export type ElementCategory =
  | 'Wall'
  | 'Column'
  | 'Beam'
  | 'Slab'
  | 'Door'
  | 'Window'
  | 'Opening'
  | 'Other';

export type ConstructionActivityType =
  | 'Brickwork'
  | 'Internal Plaster'
  | 'Internal Wall Plaster'
  | 'Ceiling Plaster'
  | 'Wall Care Putty'
  | 'Floor Tile'
  | 'Corridor Granite'
  | 'Skirting'
  | 'Waterproofing'
  | 'Sunken Filling'
  | 'Screed'
  | 'Plumbing'
  | 'Toilet Flooring'
  | 'Dado'
  | 'Door and Window Fixing'
  | 'External Plaster'
  | 'Concrete'
  | 'Slab Concrete'
  | 'Shuttering'
  | 'Flooring'
  | 'Painting';

export const FINISHING_ACTIVITY_SEQUENCE: {
  value: ConstructionActivityType;
  label: string;
}[] = [
  { value: 'Brickwork', label: 'Block Masonry' },
  { value: 'Internal Wall Plaster', label: 'Internal Plaster - Walls' },
  { value: 'Ceiling Plaster', label: 'Internal Plaster - Ceiling' },
  { value: 'Wall Care Putty', label: 'Wall Care Putty - 2 Coats' },
  { value: 'Floor Tile', label: 'Room Tile Flooring' },
  { value: 'Corridor Granite', label: 'Corridor Granite Flooring' },
  { value: 'Skirting', label: 'Skirting' },
  { value: 'Waterproofing', label: 'Toilet Waterproofing' },
  { value: 'Sunken Filling', label: 'Toilet Sunken Filling' },
  { value: 'Screed', label: 'Toilet Screed' },
  { value: 'Plumbing', label: 'Toilet Plumbing' },
  { value: 'Toilet Flooring', label: 'Toilet Flooring' },
  { value: 'Dado', label: 'Toilet Dado' },
  { value: 'Painting', label: 'Painting' },
  { value: 'Door and Window Fixing', label: 'Door and Window Fixing' },
  { value: 'External Plaster', label: 'External Plastering' },
];

export interface CadTakeoffDraft {
  mode: 'wall' | 'area';
  activity: ConstructionActivityType;
  highlightGeometry?: CadPoint[];
  cadEntityId?: string;
  length: number;
  area: number;
  perimeter: number;
  estimatedThickness: number;
  cadLayer: string;
}

export interface ConstructionElement {
  id: string; // e.g. "WAL-G-01", "COL-1F-04"
  name: string;
  category: ElementCategory;
  floorId: string;
  floorName: string;
  cadEntityId?: string;
  cadBoundaryEntityIds?: string[];
  cadHighlightGeometry?: CadPoint[];
  completedActivities?: ConstructionActivityType[];
  cadLayer: string;
  drawingId?: string;
  // Geometric measurements (in meters or meters² after conversion)
  geometricLength: number; // m
  geometricArea: number;   // m²
  perimeter: number;       // m
  // Site measurements (engineer inputs)
  siteWidth: number;       // m (e.g. wall thickness, beam width, column width)
  siteHeight: number;      // m (e.g. clear floor height, beam depth)
  siteThickness: number;   // m (e.g. slab thickness)
  // Deductions (doors, windows, openings associated with this element)
  openingDeductions: number; // m²
  remarks: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuantityCalculation {
  id: string;
  elementId: string;
  elementName: string;
  category: ElementCategory;
  activity: ConstructionActivityType;
  floorId: string;
  floorName: string;
  formula: string;
  formulaDescription: string;
  inputs: {
    length?: number;
    width?: number;
    height?: number;
    thickness?: number;
    area?: number;
    perimeter?: number;
    deductions?: number;
  };
  calculatedQuantity: number;
  unit: 'm' | 'm²' | 'm³';
  timestamp: string;
}

export interface DPRRecord {
  slNo: number;
  id: string;
  date: string; // YYYY-MM-DD
  projectId: string;
  projectName: string;
  floorId: string;
  floorName: string;
  elementId: string;
  wallBoundaryId?: string;
  wallBoundaryEntityIds?: string[];
  elementName: string;
  activity: ConstructionActivityType;
  quantity: number;
  unit: 'm' | 'm²' | 'm³';
  calculatedFromCad: boolean;
  remarks: string;
  status: 'Not Started' | 'In Progress' | 'Completed' | 'Verified';
  engineerName?: string;
}

export interface Floor {
  id: string;
  name: string; // e.g. "Basement Level", "Ground Floor", "First Floor", "Second Floor"
  levelNumber: number; // -1, 0, 1, 2...
  height: number; // clear floor height in meters, e.g. 3.2m
  drawing?: CadDrawingData;
  elements: ConstructionElement[];
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  location: string;
  client: string;
  contractor: string;
  siteEngineer: string;
  projectManager: string;
  startDate: string;
  targetEndDate: string;
  status: 'Active' | 'On Hold' | 'Completed';
  defaultUnits: DrawingUnit;
  floors: Floor[];
  dprRecords: DPRRecord[];
  createdAt: string;
  updatedAt: string;
}
