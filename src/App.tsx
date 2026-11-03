import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CadDrawingData,
  CadEntity,
  DrawingUnit,
} from './types/cad';
import {
  CadTakeoffDraft,
  ConstructionActivityType,
  ConstructionElement,
  DPRRecord,
  Floor,
  Project,
} from './types/project';
import {
  getActiveProjectId,
  getStoredProjects,
  saveProjects,
  setActiveProjectId as storeActiveProjectId,
} from './utils/storage';
import { fetchProjectsFromServer, syncProjectsToServer } from './utils/api';
import { parseDxfString } from './utils/cadParser';
import { suggestLayerColor } from './utils/dxfColors';
import { SAMPLE_ARCHITECTURAL_DXF, SAMPLE_STRUCTURAL_DXF } from './utils/sampleDxfDrawings';
import { generateDprPdf } from './utils/pdfExport';
import { calculateElementQuantity } from './utils/quantityCalculator';

import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { CadViewport, CadViewportApi } from './components/cad/CadViewport';
import { CadTakeoffModal } from './components/cad/CadTakeoffModal';
import { CadLayersPanel } from './components/cad/CadLayersPanel';
import { PropertiesSidebar } from './components/panels/PropertiesSidebar';
import { ElementClassificationModal } from './components/cad/ElementClassificationModal';
import { DwgConverterHelpModal } from './components/modals/DwgConverterHelpModal';
import { SmartScanModal } from './components/cad/SmartScanModal';
import { DprWorksheetView } from './components/dpr/DprWorksheetView';
import { QuantityCalculatorView } from './components/calculator/QuantityCalculatorView';
import { DashboardView } from './components/dashboard/DashboardView';
import { ProjectsManagerView } from './components/projects/ProjectsManagerView';
import { ReportsView } from './components/reports/ReportsView';

import { ChevronDown, ChevronUp, Layers, ListFilter, Maximize2 } from 'lucide-react';

