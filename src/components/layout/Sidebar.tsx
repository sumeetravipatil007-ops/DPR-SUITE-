import React from 'react';
import {
  LayoutDashboard,
  Compass,
  Calculator,
  FileSpreadsheet,
  Building2,
  FileText,
  CalendarDays,
  HelpCircle,
  Layers,
  ChevronDown,
  HardHat,
  Paintbrush,
  Zap,
  Wind,
  ClipboardList,
  Store,
  PackageCheck,
  BookOpen,
  FolderOpen,
  Wrench,
  X,
} from 'lucide-react';
import { Project } from '../../types/project';

export type WorkArea = 'rcc' | 'finishing' | 'electrical' | 'hvac';
export type AppView = 'dashboard' | 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports' | 'calendar' | 'boq' | 'store' | 'materials' | 'drawing-register' | 'extractor' | 'rectification';

interface SidebarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  activeWorkArea: WorkArea;
  onNavigateToWorkArea: (workArea: WorkArea, view: 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports' | 'calendar') => void;
  project: Project;
  onOpenDwgGuide: () => void;
  onOpenSharedFolder: () => void;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  activeWorkArea,
  onNavigateToWorkArea,
  project,
  onOpenDwgGuide,
  onOpenSharedFolder,
  onCloseMobile,
}) => {
  const [expandedWorkArea, setExpandedWorkArea] = React.useState<WorkArea | null>(activeWorkArea);
  const [isOthersExpanded, setIsOthersExpanded] = React.useState(false);

  const handleNav = (action: () => void) => {
    action();
    onCloseMobile?.();
  };
  const navItems = [
    { id: 'cad', label: 'Completed work takeoff', icon: Compass },
    { id: 'calculator', label: 'Quantity Calculator', icon: Calculator },
    { id: 'dpr', label: 'DPR Worksheet', icon: FileSpreadsheet },
    { id: 'projects', label: 'Projects & Floors', icon: Building2 },
    { id: 'reports', label: 'Reports & Exports', icon: FileText },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  ] as const;
  const workAreas = [
    { id: 'rcc', label: 'RCC', icon: HardHat },
    { id: 'finishing', label: 'Finishing Work', icon: Paintbrush },
    { id: 'electrical', label: 'Electrical', icon: Zap },
    { id: 'hvac', label: 'HVAC', icon: Wind },
  ] as const;
  const otherItems = [
    { id: 'boq', label: 'BOQ', icon: ClipboardList },
    { id: 'extractor', label: 'Extractor', icon: FolderOpen },
    { id: 'store', label: 'Store', icon: Store },
    { id: 'materials', label: 'Materials Received on Site', icon: PackageCheck },
    { id: 'drawing-register', label: 'Drawing Register', icon: BookOpen },
  ] as const;
  const isOtherView = otherItems.some((item) => item.id === activeView);

  return (
    <aside className="mobile-sidebar w-64 max-w-[85vw] bg-neutral-950 border-r border-neutral-800 flex flex-col shrink-0 h-full text-xs">
      {/* Active Project Card */}
      <div className="p-3.5 border-b border-neutral-800 bg-neutral-900/60 flex items-start justify-between">
        <div className="min-w-0 flex-1">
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
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 -mr-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            title="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Navigation Links */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <button
          onClick={() => handleNav(() => onNavigate('dashboard'))}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium transition-colors text-left ${
            activeView === 'dashboard'
              ? 'bg-neutral-800 text-cyan-300 font-semibold'
              : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
          }`}
        >
          <LayoutDashboard className={`w-4 h-4 shrink-0 ${activeView === 'dashboard' ? 'text-cyan-400' : 'text-neutral-500'}`} />
          <span>Dashboard</span>
        </button>
        {workAreas.map((workArea) => {
          const Icon = workArea.icon;
          const isExpanded = expandedWorkArea === workArea.id;
          const isWorkAreaActive = activeWorkArea === workArea.id && activeView !== 'dashboard' && !isOtherView;
          return (
            <div key={workArea.id}>
            <button
              aria-expanded={isExpanded}
              onClick={() => setExpandedWorkArea(isExpanded ? null : workArea.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium transition-colors text-left ${
                isWorkAreaActive
                  ? 'bg-neutral-800 text-cyan-300 font-semibold'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isWorkAreaActive ? 'text-cyan-400' : 'text-neutral-500'}`} />
              <span className="truncate flex-1">{workArea.label}</span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isExpanded ? '' : '-rotate-90'}`} />
            </button>
            {isExpanded && (
              <div className="ml-4 mt-1 pl-2 border-l border-neutral-800 space-y-0.5">
                {navItems.map((item) => {
                  const DestinationIcon = item.icon;
                  const isActive = activeWorkArea === workArea.id && activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onNavigateToWorkArea(workArea.id, item.id)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left transition-colors ${
                        isActive
                          ? 'bg-neutral-800/80 text-cyan-300 font-semibold'
                          : 'text-neutral-500 hover:text-neutral-200 hover:bg-neutral-900'
                      }`}
                    >
                      <DestinationIcon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-400' : 'text-neutral-600'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            </div>
          );
        })}

        {/* Rectification Tab - placed directly below HVAC */}
        {(() => {
          const openCount = project.rectificationTickets?.filter((t) => t.status === 'Open').length || 0;
          const isActive = activeView === 'rectification';
          return (
            <button
              type="button"
              onClick={() => onNavigate('rectification')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-md font-medium transition-colors text-left ${
                isActive
                  ? 'bg-rose-950/50 border border-rose-500/40 text-rose-300 font-semibold shadow-xs'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Wrench className={`w-4 h-4 shrink-0 ${isActive ? 'text-rose-400' : 'text-neutral-500'}`} />
                <span className="truncate">Rectification</span>
              </div>
              {openCount > 0 && (
                <span
                  title={`${openCount} open rectification ticket${openCount === 1 ? '' : 's'}`}
                  className="px-1.5 py-0.5 min-w-5 text-center bg-rose-600 text-white font-mono text-[10px] leading-tight rounded-full font-bold shadow-xs shadow-rose-950 animate-pulse"
                >
                  {openCount}
                </span>
              )}
            </button>
          );
        })()}
        <div>
          <button
            type="button"
            aria-expanded={isOthersExpanded}
            onClick={() => setIsOthersExpanded((expanded) => !expanded)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium transition-colors text-left ${
              isOtherView
                ? 'bg-neutral-800 text-cyan-300 font-semibold'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
          >
            <Layers className={`w-4 h-4 shrink-0 ${isOtherView ? 'text-cyan-400' : 'text-neutral-500'}`} />
            <span className="truncate flex-1">OTHERS</span>
            <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isOthersExpanded ? '' : '-rotate-90'}`} />
          </button>
          {isOthersExpanded && (
            <div className="ml-4 mt-1 pl-2 border-l border-neutral-800 space-y-0.5">
              {otherItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left transition-colors ${
                      isActive
                        ? 'bg-neutral-800/80 text-cyan-300 font-semibold'
                        : 'text-neutral-500 hover:text-neutral-200 hover:bg-neutral-900'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-400' : 'text-neutral-600'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Footer Actions */}
      <div className="p-3 border-t border-neutral-800 bg-neutral-950/80 space-y-2">
        <button
          onClick={onOpenSharedFolder}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-neutral-400 hover:text-cyan-400 transition-colors rounded text-left"
        >
          <BookOpen className="w-4 h-4 shrink-0 text-neutral-500" />
          <span>Shared Folder</span>
        </button>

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
