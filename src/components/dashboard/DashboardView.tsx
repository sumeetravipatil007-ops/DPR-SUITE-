import React, { useMemo } from 'react';
import { Project } from '../../types/project';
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
} from 'lucide-react';

interface DashboardViewProps {
  project: Project;
  allProjectsCount: number;
  onNavigate: (view: 'cad' | 'calculator' | 'dpr' | 'reports' | 'projects') => void;
  onSelectFloor: (floorId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  allProjectsCount,
  onNavigate,
  onSelectFloor,
}) => {
  // Aggregate Metrics
  const metrics = useMemo(() => {
    let brickworkTotal = 0;
    let concreteTotal = 0;
    let plasterTotal = 0;
    let shutteringTotal = 0;
    let flooringTotal = 0;

    const floorCounts: Record<string, number> = {};
    const activityCounts: Record<string, number> = {};

    project.dprRecords.forEach((r) => {
      if (r.activity === 'Brickwork') brickworkTotal += r.quantity;
      if (r.activity === 'Concrete' || r.activity === 'Slab Concrete') concreteTotal += r.quantity;
      if (r.activity === 'Internal Plaster' || r.activity === 'External Plaster') plasterTotal += r.quantity;
      if (r.activity === 'Shuttering') shutteringTotal += r.quantity;
      if (r.activity === 'Flooring') flooringTotal += r.quantity;

      floorCounts[r.floorName] = (floorCounts[r.floorName] || 0) + 1;
      activityCounts[r.activity] = (activityCounts[r.activity] || 0) + 1;
    });

    const totalElements = project.floors.reduce((acc, f) => acc + f.elements.length, 0);

    return {
      brickworkTotal,
      concreteTotal,
      plasterTotal,
      shutteringTotal,
      flooringTotal,
      floorCounts,
      activityCounts,
      totalElements,
    };
  }, [project]);

  // Today's work records
  const todayStr = new Date().toISOString().split('T')[0];
  const todayRecords = project.dprRecords.filter((r) => r.date === todayStr);

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-y-auto text-xs">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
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

          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Total Concrete Cast</span>
              <Activity className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-cyan-400 tabular-nums">
                {metrics.concreteTotal.toFixed(2)}
              </span>
              <span className="text-xs text-neutral-400 font-mono">m³</span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              Columns, beams and suspended slabs
            </div>
          </div>

          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Brickwork Masonry</span>
              <TrendingUp className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-400 tabular-nums">
                {metrics.brickworkTotal.toFixed(2)}
              </span>
              <span className="text-xs text-neutral-400 font-mono">m³</span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              Outer and internal partition walls
            </div>
          </div>

          <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Plastering & Finishes</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-emerald-400 tabular-nums">
                {metrics.plasterTotal.toFixed(2)}
              </span>
              <span className="text-xs text-neutral-400 font-mono">m²</span>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500">
              Internal & external finished surface area
            </div>
          </div>
        </div>

        {/* Secondary KPI Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Shuttering Executed</span>
              <span className="text-lg font-bold font-mono text-indigo-400 tabular-nums">
                {metrics.shutteringTotal.toFixed(2)} m²
              </span>
            </div>
            <span className="text-xs text-neutral-500">Formwork Contact Area</span>
          </div>

          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">Flooring Installed</span>
              <span className="text-lg font-bold font-mono text-pink-400 tabular-nums">
                {metrics.flooringTotal.toFixed(2)} m²
              </span>
            </div>
            <span className="text-xs text-neutral-500">Vitrified / Screed Area</span>
          </div>

          <div className="p-3.5 bg-neutral-900/60 border border-neutral-800 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-neutral-400 uppercase tracking-wider block">DPR Records Logged</span>
              <span className="text-lg font-bold font-mono text-neutral-200 tabular-nums">
                {project.dprRecords.length} entries
              </span>
            </div>
            <button
              onClick={() => onNavigate('dpr')}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
            >
              View Sheet →
            </button>
          </div>
        </div>

        {/* 2-Column Split: Floor-wise Progress & Recent Activity Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Floor-wise Hierarchy & Progress */}
          <div className="lg:col-span-6 p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <h3 className="font-semibold text-neutral-100">Floor-wise Construction Breakdown</h3>
              </div>
              <button
                onClick={() => onNavigate('projects')}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
              >
                Manage Floors
              </button>
            </div>

            <div className="space-y-3">
              {project.floors.map((flr) => {
                const flrRecordCount = project.dprRecords.filter((r) => r.floorId === flr.id).length;
                const hasDrawing = Boolean(flr.drawing);

                return (
                  <div
                    key={flr.id}
                    className="p-3 bg-neutral-950 border border-neutral-800 rounded-md hover:border-neutral-700 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-neutral-200">{flr.name}</span>
                        {hasDrawing ? (
                          <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/60 border border-cyan-800/60 px-1.5 py-0.5 rounded">
                            CAD Attached
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-neutral-500">No drawing</span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-neutral-400">
                        Height: {flr.height}m
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-neutral-400 pt-1 border-t border-neutral-900">
                      <span>{flr.elements.length} Identified CAD Elements</span>
                      <span>{flrRecordCount} DPR Activities Logged</span>
                      <button
                        onClick={() => {
                          onSelectFloor(flr.id);
                          onNavigate('cad');
                        }}
                        className="text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1"
                      >
                        <span>Open CAD</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Activity Logs & Today's Progress */}
          <div className="lg:col-span-6 p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <h3 className="font-semibold text-neutral-100">Recent DPR Activity Timeline</h3>
              </div>
              <button
                onClick={() => onNavigate('dpr')}
                className="text-xs text-amber-400 hover:text-amber-300 font-medium"
              >
                All Entries ({project.dprRecords.length})
              </button>
            </div>

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {project.dprRecords.slice(0, 5).map((rec) => (
                <div
                  key={rec.id}
                  className="p-3 bg-neutral-950 border border-neutral-800 rounded-md flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-400">{rec.elementId}</span>
                      <span className="text-neutral-500 text-[11px]">·</span>
                      <span className="text-neutral-300 font-medium text-xs truncate">{rec.elementName}</span>
                    </div>
                    <p className="text-[11px] text-neutral-400 truncate max-w-sm">
                      {rec.remarks || rec.activity}
                    </p>
                    <div className="text-[10px] text-neutral-500 pt-0.5">
                      <span>{rec.floorName}</span>
                      <span className="mx-1.5 text-neutral-700">·</span>
                      <span>{rec.date}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-amber-400 text-xs tabular-nums block">
                      {rec.quantity.toFixed(2)} {rec.unit}
                    </span>
                    <span className="text-[10px] text-neutral-500 font-sans">{rec.activity}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