export default function App() {
  // Projects State
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [activeFloorId, setActiveFloorId] = useState<string>('');
  const [activeView, setActiveView] = useState<
    'dashboard' | 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports'
  >(() => {
    const savedView = sessionStorage.getItem('dpr_active_view');
    return savedView === 'dashboard' || savedView === 'cad' || savedView === 'calculator' || savedView === 'dpr' || savedView === 'projects' || savedView === 'reports'
      ? savedView
      : 'cad';
  });

  useEffect(() => {
    sessionStorage.setItem('dpr_active_view', activeView);
  }, [activeView]);

  // CAD Selection State
  const [selectedEntity, setSelectedEntity] = useState<CadEntity | null>(null);
  const [selectedWallBoundary, setSelectedWallBoundary] = useState<CadEntity[]>([]);
  const [selectedLayer, setSelectedLayer] = useState<string | undefined>(undefined);
  const viewportApiRef = useRef<CadViewportApi | null>(null);

  // Modals State
  const [isClassifyModalOpen, setIsClassifyModalOpen] = useState(false);
  const [elementToEdit, setElementToEdit] = useState<ConstructionElement | null>(null);
  const [isDwgGuideOpen, setIsDwgGuideOpen] = useState(false);
  const [isSmartScanModalOpen, setIsSmartScanModalOpen] = useState(false);
  const [cadTakeoffDraft, setCadTakeoffDraft] = useState<CadTakeoffDraft | null>(null);

  // Bottom Tray State (Collapsible)
  const [isBottomTrayExpanded, setIsBottomTrayExpanded] = useState(false);
  const [isLayersPanelVisible, setIsLayersPanelVisible] = useState(false);

  // Load Initial Projects (Local + Server Sync)
  useEffect(() => {
    const loadedProjects = getStoredProjects();
    setProjects(loadedProjects);

    const activeId = getActiveProjectId() || loadedProjects[0]?.id || '';
    setActiveProjectId(activeId);

    const currentProj = loadedProjects.find((p) => p.id === activeId) || loadedProjects[0];
    if (currentProj && currentProj.floors.length > 0) {
      setActiveFloorId(currentProj.floors[0].id);
    }

    // Attempt to sync from backend Express server
    fetchProjectsFromServer().then((serverProjects) => {
      if (serverProjects && serverProjects.length > 0) {
        setProjects(serverProjects);
        saveProjects(serverProjects);
      } else if (loadedProjects.length > 0) {
        // Seed server with initial project data
        syncProjectsToServer(loadedProjects);
      }
    });
  }, []);

  // Save projects to storage and backend API
  const updateProjectsState = (updated: Project[]) => {
    setProjects(updated);
    syncProjectsToServer(updated);
  };

  const handleSelectActiveProject = (id: string) => {
    setActiveProjectId(id);
    storeActiveProjectId(id);
    const p = projects.find((proj) => proj.id === id);
    if (p && p.floors.length > 0) {
      setActiveFloorId(p.floors[0].id);
    }
    setSelectedEntity(null);
  };

  // Active Project & Active Floor
  const currentProject = useMemo(() => {
    return projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  }, [projects, activeProjectId]);

  const activeFloor = useMemo(() => {
    if (!currentProject) return null;
    return currentProject.floors.find((f) => f.id === activeFloorId) || currentProject.floors[0] || null;
  }, [currentProject, activeFloorId]);

  // CAD Drawing on active floor
  const activeDrawing = activeFloor?.drawing || null;
  const completedActivityByElement = new Map<string, ConstructionActivityType[]>();
  currentProject?.dprRecords
    .filter((record) => record.floorId === activeFloor?.id && record.status === 'Completed')
    .forEach((record) => {
      const activities = completedActivityByElement.get(record.elementId) || [];
      if (!activities.includes(record.activity)) activities.push(record.activity);
      completedActivityByElement.set(record.elementId, activities);
    });
  const completedCadElements = activeFloor?.elements
    .map((element) => ({ ...element, completedActivities: completedActivityByElement.get(element.id) || [] }))
    .filter((element) =>
      element.completedActivities.length > 0 && (!element.drawingId || element.drawingId === activeDrawing?.id)
    ) || [];
  const selectedWallBoundaryId = selectedWallBoundary.length
    ? `wall:${selectedWallBoundary.map((entity) => entity.id).sort().join('|')}`
    : undefined;
  const selectedWallRecords = selectedWallBoundaryId
    ? currentProject?.dprRecords.filter((record) => record.floorId === activeFloor?.id && record.wallBoundaryId === selectedWallBoundaryId) || []
    : [];
  const wallBoundaryHighlights = currentProject?.dprRecords
    .filter((record) => record.floorId === activeFloor?.id && record.wallBoundaryEntityIds?.length)
    .filter((record) => {
      const element = activeFloor?.elements.find((item) => item.id === record.elementId);
      return !element?.drawingId || element.drawingId === activeDrawing?.id;
    })
    .map((record) => {
      const element = activeFloor?.elements.find((item) => item.id === record.elementId);
      return {
        entityIds: record.wallBoundaryEntityIds!,
        status: record.status,
        activity: record.activity,
        thickness: element?.siteWidth || element?.siteThickness,
      };
    }) || [];

  // Toggle Layer Visibility
  const handleToggleLayer = (layerName: string) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const currentLayer = activeDrawing.layers[layerName];
    if (!currentLayer) return;

    const updatedLayers = {
      ...activeDrawing.layers,
      [layerName]: {
        ...currentLayer,
        visible: !currentLayer.visible,
      },
    };

    const updatedDrawing: CadDrawingData = {
      ...activeDrawing,
      layers: updatedLayers,
    };

    handleUpdateDrawing(updatedDrawing);
  };

  const handleToggleAllLayers = (visible: boolean) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;

    const updatedLayers = { ...activeDrawing.layers };
    Object.keys(updatedLayers).forEach((name) => {
      updatedLayers[name] = { ...updatedLayers[name], visible };
    });

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Update Individual Layer Color
  const handleUpdateLayerColor = (layerName: string, newColor: string) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const currentLayer = activeDrawing.layers[layerName];
    if (!currentLayer) return;

    const updatedLayers = {
      ...activeDrawing.layers,
      [layerName]: {
        ...currentLayer,
        color: newColor,
      },
    };

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Auto-Colorize All Layers
  const handleAutoColorizeAllLayers = () => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const updatedLayers = { ...activeDrawing.layers };
    let idx = 0;
    Object.keys(updatedLayers).forEach((name) => {
      updatedLayers[name] = {
        ...updatedLayers[name],
        color: suggestLayerColor(name, idx++),
      };
    });

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Update Drawing for Active Floor
  const handleUpdateDrawing = (newDrawing: CadDrawingData) => {
    if (!currentProject || !activeFloor) return;

    const updatedFloors = currentProject.floors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, drawing: newDrawing };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, floors: updatedFloors } : p
    );

    updateProjectsState(updatedProjects);
  };

  // Load Sample DXF to current floor
  const handleLoadSample = (type: 'arch' | 'struct') => {
    if (!currentProject || !activeFloor) return;
    const dxfString = type === 'arch' ? SAMPLE_ARCHITECTURAL_DXF : SAMPLE_STRUCTURAL_DXF;
    const fileName = type === 'arch' ? 'Floor_Architectural_Plan.dxf' : 'Floor_Structural_Framing.dxf';
    const parsed = parseDxfString(dxfString, fileName, 'm');

    handleUpdateDrawing(parsed);
    setSelectedEntity(null);
  };

  // Save / Update Construction Element on Floor
  const handleSaveElement = (element: ConstructionElement) => {
    if (!currentProject || !activeFloor) return;

    const existingIndex = activeFloor.elements.findIndex((e) => e.id === element.id);
    let newElements = [...activeFloor.elements];

    if (existingIndex >= 0) {
      newElements[existingIndex] = element;
    } else {
      newElements.push(element);
    }

    const updatedFloors = currentProject.floors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: newElements };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, floors: updatedFloors } : p
    );

    updateProjectsState(updatedProjects);
    setElementToEdit(null);
  };

  // Bulk Import Auto-Scanned Elements from CAD Takeoff
  const handleImportScannedElements = (scannedElements: ConstructionElement[]) => {
    if (!currentProject || !activeFloor) return;

    const existingMap = new Map(activeFloor.elements.map((e) => [e.id, e]));
    scannedElements.forEach((elem) => {
      existingMap.set(elem.id, elem);
    });
    const mergedElements = Array.from(existingMap.values());

    const updatedFloors = currentProject.floors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: mergedElements };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, floors: updatedFloors } : p
    );

    updateProjectsState(updatedProjects);
  };

  // Delete Construction Element from Floor
  const handleDeleteElement = (elementId: string) => {
    if (!currentProject || !activeFloor) return;

    const filtered = activeFloor.elements.filter((e) => e.id !== elementId);
    const updatedFloors = currentProject.floors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: filtered };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, floors: updatedFloors } : p
    );

    updateProjectsState(updatedProjects);
  };

  // Add calculated quantity to DPR Worksheet
  const handleAddToDpr = (
    element: ConstructionElement,
    activity: ConstructionActivityType,
    quantity: number,
    unit: 'm' | 'm²' | 'm³',
    remarks: string
  ) => {
    if (!currentProject) return;

    const newRecord: DPRRecord = {
      slNo: currentProject.dprRecords.length + 1,
      id: `dpr_${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: element.floorId || activeFloor?.id || '',
      floorName: element.floorName || activeFloor?.name || '',
      elementId: element.id,
      elementName: element.name,
      activity,
      quantity,
      unit,
      calculatedFromCad: true,
      remarks,
      status: 'Completed',
      engineerName: currentProject.siteEngineer,
    };

    const updatedRecords = [newRecord, ...currentProject.dprRecords];
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, dprRecords: updatedRecords } : p
    );

    updateProjectsState(updatedProjects);
  };

  const handleSaveWallProgress = (input: {
    entities: CadEntity[];
    activity: ConstructionActivityType;
    status: DPRRecord['status'];
    height: number;
    thickness: number;
    remarks: string;
  }) => {
    if (!currentProject || !activeFloor || !input.entities.length) return;
    const entityIds = input.entities.map((entity) => entity.id).sort();
    const boundaryId = `wall:${entityIds.join('|')}`;
    const unitFactor = activeDrawing?.unitScaleFactor || 1;
    const drawingLength = input.entities.reduce((total, entity) => {
      if (entity.length !== undefined) return total + entity.length;
      if (entity.startPoint && entity.endPoint) {
        return total + Math.hypot(entity.endPoint.x - entity.startPoint.x, entity.endPoint.y - entity.startPoint.y);
      }
      if (entity.vertices?.length) {
        let length = 0;
        for (let index = 1; index < entity.vertices.length; index++) {
          length += Math.hypot(entity.vertices[index].x - entity.vertices[index - 1].x, entity.vertices[index].y - entity.vertices[index - 1].y);
        }
        if (entity.isClosed) {
          const first = entity.vertices[0];
          const last = entity.vertices[entity.vertices.length - 1];
          length += Math.hypot(first.x - last.x, first.y - last.y);
        }
        return total + length;
      }
      return total;
    }, 0);
    const length = drawingLength * unitFactor;
    const now = new Date().toISOString();
    const existingElement = activeFloor.elements.find((element) =>
      element.cadBoundaryEntityIds?.length === entityIds.length &&
      element.cadBoundaryEntityIds.every((id, index) => id === entityIds[index])
    );
    const elementId = existingElement?.id || `WAL-${Date.now().toString().slice(-6)}`;
    const element: ConstructionElement = {
      ...(existingElement || {} as ConstructionElement),
      id: elementId,
      name: existingElement?.name || `Wall boundary · ${input.entities[0].layer}`,
      category: 'Wall',
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      cadEntityId: input.entities[0].id,
      cadBoundaryEntityIds: entityIds,
      cadLayer: input.entities[0].layer,
      drawingId: activeDrawing?.id,
      geometricLength: length,
      geometricArea: length * input.height,
      perimeter: drawingLength * unitFactor,
      siteWidth: input.thickness,
      siteHeight: input.height,
      siteThickness: input.thickness,
      openingDeductions: existingElement?.openingDeductions || 0,
      remarks: input.remarks,
      createdAt: existingElement?.createdAt || now,
      updatedAt: now,
    };
    const quantity = calculateElementQuantity({
      element,
      activity: input.activity,
      customLength: length,
      customWidth: input.thickness,
      customHeight: input.height,
      customArea: length * input.height,
      customThickness: input.thickness,
      customDeductions: element.openingDeductions,
    });
    const existingRecord = currentProject.dprRecords.find(
      (record) => record.wallBoundaryId === boundaryId && record.activity === input.activity
    );
    const record: DPRRecord = {
      ...(existingRecord || {} as DPRRecord),
      slNo: existingRecord?.slNo || currentProject.dprRecords.length + 1,
      id: existingRecord?.id || `dpr_${Date.now()}`,
      date: now.split('T')[0],
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      elementId,
      elementName: element.name,
      wallBoundaryId: boundaryId,
      wallBoundaryEntityIds: entityIds,
      activity: input.activity,
      quantity: quantity.quantity,
      unit: quantity.unit,
      calculatedFromCad: true,
      remarks: input.remarks || `${quantity.formula} · ${quantity.formulaDescription}`,
      status: input.status,
      engineerName: currentProject.siteEngineer,
    };
    const elements = existingElement
      ? activeFloor.elements.map((item) => item.id === existingElement.id ? element : item)
      : [...activeFloor.elements, element];
    const floors = currentProject.floors.map((floor) => floor.id === activeFloor.id ? { ...floor, elements } : floor);
    const dprRecords = existingRecord
      ? currentProject.dprRecords.map((item) => item.id === existingRecord.id ? record : item)
      : [record, ...currentProject.dprRecords];
    const updatedProjects = projects.map((project) => project.id === currentProject.id ? { ...project, floors, dprRecords } : project);
    updateProjectsState(updatedProjects);
  };

  const handleSaveCadTakeoff = (input: {
    draft: CadTakeoffDraft;
    activity: ConstructionActivityType;
    depth: number;
    thickness: number;
    remarks: string;
    quantity: number;
    unit: 'm' | 'm²' | 'm³';
  }) => {
    if (!currentProject || !activeFloor) return;
    const now = new Date().toISOString();
    const elementId = `${input.draft.mode === 'wall' ? 'WAL' : 'FLR'}-${Date.now().toString().slice(-6)}`;
    const element: ConstructionElement = {
      id: elementId,
      name: `${input.activity} takeoff`,
      category: input.draft.mode === 'wall' ? 'Wall' : 'Slab',
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      cadEntityId: input.draft.cadEntityId,
      cadLayer: input.draft.cadLayer,
      drawingId: activeDrawing?.id,
      geometricLength: input.draft.length,
      geometricArea: input.draft.area,
      perimeter: input.draft.perimeter,
      siteWidth: input.thickness,
      siteHeight: input.depth,
      siteThickness: input.thickness,
      openingDeductions: 0,
      cadHighlightGeometry: input.draft.highlightGeometry,
      remarks: input.remarks,
      createdAt: now,
      updatedAt: now,
    };
    const result = calculateElementQuantity({
      element,
      activity: input.activity,
      customLength: input.draft.length,
      customWidth: input.thickness,
      customHeight: input.depth,
      customArea: input.draft.area,
      customThickness: input.thickness,
      customDeductions: 0,
    });
    const record: DPRRecord = {
      slNo: currentProject.dprRecords.length + 1,
      id: `dpr_${Date.now()}`,
      date: now.split('T')[0],
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      elementId,
      elementName: element.name,
      activity: input.activity,
      quantity: result.quantity,
      unit: result.unit,
      calculatedFromCad: true,
      remarks: input.remarks || `${result.formula} · ${result.formulaDescription}`,
      status: 'Completed',
      engineerName: currentProject.siteEngineer,
    };
    const updatedFloors = currentProject.floors.map((floor) =>
      floor.id === activeFloor.id ? { ...floor, elements: [...floor.elements, element] } : floor
    );
    const updatedProjects = projects.map((project) =>
      project.id === currentProject.id
        ? { ...project, floors: updatedFloors, dprRecords: [record, ...project.dprRecords] }
        : project
    );
    updateProjectsState(updatedProjects);
    setCadTakeoffDraft(null);
  };

  // Update DPR Records
  const handleUpdateDprRecords = (updatedRecords: DPRRecord[]) => {
    if (!currentProject) return;
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, dprRecords: updatedRecords } : p
    );
    updateProjectsState(updatedProjects);
  };

  // Quick PDF Export
  const handleHeaderExportPdf = () => {
    if (!currentProject) return;
    generateDprPdf({
      project: currentProject,
      records: currentProject.dprRecords,
    });
  };

  if (!currentProject) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-neutral-950 text-neutral-300">
        Loading DPR Construction CAD Suite...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-neutral-950 font-sans text-neutral-100 antialiased">
      {/* Top Navigation Bar adhering to Top Bar Contract */}
      <Header
        currentProject={currentProject}
        activeView={activeView}
        onNavigate={setActiveView}
        onExportPdf={handleHeaderExportPdf}
      />

      {/* Main Workspace Frame */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Application Sidebar */}
        <Sidebar
          activeView={activeView}
          onNavigate={setActiveView}
          project={currentProject}
          activeFloorId={activeFloorId}
          onSelectFloor={(flrId) => {
            setActiveFloorId(flrId);
            setSelectedEntity(null);
          }}
          onOpenDwgGuide={() => setIsDwgGuideOpen(true)}
        />

        {/* Dynamic Viewport Area */}
        <main className="flex-1 flex flex-col h-full overflow-hidden relative">
          {activeView === 'dashboard' && (
            <DashboardView
              project={currentProject}
              allProjectsCount={projects.length}
              onNavigate={setActiveView}
              onSelectFloor={(flrId) => {
                setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'cad' && (
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              <div className="flex-1 flex h-full overflow-hidden">
                {/* CAD Layers Panel (Toggleable) */}
                {isLayersPanelVisible && activeDrawing && (
                  <CadLayersPanel
                    layers={activeDrawing.layers}
                    onToggleLayer={handleToggleLayer}
                    onToggleAllLayers={handleToggleAllLayers}
                    onUpdateLayerColor={handleUpdateLayerColor}
                    onAutoColorizeAllLayers={handleAutoColorizeAllLayers}
                    selectedLayer={selectedLayer}
                    onSelectLayer={setSelectedLayer}
                    onZoomToLayer={(layerName: string) => viewportApiRef.current?.zoomToLayer(layerName)}
                    onIsolateLayer={(layerName: string) => viewportApiRef.current?.isolateLayer(layerName)}
                  />
                )}

                {/* Central Interactive CAD Canvas */}
                <CadViewport
                  drawing={activeDrawing}
                  completedElements={completedCadElements}
                  wallBoundaryHighlights={wallBoundaryHighlights}
                  selectedWallBoundary={selectedWallBoundary}
                  pendingTakeoff={cadTakeoffDraft}
                  isLayersPanelVisible={isLayersPanelVisible}
                  onToggleLayersPanel={() => setIsLayersPanelVisible((visible) => !visible)}
                  selectedEntity={selectedEntity}
                  onSelectEntity={setSelectedEntity}
                  onSelectWallBoundary={setSelectedWallBoundary}
                  onUpdateDrawing={handleUpdateDrawing}
                  onOpenClassifyModal={() => {
                    setElementToEdit(null);
                    setIsClassifyModalOpen(true);
                  }}
                  onOpenDwgGuide={() => setIsDwgGuideOpen(true)}
                  onLoadSample={handleLoadSample}
                  onOpenSmartScan={() => setIsSmartScanModalOpen(true)}
                  onTakeoffReady={setCadTakeoffDraft}
                  onMountViewportApi={useCallback((api: CadViewportApi) => { viewportApiRef.current = api; }, [])}
                />

                {/* Right Takeoff & Properties Sidebar */}
                <PropertiesSidebar
                  selectedEntity={selectedEntity}
                  selectedWallBoundary={selectedWallBoundary}
                  wallBoundaryRecords={selectedWallRecords}
                  onSaveWallProgress={handleSaveWallProgress}
                  activeFloor={activeFloor}
                  project={currentProject}
                  drawingUnits={activeDrawing?.units || 'm'}
                  unitScaleFactor={activeDrawing?.unitScaleFactor || 1.0}
                  onOpenClassifyModal={(elem) => {
                    setElementToEdit(elem || null);
                    setIsClassifyModalOpen(true);
                  }}
                  onAddToDpr={handleAddToDpr}
                  onDeleteElement={handleDeleteElement}
                />
              </div>

              {/* Bottom DPR Tray (Collapsible) */}
              <div className="border-t border-neutral-800 bg-neutral-900/90 shrink-0 text-xs">
                <div className="px-4 py-2 flex items-center justify-between border-b border-neutral-800/80 bg-neutral-950">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-neutral-300">
                      Floor DPR Records ({currentProject.dprRecords.filter((r) => r.floorId === activeFloor?.id).length})
                    </span>
                    <span className="text-neutral-500">·</span>
                    <span className="text-neutral-400">
                      Floor: <span className="text-neutral-200">{activeFloor?.name}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setActiveView('dpr')}
                      className="px-2 py-1 text-[11px] text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
                    >
                      Full Worksheet →
                    </button>
                    <button
                      onClick={() => setIsBottomTrayExpanded(!isBottomTrayExpanded)}
                      className="p-1 text-neutral-400 hover:text-neutral-200"
                    >
                      {isBottomTrayExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isBottomTrayExpanded && (
                  <div className="max-h-48 overflow-y-auto p-2 bg-neutral-950">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="text-neutral-500 border-b border-neutral-800">
                        <tr>
                          <th className="py-1 px-2">Date</th>
                          <th className="py-1 px-2">Element</th>
                          <th className="py-1 px-2">Activity</th>
                          <th className="py-1 px-2 text-right">Quantity</th>
                          <th className="py-1 px-2">Unit</th>
                          <th className="py-1 px-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-900">
                        {currentProject.dprRecords
                          .filter((r) => r.floorId === activeFloor?.id)
                          .slice(0, 5)
                          .map((rec) => (
                            <tr key={rec.id} className="hover:bg-neutral-900/40">
                              <td className="py-1 px-2 text-neutral-400 font-sans">{rec.date}</td>
                              <td className="py-1 px-2 font-semibold text-cyan-400">{rec.elementId}</td>
                              <td className="py-1 px-2 font-sans text-neutral-300">{rec.activity}</td>
                              <td className="py-1 px-2 text-right font-bold text-amber-400 tabular-nums">
                                {rec.quantity.toFixed(2)}
                              </td>
                              <td className="py-1 px-2 text-neutral-400">{rec.unit}</td>
                              <td className="py-1 px-2 font-sans text-neutral-400 truncate max-w-xs">{rec.remarks}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeView === 'calculator' && (
            <QuantityCalculatorView
              project={currentProject}
              onAddToDpr={handleAddToDpr}
              onNavigateToDpr={() => setActiveView('dpr')}
            />
          )}

          {activeView === 'dpr' && (
            <DprWorksheetView
              project={currentProject}
              onUpdateDprRecords={handleUpdateDprRecords}
              onSelectFloor={(flrId) => {
                setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'projects' && (
            <ProjectsManagerView
              projects={projects}
              activeProjectId={currentProject.id}
              onSelectActiveProject={handleSelectActiveProject}
              onSaveProjects={updateProjectsState}
              onNavigateToCad={(flrId) => {
                if (flrId) setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'reports' && (
            <ReportsView project={currentProject} />
          )}
        </main>
      </div>

      {/* Element Classification Modal */}
      <ElementClassificationModal
        isOpen={isClassifyModalOpen}
        onClose={() => {
          setIsClassifyModalOpen(false);
          setElementToEdit(null);
        }}
        entity={selectedEntity}
        floorId={activeFloor?.id || ''}
        floorName={activeFloor?.name || ''}
        drawingId={activeDrawing?.id}
        drawingUnits={activeDrawing?.units || 'm'}
        unitScaleFactor={activeDrawing?.unitScaleFactor || 1.0}
        existingElement={elementToEdit}
        onSaveElement={handleSaveElement}
      />

      <CadTakeoffModal
        draft={cadTakeoffDraft}
        floorId={activeFloor?.id || ''}
        floorName={activeFloor?.name || ''}
        drawingId={activeDrawing?.id}
        onClose={() => setCadTakeoffDraft(null)}
        onSave={handleSaveCadTakeoff}
      />

      {/* DWG Compatibility & Conversion Help Modal */}
      <DwgConverterHelpModal
        isOpen={isDwgGuideOpen}
        onClose={() => setIsDwgGuideOpen(false)}
        onLoadSample={handleLoadSample}
      />

      {/* Smart Auto-Takeoff Scanner Modal */}
      {activeFloor && (
        <SmartScanModal
          isOpen={isSmartScanModalOpen}
          onClose={() => setIsSmartScanModalOpen(false)}
          drawing={activeDrawing}
          activeFloor={activeFloor}
          onImportElements={handleImportScannedElements}
        />
      )}
    </div>
  );
}
