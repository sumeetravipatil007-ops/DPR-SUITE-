import React, { useEffect, useMemo, useState } from 'react';
import { BlockworkProgress, CadTakeoffDraft, ConstructionActivityType, DPRRecord, FINISHING_ACTIVITY_SEQUENCE } from '../../types/project';
import { calculateElementQuantity } from '../../utils/quantityCalculator';
import { getBlockworkTotals, getBlockworkStageColor } from '../../utils/blockworkProgress';
import { Check, Ruler, X } from 'lucide-react';

const rememberedWallHeightKey = 'dpr_cad_remembered_wall_finish_height';
const rememberedSkirtingHeightKey = 'dpr_cad_remembered_skirting_height';
const subcontractorOptions = ['Patils', 'Panchals', 'Gowdas', 'Madli'];
const rememberedWallHeightActivities: ConstructionActivityType[] = [
  'Internal Wall Plaster',
  'Internal Plaster',
  'Wall Care Putty',
  'Painting',
  'External Plaster',
];

interface CadTakeoffModalProps {
  draft: CadTakeoffDraft | null;
  floorId: string;
  floorName: string;
  drawingId?: string;
  blockworkHistory?: DPRRecord[];
  onClose: () => void;
  onSave: (input: {
    draft: CadTakeoffDraft;
    activity: ConstructionActivityType;
    depth: number;
    thickness: number;
    subcontractorName: string;
    remarks: string;
    quantity: number;
    unit: 'm' | 'm²' | 'm³';
    workDate: string;
    blockworkEntries?: BlockworkProgress[];
  }) => void;
}

const getLocalDate = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

