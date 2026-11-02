import React, { useState } from 'react';
import { CadDrawingData } from '../../types/cad';
import { ConstructionElement, Floor } from '../../types/project';
import { analyzeDrawingTakeoff, DrawingTakeoffAnalysis } from '../../utils/cadTakeoffScanner';
import {
  Brain,
  Check,
  FileCheck2,
  HardHat,
  Layers,
  Ruler,
  Square,
  TrendingUp,
  X,
  Sparkles,
} from 'lucide-react';

interface SmartScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  drawing: CadDrawingData | null;
  activeFloor: Floor;
  onImportElements: (elements: ConstructionElement[]) => void;
}

export const SmartScanModal: React.FC<SmartScanModalProps> = ({
  isOpen,
  onClose,
  drawing,
  activeFloor,
  onImportElements,
}) => {
  if (!isOpen || !drawing) return null;

  const analysis: DrawingTakeoffAnalysis = analyzeDrawingTakeoff(
    drawing,
    activeFloor.id,
    activeFloor.name,
    activeFloor.height || 3.2
  );

  const [selectedCategories, setSelectedCategories] = useState<Record<string, boolean>>({
    Wall: true,
    Column: true,
    Beam: true,
    Slab: true,
    Opening: true,
  });

  const filteredElementsToImport = analysis.detectedElements.filter(
    (el) => selectedCategories[el.category] ?? true
  );

  const handleImport = () => {
    onImportElements(filteredElementsToImport);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="relative w-full max-w-3xl bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-xs">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 text-amber-400 rounded-md">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-100 flex items-center gap-2">
                <span>CAD Automated Takeoff & Intelligence Scanner</span>
                <span className="text-[11px] font-mono px-2 py-0.5 bg-amber-950/80 border border-amber-800/80 text-amber-400 rounded">
                  AI Heuristics Active
                </span>
              </h3>
              <p className="text-xs text-neutral-400">
                Drawing: <span className="text-neutral-200 font-mono">{drawing.fileName}</span>
                <span className="mx-2 text-neutral-600">·</span>
                Floor: <span className="text-cyan-400">{activeFloor.name}</span>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Total Entities</span>
              <span className="text-lg font-bold font-mono text-neutral-100 tabular-nums">
                {analysis.totalEntities}
              </span>
            </div>
            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Layers Inspected</span>
              <span className="text-lg font-bold font-mono text-cyan-400 tabular-nums">
                {analysis.layersAnalyzed}
              </span>
            </div>
            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Wall Linear Run</span>
              <span className="text-lg font-bold font-mono text-amber-400 tabular-nums">
                {analysis.wallSummary.totalLength.toFixed(1)} m
              </span>
            </div>
            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Identified Elements</span>
              <span className="text-lg font-bold font-mono text-emerald-400 tabular-nums">
                {analysis.detectedElements.length}
              </span>
            </div>
          </div>

          {/* Breakdown by Civil Category */}
          <div className="space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 block">
              Auto-Detected Civil & Structural Categories
            </span>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Walls */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedCategories['Wall']}
                    onChange={(e) => setSelectedCategories((prev) => ({ ...prev, Wall: e.target.checked }))}
                    className="accent-cyan-400 rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-semibold text-neutral-200 block text-xs">Masonry Walls</span>
                    <span className="text-neutral-500 text-[11px]">
                      {analysis.wallSummary.count} segments · {analysis.wallSummary.totalLength} m linear
                    </span>
                  </div>
                </div>
                <span className="font-mono text-amber-400 font-bold text-xs">
                  ~{(analysis.wallSummary.totalLength * (activeFloor.height || 3.2) * 0.23).toFixed(1)} m³
                </span>
              </div>

              {/* Columns */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedCategories['Column']}
                    onChange={(e) => setSelectedCategories((prev) => ({ ...prev, Column: e.target.checked }))}
                    className="accent-cyan-400 rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-semibold text-neutral-200 block text-xs">RCC Columns</span>
                    <span className="text-neutral-500 text-[11px]">
                      {analysis.columnSummary.count} structural columns detected
                    </span>
                  </div>
                </div>
                <span className="font-mono text-cyan-400 font-bold text-xs">
                  {analysis.columnSummary.count} Nos
                </span>
              </div>

              {/* Beams */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedCategories['Beam']}
                    onChange={(e) => setSelectedCategories((prev) => ({ ...prev, Beam: e.target.checked }))}
                    className="accent-cyan-400 rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-semibold text-neutral-200 block text-xs">RCC Beams / Girders</span>
                    <span className="text-neutral-500 text-[11px]">
                      {analysis.beamSummary.count} spans · {analysis.beamSummary.totalLength} m
                    </span>
                  </div>
                </div>
                <span className="font-mono text-indigo-400 font-bold text-xs">
                  {analysis.beamSummary.count} Spans
                </span>
              </div>

              {/* Slabs */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedCategories['Slab']}
                    onChange={(e) => setSelectedCategories((prev) => ({ ...prev, Slab: e.target.checked }))}
                    className="accent-cyan-400 rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-semibold text-neutral-200 block text-xs">Floor Slabs / Panels</span>
                    <span className="text-neutral-500 text-[11px]">
                      {analysis.slabSummary.count} panels · {analysis.slabSummary.totalArea} m²
                    </span>
                  </div>
                </div>
                <span className="font-mono text-emerald-400 font-bold text-xs">
                  {analysis.slabSummary.totalArea} m²
                </span>
              </div>

              {/* Openings */}
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md flex items-center justify-between md:col-span-2">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedCategories['Opening']}
                    onChange={(e) =>
                      setSelectedCategories((prev) => ({
                        ...prev,
                        Opening: e.target.checked,
                        Door: e.target.checked,
                        Window: e.target.checked,
                      }))
                    }
                    className="accent-cyan-400 rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-semibold text-neutral-200 block text-xs">Doors & Window Deductions</span>
                    <span className="text-neutral-500 text-[11px]">
                      {analysis.openingSummary.count} openings identified · ~{analysis.openingSummary.totalArea} m² gross deductions
                    </span>
                  </div>
                </div>
                <span className="font-mono text-pink-400 font-bold text-xs">
                  {analysis.openingSummary.count} Deductions
                </span>
              </div>
            </div>
          </div>

          {/* Preview of elements to be registered */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 block">
              Elements Preview ({filteredElementsToImport.length} Selected)
            </span>
            <div className="max-h-48 overflow-y-auto border border-neutral-800 rounded bg-neutral-950 divide-y divide-neutral-900 font-mono text-[11px]">
              {filteredElementsToImport.map((el) => (
                <div key={el.id} className="p-2 flex items-center justify-between hover:bg-neutral-900/50">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-cyan-400">{el.id}</span>
                    <span className="text-neutral-500">·</span>
                    <span className="text-neutral-200 font-sans">{el.name}</span>
                  </div>
                  <div className="text-neutral-400">
                    {el.geometricLength > 0 && <span>L: {el.geometricLength}m </span>}
                    {el.geometricArea > 0 && <span>A: {el.geometricArea}m² </span>}
                    <span className="text-neutral-600 font-sans">({el.category})</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-neutral-800 bg-neutral-950">
          <span className="text-neutral-400 text-xs">
            Ready to import <strong className="text-cyan-400">{filteredElementsToImport.length}</strong> classified elements to {activeFloor.name}.
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 text-neutral-400 hover:text-neutral-200 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleImport}
              className="flex items-center gap-1.5 px-4 py-2 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold rounded transition-colors shadow-sm"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Import & Save Elements to Floor</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
