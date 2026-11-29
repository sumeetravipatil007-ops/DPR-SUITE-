import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ClipboardList, Layers, ListChecks } from 'lucide-react';
import { ConstructionActivityType, Project } from '../../types/project';

interface BoqViewProps {
  project: Project;
  onNavigateToDpr: () => void;
  onSaveBoqQuantities: (quantities: Project['boqQuantities']) => Promise<boolean>;
}

const BOQ_ACTIVITIES: { activity: ConstructionActivityType; label: string; unit: string }[] = [
  { activity: 'Brickwork', label: 'Block Masonry', unit: 'm³' },
  { activity: 'Concrete', label: 'Concrete', unit: 'm³' },
  { activity: 'Slab Concrete', label: 'Slab Concrete', unit: 'm³' },
  { activity: 'Bars Used', label: 'Bars Used', unit: 'kg' },
  { activity: 'Shuttering', label: 'Shuttering', unit: 'm²' },
  { activity: 'Internal Plaster', label: 'Internal Plaster (Legacy)', unit: 'm²' },
  { activity: 'Internal Wall Plaster', label: 'Internal Wall Plaster', unit: 'm²' },
  { activity: 'Ceiling Plaster', label: 'Ceiling Plaster', unit: 'm²' },
  { activity: 'External Plaster', label: 'External Plaster', unit: 'm²' },
  { activity: 'Wall Care Putty', label: 'Wall Care Putty', unit: 'm²' },
  { activity: 'Floor Tile', label: 'Floor Tile', unit: 'm²' },
  { activity: 'Corridor Granite', label: 'Corridor Granite', unit: 'm²' },
  { activity: 'Skirting', label: 'Skirting', unit: 'm²' },
  { activity: 'Waterproofing', label: 'Waterproofing', unit: 'm²' },
  { activity: 'Sunken Filling', label: 'Sunken Filling', unit: 'm²' },
  { activity: 'Screed', label: 'Screed', unit: 'm²' },
  { activity: 'Plumbing', label: 'Plumbing', unit: 'm²' },
  { activity: 'Toilet Flooring', label: 'Toilet Flooring', unit: 'm²' },
  { activity: 'Dado', label: 'Dado', unit: 'm²' },
  { activity: 'Door and Window Fixing', label: 'Door / Window Fixing', unit: 'm' },
  { activity: 'Flooring', label: 'Flooring (Legacy)', unit: 'm²' },
  { activity: 'Painting', label: 'Painting', unit: 'm²' },
];

const getFloorKey = (name: string) => name.trim().toLocaleLowerCase();

