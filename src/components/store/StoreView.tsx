import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Camera,
  CheckCircle2,
  ClipboardList,
  Edit2,
  List,
  PackagePlus,
  Plus,
  Save,
  Settings2,
  ChevronLeft,
  Wrench,
} from 'lucide-react';
import {
  ConstructionActivityType,
  MaterialCategory,
  MaterialReceipt,
  MaterialUsageRate,
  MaterialUnit,
  MachineryCondition,
  Project,
  SiteMachinery,
  StoreMaterial,
} from '../../types/project';
import { calculateMaterialBalances, getMaterialReceiptLedger } from '../../utils/storeInventory';

type StoreTab = 'stock' | 'materials' | 'receipts' | 'rates' | 'machinery';

interface StoreViewProps {
  project: Project;
  receivedBy?: string;
  initialTab?: 'stock' | 'receipts';
  onUpdateProject: (updatedProject: Project) => void;
}

const MATERIAL_CATEGORIES: MaterialCategory[] = ['Civil', 'Plumbing', 'Electrical', 'HVAC', 'Other'];
const MATERIAL_UNITS: MaterialUnit[] = ['No.', 'bag', 'kg', 'tonne', 'm', 'm²', 'm³', 'litre', 'box', 'roll', 'sheet'];
const DPR_ACTIVITIES: ConstructionActivityType[] = [
  'Brickwork', 'Concrete', 'Slab Concrete', 'Bars Used', 'Shuttering',
  'Internal Plaster', 'Internal Wall Plaster', 'Ceiling Plaster', 'External Plaster',
  'Wall Care Putty', 'Painting', 'Flooring', 'Floor Tile', 'Corridor Granite',
  'Skirting', 'Waterproofing', 'Sunken Filling', 'Screed', 'Plumbing',
  'Toilet Flooring', 'Dado', 'Door and Window Fixing',
];
const DPR_UNITS: Array<'m' | 'm²' | 'm³' | 'kg'> = ['m', 'm²', 'm³', 'kg'];

const today = () => new Date().toISOString().slice(0, 10);
const makeId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const numberInput = (value: FormDataEntryValue | null) => Number(value);
const formatQty = (value: number) => Number(value.toFixed(3)).toLocaleString();

async function compressPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Photo must be 10 MB or smaller before compression.');
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    image.src = objectUrl;
    await image.decode();
    const scale = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo could not be processed in this browser.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const inputClass = 'w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-cyan-500';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-sm font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50';
const panelClass = 'rounded-xl border border-neutral-800 bg-neutral-900/80 p-4';

