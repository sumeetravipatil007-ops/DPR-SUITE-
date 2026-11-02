import React, { useEffect, useMemo, useState } from 'react';
import { CadTakeoffDraft, ConstructionActivityType, FINISHING_ACTIVITY_SEQUENCE } from '../../types/project';
import { calculateElementQuantity } from '../../utils/quantityCalculator';
import { Check, Ruler, X } from 'lucide-react';

interface CadTakeoffModalProps {
  draft: CadTakeoffDraft | null;
  floorId: string;
  floorName: string;
  drawingId?: string;
  onClose: () => void;
  onSave: (input: {
    draft: CadTakeoffDraft;
    activity: ConstructionActivityType;
    depth: number;
    thickness: number;
    remarks: string;
    quantity: number;
    unit: 'm' | 'm²' | 'm³';
  }) => void;
}

export const CadTakeoffModal: React.FC<CadTakeoffModalProps> = ({
  draft,
  floorId,
  floorName,
  drawingId,
  onClose,
  onSave,
}) => {
  const [depth, setDepth] = useState(3);
  const [thickness, setThickness] = useState(0.23);
  const [remarks, setRemarks] = useState('');
  const activity = draft?.activity || 'Brickwork';

  useEffect(() => {
    if (!draft) return;
    setDepth(3);
    setThickness(draft.estimatedThickness > 0 ? draft.estimatedThickness : 0.23);
    setRemarks('');
  }, [draft]);

  const calculation = useMemo(() => {
    if (!draft) return null;
    const element = {
      id: 'CAD-TAKEOFF',
      name: 'CAD Takeoff',
      category: draft.mode === 'wall' ? 'Wall' as const : 'Slab' as const,
      floorId,
      floorName,
      cadLayer: draft.cadLayer,
      drawingId,
      geometricLength: draft.length,
      geometricArea: draft.area,
      perimeter: draft.perimeter,
      siteWidth: thickness,
      siteHeight: depth,
      siteThickness: thickness,
      openingDeductions: 0,
      remarks,
      createdAt: '',
      updatedAt: '',
    };
    return calculateElementQuantity({
      element,
      activity,
      customLength: draft.length,
      customWidth: thickness,
      customHeight: depth,
      customArea: draft.area,
      customThickness: thickness,
      customDeductions: 0,
    });
  }, [activity, depth, drawingId, draft, floorId, floorName, remarks, thickness]);

  if (!draft || !calculation) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onSave({ draft, activity, depth, thickness, remarks, quantity: calculation.quantity, unit: calculation.unit });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <form onSubmit={submit} className="w-full max-w-lg overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-950 px-5 py-4">
          <div className="flex items-center gap-3">
            <Ruler className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-semibold text-neutral-100">CAD Finishing Takeoff</h2>
              <p className="text-xs text-neutral-400">{floorName} · {draft.mode === 'wall' ? 'Two-point wall' : 'Closed area'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} title="Close takeoff" className="p-1 text-neutral-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-3 gap-3 rounded-md border border-neutral-800 bg-neutral-950 p-3 text-xs">
            <div><span className="block text-neutral-500">Length</span><strong className="font-mono text-neutral-100">{draft.length.toFixed(3)} m</strong></div>
            <div><span className="block text-neutral-500">Area</span><strong className="font-mono text-neutral-100">{draft.area.toFixed(3)} m²</strong></div>
            <div><span className="block text-neutral-500">Perimeter</span><strong className="font-mono text-neutral-100">{draft.perimeter.toFixed(3)} m</strong></div>
          </div>

          <div className="rounded border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-neutral-300">
            Construction activity: <strong className="ml-1 text-cyan-200">{FINISHING_ACTIVITY_SEQUENCE.find((item) => item.value === activity)?.label || activity}</strong>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {(draft.mode === 'wall' || activity === 'Skirting') && (
              <label className="text-xs text-neutral-400">{activity === 'Skirting' ? 'Skirting height (m)' : 'Wall height / depth (m)'}
                <input type="number" min="0" step="0.01" value={depth} onChange={(event) => setDepth(Number(event.target.value) || 0)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
              </label>
            )}
            {draft.mode === 'wall' && activity === 'Brickwork' && (
              <label className="text-xs text-neutral-400">Wall thickness (m)
                <input type="number" min="0" step="0.01" value={thickness} onChange={(event) => setThickness(Number(event.target.value) || 0)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
                <span className="mt-1 block text-[10px] text-neutral-500">{draft.estimatedThickness > 0 ? `Parallel-line estimate ${draft.estimatedThickness.toFixed(3)} m; verify or override.` : 'No parallel wall edges found; default is 0.23 m.'}</span>
              </label>
            )}
          </div>

          <label className="block text-xs text-neutral-400">Remarks
            <input value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional site note" className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" />
          </label>

          <div className="flex items-center justify-between border-t border-neutral-800 pt-3">
            <span className="text-xs text-neutral-400">Calculated quantity <strong className="ml-2 font-mono text-cyan-300">{calculation.quantity.toFixed(3)} {calculation.unit}</strong></span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800">Cancel</button>
              <button type="submit" className="flex items-center gap-1.5 rounded bg-cyan-400 px-3 py-2 text-xs font-semibold text-neutral-950 hover:bg-cyan-300"><Check className="h-3.5 w-3.5" />Save to DPR</button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};