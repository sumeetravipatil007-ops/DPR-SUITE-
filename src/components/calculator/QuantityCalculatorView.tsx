import React, { useState, useMemo } from 'react';
import { ConstructionActivityType, ConstructionElement, DPRRecord, ElementCategory, FINISHING_ACTIVITY_SEQUENCE, Floor, Project, WorkArea } from '../../types/project';
import { calculateElementQuantity, getRecommendedActivities } from '../../utils/quantityCalculator';
import { Calculator, CheckCircle2, ChevronRight, FileCheck, Layers, Plus, Ruler, Trash2 } from 'lucide-react';

interface QuantityCalculatorViewProps {
  project: Project;
  workArea: WorkArea;
  activeFloorId?: string;
  onAddToDpr: (
    element: ConstructionElement,
    activity: ConstructionActivityType,
    quantity: number,
    unit: 'm' | 'm²' | 'm³',
    remarks: string
  ) => void;
  onChooseConcreteFromDrawing?: (category: string, elementCategory: ElementCategory, mode: 'wall' | 'area') => void;
  onNavigateToDpr?: () => void;
}

export const QuantityCalculatorView: React.FC<QuantityCalculatorViewProps> = ({
  project,
  workArea,
  activeFloorId,
  onAddToDpr,
  onChooseConcreteFromDrawing,
  onNavigateToDpr,
}) => {
  // Collect all elements across all floors
  const allElements = useMemo(() => {
    const list: { element: ConstructionElement; floorName: string }[] = [];
    project.floors.forEach((f) => {
      f.elements.forEach((el) => {
        list.push({ element: el, floorName: f.name });
      });
    });
    return list;
  }, [project.floors]);

  const [selectedElementId, setSelectedElementId] = useState<string>(
    allElements[0]?.element.id || ''
  );
  const [selectedActivity, setSelectedActivity] = useState<ConstructionActivityType>('Brickwork');

  // Active element
  const currentItem = allElements.find((item) => item.element.id === selectedElementId);
  const selectedElement = currentItem?.element;

  // Custom live override inputs
  const [length, setLength] = useState<number>(selectedElement?.geometricLength || 10);
  const [width, setWidth] = useState<number>(selectedElement?.siteWidth || 0.23);
  const [height, setHeight] = useState<number>(selectedElement?.siteHeight || 3.0);
  const [thickness, setThickness] = useState<number>(selectedElement?.siteThickness || 0.15);
  const [area, setArea] = useState<number>(selectedElement?.geometricArea || 25);
  const [remarks, setRemarks] = useState<string>('');

  // Opening Deductions list
  interface DeductionItem {
    id: string;
    description: string;
    width: number;
    height: number;
    count: number;
  }
  const [deductionsList, setDeductionsList] = useState<DeductionItem[]>([
    { id: '1', description: 'Window Opening W1', width: 1.5, height: 1.5, count: 1 },
    { id: '2', description: 'Door Opening D1', width: 1.0, height: 2.1, count: 1 },
  ]);

  // Total deductions area
  const totalDeductions = useMemo(() => {
    return deductionsList.reduce((sum, item) => sum + item.width * item.height * item.count, 0);
  }, [deductionsList]);

  // Sync inputs when element changes
  React.useEffect(() => {
    if (selectedElement) {
      setLength(selectedElement.geometricLength);
      setWidth(selectedElement.siteWidth);
      setHeight(selectedElement.siteHeight);
      setThickness(selectedElement.siteThickness);
      setArea(selectedElement.geometricArea);
      const rec = getRecommendedActivities(selectedElement.category);
      if (rec.length > 0 && !rec.includes(selectedActivity)) {
        setSelectedActivity(rec[0]);
      }
    }
  }, [selectedElementId]);

  // Construct synthetic element for math
  const effectiveElement: ConstructionElement = {
    id: selectedElement?.id || 'CUSTOM-CALC',
    name: selectedElement?.name || 'Custom Structural Element',
    category: selectedElement?.category || 'Wall',
    floorId: selectedElement?.floorId || project.floors[0]?.id || '',
    floorName: selectedElement?.floorName || project.floors[0]?.name || '',
    cadLayer: selectedElement?.cadLayer || 'MANUAL',
    geometricLength: length,
    geometricArea: area,
    perimeter: 2 * (length + width),
    siteWidth: width,
    siteHeight: height,
    siteThickness: thickness,
    openingDeductions: totalDeductions,
    remarks: remarks || selectedElement?.remarks || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const calcResult = calculateElementQuantity({
    element: effectiveElement,
    activity: selectedActivity,
    customLength: length,
    customWidth: width,
    customHeight: height,
    customThickness: thickness,
    customArea: area,
    customDeductions: totalDeductions,
  });

  const [recordedSuccess, setRecordedSuccess] = useState(false);
  const [expandedConcreteSection, setExpandedConcreteSection] = useState<string | null>(null);
  const [manualConcreteQuantities, setManualConcreteQuantities] = useState<Record<string, string>>({});

  const handlePushToDpr = () => {
    onAddToDpr(
      effectiveElement,
      calcResult.activity,
      calcResult.quantity,
      calcResult.unit,
      remarks || `${calcResult.activity} calculated via Quantity Engine`
    );
    setRecordedSuccess(true);
    setTimeout(() => setRecordedSuccess(false), 3000);
  };

  const addDeductionRow = () => {
    setDeductionsList((prev) => [
      ...prev,
      {
        id: `ded_${Date.now()}`,
        description: 'New Opening / Cutout',
        width: 1.2,
        height: 1.2,
        count: 1,
      },
    ]);
  };

  const removeDeductionRow = (id: string) => {
    setDeductionsList((prev) => prev.filter((d) => d.id !== id));
  };

  if (workArea === 'rcc') {
    const rccQuantityGroups = [
      { title: 'Concrete', description: 'Concrete quantity sections', icon: Calculator },
      { title: 'BBS', description: 'Bar bending schedule sections', icon: Layers },
    ];
    const rccElements = ['Footing', 'Plinth', 'Columns', 'Beams', 'Slab'];
    const rccCategories: Record<string, ElementCategory> = {
      Footing: 'Other',
      Plinth: 'Other',
      Columns: 'Column',
      Beams: 'Beam',
      Slab: 'Slab',
    };

    const handleSaveManualConcreteQuantity = (category: string) => {
      const quantity = Number(manualConcreteQuantities[category]);
      const floor = project.floors.find((item) => item.id === activeFloorId) || project.floors[0];
      if (!Number.isFinite(quantity) || quantity <= 0 || !floor) return;
      const timestamp = new Date().toISOString();
      const element: ConstructionElement = {
        id: `RCC-${category.toUpperCase()}-${Date.now()}`,
        name: `${category} Concrete`,
        category: rccCategories[category],
        floorId: floor.id,
        floorName: floor.name,
        cadLayer: 'MANUAL',
        geometricLength: 0,
        geometricArea: 0,
        perimeter: 0,
        siteWidth: 0,
        siteHeight: 0,
        siteThickness: 0,
        openingDeductions: 0,
        remarks: 'Manual RCC concrete quantity',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      onAddToDpr(element, 'Concrete', quantity, 'm³', element.remarks);
      setManualConcreteQuantities((current) => ({ ...current, [category]: '' }));
    };

    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-neutral-950 text-xs">
        <header className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-cyan-400" />
              <h2 className="text-base font-semibold text-neutral-100">RCC Quantity Calculator</h2>
            </div>
            <p className="mt-0.5 text-xs text-neutral-400">Concrete and bar bending schedule quantities</p>
          </div>
          {onNavigateToDpr && (
            <button
              type="button"
              onClick={onNavigateToDpr}
              className="flex items-center gap-1.5 rounded border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-700 hover:text-white"
            >
              <span>View DPR Worksheet</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {rccQuantityGroups.map(({ title, description, icon: Icon }) => (
              <section key={title} aria-labelledby={`rcc-${title.toLowerCase()}-heading`} className="border-t-2 border-cyan-500/60 bg-neutral-900/70">
                <header className="flex items-center gap-3 border-b border-neutral-800 px-4 py-4">
                  <Icon className="h-5 w-5 text-cyan-400" />
                  <div>
                    <h3 id={`rcc-${title.toLowerCase()}-heading`} className="text-sm font-semibold text-neutral-100">{title}</h3>
                    <p className="mt-0.5 text-[11px] text-neutral-500">{description}</p>
                  </div>
                </header>
                <div className="divide-y divide-neutral-800/80">
                  {rccElements.map((element, index) => (
                    <div key={element}>
                      <button
                        type="button"
                        aria-expanded={expandedConcreteSection === element}
                        onClick={() => setExpandedConcreteSection((current) => current === element ? null : element)}
                        className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-neutral-800/50"
                      >
                        <span className="w-6 font-mono text-[10px] text-neutral-600">{String(index + 1).padStart(2, '0')}</span>
                        <span className="flex-1 text-sm font-medium text-neutral-200">{element}</span>
                        <ChevronRight className={`h-4 w-4 text-neutral-500 transition-transform ${expandedConcreteSection === element ? 'rotate-90' : ''}`} />
                      </button>
                      {title === 'Concrete' && expandedConcreteSection === element && (
                        <div className="space-y-4 border-t border-neutral-800 bg-neutral-950/70 px-4 py-4">
                          <label className="block max-w-sm text-xs text-neutral-400">
                            Concrete quantity
                            <div className="mt-1 flex items-center gap-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={manualConcreteQuantities[element] || ''}
                                onChange={(event) => setManualConcreteQuantities((current) => ({ ...current, [element]: event.target.value }))}
                                placeholder="Enter quantity"
                                className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                              />
                              <span className="font-mono text-neutral-500">m³</span>
                              <button
                                type="button"
                                disabled={!manualConcreteQuantities[element] || Number(manualConcreteQuantities[element]) <= 0}
                                onClick={() => handleSaveManualConcreteQuantity(element)}
                                className="rounded bg-cyan-500/15 px-3 py-2 font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Add to DPR
                              </button>
                            </div>
                          </label>
                          <button
                            type="button"
                            onClick={() => onChooseConcreteFromDrawing?.(
                              element,
                              rccCategories[element],
                              element === 'Beams' ? 'wall' : 'area'
                            )}
                            className="flex items-center gap-2 rounded border border-neutral-700 px-3 py-2 font-medium text-neutral-200 transition-colors hover:border-cyan-500/50 hover:bg-neutral-800"
                          >
                            <Ruler className="h-4 w-4 text-cyan-400" />
                            Choose from drawing
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-hidden text-xs">
      {/* Header */}
      <div className="px-6 py-4 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base font-semibold text-neutral-100">Construction Quantity Calculator Engine</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Transparent, formula-driven civil engineering quantity estimation and opening deduction engine.
          </p>
        </div>

        {onNavigateToDpr && (
          <button
            onClick={onNavigateToDpr}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded transition-colors"
          >
            <span>View DPR Worksheet</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Grid */}
      <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Element Selection & Dimensional Inputs */}
        <div className="lg:col-span-7 space-y-6">
          {/* Target Element Picker */}
          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400">
                1. Target Construction Element
              </span>
              <span className="text-xs text-neutral-500">
                {allElements.length} registered CAD elements
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-neutral-400 text-xs mb-1">Pick Element:</label>
                <select
                  value={selectedElementId}
                  onChange={(e) => setSelectedElementId(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 text-xs font-mono focus:outline-hidden focus:border-cyan-500"
                >
                  {allElements.map(({ element, floorName }) => (
                    <option key={element.id} value={element.id}>
                      {element.id} - {element.category} ({floorName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-400 text-xs mb-1">Construction Activity:</label>
                <select
                  value={selectedActivity}
                  onChange={(e) => setSelectedActivity(e.target.value as ConstructionActivityType)}
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 text-xs focus:outline-hidden focus:border-cyan-500"
                >
                  {FINISHING_ACTIVITY_SEQUENCE.map((activity) => (
                    <option key={activity.value} value={activity.value}>{activity.label}</option>
                  ))}
                  <option disabled>──────────</option>
                  <option value="Internal Plaster">Internal Plaster (Legacy)</option>
                  <option value="Concrete">RCC Concrete (Columns/Beams)</option>
                  <option value="Slab Concrete">Slab RCC Concrete</option>
                  <option value="Shuttering">Shuttering / Formwork Contact Area</option>
                  <option value="Flooring">Flooring / Screed (Legacy)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Dimensional Inputs */}
          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-cyan-400" />
              <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400">
                2. Site Dimensions & Geometric Parameters
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-neutral-400 text-xs mb-1">Length / Span (L)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={length}
                    onChange={(e) => setLength(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                  <span className="text-neutral-500 text-xs">m</span>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 text-xs mb-1">Width / Breadth (W)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={width}
                    onChange={(e) => setWidth(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                  <span className="text-neutral-500 text-xs">m</span>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 text-xs mb-1">Height / Depth (H)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={height}
                    onChange={(e) => setHeight(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                  <span className="text-neutral-500 text-xs">m</span>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 text-xs mb-1">Slab Thickness (T)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={thickness}
                    onChange={(e) => setThickness(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                  <span className="text-neutral-500 text-xs">m</span>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 text-xs mb-1">Plan Area (A)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    value={area}
                    onChange={(e) => setArea(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                  <span className="text-neutral-500 text-xs">m²</span>
                </div>
              </div>
            </div>
          </div>

          {/* Opening Deductions Table */}
          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400">
                3. Opening Deductions (Doors, Windows, Louvers, Voids)
              </span>
              <button
                type="button"
                onClick={addDeductionRow}
                className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300 text-xs font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Opening</span>
              </button>
            </div>

            <div className="space-y-2">
              {deductionsList.map((ded) => {
                const subtotal = ded.width * ded.height * ded.count;
                return (
                  <div
                    key={ded.id}
                    className="flex items-center gap-2 bg-neutral-950 p-2.5 rounded border border-neutral-800"
                  >
                    <input
                      type="text"
                      value={ded.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDeductionsList((prev) =>
                          prev.map((d) => (d.id === ded.id ? { ...d, description: val } : d))
                        );
                      }}
                      className="flex-1 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200 text-xs"
                    />

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={ded.width}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          setDeductionsList((prev) =>
                            prev.map((d) => (d.id === ded.id ? { ...d, width: val } : d))
                          );
                        }}
                        className="w-16 px-1.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200 font-mono text-xs text-right"
                      />
                      <span className="text-neutral-500 text-[10px]">W(m)</span>
                    </div>

                    <span className="text-neutral-500">×</span>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={ded.height}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          setDeductionsList((prev) =>
                            prev.map((d) => (d.id === ded.id ? { ...d, height: val } : d))
                          );
                        }}
                        className="w-16 px-1.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200 font-mono text-xs text-right"
                      />
                      <span className="text-neutral-500 text-[10px]">H(m)</span>
                    </div>

                    <span className="text-neutral-500">×</span>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={ded.count}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10) || 1;
                          setDeductionsList((prev) =>
                            prev.map((d) => (d.id === ded.id ? { ...d, count: val } : d))
                          );
                        }}
                        className="w-12 px-1.5 py-1 bg-neutral-900 border border-neutral-800 rounded text-neutral-200 font-mono text-xs text-center"
                      />
                      <span className="text-neutral-500 text-[10px]">Qty</span>
                    </div>

                    <div className="w-20 text-right font-mono text-amber-400 font-medium">
                      = {subtotal.toFixed(2)} m²
                    </div>

                    <button
                      onClick={() => removeDeductionRow(ded.id)}
                      className="p-1 text-neutral-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}

              <div className="flex justify-end pt-1 pr-2 text-xs font-mono">
                <span className="text-neutral-400">Total Deductions:</span>
                <span className="font-bold text-amber-400 ml-2">{totalDeductions.toFixed(2)} m²</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Formula Breakdown & DPR Push Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4 shadow-xl">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400 block">
              4. Calculation Result & Mathematical Formula
            </span>

            {/* Big Output Banner */}
            <div className="p-4 bg-neutral-950 rounded-lg border border-cyan-500/30 space-y-1">
              <span className="text-neutral-400 text-xs">Calculated {calcResult.activity} Quantity:</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold font-mono text-cyan-400 tabular-nums">
                  {calcResult.quantity.toFixed(3)}
                </span>
                <span className="text-base font-semibold text-neutral-300 font-mono">{calcResult.unit}</span>
              </div>
            </div>

            {/* Step-by-Step Formula Breakdown */}
            <div className="p-3.5 bg-neutral-950/80 rounded border border-neutral-800 space-y-2 text-xs font-mono">
              <div className="text-neutral-500 text-[11px] uppercase tracking-wider font-sans font-semibold">
                Civil Engineering Formula
              </div>
              <div className="text-amber-300 font-semibold">{calcResult.formula}</div>
              <div className="text-neutral-300 bg-neutral-900 p-2 rounded border border-neutral-800">
                {calcResult.formulaDescription}
              </div>
            </div>

            {/* Dimensional Breakdown Table */}
            <div className="space-y-1.5 border-t border-neutral-800 pt-3">
              <span className="text-neutral-400 text-[11px] uppercase tracking-wider block font-semibold">
                Parameter Breakdown
              </span>
              <div className="space-y-1">
                {Object.entries(calcResult.breakdown).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs py-0.5">
                    <span className="text-neutral-400">{k}:</span>
                    <span className="font-mono text-neutral-200">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* DPR Remarks */}
            <div>
              <label className="block text-neutral-400 text-xs mb-1">DPR Worksheet Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Masonry completed up to lintel; mortar ratio 1:6 tested."
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 text-xs focus:outline-hidden focus:border-cyan-500"
              />
            </div>

            {/* Push Button */}
            <button
              onClick={handlePushToDpr}
              className="w-full py-2.5 px-4 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold rounded text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              <FileCheck className="w-4 h-4" />
              <span>Record to DPR Worksheet</span>
            </button>

            {recordedSuccess && (
              <div className="flex items-center justify-center gap-2 text-emerald-400 text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>Quantity successfully appended to Daily Progress Worksheet!</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
