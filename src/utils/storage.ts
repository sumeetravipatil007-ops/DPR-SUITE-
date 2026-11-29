import { DPRRecord, Floor, Project, WorkArea } from '../types/project';
import { computeModelBounds, parseDxfString } from './cadParser';
import { ensureDrawingSpatialIndex } from './cadGeometry';
import { suggestLayerColor } from './dxfColors';
import { SAMPLE_ARCHITECTURAL_DXF, SAMPLE_STRUCTURAL_DXF } from './sampleDxfDrawings';
import { initializeWorkAreaFloors, WORK_AREAS } from './workAreaFloors';

const STORAGE_KEY = 'dpr_cad_construction_projects_v2';
const ACTIVE_PROJECT_KEY = 'dpr_cad_active_project_id';

export function normalizeProjectDrawings(projects: Project[]): Project[] {
  return projects.map((sourceProject) => {
    const project = initializeWorkAreaFloors(sourceProject);
    const floorsByWorkArea = { ...project.floorsByWorkArea };
    WORK_AREAS.forEach((workArea) => {
      floorsByWorkArea[workArea] = (floorsByWorkArea[workArea] || []).map((floor) => {
        const { drawing: legacyDrawing, ...floorData } = floor;
        const drawing = floor.drawingsByWorkArea?.[workArea]
          || (workArea === 'finishing' ? legacyDrawing : undefined);
        const drawingsByWorkArea = drawing ? { [workArea]: drawing } : {};
        if (drawing) {
          const enrichedDrawing = ensureDrawingSpatialIndex(drawing);
          if (!enrichedDrawing.modelBounds) {
            enrichedDrawing.modelBounds = computeModelBounds(enrichedDrawing.entities, enrichedDrawing.bounds);
          }
          if (enrichedDrawing.bounds.width > 500 && enrichedDrawing.units === 'm') {
            enrichedDrawing.units = 'mm';
            enrichedDrawing.unitScaleFactor = 0.001;
          }
          const drawingLayers = enrichedDrawing.layers;
          const layerValues = Object.values(drawingLayers);
          const isAllGray = layerValues.length > 2 && layerValues.every(
            (layer) => !layer.color || layer.color === '#94A3B8' || layer.color === '#FFFFFF' || layer.color === '#64748B'
          );
          if (isAllGray) {
            let idx = 0;
            Object.keys(drawingLayers).forEach((name) => {
              drawingLayers[name].color = suggestLayerColor(name, idx++);
            });
          }
          drawingsByWorkArea[workArea] = enrichedDrawing;
        }
        return { ...floorData, drawingsByWorkArea };
      });
    });

    return {
      ...project,
      floors: floorsByWorkArea.finishing || project.floors,
      floorsByWorkArea,
      dprRecords: project.dprRecords.map((record) => ({ ...record, workArea: record.workArea || 'finishing' })),
    };
  });
}

export function getStoredProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createSeedProject();
      const normalized = normalizeProjectDrawings([initial]);
      saveProjects(normalized);
      return normalized;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = createSeedProject();
      const normalized = normalizeProjectDrawings([initial]);
      saveProjects(normalized);
      return normalized;
    }

    const normalized = normalizeProjectDrawings(parsed as Project[]);
    saveProjects(normalized);
    return normalized;

  } catch (err) {
    console.error('Failed to load projects from storage:', err);
    return normalizeProjectDrawings([createSeedProject()]);
  }
}

export function serializeProjects(projects: Project[]): string {
  return JSON.stringify(projects, function (key, value) {
    if (key === 'spatialIndex') return undefined;
    if (key === 'floors' && this.floorsByWorkArea?.finishing) return undefined;
    return value;
  });
}

export function saveProjects(projects: Project[]): string | null {
  try {
    const serialized = serializeProjects(projects);
    localStorage.setItem(STORAGE_KEY, serialized);
    return serialized;
  } catch (err) {
    try {
      localStorage.clear();
      const compact = JSON.stringify(projects, function (key, value) {
        if (key === 'spatialIndex' || key === 'cadHighlightGeometry' || key === 'pointMap') {
          return undefined;
        }
        return value;
      });
      localStorage.setItem(STORAGE_KEY, compact);
      console.warn('Storage quota exceeded; saved a compact project snapshot instead.');
      return compact;
    } catch {
      console.error('Failed to save projects to storage:', err);
      return null;
    }
  }
}

