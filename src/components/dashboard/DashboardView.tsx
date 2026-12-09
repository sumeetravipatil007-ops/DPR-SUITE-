import React, { useMemo, useState } from 'react';
import { Project, WorkArea } from '../../types/project';
import { getProjectScopeTotals, getProjectWorkQuantities } from '../../utils/dprMetrics';
import {
  Building2,
  Calendar,
  Layers,
  TrendingUp,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  ArrowRight,
  HardHat,
  Ruler,
  FileText,
  Activity,
  X,
  Users,
  UserCheck,
  ShieldCheck,
  Briefcase,
  Radio,
  Phone,
  Mail,
  Award,
  ChevronRight,
  ClipboardList,
} from 'lucide-react';

interface DashboardViewProps {
  project: Project;
  allProjectsCount: number;
  activeWorkArea: WorkArea;
  onNavigate: (view: 'cad' | 'calculator' | 'dpr' | 'reports' | 'projects') => void;
  onSelectFloor: (floorId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  allProjectsCount,
  activeWorkArea,
  onNavigate,
  onSelectFloor,
}) => {
  const [isAllActivitiesOpen, setIsAllActivitiesOpen] = useState(false);
  const [engineerSearch, setEngineerSearch] = useState('');
  const [activeHierarchyLevel, setActiveHierarchyLevel] = useState<number | 'all'>('all');
  const metrics = useMemo(() => {
    const totalElements = project.floors.reduce((acc, f) => acc + f.elements.length, 0);

    return {
      ...getProjectWorkQuantities(project.dprRecords),
      totalElements,
    };
  }, [project]);

  const scopeTotals = useMemo(() => getProjectScopeTotals(project), [project]);

  const getProgress = (completed: number, scope: number | undefined, unit: string) => ({
    percentage: scope && scope > 0 ? `${((completed / scope) * 100).toFixed(1)}%` : '—%',
    fraction: scope && scope > 0
      ? `${completed.toFixed(2)} ${unit} done of ${scope.toFixed(2)} ${unit}`
      : `${completed.toFixed(2)} ${unit} done · full project quantity not set`,
  });
  const concreteProgress = getProgress(metrics.concrete, scopeTotals.concrete, 'm³');
  const barsProgress = getProgress(metrics.barsUsed, scopeTotals.barsUsed, 'kg');
  const brickworkProgress = getProgress(metrics.brickwork, scopeTotals.brickwork, 'm³');
  const plasterProgress = getProgress(metrics.plaster, scopeTotals.plaster, 'm²');
  const shutteringProgress = getProgress(metrics.shuttering, scopeTotals.shuttering, 'm²');
  const flooringProgress = getProgress(metrics.flooring, scopeTotals.flooring, 'm²');

  const allActivityCards = [
    { key: 'concrete', label: 'Concrete', value: metrics.concrete, total: scopeTotals.concrete ?? 0, unit: 'm³', accent: 'text-cyan-400' },
    { key: 'barsUsed', label: 'Bars Used', value: metrics.barsUsed, total: scopeTotals.barsUsed ?? 0, unit: 'kg', accent: 'text-amber-400' },
    { key: 'brickwork', label: 'Brickwork', value: metrics.brickwork, total: scopeTotals.brickwork ?? 0, unit: 'm³', accent: 'text-yellow-400' },
    { key: 'plaster', label: 'Plastering', value: metrics.plaster, total: scopeTotals.plaster ?? 0, unit: 'm²', accent: 'text-emerald-400' },
    { key: 'shuttering', label: 'Shuttering', value: metrics.shuttering, total: scopeTotals.shuttering ?? 0, unit: 'm²', accent: 'text-indigo-400' },
    { key: 'flooring', label: 'Flooring', value: metrics.flooring, total: scopeTotals.flooring ?? 0, unit: 'm²', accent: 'text-pink-400' },
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-y-auto text-xs">
      {isAllActivitiesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-3xl rounded-xl border border-neutral-800 bg-neutral-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Activity Summary</p>
                <h3 className="mt-1 text-lg font-semibold text-neutral-100">All Activities · Project Completion</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAllActivitiesOpen(false)}
                className="rounded-md border border-neutral-700 p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
                aria-label="Close all activities"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {allActivityCards.map((activity) => {
                const percent = activity.total > 0 ? (activity.value / activity.total) * 100 : 0;
                return (
                  <div key={activity.key} className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-neutral-100">{activity.label}</span>
                      <span className={`text-sm font-bold font-mono ${activity.accent}`}>
                        {activity.total > 0 ? `${percent.toFixed(1)}%` : '—%'}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-neutral-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-emerald-400"
                        style={{ width: `${Math.min(100, percent)}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[11px] text-neutral-400">
                      {activity.value.toFixed(2)} {activity.unit} completed of {activity.total.toFixed(2)} {activity.unit}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* Executive Banner */}
      <div className="px-6 py-5 bg-neutral-900 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <HardHat className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-semibold text-neutral-100">Construction Operations & DPR Dashboard</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Active Project: <span className="text-neutral-200 font-medium">{project.name}</span>
            <span className="mx-2 text-neutral-600">·</span>
            Site Engineer: <span className="text-cyan-400">{project.siteEngineer}</span>
          </p>
        </div>

        {/* Action quick links */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('cad')}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md font-medium transition-colors"
          >
            <Ruler className="w-4 h-4 text-cyan-400" />
            <span>Open CAD Viewport</span>
          </button>
          <button
            onClick={() => onNavigate('calculator')}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md font-medium transition-colors"
          >
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>Quantity Engine</span>
          </button>
          <button
            onClick={() => onNavigate('reports')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold rounded-md transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>Generate Report</span>
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Core KPI Stat Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-12 p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Project Portfolio</span>
              <Building2 className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-neutral-100 tabular-nums">
                {allProjectsCount}
              </span>
              <span className="text-xs text-neutral-400">Projects Active</span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              {project.floors.length} Floors · {metrics.totalElements} CAD Elements
            </div>
          </div>

          <div className="lg:col-span-4 p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Total Concrete Cast</span>
              <Activity className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-cyan-400 tabular-nums">
                {concreteProgress.percentage}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              {concreteProgress.fraction}
            </div>
          </div>

          <div className="lg:col-span-4 p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Bars Used</span>
              <Layers className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-400 tabular-nums">
                {barsProgress.percentage}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              {barsProgress.fraction}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAllActivitiesOpen(true)}
            className="lg:col-span-4 p-4 bg-neutral-900 border border-cyan-500/30 rounded-lg text-left transition-colors hover:bg-neutral-800"
          >
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">All Activities</span>
              <ArrowRight className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-cyan-300 tabular-nums">
                {allActivityCards.filter((card) => (card.total || 0) > 0).length}
              </span>
              <span className="text-xs text-neutral-400">Activity groups</span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              Open the full project activity completion summary.
            </div>
          </button>
        </div>

        {/* Secondary KPI Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Brickwork Masonry</span>
              <span className="text-lg font-bold font-mono text-yellow-400 tabular-nums">
                {brickworkProgress.percentage}
              </span>
              <span className="block text-[10px] text-neutral-500">{brickworkProgress.fraction}</span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Plastering & Finishes</span>
              <span className="text-lg font-bold font-mono text-emerald-400 tabular-nums">
                {plasterProgress.percentage}
              </span>
              <span className="block text-[10px] text-neutral-500">{plasterProgress.fraction}</span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Shuttering Executed</span>
              <span className="text-lg font-bold font-mono text-indigo-400 tabular-nums">
                {shutteringProgress.percentage}
              </span>
              <span className="block text-[10px] text-neutral-500">{shutteringProgress.fraction}</span>
            </div>
          </div>

          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Flooring Installed</span>
              <span className="text-lg font-bold font-mono text-pink-400 tabular-nums">
                {flooringProgress.percentage}
              </span>
              <span className="block text-[10px] text-neutral-500">{flooringProgress.fraction}</span>
            </div>
          </div>
        </div>

        {/* Contractor Organization Engineering Hierarchy & Current Work Assignments */}
        {(() => {
          const contractorName = project.contractor || 'Vanguard Civil Infrastructure Corp.';
          const rccDprCount = project.dprRecords.filter(
            (r) => r.workArea === 'rcc' || r.activity === 'Concrete' || r.activity === 'Bars Used' || r.activity === 'Shuttering'
          ).length;
          const finishesDprCount = project.dprRecords.filter(
            (r) => r.workArea === 'finishing' || r.activity.includes('Plaster') || r.activity === 'Brickwork' || r.activity === 'Flooring'
          ).length;

          const teamMembers = (project.members || [])
            .filter((member) => member.status === 'approved')
            .map((member, index) => ({
              id: member.userId,
              rank: index + 1,
              title: member.role,
              specialty: member.role,
              badgeLabel: `Level ${index + 1} · Project Team`,
              badgeStyle: 'border-cyan-700/60 bg-cyan-950/60 text-cyan-300',
              icon: member.role === 'Project Manager' ? Briefcase : UserCheck,
              iconColor: 'text-cyan-400',
              name: member.name,
              organization: contractorName,
              department: member.role,
              reportsTo: 'Project Owner',
              currentWork: 'Work assignment pending',
              workDescription: 'The project owner can assign this engineer work after reviewing the project scope.',
              workTasks: [],
              tags: [member.role],
              assignedFloors: project.floors,
              activeDprScope: project.dprRecords.filter((record) => record.engineerName === member.name).length,
              status: 'Approved',
              statusDot: 'bg-emerald-400',
              contact: {
                phone: '',
                radio: '',
                email: member.username,
              },
            }));

          const filtered = teamMembers.filter((eng) => {
            const matchesLevel = activeHierarchyLevel === 'all' || eng.rank === activeHierarchyLevel;
            const q = engineerSearch.trim().toLowerCase();
            const matchesSearch =
              !q ||
              eng.name.toLowerCase().includes(q) ||
              eng.title.toLowerCase().includes(q) ||
              eng.department.toLowerCase().includes(q) ||
              eng.currentWork.toLowerCase().includes(q) ||
              eng.organization.toLowerCase().includes(q);
            return matchesLevel && matchesSearch;
          });

          return (
            <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-5">
              {/* Table Header & Org Meta */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-amber-400" />
                    <h3 className="font-semibold text-base text-neutral-100">
                      Contractor Organization & Engineering Work Assignments
                    </h3>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1">
                    Contractor: <span className="text-neutral-200 font-semibold">{contractorName}</span>
                    <span className="mx-2 text-neutral-600">·</span>
                    Approved Team: <span className="text-cyan-400 font-medium">{teamMembers.length}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('dpr')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md text-xs font-medium transition-colors"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-amber-400" />
                    <span>All DPR Logs ({project.dprRecords.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('cad')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-cyan-300 border border-neutral-700 rounded-md text-xs font-medium transition-colors"
                  >
                    <Ruler className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Open CAD Viewport</span>
                  </button>
                </div>
              </div>

              {/* Hierarchy Chain Flow Cards */}
              {teamMembers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-neutral-800 bg-neutral-950/40 p-8 text-center">
                  <p className="font-medium text-neutral-300">No approved team members yet</p>
                  <p className="mt-1 text-[11px] text-neutral-500">Share the project join code. Approved members will appear here.</p>
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {teamMembers.map((member, index) => {
                  const Icon = member.icon;
                  const isSelected = activeHierarchyLevel === member.rank;

                  return (
                    <div
                      key={member.id}
                      onClick={() => setActiveHierarchyLevel(isSelected ? 'all' : (member.rank as 1 | 2 | 3 | 4))}
                      className={`p-3.5 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-neutral-800/90 border-cyan-500/70 shadow-lg'
                          : 'bg-neutral-950/60 border-neutral-800/80 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${member.badgeStyle}`}>
                          Rank {index + 1}
                        </span>
                        <div className="flex items-center gap-1 text-[10px] text-neutral-400">
                          <span className={`w-1.5 h-1.5 rounded-full ${member.statusDot}`} />
                          <span>{member.status}</span>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-md bg-neutral-900 border border-neutral-800 shrink-0">
                          <Icon className={`w-4 h-4 ${member.iconColor}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-semibold text-neutral-100 text-xs truncate">{member.name}</h4>
                          <p className="text-[11px] text-cyan-400 font-medium truncate mt-0.5">{member.title}</p>
                          {member.specialty && (
                            <p className="text-[10px] text-neutral-400 truncate">{member.specialty}</p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-neutral-800/80 flex items-center justify-between text-[10px] text-neutral-400">
                        <span className="truncate">{member.contact.radio}</span>
                        <span className="font-mono text-neutral-300 font-semibold">{member.activeDprScope} DPRs</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}

              {/* Filter and Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-neutral-400 font-medium mr-1">Filter Hierarchy:</span>
                  <button
                    type="button"
                    onClick={() => setActiveHierarchyLevel('all')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                      activeHierarchyLevel === 'all'
                        ? 'bg-cyan-950 border-cyan-700 text-cyan-300'
                        : 'bg-neutral-800/60 border-neutral-700/60 text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    All Hierarchy ({teamMembers.length})
                  </button>
                  {teamMembers.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setActiveHierarchyLevel(member.rank)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                        activeHierarchyLevel === member.rank
                          ? 'bg-cyan-950 border-cyan-700 text-cyan-300'
                          : 'bg-neutral-800/60 border-neutral-700/60 text-neutral-400 hover:text-neutral-200'
                      }`}
                    >
                      {member.rank}. {member.title}
                    </button>
                  ))}
                </div>

                <div className="w-full sm:w-64">
                  <input
                    type="text"
                    value={engineerSearch}
                    onChange={(e) => setEngineerSearch(e.target.value)}
                    placeholder="Search engineer, work, package..."
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Detailed Hierarchy & Work Assignment Table */}
              <div className="overflow-x-auto rounded-lg border border-neutral-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-800 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 bg-neutral-950">
                      <th className="py-3 px-3.5 text-center w-28">Hierarchy</th>
                      <th className="py-3 px-3.5 min-w-[210px]">Engineer & Contact</th>
                      <th className="py-3 px-3.5 min-w-[170px]">Designation & Dept</th>
                      <th className="py-3 px-3.5 min-w-[320px]">Current Work Assigned & Responsibilities</th>
                      <th className="py-3 px-3.5 min-w-[150px]">Assigned Floors</th>
                      <th className="py-3 px-3.5 text-center min-w-[90px]">DPR Scope</th>
                      <th className="py-3 px-3.5 text-right min-w-[110px]">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800 bg-neutral-950/40">
                    {filtered.map((eng) => {
                      const Icon = eng.icon;
                      return (
                        <tr key={eng.id} className="hover:bg-neutral-900/60 transition-colors">
                          {/* Hierarchy Badge */}
                          <td className="py-3.5 px-3.5 text-center align-top">
                            <span className={`inline-block text-[10px] font-mono px-2 py-1 rounded border font-semibold ${eng.badgeStyle}`}>
                              Rank #{eng.rank}
                            </span>
                            <span className="block text-[10px] text-neutral-500 mt-1 font-mono">
                              Step {eng.rank} of {teamMembers.length}
                            </span>
                          </td>

                          {/* Engineer & Contact */}
                          <td className="py-3.5 px-3.5 align-top">
                            <div className="flex items-start gap-2.5">
                              <div className="p-2 rounded bg-neutral-900 border border-neutral-800 shrink-0 mt-0.5">
                                <Icon className={`w-4 h-4 ${eng.iconColor}`} />
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-neutral-100 text-xs">
                                  {eng.name}
                                </div>
                                <div className="text-[11px] text-neutral-400 mt-0.5 truncate">
                                  {eng.organization}
                                </div>
                                <div className="mt-2 flex flex-col gap-1 text-[10px] text-neutral-400">
                                  <span className="flex items-center gap-1 font-mono text-cyan-300">
                                    <Radio className="w-3 h-3 text-cyan-400 shrink-0" />
                                    {eng.contact.radio}
                                  </span>
                                  <span className="flex items-center gap-1 text-neutral-400 font-mono">
                                    <Phone className="w-3 h-3 text-neutral-500 shrink-0" />
                                    {eng.contact.phone}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Designation & Dept */}
                          <td className="py-3.5 px-3.5 align-top">
                            <div className="font-semibold text-cyan-400 text-xs">
                              {eng.title}
                            </div>
                            {eng.specialty && (
                              <div className="text-[11px] text-neutral-300 font-medium mt-0.5">
                                {eng.specialty}
                              </div>
                            )}
                            <div className="text-[11px] text-neutral-400 mt-1">
                              {eng.department}
                            </div>
                            <div className="text-[10px] text-neutral-500 mt-2 font-mono">
                              Reports To: <span className="text-neutral-300">{eng.reportsTo}</span>
                            </div>
                          </td>

                          {/* Current Work Assigned */}
                          <td className="py-3.5 px-3.5 align-top">
                            <div className="font-semibold text-neutral-100 text-xs flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                              <span>{eng.currentWork}</span>
                            </div>
                            <p className="text-[11px] text-neutral-400 mt-1.5 leading-relaxed">
                              {eng.workDescription}
                            </p>
                            <ul className="mt-2 space-y-1 text-[10px] text-neutral-300">
                              {eng.workTasks.map((task, tidx) => (
                                <li key={tidx} className="flex items-start gap-1.5">
                                  <span className="text-cyan-400 font-bold shrink-0">›</span>
                                  <span>{task}</span>
                                </li>
                              ))}
                            </ul>
                            <div className="mt-2.5 flex flex-wrap gap-1">
                              {eng.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="text-[9px] font-mono px-1.5 py-0.5 bg-neutral-900 border border-neutral-800 text-neutral-400 rounded"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </td>

                          {/* Assigned Floors */}
                          <td className="py-3.5 px-3.5 align-top">
                            <div className="space-y-1.5">
                              {eng.assignedFloors.map((flr) => (
                                <button
                                  key={flr.id}
                                  type="button"
                                  onClick={() => {
                                    onSelectFloor(flr.id);
                                    onNavigate('cad');
                                  }}
                                  className="w-full text-left p-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-cyan-700/60 rounded transition-colors group flex items-center justify-between"
                                >
                                  <span className="text-[11px] font-medium text-neutral-300 group-hover:text-cyan-300 truncate">
                                    {flr.name}
                                  </span>
                                  <ArrowRight className="w-3 h-3 text-neutral-500 group-hover:text-cyan-400 shrink-0 ml-1" />
                                </button>
                              ))}
                            </div>
                          </td>

                          {/* DPR Scope Count */}
                          <td className="py-3.5 px-3.5 align-top text-center">
                            <div className="font-mono font-bold text-amber-400 text-sm tabular-nums">
                              {eng.activeDprScope}
                            </div>
                            <div className="text-[10px] text-neutral-500 mt-0.5 font-mono">
                              Activities
                            </div>
                            <button
                              type="button"
                              onClick={() => onNavigate('dpr')}
                              className="mt-2 text-[10px] text-cyan-400 hover:text-cyan-300 font-medium underline underline-offset-2"
                            >
                              View Logs
                            </button>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-3.5 align-top text-right">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono px-2 py-1 rounded bg-neutral-900 border border-neutral-800 text-neutral-200">
                              <span className={`w-1.5 h-1.5 rounded-full ${eng.statusDot}`} />
                              <span>{eng.status}</span>
                            </span>
                            <div className="text-[9px] text-neutral-500 mt-2 font-mono">
                              Approved project member
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
