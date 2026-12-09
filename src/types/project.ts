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
  | 'Bars Used'
  | 'Shuttering'
  | 'Flooring'
  | 'Painting';

export type WorkArea = 'rcc' | 'finishing' | 'electrical' | 'hvac';

export type ProjectWorkScopeKey =
  | 'concrete'
  | 'barsUsed'
  | 'brickwork'
  | 'plaster'
  | 'shuttering'
  | 'flooring';

export type ProjectWorkScopeTotals = Partial<Record<ProjectWorkScopeKey, number>>;

export type BlockworkStage = 'lower' | 'sill_band' | 'upper';

export interface WipMarker {
  id: string; // e.g. "WIP-1700000000-abc"
  floorId: string;
  position: CadPoint;
  activity: ConstructionActivityType | string; // e.g. "Brickwork"
  label: string; // e.g. "Block work"
  status: 'active' | 'turned_off';
  createdAt: string;
  createdBy?: string;
}

export interface RectificationTicket {
  id: string; // e.g. "TKT-1001"
  projectId: string;
  floorId: string;
  floorName: string;
  activity: string; // e.g. "Block work", "Internal Plaster", etc.
  description: string; // Complaint or rectification work required
  concernedEngineer: string; // Concerned engineer assigned
  raisedBy: string;
  raisedAt: string; // ISO date string
  status: 'Open' | 'Completed'; // Initially Open (Red), turns Completed (Green)
  priority?: 'Minor' | 'Moderate' | 'Critical';
  beforePhoto?: string; // Attached defect photo (data URL / base64)
  afterPhoto?: string; // Rectified after photo (data URL / base64)
  cadEntityId?: string;
  wallBoundaryEntityIds?: string[];
  cadHighlightGeometry?: CadPoint[];
  locationDetails?: string; // e.g. "Wall: 5.460 m · First Floor"
  resolvedAt?: string;
  resolvedRemarks?: string;
  resolvedBy?: string;
}

export interface BlockworkProgress {
  stage: BlockworkStage;
  height: number;
  totalWallHeight: number;
  lowerWallHeight: number;
  sillBandThickness: number;
}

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
  rccCategory?: ElementCategory;
  rccLabel?: string;
  floorId: string;
  isContinuousPath?: boolean;
  activity: ConstructionActivityType;
  highlightGeometry?: CadPoint[];
  cadEntityId?: string;
  wallBoundaryEntityIds?: string[];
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
  workArea: WorkArea;
  date: string; // YYYY-MM-DD
  projectId: string;
  projectName: string;
  floorId: string;
  floorName: string;
  elementId: string;
  gridAxis?: string;
  wallBoundaryId?: string;
  wallBoundaryEntityIds?: string[];
  elementName: string;
  activity: ConstructionActivityType;
  quantity: number;
  unit: 'm' | 'm²' | 'm³' | 'kg';
  calculatedFromCad: boolean;
  remarks: string;
  status: 'Not Started' | 'In Progress' | 'Completed' | 'Verified';
  engineerName?: string;
  subcontractorName?: string;
  blockworkProgress?: BlockworkProgress;
}

export type MaterialCategory = 'Civil' | 'Plumbing' | 'Electrical' | 'HVAC' | 'Other';
export type MaterialUnit = 'No.' | 'bag' | 'kg' | 'tonne' | 'm' | 'm²' | 'm³' | 'litre' | 'box' | 'roll' | 'sheet';

export interface StoreMaterial {
  id: string;
  name: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  reorderLevel: number;
  createdAt: string;
}

export interface MaterialReceipt {
  id: string;
  materialId: string;
  date: string;
  quantity: number;
  manufacturer?: string;
  supplier: string;
  reference: string;
  remarks: string;
  receivedBy: string;
  createdAt: string;
}

export interface MaterialUsageRate {
  id: string;
  materialId: string;
  activity: ConstructionActivityType;
  dprUnit: DPRRecord['unit'];
  quantityPerDprUnit: number;
  validFrom: string;
}

export type MachineryCondition = 'Working' | 'Under Maintenance' | 'Out of Order';

export interface SiteMachinery {
  id: string;
  name: string;
  assetCode: string;
  condition: MachineryCondition;
  issuedForWork: boolean;
  assignedTo: string;
  location: string;
  warrantyUntil: string;
  photoDataUrl?: string;
  updatedAt: string;
}

export interface Floor {
  id: string;
  name: string; // e.g. "Basement Level", "Ground Floor", "First Floor", "Second Floor"
  levelNumber: number; // -1, 0, 1, 2...
  height: number; // clear floor height in meters, e.g. 3.2m
  drawingsByWorkArea?: Partial<Record<WorkArea, CadDrawingData>>;
  drawing?: CadDrawingData;
  elements: ConstructionElement[];
  createdAt: string;
}

export interface ProjectMember {
  userId: string;
  name: string;
  username: string;
  role: string;
  status: 'approved' | 'pending';
  joinedAt: string;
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
  floorsByWorkArea?: Partial<Record<WorkArea, Floor[]>>;
  dprRecords: DPRRecord[];
  rectificationTickets?: RectificationTicket[];
  wipMarkers?: WipMarker[];
  workScopeTotals?: ProjectWorkScopeTotals;
  boqQuantities?: Partial<Record<ConstructionActivityType, number>>;
  storeMaterials?: StoreMaterial[];
  materialReceipts?: MaterialReceipt[];
  materialUsageRates?: MaterialUsageRate[];
  siteMachinery?: SiteMachinery[];
  joinCode?: string;
  ownerUserId?: string;
  members?: ProjectMember[];
  createdAt: string;
  updatedAt: string;
}