export function getActiveProjectId(): string {
  const stored = localStorage.getItem(ACTIVE_PROJECT_KEY);
  if (stored) return stored;
  const projects = getStoredProjects();
  if (projects.length > 0) {
    localStorage.setItem(ACTIVE_PROJECT_KEY, projects[0].id);
    return projects[0].id;
  }
  return '';
}

export function setActiveProjectId(id: string): void {
  localStorage.setItem(ACTIVE_PROJECT_KEY, id);
}

export function createSeedProject(): Project {
  const archDrawing = parseDxfString(SAMPLE_ARCHITECTURAL_DXF, 'Architectural_Typical_Floor_Plan.dxf', 'm');
  const structDrawing = parseDxfString(SAMPLE_STRUCTURAL_DXF, 'Structural_Framing_Level_1.dxf', 'm');

  const groundFloorId = 'flr_ground_001';
  const firstFloorId = 'flr_first_002';
  const secondFloorId = 'flr_second_003';

  const groundFloor: Floor = {
    id: groundFloorId,
    name: 'Ground Floor (+0.00m)',
    levelNumber: 0,
    height: 3.2,
    drawingsByWorkArea: { finishing: archDrawing },
    createdAt: '2026-10-25T08:00:00.000Z',
    elements: [
      {
        id: 'WAL-EXT-01',
        name: 'External Perimeter Wall (North)',
        category: 'Wall',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '101',
        cadLayer: 'WALLS-EXTERNAL',
        drawingId: archDrawing.id,
        geometricLength: 14.0,
        geometricArea: 0,
        perimeter: 14.0,
        siteWidth: 0.23,
        siteHeight: 3.2,
        siteThickness: 0.23,
        openingDeductions: 3.75, // Window W1 + W2
        remarks: '230mm First Class Brick Masonry in CM 1:6',
        createdAt: '2026-10-26T09:00:00.000Z',
        updatedAt: '2026-10-26T09:00:00.000Z',
      },
      {
        id: 'WAL-INT-02',
        name: 'Internal Corridor Partition Wall',
        category: 'Wall',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '103',
        cadLayer: 'WALLS-INTERNAL',
        drawingId: archDrawing.id,
        geometricLength: 9.54,
        geometricArea: 0,
        perimeter: 9.54,
        siteWidth: 0.15,
        siteHeight: 3.2,
        siteThickness: 0.15,
        openingDeductions: 2.1, // Door D1
        remarks: '150mm Solid Concrete Block partition',
        createdAt: '2026-10-26T09:30:00.000Z',
        updatedAt: '2026-10-26T09:30:00.000Z',
      },
      {
        id: 'COL-C1',
        name: 'Corner Column C1 (400x400)',
        category: 'Column',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '109',
        cadLayer: 'COLUMNS',
        drawingId: archDrawing.id,
        geometricLength: 0.4,
        geometricArea: 0.16,
        perimeter: 1.6,
        siteWidth: 0.4,
        siteHeight: 3.2,
        siteThickness: 0.4,
        openingDeductions: 0,
        remarks: 'M30 Grade RCC with 8-T20 bars',
        createdAt: '2026-10-26T10:00:00.000Z',
        updatedAt: '2026-10-26T10:00:00.000Z',
      },
      {
        id: 'COL-C2',
        name: 'Center Grid Column C2 (400x400)',
        category: 'Column',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '110',
        cadLayer: 'COLUMNS',
        drawingId: archDrawing.id,
        geometricLength: 0.4,
        geometricArea: 0.16,
        perimeter: 1.6,
        siteWidth: 0.4,
        siteHeight: 3.2,
        siteThickness: 0.4,
        openingDeductions: 0,
        remarks: 'M30 Grade RCC with 8-T20 bars',
        createdAt: '2026-10-26T10:15:00.000Z',
        updatedAt: '2026-10-26T10:15:00.000Z',
      },
      {
        id: 'DOR-D1',
        name: 'Main Entrance Door (1000x2100)',
        category: 'Door',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '118',
        cadLayer: 'DOORS',
        drawingId: archDrawing.id,
        geometricLength: 1.0,
        geometricArea: 2.1,
        perimeter: 6.2,
        siteWidth: 0.15,
        siteHeight: 2.1,
        siteThickness: 0.05,
        openingDeductions: 2.1,
        remarks: 'Teak wood door frame and flush shutter',
        createdAt: '2026-10-26T11:00:00.000Z',
        updatedAt: '2026-10-26T11:00:00.000Z',
      },
      {
        id: 'WIN-W1',
        name: 'Living Room Casement Window (2000x1500)',
        category: 'Window',
        floorId: groundFloorId,
        floorName: 'Ground Floor (+0.00m)',
        cadEntityId: '122',
        cadLayer: 'WINDOWS',
        drawingId: archDrawing.id,
        geometricLength: 2.0,
        geometricArea: 3.0,
        perimeter: 7.0,
        siteWidth: 0.23,
        siteHeight: 1.5,
        siteThickness: 0.08,
        openingDeductions: 3.0,
        remarks: 'Anodized aluminum 3-track sliding window',
        createdAt: '2026-10-26T11:30:00.000Z',
        updatedAt: '2026-10-26T11:30:00.000Z',
      },
    ],
  };

  const firstFloor: Floor = {
    id: firstFloorId,
    name: 'First Floor Structural (+3.20m)',
    levelNumber: 1,
    height: 3.4,
    drawingsByWorkArea: { rcc: structDrawing },
    createdAt: '2026-10-25T08:30:00.000Z',
    elements: [
      {
        id: 'BM-PB01',
        name: 'Plinth Beam PB-01 (Span 5.35m)',
        category: 'Beam',
        floorId: firstFloorId,
        floorName: 'First Floor Structural (+3.20m)',
        cadEntityId: '207',
        cadLayer: 'S-BEAMS',
        drawingId: structDrawing.id,
        geometricLength: 5.35,
        geometricArea: 1.33,
        perimeter: 11.2,
        siteWidth: 0.25,
        siteHeight: 0.45,
        siteThickness: 0.25,
        openingDeductions: 0,
        remarks: '250mm x 450mm RCC Beam M25',
        createdAt: '2026-10-27T08:00:00.000Z',
        updatedAt: '2026-10-27T08:00:00.000Z',
      },
      {
        id: 'SLB-S01',
        name: 'Living Hall Two-Way Slab S1',
        category: 'Slab',
        floorId: firstFloorId,
        floorName: 'First Floor Structural (+3.20m)',
        cadEntityId: '214',
        cadLayer: 'S-SLABS',
        drawingId: structDrawing.id,
        geometricLength: 5.35,
        geometricArea: 27.01,
        perimeter: 20.8,
        siteWidth: 5.05,
        siteHeight: 0.15,
        siteThickness: 0.15,
        openingDeductions: 0,
        remarks: '150mm thick RCC Slab M25 with two-way mesh',
        createdAt: '2026-10-27T08:30:00.000Z',
        updatedAt: '2026-10-27T08:30:00.000Z',
      },
    ],
  };

  const secondFloor: Floor = {
    id: secondFloorId,
    name: 'Second Floor (+6.60m)',
    levelNumber: 2,
    height: 3.2,
    createdAt: '2026-10-25T09:00:00.000Z',
    elements: [],
  };

  const sampleDprRecords: Omit<DPRRecord, 'workArea'>[] = [
    {
      slNo: 1,
      id: 'dpr_001',
      date: '2026-10-28',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: groundFloorId,
      floorName: 'Ground Floor (+0.00m)',
      elementId: 'WAL-EXT-01',
      elementName: 'External Perimeter Wall (North)',
      activity: 'Brickwork',
      quantity: 9.43,
      unit: 'm³',
      calculatedFromCad: true,
      remarks: 'Completed north outer wall masonry up to lintel beam level.',
      status: 'Verified',
      engineerName: 'Rajesh Sharma, Civil Lead',
    },
    {
      slNo: 2,
      id: 'dpr_002',
      date: '2026-10-29',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: groundFloorId,
      floorName: 'Ground Floor (+0.00m)',
      elementId: 'WAL-INT-02',
      elementName: 'Internal Corridor Partition Wall',
      activity: 'Internal Plaster',
      quantity: 28.43,
      unit: 'm²',
      calculatedFromCad: true,
      remarks: '12mm cement plaster 1:4 with smooth neeru finish on corridor wall.',
      status: 'Verified',
      engineerName: 'Rajesh Sharma, Civil Lead',
    },
    {
      slNo: 3,
      id: 'dpr_003',
      date: '2026-10-30',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: groundFloorId,
      floorName: 'Ground Floor (+0.00m)',
      elementId: 'COL-C1',
      elementName: 'Corner Column C1 (400x400)',
      activity: 'Concrete',
      quantity: 0.51,
      unit: 'm³',
      calculatedFromCad: true,
      remarks: 'Poured M30 ready-mix concrete with needle vibration.',
      status: 'Verified',
      engineerName: 'A. K. Mehta, Site QC',
    },
    {
      slNo: 4,
      id: 'dpr_004',
      date: '2026-10-30',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: groundFloorId,
      floorName: 'Ground Floor (+0.00m)',
      elementId: 'COL-C1',
      elementName: 'Corner Column C1 (400x400)',
      activity: 'Shuttering',
      quantity: 5.12,
      unit: 'm²',
      calculatedFromCad: true,
      remarks: 'Steel column forms aligned with plum-bob and tie-rods.',
      status: 'Verified',
      engineerName: 'A. K. Mehta, Site QC',
    },
    {
      slNo: 5,
      id: 'dpr_005',
      date: '2026-10-31',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: firstFloorId,
      floorName: 'First Floor Structural (+3.20m)',
      elementId: 'BM-PB01',
      elementName: 'Plinth Beam PB-01 (Span 5.35m)',
      activity: 'Concrete',
      quantity: 0.60,
      unit: 'm³',
      calculatedFromCad: true,
      remarks: 'Cast-in-situ M25 concrete casting with cover blocks inspection.',
      status: 'Completed',
      engineerName: 'Vikram Joshi, Structural PE',
    },
    {
      slNo: 6,
      id: 'dpr_006',
      date: '2026-11-01',
      projectId: 'proj_grand_horizon_01',
      projectName: 'Skyline Pinnacle Commercial Complex',
      floorId: firstFloorId,
      floorName: 'First Floor Structural (+3.20m)',
      elementId: 'SLB-S01',
      elementName: 'Living Hall Two-Way Slab S1',
      activity: 'Slab Concrete',
      quantity: 4.05,
      unit: 'm³',
      calculatedFromCad: true,
      remarks: '150mm slab casting finished with mechanical float screed.',
      status: 'In Progress',
      engineerName: 'Vikram Joshi, Structural PE',
    },
  ];

  return {
    id: 'proj_grand_horizon_01',
    name: 'Skyline Pinnacle Commercial Complex',
    code: 'DPR-2026-TWR-A',
    location: 'Plot 42, Metro Gateway Boulevard, Tech Zone',
    client: 'Apex Urban Developments Ltd.',
    contractor: 'Vanguard Civil Infrastructure Corp.',
    siteEngineer: 'Vikram Joshi, B.Tech Civil',
    projectManager: 'Er. Sandeep Nambiar, PMP',
    startDate: '2026-08-15',
    targetEndDate: '2027-12-31',
    status: 'Active',
    defaultUnits: 'm',
    floors: [groundFloor, firstFloor, secondFloor],
    dprRecords: sampleDprRecords.map((record) => ({ ...record, workArea: 'finishing' })),
    createdAt: '2026-10-25T07:30:00.000Z',
    updatedAt: new Date().toISOString(),
  };
}
