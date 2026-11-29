import React, { useState } from 'react';
import { CadDrawingData, CadEntity, DrawingUnit } from '../../types/cad';
import { ConstructionActivityType, ConstructionElement, DPRRecord, FINISHING_ACTIVITY_SEQUENCE, Floor, Project } from '../../types/project';
import { calculateElementQuantity, getRecommendedActivities } from '../../utils/quantityCalculator';
import {
  Tag,
  Ruler,
  Calculator,
  PlusCircle,
  FileCheck2,
  ChevronRight,
  Info,
  CheckCircle,
  Layers,
  Edit2,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

interface PropertiesSidebarProps {
  selectedEntity: CadEntity | null;
  selectedWallBoundary: CadEntity[];
  wallBoundaryRecords: DPRRecord[];
  onOpenRaiseTicketModal?: () => void;
  onSaveWallProgress: (input: {
    entities: CadEntity[];
    activity: ConstructionActivityType;
    status: DPRRecord['status'];
    height: number;
    thickness: number;
    remarks: string;
  }) => void;
  activeFloor: Floor | null;
  drawing: CadDrawingData | null;
  project: Project;
  drawingUnits: DrawingUnit;
  unitScaleFactor: number;
  onOpenClassifyModal: (elementToEdit?: ConstructionElement) => void;
  onAddToDpr: (
    element: ConstructionElement,
    activity: ConstructionActivityType,
    quantity: number,
    unit: 'm' | 'm²' | 'm³',
    remarks: string
  ) => void;
  onDeleteElement: (elementId: string) => void;
}

export const PropertiesSidebar: React.FC<PropertiesSidebarProps> = ({
  selectedEntity,
  selectedWallBoundary,
  wallBoundaryRecords,
  onSaveWallProgress,
  activeFloor,
  drawing,
  project,
  drawingUnits,
  unitScaleFactor,
  onOpenClassifyModal,
  onAddToDpr,
  onDeleteElement,
  onOpenRaiseTicketModal,
}) => {
  // Find if selected CAD entity is already linked to a classified element
  const matchedElement = activeFloor?.elements.find(
    (el) => el.cadEntityId && el.cadEntityId === selectedEntity?.id
  );

  const [activeElement, setActiveElement] = useState<ConstructionElement | null>(null);

  // Sync active element when matched element changes
  React.useEffect(() => {
    if (matchedElement) {
      setActiveElement(matchedElement);
    } else {
      setActiveElement(activeFloor?.elements[0] || null);
    }
  }, [matchedElement, activeFloor]);

  // Activity calculation preview state
  const currentTargetElement = matchedElement || activeElement;
  const recommendedActivities = currentTargetElement
    ? getRecommendedActivities(currentTargetElement.category)
    : [];

  const [selectedActivity, setSelectedActivity] = useState<ConstructionActivityType>('Brickwork');
  const [customRemarks, setCustomRemarks] = useState('');
  const [successToast, setSuccessToast] = useState(false);
  const [wallActivity, setWallActivity] = useState<ConstructionActivityType>(wallBoundaryRecords[0]?.activity || 'Brickwork');
  const [wallStatus, setWallStatus] = useState<DPRRecord['status']>('Not Started');
  const [wallHeight, setWallHeight] = useState(activeFloor?.height || 3.2);
  const [wallThickness, setWallThickness] = useState(0.23);
  const [wallRemarks, setWallRemarks] = useState('');

  const wallBoundaryKey = selectedWallBoundary.map((entity) => entity.id).sort().join('|');
  React.useEffect(() => {
    if (!selectedWallBoundary.length) return;
    setWallActivity(wallBoundaryRecords[0]?.activity || 'Brickwork');
    setWallStatus(wallBoundaryRecords[0]?.status || 'Not Started');
    setWallHeight(activeFloor?.height || 3.2);
    setWallThickness(0.23);
    setWallRemarks('');
  }, [wallBoundaryKey, wallBoundaryRecords, activeFloor?.height]);

  React.useEffect(() => {
    const record = wallBoundaryRecords.find((item) => item.activity === wallActivity);
    setWallStatus(record?.status || 'Not Started');
  }, [wallActivity, wallBoundaryRecords]);

  const wallBoundaryLength = selectedWallBoundary.reduce((total, entity) => total + (entity.length || 0), 0) * unitScaleFactor;
  const wallActivities = FINISHING_ACTIVITY_SEQUENCE.filter(({ value }) =>
    ['Brickwork', 'Internal Wall Plaster', 'Wall Care Putty', 'Painting', 'External Plaster'].includes(value)
  );

  // Reset selected activity if recommended changes
  React.useEffect(() => {
    if (recommendedActivities.length > 0 && !recommendedActivities.includes(selectedActivity)) {
      setSelectedActivity(recommendedActivities[0]);
    }
  }, [currentTargetElement?.category]);

  const calcResult = currentTargetElement
    ? calculateElementQuantity({
        element: currentTargetElement,
        activity: selectedActivity,
      })
    : null;

  const handlePushToDpr = () => {
    if (!currentTargetElement || !calcResult) return;
    const finalRemarks = customRemarks.trim() || `${calcResult.activity} calculated from CAD ${currentTargetElement.id}`;
    onAddToDpr(currentTargetElement, calcResult.activity, calcResult.quantity, calcResult.unit, finalRemarks);
    setSuccessToast(true);
    setCustomRemarks('');
    setTimeout(() => setSuccessToast(false), 2500);
  };

  return (
    <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col h-full overflow-hidden text-xs">
      {/* Header */}
      <div className="p-3.5 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-cyan-400" />
          <h3 className="font-semibold text-neutral-100">Properties & Takeoff</h3>
        </div>
        <span className="text-[11px] font-mono text-neutral-400">
          Floor: {activeFloor?.name.split(' ')[0] || 'G'}
        </span>
      </div>

      {/* Main Content Scrollable */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {selectedWallBoundary.length > 0 && (
          <div className="rounded-md border border-emerald-500/30 bg-neutral-950 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Complete wall boundary</span>
                <span className="mt-1 block text-xs text-neutral-300">{selectedWallBoundary.length} connected CAD {selectedWallBoundary.length === 1 ? 'entity' : 'entities'} · {wallBoundaryLength.toFixed(3)} m</span>
                <span className="block text-[10px] text-neutral-500">Layer: {selectedWallBoundary[0].layer}</span>
              </div>
              <Layers className="h-4 w-4 shrink-0 text-emerald-300" />
            </div>

            <label className="block text-[11px] text-neutral-400">Wall activity
              <select value={wallActivity} onChange={(event) => setWallActivity(event.target.value as ConstructionActivityType)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-neutral-100">
                {wallActivities.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-neutral-400">Progress status
                <select value={wallStatus} onChange={(event) => setWallStatus(event.target.value as DPRRecord['status'])} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-neutral-100">
                  <option value="Not Started">Not Started</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </label>
              <label className="block text-[11px] text-neutral-400">Wall height (m)
                <input type="number" min="0" step="0.01" value={wallHeight} onChange={(event) => setWallHeight(Number(event.target.value) || 0)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 font-mono text-neutral-100" />
              </label>
            </div>

            <label className="block text-[11px] text-neutral-400">Wall thickness (m)
              <input type="number" min="0" step="0.01" value={wallThickness} onChange={(event) => setWallThickness(Number(event.target.value) || 0)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 font-mono text-neutral-100" />
            </label>

            <input value={wallRemarks} onChange={(event) => setWallRemarks(event.target.value)} placeholder="Remarks (optional)" className="w-full rounded border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-[11px] text-neutral-100" />

            <button
              type="button"
              onClick={() => onSaveWallProgress({ entities: selectedWallBoundary, activity: wallActivity, status: wallStatus, height: wallHeight, thickness: wallThickness, remarks: wallRemarks })}
              className="w-full rounded bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/25"
            >
              Save Wall Progress
            </button>

            {onOpenRaiseTicketModal && (
              <button
                type="button"
                onClick={onOpenRaiseTicketModal}
                className="w-full rounded bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 flex items-center justify-center gap-1.5 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Raise a Ticket (Rectification)</span>
              </button>
            )}
          </div>
        )}

        {/* CAD Entity Raw Inspection */}
        <div className="p-3 bg-neutral-950/70 border border-neutral-800 rounded-md space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-neutral-400">
              CAD Entity Geometry
            </span>
            {selectedEntity && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 bg-cyan-950/60 border border-cyan-800/60 text-cyan-300 rounded">
                {selectedEntity.type}
              </span>
            )}
          </div>

          {selectedEntity ? (
            <div className="space-y-1.5 text-neutral-300">
              <div className="flex justify-between">
                <span className="text-neutral-500">Handle / ID:</span>
                <span className="font-mono text-neutral-200">{selectedEntity.id}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-neutral-500">Layer:</span>
                <div className="flex items-center gap-1.5 font-mono text-neutral-200">
                  {drawing?.layers?.[selectedEntity.layer] && (
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0 border border-white/20"
                      style={{ backgroundColor: drawing.layers[selectedEntity.layer].color }}
                      title={`Layer color: ${drawing.layers[selectedEntity.layer].color}`}
                    />
                  )}
                  <span>{selectedEntity.layer}</span>
                </div>
              </div>
              {selectedEntity.length !== undefined && selectedEntity.length > 0 && (
                <div className="flex justify-between items-baseline">
                  <span className="text-neutral-500">Geometric Length:</span>
                  <div className="text-right font-mono">
                    <span className="text-cyan-400 font-semibold">
                      {selectedEntity.length.toFixed(selectedEntity.length > 100 ? 1 : 3)} {drawingUnits}
                    </span>
                    {drawingUnits !== 'm' && (
                      <span className="text-neutral-400 text-[10px] block">
                        ({((selectedEntity.length || 0) * unitScaleFactor).toFixed(3)} m)
                      </span>
                    )}
                  </div>
                </div>
              )}
              {selectedEntity.area !== undefined && selectedEntity.area > 0 && (
                <div className="flex justify-between items-baseline">
                  <span className="text-neutral-500">Geometric Area:</span>
                  <div className="text-right font-mono">
                    <span className="text-cyan-400 font-semibold">
                      {selectedEntity.area.toFixed(selectedEntity.area > 100 ? 1 : 3)} {drawingUnits}²
                    </span>
                    {drawingUnits !== 'm' && (
                      <span className="text-neutral-400 text-[10px] block">
                        ({((selectedEntity.area || 0) * unitScaleFactor * unitScaleFactor).toFixed(3)} m²)
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-2">
                <button
                  onClick={() => onOpenClassifyModal()}
                  className="w-full py-1.5 px-3 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded font-medium text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{matchedElement ? 'Edit Linked Element' : 'Classify as Element'}</span>
                </button>

                {onOpenRaiseTicketModal && (
                  <button
                    type="button"
                    onClick={onOpenRaiseTicketModal}
                    className="w-full mt-2 py-1.5 px-3 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Raise a Ticket (Rectification)</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-neutral-500 italic text-[11px] py-1">
              Click any line, polyline, column, or beam in the CAD canvas to view geometry.
            </p>
          )}
        </div>

        {/* Construction Element Details */}
        {currentTargetElement ? (
          <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-semibold text-neutral-400 block tracking-wider">
                  Construction Element
                </span>
                <h4 className="font-semibold text-neutral-100 text-sm mt-0.5">
                  {currentTargetElement.id} · {currentTargetElement.category}
                </h4>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onOpenClassifyModal(currentTargetElement)}
                  className="p-1 text-neutral-400 hover:text-neutral-200 transition-colors"
                  title="Edit Element Properties"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onDeleteElement(currentTargetElement.id)}
                  className="p-1 text-neutral-400 hover:text-rose-400 transition-colors"
                  title="Remove Element"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <p className="text-neutral-400 text-[11px]">{currentTargetElement.name}</p>

            {/* Dimensional Grid */}
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-neutral-900/60 p-2.5 rounded border border-neutral-800/80">
              <div>
                <span className="text-neutral-500 block text-[10px]">Length / Span</span>
                <span className="text-neutral-200">{currentTargetElement.geometricLength.toFixed(2)} m</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[10px]">Width / Thickness</span>
                <span className="text-neutral-200">{currentTargetElement.siteWidth.toFixed(2)} m</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[10px]">Height / Depth</span>
                <span className="text-neutral-200">{currentTargetElement.siteHeight.toFixed(2)} m</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[10px]">Opening Deductions</span>
                <span className="text-amber-400">{currentTargetElement.openingDeductions.toFixed(2)} m²</span>
              </div>
            </div>

            {/* Activity Quantity Engine */}
            <div className="pt-2 border-t border-neutral-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Quantity Engine
                </span>
                <Calculator className="w-3.5 h-3.5 text-cyan-400" />
              </div>

              {/* Activity Selector */}
              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Select Activity:</span>
                <select
                  value={selectedActivity}
                  onChange={(e) => setSelectedActivity(e.target.value as ConstructionActivityType)}
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded text-neutral-200 text-xs focus:outline-hidden focus:border-cyan-500"
                >
                  {recommendedActivities.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              </div>

              {/* Calculated Output & Formula Breakdown */}
              {calcResult && (
                <div className="p-2.5 bg-neutral-900/80 rounded border border-neutral-800 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] text-neutral-400 font-medium">Estimated Quantity:</span>
                    <span className="text-base font-bold font-mono text-cyan-400 tabular-nums">
                      {calcResult.quantity.toFixed(3)} {calcResult.unit}
                    </span>
                  </div>

                  <div className="text-[10px] font-mono text-neutral-400 bg-neutral-950 p-2 rounded border border-neutral-800/80">
                    <div className="text-neutral-500 mb-0.5">Formula:</div>
                    <div className="text-neutral-300 font-semibold">{calcResult.formula}</div>
                    <div className="text-cyan-400/80 mt-1">{calcResult.formulaDescription}</div>
                  </div>

                  {/* Remarks input */}
                  <div>
                    <input
                      type="text"
                      placeholder="Engineer DPR remarks (optional)"
                      value={customRemarks}
                      onChange={(e) => setCustomRemarks(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 text-[11px] focus:outline-hidden focus:border-cyan-500"
                    />
                  </div>

                  {/* Add to DPR Button */}
                  <button
                    onClick={handlePushToDpr}
                    className="w-full py-2 px-3 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Record in DPR Worksheet</span>
                  </button>

                  {successToast && (
                    <div className="flex items-center gap-1.5 text-emerald-400 text-[11px] justify-center animate-fade-in">
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Recorded into DPR Worksheet</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 bg-neutral-950/40 border border-dashed border-neutral-800 rounded-md text-center text-neutral-500 text-xs">
            No construction elements created for this floor yet. Select an entity from CAD and click Classify.
          </div>
        )}

        {/* Floor Elements Quick Browser */}
        {activeFloor && activeFloor.elements.length > 0 && (
          <div className="space-y-2">
            <span className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider block">
              Floor Elements ({activeFloor.elements.length})
            </span>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {activeFloor.elements.map((el) => (
                <div
                  key={el.id}
                  onClick={() => setActiveElement(el)}
                  className={`p-2 rounded border cursor-pointer flex items-center justify-between transition-colors ${
                    currentTargetElement?.id === el.id
                      ? 'bg-neutral-800 border-cyan-500/50 text-white'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium block truncate text-neutral-200">
                      {el.id} · {el.category}
                    </span>
                    <span className="text-[10px] text-neutral-500 block truncate">{el.name}</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