export const CadTakeoffModal: React.FC<CadTakeoffModalProps> = ({
  draft,
  floorId,
  floorName,
  drawingId,
  blockworkHistory = [],
  onClose,
  onSave,
}) => {
  const [depth, setDepth] = useState(3);
  const [thickness, setThickness] = useState(0.23);
  const [subcontractorName, setSubcontractorName] = useState('');
  const [remarks, setRemarks] = useState('');
  const [workDate, setWorkDate] = useState(getLocalDate);
  const [blockworkStyle, setBlockworkStyle] = useState<'full' | 'staged'>('full');
  const [blockworkTotalHeight, setBlockworkTotalHeight] = useState(2.8);
  const [lowerHeightReached, setLowerHeightReached] = useState(1.2);
  const [upperHeightToday, setUpperHeightToday] = useState(0);
  const [hasSillBandWall, setHasSillBandWall] = useState(false);
  const [installSillBandToday, setInstallSillBandToday] = useState(false);
  const [sillBandThickness, setSillBandThickness] = useState(0.1);
  const activity = draft?.activity || 'Brickwork';
  const isBlockworkTakeoff = draft?.mode === 'wall' && activity === 'Brickwork';
  const blockworkTotals = getBlockworkTotals(blockworkHistory);
  const lowerHeightDelta = Math.max(0, lowerHeightReached - blockworkTotals.lowerHeight);
  const effectiveLowerHeight = blockworkTotals.lowerWallHeight || lowerHeightReached;
  const effectiveSillBandThickness = (blockworkTotals.hasSillBand || hasSillBandWall)
    ? (blockworkTotals.sillBandThickness || sillBandThickness)
    : installSillBandToday ? sillBandThickness : 0;
  const upperHeightTarget = Math.max(0, blockworkTotalHeight - effectiveLowerHeight - effectiveSillBandThickness);
  const upperHeightRemaining = Math.max(0, upperHeightTarget - blockworkTotals.upperHeight);

  useEffect(() => {
    if (!draft) return;
    let nextDepth = 3;
    if (draft.activity === 'Skirting') {
      try {
        const savedHeight = localStorage.getItem(rememberedSkirtingHeightKey);
        nextDepth = savedHeight === null ? 0.1 : Number(savedHeight);
      } catch {
        nextDepth = 0.1;
      }
    } else if (rememberedWallHeightActivities.includes(draft.activity)) {
      try {
        const savedHeight = localStorage.getItem(rememberedWallHeightKey);
        if (savedHeight !== null && Number.isFinite(Number(savedHeight)) && Number(savedHeight) >= 0) {
          nextDepth = Number(savedHeight);
        }
      } catch {
        // Keep the default height when browser storage is unavailable.
      }
    }
    setDepth(nextDepth);
    setThickness(draft.estimatedThickness > 0 ? draft.estimatedThickness : 0.23);
    setSubcontractorName('');
    setRemarks('');
    setWorkDate(getLocalDate());
    if (draft.mode === 'wall' && draft.activity === 'Brickwork') {
      const totals = getBlockworkTotals(blockworkHistory);
      const initialTotal = totals.totalWallHeight > 0 ? totals.totalWallHeight : nextDepth || 2.8;
      setBlockworkTotalHeight(initialTotal);
      setLowerHeightReached(totals.lowerHeight > 0 ? totals.lowerHeight : Math.min(1.2, initialTotal));
      setUpperHeightToday(0);
      setHasSillBandWall(totals.hasSillBand);
      setInstallSillBandToday(false);
      setSillBandThickness(totals.sillBandThickness || 0.1);
      // If there is already staged history for this wall, default to staged progress; otherwise standard full wall
      setBlockworkStyle(blockworkHistory.length > 0 ? 'staged' : 'full');
    }
  }, [blockworkHistory, draft]);

  const handleDepthChange = (value: string) => {
    const nextDepth = Number(value) || 0;
    setDepth(nextDepth);
    const heightKey = activity === 'Skirting'
      ? rememberedSkirtingHeightKey
      : rememberedWallHeightActivities.includes(activity) ? rememberedWallHeightKey : null;
    if (!heightKey) return;
    try {
      localStorage.setItem(heightKey, String(nextDepth));
    } catch {
      // The current takeoff still uses the edited value if storage is unavailable.
    }
  };

  const calculation = useMemo(() => {
    if (!draft) return null;
    const effectiveHeight = isBlockworkTakeoff && blockworkStyle === 'staged'
      ? (blockworkTotals.hasSillBand ? upperHeightToday : lowerHeightDelta)
      : depth;
    const element = {
      id: 'CAD-TAKEOFF',
      name: 'CAD Takeoff',
      category: draft.rccCategory || (draft.mode === 'wall' ? 'Wall' as const : 'Slab' as const),
      floorId,
      floorName,
      cadLayer: draft.cadLayer,
      drawingId,
      geometricLength: draft.length,
      geometricArea: draft.area,
      perimeter: draft.perimeter,
      siteWidth: thickness,
      siteHeight: effectiveHeight,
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
      customHeight: effectiveHeight,
      customArea: draft.area,
      customThickness: thickness,
      customDeductions: 0,
    });
  }, [activity, depth, drawingId, draft, floorId, floorName, remarks, thickness, isBlockworkTakeoff, blockworkStyle, blockworkTotals.hasSillBand, upperHeightToday, lowerHeightDelta]);

  if (!draft || !calculation) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isBlockworkTakeoff && blockworkStyle === 'staged') {
      const common = {
        totalWallHeight: blockworkTotalHeight,
        lowerWallHeight: effectiveLowerHeight,
        sillBandThickness: effectiveSillBandThickness || sillBandThickness,
      };
      const entries: BlockworkProgress[] = [];
      if (!blockworkTotals.hasSillBand && lowerHeightDelta > 0) {
        entries.push({ ...common, stage: 'lower', height: lowerHeightDelta });
      }
      if (!blockworkTotals.hasSillBand && installSillBandToday) {
        entries.push({ ...common, stage: 'sill_band', height: sillBandThickness, sillBandThickness });
      }
      if (blockworkTotals.hasSillBand && upperHeightToday > 0) {
        entries.push({ ...common, stage: 'upper', height: upperHeightToday });
      }
      if (!entries.length) return;
      onSave({ draft, activity, depth, thickness, subcontractorName, remarks, quantity: calculation.quantity, unit: 'm³', workDate, blockworkEntries: entries });
      return;
    }
    // Full wall direct takeoff
    onSave({ draft, activity, depth, thickness, subcontractorName, remarks, quantity: calculation.quantity, unit: calculation.unit, workDate });
  };

  const isStaged = isBlockworkTakeoff && blockworkStyle === 'staged';
  const canSaveBlockworkStaged = isStaged && blockworkTotalHeight > 0 && (
    blockworkTotals.hasSillBand
      ? upperHeightToday > 0 && upperHeightToday <= (upperHeightRemaining + 0.001)
      : (lowerHeightDelta > 0 || installSillBandToday) && lowerHeightReached > 0 && lowerHeightReached <= blockworkTotalHeight
  );
  const canSave = Boolean(subcontractorName) && (isBlockworkTakeoff
    ? (blockworkStyle === 'full' ? depth > 0 && thickness > 0 : canSaveBlockworkStaged)
    : true);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <form onSubmit={submit} className="w-full max-w-lg overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-950 px-5 py-4">
          <div className="flex items-center gap-3">
            <Ruler className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-semibold text-neutral-100">{isBlockworkTakeoff ? 'Block Work · Wall Progress' : draft.rccCategory ? `RCC Concrete Takeoff · ${draft.rccLabel || draft.rccCategory}` : 'CAD Finishing Takeoff'}</h2>
              <p className="text-xs text-neutral-400">{floorName} · {draft.isContinuousPath ? 'Multi-point wall path' : draft.mode === 'wall' ? 'Two-point wall' : 'Closed area'}</p>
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

          {isBlockworkTakeoff ? (
            <div className="space-y-3 rounded border border-neutral-800 bg-neutral-950 p-3">
              <label className="block text-xs text-neutral-400">Date work was completed
                <input
                  type="date"
                  value={workDate}
                  onChange={(event) => setWorkDate(event.target.value)}
                  className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
                />
              </label>
              <div className="flex items-center justify-between pb-1 border-b border-neutral-800">
                <span className="text-xs font-semibold text-neutral-200">Block Work Masonry Mode</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setBlockworkStyle('full')}
                    className={`px-2.5 py-1 text-xs rounded transition-colors ${blockworkStyle === 'full' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/40' : 'text-neutral-400 hover:text-neutral-200'}`}
                  >
                    Full Wall
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockworkStyle('staged')}
                    className={`px-2.5 py-1 text-xs rounded transition-colors ${blockworkStyle === 'staged' ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40' : 'text-neutral-400 hover:text-neutral-200'}`}
                  >
                    Staged Progress
                  </button>
                </div>
              </div>

              {blockworkStyle === 'full' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs text-neutral-400">Wall height (m)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={depth}
                        onChange={(e) => handleDepthChange(e.target.value)}
                        className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                      />
                    </label>
                    <label className="text-xs text-neutral-400">Wall thickness (m)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={thickness}
                        onChange={(e) => setThickness(Number(e.target.value) || 0)}
                        className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                      />
                      <span className="mt-1 block text-[10px] text-neutral-500">{draft.estimatedThickness > 0 ? `Detected from CAD: ${draft.estimatedThickness.toFixed(3)} m` : 'Default: 0.23 m'}</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block text-xs text-neutral-400">Total wall height to beam bottom (m)
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={blockworkTotalHeight || ''}
                      onChange={(event) => setBlockworkTotalHeight(Number(event.target.value) || 0)}
                      disabled={blockworkHistory.length > 0}
                      className="no-number-spinner mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100 disabled:text-neutral-400"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-2 text-[10px]">
                    {[
                      { stage: 'lower' as const, label: `Lower ${blockworkTotals.lowerHeight.toFixed(2)} m`, color: getBlockworkStageColor('lower') },
                      { stage: 'sill_band' as const, label: blockworkTotals.hasSillBand ? `Band ${blockworkTotals.sillBandThickness.toFixed(2)} m` : 'Band pending', color: getBlockworkStageColor('sill_band') },
                      { stage: 'upper' as const, label: `Upper ${blockworkTotals.upperHeight.toFixed(2)} m`, color: getBlockworkStageColor('upper') },
                    ].map((item) => (
                      <div key={item.stage} className="rounded border border-neutral-800 px-2 py-1.5 text-center" style={{ color: item.color }}>
                        {item.label}
                      </div>
                    ))}
                  </div>
                  {blockworkHistory.length > 0 && (
                    <div className="space-y-1 border-t border-neutral-800 pt-2">
                      <div className="text-[10px] font-semibold uppercase text-neutral-500">Previous DPR entries</div>
                      {blockworkHistory.map((record) => (
                        <div key={record.id} className="flex justify-between gap-2 text-[10px] text-neutral-400">
                          <span style={{ color: getBlockworkStageColor(record.blockworkProgress!.stage) }}>
                            {record.blockworkProgress!.stage === 'lower' ? 'Lower blockwork' : record.blockworkProgress!.stage === 'sill_band' ? 'Sill band' : 'Upper blockwork'}
                          </span>
                          <span>{record.date} · {record.blockworkProgress!.height.toFixed(2)} m</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!blockworkTotals.hasSillBand ? (
                    <>
                      <label className="block text-xs text-neutral-400">Lower blockwork height reached (m)
                        <input
                          type="number"
                          min="0.01"
                          max={blockworkTotalHeight}
                          step="0.01"
                          value={lowerHeightReached}
                          onChange={(event) => setLowerHeightReached(Number(event.target.value) || 0)}
                          className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                        />
                        <span className="mt-1 block text-[10px] text-neutral-500">Additional DPR today: {lowerHeightDelta.toFixed(2)} m</span>
                      </label>
                      <div>
                        <div className="mb-1.5 text-xs text-neutral-400">Was a sill band installed on this wall?</div>
                        <div className="flex gap-2">
                          {[false, true].map((installed) => (
                            <button
                              key={String(installed)}
                              type="button"
                              aria-pressed={installSillBandToday === installed}
                              onClick={() => {
                                setInstallSillBandToday(installed);
                                setHasSillBandWall(installed);
                              }}
                              className={`flex-1 rounded border px-3 py-2 text-xs ${installSillBandToday === installed ? 'border-sky-500/50 bg-sky-500/10 text-sky-200' : 'border-neutral-700 text-neutral-400 hover:bg-neutral-800'}`}
                            >
                              {installed ? 'Yes, installed today' : 'No / Not installed'}
                            </button>
                          ))}
                        </div>
                      </div>
                      {installSillBandToday && (
                        <label className="block text-xs text-neutral-400">Sill band thickness (m)
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={sillBandThickness}
                            onChange={(event) => setSillBandThickness(Number(event.target.value) || 0)}
                            className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                          />
                          <span className="mt-1 block text-[10px] text-neutral-500">Default 0.10 m (width uses wall thickness: {thickness.toFixed(2)} m).</span>
                        </label>
                      )}
                    </>
                  ) : (
                    <label className="block text-xs text-neutral-400">Upper blockwork built today (m)
                      <input
                        type="number"
                        min="0.01"
                        max={upperHeightRemaining}
                        step="0.01"
                        value={upperHeightToday || ''}
                        onChange={(event) => setUpperHeightToday(Number(event.target.value) || 0)}
                        className="mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-neutral-100"
                      />
                      <span className="mt-1 block text-[10px] text-neutral-500">Upper section: {upperHeightTarget.toFixed(2)} m total · {upperHeightRemaining.toFixed(2)} m remaining.</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-neutral-300">
              Construction activity: <strong className="ml-1 text-cyan-200">{FINISHING_ACTIVITY_SEQUENCE.find((item) => item.value === activity)?.label || activity}</strong>
            </div>
          )}

          {!isBlockworkTakeoff && <div className="grid grid-cols-2 gap-3">
            {(draft.mode === 'wall' || activity === 'Skirting' || draft.rccCategory) && (
              <label className="text-xs text-neutral-400">{activity === 'Skirting' ? 'Skirting height (m)' : draft.rccCategory && draft.mode === 'area' ? 'Concrete depth (m)' : draft.rccCategory === 'Beam' ? 'Beam depth (m)' : 'Wall height / depth (m)'}
                <input type="number" min="0" step="0.01" value={depth} onChange={(event) => handleDepthChange(event.target.value)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
              </label>
            )}
            {(draft.mode === 'wall' && activity === 'Brickwork' || draft.rccCategory === 'Beam') && (
              <label className="text-xs text-neutral-400">{draft.rccCategory === 'Beam' ? 'Beam width (m)' : 'Wall thickness (m)'}
                <input type="number" min="0" step="0.01" value={thickness} onChange={(event) => setThickness(Number(event.target.value) || 0)} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
                <span className="mt-1 block text-[10px] text-neutral-500">{draft.estimatedThickness > 0 ? `Parallel-line estimate ${draft.estimatedThickness.toFixed(3)} m; verify or override.` : 'No parallel wall edges found; default is 0.23 m.'}</span>
              </label>
            )}
          </div>}

          <label className="block text-xs text-neutral-400">Subcontractor
            <select
              required
              value={subcontractorName}
              onChange={(event) => setSubcontractorName(event.target.value)}
              className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100"
            >
              <option value="" disabled>Select subcontractor</option>
              {subcontractorOptions.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>

          <label className="block text-xs text-neutral-400">Remarks
            <input value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional site note" className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" />
          </label>

          <div className="flex items-center justify-between border-t border-neutral-800 pt-3">
            <span className="text-xs text-neutral-400">
              Calculated quantity <strong className="ml-2 font-mono text-cyan-300">{calculation.quantity.toFixed(3)} {calculation.unit}</strong>
            </span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800">Cancel</button>
              <button type="submit" disabled={!canSave} className="flex items-center gap-1.5 rounded bg-cyan-400 px-3 py-2 text-xs font-semibold text-neutral-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"><Check className="h-3.5 w-3.5" />Save to DPR</button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};