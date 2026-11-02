import React from 'react';
import {
  LayoutDashboard,
  Compass,
  Calculator,
  FileSpreadsheet,
  Building2,
  FileText,
  HelpCircle,
  Layers,
  ChevronRight,
} from 'lucide-react';
import { Project } from '../../types/project';

interface SidebarProps {
  activeView: 'dashboard' | 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports';
  onNavigate: (view: 'dashboard' | 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports') => void;
  project: Project;
  activeFloorId: string;
  onSelectFloor: (floorId: string) => void;
  onOpenDwgGuide: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  project,
  activeFloorId,
  onSelectFloor,
  onOpenDwgGuide,
}) => {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'cad', label: 'CAD Drawing Viewport', icon: Compass },
    { id: 'calculator', label: 'Quantity Calculator', icon: Calculator },
    { id: 'dpr', label: 'DPR Worksheet', icon: FileSpreadsheet },
    { id: 'projects', label: 'Projects & Floors', icon: Building2 },
    { id: 'reports', label: 'Reports & Exports', icon: FileText },
  ] as const;

  return (
    <aside className="w-64 bg-neutral-950 border-r border-neutral-800 flex flex-col shrink-0 h-full text-xs">
      {/* Active Project Card */}
      <div className="p-3.5 border-b border-neutral-800 bg-neutral-900/60">
        <span className="text-[10px] uppercase font-semibold text-neutral-400 block tracking-wider">
          Current Project
        </span>
        <div className="mt-1 font-semibold text-neutral-100 truncate" title={project.name}>
          {project.name}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-neutral-400 font-mono">
          <span className="text-cyan-400">{project.code}</span>
          <span>·</span>
          <span>{project.floors.length} Floors</span>
        </div>
      </div>

      {/* Main Navigation Links */}
      <div className="p-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium transition-colors text-left ${
                isActive
                  ? 'bg-neutral-800 text-cyan-300 font-semibold'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-neutral-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Floor Hierarchy Quick Switcher (Especially useful when on CAD or Takeoff) */}
      <div className="flex-1 overflow-y-auto px-2 py-3 border-t border-neutral-800/80">
        <div className="px-2 mb-2 flex items-center justify-between text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
          <span>Floor Hierarchy</span>
          <Layers className="w-3.5 h-3.5 text-neutral-500" />
        </div>
        <div className="space-y-1">
          {project.floors.map((flr) => {
            const isSelected = flr.id === activeFloorId;
            return (
              <button
                key={flr.id}
                onClick={() => {
                  onSelectFloor(flr.id);
                  if (activeView !== 'cad') onNavigate('cad');
                }}
                className={`w-full px-2.5 py-1.5 rounded text-left transition-colors flex items-center justify-between ${
                  isSelected
                    ? 'bg-neutral-900 border border-cyan-500/40 text-neutral-100 font-medium'
                    : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/50'
                }`}
              >
                <div className="truncate min-w-0">
                  <span className="truncate block">{flr.name}</span>
                  <span className="text-[10px] font-mono text-neutral-500">
                    {flr.elements.length} elements · {flr.drawing ? 'CAD' : 'No CAD'}
                  </span>
                </div>
                <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-cyan-400' : 'text-neutral-600'}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Footer Actions */}
      <div className="p-3 border-t border-neutral-800 bg-neutral-950/80 space-y-2">
        <button
          onClick={onOpenDwgGuide}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-neutral-400 hover:text-amber-400 transition-colors rounded text-left"
        >
          <HelpCircle className="w-4 h-4 shrink-0 text-neutral-500" />
          <span>DWG / DXF Workflow Guide</span>
        </button>

        <div className="text-[10px] text-neutral-500 px-2 pt-1 border-t border-neutral-900">
          DPR Construction v2.4 · Civil & CAD
        </div>
      </div>
    </aside>
  );
};
