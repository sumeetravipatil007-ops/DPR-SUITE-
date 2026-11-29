import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  Camera,
  Upload,
  UserCheck,
  Building,
  Layers,
  CheckCircle2,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import { CadEntity, CadPoint } from '../../types/cad';
import { Floor, RectificationTicket, CadTakeoffDraft } from '../../types/project';

export const RECTIFICATION_ACTIVITIES = [
  { id: 'Block work', label: 'Block work (Masonry)', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Internal Plaster', label: 'Internal Plaster', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'External Plaster', label: 'External Plaster', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Ceiling Plaster', label: 'Ceiling Plaster', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Wall Care Putty', label: 'Wall Care Putty', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Painting', label: 'Painting', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Floor Tile', label: 'Tile Flooring', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Corridor Granite', label: 'Granite Flooring', defaultEngineer: 'Er. Amit K. Saxena (Senior Engineer - Finishes)' },
  { id: 'Waterproofing', label: 'Waterproofing', defaultEngineer: 'Er. Suresh Reddy (Site Engineer)' },
  { id: 'Concrete', label: 'Concrete / RCC', defaultEngineer: 'Er. Vikram Joshi (Senior Engineer - RCC)' },
  { id: 'Electrical', label: 'Electrical Work', defaultEngineer: 'Er. Vikram Malhotra (Project Manager)' },
  { id: 'HVAC', label: 'HVAC Ducting & Piping', defaultEngineer: 'Er. Vikram Malhotra (Project Manager)' },
  { id: 'Plumbing', label: 'Plumbing & Drainage', defaultEngineer: 'Er. Suresh Reddy (Site Engineer)' },
  { id: 'Door and Window Fixing', label: 'Doors & Windows', defaultEngineer: 'Er. Suresh Reddy (Site Engineer)' },
] as const;

export const CONTRACTOR_ENGINEERS = [
  { name: 'Er. Rajesh Verma', role: 'Project Coordinator', level: 1 },
  { name: 'Er. Vikram Malhotra', role: 'Project Manager', level: 2 },
  { name: 'Er. Vikram Joshi', role: 'Senior Engineer (RCC & Structures)', level: 3 },
  { name: 'Er. Amit K. Saxena', role: 'Senior Engineer (Finishes & Quality)', level: 4 },
  { name: 'Er. Suresh Reddy', role: 'Site Engineer', level: 5 },
  { name: 'Er. Ramesh Patel', role: 'Junior Site Engineer', level: 6 },
] as const;

interface RaiseTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRaiseTicket: (ticket: Omit<RectificationTicket, 'id' | 'raisedAt' | 'status'>) => void;
  initialActivity?: string;
  selectedFloor?: Floor | null;
  selectedEntity?: CadEntity | null;
  selectedWallBoundary?: CadEntity[];
  highlightGeometry?: CadPoint[];
  unitScaleFactor?: number;
  draft?: CadTakeoffDraft;
}

