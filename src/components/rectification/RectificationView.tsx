import React, { useState } from 'react';
import {
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  Camera,
  Upload,
  User,
  Building,
  Layers,
  Filter,
  Search,
  Check,
  ChevronRight,
  ExternalLink,
  Plus,
  Eye,
  X,
  FileCheck2,
  HardHat,
  Paintbrush,
  Sparkles,
  Zap,
  Wind,
  Droplets,
  Boxes,
  Maximize2,
} from 'lucide-react';
import { Project, RectificationTicket, Floor } from '../../types/project';

interface RectificationViewProps {
  project: Project;
  onNavigateToCadForRectification: (activity: string, floorId?: string) => void;
  onUpdateTickets: (updatedTickets: RectificationTicket[]) => void;
  onViewTicketOnCad?: (ticket: RectificationTicket) => void;
}

export const ACTIVITY_BOXES = [
  { id: 'Block work', label: 'Block work', icon: Boxes, category: 'Masonry' },
  { id: 'Internal Plaster', label: 'Internal Plaster', icon: Paintbrush, category: 'Finishes' },
  { id: 'External Plaster', label: 'External Plaster', icon: Paintbrush, category: 'Finishes' },
  { id: 'Ceiling Plaster', label: 'Ceiling Plaster', icon: Paintbrush, category: 'Finishes' },
  { id: 'Wall Care Putty', label: 'Wall Care Putty', icon: Sparkles, category: 'Finishes' },
  { id: 'Painting', label: 'Painting', icon: Paintbrush, category: 'Finishes' },
  { id: 'Floor Tile', label: 'Tile Flooring', icon: Layers, category: 'Flooring' },
  { id: 'Corridor Granite', label: 'Granite Flooring', icon: Layers, category: 'Flooring' },
  { id: 'Waterproofing', label: 'Waterproofing', icon: Droplets, category: 'Waterproofing' },
  { id: 'Concrete', label: 'Concrete / RCC', icon: HardHat, category: 'Structural' },
  { id: 'Electrical', label: 'Electrical', icon: Zap, category: 'MEP' },
  { id: 'HVAC', label: 'HVAC Ducting', icon: Wind, category: 'MEP' },
  { id: 'Plumbing', label: 'Plumbing', icon: Droplets, category: 'MEP' },
  { id: 'Door and Window Fixing', label: 'Doors & Windows', icon: Building, category: 'Joinery' },
] as const;