export const StoreView: React.FC<StoreViewProps> = ({ project, receivedBy = 'Site Store', initialTab = 'stock', onUpdateProject }) => {
  const [tab, setTab] = useState<StoreTab>(initialTab);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState('');
  const [editingMachineryId, setEditingMachineryId] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState<string | undefined>();
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const materials = project.storeMaterials || [];
  const receipts = project.materialReceipts || [];
  const usageRates = project.materialUsageRates || [];
  const machinery = project.siteMachinery || [];
  const sortedMaterials = useMemo(
    () => materials.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [materials],
  );
  const balances = useMemo(
    () => calculateMaterialBalances(materials, receipts, usageRates, project.dprRecords || []),
    [materials, receipts, usageRates, project.dprRecords],
  );
  const lowStockCount = materials.filter((material) => {
    const balance = balances[material.id];
    return balance && balance.remaining <= material.reorderLevel;
  }).length;

  const save = (changes: Partial<Project>) => {
    setError('');
    onUpdateProject({ ...project, ...changes, updatedAt: new Date().toISOString() });
  };

  const addMaterial = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    const reorderLevel = numberInput(form.get('reorderLevel'));
    if (!name || !Number.isFinite(reorderLevel) || reorderLevel < 0) {
      setError('Enter a material name and a valid non-negative reorder level.');
      return;
    }
    if (materials.some((material) => material.name.trim().toLowerCase() === name.toLowerCase())) {
      setError('That material already exists in this project.');
      return;
    }
    const material: StoreMaterial = {
      id: makeId('mat'),
      name,
      category: form.get('category') as MaterialCategory,
      unit: form.get('unit') as MaterialUnit,
      reorderLevel,
      createdAt: new Date().toISOString(),
    };
    save({ storeMaterials: [...materials, material] });
    event.currentTarget.reset();
  };

  const addReceipt = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const materialId = String(form.get('materialId') || '');
    const quantity = numberInput(form.get('quantity'));
    const date = String(form.get('date') || today());
    if (!materials.some((material) => material.id === materialId) || !Number.isFinite(quantity) || quantity <= 0) {
      setError('Choose a material and enter a received quantity greater than zero.');
      return;
    }
    const receipt: MaterialReceipt = {
      id: makeId('receipt'),
      materialId,
      date,
      quantity,
      manufacturer: String(form.get('manufacturer') || '').trim(),
      supplier: String(form.get('supplier') || '').trim(),
      reference: String(form.get('reference') || '').trim(),
      remarks: String(form.get('remarks') || '').trim(),
      receivedBy,
      createdAt: new Date().toISOString(),
    };
    save({ materialReceipts: [receipt, ...receipts] });
    event.currentTarget.reset();
  };

  const addRate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const materialId = String(form.get('materialId') || '');
    const quantityPerDprUnit = numberInput(form.get('quantityPerDprUnit'));
    const validFrom = String(form.get('validFrom') || today());
    if (!materials.some((material) => material.id === materialId) || !Number.isFinite(quantityPerDprUnit) || quantityPerDprUnit <= 0) {
      setError('Choose a material and enter a usage rate greater than zero.');
      return;
    }
    const rate: MaterialUsageRate = {
      id: makeId('rate'),
      materialId,
      activity: form.get('activity') as ConstructionActivityType,
      dprUnit: form.get('dprUnit') as MaterialUsageRate['dprUnit'],
      quantityPerDprUnit,
      validFrom,
    };
    save({ materialUsageRates: [...usageRates, rate] });
    event.currentTarget.reset();
  };

  const addMachinery = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    if (!name) {
      setError('Enter the machinery or equipment name.');
      return;
    }
    const item: SiteMachinery = {
      id: makeId('equipment'),
      name,
      assetCode: String(form.get('assetCode') || '').trim(),
      condition: form.get('condition') as MachineryCondition,
      issuedForWork: form.get('issuedForWork') === 'on',
      assignedTo: String(form.get('assignedTo') || '').trim(),
      location: String(form.get('location') || '').trim(),
      warrantyUntil: String(form.get('warrantyUntil') || ''),
      photoDataUrl: photo || undefined,
      updatedAt: new Date().toISOString(),
    };
    save({ siteMachinery: [item, ...machinery] });
    setPhoto('');
    event.currentTarget.reset();
  };

  const updateMachinery = (id: string, changes: Partial<SiteMachinery>) => {
    save({
      siteMachinery: machinery.map((item) =>
        item.id === id ? { ...item, ...changes, updatedAt: new Date().toISOString() } : item,
      ),
    });
  };

  const saveMachineryDetails = (event: React.FormEvent<HTMLFormElement>, item: SiteMachinery) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') || '').trim();
    if (!name) {
      setError('Equipment name is required.');
      return;
    }
    updateMachinery(item.id, {
      name,
      assetCode: String(form.get('assetCode') || '').trim(),
      condition: form.get('condition') as MachineryCondition,
      issuedForWork: form.get('issuedForWork') === 'on',
      assignedTo: String(form.get('assignedTo') || '').trim(),
      location: String(form.get('location') || '').trim(),
      warrantyUntil: String(form.get('warrantyUntil') || ''),
      photoDataUrl: editingPhoto || undefined,
    });
    setEditingMachineryId(null);
    setEditingPhoto(undefined);
  };

  const tabs: Array<{ id: StoreTab; label: string; icon: typeof Boxes }> = [
    { id: 'stock', label: 'Stock', icon: Boxes },
    { id: 'materials', label: 'List of materials', icon: List },
    { id: 'receipts', label: 'Incoming', icon: PackagePlus },
    { id: 'rates', label: 'DPR usage rates', icon: Settings2 },
    { id: 'machinery', label: 'Machinery', icon: Wrench },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-neutral-950 p-3 text-xs sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <header className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400">Project store</p>
            <h1 className="mt-1 text-xl font-semibold text-neutral-100">Materials & site equipment</h1>
            <p className="mt-1 text-neutral-400">{project.name} · {project.code}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:min-w-72">
            <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-3">
              <p className="text-neutral-500">Materials tracked</p>
              <p className="mt-1 text-lg font-semibold text-neutral-100">{materials.length}</p>
            </div>
            <div className={`rounded-lg border p-3 ${lowStockCount ? 'border-amber-500/30 bg-amber-500/5' : 'border-neutral-800 bg-neutral-950'}`}>
              <p className="text-neutral-500">Reorder warnings</p>
              <p className={`mt-1 text-lg font-semibold ${lowStockCount ? 'text-amber-300' : 'text-neutral-100'}`}>{lowStockCount}</p>
            </div>
          </div>
        </header>

        <div className="flex gap-1 overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900 p-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => { setTab(id); setError(''); if (id === 'materials') setSelectedMaterialId(null); }}
              className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm ${tab === id ? 'bg-neutral-800 text-cyan-200' : 'text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200'}`}>
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>

        {error && <div role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</div>}

        {tab === 'materials' && (() => {
          const selectedMaterial = materials.find((material) => material.id === selectedMaterialId);
          if (!selectedMaterial) {
            return (
              <section className={panelClass}>
                <div className="mb-4">
                  <h2 className="font-semibold text-neutral-100">List of materials</h2>
                  <p className="mt-1 text-neutral-500">All project materials, sorted A to Z. Select a material to view its delivery history.</p>
                </div>
                {sortedMaterials.length === 0 ? (
                  <p className="py-8 text-center text-neutral-500">No materials have been added to this project yet.</p>
                ) : (
                  <div className="divide-y divide-neutral-800">
                    {sortedMaterials.map((material) => {
                      const balance = balances[material.id];
                      return (
                        <button key={material.id} type="button" onClick={() => setSelectedMaterialId(material.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-3 text-left hover:bg-neutral-800/60">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-neutral-100">{material.name}</span>
                            <span className="mt-0.5 block text-neutral-500">{material.category} · {material.unit}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block tabular-nums text-neutral-200">{formatQty(balance?.received || 0)} {material.unit}</span>
                            <span className="block text-[10px] text-neutral-500">total received</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          }

          const ledger = getMaterialReceiptLedger(receipts.filter((receipt) => receipt.materialId === selectedMaterial.id));
          const balance = balances[selectedMaterial.id];
          return (
            <section className={panelClass}>
              <button type="button" onClick={() => setSelectedMaterialId(null)}
                className="mb-4 inline-flex items-center gap-1 rounded px-2 py-1 text-cyan-300 hover:bg-neutral-800">
                <ChevronLeft className="h-4 w-4" />All materials
              </button>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-cyan-400">{selectedMaterial.category} · {selectedMaterial.unit}</p>
                  <h2 className="mt-1 text-lg font-semibold text-neutral-100">{selectedMaterial.name}</h2>
                </div>
                <div className="rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2">
                  <p className="text-neutral-500">Current balance after DPR usage</p>
                  <p className={`mt-1 font-semibold tabular-nums ${balance.remaining < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                    {formatQty(balance.remaining)} {selectedMaterial.unit}
                  </p>
                </div>
              </div>
              <p className="mb-3 text-neutral-500">Delivery history, oldest first. Previous quantity is the total received before this delivery; cumulative quantity includes this delivery.</p>
              {ledger.length === 0 ? (
                <p className="py-8 text-center text-neutral-500">No deliveries recorded for this material yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left">
                    <thead className="text-[10px] uppercase tracking-wide text-neutral-500">
                      <tr>
                        <th className="p-2">A) Material Make (Company)</th>
                        <th className="p-2">B) Received date</th>
                        <th className="p-2 text-right">C) QTY</th>
                        <th className="p-2 text-right">D) Previous QTY</th>
                        <th className="p-2 text-right">E) Cumulative QTY</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.map(({ receipt, previousQuantity, cumulativeQuantity }) => (
                        <tr key={receipt.id} className="border-t border-neutral-800">
                          <td className="p-2 text-neutral-200">{receipt.manufacturer || 'Not specified'}</td>
                          <td className="p-2 text-neutral-400">{receipt.date}</td>
                          <td className="p-2 text-right tabular-nums text-neutral-200">{formatQty(receipt.quantity)} {selectedMaterial.unit}</td>
                          <td className="p-2 text-right tabular-nums text-neutral-400">{formatQty(previousQuantity)} {selectedMaterial.unit}</td>
                          <td className="p-2 text-right font-semibold tabular-nums text-cyan-200">{formatQty(cumulativeQuantity)} {selectedMaterial.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })()}

        {tab === 'stock' && (
          <section className={panelClass}>
            <div className="mb-4 flex items-center gap-2">
              <Boxes className="h-4 w-4 text-cyan-300" />
              <div><h2 className="font-semibold text-neutral-100">Live material balance</h2><p className="text-neutral-500">Remaining stock = receipts − DPR-calculated usage.</p></div>
            </div>
            {materials.length === 0 ? <p className="py-8 text-center text-neutral-500">No materials yet. Add your first material below.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left">
                  <thead className="text-[10px] uppercase tracking-wide text-neutral-500"><tr>
                    <th className="p-2">Material</th><th className="p-2">Category</th><th className="p-2 text-right">Received</th><th className="p-2 text-right">DPR used</th><th className="p-2 text-right">Balance</th><th className="p-2 text-right">Reorder at</th>
                  </tr></thead>
                  <tbody>{materials.map((material) => {
                    const balance = balances[material.id];
                    const low = balance.remaining <= material.reorderLevel;
                    return <tr key={material.id} className="border-t border-neutral-800">
                      <td className="p-2 font-medium text-neutral-100">{material.name}<span className="ml-2 text-neutral-500">{material.unit}</span></td>
                      <td className="p-2 text-neutral-400">{material.category}</td>
                      <td className="p-2 text-right tabular-nums text-neutral-300">{formatQty(balance.received)}</td>
                      <td className="p-2 text-right tabular-nums text-neutral-300">{formatQty(balance.used)}</td>
                      <td className={`p-2 text-right font-semibold tabular-nums ${low ? 'text-amber-300' : 'text-emerald-300'}`}>{formatQty(balance.remaining)} {low && <AlertTriangle className="ml-1 inline h-3.5 w-3.5" />}</td>
                      <td className="p-2 text-right tabular-nums text-neutral-500">{formatQty(material.reorderLevel)} {material.unit}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            )}
            <form onSubmit={addMaterial} className="mt-5 grid gap-2 border-t border-neutral-800 pt-4 sm:grid-cols-6">
              <input className={`${inputClass} sm:col-span-2`} name="name" placeholder="Material name (e.g. AAC block)" required />
              <select className={inputClass} name="category">{MATERIAL_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
              <select className={inputClass} name="unit">{MATERIAL_UNITS.map((item) => <option key={item}>{item}</option>)}</select>
              <input className={inputClass} name="reorderLevel" type="number" min="0" step="any" placeholder="Reorder level" defaultValue="0" required />
              <button className={buttonClass} type="submit"><Plus className="h-4 w-4" />Add material</button>
            </form>
          </section>
        )}

        {tab === 'receipts' && (
          <section className={panelClass}>
            <div className="mb-4 flex items-center gap-2"><PackagePlus className="h-4 w-4 text-cyan-300" /><div><h2 className="font-semibold text-neutral-100">Incoming materials</h2><p className="text-neutral-500">Record deliveries; each receipt adds to this project's stock.</p></div></div>
            {materials.length === 0 ? <p className="rounded-lg border border-dashed border-neutral-700 p-5 text-neutral-400">Create materials in the Stock tab before recording deliveries.</p> : (
              <form onSubmit={addReceipt} className="grid gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-neutral-400">Material<select className={inputClass} name="materialId" required>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></label>
                <label className="space-y-1 text-neutral-400">Quantity received<input className={inputClass} name="quantity" type="number" min="0.001" step="any" required /></label>
                <label className="space-y-1 text-neutral-400">Delivery date<input className={inputClass} name="date" type="date" defaultValue={today()} required /></label>
                <label className="space-y-1 text-neutral-400">Material Make / Company<input className={inputClass} name="manufacturer" placeholder="Manufacturer / brand" /></label>
                <label className="space-y-1 text-neutral-400">Supplier<input className={inputClass} name="supplier" placeholder="Supplier name" /></label>
                <label className="space-y-1 text-neutral-400">Invoice / challan no.<input className={inputClass} name="reference" placeholder="Optional reference" /></label>
                <label className="space-y-1 text-neutral-400 sm:col-span-2">Remarks<input className={inputClass} name="remarks" placeholder="Delivery notes" /></label>
                <button className={`${buttonClass} self-end`} type="submit"><Plus className="h-4 w-4" />Record delivery</button>
              </form>
            )}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left">
                <thead className="text-[10px] uppercase tracking-wide text-neutral-500"><tr><th className="p-2">Date</th><th className="p-2">Material</th><th className="p-2 text-right">Quantity</th><th className="p-2">Supplier / reference</th><th className="p-2">Recorded by</th></tr></thead>
                <tbody>{receipts.map((receipt) => {
                  const material = materials.find((item) => item.id === receipt.materialId);
                  return <tr key={receipt.id} className="border-t border-neutral-800"><td className="p-2 text-neutral-400">{receipt.date}</td><td className="p-2 text-neutral-200">{material?.name || 'Removed material'}</td><td className="p-2 text-right tabular-nums text-emerald-300">{formatQty(receipt.quantity)} {material?.unit}</td><td className="p-2 text-neutral-400">{[receipt.supplier, receipt.reference].filter(Boolean).join(' · ') || '—'}</td><td className="p-2 text-neutral-500">{receipt.receivedBy}</td></tr>;
                })}</tbody>
              </table>
              {receipts.length === 0 && <p className="p-5 text-center text-neutral-500">No deliveries recorded yet.</p>}
            </div>
          </section>
        )}

        {tab === 'rates' && (
          <section className={panelClass}>
            <div className="mb-4 flex items-center gap-2"><Settings2 className="h-4 w-4 text-cyan-300" /><div><h2 className="font-semibold text-neutral-100">DPR material usage rates</h2><p className="text-neutral-500">Set how much of a material is consumed per DPR quantity unit. Rates apply from their effective date.</p></div></div>
            {materials.length === 0 ? <p className="rounded-lg border border-dashed border-neutral-700 p-5 text-neutral-400">Add materials before configuring consumption.</p> : (
              <form onSubmit={addRate} className="grid gap-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 sm:grid-cols-2 lg:grid-cols-6">
                <select className={inputClass} name="materialId" required>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select>
                <select className={inputClass} name="activity">{DPR_ACTIVITIES.map((item) => <option key={item}>{item}</option>)}</select>
                <select className={inputClass} name="dprUnit">{DPR_UNITS.map((item) => <option key={item}>{item}</option>)}</select>
                <input className={inputClass} name="quantityPerDprUnit" type="number" min="0.000001" step="any" placeholder="Material per DPR unit" required />
                <input className={inputClass} name="validFrom" type="date" defaultValue={today()} required />
                <button className={buttonClass} type="submit"><Plus className="h-4 w-4" />Add rate</button>
              </form>
            )}
            <div className="mt-4 space-y-2">{usageRates.map((rate) => {
              const material = materials.find((item) => item.id === rate.materialId);
              return <div key={rate.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-950/50 p-3">
                <div><p className="font-medium text-neutral-100">{material?.name || 'Removed material'} <span className="text-neutral-400">for {rate.activity}</span></p><p className="mt-1 text-neutral-500">Effective {rate.validFrom}</p></div>
                <div className="flex items-center gap-3"><p className="font-mono text-cyan-200">{formatQty(rate.quantityPerDprUnit)} {material?.unit || ''} / {rate.dprUnit}</p><button type="button" className="rounded px-2 py-1 text-rose-300 hover:bg-rose-500/10" onClick={() => {
                  if (window.confirm('Removing this rate will recalculate material usage for past DPR entries. Continue?')) {
                    save({ materialUsageRates: usageRates.filter((item) => item.id !== rate.id) });
                  }
                }}>Remove</button></div>
              </div>;
            })}</div>
            {usageRates.length === 0 && <p className="p-5 text-center text-neutral-500">No usage rates yet. DPR work will not consume inventory until rates are configured.</p>}
            <p className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-amber-200/80">Example: for block masonry, choose Brickwork · m³ and enter the number of blocks used per m³ based on the block size and mortar allowance. Consumption is estimated from DPR quantities; review rates with your site team.</p>
          </section>
        )}

        {tab === 'machinery' && (
          <section className={panelClass}>
            <div className="mb-4 flex items-center gap-2"><Wrench className="h-4 w-4 text-cyan-300" /><div><h2 className="font-semibold text-neutral-100">Machinery on site</h2><p className="text-neutral-500">Equipment register, condition, issue details, labour assignment and warranty.</p></div></div>
            <form onSubmit={addMachinery} className="grid gap-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <input className={inputClass} name="name" placeholder="Equipment (e.g. chipping machine)" required />
              <input className={inputClass} name="assetCode" placeholder="Asset / serial number" />
              <select className={inputClass} name="condition">{(['Working', 'Under Maintenance', 'Out of Order'] as MachineryCondition[]).map((item) => <option key={item}>{item}</option>)}</select>
              <input className={inputClass} name="location" placeholder="Site location" />
              <input className={inputClass} name="assignedTo" placeholder="Issued to / labour name" />
              <label className="flex items-center gap-2 rounded-md border border-neutral-700 px-3 py-2 text-neutral-300"><input name="issuedForWork" type="checkbox" className="accent-cyan-400" />Issued for work</label>
              <label className="space-y-1 text-neutral-400">Warranty until<input className={inputClass} name="warrantyUntil" type="date" /></label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-neutral-700 px-3 py-2 text-neutral-300 hover:border-cyan-500/60"><Camera className="h-4 w-4" />{photo ? 'Photo ready' : 'Add equipment photo'}<input className="hidden" type="file" accept="image/*" onChange={async (event) => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                try { setPhoto(await compressPhoto(file)); setError(''); }
                catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : 'Could not process this photo.'); }
              }} /></label>
              <button className={`${buttonClass} sm:col-span-2 lg:col-span-4`} type="submit"><Plus className="h-4 w-4" />Add equipment</button>
            </form>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {machinery.map((item) => {
                const inWarranty = item.warrantyUntil && item.warrantyUntil >= today();
                return <article key={item.id} className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950/60">
                  {item.photoDataUrl ? <img src={item.photoDataUrl} alt={item.name} className="h-40 w-full object-cover" /> : <div className="flex h-24 items-center justify-center bg-neutral-900 text-neutral-600"><Wrench className="h-8 w-8" /></div>}
                  <div className="space-y-3 p-3">
                    <div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold text-neutral-100">{item.name}</h3><p className="mt-0.5 text-neutral-500">{item.assetCode || 'No asset number'}</p></div><span className={`rounded-full px-2 py-1 text-[10px] ${item.condition === 'Working' ? 'bg-emerald-500/10 text-emerald-300' : item.condition === 'Under Maintenance' ? 'bg-amber-500/10 text-amber-300' : 'bg-rose-500/10 text-rose-300'}`}>{item.condition}</span></div>
                    <div className="grid grid-cols-2 gap-2 text-neutral-400"><span>Issued for work</span><span className="text-right text-neutral-200">{item.issuedForWork ? 'Yes' : 'No'}</span><span>Assigned to</span><span className="truncate text-right text-neutral-200">{item.assignedTo || '—'}</span><span>Location</span><span className="truncate text-right text-neutral-200">{item.location || '—'}</span><span>Warranty</span><span className="text-right text-neutral-200">{item.warrantyUntil || 'Not set'}</span></div>
                    {item.warrantyUntil && <p className={`flex items-center gap-1.5 text-[11px] ${inWarranty ? 'text-emerald-300' : 'text-amber-300'}`}>{inWarranty ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}{inWarranty ? 'Under warranty' : 'Warranty expired'}</p>}
                    <div className="grid grid-cols-2 gap-2"><select aria-label={`Condition for ${item.name}`} className={inputClass} value={item.condition} onChange={(event) => updateMachinery(item.id, { condition: event.target.value as MachineryCondition })}>{(['Working', 'Under Maintenance', 'Out of Order'] as MachineryCondition[]).map((condition) => <option key={condition}>{condition}</option>)}</select><label className="flex items-center justify-center gap-2 rounded-md border border-neutral-700 px-2 text-neutral-300"><input type="checkbox" checked={item.issuedForWork} onChange={(event) => updateMachinery(item.id, { issuedForWork: event.target.checked })} className="accent-cyan-400" />Issued</label></div>
                    <button type="button" className="flex w-full items-center justify-center gap-2 rounded-md border border-neutral-700 px-3 py-2 text-neutral-300 hover:bg-neutral-800" onClick={() => {
                      setEditingMachineryId(editingMachineryId === item.id ? null : item.id);
                      setEditingPhoto(item.photoDataUrl);
                    }}><Edit2 className="h-3.5 w-3.5" />Edit equipment details</button>
                    {editingMachineryId === item.id && (
                      <form onSubmit={(event) => saveMachineryDetails(event, item)} className="space-y-2 border-t border-neutral-800 pt-3">
                        <input className={inputClass} name="name" defaultValue={item.name} aria-label="Equipment name" required />
                        <input className={inputClass} name="assetCode" defaultValue={item.assetCode} placeholder="Asset / serial number" />
                        <input className={inputClass} name="assignedTo" defaultValue={item.assignedTo} placeholder="Issued to / labour name" />
                        <input className={inputClass} name="location" defaultValue={item.location} placeholder="Site location" />
                        <input className={inputClass} name="warrantyUntil" type="date" defaultValue={item.warrantyUntil} aria-label="Warranty end date" />
                        <select className={inputClass} name="condition" defaultValue={item.condition}>{(['Working', 'Under Maintenance', 'Out of Order'] as MachineryCondition[]).map((condition) => <option key={condition}>{condition}</option>)}</select>
                        <label className="flex items-center gap-2 text-neutral-300"><input type="checkbox" name="issuedForWork" defaultChecked={item.issuedForWork} className="accent-cyan-400" />Issued for work</label>
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-neutral-700 px-3 py-2 text-neutral-300"><Camera className="h-4 w-4" />Replace photo<input className="hidden" type="file" accept="image/*" onChange={async (event) => {
                          const file = event.currentTarget.files?.[0];
                          if (!file) return;
                          try { setEditingPhoto(await compressPhoto(file)); setError(''); }
                          catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : 'Could not process this photo.'); }
                        }} /></label>
                        {editingPhoto && <button type="button" className="text-rose-300 hover:text-rose-200" onClick={() => setEditingPhoto(undefined)}>Remove photo</button>}
                        <button type="submit" className={buttonClass}><Save className="h-4 w-4" />Save details</button>
                      </form>
                    )}
                  </div>
                </article>;
              })}
            </div>
            {machinery.length === 0 && <p className="py-8 text-center text-neutral-500">No machinery registered for this project yet.</p>}
          </section>
        )}

        <footer className="flex items-start gap-2 rounded-lg border border-neutral-800 bg-neutral-900/50 p-3 text-neutral-500">
          <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
          <p>Stock usage is calculated from this project’s saved DPR entries and configured rates. Low or negative balances are flagged but do not prevent DPR entry. Confirm suggested rates and physical stock with the store manager.</p>
        </footer>
      </div>
    </div>
  );
};