export const RaiseTicketModal: React.FC<RaiseTicketModalProps> = ({
  isOpen,
  onClose,
  onRaiseTicket,
  initialActivity = 'Block work',
  selectedFloor,
  selectedEntity,
  selectedWallBoundary = [],
  highlightGeometry,
  unitScaleFactor = 0.001,
  draft,
}) => {
  const [activity, setActivity] = useState(initialActivity);
  const [description, setDescription] = useState('');
  const [concernedEngineer, setConcernedEngineer] = useState('');
  const [priority, setPriority] = useState<'Minor' | 'Moderate' | 'Critical'>('Minor');
  const [beforePhoto, setBeforePhoto] = useState<string | undefined>(undefined);
  const [photoFileName, setPhotoFileName] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    let resolvedAct = initialActivity;
    if (draft?.activity) {
      if (draft.activity === 'Brickwork') resolvedAct = 'Block work';
      else if (draft.activity === 'Internal Wall Plaster' || draft.activity === 'Internal Plaster') resolvedAct = 'Internal Plaster';
      else {
        const found = RECTIFICATION_ACTIVITIES.find((a) => a.id === draft.activity || a.label.includes(draft.activity));
        if (found) resolvedAct = found.id;
      }
    }
    if (resolvedAct) {
      setActivity(resolvedAct);
      const match = RECTIFICATION_ACTIVITIES.find((a) => a.id === resolvedAct);
      if (match) {
        setConcernedEngineer(match.defaultEngineer);
      }
    }
  }, [initialActivity, draft]);

  useEffect(() => {
    if (!concernedEngineer) {
      const match = RECTIFICATION_ACTIVITIES.find((a) => a.id === activity);
      setConcernedEngineer(match?.defaultEngineer || CONTRACTOR_ENGINEERS[3].name + ' (' + CONTRACTOR_ENGINEERS[3].role + ')');
    }
  }, [activity, concernedEngineer]);

  if (!isOpen) return null;

  // Calculate location summary
  let locationSummary = selectedFloor?.name || 'Current Floor';
  if (draft) {
    if (draft.mode === 'wall') {
      locationSummary += ` · Wall Takeoff: ${draft.length.toFixed(3)} m (Layer: ${draft.cadLayer})`;
    } else {
      locationSummary += ` · Area Takeoff: ${draft.area.toFixed(2)} m² (Layer: ${draft.cadLayer})`;
    }
  } else if (selectedEntity) {
    if (selectedEntity.length !== undefined && selectedEntity.length > 0) {
      const lengthM = selectedEntity.length * unitScaleFactor;
      locationSummary += ` · Wall/Line: ${lengthM.toFixed(3)} m (Layer: ${selectedEntity.layer})`;
    } else {
      locationSummary += ` · Element ID: ${selectedEntity.id} (Layer: ${selectedEntity.layer})`;
    }
  } else if (selectedWallBoundary.length > 0) {
    const totalLen = selectedWallBoundary.reduce((sum, e) => sum + (e.length || 0), 0) * unitScaleFactor;
    locationSummary += ` · Wall Boundary: ${totalLen.toFixed(3)} m (${selectedWallBoundary.length} entities)`;
  }

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 12 * 1024 * 1024) {
      setValidationError('Photo size must be less than 12 MB.');
      return;
    }

    setPhotoFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setBeforePhoto(reader.result as string);
      setValidationError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setValidationError('Please enter a description of the complaint or rectification work.');
      return;
    }
    if (!concernedEngineer) {
      setValidationError('Please select the concerned engineer.');
      return;
    }

    const wallIds = draft?.wallBoundaryEntityIds || (selectedWallBoundary.length > 0
      ? selectedWallBoundary.map((e) => e.id)
      : selectedEntity?.id
      ? [selectedEntity.id]
      : undefined);

    onRaiseTicket({
      projectId: selectedFloor ? 'current' : '',
      floorId: selectedFloor?.id || 'flr_0',
      floorName: selectedFloor?.name || 'General Site',
      activity,
      description: description.trim(),
      concernedEngineer,
      raisedBy: 'Site Engineer',
      priority,
      beforePhoto,
      cadEntityId: draft?.cadEntityId || selectedEntity?.id,
      wallBoundaryEntityIds: wallIds,
      cadHighlightGeometry: draft?.highlightGeometry || highlightGeometry,
      locationDetails: locationSummary,
    });

    onClose();
    // Reset form
    setDescription('');
    setBeforePhoto(undefined);
    setPhotoFileName('');
    setValidationError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="bg-neutral-900 border border-rose-500/40 rounded-xl shadow-2xl max-w-xl w-full overflow-hidden text-xs text-neutral-100 flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-4 bg-gradient-to-r from-rose-950/80 to-neutral-900 border-b border-rose-500/30 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-lg border border-rose-500/30">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-rose-100">Raise Rectification Ticket / Complaint</h3>
              <p className="text-[11px] text-rose-300/70">
                Flag minor work or quality defect to concerned engineer with CAD link & photo
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-100 rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1">
          {validationError && (
            <div className="p-2.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Location & CAD Reference Banner */}
          <div className="p-3 bg-neutral-950/80 rounded-lg border border-neutral-800 flex items-center gap-2.5">
            <Building className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="text-[10px] text-neutral-400 uppercase font-semibold block">CAD Location Linked</span>
              <span className="text-neutral-200 font-mono text-[11px] truncate block" title={locationSummary}>
                {locationSummary}
              </span>
            </div>
            {draft ? (
              <span className="px-2 py-0.5 rounded bg-rose-950 border border-rose-800 text-[10px] text-rose-300 font-mono font-semibold">
                {draft.mode === 'wall' ? `${draft.length.toFixed(2)}m Wall Takeoff` : `${draft.area.toFixed(2)}m² Area`}
              </span>
            ) : selectedEntity ? (
              <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-[10px] text-cyan-300 font-mono">
                {selectedEntity.type}
              </span>
            ) : null}
          </div>

          {/* Activity & Priority Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                Activity <span className="text-rose-400">*</span>
              </label>
              <select
                value={activity}
                onChange={(e) => {
                  setActivity(e.target.value);
                  const match = RECTIFICATION_ACTIVITIES.find((a) => a.id === e.target.value);
                  if (match) setConcernedEngineer(match.defaultEngineer);
                }}
                className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100 focus:outline-hidden focus:border-rose-500"
              >
                {RECTIFICATION_ACTIVITIES.map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                Priority / Severity
              </label>
              <div className="flex gap-1.5">
                {(['Minor', 'Moderate', 'Critical'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPriority(lvl)}
                    className={`flex-1 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                      priority === lvl
                        ? lvl === 'Critical'
                          ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                          : lvl === 'Moderate'
                          ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                          : 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                        : 'border-neutral-800 bg-neutral-800/60 text-neutral-400 hover:bg-neutral-800'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Complaint or Rectification Work Description */}
          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              Complaint or Rectification Work <span className="text-rose-400">*</span>
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the defect, defect location, or rectification required on site (e.g. Uneven wall plastering, joint mortar missing in block work, honeycombing near column junction)..."
              className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100 placeholder:text-neutral-500 focus:outline-hidden focus:border-rose-500"
            />
          </div>

          {/* Concerned Engineer Dropdown */}
          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              Concerned Engineer <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <select
                value={concernedEngineer}
                onChange={(e) => setConcernedEngineer(e.target.value)}
                className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100 focus:outline-hidden focus:border-rose-500"
              >
                <option value="">Select concerned engineer...</option>
                {CONTRACTOR_ENGINEERS.map((eng) => (
                  <option key={eng.name} value={`${eng.name} (${eng.role})`}>
                    {eng.level}. {eng.name} — {eng.role}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Attach Photo (Before Photo) */}
          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              Attach Defect Photo (Site Evidence)
            </label>

            {beforePhoto ? (
              <div className="relative rounded-lg border border-neutral-700 overflow-hidden bg-neutral-950 p-2 flex items-center gap-3">
                <img
                  src={beforePhoto}
                  alt="Defect preview"
                  className="w-16 h-16 object-cover rounded-md border border-neutral-800 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <span className="text-neutral-200 font-medium text-xs block truncate">
                    {photoFileName || 'Defect_Photo.jpg'}
                  </span>
                  <span className="text-neutral-500 text-[10px] block mt-0.5">Photo attached successfully</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBeforePhoto(undefined);
                    setPhotoFileName('');
                  }}
                  className="p-1.5 text-neutral-400 hover:text-rose-400 rounded-md hover:bg-neutral-800 transition-colors"
                  title="Remove photo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-4 border border-dashed border-neutral-700 hover:border-rose-500/60 rounded-lg bg-neutral-950/60 cursor-pointer transition-colors group">
                <div className="flex items-center gap-2 text-neutral-400 group-hover:text-rose-400">
                  <Camera className="w-5 h-5" />
                  <span className="font-medium text-xs">Click to take photo or upload site picture</span>
                </div>
                <span className="text-[10px] text-neutral-500 mt-1">PNG, JPG, WEBP up to 12 MB</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Footer Submit Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-neutral-700 text-neutral-300 hover:bg-neutral-800 transition-colors text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-rose-950"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Raise Ticket</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