export const RectificationView: React.FC<RectificationViewProps> = ({
  project,
  onNavigateToCadForRectification,
  onUpdateTickets,
  onViewTicketOnCad,
}) => {
  const tickets: RectificationTicket[] = project.rectificationTickets || [];
  const [selectedActivity, setSelectedActivity] = useState<string | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Open' | 'Completed'>('all');
  const [floorFilter, setFloorFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Resolution modal state
  const [resolvingTicket, setResolvingTicket] = useState<RectificationTicket | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<string | undefined>(undefined);
  const [afterPhotoName, setAfterPhotoName] = useState('');
  const [resolutionRemarks, setResolutionRemarks] = useState('');
  const [resolvedBy, setResolvedBy] = useState('');
  const [resolutionError, setResolutionError] = useState<string | null>(null);

  // Photo viewer modal state
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  // Compute counts
  const totalTickets = tickets.length;
  const openTickets = tickets.filter((t) => t.status === 'Open').length;
  const completedTickets = tickets.filter((t) => t.status === 'Completed').length;

  // Filtered tickets
  const filteredTickets = tickets.filter((ticket) => {
    if (selectedActivity !== 'all' && ticket.activity !== selectedActivity) return false;
    if (statusFilter !== 'all' && ticket.status !== statusFilter) return false;
    if (floorFilter !== 'all' && ticket.floorId !== floorFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        ticket.id.toLowerCase().includes(q) ||
        ticket.activity.toLowerCase().includes(q) ||
        ticket.description.toLowerCase().includes(q) ||
        ticket.concernedEngineer.toLowerCase().includes(q) ||
        ticket.floorName.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const handleAfterPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 12 * 1024 * 1024) {
      setResolutionError('Photo size must be less than 12 MB.');
      return;
    }

    setAfterPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setAfterPhoto(reader.result as string);
      setResolutionError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleCompleteTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket) return;

    if (!resolutionRemarks.trim()) {
      setResolutionError('Please enter resolution remarks describing the rectification work done.');
      return;
    }

    const updated = tickets.map((t) => {
      if (t.id === resolvingTicket.id) {
        return {
          ...t,
          status: 'Completed' as const,
          afterPhoto: afterPhoto || t.afterPhoto,
          resolvedRemarks: resolutionRemarks.trim(),
          resolvedBy: resolvedBy || t.concernedEngineer,
          resolvedAt: new Date().toISOString(),
        };
      }
      return t;
    });

    onUpdateTickets(updated);
    setResolvingTicket(null);
    setAfterPhoto(undefined);
    setAfterPhotoName('');
    setResolutionRemarks('');
    setResolvedBy('');
    setResolutionError(null);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-neutral-950 text-neutral-100 text-xs">
      {/* Top Header */}
      <div className="p-4 border-b border-neutral-800 bg-neutral-900/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-rose-500/20 text-rose-400 rounded-xl border border-rose-500/30">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-neutral-100">Rectification & Quality Snagging</h2>
              <span className="px-2 py-0.5 rounded-full bg-rose-950/80 border border-rose-800/80 text-[10px] text-rose-300 font-mono">
                Site Quality Compliance
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              Select an activity square below to pick elements on CAD drawings, raise tickets, and resolve site snags.
            </p>
          </div>
        </div>

        {/* Global Stats Strip */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900">
            <span className="text-neutral-400 text-[11px]">Total Tickets:</span>
            <span className="font-mono font-semibold text-neutral-200">{totalTickets}</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 text-rose-300">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-[11px]">Open Complaints:</span>
            <span className="font-mono font-bold text-rose-400">{openTickets}</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-[11px]">Rectified:</span>
            <span className="font-mono font-bold text-emerald-400">{completedTickets}</span>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* SECTION 1: Square Shape Activity Boxes Grid */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                Activities & Work Categories
              </span>
              <span className="text-[11px] text-neutral-500">
                (Click any activity to view tickets or select elements on CAD)
              </span>
            </div>
            {selectedActivity !== 'all' && (
              <button
                onClick={() => setSelectedActivity('all')}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 underline"
              >
                Clear activity filter (show all)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {ACTIVITY_BOXES.map((act) => {
              const Icon = act.icon;
              const isSelected = selectedActivity === act.id;
              // Open tickets count for this specific activity
              const openCount = tickets.filter((t) => t.activity === act.id && t.status === 'Open').length;
              const resolvedCount = tickets.filter((t) => t.activity === act.id && t.status === 'Completed').length;
              const totalCount = openCount + resolvedCount;

              return (
                <div
                  key={act.id}
                  onClick={() => setSelectedActivity(isSelected ? 'all' : act.id)}
                  className={`aspect-square flex flex-col justify-between p-3 rounded-xl border relative cursor-pointer transition-all duration-200 select-none group ${
                    isSelected
                      ? 'border-cyan-500 bg-neutral-900 shadow-lg shadow-cyan-950/50 ring-1 ring-cyan-500/50'
                      : openCount > 0
                      ? 'border-rose-500/40 bg-neutral-900/90 hover:border-rose-500/70 hover:bg-neutral-900'
                      : 'border-neutral-800 bg-neutral-900/60 hover:border-neutral-700 hover:bg-neutral-900'
                  }`}
                >
                  {/* Small number notification on the rightmost corner */}
                  {openCount > 0 && (
                    <div
                      title={`${openCount} open rectification complaint${openCount === 1 ? '' : 's'}`}
                      className="absolute top-2.5 right-2.5 px-1.5 py-0.5 min-w-5 h-5 flex items-center justify-center rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold shadow-md shadow-rose-950 ring-2 ring-neutral-950 animate-pulse"
                    >
                      {openCount}
                    </div>
                  )}

                  {/* Top Icon */}
                  <div className="flex items-center justify-between">
                    <div
                      className={`p-2 rounded-lg border ${
                        openCount > 0
                          ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                          : isSelected
                          ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400'
                          : 'bg-neutral-800 border-neutral-700/60 text-neutral-400 group-hover:text-neutral-200'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>

                  {/* Bottom Text & Metrics */}
                  <div className="space-y-1">
                    <span
                      className={`block font-semibold text-xs leading-tight line-clamp-2 ${
                        isSelected ? 'text-cyan-300' : 'text-neutral-200 group-hover:text-white'
                      }`}
                    >
                      {act.label}
                    </span>

                    <div className="flex items-center justify-between text-[10px] font-mono">
                      {openCount > 0 ? (
                        <span className="text-rose-400 font-semibold">{openCount} Open</span>
                      ) : (
                        <span className="text-neutral-500">0 Open</span>
                      )}
                      {resolvedCount > 0 && (
                        <span className="text-emerald-400">✓ {resolvedCount}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action pill if activity selected */}
          {selectedActivity !== 'all' && (
            <div className="mt-3 p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl flex items-center justify-between flex-wrap gap-2 animate-fadeIn">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-cyan-400" />
                <span className="text-neutral-200 text-xs">
                  Active Category: <strong className="text-cyan-300">{selectedActivity}</strong>
                </span>
                <span className="text-neutral-400 text-[11px]">
                  — Open the CAD drawing to pick walls or elements and raise rectification tickets
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToCadForRectification(selectedActivity, floorFilter !== 'all' ? floorFilter : undefined)}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-md shadow-cyan-950"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Select on CAD Viewport</span>
              </button>
            </div>
          )}
        </div>

        {/* SECTION 2: Tickets Management & Audit Table */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-neutral-100">Rectification Tickets & Complaints</span>
              <span className="px-2 py-0.5 rounded-full bg-neutral-800 text-[11px] font-mono text-neutral-400">
                {filteredTickets.length} of {totalTickets}
              </span>
            </div>

            {/* Quick Action Button */}
            <button
              type="button"
              onClick={() => onNavigateToCadForRectification(selectedActivity !== 'all' ? selectedActivity : 'Block work')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-md shadow-rose-950"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Raise Ticket on CAD Drawing</span>
            </button>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Status Pills */}
            <div className="flex items-center bg-neutral-950 rounded-lg p-1 border border-neutral-800">
              {(
                [
                  { id: 'all', label: `All (${totalTickets})` },
                  { id: 'Open', label: `Open / Red (${openTickets})` },
                  { id: 'Completed', label: `Completed / Green (${completedTickets})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    statusFilter === tab.id
                      ? tab.id === 'Open'
                        ? 'bg-rose-500/20 text-rose-300 font-semibold'
                        : tab.id === 'Completed'
                        ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                        : 'bg-neutral-800 text-cyan-300 font-semibold'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Floor Filter */}
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="rounded-lg border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-neutral-200 text-xs focus:outline-hidden"
            >
              <option value="all">All Floors</option>
              {project.floors.map((floor) => (
                <option key={floor.id} value={floor.id}>
                  {floor.name}
                </option>
              ))}
            </select>

            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ticket ID, complaint, engineer, floor..."
                className="w-full rounded-lg border border-neutral-700 bg-neutral-800 pl-8 pr-3 py-1.5 text-neutral-200 placeholder:text-neutral-500 text-xs focus:outline-hidden"
              />
            </div>
          </div>

          {/* Tickets Cards List */}
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center bg-neutral-950/60 rounded-xl border border-neutral-800/80 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-neutral-300 font-medium">No rectification tickets found</p>
              <p className="text-neutral-500 text-[11px]">
                {statusFilter === 'Open'
                  ? 'Great job! There are no pending rectification complaints.'
                  : 'Select an activity above and click "Raise Ticket on CAD" to flag a defect on site.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => {
                const isOpen = ticket.status === 'Open';
                return (
                  <div
                    key={ticket.id}
                    className={`rounded-xl border p-4 transition-all duration-200 ${
                      isOpen
                        ? 'border-rose-500/40 bg-neutral-950 hover:border-rose-500/70 shadow-xs'
                        : 'border-emerald-500/30 bg-neutral-950 hover:border-emerald-500/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      {/* Ticket Header & Status Badge */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-neutral-200">{ticket.id}</span>
                          <span className="px-2 py-0.5 rounded-md bg-neutral-800 text-[10px] font-medium text-neutral-300">
                            {ticket.activity}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-neutral-800 text-[10px] font-mono text-neutral-400">
                            {ticket.floorName}
                          </span>
                          {ticket.priority && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                ticket.priority === 'Critical'
                                  ? 'bg-rose-950 border border-rose-800 text-rose-300'
                                  : ticket.priority === 'Moderate'
                                  ? 'bg-amber-950 border border-amber-800 text-amber-300'
                                  : 'bg-cyan-950 border border-cyan-800 text-cyan-300'
                              }`}
                            >
                              {ticket.priority}
                            </span>
                          )}

                          {/* Red vs Green Status Pill */}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                              isOpen
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'bg-rose-500' : 'bg-emerald-400'}`} />
                            {isOpen ? 'OPEN / PENDING RECTIFICATION' : 'COMPLETED / RECTIFIED'}
                          </span>
                        </div>

                        {/* Complaint Description */}
                        <p className="text-sm text-neutral-100 font-medium pt-1">{ticket.description}</p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2">
                        {onViewTicketOnCad && (
                          <button
                            type="button"
                            onClick={() => onViewTicketOnCad(ticket)}
                            className="px-2.5 py-1.5 rounded-md border border-neutral-700 hover:border-neutral-600 bg-neutral-850 text-neutral-300 hover:text-white transition-colors text-xs flex items-center gap-1"
                            title="Inspect on CAD Drawing"
                          >
                            <Compass className="w-3.5 h-3.5 text-cyan-400" />
                            <span>View on CAD</span>
                          </button>
                        )}

                        {isOpen && (
                          <button
                            type="button"
                            onClick={() => {
                              setResolvingTicket(ticket);
                              setResolvedBy(ticket.concernedEngineer);
                            }}
                            className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors flex items-center gap-1 shadow-sm shadow-emerald-950"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Rectify / Mark Done</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Metadata & Details Strip */}
                    <div className="mt-3 pt-3 border-t border-neutral-850 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] text-neutral-400">
                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-semibold">
                          Concerned Engineer
                        </span>
                        <span className="text-neutral-200 font-medium">{ticket.concernedEngineer}</span>
                      </div>

                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-semibold">
                          CAD Location Ref
                        </span>
                        <span className="text-neutral-300 font-mono truncate block" title={ticket.locationDetails}>
                          {ticket.locationDetails || 'Floor CAD element'}
                        </span>
                      </div>

                      <div>
                        <span className="text-neutral-500 block text-[10px] uppercase font-semibold">Raised On</span>
                        <span className="text-neutral-300">
                          {new Date(ticket.raisedAt).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Photos Preview Section (Before & After) */}
                    <div className="mt-3 pt-3 border-t border-neutral-850 flex items-center gap-4 flex-wrap">
                      {/* Before Photo */}
                      {ticket.beforePhoto && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: ticket.beforePhoto!,
                                title: `${ticket.id} — Defect / Complaint Photo (Before)`,
                              })
                            }
                            className="group relative w-14 h-14 rounded-lg overflow-hidden border border-rose-500/40 bg-neutral-900 shrink-0 cursor-pointer"
                          >
                            <img
                              src={ticket.beforePhoto}
                              alt="Before defect"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <Maximize2 className="w-3.5 h-3.5 text-white" />
                            </div>
                          </button>
                          <div>
                            <span className="text-rose-400 text-[10px] font-semibold uppercase block">
                              Before Photo
                            </span>
                            <span className="text-neutral-400 text-[11px]">Defect on site</span>
                          </div>
                        </div>
                      )}

                      {/* After Photo (if resolved) */}
                      {ticket.afterPhoto && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: ticket.afterPhoto!,
                                title: `${ticket.id} — Rectified Work Photo (After)`,
                              })
                            }
                            className="group relative w-14 h-14 rounded-lg overflow-hidden border border-emerald-500/40 bg-neutral-900 shrink-0 cursor-pointer"
                          >
                            <img
                              src={ticket.afterPhoto}
                              alt="After rectified"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <Maximize2 className="w-3.5 h-3.5 text-white" />
                            </div>
                          </button>
                          <div>
                            <span className="text-emerald-400 text-[10px] font-semibold uppercase block">
                              After Photo
                            </span>
                            <span className="text-neutral-400 text-[11px]">Rectified proof</span>
                          </div>
                        </div>
                      )}

                      {/* Resolution details if completed */}
                      {!isOpen && ticket.resolvedRemarks && (
                        <div className="flex-1 bg-emerald-950/30 border border-emerald-500/20 rounded-lg p-2.5 text-[11px]">
                          <span className="text-emerald-300 font-semibold block text-[10px] uppercase">
                            Resolution Remarks
                          </span>
                          <span className="text-neutral-200">{ticket.resolvedRemarks}</span>
                          {ticket.resolvedAt && (
                            <span className="text-neutral-400 text-[10px] block mt-0.5 font-mono">
                              Rectified at {new Date(ticket.resolvedAt).toLocaleDateString()} by {ticket.resolvedBy}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RESOLVE TICKET MODAL */}
      {resolvingTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="bg-neutral-900 border border-emerald-500/40 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden text-xs text-neutral-100">
            <div className="p-4 bg-gradient-to-r from-emerald-950/80 to-neutral-900 border-b border-emerald-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-semibold text-emerald-100">
                    Rectify & Complete Ticket: {resolvingTicket.id}
                  </h3>
                  <p className="text-[11px] text-emerald-300/70">
                    Upload after photo as proof of rectification to turn ticket green
                  </p>
                </div>
              </div>
              <button
                onClick={() => setResolvingTicket(null)}
                className="p-1 text-neutral-400 hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCompleteTicket} className="p-4 space-y-3.5">
              {resolutionError && (
                <div className="p-2 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
                  {resolutionError}
                </div>
              )}

              <div className="p-2.5 rounded bg-neutral-950 border border-neutral-800 text-[11px] space-y-1">
                <div className="flex justify-between text-neutral-400">
                  <span>Activity:</span>
                  <span className="font-semibold text-neutral-200">{resolvingTicket.activity}</span>
                </div>
                <div className="flex justify-between text-neutral-400">
                  <span>Location:</span>
                  <span className="font-mono text-neutral-200">{resolvingTicket.locationDetails}</span>
                </div>
                <div className="text-neutral-300 pt-1 border-t border-neutral-850">
                  <span className="text-neutral-400">Complaint: </span>
                  {resolvingTicket.description}
                </div>
              </div>

              {/* Upload After Photo */}
              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                  Upload After Photo (Rectified Proof)
                </label>
                {afterPhoto ? (
                  <div className="relative rounded-lg border border-neutral-700 overflow-hidden bg-neutral-950 p-2 flex items-center gap-3">
                    <img
                      src={afterPhoto}
                      alt="After preview"
                      className="w-14 h-14 object-cover rounded-md border border-neutral-800 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-neutral-200 font-medium text-xs block truncate">
                        {afterPhotoName || 'Rectified_Photo.jpg'}
                      </span>
                      <span className="text-emerald-400 text-[10px] block mt-0.5">After photo attached</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAfterPhoto(undefined);
                        setAfterPhotoName('');
                      }}
                      className="p-1.5 text-neutral-400 hover:text-rose-400 rounded-md"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-3.5 border border-dashed border-neutral-700 hover:border-emerald-500/60 rounded-lg bg-neutral-950/60 cursor-pointer transition-colors group">
                    <div className="flex items-center gap-2 text-neutral-400 group-hover:text-emerald-400">
                      <Camera className="w-4 h-4" />
                      <span className="font-medium text-xs">Take or upload rectified work photo</span>
                    </div>
                    <span className="text-[10px] text-neutral-500 mt-0.5">PNG, JPG, WEBP up to 12 MB</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleAfterPhotoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Resolution Remarks */}
              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                  Rectification Remarks <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={3}
                  value={resolutionRemarks}
                  onChange={(e) => setResolutionRemarks(e.target.value)}
                  placeholder="Describe the rectification work completed (e.g. Mortar joints raked out and filled with 1:3 mortar, wall plaster straightened with aluminum straight edge, cured)..."
                  className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100 placeholder:text-neutral-500 focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              {/* Resolved By */}
              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                  Resolved By Engineer
                </label>
                <input
                  type="text"
                  value={resolvedBy}
                  onChange={(e) => setResolvedBy(e.target.value)}
                  placeholder="Engineer name..."
                  className="w-full rounded-md border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-neutral-100 focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setResolvingTicket(null)}
                  className="px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-950"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark as Completed (Turn Green)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL PHOTO LIGHTBOX MODAL */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-xs p-4 cursor-zoom-out"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-3xl max-h-[90vh] bg-neutral-900 border border-neutral-700 rounded-xl overflow-hidden flex flex-col cursor-default"
          >
            <div className="p-3 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <span className="font-semibold text-xs text-neutral-200">{previewPhoto.title}</span>
              <button
                onClick={() => setPreviewPhoto(null)}
                className="p-1 text-neutral-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 flex items-center justify-center overflow-auto max-h-[80vh]">
              <img
                src={previewPhoto.url}
                alt="Enlarged site evidence"
                className="max-h-[75vh] w-auto object-contain rounded-md"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