export const BoqView: React.FC<BoqViewProps> = ({ project, onNavigateToDpr, onSaveBoqQuantities }) => {
  const [boqInputs, setBoqInputs] = useState<Partial<Record<ConstructionActivityType, string>>>(() => {
    const savedInputs: Partial<Record<ConstructionActivityType, string>> = {};
    Object.entries(project.boqQuantities || {}).forEach(([activity, quantity]) => {
      savedInputs[activity as ConstructionActivityType] = String(quantity);
    });
    return savedInputs;
  });
  const [boqInputError, setBoqInputError] = useState('');
  const savingActivities = useRef(new Set<ConstructionActivityType>());

  useEffect(() => {
    const savedInputs: Partial<Record<ConstructionActivityType, string>> = {};
    Object.entries(project.boqQuantities || {}).forEach(([activity, quantity]) => {
      savedInputs[activity as ConstructionActivityType] = String(quantity);
    });
    setBoqInputs(savedInputs);
    setBoqInputError('');
  }, [project.id]);

  const saveBoqQuantity = async (activity: ConstructionActivityType, input: string) => {
    const value = input.trim();
    const savedValue = project.boqQuantities?.[activity];

    if (savingActivities.current.has(activity)) return;

    if (!value) {
      if (savedValue === undefined) return;
      const updatedQuantities = { ...(project.boqQuantities || {}) };
      delete updatedQuantities[activity];
      savingActivities.current.add(activity);
      try {
        const saved = await onSaveBoqQuantities(updatedQuantities);
        setBoqInputError(saved ? '' : 'Could not save this BOQ quantity. Check the server connection and try again.');
      } finally {
        savingActivities.current.delete(activity);
      }
      return;
    }

    const quantity = Number(value);
    if (!Number.isFinite(quantity) || quantity < 0) {
      setBoqInputError('BOQ quantities must be valid numbers greater than or equal to zero.');
      setBoqInputs((current) => ({
        ...current,
        [activity]: savedValue === undefined ? '' : String(savedValue),
      }));
      return;
    }

    setBoqInputError('');
    if (quantity === savedValue) return;
    savingActivities.current.add(activity);
    try {
      const saved = await onSaveBoqQuantities({ ...(project.boqQuantities || {}), [activity]: quantity });
      setBoqInputError(saved ? '' : 'Could not save this BOQ quantity. Check the server connection and try again.');
    } finally {
      savingActivities.current.delete(activity);
    }
  };

  const floorRows = useMemo(() => {
    const floorMap = new Map<string, { name: string; levelNumber: number }>();
    const floors = [
      ...Object.values(project.floorsByWorkArea || {}).flatMap((areaFloors) => areaFloors || []),
      ...project.floors,
    ];

    floors.forEach((floor) => {
      const key = getFloorKey(floor.name);
      const existing = floorMap.get(key);
      if (!existing || floor.levelNumber < existing.levelNumber) {
        floorMap.set(key, { name: floor.name, levelNumber: floor.levelNumber });
      }
    });

    project.dprRecords.forEach((record) => {
      const key = getFloorKey(record.floorName);
      if (record.floorName.trim() && !floorMap.has(key)) {
        floorMap.set(key, { name: record.floorName, levelNumber: Number.MAX_SAFE_INTEGER });
      }
    });

    return [...floorMap.values()].sort((first, second) =>
      first.levelNumber - second.levelNumber || first.name.localeCompare(second.name)
    );
  }, [project.floors, project.floorsByWorkArea, project.dprRecords]);

  const quantitiesByFloor = useMemo(() => {
    const quantities = new Map<string, Map<ConstructionActivityType, Map<string, number>>>();
    project.dprRecords.forEach((record) => {
      const floorKey = getFloorKey(record.floorName);
      const activityQuantities = quantities.get(floorKey) || new Map();
      const unitQuantities = activityQuantities.get(record.activity) || new Map();
      unitQuantities.set(record.unit, (unitQuantities.get(record.unit) || 0) + record.quantity);
      activityQuantities.set(record.activity, unitQuantities);
      quantities.set(floorKey, activityQuantities);
    });
    return quantities;
  }, [project.dprRecords]);

  const projectTotals = useMemo(() => {
    const totals = new Map<ConstructionActivityType, Map<string, number>>();
    project.dprRecords.forEach((record) => {
      const unitQuantities = totals.get(record.activity) || new Map();
      unitQuantities.set(record.unit, (unitQuantities.get(record.unit) || 0) + record.quantity);
      totals.set(record.activity, unitQuantities);
    });
    return totals;
  }, [project.dprRecords]);

  const formatQuantities = (units?: Map<string, number>) => {
    if (!units?.size) return '—';
    return [...units.entries()]
      .map(([unit, quantity]) => `${quantity.toFixed(2)} ${unit}`)
      .join(' / ');
  };

  const trackedActivities = new Set(project.dprRecords.map((record) => record.activity)).size;

  return (
    <div className="flex-1 overflow-y-auto bg-neutral-950 p-4 text-xs sm:p-6">
      <div className="mx-auto max-w-[1800px] space-y-5">
        <header className="relative overflow-hidden rounded-xl border border-cyan-500/20 bg-gradient-to-br from-cyan-950/70 via-neutral-900 to-neutral-900 p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-cyan-300">
                <ClipboardList className="h-5 w-5" />
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">Project Quantities</span>
              </div>
              <h2 className="mt-2 text-xl font-bold text-neutral-50">Bill of Quantities</h2>
              <p className="mt-1 text-neutral-400">{project.name} · Floor-wise totals from all DPR work areas</p>
            </div>
            <button
              type="button"
              onClick={onNavigateToDpr}
              className="flex items-center gap-2 rounded-md border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20"
            >
              Open DPR
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <div className="flex items-center gap-2 text-neutral-400">
                <Layers className="h-3.5 w-3.5 text-cyan-300" />
                Floors
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-neutral-100">{floorRows.length}</div>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-3">
              <div className="flex items-center gap-2 text-neutral-400">
                <ListChecks className="h-3.5 w-3.5 text-emerald-300" />
                Activities Logged
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-neutral-100">{trackedActivities}</div>
            </div>
            <div className="col-span-2 rounded-lg border border-white/10 bg-black/20 p-3 sm:col-span-1">
              <div className="text-neutral-400">DPR Entries</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-neutral-100">{project.dprRecords.length}</div>
            </div>
          </div>
        </header>

        <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/70 shadow-xl shadow-black/20">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 px-4 py-3">
            <div>
              <h3 className="font-semibold text-neutral-100">Activity Quantity Matrix</h3>
              <p className="mt-0.5 text-[10px] text-neutral-500">
                Activities are listed by row and floors by column. Quantities are summed from DPR entries.
              </p>
            </div>
            <span className="rounded-full border border-neutral-700 bg-neutral-950 px-2.5 py-1 text-[10px] font-medium text-neutral-400">
              {BOQ_ACTIVITIES.length} activities
            </span>
          </div>
          {boqInputError && (
            <p role="alert" className="border-b border-rose-500/20 bg-rose-950/30 px-4 py-2 text-[11px] text-rose-300">
              {boqInputError}
            </p>
          )}

          <div className="max-h-[calc(100vh-330px)] overflow-auto">
            <table className="min-w-max border-collapse text-left">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className="sticky left-0 z-30 min-w-40 border-b border-r border-neutral-700 bg-neutral-900 px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-neutral-300">
                    Activity
                  </th>
                  {floorRows.map((floor, index) => (
                    <th
                      key={floor.name}
                      className={`min-w-36 border-b border-r border-neutral-800 px-3 py-3 text-center align-bottom ${
                        index < 5 ? 'bg-cyan-950/80' : 'bg-neutral-900'
                      }`}
                    >
                      <span className="block max-w-36 whitespace-normal text-[10px] font-semibold leading-4 text-neutral-200">{floor.name}</span>
                    </th>
                  ))}
                  <th className="min-w-40 border-b border-r border-cyan-500/30 bg-cyan-950/80 px-3 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-cyan-100">
                    Project Total
                  </th>
                  <th className="min-w-40 border-b border-r border-amber-500/30 bg-amber-950/70 px-3 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-amber-100">
                    BOQ
                  </th>
                </tr>
              </thead>
              <tbody>
                {BOQ_ACTIVITIES.map(({ activity, label, unit }, rowIndex) => {
                  return (
                    <tr key={activity} className={rowIndex % 2 === 0 ? 'bg-neutral-950/70' : 'bg-neutral-900/40'}>
                      <th className="sticky left-0 z-10 min-w-40 border-b border-r border-neutral-800 bg-neutral-900 px-4 py-3 text-left">
                        <span className="block font-semibold text-neutral-200">{label}</span>
                        <span className="mt-1 inline-block rounded bg-cyan-950/70 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">{unit}</span>
                      </th>
                      {floorRows.map((floor) => {
                        const quantities = quantitiesByFloor.get(getFloorKey(floor.name))?.get(activity);
                        return (
                          <td
                            key={floor.name}
                            className={`border-b border-r border-neutral-800/80 px-3 py-3 text-center font-mono tabular-nums ${
                              quantities?.size ? 'text-cyan-200' : 'text-neutral-700'
                            }`}
                          >
                            {formatQuantities(quantities)}
                          </td>
                        );
                      })}
                      <td className="border-b border-r border-cyan-500/20 bg-cyan-950/20 px-3 py-3 text-center font-mono font-bold tabular-nums text-cyan-200">
                        {formatQuantities(projectTotals.get(activity))}
                      </td>
                      <td className="border-b border-r border-amber-500/20 bg-amber-950/10 px-3 py-2 text-center">
                        <label className="flex items-center justify-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`${label} BOQ quantity in ${unit}`}
                            value={boqInputs[activity] ?? ''}
                            onChange={(event) => setBoqInputs((current) => ({
                              ...current,
                              [activity]: event.target.value,
                            }))}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                void saveBoqQuantity(activity, event.currentTarget.value);
                              }
                            }}
                            onBlur={(event) => { void saveBoqQuantity(activity, event.currentTarget.value); }}
                            className="no-number-spinner w-24 appearance-none rounded border border-amber-500/25 bg-neutral-950/80 px-2 py-1.5 text-right font-mono tabular-nums text-amber-100 outline-none transition-colors focus:border-amber-400/70"
                          />
                          <span className="text-[10px] font-mono text-amber-300/70">{unit}</span>
                        </label>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {floorRows.length === 0 && (
              <div className="p-10 text-center">
                <ClipboardList className="mx-auto h-8 w-8 text-neutral-600" />
                <p className="mt-3 font-medium text-neutral-300">No project floors or DPR entries yet</p>
                <p className="mt-1 text-neutral-500">Add floors and log DPR activities to populate this BOQ.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
