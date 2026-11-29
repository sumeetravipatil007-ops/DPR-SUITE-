import React, { useState, useEffect } from 'react';
import { CadEntity, DrawingUnit } from '../../types/cad';
import { ConstructionElement, ElementCategory } from '../../types/project';
import { inferCadElementCategory } from '../../utils/cadClassification';
import { Layers, Ruler, Tag, X, Check, Trash2 } from 'lucide-react';

interface ElementClassificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  entity: CadEntity | null;
  floorId: string;
  floorName: string;
  drawingId?: string;
  drawingUnits: DrawingUnit;
  unitScaleFactor: number;
  existingElement?: ConstructionElement | null;
  onSaveElement: (element: ConstructionElement) => void;
  onDeleteElement?: (elementId: string) => void;
}

export const ElementClassificationModal: React.FC<ElementClassificationModalProps> = ({
  isOpen,
  onClose,
  entity,
  floorId,
  floorName,
  drawingId,
  drawingUnits,
  unitScaleFactor,
  existingElement,
  onSaveElement,
  onDeleteElement,
}) => {
  const [category, setCategory] = useState<ElementCategory>('Wall');
  const [elementId, setElementId] = useState('');
  const [name, setName] = useState('');
  const [geometricLength, setGeometricLength] = useState(0);
  const [geometricArea, setGeometricArea] = useState(0);
  const [perimeter, setPerimeter] = useState(0);
  const [siteWidth, setSiteWidth] = useState(0.23);
  const [siteHeight, setSiteHeight] = useState(3.0);
  const [siteThickness, setSiteThickness] = useState(0.15);
  const [openingDeductions, setOpeningDeductions] = useState(0);
  const [remarks, setRemarks] = useState('');

  // Guess default element category from entity or layer
  useEffect(() => {
    if (!isOpen) return;

    if (existingElement) {
      setCategory(existingElement.category);
      setElementId(existingElement.id);
      setName(existingElement.name);
      setGeometricLength(existingElement.geometricLength);
      setGeometricArea(existingElement.geometricArea);
      setPerimeter(existingElement.perimeter);
      setSiteWidth(existingElement.siteWidth);
      setSiteHeight(existingElement.siteHeight);
      setSiteThickness(existingElement.siteThickness);
      setOpeningDeductions(existingElement.openingDeductions);
      setRemarks(existingElement.remarks);
      return;
    }

    if (entity) {
      const detectedCat: ElementCategory = inferCadElementCategory(entity.layer) || 'Other';
      const idPrefixes: Record<ElementCategory, string> = {
        Wall: 'WAL',
        Column: 'COL',
        Beam: 'BM',
        Slab: 'SLB',
        Door: 'DOR',
        Window: 'WIN',
        Opening: 'OPN',
        Other: 'ELM',
      };
      const idPrefix = idPrefixes[detectedCat];

      setCategory(detectedCat);

      // Convert CAD units to meters
      const rawLen = entity.length || 0;
      const rawArea = entity.area || 0;
      const rawPerim = entity.perimeter || 0;

      const convertedLen = Number((rawLen * unitScaleFactor).toFixed(3));
      const convertedArea = Number((rawArea * unitScaleFactor * unitScaleFactor).toFixed(3));
      const convertedPerim = Number((rawPerim * unitScaleFactor).toFixed(3));

      setGeometricLength(convertedLen);
      setGeometricArea(convertedArea);
      setPerimeter(convertedPerim);

      const randomSuffix = Math.floor(10 + Math.random() * 90);
      setElementId(`${idPrefix}-${randomSuffix}`);
      setName(`${detectedCat} on ${entity.layer || 'CAD Layer'}`);

      // Set sensible construction defaults
      if (detectedCat === 'Wall') {
        setSiteWidth(0.23);
        setSiteHeight(3.0);
        setSiteThickness(0.23);
      } else if (detectedCat === 'Column') {
        setSiteWidth(convertedLen > 0 && convertedLen < 2 ? convertedLen : 0.4);
        setSiteHeight(3.0);
        setSiteThickness(0.4);
      } else if (detectedCat === 'Beam') {
        setSiteWidth(0.25);
        setSiteHeight(0.45); // depth
        setSiteThickness(0.25);
      } else if (detectedCat === 'Slab') {
        setSiteWidth(0);
        setSiteHeight(0);
        setSiteThickness(0.15);
      }
      setOpeningDeductions(0);
      setRemarks(`Extracted from CAD entity ${entity.id} (${entity.type})`);
    }
  }, [isOpen, entity, existingElement, unitScaleFactor]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!elementId.trim()) return;

    const newElement: ConstructionElement = {
      id: elementId.trim(),
      name: name.trim() || `${category} ${elementId}`,
      category,
      floorId,
      floorName,
      cadEntityId: entity?.id || existingElement?.cadEntityId,
      cadLayer: entity?.layer || existingElement?.cadLayer || 'MANUAL',
      drawingId,
      geometricLength: Number(geometricLength) || 0,
      geometricArea: Number(geometricArea) || 0,
      perimeter: Number(perimeter) || 0,
      siteWidth: Number(siteWidth) || 0,
      siteHeight: Number(siteHeight) || 0,
      siteThickness: Number(siteThickness) || 0,
      openingDeductions: Number(openingDeductions) || 0,
      remarks: remarks.trim(),
      createdAt: existingElement?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    onSaveElement(newElement);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="relative w-full max-w-xl bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/10 text-cyan-400 rounded-md">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-100">
                {existingElement ? 'Edit Construction Element' : 'Classify CAD Construction Element'}
              </h3>
              <p className="text-xs text-neutral-400">
                Floor: <span className="text-neutral-200">{floorName}</span>
                {entity && (
                  <>
                    <span className="mx-1.5 text-neutral-600">·</span>
                    Layer: <span className="text-cyan-400 font-mono">{entity.layer}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-100 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 text-sm">
          {/* Classification Categories */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
              Element Classification
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['Wall', 'Column', 'Beam', 'Slab', 'Door', 'Window', 'Opening', 'Other'] as ElementCategory[]).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      if (!existingElement) {
                        const prefixes: Record<ElementCategory, string> = {
                          Wall: 'WAL',
                          Column: 'COL',
                          Beam: 'BM',
                          Slab: 'SLB',
                          Door: 'DOR',
                          Window: 'WIN',
                          Opening: 'OPN',
                          Other: 'ELM',
                        };
                        setElementId(`${prefixes[cat]}-${Math.floor(10 + Math.random() * 90)}`);
                      }
                    }}
                    className={`py-2 px-3 text-xs font-medium rounded-md border text-center transition-colors ${
                      category === cat
                        ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:border-neutral-700'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>

          {/* IDs & Name */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Element ID <span className="text-amber-400">*</span>
              </label>
              <input
                type="text"
                required
                value={elementId}
                onChange={(e) => setElementId(e.target.value)}
                placeholder="e.g. WAL-EXT-01"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-md text-neutral-100 font-mono text-xs focus:outline-hidden focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Element Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. North Outer Wall"
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-md text-neutral-100 text-xs focus:outline-hidden focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Extracted Geometric Measurements */}
          <div className="p-3.5 bg-neutral-950/70 border border-neutral-800 rounded-md space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-300">
              <Ruler className="w-4 h-4 text-cyan-400" />
              <span>Extracted CAD Geometry (Units: {drawingUnits} converted to meters)</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Geometric Length</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.001"
                    value={geometricLength}
                    onChange={(e) => setGeometricLength(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m</span>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Geometric Area</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.001"
                    value={geometricArea}
                    onChange={(e) => setGeometricArea(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m²</span>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Perimeter</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.001"
                    value={perimeter}
                    onChange={(e) => setPerimeter(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m</span>
                </div>
              </div>
            </div>
          </div>

          {/* Site Measurements (Engineer inputs) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Site Measurements & Parameters (In Meters)
            </label>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Width / Breadth</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    value={siteWidth}
                    onChange={(e) => setSiteWidth(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m</span>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Height / Depth</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    value={siteHeight}
                    onChange={(e) => setSiteHeight(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m</span>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Thickness</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    value={siteThickness}
                    onChange={(e) => setSiteThickness(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m</span>
                </div>
              </div>

              <div>
                <span className="text-[11px] text-neutral-400 block mb-1">Deductions</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    value={openingDeductions}
                    onChange={(e) => setOpeningDeductions(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono text-xs"
                  />
                  <span className="text-xs text-neutral-400">m²</span>
                </div>
              </div>
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1">Engineering Remarks / Specs</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Grade M25 concrete, 230mm brick masonry in 1:6 cement mortar"
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-md text-neutral-100 text-xs focus:outline-hidden focus:border-cyan-500"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-neutral-800">
            {existingElement && onDeleteElement ? (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete ${existingElement.id} (${existingElement.name})?`)) {
                    onDeleteElement(existingElement.id);
                    onClose();
                  }
                }}
                className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-300 border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 rounded-md transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-neutral-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-cyan-400 hover:bg-cyan-300 rounded-md transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>{existingElement ? 'Update Element' : 'Save Construction Element'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
