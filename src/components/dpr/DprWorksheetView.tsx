const getLocalDate = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};
import React, { useState, useMemo } from 'react';
import { ConstructionActivityType, DPRRecord, FINISHING_ACTIVITY_SEQUENCE, Project, WorkArea } from '../../types/project';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Plus,
  Search,
  Trash2,
  Edit2,
  Check,
  X,
  Layers,
  Building,
  TrendingUp,
} from 'lucide-react';

interface DprWorksheetViewProps {
  project: Project;
  workArea: WorkArea;
  dateFilter: string;
  onDateFilterChange: (date: string) => void;
  onUpdateDprRecords: (updatedRecords: DPRRecord[]) => void;
  onSelectFloor?: (floorId: string) => void;
}

const WORK_AREA_LABELS: Record<WorkArea, string> = {
  rcc: 'RCC',
  finishing: 'Finishing Work',
  electrical: 'Electrical',
  hvac: 'HVAC',
};

export const DprWorksheetView: React.FC<DprWorksheetViewProps> = ({
  project,
  workArea,
  dateFilter,
  onDateFilterChange,
  onUpdateDprRecords,
  onSelectFloor,
}) => {
  const [floorFilter, setFloorFilter] = useState<string>('ALL');
  const [activityFilter, setActivityFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Editing state
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
    const [editDate, setEditDate] = useState('');
  const [editQuantity, setEditQuantity] = useState<number>(0);
  const [editRemarks, setEditRemarks] = useState<string>('');
  const [editStatus, setEditStatus] = useState<DPRRecord['status']>('Completed');

  // Manual Add Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [newDate, setNewDate] = useState(getLocalDate());
  const [newFloorId, setNewFloorId] = useState(project.floors[0]?.id || '');
  const [newElementId, setNewElementId] = useState('');
  const [newGridAxis, setNewGridAxis] = useState('');
  const [newElementName, setNewElementName] = useState('');
  const [newActivity, setNewActivity] = useState<ConstructionActivityType>('Brickwork');
  const [newQuantity, setNewQuantity] = useState<number>(1.0);
  const [newUnit, setNewUnit] = useState<'m' | 'm²' | 'm³' | 'kg'>('m³');
  const [newRemarks, setNewRemarks] = useState('');
  const [gridAxisDrafts, setGridAxisDrafts] = useState<Record<string, string>>({});

  const isRccWorksheet = workArea === 'rcc';
  const tableColumnCount = isRccWorksheet ? 11 : 13;

  // Filtered Records
  const filteredRecords = useMemo(() => {
    return project.dprRecords.filter((rec) => {
      if (dateFilter && rec.date !== dateFilter) return false;
      if (floorFilter !== 'ALL' && rec.floorId !== floorFilter) return false;
      if (activityFilter !== 'ALL' && rec.activity !== activityFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matches =
          rec.elementId.toLowerCase().includes(q) ||
          rec.elementName.toLowerCase().includes(q) ||
          rec.remarks.toLowerCase().includes(q) ||
          rec.activity.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [project.dprRecords, dateFilter, floorFilter, activityFilter, searchQuery]);

  const orderedFloorGroups = useMemo(() => {
    const recordsByFloor = new Map<string, DPRRecord[]>();
    filteredRecords.forEach((record) => {
      const floorRecords = recordsByFloor.get(record.floorId) || [];
      floorRecords.push(record);
      recordsByFloor.set(record.floorId, floorRecords);
    });

    const groups = project.floors
      .slice()
      .sort((a, b) => a.levelNumber - b.levelNumber || a.name.localeCompare(b.name))
      .flatMap((floor) => {
        const records = recordsByFloor.get(floor.id) || [];
        recordsByFloor.delete(floor.id);
        return records.length ? [{ floorId: floor.id, floorName: floor.name, records }] : [];
      });

    recordsByFloor.forEach((records, floorId) => {
      if (records.length) {
        groups.push({ floorId, floorName: records[0].floorName, records });
      }
    });

    return groups;
  }, [filteredRecords, project.floors]);

  const orderedRows = useMemo(() => {
    let index = 0;
    return orderedFloorGroups.flatMap((group) =>
      group.records.map((rec, groupIndex) => ({
        rec,
        index: index++,
        isFirstInFloor: groupIndex === 0,
        floorName: group.floorName,
        floorEntryCount: group.records.length,
      }))
    );
  }, [orderedFloorGroups]);

  // Aggregate Metrics
  const activityTotals = useMemo(() => {
    const totals: Record<string, { qty: number; unit: string }> = {};
    filteredRecords.forEach((r) => {
      if (!totals[r.activity]) {
        totals[r.activity] = { qty: 0, unit: r.unit };
      }
      totals[r.activity].qty += r.quantity;
    });
    return totals;
  }, [filteredRecords]);
  const activitySummaryRows = Object.entries(activityTotals).sort(([activityA], [activityB]) => {
    const sequenceA = FINISHING_ACTIVITY_SEQUENCE.findIndex((item) => item.value === activityA);
    const sequenceB = FINISHING_ACTIVITY_SEQUENCE.findIndex((item) => item.value === activityB);
    if (sequenceA >= 0 && sequenceB >= 0) return sequenceA - sequenceB;
    if (sequenceA >= 0) return -1;
    if (sequenceB >= 0) return 1;
    return activityA.localeCompare(activityB);
  });

  const activityDisplayName = (activity: string) =>
    FINISHING_ACTIVITY_SEQUENCE.find((item) => item.value === activity)?.label || activity;

  // Handlers
  const handleDelete = (id: string) => {
    if (confirm('Delete this DPR worksheet entry?')) {
      const updated = project.dprRecords.filter((r) => r.id !== id);
      onUpdateDprRecords(updated);
    }
  };

  const handleStartEdit = (rec: DPRRecord) => {
    setEditingRecordId(rec.id);
      setEditDate(rec.date);
    setEditQuantity(rec.quantity);
    setEditRemarks(rec.remarks);
    setEditStatus(rec.status);
  };

  const handleSaveEdit = (id: string) => {
    const updated = project.dprRecords.map((r) => {
      if (r.id === id) {
        return {
          ...r,
                    date: editDate,
          quantity: Number(editQuantity),
          remarks: editRemarks,
          status: editStatus,
        };
      }
      return r;
    });
    onUpdateDprRecords(updated);
    setEditingRecordId(null);
  };

  const handleAddManualEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenFloor = project.floors.find((f) => f.id === newFloorId) || project.floors[0];

    const newRecord: DPRRecord = {
      slNo: project.dprRecords.length + 1,
      id: `dpr_manual_${Date.now()}`,
      workArea,
      date: newDate,
      projectId: project.id,
      projectName: project.name,
      floorId: chosenFloor?.id || 'flr_0',
      floorName: chosenFloor?.name || 'General Site',
      elementId: isRccWorksheet ? `RCC-${Date.now()}` : newElementId.trim() || 'SITE-GEN',
      gridAxis: isRccWorksheet ? newGridAxis.trim() : undefined,
      elementName: newElementName.trim() || `${newActivity} activity`,
      activity: newActivity,
      quantity: Number(newQuantity) || 0,
      unit: newUnit,
      calculatedFromCad: false,
      remarks: newRemarks.trim() || 'Manual site log entry',
      status: 'In Progress',
      engineerName: project.siteEngineer,
    };

    onUpdateDprRecords([newRecord, ...project.dprRecords]);
    setIsAddModalOpen(false);
    setNewElementId('');
    setNewGridAxis('');
    setNewElementName('');
    setNewRemarks('');
  };

  const handleSaveGridAxis = (recordId: string) => {
    const updatedRecords = project.dprRecords.map((record) =>
      record.id === recordId
        ? { ...record, gridAxis: (gridAxisDrafts[recordId] ?? record.gridAxis ?? '').trim() }
        : record
    );
    onUpdateDprRecords(updatedRecords);
    setGridAxisDrafts((drafts) => {
      const next = { ...drafts };
      delete next[recordId];
      return next;
    });
  };

  const handleExportPdf = () => {
    void import('../../utils/pdfExport').then(({ generateDprPdf }) => generateDprPdf({
      project,
      records: filteredRecords,
      reportTitle: 'DAILY PROGRESS REPORT (DPR) WORKSHEET',
      floorFilter: floorFilter === 'ALL' ? undefined : project.floors.find((f) => f.id === floorFilter)?.name,
      activityFilter: activityFilter === 'ALL' ? undefined : activityFilter,
    }));
  };

  const handleExportCsv = () => {
    void import('../../utils/csvExport').then(({ exportDprToCsv }) =>
      exportDprToCsv(project, filteredRecords, 'DPR_Worksheet')
    );
  };

  const handleClearEntries = () => {
    onUpdateDprRecords([]);
    setIsClearConfirmOpen(false);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-hidden text-xs">
      {/* Top Header Bar */}
      <div className="px-4 sm:px-6 py-4 bg-neutral-900 border-b border-neutral-800 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-semibold text-neutral-100">{WORK_AREA_LABELS[workArea]} · Daily Progress Reporting (DPR) Worksheet</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Project: <span className="text-neutral-200">{project.name}</span>
            <span className="mx-2 text-neutral-600">·</span>
            Code: <span className="font-mono text-cyan-400">{project.code}</span>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsClearConfirmOpen(true)}
            disabled={project.dprRecords.length === 0}
            className="flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear Entries</span>
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md font-medium transition-colors"
          >
            <Plus className="w-4 h-4 text-cyan-400" />
            <span>Add Manual Entry</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md font-medium transition-colors"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handleExportPdf}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold rounded-md transition-colors shadow-sm"
          >
            <FileText className="w-4 h-4" />
            <span>Export DPR PDF</span>
          </button>
        </div>
      </div>

      {/* Aggregate KPI Strip */}
      <div className="px-4 sm:px-6 py-3 bg-neutral-950 border-b border-neutral-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-2.5 bg-neutral-900/60 border border-neutral-800 rounded">
          <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Total Entries</span>
          <span className="text-lg font-bold font-mono text-neutral-100 tabular-nums">
            {filteredRecords.length}
          </span>
        </div>
        {activitySummaryRows.map(([activity, total], index) => {
          const valueColors = ['text-amber-400', 'text-cyan-400', 'text-emerald-400', 'text-indigo-400', 'text-pink-400', 'text-sky-400'];
          return (
            <div key={activity} className="min-w-0 rounded border border-neutral-800 bg-neutral-900/60 p-2.5" title={`${activityDisplayName(activity)} total`}>
              <span className="block truncate text-[10px] uppercase tracking-wider text-neutral-400">{activityDisplayName(activity)}</span>
              <span className={`font-mono text-lg font-bold tabular-nums ${valueColors[index % valueColors.length]}`}>
                {total.qty.toFixed(2)} {total.unit}
              </span>
            </div>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="px-4 sm:px-6 py-2.5 bg-neutral-900 border-b border-neutral-800 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Date Filter */}
          <div className="flex items-center gap-1.5 bg-neutral-950 px-2.5 py-1 rounded border border-neutral-800">
            <Calendar className="w-3.5 h-3.5 text-neutral-400" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => onDateFilterChange(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden cursor-pointer"
            />
            {dateFilter && (
              <button onClick={() => onDateFilterChange('')} className="text-neutral-500 hover:text-neutral-300">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Floor Filter */}
          <div className="flex items-center gap-1.5 bg-neutral-950 px-2.5 py-1 rounded border border-neutral-800">
            <Building className="w-3.5 h-3.5 text-neutral-400" />
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden cursor-pointer"
            >
              <option value="ALL">All Floors</option>
              {project.floors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Activity Filter */}
          <div className="flex items-center gap-1.5 bg-neutral-950 px-2.5 py-1 rounded border border-neutral-800">
            <TrendingUp className="w-3.5 h-3.5 text-neutral-400" />
            <select
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden cursor-pointer"
            >
              <option value="ALL">All Activities</option>
              {FINISHING_ACTIVITY_SEQUENCE.map((activity) => (
                <option key={activity.value} value={activity.value}>{activity.label}</option>
              ))}
              <option disabled>──────────</option>
              <option value="Internal Plaster">Internal Plaster (Legacy)</option>
              <option value="Flooring">Flooring / Screed (Legacy)</option>
              <option value="Concrete">Concrete</option>
              <option value="Slab Concrete">Slab Concrete</option>
              <option value="Bars Used">Bars Used</option>
              <option value="Shuttering">Shuttering</option>
            </select>
          </div>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-2.5" />
          <input
            type="text"
            placeholder="Search element ID, name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 text-xs focus:outline-hidden focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Main Table View */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-neutral-900/90 sticky top-0 z-10 border-b border-neutral-800 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
            <tr>
              <th className="py-2.5 px-4 w-12 text-center">Sl.</th>
              <th className="py-2.5 px-3 w-28">Date</th>
              <th className="py-2.5 px-3 w-36">Floor</th>
              {!isRccWorksheet && <th className="py-2.5 px-3 w-28">Element ID</th>}
              <th className="py-2.5 px-3">Element Description</th>
              <th className="py-2.5 px-3 w-32">Activity</th>
              <th className="py-2.5 px-3 w-24 text-right">Quantity</th>
              <th className="py-2.5 px-2 w-16 text-center">Unit</th>
              <th className="py-2.5 px-3 w-28">{isRccWorksheet ? 'Grid-Axis' : 'Source'}</th>
              <th className="py-2.5 px-3 w-32">Subcontractor</th>
              {!isRccWorksheet && <th className="py-2.5 px-3">Remarks</th>}
              <th className="py-2.5 px-3 w-24">Status</th>
              {!isRccWorksheet && <th className="py-2.5 px-3 w-20 text-center">Actions</th>}
              {isRccWorksheet && <th className="py-2.5 px-3">Remarks</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800/60 font-mono text-xs">
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={tableColumnCount} className="py-12 text-center text-neutral-500 font-sans">
                  No DPR records match current filters. Use the Completed work takeoff to calculate quantities or click Add Manual Entry.
                </td>
              </tr>
            ) : (
              orderedRows.map(({ rec, index, isFirstInFloor, floorName, floorEntryCount }) => {
                const isEditing = editingRecordId === rec.id;

                return (
                  <React.Fragment key={rec.id}>
                  {isFirstInFloor && (
                    <tr className="bg-neutral-900/80 border-y border-neutral-800">
                      <td colSpan={tableColumnCount} className="px-4 py-2 font-sans text-xs font-semibold text-cyan-300">
                        {floorName}<span className="ml-2 font-normal text-neutral-500">{floorEntryCount} {floorEntryCount === 1 ? 'entry' : 'entries'}</span>
                      </td>
                    </tr>
                  )}
                  <tr className="hover:bg-neutral-900/40 transition-colors group">
                    <td className="py-2.5 px-4 text-center text-neutral-500 tabular-nums">
                      {index + 1}
                    </td>

                    <td className="py-2.5 px-3 text-neutral-300 font-sans tabular-nums whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="date"
                          value={editDate}
                          onChange={(event) => setEditDate(event.target.value)}
                          className="w-32 rounded border border-cyan-500 bg-neutral-950 px-1.5 py-1 text-xs text-neutral-100"
                        />
                      ) : rec.date}
                    </td>

                    <td className="py-2.5 px-3 text-neutral-300 font-sans truncate max-w-[140px]">
                      {rec.floorName}
                    </td>

                    {!isRccWorksheet && <td className="py-2.5 px-3 font-semibold text-cyan-400">{rec.elementId}</td>}

                    <td className="py-2.5 px-3 text-neutral-200 font-sans truncate max-w-[200px]" title={rec.elementName}>
                      {rec.elementName}
                    </td>

                    <td className="py-2.5 px-3 font-sans text-neutral-200">
                      {rec.activity}
                    </td>

                    <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editQuantity}
                          onChange={(e) => setEditQuantity(parseFloat(e.target.value) || 0)}
                          className="w-20 px-1.5 py-0.5 bg-neutral-950 border border-cyan-500 rounded text-right font-mono text-xs text-neutral-100"
                        />
                      ) : (
                        <span className="text-amber-400">
                          {rec.quantity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-2 text-center text-neutral-400">
                      {rec.unit}
                    </td>

                    <td className="py-2.5 px-3 font-sans">
                      {isRccWorksheet ? (
                        <input
                          type="text"
                          aria-label={`Grid-Axis for ${rec.elementName}`}
                          value={gridAxisDrafts[rec.id] ?? rec.gridAxis ?? ''}
                          onChange={(event) => setGridAxisDrafts((drafts) => ({ ...drafts, [rec.id]: event.target.value }))}
                          onBlur={() => handleSaveGridAxis(rec.id)}
                          placeholder="e.g. A-1"
                          className="w-24 rounded border border-neutral-700 bg-neutral-950 px-1.5 py-1 text-[11px] text-neutral-200 placeholder:text-neutral-600 focus:border-cyan-500 focus:outline-hidden"
                        />
                      ) : (
                        <span className="text-[11px] text-neutral-400">{rec.calculatedFromCad ? 'CAD Derived' : 'Site Input'}</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 font-sans text-neutral-300">
                      {rec.subcontractorName || '-'}
                    </td>

                    {!isRccWorksheet && <td className="py-2.5 px-3 font-sans text-neutral-400 truncate max-w-[220px]" title={rec.remarks}>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editRemarks}
                          onChange={(e) => setEditRemarks(e.target.value)}
                          className="w-full px-1.5 py-0.5 bg-neutral-950 border border-cyan-500 rounded font-sans text-xs text-neutral-100"
                        />
                      ) : (
                        rec.remarks || '-'
                      )}
                    </td>}

                    <td className="py-2.5 px-3 font-sans">
                      {isEditing ? (
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as any)}
                          className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-xs text-neutral-200"
                        >
                          <option value="Not Started">Not Started</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Verified">Verified</option>
                        </select>
                      ) : (
                        <span className="text-xs text-neutral-300">
                          {rec.status}
                        </span>
                      )}
                    </td>

                    {!isRccWorksheet && <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {isEditing ? (
                          <>
                            <button
                              onClick={() => handleSaveEdit(rec.id)}
                              className="p-1 text-emerald-400 hover:text-emerald-300"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingRecordId(null)}
                              className="p-1 text-neutral-500 hover:text-neutral-300"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => handleStartEdit(rec)}
                              className="p-1 text-neutral-400 hover:text-neutral-100 transition-colors"
                              title="Edit Entry"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(rec.id)}
                              className="p-1 text-neutral-400 hover:text-rose-400 transition-colors"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>}
                    {isRccWorksheet && (
                      <td className="py-2.5 px-3 font-sans text-neutral-400 truncate max-w-[220px]" title={rec.remarks}>
                        {rec.remarks || '-'}
                      </td>
                    )}
                  </tr>
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {isClearConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
            <div className="border-b border-neutral-800 bg-neutral-950 px-5 py-4">
              <h3 className="text-sm font-semibold text-neutral-100">Clear DPR Worksheet Entries?</h3>
            </div>
            <div className="space-y-4 p-5 text-xs text-neutral-300">
              <p>This will permanently remove all {project.dprRecords.length} {WORK_AREA_LABELS[workArea]} DPR records for {project.name}. Records for the other work areas will remain.</p>
              <div className="flex justify-end gap-2 border-t border-neutral-800 pt-3">
                <button type="button" onClick={() => setIsClearConfirmOpen(false)} className="rounded px-3 py-2 text-neutral-300 hover:bg-neutral-800">Cancel</button>
                <button type="button" onClick={handleClearEntries} className="rounded bg-rose-500 px-3 py-2 font-semibold text-white hover:bg-rose-400">Delete all entries</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950">
              <h3 className="text-sm font-semibold text-neutral-100">Add Manual DPR Worksheet Entry</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-neutral-400 hover:text-neutral-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualEntry} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Floor</label>
                  <select
                    value={newFloorId}
                    onChange={(e) => setNewFloorId(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200"
                  >
                    {project.floors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">{isRccWorksheet ? 'Grid-Axis' : 'Element ID'}</label>
                  <input
                    type="text"
                    required
                    placeholder={isRccWorksheet ? 'e.g. A-1' : 'e.g. WAL-EXT-05'}
                    value={isRccWorksheet ? newGridAxis : newElementId}
                    onChange={(e) => isRccWorksheet ? setNewGridAxis(e.target.value) : setNewElementId(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Activity</label>
                  <select
                    value={newActivity}
                    onChange={(e) => {
                      const act = e.target.value as ConstructionActivityType;
                      setNewActivity(act);
                      if (act === 'Concrete' || act === 'Slab Concrete' || act === 'Brickwork') {
                        setNewUnit('m³');
                      } else if (act === 'Bars Used') {
                        setNewUnit('kg');
                      } else if (act === 'Door and Window Fixing') {
                        setNewUnit('m');
                      } else {
                        setNewUnit('m²');
                      }
                    }}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200"
                  >
                    {FINISHING_ACTIVITY_SEQUENCE.map((activity) => (
                      <option key={activity.value} value={activity.value}>{activity.label}</option>
                    ))}
                    <option disabled>──────────</option>
                    <option value="Internal Plaster">Internal Plaster (Legacy)</option>
                    <option value="Flooring">Flooring / Screed (Legacy)</option>
                    <option value="Concrete">Concrete</option>
                    <option value="Slab Concrete">Slab Concrete</option>
                    <option value="Bars Used">Bars Used</option>
                    <option value="Shuttering">Shuttering</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 mb-1">Element Name / Description</label>
                <input
                  type="text"
                  placeholder="e.g. Master Bedroom Balcony Parapet Wall"
                  value={newElementName}
                  onChange={(e) => setNewElementName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">Quantity</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Unit</label>
                  <select
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value as any)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 font-mono"
                  >
                    {newActivity === 'Bars Used' ? (
                      <option value="kg">kg (Kilograms)</option>
                    ) : (
                      <>
                        <option value="m³">m³ (Cubic Meters)</option>
                        <option value="m²">m² (Square Meters)</option>
                        <option value="m">m (Linear Meters)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-neutral-400 mb-1">Remarks</label>
                <textarea
                  rows={2}
                  placeholder="Site conditions, mix ratios, inspections..."
                  value={newRemarks}
                  onChange={(e) => setNewRemarks(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 text-neutral-400 hover:text-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
