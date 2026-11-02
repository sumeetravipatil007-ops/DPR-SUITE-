import React, { useState, useMemo } from 'react';
import { FINISHING_ACTIVITY_SEQUENCE, Project } from '../../types/project';
import { exportDprToCsv } from '../../utils/csvExport';
import { generateDprPdf } from '../../utils/pdfExport';
import {
  Calendar,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Printer,
  TrendingUp,
} from 'lucide-react';

interface ReportsViewProps {
  project: Project;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ project }) => {
  const [reportType, setReportType] = useState<'dpr' | 'floor_wise' | 'activity_wise' | 'executive'>('dpr');
  const [selectedFloor, setSelectedFloor] = useState<string>('ALL');
  const [selectedActivity, setSelectedActivity] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('');

  // Filter records
  const filteredRecords = useMemo(() => {
    return project.dprRecords.filter((r) => {
      if (selectedFloor !== 'ALL' && r.floorId !== selectedFloor) return false;
      if (selectedActivity !== 'ALL' && r.activity !== selectedActivity) return false;
      if (selectedDate && r.date !== selectedDate) return false;
      return true;
    });
  }, [project.dprRecords, selectedFloor, selectedActivity, selectedDate]);

  // Floor-wise Aggregations
  const floorSummaries = useMemo(() => {
    const summary: Record<string, { floorName: string; count: number; concrete: number; brickwork: number; plaster: number; shuttering: number }> = {};
    project.floors.forEach((f) => {
      summary[f.id] = {
        floorName: f.name,
        count: 0,
        concrete: 0,
        brickwork: 0,
        plaster: 0,
        shuttering: 0,
      };
    });

    project.dprRecords.forEach((r) => {
      if (!summary[r.floorId]) {
        summary[r.floorId] = {
          floorName: r.floorName,
          count: 0,
          concrete: 0,
          brickwork: 0,
          plaster: 0,
          shuttering: 0,
        };
      }
      summary[r.floorId].count++;
      if (r.activity === 'Concrete' || r.activity === 'Slab Concrete') summary[r.floorId].concrete += r.quantity;
      if (r.activity === 'Brickwork') summary[r.floorId].brickwork += r.quantity;
      if (r.activity === 'Internal Plaster' || r.activity === 'External Plaster') summary[r.floorId].plaster += r.quantity;
      if (r.activity === 'Shuttering') summary[r.floorId].shuttering += r.quantity;
    });

    return Object.values(summary);
  }, [project.floors, project.dprRecords]);

  // Activity-wise Aggregations
  const activitySummaries = useMemo(() => {
    const map: Record<string, { activity: string; quantity: number; unit: string; count: number }> = {};
    project.dprRecords.forEach((r) => {
      if (!map[r.activity]) {
        map[r.activity] = { activity: r.activity, quantity: 0, unit: r.unit, count: 0 };
      }
      map[r.activity].quantity += r.quantity;
      map[r.activity].count++;
    });
    return Object.values(map);
  }, [project.dprRecords]);

  const handleExportPdf = () => {
    let title = 'DAILY PROGRESS REPORT (DPR)';
    if (reportType === 'floor_wise') title = 'FLOOR-WISE PROGRESS QUANTITY REPORT';
    if (reportType === 'activity_wise') title = 'ACTIVITY-WISE QUANTITY SUMMARY REPORT';
    if (reportType === 'executive') title = 'PROJECT EXECUTIVE PROGRESS SUMMARY';

    generateDprPdf({
      project,
      records: filteredRecords,
      reportTitle: title,
      reportDate: selectedDate || new Date().toISOString().split('T')[0],
      floorFilter: selectedFloor === 'ALL' ? undefined : project.floors.find((f) => f.id === selectedFloor)?.name,
      activityFilter: selectedActivity === 'ALL' ? undefined : selectedActivity,
    });
  };

  const handleExportCsv = () => {
    exportDprToCsv(project, filteredRecords, `Report_${reportType}`);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-y-auto text-xs">
      {/* Top Bar */}
      <div className="px-6 py-4 bg-neutral-900 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-semibold text-neutral-100">Engineering Reports & Progress Documentation</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Generate formal Daily Progress Reports (PDF) and Excel CSV documentation with complete geometric audit trails.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-md font-medium transition-colors"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Export CSV / Excel</span>
          </button>
          <button
            onClick={handleExportPdf}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-md transition-colors shadow-sm"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Generate Official PDF Report</span>
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Report Type Selector Tabs */}
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-lg max-w-2xl">
          <button
            onClick={() => setReportType('dpr')}
            className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors ${
              reportType === 'dpr'
                ? 'bg-neutral-800 text-cyan-300 shadow-sm border border-neutral-700'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Daily Progress Report (DPR)
          </button>
          <button
            onClick={() => setReportType('floor_wise')}
            className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors ${
              reportType === 'floor_wise'
                ? 'bg-neutral-800 text-cyan-300 shadow-sm border border-neutral-700'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Floor-wise Quantity Report
          </button>
          <button
            onClick={() => setReportType('activity_wise')}
            className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors ${
              reportType === 'activity_wise'
                ? 'bg-neutral-800 text-cyan-300 shadow-sm border border-neutral-700'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Activity-wise Summary
          </button>
          <button
            onClick={() => setReportType('executive')}
            className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors ${
              reportType === 'executive'
                ? 'bg-neutral-800 text-cyan-300 shadow-sm border border-neutral-700'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Executive Summary
          </button>
        </div>

        {/* Scope Filters */}
        <div className="p-4 bg-neutral-900 border border-neutral-800 rounded-lg flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-neutral-400 text-xs font-semibold uppercase tracking-wider">Report Scope:</span>
          </div>

          <div className="flex items-center gap-1.5 bg-neutral-950 px-3 py-1.5 rounded border border-neutral-800">
            <Calendar className="w-3.5 h-3.5 text-neutral-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden cursor-pointer"
            />
            {selectedDate && (
              <button onClick={() => setSelectedDate('')} className="text-neutral-500 hover:text-neutral-300 text-xs">
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 bg-neutral-950 px-3 py-1.5 rounded border border-neutral-800">
            <span className="text-neutral-500 text-xs">Floor:</span>
            <select
              value={selectedFloor}
              onChange={(e) => setSelectedFloor(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden"
            >
              <option value="ALL">All Project Floors</option>
              {project.floors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-neutral-950 px-3 py-1.5 rounded border border-neutral-800">
            <span className="text-neutral-500 text-xs">Activity:</span>
            <select
              value={selectedActivity}
              onChange={(e) => setSelectedActivity(e.target.value)}
              className="bg-transparent text-neutral-200 text-xs focus:outline-hidden"
            >
              <option value="ALL">All Activities</option>
              {FINISHING_ACTIVITY_SEQUENCE.map((activity) => (
                <option key={activity.value} value={activity.value}>{activity.label}</option>
              ))}
              <option value="Internal Plaster">Internal Plaster (Legacy)</option>
              <option value="Flooring">Flooring / Screed (Legacy)</option>
              <option value="Concrete">Concrete</option>
              <option value="Slab Concrete">Slab Concrete</option>
              <option value="Shuttering">Shuttering</option>
            </select>
          </div>

          <div className="ml-auto text-xs font-mono text-cyan-400">
            {filteredRecords.length} records in scope
          </div>
        </div>

        {/* Dynamic Report Content Preview */}
        {reportType === 'floor_wise' && (
          <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-neutral-100 text-sm">Floor-wise Quantity Comparison</h3>
              <span className="text-xs text-neutral-500">{floorSummaries.length} Levels Defined</span>
            </div>

            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="bg-neutral-950 border-b border-neutral-800 text-neutral-400">
                <tr>
                  <th className="py-2.5 px-3">Floor Level</th>
                  <th className="py-2.5 px-3 text-right">Concrete (m³)</th>
                  <th className="py-2.5 px-3 text-right">Brickwork (m³)</th>
                  <th className="py-2.5 px-3 text-right">Plaster (m²)</th>
                  <th className="py-2.5 px-3 text-right">Shuttering (m²)</th>
                  <th className="py-2.5 px-3 text-center">Activities Logged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {floorSummaries.map((f, i) => (
                  <tr key={i} className="hover:bg-neutral-950/50">
                    <td className="py-2.5 px-3 font-semibold text-neutral-200">{f.floorName}</td>
                    <td className="py-2.5 px-3 text-right text-cyan-400 font-bold tabular-nums">
                      {f.concrete.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-400 font-bold tabular-nums">
                      {f.brickwork.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400 font-bold tabular-nums">
                      {f.plaster.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-indigo-400 font-bold tabular-nums">
                      {f.shuttering.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-center text-neutral-400 tabular-nums">
                      {f.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'activity_wise' && (
          <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-neutral-100 text-sm">Activity-wise Cumulative Progress</h3>
              <span className="text-xs text-neutral-500">{activitySummaries.length} Distinct Trades</span>
            </div>

            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="bg-neutral-950 border-b border-neutral-800 text-neutral-400">
                <tr>
                  <th className="py-2.5 px-3">Construction Activity</th>
                  <th className="py-2.5 px-3 text-right">Cumulative Quantity</th>
                  <th className="py-2.5 px-3 text-center">Unit</th>
                  <th className="py-2.5 px-3 text-center">Entries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {activitySummaries.map((act, i) => (
                  <tr key={i} className="hover:bg-neutral-950/50">
                    <td className="py-2.5 px-3 font-semibold text-neutral-200">{act.activity}</td>
                    <td className="py-2.5 px-3 text-right text-cyan-400 font-bold tabular-nums text-sm">
                      {act.quantity.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-center text-neutral-400">{act.unit}</td>
                    <td className="py-2.5 px-3 text-center text-neutral-400 tabular-nums">{act.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(reportType === 'dpr' || reportType === 'executive') && (
          <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-neutral-100 text-sm">
                {reportType === 'dpr' ? 'Daily Progress Report Preview' : 'Executive Audit Scope'}
              </h3>
              <span className="text-xs text-neutral-500">PDF Document Ready</span>
            </div>

            {/* Document Header Representation */}
            <div className="p-4 bg-neutral-950 border border-neutral-800 rounded space-y-2">
              <div className="flex justify-between items-baseline border-b border-neutral-800 pb-2">
                <span className="font-bold text-neutral-100 text-sm">{project.name}</span>
                <span className="font-mono text-xs text-amber-400">CODE: {project.code}</span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] text-neutral-400">
                <div>Client: <span className="text-neutral-200">{project.client}</span></div>
                <div>Contractor: <span className="text-neutral-200">{project.contractor}</span></div>
                <div>Site Engineer: <span className="text-cyan-400">{project.siteEngineer}</span></div>
                <div>Project Manager: <span className="text-cyan-400">{project.projectManager}</span></div>
              </div>
            </div>

            {/* Table of records */}
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="bg-neutral-950 border-b border-neutral-800 text-neutral-400 text-[11px]">
                <tr>
                  <th className="py-2 px-3 w-12 text-center">Sl.</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Floor</th>
                  <th className="py-2 px-3">Element</th>
                  <th className="py-2 px-3">Activity</th>
                  <th className="py-2 px-3 text-right">Quantity</th>
                  <th className="py-2 px-2 text-center">Unit</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {filteredRecords.slice(0, 10).map((r, i) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 text-center text-neutral-500 tabular-nums">{i + 1}</td>
                    <td className="py-2 px-3 text-neutral-300 font-sans">{r.date}</td>
                    <td className="py-2 px-3 text-neutral-300 font-sans">{r.floorName}</td>
                    <td className="py-2 px-3 font-semibold text-cyan-400">{r.elementId}</td>
                    <td className="py-2 px-3 text-neutral-200 font-sans">{r.activity}</td>
                    <td className="py-2 px-3 text-right font-bold text-amber-400 tabular-nums">
                      {r.quantity.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-center text-neutral-400">{r.unit}</td>
                    <td className="py-2 px-3 text-neutral-300 font-sans">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRecords.length > 10 && (
              <div className="text-center text-neutral-500 text-[11px] pt-1">
                Showing top 10 records. Export PDF to view all {filteredRecords.length} records with signature blocks.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
